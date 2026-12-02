// 03-navigation-platform.js — Eleven-platform context switching, platform-specific form show/hide, and workspace tab navigation.
// ─── Platform Switch (Douyin / Xiaohongshu) ───

async function exportMonitorReport(explicitBtn = null) {
  const btn = explicitBtn || evtBtn();
  const params = new URLSearchParams({ platform: PLATFORM });
  await withBusy(btn, "Exporting", async () => {
    try {
      const response = await apiFetch("/api/reports/monitor.xlsx?" + params.toString());
      if (!response.ok) {
        let message = response.status;
        try {
          const body = await response.json();
          message = body.detail || message;
        } catch (e) { }
        throw new Error(message);
      }
      const blob = await response.blob();
      const disposition = response.headers.get("content-disposition") || "";
      const matched = disposition.match(/filename="?([^";]+)"?/i);
      const filename = matched ? matched[1] :
        `creatorhub_monitor_report_${new Date().toISOString().slice(0, 19).replace(/[-:T]/g, "")}.xlsx`;
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast("Excel monitoring report exported", "ok");
    } catch (e) {
      toast("Report export failed: " + e.message, "err");
    }
  });
}


async function _downloadExcelReport(path, fallbackName) {
  const response = await apiFetch(path);
  if (!response.ok) {
    let message = response.status >= 500 ? `Server error (${response.status})` : `HTTP ${response.status}`;
    try {
      const body = await response.json();
      message = body.detail || message;
    } catch (e) { }
    throw new Error(message);
  }
  const blob = await response.blob();
  const disposition = response.headers.get("content-disposition") || "";
  const matched = disposition.match(/filename="?([^";]+)"?/i);
  const filename = matched ? matched[1] : fallbackName;
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function _moduleReportParams(module, full) {
  const params = new URLSearchParams({ platform: PLATFORM });
  if (full) {
    params.set("full", "true");
    return params;
  }
  const put = (key, value) => {
    if (value !== undefined && value !== null && String(value).trim() !== "") {
      params.set(key, String(value).trim());
    }
  };
  if (module === "monitors") {
    put("q", $("mon-search") && $("mon-search").value);
    put("group_name", $("mon-group") && $("mon-group").value);
    put("tag", $("mon-tag") && $("mon-tag").value);
  } else if (module === "contents") {
    put("target_id", CONTENT_SRC);
    put("group_name", CONTENT_GROUP);
    put("tag", CONTENT_TAG);
    put("q", $("content-search") && $("content-search").value);
    put("media_type", $("content-type") && $("content-type").value);
    put("download_status", $("content-status") && $("content-status").value);
    put("min_like_count", $("content-min-likes") && $("content-min-likes").value);
    put("min_comment_count", $("content-min-comments") && $("content-min-comments").value);
    put("sort", $("content-sort") && $("content-sort").value);
    for (const [key, value] of Object.entries(contentCaptureBounds())) put(key, value);
  } else if (module === "comment-watches") {
    put("q", $("watch-search") && $("watch-search").value);
    put("group_name", $("watch-group") && $("watch-group").value);
    put("tag", $("watch-tag") && $("watch-tag").value);
  } else if (module === "comments") {
    put("watch_id", COMMENT_SRC);
    put("group_name", COMMENT_GROUP);
    put("tag", COMMENT_TAG);
    put("q", $("comment-query") && $("comment-query").value);
    put("ip_label", $("comment-ip-label") && $("comment-ip-label").value);
    put("reply_type", $("comment-type") && $("comment-type").value);
    put("min_like_count", $("comment-min-likes") && $("comment-min-likes").value);
    put("sort", $("comment-sort") && $("comment-sort").value);
    for (const [key, value] of Object.entries(contentCaptureBounds("comment"))) put(key, value);
  } else if (module === "danmaku-watches") {
    put("q", $("danmaku-watch-search") && $("danmaku-watch-search").value);
    put("group_name", $("danmaku-watch-group") && $("danmaku-watch-group").value);
    put("tag", $("danmaku-watch-tag") && $("danmaku-watch-tag").value);
  } else if (module === "danmaku") {
    put("watch_id", DANMAKU_SRC);
    put("q", $("danmaku-query") && $("danmaku-query").value);
    const start = +(($("danmaku-time-start") && $("danmaku-time-start").value) || 0);
    const end = +(($("danmaku-time-end") && $("danmaku-time-end").value) || 0);
    if (start > 0) put("min_video_time_ms", Math.round(start * 1000));
    if (end > 0) put("max_video_time_ms", Math.round(end * 1000));
    put("sort", $("danmaku-sort") && $("danmaku-sort").value);
    for (const [key, value] of Object.entries(contentCaptureBounds("danmaku"))) put(key, value);
  }
  return params;
}

const _reportLabels = {
  monitors: "Monitoring List",
  contents: "Post Data",
  "comment-watches": "Comment monitoring",
  comments: "Comment data",
  "danmaku-watches": "Danmaku monitoring",
  danmaku: "Danmaku data",
};
const _reportCountIds = {
  monitors: "mon-filter-count",
  contents: "content-filter-count",
  "comment-watches": "watch-filter-count",
  comments: "comment-filter-count",
  "danmaku-watches": "danmaku-watch-filter-count",
  danmaku: "danmaku-filter-count",
};
function _lockExportGroup(group, active) {
  if (!group) return () => {};
  const siblings = [...group.querySelectorAll("button")].filter(button => button !== active);
  const states = siblings.map(button => button.disabled);
  siblings.forEach(button => { button.disabled = true; });
  group.classList.add("is-busy");
  group.setAttribute("aria-busy", "true");
  return () => {
    siblings.forEach((button, index) => { button.disabled = states[index]; });
    group.classList.remove("is-busy");
    group.removeAttribute("aria-busy");
  };
}

async function exportModuleReport(module, full = false, explicitBtn = null) {
  const paths = {
    monitors: "/api/reports/monitors.xlsx",
    contents: "/api/reports/contents.xlsx",
    "comment-watches": "/api/reports/comment-watches.xlsx",
    comments: "/api/reports/comments.xlsx",
    "danmaku-watches": "/api/reports/danmaku-watches.xlsx",
    danmaku: "/api/reports/danmaku.xlsx",
  };
  const path = paths[module];
  if (!path) return;
  const btn = explicitBtn || evtBtn();
  const group = btn && btn.closest(".export-actions");
  const unlock = _lockExportGroup(group, btn);
  const label = _reportLabels[module] || "Module data";
  const params = _moduleReportParams(module, full);
  await withBusy(btn, full ? "Full export" : "Filter export", async () => {
    try {
      await _downloadExcelReport(
        path + "?" + params.toString(),
        "creatorhub_" + module + "_report.xlsx",
      );
      const count = $( _reportCountIds[module] )?.textContent?.trim();
      const scope = full ? "Full" : "Filter results";
      toast(`${label} ${scope} Excel exported${!full && count ? `（${count}）` : ""}`, "ok");
    } catch (e) {
      toast("Report export failed: " + e.message, "err");
    } finally {
      unlock();
    }
  });
}

