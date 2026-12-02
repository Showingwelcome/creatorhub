"""Transport capability matrix and per-account isolation diagnostics.

The matrix is the single source of truth for UI labels and routes that must
honour an explicit API-only/browser-only selection.  It deliberately contains
no credentials or proxy addresses.
"""
from __future__ import annotations

import hashlib
import json
import os
from collections import Counter
from pathlib import Path
from typing import Any, Iterable


TRANSPORT_SPECS: tuple[dict[str, Any], ...] = (
    # Douyin reads controlled by douyin_read_mode.
    {"platform": "douyin", "operation": "keyword_collection", "label": "Keyword collection",
     "setting": "douyin_read_mode", "api": True, "browser": True,
     "hybrid_order": "api_first",
     "note": "Hybrid tries direct search/single API first; ordinary compatibility failures can fall back to the browser, while verification_required/risk control enters cooldown without opening the browser"},
    {"platform": "douyin", "operation": "public_monitor", "label": "Public works/comments/danmaku monitoring",
     "setting": "douyin_read_mode", "api": True, "browser": True,
     "auth_protocol": "a_bogus + account-bound webSign",
     "wire_protocol": "JSON / WebSocket protobuf"},
    {"platform": "douyin", "operation": "account_works", "label": "Sync this account's works",
     "setting": "douyin_read_mode", "api": True, "browser": True},
    {"platform": "douyin", "operation": "share_download", "label": "General link download details",
     "setting": "douyin_read_mode", "api": True, "browser": True,
     "hybrid_order": "api_first",
     "note": "Default to API first; fall back to the account browser when normal reads fail; stop on login expiry or security verification"},
    {"platform": "douyin", "operation": "own_work_comments", "label": "Fetch comments on this account's works",
     "setting": "douyin_read_mode", "api": True, "browser": True},
    {"platform": "douyin", "operation": "following_list", "label": "Following list sync",
     "setting": "douyin_read_mode", "api": True, "browser": True},
    {"platform": "douyin", "operation": "account_profile", "label": "Account profile/login health check",
     "setting": "douyin_profile_mode", "api": True, "browser": True},
    {"platform": "douyin", "operation": "followers_list", "label": "Follower list sync",
     "setting": "douyin_followers_mode", "api": True, "browser": True,
     "note": "When the direct API is affected by account risk control, hybrid mode falls back to the browser"},
    {"platform": "douyin", "operation": "dm_sync", "label": "DM conversation/history sync",
     "setting": "douyin_dm_sync_mode", "api": True, "browser": True,
     "auth_protocol": "account Cookie", "wire_protocol": "imapi protobuf",
     "note": "API uses imapi protobuf to initialize the session and read history on demand"},
    {"platform": "douyin", "operation": "creator_danmaku", "label": "Danmaku from this account's creator center",
     "setting": "douyin_creator_danmaku_mode", "api": True, "browser": True,
     "note": "API reads danmaku by this account's work ID; browser mode keeps the Creator Center flow"},
    # Douyin writes controlled by douyin_write_mode.
    {"platform": "douyin", "operation": "comment_write", "label": "Comment/reply sending",
     "setting": "douyin_write_mode", "api": True, "browser": True,
     "hybrid_order": "api_first"},
    {"platform": "douyin", "operation": "follow_write", "label": "Follow/Unfollow",
     "setting": "douyin_write_mode", "api": True, "browser": True,
     "hybrid_order": "api_first"},
    {"platform": "douyin", "operation": "dm_send", "label": "DM sent in existing conversation",
     "setting": "douyin_write_mode", "api": True, "browser": True,
     "hybrid_order": "api_first", "auth_protocol": "account Cookie",
     "wire_protocol": "imapi protobuf"},
    {"platform": "douyin", "operation": "publish", "label": "Publish Post",
     "setting": "douyin_publish_mode", "api": False, "browser": True,
     "note": "Upload authentication and submission signature still rely on the Creator Center page"},

    # XHS modes that are actually configurable today.
    {"platform": "xhs", "operation": "public_monitor", "label": "Read posts/keywords/public comments",
     "setting": "xhs_read_mode", "api": True, "browser": True,
     "auth_protocol": "x-s / x-t / x-s-common + a1",
     "wire_protocol": "JSON", "signer_runtime": "persistent_node"},
    {"platform": "xhs", "operation": "comment_write", "label": "Comment/reply sending",
     "setting": "xhs_comment_write_mode", "api": True, "browser": True,
     "manual": True, "native_browser_override": True},
    {"platform": "xhs", "operation": "publish", "label": "Publish Post",
     "setting": "xhs_publish_mode", "api": True, "browser": True,
     "native_browser_override": True,
     "auth_protocol": "x-s / x-t / x-rap-param + COS HMAC-SHA1",
     "wire_protocol": "JSON + binary upload"},
    {"platform": "xhs", "operation": "follows", "label": "Following/Followers list",
     "setting": "", "fixed": "unavailable", "api": False, "browser": False,
     "note": "This list is not available on the web version"},
    # Rednote (海外小红书): strictly isolated rednote.com 4-domain boundary + XYS/XYW+b1 API & RPA.
    {"platform": "rednote", "operation": "public_monitor", "label": "Read posts/keywords/favorites and public comments",
     "setting": "rednote_read_mode", "default": "hybrid", "api": True, "browser": True,
     "hybrid_order": "api_first",
     "auth_protocol": "rednote.com Cookie + XYS / XYW + b1 / dsllt + a1",
     "wire_protocol": "HTTPS JSON + SSR __INITIAL_STATE__"},
    {"platform": "rednote", "operation": "account_works", "label": "Sync this account's profile/works and manage visibility & deletion",
     "setting": "rednote_read_mode", "default": "hybrid", "api": True, "browser": True,
     "hybrid_order": "api_first",
     "auth_protocol": "webapi.rednote.com + creator.rednote.com XYS/XYW + b1",
     "wire_protocol": "HTTPS JSON"},
    {"platform": "rednote", "operation": "publish", "label": "Image-text and video note publishing",
     "setting": "rednote_publish_mode", "default": "browser", "api": True, "browser": True,
     "auth_protocol": "creator.rednote.com RPA / experimental XYS + b1 + x-rap-param (//webapi.rednote.com)",
     "wire_protocol": "COS upload + HTTPS JSON"},
    {"platform": "rednote", "operation": "comment_write", "label": "Comment writing and auto-scheduling",
     "setting": "", "fixed": "unavailable", "api": False, "browser": False,
     "note": "Overseas RedNote does not yet support comment posting and auto-scheduling"},
    {"platform": "rednote", "operation": "dm_sync", "label": "DM conversations/auto-reply",
     "setting": "", "fixed": "unavailable", "api": False, "browser": False,
     "note": "Overseas RedNote has not yet opened the China RWP direct message protocol channel"},
    {"platform": "rednote", "operation": "follows", "label": "Following/Followers list",
     "setting": "", "fixed": "unavailable", "api": False, "browser": False,
     "note": "This list is not available on the web version"},
    # Platforms without a supported direct transport remain explicit rather
    # than being silently grouped under a global API selector.
    {"platform": "kuaishou", "operation": "account_management", "label": "Write posts/comments/follows",
     "setting": "", "fixed": "browser", "api": False, "browser": True},
    {"platform": "shipinhao", "operation": "account_management", "label": "Posts/comments/publishing",
     "setting": "", "fixed": "browser", "api": False, "browser": True,
     "auth_protocol": "X-WECHAT-UIN + device fingerprint + plugin session",
     "wire_protocol": "JSON / form requests"},
    {"platform": "shipinhao", "operation": "finder_protocol", "label": "Search / Creator / Full comment protocol collection",
     "setting": "channels_read_mode", "api": True, "browser": True,
     "hybrid_order": "api_first",
     "requires_channels_cdp": True,
     "auth_protocol": "WeixinJSBridge finderH5ExtTransfer (cmdid 10753) + WMPF loopback CDP",
     "wire_protocol": "Loopback CDP / WMPF protobuf + JSON",
     "note": "auto mode reuses the logged-in desktop WeChat native Finder service first, falling back to the Creator Assistant page when unreachable"},
    {"platform": "shipinhao", "operation": "share_download", "label": "Share parsing and encrypted video WxIsaac64 decoding",
     "setting": "channels_read_mode", "api": True, "browser": True,
     "hybrid_order": "api_first",
     "requires_channels_cdp": True,
     "auth_protocol": "finderGetCommentDetail + finder-preview API + WxIsaac64 128KiB XOR",
     "wire_protocol": "HTTPS JSON + encrypted MP4 stream"},
    # Bilibili WBI / Cookie / Broadcast Protobuf + member.bilibili.com RPA.
    {"platform": "bilibili", "operation": "public_monitor", "label": "Space/search/comment/danmaku reading",
     "setting": "bilibili_read_mode", "api": True, "browser": True,
     "hybrid_order": "api_first",
     "auth_protocol": "WBI w_rid/wts + buvid3/4 + SESSDATA",
     "wire_protocol": "HTTPS JSON + deflate XML danmaku"},
    {"platform": "bilibili", "operation": "account_works", "label": "This account's profile / creator center uploads / statistics",
     "setting": "bilibili_read_mode", "api": True, "browser": True,
     "hybrid_order": "api_first",
     "auth_protocol": "SESSDATA + bili_jct + RSA-OAEP correspond refresh",
     "wire_protocol": "HTTPS JSON"},
    {"platform": "bilibili", "operation": "following_list", "label": "Following list sync",
     "setting": "bilibili_read_mode", "api": True, "browser": True,
     "hybrid_order": "api_first",
     "auth_protocol": "SESSDATA + /x/relation/followings",
     "wire_protocol": "HTTPS JSON"},
    {"platform": "bilibili", "operation": "followers_list", "label": "Follower list sync",
     "setting": "bilibili_read_mode", "api": True, "browser": True,
     "hybrid_order": "api_first",
     "auth_protocol": "SESSDATA + /x/relation/followers",
     "wire_protocol": "HTTPS JSON"},
    {"platform": "bilibili", "operation": "dm_sync", "label": "DM conversations/history and Broadcast push",
     "setting": "bilibili_read_mode", "api": True, "browser": False,
     "auth_protocol": "SESSDATA + WBI new_sessions + Broadcast AuthReq",
     "wire_protocol": "HTTPS JSON + WSS 8-type Protobuf WatchNotify"},
    {"platform": "bilibili", "operation": "comment_write", "label": "Comment/reply/like/delete and follow",
     "setting": "bilibili_write_mode", "api": True, "browser": True,
     "hybrid_order": "api_first",
     "auth_protocol": "bili_jct CSRF + SESSDATA",
     "wire_protocol": "x-www-form-urlencoded"},
    {"platform": "bilibili", "operation": "dm_send", "label": "Send DM",
     "setting": "bilibili_write_mode", "api": True, "browser": False,
     "auth_protocol": "WBI (w_sender_uid/w_receiver_id/w_dev_id) + bili_jct",
     "wire_protocol": "x-www-form-urlencoded"},
    {"platform": "bilibili", "operation": "publish", "label": "Video submission and image-text post publishing",
     "setting": "", "fixed": "browser", "api": False, "browser": True,
     "auth_protocol": "member.bilibili.com RPA + add/v3 payload merge",
     "wire_protocol": "UPOS + HTTPS JSON"},
    # Instagram Mobile API v1 (Bearer IGT:2 + SIGNATURE.) + Web Session HTTP + Web RPA.
    {"platform": "instagram", "operation": "public_monitor", "label": "Profile/hashtags/Reels/comment reading",
     "setting": "instagram_read_mode", "api": True, "browser": True,
     "hybrid_order": "api_first",
     "auth_protocol": "Bearer IGT:2 + Web Cookie / X-CSRFToken",
     "wire_protocol": "HTTPS JSON + chunked NDJSON (clips/user)"},
    {"platform": "instagram", "operation": "account_works", "label": "Sync this account's profile and works list",
     "setting": "instagram_read_mode", "api": True, "browser": True,
     "hybrid_order": "api_first",
     "auth_protocol": "Bearer IGT:2 + response header token writeback",
     "wire_protocol": "HTTPS JSON"},
    {"platform": "instagram", "operation": "following_list", "label": "Following list sync",
     "setting": "instagram_read_mode", "api": True, "browser": True,
     "hybrid_order": "api_first",
     "auth_protocol": "Bearer IGT:2 + RankTokenCache (/friendships/following/)",
     "wire_protocol": "HTTPS JSON"},
    {"platform": "instagram", "operation": "followers_list", "label": "Follower list sync",
     "setting": "instagram_read_mode", "api": True, "browser": True,
     "hybrid_order": "api_first",
     "auth_protocol": "Bearer IGT:2 + RankTokenCache (/friendships/followers/)",
     "wire_protocol": "HTTPS JSON"},
    {"platform": "instagram", "operation": "dm_sync", "label": "Direct v2 DM inbox and history sync",
     "setting": "instagram_read_mode", "api": True, "browser": False,
     "auth_protocol": "Bearer IGT:2 + Web direct_v2/inbox fallback",
     "wire_protocol": "HTTPS JSON (microsecond timestamp)"},
    {"platform": "instagram", "operation": "comment_write", "label": "Comment/reply/like and follow",
     "setting": "instagram_write_mode", "api": True, "browser": True,
     "hybrid_order": "api_first",
     "auth_protocol": "signed_body=SIGNATURE. + HMAC-SHA256 user_breadcrumb",
     "wire_protocol": "x-www-form-urlencoded"},
    {"platform": "instagram", "operation": "dm_send", "label": "Direct v2 DM sending (text/link/image/video)",
     "setting": "instagram_write_mode", "api": True, "browser": False,
     "auth_protocol": "Bearer IGT:2 + unique_time_id client_context",
     "wire_protocol": "x-www-form-urlencoded (broadcast/text | link | configure_*)"},
    {"platform": "instagram", "operation": "publish", "label": "Image-text/Carousel/Reels/Stories publishing",
     "setting": "instagram_write_mode", "api": True, "browser": True,
     "hybrid_order": "api_first", "native_browser_override": True,
     "auth_protocol": "rupload_igphoto/igvideo + %20 SIGNATURE. configure + Web RPA",
     "wire_protocol": "Binary stream + x-www-form-urlencoded"},
    # X (Twitter): Syndication/REST v1.1 lightweight HTTP + isolated Browser GraphQL interception & RPA.
    {"platform": "twitter", "operation": "public_monitor", "label": "Profile/keyword/tweet details and comment reading",
     "setting": "twitter_read_mode", "api": True, "browser": True,
     "hybrid_order": "api_first",
     "auth_protocol": "Syndication token + auth_token/ct0 + Browser GraphQL interception",
     "wire_protocol": "HTTPS JSON (UserTweets / SearchTimeline / TweetDetail)"},
    {"platform": "twitter", "operation": "account_works", "label": "Sync this account's profile and tweet list",
     "setting": "twitter_read_mode", "api": True, "browser": True,
     "hybrid_order": "api_first",
     "auth_protocol": "OAuth2Session Bearer + ct0 CSRF + Browser UserTweets",
     "wire_protocol": "HTTPS JSON"},
    {"platform": "twitter", "operation": "following_list", "label": "Following list sync",
     "setting": "twitter_read_mode", "api": False, "browser": True,
     "note": "X Following GraphQL requires browser x-client-transaction-id signature",
     "auth_protocol": "Isolated Browser Session (Following GraphQL + UserCell)",
     "wire_protocol": "HTTPS JSON"},
    {"platform": "twitter", "operation": "followers_list", "label": "Follower list sync",
     "setting": "twitter_read_mode", "api": False, "browser": True,
     "note": "X Followers GraphQL requires browser x-client-transaction-id signature",
     "auth_protocol": "Isolated Browser Session (Followers GraphQL + UserCell)",
     "wire_protocol": "HTTPS JSON"},
    {"platform": "twitter", "operation": "dm_sync", "label": "X DM inbox and conversation history sync",
     "setting": "twitter_read_mode", "api": True, "browser": True,
     "hybrid_order": "api_first",
     "auth_protocol": "OAuth2Session Bearer + ct0 (/i/api/1.1/dm/inbox_initial_state) + Browser fallback",
     "wire_protocol": "HTTPS JSON"},
    {"platform": "twitter", "operation": "comment_write", "label": "Reply/Like/Retweet/Quote and Follow",
     "setting": "twitter_write_mode", "fixed": "browser", "api": False, "browser": True,
     "auth_protocol": "Isolated Browser RPA + CreateTweet/FavoriteTweet/CreateRetweet confirm",
     "wire_protocol": "Browser GraphQL JSON"},
    {"platform": "twitter", "operation": "dm_send", "label": "X DM sending",
     "setting": "twitter_write_mode", "fixed": "browser", "api": False, "browser": True,
     "auth_protocol": "Isolated Browser RPA + dm/new2.json confirm",
     "wire_protocol": "Browser REST/GraphQL JSON"},
    {"platform": "twitter", "operation": "publish", "label": "Text-only/image gallery (≤4)/video tweet posting and first comment",
     "setting": "twitter_write_mode", "fixed": "browser", "api": False, "browser": True,
     "auth_protocol": "x.com/compose/post RPA + CreateTweet rest_id interception",
     "wire_protocol": "Chunked media upload + GraphQL CreateTweet"},
    # Facebook: Pure-HTTP SSR + dynamic live-learned RelayModern /api/graphql/ + isolated Browser fallback & RPA.
    {"platform": "facebook", "operation": "public_monitor", "label": "Profile/group/keyword/post details and comment reading",
     "setting": "facebook_read_mode", "api": True, "browser": True,
     "hybrid_order": "api_first",
     "auth_protocol": "c_user/xs + dynamic fb_dtsg/lsd + live GraphQL Registry + Browser fallback",
     "wire_protocol": "HTTPS SSR + RelayModern /api/graphql/ (NDJSON)"},
    {"platform": "facebook", "operation": "account_works", "label": "Sync this account's profile, Pages, groups, and posts",
     "setting": "facebook_read_mode", "api": True, "browser": True,
     "hybrid_order": "api_first",
     "auth_protocol": "c_user/xs + dynamic GraphQL Registry + i_user Page Switch + Browser fallback",
     "wire_protocol": "HTTPS SSR + RelayModern /api/graphql/"},
    {"platform": "facebook", "operation": "following_list", "label": "Friends/Following list sync",
     "setting": "facebook_read_mode", "api": False, "browser": True,
     "auth_protocol": "Isolated Browser Session (me/friends & following)",
     "wire_protocol": "Browser DOM / GraphQL"},
    {"platform": "facebook", "operation": "followers_list", "label": "Follower list sync",
     "setting": "facebook_read_mode", "api": False, "browser": True,
     "auth_protocol": "Isolated Browser Session (me/followers)",
     "wire_protocol": "Browser DOM / GraphQL"},
    {"platform": "facebook", "operation": "dm_sync", "label": "Messenger direct message inbox and conversation history sync",
     "setting": "facebook_read_mode", "api": False, "browser": True,
     "auth_protocol": "Isolated Browser Session (/messages/t/)",
     "wire_protocol": "Browser DOM / Messenger"},
    {"platform": "facebook", "operation": "comment_write", "label": "Comment/reply/7 emoji reactions/share/follow and join group",
     "setting": "facebook_write_mode", "fixed": "browser", "api": False, "browser": True,
     "auth_protocol": "Isolated Browser RPA + Optional i_user Page Identity",
     "wire_protocol": "Browser Comet GraphQL"},
    {"platform": "facebook", "operation": "dm_send", "label": "Messenger direct message sending (text/image)",
     "setting": "facebook_write_mode", "fixed": "browser", "api": False, "browser": True,
     "auth_protocol": "Isolated Browser RPA (/messages/t/ & Profile Message)",
     "wire_protocol": "Browser Messenger"},
    {"platform": "facebook", "operation": "publish", "label": "Personal profile/Page/Group/Story posting and first comment",
     "setting": "facebook_write_mode", "fixed": "browser", "api": False, "browser": True,
     "auth_protocol": "Isolated Browser RPA + i_user Page Switch + ComposerStoryCreate interception",
     "wire_protocol": "Browser Media Upload + Comet GraphQL"},
    # YouTube: SSR ytInitialData + Innertube Web (/youtubei/v1/*) + isolated Browser fallback & Studio RPA.
    {"platform": "youtube", "operation": "public_monitor", "label": "Channel/Shorts/keyword search and comment reading",
     "setting": "youtube_read_mode", "api": True, "browser": True,
     "hybrid_order": "api_first",
     "auth_protocol": "Google/YouTube Cookie + SAPISIDHASH + Innertube Web + Browser fallback",
     "wire_protocol": "HTTPS SSR (ytInitialData) + Innertube JSON"},
    {"platform": "youtube", "operation": "account_works", "label": "Sync this account's channel profile, multi-channel switching list, and videos",
     "setting": "youtube_read_mode", "api": True, "browser": True,
     "hybrid_order": "api_first",
     "auth_protocol": "SAPISIDHASH + account_menu / channel_switcher + Browser fallback",
     "wire_protocol": "HTTPS SSR + Innertube JSON"},
    {"platform": "youtube", "operation": "following_list", "label": "Subscribed channel list synced",
     "setting": "youtube_read_mode", "api": True, "browser": True,
     "hybrid_order": "api_first",
     "auth_protocol": "Google/YouTube Cookie (/feed/channels) + Browser fallback",
     "wire_protocol": "HTTPS SSR + Innertube browse"},
    {"platform": "youtube", "operation": "followers_list", "label": "Subscriber (follower) list",
     "setting": "", "fixed": "unavailable", "api": False, "browser": False,
     "note": "YouTube web does not expose the full subscriber list"},
    {"platform": "youtube", "operation": "dm_sync", "label": "In-site DM",
     "setting": "", "fixed": "unavailable", "api": False, "browser": False,
     "note": "YouTube has no built-in DM feature"},
    {"platform": "youtube", "operation": "comment_write", "label": "Comment/reply/like/dislike/subscribe and watch for account warming",
     "setting": "youtube_write_mode", "fixed": "browser", "api": False, "browser": True,
     "auth_protocol": "Isolated Browser RPA + Optional channel_switcher Identity",
     "wire_protocol": "Browser YouTube Web / Shorts DOM"},
    {"platform": "youtube", "operation": "publish", "label": "YouTube Studio video/Shorts publishing and first comment",
     "setting": "youtube_write_mode", "fixed": "browser", "api": False, "browser": True,
     "auth_protocol": "studio.youtube.com RPA + channel_switcher + Custom Thumbnail & Playlists",
     "wire_protocol": "Browser Studio Upload + Visibility Review"},
    {"platform": "youtube", "operation": "share_download", "label": "Single video/Shorts recognition and HD audio/video download",
     "setting": "youtube_read_mode", "api": True, "browser": True,
     "hybrid_order": "api_first",
     "auth_protocol": "yt-dlp + Account Cookies + FFmpeg lossless muxing",
     "wire_protocol": "HTTPS Adaptive DASH / Progressive MP4"},
)


