"""单条文案多格式导出（TXT / Markdown / SRT / JSON）、Sidecar 文件同步落盘与批量 Excel 总表生成。"""
from __future__ import annotations

from datetime import datetime
from io import BytesIO
import json
from pathlib import Path
import re
from typing import Any, Sequence

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

from app.ai_copywriting import PLATFORM_LABELS
from app.models import ContentTranscript
from app.reporting import (
    REPORT_MIME,
    _configure_workbook,
    _local_hyperlink_formula,
    _local_path_text,
    _text,
)

from .config import find_analysis_preset
from .media_prep import expand_coarse_segments, split_text_into_timed_segments

_SAFE_FILENAME_RE = re.compile(r'[<>:"/\\|?*\x00-\x1f]+')


def _parse_json_safe(raw: str, default: Any) -> Any:
    try:
        val = json.loads(raw or "")
        return val if isinstance(val, type(default)) else default
    except Exception:
        return default


def format_srt_timestamp(seconds: float) -> str:
    ms_total = max(0, int(round(float(seconds or 0.0) * 1000)))
    hours, rem = divmod(ms_total, 3_600_000)
    minutes, rem = divmod(rem, 60_000)
    secs, millis = divmod(rem, 1000)
    return f"{hours:02d}:{minutes:02d}:{secs:02d},{millis:03d}"


def format_short_time(seconds: float) -> str:
    s = max(0, int(round(float(seconds or 0.0))))
    m, rem = divmod(s, 60)
    h, m = divmod(m, 60)
    return f"{h:02d}:{m:02d}:{rem:02d}" if h > 0 else f"{m:02d}:{rem:02d}"


def _synthesize_segments_from_text(text: str, total_duration: float = 0.0) -> list[dict[str, Any]]:
    raw_parts = re.split(r"(?<=[。！？!?；;\n])", (text or "").strip())
    lines: list[str] = []
    for p in raw_parts:
        clean = p.strip()
        if not clean:
            continue
        while len(clean) > 34:
            lines.append(clean[:34])
            clean = clean[34:].strip()
        if clean:
            lines.append(clean)
    if not lines:
        return []
    total = max(float(total_duration or 0.0), len(lines) * 2.8)
    step = total / len(lines)
    return [
        {
            "start": round(idx * step, 2),
            "end": round((idx + 1) * step, 2),
            "text": line,
        }
        for idx, line in enumerate(lines)
    ]


def render_transcript_srt(rec: ContentTranscript) -> str:
    """将记录分段渲染为标准 SubRip (.srt) 字幕文本，可直接导入剪映 / Premiere。"""
    raw_segments: list[dict[str, Any]] = _parse_json_safe(rec.segments_json, [])
    segments = expand_coarse_segments(raw_segments, total_duration=float(rec.duration_seconds or 0.0))
    if not segments:
        fallback = (rec.polished_text or rec.raw_transcript or rec.visual_ocr_text or rec.title or "").strip()
        segments = split_text_into_timed_segments(fallback, duration=float(rec.duration_seconds or 0.0))

    blocks: list[str] = []
    seq = 1
    for seg in segments:
        txt = str(seg.get("text") or "").strip()
        if not txt:
            continue
        st = max(0.0, float(seg.get("start") or 0.0))
        ed = max(st + 0.5, float(seg.get("end") or (st + 2.5)))
        blocks.append(f"{seq}\n{format_srt_timestamp(st)} --> {format_srt_timestamp(ed)}\n{txt}")
        seq += 1
    return "\n\n".join(blocks) + ("\n" if blocks else "")


