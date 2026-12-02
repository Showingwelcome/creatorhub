#!/usr/bin/env python3
"""Apply English translations to Python backend, line-batch and safe.

Strategy per file:
1. AST-parse to find CJK literals (skip docstrings, skip selector lines).
2. Group edits by line; replace values LONGEST-FIRST in that line, each
   exactly once (dedupe identical values in one line).
3. Translations are sanitized: ASCII ' -> typographic ' (avoids f-string
   backslash errors and quote breakage); embedded quotes re-escaped for the
   target quote char; newlines -> \\n.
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
    r'text-is|has-text|\.locator\(|\.contains\(|frame_locator|'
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

def sanitize(tr: str) -> str:
    """Make a translation safe to embed in a double-quoted Python literal."""
    s = tr.replace("'", "\u2019")          # ASCII apostrophe -> typographic
    return s

def make_literal(s: str, quote: str) -> str:
    body = s.replace('\\', '\\\\').replace(quote, '\\' + quote)
    body = body.replace('\n', '\\n').replace('\r', '\\r').replace('\t', '\\t')
    return f"{quote}{body}{quote}"

def apply_file(path: Path, mapping: dict[str, str]) -> tuple[int, int]:
    src = path.read_text(encoding="utf-8")
    try:
        tree = ast.parse(src)
    except SyntaxError:
        return 0, 0
    docs = docstring_ids(tree)
    lines = src.splitlines(keepends=True)
    # per-line: dict value -> sanitized translation
    line_edits: dict[int, dict[str, str]] = {}
    replaced = 0
    skipped = 0
    for node in ast.walk(tree):
        if not isinstance(node, ast.Constant) or not isinstance(node.value, str):
            continue
        if id(node) in docs:
            continue
        s = node.value
        if not CJK.search(s) or not s.strip():
            continue
        tr = mapping.get(s.strip())
        if tr is None or tr == s.strip():
            continue
        line_idx = node.lineno - 1
        if not (0 <= line_idx < len(lines)):
            continue
        line = lines[line_idx]
        if SELECTOR_LINE.search(line):
            ctx = "".join(lines[max(0, line_idx - 3):line_idx + 1])
            if SELECTOR_LINE.search(ctx):
                continue
        # must be quoted in the line (either quote style)
        if f'"{s}"' not in line and f"'{s}'" not in line:
            skipped += 1
            continue
        # prefer the quote style actually used in the line
        if f'"{s}"' in line:
            needle, quote = f'"{s}"', '"'
        else:
            needle, quote = f"'{s}'", "'"
        edits = line_edits.setdefault(line_idx, {})
        # dedupe: replace each distinct value once per line
        if s in edits:
            continue
        edits[s] = sanitize(tr)
        replaced += 1
    # apply: per line, longest value first, sequential replace
    for line_idx, edits in line_edits.items():
        line = lines[line_idx]
        for s in sorted(edits, key=len, reverse=True):
            tr = edits[s]
            if f'"{s}"' in line:
                line = line.replace(f'"{s}"', make_literal(tr, '"'), 1)
            elif f"'{s}'" in line:
                line = line.replace(f"'{s}'", make_literal(tr, "'"), 1)
        lines[line_idx] = line
    if line_edits:
        path.write_text("".join(lines), encoding="utf-8")
    return replaced, skipped

def main():
    mapping = json.loads((TOOL_DIR / "translations_py.json").read_text(encoding="utf-8"))
    mapping = {k: (v if isinstance(v, str) else k) for k, v in mapping.items()}
    total = 0
    skipped_total = 0
    files_changed = 0
    targets = [p for p in ROOT.glob("app/**/*.py") if ".venv" not in p.parts]
    for path in sorted(targets):
        n, sk = apply_file(path, mapping)
        if n:
            files_changed += 1
            total += n
        skipped_total += sk
    print(f"files changed: {files_changed}, replaced: {total}, skipped: {skipped_total}")

if __name__ == "__main__":
    main()
