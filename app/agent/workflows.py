"""Immutable, preview-first plans. Execution reuses the existing task APIs."""
from __future__ import annotations

import asyncio
import hashlib
import json
import re
import uuid
from datetime import datetime
from typing import Literal
from urllib.parse import urlsplit

from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field, model_validator
from sqlalchemy import update
from sqlmodel import select
from starlette.requests import Request

from ..db import get_session
from ..models import AgentWorkflow, DouyinAccount
from .privacy import redact


class WorkflowStep(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    kind: Literal["create_collection", "create_monitor"]
    platform: Literal["douyin", "xhs", "rednote", "kuaishou", "shipinhao", "tiktok", "bilibili", "instagram", "twitter", "facebook", "youtube"]
    account_id: int = Field(gt=0)
    keywords: list[str] = Field(default_factory=list, max_length=10)
    target: str = Field(default="", max_length=2000)
    monitor_kind: Literal["creator"] = "creator"
    interval_seconds: int = Field(default=900, ge=60, le=86400)
    max_contents: int = Field(default=20, ge=1, le=100)
    download_media: bool = False

    @model_validator(mode="after")
    def validate_target(self):
        self.keywords = list(dict.fromkeys(value.strip() for value in self.keywords if value.strip()))
        self.target = self.target.strip()
        if self.kind == "create_collection":
            if not self.keywords or any(len(value) > 80 for value in self.keywords):
                raise ValueError("Collection requires 1–10 keywords, each up to 80 characters")
            if self.target:
                raise ValueError("Keyword collection does not accept monitoring targets")
        else:
            if not self.target or self.keywords:
                raise ValueError("Profile post monitoring requires a creator profile target; the keyword list is only for \"Keyword Collection\"")
            if "://" in self.target:
                parsed = urlsplit(self.target)
                domains = {"douyin": ("douyin.com", "iesdouyin.com"), "xhs": ("xiaohongshu.com", "xhslink.com"),
                           "rednote": ("rednote.com",),
                           "kuaishou": ("kuaishou.com",), "shipinhao": ("weixin.qq.com",),
                           "tiktok": ("tiktok.com",),
                           "bilibili": ("bilibili.com", "b23.tv"),
                           "instagram": ("instagram.com", "instagr.am"),
                           "twitter": ("x.com", "twitter.com", "t.co"),
                           "facebook": ("facebook.com", "fb.watch", "fb.me", "fb.com"),
                           "youtube": ("youtube.com", "youtu.be", "studio.youtube.com")}[self.platform]
                host = (parsed.hostname or "").lower()
                if (parsed.scheme not in {"http", "https"} or parsed.username or parsed.password
                        or parsed.port not in {None, 80, 443}
                        or not any(host == domain or host.endswith("." + domain) for domain in domains)):
                    raise ValueError("Monitor target must be a profile link or account ID for the corresponding platform")
            elif not re.fullmatch(r"[A-Za-z0-9_@.\-]{1,200}", self.target):
                raise ValueError("Please use the full platform homepage link or account ID")
        return self

    def payload(self) -> dict:
        common = {"platform": self.platform, "account_id": self.account_id}
        if self.kind == "create_collection":
            return {**common, "keywords": self.keywords, "source_type": "keyword",
                    "max_contents_per_keyword": self.max_contents,
                    "max_comments_per_content": 0, "download_media": self.download_media}
        return {**common, "url_or_secuid": self.target, "target_kind": "creator",
                "interval_seconds": self.interval_seconds, "initial_backfill_count": 0,
                "max_items_per_scan": self.max_contents, "download_enabled": self.download_media}


class WorkflowPlan(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    title: str = Field(min_length=1, max_length=100)
    steps: list[WorkflowStep] = Field(min_length=1, max_length=5)
    notes: list[str] = Field(default_factory=list, max_length=10)
    unsupported: list[str] = Field(default_factory=list, max_length=10)

    @model_validator(mode="after")
    def bounded_notes(self):
        if any(len(item) > 500 for item in self.notes + self.unsupported):
            raise ValueError("Plan description is too long")
        canonical = [json.dumps(step.model_dump(), sort_keys=True) for step in self.steps]
        if len(set(canonical)) != len(canonical):
            raise ValueError("Plan contains duplicate steps")
        return self


def validate_plan(arguments: dict, platform: str = "", account_id: int | None = None) -> WorkflowPlan:
    plan = WorkflowPlan.model_validate(arguments)
    with get_session() as s:
        for step in plan.steps:
            if platform and step.platform != platform or account_id and step.account_id != account_id:
                raise ValueError("The plan is outside the platforms or accounts selected this time")
            account = s.get(DouyinAccount, step.account_id)
            if not account or account.platform != step.platform or account.status != "active":
                raise ValueError("The account in the plan does not exist, is inactive, or does not match the platform")
    return plan


def save_plan(run_id: str, plan: WorkflowPlan) -> dict:
    # Redact free-form explanatory text, but not validated business parameters.
    data = plan.model_dump()
    data["notes"], data["unsupported"] = redact(data["notes"]), redact(data["unsupported"])
    serialized = json.dumps(data, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    digest = hashlib.sha256(serialized.encode()).hexdigest()
    with get_session() as s:
        old = s.exec(select(AgentWorkflow).where(AgentWorkflow.run_id == run_id)).first()
        if old:
            return public_plan(old)
        row = AgentWorkflow(id=str(uuid.uuid4()), run_id=run_id, title=plan.title,
                            plan_json=serialized, plan_hash=digest)
        s.add(row); s.commit(); s.refresh(row)
        return public_plan(row)


def public_plan(row: AgentWorkflow) -> dict:
    return {"id": row.id, "run_id": row.run_id, "plan": json.loads(row.plan_json),
            "plan_hash": row.plan_hash, "status": row.status,
            "results": json.loads(row.results_json), "error": row.error,
            "effect": "After confirmation, a collection/continuous monitoring task will be created and run by the existing engine; nothing will be published and no messages will be sent."}


async def apply_plan(plan_id: str, plan_hash: str, executors: dict) -> dict:
    with get_session() as s:
        row = s.get(AgentWorkflow, plan_id)
        if row is None:
            raise HTTPException(404, "Workflow draft does not exist")
        if row.plan_hash != plan_hash:
            raise HTTPException(409, "The plan version has changed. Please review and confirm again.")
        if row.status == "applied":
            return public_plan(row)
        plan = WorkflowPlan.model_validate_json(row.plan_json)
        changed = s.execute(update(AgentWorkflow).where(
            AgentWorkflow.id == plan_id, AgentWorkflow.status.in_(["draft", "partial", "interrupted"])
        ).values(status="applying", error="", updated_at=datetime.utcnow())).rowcount
        if changed != 1:
            raise HTTPException(409, "This plan is currently running; refresh to view the results")
        s.commit()
        results = json.loads(row.results_json)
    try:
        for index, step in enumerate(plan.steps):
            if index < len(results):
                continue
            # Existing handlers revalidate live state only for new submissions;
            # a persisted receipt is replayed even after an account is retired.
            key = f"agent-{plan_id}-{index}"
            request = Request({"type": "http", "headers": [(b"idempotency-key", key.encode())]})
            payload = await asyncio.wait_for(executors[step.kind](step.payload(), request), timeout=60)
            results.append({"step": index + 1, "kind": step.kind, "id": payload["id"],
                            "platform": step.platform, "status": payload.get("status", "created"),
                            "replayed": payload.get("replayed", False)})
            with get_session() as s:
                row = s.get(AgentWorkflow, plan_id)
                row.results_json = json.dumps(results, ensure_ascii=False)
                row.updated_at = datetime.utcnow()
                s.add(row); s.commit()
    except BaseException as exc:
        with get_session() as s:
            row = s.get(AgentWorkflow, plan_id)
            row.status = "interrupted" if isinstance(exc, asyncio.CancelledError) else "partial"
            if isinstance(exc, HTTPException) and isinstance(exc.detail, str):
                row.error = redact(exc.detail)[:500]
            elif isinstance(exc, ValueError):
                row.error = "Account or plan validation failed. Please check the account status and parameters"
            else:
                row.error = "Execution interrupted; created tasks are kept. Confirming again will reuse the original submission ID"
            row.updated_at = datetime.utcnow()
            s.add(row); s.commit(); s.refresh(row)
            result = public_plan(row)
        if isinstance(exc, (asyncio.CancelledError, KeyboardInterrupt, SystemExit)):
            raise
        return result
    with get_session() as s:
        row = s.get(AgentWorkflow, plan_id)
        row.status = "applied"
        row.updated_at = datetime.utcnow()
        s.add(row); s.commit(); s.refresh(row)
        return public_plan(row)


PLAN_TOOL = {"name": "propose_workflow", "description": (
    "仅生成待确认草稿，不执行。支持关键词采集和主页作品监控（抖音/小红书/海外小红书/快手/视频号/TikTok/哔哩哔哩/Instagram/Twitter/Facebook/YouTube）。"
    "先查询真实账号 ID；缺少目标先询问。日报定时发送、代码修改、发布等未支持需求须列入 unsupported。"
    "每次只提交一个计划，最多五步。"), "inputSchema": WorkflowPlan.model_json_schema()}