let PLATFORM = "douyin";
let GLOBAL_MODE = true;
const PF_NAME = { douyin: "Douyin", xhs: "Xiaohongshu", rednote: "Overseas Rednote", kuaishou: "Kuaishou", shipinhao: "Channels", tiktok: "TikTok", bilibili: "Bilibili", instagram: "Instagram", twitter: "Twitter", facebook: "Facebook", youtube: "YouTube" };
let CURRENT_TAB = "overview";
const PAGE_META = {
  overview: {
    title: "Command overview", desc: "View account health trends, top-liked content at a glance, and today's publishing schedule across platforms."
  },
  "media-hub": {
    title: "Summary preview library", desc: "Unified cross-platform gallery previewing profile post monitoring, keyword collection, your own posts, and locally downloaded assets, with a right-side split-pane quick view."
  },
  accounts: {
    title: "Account matrix", desc: "Manage multiple accounts by cross-platform persona groups, with quick anomaly screening, batch proxy assignment, and continuous QR-code re-login."
  },
  "risk-control": {
    title: "Risk Control Center", desc: "Centrally manage risk-control rules; view account status, trigger reasons, recovery progress, and event logs."
  },
  monitors: {
    title: "Profile post monitoring", desc: "Continuously track new posts from followed creators' profiles, checking collection progress and auto-download (use 'Link Download' for individual posts)."
  },
  collections: {
    title: "Keyword collection", desc: "Batch search works by keyword, scrape comments, and download media as needed."
  },
  comments: {
    title: "Comment monitoring", desc: "Subscribe to posts or account comments, filterable by source, group, and tag."
  },
  danmaku: {
    title: "Danmaku monitoring", desc: "Monitors danmaku in the short-video player, keeping the timestamp of each danmaku within the video."
  },
  hub: {
    title: "Matrix data & DMs", desc: "Compare follower growth, views, zero-view anomalies, and cross-platform aggregated DMs across all accounts, or drill down into a single account's details."
  },
  "tiktok-tools": {
    title: "User engagement", desc: "Search other TikTok users and create follow, unfollow, DM, comment, or reply tasks."
  },
  "youtube-tools": {
    title: "Interaction & Account Warming", desc: "Run YouTube video/comment engagement, watch with real playback progress, keyword-search account warming, Shorts feed filtering, and multi-brand channel management."
  },
  publish: {
    title: "Content publishing", desc: "Supports fine-grained posting on a single account or staggered matrix mass-posting across multiple accounts and platforms."
  },
  queue: {
    title: "Task Queue", desc: "Centrally view queueing, execution, and blocking status of scraping, posting, commenting, account actions, and download tasks."
  },
  autocomment: {
    title: "Auto-comment", desc: "Configure comment and reply rules, and review copy pending publication."
  },
  "share-download": {
    title: "Link Download", desc: "Detect links from share text, check media info, and download locally."
  },
  notifications: {
    title: "Notification Channel", desc: "Set up Bark, DingTalk, or Telegram to get task alerts in time."
  },
  settings: {
    title: "Settings", desc: "Manage appearance, downloads, AI copywriting, and collection run configuration."
  },
};
const SINGLE_PF_ONLY_TABS = ["monitors", "collections", "comments", "danmaku", "tiktok-tools", "youtube-tools", "autocomment"];
function updatePageContext(name = CURRENT_TAB) {
  const meta = PAGE_META[name] || PAGE_META.overview;
  const showGlobalLabel = GLOBAL_MODE && !SINGLE_PF_ONLY_TABS.includes(name);
  const pfName = PF_NAME[PLATFORM] || "Current platform";
  let effectiveTitle = meta.title;
  let effectiveDesc = meta.desc;
  if (GLOBAL_MODE) {
    if (name === "publish") {
      effectiveTitle = "Matrix mass messaging & scheduling";
      effectiveDesc = "Upload assets and main copy once, then one-click staggered bulk posting by cross-platform matrix group, with unified tracking of publishing progress across all platforms.";
    }
  } else {
    if (name === "overview") {
      effectiveDesc = `View ${pfName} Account health overview, top-liked content at a glance, and today's publishing schedule.`;
    } else if (name === "media-hub") {
      effectiveDesc = `Unified gallery preview ${pfName} Profile post monitoring, keyword collection, own posts, and local downloaded assets, with a right-side split-pane quick preview.`;
    } else if (name === "accounts") {
      effectiveDesc = `Manage ${pfName} Account login state, grouping, dedicated proxies, and browser fingerprint environments.`;
    } else if (name === "hub") {
      effectiveTitle = "Data & DMs";
      effectiveDesc = `Compare ${pfName} Follower growth, plays, zero-play anomalies, and aggregated DMs for each account, or drill down to single-account details.`;
    } else if (name === "publish") {
      effectiveDesc = `Supports ${pfName} Fine-grained publishing for a single account, or staggered bulk posting across multiple accounts on the same platform.`;
    }
  }
  if ($("page-title")) $("page-title").textContent = effectiveTitle;
  if ($("page-desc")) $("page-desc").textContent = effectiveDesc;
  if ($("page-platform")) $("page-platform").textContent = showGlobalLabel ? "All-platform matrix" : pfName;
  if ($("page-kicker")) $("page-kicker").textContent = showGlobalLabel ? "Global view across 11 major platforms" : (pfIsChannels(PLATFORM) ? "Workspace for this account" : "Fine-grained single-platform workspace");
  document.title = `${effectiveTitle} · ${showGlobalLabel ? "All platforms" : (PF_NAME[PLATFORM] || "")} | CreatorHub`;
  globalThis.CreatorHubWorkbench?.navigate?.();
}
// Whether the 'Publish' panel is supported
function pfHasPublish(pf) { return ["xhs", "rednote", "kuaishou", "douyin", "shipinhao", "tiktok", "bilibili", "instagram", "twitter", "facebook", "youtube"].includes(pf); }
// Channels only has "this account" data (assistant API, this account only); doesn't support monitoring others' works/comments
function pfIsChannels(pf) { return pf === "shipinhao"; }
function switchPlatform(pf) {
  const wantGlobal = pf === "all";
  if (!wantGlobal && !["douyin", "xhs", "rednote", "kuaishou", "shipinhao", "tiktok", "bilibili", "instagram", "twitter", "facebook", "youtube"].includes(pf)) pf = "douyin";
  if (!wantGlobal) globalThis.CreatorHubWorkbench?.platformChanging?.(pf);
  GLOBAL_MODE = wantGlobal;
  if (!wantGlobal) PLATFORM = pf;
  VIEW_REQUESTS.clear();
  CONTENT_PAGE = COMMENT_PAGE = 1;
  COLLECTION_JOBS = []; selCollection.clear(); closeCollectionResults(); renderCollectionJobs(); if ($("tb-col")) $("tb-col").textContent = "0";
  selContent.clear(); selComment.clear();
  monSelClear(); watchSelClear(); danmakuWatchSelClear();
  CONTENT_SRC = CONTENT_GROUP = CONTENT_TAG = "";
  CONTENT_SOURCE_CACHE.clear();
  ["content-captured-from", "content-captured-to"].forEach(id => { if ($(id)) $(id).value = ""; });
  for (const kind of ["comment", "danmaku"]) {
    WATCH_RECORD_STATE[kind].cache.clear();
    [kind + "-captured-from", kind + "-captured-to"].forEach(id => { if ($(id)) $(id).value = ""; });
  }
  COMMENT_SRC = COMMENT_GROUP = COMMENT_TAG = "";
  DANMAKU_SRC = "";
  DANMAKU_PAGE = 1;
  if (OPEN_META_COMBO) OPEN_META_COMBO.close();
  ["t-group", "t-tags", "w-group", "w-tags", "d-w-group", "d-w-tags"].forEach(id => setMetaValue(id, ""));
  ["mon-search", "watch-search", "danmaku-query", "danmaku-time-start", "danmaku-time-end"].forEach(id => { if ($(id)) $(id).value = ""; });
  ["mon-group", "mon-tag", "content-group", "content-tag", "content-src",
    "watch-group", "watch-tag", "comment-group", "comment-tag", "comment-src",
    "danmaku-watch-group", "danmaku-watch-tag", "danmaku-src"].forEach(id => {
    const select = $(id);
    if (select) { select.value = ""; if (select._csSync) select._csSync(); }
  });
  try {
    localStorage.setItem("dym-global", wantGlobal ? "1" : "0");
    if (!wantGlobal) localStorage.setItem("dym-pf", pf);
  } catch (e) {}
  if ($("queue-platform")) {
    $("queue-platform").value = wantGlobal ? "all" : PLATFORM;
    $("queue-platform")._csSync?.();
  }
  if (typeof selShareHistory !== "undefined") selShareHistory.clear();
  applyPlatformUI();
  ["t-interval", "w-interval", "d-w-interval"].forEach(id => $(id)?._monitorIntervalSync?.());
  // Refresh the corresponding data immediately after switching
  refreshAccounts(); refreshMonitors(); refreshContents(); refreshWatches(); refreshComments(); refreshDanmakuWatches(); refreshDanmaku(); refreshCollections();
  updateTaskQueuePlatformLabel();
  if (CURRENT_TAB === "queue") refreshTaskQueue(true); else refreshTaskQueueBadge();
  if (CURRENT_TAB === "share-download" && typeof renderShareHistoryRows === "function") renderShareHistoryRows(true);
  if (CURRENT_TAB === "risk-control") refreshRiskCenter(true, false);
  resetAcReviewDefaultForPlatform(PLATFORM);
  populateAcAccount(); onAcMode(); refreshCommentRules(); refreshCommentTasks();
  if (pfHasPublish(PLATFORM)) refreshPublish();
  if (CURRENT_TAB === "overview") loop();
}
function applyPlatformUI() {
  document.body.classList.toggle("pf-all", GLOBAL_MODE);
  document.body.classList.toggle("pf-douyin", !GLOBAL_MODE && PLATFORM === "douyin");
  document.body.classList.toggle("pf-xhs", !GLOBAL_MODE && PLATFORM === "xhs");
  document.body.classList.toggle("pf-kuaishou", !GLOBAL_MODE && PLATFORM === "kuaishou");
  document.body.classList.toggle("pf-shipinhao", !GLOBAL_MODE && PLATFORM === "shipinhao");
  document.body.classList.toggle("pf-tiktok", !GLOBAL_MODE && PLATFORM === "tiktok");
  document.body.classList.toggle("pf-bilibili", !GLOBAL_MODE && PLATFORM === "bilibili");
  document.body.classList.toggle("pf-rednote", !GLOBAL_MODE && PLATFORM === "rednote");
  document.body.classList.toggle("pf-instagram", !GLOBAL_MODE && PLATFORM === "instagram");
  document.body.classList.toggle("pf-twitter", !GLOBAL_MODE && PLATFORM === "twitter");
  document.body.classList.toggle("pf-facebook", !GLOBAL_MODE && PLATFORM === "facebook");
  document.body.classList.toggle("pf-youtube", !GLOBAL_MODE && PLATFORM === "youtube");
  // Channels: only this account's data; hide entries for "monitor others' works/comments" (.notsh-only)
  document.body.classList.toggle("pf-channels", !GLOBAL_MODE && pfIsChannels(PLATFORM));
  if (!["douyin", "bilibili"].includes(PLATFORM) && CURRENT_TAB === "danmaku") switchTab("overview");
  document.querySelectorAll(".pswitch button").forEach(b => {
    const active = GLOBAL_MODE ? b.dataset.pf === "all" : b.dataset.pf === PLATFORM;
    b.classList.toggle("active", active);
    b.setAttribute("aria-selected", active ? "true" : "false");
    b.tabIndex = active ? 0 : -1;
    if (active) {
      try {
        b.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "nearest" });
      } catch (_) {}
    }
  });
  if (typeof window._syncPlatformStripOverflow === "function") {
    requestAnimationFrame(window._syncPlatformStripOverflow);
  }
  document.querySelectorAll(".dy-only").forEach(e => e.classList.toggle("hidden", PLATFORM !== "douyin"));
  document.querySelectorAll(".xhs-only").forEach(e => e.classList.toggle("hidden", PLATFORM !== "xhs"));
  document.querySelectorAll(".ks-only").forEach(e => e.classList.toggle("hidden", PLATFORM !== "kuaishou"));
  document.querySelectorAll(".sh-only").forEach(e => e.classList.toggle("hidden", PLATFORM !== "shipinhao"));
  document.querySelectorAll(".tk-only").forEach(e => e.classList.toggle("hidden", PLATFORM !== "tiktok"));
  document.querySelectorAll(".tk-hide").forEach(e => e.classList.toggle("hidden", PLATFORM === "tiktok"));
  document.querySelectorAll(".bili-only").forEach(e => e.classList.toggle("hidden", PLATFORM !== "bilibili"));
  document.querySelectorAll(".bili-hide").forEach(e => e.classList.toggle("hidden", PLATFORM === "bilibili"));
  document.querySelectorAll(".rn-only").forEach(e => e.classList.toggle("hidden", PLATFORM !== "rednote"));
  document.querySelectorAll(".rn-hide").forEach(e => e.classList.toggle("hidden", PLATFORM === "rednote"));
  document.querySelectorAll(".xhs-rn-only").forEach(e => e.classList.toggle("hidden", !["xhs", "rednote"].includes(PLATFORM)));
  document.querySelectorAll(".ig-only").forEach(e => e.classList.toggle("hidden", PLATFORM !== "instagram"));
  document.querySelectorAll(".ig-hide").forEach(e => e.classList.toggle("hidden", PLATFORM === "instagram"));
  document.querySelectorAll(".tw-only").forEach(e => e.classList.toggle("hidden", PLATFORM !== "twitter"));
  document.querySelectorAll(".tw-hide").forEach(e => e.classList.toggle("hidden", PLATFORM === "twitter"));
  document.querySelectorAll(".fb-only").forEach(e => e.classList.toggle("hidden", PLATFORM !== "facebook"));
  document.querySelectorAll(".fb-hide").forEach(e => e.classList.toggle("hidden", PLATFORM === "facebook"));
  document.querySelectorAll(".yt-only").forEach(e => e.classList.toggle("hidden", PLATFORM !== "youtube"));
  document.querySelectorAll(".yt-hide").forEach(e => e.classList.toggle("hidden", PLATFORM === "youtube"));
  document.querySelectorAll(".danmaku-only").forEach(e => e.classList.toggle("hidden", !["douyin", "bilibili"].includes(PLATFORM)));
  document.querySelectorAll(".notsh-only").forEach(e => {
    const allowOnChannels = pfIsChannels(PLATFORM) && (
      e.dataset?.tab === "monitors"
      || e.dataset?.tab === "comments"
      || (e.classList.contains("quick-action") && (e.getAttribute("onclick") || "").includes("'monitors'"))
    );
    const hideByPlatform = (e.classList.contains("tk-hide") && PLATFORM === "tiktok") || (e.classList.contains("bili-hide") && PLATFORM === "bilibili") || (e.classList.contains("rn-hide") && PLATFORM === "rednote") || (e.classList.contains("yt-hide") && PLATFORM === "youtube");
    e.classList.toggle("hidden", hideByPlatform || (pfIsChannels(PLATFORM) && !allowOnChannels));
  });
  document.querySelectorAll(".collect-only").forEach(e => e.classList.toggle(
    "hidden", !["douyin", "xhs", "rednote", "kuaishou", "shipinhao", "tiktok", "bilibili", "instagram", "twitter", "facebook", "youtube"].includes(PLATFORM)));
  // In all-platform mode, hide all single-platform-specific collection/monitoring/interaction entries and group titles
  if (GLOBAL_MODE) {
    document.querySelectorAll(".single-pf-only").forEach(e => e.classList.add("hidden"));
  } else {
    document.querySelectorAll("#nav-sep-collect").forEach(e => e.classList.remove("hidden"));
  }
  if ($("nav-publish-label")) $("nav-publish-label").textContent = GLOBAL_MODE ? "Matrix mass messaging" : "Content publishing";
  if ($("nav-hub-label")) $("nav-hub-label").textContent = GLOBAL_MODE ? "Matrix data & DMs" : "Data & DMs";
  document.querySelectorAll(".meta-scope").forEach(e => {
    e.textContent = (PF_NAME[PLATFORM] || "Current platform") + "Independent (internal)";
  });
  // Publish panel entry
  document.querySelectorAll(".pub-only").forEach(e => e.classList.toggle("hidden", !GLOBAL_MODE && !pfHasPublish(PLATFORM)));
  // Publish panel copy switches with the platform
  const ks = PLATFORM === "kuaishou", dy = PLATFORM === "douyin", sph = PLATFORM === "shipinhao", tk = PLATFORM === "tiktok", bili = PLATFORM === "bilibili", rn = PLATFORM === "rednote", ig = PLATFORM === "instagram", tw = PLATFORM === "twitter", fb = PLATFORM === "facebook", yt = PLATFORM === "youtube";
  const pubType = $("pub-type");
  if (pubType) {
    const before = pubType.value;
    if (tk || yt) pubType.innerHTML = '<option value="video">Video</option>';
    else if (![...pubType.options].some(o => o.value === "images")) {
      pubType.innerHTML = '<option value="images">Image-text (gallery)</option><option value="video">Video</option>';
      pubType.value = before === "video" ? "video" : "images";
    }
    if (tk || yt) pubType.value = "video";
    if (pubType.value !== before) onPubType();
  }
  const pubSub = $("pub-head-sub");
  if (pubSub) pubSub.textContent = dy ? "Upload image galleries / videos to Douyin Creator Platform (experimental)"
    : ks ? "Upload image galleries / videos to Kuaishou Creator Platform (experimental)"
    : sph ? "Upload image galleries / videos to WeChat Channels Assistant (experimental)"
    : tk ? "Upload videos to TikTok Studio (experimental)"
    : bili ? "Upload image-text posts / video submissions to Bilibili Creator Center"
    : ig ? "Upload a single image / carousel / Reels / Story to Instagram"
    : tw ? "Post plain text / image sets (up to 4 images) / video tweets to X (Twitter)"
    : fb ? "Post plain text / image sets (up to 20 images) / videos to Facebook personal profiles, Pages, groups, or Stories"
    : yt ? "Upload regular videos or Shorts via YouTube Studio (supports brand channel switching, tags/playlists/thumbnails, and first comment)"
    : rn ? "Upload image galleries / videos to international Xiaohongshu creator.rednote.com"
    : "Upload image galleries / videos to Xiaohongshu (experimental)";
  if ($("pub-head-lead")) $("pub-head-lead").textContent = tw ? "Publish tweet" : fb ? "Publish post" : yt ? "Upload video" : (ks || dy || sph || tk || bili || ig) ? "Publish post" : "Publish note";
  const titleCap = fb ? 5000 : tw ? ($("pub-tw-long")?.value === "1" ? 4000 : 280) : ig ? 2200 : yt ? 100 : bili ? 80 : rn ? 40 : dy ? 30 : sph ? 16 : 20;
  if ($("pub-title-label-text")) $("pub-title-label-text").textContent = fb ? `First-line title (optional, body and topics merged ≤${titleCap}  chars)` : tw ? `Tweet first-line title (optional, merged into total weight ≤${titleCap}）` : yt ? `Video title (required, ≤${titleCap}  characters)` : rn ? "Title (≤20 Chinese chars / 40 English chars)" : `Title (≤${titleCap}  chars)`;
  if ($("pub-title")) {
    $("pub-title").maxLength = titleCap;
    $("pub-title").placeholder = fb ? "Title from first line of post (optional; body and hashtags merge automatically; plain-text posting supported)" : tw ? "Tweet first line (optional, body text also works; URLs count as fixed 23 weight)" : yt ? "Enter the YouTube video title (up to 100 characters; #Shorts is appended automatically for Shorts format)" : ig ? "First-line caption title (optional; body and hashtags merged automatically)" : bili ? "Enter the video post title (optional for image/text posts)" : tk ? "First line of video description as title" : (ks || dy || sph) ? "Give your work a title" : "Give your note a title";
  }
  if ($("pub-dy-opts")) $("pub-dy-opts").classList.toggle("hidden", !["douyin", "xhs", "rednote", "kuaishou"].includes(PLATFORM));
  if (bili) { onBiliCopyrightChange(); if ($("pub-acc")?.value) loadBiliPartitions($("pub-acc").value); }
  const pubHintText = dy
    ? "Publishing is done via the automated Douyin creator platform. On first login or when verification is triggered, complete SMS verification or QR code scanning in the popup window; after video upload, wait for transcoding. Note: scheduled publishing may pause pending in-person verification, so it is best to be present when publishing."
    : ks
    ? "Publishing is done via the automated Kuaishou creator platform. If a CAPTCHA appears or a cover image needs to be added, handle it manually in the popup window; scheduled tasks are executed by the background engine as planned."
    : sph
    ? "Publishing is done via the automated WeChat Channels Assistant. Videos need to wait for transcoding; before publishing, you may be asked to add a cover or complete real-name or face verification—handle these in the popup window. Note: re-adaptation may be needed after platform page redesigns."
    : tk
    ? "Publishing is done via a visible TikTok Studio page dedicated to each account, currently supporting single videos, hashtags, visibility, comments, Duet, and Stitch. Submit is clicked only once; if it shows“Result pending confirmation”, please check in TikTok Studio first; the system won't repost automatically."
    : bili
    ? "Video uploads are completed via the Bilibili Creator Center and submitted with the selected category, original/repost setting, creator declaration, and danmaku/comment permissions; image-text posts are published via the Dynamics page. Submission runs only once; if it shows“Result pending confirmation”, please check in the Creator Center first; the system won't repost automatically."
    : ig
    ? "Supports single image, mixed multi-image carousels (up to 10 items), Reels short videos, and Stories. Defaults to the two-phase rupload + configure direct protocol, falling back to a standalone browser Create popup if standard compatibility fails; if shown“Result pending confirmation”, please check on the Instagram profile first."
    : tw
    ? "Supports plain-text tweets, up to 4 images, or a single video/GIF, with configurable reply permissions and first-comment self-reply thread posting. Uploads run in a standalone visible browser window, confirming by intercepting the CreateTweet response; submission runs only once; if shown“Result pending confirmation”, please check on the x.com profile first."
    : fb
    ? "Supports plain text, up to 20 images, or a single video; can post to personal timelines, Pages (automatically switching identity via i_user and restoring afterward), Facebook groups, or Stories, with audience settings and automatic first comment after posting. Submission runs only once; if shown“Result pending confirmation”, please check on the facebook.com profile first."
    : yt
    ? "Upload a single video or Shorts to YouTube Studio via a per-account visible browser window; supports switching brand channels and setting title/description/Tags/playlist/thumbnail/made-for-kids setting/Public·Unlisted·Private·Instant Premiere, plus auto-posting a first comment after publish. Submission runs only once; if it shows“Result pending confirmation”, please check at studio.youtube.com first."
    : rn
    ? "Publishing is done via a dedicated visible browser window on overseas Xiaohongshu creator.rednote.com (confirmed by intercepting webapi.rednote.com/web_api/sns/v2/note), without mixing in domestic Xiaohongshu sessions. Submit is clicked only once; if it shows“Result pending confirmation”, please check on the platform first."
    : "Publishing is done via a visible Chrome page dedicated to each account. Submit is clicked only once; if it shows“Result pending confirmation”, please check on Xiaohongshu first; the system won't repost automatically.";
  const pubHint = $("pub-hint");
  if (pubHint) {
    const copy = pubHint.querySelector("span");
    if (copy) copy.textContent = pubHintText;
    else pubHint.textContent = pubHintText;
  }
  if (typeof updatePubCoverHelp === "function") updatePubCoverHelp();
  if (typeof onPubActionChange === "function") onPubActionChange();
  if (typeof syncPublishPlatformFields === "function") syncPublishPlatformFields();
  // The "Type" dropdown in comment monitoring rewrites its labels per platform
  const wk = $("w-kind");
  if (wk) {
    const cur = wk.value;
    const isNotePf = PLATFORM === "xhs" || PLATFORM === "rednote";
    const isTweetPf = PLATFORM === "twitter";
    const isPostPf = PLATFORM === "instagram" || PLATFORM === "facebook";
    const isYtPf = PLATFORM === "youtube";
    const videoText = isNotePf ? "Per note" : isTweetPf ? "Per tweet" : isPostPf ? "Per post" : "Per video";
    const userText = isNotePf ? "Recent notes by creator" : isTweetPf ? "Recent account tweets" : isPostPf ? "Profile Recent Posts" : isYtPf ? "Recent channel videos" : "Recent account posts";
    wk.innerHTML = `<option value="auto">Auto-detect (auto-syncs when a link is pasted)</option><option value="video">${videoText}</option><option value="user">${userText}</option>`;
    if ([...wk.options].some(o => o.value === cur)) wk.value = cur;
    wk._csSync?.();
  }
  const wl = $("w-url-label");
  if (wl) wl.textContent = (PLATFORM === "xhs" || PLATFORM === "rednote")
    ? "Note / Creator profile / Full share text / ID"
    : PLATFORM === "kuaishou" ? "Posts / creator profile / full share text / ID"
    : PLATFORM === "shipinhao" ? "Share link / post objectId / creator v2_...@finder"
    : PLATFORM === "bilibili" ? "Video BV/av / Image-text post / Space page / Full share text"
    : PLATFORM === "instagram" ? "Post /p/ / Reels /reel/ / creator @username / profile link"
    : PLATFORM === "twitter" ? "Tweet /status/ / creator @username / x.com profile link"
    : PLATFORM === "facebook" ? "Post / Reel / Watch link, or profile / Page / group link"
    : PLATFORM === "youtube" ? "Video watch / Shorts / youtu.be or channel /@handle links"
    : "Video / Profile page / Full share text / ID";
  if ($("w-url")) $("w-url").placeholder = PLATFORM === "xhs"
    ? "Paste the entire Xiaohongshu share text and the note or profile link will be extracted automatically"
    : PLATFORM === "kuaishou" ? "Paste the entire Kuaishou share text and the video or profile link will be extracted automatically"
    : PLATFORM === "shipinhao" ? "Paste a weixin.qq.com/sph/... share link, Channels video link, objectId, or v2_...@finder"
    : PLATFORM === "tiktok" ? "Paste the entire TikTok share text directly; the video or profile link will be extracted automatically"
    : PLATFORM === "rednote" ? "Paste a www.rednote.com/zh/discovery/item/... note link, user/profile/... profile link, or 24-character ID"
    : PLATFORM === "bilibili" ? "Paste the entire Bilibili share text, BV/av ID, opus post link, or space profile directly"
    : PLATFORM === "instagram" ? "Paste an instagram.com/p/..., /reel/..., creator profile link, or @username"
    : PLATFORM === "twitter" ? "Paste an x.com/.../status/... link, creator profile link, or @username"
    : PLATFORM === "facebook" ? "Paste a facebook.com post/Reel/Watch link, fb.watch short link, Page, or group link"
    : PLATFORM === "youtube" ? "Paste a youtube.com/watch?v=..., youtu.be/..., /shorts/..., or channel /@handle link"
    : "Paste the entire Douyin share text and the video or profile link will be extracted automatically";
  if (typeof applyWatchForm === "function") applyWatchForm(true);
  else resetWatchTargetState();
  const ckl = $("ck-label");
  if (ckl) ckl.textContent = PLATFORM === "xhs"
    ? "Full Cookie (including a1; posting requires creator session)"
    : PLATFORM === "kuaishou" ? "Full Cookie (must include userId and web_st)"
    : PLATFORM === "rednote" ? "Full rednote.com Cookie (must include web_session / a1; do not mix with xiaohongshu.com)"
    : PLATFORM === "bilibili" ? "Full Cookie (including SESSDATA and bili_jct)"
    : PLATFORM === "instagram" ? "Full Cookie (including sessionid, ds_user_id and csrftoken)"
    : PLATFORM === "twitter" ? "Token (auth_token) / multi-field credentials / full Cookie"
    : PLATFORM === "facebook" ? "Full Facebook Cookie (must include c_user and xs)"
    : PLATFORM === "youtube" ? "Full YouTube Cookie (must include SAPISID / SID and other login items)"
    : "Full Cookie (including sessionid)";
  if ($("ck-val")) $("ck-val").placeholder = PLATFORM === "xhs"
    ? "Log in at creator.xiaohongshu.com and copy the full Cookie"
    : PLATFORM === "kuaishou" ? "Log in at www.kuaishou.com and copy the full Cookie"
    : PLATFORM === "rednote" ? "Log in at www.rednote.com or creator.rednote.com and copy the full Cookie"
    : PLATFORM === "bilibili" ? "Log in at www.bilibili.com or member.bilibili.com and copy the full Cookie"
    : PLATFORM === "instagram" ? "Log in at www.instagram.com and copy the full Cookie (including sessionid)"
    : PLATFORM === "twitter" ? "Paste directly: 40-character auth_token, account----password----Token text, JSON array, or full x.com Cookie"
    : PLATFORM === "facebook" ? "Log in at www.facebook.com and copy the full Cookie (including c_user and xs), or paste a JSON Cookie array"
    : PLATFORM === "youtube" ? "Copy the full Cookie (including SAPISID and SID) from www.youtube.com, or paste Netscape cookie text or a JSON array"
    : "Copy the full Cookie from your browser's DevTools";
  applyMonitorForm();
  applyCollectionForm();
  if (["douyin", "bilibili"].includes(PLATFORM)) applyDanmakuForm(true);
  // In all-platform view, don't show single-platform-specific panels: if currently on a single-platform page, auto-return to the command overview
  if (GLOBAL_MODE && SINGLE_PF_ONLY_TABS.includes(CURRENT_TAB)) {
    switchTab("overview");
    return;
  }
  // Channels doesn't support auto-comment rules: if on the auto-comment panel, switch back to this account's management
  if (!GLOBAL_MODE && pfIsChannels(PLATFORM)) {
    const cur = (document.querySelector('.navitem.active') || {}).dataset;
    if (cur && cur.tab === "autocomment") switchTab("hub");
    // For Channels, this account only has "My Works / Data"; if on a Following/Followers/DMs sub-tab, switch back to My Works
    if (["following", "fans", "dm"].includes(HUB_TAB)) switchHubTab("myworks");
  }
  if (!GLOBAL_MODE && PLATFORM === "tiktok" && CURRENT_TAB === "autocomment") switchTab("hub");
  if (!GLOBAL_MODE && PLATFORM !== "tiktok" && CURRENT_TAB === "tiktok-tools") switchTab("accounts");
  if (!GLOBAL_MODE && PLATFORM !== "youtube" && CURRENT_TAB === "youtube-tools") switchTab("accounts");
  if (!GLOBAL_MODE && PLATFORM === "tiktok" && ["following", "fans", "dm"].includes(HUB_TAB)) switchHubTab("myworks");
  if (!GLOBAL_MODE && PLATFORM === "rednote" && CURRENT_TAB === "autocomment") switchTab("hub");
  if (!GLOBAL_MODE && PLATFORM === "rednote" && ["following", "fans", "dm"].includes(HUB_TAB)) switchHubTab("myworks");
  if (!GLOBAL_MODE && PLATFORM === "youtube" && ["fans", "dm"].includes(HUB_TAB)) switchHubTab("myworks");
  if (!GLOBAL_MODE && !["douyin", "xhs", "rednote", "kuaishou", "shipinhao", "tiktok", "bilibili", "instagram", "twitter", "facebook", "youtube"].includes(PLATFORM) && CURRENT_TAB === "collections") switchTab("overview");
  // Platforms that don't support publishing: if currently on that panel, return to Overview (all eleven platforms currently support it; kept as a fallback)
  if (!GLOBAL_MODE && !pfHasPublish(PLATFORM)) {
    const pub = document.querySelector('[data-panel="publish"]');
    if (pub && pub.style.display !== "none") switchTab("overview");
  }
  csSyncAll();   // platform switch may change dropdown options/values, sync custom dropdown display
  if (typeof syncShareHistoryPlatformControl === "function") syncShareHistoryPlatformControl();
  if (typeof updateTaskQueuePlatformLabel === "function") updateTaskQueuePlatformLabel();
  requestAnimationFrame(() => window.dispatchEvent(new Event("creatorhub:layout")));
  updatePageContext();
}
const SMART_TARGET_PARSE_SEQ = Object.create(null);

