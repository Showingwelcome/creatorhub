#!/usr/bin/env python3
"""Extract unique Chinese-containing phrases from frontend sources for translation."""
from __future__ import annotations
import json
import re
from pathlib import Path

ROOT = Path("/Users/piotr/ABLASTRA/creatorhub-farm")
CJK = r'\u4e00-\u9fff\u3400-\u4dbf'
# Characters allowed inside a UI phrase (kept together as one unit).
ALLOWED = (
    CJK
    + r'\u3000-\u303f'          # CJK punctuation 、。《》
    + r'\uff00-\uffef'          # fullwidth forms ！？：（）
    + r' a-zA-Z0-9'
    + r'.,:;!?()_+\-=\\/@#$%^&*|\[\]~`"\'<>'
    + r'—–…·°'
)
SPLIT_RE = re.compile(rf'[^{ALLOWED}]+')

def extract(text: str) -> set[str]:
    out = set()
    # Never translate across string/code boundaries: split on quotes, braces, <>.
    for chunk in re.split(r'["\'`{}<>]', text):
        for piece in SPLIT_RE.split(chunk):
            s = piece.strip()
            if s and re.search(rf'[{CJK}]', s):
                out.add(s)
    return out

def main():
    phrases: set[str] = set()
    per_file: dict[str, int] = {}
    targets = sorted(ROOT.glob("frontend/html/*.html")) + sorted(ROOT.glob("frontend/app/*.js"))
    for path in targets:
        text = path.read_text(encoding="utf-8")
        found = extract(text)
        per_file[str(path.relative_to(ROOT))] = len(found)
        phrases |= found
    out = ROOT / "tools_translate"
    out.mkdir(exist_ok=True)
    (out / "phrases.json").write_text(
        json.dumps(sorted(phrases), ensure_ascii=False, indent=0), encoding="utf-8")
    print(f"files: {len(per_file)}")
    for k, v in sorted(per_file.items(), key=lambda x: -x[1]):
        print(f"  {v:5d}  {k}")
    print(f"TOTAL unique phrases: {len(phrases)}")

if __name__ == "__main__":
    main()
