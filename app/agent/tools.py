"""Read-only business tools. Never serialize a database row wholesale."""
from __future__ import annotations

from datetime import datetime, timedelta
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import func
from sqlmodel import select

from ..db import get_session
from ..models import (AccountActionTask, AccountOperationLog, AccountStatSnapshot,
                      AccountWork, CommentTask, ContentTranscript, DouyinAccount, KeywordCollectionJob,
                      MonitorTarget, PublishTask, RiskEvent)
from ..risk import classify_platform_error
from .privacy import redact

Platform = Literal["", "douyin", "xhs", "rednote", "kuaishou", "shipinhao", "tiktok", "bilibili", "instagram", "twitter", "facebook", "youtube"]
TranscriptPlatform = Literal["", "douyin", "xhs", "rednote", "kuaishou", "shipinhao", "tiktok", "bilibili", "instagram", "twitter", "facebook", "youtube", "generic"]
TranscriptSourceKind = Literal["", "monitor", "collection", "share", "own", "local"]
TaskType = Literal["collections", "publishes", "comments", "actions", "monitors"]
TASK_MODELS = {"collections": KeywordCollectionJob, "publishes": PublishTask,
               "comments": CommentTask, "actions": AccountActionTask, "monitors": MonitorTarget}


class Scope(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    platform: Platform = ""
    account_id: int | None = Field(default=None, gt=0)


class ListArgs(Scope):
    limit: int = Field(default=20, ge=1, le=50)


class MetricsArgs(Scope):
    days: int = Field(default=7, ge=1, le=31)


class TaskArgs(Scope):
    task_type: TaskType
    task_id: int = Field(gt=0)


class ListTranscriptsArgs(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    platform: TranscriptPlatform = ""
    account_id: int | None = Field(default=None, gt=0)
    source_kind: TranscriptSourceKind = ""
    status: Literal["", "done", "failed", "queued", "preparing", "transcribing", "analyzing", "canceled"] = "done"
    q: str = Field(default="", max_length=120)
    limit: int = Field(default=20, ge=1, le=50)


class GetTranscriptArgs(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    platform: TranscriptPlatform = ""
    account_id: int | None = Field(default=None, gt=0)
    transcript_id: int | None = Field(default=None, gt=0)
    source_kind: TranscriptSourceKind = ""
    source_id: int | None = Field(default=None, gt=0)


def iso(value):
    return value.isoformat() + "Z" if isinstance(value, datetime) else value


def fields(row, names: str) -> dict:
    return redact({name: iso(getattr(row, name, None)) for name in names.split()})


def scoped(query, model, args: Scope):
    if args.platform:
        query = query.where(model.platform == args.platform)
    if args.account_id is not None:
        query = query.where((model.id if model is DouyinAccount else model.account_id) == args.account_id)
    return query


def list_accounts(args: ListArgs) -> dict:
    with get_session() as s:
        query = scoped(select(DouyinAccount), DouyinAccount, args)
        rows = s.exec(query.order_by(DouyinAccount.id).limit(args.limit + 1)).all()
        return {"accounts": [fields(row, "id platform nickname status proxy_status follower_count aweme_count")
                             for row in rows[:args.limit]], "truncated": len(rows) > args.limit,
                "note": "Local records only; platform not refreshed, and login credentials not included"}


def task_record(row, kind) -> dict:
    record = fields(row, "id platform account_id status error blocked_reason blocked_signal "
                         "current_step next_allowed_at created_at started_at finished_at")
    record["task_type"] = kind
    record["evidence_id"] = f"task:{kind}:{row.id}"
    if kind == "monitors":
        record.update(fields(row, "enabled last_error last_scan_at interval_seconds nickname alias"))
    return record


def list_tasks(args: ListArgs) -> dict:
    rows = []
    with get_session() as s:
        for kind, model in TASK_MODELS.items():
            items = s.exec(scoped(select(model), model, args).order_by(
                model.created_at.desc(), model.id.desc()).limit(args.limit + 1)).all()
            rows.extend(task_record(row, kind) for row in items)
    rows.sort(key=lambda row: row["created_at"] or "", reverse=True)
    return {"tasks": rows[:args.limit], "truncated": len(rows) > args.limit,
            "note": "Current status of each task, not the number of historical status changes"}


def get_risk_events(args: ListArgs) -> dict:
    with get_session() as s:
        account_ids = scoped(select(DouyinAccount.id), DouyinAccount, args)
        query = select(RiskEvent).where(RiskEvent.account_id.in_(account_ids))
        rows = s.exec(query.order_by(RiskEvent.occurred_at.desc(), RiskEvent.id.desc()).limit(args.limit + 1)).all()
        return {"events": [dict(fields(row, "id account_id operation_kind outcome signal detail occurred_at"),
                                evidence_id=f"risk:{row.id}") for row in rows[:args.limit]],
                "truncated": len(rows) > args.limit, "note": "Account-level event; close timing does not prove causality"}


def get_task(args: TaskArgs) -> dict:
    model = TASK_MODELS[args.task_type]
    with get_session() as s:
        row = s.exec(scoped(select(model).where(model.id == args.task_id), model, args)).first()
        if row is None:
            raise ValueError("No such task found in the selected range")
        result = {"task": task_record(row, args.task_type)}
        account = s.get(DouyinAccount, row.account_id) if row.account_id else None
        result["account"] = fields(account, "id platform nickname status proxy_status") if account else None
        # IDs overlap between queues. Always constrain task type as well as ID.
        types = {args.task_type, {"collections": "collection", "publishes": "publish",
                                  "comments": "comment", "actions": "account-action"}.get(args.task_type, args.task_type)}
        query = select(AccountOperationLog).where(
            AccountOperationLog.task_id == str(row.id), AccountOperationLog.task_type.in_(types),
            AccountOperationLog.platform == row.platform,
            AccountOperationLog.account_id == row.account_id)
        logs = s.exec(query.order_by(AccountOperationLog.created_at.desc()).limit(20)).all()
        result["operations"] = [dict(fields(log, "id action status risk_signal detail duration_ms created_at"),
                                     evidence_id=f"operation:{log.id}") for log in logs]
        error = getattr(row, "error", "") or getattr(row, "last_error", "") or getattr(row, "blocked_reason", "")
        category, signal = classify_platform_error(error)
        checks = {
            "auth": ["Check account login status; log in again if needed", "Run a read-only check first after login is restored"],
            "network": ["Check local network, proxy connectivity, and timeouts", "Check whether other tasks at the same time had the same error"],
            "risk": ["View existing risk events and allowed recovery time", "Keep cooling and write-operation protection, handle as prompted by the platform"],
            "business": ["Check task parameters, asset requirements, and execution stages", "Add logs for the corresponding steps; current evidence is not yet sufficient to confirm the root cause"],
        }
        result["triage"] = {"classification": category.value if error else "no_error_recorded",
                            "signal": signal if error else "", "basis": "Rule-based classification of existing error text does not confirm the root cause",
                            "checks": checks[category.value] if error else ["No error records currently; check whether the task is still waiting to run"]}
        if getattr(row, "status", "") == "uncertain":
            result["triage"]["checks"].insert(0, "Platform write result uncertain: verify whether it was already posted or sent before retrying to avoid duplicates")
        result["gaps"] = [] if logs else ["This task lacks a unified operation log; analysis can only use the current task’s fields"]
    if row.account_id:
        result["account_risk_events"] = get_risk_events(ListArgs(
            platform=row.platform, account_id=row.account_id, limit=10))
    return result


def get_metrics(args: MetricsArgs) -> dict:
    now = datetime.utcnow()
    since = now - timedelta(days=args.days)
    counts = {}
    with get_session() as s:
        for kind, model in TASK_MODELS.items():
            if kind == "monitors":
                continue
            query = scoped(select(model.status, func.count()).where(model.created_at >= since), model, args)
            counts[kind] = dict(s.exec(query.group_by(model.status)).all())
        operations = scoped(select(func.count(), func.avg(AccountOperationLog.duration_ms)).where(
            AccountOperationLog.created_at >= since, AccountOperationLog.duration_ms > 0), AccountOperationLog, args)
        samples, mean = s.exec(operations).one()
        accounts = s.exec(scoped(select(func.count()).select_from(DouyinAccount), DouyinAccount, args)).one()
        works = s.exec(scoped(select(AccountWork), AccountWork, args).order_by(
            AccountWork.like_count.desc(), AccountWork.id.desc()).limit(10)).all()
        snapshots = s.exec(scoped(select(AccountStatSnapshot).where(
            AccountStatSnapshot.date >= since.date().isoformat()), AccountStatSnapshot, args).order_by(
                AccountStatSnapshot.date.desc(), AccountStatSnapshot.id.desc()).limit(100)).all()
        return {"window": {"start": iso(since), "end": iso(now), "timezone": "UTC"},
                "accounts": accounts, "task_status_counts": counts,
                "duration": {"samples": samples, "mean_ms": round(mean, 1) if mean is not None else None,
                             "coverage": "Only recorded operations with duration greater than zero; does not represent all requests"},
                "top_works": [fields(row, "id account_id platform desc like_count comment_count play_count fetched_at") for row in works],
                "account_snapshots": [fields(row, "id account_id date follower_count aweme_count total_like total_comment total_play") for row in snapshots],
                "limitations": ["Task counts are filtered by creation time and then tallied by current status, not historical success rate",
                                "Works are currently synced records sorted by likes; not new interactions within the time window",
                                "When some platforms lack play data, old records show 0; do not infer zero plays or throttling from this",
                                "Account daily snapshots are grouped by day in the account time zone, returning at most the latest 100 records, which may be non-contiguous",
                                "The platform was not actively visited; data freshness is based on each record’s sync time"]}


def list_media_transcripts(args: ListTranscriptsArgs) -> dict:
    import json as _json

    q_low = args.q.strip().lower()
    with get_session() as s:
        query = select(ContentTranscript)
        if args.platform:
            query = query.where(ContentTranscript.platform == args.platform)
        if args.source_kind:
            query = query.where(ContentTranscript.source_kind == args.source_kind)
        if args.status:
            query = query.where(ContentTranscript.status == args.status)
        rows = s.exec(query.order_by(ContentTranscript.id.desc()).limit(250 if q_low else args.limit + 1)).all()
        if q_low:
            rows = [
                r for r in rows
                if q_low in f"{r.title} {r.author_name} {r.item_key} {r.polished_text} {r.raw_transcript}".lower()
            ]
        out = []
        for row in rows[:args.limit]:
            try:
                st_obj = _json.loads(row.structured_json or "{}")
                summary = str(st_obj.get("summary") or "")[:240] if isinstance(st_obj, dict) else ""
            except Exception:
                summary = ""
            item = fields(
                row,
                "id source_kind source_id platform item_key title author_name media_type "
                "duration_seconds extract_source analysis_preset status local_media_path "
                "sidecar_md_path sidecar_srt_path created_at finished_at",
            )
            item["summary"] = redact(summary)
            item["polished_preview"] = redact((row.polished_text or row.raw_transcript or "")[:260])
            item["evidence_id"] = f"transcript:{row.id}"
            out.append(item)
        return {
            "transcripts": out,
            "truncated": len(rows) > args.limit,
            "note": "Only returns locally extracted copy records; does not trigger paid speech transcription or access external platforms",
        }


def get_media_transcript(args: GetTranscriptArgs) -> dict:
    import json as _json

    if args.transcript_id is None and not (args.source_kind and args.source_id):
        raise ValueError("Please provide transcript_id, or both source_kind and source_id")
    with get_session() as s:
        query = select(ContentTranscript)
        if args.platform:
            query = query.where(ContentTranscript.platform == args.platform)
        if args.transcript_id is not None:
            query = query.where(ContentTranscript.id == args.transcript_id)
        else:
            query = query.where(
                ContentTranscript.source_kind == args.source_kind,
                ContentTranscript.source_id == args.source_id,
            ).order_by(ContentTranscript.id.desc())
        row = s.exec(query).first()
        if row is None:
            raise ValueError("No matching media copy extraction records found in the selected range")
        try:
            segs = _json.loads(row.segments_json or "[]")
            if not isinstance(segs, list):
                segs = []
        except Exception:
            segs = []
        try:
            structured = _json.loads(row.structured_json or "{}")
            if not isinstance(structured, dict):
                structured = {}
        except Exception:
            structured = {}
        record = fields(
            row,
            "id source_kind source_id platform item_key title author_name media_type "
            "duration_seconds language extract_source asr_model llm_model analysis_preset "
            "status error local_media_path sidecar_md_path sidecar_srt_path created_at finished_at",
        )
        record["raw_transcript"] = redact((row.raw_transcript or "")[:24000])
        record["visual_ocr_text"] = redact((row.visual_ocr_text or "")[:12000])
        record["polished_text"] = redact((row.polished_text or "")[:24000])
        record["segments"] = redact(segs[:400])
        record["segments_truncated"] = len(segs) > 400
        record["structured"] = redact(structured)
        record["evidence_id"] = f"transcript:{row.id}"
        return {"transcript": record}


READ_TOOLS = {
    "list_accounts": (ListArgs, list_accounts, "Query local account status without reading credentials or refreshing the platform."),
    "list_tasks": (ListArgs, list_tasks, "Query recent tasks and monitoring status; used to select tasks for diagnosis."),
    "get_task": (TaskArgs, get_task, "Read evidence, operation logs, account risk events, and preliminary rule classification for the specified task."),
    "get_metrics": (MetricsArgs, get_metrics, "Calculates local task statistics, synced posts, and account snapshots, including metric definitions and data gaps."),
    "get_risk_events": (ListArgs, get_risk_events, "Read risk events for accounts in scope; risk status is not lifted."),
    "list_media_transcripts": (ListTranscriptsArgs, list_media_transcripts, "Search locally extracted video/image-text copy and AI breakdown summaries by platform, source, or keyword."),
    "get_media_transcript": (GetTranscriptArgs, get_media_transcript, "Get the full transcript, timestamp segments, polished copy, AI breakdown results, and local media/Sidecar paths for the specified record."),
}


def tool_definitions() -> list[dict]:
    return [{"name": name, "description": spec[2], "inputSchema": spec[0].model_json_schema()}
            for name, spec in READ_TOOLS.items()]


def read_tool(name: str, arguments: dict, *, platform: str = "", account_id: int | None = None) -> dict:
    if name not in READ_TOOLS:
        raise ValueError("This tool is not available yet")
    schema, handler, _ = READ_TOOLS[name]
    args = schema.model_validate(arguments)
    if platform:
        if args.platform and args.platform != platform:
            raise ValueError("Tool platform is outside the current selection")
        args.platform = platform
    if account_id is not None:
        if args.account_id is not None and args.account_id != account_id:
            raise ValueError("Tool account is outside the current selection")
        args.account_id = account_id
    return {"scope": {"platform": args.platform, "account_id": args.account_id},
            "observed_at": iso(datetime.utcnow()), **handler(args)}