def _setting_value(cfg: Any, name: str, default: str = "browser") -> str:
    engine = getattr(cfg, "engine", cfg)
    return str(getattr(engine, name, default) or default).strip().lower()


def _channels_cdp_readiness(cfg: Any) -> dict[str, Any]:
    engine = getattr(cfg, "engine", cfg)
    proxy_enabled = bool(getattr(engine, "channels_proxy_enabled", False))
    endpoint = str(getattr(engine, "channels_cdp_endpoint", "") or "").strip()
    endpoint_file = str(getattr(engine, "channels_cdp_endpoint_file", "") or "").strip()
    if proxy_enabled:
        from .platforms.channels.proxy_bridge import get_active_proxy_manager

        mgr = get_active_proxy_manager()
        if mgr is None or not mgr.running:
            return {
                "configured": True,
                "ready": False,
                "source": "proxy",
                "error": "Built-in WeChat Channels proxy mode is enabled, but the local proxy has not started yet",
            }
        st = mgr.status()
        if int(st.get("ready_pages") or 0) > 0:
            return {
                "configured": True,
                "ready": True,
                "source": "proxy",
                "error": "",
            }
        if int(st.get("connected_pages") or 0) > 0:
            return {
                "configured": True,
                "ready": False,
                "source": "proxy",
                "error": "WeChat Channels page connected, waiting for protocol runtime to finish loading",
            }
        return {
            "configured": True,
            "ready": False,
            "source": "proxy",
            "error": "The built-in Channels proxy is running. Please open a Channels page once in desktop WeChat",
        }
    if endpoint_file:
        from .platforms.channels.wmpf_cdp import inspect_endpoint_file

        info = inspect_endpoint_file(endpoint_file)
        ready = bool(info.get("exists") and info.get("valid"))
        return {
            "configured": True,
            "ready": ready,
            "source": "endpoint_file",
            "error": "" if ready else str(info.get("error") or "Passphrase file unavailable"),
        }
    if endpoint:
        return {
            "configured": True,
            "ready": True,
            "source": "endpoint",
            "error": "",
        }
    return {
        "configured": False,
        "ready": False,
        "source": "none",
        "error": "",
    }


