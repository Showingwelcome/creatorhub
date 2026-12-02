"""主页作品监控目标增删改查、启停切换与立即扫描接口。"""
from __future__ import annotations

import asyncio
from pathlib import Path

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field as PydanticField
from sqlalchemy import func, or_
from sqlmodel import select

from app import runtime as app_runtime
from app.display_errors import display_error
from app.db import get_session
from app.engine.cadence import row_deadline
from app.models import ContentRecord, DouyinAccount, MonitorTarget
from app.progress_hub import progress_hub
from app.platforms.bilibili import resolve_bili_mid
from app.platforms.douyin import resolve_sec_uid
from app.platforms.facebook import looks_like_facebook_post, resolve_facebook_short_url, resolve_facebook_user_target
from app.platforms.instagram import looks_like_ig_work, resolve_ig_user_target
from app.platforms.kuaishou import resolve_ks_user_id
from app.platforms.rednote import resolve_rednote_user
from app.platforms.youtube import looks_like_youtube_video, resolve_youtube_channel_target
from app.platforms.tiktok import tiktok_display_text
from app.platforms.twitter import looks_like_twitter_tweet, resolve_twitter_short_url, resolve_twitter_user_target
from app.platforms.xhs import resolve_user as xhs_resolve_user
from app.scheduling import utc_iso
from app.services import collections as collections_service
from app.services import contents as contents_service
from app.services import metadata as metadata_service
from app.submissions import replay_if_exists, submit_once

router = APIRouter()


class TargetIn(BaseModel):
    url_or_secuid: str                       # 创作者主页链接 / 分享文案 / ID
    platform: str = "douyin"                # 平台标识
    target_kind: str = "creator"            # 仅支持 creator（创作者主页）
    account_id: int | None = None
    interval_seconds: int = 300
    initial_backfill_count: int | None = None
    download_dir: str = ""
    video_quality: str = ""
    download_enabled: bool = True
    media_filter: str = "all"
    download_keywords: list[str] | str = PydanticField(default_factory=list)
    max_scrolls: int = 0
    max_items_per_scan: int = 0
    record_media_filter: str = "all"
    min_like_count: int = 0
    min_comment_count: int = 0
    recent_days: int = 0
    include_keywords: list[str] = PydanticField(default_factory=list)
    exclude_keywords: list[str] = PydanticField(default_factory=list)
    alias: str = ""
    group_name: str = ""
    tags: list[str] = PydanticField(default_factory=list)


class TargetUpdate(BaseModel):
    download_dir: str | None = None
    interval_seconds: int | None = None
    initial_backfill_count: int | None = None
    video_quality: str | None = None
    download_enabled: bool | None = None
    media_filter: str | None = None
    download_keywords: list[str] | str | None = None
    max_scrolls: int | None = None
    max_items_per_scan: int | None = None
    record_media_filter: str | None = None
    min_like_count: int | None = None
    min_comment_count: int | None = None
    recent_days: int | None = None
    include_keywords: list[str] | None = None
    exclude_keywords: list[str] | None = None
    account_id: int | None = None
    alias: str | None = None
    group_name: str | None = None
    tags: list[str] | None = None


def _validate_monitor_strategy(*, max_scrolls: int | None,
                               max_items_per_scan: int | None,
                               record_media_filter: str | None,
                               min_like_count: int | None,
                               min_comment_count: int | None,
                               recent_days: int | None) -> None:
    if max_scrolls is not None and not 0 <= max_scrolls <= 100:
        raise HTTPException(400, "Fetch depth must be 0~100; 0 means use the platform default")
    if max_items_per_scan is not None and not 0 <= max_items_per_scan <= 1000:
        raise HTTPException(400, "Max posts per round must be 0–1000; 0 means use the platform default")
    if record_media_filter is not None and record_media_filter not in (
            "all", "video", "images"):
        raise HTTPException(400, "Work type filter must be all, video, or images")
    if min_like_count is not None and not 0 <= min_like_count <= 1_000_000_000:
        raise HTTPException(400, "Minimum likes must be between 0 and 1000000000")
    if min_comment_count is not None and not 0 <= min_comment_count <= 1_000_000_000:
        raise HTTPException(400, "Minimum comments must be between 0 and 1000000000")
    if recent_days is not None and not 0 <= recent_days <= 3650:
        raise HTTPException(400, "Publish time range must be 0~3650 days; 0 means no limit")


