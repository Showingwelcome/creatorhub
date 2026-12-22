"""Keep headed Chrome from starting when Linux has no X server.

Patchright rewrites Chrome's "Missing X server" log into
"headed browser without having a XServer". That happens only when a headed
browser is launched on Linux with DISPLAY unset. macOS and Windows do not use
an X11 DISPLAY for a local GUI session.

If DISPLAY is missing on Linux, start Xvfb when it is installed and pass that
display to the browser process. The Patchright driver is already running and
does not see later os.environ changes, so the launch env has to carry DISPLAY.
If Xvfb cannot be started, callers must launch headless instead of a bare
headed Chrome.
"""
from __future__ import annotations

import logging
import os
import shutil
import socket
import subprocess
import sys
import threading
import time

log = logging.getLogger("creatorhub.browser")

_lock = threading.Lock()
_xvfb_proc: subprocess.Popen | None = None
_virtual_display: str | None = None


def linux_needs_x_display() -> bool:
    return sys.platform.startswith("linux")


def ensure_headed_display() -> bool:
    """Return True when a headed browser can open without an X server error."""
    if not linux_needs_x_display():
        return True
    if os.environ.get("DISPLAY", "").strip():
        return True
    return _start_xvfb()


def launch_env_override() -> dict[str, str] | None:
    """Browser env after this process started a virtual display, else None."""
    display = _virtual_display
    if not display or os.environ.get("DISPLAY") != display:
        return None
    env = {key: value for key, value in os.environ.items() if isinstance(value, str)}
    env["DISPLAY"] = display
    return env


def _x_socket_live(socket_path: str) -> bool:
    if not os.path.exists(socket_path):
        return False
    probe = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
    try:
        probe.settimeout(0.2)
        probe.connect(socket_path)
        return True
    except OSError:
        return False
    finally:
        probe.close()


def _start_xvfb() -> bool:
    global _xvfb_proc, _virtual_display
    with _lock:
        if os.environ.get("DISPLAY", "").strip():
            return True
        if (
            _virtual_display
            and _xvfb_proc is not None
            and _xvfb_proc.poll() is None
        ):
            os.environ["DISPLAY"] = _virtual_display
            return True
        xvfb = shutil.which("Xvfb")
        if not xvfb:
            log.warning(
                "DISPLAY is unset and Xvfb is not installed; "
                "headed Chrome will not be launched"
            )
            return False
        display = ":99"
        socket_path = "/tmp/.X11-unix/X99"
        if _x_socket_live(socket_path):
            os.environ["DISPLAY"] = display
            _virtual_display = display
            log.info("Reusing Xvfb socket %s for headed Chrome", socket_path)
            return True
        try:
            proc = subprocess.Popen(
                [xvfb, display, "-screen", "0", "1280x800x24",
                 "-nolisten", "tcp", "-ac"],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                start_new_session=True,
            )
        except OSError:
            log.warning(
                "Xvfb failed to start; headed Chrome will not be launched",
                exc_info=True,
            )
            return False
        deadline = time.monotonic() + 2.0
        while time.monotonic() < deadline:
            if proc.poll() is not None:
                log.warning(
                    "Xvfb exited early; headed Chrome will not be launched"
                )
                return False
            if os.path.exists(socket_path):
                os.environ["DISPLAY"] = display
                _xvfb_proc = proc
                _virtual_display = display
                log.info("Started Xvfb on %s for headed Chrome", display)
                return True
            time.sleep(0.05)
        try:
            proc.terminate()
        except OSError:
            pass
        log.warning(
            "Xvfb did not create %s; headed Chrome will not be launched",
            socket_path,
        )
        return False