def render_transcript_markdown(rec: ContentTranscript) -> str:
    """生成结构清晰、对人类阅读与本地 Codex / Claude Code / Obsidian 友好的标准 Markdown。"""
    pf_label = PLATFORM_LABELS.get(rec.platform, rec.platform or "General")
    preset = find_analysis_preset(rec.analysis_preset)
    structured: dict[str, Any] = _parse_json_safe(rec.structured_json, {})
    segments: list[dict[str, Any]] = expand_coarse_segments(
        _parse_json_safe(rec.segments_json, []),
        total_duration=float(rec.duration_seconds or 0.0),
    )

    extract_label = {
        "subtitle_native": "Direct native subtitle reading (zero cost)",
        "asr_api": f"语音转写 API ({rec.asr_model or 'ASR'})",
        "multimodal_llm": f"多模态直出 ({rec.llm_model or 'LLM'})",
        "ocr_vlm": "Multimodal visual frame extraction (OCR/VLM)",
        "metadata_only": "Original work description text",
    }.get(rec.extract_source, rec.extract_source or "Auto-extract")

    heading = (rec.title or "").splitlines()[0].strip()[:80] if rec.title else f"{pf_label}作品文案拆解 #{rec.id}"
    lines = [
        f"# {heading}",
        "",
        f"- **平台**：{pf_label} (`{rec.platform}`)",
        f"- **来源**：`{rec.source_kind}:{rec.source_id}`" + (f" · 作品 ID `{rec.item_key}`" if rec.item_key else ""),
    ]
    if rec.author_name:
        lines.append(f"- **作者**：{rec.author_name}")
    if rec.duration_seconds > 0:
        lines.append(f"- **时长**：{format_short_time(rec.duration_seconds)} ({round(rec.duration_seconds, 1)}s)")
    lines.append(f"- **提取通道**：{extract_label}")
    lines.append(f"- **分析预设**：{preset.name} (`{rec.analysis_preset}`)" + (f" · 模型 `{rec.llm_model}`" if rec.llm_model else ""))
    if rec.local_media_path:
        lines.append(f"- **本地媒体**：`{rec.local_media_path}`")
    if rec.finished_at or rec.updated_at:
        ts = (rec.finished_at or rec.updated_at).strftime("%Y-%m-%d %H:%M:%S UTC")
        lines.append(f"- **提取时间**：{ts}")

    if rec.title and len(rec.title.strip()) > 0:
        lines.extend(["", "## Original Work Title / Description", "", rec.title.strip()])

    if rec.polished_text.strip():
        lines.extend(["", "## Proofread Copy", "", rec.polished_text.strip()])

    # 结构化 AI 拆解
    has_structured = any(
        bool(structured.get(k))
        for k in ("summary", "hook", "pain_points", "sections", "storyboard", "comment_insights")
    ) or bool((structured.get("rewrite") or {}).get("title") or (structured.get("rewrite") or {}).get("body"))

    if has_structured:
        lines.extend(["", f"## AI 深度拆解（{preset.name}）"])
        if structured.get("summary"):
            lines.extend(["", f"**核心摘要**：{structured['summary']}"])
        if structured.get("keywords"):
            kws = " · ".join(f"`{k}`" for k in structured["keywords"])
            lines.extend(["", f"**关键词**：{kws}"])
        if structured.get("hook"):
            lines.extend(["", "### Golden First 3-Second Hook (Hook)", "", str(structured["hook"])])
        if structured.get("pain_points"):
            lines.extend(["", "### Core Pain Points and Value Points", ""])
            for pt in structured["pain_points"]:
                lines.append(f"- {pt}")
        for sec in structured.get("sections") or []:
            if isinstance(sec, dict) and (sec.get("title") or sec.get("content")):
                lines.extend(["", f"### {sec.get('title') or 'Analysis key points'}", "", str(sec.get("content") or "")])
        if structured.get("comment_insights"):
            lines.extend(["", "### Comment Section Concern Insights", "", str(structured["comment_insights"])])

        sb = structured.get("storyboard") or []
        if sb:
            lines.extend([
                "",
                "### Shot-by-Shot Verbatim Script Table",
                "",
                "| Time Segment | Visual / On-screen Text Points | Voiceover Script | Editing & Pacing Tips |",
                "| --- | --- | --- | --- |",
            ])
            for row in sb:
                if not isinstance(row, dict):
                    continue
                c_time = str(row.get("time") or "").replace("|", "\\|").replace("\n", " ")
                c_vis = str(row.get("visual") or "").replace("|", "\\|").replace("\n", " ")
                c_line = str(row.get("lines") or "").replace("|", "\\|").replace("\n", " ")
                c_note = str(row.get("notes") or "").replace("|", "\\|").replace("\n", " ")
                lines.append(f"| {c_time} | {c_vis} | {c_line} | {c_note} |")

        rw = structured.get("rewrite") if isinstance(structured.get("rewrite"), dict) else {}
        if rw.get("title") or rw.get("body"):
            lines.extend(["", "### Cross-Platform Derivative Rewrite Plan", ""])
            if rw.get("title"):
                lines.append(f"**推荐标题**：{rw['title']}")
                lines.append("")
            if rw.get("body"):
                lines.append(str(rw["body"]))
                lines.append("")
            if rw.get("topics"):
                lines.append("**Suggested topics**:" + " ".join(f"#{t}" for t in rw["topics"]))

    if rec.visual_ocr_text.strip():
        lines.extend(["", "## On-Screen Text Extraction (OCR / Image Gallery)", "", rec.visual_ocr_text.strip()])

    if segments:
        lines.extend(["", "## Timestamped Transcript", ""])
        for seg in segments:
            txt = str(seg.get("text") or "").strip()
            if txt:
                st = float(seg.get("start") or 0.0)
                lines.append(f"- `[{format_short_time(st)}]` {txt}")
    elif rec.raw_transcript.strip():
        lines.extend(["", "## Original Transcript", "", rec.raw_transcript.strip()])

    lines.append("")
    return "\n".join(lines)