def _ensure_creator_monitor_available(session, *, platform: str, sec_uid: str,
                                     account_id: int | None,
                                     exclude_id: int | None = None) -> None:
    """主页监控按执行账号去重；暂停的任务仍占用该账号的目标。"""
    query = select(MonitorTarget).where(
        MonitorTarget.platform == platform, MonitorTarget.sec_uid == sec_uid)
    if account_id:
        query = query.where(MonitorTarget.account_id == account_id)
    else:
        # 兼容历史数据中的 0：与 None 都表示匿名执行。
        query = query.where(or_(MonitorTarget.account_id.is_(None),
                                MonitorTarget.account_id == 0))
    if exclude_id is not None:
        query = query.where(MonitorTarget.id != exclude_id)
    if session.exec(query).first():
        detail = "This account already has a monitor for this profile" if account_id else "Anonymous monitoring for this page already exists"
        raise HTTPException(409, detail)


@router.post("/api/monitors")
async def add_monitor(body: TargetIn, request: Request = None):
    with get_session() as session:
        replay = replay_if_exists(session, request=request, scope="monitor", body=body)
        if replay is not None:
            return replay
    platform = body.platform if body.platform in ("douyin", "xhs", "rednote", "kuaishou", "shipinhao", "tiktok", "bilibili", "instagram", "twitter", "facebook", "youtube") else "douyin"
    if str(body.target_kind or "creator").strip().lower() != "creator":
        raise HTTPException(400, "Profile post monitoring only supports monitoring creator profiles; use \"Keyword Collection\" for keyword searches")
    sec_uid = xsec_token = ""
    nickname = avatar = ""
    target_input = metadata_service._clean_platform_target_input(body.url_or_secuid, platform)

    eff_proxy = metadata_service._resolve_ephemeral_proxy(platform, body.account_id)
    if platform == "xhs":
        ref = await metadata_service._call_resolver(
            xhs_resolve_user, target_input, app_runtime.cfg.engine.user_agent, proxy=eff_proxy
        )
        if not ref:
            raise HTTPException(400, "Could not parse Xiaohongshu user_id. Paste the full share text, a creator profile link / xhslink short link / 24-character user_id")
        sec_uid, xsec_token = ref.user_id, ref.xsec_token
    elif platform == "rednote":
        ref = await metadata_service._call_resolver(
            resolve_rednote_user, target_input, app_runtime.cfg.engine.user_agent, proxy=eff_proxy
        )
        if not ref:
            raise HTTPException(400, "Could not parse overseas Xiaohongshu user_id. Paste a www.rednote.com/zh/user/profile/... profile link or a 24-character user_id")
        sec_uid, xsec_token = ref.user_id, ref.xsec_token
    elif platform == "kuaishou":
        sec_uid = await metadata_service._call_resolver(
            resolve_ks_user_id, target_input, app_runtime.cfg.engine.user_agent, proxy=eff_proxy
        )
        if not sec_uid:
            raise HTTPException(400, "Could not parse Kuaishou user_id. Paste the full share text, a creator profile link / v.kuaishou.com short link / user_id")
    elif platform == "shipinhao":
        channels_res = await collections_service._resolve_channels_creator_target(target_input)
        sec_uid = channels_res.username
        nickname = channels_res.nickname
        avatar = channels_res.avatar
    elif platform == "tiktok":
        target_input, video_ref, profile_id = await metadata_service._resolve_tiktok_target(
            target_input, proxy=eff_proxy, account_id=body.account_id
        )
        sec_uid = profile_id or (video_ref.author_unique_id if video_ref else "")
        if not sec_uid:
            raise HTTPException(400, "Cannot parse TikTok @username. Paste a full profile/post link, short link, or @username")
    elif platform == "bilibili":
        sec_uid = await metadata_service._call_resolver(
            resolve_bili_mid, target_input, app_runtime.cfg.engine.user_agent, proxy=eff_proxy
        )
        if not sec_uid:
            raise HTTPException(400, "Could not parse Bilibili uploader UID. Paste a space link (space.bilibili.com/<mid>), a b23.tv short link, or a numeric UID")
    elif platform == "instagram":
        if looks_like_ig_work(target_input):
            raise HTTPException(400, "Detected a single Instagram post/Reels link; for profile post monitoring, enter the creator's @username or profile link (use \"Link Download\" for a single post)")
        sec_uid = resolve_ig_user_target(target_input)
        if not sec_uid:
            raise HTTPException(400, "Cannot parse Instagram creator. Paste an instagram.com/<username> profile link, @username, or numeric UID")
        if not sec_uid.isdigit():
            nickname = f"@{sec_uid}"
    elif platform == "twitter":
        expanded_tw = await metadata_service._call_resolver(
            resolve_twitter_short_url,
            target_input,
            user_agent=app_runtime.cfg.engine.user_agent,
            proxy=eff_proxy,
        )
        if looks_like_twitter_tweet(expanded_tw):
            raise HTTPException(400, "Detected a single X (Twitter) tweet link; for profile post monitoring, enter the creator's @username or an x.com/<username> profile link (use \"Link Download\" for a single post)")
        sec_uid = resolve_twitter_user_target(expanded_tw)
        if not sec_uid:
            raise HTTPException(400, "Cannot parse X (Twitter) creator. Paste an x.com/<username> profile link, @username, or numeric UID")
        if not sec_uid.isdigit():
            nickname = f"@{sec_uid}"
    elif platform == "facebook":
        expanded_fb = await metadata_service._call_resolver(
            resolve_facebook_short_url,
            target_input,
            user_agent=app_runtime.cfg.engine.user_agent,
            proxy=eff_proxy,
        )
        if looks_like_facebook_post(expanded_fb):
            raise HTTPException(400, "Detected a single Facebook post link; for profile post monitoring, enter a personal profile, Page, or group link (use \"Link Download\" for a single post)")
        sec_uid = resolve_facebook_user_target(expanded_fb)
        if not sec_uid:
            raise HTTPException(400, "Cannot parse Facebook target. Paste a profile/page/group link, username, or numeric ID")
        if not sec_uid.isdigit() and not sec_uid.startswith("http"):
            nickname = sec_uid
    elif platform == "youtube":
        if looks_like_youtube_video(target_input):
            raise HTTPException(400, "Detected a single YouTube video link; for channel video monitoring, enter the channel page link (/@handle or /channel/UC...) (use \"Link Download\" for a single video)")
        sec_uid, _yt_ch_url = resolve_youtube_channel_target(target_input)
        if not sec_uid:
            raise HTTPException(400, "Cannot parse YouTube channel target. Paste a youtube.com/@handle or /channel/UC... link, or @handle")
        if not sec_uid.startswith("http"):
            nickname = sec_uid
    elif platform == "douyin":
        sec_uid = await metadata_service._call_resolver(
            resolve_sec_uid, target_input, app_runtime.cfg.engine.user_agent, proxy=eff_proxy
        )
        if not sec_uid:
            raise HTTPException(400, "Cannot parse sec_uid. Paste the full share text, profile link, v.douyin.com short link, or sec_uid")

    dl = body.download_dir.strip()
    if not 1 <= body.interval_seconds <= 86400:
        raise HTTPException(400, "Monitor interval must be 1~86400 seconds")
    if body.media_filter not in ("all", "video", "images"):
        raise HTTPException(400, "Media filter must be all, video, or images")
    _validate_monitor_strategy(
        max_scrolls=body.max_scrolls,
        max_items_per_scan=body.max_items_per_scan,
        record_media_filter=body.record_media_filter,
        min_like_count=body.min_like_count,
        min_comment_count=body.min_comment_count,
        recent_days=body.recent_days)
    if dl:
        try:
            Path(dl).expanduser().mkdir(parents=True, exist_ok=True)
        except Exception as e:
            raise HTTPException(400, f"Download directory unavailable: {e}")
    with get_session() as s:
        def create():
            if platform in {"douyin", "xhs", "rednote", "tiktok", "instagram", "twitter", "facebook", "youtube"}:
                platform_name = {
                    "douyin": "Douyin",
                    "xhs": "Xiaohongshu",
                    "rednote": "Overseas Xiaohongshu",
                    "tiktok": "TikTok",
                    "instagram": "Instagram",
                    "twitter": "Twitter",
                    "facebook": "Facebook",
                    "youtube": "YouTube",
                }.get(platform, platform)
                if not body.account_id:
                    raise HTTPException(
                        400, f"{platform_name} Profile post monitoring requires a logged-in account")
                monitor_acc = s.get(DouyinAccount, body.account_id)
                if (not monitor_acc or monitor_acc.platform != platform
                        or monitor_acc.status != "active"):
                    raise HTTPException(400, f"Selected {platform_name} Account does not exist or login status has expired")
                if (platform in {"xhs", "rednote", "tiktok", "instagram", "twitter", "facebook", "youtube"}
                        and not (monitor_acc.storage_state
                                 or monitor_acc.creator_storage_state
                                 or monitor_acc.cookie)):
                    raise HTTPException(400, f"Selected {platform_name} Account is missing a login session, please log in again")
            elif body.account_id:
                monitor_acc = s.get(DouyinAccount, body.account_id)
                if not monitor_acc or monitor_acc.platform != platform:
                    raise HTTPException(400, "The selected account does not exist or does not match the monitoring platform")
            else:
                monitor_acc = None
            if (
                monitor_acc is not None
                and str(monitor_acc.account_role or "hybrid").strip().lower() == "publish"
                and not (
                    (monitor_acc.sec_uid and monitor_acc.sec_uid == sec_uid)
                    or (monitor_acc.uid and monitor_acc.uid == sec_uid)
                    or (monitor_acc.douyin_id and monitor_acc.douyin_id == sec_uid)
                )
            ):
                raise HTTPException(
                    400,
                    "This account's role is set to \"Publish main account (publish)\"; it cannot be bound to external competitor homepage monitoring to avoid implicating the main account through high-frequency checks; please switch to \"Crawler only (crawler)\" or \"Hybrid (hybrid)\"",
                )
            _ensure_creator_monitor_available(
                s, platform=platform, sec_uid=sec_uid, account_id=body.account_id)
            q = body.video_quality.strip()
            if q and q not in metadata_service.QUALITY_CHOICES:
                raise HTTPException(400, f"Invalid video quality value: {q}")
            backfill_count = (app_runtime.cfg.engine.monitor_initial_backfill_count
                              if body.initial_backfill_count is None
                              else body.initial_backfill_count)
            if backfill_count < -1 or backfill_count > 1000:
                raise HTTPException(400, "Initial backfill count must be -1 (as full as possible) or 0~1000")
            t = MonitorTarget(platform=platform, target_kind="creator", keyword="",
                              sec_uid=sec_uid, xsec_token=xsec_token,
                              nickname=nickname,
                              avatar=avatar,
                              alias=metadata_service._meta_text(body.alias, 60),
                              group_name=metadata_service._meta_text(body.group_name, 40),
                              tags=metadata_service._dump_meta_tags(metadata_service._meta_tags(body.tags)),
                              account_id=body.account_id or None,
                              interval_seconds=body.interval_seconds, download_dir=dl,
                              initial_backfill_count=backfill_count, video_quality=q,
                              download_enabled=body.download_enabled,
                              media_filter=body.media_filter,
                              download_keywords=metadata_service._dump_download_keywords(
                                  metadata_service._download_keywords(body.download_keywords)),
                              max_scrolls=body.max_scrolls,
                              max_items_per_scan=body.max_items_per_scan,
                              record_media_filter=body.record_media_filter,
                              min_like_count=body.min_like_count,
                              min_comment_count=body.min_comment_count,
                              recent_days=body.recent_days,
                              include_keywords=metadata_service._dump_meta_tags(
                                  metadata_service._meta_tags(body.include_keywords)),
                              exclude_keywords=metadata_service._dump_meta_tags(
                                  metadata_service._meta_tags(body.exclude_keywords)))
            s.add(t); s.flush()
            return _target_dict(t)

        payload, _created = submit_once(s, request=request, scope="monitor", body=body, create=create)
        return payload


