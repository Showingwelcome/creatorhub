// 07-account-hub.js — Account hub (own posts, following list, follower list, and async sync progress).
// ═══════════ Account management (standalone panel: my posts / following / followers / DMs)═══════════
// ID of the account in use — tracked per platform, so switching platforms never mixes up accounts or counts
let HUB_ACC = "";
let HUB_TAB = (() => { try { return localStorage.getItem("dym-hubtab") || "myworks"; } catch (e) { return "myworks"; } })();
let DM_CONV = null;     // currently open conversation id
let DM_CONVS = [];      // conversation cache (to get peer info when sending)
let DM_NEW_TARGET = ""; // Douyin account or sec_uid that hasn't joined a guild yet
function hubAccKey() { return "dym-hubacc:" + PLATFORM; }
function loadHubAcc() { try { HUB_ACC = localStorage.getItem(hubAccKey()) || ""; } catch (e) { HUB_ACC = ""; } }
function setHubAcc(id) { HUB_ACC = String(id || ""); try { localStorage.setItem(hubAccKey(), HUB_ACC); } catch (e) {} if (HUB_TAB === "dm") startDmStream(); }

// Open a real browser window with this account's login state for manual use (DMs / maintenance / F12 to inspect APIs)
async function openAccountBrowser(id, url = "") {
  await withBusy(evtBtn(), "Opening…", async () => {
    try {
      const qs = url ? "?url=" + encodeURIComponent(url) : "";
      const result = await api("/api/accounts/" + id + "/open-browser" + qs, { method: "POST" });
      const checkHint = result.environment_check_opened
        ? " Browser environment check tab opened as well." : "";
      if (result.logged_out) {
        toast("This account's login session has expired. Close the current window and click “Re-login” to scan the QR code." + checkHint, "err", 8000);
        refreshAccounts();
      } else if (result.login_state === "verification") {
        toast("Browser is open; Xiaohongshu requires security verification. Please follow the prompts in the window to complete it." + checkHint, "info", 8000);
      } else if (result.login_state === "unconfirmed") {
        toast("Browser is open; the page hasn't returned a login verification result yet, so the account won't be marked as a login failure because of this." + checkHint, "info", 7000);
      } else {
        const scope = result.login_scope === "creator" ? "creator platform" : "main site reading";
        toast("This account has been popped out in a browser window (" + scope + "). Please close it when done — closing the window saves the login state. While the window is open, background sync for this account will be paused." + checkHint, "ok", 7000);
      }
      window.dispatchEvent(new Event("creatorhub:matrix:refresh"));
    } catch (e) { toast("Failed to open:" + e.message, "err"); }
  });
}

async function checkBrowserEnvironment(id) {
  const btn = evtBtn();
  const confirmed = await uiConfirm({
    title: "Open browser environment check",
    message: "The external environment check page will open in this account's isolated fingerprint environment. The check site reads the current exit IP and browser fingerprint; results are for environment verification only and do not guarantee passing platform risk control.",
    okText: "Open check page",
  });
  if (!confirmed) return;
  await withBusy(btn, "Opening…", async () => {
    try {
      await api("/api/accounts/" + id + "/environment-check", { method: "POST" });
      toast("Environment check page opened in this account's standalone environment; verify IP, timezone, WebRTC, and fingerprint consistency", "ok", 8000);
      await refreshAccounts();
    } catch (e) {
      toast("Failed to open environment check:" + e.message, "err", 8000);
    }
  });
}

// DM page: open a real browser with the currently selected account to manually send/receive.
function openHubAccountBrowser() {
  if (!HUB_ACC) { toast("Please select an account first", "err"); return; }
  openAccountBrowser(+HUB_ACC);
}

// Jump from the "Accounts" panel or the cross-platform matrix to view this account's own data (works/following/followers/DMs)
function openAccountHub(id) {
  const targetAcc = typeof findAnyAccount === "function" ? findAnyAccount(id) : null;
  if (targetAcc && targetAcc.platform && (GLOBAL_MODE || targetAcc.platform !== PLATFORM)) {
    GLOBAL_MODE = false;
    PLATFORM = targetAcc.platform;
    try {
      localStorage.setItem("dym-global", "0");
      localStorage.setItem("dym-pf", PLATFORM);
    } catch (e) {}
    ACCOUNTS = ALL_ACCOUNTS.filter(a => a.platform === PLATFORM);
    applyPlatformUI();
    populateHubAccounts();
  }
  setHubAcc(id);
  const s = $("hub-acc"); if (s) { s.value = HUB_ACC; if (s._csSync) s._csSync(); }
  DM_CONV = null;
  DM_NEW_TARGET = "";
  window.dispatchEvent(new CustomEvent("creatorhub:hub-mode", { detail: { mode: "single", accountId: Number(id) } }));
  refreshHubSummary();
  switchTab("hub", true);
  switchHubTab("myworks");   // Default to \"My Posts\"; can switch to Following/Followers/DMs
}
function openAggregatedDm(accountId, convId) {
  const targetAcc = typeof findAnyAccount === "function" ? findAnyAccount(accountId) : null;
  if (targetAcc && targetAcc.platform && (GLOBAL_MODE || targetAcc.platform !== PLATFORM)) {
    GLOBAL_MODE = false;
    PLATFORM = targetAcc.platform;
    try {
      localStorage.setItem("dym-global", "0");
      localStorage.setItem("dym-pf", PLATFORM);
    } catch (e) {}
    ACCOUNTS = ALL_ACCOUNTS.filter(a => a.platform === PLATFORM);
    applyPlatformUI();
    populateHubAccounts();
  }
  setHubAcc(accountId);
  const select = $("hub-acc"); if (select) { select.value = HUB_ACC; select._csSync?.(); }
  window.dispatchEvent(new CustomEvent("creatorhub:hub-mode", { detail: { mode: "single", accountId: Number(accountId) } }));
  switchTab("hub", true);
  switchHubTab("dm");
  setTimeout(async () => { await refreshDmConvs(); await openDmConv(convId); }, 0);
}

