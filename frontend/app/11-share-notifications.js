// 11-share-notifications.js — Universal watermark-free share-link download, download history management, notification channels, and Webhooks.
// ─── Universal share link download ───
let SHARE_LINKS = [], SHARE_LINK_INDEX = 0, SHARE_SOURCE = "", SHARE_ACCOUNTS = [];
let SHARE_HISTORY = [], SHARE_HISTORY_PAGE = 1, SHARE_HISTORY_PAGE_SIZE = 10, SHARE_HISTORY_TOTAL = 0;
const selShareHistory = new Set();

async function loadShareAccounts() {
  const sel = $("sd-account");
  if (!sel) return;
  try {
    SHARE_ACCOUNTS = await api("/api/accounts");
    filterShareAccounts();
  } catch (e) {}
}

function setShareLinkIndex(index) {
  SHARE_LINK_INDEX = Number(index) || 0;
  filterShareAccounts();
}

function shareAccountPlatform() {
  const platform = (SHARE_LINKS[SHARE_LINK_INDEX] || {}).platform || "";
  // A small mapping between link-recognition names and account-table platform names.
  return platform === "wechat" ? "shipinhao" : platform;
}

function filterShareAccounts() {
  const sel = $("sd-account");
  if (!sel) return;
  const old = sel.value;
  const platform = shareAccountPlatform();
  const hasDetectedLink = !!SHARE_LINKS.length;
  const knownAccountPlatform = ["douyin", "xhs", "rednote", "kuaishou", "shipinhao", "tiktok", "bilibili", "instagram", "twitter", "facebook", "youtube"].includes(platform);
  const rows = knownAccountPlatform
    ? SHARE_ACCOUNTS.filter(a => a.platform === platform)
    : [];
  const platformLabel = PF_NAME[platform] || platform || "";
  const emptyLabel = !hasDetectedLink
    ? "Detect the link first, then select the account for that platform"
    : knownAccountPlatform
      ? `Don't use ${platformLabel}Account login state`
      : "No reusable account is needed for this link, or none is available yet";
  sel.innerHTML =
    `<option value="">${esc(emptyLabel)}</option>` +
    rows.map(a =>
      `<option value="${a.id}">${esc(PF_NAME[a.platform] || a.platform || "Account")} · ${esc(a.nickname || ("Account " + a.id))}${a.status === "invalid" ? "(Login session may have expired)" : ""}</option>`
    ).join("");

  if (rows.some(a => String(a.id) === old)) {
    sel.value = old;
  } else {
    // When a specific platform is identified and only one account is available, auto-select it; no manual pick needed for image-text download.
    const active = rows.filter(a => a.status !== "invalid");
    if (knownAccountPlatform && active.length === 1) sel.value = String(active[0].id);
  }
  csSyncAll();
}

function renderShareLinks(links) {
  const box = $("sd-links");
  SHARE_LINKS = links || [];
  SHARE_LINK_INDEX = Math.min(SHARE_LINK_INDEX, Math.max(0, SHARE_LINKS.length - 1));
  filterShareAccounts();
  if (!SHARE_LINKS.length) {
    box.style.display = "block";
    box.innerHTML = `<b>No link detected.</b> Please check that the full share content was pasted.`;
    return;
  }
  const labels = SHARE_LINKS.map((link, i) => `
    <label style="display:flex;align-items:flex-start;gap:8px;margin-top:8px;cursor:pointer">
      <input type="radio" name="sd-link" value="${i}" ${i === SHARE_LINK_INDEX ? "checked" : ""}
        onchange="setShareLinkIndex(this.value)" style="width:auto;margin-top:3px">
      <span><b>${esc(link.platform === "generic" ? "General Sites" : (PF_NAME[link.platform] || link.platform))}</b>
      · ${esc(link.host)}<br><code style="word-break:break-all">${esc(link.url)}</code></span>
    </label>`).join("");
  box.style.display = "block";
  box.innerHTML = `<b>Identified ${SHARE_LINKS.length} candidate links</b>${labels}`;
}

let _SD_PASTE_TIMER = null;
function handleShareTextPaste() {
  clearTimeout(_SD_PASTE_TIMER);
  _SD_PASTE_TIMER = setTimeout(() => {
    const val = ($("sd-text")?.value || "").trim();
    if (val && /https?:\/\/|[a-z0-9-]+\.(com|cn|tv|be|co|watch|me)\//i.test(val)) {
      parseShareLinks(null, { quiet: true });
    }
  }, 60);
}

async function parseShareLinks(button = null, options = {}) {
  const quiet = !!options.quiet;
  const text = $("sd-text").value.trim();
  if (!text) { if (!quiet) toast("Please paste the share link or the full share text", "err"); return null; }
  const btn = button || (quiet ? null : evtBtn());
  $("sd-msg").textContent = "Cleaning up copy and detecting links…";
  const work = async () => {
    try {
      const result = await api("/api/share-download/links", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ share_text: text }),
      });
      SHARE_SOURCE = text;
      renderShareLinks(result.links);
      $("sd-msg").textContent = result.count ? `Auto-recognized ${result.count}  links ✓` : "No link detected";
      if (!result.count && !quiet) toast("No http(s) links detected", "err");
      return result;
    } catch (e) {
      $("sd-msg").textContent = "Detection failed:" + e.message;
      if (!quiet) toast("Detection failed:" + e.message, "err");
      return null;
    }
  };
  return btn ? await withBusy(btn, "Detecting", work) : await work();
}

function shareRequestBody(download) {
  const text = $("sd-text").value.trim();
  const maxSize = Number($("sd-max-size").value || 0);
  const accountId = Number($("sd-account").value || 0);
  return {
    share_text: text,
    download,
    all_links: $("sd-all-links").checked,
    link_index: SHARE_LINK_INDEX,
    quality: $("sd-quality").value,
    output_dir: $("sd-dir").value.trim() || null,
    save_metadata: $("sd-metadata").checked,
    save_thumbnail: $("sd-thumbnail").checked,
    save_subtitles: $("sd-subtitles").checked,
    max_filesize_mb: Number.isFinite(maxSize) && maxSize > 0 ? Math.floor(maxSize) : 0,
    account_id: accountId || null,
  };
}

function fmtShareSize(bytes) {
  let n = Number(bytes || 0);
  if (n < 1024) return n + " B";
  const units = ["KB", "MB", "GB", "TB"];
  let i = -1;
  do { n /= 1024; i++; } while (n >= 1024 && i < units.length - 1);
  return n.toFixed(n >= 10 ? 1 : 2) + " " + units[i];
}