function smartTargetPlatformName(platform = PLATFORM) {
  return PF_NAME[platform] || (platform === "wechat" ? "WeChat / Channels" : platform === "generic" ? "Other sites" : String(platform || "Current platform"));
}

function setSmartTargetFeedback(feedbackId, message, state = "") {
  const feedback = $(feedbackId);
  if (!feedback) return;
  feedback.textContent = message;
  feedback.className = `smart-target-feedback${state ? ` ${state}` : ""}`;
}

function resetSmartTargetState(inputId, feedbackId, message) {
  const input = $(inputId);
  if (input) input.removeAttribute("aria-invalid");
  SMART_TARGET_PARSE_SEQ[inputId] = (SMART_TARGET_PARSE_SEQ[inputId] || 0) + 1;
  setSmartTargetFeedback(feedbackId, message);
}

function isChannelsWorkUrl(value) {
  const text = String(value || "").trim();
  return /(?:^https?:\/\/)?(?:www\.)?weixin\.qq\.com\/sph\//i.test(text)
    || /(?:^https?:\/\/)?channels\.weixin\.qq\.com\/(?:finder-preview\/pages\/(?:sph|feed)|web\/pages\/feed)/i.test(text)
    || /^\d{16,20}$/.test(text);
}

function isChannelsCreatorId(value) {
  const text = String(value || "").trim();
  return /^v2_[0-9a-f]{16,}(?:@finder)?$/i.test(text) || /^sph[0-9a-z_]{5,}$/i.test(text);
}

