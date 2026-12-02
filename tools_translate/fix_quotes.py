#!/usr/bin/env python3
"""Fix double quotes inside JS string literals caused by translation."""
from __future__ import annotations
import re
from pathlib import Path

ROOT = Path("/Users/piotr/ABLASTRA/creatorhub-farm")
# "outer "Inner" outer" → escape the middle quotes when preceded by a
# non-delimiter char+space and followed by more string text before the
# real closing quote at the end of the literal.
BAD = re.compile(r'(?<=[a-zA-Z0-9,.:;!?())\u4e00-\u9fff]) "([A-Z][^"\n]{1,60}?)" ')

def fix_line(line: str) -> str:
    return BAD.sub(lambda m: ' \\"' + m.group(1) + '\\" ', line)

def main():
    changed = 0
    for path in sorted(ROOT.glob("frontend/app/*.js")):
        lines = path.read_text(encoding="utf-8").splitlines(keepends=True)
        out = []
        file_changed = False
        for ln in lines:
            fixed = fix_line(ln)
            if fixed != ln:
                file_changed = True
                changed += 1
            out.append(fixed)
        if file_changed:
            path.write_text("".join(out), encoding="utf-8")
            print(f"fixed: {path.name}")
    print(f"total lines fixed: {changed}")

if __name__ == "__main__":
    main()
