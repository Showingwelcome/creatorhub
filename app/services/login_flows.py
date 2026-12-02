"""十一平台交互式扫码/窗口登录流程编排与指纹前置校验。"""
from __future__ import annotations

from contextlib import asynccontextmanager
from datetime import datetime
from typing import Any
import json
import logging

from fastapi import HTTPException
from pydantic import ValidationError

from app import runtime as app_runtime
from app.account_merge import (
    cleanup_merged_profiles,
    duplicate_platform_account_ids,
    reconcile_platform_accounts,
)
from app.browser import interactive_bilibili_login, interactive_channels_login, interactive_creator_login, interactive_facebook_login, interactive_instagram_login, interactive_ks_creator_login, interactive_ks_login, interactive_login, interactive_rednote_creator_login, interactive_rednote_login, interactive_tiktok_login, interactive_twitter_login, interactive_xhs_creator_login, interactive_xhs_login, interactive_youtube_login
from app.browser.backends import ACCOUNT_BROWSER_BACKENDS, LOCAL_BACKEND
from app.browser.ip_fingerprint import derive_ip_fingerprint
from app.db import get_session
from app.models import DouyinAccount
from app.platforms.rednote import parse_rednote_self_user
from app.platforms.tiktok import parse_tiktok_app_context
from app.platforms.xhs import parse_self_user as parse_xhs_self_user
from app.profiles import (
    DOMESTIC_PLATFORMS,
    OVERSEAS_PLATFORMS,
    allocate_profile_dir,
    ensure_identity,
    inspect_account_proxy_risk,
    release_proxy_reservation,
    reserve_proxy_from_pool,
    resolve_pool_proxy_row,
)
from app.risk import OperationKind
from app.services import account_profiles as account_profiles_service
from app.services import browser_runtimes as browser_runtimes_service
from app.services import login_sessions as login_sessions_service
from app.services import proxies as proxies_service