async function copyTextValue(value, okMsg = "Copied", errMsg = "Copy failed, please copy manually") {
  const text = String(value || "").trim();
  if (!text) return false;
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      await navigator.clipboard.writeText(text);
      toast(okMsg, "ok", 1800);
      return true;
    }
  } catch (e) {}
  try {
    const field = document.createElement("textarea");
    field.value = text;
    field.style.position = "fixed";
    field.style.opacity = "0";
    document.body.appendChild(field);
    field.select();
    const copied = document.execCommand("copy");
    field.remove();
    toast(copied ? okMsg : errMsg, copied ? "ok" : "err", copied ? 1800 : 2800);
    return copied;
  } catch (e) {
    toast(errMsg, "err");
    return false;
  }
}

const QUALITY_PLATFORMS = ["douyin", "kuaishou", "tiktok", "shipinhao", "bilibili", "youtube"];

async function normalizePlatformShareTarget({
  inputId, feedbackId, platform, button = null, quiet = false, toastErrors = false,
  resolveChannelsCreator = false, mode = "generic", accountSelectId = "",
}) {
  const showErrorToast = !quiet || toastErrors;
  const input = $(inputId);
  if (!input) return null;
  const raw = input.value.trim();
  if (!raw) return raw;

  const seq = (SMART_TARGET_PARSE_SEQ[inputId] || 0) + 1;
  SMART_TARGET_PARSE_SEQ[inputId] = seq;
  const old = button && button.innerHTML;
  if (button) {
    button.disabled = true;
    button.innerHTML = `<span class="spin"></span><span>Detecting</span>`;
  }
  input.removeAttribute("aria-invalid");
  setSmartTargetFeedback(feedbackId, "Identifying links and object types…", "parsing");
  try {
    const accountId = accountSelectId && $(accountSelectId)?.value ? Number($(accountSelectId).value) : null;
    const result = await api("/api/targets/detect", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        raw_input: raw,
        platform,
        account_id: accountId || null,
        expand_short_links: true,
      }),
    });
    if (seq !== SMART_TARGET_PARSE_SEQ[inputId]) return input.value.trim();
    if (result.mismatch) {
      const message = result.error || `Detected a link from another platform, different from the current ${smartTargetPlatformName(platform)}Page mismatch`;
      input.setAttribute("aria-invalid", "true");
      setSmartTargetFeedback(feedbackId, message, "error");
      if (showErrorToast) toast(message, "err");
      return null;
    }
    const links = Array.isArray(result.links) ? result.links : [];
    const candidate = String(result.cleaned || raw).trim() || raw;
    const changed = candidate !== raw;
    if (changed) input.value = candidate;
    const detectedKind = String(result.target_kind || "unknown");
    const kindLabel = String(result.kind_label || "");
    const canExtractCreator = Boolean(result.can_extract_creator);
    const pfLabel = result.platform_name || smartTargetPlatformName(platform);

    // 1) A single Channels post auto-looks-up its creator in "Profile Post Monitor" or "Account Comment Monitor"
    if (platform === "shipinhao" && resolveChannelsCreator && (isChannelsWorkUrl(candidate) || detectedKind === "video")) {
      if (quiet) {
        setSmartTargetFeedback(
          feedbackId,
          "Recognized a WeChat Channels post link; after clicking \"Recognize\" or submitting, the author v2_...@finder will be looked up automatically ✓",
          "success",
        );
        return candidate;
      }
      setSmartTargetFeedback(feedbackId, "Reverse-looking up creator finderUsername from the Channels post…", "parsing");
      try {
        const resolved = await api("/api/channels/resolve-creator", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ target: candidate }),
        });
        if (seq !== SMART_TARGET_PARSE_SEQ[inputId]) return input.value.trim();
        const username = String(resolved?.username || "").trim();
        const nickname = String(resolved?.nickname || "").trim();
        if (username) {
          input.value = username;
          const label = nickname ? `${nickname} (${username})` : username;
          setSmartTargetFeedback(feedbackId, `Traced back to creator: ${label} ✓`, "success");
          toast(`Traced back to creator: ${label}`, "ok", 2400);
          return username;
        }
      } catch (resolveErr) {
        if (seq !== SMART_TARGET_PARSE_SEQ[inputId]) return input.value.trim();
        input.setAttribute("aria-invalid", "true");
        setSmartTargetFeedback(feedbackId, resolveErr.message, "error");
        toast(resolveErr.message, "err");
        return null;
      }
    }

    // 2) Profile-works monitoring linkage: show a clear reminder and guidance when a single work link is pasted by mistake
    if (mode === "monitor") {
      if (detectedKind === "video" && !canExtractCreator) {
        const msg = `Detected ${pfLabel}${kindLabel || "Per post"}link, not a creator profile; for profile post monitoring, paste a creator profile link (use 'Link Download' to download a single post, 'Comment Monitoring' for a single comment)`;
        input.setAttribute("aria-invalid", "true");
        setSmartTargetFeedback(feedbackId, msg, "error");
        if (showErrorToast) toast(msg, "err", 5500);
        return null;
      }
      if (detectedKind === "video" && canExtractCreator) {
        setSmartTargetFeedback(
          feedbackId,
          `Identified ${pfLabel}${kindLabel || "Posts"}link; after submission, the creator profile will be extracted automatically and monitored ✓`,
          "success",
        );
        return candidate;
      }
      if (detectedKind === "user") {
        setSmartTargetFeedback(
          feedbackId,
          `${changed ? "Copy cleaned and" : ""}Detected as ${pfLabel}${kindLabel || "Creator profile"} ✓`,
          "success",
        );
        return candidate;
      }
      if (!links.length) {
        if (platform === "shipinhao" && isChannelsCreatorId(raw)) {
          setSmartTargetFeedback(feedbackId, "Channels creator badge identified ✓", "success");
          return raw;
        }
        setSmartTargetFeedback(feedbackId, "No link found; will resolve directly by creator ID or profile identifier");
        if (!quiet) toast("No link found; you can also enter a creator ID or @username directly", "info");
        return raw;
      }
    }

    // 3) Comment monitoring linkage: auto-switch the "monitor target type" based on the detected single work/creator profile, and sync the related form fields
    if (mode === "watch") {
      const wk = $("w-kind");
      if (wk && (detectedKind === "video" || detectedKind === "user")) {
        const prevKind = wk.value;
        wk.value = detectedKind;
        wk._csSync?.();
        if (typeof applyWatchForm === "function") applyWatchForm(false);
        const optText = wk.selectedOptions?.[0]?.textContent || (detectedKind === "video" ? "Per post" : "Recent account posts");
        const switchedHint = prevKind !== detectedKind ? `, monitoring target automatically switched to "{optText}」` : `（${optText}）`;
        setSmartTargetFeedback(
          feedbackId,
          `Identified as ${pfLabel}${kindLabel || (detectedKind === "video" ? "Per post" : "Creator profile")}${switchedHint} ✓`,
          "success",
        );
        return candidate;
      }
      if (!links.length) {
        setSmartTargetFeedback(feedbackId, "No link found; will auto-resolve by post or user ID");
        if (!quiet) toast("No links found; you can also enter a post or user ID directly", "info");
        return raw;
      }
    }

    // 4) Danmaku monitoring linkage: auto-switch the "monitor target" based on the detected video/account, and block Bilibili image-text posts
    if (mode === "danmaku") {
      if (result.is_bili_opus) {
        const msg = "Detected a Bilibili image-text post link; danmaku monitoring only supports BV videos or uploader space homepages";
        input.setAttribute("aria-invalid", "true");
        setSmartTargetFeedback(feedbackId, msg, "error");
        if (showErrorToast) toast(msg, "err", 4500);
        return null;
      }
      const dk = $("d-w-kind");
      if (dk && (detectedKind === "video" || detectedKind === "user")) {
        const prevKind = dk.value;
        dk.value = detectedKind;
        dk._csSync?.();
        if (typeof applyDanmakuForm === "function") applyDanmakuForm(false);
        const optText = dk.selectedOptions?.[0]?.textContent || (detectedKind === "video" ? "Per video" : "Recent account posts");
        const switchedHint = prevKind !== detectedKind ? `, monitoring target automatically switched to "{optText}」` : `（${optText}）`;
        setSmartTargetFeedback(
          feedbackId,
          `Identified as ${pfLabel}${kindLabel || (detectedKind === "video" ? "Per video" : "Creator profile")}${switchedHint} ✓`,
          "success",
        );
        return candidate;
      }
      if (!links.length) {
        setSmartTargetFeedback(feedbackId, "No link found; will auto-resolve by video BV/ID or account UID");
        if (!quiet) toast("No links found; you can also enter a BV ID, video ID, or account UID directly", "info");
        return raw;
      }
    }

    setSmartTargetFeedback(
      feedbackId,
      changed
        ? `Removed irrelevant text, extracted ${pfLabel}Link ✓`
        : `${pfLabel}Link recognized ✓`,
      "success",
    );
    return candidate || raw;
  } catch (e) {
    if (seq !== SMART_TARGET_PARSE_SEQ[inputId]) return input.value.trim();
    setSmartTargetFeedback(feedbackId, "Auto-recognition isn't finished yet; it will still be parsed on the server when submitted", "error");
    if (!quiet) toast("Detection failed:" + e.message, "err");
    return raw;
  } finally {
    if (button && button.isConnected) {
      button.disabled = false;
      button.innerHTML = old;
    }
  }
}