def transport_spec(platform: str, operation: str) -> dict[str, Any]:
    for spec in TRANSPORT_SPECS:
        if spec["platform"] == platform and spec["operation"] == operation:
            return spec
    raise KeyError(f"unknown transport operation: {platform}/{operation}")


def resolve_transport(cfg: Any, platform: str, operation: str,
                      account: Any = None) -> dict[str, Any]:
    """Return configured and effective transport for one operation."""
    spec = transport_spec(platform, operation)
    setting = str(spec.get("setting") or "")
    fallback_default = str(spec.get("default") or "browser")
    configured = str(spec.get("fixed") or (
        _setting_value(cfg, setting, fallback_default) if setting else fallback_default))
    effective = configured
    reason = ""

    if (spec.get("native_browser_override") and account is not None
            and getattr(account, "identity_mode", "") == "native"
            and configured == "api"):
        effective = "browser"
        reason = "Native identity accounts always use the browser channel"
    elif configured in {"protocol", "native"}:
        if spec.get("api"):
            effective = "api"
        else:
            effective = "unavailable"
            reason = str(spec.get("note") or "This operation is not supported via the native protocol")
    elif configured == "manual" and spec.get("manual"):
        effective = "manual"
    elif configured in {"hybrid", "auto"}:
        if spec.get("api") and spec.get("browser"):
            effective = "hybrid"
        elif spec.get("api"):
            effective = "api"
        elif spec.get("browser"):
            effective = "browser"
            reason = str(spec.get("note") or "This operation is only supported via browser")
        else:
            effective = "unavailable"
    elif configured == "api" and not spec.get("api"):
        effective = "unavailable"
        reason = str(spec.get("note") or "This operation is not supported via API")
    elif configured == "browser" and not spec.get("browser"):
        effective = "unavailable"
        reason = str(spec.get("note") or "This operation is not supported via browser")
    elif configured not in {"api", "browser", "manual", "unavailable"}:
        effective = "unavailable"
        reason = "Invalid configuration value"

    if spec.get("requires_channels_cdp") and effective not in {"browser", "unavailable"}:
        readiness = _channels_cdp_readiness(cfg)
        if not readiness["ready"]:
            prefix = f"{readiness['error']}；" if readiness["error"] else "Local WeChat CDP endpoint not configured; "
            if configured in {"protocol", "native"}:
                effective = "unavailable"
                reason = readiness["error"] or "Local WeChat Finder CDP endpoint not configured. Please set it in \"Settings → Channels WeChat Channel\""
            elif operation == "finder_protocol":
                effective = "browser"
                reason = prefix + "Currently falling back to Creator Assistant only for reading this account's posts and comments"
            else:
                effective = "api"
                reason = prefix + "Share parsing uses public preview API only (encrypted video decoding requires WeChat channel connection)"
        elif not reason:
            if readiness["source"] == "proxy":
                reason = "Connected to desktop WeChat Channels protocol channel via built-in local proxy"
            elif readiness["source"] == "endpoint_file":
                reason = "WMPF control token file is ready; can connect to local WeChat Finder protocol"
            else:
                reason = "Local WeChat Finder CDP endpoint configured"

    fallback = (
        "browser_on_confirmed_failure" if effective == "hybrid" else "none")
    if effective == "hybrid" and spec.get("hybrid_order") == "browser_first":
        fallback = "api_on_inconclusive_browser_failure"
    return {
        **spec,
        "configured_mode": configured,
        "effective_mode": effective,
        "fallback": fallback,
        "opens_browser": effective in {"browser", "hybrid"},
        "reason": reason,
    }


