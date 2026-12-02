#!/usr/bin/env python3
"""Apply English translations to frontend sources, quote-safe.

Key insight: the original Chinese phrases never contain ASCII double quotes.
If a translation contains `"`, we cannot blindly insert it: inside a JS
double-quoted string or HTML attribute it must be escaped or swapped to
' or &quot;. Strategy per occurrence context:
 - Determine the delimiter used around the occurrence (" ' ` or HTML text).
 - If delimiter is ' or backtick: keep " as-is.
 - If delimiter is ": escape to \\".
 - If HTML attribute with double quotes: use &quot;.
 - In HTML text nodes: keep as-is.
Simplified robust rule: replace " with ' in all translations (UI strings;
apostrophes look natural in English), THEN escape remaining conflicts:
 - inside '...' JS strings an apostrophe would break it → use \\'.
We do context-aware replacement per occurrence.
"""
from __future__ import annotations
import json
import re
from pathlib import Path

ROOT = Path("/Users/piotr/ABLASTRA/creatorhub-farm")
TOOL_DIR = ROOT / "tools_translate"
CJK = r'\u4e00-\u9fff\u3400-\u4dbf'
HAS_CJK = re.compile(rf'[{CJK}]')
ALLOWED = (
    CJK
    + r'\u3000-\u303f'
    + r'\uff00-\uffef'
    + r' a-zA-Z0-9'
    + r'.,:;!?()_+\-=\\/@#$%^&*|\[\]~`"\'<>'
    + r'—–…·°'
)
SPLIT_RE = re.compile(rf'[^{ALLOWED}]+')

def extract(text: str) -> set[str]:
    out = set()
    for chunk in re.split(r'["\'`{}<>]', text):
        for piece in SPLIT_RE.split(chunk):
            s = piece.strip()
            if s and HAS_CJK.search(s):
                out.add(s)
    return out

def find_occurrences(text: str, phrase: str) -> list[tuple[int, str]]:
    """Return (start, delimiter) for each occurrence. Delimiter: " ' ` html"""
    out = []
    for m in re.finditer(re.escape(phrase), text):
        start = m.start()
        # scan back to nearest unescaped quote that opens this literal
        delim = "html"
        i = start - 1
        while i >= 0 and i >= start - 2000:
            ch = text[i]
            if ch == '"' and (i == 0 or text[i-1] != '\\'):
                delim = '"'
                break
            if ch == "'" and (i == 0 or text[i-1] != '\\'):
                delim = "'"
                break
            if ch == '`':
                delim = '`'
                break
            if ch in '\n;{(':
                break
            i -= 1
        out.append((start, delim))
    return out

def adapt_translation(tr: str, delim: str) -> str:
    if delim == '"':
        return tr.replace('"', '\\"')
    if delim == "'":
        return tr.replace("'", "\\'")
    # html text or attribute: quotes fine in text; attributes use &quot; rarely —
    # plain replacement keeps text safe since Chinese never had quotes.
    return tr

def apply_file(path: Path, mapping: dict[str, str]) -> int:
    text = path.read_text(encoding="utf-8")
    phrases = [p for p in extract(text) if p in mapping and mapping[p] != p]
    used = 0
    # longest first
    for zh in sorted(phrases, key=len, reverse=True):
        tr = mapping[zh]
        occ = find_occurrences(text, zh)
        if not occ:
            continue
        # replace from the end to keep offsets valid
        for start, delim in sorted(occ, key=lambda x: -x[0]):
            adapted = adapt_translation(tr, delim)
            text = text[:start] + adapted + text[start + len(zh):]
        used += 1
    path.write_text(text, encoding="utf-8")
    return used

def main():
    mapping = json.loads((TOOL_DIR / "translations.json").read_text(encoding="utf-8"))
    # normalize: strip None, ensure str
    mapping = {k: (v if isinstance(v, str) else k) for k, v in mapping.items()}
    total = 0
    targets = sorted(ROOT.glob("frontend/html/*.html")) + sorted(ROOT.glob("frontend/app/*.js"))
    for path in targets:
        used = apply_file(path, mapping)
        total += used
        print(f"  {used:4d} replaced  {path.relative_to(ROOT)}")
    print(f"TOTAL replaced: {total}")

if __name__ == "__main__":
    main()