function resetMonitorTargetState() {
  resetSmartTargetState("t-url", "t-url-feedback",
    PLATFORM === "shipinhao"
    ? "Supports Channels profile links, v2_...@finder, sph identifiers, or single-video weixin.qq.com/sph/... links (author auto-resolved)"
    : PLATFORM === "tiktok"
    ? "Supports TikTok creator profile links, @username, or a single video share link (author extracted automatically)"
    : PLATFORM === "bilibili"
    ? "Please paste the uploader's space homepage link (space.bilibili.com/<mid>), b23.tv space short links, or plain numeric UIDs"
    : "Paste the creator's full share text, profile long link, platform short link, or user ID (for a single post, go to \"Link Download\")");
}

async function normalizeMonitorTarget(button = null, { quiet = false, toastErrors = false } = {}) {
  return normalizePlatformShareTarget({
    inputId: "t-url", feedbackId: "t-url-feedback", platform: PLATFORM, button, quiet, toastErrors,
    resolveChannelsCreator: PLATFORM === "shipinhao",
    mode: "monitor",
    accountSelectId: "t-acc",
  });
}

function handleMonitorTargetPaste() {
  setTimeout(() => normalizeMonitorTarget(null, { quiet: true }), 0);
}

function handleMonitorTargetKeydown(event) {
  if (!event || event.key !== "Enter" || event.isComposing) return;
  event.preventDefault();
  addMonitor();
}

