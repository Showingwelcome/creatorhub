#!/usr/bin/env python3
"""Apply English translations to JSX sources, quote-safe (same proven logic
as the HTML/JS applier, tuned for JSX text nodes and string literals)."""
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

def find_delim(text: str, start: int) -> str:
    """Delimiter of the literal containing position start."""
    i = start - 1
    while i >= 0 and i >= start - 2000:
        ch = text[i]
        if ch == '"' and (i == 0 or text[i-1] != '\\'):
            return '"'
        if ch == "'" and (i == 0 or text[i-1] != '\\'):
            return "'"
        if ch == '`':
            return '`'
        if ch in '\n;{(':
            return "html"
        i -= 1
    return "html"

def adapt(tr: str, delim: str) -> str:
    if delim == '"':
        return tr.replace('"', '\\"')
    if delim == "'":
        return tr.replace("'", "\\'")
    return tr

def apply_file(path: Path, mapping: dict[str, str]) -> int:
    text = path.read_text(encoding="utf-8")
    phrases = [p for p in extract(text) if p in mapping and mapping[p] != p]
    used = 0
    for zh in sorted(phrases, key=len, reverse=True):
        tr = mapping[zh]
        occ = [m.start() for m in re.finditer(re.escape(zh), text)]
        if not occ:
            continue
        for start in sorted(occ, reverse=True):
            delim = find_delim(text, start)
            text = text[:start] + adapt(tr, delim) + text[start + len(zh):]
        used += 1
    path.write_text(text, encoding="utf-8")
    return used

def main():
    mapping = json.loads((TOOL_DIR / "translations_jsx.json").read_text(encoding="utf-8"))
    mapping = {k: (v if isinstance(v, str) else k) for k, v in mapping.items()}
    total = 0
    targets = list(ROOT.glob("frontend/*.jsx")) + list(ROOT.glob("frontend/matrix/*.jsx"))
    for path in sorted(targets):
        used = apply_file(path, mapping)
        total += used
        print(f"  {used:4d} replaced  {path.relative_to(ROOT)}")
    print(f"TOTAL replaced: {total}")

if __name__ == "__main__":
    main()