def douyin_client_environment(source: Any) -> dict[str, Any]:
    """Map an account/Identity to direct-request browser parameters."""
    locale = str(getattr(source, "locale", "") or "zh-CN")
    accept = str(getattr(source, "fp_accept_languages", "") or "").strip()
    if not accept:
        accept = f"{locale},{locale.split('-', 1)[0]};q=0.9"
    return {
        "locale": locale,
        "accept_language": accept,
        "screen_width": max(320, int(getattr(source, "viewport_w", 0) or 1536)),
        "screen_height": max(240, int(getattr(source, "viewport_h", 0) or 864)),
    }


def _normalized_path(value: str) -> str:
    if not value:
        return ""
    return os.path.normcase(str(Path(value).expanduser().resolve()))


def _state_fingerprint(account: Any) -> str:
    raw = str(getattr(account, "storage_state", "") or
              getattr(account, "creator_storage_state", "") or "")
    if not raw:
        return ""
    # Normalize JSON when possible so formatting differences do not hide a
    # duplicate login state.  Only the digest is retained.
    try:
        raw = json.dumps(json.loads(raw), ensure_ascii=False, sort_keys=True,
                         separators=(",", ":"))
    except (TypeError, ValueError):
        pass
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def build_transport_matrix(cfg: Any, accounts: Iterable[Any]) -> dict[str, Any]:
    from app.browser.manager import normalize_proxy

    accounts = list(accounts)
    rows = [resolve_transport(cfg, spec["platform"], spec["operation"])
            for spec in TRANSPORT_SPECS]
    profile_keys = [_normalized_path(str(getattr(a, "profile_dir", "") or ""))
                    for a in accounts]
    proxy_keys = [normalize_proxy(str(getattr(a, "proxy", "") or "").strip()) for a in accounts]
    exit_keys = [str(getattr(a, "exit_ip", "") or "").strip() for a in accounts]
    state_keys = [_state_fingerprint(a) for a in accounts]
    profile_counts = Counter(value for value in profile_keys if value)
    proxy_counts = Counter(value for value in proxy_keys if value)
    exit_counts = Counter(value for value in exit_keys if value)
    same_pf_proxy_counts = Counter(
        (str(getattr(a, "platform", "") or ""), p)
        for a, p in zip(accounts, proxy_keys)
        if p
    )
    same_pf_exit_counts = Counter(
        (str(getattr(a, "platform", "") or ""), ip)
        for a, ip in zip(accounts, exit_keys)
        if ip
    )
    state_counts = Counter(value for value in state_keys if value)
    isolation = []
    for account, profile_key, proxy_key, exit_key, state_key in zip(
            accounts, profile_keys, proxy_keys, exit_keys, state_keys):
        pf = str(getattr(account, "platform", "") or "")
        profile_isolated = bool(profile_key and profile_counts[profile_key] == 1)
        credential_isolated = bool(state_key and state_counts[state_key] == 1)
        same_pf_shared = bool(
            (proxy_key and same_pf_proxy_counts[(pf, proxy_key)] > 1)
            or (exit_key and same_pf_exit_counts[(pf, exit_key)] > 1)
        )
        network_isolated = bool(
            proxy_key
            and proxy_counts[proxy_key] == 1
            and (not exit_key or exit_counts[exit_key] == 1)
            and not same_pf_shared
        )
        environment_seed = "|".join((
            str(getattr(account, "id", "") or ""), state_key,
            str(getattr(account, "ua", "") or ""), proxy_key, exit_key,
            str(getattr(account, "locale", "") or ""),
            str(getattr(account, "viewport_w", "") or ""),
            str(getattr(account, "viewport_h", "") or ""),
        ))
        warnings: list[str] = []
        if not profile_isolated:
            warnings.append("Browser profile missing or duplicated")
        if not credential_isolated:
            warnings.append("Login state missing or duplicated with another account")
        if not proxy_key:
            warnings.append("Risk alert: No proxy bound (currently using direct local connection; for overseas or multiple accounts on the same platform, configure independent proxies to prevent association)")
        elif same_pf_shared:
            warnings.append("Risk alert: Multiple accounts on the same platform are sharing the same proxy or exit IP (not blocked; one proxy per account is recommended)")
        elif not network_isolated:
            warnings.append("Reminder: Multiple accounts across platforms reuse the same proxy or exit IP.")
        isolation.append({
            "account_id": getattr(account, "id", None),
            "platform": pf,
            "nickname": str(getattr(account, "nickname", "") or ""),
            "status": str(getattr(account, "status", "") or ""),
            "profile_isolated": profile_isolated,
            "credential_isolated": credential_isolated,
            "api_session_isolated": True,
            "network_isolated": network_isolated,
            "network_scope": (
                "Dedicated proxy" if network_isolated
                else "No proxy configured" if not proxy_key
                else "Shared exit for the same platform" if same_pf_shared
                else "Cross-platform reused proxy"
            ),
            "api_environment_aligned": bool(
                getattr(account, "ua", "") and getattr(account, "locale", "")
                and getattr(account, "viewport_w", 0)
                and getattr(account, "viewport_h", 0)),
            "environment_id": hashlib.sha256(
                environment_seed.encode("utf-8")).hexdigest()[:12],
            "warnings": warnings,
        })
    channels_readiness = _channels_cdp_readiness(cfg)
    return {
        "settings": {
            "douyin_read_mode": _setting_value(cfg, "douyin_read_mode", "hybrid"),
            "douyin_profile_mode": _setting_value(cfg, "douyin_profile_mode", "hybrid"),
            "douyin_followers_mode": _setting_value(cfg, "douyin_followers_mode", "hybrid"),
            "douyin_dm_sync_mode": _setting_value(cfg, "douyin_dm_sync_mode", "hybrid"),
            "douyin_creator_danmaku_mode": _setting_value(
                cfg, "douyin_creator_danmaku_mode", "hybrid"),
            "douyin_publish_mode": _setting_value(cfg, "douyin_publish_mode", "browser"),
            "douyin_write_mode": _setting_value(cfg, "douyin_write_mode", "hybrid"),
            "xhs_read_mode": _setting_value(cfg, "xhs_read_mode", "api"),
            "rednote_read_mode": _setting_value(cfg, "rednote_read_mode", "hybrid"),
            "rednote_publish_mode": _setting_value(cfg, "rednote_publish_mode", "browser"),
            "xhs_publish_mode": _setting_value(cfg, "xhs_publish_mode", "browser"),
            "xhs_comment_write_mode": _setting_value(
                cfg, "xhs_comment_write_mode", "browser"),
            "channels_read_mode": _setting_value(cfg, "channels_read_mode", "auto"),
            "bilibili_read_mode": _setting_value(cfg, "bilibili_read_mode", "hybrid"),
            "bilibili_write_mode": _setting_value(cfg, "bilibili_write_mode", "hybrid"),
            "instagram_read_mode": _setting_value(cfg, "instagram_read_mode", "hybrid"),
            "instagram_write_mode": _setting_value(cfg, "instagram_write_mode", "hybrid"),
            "twitter_read_mode": _setting_value(cfg, "twitter_read_mode", "hybrid"),
            "twitter_write_mode": _setting_value(cfg, "twitter_write_mode", "browser"),
            "facebook_read_mode": _setting_value(cfg, "facebook_read_mode", "hybrid"),
            "facebook_write_mode": _setting_value(cfg, "facebook_write_mode", "browser"),
            "channels_cdp_configured": channels_readiness["configured"],
            "channels_cdp_ready": channels_readiness["ready"],
            "channels_cdp_source": channels_readiness["source"],
        },
        "rows": rows,
        "accounts": isolation,
    }
