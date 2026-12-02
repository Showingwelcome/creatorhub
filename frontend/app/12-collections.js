// 12-collections.js — Eleven-platform keyword collection task management, result filtering, and report export.
// ═══════════ Keyword collection ═══════════
function parseCollectionKeywords(raw) {
  const seen = new Set();
  return String(raw || "")
    .split(/[,，、;；\n]+/).map(x => x.trim()).filter(x => {
      const key = x.toLocaleLowerCase();
      if (!x || seen.has(key)) return false;
      seen.add(key); return true;
    }).slice(0, 21);
}
function collectionKeywords() {
  return parseCollectionKeywords($("col-keywords") ? $("col-keywords").value : "");
}
function applyCollectionForm() {
  const downloadOn = !!($("col-download") && $("col-download").checked);
  const contentType = $("col-content-type")?.value || "all";
  const commentLimit = Number($("col-comment-limit")?.value ?? 20);
  const xhs = PLATFORM === "xhs";
  const channels = PLATFORM === "shipinhao";
  const tiktok = PLATFORM === "tiktok";
  const platformName = PF_NAME[PLATFORM] || "Platform";
  populateCollectionAccount();
  if ($("col-dl-keywords-wrap")) $("col-dl-keywords-wrap").style.display = downloadOn ? "" : "none";
  if ($("col-dir-wrap")) $("col-dir-wrap").style.display = downloadOn ? "" : "none";
  if ($("col-quality-wrap")) {
    const showQuality = QUALITY_PLATFORMS.includes(PLATFORM) && downloadOn && contentType !== "images";
    $("col-quality-wrap").style.display = showQuality ? "" : "none";
  }
  const repliesCb = $("col-replies");
  const repliesRow = $("col-replies-row");
  const commentsOff = !(Number.isFinite(commentLimit) && commentLimit > 0);
  if (repliesCb) {
    repliesCb.disabled = commentsOff;
    if (commentsOff) repliesCb.checked = false;
  }
  if (repliesRow) repliesRow.style.opacity = commentsOff ? "0.55" : "";
  if ($("col-replies-help")) {
    $("col-replies-help").textContent = commentsOff
      ? "Current per-post comment limit is 0; second-level comments are automatically skipped"
      : `Collect ${platformName}Currently returnable replies`;
  }
  if ($("collection-create-title")) {
    $("collection-create-title").textContent = `New ${platformName}Keyword collection`;
  }
  if ($("collection-create-sub")) $("collection-create-sub").textContent = channels
    ? "Search posts by keyword, decrypt videos, and pull comment threads via WeChat native Finder protocol"
    : xhs || PLATFORM === "rednote"
    ? "Batch search notes by keyword and scrape comments"
    : tiktok
    ? "Bulk search TikTok videos by keyword and scrape comments via offline signing API"
    : PLATFORM === "bilibili"
    ? "Bulk search videos by keyword and scrape comments via offline WBI signing API"
    : PLATFORM === "instagram"
    ? "Bulk search posts by keyword/hashtag and scrape comments via Instagram dual-stack protocol"
    : PLATFORM === "twitter"
    ? "Search tweets by keyword and collect reply threads via Twitter hybrid protocol"
    : PLATFORM === "facebook"
    ? "Search posts by keyword and collect comments via Facebook protocol/isolated browser"
    : PLATFORM === "youtube"
    ? "Bulk search videos by keyword and scrape comments via YouTube SSR + Innertube protocol, with automatic lossless merging for downloads"
    : "Batch search videos by keyword and scrape comments";
  if ($("nav-collections-label")) $("nav-collections-label").textContent = "Keyword collection";
  if ($("col-content-limit-label")) $("col-content-limit-label").textContent = "Max posts per keyword";
  if ($("col-page-limit-label")) $("col-page-limit-label").innerHTML = 'Scrape depth per keyword <span class="field-scope">Pages 1–40</span>';
  if ($("col-page-help")) $("col-page-help").textContent = channels
    ? "Each page corresponds to one WeChat native Finder keyword search pagination request."
    : (xhs || PLATFORM === "rednote") ? "Each page corresponds to one scroll-down of search results or one API pagination."
    : PLATFORM === "bilibili" ? "Each page corresponds to one WBI search API pagination."
    : PLATFORM === "instagram" ? "Each page corresponds to one tags/sections search API pagination."
    : PLATFORM === "twitter" ? "Each page corresponds to one SearchTimeline pagination."
    : PLATFORM === "facebook" ? "Each page corresponds to one Facebook keyword search pagination."
    : PLATFORM === "youtube" ? "Each page corresponds to one Innertube search pagination request."
    : "Each page corresponds to one scroll-down of search results.";
  if ($("collection-callout-title")) $("collection-callout-title").textContent = channels
    ? "Connect to the WeChat account logged in on this machine to search by keyword, capture comments, and decrypt downloads (no web account needed)"
    : "Ends when any of the post limit, scrape depth, or stop condition is met";
  if ($("collection-callout-copy")) $("collection-callout-copy").textContent = channels
    ? "Channels keyword search goes directly through the \"Settings → Channels WeChat channel\" one-click connects to the local WeChat, no login to the Creator Assistant required; to track creator profiles, go to \"Profile Content Monitoring\"; to view your own works, go to \"Data & Messages\"."
    : tiktok
    ? "TikTok currently defaults to native: keyword search, comments, and second-level replies all connect directly via the offline signing API without ever opening a browser; pages are only used if you manually select auto/browser in Settings. To keep tracking creators, go to \"Profile Post Monitoring\"."
    : PLATFORM === "bilibili"
    ? "By default, Bilibili uses the offline WBI signing API to search videos directly, fetch top-level comments and nested replies, and download progressive MP4 media with the Referer header; to keep tracking uploaders, go to 'Profile Works Monitoring'."
    : PLATFORM === "instagram"
    ? "By default, Instagram connects directly via Mobile v1 / Web API to search hashtags and keywords, scrape comments and replies, and save original photos/videos of single posts or mixed carousels in sequence; to keep tracking creators, go to \"Page Posts Monitoring\"."
    : PLATFORM === "twitter"
    ? "By default, Twitter combines lightweight Syndication/REST with a standalone browser to intercept the GraphQL timeline, supports keyword search and reply-thread collection, and automatically picks the highest-bitrate MP4 and ?name=orig original images for download; to keep tracking a creator, go to \"Profile post monitoring\"."
    : PLATFORM === "facebook"
    ? "Facebook prioritizes the SSR/RelayModern protocol with an isolated standalone browser as fallback, supporting keyword-based post search and comment scraping; text-only posts are automatically flagged to skip media download. To keep tracking Pages/Groups, go to \"Page Posts Monitoring\"."
    : PLATFORM === "youtube"
    ? "YouTube prioritizes SSR ytInitialData and the Innertube Web (/youtubei/v1/*) protocol to bulk-collect keyword videos and comment sections; with download checked, yt-dlp + built-in FFmpeg losslessly muxes and saves as MP4. To keep tracking channels, go to 'Home Works Monitoring'."
    : xhs || PLATFORM === "rednote"
    ? `${platformName}Keyword collection reuses the selected account's visible browser or API reading mode; latest, type, time, and data thresholds are re-checked before saving; to keep tracking creators, go to 'Profile Post Monitoring'.`
    : PLATFORM === "kuaishou"
      ? "Kuaishou keyword collection reuses the selected account's logged-in browser to intercept search and comment responses after page signing; type, time, and data thresholds are re-verified before saving; to keep tracking creators, go to \"Homepage Works Monitoring\"."
      : "Douyin keyword collection runs in global read mode first; after platform filtering, type, time, and data thresholds are re-verified locally. Tasks run serially and can be canceled anytime; results already saved are retained.";
}
function collectionStatus(status) {
  const labels = { pending: "Waiting", running: "Collecting", done: "Completed", partial: "Partially completed", failed: "Failed", canceled: "Canceled" };
  const classes = { pending: "pending", running: "downloading", done: "done", partial: "pending", failed: "failed", canceled: "skipped" };
  return { label: labels[status] || status, cls: classes[status] || "skipped" };
}
function collectionLastError(job) {
  const lines = String(job && job.error || "").split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  return lines.length ? lines[lines.length - 1] : "";
}
function collectionDate(value) {
  if (!value) return "—";
  const parsed = new Date(value.endsWith && value.endsWith("Z") ? value : value + "Z");
  return Number.isNaN(parsed.getTime()) ? esc(value) : parsed.toLocaleString();
}
async function createCollection() {
  const keywords = collectionKeywords();
  const requiresAccount = collectionRequiresAccount(PLATFORM);
  const accountId = requiresAccount ? Number($("col-account").value || 0) : 0;
  const contentLimit = Number($("col-content-limit").value || 0);
  const commentLimit = Number($("col-comment-limit").value || 0);
  const pageLimit = Number($("col-page-limit").value || 0);
  const stagnantPages = Number($("col-stagnant-pages").value || 0);
  const minLikes = Number($("col-min-likes").value || 0);
  const minComments = Number($("col-min-comments").value || 0);
  let valid = true;
  valid = setFieldError($("col-keywords"), !keywords.length ? "Enter at least one keyword" : keywords.length > 20 ? "Up to 20 keywords per task" : "") && valid;
  valid = requiresAccount
    ? setFieldError($("col-account"), !accountId ? "Select a logged-in account" : "") && valid
    : setFieldError($("col-account"), "") && valid;
  valid = setFieldError($("col-content-limit"), contentLimit < 1 || contentLimit > 100 ? "Enter a value between 1–100" : "") && valid;
  valid = setFieldError($("col-comment-limit"), commentLimit < 0 || commentLimit > 200 ? "Enter a value between 0–200" : "") && valid;
  valid = setFieldError($("col-page-limit"), pageLimit < 1 || pageLimit > 40 ? "Enter a value between 1–40" : "") && valid;
  valid = setFieldError($("col-stagnant-pages"), stagnantPages < 1 || stagnantPages > 8 ? "Enter a value between 1–8" : "") && valid;
  valid = setFieldError($("col-min-likes"), minLikes < 0 ? "Enter a non-negative integer" : "") && valid;
  valid = setFieldError($("col-min-comments"), minComments < 0 ? "Enter a non-negative integer" : "") && valid;
  if (!valid) {
    const form = $("col-keywords").closest(".card");
    const first = form?.querySelector('[aria-invalid="true"]');
    if (first) first.focus();
    return;
  }
  const btn = evtBtn();
  await withBusy(btn, "Creating…", async () => {
    try {
      const job = await api("/api/collections", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          platform: PLATFORM, account_id: accountId, keywords,
          source_type: "keyword", source_ref: "", source_name: "",
          max_contents_per_keyword: contentLimit,
          max_pages_per_keyword: pageLimit,
          stagnant_pages: stagnantPages,
          search_sort: $("col-sort").value || "general",
          publish_time: $("col-publish-time").value || "all",
          content_type: $("col-content-type").value || "all",
          min_likes: minLikes,
          min_comments: minComments,
          max_comments_per_content: commentLimit,
          include_replies: commentLimit > 0 && $("col-replies").checked,
          download_media: $("col-download").checked,
          download_keywords: $("col-download").checked ? parseDownloadKeywords($("col-dl-keywords")?.value) : [],
          video_quality: QUALITY_PLATFORMS.includes(PLATFORM) ? ($("col-quality").value || "highest") : "highest",
          download_dir: $("col-download").checked ? $("col-download-dir").value.trim() : "",
        }),
      });
      $("col-create-msg").textContent = `Task #${job.id} Queued`;
      $("col-keywords").value = "";
      if ($("col-dl-keywords")) $("col-dl-keywords").value = "";
      toast("Keyword collection task created", "ok");
      globalThis.CreatorHubWorkbench?.completed?.("collections");
      await refreshCollections();
    } catch (e) {
      $("col-create-msg").textContent = "Failed to create:" + e.message;
      toast("Failed to create:" + e.message, "err");
    }
  });
}
function collectionTaskSkeleton(count = 3) {
  return Array.from({ length: count }, () => `<div class="collection-task-skeleton" aria-hidden="true">
    <span class="sk" style="height:28px"></span><span class="sk" style="height:42px"></span>
    <span class="sk" style="height:42px"></span><span class="sk" style="height:52px"></span>
  </div>`).join("");
}
function collectionTaskEmpty() {
  return `<div class="empty collection-task-empty"><div class="empty-ic">${ic("i-hash")}</div>
    <div class="empty-t">No keyword collection tasks yet</div><div class="empty-sub">Enter search keywords to bulk-collect posts, comments, and media.</div><button class="ghost sm" data-open-composer="collections">New keyword collection</button></div>`;
}
function collectionProgress(job) {
  if (job.status === "done") return 100;
  const totalKeywords = Math.max(0, Number(job.total_keyword_count || 0));
  if (!totalKeywords) return 0;
  const processedKeywords = Math.min(totalKeywords, Math.max(0, Number(job.processed_keyword_count || 0)));
  const itemTotal = Math.max(0, Number(job.current_item_total || 0));
  const itemIndex = Math.min(itemTotal, Math.max(0, Number(job.current_item_index || 0)));
  const currentFraction = itemTotal && processedKeywords < totalKeywords ? itemIndex / itemTotal : 0;
  return Math.min(100, Math.round((processedKeywords + currentFraction) * 100 / totalKeywords));
}
function openCollectionVerifyBrowser(jobId) {
  const job = COLLECTION_JOBS.find(item => item.id === Number(jobId));
  if (!job || !job.account_id) return;
  let targetUrl = "";
  if (job.platform === "douyin" && job.source_type === "keyword") {
    const kw = String(job.current_keyword || (job.keywords && job.keywords[0]) || "").trim();
    if (kw) targetUrl = "https://www.douyin.com/search/" + encodeURIComponent(kw);
  }
  openAccountBrowser(job.account_id, targetUrl);
}
let COLLECTION_RENDERED_JOB_ID = 0;
let COLLECTION_RENDERED_SIG = "";
function collectionJobResultSig(job, page = COLLECTION_PAGE) {
  if (!job) return "";
  const q = ($("col-result-search")?.value || "").trim();
  const dlStatus = ($("col-result-status")?.value || "").trim();
  return [
    job.id,
    Math.max(1, Number(page) || 1),
    job.status,
    Number(job.content_count || 0),
    Number(job.comment_count || 0),
    Number(job.error_count || 0),
    Number(job.current_item_index || 0),
    q,
    dlStatus,
  ].join(":");
}
const selCollection = new Set();
function collectionSelectableCheckboxes() {
  return [...document.querySelectorAll('#collection-job-table .collection-task:not([hidden]) input[type="checkbox"][data-id]:not(:disabled)')];
}
function collectionToggleOne(id, on) {
  const numId = Number(id);
  if (!numId) return;
  on ? selCollection.add(numId) : selCollection.delete(numId);
  const card = document.querySelector(`#collection-job-table .collection-task[data-job-id="${numId}"]`);
  if (card) card.classList.toggle("is-selected", !!on);
  updateCollectionSelBar();
}
function collectionToggleAll(on) {
  collectionSelectableCheckboxes().forEach(cb => {
    const id = Number(cb.dataset.id);
    if (!id) return;
    cb.checked = !!on;
    on ? selCollection.add(id) : selCollection.delete(id);
    cb.closest(".collection-task")?.classList.toggle("is-selected", !!on);
  });
  updateCollectionSelBar();
}
function collectionSelAllToggle() {
  const ids = collectionSelectableCheckboxes().map(cb => Number(cb.dataset.id)).filter(Boolean);
  const allSel = ids.length > 0 && ids.every(id => selCollection.has(id));
  collectionToggleAll(!allSel);
}
function collectionSelClear() {
  selCollection.clear();
  document.querySelectorAll('#collection-job-table input[type="checkbox"][data-id]').forEach(cb => {
    cb.checked = false;
    cb.closest(".collection-task")?.classList.remove("is-selected");
  });
  updateCollectionSelBar();
}
function updateCollectionSelBar() {
  const n = selCollection.size;
  const ids = collectionSelectableCheckboxes().map(cb => Number(cb.dataset.id)).filter(Boolean);
  const selectedInView = ids.filter(id => selCollection.has(id)).length;
  const allSel = ids.length > 0 && selectedInView === ids.length;
  const countEl = $("collection-selcount"), bar = $("collection-selbar");
  if (countEl) {
    countEl.textContent = (n && selectedInView !== n)
      ? `Selected ${n}  items (current view ${selectedInView}  items)`
      : `Selected ${n} items`;
  }
  if (bar) bar.style.display = n ? "inline-flex" : "none";
  const barWrap = $("collection-bulk-bar") || bar?.closest?.(".wb-bulk-bar");
  if (barWrap) barWrap.hidden = !n;
  const btn = $("collection-selall-btn");
  if (btn) {
    btn.textContent = allSel ? "Deselect all" : "Select all";
    btn.disabled = ids.length === 0;
  }
}
async function collectionBatchDelete() {
  if (!selCollection.size) return;
  const ids = [...selCollection];
  const btn = evtBtn();
  if (!await uiConfirm({
    title: "Bulk delete collection tasks",
    message: `Are you sure you want to delete the selected $?{ids.length}  collection tasks and their posts and comment records? Locally downloaded files will not be deleted.`,
    okText: "Delete",
    danger: true,
  })) return;
  await withBusy(btn, "Deleting…", async () => {
    try {
      const r = await api("/api/collections/batch-delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids }),
      });
      const deletedIds = new Set(Array.isArray(r.deleted_ids) ? r.deleted_ids.map(Number) : ids);
      const skipped = Array.isArray(r.skipped_running) ? r.skipped_running.length : 0;
      const deleted = Number(r.deleted || 0);
      selCollection.clear();
      if (COLLECTION_RENDERED_JOB_ID && deletedIds.has(Number(COLLECTION_RENDERED_JOB_ID))) {
        COLLECTION_RENDERED_JOB_ID = 0;
        COLLECTION_RENDERED_SIG = "";
      }
      if (COLLECTION_JOB_ID && deletedIds.has(Number(COLLECTION_JOB_ID))) {
        closeCollectionResults();
      }
      if (deleted > 0 && skipped > 0) {
        toast(`Deleted ${deleted}  collection tasks, plus ${skipped}  are currently running and were skipped (cancel them first)`, "info", 6000);
      } else if (deleted === 0 && skipped > 0) {
        toast(`Selected ${skipped}  tasks are running; cancel them before deleting`, "err", 5000);
      } else {
        toast(`Deleted ${deleted}  collection tasks; local files have been kept`, "ok");
      }
      await refreshCollections();
    } catch (e) {
      toast("Bulk delete failed:" + e.message, "err");
    }
  });
}
function renderCollectionJobs() {
  const body = $("collection-job-table"); if (!body) return;
  const html = COLLECTION_JOBS.map(job => {
    const status = collectionStatus(job.status);
    const percent = collectionProgress(job);
    const isLegacySource = (job.source_type || "keyword") !== "keyword";
    const sourceLabel = isLegacySource ? "Historical sources (discontinued)" : "Keywords";
    const keywordProgress = `${Number(job.processed_keyword_count || 0)}/${Number(job.total_keyword_count || 0)} ${isLegacySource ? "Source" : "Keywords"}`;
    const itemProgress = Number(job.current_item_total || 0) > 0
      ? ` · Current post ${Number(job.current_item_index || 0)}/${Number(job.current_item_total || 0)}` : "";
    const sourceValues = !isLegacySource ? (job.keywords || []) : [job.source_name || "Historical collection sources"];
    const keywords = sourceValues.slice(0, 5).map(k => `<span class="meta-chip">${esc(k)}</span>`).join("") +
      (sourceValues.length > 5 ? `<span class="meta-chip more">+${sourceValues.length - 5}</span>` : "");
    const canCancel = ["pending", "running"].includes(job.status);
    const canRetry = !isLegacySource && ["done", "partial", "failed", "canceled"].includes(job.status);
    const canEdit = canRetry && ["douyin", "xhs", "rednote", "kuaishou", "shipinhao", "tiktok", "bilibili", "instagram", "twitter", "facebook", "youtube"].includes(job.platform);
    const isRunning = job.status === "running";
    const isSelected = !isRunning && selCollection.has(job.id);
    const needsManualClear = !!(job.manual_review_required && Number(job.account_id) > 0);
    const errorText = collectionLastError(job);
    const sortLabel = { general: "Overall", latest: "Newest", most_liked: "Most likes" }[job.search_sort] || "Overall";
    const timeLabel = { all: "No time limit", day: "Within a day", week: "Within a week", half_year: "Within 6 months" }[job.publish_time] || "No time limit";
    const typeLabel = { all: "All types", video: "Video", images: "Image-text" }[job.content_type] || "All types";
    const threshold = [Number(job.min_likes) > 0 ? `≥${fmtNum(job.min_likes)} Likes` : "", Number(job.min_comments) > 0 ? `≥${fmtNum(job.min_comments)} Comment` : ""].filter(Boolean).join(" · ");
    const dlKwSummary = job.download_media && Array.isArray(job.download_keywords) && job.download_keywords.length
      ? `(Download keyword: ${esc(job.download_keywords.join("/"))}）` : "";
    const live = window.CreatorHubProgress?.getTask?.("collection:" + job.id);
    const useLive = live && ["queued", "running", "blocked", "waiting_user"].includes(live.status) && ["pending", "running"].includes(job.status);
    const livePct = useLive && live.determinate && live.percent !== null && live.percent !== undefined && Number.isFinite(Number(live.percent))
      ? Math.max(0, Math.min(100, Math.round(Number(live.percent))))
      : null;
    const isIndeterminate = isRunning && (useLive ? !live.determinate : (percent === 0 && !Number(job.current_item_total || 0)));
    const displayPercent = livePct !== null ? livePct : percent;
    const stepText = (useLive && live.phase_label) ? live.phase_label : (job.current_step || "Waiting to execute");
    const liveEta = useLive && live.eta_seconds ? (window.CreatorHubProgress?.fmtEta?.(live.eta_seconds) || "") : "";
    const dlInfo = (useLive && live.metrics && Number(live.metrics.dl_total || 0) > 0)
      ? ` · Media ${Number(live.metrics.dl_done || 0)}/${Number(live.metrics.dl_total || 0)}` : "";
    const liveMetaParts = [
      keywordProgress + itemProgress,
      `Collected ${fmtNum(useLive && live.metrics ? live.metrics.content_count : job.content_count)} Posts / ${fmtNum(useLive && live.metrics ? live.metrics.comment_count : job.comment_count)} Comment`,
      dlInfo ? dlInfo.slice(3) : "",
      liveEta,
    ].filter(Boolean).join(" · ");
    return `<article class="collection-task${isSelected ? " is-selected" : ""}" role="listitem" data-job-id="${job.id}" aria-label="Task ${job.id}，${status.label}">
      <div class="collection-task-meta"><div class="collection-task-meta-head"><label class="collection-task-check${isRunning ? " is-disabled" : ""}" title="${isRunning ? "Running tasks must be canceled before they can be deleted" : `Select collection task #${job.id}`}"><input type="checkbox" data-id="${job.id}" aria-label="Select collection task #${job.id}" onchange="collectionToggleOne(${job.id}, this.checked)"${isSelected ? " checked" : ""}${isRunning ? " disabled" : ""}></label><div><span class="collection-task-label">Task Status</span><span class="pill ${status.cls}">${status.label}</span></div></div><time class="collection-task-created" datetime="${esc(job.created_at || "")}">${collectionDate(job.created_at)}</time></div>
      <div class="collection-task-keywords"><span class="collection-task-label">${sourceLabel}</span><div class="keyword-stack">${keywords}</div>${job.current_keyword ? `<div class="collection-step" data-col-kw>Current: ${esc(job.current_keyword)}</div>` : ""}</div>
      <div class="collection-task-config"><span class="collection-task-label">Collection Settings</span><div class="collection-task-config-main">${job.max_contents_per_keyword} Posts/${job.source_type === "keyword" ? "Words" : "Source"} · ${job.max_pages_per_keyword || 12} Deep page ${job.source_type === "keyword" ? ` · ${sortLabel}` : ""}</div><div class="collection-task-config-sub">${timeLabel} · ${typeLabel}${threshold ? ` · ${threshold}` : ""} · ${job.max_comments_per_content} Comments/Posts<br>${job.include_replies ? "Includes replies · " : ""}${job.download_media ? "Download media" : "Data collection only"}${dlKwSummary} · Consecutive ${job.stagnant_pages || 3} Stop when a page has no new items</div></div>
      <div class="collection-task-progress"><span class="collection-task-label">Execution progress</span><div class="job-progress"><div class="job-progress-head"><span data-col-step>${esc(stepText)}</span><b class="progress-num" data-col-pct>${isIndeterminate ? "In progress" : `${displayPercent}%`}</b></div><div class="progress-track${isIndeterminate ? " is-indeterminate" : ""}" data-col-track role="progressbar" aria-label="Task ${job.id} Progress" aria-valuemin="0" aria-valuemax="100"${isIndeterminate ? "" : ` aria-valuenow="${displayPercent}"`}><div class="progress-fill" data-col-fill style="${isIndeterminate ? "" : `width:${displayPercent}%`}"></div></div><div class="collection-step progress-num" data-col-meta>${esc(liveMetaParts)}</div></div></div>
      ${job.error_count ? `<button type="button" class="collection-task-error" onclick="openCollectionResults(${job.id})" title="${esc(errorText)}">${ic("i-info")}<span class="collection-task-error-text">${job.error_count} errors · ${esc(errorText)}</span><span class="collection-task-error-link">View details</span></button>` : ""}
      <div class="collection-task-actions" aria-label="Task ${job.id} Actions">
        <button type="button" class="sm collection-task-primary" onclick="openCollectionResults(${job.id})">${ic("i-eye")}View results</button>
        ${needsManualClear ? `<button type="button" class="ghost sm" onclick="openCollectionVerifyBrowser(${job.id})" title="Open the corresponding search/site page directly to check and complete verification">Open verification page</button><button type="button" class="ghost sm" onclick="clearRiskAccount(${job.account_id})" title="After confirming verification is complete or not required, lift risk control and resume tasks immediately">Release risk control to continue</button>` : ""}
        ${canEdit ? `<button type="button" class="ghost sm" onclick="editCollection(${job.id})">${ic("i-settings")}Edit</button>` : ""}
        <button type="button" class="ghost sm" onclick="exportCollection(${job.id}, this)"${job.content_count ? "" : " disabled"}>${ic("i-download")}Export</button>
        ${canCancel ? `<button type="button" class="ghost sm" onclick="cancelCollection(${job.id})">${ic("i-x")}Cancel task</button>` : ""}
        ${canRetry ? `<button type="button" class="ghost sm" onclick="retryCollection(${job.id})">${ic("i-play")}Resume</button>` : ""}
        ${job.status !== "running" ? `<button type="button" class="ghost sm danger collection-task-delete" onclick="deleteCollection(${job.id})" aria-label="Delete task ${job.id}">${ic("i-trash")}Delete</button>` : ""}
      </div>
    </article>`;
  }).join("") || collectionTaskEmpty();
  setHtmlIfChanged(body, html);
  updateCollectionSelBar();
}
let _COL_DL_REFRESH_TIMER = null;
window.addEventListener("creatorhub:progress:update", e => {
  const task = e?.detail?.task;
  if (!task) return;
  if (task.category === "collection_download" && typeof CURRENT_TAB !== "undefined" && CURRENT_TAB === "collections") {
    const jobId = Number(task.extra?.job_id || 0);
    if (COLLECTION_JOB_ID && (!jobId || jobId === COLLECTION_JOB_ID) && ["completed", "failed"].includes(task.status)) {
      clearTimeout(_COL_DL_REFRESH_TIMER);
      _COL_DL_REFRESH_TIMER = setTimeout(() => {
        if (COLLECTION_JOB_ID && typeof CURRENT_TAB !== "undefined" && CURRENT_TAB === "collections") {
          COLLECTION_RENDERED_SIG = "";
          loadCollectionContents(COLLECTION_PAGE, true);
        }
      }, 500);
    }
    return;
  }
  if (task.category !== "collection") return;
  if (typeof CURRENT_TAB !== "undefined" && CURRENT_TAB !== "collections") return;
  const jobId = Number(task.extra?.job_id || String(task.task_key || "").split(":")[1] || 0);
  if (!jobId) return;
  const card = document.querySelector(`#collection-job-table .collection-task[data-job-id="${jobId}"]`);
  if (!card) return;
  const job = COLLECTION_JOBS.find(j => j.id === jobId);
  const isRunning = task.status === "running" || task.status === "queued";
  const hasPct = task.determinate && task.percent !== null && task.percent !== undefined && Number.isFinite(Number(task.percent));
  const pct = hasPct ? Math.max(0, Math.min(100, Math.round(Number(task.percent)))) : 0;
  const indet = isRunning && !hasPct;
  const stepEl = card.querySelector("[data-col-step]");
  if (stepEl && task.phase_label) stepEl.textContent = task.phase_label;
  const pctEl = card.querySelector("[data-col-pct]");
  if (pctEl) pctEl.textContent = indet ? "In progress" : `${pct}%`;
  const trackEl = card.querySelector("[data-col-track]");
  const fillEl = card.querySelector("[data-col-fill]");
  if (trackEl) {
    trackEl.classList.toggle("is-indeterminate", indet);
    if (indet) trackEl.removeAttribute("aria-valuenow");
    else trackEl.setAttribute("aria-valuenow", String(pct));
  }
  if (fillEl) fillEl.style.width = indet ? "" : `${pct}%`;
  const metaEl = card.querySelector("[data-col-meta]");
  if (metaEl && task.metrics) {
    const m = task.metrics;
    const sourceLabel = job?.source_type === "keyword" ? "Keywords" : "Source";
    const kwStr = `${Number(m.processed_keyword_count || 0)}/${Number(m.total_keyword_count || 1)} ${sourceLabel}`;
    const itemStr = Number(m.current_item_total || 0) > 0
      ? ` · Current post ${Number(m.current_item_index || 0)}/${Number(m.current_item_total || 0)}` : "";
    const dlStr = Number(m.dl_total || 0) > 0 ? `Media ${Number(m.dl_done || 0)}/${Number(m.dl_total || 0)}` : "";
    const etaStr = task.eta_seconds ? (window.CreatorHubProgress?.fmtEta?.(task.eta_seconds) || "") : "";
    metaEl.textContent = [
      kwStr + itemStr,
      `Collected ${fmtNum(m.content_count || 0)} Posts / ${fmtNum(m.comment_count || 0)} Comment`,
      dlStr,
      etaStr,
    ].filter(Boolean).join(" · ");
  }
  const kwEl = card.querySelector("[data-col-kw]");
  if (kwEl && task.extra?.current_keyword) kwEl.textContent = "Current:" + task.extra.current_keyword;
});
async function refreshCollections() {
  const isCurrent = beginViewRequest("collections");
  if (!$("collection-job-table") || !["douyin", "xhs", "rednote", "kuaishou", "shipinhao", "tiktok", "bilibili", "instagram", "twitter", "facebook", "youtube"].includes(PLATFORM)) return;
  try {
    const requestedPlatform = PLATFORM;
    const jobs = await api("/api/collections?platform=" + encodeURIComponent(requestedPlatform));
    if (!isCurrent()) return;
    // Keep platform data isolated even if an older backend ignores the filter.
    COLLECTION_JOBS = (Array.isArray(jobs) ? jobs : [])
      .filter(job => job.platform === requestedPlatform);
    pruneSel(selCollection, COLLECTION_JOBS.filter(j => j.status !== "running").map(j => j.id));
    const active = COLLECTION_JOBS.filter(j => ["pending", "running"].includes(j.status)).length;
    if ($("tb-col")) $("tb-col").textContent = active || COLLECTION_JOBS.length;
    renderCollectionJobs();
    if (COLLECTION_JOB_ID) {
      const job = COLLECTION_JOBS.find(j => j.id === COLLECTION_JOB_ID);
      if (job) {
        updateCollectionResultStats(job);
        const nextSig = collectionJobResultSig(job, COLLECTION_PAGE);
        if (CURRENT_TAB === "collections" && nextSig !== COLLECTION_RENDERED_SIG) {
          await loadCollectionContents(COLLECTION_PAGE, true);
        }
      }
      else closeCollectionResults();
    }
  } catch (e) {
    if (isCurrent() && CURRENT_TAB === "collections") toast("Failed to refresh collection tasks:" + e.message, "err");
  }
}
async function editCollection(jobId, draft = null) {
  const job = COLLECTION_JOBS.find(item => item.id === Number(jobId));
  if (!job) return;
  if ((job.source_type || "keyword") !== "keyword") {
    toast("Historical non-keyword collection tasks have been discontinued. Please create a new keyword collection or go to 'Profile Posts Monitoring'.", "info", 4500);
    return;
  }
  const platformName = PF_NAME[job.platform] || "Platform";
  const accounts = _preferCrawlAccounts(ACCOUNTS.filter(a => a.platform === job.platform && a.status !== "invalid" && a.has_storage));
  const supportsQuality = QUALITY_PLATFORMS.includes(job.platform);
  const initial = draft || {
    account_id: job.account_id,
    keywords: (job.keywords || []).join("\n"),
    max_contents_per_keyword: job.max_contents_per_keyword,
    max_pages_per_keyword: job.max_pages_per_keyword || 12,
    stagnant_pages: job.stagnant_pages || 3,
    search_sort: job.search_sort || "general",
    publish_time: job.publish_time || "all",
    content_type: job.content_type || "all",
    min_likes: Number(job.min_likes || 0),
    min_comments: Number(job.min_comments || 0),
    max_comments_per_content: job.max_comments_per_content,
    include_replies: !!job.include_replies,
    download_media: !!job.download_media,
    download_keywords: Array.isArray(job.download_keywords) ? job.download_keywords.join(", ") : "",
    video_quality: job.video_quality || "highest",
    download_dir: job.download_dir || "",
  };
  const syncEditCollectionLinkage = () => {
    const dlOn = !!$("ecol-download")?.checked;
    const cType = $("ecol-content-type")?.value || "all";
    const cmtLimit = Number($("ecol-comment-limit")?.value ?? 0);
    if ($("ecol-dl-keywords-wrap")) $("ecol-dl-keywords-wrap").style.display = dlOn ? "" : "none";
    if ($("ecol-dir-wrap")) $("ecol-dir-wrap").style.display = dlOn ? "" : "none";
    if ($("ecol-quality-wrap")) $("ecol-quality-wrap").style.display = (supportsQuality && dlOn && cType !== "images") ? "" : "none";
    const rep = $("ecol-replies");
    const repRow = $("ecol-replies-row");
    const cmtOff = !(Number.isFinite(cmtLimit) && cmtLimit > 0);
    if (rep) {
      rep.disabled = cmtOff;
      if (cmtOff) rep.checked = false;
    }
    if (repRow) repRow.style.opacity = cmtOff ? "0.55" : "";
  };
  const value = await new Promise(resolve => {
    _uiResolve = resolve; _uiCancelVal = null;
    $("ui-body").innerHTML = `
      <fieldset class="ui-form-group"><legend>Keywords & accounts</legend>
      <div class="form-field"><label for="ecol-keywords">Keywords <span class="field-scope">Up to 20</span></label>
        <textarea id="ecol-keywords" rows="5" placeholder="One keyword per line">${esc(initial.keywords)}</textarea></div>
      <div class="form-grid">
        ${collectionRequiresAccount(job.platform)
          ? `<div class="form-field"><label for="ecol-account">Use account</label><select id="ecol-account">${accOptions(accounts, accounts.length ? `Please select ${platformName}Account` : `No available ${platformName}Account`, { preferCrawler: true })}</select></div>`
          : ""}
        ${supportsQuality ? '<div class="form-field" id="ecol-quality-wrap"><label for="ecol-quality">Video quality</label><select id="ecol-quality"><option value="highest">Original / Highest</option><option value="1080">1080P</option><option value="720">720P</option><option value="540">540P</option><option value="lowest">Minimum data saving</option></select></div>' : ""}
        <div class="form-field"><label for="ecol-content-limit">Max posts per keyword</label><input id="ecol-content-limit" type="number" min="1" max="100" value="${Number(initial.max_contents_per_keyword) || 20}"></div>
        <div class="form-field"><label for="ecol-comment-limit">Max comments per post</label><input id="ecol-comment-limit" type="number" min="0" max="200" value="${Number(initial.max_comments_per_content) || 0}"></div>
      </div>
      </fieldset>
      <fieldset class="ui-form-group"><legend>Search & stop conditions</legend>
      <div class="form-grid collection-filter-grid">
        <div class="form-field"><label for="ecol-page-limit">Scrape depth per keyword</label><input id="ecol-page-limit" type="number" min="1" max="40" value="${Number(initial.max_pages_per_keyword) || 12}"></div>
        <div class="form-field"><label for="ecol-sort">Search & sort</label><select id="ecol-sort"><option value="general">Overall ranking</option><option value="latest">Newest posts</option><option value="most_liked">Most likes</option></select></div>
        <div class="form-field"><label for="ecol-publish-time">Publish time</label><select id="ecol-publish-time"><option value="all">Unlimited</option><option value="day">Within a day</option><option value="week">Within a week</option><option value="half_year">Within 6 months</option></select></div>
        <div class="form-field"><label for="ecol-content-type">Content type</label><select id="ecol-content-type"><option value="all">All posts</option><option value="video">Video</option><option value="images">Image-text / Gallery</option></select></div>
        <div class="form-field"><label for="ecol-min-likes">Minimum like count</label><input id="ecol-min-likes" type="number" min="0" value="${Number(initial.min_likes) || 0}"></div>
        <div class="form-field"><label for="ecol-min-comments">Minimum comment count</label><input id="ecol-min-comments" type="number" min="0" value="${Number(initial.min_comments) || 0}"></div>
        <div class="form-field"><label for="ecol-stagnant-pages">Stop after consecutive no-new-items</label><input id="ecol-stagnant-pages" type="number" min="1" max="8" value="${Number(initial.stagnant_pages) || 3}"></div>
      </div>
      </fieldset>
      <fieldset class="ui-form-group"><legend>Comment & download</legend>
      <div class="option-grid" aria-label="Collection Options">
        <label class="switch-row"><input type="checkbox" id="ecol-download"${initial.download_media ? " checked" : ""}><span class="switch-copy"><b>Download media</b><span>Save video, gallery, and cover sources</span></span></label>
        <label class="switch-row" id="ecol-replies-row"><input type="checkbox" id="ecol-replies"${initial.include_replies ? " checked" : ""}><span class="switch-copy"><b>Include second-level comments</b><span>Collect ${platformName}Currently returnable replies</span></span></label>
      </div>
      <div class="form-field" id="ecol-dl-keywords-wrap" style="display:${initial.download_media ? "" : "none"}"><label for="ecol-dl-keywords">Download keyword filter (optional) <span class="field-scope">Leave blank to download all</span></label><input id="ecol-dl-keywords" maxlength="600" value="${esc(initial.download_keywords || "")}" placeholder="Separate multiple terms with commas; downloads on any match, case-insensitive"></div>
      <div class="form-field" id="ecol-dir-wrap" style="display:${initial.download_media ? "" : "none"}"><label for="ecol-download-dir">Download directory (optional)</label><input id="ecol-download-dir" value="${esc(initial.download_dir)}" placeholder="Leave blank to use the default directory"></div>
      </fieldset>`;
    if ($("ecol-account")) $("ecol-account").value = String(initial.account_id || "");
    if ($("ecol-quality")) $("ecol-quality").value = initial.video_quality || "highest";
    $("ecol-sort").value = initial.search_sort || "general";
    $("ecol-publish-time").value = initial.publish_time || "all";
    $("ecol-content-type").value = initial.content_type || "all";
    $("ecol-download")?.addEventListener("change", syncEditCollectionLinkage);
    $("ecol-content-type")?.addEventListener("change", syncEditCollectionLinkage);
    $("ecol-comment-limit")?.addEventListener("input", syncEditCollectionLinkage);
    enhanceAllSelects($("ui-body")); csSyncAll();
    syncEditCollectionLinkage();
    _uiGetVal = () => {
      const cmtLim = Number($("ecol-comment-limit").value || 0);
      const dlOn = $("ecol-download").checked;
      return {
        account_id: $("ecol-account") ? Number($("ecol-account").value || 0) : 0,
        source_type: "keyword",
        source_ref: "",
        source_name: "",
        keywords: $("ecol-keywords") ? $("ecol-keywords").value : "",
        max_contents_per_keyword: Number($("ecol-content-limit").value || 0),
        max_pages_per_keyword: Number($("ecol-page-limit").value || 0),
        stagnant_pages: Number($("ecol-stagnant-pages").value || 0),
        search_sort: $("ecol-sort").value || "general",
        publish_time: $("ecol-publish-time").value || "all",
        content_type: $("ecol-content-type").value || "all",
        min_likes: Number($("ecol-min-likes").value || 0),
        min_comments: Number($("ecol-min-comments").value || 0),
        max_comments_per_content: cmtLim,
        include_replies: cmtLim > 0 && $("ecol-replies").checked,
        download_media: dlOn,
        download_keywords: dlOn ? parseDownloadKeywords($("ecol-dl-keywords")?.value) : [],
        video_quality: $("ecol-quality") ? ($("ecol-quality").value || "highest") : "highest",
        download_dir: dlOn ? $("ecol-download-dir").value.trim() : "",
      };
    };
    _uiOpen(`Edit keyword scraping task #${job.id}`, "Existing works and comments will be retained. After saving, click \"Resume\" to apply the new configuration; the system will automatically deduplicate.", {
      okText: "Save configuration", wide: true, icon: "i-library",
      submit: value => {
        const keywords = parseCollectionKeywords(value.keywords);
        if (!keywords.length) uiEditorError("Enter at least one keyword", "ecol-keywords");
        if (keywords.length > 20) uiEditorError("Up to 20 keywords per task", "ecol-keywords");
        if (collectionRequiresAccount(job.platform) && !value.account_id) uiEditorError(`Please select an available ${platformName}Account`, "ecol-account");
        if (value.max_contents_per_keyword < 1 || value.max_contents_per_keyword > 100) uiEditorError("Max posts per keyword must be 1–100", "ecol-content-limit");
        if (value.max_pages_per_keyword < 1 || value.max_pages_per_keyword > 40) uiEditorError("Scrape depth per keyword must be 1–40 pages", "ecol-page-limit");
        if (value.stagnant_pages < 1 || value.stagnant_pages > 8) uiEditorError("The consecutive no-new-item stop threshold must be 1–8 pages", "ecol-stagnant-pages");
        if (value.min_likes < 0 || value.min_comments < 0) uiEditorError("Like and comment thresholds must be non-negative integers", "ecol-min-likes");
        if (value.max_comments_per_content < 0 || value.max_comments_per_content > 200) uiEditorError("Max comments per post must be 0–200", "ecol-comment-limit");
        return api(`/api/collections/${job.id}`, {
          method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...value, platform: job.platform, keywords }),
        });
      },
    });
  });
  if (value === null) return;
  toast("Task configuration saved. Click“Resume”Take effect after", "ok"); refreshCollections();
}
function updateCollectionResultStats(job) {
  if (!job) return;
  $("col-stat-content").textContent = fmtNum(job.content_count);
  $("col-stat-comments").textContent = fmtNum(job.comment_count);
  $("col-stat-errors").textContent = fmtNum(job.error_count);
  const errorBox = $("collection-results-error");
  const errorText = collectionLastError(job);
  errorBox.style.display = errorText ? "" : "none";
  errorBox.textContent = errorText ? `Recent error: ${errorText}` : "";
  $("collection-results-title").childNodes[0].nodeValue = `Task #${job.id} Collection Results `;
  $("collection-results-sub").textContent = `${job.source_type === "keyword" ? (job.keywords || []).join("、") : (job.source_name || "Favorite source")} · ${collectionStatus(job.status).label}`;
}
async function openCollectionResults(jobId) {
  const btn = evtBtn();
  const nextJobId = Number(jobId);
  const sameRenderedJob = COLLECTION_RENDERED_JOB_ID === nextJobId;
  if (!sameRenderedJob) {
    if ($("col-result-search")) $("col-result-search").value = "";
    if ($("col-result-status")) { $("col-result-status").value = ""; $("col-result-status")._csSync?.(); }
    COLLECTION_PAGE_ITEMS = [];
  }
  COLLECTION_JOB_ID = nextJobId; COLLECTION_PAGE = 1;
  window.dispatchEvent(new Event("creatorhub:agent-context"));
  const job = COLLECTION_JOBS.find(j => j.id === COLLECTION_JOB_ID);
  if (job) updateCollectionResultStats(job);
  $("collection-results-card").style.display = "";
  globalThis.CreatorHubWorkbench?.collectionDetail?.(true);
  const targetSig = collectionJobResultSig(job, 1);
  const hasCachedDom = sameRenderedJob && targetSig && targetSig === COLLECTION_RENDERED_SIG
    && Boolean($("collection-content-list")?.querySelector(".collection-result-item"));
  if (hasCachedDom) {
    const reducedMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    $("collection-results-card").scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "start" });
    return;
  }
  await withBusy(btn, "Loading", async () => {
    await loadCollectionContents(1, sameRenderedJob);
    const reducedMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    $("collection-results-card").scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "start" });
  });
}
function closeCollectionResults() {
  COLLECTION_JOB_ID = 0; COLLECTION_PAGE = 1; COLLECTION_PAGE_ITEMS = [];
  if ($("col-result-search")) $("col-result-search").value = "";
  if ($("col-result-status")) { $("col-result-status").value = ""; $("col-result-status")._csSync?.(); }
  window.dispatchEvent(new Event("creatorhub:agent-context"));
  if ($("collection-results-card")) $("collection-results-card").style.display = "none";
  globalThis.CreatorHubWorkbench?.collectionDetail?.(false);
}
function collectionResultSkeleton(count = 4) {
  return Array.from({ length: count }, () => `<div class="collection-result-skeleton" aria-hidden="true">
    <span class="sk" style="height:120px"></span><span class="sk" style="width:72%;margin-top:14px"></span>
    <span class="sk" style="width:92%;margin-top:10px"></span><span class="sk" style="height:42px;margin-top:18px"></span>
  </div>`).join("");
}
function collectionEmpty(title, detail = "") {
  return `<div class="empty collection-result-empty"><div class="empty-ic">${ic("i-film")}</div>
    <div class="empty-t">${esc(title)}</div>${detail ? `<div class="empty-sub">${esc(detail)}</div>` : ""}</div>`;
}
function collectionFileDisplay(item) {
  const path = String(item.local_path || "").trim();
  const pathMeta = contentPathMeta(item);
  const count = Number(item.media_count || 0);
  const name = count > 1 ? `${count}  media files` : (pathMeta ? pathMeta.name + (pathMeta.ext ? `.${pathMeta.ext}` : "") : "Local media");
  const bits = [item.file_size ? fmtShareSize(item.file_size) : "", pathMeta && pathMeta.dir ? pathMeta.dir : ""].filter(Boolean);
  return { path, name, meta: bits.join(" · ") || "Local file available" };
}
function collectionResultCard(item) {
  const title = item.desc || item.aweme_id || "Untitled post";
  const isGallery = item.media_type === "images";
  const isTextOnly = (item.platform === "twitter" || item.platform === "facebook") && !item.media_count && !item.cover_url && item.media_type !== "video";
  const typeLabel = isTextOnly ? "Plain text" : (isGallery ? `Gallery${item.media_count > 1 ? ` · ${item.media_count} images` : ""}` : "Video");
  const canPreview = Boolean(item.preview_available);
  const file = collectionFileDisplay(item);
  const fileExists = Boolean(item.local_exists);
  const downloadClass = fileExists ? "done" : (!isTextOnly && item.download_status === "failed") ? "failed" : "skipped";
  const downloadLabel = fileExists ? "Downloaded" : isTextOnly ? "Text-only post" : item.download_status === "failed" ? "Download failed" : item.download_status === "done" ? "File missing" : "Not downloaded";
  const byline = [item.author_name || "Unknown author", item.create_time ? fmtTime(item.create_time) : "", item.aweme_id || ""].filter(Boolean);
  const authorId = String(item.author_id || "").trim();
  const authorRow = authorId
    ? `<div class="collection-author-row"><button type="button" class="collection-author-chip" data-author-id="${esc(authorId)}" onclick="copyCollectionAuthorId(this)" title="Click to copy Creator ID: ${esc(authorId)}" aria-label="Copy creator ID: ${esc(authorId)}"><span>Creator ID: ${esc(authorId)}</span>${ic("i-copy")}</button></div>`
    : "";
  const cover = item.cover_url
    ? `<img src="${esc(safeMediaUrl(item.cover_url))}" alt="${esc(title.slice(0, 60))}Cover" loading="lazy" referrerpolicy="no-referrer">`
    : `<span class="collection-cover-empty">${ic(isGallery ? "i-image" : "i-film")}</span>`;
  const filePanel = fileExists ? `<div class="collection-file-panel" title="${esc(file.path)}">
    <div class="collection-file-main">${ic("i-folder")}<div class="collection-file-info">
      <div class="collection-file-name">${esc(file.name)}</div><div class="collection-file-meta">${esc(file.meta)}</div>
    </div></div>
    <div class="collection-file-actions">
      <button type="button" class="ghost collection-icon-action" onclick="openCollectionFile(${item.job_id},${item.id},this)" data-tip="Open with default local app" aria-label="Open with default local app">${ic("i-external")}</button>
      <button type="button" class="ghost collection-icon-action" onclick="revealCollectionFile(${item.job_id},${item.id},this)" data-tip="Show in folder" aria-label="Show in folder">${ic("i-folder")}</button>
      <button type="button" class="ghost collection-icon-action" data-path="${esc(file.path)}" onclick="copyCollectionPath(this)" data-tip="Copy local path" aria-label="Copy local path">${ic("i-copy")}</button>
    </div>
  </div>` : `<div class="collection-download-note${(!isTextOnly && item.download_status === "failed") ? " failed" : ""}">${isTextOnly ? "Plain-text tweet (no image/video attachments); body and comments fully collected" : (item.error ? esc(item.error) : "Local file not ready yet; you can preview platform media or open the original post")}</div>`;
  return `<article class="collection-result-item">
    <button type="button" class="collection-result-cover" onclick="openCollectionPreview(${item.job_id},${item.id})" aria-label="Preview: ${esc(title.slice(0, 80))}"${canPreview ? "" : " disabled"}>
      ${cover}<span class="collection-cover-type">${esc(typeLabel)}</span>
      <span class="collection-cover-preview">${ic("i-play")}${canPreview ? "In-App Preview" : "No preview yet"}</span>
    </button>
    <div class="collection-result-body">
      <div class="collection-result-tags"><span class="meta-chip group">#${esc(item.keyword)}</span><span class="pill ${downloadClass}" title="${esc(item.error || "")}">${downloadLabel}</span></div>
      <a class="collection-result-title" href="${esc(item.url)}" target="_blank" rel="noopener noreferrer" title="${esc(title)}">${esc(title)}</a>
      <div class="collection-result-byline">${byline.map((part, index) => `<span${index === byline.length - 1 ? ' class="collection-result-id"' : ""}>${esc(part)}</span>`).join("<span>·</span>")}</div>
      ${authorRow}
      <div class="collection-result-metrics" aria-label="Post Data">
        <div class="collection-result-metric"><b>${ic("i-heart")}${fmtNum(item.like_count)}</b><span>Like</span></div>
        <div class="collection-result-metric"><b>${ic("i-msg")}${fmtNum(item.comment_count)}</b><span>Platform Comments</span></div>
        <div class="collection-result-metric"><b>${ic("i-inbox")}${fmtNum(item.collected_comment_count)}</b><span>Comments collected</span></div>
      </div>
      ${filePanel}
      <div class="collection-result-actions">
        <button type="button" class="sm collection-preview-primary" onclick="openCollectionPreview(${item.job_id},${item.id})"${canPreview ? "" : " disabled"}>${ic("i-eye")}Preview</button>
        ${(fileExists || isTextOnly) ? `<button type="button" class="ghost sm" onclick="openMediaInHubForTranscript('collection',${item.id})">${ic("i-captions")}Extract copy</button>` : ""}
        ${fileExists ? `<button type="button" class="ghost sm" onclick="openCollectionFile(${item.job_id},${item.id},this)">${ic("i-external")}Open file</button>` : (!isTextOnly ? `<button type="button" class="ghost sm" onclick="downloadCollectionContent(${item.job_id},${item.id},this)">${ic("i-download")}${item.download_status === "failed" ? "Retry Download" : "Download media"}</button>` : "")}
        <button type="button" class="ghost sm" onclick="showCollectionComments(${item.id})"${item.collected_comment_count ? "" : " disabled"}>${ic("i-msg")}Comment ${item.collected_comment_count}</button>
        <a class="collection-source-link" href="${esc(item.url)}" target="_blank" rel="noopener noreferrer">${ic("i-external")}Original post</a>
      </div>
    </div>
  </article>`;
}
function openCollectionPreview(jobId, contentId, startIdx = 0) {
  return _pvOpen(() => api(`/api/collections/${jobId}/contents/${contentId}/media`), startIdx);
}
async function collectionLocalAction(jobId, contentId, action, button) {
  const old = button && button.innerHTML;
  if (button) { button.disabled = true; button.innerHTML = `<span class="spin"></span>`; }
  try {
    await api(`/api/collections/${jobId}/contents/${contentId}/${action}`, {
      method: "POST", headers: { "X-CreatorHub-Local-Action": action },
    });
    toast(action === "open" ? "Opened the file with the system default program" : "Shown in folder", "ok", 1800);
  } catch (e) {
    toast((action === "open" ? "Failed to open file:" : "Failed to open folder:") + e.message, "err");
  } finally {
    if (button && button.isConnected) { button.disabled = false; button.innerHTML = old; }
  }
}
function openCollectionFile(jobId, contentId, button) { return collectionLocalAction(jobId, contentId, "open", button); }
function revealCollectionFile(jobId, contentId, button) { return collectionLocalAction(jobId, contentId, "reveal", button); }
function copyCollectionAuthorId(button) {
  return copyTextValue(
    button?.dataset?.authorId || "",
    "Creator ID copied; can be used for profile video monitoring",
    "Copy failed, please copy the creator ID manually",
  );
}
function copyCollectionPath(button) {
  return copyTextValue(
    button?.dataset?.path || "",
    "Local path copied",
    "Copy failed, please copy the path manually",
  );
}
let COLLECTION_PAGE_ITEMS = [];
let COLLECTION_RESULT_FILTER_TIMER = null;
function scheduleCollectionContentFilter() {
  clearTimeout(COLLECTION_RESULT_FILTER_TIMER);
  COLLECTION_RESULT_FILTER_TIMER = setTimeout(() => loadCollectionContents(1), 220);
}
async function downloadCollectionContent(jobId, contentId, button) {
  await withBusy(button, "Downloading", async () => {
    try {
      const r = await api(`/api/collections/${jobId}/contents/${contentId}/download`, { method: "POST" });
      if (!r || !r.ok) throw new Error((r && r.error) || "Download incomplete");
      toast("Media download complete", "ok");
      COLLECTION_RENDERED_SIG = "";
      await loadCollectionContents(COLLECTION_PAGE, true);
    } catch (e) {
      toast("Download failed:" + e.message, "err", 7000);
    }
  });
}
async function batchDownloadCurrentCollectionPage(button) {
  if (!COLLECTION_JOB_ID) return;
  const targets = COLLECTION_PAGE_ITEMS.filter(item => {
    const isTextOnly = (item.platform === "twitter" || item.platform === "facebook") && !item.media_count && !item.cover_url && item.media_type !== "video";
    return !item.local_exists && !isTextOnly && item.download_status !== "downloading";
  });
  if (!targets.length) {
    toast("No media works pending download on this page", "info");
    return;
  }
  await withBusy(button, "Submitting", async () => {
    try {
      const r = await api(`/api/collections/${COLLECTION_JOB_ID}/contents/batch-download`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: targets.map(item => item.id) }),
      });
      const queued = Number(r.queued || 0);
      if (queued > 0) {
        toast(`Moved ${queued}  collected items added to the background download queue. Check progress in "Activity Center" at the top right`, "ok", 5500);
      } else {
        toast("Selected scraped posts are already in the download queue or completed", "info");
      }
      COLLECTION_RENDERED_SIG = "";
      await loadCollectionContents(COLLECTION_PAGE, true);
    } catch (e) {
      toast("Batch download failed:" + e.message, "err");
    }
  });
}
async function loadCollectionContents(page = COLLECTION_PAGE, quiet = false) {
  if (!COLLECTION_JOB_ID) return;
  const targetJobId = COLLECTION_JOB_ID;
  COLLECTION_PAGE = Math.max(1, Number(page) || 1);
  const q = ($("col-result-search")?.value || "").trim();
  const dlStatus = ($("col-result-status")?.value || "").trim();
  const isCurrent = beginViewRequest("collection-contents", () => `${COLLECTION_JOB_ID}:${COLLECTION_PAGE}:${q}:${dlStatus}`);
  const body = $("collection-content-list");
  if (!quiet) setHtmlIfChanged(body, collectionResultSkeleton(4));
  try {
    const params = new URLSearchParams({ page: String(COLLECTION_PAGE), page_size: "20" });
    if (q) params.set("q", q);
    if (dlStatus) params.set("download_status", dlStatus);
    const result = await api(`/api/collections/${targetJobId}/contents?${params.toString()}`);
    if (!isCurrent()) return;
    COLLECTION_PAGE = result.page;
    COLLECTION_PAGE_ITEMS = Array.isArray(result.items) ? result.items : [];
    const pendingCount = COLLECTION_PAGE_ITEMS.filter(item => {
      const isTextOnly = (item.platform === "twitter" || item.platform === "facebook") && !item.media_count && !item.cover_url && item.media_type !== "video";
      return !item.local_exists && !isTextOnly && item.download_status !== "downloading";
    }).length;
    const batchBtn = $("col-result-batch-dl");
    if (batchBtn) {
      batchBtn.disabled = pendingCount === 0;
      batchBtn.innerHTML = `${ic("i-download")}Batch download undownloaded items on this page${pendingCount ? ` (${pendingCount})` : ""}`;
    }
    const html = COLLECTION_PAGE_ITEMS.map(collectionResultCard).join("") || collectionEmpty(q || dlStatus ? "No collected posts match the filter criteria" : "No content results yet for this task", q || dlStatus ? "Adjust keyword or download status filters and try again" : "You can refresh later while collecting; failed tasks show errors and can be resumed");
    setHtmlIfChanged(body, html);
    const job = COLLECTION_JOBS.find(j => j.id === targetJobId);
    COLLECTION_RENDERED_JOB_ID = targetJobId;
    COLLECTION_RENDERED_SIG = collectionJobResultSig(job, COLLECTION_PAGE);
    $("collection-result-count").textContent = `Total ${fmtNum(result.total)}  works`;
    const pager = $("collection-pager");
    setHtmlIfChanged(pager, `<button class="ghost sm" onclick="loadCollectionContents(${result.page - 1})"${result.page <= 1 ? " disabled" : ""}>${ic("i-prev")}Previous page</button><span class="mut">No. ${result.page} / ${result.pages} Page · of ${fmtNum(result.total)} items</span><button class="ghost sm" onclick="loadCollectionContents(${result.page + 1})"${result.page >= result.pages ? " disabled" : ""}>Next page ${ic("i-next")}</button>`);
    pager.hidden = result.pages <= 1;
  } catch (e) {
    if (!isCurrent()) return;
    COLLECTION_RENDERED_SIG = "";
    setHtmlIfChanged(body, collectionEmpty("Failed to load results", e.message));
    $("collection-result-count").textContent = "";
  }
}
function collectionCommentParams({ exportMode = false } = {}) {
  const params = new URLSearchParams();
  const scope = $("collection-comments-scope");
  const contentId = scope ? String(scope.value || "") : String(COLLECTION_COMMENT_CONTENT_ID || "");
  const q = $("collection-comments-q")?.value.trim() || "";
  const region = $("collection-comments-region")?.value.trim() || "";
  const secUid = $("collection-comments-secuid")?.value.trim() || "";
  const dedupe = Boolean($("collection-comments-dedupe")?.checked);
  if (contentId) params.set("content_id", contentId);
  if (q) params.set("q", q);
  if (region) params.set("ip_label", region);
  if (secUid) params.set("user_sec_uid", secUid);
  if (dedupe) params.set("dedupe_users", "true");
  if (!exportMode) {
    params.set("paginate", "true");
    params.set("page", String(COLLECTION_COMMENT_PAGE));
    params.set("page_size", "40");
  }
  return params;
}
function collectionCommentMarkup(comment) {
  const source = [comment.source_keyword ? `#${comment.source_keyword}` : "", comment.source_desc || ""]
    .filter(Boolean).join(" · ");
  return `<article class="collection-comment"><div class="collection-comment-head"><div><b>${esc(comment.user_nickname || "Anonymous user")}</b>${comment.ip_label ? ` · ${esc(comment.ip_label)}` : ""}${comment.user_sec_uid ? `<div class="comment-user-sec" title="${esc(comment.user_sec_uid)}">sec_uid: ${esc(comment.user_sec_uid)}</div>` : ""}${source ? `<div class="collection-comment-source">${esc(source)}</div>` : ""}</div><span>${fmtTime(comment.create_time)} · ${fmtNum(comment.like_count)} Likes ${comment.reply_to ? " · Reply" : ""}</span></div><p>${esc(comment.text || "(Empty comment)")}</p></article>`;
}
async function loadCollectionComments(page = COLLECTION_COMMENT_PAGE) {
  const modal = $("collection-comments-modal");
  const list = $("collection-comments-list");
  if (!modal || !list || !COLLECTION_JOB_ID) return;
  COLLECTION_COMMENT_PAGE = Math.max(1, Number(page) || 1);
  const request = ++COLLECTION_COMMENT_REQUEST;
  list.innerHTML = `<div class="empty"><div class="empty-t">Loading…</div></div>`;
  try {
    const result = await api(`/api/collections/${COLLECTION_JOB_ID}/comments?${collectionCommentParams().toString()}`);
    if (request !== COLLECTION_COMMENT_REQUEST || modal.style.display === "none") return;
    const payload = Array.isArray(result)
      ? { items: result, total: result.length, page: 1, pages: 1, has_prev: false, has_next: false }
      : result;
    COLLECTION_COMMENT_PAGE = Number(payload.page || 1);
    $("collection-comments-count").textContent = `Total ${fmtNum(payload.total || 0)} matching comments`;
    list.innerHTML = (payload.items || []).map(collectionCommentMarkup).join("") || `<div class="empty"><div class="empty-t">No comments match the criteria</div><div class="empty-sub">Adjust filters and try again</div></div>`;
    const pager = $("collection-comments-pager");
    if (pager) {
      pager.hidden = Number(payload.pages || 1) <= 1;
      pager.innerHTML = `<button type="button" class="ghost sm" onclick="loadCollectionComments(${Math.max(1, Number(payload.page || 1) - 1)})"${payload.has_prev ? "" : " disabled"}>${ic("i-prev")}Previous page</button><span class="mut">No. ${payload.page || 1} / ${payload.pages || 1} Page</span><button type="button" class="ghost sm" onclick="loadCollectionComments(${Number(payload.page || 1) + 1})"${payload.has_next ? "" : " disabled"}>Next page ${ic("i-next")}</button>`;
    }
  } catch (e) {
    if (request !== COLLECTION_COMMENT_REQUEST) return;
    list.innerHTML = `<div class="empty"><div class="empty-t">Failed to load</div><div class="empty-sub">${esc(e.message)}</div></div>`;
  }
}
function scheduleCollectionCommentFilter() {
  const scope = $("collection-comments-scope");
  COLLECTION_COMMENT_CONTENT_ID = Number(scope?.value || 0);
  COLLECTION_COMMENT_PAGE = 1;
  clearTimeout(COLLECTION_COMMENT_TIMER);
  COLLECTION_COMMENT_TIMER = setTimeout(() => loadCollectionComments(1), 220);
}
function resetCollectionCommentFilters({ reload = true } = {}) {
  ["collection-comments-q", "collection-comments-region", "collection-comments-secuid"].forEach(id => { const el = $(id); if (el) el.value = ""; });
  const dedupe = $("collection-comments-dedupe");
  if (dedupe) dedupe.checked = false;
  const scope = $("collection-comments-scope");
  if (scope) scope.value = String(COLLECTION_COMMENT_CONTENT_ID || "");
  COLLECTION_COMMENT_PAGE = 1;
  if (reload) loadCollectionComments(1);
}
async function showCollectionComments(contentId) {
  const modal = $("collection-comments-modal");
  const scope = $("collection-comments-scope");
  COLLECTION_COMMENT_CONTENT_ID = Number(contentId) || 0;
  if (scope) {
    scope.innerHTML = `<option value="">All posts</option><option value="${COLLECTION_COMMENT_CONTENT_ID}">Current post #${COLLECTION_COMMENT_CONTENT_ID}</option>`;
    scope.value = String(COLLECTION_COMMENT_CONTENT_ID || "");
  }
  resetCollectionCommentFilters({ reload: false });
  modal.style.display = "flex"; modalOpened(modal);
  setTimeout(() => modal.querySelector(".pv-close")?.focus(), 0);
  await loadCollectionComments(1);
}
async function exportFilteredCollectionComments(button) {
  if (!COLLECTION_JOB_ID) return;
  await withBusy(button, "Exporting", async () => {
    try {
      const params = collectionCommentParams({ exportMode: true });
      await _downloadExcelReport(`/api/collections/${COLLECTION_JOB_ID}/export.xlsx?${params.toString()}`, `keyword-collection-${COLLECTION_JOB_ID}-filtered.xlsx`);
      toast("Current filtered results exported", "ok");
    } catch (e) { toast("Export failed:" + e.message, "err"); }
  });
}
function hideCollectionComments() {
  const modal = $("collection-comments-modal");
  ++COLLECTION_COMMENT_REQUEST;
  clearTimeout(COLLECTION_COMMENT_TIMER);
  modal.style.display = "none"; modalClosed(modal);
}
async function cancelCollection(jobId) {
  const btn = evtBtn();
  if (!await uiConfirm({ title: "Cancel collection task", message: "The task will stop safely after the current request completes; saved results will be preserved.", okText: "Cancel task", danger: true })) return;
  await withBusy(btn, "Canceling", async () => {
    try { await api(`/api/collections/${jobId}/cancel`, { method: "POST" }); toast("Task stop requested", "ok"); await refreshCollections(); }
    catch (e) { toast("Cancel failed:" + e.message, "err"); }
  });
}
async function retryCollection(jobId) {
  const btn = evtBtn();
  await withBusy(btn, "Submitting", async () => {
    try { await api(`/api/collections/${jobId}/retry`, { method: "POST" }); toast("Task re-queued; existing results will be deduplicated automatically", "ok"); await refreshCollections(); }
    catch (e) { toast("Resume failed:" + e.message, "err"); }
  });
}
async function deleteCollection(jobId) {
  const btn = evtBtn();
  if (!await uiConfirm({ title: "Delete collection task", message: "This will delete the task along with its works and comment records; locally downloaded files will not be deleted.", okText: "Delete", danger: true })) return;
  await withBusy(btn, "Deleting…", async () => {
    try { await api(`/api/collections/${jobId}`, { method: "DELETE" }); selCollection.delete(Number(jobId)); if (COLLECTION_RENDERED_JOB_ID === Number(jobId)) { COLLECTION_RENDERED_JOB_ID = 0; COLLECTION_RENDERED_SIG = ""; } if (COLLECTION_JOB_ID === jobId) closeCollectionResults(); toast("Task record deleted; local files retained", "ok"); await refreshCollections(); }
    catch (e) { toast("Failed to delete:" + e.message, "err"); }
  });
}
async function exportCollection(jobId, explicitBtn = null) {
  const btn = explicitBtn || evtBtn();
  await withBusy(btn, "Exporting", async () => {
    try {
      await _downloadExcelReport(
        `/api/collections/${jobId}/export.xlsx`,
        `keyword-collection-${jobId}.xlsx`,
      );
      toast("Collection report exported", "ok");
    } catch (e) {
      toast("Export failed:" + e.message, "err");
    }
  });
}