def render_transcript_txt(rec: ContentTranscript) -> str:
    pf_label = PLATFORM_LABELS.get(rec.platform, rec.platform or "General")
    structured: dict[str, Any] = _parse_json_safe(rec.structured_json, {})
    parts: list[str] = []
    if rec.title.strip():
        parts.append(f"【原作品标题/描述】（{pf_label} · {rec.author_name or 'Unknown author'}）\n{rec.title.strip()}")
    if rec.polished_text.strip():
        parts.append(f"【精校文案】\n{rec.polished_text.strip()}")
    rw = structured.get("rewrite") if isinstance(structured.get("rewrite"), dict) else {}
    if rw.get("title") or rw.get("body"):
        rw_lines = []
        if rw.get("title"):
            rw_lines.append(f"标题：{rw['title']}")
        if rw.get("body"):
            rw_lines.append(str(rw["body"]))
        if rw.get("topics"):
            rw_lines.append("Topic: " + " ".join(f"#{t}" for t in rw["topics"]))
        parts.append("【二创改写】\n" + "\n".join(rw_lines))
    if structured.get("summary"):
        parts.append(f"【核心摘要】\n{structured['summary']}")
    if rec.visual_ocr_text.strip() and rec.visual_ocr_text.strip() != rec.polished_text.strip():
        parts.append(f"【画面文字】\n{rec.visual_ocr_text.strip()}")
    if rec.raw_transcript.strip() and rec.raw_transcript.strip() != rec.polished_text.strip():
        parts.append(f"【原始逐字稿】\n{rec.raw_transcript.strip()}")
    return "\n\n" + ("=" * 48 + "\n\n").join(parts) if len(parts) > 1 else (parts[0] if parts else "")


