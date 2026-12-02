"""Bounded, on-demand upstream model discovery. No inference or settings writes."""
from __future__ import annotations

import asyncio
import json
from urllib.parse import urlsplit

import httpx

from .config import ConnectionSettings
from .privacy import redact

MAX_MODELS = 1000
MAX_BYTES = 2_000_000
CATALOG_TIMEOUT = 20


class CatalogError(Exception):
    """Credential-free diagnostic; never include upstream bodies or headers."""


def status_error(status: int, *, has_key: bool) -> CatalogError:
    if status == 401:
        detail = ("API Key was sent; please check whether the key is valid, belongs to this upstream, and the auth scheme is correct"
                  if has_key else "No API Key was provided this time. Please fill in the key for this upstream and try again")
        return CatalogError(f"Upstream returned 401: authentication failed.{detail}；No automatic retry was performed.")
    if status == 403:
        return CatalogError("Upstream returned 403: access denied. Check key permissions, model catalog permissions, or upstream access policy.")
    if status in {404, 405}:
        return CatalogError(f"Upstream returned {status}：The model list is not exposed at this base URL; check prefixes such as /v1, or enter the model ID directly.")
    if status == 429:
        return CatalogError("Upstream returned 429: rate limited. Please try again later; no automatic retry.")
    if 300 <= status < 400:
        return CatalogError("The model list endpoint returned a redirect; key forwarding has stopped; please enter the final model base URL.")
    return CatalogError(f"Failed to fetch model list: upstream returned HTTP {status}，please check the base URL, protocol, and service status.")


def parse_models(payload, api_key: str = "") -> dict:
    rows = payload.get("data", payload.get("models")) if isinstance(payload, dict) else payload
    if not isinstance(rows, list):
        raise CatalogError("Upstream model list format is unexpected; a data or models array is required. You can still enter model IDs manually.")
    models, seen = [], set()
    skipped = 0
    for item in rows[:MAX_MODELS]:
        if isinstance(item, str):
            item = {"id": item}
        model_id = item.get("id") if isinstance(item, dict) else None
        if (not isinstance(model_id, str) or not model_id.strip() or len(model_id) > 160
                or any(ord(char) < 32 or ord(char) == 127 for char in model_id)
                or (api_key and api_key in model_id)):
            skipped += 1
            continue
        model_id = model_id.strip()
        if model_id in seen:
            continue
        seen.add(model_id)
        name = item.get("display_name") or item.get("name") or model_id
        name = redact(name, (api_key,))[:200] if isinstance(name, str) else model_id
        name = "".join(char for char in name if ord(char) >= 32 and ord(char) != 127).strip() or model_id
        models.append({"id": model_id, "name": name})
    truncated = len(rows) > MAX_MODELS or bool(isinstance(payload, dict) and payload.get("has_more"))
    return {"models": models, "count": len(models), "truncated": truncated, "skipped": skipped}


async def discover_models(settings: ConnectionSettings) -> dict:
    if not settings.base_url:
        raise CatalogError("Please fill in the model base address first.")
    if settings.base_url.endswith("/models"):
        raise CatalogError("Please enter the model base URL (e.g., https://HOST/v1), without /models.")
    headers = {"Accept": "application/json"}
    if settings.api_key:
        if settings.provider == "anthropic":
            headers["x-api-key"] = settings.api_key
        else:
            headers["Authorization"] = "Bearer " + settings.api_key
    if settings.provider == "anthropic":
        headers["anthropic-version"] = "2023-06-01"

    async def fetch():
        # The official Responses model catalog has no limit parameter. Compatible
        # gateways commonly support it; only a rejected query gets one fallback.
        params = {} if settings.provider == "openai_responses" else {"limit": MAX_MODELS}
        attempts = [params, {}] if settings.provider == "openai_compatible" else [params]
        endpoints = [settings.base_url + "/models"]
        # A bare domain can expose a gateway alias at /models or the standard
        # /v1/models route. Preserve an explicit path; never guess another host.
        if not urlsplit(settings.base_url).path:
            endpoints.append(settings.base_url + "/v1/models")
        async with httpx.AsyncClient(timeout=15, follow_redirects=False, trust_env=False) as client:
            for endpoint_index, endpoint in enumerate(endpoints):
                for index, query in enumerate(attempts):
                    async with client.stream("GET", endpoint, headers=headers, params=query) as response:
                        if response.status_code in {404, 405} and endpoint_index + 1 < len(endpoints):
                            break
                        if response.status_code in {400, 422} and index + 1 < len(attempts):
                            continue
                        if response.status_code != 200:
                            raise status_error(response.status_code, has_key=bool(settings.api_key))
                        data = bytearray()
                        async for chunk in response.aiter_bytes():
                            data.extend(chunk)
                            if len(data) > MAX_BYTES:
                                raise CatalogError("Upstream model list exceeds the 2 MB limit. You can still enter model IDs manually.")
                    return {**parse_models(json.loads(data), settings.api_key), "path_prefix_added": endpoint_index > 0}

    try:
        return await asyncio.wait_for(fetch(), timeout=CATALOG_TIMEOUT)
    except (asyncio.TimeoutError, httpx.TimeoutException) as exc:
        raise CatalogError("Model list request timed out. Check your network or upstream service; no automatic retry was performed.") from exc
    except httpx.HTTPError as exc:
        raise CatalogError("Failed to fetch the upstream model list. Please check the base URL, network, and proxy.") from exc
    except (ValueError, TypeError, KeyError, RecursionError) as exc:
        raise CatalogError("Upstream model list format is abnormal; check the base URL and API protocol. You can still enter model IDs manually.") from exc