function copySharePath(button) {
  const value = button.dataset.path || "";
  navigator.clipboard.writeText(value).then(
    () => toast("Local path copied", "ok"),
    () => toast("Copy failed, please copy the path manually", "err")
  );
}

function fmtShareHistoryTime(value) {
  if (!value) return "—";
  let text = String(value);
  if (!/[zZ]$|[+-]\d\d:\d\d$/.test(text)) text += "Z";
  const date = new Date(text);
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString();
}

function shareHistoryMetadata(row) {
  return row && row.metadata && typeof row.metadata === "object" ? row.metadata : {};
}
function shareHistoryNumber(row, key) {
  const raw = row && row[key] != null ? row[key] : shareHistoryMetadata(row)[key];
  const value = Number(raw || 0);
  return Number.isFinite(value) ? value : 0;
}
function shareHistoryTitle(row) {
  const metadata = shareHistoryMetadata(row);
  return String((row && (row.desc || row.title)) || metadata.title || metadata.description ||
    ((row && row.status) === "failed" ? "Download failed" : "Untitled post"));
}
function shareHistoryType(row) {
  const value = String((row && (row.media_type || row.type)) || shareHistoryMetadata(row).media_type || "").toLowerCase();
  if (value === "images" || value === "image" || value === "Image-text") return "images";
  if (value === "video" || value === "Video") return "video";
  const path = shareHistoryFirstPath(row).toLowerCase();
  if (/\.(?:mp4|mov|webm|mkv|m4v|flv|avi)(?:$|[?#])/.test(path) || shareHistoryNumber(row, "duration") > 0) return "video";
  if (/\.(?:jpe?g|png|webp|gif|avif|heic)(?:$|[?#])/.test(path)) return "images";
  return value;
}
function shareHistoryCreateTime(row) {
  const direct = Number(row && row.create_time || 0);
  if (Number.isFinite(direct) && direct > 0) return direct;
  const metadata = shareHistoryMetadata(row);
  const timestamp = Number(metadata.timestamp || 0);
  if (Number.isFinite(timestamp) && timestamp > 0) return timestamp;
  const uploadDate = String(metadata.upload_date || "");
  if (/^\d{8}$/.test(uploadDate)) {
    const date = new Date(`${uploadDate.slice(0, 4)}-${uploadDate.slice(4, 6)}-${uploadDate.slice(6, 8)}T00:00:00`);
    if (!Number.isNaN(date.getTime())) return Math.floor(date.getTime() / 1000);
  }
  return 0;
}
function shareHistoryQuality(row) {
  const metadata = shareHistoryMetadata(row);
  const raw = String((row && row.quality) || metadata.format || metadata.format_id || "").replace(/\s+/g, " ").trim();
  if (!raw) return "";
  const width = Number(row && row.width || metadata.width || 0);
  const height = Number(row && row.height || metadata.height || 0);
  if (Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0) return `${width}×${height}`;
  const level = raw.match(/(?:^|[_\s-])(\d{3,4})p(?:$|[_\s-])/i);
  if (level) return `${level[1]}P`;
  return raw.length > 14 ? `${raw.slice(0, 13)}…` : raw;
}
function shareHistoryPlatform(row) {
  return String((row && row.platform) || shareHistoryMetadata(row).platform || "generic");
}
function normalizeShareHistoryPlatform(platform) {
  const p = String(platform || "").trim().toLowerCase();
  if (p === "wechat" || p === "channels") return "shipinhao";
  if (p === "x") return "twitter";
  return p || "generic";
}
function shareHistoryScopedRows() {
  if (GLOBAL_MODE) return SHARE_HISTORY;
  return SHARE_HISTORY.filter(row => normalizeShareHistoryPlatform(shareHistoryPlatform(row)) === PLATFORM);
}
function syncShareHistoryPlatformControl(notify = true) {
  const select = $("sd-history-platform");
  if (!select) return;
  const host = select.closest(".cs") || select;
  host.classList.toggle("hidden", !GLOBAL_MODE);
  if (!GLOBAL_MODE && select.value) {
    select.value = "";
    if (select._csSync) select._csSync();
    if (notify) select.dispatchEvent(new Event("change", { bubbles: true }));
  }
}
function shareHistoryFiles(row) {
  return Array.isArray(row && row.files) ? row.files.filter(file => file && typeof file === "object") : [];
}
function shareHistoryMediaFiles(row) {
  return shareHistoryFiles(row).filter(file => file.role === "media");
}
function shareHistoryFirstPath(row) {
  const files = shareHistoryMediaFiles(row);
  const first = files[0] || shareHistoryFiles(row)[0] || {};
  return String(first.path || first.relative_path || "");
}
function shareHistoryPathCell(row) {
  const path = shareHistoryFirstPath(row);
  if (!path) return "";
  const p = contentPathMeta({ local_path: path, aweme_id: row.item_id });
  const files = shareHistoryFiles(row);
  const totalSize = files.reduce((sum, file) => sum + Number(file.size || 0), 0);
  const fileHint = files.length > 1
    ? `${files.length}  files${totalSize ? ` · ${fmtShareSize(totalSize)}` : ""}`
    : (totalSize ? fmtShareSize(totalSize) : "");
  const dirLabel = [p ? (p.dir || "Current directory") : "Current directory", fileHint].filter(Boolean).join(" · ");
  return `<div class="local-path" title="${esc(path)}">
    <div class="local-path-info">
      <div class="local-path-file"><span class="local-path-name" title="${esc(path)}">${esc(p ? p.name : path)}</span>${p && p.ext ? `<span class="local-path-ext">${esc(p.ext)}</span>` : ""}</div>
      <div class="local-path-dir" title="${esc(dirLabel)}">${esc(dirLabel)}</div>
    </div>
  </div>`;
}
function populateShareHistoryFacets() {
  const select = $("sd-history-platform");
  if (!select) return;
  const old = select.value;
  const platforms = [...new Set(SHARE_HISTORY.map(shareHistoryPlatform).filter(Boolean))].sort((a, b) => a.localeCompare(b, "zh-CN"));
  const sharePf = { wechat: "Channels", channels: "Channels", youtube: "YouTube", weibo: "Weibo", twitter: "X", x: "X", facebook: "Facebook", generic: "General Sites" };
  select.innerHTML = `<option value="">All platforms</option>` + platforms.map(platform =>
    `<option value="${esc(platform)}">${esc(PF_NAME[platform] || sharePf[platform] || platform)}</option>`).join("");
  select.value = GLOBAL_MODE && platforms.includes(old) ? old : "";
  if (select._csSync) select._csSync();
  syncShareHistoryPlatformControl(false);
}
function shareHistoryFilteredRows() {
  const query = (($('sd-history-search') && $('sd-history-search').value) || "").trim().toLocaleLowerCase();
  const platform = GLOBAL_MODE ? (($('sd-history-platform') && $('sd-history-platform').value) || "") : "";
  const type = ($('sd-history-type') && $('sd-history-type').value) || "";
  const status = ($('sd-history-status') && $('sd-history-status').value) || "";
  return shareHistoryScopedRows().filter(row => {
    if (platform && shareHistoryPlatform(row) !== platform) return false;
    if (type && shareHistoryType(row) !== type) return false;
    if (status && (row.status || row.download_status) !== status) return false;
    if (!query) return true;
    const metadata = shareHistoryMetadata(row);
    return [shareHistoryTitle(row), row.author, row.item_id, row.source_url, metadata.uploader, metadata.channel]
      .filter(Boolean).join(" ").toLocaleLowerCase().includes(query);
  });
}
function shareHistoryStatus(row) {
  const value = String((row && (row.status || row.download_status)) || "failed");
  return ["done", "failed"].includes(value) ? value : "failed";
}
function shareHistoryRow(row) {
  const metadata = shareHistoryMetadata(row);
  const type = shareHistoryType(row);
  const typeName = type === "images" ? "Image-text" : type === "video" ? "Video" : (row.media_type || "Media");
  const status = shareHistoryStatus(row);
  const platform = shareHistoryPlatform(row);
  const sharePf = { wechat: "Channels", channels: "Channels", youtube: "YouTube", weibo: "Weibo", twitter: "X", x: "X", facebook: "Facebook", generic: "General Sites" };
  const platformName = PF_NAME[platform] || sharePf[platform] || platform || "General Sites";
  const cover = row.cover_url || metadata.thumbnail || "";
  const title = shareHistoryTitle(row);
  const author = row.author || metadata.uploader || metadata.channel || "";
  const itemId = row.item_id || row.aweme_id || metadata.id || "";
  const createTime = shareHistoryCreateTime(row);
  const likeCount = shareHistoryNumber(row, "like_count");
  const commentCount = shareHistoryNumber(row, "comment_count");
  const duration = shareHistoryNumber(row, "duration");
  const mediaCount = shareHistoryMediaFiles(row).length || Number(row.media_count || 0);
  const files = shareHistoryFiles(row);
  const error = row.error ? `<span class="warn-ic" data-tip="${esc(row.error)}">${ic("i-info")}</span>` : "";
  const downloadTime = row.created_at ? fmtShareHistoryTime(row.created_at) : "";
  const descriptionMeta = `<div class="share-history-meta">
    <span class="src-chip" title="${esc(platformName)}">${ic("i-link")}${esc(platformName)}</span>
    ${author ? `<span class="share-history-author" title="${esc(author)}">${esc(author)}</span>` : ""}
    ${itemId ? `<span class="share-history-id" title="ID ${esc(itemId)}">ID ${esc(itemId)}</span>` : ""}
    ${downloadTime ? `<span class="share-history-download-time" title="Downloaded at ${esc(downloadTime)}">Downloaded at ${esc(downloadTime)}</span>` : ""}
  </div>`;
  const quality = shareHistoryQuality(row);
  const hasPath = Boolean(shareHistoryFirstPath(row));
  const durBadge = duration ? `<span class="thumb-dur">${esc(fmtDur(duration))}</span>` : "";
  const specSub = [quality, mediaCount > 1 ? `${mediaCount} Media` : (duration ? fmtDur(duration) : "")].filter(Boolean).join(" · ");
  return `<tr>
    <td class="content-check-cell"><input type="checkbox" data-id="${Number(row.id)}" onchange="shareHistoryToggleOne(${Number(row.id)},this.checked)" ${selShareHistory.has(row.id) ? "checked" : ""} aria-label="Select download records"></td>
    <td class="content-cover-cell"><span class="content-cover-box" onclick="openShareHistoryPreview(${Number(row.id)})" title="Click to preview in-app">${cover ? `<img class="thumb" src="${esc(safeMediaUrl(cover))}" alt="${esc(title.slice(0, 20))}" referrerpolicy="no-referrer" loading="lazy">` : `<span class="content-cover-empty">${ic(type === "images" ? "i-image" : "i-film")}</span>`}${durBadge}</span></td>
    <td class="content-desc-cell"><div class="content-desc-text clickable" title="${esc(title)}" onclick="openShareHistoryPreview(${Number(row.id)})">${esc(title)}</div>${descriptionMeta}</td>
    <td class="content-type-cell"><span class="content-kind">${esc(typeName)}</span>${specSub ? `<span class="content-quality">${esc(specSub)}</span>` : ""}</td>
    <td class="content-record-time mut num">${contentTimeCell(createTime)}</td>
    <td class="content-metrics num"><span class="metric like">${ic("i-heart")}${fmtNum(likeCount)}</span>${commentCount ? `<span class="metric">${ic("i-msg")}${fmtNum(commentCount)}</span>` : ""}</td>
    <td class="content-status-cell"><div class="content-status-row"><span class="pill ${status}">${contentStatusLabel(status)}</span>${error}</div>${shareHistoryPathCell(row)}${row.error ? `<div class="content-error-preview" data-tip="${esc(row.error)}" title="${esc(row.error)}">${esc(row.error)}</div>` : ""}</td>
    <td class="content-action-cell acttd"><div class="content-action-buttons"><button type="button" class="ghost sm content-icon-btn" onclick="openShareHistoryPreview(${Number(row.id)})" data-tip="In-App Preview" title="In-App Preview" aria-label="Preview media">${ic("i-eye")}</button>${hasPath ? `<button type="button" class="ghost sm content-icon-btn" onclick="openMediaInHubForTranscript('share',${Number(row.id)})" data-tip="Extract copy & AI breakdown" title="Extract copy & AI breakdown" aria-label="Extract copy">${ic("i-captions")}</button><button type="button" class="ghost sm content-icon-btn local-path-action reveal" onclick="revealShareHistoryPath(${Number(row.id)},this)" data-tip="Show in folder" title="Show in folder" aria-label="Show in folder">${ic("i-folder")}</button>` : ""}<button type="button" class="ghost sm content-action-delete danger" onclick="deleteShareHistory(${Number(row.id)})" data-tip="Delete record" title="Delete record" aria-label="Delete download records">${ic("i-trash")}</button></div></td>
  </tr>`;
}
function renderShareHistoryPager(total) {
  const pager = $("sd-history-pager");
  if (!pager) return;
  const pages = Math.max(1, Math.ceil(total / SHARE_HISTORY_PAGE_SIZE));
  if ($("sd-history-page-size")) $("sd-history-page-size").value = String(SHARE_HISTORY_PAGE_SIZE);
  if ($("sd-history-page-input")) {
    $("sd-history-page-input").value = String(SHARE_HISTORY_PAGE);
    $("sd-history-page-input").max = String(pages);
  }
  $("sd-history-page-info").textContent = `No. ${SHARE_HISTORY_PAGE} / ${pages} Page · of ${fmtNum(total)} items`;
  $("sd-history-first").disabled = SHARE_HISTORY_PAGE <= 1;
  $("sd-history-prev").disabled = SHARE_HISTORY_PAGE <= 1;
  $("sd-history-next").disabled = SHARE_HISTORY_PAGE >= pages;
  $("sd-history-last").disabled = SHARE_HISTORY_PAGE >= pages;
  pager.hidden = total <= SHARE_HISTORY_PAGE_SIZE;
}
function updateShareHistorySelBar() {
  const count = selShareHistory.size;
  $("sd-history-selcount").textContent = "Selected " + count + " items";
  $("sd-history-selbar").style.display = count ? "inline-flex" : "none";
  const barWrap = $("sd-history-selbar")?.closest?.(".wb-bulk-bar");
  if (barWrap) barWrap.hidden = !count;
  const ids = [...document.querySelectorAll('#sd-history-body input[type="checkbox"]')].map(cb => +cb.dataset.id).filter(Boolean);
  const allSelected = ids.length > 0 && ids.every(id => selShareHistory.has(id));
  const selectedOnPage = ids.filter(id => selShareHistory.has(id)).length;
  const toggle = $("sd-history-selall-btn"); if (toggle) toggle.textContent = allSelected ? "Deselect all" : "Select all";
  const checkbox = $("sd-history-selall"); if (checkbox) { checkbox.checked = allSelected; checkbox.indeterminate = selectedOnPage > 0 && !allSelected; }
}
function renderShareHistoryRows(resetPage = false) {
  if (resetPage) SHARE_HISTORY_PAGE = 1;
  const body = $("sd-history-body");
  if (!body) return;
  syncShareHistoryPlatformControl(false);
  const scoped = shareHistoryScopedRows();
  const rows = shareHistoryFilteredRows();
  const pages = Math.max(1, Math.ceil(rows.length / SHARE_HISTORY_PAGE_SIZE));
  if (SHARE_HISTORY_PAGE > pages) { SHARE_HISTORY_PAGE = pages; return renderShareHistoryRows(); }
  SHARE_HISTORY_TOTAL = rows.length;
  const start = (SHARE_HISTORY_PAGE - 1) * SHARE_HISTORY_PAGE_SIZE;
  const pageRows = rows.slice(start, start + SHARE_HISTORY_PAGE_SIZE);
  $("sd-history-count").textContent = `${scoped.length} items`;
  if ($("sd-history-filter-count")) $("sd-history-filter-count").textContent = `Show ${rows.length} / ${scoped.length}`;
  body.innerHTML = pageRows.map(shareHistoryRow).join("") || empty(
    8,
    rows.length ? "No download history" : (scoped.length ? "No matching download history" : (GLOBAL_MODE ? "No download history" : `No $ yet{PF_NAME[PLATFORM] || PLATFORM} Link Download History`)),
    "i-download",
    scoped.length ? "Adjust filters" : "Recording starts automatically after download begins; older downloads will be backfilled from metadata files"
  );
  updateShareHistorySelBar();
  renderShareHistoryPager(rows.length);
}
async function refreshShareHistory() {
  const body = $("sd-history-body");
  if (!body) return;
  body.innerHTML = skeleton(8, 3);
  try {
    const rows = await api("/api/share-download/history?limit=500");
    SHARE_HISTORY = Array.isArray(rows) ? rows : [];
    populateShareHistoryFacets();
    const validIds = new Set(SHARE_HISTORY.map(row => row.id));
    [...selShareHistory].forEach(id => { if (!validIds.has(id)) selShareHistory.delete(id); });
    renderShareHistoryRows();
  } catch (e) {
    $("sd-history-count").textContent = "Failed to read";
    if ($("sd-history-filter-count")) $("sd-history-filter-count").textContent = "";
    body.innerHTML = empty(8, "Failed to read history", "i-info", e.message);
  }
}

function _shareHistoryReportParams(full) {
  const params = new URLSearchParams();
  if (!GLOBAL_MODE) params.set("platform", PLATFORM);
  if (full) {
    params.set("full", "true");
    return params;
  }
  const put = (key, value) => {
    if (value !== undefined && value !== null && String(value).trim() !== "") {
      params.set(key, String(value).trim());
    }
  };
  put("q", $("sd-history-search") && $("sd-history-search").value);
  if (GLOBAL_MODE) put("platform", $("sd-history-platform") && $("sd-history-platform").value);
  put("media_type", $("sd-history-type") && $("sd-history-type").value);
  put("status", $("sd-history-status") && $("sd-history-status").value);
  return params;
}

async function exportShareHistoryReport(full = false, explicitBtn = null) {
  const btn = explicitBtn || evtBtn();
  const group = btn && btn.closest(".export-actions");
  const unlock = _lockExportGroup(group, btn);
  await withBusy(btn, full ? "Full export" : "Filter export", async () => {
    try {
      await _downloadExcelReport(
        "/api/reports/share-download-history.xlsx?" + _shareHistoryReportParams(full).toString(),
        "creatorhub_share_download_history.xlsx",
      );
      const count = $("sd-history-filter-count")?.textContent?.trim();
      toast(`Link Download History ${full ? "Full" : "Filter results"} Excel exported${!full && count ? `（${count}）` : ""}`, "ok");
    } catch (e) {
      toast("Failed to export download history: " + e.message, "err");
    } finally {
      unlock();
    }
  });
}

function shareHistoryToggleOne(id, on) { on ? selShareHistory.add(id) : selShareHistory.delete(id); updateShareHistorySelBar(); }
function shareHistoryToggleAll(on) {
  document.querySelectorAll('#sd-history-body input[type="checkbox"]').forEach(cb => {
    const id = +cb.dataset.id; if (!id) return;
    cb.checked = on; on ? selShareHistory.add(id) : selShareHistory.delete(id);
  });
  updateShareHistorySelBar();
}
function shareHistorySelAllToggle() {
  const ids = [...document.querySelectorAll('#sd-history-body input[type="checkbox"]')].map(cb => +cb.dataset.id).filter(Boolean);
  const allSelected = ids.length > 0 && ids.every(id => selShareHistory.has(id));
  shareHistoryToggleAll(!allSelected);
}
function shareHistorySelClear() { selShareHistory.clear(); renderShareHistoryRows(); }
async function shareHistoryBatchDelete() {
  if (!selShareHistory.size) return;
  if (!await uiConfirm({ title: "Batch delete download history", message: `Delete selected ${selShareHistory.size} history records? Local media files will be kept.`, okText: "Delete record", danger: true })) return;
  try {
    const result = await api("/api/share-download/history/batch-delete", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids: [...selShareHistory] }),
    });
    toast(`Deleted ${result.deleted || 0} history records, local files not deleted`, "ok");
    selShareHistory.clear();
    refreshShareHistory();
  } catch (e) { toast("Bulk delete failed:" + e.message, "err"); }
}
function goShareHistoryPage(page) {
  const pages = Math.max(1, Math.ceil(SHARE_HISTORY_TOTAL / SHARE_HISTORY_PAGE_SIZE));
  const target = page <= 0 ? pages : Math.min(pages, Math.max(1, Math.round(Number(page) || 1)));
  if (target === SHARE_HISTORY_PAGE) return;
  SHARE_HISTORY_PAGE = target; renderShareHistoryRows();
}
function changeShareHistoryPage(delta) { goShareHistoryPage(SHARE_HISTORY_PAGE + Number(delta || 0)); }
function jumpShareHistoryPage() {
  const input = $("sd-history-page-input");
  const value = input ? Number(input.value) : 1;
  if (!Number.isFinite(value) || value < 1) { if (input) input.value = String(SHARE_HISTORY_PAGE); return; }
  goShareHistoryPage(value);
}
function handleShareHistoryPageInput(event) { if (event && event.key === "Enter") { event.preventDefault(); jumpShareHistoryPage(); } }
function setShareHistoryPageSize() {
  const value = +(($('sd-history-page-size') && $('sd-history-page-size').value) || 10);
  SHARE_HISTORY_PAGE_SIZE = [10, 20, 50].includes(value) ? value : 10;
  SHARE_HISTORY_PAGE = 1; renderShareHistoryRows();
}
async function revealShareHistoryPath(id, btn) {
  const old = btn && btn.innerHTML;
  if (btn) { btn.disabled = true; btn.innerHTML = `<span class="spin"></span>`; }
  try {
    await api(`/api/share-download/history/${id}/reveal`, { method: "POST", headers: { "X-CreatorHub-Local-Action": "reveal" } });
    toast("Shown in folder", "ok", 1800);
  } catch (e) { toast("Failed to open folder:" + e.message, "err"); }
  finally { if (btn && btn.isConnected) { btn.disabled = false; btn.innerHTML = old; } }
}
function openShareHistoryPreview(id, startIdx) {
  return _pvOpen(() => api(`/api/share-download/history/${id}/preview`), startIdx || 0);
}
async function deleteShareHistory(id) {
  const ok = await uiConfirm({
    title: "Delete download history",
    message: "Only this history record will be deleted; local media files will be kept.",
    okText: "Delete record",
    danger: true,
  });
  if (!ok) return;
  try {
    await api(`/api/share-download/history/${id}`, { method: "DELETE" });
    toast("History deleted; local files not deleted", "ok");
    selShareHistory.delete(id);
    refreshShareHistory();
  } catch (e) {
    toast("Failed to delete history:" + e.message, "err");
  }
}

function renderShareResult(response, download) {
  const card = $("sd-result-card"), box = $("sd-result");
  const results = response.results || [];
  card.style.display = "block";
  $("sd-result-summary").textContent = `${results.filter(x => x.ok).length}/${results.length} Success`;
  box.innerHTML = results.map((item, index) => {
    if (!item.ok) return `<div class="hint" style="margin-bottom:10px;border-color:var(--danger)">
      <b>No. ${index + 1} failed to process</b><br><span style="color:var(--danger)">${esc(item.error || "Unknown error")}</span>
      <br><code style="word-break:break-all">${esc(item.url || "")}</code></div>`;
    const m = item.metadata || {};
    const files = item.files || [];
    const warnings = item.warnings || [];
    const dataBits = [
      m.uploader ? `Author: ${esc(m.uploader)}` : "",
      m.duration ? `Duration: ${esc(fmtDur(Math.round(m.duration)))}` : "",
      m.width && m.height ? `Display: ${m.width}×${m.height}` : "",
      m.view_count != null ? `Plays: ${fmtNum(m.view_count)}` : "",
      m.like_count != null ? `Likes: ${fmtNum(m.like_count)}` : "",
    ].filter(Boolean).join(" · ");
    const fileHtml = files.length ? files.map(file => `
      <div style="display:flex;gap:10px;align-items:center;padding:7px 0;border-top:1px solid var(--line-soft)">
        <span class="pill bare">${esc(file.role || "file")}</span>
        <code style="flex:1;min-width:0;overflow-wrap:anywhere">${esc(file.relative_path || file.name)}</code>
        <span class="mut">${fmtShareSize(file.size)}</span>
        <button class="ghost sm" data-path="${esc(file.path || "")}" onclick="copySharePath(this)">Copy path</button>
      </div>`).join("") : "";
    return `<div style="margin-bottom:${index + 1 < results.length ? "18px" : "0"}">
      <div style="font-size:16px;font-weight:700;margin-bottom:5px">${esc(m.title || "Post info")}</div>
      <div class="mut">${dataBits || esc(item.input_platform || "")}</div>
      ${m.description ? `<div class="hint" style="margin-top:9px;white-space:pre-wrap;max-height:130px;overflow:auto">${esc(m.description)}</div>` : ""}
      ${warnings.length ? `<div class="hint" style="margin-top:9px;color:var(--warn)">${warnings.map(esc).join("<br>")}</div>` : ""}
      ${download && item.history_id ? `<div style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="ghost sm" onclick="openMediaInHubForTranscript('share',${Number(item.history_id)})">${ic("i-captions")}Extract copy & AI breakdown</button><button type="button" class="ghost sm" onclick="openShareHistoryPreview(${Number(item.history_id)})">${ic("i-eye")}In-App Preview</button></div>` : ""}
      ${download ? `<div class="mut" style="margin-top:10px">Save directory:<code>${esc(item.output_dir || "")}</code></div>${fileHtml}` : ""}
    </div>`;
  }).join("") || `<div class="hint">No processing result returned</div>`;
  card.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

const SHARE_LAST_SHOWN_RESULT = new Set();

function renderShareLiveJobs() {
  const card = $("sd-live-card");
  const box = $("sd-live-list");
  const summaryEl = $("sd-live-summary");
  if (!card || !box || !window.CreatorHubProgress) return;
  const P = window.CreatorHubProgress;
  const jobs = P.getTasks().filter(t => t.category === "share_download");
  if (!jobs.length) {
    card.style.display = "none";
    setHtmlIfChanged(box, "");
    return;
  }
  const activeCount = jobs.filter(j => ["queued", "running"].includes(j.status)).length;
  card.style.display = "block";
  if (summaryEl) {
    summaryEl.textContent = activeCount ? `${activeCount}  items in progress · $ total{jobs.length} items` : `Recent ${jobs.length} items`;
  }
  const html = jobs.map(task => {
    const items = Array.isArray(task.extra?.items) ? task.extra.items : [];
    const jobId = task.extra?.job_id || "";
    const tone = task.status === "completed" ? "ok" : task.status === "failed" ? "danger" : task.status === "canceled" ? "neutral" : "info";
    const statusText = { queued: "Queued", running: "Downloading", completed: "Completed", failed: "Failed", canceled: "Canceled" }[task.status] || task.status;
    const speedTxt = P.fmtSpeed(task.speed_bps);
    const etaTxt = P.fmtEta(task.eta_seconds);
    const bytesTxt = task.unit === "bytes" && Number(task.total) > 0
      ? `${P.fmtBytes(task.current)} / ${P.fmtBytes(task.total)}`
      : (task.unit === "bytes" && Number(task.current) > 0 ? `Downloaded ${P.fmtBytes(task.current)}` : "");
    const meta = [bytesTxt, speedTxt, etaTxt].filter(Boolean).join(" · ");
    const subHtml = items.length > 1 ? `<div class="share-live-items">${items.map(it => {
      const itTone = it.status === "completed" ? "ok" : it.status === "failed" ? "danger" : "info";
      const itPct = it.determinate && Number.isFinite(Number(it.percent)) ? `${Math.round(Number(it.percent))}%` : (it.phase_label || it.status);
      const itMeta = [
        it.total_bytes > 0 ? `${P.fmtBytes(it.downloaded_bytes)} / ${P.fmtBytes(it.total_bytes)}` : "",
        P.fmtSpeed(it.speed_bps),
        P.fmtEta(it.eta_seconds),
      ].filter(Boolean).join(" · ");
      return `<div class="share-live-subitem">
        <div class="share-live-subitem-row">
          <span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"><b>${esc(it.title || it.host || it.url)}</b></span>
          <span class="mut progress-num" style="flex:0 0 auto">${esc(itPct)}</span>
        </div>
        ${["queued", "running", "completed"].includes(it.status) ? P.renderProgressBar({ determinate: it.determinate, percent: it.percent, tone: itTone, label: it.title || it.url, compact: true }) : ""}
        ${itMeta ? `<div class="mut progress-num" style="font-size:11px">${esc(itMeta)}</div>` : ""}
        ${it.error ? `<div style="font-size:11px;color:var(--danger)">${esc(it.error)}</div>` : ""}
      </div>`;
    }).join("")}</div>` : "";
    const firstHistoryId = items.find(it => it.history_id)?.history_id;
    const hasResults = Array.isArray(task.extra?.results) && task.extra.results.length > 0;
    return `<article class="share-live-card${task.status === "failed" ? " is-failed" : ""}" data-share-job="${esc(jobId)}">
      <div class="share-live-head">
        <div class="share-live-title">${esc(task.title)}</div>
        <div style="display:flex;align-items:center;gap:6px;flex-shrink:0">
          <span class="pill ${tone === "ok" ? "done" : tone === "danger" ? "failed" : tone === "info" ? "downloading" : "skipped"} bare">${esc(statusText)}</span>
          ${task.determinate && Number.isFinite(Number(task.percent)) ? `<b class="progress-num" style="font-size:12px">${Math.round(Number(task.percent))}%</b>` : ""}
          ${task.cancelable ? `<button type="button" class="ghost sm danger" onclick="window.CreatorHubProgress.cancelTask(${jsArg(task.task_key)}, this)">${ic("i-x")}Cancel</button>` : ""}
          ${firstHistoryId ? `<button type="button" class="ghost sm" onclick="openShareHistoryPreview(${Number(firstHistoryId)})">${ic("i-eye")}Preview</button><button type="button" class="ghost sm" onclick="openMediaInHubForTranscript('share',${Number(firstHistoryId)})">${ic("i-captions")}Extract copy</button><button type="button" class="ghost sm" onclick="revealShareHistoryPath(${Number(firstHistoryId)}, this)">${ic("i-folder")}Folder</button>` : ""}
          ${hasResults ? `<button type="button" class="ghost sm" onclick="showShareJobResult(${jsArg(task.task_key)})">View results</button>` : ""}
        </div>
      </div>
      <div class="share-live-sub">
        <span>${esc(task.phase_label || statusText)}${task.detail ? ` · ${esc(task.detail)}` : ""}</span>
        ${meta ? `<span class="progress-num">${esc(meta)}</span>` : ""}
      </div>
      ${["queued", "running", "completed"].includes(task.status) ? P.renderProgressBar({ determinate: task.determinate, percent: task.percent, tone, label: task.title }) : ""}
      ${task.error ? `<div style="font-size:12px;color:var(--danger)">${esc(task.error)}</div>` : ""}
      ${subHtml}
    </article>`;
  }).join("");
  setHtmlIfChanged(box, html);

  // The latest finished task not yet auto-shown refreshes the results area and history list
  for (const task of jobs) {
    if (["completed", "failed"].includes(task.status) && Array.isArray(task.extra?.results) && task.extra.results.length && !SHARE_LAST_SHOWN_RESULT.has(task.task_key)) {
      SHARE_LAST_SHOWN_RESULT.add(task.task_key);
      renderShareResult({ results: task.extra.results }, task.extra?.download !== false);
      if (task.extra?.download !== false) refreshShareHistory();
    }
  }
}

function showShareJobResult(taskKey) {
  const task = window.CreatorHubProgress?.getTask(taskKey);
  if (task && Array.isArray(task.extra?.results)) {
    renderShareResult({ results: task.extra.results }, task.extra?.download !== false);
  }
}

if (typeof window !== "undefined") {
  window.addEventListener("creatorhub:progress:update", e => {
    const task = e.detail?.task;
    if (!task || task.category === "share_download") renderShareLiveJobs();
  });
}

async function runShareDownload(download, button = null) {
  const btn = button || evtBtn();
  const text = $("sd-text").value.trim();
  if (!text) { toast("Please paste the share link or the full share text", "err"); return; }
  // When the text changes, re-detect locally first so the radio index matches the current input.
  if (SHARE_SOURCE !== text || !SHARE_LINKS.length) {
    const parsed = await parseShareLinks(null);
    if (!parsed || !parsed.count) return;
  }
  if (download) {
    $("sd-msg").textContent = "Submitting background download task…";
    await withBusy(btn, "Submitting", async () => {
      try {
        const job = await api("/api/share-download/jobs", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify(shareRequestBody(true)),
        });
        $("sd-msg").textContent = `Submitted for background download (#${job.id}), you can continue adding links or switch pages ✓`;
        toast("Added to background download queue; view real-time progress on this page or in the Activity Center at top right", "ok", 4500);
        renderShareLiveJobs();
      } catch (e) {
        $("sd-msg").textContent = "Submission failed: " + e.message;
        toast("Submission failed: " + e.message, "err", 7000);
      }
    });
    return;
  }
  $("sd-msg").textContent = "Reading remote post info…";
  await withBusy(btn, "Loading", async () => {
    try {
      const response = await api("/api/share-download", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(shareRequestBody(false)),
      });
      renderShareResult(response, false);
      if (response.ok) {
        $("sd-msg").textContent = "Post info reading complete ✓";
        toast("Post info reading complete", "ok");
      } else {
        const first = (response.results || []).find(x => !x.ok);
        $("sd-msg").textContent = "Processing completed, but some items failed: " + ((first && first.error) || "");
        toast("Some links failed to process; check the results", "err", 7000);
      }
    } catch (e) {
      $("sd-msg").textContent = "Processing failed: " + e.message;
      toast("Processing failed: " + e.message, "err", 7000);
    }
  });
}

function inspectShareLink(button = null) { return runShareDownload(false, button); }
function downloadShareLink(button = null) { return runShareDownload(true, button); }

// ─── Notification Channel ───
const N_TEMPLATES = {
  bark: '{\n  "key": "Your Bark Device Key",\n  "server": "https://api.day.app"\n}',
  dingtalk: '{\n  "webhook": "https://oapi.dingtalk.com/robot/send?access_token=xxx",\n  "secret": "Signing key (optional)",\n  "keyword": "Keywords (optional)"\n}',
  telegram: '{\n  "bot_token": "123:abc",\n  "chat_id": "Your chat_id"\n}',
};
function onTypeChange() {
  $("n-config").value = N_TEMPLATES[$("n-type").value] || "";
  setFieldError($("n-config"), "");
}
async function addChannel() {
  if (!validateNotificationConfig()) { $("n-msg").textContent = "Fix the channel configuration first"; return; }
  let config;
  try { config = JSON.parse($("n-config").value || "{}"); }
  catch (e) { $("n-msg").textContent = "Configuration is not valid JSON"; toast("Configuration is not valid JSON", "err"); return; }
  $("n-msg").textContent = "Adding…";
  await withBusy(evtBtn(), "Adding", async () => {
  try {
    await api("/api/notifications", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: $("n-name").value.trim(), type: $("n-type").value, config }),
    });
    $("n-name").value = ""; $("n-msg").textContent = "Added ✓"; toast("Notification channel added", "ok");
    globalThis.CreatorHubWorkbench?.completed?.("notifications");
    refreshChannels();
  } catch (e) { $("n-msg").textContent = "Failed: " + e.message; toast("Add failed:" + e.message, "err"); }
  });
}
async function refreshChannels() {
  const cs = await api("/api/notifications");
  CHANNELS = cs;
  $("n-table").querySelector("tbody").innerHTML = cs.map(c => `<tr>
    <td>${esc(c.name)} <span class="mut">${c.type}</span></td>
    <td><span class="pill ${c.enabled ? "active" : "invalid"}">${c.enabled ? "Enable" : "Disable"}</span></td>
    <td class="acttd">
      <button class="ghost sm" onclick="editChannel(${c.id})">Edit</button>
      <button class="ghost sm" onclick="testChannel(${c.id})">Test</button>
      <button class="ghost sm" onclick="toggleChannel(${c.id}, ${!c.enabled})">${c.enabled ? "Disable" : "Enable"}</button>
      <button class="ghost sm danger" onclick="delChannel(${c.id})">${ic("i-trash")}Delete</button>
    </td></tr>`).join("") || empty(3, "No notification channels yet", "i-bell", "Set up Bark, DingTalk, or Telegram to get alerts for new posts and comments.", "notifications");
}
async function refreshWebhooks() {
  if (!$("wh-table")) return;
  try {
    const [subscriptions, events] = await Promise.all([
      api("/api/webhooks"), api("/api/webhook-events?limit=30"),
    ]);
    WEBHOOKS = subscriptions || [];
    $("wh-table").innerHTML = WEBHOOKS.map(row => `<tr>
      <td><b>${esc(row.name || "Webhook")}</b><div class="mut">${row.secret_configured ? "Signing key configured" : "Signature key not configured"}</div></td>
      <td class="wrap" style="max-width:280px;word-break:break-all"><code title="${esc(row.url)}">${esc(row.url)}</code></td>
      <td>${(row.event_types || []).map(value => `<span class="meta-chip">${esc(value)}</span>`).join("")}</td>
      <td><span class="pill ${row.enabled ? "active" : "invalid"}">${row.enabled ? "Enable" : "Disable"}</span></td>
      <td class="acttd"><button class="ghost sm" onclick="editWebhook(${row.id})">Edit</button><button class="ghost sm" onclick="toggleWebhook(${row.id},${!row.enabled})">${row.enabled ? "Disable" : "Enable"}</button><button class="ghost sm danger" onclick="deleteWebhook(${row.id})">${ic("i-trash")}Delete</button></td></tr>`).join("") || empty(5, "No Webhook subscriptions yet", "i-bolt", "After adding a subscription, account actions and business changes will enter the event delivery queue");
    const whSt = { delivered: "Delivered", failed: "Delivery failed", pending: "Pending delivery", sending: "Delivering" };
    $("wh-event-table").innerHTML = (events || []).map(row => `<tr>
      <td><b>${esc(row.event_type)}</b></td><td>${esc([row.aggregate_type, row.aggregate_id].filter(Boolean).join(" / ") || "—")}</td>
      <td><span class="pill ${row.status === "delivered" ? "active" : row.status === "failed" ? "invalid" : "pending"}">${esc(whSt[row.status] || row.status)}</span>${row.last_error ? `<div class="mut" title="${esc(row.last_error)}">${esc(row.last_error.slice(0, 100))}</div>` : ""}</td>
      <td>${Number(row.delivered_count || 0)} Success / ${Number(row.attempts || 0)} times</td><td>${collectionDate(row.created_at)}</td>
      <td class="acttd"><button class="ghost sm" onclick="dispatchWebhookEvent(${row.id})">${ic("i-play")}Deliver</button></td></tr>`).join("") || empty(6, "No events yet", "i-inbox", "Business events will appear here once they occur");
  } catch (e) { toast("Failed to load Webhook event center:" + e.message, "err"); }
}
function cancelWebhookEdit() {
  WEBHOOK_EDIT_ID = 0;
  ["wh-name", "wh-url", "wh-secret"].forEach(id => { if ($(id)) $(id).value = ""; });
  if ($("wh-events")) $("wh-events").value = "*";
  $("wh-cancel").hidden = true; $("wh-save").lastChild.textContent = "Add Subscription";
  $("wh-msg").textContent = "";
}
function editWebhook(id) {
  const row = WEBHOOKS.find(value => value.id === Number(id)); if (!row) return;
  WEBHOOK_EDIT_ID = row.id;
  $("wh-name").value = row.name || ""; $("wh-url").value = row.url || "";
  $("wh-events").value = (row.event_types || ["*"]).join(","); $("wh-secret").value = "";
  $("wh-cancel").hidden = false; $("wh-save").lastChild.textContent = "Save subscription";
  $("wh-url").focus();
}
async function saveWebhook() {
  const url = $("wh-url").value.trim();
  if (!url) { setFieldError($("wh-url"), "Please enter the receiving address"); return; }
  setFieldError($("wh-url"), "");
  const payload = { name: $("wh-name").value.trim(), url,
    event_types: parseCollectionKeywords($("wh-events").value) };
  const secret = $("wh-secret").value;
  if (!WEBHOOK_EDIT_ID || secret) payload.secret = secret;
  try {
    await api(WEBHOOK_EDIT_ID ? `/api/webhooks/${WEBHOOK_EDIT_ID}` : "/api/webhooks", {
      method: WEBHOOK_EDIT_ID ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
    });
    toast(WEBHOOK_EDIT_ID ? "Webhook subscription updated" : "Webhook subscription added", "ok");
    cancelWebhookEdit(); await refreshWebhooks();
  } catch (e) { $("wh-msg").textContent = "Save failed:" + e.message; }
}
async function toggleWebhook(id, enabled) {
  try { await api(`/api/webhooks/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ enabled }) }); await refreshWebhooks(); }
  catch (e) { toast("Failed to update subscription:" + e.message, "err"); }
}
async function deleteWebhook(id) {
  if (!await uiConfirm({ title: "Delete Webhook subscription", message: "Historical events will still be kept.", okText: "Delete", danger: true })) return;
  try { await api(`/api/webhooks/${id}`, { method: "DELETE" }); if (WEBHOOK_EDIT_ID === id) cancelWebhookEdit(); await refreshWebhooks(); }
  catch (e) { toast("Failed to delete subscription: " + e.message, "err"); }
}
async function dispatchWebhookEvent(id) {
  try { const result = await api(`/api/webhook-events/${id}/dispatch`, { method: "POST" }); toast(result.ok ? "Event delivered" : "Event delivery partially failed", result.ok ? "ok" : "err"); await refreshWebhooks(); }
  catch (e) { toast("Event delivery failed: " + e.message, "err"); }
}
async function dispatchPendingWebhooks() {
  try { const result = await api("/api/webhook-events/dispatch-pending", { method: "POST" }); toast(result.ok ? "Pending event dispatched" : "Some event deliveries failed", result.ok ? "ok" : "err"); await refreshWebhooks(); }
  catch (e) { toast("Bulk delivery failed:" + e.message, "err"); }
}
async function editChannel(id, draft = null) {
  const c = CHANNELS.find(x => x.id === id); if (!c) return;
  const initial = draft || { name: c.name || "", raw: JSON.stringify(c.config || {}, null, 2) };
  const value = await new Promise(res => {
    _uiResolve = res; _uiCancelVal = null;
    _uiGetVal = () => ({
      name: $("ec-name").value.trim(),
      raw: $("ec-config").value.trim(),
    });
    $("ui-body").innerHTML = `
      <div><label class="field" for="ec-name">Channel Name</label>
        <input id="ec-name" value="${esc(initial.name)}" maxlength="60"></div>
      <div><label class="field" for="ec-config">Configure JSON</label>
        <textarea id="ec-config" rows="9" spellcheck="false" aria-describedby="ec-config-hint">${esc(initial.raw)}</textarea>
        <p id="ec-config-hint" class="mut">The key is shown as ********. Keep the placeholder or omit the field to retain the original value; enter a new value to replace it, or enter an empty string or null to clear it.</p></div>`;
    _uiOpen("Edit notification channel", `Type: ${c.type} · The key is not sent back to the page. You can send a test notification after editing.`, {
      okText: "Save changes", wide: true, icon: "i-bell",
      submit: value => {
        let config;
        try { config = JSON.parse(value.raw || "{}"); }
        catch (_) { uiEditorError("Configuration is not valid JSON. Fix it before saving", "ec-config"); }
        if (!config || Array.isArray(config) || typeof config !== "object") uiEditorError("Enter the configuration as a JSON object", "ec-config");
        return api("/api/notifications/" + id, {
          method: "PUT", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: value.name || c.type, config }),
        });
      },
    });
  });
  if (value === null) return;
  toast("Notification channel updated", "ok"); refreshChannels();
}
async function testChannel(id) {
  const btn = event.target.closest("button"); btn.disabled = true; btn.textContent = "Sending…";
  try { const r = await api("/api/notifications/" + id + "/test", { method: "POST" }); btn.textContent = r.ok ? "Success ✓" : "Failed"; toast(r.ok ? "Test push sent" : "Send failed:" + (r.detail || ""), r.ok ? "ok" : "err"); }
  catch (e) { btn.textContent = "Failed"; toast("Send failed:" + e.message, "err"); }
  setTimeout(() => { btn.disabled = false; btn.textContent = "Test"; }, 1500);
}
async function toggleChannel(id, enabled) { try { await api("/api/notifications/" + id, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ enabled }) }); refreshChannels(); } catch (e) { toast("Operation failed:" + e.message, "err"); } }
async function delChannel(id) { if (await uiConfirm({ title: "Delete channel", message: "Delete this notification channel?", okText: "Delete", danger: true })) { try { await api("/api/notifications/" + id, { method: "DELETE" }); toast("Channel Deleted", "ok"); refreshChannels(); } catch (e) { toast("Failed to delete:" + e.message, "err"); } } }
