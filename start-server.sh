#!/bin/sh
set -eu
cd "$(dirname "$0")"
export DEBIAN_FRONTEND=noninteractive
PY="python"
if [ -x .venv/bin/python ]; then
  PY=".venv/bin/python"
fi

mkdir -p data
bytes=0
if [ -f data/creatorhub.db ]; then
  bytes=$(wc -c < data/creatorhub.db | tr -d ' ')
fi
if [ "$bytes" -lt 100000 ] && [ -f seed/creatorhub.snapshot ]; then
  cp seed/creatorhub.snapshot data/creatorhub.db
  rm -f data/creatorhub.db-wal data/creatorhub.db-shm
fi

if ! "$PY" -c "from patchright.sync_api import sync_playwright
p=sync_playwright().start()
b=p.chromium.launch(headless=True)
b.close()
p.stop()" >/tmp/chrome-check.log 2>&1; then
  "$PY" -m patchright install-deps chromium
  "$PY" -m patchright install chromium
fi

exec "$PY" -m uvicorn app.main:app --host 0.0.0.0 --port "${PORT:-8080}" --proxy-headers --forwarded-allow-ips='*' --no-access-log