@router.put("/api/monitors/{tid}")
async def update_monitor(tid: int, body: TargetUpdate):
    with get_session() as s:
        t = s.get(MonitorTarget, tid)
        if not t:
            raise HTTPException(404)
        if (t.target_kind or "creator") != "creator":
            raise HTTPException(400, "Legacy keyword monitoring has been retired; you can only view or delete it. For keyword search, use \"Keyword Collection\"")
        if body.download_dir is not None:
            dl = body.download_dir.strip()
            if dl:
                try:
                    Path(dl).expanduser().mkdir(parents=True, exist_ok=True)
                except Exception as e:
                    raise HTTPException(400, f"Download directory unavailable: {e}")
            t.download_dir = dl
        if body.interval_seconds is not None:
            if not 1 <= body.interval_seconds <= 86400:
                raise HTTPException(400, "Monitor interval must be 1~86400 seconds")
            t.interval_seconds = body.interval_seconds
        if body.initial_backfill_count is not None:
            if body.initial_backfill_count < -1 or body.initial_backfill_count > 1000:
                raise HTTPException(400, "Initial backfill count must be -1 or 0~1000")
            if (body.initial_backfill_count != t.initial_backfill_count
                    and t.last_scan_at is not None):
                has_contents = s.exec(
                    select(ContentRecord.id)
                    .where(ContentRecord.target_id == t.id)
                    .limit(1)
                ).first() is not None
                if has_contents:
                    raise HTTPException(400, "Initial history backfill can only be modified before posts are captured")
            t.initial_backfill_count = body.initial_backfill_count
        if body.video_quality is not None:
            q = body.video_quality.strip()
            if q and q not in metadata_service.QUALITY_CHOICES:
                raise HTTPException(400, f"Invalid video quality value: {q}")
            t.video_quality = q
        if body.download_enabled is not None:
            t.download_enabled = body.download_enabled
        if body.media_filter is not None:
            if body.media_filter not in ("all", "video", "images"):
                raise HTTPException(400, "Media filter must be all, video, or images")
            t.media_filter = body.media_filter
        if body.download_keywords is not None:
            t.download_keywords = metadata_service._dump_download_keywords(
                metadata_service._download_keywords(body.download_keywords))
        _validate_monitor_strategy(
            max_scrolls=body.max_scrolls,
            max_items_per_scan=body.max_items_per_scan,
            record_media_filter=body.record_media_filter,
            min_like_count=body.min_like_count,
            min_comment_count=body.min_comment_count,
            recent_days=body.recent_days)
        if body.max_scrolls is not None:
            t.max_scrolls = body.max_scrolls
        if body.max_items_per_scan is not None:
            t.max_items_per_scan = body.max_items_per_scan
        if body.record_media_filter is not None:
            t.record_media_filter = body.record_media_filter
        if body.min_like_count is not None:
            t.min_like_count = body.min_like_count
        if body.min_comment_count is not None:
            t.min_comment_count = body.min_comment_count
        if body.recent_days is not None:
            t.recent_days = body.recent_days
        if body.include_keywords is not None:
            t.include_keywords = metadata_service._dump_meta_tags(metadata_service._meta_tags(body.include_keywords))
        if body.exclude_keywords is not None:
            t.exclude_keywords = metadata_service._dump_meta_tags(metadata_service._meta_tags(body.exclude_keywords))
        if body.account_id is not None:
            acc = s.get(DouyinAccount, body.account_id)
            if not acc or acc.platform != t.platform or acc.status != "active":
                raise HTTPException(400, "Account does not exist, login status has expired, or it does not match the monitoring platform")
            if (t.platform in {"xhs", "rednote", "tiktok", "instagram", "twitter", "facebook", "youtube"}
                    and not (acc.storage_state or acc.creator_storage_state or acc.cookie)):
                pname_t = {
                    "xhs": "Xiaohongshu", "rednote": "Overseas Xiaohongshu",
                    "instagram": "Instagram", "twitter": "Twitter",
                    "facebook": "Facebook", "youtube": "YouTube",
                }.get(t.platform, "TikTok")
                raise HTTPException(400, f"Selected {pname_t} Account is missing a login session, please log in again")
            if (
                str(acc.account_role or "hybrid").strip().lower() == "publish"
                and not (
                    (acc.sec_uid and acc.sec_uid == t.sec_uid)
                    or (acc.uid and acc.uid == t.sec_uid)
                    or (acc.douyin_id and acc.douyin_id == t.sec_uid)
                )
            ):
                raise HTTPException(
                    400,
                    "This account's role is set to \"Publish main account (publish)\"; it cannot be bound to external competitor homepage monitoring to avoid implicating the main account through high-frequency checks; please switch to \"Crawler only (crawler)\" or \"Hybrid (hybrid)\"",
                )
            _ensure_creator_monitor_available(
                s, platform=t.platform, sec_uid=t.sec_uid,
                account_id=body.account_id, exclude_id=t.id)
            t.account_id = body.account_id
        if body.alias is not None:
            t.alias = metadata_service._meta_text(body.alias, 60)
        if body.group_name is not None:
            t.group_name = metadata_service._meta_text(body.group_name, 40)
        if body.tags is not None:
            t.tags = metadata_service._dump_meta_tags(metadata_service._meta_tags(body.tags))
        s.add(t); s.commit(); s.refresh(t)
        return _target_dict(t)