function populateHubAccounts() {
  const sel = $("hub-acc"); if (!sel) return;
  const list = ACCOUNTS;
  loadHubAcc();   // accounts are tracked per platform: load the last selected one on the current platform first
  if (!list.some(a => String(a.id) === HUB_ACC)) setHubAcc(list.length ? list[0].id : "");
  sel.innerHTML = list.length
    ? list.map(a => `<option value="${a.id}">${esc(a.nickname || ("Account #" + a.id))}${a.status === "invalid" ? " · Login expired" : ""}</option>`).join("")
    : `<option value="">No logged-in accounts</option>`;
  sel.value = HUB_ACC;
  if (sel._csSync) sel._csSync();
  refreshHubSummary();   // account list/selected account changed (including platform switch)→ Refresh count badges now
}
function onHubAcc() {
  const sel = $("hub-acc"); if (!sel) return;
  setHubAcc(sel.value);
  for (const direction of ["following", "fan"]) {
    if (typeof FOLLOW_STATE !== "undefined") {
      FOLLOW_STATE[direction] = { page: 1, pages: 1, total: 0, query: "" };
      FOLLOW_JOB_IDS[direction] = "";
    }
    const search = $(`${direction}-search`); if (search) search.value = "";
  }
  DM_CONV = null;
  DM_NEW_TARGET = "";
  refreshHubSummary();
  refreshHubPanel();
}
// Sub-tab switching within the panel (My Works/Following/Followers/DMs)
function switchHubTab(name) {
  if (PLATFORM === "tiktok" && ["following", "fans", "dm"].includes(name)) name = "myworks";
  if (PLATFORM === "youtube" && ["fans", "dm"].includes(name)) name = "myworks";
  HUB_TAB = name;
  try { localStorage.setItem("dym-hubtab", name); } catch (e) {}
  document.querySelectorAll("[data-hubpanel]").forEach(p => { p.style.display = p.dataset.hubpanel === name ? "" : "none"; });
  document.querySelectorAll("[data-hubtab]").forEach(t => t.classList.toggle("active", t.dataset.hubtab === name));
  if (name === "dm") startDmStream(); else stopDmStream();
  refreshHubPanel();
}
// Count badges: pure DB-query aggregation; refresh on entering the panel/switching account/switching platform — no need to open sub-pages to see counts
async function refreshHubSummary() {
  const isCurrent = beginViewRequest("hub-summary", () => String(HUB_ACC));
  const ids = { works: "hb-myworks", following: "hb-following", fans: "hb-fans", dm: "hb-dm", stats: "hb-stats" };
  const setAll = r => Object.entries(ids).forEach(([k, i]) => { const el = $(i); if (el) el.textContent = (r && r[k]) || 0; });
  if (!HUB_ACC) { setAll(null); return; }
  try { const data = await api("/api/hub/summary?account_id=" + HUB_ACC); if (isCurrent()) setAll(data); }
  catch (e) { if (isCurrent()) setAll(null); }
}
function refreshHubPanel() {
  const active = document.querySelector('.navitem.active');
  if (!active || active.dataset.tab !== "hub") return;
  if (HUB_TAB === "myworks") refreshMyWorks();
  else if (HUB_TAB === "following") refreshFollows("following");
  else if (HUB_TAB === "fans") refreshFollows("fan");
  else if (HUB_TAB === "dm") { refreshDmConvs(); refreshDmAutomation(); startDmStream(); }
  else if (HUB_TAB === "stats") loadHubStats();
}