async def _run_login(task_id: str, creator: bool = False, account_id: int | None = None,
                     platform: str = "douyin", proxy_choice: str = "auto",
                     browser_backend: str = "default",
                     browser_runtime_id: str = "",
                     fingerprint_overrides: dict | None = None):
    """扫码登录。多账号隔离模型:一账号=一持久 profile。
    - 传 account_id:登录进该账号自己的 profile(重新登录/补创作者登录)。
    - 不传:用「临时 profile」登录,**只有登录成功才建账号**;关窗/超时/取消都不留残号。"""
    import os
    import shutil
    from app.browser import Identity, generate_identity_fields
    app_runtime.login_tasks[task_id] = login_sessions_service._login_task_state(
        status="waiting", platform=platform, creator=creator,
        account_id=account_id)
    fresh_account = account_id is None
    acc_id = account_id
    tmp_profile = ""
    proxy = ""
    proxy_reservation_key = ""
    new_fields = None
    fingerprint_fields = None
    is_fingerprint_environment = False
    login_environment = {}
    nm = ("Xiaohongshu account" if platform == "xhs"
          else "Overseas Xiaohongshu account" if platform == "rednote"
          else "Kuaishou account" if platform == "kuaishou"
          else "Channels account" if platform == "shipinhao"
          else "Bilibili account" if platform == "bilibili"
          else "Instagram account" if platform == "instagram"
          else "Twitter account" if platform == "twitter"
          else "Facebook account" if platform == "facebook"
          else "TikTok account" if platform == "tiktok"
          else "Creator account" if creator else "QR-login accounts")
    try:
        # 1) 准备画像 + identity(新建账号此时不写库,只用临时 profile;代理仅作风险提醒不强拦)
        proxy_warning = ""
        if account_id:
            with get_session() as s:
                acc = s.get(DouyinAccount, account_id)
                if not acc:
                    app_runtime.login_tasks[task_id] = login_sessions_service._login_task_state(
                        status="error", platform=platform, creator=creator,
                        account_id=account_id, error="Account does not exist")
                    return
                ensure_identity(acc, app_runtime.cfg, session=s, assign_proxy=False)
                proxy_warnings = inspect_account_proxy_risk(
                    s,
                    platform=acc.platform,
                    proxy_url=acc.proxy or "",
                    exclude_account_id=acc.id,
                    candidate_exit_ip=acc.exit_ip or "",
                )
                proxy_warning = "；".join(proxy_warnings)
                proxy = acc.proxy or ""
                s.add(acc); s.commit(); s.refresh(acc)
                identity = app_runtime.browser.identity_for(acc)
                acc_id = acc.id
        else:
            acc_id = None
            new_fields = generate_identity_fields(platform=platform)
            tmp_profile = allocate_profile_dir(app_runtime.cfg.engine.profiles_dir)
            choice = (proxy_choice or "").strip()
            if choice.lower() in ("", "none"):
                proxy = ""
            elif choice.lower() == "auto":
                with get_session() as s:
                    proxy_reservation_key = task_id
                    proxy = reserve_proxy_from_pool(
                        s, app_runtime.cfg, proxy_reservation_key, platform=platform)
            else:
                from app.browser.manager import normalize_proxy
                proxy = normalize_proxy(choice)
            with get_session() as s:
                proxy_warnings = inspect_account_proxy_risk(
                    s,
                    platform=platform,
                    proxy_url=proxy,
                )
                proxy_warning = "；".join(proxy_warnings)
            requested_backend = str(browser_backend or "default").strip().lower()
            if requested_backend not in ACCOUNT_BROWSER_BACKENDS:
                requested_backend = "default"
            backend_status = getattr(app_runtime.browser, "backend_status", None)
            effective_backend = ""
            if callable(backend_status):
                effective_backend = browser_runtimes_service._browser_backend_status(
                    requested_backend, browser_runtime_id).get("name", "")
            is_fingerprint_environment = (
                effective_backend == "fingerprint_chromium")
            if is_fingerprint_environment and not str(browser_runtime_id or "").strip():
                picker = getattr(app_runtime.browser, "pick_runtime_for_seed", None)
                if callable(picker):
                    browser_runtime_id = picker(new_fields["fp_seed"])
            if not is_fingerprint_environment:
                browser_runtime_id = ""
                fingerprint_overrides = None
            # 配置了代理或使用指纹内核时，探测真实出口归属地并对齐时区/语言/经纬度
            if proxy or is_fingerprint_environment:
                geo = await proxies_service._proxy_geo(proxy, timeout=6)
                if geo and geo.get("ip"):
                    fingerprint_fields = derive_ip_fingerprint(
                        task_id,
                        geo.get("ip", ""),
                        country=geo.get("country", ""),
                        region=geo.get("region", ""),
                        city=geo.get("city", ""),
                        timezone_id=geo.get("timezone", ""),
                        latitude=geo.get("lat") or 0.0,
                        longitude=geo.get("lon") or 0.0,
                    )
                new_fields = account_profiles_service._merge_prelogin_fingerprint_fields(
                    new_fields, fingerprint_fields, fingerprint_overrides if is_fingerprint_environment else None)
            identity = Identity(
                account_id=None, profile_dir=tmp_profile, identity_mode="native",
                browser_backend=requested_backend,
                browser_runtime_id=str(browser_runtime_id or "").strip(),
                platform=platform,
                proxy=proxy, ua="", viewport_w=new_fields["viewport_w"],
                viewport_h=new_fields["viewport_h"], timezone_id=new_fields["timezone_id"],
                locale=new_fields["locale"], fp_seed=new_fields["fp_seed"],
                fp_platform=new_fields.get("fp_platform", ""),
                fp_platform_version=new_fields.get("fp_platform_version", ""),
                fp_brand=new_fields.get("fp_brand", ""),
                fp_brand_version=new_fields.get("fp_brand_version", ""),
                fp_hardware_concurrency=new_fields.get(
                    "fp_hardware_concurrency", 0),
                fp_gpu_vendor=new_fields.get("fp_gpu_vendor", ""),
                fp_gpu_renderer=new_fields.get("fp_gpu_renderer", ""),
                fp_accept_languages=new_fields.get(
                    "fp_accept_languages", ""),
                fp_disable_spoofing=new_fields.get(
                    "fp_disable_spoofing", ""),
                fp_language_mode=new_fields.get("fp_language_mode", "auto"),
                fp_timezone_mode=new_fields.get("fp_timezone_mode", "auto"),
                fp_viewport_mode=new_fields.get("fp_viewport_mode", "auto"),
                fp_location_mode=new_fields.get("fp_location_mode", "auto"),
                fp_geolocation_permission=new_fields.get(
                    "fp_geolocation_permission", "allow"),
                fp_webrtc_mode=new_fields.get("fp_webrtc_mode", "conceal"),
                fp_extra_args=new_fields.get("fp_extra_args", ""),
                geo_lat=new_fields.get("geo_lat", 0.0),
                geo_lon=new_fields.get("geo_lon", 0.0))

        # 登录轮询返回可诊断但不含代理凭据的实际运行环境。浏览器或版本回退
        # 一眼可见，避免把平台验证误判成单纯的 Cookie/二维码问题。
        login_environment = app_runtime.browser.environment_snapshot(identity, headless=False)
        if proxy_warning and isinstance(login_environment, dict):
            login_environment = {**login_environment, "proxy_warning": proxy_warning}
        app_runtime.login_tasks[task_id] = login_sessions_service._login_task_state(
            status="waiting", platform=platform, creator=creator,
            account_id=account_id, environment=login_environment,
            warning=proxy_warning)

        # 2) 在统一账号/网络入口内扫码，避免与后台任务并行占用 profile。
        @asynccontextmanager
        async def _login_guard():
            if app_runtime.engine is None:
                yield None
                return
            async with app_runtime.engine.operation_guard(
                    account_id, OperationKind.LOGIN,
                    fallback_key=f"login:{task_id}",
                    operation_target=identity) as guarded:
                yield guarded

        async with _login_guard():
            if platform == "xhs":
                reauth_options = {"force_reauth": True} if account_id else {}
                if creator:
                    ok, state_json, nickname = await interactive_xhs_creator_login(
                        app_runtime.browser, identity, **reauth_options)
                else:
                    async def _xhs_verification_status(url: str) -> None:
                        verification = (
                            "/website-login/captcha" in str(url).lower()
                            or "error_code=300012" in str(url).lower()
                        )
                        app_runtime.login_tasks[task_id] = login_sessions_service._login_task_state(
                            status=("verification" if verification else "waiting"),
                            platform=platform,
                            creator=creator, account_id=account_id,
                            hint=(("The current account's Profile has received a Xiaohongshu device security verification; automated tasks "
                                   "are paused. Please complete manual verification only in the currently visible window as prompted "
                                   "by the platform; the system will not automatically retry or bypass the verification page")
                                  if verification else
                                  "Device verification page has been dismissed. Please complete login on the current Xiaohongshu page."),
                            environment=login_environment,
                        )
                    reauth_options["status_callback"] = _xhs_verification_status
                    ok, state_json, nickname = await interactive_xhs_login(
                        app_runtime.browser, identity, timeout_seconds=300,
                        **reauth_options)
            elif platform == "kuaishou":
                reauth_options = {"force_reauth": True} if account_id else {}
                if creator:
                    ok, state_json, nickname = await interactive_ks_creator_login(
                        app_runtime.browser, identity, **reauth_options)
                else:
                    ok, state_json, nickname = await interactive_ks_login(
                        app_runtime.browser, identity, **reauth_options)
            elif platform == "shipinhao":
                reauth_options = {"force_reauth": True} if account_id else {}
                ok, state_json, nickname = await interactive_channels_login(
                    app_runtime.browser, identity, **reauth_options)
            elif platform == "tiktok":
                reauth_options = {"force_reauth": True} if account_id else {}
                ok, state_json, nickname = await interactive_tiktok_login(
                    app_runtime.browser, identity, **reauth_options)
            elif platform == "bilibili":
                reauth_options = {"force_reauth": True} if account_id else {}
                ok, state_json, nickname = await interactive_bilibili_login(
                    app_runtime.browser, identity, **reauth_options)
            elif platform == "rednote":
                reauth_options = {"force_reauth": True} if account_id else {}
                if creator:
                    ok, state_json, nickname = await interactive_rednote_creator_login(
                        app_runtime.browser, identity, **reauth_options)
                else:
                    async def _rn_verification_status(url: str) -> None:
                        verification = (
                            "/website-login/captcha" in str(url).lower()
                            or "error_code=300012" in str(url).lower()
                        )
                        app_runtime.login_tasks[task_id] = login_sessions_service._login_task_state(
                            status=("verification" if verification else "waiting"),
                            platform=platform,
                            creator=creator, account_id=account_id,
                            hint=(("The current account has received an overseas Xiaohongshu device security verification; "
                                   "please complete manual verification in the visible window as prompted on the page. The system will not automatically bypass the verification page")
                                  if verification else
                                  "Security verification cleared. Please complete login on the current overseas Xiaohongshu (RED) page."),
                            environment=login_environment,
                        )
                    reauth_options["status_callback"] = _rn_verification_status
                    ok, state_json, nickname = await interactive_rednote_login(
                        app_runtime.browser, identity, timeout_seconds=300,
                        **reauth_options)
            elif platform == "instagram":
                reauth_options = {"force_reauth": True} if account_id else {}
                ok, state_json, nickname = await interactive_instagram_login(
                    app_runtime.browser, identity, **reauth_options)
            elif platform == "twitter":
                reauth_options = {"force_reauth": True} if account_id else {}
                ok, state_json, nickname = await interactive_twitter_login(
                    app_runtime.browser, identity, **reauth_options)
            elif platform == "facebook":
                reauth_options = {"force_reauth": True} if account_id else {}
                ok, state_json, nickname = await interactive_facebook_login(
                    app_runtime.browser, identity, **reauth_options)
            elif platform == "youtube":
                reauth_options = {"force_reauth": True} if account_id else {}
                ok, state_json, nickname = await interactive_youtube_login(
                    app_runtime.browser, identity, **reauth_options)
            elif creator:
                reauth_options = {"force_reauth": True} if account_id else {}
                ok, state_json, nickname = await interactive_creator_login(
                    app_runtime.browser, identity, **reauth_options)
            else:
                reauth_options = {"force_reauth": True} if account_id else {}
                ok, state_json, nickname = await interactive_login(
                    app_runtime.browser, identity, **reauth_options)

        # 浏览器已经完成实际后端选择；此时快照能反映系统 Chrome 或真实回退。
        login_environment = app_runtime.browser.environment_snapshot(identity, headless=False)
        if proxy_warning and isinstance(login_environment, dict):
            login_environment = {**login_environment, "proxy_warning": proxy_warning}
        temporary_identity_key = identity.key

        # 3) 仅在成功时落库
        if ok and state_json:
            is_xhs = platform == "xhs"
            is_rednote = platform == "rednote"
            is_tiktok = platform == "tiktok"
            observed_profile = {}
            if (is_xhs or is_rednote) and not creator:
                raw_observed = getattr(
                    identity, "observed_login_profile", {}) or {}
                if isinstance(raw_observed, dict):
                    observed_profile = (
                        parse_rednote_self_user(raw_observed)
                        if is_rednote
                        else parse_xhs_self_user(raw_observed)
                    )
            elif is_tiktok:
                raw_observed = getattr(
                    identity, "observed_login_profile", {}) or {}
                if isinstance(raw_observed, dict):
                    parsed = parse_tiktok_app_context(raw_observed) or {}
                    observed_profile = {
                        "nickname": parsed.get("nickname", ""),
                        "uid": parsed.get("uid", ""),
                        "sec_uid": parsed.get("sec_uid", ""),
                        "douyin_id": parsed.get("unique_id", ""),
                        "avatar": parsed.get("avatar", ""),
                        "follower_count": parsed.get("follower_count", 0),
                        "following_count": parsed.get("following_count", 0),
                        "aweme_count": parsed.get("video_count", 0),
                    }
            with get_session() as s:
                if account_id:
                    acc = s.get(DouyinAccount, acc_id)
                else:
                    pool_row = resolve_pool_proxy_row(s, identity.proxy) if identity.proxy else None
                    acc = DouyinAccount(
                        platform=platform,
                        nickname=(observed_profile.get("nickname")
                                  or nickname or nm),
                        uid=observed_profile.get("uid", ""),
                        sec_uid=observed_profile.get("sec_uid", ""),
                        douyin_id=observed_profile.get("douyin_id", ""),
                        avatar=observed_profile.get("avatar", ""),
                        follower_count=observed_profile.get(
                            "follower_count", 0),
                        aweme_count=observed_profile.get("aweme_count", 0),
                        status="active",
                        profile_dir=tmp_profile,
                        proxy_id=(pool_row.id if pool_row else None),
                        proxy=identity.proxy,
                        require_proxy=False,
                        browser_backend=identity.browser_backend,
                        browser_runtime_id=identity.browser_runtime_id,
                        identity_mode="native", ua=identity.ua or "",
                        viewport_w=new_fields["viewport_w"],
                        viewport_h=new_fields["viewport_h"],
                        timezone_id=new_fields["timezone_id"], locale=new_fields["locale"],
                        fp_seed=new_fields["fp_seed"],
                        fp_source_ip=new_fields.get("fp_source_ip", ""),
                        fp_country=new_fields.get("fp_country", ""),
                        fp_region=new_fields.get("fp_region", ""),
                        fp_city=new_fields.get("fp_city", ""),
                        fp_generated_at=(datetime.utcnow()
                                         if is_fingerprint_environment else None),
                        fp_platform=new_fields.get("fp_platform", ""),
                        fp_platform_version=new_fields.get(
                            "fp_platform_version", ""),
                        fp_brand=new_fields.get("fp_brand", ""),
                        fp_brand_version=new_fields.get("fp_brand_version", ""),
                        fp_hardware_concurrency=new_fields.get(
                            "fp_hardware_concurrency", 0),
                        fp_gpu_vendor=new_fields.get("fp_gpu_vendor", ""),
                        fp_gpu_renderer=new_fields.get("fp_gpu_renderer", ""),
                        fp_accept_languages=new_fields.get(
                            "fp_accept_languages", ""),
                        fp_disable_spoofing=new_fields.get(
                            "fp_disable_spoofing", ""),
                        fp_language_mode=new_fields.get(
                            "fp_language_mode", "auto"),
                        fp_timezone_mode=new_fields.get(
                            "fp_timezone_mode", "auto"),
                        fp_viewport_mode=new_fields.get(
                            "fp_viewport_mode", "auto"),
                        fp_location_mode=new_fields.get(
                            "fp_location_mode", "auto"),
                        fp_geolocation_permission=new_fields.get(
                            "fp_geolocation_permission", "allow"),
                        fp_webrtc_mode=new_fields.get(
                            "fp_webrtc_mode", "conceal"),
                        fp_extra_args=new_fields.get("fp_extra_args", ""),
                        geo_lat=new_fields.get("geo_lat", 0.0),
                        geo_lon=new_fields.get("geo_lon", 0.0))
                    s.add(acc); s.commit(); s.refresh(acc); acc_id = acc.id
                if creator:
                    acc.creator_storage_state = state_json
                    if not is_xhs and not acc.storage_state:
                        acc.storage_state = state_json
                elif platform == "kuaishou":
                    # 当前快手 passToken 会在 cp.kuaishou.com 自动换取创作会话；
                    # 一次主站扫码同时可读取和发布，不再要求用户重复扫“创作者登录”。
                    acc.storage_state = state_json
                    acc.creator_storage_state = state_json
                elif platform == "shipinhao":
                    # 视频号一套登录态即读取又发布,两处都写
                    acc.storage_state = state_json
                    acc.creator_storage_state = state_json
                elif platform in {"bilibili", "instagram", "twitter", "facebook"}:
                    # B站 / Instagram / Twitter / Facebook 顶域登录态同时支持读取、发布与私信
                    acc.storage_state = state_json
                    acc.creator_storage_state = state_json
                elif platform == "rednote":
                    # 海外小红书 .rednote.com 顶域会话在主站与创作中心间共享兜底，同时保留独立创作者登录覆盖
                    acc.storage_state = state_json
                    if not acc.creator_storage_state:
                        acc.creator_storage_state = state_json
                else:
                    acc.storage_state = state_json
                if nickname:
                    acc.nickname = nickname
                if observed_profile:
                    acc.nickname = (
                        observed_profile.get("nickname") or acc.nickname)
                    acc.sec_uid = (
                        observed_profile.get("sec_uid") or acc.sec_uid)
                    acc.uid = observed_profile.get("uid") or acc.uid
                    acc.douyin_id = (
                        observed_profile.get("douyin_id") or acc.douyin_id)
                    acc.avatar = observed_profile.get("avatar") or acc.avatar
                    acc.follower_count = (
                        observed_profile.get("follower_count")
                        or acc.follower_count)
                    acc.aweme_count = (
                        observed_profile.get("aweme_count")
                        or acc.aweme_count)
                if acc.identity_mode == "native" and identity.ua:
                    acc.ua = identity.ua
                acc.status = "active"
                s.add(acc); s.commit()

            if fresh_account and acc_id is not None:
                # Promote the successful temporary login identity/session to the
                # new durable account id across all platforms so subsequent exit
                # probes, profile enrichment, merges, and manual browser opens
                # never collide with a lingering temporary `_anon:*` context.
                rebound = getattr(app_runtime.browser, "rebind_context", None)
                if callable(rebound):
                    await rebound(temporary_identity_key, acc_id)
                identity.account_id = acc_id

            # 登录时已经选定并实际使用代理。先明确标记为“已绑定待检测”，
            # 再用同一个真实 BrowserContext 建立出口基线；探测失败不影响登录成功。
            if identity.proxy:
                with get_session() as s:
                    acc = s.get(DouyinAccount, acc_id)
                    if acc and acc.proxy_status == "unknown":
                        acc.proxy_status = "bound"
                        s.add(acc); s.commit()
                try:
                    browser_exit = await app_runtime.browser.probe_browser_exit(
                        identity, timeout_ms=12000)
                    with get_session() as s:
                        acc = s.get(DouyinAccount, acc_id)
                        if acc:
                            acc.proxy_status = "ok"
                            acc.exit_ip = browser_exit.get("ip", "")
                            acc.exit_country = browser_exit.get("country", "")
                            acc.exit_asn = browser_exit.get("asn", "")
                            acc.exit_timezone = browser_exit.get("timezone", "")
                            acc.exit_proxy_signature = app_runtime.browser.proxy_signature(
                                identity.proxy)
                            acc.exit_checked_at = datetime.utcnow()
                            s.add(acc); s.commit()
                except Exception as exc:
                    logging.getLogger("creatorhub.login").debug(
                        "Post-login egress probe deferred (account=%s): %r", acc_id, exc
                    )

            # 登录态已经持久化且账号已经落库：立即通知前端把账号显示出来。
            # 完整资料抓取可能还需数秒，不能让它阻塞“扫码成功”的交互反馈。
            app_runtime.login_tasks[task_id] = login_sessions_service._login_task_state(
                status="persisted", platform=platform, creator=creator,
                account_id=acc_id,
                nickname=nickname or nm,
                hint="QR code confirmed. Verifying login status and syncing account profile",
                environment=login_environment,
            )

            if is_xhs and not creator:
                # 主站登录已经给出 user/me（或二维码完成信号）。保留当前
                # 账号浏览器会话，缺失资料可在同一会话中按需补全。
                profile_status = (
                    "ok" if observed_profile.get("sec_uid")
                    else "deferred")
            else:
                profile_status = await account_profiles_service._enrich_account_profile(
                    acc_id, state_json)   # best-effort
            # 全平台同号去重收敛:若用户在顶栏新建扫码了已存在的同一平台账号(如补创作者态或重复扫码)，
            # 自动将最新登录态收敛至原稳定账号 ID，避免同一平台账号产生两个并发轮询环境。
            with get_session() as s:
                duplicate_ids = duplicate_platform_account_ids(s, acc_id)
            if len(duplicate_ids) > 1:
                await browser_runtimes_service._close_runtime_accounts(duplicate_ids)
                with get_session() as s:
                    merged_accounts = reconcile_platform_accounts(
                        s, platform=platform, account_id=acc_id)
                if merged_accounts:
                    cleanup_merged_profiles(
                        merged_accounts, app_runtime.cfg.engine.profiles_dir)
                    for merge in merged_accounts:
                        if acc_id == merge.removed_id:
                            acc_id = merge.kept_id

            with get_session() as s:
                acc = s.get(DouyinAccount, acc_id)
                final_warnings = inspect_account_proxy_risk(
                    s,
                    platform=acc.platform if acc else platform,
                    proxy_url=(acc.proxy or "") if acc else "",
                    exclude_account_id=acc_id,
                    candidate_exit_ip=(acc.exit_ip or "") if acc else "",
                )
                final_warning = "；".join(final_warnings) or proxy_warning
                app_runtime.login_tasks[task_id] = login_sessions_service._login_task_state(
                    status="confirmed", platform=platform, creator=creator,
                    account_id=acc_id,
                    nickname=acc.nickname if acc else (nickname or nm),
                    profile_status=profile_status,
                    environment=login_environment,
                    warning=final_warning)
        else:
            if fresh_account and tmp_profile:   # 没建账号,清理临时 profile
                try:
                    await app_runtime.browser.close_context(identity.key)
                except Exception:
                    pass
                shutil.rmtree(tmp_profile, ignore_errors=True)
            app_runtime.login_tasks[task_id] = login_sessions_service._login_task_state(
                status="expired", platform=platform, creator=creator,
                account_id=account_id, environment=login_environment)
    except Exception as e:
        _lg = logging.getLogger("creatorhub.login")
        if "VerificationRequired" in type(e).__name__ or "Security verification" in str(e):
            _lg.warning("Account login requires security verification [%s]: %s", platform, e)
        else:
            _lg.exception("Interactive login failed [%s, account=%s]", platform, account_id)
        if fresh_account and acc_id is None and tmp_profile:
            try:
                await app_runtime.browser.close_context(identity.key)
            except Exception:
                pass
            shutil.rmtree(tmp_profile, ignore_errors=True)
        app_runtime.login_tasks[task_id] = login_sessions_service._login_task_state(
            status="error", platform=platform, creator=creator,
            account_id=account_id,
            error=_friendly_login_error(e, platform=platform, has_proxy=bool(proxy)),
            environment=login_environment)
    finally:
        if proxy_reservation_key:
            release_proxy_reservation(proxy_reservation_key)


