"""CreatorHub ASGI 服务入口：负责中间件、生命周期、静态资源与子路由装配。"""
from __future__ import annotations

import mimetypes

from fastapi import FastAPI, Form, HTTPException, Request
from fastapi.exception_handlers import http_exception_handler
from fastapi.responses import HTMLResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles

from . import runtime
from .display_errors import display_error
from .api import register_routes
from .local_access import LocalAccessMiddleware, panel_password, session_ok, session_token
from .logging_setup import RequestLoggingMiddleware
from .services.lifecycle import lifespan

WEB_DIR = runtime.WEB_DIR

# Windows 注册表常被第三方编辑器改写为非标准 Content Type（如 .css -> application/x-css、
# .js -> text/plain），配合 nosniff 会被浏览器拒载；启动时显式锁定标准 Web/媒体 MIME 映射。
_STANDARD_MIME_TYPES: tuple[tuple[str, str], ...] = (
    (".css", "text/css"),
    (".js", "text/javascript"),
    (".mjs", "text/javascript"),
    (".html", "text/html"),
    (".htm", "text/html"),
    (".json", "application/json"),
    (".svg", "image/svg+xml"),
    (".ico", "image/x-icon"),
    (".png", "image/png"),
    (".jpg", "image/jpeg"),
    (".jpeg", "image/jpeg"),
    (".gif", "image/gif"),
    (".webp", "image/webp"),
    (".avif", "image/avif"),
    (".woff", "font/woff"),
    (".woff2", "font/woff2"),
    (".ttf", "font/ttf"),
    (".wasm", "application/wasm"),
    (".txt", "text/plain"),
    (".mp4", "video/mp4"),
    (".webm", "video/webm"),
    (".mov", "video/quicktime"),
    (".mp3", "audio/mpeg"),
    (".m4a", "audio/mp4"),
)


def _ensure_standard_mime_types() -> None:
    for ext, media_type in _STANDARD_MIME_TYPES:
        mimetypes.add_type(media_type, ext, strict=True)


async def _display_http_exception(request: Request, exc: HTTPException):
    if isinstance(exc.detail, str):
        detail = display_error(exc.detail)
        if detail != exc.detail:
            exc = HTTPException(exc.status_code, detail, headers=exc.headers)
    return await http_exception_handler(request, exc)


def create_app() -> FastAPI:
    """装配本地 FastAPI 应用实例（导入阶段不启动浏览器或后台协程）。"""
    _ensure_standard_mime_types()
    application = FastAPI(title="CreatorHub", lifespan=lifespan)
    application.add_middleware(LocalAccessMiddleware)
    application.add_middleware(RequestLoggingMiddleware, cfg_getter=lambda: runtime.cfg)
    application.add_exception_handler(HTTPException, _display_http_exception)
    register_routes(application)

    @application.get("/login", response_class=HTMLResponse)
    def login_page(request: Request, error: str = ""):
        if panel_password() and session_ok(request):
            return RedirectResponse("/", status_code=303)
        message = "Złe hasło." if error else ""
        return HTMLResponse(_login_html(message))

    @application.post("/login")
    def login_submit(password: str = Form("")):
        expected = panel_password()
        if not expected or password != expected:
            return RedirectResponse("/login?error=1", status_code=303)
        response = RedirectResponse("/", status_code=303)
        response.set_cookie(
            "creatorhub_session",
            session_token(expected),
            max_age=60 * 60 * 24 * 30,
            httponly=True,
            secure=True,
            samesite="lax",
            path="/",
        )
        return response

    application.mount("/static", StaticFiles(directory=str(WEB_DIR)), name="static")
    return application


def _login_html(message: str) -> str:
    note = f"<p class=\"err\">{message}</p>" if message else ""
    return f"""<!doctype html>
<html lang="pl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>CreatorHub</title>
<style>
body{{margin:0;min-height:100vh;display:grid;place-items:center;background:#12141a;color:#f4f1ea;font:16px/1.4 system-ui}}
form{{width:min(360px,92vw);display:grid;gap:12px;padding:28px;border:1px solid #2c3140;border-radius:16px;background:#1b1e27}}
h1{{margin:0;font-size:22px}}
input{{font:inherit;padding:12px 14px;border-radius:10px;border:1px solid #3a4154;background:#0f1116;color:inherit}}
button{{font:inherit;padding:12px 14px;border:0;border-radius:10px;background:#efe7d6;color:#1b1e27;cursor:pointer}}
.err{{margin:0;color:#ffb4b4}}
</style></head><body>
<form method="post" action="/login">
<h1>CreatorHub</h1>
{note}
<input type="password" name="password" placeholder="Hasło" autofocus autocomplete="current-password" required>
<button type="submit">Wejdź</button>
</form></body></html>"""


app = create_app()
