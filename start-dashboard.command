#!/bin/bash
# CreatorHub dashboard — start na porcie 8001 (port 8000 zajmuje ablustra-engine)
cd "$(dirname "$0")"
echo "[CreatorHub] Uruchamiam dashboard na http://127.0.0.1:8001"
exec .venv/bin/python -m uvicorn app.main:app --host 127.0.0.1 --port 8001 --no-access-log