def write_sidecar_files(
    rec: ContentTranscript,
    *,
    auto_md: bool,
    auto_srt: bool,
    sidecar_dir: str = "",
) -> tuple[str, str]:
    """在原视频同目录或指定统一归档目录同步落盘 .transcript.md 与 .srt 文件。"""
    if not auto_md and not auto_srt:
        return "", ""

    media_path = Path(rec.local_media_path).expanduser() if rec.local_media_path else None
    has_local_parent = bool(media_path and media_path.parent.is_dir())

    if (sidecar_dir or "").strip():
        target_dir = Path(sidecar_dir.strip()).expanduser()
        target_dir.mkdir(parents=True, exist_ok=True)
        raw_stem = media_path.stem if media_path else (rec.item_key or f"item_{rec.id}")
        safe_stem = _SAFE_FILENAME_RE.sub("_", raw_stem).strip("._")[:80] or f"transcript_{rec.id}"
        prefix = f"{rec.platform}_{safe_stem}" if not safe_stem.startswith(rec.platform) else safe_stem
        md_target = target_dir / f"{prefix}.transcript.md"
        srt_target = target_dir / f"{prefix}.srt"
    elif has_local_parent and media_path is not None:
        target_dir = media_path.parent
        stem = media_path.stem
        md_target = target_dir / f"{stem}.transcript.md"
        native_srt = target_dir / f"{stem}.srt"
        # 若原目录已有非本记录生成的同名原生 .srt，避免覆盖原字幕，改写为 .transcript.srt
        prev_srt = Path(rec.sidecar_srt_path).resolve() if rec.sidecar_srt_path else None
        if native_srt.exists() and (prev_srt is None or native_srt.resolve() != prev_srt):
            srt_target = target_dir / f"{stem}.transcript.srt"
        else:
            srt_target = native_srt
    else:
        target_dir = Path("./data/transcripts").resolve()
        target_dir.mkdir(parents=True, exist_ok=True)
        safe_key = _SAFE_FILENAME_RE.sub("_", rec.item_key or str(rec.id)).strip("._")[:60] or str(rec.id)
        md_target = target_dir / f"{rec.platform}_{safe_key}.transcript.md"
        srt_target = target_dir / f"{rec.platform}_{safe_key}.srt"

    written_md = ""
    written_srt = ""
    if auto_md:
        try:
            md_content = render_transcript_markdown(rec)
            md_target.write_text(md_content, encoding="utf-8")
            written_md = str(md_target.resolve())
        except OSError:
            written_md = ""

    if auto_srt and rec.media_type in {"video", "audio"}:
        try:
            srt_content = render_transcript_srt(rec)
            if srt_content.strip():
                srt_target.write_text(srt_content, encoding="utf-8")
                written_srt = str(srt_target.resolve())
        except OSError:
            written_srt = ""

    return written_md, written_srt


# ─────────────────── 批量导出 Excel (.xlsx) 文案总表 ───────────────────