def _friendly_login_error(exc: Exception, *, platform: str = "", has_proxy: bool = False) -> str:
    """Translate raw Playwright/Chromium network errors into actionable Chinese hints."""
    raw = str(exc or "").strip()
    upper = raw.upper()
    pf = str(platform or "").strip().lower()
    domestic = pf in DOMESTIC_PLATFORMS
    overseas = pf in OVERSEAS_PLATFORMS

    if any(code in upper for code in (
        "ERR_SOCKS_CONNECTION_FAILED",
        "ERR_PROXY_CONNECTION_FAILED",
        "ERR_TUNNEL_CONNECTION_FAILED",
        "SOCKS5 upstream",
    )):
        code_hint = (
            "ERR_SOCKS_CONNECTION_FAILED" if "ERR_SOCKS_CONNECTION_FAILED" in upper
            else "ERR_PROXY_CONNECTION_FAILED" if "ERR_PROXY_CONNECTION_FAILED" in upper
            else "ERR_TUNNEL_CONNECTION_FAILED"
        )
        if domestic:
            return (
                f"Proxy server refused or could not access the target site ({code_hint}): if "
                "you are using an overseas residential proxy (e.g., IPWO), the provider usually blocks mainland China domains such as Douyin/Xiaohongshu; please "
                "switch to \"Local Direct Connection\" or a mainland China proxy node and retry."
            )
        return (
            f"Proxy server connection failed ({code_hint}): the "
            "selected proxy channel is unreachable, the credentials have expired, or access to the target site is denied. Please test node connectivity in \"Proxy Pool\" or switch to another node first."
        )

    if "ERR_PROXY_AUTH" in upper or "HTTP 407" in upper:
        return "Proxy authentication failed (407): Please check that the username and password for this proxy node are valid."

    if any(code in upper for code in ("ERR_TIMED_OUT", "TIMEOUT")):
        if overseas and not has_proxy:
            return "Timed out opening the overseas platform login page: you are currently in \"Direct local connection\" mode, which may be limited by the local network environment. It is recommended to bind an overseas dedicated proxy and try again."
        if has_proxy:
            return "Timed out opening the login page via proxy: the current proxy node has high latency or cannot reach the target platform. Try a different proxy node (domestic platforms can also use direct connection)."
        return "Timed out opening the login page. Please check your local network connection and try again."

    if any(code in upper for code in ("ERR_CONNECTION_CLOSED", "ERR_CONNECTION_RESET", "ERR_EMPTY_RESPONSE")):
        if has_proxy and domestic:
            return (
                "Target page connection was reset or interrupted: the selected proxy may be blocking traffic to domestic sites or the node is unstable. "
                "Consider switching to \"Direct connection\" or changing to a mainland China proxy node."
            )
        if overseas and not has_proxy:
            return "Connection to the overseas platform was reset: direct connection from this machine cannot access the site stably. It is recommended to bind an overseas dedicated proxy and retry."

    return f"{type(exc).__name__}: {raw}"