// ── Data analytics for this account ──
function _kpiCard(label, val, delta) {
  const d = (delta === undefined || delta === null || delta === 0) ? ""
    : `<span class="kpi-delta ${delta > 0 ? "pos" : "neg"}">vs. previous ${delta > 0 ? "+" : "−"}${fmtNum(Math.abs(delta))}</span>`;
  return `<div class="kpi-card"><div class="kpi-label">${esc(label)}</div>`
    + `<div class="kpi-value">${fmtNum(val)}${d}</div></div>`;
}
function _spark(vals) {
  // Minimal SVG line chart (follower trend), no external dependencies
  vals = vals.filter(v => typeof v === "number");
  if (vals.length < 2) return '<div class="empty" style="padding:18px 8px"><div class="empty-t">Not enough trend data</div><div class="empty-sub">A continuous curve will appear after a few days of running</div></div>';
  const w = 480, h = 60, mn = Math.min(...vals), mx = Math.max(...vals), rng = (mx - mn) || 1;
  const points = vals.map((v, i) => ({ x: +(i / (vals.length - 1) * w).toFixed(1), y: +(h - (v - mn) / rng * (h - 10) - 5).toFixed(1) }));
  const pts = points.map(p => `${p.x},${p.y}`).join(" "), last = points[points.length - 1];
  return `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true">
    <defs><linearGradient id="spark-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--acc)" stop-opacity=".24"/><stop offset="1" stop-color="var(--acc)" stop-opacity="0"/></linearGradient></defs>
    <line x1="0" y1="${h - 5}" x2="${w}" y2="${h - 5}" stroke="var(--line-soft)" stroke-width="1"/>
    <polygon points="0,${h} ${pts} ${w},${h}" fill="url(#spark-fill)"/>
    <polyline fill="none" stroke="var(--acc)" stroke-width="2.4" vector-effect="non-scaling-stroke" points="${pts}"/>
    <circle cx="${last.x}" cy="${last.y}" r="3.5" fill="var(--surface)" stroke="var(--acc)" stroke-width="2" vector-effect="non-scaling-stroke"/>
  </svg>`;
}
async function loadHubStats() {
  const isCurrent = beginViewRequest("hub-stats", () => String(HUB_ACC));
  const kpi = $("stats-kpi"), tr = $("stats-trend"), wb = $("stats-works");
  if (!kpi) return;
  if (!HUB_ACC) { kpi.innerHTML = ""; if (tr) tr.innerHTML = ""; if (wb) wb.innerHTML = `<tr><td colspan="5" class="mut">Please select an account first</td></tr>`; return; }
  try {
    const d = await api("/api/account-stats/" + HUB_ACC + "?days=30");
    if (!isCurrent()) return;
    if ($("hb-stats")) $("hb-stats").textContent = (d.works || []).length;
    kpi.innerHTML = _kpiCard("Followers", d.account.follower_count || 0, d.fans_delta)
      + _kpiCard("Post Count", d.account.aweme_count || 0)
      + _kpiCard("Last 30 days snapshot", (d.trend || []).length);
    if (tr) {
      const vals = (d.trend || []).map(x => x.follower_count);
      const summary = vals.length > 1 ? `Followers from ${fmtNum(vals[0])} Changed to ${fmtNum(vals[vals.length - 1])}` : "Not enough data for follower trend";
      tr.innerHTML = `<div class="trend-panel"><div class="trend-head"><b>Follower trend</b><span>Last 30 days</span></div>`
        + `<div class="spark-wrap" role="img" aria-label="${summary}">${_spark(vals)}</div></div>`;
    }
    if (wb) wb.innerHTML = (d.works || []).length
      ? d.works.map(w => {
        const fullTitle = w.desc || w.item_id || "No description";
        return `<tr><td class="wrap" style="max-width:340px"><span class="content-desc-text clickable" title="${esc(fullTitle)}" onclick="openWork(${jsArg(w.platform || PLATFORM)},${jsArg(w.item_id)})">${esc(fullTitle)}</span></td>`
          + `<td class="num">${fmtNum(w.play_count || 0)}</td><td class="num">${fmtNum(w.like_count || 0)}</td><td class="num">${fmtNum(w.comment_count || 0)}</td>`
          + `<td><span class="pill bare">${esc(w.status || "—")}</span></td></tr>`;
      }).join("")
      : `<tr><td colspan="5" class="mut">No post data yet. Go to \"My Posts\" and click \"Sync Posts\" first</td></tr>`;
  } catch (e) { if (!isCurrent()) return;
    kpi.innerHTML = `<div class="mut">Failed to load: ${esc(e.message)}</div>`;
  }
}
function hubGridEmpty(text, sub = "") {
  return `<div class="empty" style="width:100%;column-span:all;break-inside:avoid"><div class="empty-ic">${ic("i-inbox")}</div>` +
    `<div class="empty-t">${esc(text)}</div>${sub ? `<div class="empty-sub">${esc(sub)}</div>` : ""}</div>`;
}