def build_transcripts_workbook(rows: Sequence[ContentTranscript]) -> bytes:
    """复用现有 openpyxl 生成可筛选、带本地路径超链接的多平台文案提取总表。"""
    wb = Workbook()
    _configure_workbook(wb)
    ws = wb.active
    ws.title = "Copy extraction master list"
    ws.views.sheetView[0].showGridLines = True
    ws.freeze_panes = "A2"

    headers = [
        "Record ID",
        "Platform",
        "Source type",
        "Author/Source",
        "Work ID",
        "Carrier",
        "Duration (seconds)",
        "Extraction method",
        "Analysis presets",
        "Original work title/description",
        "Polished copy / main body",
        "Derivative work title suggestions",
        "Recommended topics",
        "Core summary and viral hook",
        "Original voiceover transcript",
        "On-screen OCR text",
        "Local media path",
        "Sidecar Markdown",
        "Completion time",
    ]
    header_fill = PatternFill("solid", fgColor="17324D")
    header_font = Font(name="Microsoft YaHei", color="FFFFFF", bold=True, size=10)
    body_font = Font(name="Microsoft YaHei", size=10)
    link_font = Font(name="Microsoft YaHei", size=10, color="2563EB", underline="single")
    alt_fill = PatternFill("solid", fgColor="F8FAFC")
    border = Border(
        left=Side(style="thin", color="E2E8F0"),
        right=Side(style="thin", color="E2E8F0"),
        bottom=Side(style="thin", color="CBD5E1"),
    )
    wrap_align = Alignment(vertical="top", wrap_text=True)

    ws.append(headers)
    for col_idx in range(1, len(headers) + 1):
        cell = ws.cell(row=1, column=col_idx)
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
    ws.row_dimensions[1].height = 28

    source_labels = {
        "monitor": "Profile post monitoring",
        "collection": "Keyword collection",
        "share": "Link download",
        "own": "Own works",
        "local": "Local upload",
    }
    extract_labels = {
        "subtitle_native": "Native subtitles (zero cost)",
        "asr_api": "ASR speech transcription",
        "multimodal_llm": "Multimodal audio",
        "ocr_vlm": "Visual OCR extraction",
        "metadata_only": "Original description text",
    }

    for r_idx, rec in enumerate(rows, start=2):
        structured: dict[str, Any] = _parse_json_safe(rec.structured_json, {})
        rw = structured.get("rewrite") if isinstance(structured.get("rewrite"), dict) else {}
        summary_bits = []
        if structured.get("summary"):
            summary_bits.append(f"【摘要】{structured['summary']}")
        if structured.get("hook"):
            summary_bits.append(f"【钩子】{structured['hook']}")
        if structured.get("pain_points"):
            summary_bits.append("[Key Points]" + "；".join(str(x) for x in structured["pain_points"][:5]))

        topics_str = ", ".join(str(t) for t in (rw.get("topics") or []))
        preset_obj = find_analysis_preset(rec.analysis_preset)
        media_p = _local_path_text(rec.local_media_path)
        md_p = _local_path_text(rec.sidecar_md_path)
        fin_dt = rec.finished_at or rec.updated_at or rec.created_at
        fin_str = fin_dt.strftime("%Y-%m-%d %H:%M:%S") if isinstance(fin_dt, datetime) else ""

        row_values = [
            int(rec.id or 0),
            _text(PLATFORM_LABELS.get(rec.platform, rec.platform)),
            _text(source_labels.get(rec.source_kind, rec.source_kind)),
            _text(rec.author_name),
            _text(rec.item_key),
            _text(rec.media_type),
            round(float(rec.duration_seconds or 0.0), 1),
            _text(extract_labels.get(rec.extract_source, rec.extract_source)),
            _text(preset_obj.name),
            _text(rec.title),
            _text(rec.polished_text),
            _text(rw.get("title") or ""),
            _text(topics_str),
            _text("\n".join(summary_bits)),
            _text(rec.raw_transcript),
            _text(rec.visual_ocr_text),
            _local_hyperlink_formula(media_p) if media_p else "",
            _local_hyperlink_formula(md_p) if md_p else "",
            fin_str,
        ]
        ws.append(row_values)
        is_alt = (r_idx % 2) == 1
        for c_idx in range(1, len(headers) + 1):
            cell = ws.cell(row=r_idx, column=c_idx)
            cell.border = border
            cell.alignment = wrap_align
            if c_idx in (17, 18) and cell.value:
                cell.font = link_font
            else:
                cell.font = body_font
            if is_alt:
                cell.fill = alt_fill

    col_widths = [9, 12, 14, 16, 20, 9, 10, 15, 16, 30, 44, 24, 22, 36, 40, 32, 34, 34, 20]
    for idx, width in enumerate(col_widths, start=1):
        ws.column_dimensions[get_column_letter(idx)].width = width

    if len(rows) > 0:
        ws.auto_filter.ref = f"A1:{get_column_letter(len(headers))}{len(rows) + 1}"

    buf = BytesIO()
    wb.save(buf)
    return buf.getvalue()


__all__ = [
    "REPORT_MIME",
    "build_transcripts_workbook",
    "format_short_time",
    "format_srt_timestamp",
    "render_transcript_markdown",
    "render_transcript_srt",
    "render_transcript_txt",
    "write_sidecar_files",
]