def _validate_login_browser_backend(
        value: str, runtime_id: str = "", *,
        platform: str = "") -> tuple[str, str]:
    requested = str(value or "default").strip().lower()
    runtime_id = str(runtime_id or "").strip()
    if requested not in ACCOUNT_BROWSER_BACKENDS:
        raise HTTPException(400, "Invalid browser environment value")
    status = browser_runtimes_service._browser_backend_status(requested, runtime_id)
    if not status["available"]:
        raise HTTPException(400, f"Browser environment unavailable: {status['detail']}")
    if str(platform or "").lower() == "xhs" and requested == "default":
        return LOCAL_BACKEND, ""
    return requested, runtime_id


def _validate_prelogin_fingerprint(
        value: dict[str, Any] | None, browser_backend: str,
        browser_runtime_id: str) -> dict | None:
    """Validate optional first-login settings with the normal editor rules."""
    if value is None:
        return None
    status = browser_runtimes_service._browser_backend_status(browser_backend, browser_runtime_id)
    if status.get("name") != "fingerprint_chromium":
        raise HTTPException(400, "Pre-login fingerprint configuration is only supported in fingerprint browser environments")
    if len(json.dumps(value, ensure_ascii=False)) > 12000:
        raise HTTPException(400, "Fingerprint config exceeds length limit before login")
    try:
        body = proxies_service.AccountFingerprintUpdateIn(**value)
    except ValidationError as exc:
        raise HTTPException(400, "Invalid fingerprint config format before login") from exc
    return proxies_service._validate_fingerprint_update(body)