// ── My Posts ──
async function refreshMyWorks() {
  const isCurrent = beginViewRequest("my-works", () => String(HUB_ACC));
  const grid = $("mw-grid"); if (!grid) return;
  if (!HUB_ACC) { grid.innerHTML = hubGridEmpty("Please select a logged-in account first"); return; }
  try {
    const list = await api("/api/account-works?account_id=" + HUB_ACC);
    if (!isCurrent()) return;
    if ($("hb-myworks")) $("hb-myworks").textContent = list.length;
    grid.innerHTML = list.length ? list.map(workCard).join("")
      : hubGridEmpty("No posts", "Click \"Sync Works\" at the top right to fetch this account's published works");
  } catch (e) { if (!isCurrent()) return; grid.innerHTML = hubGridEmpty("Failed to load:" + e.message); }
}
function workLink(platform, id) {
  id = encodeURIComponent(id);
  if (platform === "xhs") return "https://www.xiaohongshu.com/explore/" + id;
  if (platform === "rednote") return "https://www.rednote.com/zh/discovery/item/" + id;
  if (platform === "kuaishou") return "https://www.kuaishou.com/short-video/" + id;
  if (platform === "shipinhao") return "https://channels.weixin.qq.com/platform/post/list";
  if (platform === "tiktok") {
    const account = ACCOUNTS.find(a => String(a.id) === String(HUB_ACC));
    const author = String(account?.douyin_id || "").replace(/^@/, "");
    return author ? `https://www.tiktok.com/@${encodeURIComponent(author)}/video/${id}`
      : `https://www.tiktok.com/search?q=${id}`;
  }
  if (platform === "bilibili") {
    const raw = decodeURIComponent(id);
    if (/^BV[0-9A-Za-z]+$/i.test(raw)) return "https://www.bilibili.com/video/" + encodeURIComponent(raw);
    if (/^av\d+$/i.test(raw)) return "https://www.bilibili.com/video/" + encodeURIComponent(raw.toLowerCase());
    if (/^\d{15,}$/.test(raw)) return "https://www.bilibili.com/opus/" + encodeURIComponent(raw);
    return "https://www.bilibili.com/video/av" + id;
  }
  if (platform === "twitter") {
    return "https://x.com/i/web/status/" + id;
  }
  if (platform === "facebook") {
    const raw = decodeURIComponent(id);
    if (/^https?:\/\//i.test(raw)) return raw;
    return "https://www.facebook.com/" + id;
  }
  if (platform === "youtube") {
    const raw = decodeURIComponent(id);
    if (/^https?:\/\//i.test(raw)) return raw;
    return "https://www.youtube.com/watch?v=" + id;
  }
  if (platform === "instagram") {
    return "https://www.instagram.com/p/" + id + "/";
  }
  return "https://www.douyin.com/video/" + id;
}
function openWork(platform, id) { try { window.open(workLink(platform, id), "_blank", "noopener"); } catch (e) {} }
function workCard(w) {
  const oc = `onclick="openWork(${jsArg(w.platform)},${jsArg(w.item_id)})"`;
  // Fall back to a placeholder on broken image (onerror swaps in a gray icon) so the absolute corner badge doesn't overlap the title
  const cover = w.cover_url
    ? `<img class="ncard-cover" src="${esc(safeMediaUrl(w.cover_url))}" referrerpolicy="no-referrer" loading="lazy" alt="" ${oc}
         onerror="this.onerror=null;this.removeAttribute('src');this.style.visibility='hidden'">`
    : `<div class="ncard-cover ph" ${oc}>${ic("i-image")}</div>`;
  const title = esc(w.desc || "No description");
  return `<div class="ncard">
    ${cover}
    <span class="ncard-type">${ic(w.media_type === "video" ? "i-play" : "i-image")}${w.media_type === "video" ? "Video" : "Image-text"}</span>
    <div class="ncard-body">
      <p class="ncard-title" style="cursor:pointer" title="${title}" ${oc}>${title}</p>
      <div class="ncard-foot">
        <span class="metric like">${ic("i-heart")}${fmtNum(w.like_count)}</span>
        <span class="metric">${ic("i-msg")}${fmtNum(w.comment_count)}</span>
        ${w.play_count ? `<span class="metric">${ic("i-play")}${fmtNum(w.play_count)}</span>` : ""}
        <span class="like">${fmtTime(w.create_time)}</span>
      </div>
      <div class="ncard-actions">
        ${w.platform === "douyin" ? `<button class="ghost sm" onclick="monitorOwnWorkDanmaku(${jsArg(w.item_id)},${Number(w.account_id) || "null"})">${ic("i-msg")}Danmaku</button>` : ""}
        <button class="ghost sm" onclick="openWorkComments(${Number(w.id)},${jsArg(w.platform)},${jsArg(w.desc || "No description")})">${ic("i-msg")}Comment</button>
        ${w.platform === "rednote" ? `<button class="ghost sm" onclick="toggleRednoteWorkVisibility(${Number(w.id)},${jsArg(w.status || "")})">${w.status === "Visible to me only" ? "Set to public" : "Set to private"}</button><button type="button" class="ghost sm danger ncard-icon-btn" onclick="deleteRednoteWork(${Number(w.id)})" title="Delete" aria-label="Delete">${ic("i-trash")}</button>` : ""}
      </div>
    </div>
  </div>`;
}
function monitorOwnWorkDanmaku(itemId, accountId) {
  if (PLATFORM !== "douyin") switchPlatform("douyin");
  switchTab("danmaku");
  if ($("d-w-url")) $("d-w-url").value = itemId || "";
  if ($("d-w-kind")) $("d-w-kind").value = "video";
  if ($("d-w-mode")) $("d-w-mode").value = "creator";
  applyDanmakuForm();
  if ($("d-w-acc") && accountId) $("d-w-acc").value = String(accountId);
  toast("Post ID filled in. Please confirm before starting danmaku monitoring", "info", 5000);
}
async function toggleRednoteWorkVisibility(workId, currentStatus) {
  const nextVis = currentStatus === "Visible to me only" ? "public" : "private";
  try {
    await api(`/api/account-works/${workId}/rednote-visibility`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ visibility: nextVis }),
    });
    toast(nextVis === "private" ? "Set to visible only to me" : "Set to public", "ok");
    refreshMyWorks();
  } catch (e) { toast("Failed to update visibility:" + e.message, "err"); }
}
async function deleteRednoteWork(workId) {
  if (!await uiConfirm({ title: "Delete overseas Xiaohongshu notes", message: "Are you sure you want to delete this published note from the overseas Xiaohongshu platform? This action cannot be undone.", okText: "Delete note", danger: true })) return;
  try {
    await api(`/api/account-works/${workId}/rednote-delete`, { method: "DELETE" });
    toast("Note deleted from overseas Xiaohongshu", "ok");
    refreshMyWorks();
  } catch (e) { toast("Failed to delete:" + e.message, "err"); }
}
const _WATCHED_WORKS_SYNCS = new Set();
window.addEventListener("creatorhub:progress:update", e => {
  const task = e?.detail?.task;
  if (!task || task.category !== "works_sync") return;
  if (!_WATCHED_WORKS_SYNCS.has(task.task_key)) return;
  if (!["completed", "failed", "canceled"].includes(task.status)) return;
  _WATCHED_WORKS_SYNCS.delete(task.task_key);
  const r = task.extra?.result;
  if (task.status === "failed") {
    toast("Sync failed:" + (task.error || task.phase_label || "Unknown error"), "err", 7000);
  } else if (r && r.skipped) {
    toast(`Sync paused: ${r.reason || "Action interval has not ended yet"}`, "info", 5000);
  } else if (r) {
    toast(`Sync complete: fetched ${Number(r.fetched) || 0} items, added ${Number(r.added) || 0}${transportSourceSuffix(r.source)}`, "ok");
  }
  refreshMyWorks();
  refreshHubSummary();
  if (typeof refreshAccounts === "function") refreshAccounts();
  window.dispatchEvent(new Event("creatorhub:matrix:refresh"));
});
async function syncMyWorks() {
  if (!HUB_ACC) { toast("Please select an account first", "err"); return; }
  await withBusy(evtBtn(), "Initiating", async () => {
    try {
      const r = await api("/api/accounts/" + HUB_ACC + "/works/sync?async_mode=true", { method: "POST" });
      if (r.async && r.queued) {
        if (r.task_key) _WATCHED_WORKS_SYNCS.add(r.task_key);
        toast("Started syncing this account's posts in the background. Check progress in \"Activity Center\" at the top right", "info", 4500);
        return;
      }
      if (r.skipped) { toast(`Sync paused: ${r.reason || "Action interval has not ended yet"}`, "info", 5000); return; }
      toast(`Sync complete: fetched ${Number(r.fetched) || 0} items, added ${Number(r.added) || 0}${transportSourceSuffix(r.source)}`, "ok");
      refreshMyWorks();
      refreshHubSummary();
      if (typeof refreshAccounts === "function") refreshAccounts();
      window.dispatchEvent(new Event("creatorhub:matrix:refresh"));
    }
    catch (e) { toast("Sync failed:" + e.message, "err"); }
  });
}

