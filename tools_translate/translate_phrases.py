#!/usr/bin/env python3
"""Translate extracted Chinese UI phrases to English via GLM Flash (with cache & resume).

Small batches + parallel workers + concurrent timeout handling.
"""
from __future__ import annotations
import concurrent.futures as cf
import json
import os
import ssl
import time
import urllib.request
from pathlib import Path

ROOT = Path("/Users/piotr/ABLASTRA/creatorhub-farm")
TOOL_DIR = ROOT / "tools_translate"
PHRASES = TOOL_DIR / "phrases.json"
CACHE = TOOL_DIR / "translations.json"
BATCH = 25
WORKERS = 4

API_URL = "https://openuncensored.com/api/v1/chat/completions"
API_KEY = os.environ.get("OU_API_KEY") or "ou-cus_VaiCpXbAJmJK2s-311e5fa8e9b22cb1cea039a45507c749eb2ba104"
MODEL = "glm-5.3-flash-uncensored"

SYSTEM = (
    "You translate Chinese UI strings from a social-media account-farming dashboard to natural, concise English. "
    "Return ONLY a JSON object mapping each exact input string to its English translation. "
    "Keep placeholders like {nick}, %s, {n}, numbers, and platform names intact. "
    "Do not add commentary. If a string is already English, map it to itself."
)

def _ssl_context() -> ssl.SSLContext:
    try:
        import certifi
        return ssl.create_default_context(cafile=certifi.where())
    except ImportError:
        return ssl.create_default_context()

_CTX = _ssl_context()

def call_api(batch: list[str], retries: int = 4) -> dict[str, str]:
    payload = json.dumps({
        "model": MODEL,
        "messages": [
            {"role": "system", "content": SYSTEM},
            {"role": "user", "content": json.dumps(batch, ensure_ascii=False)},
        ],
        "temperature": 0.1,
        "stream": False,
    }).encode()
    last_err = None
    for attempt in range(retries):
        try:
            req = urllib.request.Request(
                API_URL, data=payload, method="POST",
                headers={"Authorization": f"Bearer {API_KEY}", "Content-Type": "application/json"})
            with urllib.request.urlopen(req, timeout=120, context=_CTX) as resp:
                data = json.loads(resp.read().decode())
            content = data["choices"][0]["message"]["content"].strip()
            if content.startswith("```"):
                content = content.split("\n", 1)[1].rsplit("```", 1)[0]
            mapping = json.loads(content)
            if isinstance(mapping, dict):
                return mapping
            raise ValueError("non-dict response")
        except Exception as exc:
            last_err = exc
            time.sleep(2 * (attempt + 1))
    raise RuntimeError(f"API failed: {last_err}")

def main():
    phrases: list[str] = json.loads(PHRASES.read_text(encoding="utf-8"))
    cache: dict[str, str] = {}
    if CACHE.exists():
        cache = json.loads(CACHE.read_text(encoding="utf-8"))
        print(f"cache: {len(cache)} existing", flush=True)
    todo = [p for p in phrases if p not in cache]
    print(f"todo: {len(todo)} / {len(phrases)}", flush=True)
    if not todo:
        return
    batches = [todo[i:i + BATCH] for i in range(0, len(todo), BATCH)]
    print(f"batches: {len(batches)} x {BATCH}, workers={WORKERS}", flush=True)

    done_count = 0
    failed_batches: list[int] = []
    with cf.ThreadPoolExecutor(max_workers=WORKERS) as pool:
        futures = {pool.submit(call_api, b): i for i, b in enumerate(batches)}
        for fut in cf.as_completed(futures):
            idx = futures[fut]
            try:
                mapping = fut.result()
                for k, v in mapping.items():
                    if isinstance(v, str):
                        cache[k] = v
                for p in batches[idx]:
                    cache.setdefault(p, p)
            except Exception as exc:
                failed_batches.append(idx)
                print(f"  batch {idx} FAILED: {exc}", flush=True)
            done_count += 1
            if done_count % 10 == 0 or done_count == len(batches):
                CACHE.write_text(json.dumps(cache, ensure_ascii=False, indent=0), encoding="utf-8")
                print(f"  progress {done_count}/{len(batches)} batches, cache={len(cache)}", flush=True)
    CACHE.write_text(json.dumps(cache, ensure_ascii=False, indent=0), encoding="utf-8")
    missing = [p for p in phrases if p not in cache]
    print(f"done. cache={len(cache)}, failed_batches={len(failed_batches)}, missing={len(missing)}", flush=True)
    if missing:
        (TOOL_DIR / "missing.json").write_text(
            json.dumps(missing, ensure_ascii=False, indent=0), encoding="utf-8")

if __name__ == "__main__":
    main()
