#!/usr/bin/env python3
"""Apply English translations to Python backend files, AST-guided and safe.

Uses AST to locate each CJK literal; replaces the literal's value in source
using exact segment matching. Escapes are handled by generating a Python
literal representation (repr-like) preserving the original quote style.
"""
from __future__ import annotations
import ast
import json
import re
from pathlib import Path

ROOT = Path("/Users/piotr/ABLASTRA/creatorhub-farm")
TOOL_DIR = ROOT / "tools_translate"
CJK = re.compile(r'[\u4e00-\u9fff\u3400-\u4dbf]')

SELECTOR_LINE = re.compile(
    r'get_by_text|get_by_role|get_by_label|get_by_placeholder|get_by_title|'
    r'text-is|has-text|text=|\.locator\(|\.contains\(|frame_locator|'
    r'wait_for_selector|query_selector|_MARKERS|markers\b'
)

def docstring_ids(tree: ast.AST) -> set[int]:
    out: set[int] = set()
    for node in ast.walk(tree):
        if isinstance(node, (ast.Module, ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
            body = node.body
            if body and isinstance(body[0], ast.Expr) \
                    and isinstance(body[0].value, ast.Constant) \
                    and isinstance(body[0].value.value, str):
                out.add(id(body[0].value))
    return out

def make_literal(s: str, quote: str) -> str:
    """Python source literal for s using the given quote char."""
    body = s.replace('\\', '\\\\').replace(quote, '\\' + quote)
    body = body.replace('\n', '\\n').replace('\r', '\\r').replace('\t', '\\t')
    return f"{quote}{body}{quote}"

def apply_file(path: Path, mapping: dict[str, str]) -> int:
    src = path.read_text(encoding="utf-8")
    try:
        tree = ast.parse(src)
    except SyntaxError:
        return 0
    docs = docstring_ids(tree)
    lines = src.splitlines(keepends=True)
    replaced = 0
    # collect edits: (line_no, col_offset, end_col_offset, old, new)
    edits = []
    for node in ast.walk(tree):
        if not isinstance(node, ast.Constant) or not isinstance(node.value, str):
            continue
        if id(node) in docs:
            continue
        s = node.value
        if not CJK.search(s):
            continue
        tr = mapping.get(s.strip())
        if tr is None or tr == s.strip():
            continue
        line_idx = node.lineno - 1
        line = lines[line_idx] if 0 <= line_idx < len(lines) else ""
        if SELECTOR_LINE.search(line):
            # walk back up to 3 lines for multi-line selector calls
            ctx = "".join(lines[max(0, line_idx - 3):line_idx + 1])
            if SELECTOR_LINE.search(ctx):
                continue
        # replace textually: find the old literal's exact source segment
        seg = lines[line_idx][node.col_offset:node.end_col_offset] if len(lines) > line_idx else ""
        if not (seg.startswith(('"', "'")) and seg.endswith(('"', "'"))):
            continue
        quote = seg[0]
        new_seg = make_literal(tr, quote)
        edits.append((line_idx, node.col_offset, node.end_col_offset, new_seg))
        replaced += 1
    # apply edits bottom-up
    for line_idx, col_start, col_end, new_seg in sorted(edits, key=lambda e: (-e[0], -e[1])):
        ln = lines[line_idx]
        lines[line_idx] = ln[:col_start] + new_seg + ln[col_end:]
    if edits:
        path.write_text("".join(lines), encoding="utf-8")
    return replaced

def main():
    mapping = json.loads((TOOL_DIR / "translations_py.json").read_text(encoding="utf-8"))
    mapping = {k: (v if isinstance(v, str) else k) for k, v in mapping.items()}
    total = 0
    targets = [p for p in ROOT.glob("app/**/*.py") if ".venv" not in p.parts]
    files_changed = 0
    for path in sorted(targets):
        n = apply_file(path, mapping)
        if n:
            files_changed += 1
            total += n
    print(f"files changed: {files_changed}, literals replaced: {total}")

if __name__ == "__main__":
    main()