// ── Post Comments (popup: Douyin direct pagination / Xiaohongshu client / Kuaishou interception; shown after saving to DB)──
let WC_WORK = null;   // post whose comments are being viewed {id, platform, title}
async function openWorkComments(workId, platform, title) {
  WC_WORK = { id: workId, platform, title: title || "" };
  $("wc-title").textContent = "Comment · " + (title || "");
  $("wc-count").textContent = "Loading…";
  $("wc-list").innerHTML = "";
  $("wcmodal").style.display = "flex";
  modalOpened($("wcmodal"));
  setTimeout(() => $("wcmodal").querySelector(".pv-close").focus(), 0);
  await loadWorkComments();
}
function hideWorkComments() {
  $("wcmodal").style.display = "none"; WC_WORK = null;
  modalClosed($("wcmodal"));
}
async function loadWorkComments() {
  if (!WC_WORK) return;
  try {
    const list = await api("/api/account-works/" + WC_WORK.id + "/comments");
    $("wc-count").textContent = list.length ? (list.length + " items (including replies)") : "No comments";
    $("wc-list").innerHTML = list.length ? list.map(cmtRow).join("")
      : `<div class="empty" style="padding:26px"><div class="empty-ic">${ic("i-msg")}</div><div class="empty-t">No comments captured yet</div><div class="empty-sub">Click \"Fetch Comments\" at the top right to pull using this account's login session</div></div>`;
  } catch (e) {
    $("wc-count").textContent = "—";
    $("wc-list").innerHTML = `<div class="empty" style="padding:24px"><div class="empty-t">Failed to load: ${esc(e.message)}</div></div>`;
  }
}
function cmtRow(c) {
  return `<div class="wc-item${c.is_reply ? " reply" : ""}">
    <div class="wc-head"><b>${esc(c.user_nickname || "Anonymous")}</b><span class="wc-time">${fmtTime(c.create_time)}</span></div>
    ${c.user_sec_uid ? `<div class="comment-user-sec" title="${esc(c.user_sec_uid)}">sec_uid: ${esc(c.user_sec_uid)}</div>` : ""}
    <div class="wc-text">${esc(c.text || "")}</div>
    <div class="wc-meta">${ic("i-heart")}${fmtNum(c.like_count)}${c.is_reply ? " · Reply" : ""}</div>
  </div>`;
}
async function syncWorkComments() {
  if (!WC_WORK) return;
  await withBusy(evtBtn(), "Fetching", async () => {
    try {
      const r = await api("/api/account-works/" + WC_WORK.id + "/comments/sync", { method: "POST" });
      if (r.skipped) { toast(`Fetch deferred: ${r.reason || "Action interval has not ended yet"}`, "info", 5000); return; }
      toast(`Captured ${Number(r.fetched) || 0} items, added ${Number(r.added) || 0}${transportSourceSuffix(r.source)}`, "ok");
    }
    catch (e) { toast("Fetch failed:" + e.message, "err"); }
  });
  await loadWorkComments();
}