@router.get("/api/monitors")
async def list_monitors(platform: str | None = None):
    with get_session() as s:
        q = select(MonitorTarget)
        if platform:
            q = q.where(MonitorTarget.platform == platform)
        ts = s.exec(q).all()
        counts = dict(s.exec(select(ContentRecord.target_id, func.count(ContentRecord.id))
                             .where(ContentRecord.target_id.in_([t.id for t in ts]))
                             .group_by(ContentRecord.target_id)).all()) if ts else {}
        out = []
        for t in ts:
            d = _target_dict(t)
            d["content_count"] = counts.get(t.id, 0)
            out.append(d)
        return out


@router.post("/api/monitors/{tid}/toggle")
async def toggle_monitor(tid: int):
    with get_session() as s:
        t = s.get(MonitorTarget, tid)
        if not t:
            raise HTTPException(404)
        if (t.target_kind or "creator") != "creator" and not t.enabled:
            raise HTTPException(400, "Legacy keyword monitoring has been retired and cannot be re-enabled. For keyword search, use \"Keyword Collection\"")
        t.enabled = not t.enabled
        s.add(t); s.commit()
        return {"enabled": t.enabled}


@router.post("/api/monitors/{tid}/run-now")
async def run_now(tid: int, async_mode: bool = False):
    if not app_runtime.engine:
        raise HTTPException(503, "Engine not ready")
    with get_session() as s:
        target = s.get(MonitorTarget, tid)
        if not target:
            raise HTTPException(404, "Monitor target does not exist")
        if (target.target_kind or "creator") != "creator":
            raise HTTPException(400, "Legacy keyword monitoring has been retired and cannot continue scraping. For keyword search, use \"Keyword Collection\"")
        label = (
            target.alias
            or target.nickname
            or target.sec_uid
            or f"Monitor #{tid}"
        )
        platform = str(target.platform or "")
        account_id = target.account_id
        backfill_count = int(target.initial_backfill_count or 0)
    if not async_mode:
        return await app_runtime.engine.scan_target(tid)

    task_key = f"monitor_scan:{tid}"
    if tid in getattr(app_runtime.engine, "_inflight", set()):
        return {"ok": True, "queued": True, "async": True, "already_running": True, "task_key": task_key}

    progress_hub.upsert(
        task_key,
        immediate=True,
        category="monitor_scan",
        title=f"Fetch monitor · {label}"[:120],
        platform=platform,
        account_id=account_id,
        source_tab="monitors",
        status="running",
        phase="scanning",
        phase_label="Reading monitored posts…",
        determinate=False,
        percent=None,
        cancelable=False,
        extra={"target_id": tid, "backfill_count": backfill_count},
    )

    async def _runner():
        try:
            res = await app_runtime.engine.scan_target(tid)
            if not isinstance(res, dict):
                res = {"ok": True}
            err = str(res.get("error") or "")
            if res.get("skipped"):
                phase_label = str(res.get("reason") or "Skipped this round")
                st = "completed"
            elif res.get("partial"):
                phase_label = f"Partially completed: fetched {res.get('captured', res.get('new', 0))} items, {res.get('failed', 0)} items failed to load details"
                st = "completed"
            elif err:
                phase_label = "Fetch unsuccessful"
                st = "failed"
            else:
                phase_label = f"Done · Check {res.get('scanned', res.get('new', 0))} items, newly added: {res.get('new', 0)} items"
                st = "completed"
            progress_hub.upsert(
                task_key,
                immediate=True,
                category="monitor_scan",
                title=f"Fetch monitor · {label}"[:120],
                platform=platform,
                account_id=account_id,
                source_tab="monitors",
                status=st,
                phase=st,
                phase_label=phase_label,
                error=err[:400],
                determinate=(st == "completed"),
                percent=100.0 if st == "completed" else None,
                cancelable=False,
                extra={"target_id": tid, "backfill_count": backfill_count, "result": res},
            )
        except asyncio.CancelledError:
            progress_hub.upsert(
                task_key,
                immediate=True,
                category="monitor_scan",
                title=f"Fetch monitor · {label}"[:120],
                platform=platform,
                account_id=account_id,
                source_tab="monitors",
                status="canceled",
                phase="canceled",
                phase_label="Cancelled",
                determinate=False,
                percent=None,
                cancelable=False,
            )
            raise
        except Exception as exc:
            progress_hub.upsert(
                task_key,
                immediate=True,
                category="monitor_scan",
                title=f"Fetch monitor · {label}"[:120],
                platform=platform,
                account_id=account_id,
                source_tab="monitors",
                status="failed",
                phase="failed",
                phase_label="Fetch failed",
                error=str(exc)[:400],
                determinate=False,
                percent=None,
                cancelable=False,
                extra={"target_id": tid},
            )

    bg_task = asyncio.create_task(_runner())
    app_runtime._background_tasks.add(bg_task)
    bg_task.add_done_callback(lambda t: app_runtime._background_tasks.discard(t))
    return {"ok": True, "queued": True, "async": True, "task_key": task_key}