function resetWatchTargetState() {
  resetSmartTargetState(
    "w-url", "w-url-feedback",
    PLATFORM === "shipinhao" && $("w-kind")?.value === "user"
      ? "Selected \"Account recent posts\": paste v2_...@finder, a profile link, or a single video weixin.qq.com/sph/... (author auto-resolved)"
      : "Paste a single post or creator profile link; it will be auto-detected and sync with \"Monitor target type\" below",
  );
}

function normalizeWatchTarget(button = null, options = {}) {
  return normalizePlatformShareTarget({
    inputId: "w-url", feedbackId: "w-url-feedback", platform: PLATFORM,
    button, quiet: !!options.quiet, toastErrors: !!options.toastErrors,
    resolveChannelsCreator: PLATFORM === "shipinhao" && $("w-kind")?.value === "user",
    mode: "watch",
    accountSelectId: "w-acc",
  });
}

function handleWatchTargetPaste() {
  setTimeout(() => normalizeWatchTarget(null, { quiet: true }), 0);
}

function handleWatchTargetKeydown(event) {
  if (!event || event.key !== "Enter" || event.isComposing) return;
  event.preventDefault();
  addWatch();
}

function resetDanmakuTargetState() {
  resetSmartTargetState(
    "d-w-url", "d-w-url-feedback",
    PLATFORM === "bilibili"
      ? "Paste a Bilibili BV video link or uploader space link; it will auto-sync with \"Monitor target\" below"
      : "Paste a Douyin video or profile share text; it will auto-sync with \"Monitor target\" below",
  );
}