// ── Following / Followers ──
// Xiaohongshu web doesn't offer following/follower lists (App-only: no API or popup found in testing); skip the pointless sync
const XHS_FOLLOW_NA = "Xiaohongshu web doesn't provide following/follower lists (visible only in the App), so sync isn't possible. Douyin/Kuaishou can sync normally.";
const FOLLOW_PAGE_SIZE = 50;
const FOLLOW_STATE = {
  following: { page: 1, pages: 1, total: 0, query: "" },
  fan: { page: 1, pages: 1, total: 0, query: "" },
};
const FOLLOW_JOB_IDS = { following: "", fan: "" };
const FOLLOW_JOB_POLLING = { following: "", fan: "" };
const FOLLOW_SEARCH_TIMERS = { following: null, fan: null };

function followElementPrefix(direction) { return direction === "fan" ? "fan" : "following"; }
function queueFollowSearch(direction) {
  clearTimeout(FOLLOW_SEARCH_TIMERS[direction]);
  FOLLOW_SEARCH_TIMERS[direction] = setTimeout(() => {
    const input = $(`${followElementPrefix(direction)}-search`);
    FOLLOW_STATE[direction].query = String(input?.value || "").trim();
    refreshFollows(direction, 1);
  }, 250);
}
function renderFollowPager(direction, payload) {
  const prefix = followElementPrefix(direction), state = FOLLOW_STATE[direction];
  state.page = Math.max(1, Number(payload.page || 1));
  state.pages = Math.max(1, Number(payload.pages || 1));
  state.total = Math.max(0, Number(payload.total || 0));
  const pager = $(`${prefix}-pager`), info = $(`${prefix}-page-info`);
  if (!pager || !info) return;
  info.textContent = `No. ${state.page} / ${state.pages} Page · of ${fmtNum(state.total)} items`;
  const buttons = pager.querySelectorAll("button");
  if (buttons[0]) buttons[0].disabled = state.page <= 1;
  if (buttons[1]) buttons[1].disabled = state.page >= state.pages;
  const synced = $(`${prefix}-synced-at`);
  if (synced) synced.textContent = payload.synced_at ? `Synced at ${fmtTime(payload.synced_at)}` : "";
  pager.hidden = state.total <= 0;
}
function changeFollowPage(direction, delta) {
  const state = FOLLOW_STATE[direction];
  refreshFollows(direction, Math.max(1, Math.min(state.pages, state.page + Number(delta || 0))));
}
function renderFollowSyncStatus(direction, job) {
  const box = $(`${followElementPrefix(direction)}-sync-status`); if (!box) return;
  if (!job || job.status === "idle") {
    FOLLOW_JOB_IDS[direction] = "";
    box.hidden = true; box.innerHTML = ""; return;
  }
  FOLLOW_JOB_IDS[direction] = job.id || FOLLOW_JOB_IDS[direction];
  const phase = {
    queued: "Waiting to sync", fetching: "Fetching", saving: "Writing",
    completed: "Sync complete", failed: "Sync failed", canceled: "Canceled",
    canceling: "Cancelling", deferred: "Sync paused",
  }[job.phase || job.status] || "Syncing";
  const fetched = Math.max(0, Number(job.fetched || 0));
  const expected = Math.max(0, Number(job.expected_total || 0));
  const saved = Math.max(0, Number(job.saved || 0));
  const cappedNote = job.status === "completed" && (job.capped || (expected > fetched && fetched > 0))
    ? "(Platform only returns visible users)" : "";
  const detail = job.phase === "saving"
    ? `Written ${fmtNum(saved)} / ${fmtNum(fetched)} items`
    : expected ? `Fetched ${fmtNum(fetched)} / Approx. ${fmtNum(expected)} items${cappedNote} · ${fmtNum(job.pages || 0)} Page`
      : `Fetched ${fmtNum(fetched)} items · ${fmtNum(job.pages || 0)} Page`;
  const percent = job.percent == null ? 0 : Math.max(0, Math.min(100, Number(job.percent)));
  const error = job.error ? `<div class="mut" style="margin-top:6px;color:var(--danger)">${esc(job.error)}</div>` : "";
  box.innerHTML = `<div><div class="follow-sync-copy"><b>${esc(phase)}</b><span>${esc(detail)}</span></div>`
    + `<div class="progress-track" role="progressbar" aria-label="${esc(phase)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${percent}"><div class="progress-fill" style="width:${percent}%"></div></div>${error}</div>`
    + (job.cancelable ? `<button class="ghost sm danger" onclick="cancelFollowSync(${jsArg(direction)})">${ic("i-x")}Cancel</button>` : "");
  box.hidden = false;
}
async function pollFollowSync(direction, jobId) {
  if (!jobId || FOLLOW_JOB_POLLING[direction] === jobId) return;
  FOLLOW_JOB_POLLING[direction] = jobId;
  const accountId = HUB_ACC;
  try {
    while (FOLLOW_JOB_IDS[direction] === jobId && HUB_ACC === accountId) {
      const job = await api(`/api/follow-sync-jobs/${encodeURIComponent(jobId)}`);
      renderFollowSyncStatus(direction, job);
      if (["completed", "failed", "canceled", "deferred"].includes(job.status)) {
        if (job.status === "completed") {
          toast(`Sync complete: total ${fmtNum(job.saved || job.fetched || 0)} items, added ${fmtNum(job.added || 0)}${transportSourceSuffix(job.source)}`, "ok", 5000);
          await refreshFollows(direction, 1);
          refreshHubSummary();
          if (typeof refreshAccounts === "function") refreshAccounts();
          window.dispatchEvent(new Event("creatorhub:matrix:refresh"));
        } else if (job.status === "failed") toast("Sync failed:" + (job.error || "Unknown error"), "err");
        else if (job.status === "deferred") toast("Sync paused:" + (job.error || "Action interval has not ended yet"), "info", 5000);
        return;
      }
      await new Promise(resolve => setTimeout(resolve, 1200));
    }
  } catch (e) {
    if (HUB_ACC === accountId) toast("Failed to read sync progress:" + e.message, "err");
  } finally {
    if (FOLLOW_JOB_POLLING[direction] === jobId) FOLLOW_JOB_POLLING[direction] = "";
  }
}
async function refreshFollowSyncJob(direction) {
  if (!HUB_ACC) return;
  try {
    const job = await api(`/api/accounts/${HUB_ACC}/follows/sync-job?direction=${direction}`);
    renderFollowSyncStatus(direction, job);
    if (["queued", "running", "canceling"].includes(job.status)) pollFollowSync(direction, job.id);
  } catch (e) {}
}
async function refreshFollows(direction, page = null) {
  const isCurrent = beginViewRequest(`follows:${direction}`, () => String(HUB_ACC));
  const tbody = $(direction === "fan" ? "fans-table" : "following-table"); if (!tbody) return;
  if (PLATFORM === "xhs") {
    const badge = $(direction === "fan" ? "hb-fans" : "hb-following");
    if (badge) badge.textContent = "—";
    const pager = $(`${followElementPrefix(direction)}-pager`); if (pager) pager.hidden = true;
    tbody.innerHTML = empty(3, direction === "fan" ? "Follower list unavailable on web" : "Following list unavailable on web",
      "i-info", XHS_FOLLOW_NA);
    return;
  }
  if (!HUB_ACC) { tbody.innerHTML = empty(3, "Please select a logged-in account first", "i-user"); return; }
  const state = FOLLOW_STATE[direction];
  if (page != null) state.page = Math.max(1, Number(page || 1));
  try {
    const params = new URLSearchParams({ account_id: HUB_ACC, direction,
      page: String(state.page), page_size: String(FOLLOW_PAGE_SIZE) });
    if (state.query) params.set("query", state.query);
    const payload = await api(`/api/follows?${params}`);
    if (!isCurrent()) return;
    const list = payload.items || [];
    const badge = $(direction === "fan" ? "hb-fans" : "hb-following");
    if (badge && !state.query) badge.textContent = payload.total || 0;
    tbody.innerHTML = list.length ? list.map(f => followRow(f, direction)).join("")
      : empty(3, state.query ? "No matching users" : (direction === "fan" ? "No follower data" : "No following data"), "i-user");
    renderFollowPager(direction, payload);
    refreshFollowSyncJob(direction);
  } catch (e) { if (!isCurrent()) return; tbody.innerHTML = empty(3, "Failed to load:" + e.message, "i-info"); }
}
function followRow(f, direction) {
  const rel = f.is_mutual ? `<span class="pill active bare">Mutual follow</span>`
    : f.is_following ? `<span class="pill bare">Followed</span>`
      : `<span class="pill bare" style="color:var(--mut)">Not followed</span>`;
  const act = f.is_following
    ? `<button class="ghost sm" onclick="actFollow('unfollow',${f.id})">Unfollow</button>`
    : `<button class="ghost sm" onclick="actFollow('follow',${f.id})">Follow back</button>`;
  return `<tr>
    <td><div class="fu-cell">
      ${f.avatar ? `<img class="avatar" src="${esc(safeMediaUrl(f.avatar))}" referrerpolicy="no-referrer" alt="">` : `<span class="wb-avatar-fallback" style="width:36px;height:36px;flex:0 0 36px;font-size:15px" aria-hidden="true">${esc((f.nickname || "Use").slice(0, 1))}</span>`}
      <div><div><b>${esc(f.nickname)}</b></div>${f.signature ? `<div class="fu-sign">${esc(f.signature)}</div>` : ""}</div>
    </div></td>
    <td>${rel}</td>
    <td class="acttd">${act}</td>
  </tr>`;
}
async function syncFollows(direction) {
  if (PLATFORM === "xhs") { toast(XHS_FOLLOW_NA, "info", 6000); return; }
  if (!HUB_ACC) { toast("Please select an account first", "err"); return; }
  let job = null;
  try {
    await withBusy(evtBtn(), "Starting", async () => {
      job = await api(`/api/accounts/${HUB_ACC}/follows/sync-jobs?direction=${direction}`, { method: "POST" });
    });
  } catch (e) { toast("Sync failed:" + e.message, "err"); return; }
  renderFollowSyncStatus(direction, job);
  toast(job.status === "queued" ? "Sync task created" : "Sync task is running", "info");
  pollFollowSync(direction, job.id);
}
async function cancelFollowSync(direction) {
  const jobId = FOLLOW_JOB_IDS[direction]; if (!jobId) return;
  try {
    const job = await api(`/api/follow-sync-jobs/${encodeURIComponent(jobId)}/cancel`, { method: "POST" });
    renderFollowSyncStatus(direction, job);
  } catch (e) { toast("Cancel failed:" + e.message, "err"); }
}
async function actFollow(action, edgeId) {
  // Get the target info of the row's follow edge (taken from the rendered list)
  const accountId = HUB_ACC;
  const dir = HUB_TAB === "fans" ? "fan" : "following";
  let edge = null;
  try { edge = await api(`/api/follows/${edgeId}?account_id=${accountId}`); } catch (e) {}
  if (HUB_ACC !== accountId) return;
  if (!edge) { toast("User not found, please resync", "err"); return; }
  const label = action === "unfollow" ? "Unfollow" : "Follow back";
  // Keep the confirmation flow usable in lightweight/offline embeds where
  // the optional transport-matrix module has not been loaded yet.
  const route = typeof transportRoute === "function"
    ? transportRoute("douyin", "follow_write") : null;
  const routeHint = route?.effective_mode === "api"
    ? "Will run via this account's standalone API session without opening a browser."
    : route?.effective_mode === "hybrid"
      ? "Will run via the account's dedicated API session first; falls back to the account browser only when explicitly rejected."
      : "Will run in the account's own browser profile.";
  if (!await uiConfirm({ title: label + "Confirm", message: `Confirm action on "${edge.nickname}」${label}?${routeHint}`, danger: action === "unfollow" })) return;
  if (HUB_ACC !== accountId) { toast("Account switched; this operation has been cancelled", "info"); return; }
  await withBusy(evtBtn(), label + "Medium", async () => {
    try {
      const result = await api("/api/account-actions", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ account_id: +accountId, action, target_uid: edge.uid, target_sec_uid: edge.sec_uid || "", target_nick: edge.nickname, run_now: true })
      });
      toast(result.ran ? `${label}Success ${transportSourceSuffix(result.method)}` : `Task #${result.id} Kept: ${result.execution_error || "Waiting for queue execution"}`, result.ran ? "ok" : "info", 6000);
    } catch (e) { toast(label + "Failed:" + e.message, "err"); }
  });
  if (HUB_ACC === accountId) refreshFollows(dir);
}
