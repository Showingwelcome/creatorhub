"""Small HTTP adapters; native tool results stay in their provider's format.

No SDK dependency, automatic retries, or automatic provider fallback. Custom
endpoints (including local OpenAI-compatible servers) may omit an API key.
"""
from __future__ import annotations

import asyncio
import copy
import json
from dataclasses import dataclass, field

import httpx

from .config import AgentSettings, inference_url
from .privacy import redact_stream
from .streaming import NativeStream, SSEDecoder, StreamError
from .telemetry import extract_telemetry


class ModelError(Exception):
    """Public, deliberately credential-free model failure."""

    def __init__(self, message, *, telemetry=None):
        super().__init__(message)
        self.telemetry = telemetry


@dataclass
class ToolCall:
    id: str
    name: str
    arguments: dict


@dataclass
class Turn:
    text: str = ""
    calls: list[ToolCall] = field(default_factory=list)
    input_tokens: int = 0
    output_tokens: int = 0
    telemetry: dict = field(default_factory=dict)


def _arguments(value) -> dict:
    if isinstance(value, str):
        if len(value) > 16000:
            raise ModelError("Model tool arguments are too long")
        try:
            value = json.loads(value)
        except (ValueError, RecursionError) as exc:
            raise ModelError("Model tool arguments are not complete JSON; check the channel's tool-call compatibility") from exc
    if not isinstance(value, dict):
        raise ModelError("Model tool arguments must be a JSON object")
    return value