function normalizeDanmakuTarget(button = null, options = {}) {
  return normalizePlatformShareTarget({
    inputId: "d-w-url", feedbackId: "d-w-url-feedback", platform: PLATFORM,
    button, quiet: !!options.quiet, toastErrors: !!options.toastErrors,
    mode: "danmaku",
    accountSelectId: "d-w-acc",
  });
}

function handleDanmakuTargetPaste() {
  setTimeout(() => normalizeDanmakuTarget(null, { quiet: true }), 0);
}

function handleDanmakuTargetKeydown(event) {
  if (!event || event.key !== "Enter" || event.isComposing) return;
  event.preventDefault();
  addDanmakuWatch();
}

let _LAST_MONITOR_PLATFORM = "";

function applyMonitorDownloadLinkage() {
  const dlMode = $("t-download")?.value || "all";
  const recMedia = $("t-record-media")?.value || "all";
  const isNone = dlMode === "none";
  const showQuality = QUALITY_PLATFORMS.includes(PLATFORM) && !isNone && dlMode !== "images";
  if ($("t-dir-wrap")) $("t-dir-wrap").style.display = isNone ? "none" : "";
  if ($("t-quality-wrap")) $("t-quality-wrap").style.display = showQuality ? "" : "none";
  if ($("t-dl-keywords-wrap")) $("t-dl-keywords-wrap").style.display = isNone ? "none" : "";
  const conflictEl = $("t-download-conflict");
  if (conflictEl) {
    const warnings = [];
    if (!isNone && ((recMedia === "video" && dlMode === "images") || (recMedia === "images" && dlMode === "video"))) {
      warnings.push(`Advanced filter set to "${recMedia === "video" ? "Store videos only" : "Image-text ingestion only"}」, matching the auto-download scope 「${dlMode === "images" ? "Gallery only" : "Videos only"}\" are mutually exclusive; no media will be downloaded.`);
    }
    if (!isNone && typeof parseDownloadKeywords === "function" && typeof parseDanmakuKeywords === "function") {
      const dlTerms = parseDownloadKeywords($("t-dl-keywords")?.value);
      const excTerms = parseDanmakuKeywords($("t-exclude-keywords")?.value);
      if (dlTerms.length && excTerms.length) {
        const excSet = new Set(excTerms.map(x => x.toLocaleLowerCase()));
        const overlap = dlTerms.filter(x => excSet.has(x.toLocaleLowerCase()));
        if (overlap.length) {
          warnings.push(`Download keyword "${overlap.join("、")}\" is also in the intake exclusion keywords; matching works will be dropped outright at the intake stage.`);
        }
      }
    }
    conflictEl.hidden = !warnings.length;
    conflictEl.textContent = warnings.length ? "Note: " + warnings.join(" ") : "";
  }
}

function applyMonitorForm(resetFeedback = true) {
  const title = $("mon-add-title");
  const lbl = $("t-url-label");
  const parseButton = document.querySelector('[data-panel="monitors"] .smart-target-action');
  const isSph = PLATFORM === "shipinhao";
  if ($("t-acc-wrap")) $("t-acc-wrap").style.display = isSph ? "none" : "";
  if (isSph && $("t-acc")) $("t-acc").value = "";
  const supportsBackfill = !["xhs", "rednote"].includes(PLATFORM);
  if ($("t-backfill-wrap")) $("t-backfill-wrap").style.display = supportsBackfill ? "" : "none";
  if ($("t-backfill") && _LAST_MONITOR_PLATFORM !== PLATFORM) {
    $("t-backfill").value = ["shipinhao", "kuaishou", "tiktok", "bilibili", "instagram", "twitter", "facebook", "youtube"].includes(PLATFORM) ? "5" : "";
    $("t-backfill")._csSync?.();
  }
  _LAST_MONITOR_PLATFORM = PLATFORM;

  const isKs = PLATFORM === "kuaishou";
  const isTikTok = PLATFORM === "tiktok";
  const isBili = PLATFORM === "bilibili";
  const isIg = PLATFORM === "instagram";
  const isTw = PLATFORM === "twitter";
  const isFb = PLATFORM === "facebook";
  const isYt = PLATFORM === "youtube";
  const isXhs = PLATFORM === "xhs";
  const isRn = PLATFORM === "rednote";
  if (title) title.innerHTML = 'Add profile post monitoring <span class="sub">Continuously track new posts on creators\' profiles; use \'Link Download\' for individual posts</span>';
  if (lbl) lbl.textContent = isTikTok
    ? "Creator profile / full share text / @username"
    : isIg
    ? "Instagram profile link / @username / numeric UID"
    : isTw
    ? "Twitter (X) profile link / @username / numeric UID"
    : isFb
    ? "Facebook profile / Page / group link or numeric ID"
    : isYt
    ? "YouTube channel link / @handle / UC... channel ID"
    : isSph
    ? "Creator profile / v2_...@finder / single video share link"
    : isKs
    ? "Creator profile / full share text / user_id"
    : isBili
    ? "Uploader space homepage / mid"
    : (isXhs || isRn)
    ? "Creator profile / full share text / user_id"
    : "Creator profile / full share text / sec_uid";
  $("t-url").placeholder = isTikTok
    ? "Paste a TikTok profile or post share text; the @username will be extracted automatically"
    : isIg
    ? "Paste https://www.instagram.com/<username>/ or enter @username"
    : isTw
    ? "Paste https://x.com/<username> or enter @username"
    : isFb
    ? "Paste https://www.facebook.com/<page>、/groups/<id> or profile.php?id=..."
    : isYt
      ? "Paste https://www.youtube.com/@handle, /channel/UC..., or enter @handle"
      : isSph
      ? "Paste a Channels profile URL, v2_...@finder, sph ID, or a single-video weixin.qq.com/sph/... link"
      : isKs
      ? "Paste the entire Kuaishou profile share text and a valid link will be extracted automatically"
      : isBili
      ? "Paste https://space.bilibili.com/<mid> Space profile URL, b23.tv space short link, or numeric mid"
      : isRn
      ? "Paste a www.rednote.com/zh/user/profile/... profile link or 24-character user_id"
      : isXhs
      ? "Paste the entire Xiaohongshu profile share text directly; a valid link will be extracted automatically"
      : "Paste the entire Douyin profile share text and a valid link will be extracted automatically";
  if (parseButton) parseButton.classList.remove("hidden");
  applyMonitorDownloadLinkage();
  if (resetFeedback) resetMonitorTargetState();
}

// ─── Tab switching ───
function switchTab(name, pushHistory = false) {
  if (name === "agent") {
    window.dispatchEvent(new Event("creatorhub:assistant:open"));
    return;
  }
  if (!PAGE_META[name]) name = "overview";
  // If navigating from the all-platform entry to a single-platform feature (e.g., to add a work monitor), automatically exit all-platform mode and focus on the current underlying platform
  if (GLOBAL_MODE && SINGLE_PF_ONLY_TABS.includes(name)) {
    GLOBAL_MODE = false;
    try { localStorage.setItem("dym-global", "0"); } catch (e) {}
    CURRENT_TAB = name;
    applyPlatformUI();
  }
  globalThis.CreatorHubWorkbench?.beforeNavigate?.();
  const changed = CURRENT_TAB !== name;
  CURRENT_TAB = name;
  if (_openSelectClose) _openSelectClose();
  if (_openDateClose) _openDateClose();
  if (OPEN_META_COMBO) OPEN_META_COMBO.close();
  let activePanel = null;
  document.querySelectorAll("[data-panel]").forEach(p => {
    const active = p.dataset.panel === name;
    p.style.display = active ? "" : "none";
    p.classList.remove("panel-enter");
    if (active) activePanel = p;
  });
  if (changed && activePanel) requestAnimationFrame(() => {
    activePanel.classList.add("panel-enter");
    activePanel.addEventListener("animationend", () => activePanel.classList.remove("panel-enter"), { once: true });
  });
  document.querySelectorAll(".navitem").forEach(t => {
    const active = t.dataset.tab === name;
    t.classList.toggle("active", active);
    if (active) t.setAttribute("aria-current", "page");
    else t.removeAttribute("aria-current");
  });
  try { localStorage.setItem("dym-tab", name); } catch (e) {}
  try {
    if (pushHistory && changed) history.pushState(null, "", "#" + name);
    else if (location.hash !== "#" + name) history.replaceState(null, "", "#" + name);
  } catch (e) {}
  updatePageContext(name);
  window.scrollTo({ top: 0, behavior: "auto" });
  if (changed) requestAnimationFrame(() => {
    const title = $("page-title");
    if (title && (!activePanel || !activePanel.contains(document.activeElement))) title.focus({ preventScroll: true });
  });
  if (name === "hub") { refreshHubSummary(); refreshHubPanel(); }
  else stopDmStream();   // disconnect the live DM stream when leaving this account's management
  if (name === "share-download") {
    loadShareAccounts();
    refreshShareHistory();
  }
  if (name === "collections") { populateCollectionAccount(); refreshCollections(); }
  if (name === "tiktok-tools") populateTikTokAccounts();
  if (name === "youtube-tools") populateYouTubeToolsAccounts();
  if (name === "queue") refreshTaskQueue();
  if (name === "risk-control") refreshRiskCenter();
  if (changed && !["hub", "share-download", "collections", "queue", "risk-control"].includes(name)) loop();
}