class TargetBatchDeleteIn(BaseModel):
    ids: list[int] = PydanticField(default_factory=list)


@router.delete("/api/monitors/{tid}")
async def del_monitor(tid: int):
    with get_session() as s:
        t = s.get(MonitorTarget, tid)
        if t:
            s.delete(t); s.commit()
    return {"ok": True}


@router.post("/api/monitors/batch-delete")
async def batch_del_monitors(body: TargetBatchDeleteIn):
    target_ids = list(dict.fromkeys(int(i) for i in body.ids if int(i) > 0))
    deleted = 0
    if target_ids:
        with get_session() as s:
            for tid in target_ids:
                t = s.get(MonitorTarget, tid)
                if t:
                    s.delete(t)
                    deleted += 1
            s.commit()
    return {"ok": True, "deleted": deleted}


@router.get("/api/monitors/{tid}/contents")
async def target_contents(tid: int):
    with get_session() as s:
        rows = s.exec(select(ContentRecord)
                      .where(ContentRecord.target_id == tid)
                      .order_by(ContentRecord.create_time.desc())).all()
        return contents_service._content_records(s, rows)


def _target_dict(t: MonitorTarget) -> dict:
    nickname = (tiktok_display_text(t.nickname)
                if t.platform == "tiktok" else t.nickname)
    if t.platform in {"tiktok", "instagram", "twitter"} and not nickname and t.sec_uid and not t.sec_uid.isdigit():
        nickname = f"@{t.sec_uid}"
    return {
        "id": t.id, "platform": t.platform, "target_kind": t.target_kind,
        "keyword": t.keyword,
        "sec_uid": t.sec_uid, "nickname": nickname, "avatar": t.avatar,
        "alias": t.alias, "group_name": t.group_name,
        "tags": metadata_service._load_meta_tags(t.tags),
        "enabled": t.enabled, "interval_seconds": t.interval_seconds,
        "initial_backfill_count": t.initial_backfill_count,
        "download_dir": t.download_dir, "video_quality": t.video_quality,
        "download_enabled": t.download_enabled, "media_filter": t.media_filter,
        "download_keywords": metadata_service._load_download_keywords(
            getattr(t, "download_keywords", "[]")),
        "max_scrolls": t.max_scrolls,
        "max_items_per_scan": t.max_items_per_scan,
        "record_media_filter": t.record_media_filter,
        "min_like_count": t.min_like_count,
        "min_comment_count": t.min_comment_count,
        "recent_days": t.recent_days,
        "include_keywords": metadata_service._load_meta_tags(t.include_keywords),
        "exclude_keywords": metadata_service._load_meta_tags(t.exclude_keywords),
        "account_id": t.account_id,
        "last_scan_at": t.last_scan_at.isoformat() if t.last_scan_at else None,
        "next_auto_run_at": utc_iso(row_deadline(t, app_runtime.cfg, kind="monitor")),
        "last_error": display_error(t.last_error),
    }
