#!/usr/bin/env python3
"""Extract translatable UI strings from Python backend via AST.

- Full string literals only (no code fragments).
- Skip docstrings (first constant statement in module/class/function bodies).
- Skip literals whose source line looks like a browser selector or a marker
  tuple (those match Chinese page text / platform responses).
"""
from __future__ import annotations
import ast
import json
import re
from pathlib import Path

ROOT = Path("/Users/piotr/ABLASTRA/creatorhub-farm")
CJK = re.compile(r'[\u4e00-\u9fff\u3400-\u4dbf]')

# Lines where a literal is used as a browser selector / matcher for page text
SELECTOR_LINE = re.compile(
    r'get_by_text|get_by_role|get_by_label|get_by_placeholder|get_by_title|'
    r'text-is|has-text|text=|\.locator\(|\.contains\(|frame_locator|'
    r'wait_for_selector|query_selector|'
    r'_MARKERS|markers\b|MARKERS'
)
# Names that hold platform-response markers
MARKER_NAME = re.compile(r'marker|_markers$|MARKERS')

def docstring_nodes(tree: ast.AST) -> set[int]:
    """ids of ast.Constant nodes that are docstrings."""
    out: set[int] = set()
    for node in ast.walk(tree):
        if isinstance(node, (ast.Module, ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
            body = node.body
            if body and isinstance(body[0], ast.Expr) \
                    and isinstance(body[0].value, ast.Constant) \
                    and isinstance(body[0].value.value, str):
                out.add(id(body[0].value))
    return out

def main():
    phrases: set[str] = set()
    per_file: dict[str, int] = {}
    skipped_selectors = 0
    targets = [p for p in ROOT.glob("app/**/*.py") if ".venv" not in p.parts]
    for path in sorted(targets):
        src = path.read_text(encoding="utf-8", errors="replace")
        try:
            tree = ast.parse(src)
        except SyntaxError:
            continue
        lines = src.splitlines()
        docs = docstring_nodes(tree)
        found: set[str] = set()
        for node in ast.walk(tree):
            if not isinstance(node, ast.Constant) or not isinstance(node.value, str):
                continue
            if id(node) in docs:
                continue
            s = node.value
            if not CJK.search(s) or not s.strip():
                continue
            line_no = node.lineno
            line = lines[line_no - 1] if 0 < line_no <= len(lines) else ""
            if SELECTOR_LINE.search(line):
                # check parent context: also look at the line where the call starts
                parent_line = lines[max(0, line_no - 2):line_no]
                if any(SELECTOR_LINE.search(l) for l in parent_line):
                    skipped_selectors += 1
                    continue
                # literal inside a marker tuple name?
                continue
            # skip very long texts (likely platform payloads/raw dumps)
            if len(s) > 300:
                continue
            found.add(s.strip())
        if found:
            per_file[str(path.relative_to(ROOT))] = len(found)
            phrases |= found
    out = ROOT / "tools_translate"
    (out / "phrases_py.json").write_text(
        json.dumps(sorted(phrases), ensure_ascii=False, indent=0), encoding="utf-8")
    for k, v in sorted(per_file.items(), key=lambda x: -x[1])[:25]:
        print(f"  {v:5d}  {k}")
    print(f"files: {len(per_file)}, selector literals skipped: {skipped_selectors}")
    print(f"TOTAL unique phrases: {len(phrases)}")

if __name__ == "__main__":
    main()
