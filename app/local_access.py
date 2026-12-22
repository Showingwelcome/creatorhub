"""Lightweight boundaries for a single-user workbench. Optional shared password."""
from __future__ import annotations

import hashlib
import hmac
import os
from ipaddress import ip_address
from urllib.parse import urlsplit

from fastapi import Request
from fastapi.responses import JSONResponse, RedirectResponse


def loopback(host: str) -> bool:
    host = str(host or "").strip("[]").lower()
    if host == "localhost":
        return True
    try:
        address = ip_address(host)
        return address.is_loopback or bool(
            getattr(address, "ipv4_mapped", None) and address.ipv4_mapped.is_loopback)
    except ValueError:
        return False


def local_request(request: Request) -> bool:
    # Both the peer and Host matter: a DNS-rebinding Host or a local reverse
    # proxy does not turn an arbitrary remote page into the local workbench.
    return bool(request.client and loopback(request.client.host)
                and loopback(request.url.hostname or ""))


def panel_password() -> str:
    return os.environ.get("CREATORHUB_PASSWORD", "").strip()


def session_token(password: str) -> str:
    return hmac.new(password.encode(), b"creatorhub-session", hashlib.sha256).hexdigest()


def session_ok(request: Request) -> bool:
    password = panel_password()
    if not password:
        return True
    cookie = request.cookies.get("creatorhub_session", "")
    expected = session_token(password)
    return len(cookie) == len(expected) and hmac.compare_digest(cookie, expected)


def _same_origin(request: Request, value: str) -> bool:
    try:
        origin, target = urlsplit(value), urlsplit(str(request.url))
        def identity(url):
            return (url.scheme, (url.hostname or "").lower(),
                    url.port or (443 if url.scheme == "https" else 80))
        same_host = (origin.hostname or "").lower() == (target.hostname or "").lower()
        return (not origin.username and not origin.password
                and origin.scheme in {"http", "https"}
                and origin.path in {"", "/"} and not origin.query and not origin.fragment
                and same_host
                and (identity(origin) == identity(target)
                     or (origin.scheme == "https" and target.scheme == "http")))
    except ValueError:
        return False


class LocalAccessMiddleware:
    """Protect local data/actions, without users, passwords, sessions or roles.

    When CREATORHUB_ALLOW_REMOTE=1, requests from any address are accepted
    (e.g. when deployed behind a tunnel or platform proxy such as Railway).
    Same-origin protection for API calls still applies.
    """
    def __init__(self, app):
        self.app = app
        self.allow_remote = str(os.environ.get("CREATORHUB_ALLOW_REMOTE", "")).strip() in {"1", "true", "yes"}

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        request = Request(scope, receive=receive)
        path = scope.get("path", "")
        api = path == "/api" or path.startswith("/api/")
        error = None
        try:
            if self.allow_remote:
                valid_local = len(request.headers.getlist("host")) == 1
                request.url.port
            else:
                valid_local = local_request(request) and len(request.headers.getlist("host")) == 1
                request.url.port
        except ValueError:
            valid_local = False
        if not valid_local:
            error = ("Remote access is enabled but the request headers are abnormal; for local deployment, access via 127.0.0.1 or localhost"
                     if self.allow_remote
                     else "The workbench is for local use only; please access it via 127.0.0.1 or localhost")
        elif api and (request.headers.get("sec-fetch-site", "") in {"cross-site", "same-site"}
                      or ("origin" in request.headers and not _same_origin(request, request.headers["origin"]))):
            error = "Please initiate the request from a same-origin CreatorHub page"
        if error:
            await JSONResponse({"detail": error}, status_code=403,
                               headers={"Cache-Control": "no-store"})(scope, receive, send)
            return
        if panel_password() and path not in {"/health", "/login"} and not session_ok(request):
            if api:
                await JSONResponse({"detail": "Login required"}, status_code=401,
                                   headers={"Cache-Control": "no-store"})(scope, receive, send)
            else:
                await RedirectResponse("/login", status_code=303)(scope, receive, send)
            return

        async def secure_send(message):
            if message["type"] == "http.response.start":
                headers = list(message.get("headers", []))
                headers += [(b"x-content-type-options", b"nosniff"),
                            (b"x-frame-options", b"DENY"),
                            (b"referrer-policy", b"no-referrer")]
                if not path.startswith("/static/"):
                    headers = [(k, v) for k, v in headers if k.lower() != b"cache-control"]
                    headers.append((b"cache-control", b"no-store"))
                message = {**message, "headers": headers}
            await send(message)
        # Pure ASGI: do not buffer media, exports or SSE streams.
        await self.app(scope, receive, secure_send)