// ── Single-row adaptive Priority+ platform bar: fully expanded when space allows; on narrow screens, trailing items auto-collapse into '+N' ▾」 and always keep it visible on the current platform ──
(() => {
  const host = document.getElementById("pswitch-host");
  const list = host ? host.querySelector(".pswitch") : document.querySelector(".pswitch");
  const moreBtn = document.getElementById("pswitch-more-btn");
  const moreLabel = document.getElementById("pswitch-more-label");
  const moreDot = document.getElementById("pswitch-more-dot");
  const popover = document.getElementById("pswitch-popover");
  if (!host || !list || !moreBtn) return;

  let popOpen = false;
  let rafId = 0;
  let lastLayoutSig = "";
  const moOpts = { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["class"] };
  const mo = new MutationObserver(() => { lastLayoutSig = ""; scheduleLayout(); });

  function tabButtons() {
    return [...list.querySelectorAll('button[role="tab"][data-pf]')];
  }

  function layoutPriority() {
    rafId = 0;
    const available = Math.floor(host.clientWidth);
    if (available <= 0) return;
    const allBtns = tabButtons();
    const activePf = allBtns.find(b => b.classList.contains("active"))?.dataset.pf || "";
    const sig = `${available}:${activePf}:${allBtns.map(b => b.classList.contains("ps-idle-hidden") ? "0" : b.textContent.trim()).join("|")}`;
    if (sig === lastLayoutSig) return;
    lastLayoutSig = sig;

    mo.disconnect();
    try {
      const candidates = allBtns.filter(b => !b.classList.contains("ps-idle-hidden"));
      // 1. Restore full visibility first to accurately measure natural width
      allBtns.forEach(b => b.classList.remove("ps-overflow-hidden"));
      moreBtn.hidden = true;

      const widths = candidates.map(b => Math.ceil(b.getBoundingClientRect().width));
      const gap = 2;
      const pad = 8;
      const totalW = pad + widths.reduce((sum, w) => sum + w, 0) + Math.max(0, candidates.length - 1) * gap;

      if (totalW <= available) {
        if (popOpen) togglePopover(false);
        window.dispatchEvent(new Event("creatorhub:layout"));
        return;
      }

      // 2. Insufficient space: collapse by Priority+, keeping "All platforms" + as many platforms as possible + the currently selected platform + "+N ▾」
      moreBtn.hidden = false;
      if (moreLabel) moreLabel.textContent = `+${candidates.length}`;
      const moreW = Math.max(54, Math.ceil(moreBtn.getBoundingClientRect().width) + gap);
      const budget = Math.max(120, available - pad - moreW);

      const activeIdx = candidates.findIndex(b => b.classList.contains("active"));
      const keep = new Set();
      let used = 0;

      if (candidates.length > 0) {
        keep.add(0);
        used += widths[0];
      }
      if (activeIdx > 0 && used + gap + widths[activeIdx] <= budget) {
        keep.add(activeIdx);
        used += gap + widths[activeIdx];
      }
      for (let i = 1; i < candidates.length; i++) {
        if (keep.has(i)) continue;
        if (used + gap + widths[i] <= budget) {
          keep.add(i);
          used += gap + widths[i];
        } else {
          break;
        }
      }

      let hiddenCount = 0;
      let hiddenDanger = false;
      let hiddenWarn = false;
      candidates.forEach((b, idx) => {
        const hide = !keep.has(idx);
        b.classList.toggle("ps-overflow-hidden", hide);
        if (hide) {
          hiddenCount++;
          const cnt = b.querySelector(".ps-cnt");
          if (cnt?.classList.contains("danger")) hiddenDanger = true;
          else if (cnt?.classList.contains("warn")) hiddenWarn = true;
        }
      });

      if (hiddenCount <= 0) {
        moreBtn.hidden = true;
        if (popOpen) togglePopover(false);
      } else {
        moreBtn.hidden = false;
        if (moreLabel) moreLabel.textContent = `+${hiddenCount}`;
        moreBtn.title = `Expand remaining ${hiddenCount}  platforms`;
        if (moreDot) {
          moreDot.hidden = !(hiddenDanger || hiddenWarn);
          moreDot.className = "ps-more-dot" + (hiddenDanger ? " danger" : hiddenWarn ? " warn" : "");
        }
      }
      if (popOpen) renderPopover();
      window.dispatchEvent(new Event("creatorhub:layout"));
    } finally {
      mo.observe(list, moOpts);
    }
  }

  function scheduleLayout() {
    if (rafId) cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(layoutPriority);
  }

  function renderPopover() {
    if (!popover) return;
    const btns = tabButtons().filter(b => !b.classList.contains("ps-idle-hidden"));
    const items = btns.map(b => {
      const pf = b.dataset.pf || "";
      const active = b.classList.contains("active");
      const folded = b.classList.contains("ps-overflow-hidden");
      const label = b.querySelector(".ps-lbl")?.textContent?.trim() || b.dataset.baseLabel || b.textContent.trim();
      const cntEl = b.querySelector(".ps-cnt");
      const cntHtml = cntEl ? cntEl.outerHTML : "";
      return `<button type="button" class="pswitch-pop-item${active ? " active" : ""}${folded ? " is-folded" : ""}" data-pf="${esc(pf)}"><span class="pswitch-pop-name">${esc(label)}</span>${cntHtml}</button>`;
    }).join("");
    popover.innerHTML = `<div class="pswitch-pop-head"><b>All platforms</b><span class="mut">Total ${btns.length} items</span></div><div class="pswitch-pop-grid">${items}</div>`;
    popover.querySelectorAll(".pswitch-pop-item").forEach(btn => {
      btn.addEventListener("click", () => {
        const pf = btn.dataset.pf;
        togglePopover(false);
        if (pf && typeof switchPlatform === "function") switchPlatform(pf);
      });
    });
  }

  function positionPopover() {
    if (!popover || !moreBtn) return;
    const rect = moreBtn.getBoundingClientRect();
    const popW = Math.min(420, window.innerWidth - 24);
    const left = Math.max(12, Math.min(window.innerWidth - popW - 12, rect.right - popW));
    popover.style.left = `${left}px`;
    popover.style.right = "auto";
    popover.style.top = `${Math.round(rect.bottom + 8)}px`;
  }

  function togglePopover(force) {
    if (!popover) return;
    popOpen = typeof force === "boolean" ? force : !popOpen;
    popover.hidden = !popOpen;
    moreBtn.setAttribute("aria-expanded", String(popOpen));
    if (popOpen) {
      renderPopover();
      positionPopover();
    }
  }

  moreBtn.addEventListener("click", e => {
    e.stopPropagation();
    togglePopover();
  });

  document.addEventListener("click", e => {
    if (!popOpen) return;
    if (popover && !popover.contains(e.target) && !moreBtn.contains(e.target)) {
      togglePopover(false);
    }
  });
  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && popOpen) togglePopover(false);
  });

  if (typeof ResizeObserver !== "undefined") {
    const ro = new ResizeObserver(scheduleLayout);
    ro.observe(host);
  }
  window.addEventListener("resize", () => {
    scheduleLayout();
    if (popOpen) positionPopover();
  }, { passive: true });
  // Recompute collapse once after syncHeaderPlatformBadges updates the count badges
  mo.observe(list, moOpts);

  window._syncPlatformStripOverflow = () => { lastLayoutSig = ""; scheduleLayout(); };
  scheduleLayout();
})();