class ModelSession:
    def __init__(self, settings: AgentSettings, system: str, prompt: str):
        self.settings, self.system = settings, system
        self.on_progress = None
        self._last_telemetry = None
        self.history = [{"role": "user", "content": prompt}]
        if settings.provider == "openai_compatible":
            self.history.insert(0, {"role": "system", "content": system})

    def request(self, tools: list[dict]) -> tuple[str, dict, dict]:
        cfg = self.settings
        headers = {"Content-Type": "application/json", "Accept": "text/event-stream"}
        if cfg.api_key:
            headers["x-api-key" if cfg.provider == "anthropic" else "Authorization"] = (
                cfg.api_key if cfg.provider == "anthropic" else "Bearer " + cfg.api_key)
        definitions = [{"name": t["name"], "description": t["description"],
                        "parameters": t["inputSchema"]} for t in tools]
        body = {"model": cfg.model, "stream": True}
        if cfg.provider == "anthropic":
            headers["anthropic-version"] = "2023-06-01"
            body.update(system=self.system, messages=self.history, max_tokens=cfg.max_output_tokens)
            if cfg.reasoning_mode == "adaptive":
                body["thinking"] = {"type": "adaptive"}
            elif cfg.reasoning_mode == "enabled":
                body["thinking"] = {"type": "enabled", "budget_tokens": cfg.thinking_budget}
            if tools:
                body["tools"] = [{"name": t["name"], "description": t["description"],
                                  "input_schema": t["inputSchema"]} for t in tools]
        elif cfg.provider == "openai_responses":
            body.update(instructions=self.system, input=self.history,
                        max_output_tokens=cfg.max_output_tokens, store=False,
                        include=["reasoning.encrypted_content"])
            if cfg.reasoning_mode == "summary":
                body["reasoning"] = {"summary": "auto"}
            if tools:
                body["tools"] = [{"type": "function", "strict": False, **d} for d in definitions]
        else:
            body.update(messages=self.history)
            body["stream_options"] = {"include_usage": True}
            body[cfg.output_token_parameter] = cfg.max_output_tokens
            if cfg.reasoning_mode == "enabled":
                body["thinking"] = {"type": "enabled"}
            if tools:
                body["tools"] = [{"type": "function", "function": d} for d in definitions]
        return inference_url(cfg), headers, body

    async def complete(self, tools: list[dict]) -> Turn:
        self._last_telemetry = None
        try:
            return await asyncio.wait_for(self._complete_stream(tools), timeout=self.settings.timeout_seconds)
        except asyncio.TimeoutError as exc:
            raise ModelError("Streaming request timed out; received content was kept, no automatic retry", telemetry=self._last_telemetry) from exc

    def _progress(self, stream):
        telemetry = extract_telemetry(stream.payload(), self.settings.provider, secrets=(self.settings.api_key,))
        telemetry["usage_final"] = stream.done
        if not stream.done:
            telemetry["reasoning"]["text"] = redact_stream(telemetry["reasoning"]["text"], (self.settings.api_key,))
        self._last_telemetry = telemetry
        if self.on_progress:
            self.on_progress(redact_stream(stream.preview(), (self.settings.api_key,)), telemetry)

    async def _complete_stream(self, tools: list[dict]) -> Turn:
        url, headers, body = self.request(tools)
        stream, decoder = NativeStream(self.settings.provider), SSEDecoder()
        try:
            async with httpx.AsyncClient(timeout=self.settings.timeout_seconds,
                                         follow_redirects=False, trust_env=False) as client:
                async with client.stream("POST", url, headers=headers, json=body) as response:
                    if response.status_code != 200:
                        # Vendor errors often include request bodies and credentials.
                        if response.status_code == 401:
                            raise ModelError("Model service returned HTTP 401: inference API authentication failed; check the channel's key and authentication protocol")
                        if response.status_code == 403:
                            raise ModelError("Model service returned HTTP 403: inference request denied; check the key's model/API permissions and the upstream access policy. Model catalog availability does not imply inference access")
                        if response.status_code == 429:
                            raise ModelError("Model service returned HTTP 429: rate or quota limited; check the upstream quota, no automatic retry")
                        if response.status_code in {404, 405}:
                            raise ModelError(f"Model service returned HTTP {response.status_code}：Inference API path does not exist; please check the /v1 prefix, path pattern, and selected protocol")
                        raise ModelError(f"Model service returned HTTP {response.status_code}；please check the address, protocol, model, and quota")
                    content_type = response.headers.get("content-type", "").lower()
                    if "text/html" in content_type:
                        raise ModelError("Model API returned an HTML page instead of SSE; check the /v1 prefix, protocol, or reverse proxy routing")
                    if content_type and "text/event-stream" not in content_type:
                        raise ModelError("Upstream did not return an SSE stream; this project only supports streaming requests. Check whether the gateway supports stream=true. No automatic retry")
                    async for chunk in response.aiter_bytes():
                        for name, data in decoder.feed(chunk):
                            stream.feed(name, data)
                            self._progress(stream)
                            if stream.done: break
                        if stream.done: break
            return self.parse(stream.finish())
        except StreamError as exc:
            raise ModelError(str(exc), telemetry=self._last_telemetry) from exc
        except httpx.TimeoutException as exc:
            raise ModelError("Streaming request timed out; received content was kept, no automatic retry", telemetry=self._last_telemetry) from exc
        except httpx.HTTPError as exc:
            raise ModelError("Streaming connection was interrupted; received content was kept. Please check the service address and network; no automatic retry", telemetry=self._last_telemetry) from exc
        except (ValueError, TypeError, KeyError, IndexError, AttributeError, RecursionError) as exc:
            raise ModelError("Streaming field format is invalid; please check whether the upstream fully implements the selected protocol", telemetry=self._last_telemetry) from exc

    def parse(self, response: dict) -> Turn:
        telemetry = extract_telemetry(response, self.settings.provider, secrets=(self.settings.api_key,))
        telemetry["usage_final"] = True
        try:
            turn = self._parse(response)
            turn.telemetry = telemetry
            turn.input_tokens = telemetry["usage"]["input_tokens"] or 0
            turn.output_tokens = telemetry["usage"]["output_tokens"] or 0
            return turn
        except ModelError as exc:
            exc.telemetry = telemetry
            raise
        except (ValueError, TypeError, KeyError, IndexError, AttributeError, RecursionError) as exc:
            raise ModelError("Model response field is missing or has an unexpected type; check whether the upstream fully implements the selected protocol", telemetry=telemetry) from exc

    def _parse(self, response: dict) -> Turn:
        if not isinstance(response, dict):
            raise ModelError("Model response should be a JSON object, but another structure was received")
        if response.get("error") or response.get("type") == "error":
            raise ModelError("Upstream returned an error object with HTTP 200; check the channel's model permissions, quota, and request parameters")
        if response.get("stop_reason") in {"max_tokens", "model_context_window_exceeded"}:
            raise ModelError("Model output truncated by the length limit; increase the output limit")
        if response.get("status") in {"failed", "incomplete"}:
            raise ModelError("Model output incomplete; check the output limit or try again later")
        expected = {"anthropic": ("content", "Anthropic Messages"),
                    "openai_responses": ("output", "OpenAI Responses"),
                    "openai_compatible": ("choices", "OpenAI Chat Completions")}
        field_name, label = expected[self.settings.provider]
        if not isinstance(response.get(field_name), list):
            detected = next((name for key, name in expected.values()
                             if key != field_name and isinstance(response.get(key), list)), None)
            if detected:
                raise ModelError(f"Protocol mismatch: current selection {label}, upstream returned {detected} format; please modify the channel protocol and test again")
            raise ModelError(f"{label} Response is missing {field_name} Array; please check the model inference API, and do not use the model list API")
        turn = Turn()
        pending_history = []
        provider = self.settings.provider
        if provider == "anthropic":
            blocks = copy.deepcopy(response["content"])
            pending_history.append({"role": "assistant", "content": blocks})
            for block in blocks:
                if block.get("type") == "text":
                    turn.text += block["text"]
                elif block.get("type") == "tool_use":
                    block["input"] = _arguments(block["input"])
                    turn.calls.append(ToolCall(block["id"], block["name"], block["input"]))
        elif provider == "openai_responses":
            items = response["output"]
            # Preserve reasoning/encrypted reasoning entries for the next turn.
            pending_history.extend(items)
            for item in items:
                if item.get("type") == "function_call":
                    turn.calls.append(ToolCall(item["call_id"], item["name"], _arguments(item["arguments"])))
                elif item.get("type") == "message":
                    turn.text += "\n".join(p.get("text", "") for p in item.get("content", [])
                                            if p.get("type") == "output_text")
        else:
            choice = response["choices"][0]
            if choice.get("finish_reason") == "length":
                raise ModelError("Model output truncated by the length limit; increase the output limit")
            if choice.get("finish_reason") == "content_filter":
                raise ModelError("Upstream content filter aborted this output; usage was recorded, no automatic retry")
            message = choice["message"]
            saved = {"role": "assistant", "content": message.get("content") or ""}
            if message.get("tool_calls"):
                saved["tool_calls"] = message["tool_calls"]
            # Some compatible reasoning providers require this field on tool turns.
            if "reasoning_content" in message:
                saved["reasoning_content"] = message["reasoning_content"]
            pending_history.append(saved)
            content = saved["content"]
            if isinstance(content, list):
                content = "\n".join(block["text"] for block in content if block.get("type") == "text")
            turn.text = content
            for call in message.get("tool_calls") or []:
                turn.calls.append(ToolCall(call["id"], call["function"]["name"],
                                           _arguments(call["function"]["arguments"])))
        if not isinstance(turn.text, str) or len(turn.text) > 32000 or len(turn.calls) > 4:
            raise ModelError("Model output exceeded this round's limit (max 4 tool calls)")
        if any(not isinstance(call.id, str) or not isinstance(call.name, str)
               or not call.name or len(call.id) > 200 or len(call.name) > 100 for call in turn.calls):
            raise ModelError("Model tool call index or name has an invalid format")
        ids = [call.id for call in turn.calls]
        if len(set(ids)) != len(ids) or any(not value for value in ids):
            raise ModelError("Invalid model tool call index")
        if not turn.text.strip() and not turn.calls:
            raise ModelError("Model returned no displayable text or tool calls; possibly reasoning content only; check the output limit and upstream model status")
        self.history.extend(pending_history)
        return turn

    def add_results(self, results: list[tuple[ToolCall, dict]]):
        if self.settings.provider == "anthropic":
            self.history.append({"role": "user", "content": [
                {"type": "tool_result", "tool_use_id": call.id,
                 "content": json.dumps(result, ensure_ascii=False)} for call, result in results]})
        elif self.settings.provider == "openai_responses":
            self.history.extend({"type": "function_call_output", "call_id": call.id,
                                 "output": json.dumps(result, ensure_ascii=False)} for call, result in results)
        else:
            self.history.extend({"role": "tool", "tool_call_id": call.id,
                                 "content": json.dumps(result, ensure_ascii=False)} for call, result in results)
