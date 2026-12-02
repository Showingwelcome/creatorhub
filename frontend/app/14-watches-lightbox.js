// 14-watches-lightbox.js — Standalone danmaku monitor, standalone comment monitor, and post gallery/video preview lightbox.
// ─── Short-video danmaku monitor (standalone) ───
function danmakuWatchBaseName(w) {
  return w.title || w.aweme_id || (w.sec_uid || "").slice(0, 12);
}
function populateDanmakuFacets() {
  setFacetOptions("danmaku-watch-group", "All groups", DANMAKU_WATCHES.map(x => x.group_name));
  setFacetOptions("danmaku-watch-tag", "All tags", DANMAKU_WATCHES.flatMap(itemTags));
  populateWatchRecordSource("danmaku");
}
const selDanmakuWatch = new Set();
const DANMAKU_WATCH_CBS = '#danmaku-watch-table input[type="checkbox"][data-id]';
function danmakuWatchToggleOne(id, on) {
  on ? selDanmakuWatch.add(id) : selDanmakuWatch.delete(id);
  const cb = document.querySelector(`#danmaku-watch-table input[type="checkbox"][data-id="${id}"]`);
  cb?.closest("tr")?.classList.toggle("is-selected", !!on);
  updateDanmakuWatchSelBar();
}
function danmakuWatchToggleAll(on) {
  document.querySelectorAll(DANMAKU_WATCH_CBS).forEach(cb => {
    const id = +cb.dataset.id; if (!id) return;
    cb.checked = !!on;
    on ? selDanmakuWatch.add(id) : selDanmakuWatch.delete(id);
    cb.closest("tr")?.classList.toggle("is-selected", !!on);
  });
  updateDanmakuWatchSelBar();
}
function danmakuWatchSelAllToggle() {
  const ids = [...document.querySelectorAll(DANMAKU_WATCH_CBS)].map(cb => +cb.dataset.id).filter(Boolean);
  const allSel = ids.length > 0 && ids.every(id => selDanmakuWatch.has(id));
  danmakuWatchToggleAll(!allSel);
}
function danmakuWatchSelClear() {
  selDanmakuWatch.clear();
  document.querySelectorAll(DANMAKU_WATCH_CBS).forEach(cb => {
    cb.checked = false;
    cb.closest("tr")?.classList.remove("is-selected");
  });
  updateDanmakuWatchSelBar();
}
function updateDanmakuWatchSelBar() {
  const n = selDanmakuWatch.size;
  const ids = [...document.querySelectorAll(DANMAKU_WATCH_CBS)].map(cb => +cb.dataset.id).filter(Boolean);
  const selectedInView = ids.filter(id => selDanmakuWatch.has(id)).length;
  const allSel = ids.length > 0 && selectedInView === ids.length;
  const countEl = $("danmaku-watch-selcount"), bar = $("danmaku-watch-selbar");
  if (countEl) {
    countEl.textContent = (n && selectedInView !== n)
      ? `Selected ${n}  items (current view ${selectedInView}  items)`
      : `Selected ${n} items`;
  }
  if (bar) bar.style.display = n ? "inline-flex" : "none";
  const barWrap = bar?.closest?.(".wb-bulk-bar");
  if (barWrap) barWrap.hidden = !n;
  const btn = $("danmaku-watch-selall-btn");
  if (btn) { btn.textContent = allSel ? "Deselect all" : "Select all"; btn.disabled = ids.length === 0; }
  const sa = $("danmaku-watch-selall");
  if (sa) { sa.checked = allSel; sa.indeterminate = selectedInView > 0 && !allSel; sa.disabled = ids.length === 0; }
}
async function danmakuWatchBatchDelete() {
  if (!selDanmakuWatch.size) return;
  const ids = [...selDanmakuWatch];
  const btn = evtBtn();
  if (!await uiConfirm({
    title: "Bulk delete danmaku monitoring",
    message: `Are you sure you want to delete the selected $?{ids.length}  danmaku monitoring configs? Collected danmaku records will be kept and marked that the original task has been deleted.`,
    okText: "Delete",
    danger: true,
  })) return;
  await withBusy(btn, "Deleting…", async () => {
    try {
      const r = await api("/api/danmaku-watches/batch-delete", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids, with_records: false }),
      });
      toast(`Deleted ${r.deleted || 0}  danmaku monitors; danmaku records retained`, "ok");
      selDanmakuWatch.clear();
      await refreshDanmakuWatches();
      await refreshDanmaku(true);
    } catch (e) { toast("Bulk delete failed:" + e.message, "err"); }
  });
}
function danmakuWatchRow(w) {
  const base = esc(danmakuWatchBaseName(w));
  const source = w.mode === "creator" ? "Creator Center" : "Public videos";
  const error = w.last_error
    ? ' <span class="warn-ic" title="' + esc(w.last_error) + '">' + ic("i-info") + "</span>" : "";
  const avatar = w.avatar
    ? '<img class="avatar" src="' + esc(safeMediaUrl(w.avatar)) + '" referrerpolicy="no-referrer">' : "";
  const alias = w.alias ? '<div class="alias-line">' + esc(w.alias) + "</div>" : "";
  const interval = w.interval_seconds
    ? monitorIntervalText(w.interval_seconds)
    : "Follow global" + (w.effective_interval_seconds ? "（" + monitorIntervalText(w.effective_interval_seconds) + "）" : "");
  const scope = w.kind === "user"
    ? '<div class="mut" style="font-size:11px;margin-top:2px">' +
      (w.recent_works ? "Last " + w.recent_works + " " : "Global " + (w.effective_recent_works || "") + " ") +
      " · " + (w.recent_days ? "Last " + w.recent_days + " days" : "Global " + (w.effective_recent_days || "") + " days") +
      "</div>" : "";
  const selected = selDanmakuWatch.has(w.id);
  return '<tr' + (selected ? ' class="is-selected"' : '') + '>' +
    '<td class="task-check-cell"><label class="task-selection" title="Select this danmaku monitor"><input type="checkbox" data-id="' + w.id + '" aria-label="Select danmaku monitor ' + base + '" onchange="danmakuWatchToggleOne(' + w.id + ', this.checked)"' + (selected ? ' checked' : '') + '></label></td>' +
    '<td><div class="user-cell">' + avatar + '<div><span title="' + base + '">' + base + "</span>" + alias + scope + "</div></div></td>" +
    "<td>" + metaChips(w) + "</td>" +
    "<td>" + (w.kind === "video" ? "Per video" : "Account posts") + ' · <span class="mut">' + source + "</span></td>" +
    `<td class="num"><button type="button" class="ghost sm monitor-record-link" data-danmaku-records="${w.id}" onclick="showWatchRecords('danmaku',${w.id})">View logs <span>${fmtNum(w.danmaku_count || 0)}</span></button></td>` +
    '<td class="num">' + interval + "</td>" +
    '<td class="mut">' + (w.last_scan_at ? new Date(w.last_scan_at + "Z").toLocaleString() : "—") + error + autoRunHint(w.next_auto_run_at) + "</td>" +
    '<td><span class="pill ' + (w.enabled ? "active" : "paused") + '">' +
      (w.enabled ? "Monitoring" : "Paused") + "</span></td>" +
    '<td class="acttd">' +
      '<button class="ghost sm" onclick="scanDanmakuWatch(' + w.id + ')">Fetch Now</button>' +
      '<button class="ghost sm" onclick="editDanmakuWatch(' + w.id + ')">Edit</button>' +
      '<button class="ghost sm" onclick="toggleDanmakuWatch(' + w.id + ", " + (!w.enabled) + ')">' +
        (w.enabled ? "Pause" : "Enable") + "</button>" +
      '<button class="ghost sm danger" onclick="delDanmakuWatch(' + w.id + ')">' +
        ic("i-trash") + "Delete</button></td></tr>";
}
function renderDanmakuWatchRows() {
  const group = $("danmaku-watch-group") ? $("danmaku-watch-group").value : "";
  const tag = $("danmaku-watch-tag") ? $("danmaku-watch-tag").value : "";
  const status = $("danmaku-watch-status") ? $("danmaku-watch-status").value : "";
  const query = (($("danmaku-watch-search") && $("danmaku-watch-search").value) || "").trim().toLocaleLowerCase();
  const rows = DANMAKU_WATCHES.filter(w => {
    if (!matchesMeta(w, group, tag)) return false;
    if (status === "enabled" && !w.enabled) return false;
    if (status === "paused" && w.enabled) return false;
    if (status === "error" && !w.last_error) return false;
    if (!query) return true;
    return [danmakuWatchBaseName(w), w.alias, w.group_name, ...itemTags(w)]
      .join(" ").toLocaleLowerCase().includes(query);
  });
  if ($("danmaku-watch-filter-count")) {
    $("danmaku-watch-filter-count").textContent =
      "Show " + rows.length + " / " + DANMAKU_WATCHES.length;
  }
  $("danmaku-watch-table").innerHTML = rows.map(danmakuWatchRow).join("") ||
    empty(9, "No matching danmaku monitors", "i-msg",
          DANMAKU_WATCHES.length ? "Adjust filters" : "After adding a target, view danmaku monitor status here.", DANMAKU_WATCHES.length ? "" : "danmaku");
  updateDanmakuWatchSelBar();
}
async function addDanmakuWatch() {
  const btn = evtBtn() || document.querySelector('button[onclick="addDanmakuWatch()"]');
  if (btn?.disabled) return;
  await withBusy(btn, "Detecting", async () => {
  const normalizedTarget = await normalizeDanmakuTarget(null, { quiet: true, toastErrors: true });
  if (normalizedTarget === null) return;
  const url = $("d-w-url").value.trim();
  if (!url) { toast("Paste a video link / account profile / aweme_id", "err"); return; }
  const mode = $("d-w-mode").value;
  if (mode === "creator" && !$("d-w-acc").value) {
    toast("Creator Center mode requires selecting a creator account", "err"); return;
  }
  $("d-w-msg").textContent = "Parsing…";
  await withBusy(btn, "Parsing", async () => {
    try {
      await api("/api/danmaku-watches", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url_or_id: url, platform: PLATFORM, kind: $("d-w-kind").value, mode: PLATFORM === "douyin" ? mode : "public",
          account_id: $("d-w-acc").value ? +$("d-w-acc").value : null,
          interval_seconds: monitorIntervalSeconds("d-w-interval"),
          recent_works: +$("d-w-recent").value, recent_days: +$("d-w-days").value,
          max_scrolls: +$("d-w-depth").value, alias: $("d-w-alias").value.trim(),
          time_start_ms: Math.round(Math.max(0, +$("d-w-time-start").value || 0) * 1000),
          time_end_ms: Math.round(Math.max(0, +$("d-w-time-end").value || 0) * 1000),
          probe_step_seconds: +$("d-w-probe-step").value || 0,
          include_keywords: parseDanmakuKeywords($("d-w-include").value),
          exclude_keywords: parseDanmakuKeywords($("d-w-exclude").value),
          min_text_length: Math.max(0, +$("d-w-min-len").value || 0),
          max_text_length: Math.max(0, +$("d-w-max-len").value || 0),
          min_like_count: Math.max(0, +$("d-w-min-like").value || 0),
          max_records_per_scan: Math.max(0, +$("d-w-scan-cap").value || 0),
          max_records_total: Math.max(0, +$("d-w-total-cap").value || 0),
          group_name: getMetaValue("d-w-group").trim(),
          tags: parseTags(getMetaValue("d-w-tags")),
        }),
      });
      ["d-w-url", "d-w-alias", "d-w-include", "d-w-exclude"].forEach(id => $(id).value = "");
      ["d-w-time-start", "d-w-time-end", "d-w-min-len", "d-w-max-len", "d-w-min-like", "d-w-scan-cap", "d-w-total-cap"].forEach(id => $(id).value = "0");
      setMetaValue("d-w-group", ""); setMetaValue("d-w-tags", "");
      resetDanmakuTargetState();
      $("d-w-msg").textContent = "Added ✓";
      toast("Started monitoring bullet comments", "ok");
      globalThis.CreatorHubWorkbench?.completed?.("danmaku");
    } catch (e) {
      $("d-w-msg").textContent = "Failed: " + e.message;
      toast("Add failed:" + e.message, "err");
    }
  });
  refreshDanmakuWatches();
  });
}
async function refreshDanmakuWatches() {
  const isCurrent = beginViewRequest("danmaku-watches");
  if (!["douyin", "bilibili"].includes(PLATFORM)) return;
  const rows = await api("/api/danmaku-watches?platform=" + encodeURIComponent(PLATFORM));
  if (!isCurrent()) return;
  DANMAKU_WATCHES = rows;
  pruneSel(selDanmakuWatch, rows.map(w => w.id));
  populateDanmakuFacets();
  if ($("tb-danmaku")) $("tb-danmaku").textContent = rows.length;
  renderDanmakuWatchRows();
}
function onDanmakuSrc() {
  DANMAKU_SRC = $("danmaku-src").value;
  refreshDanmaku(true);
}
async function editDanmakuWatch(id) {
  const item = DANMAKU_WATCHES.find(x => x.id === id);
  if (!item) return;
  const intervalOptions = monitorIntervalOptions(item.interval_seconds || 0, true);
  const recentOptions = numericSelectOptions(item.recent_works || 0, [
    [0, "Follow global settings"], [3, "Last 3 posts"], [5, "Last 5 posts"],
    [10, "Last 10 posts"], [20, "Last 20 posts"], [50, "Last 50 posts"],
  ]);
  const dayOptions = numericSelectOptions(item.recent_days || 0, [
    [0, "Follow global settings"], [3, "Last 3 days"], [7, "Last 7 days"],
    [14, "Last 14 days"], [30, "Last 30 days"], [90, "Last 90 days"],
  ]);
  const depthOptions = numericSelectOptions(item.max_scrolls || 0, [
    [0, "Follow global settings"], [3, "Shallow"], [6, "Standard"], [12, "Deep"], [20, "Max"],
  ]);
  const probeOptions = numericSelectOptions(item.probe_step_seconds || 0, [
    [0, "Follow global settings"], [0.5, "Every 0.5 seconds"], [1, "Every 1 second"], [2, "Every 2 seconds"], [5, "Every 5 seconds"],
  ], " sec");
  const isUserKind = item.kind === "user";
  const showProbe = item.platform === "douyin" && item.mode !== "creator";
  const value = await new Promise(res => {
    _uiResolve = res; _uiCancelVal = null;
    _uiGetVal = () => ({
      interval_seconds: monitorIntervalSeconds("edw-interval"),
      recent_works: $("edw-recent") ? +$("edw-recent").value : (item.recent_works || 0),
      recent_days: $("edw-days") ? +$("edw-days").value : (item.recent_days || 0),
      max_scrolls: +$("edw-depth").value,
      time_start_ms: Math.round(Math.max(0, +$("edw-start").value || 0) * 1000),
      time_end_ms: Math.round(Math.max(0, +$("edw-end").value || 0) * 1000),
      probe_step_seconds: $("edw-probe") ? (+$("edw-probe").value || 0) : (item.probe_step_seconds || 0),
      include_keywords: parseDanmakuKeywords($("edw-include").value),
      exclude_keywords: parseDanmakuKeywords($("edw-exclude").value),
      min_text_length: Math.max(0, +$("edw-min-len").value || 0),
      max_text_length: Math.max(0, +$("edw-max-len").value || 0),
      min_like_count: Math.max(0, +$("edw-min-like").value || 0),
      max_records_per_scan: Math.max(0, +$("edw-scan-cap").value || 0),
      max_records_total: Math.max(0, +$("edw-total-cap").value || 0),
    });
    $("ui-body").innerHTML = `
      <fieldset class="monitor-config-group"><legend>Scan range</legend>
        <div class="row">
          <div><label class="field" for="edw-start">In-video start (sec)</label><input id="edw-start" type="number" min="0" step="0.1" value="${(item.time_start_ms || 0) / 1000}"></div>
          <div><label class="field" for="edw-end">In-video end (sec)</label><input id="edw-end" type="number" min="0" step="0.1" value="${(item.time_end_ms || 0) / 1000}"></div>
          ${showProbe ? `<div><label class="field" for="edw-probe">Timeline scan step size</label><select id="edw-probe">${probeOptions}</select></div>` : ""}
          <div><label class="field" for="edw-interval">Check frequency</label><select id="edw-interval">${intervalOptions}</select></div>
        </div>
      </fieldset>
      <fieldset class="monitor-config-group"><legend>${isUserKind ? "Account mode & capacity" : "Fetch depth & capacity"}</legend>
        <div class="row">
          ${isUserKind ? `<div><label class="field" for="edw-recent">Recent post count</label><select id="edw-recent">${recentOptions}</select></div>
          <div><label class="field" for="edw-days">Post Time Range</label><select id="edw-days">${dayOptions}</select></div>` : ""}
          <div><label class="field" for="edw-depth">${item.mode === "creator" ? "Creator Center pagination depth" : "Danmaku loading rounds"}</label><select id="edw-depth">${depthOptions}</select></div>
        </div>
        <div class="row">
          <div><label class="field" for="edw-scan-cap">Max items stored per round</label><input id="edw-scan-cap" type="number" min="0" value="${item.max_records_per_scan || 0}"></div>
          <div><label class="field" for="edw-total-cap">Total retention cap</label><input id="edw-total-cap" type="number" min="0" value="${item.max_records_total || 0}"></div>
          <div><label class="field" for="edw-min-like">Min likes</label><input id="edw-min-like" type="number" min="0" value="${item.min_like_count || 0}"></div>
        </div>
      </fieldset>
      <fieldset class="monitor-config-group"><legend>Content filtering</legend>
        <div class="row">
          <div><label class="field" for="edw-min-len">Min text length</label><input id="edw-min-len" type="number" min="0" max="200" value="${item.min_text_length || 0}"></div>
          <div><label class="field" for="edw-max-len">Max text length</label><input id="edw-max-len" type="number" min="0" max="200" value="${item.max_text_length || 0}"></div>
        </div>
        <div><label class="field" for="edw-include">Contains keywords</label><input id="edw-include" value="${esc((item.include_keywords || []).join(","))}" placeholder="Comma-separated; keep only if any item matches"></div>
        <div><label class="field" for="edw-exclude">Excluded keywords</label><input id="edw-exclude" value="${esc((item.exclude_keywords || []).join(","))}" placeholder="Comma-separated; discard if any item matches"></div>
      </fieldset>`;
    setupMonitorInterval("edw-interval", item.interval_seconds || 0, true);
    ["edw-interval", "edw-recent", "edw-days", "edw-depth", "edw-probe"].forEach(key => {
      const el = $(key); if (el) enhanceSelect(el);
    });
    if ($("edw-recent")) $("edw-recent").value = String(item.recent_works || 0);
    if ($("edw-days")) $("edw-days").value = String(item.recent_days || 0);
    $("edw-depth").value = String(item.max_scrolls || 0);
    if ($("edw-probe")) $("edw-probe").value = String(item.probe_step_seconds || 0);
    ["edw-interval", "edw-recent", "edw-days", "edw-depth", "edw-probe"].forEach(key => {
      const el = $(key); if (el && el._csSync) el._csSync();
    });
    _uiOpen("Edit danmaku monitoring", "The monitor target stays the same. Adjust the scrape scope, filter conditions, and capacity limit.", {
      okText: "Save changes", wide: true, icon: "i-captions",
      submit: value => api("/api/danmaku-watches/" + id, {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(value),
      }),
    });
  });
  if (value === null) return;
  toast("Danmaku monitoring configuration updated", "ok"); refreshDanmakuWatches(); refreshDanmaku();
}
async function scanDanmakuWatch(id) {
  const btn = evtBtn();
  toast("Fetching… loading video danmaku", "info", 7000);
  await withBusy(btn, "Fetching", async () => {
    try {
      const result = await api("/api/danmaku-watches/" + id + "/scan-now", { method: "POST" });
      toast("Danmaku scraping completed, added " + (result.new_danmaku ?? 0) + " items", "ok");
    } catch (e) { toast("Fetch failed:" + e.message, "err"); }
  });
  refreshDanmakuWatches(); refreshDanmaku();
}
async function toggleDanmakuWatch(id, on) {
  try {
    await api("/api/danmaku-watches/" + id, {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled: on }),
    });
    refreshDanmakuWatches();
  } catch (e) { toast("Operation failed:" + e.message, "err"); }
}
async function delDanmakuWatch(id) {
  if (!await uiConfirm({ title: "Delete danmaku monitor", message: "Delete only this monitoring config; captured danmaku records will be kept and marked as from a deleted task.",
                         okText: "Delete", danger: true })) return;
  try {
    await api("/api/danmaku-watches/" + id + "?with_records=false", { method: "DELETE" });
    selDanmakuWatch.delete(id);
    toast("Monitor deleted, danmaku records retained", "ok"); await refreshDanmakuWatches(); await refreshDanmaku(true);
  } catch (e) { toast("Failed to delete:" + e.message, "err"); }
}
function danmakuTime(ms) {
  const value = Math.max(0, Math.floor(ms || 0));
  const sec = Math.floor(value / 1000);
  const base = Math.floor(sec / 60) + ":" + String(sec % 60).padStart(2, "0");
  const fraction = value % 1000;
  return fraction ? base + "." + String(fraction).padStart(3, "0") : base;
}
function danmakuCapturedAt(value) {
  if (!value) return "—";
  const raw = String(value);
  const d = new Date(/[zZ]$/.test(raw) ? raw : raw + "Z");
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString() + "." + String(d.getMilliseconds()).padStart(3, "0");
}
function renderDanmakuPager(meta) {
  const pager = $("danmaku-pager");
  if (!pager) return;
  const total = Math.max(0, Number(meta && meta.total || 0));
  const pageSize = Math.max(1, Number(meta && meta.page_size || DANMAKU_PAGE_SIZE));
  const pages = Math.max(1, Number(meta && meta.pages || Math.ceil(total / pageSize) || 1));
  const page = Math.max(1, Number(meta && meta.page || DANMAKU_PAGE));
  DANMAKU_TOTAL = total;
  DANMAKU_PAGE_SIZE = pageSize;
  DANMAKU_PAGE = page;
  if ($("danmaku-page-size")) $("danmaku-page-size").value = String(pageSize);
  if ($("danmaku-page-input")) {
    $("danmaku-page-input").value = String(page);
    $("danmaku-page-input").max = String(pages);
  }
  $("danmaku-page-info").textContent = "No. " + page + " / " + pages + " Page · of " + fmtNum(total) + " items";
  if ($("danmaku-first")) $("danmaku-first").disabled = page <= 1;
  $("danmaku-prev").disabled = page <= 1;
  $("danmaku-next").disabled = page >= pages;
  if ($("danmaku-last")) $("danmaku-last").disabled = page >= pages;
  pager.hidden = total <= pageSize;
}
async function refreshDanmaku(resetPage = false) {
  const isCurrent = beginViewRequest("danmaku");
  if (!["douyin", "bilibili"].includes(PLATFORM) || !$("danmaku-table")) return;
  const load = prepareWatchRecordLoad("danmaku", resetPage); if (!load) return;
  const params = new URLSearchParams({
    platform: PLATFORM, page: String(DANMAKU_PAGE),
    page_size: String(DANMAKU_PAGE_SIZE), paginate: "true",
  });
  if (DANMAKU_SRC) params.set("watch_id", DANMAKU_SRC);
  for (const [key, value] of Object.entries(load.bounds)) params.set(key, value);
  const query = ($("danmaku-query") && $("danmaku-query").value || "").trim();
  const start = +(($('danmaku-time-start') && $('danmaku-time-start').value) || 0);
  const end = +(($('danmaku-time-end') && $('danmaku-time-end').value) || 0);
  if (query) params.set("q", query);
  if (start > 0) params.set("min_video_time_ms", String(Math.round(start * 1000)));
  if (end > 0) params.set("max_video_time_ms", String(Math.round(end * 1000)));
  params.set("sort", ($("danmaku-sort") && $("danmaku-sort").value) || "captured_desc");
  let payload;
  try { payload = await api("/api/danmaku?" + params.toString()); }
  catch (e) { if (isCurrent()) watchRecordLoadError("danmaku", e, load.clear); return; }
  if (!isCurrent()) return;
  const meta = Array.isArray(payload)
    ? { items: payload, total: payload.length, page: 1, page_size: DANMAKU_PAGE_SIZE,
        pages: Math.max(1, Math.ceil(payload.length / DANMAKU_PAGE_SIZE)) }
    : (payload || {});
  const pages = Math.max(1, Number(meta.pages || 1));
  if (DANMAKU_PAGE > pages) {
    DANMAKU_PAGE = pages;
    return refreshDanmaku();
  }
  const rows = Array.isArray(meta.items) ? meta.items : [];
  cacheWatchRecordSources("danmaku", meta, rows);
  if ($("danmaku-filter-count")) {
    $("danmaku-filter-count").textContent = `Show ${rows.length} / ${Number(meta.total || rows.length)}`;
  }
  $("danmaku-table").innerHTML = rows.map(r => '<tr>' +
    '<td class="watch-record-main"><div class="watch-record-text">' + esc(r.text || "") + "</div>" + watchRecordSourceMarkup("danmaku", r) + "</td>" +
    '<td class="mut watch-record-user" data-label="Users" title="' + esc(r.user_id || "") + '">' +
      esc(r.user_nickname || (r.user_id ? "User ID " + r.user_id : "Users")) + "</td>" +
    '<td class="num watch-record-point" data-label="In-video time"><code>' + danmakuTime(r.video_time_ms) + "</code></td>" +
    '<td class="watch-record-channel" data-label="Acquisition channel">' + (r.source === "creator" ? "Creator Center" : r.source === "public" ? "Play page" : "Not recorded") + "</td>" +
    '<td class="watch-record-time">' + watchRecordTimeMarkup("danmaku", r) + "</td>" +
    '<td class="acttd watch-record-actions"><button class="ghost sm danger" onclick="deleteDanmaku(' + r.id + ')" aria-label="Delete this danmaku">' +
      ic("i-trash") + "Delete</button></td></tr>").join("") ||
    empty(6, "No danmaku", "i-msg", "After adding a danmaku monitor, danmaku with video timestamps will appear here");
  renderDanmakuPager(meta);
}
function danmakuPageCount() {
  return Math.max(1, Math.ceil(DANMAKU_TOTAL / DANMAKU_PAGE_SIZE));
}
function goDanmakuPage(page) {
  const pages = danmakuPageCount();
  const target = page <= 0 ? pages : Math.min(pages, Math.max(1, Math.round(Number(page) || 1)));
  if (target === DANMAKU_PAGE) return;
  DANMAKU_PAGE = target;
  refreshDanmaku();
}
function changeDanmakuPage(delta) {
  goDanmakuPage(DANMAKU_PAGE + Number(delta || 0));
}
function jumpDanmakuPage() {
  const input = $("danmaku-page-input");
  const value = input ? Number(input.value) : 1;
  if (!Number.isFinite(value) || value < 1) {
    if (input) { input.value = String(DANMAKU_PAGE); input.focus(); }
    return;
  }
  goDanmakuPage(value);
}
function handleDanmakuPageInput(event) {
  if (event && event.key === "Enter") {
    event.preventDefault();
    jumpDanmakuPage();
  }
}
function setDanmakuPageSize() {
  const value = +(($('danmaku-page-size') && $('danmaku-page-size').value) || 10);
  DANMAKU_PAGE_SIZE = [10, 20, 50, 100, 200].includes(value) ? value : 10;
  DANMAKU_PAGE = 1;
  refreshDanmaku();
}
async function deleteDanmaku(id) {
  if (!await uiConfirm({ title: "Delete danmaku records", message: "Are you sure you want to delete this bullet comment record?", okText: "Delete", danger: true })) return;
  try { await api("/api/danmaku/" + id, { method: "DELETE" }); toast("Danmaku record deleted", "ok"); refreshDanmaku(); }
  catch (e) { toast("Failed to delete:" + e.message, "err"); }
}
async function clearDanmaku() {
  if (!await uiConfirm({ title: "Clear Danmaku", message: "Clear all danmaku records?",
                         okText: "Clear All", danger: true })) return;
  try {
    const result = await api("/api/danmaku?platform=" + encodeURIComponent(PLATFORM), { method: "DELETE" });
    toast("Cleared " + result.deleted + " danmaku comments", "ok");
    refreshDanmaku(); refreshDanmakuWatches();
  } catch (e) { toast("Failed to clear:" + e.message, "err"); }
}

// ─── Comment monitoring (standalone) ───
const SRC = { public: "Public", creator: "Creator Center" };
async function addWatch() {
  const btn = evtBtn() || document.querySelector('button[onclick="addWatch()"]');
  if (btn?.disabled) return;
  await withBusy(btn, "Detecting", async () => {
  const normalizedTarget = await normalizeWatchTarget(null, { quiet: true, toastErrors: true });
  if (normalizedTarget === null) return;
  const url_or_id = $("w-url").value.trim();
  if (!url_or_id) { toast("Please paste a post link / account profile / ID", "err"); return; }
  const kind = $("w-kind").value;
  const mode = PLATFORM === "douyin" && kind !== "video" ? $("w-mode").value : "public";
  if (mode === "creator" && !$("w-acc").value) {
    toast("Creator Center mode requires a Douyin account that has completed creator login", "err"); return;
  }
  if (WATCH_ACCOUNT_REQUIRED.includes(PLATFORM) && !$("w-acc").value) {
    const platformName = PF_NAME[PLATFORM] || "Current platform";
    const available = ACCOUNTS.filter(a => a.status === "active" && (a.has_storage || a.has_creator));
    if (!available.length) { toast("Please complete this in \"Account Matrix\" first" + platformName + "Log in", "err"); switchTab("accounts"); return; }
    toast(platformName + "Comment monitoring requires a logged-in account", "err"); return;
  }
  $("w-msg").textContent = "Parsing…";
  await withBusy(btn, "Parsing", async () => {
    try {
      await api("/api/comment-watches", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url_or_id, platform: PLATFORM, kind,
          mode,
          account_id: PLATFORM === "shipinhao" ? null : ($("w-acc").value ? +$("w-acc").value : null),
          interval_seconds: monitorIntervalSeconds("w-interval"),
          recent_works: kind === "video" ? 0 : +$("w-recent").value,
          recent_days: kind === "video" ? 0 : +$("w-days").value,
          max_scrolls: +$("w-depth").value,
          alias: $("w-alias").value.trim(), group_name: getMetaValue("w-group").trim(),
          tags: parseTags(getMetaValue("w-tags")),
        }),
      });
      ["w-url", "w-alias"].forEach(id => $(id).value = "");
      setMetaValue("w-group", ""); setMetaValue("w-tags", "");
      resetWatchTargetState();
      $("w-msg").textContent = "Added ✓"; toast("Started monitoring comments", "ok");
      globalThis.CreatorHubWorkbench?.completed?.("comments");
    } catch (e) { $("w-msg").textContent = "Failed: " + e.message; toast("Add failed:" + e.message, "err"); }
  });
  refreshWatches();
  });
}
const selWatch = new Set();
const WATCH_CBS = '#watch-table input[type="checkbox"][data-id]';
function watchToggleOne(id, on) {
  on ? selWatch.add(id) : selWatch.delete(id);
  const cb = document.querySelector(`#watch-table input[type="checkbox"][data-id="${id}"]`);
  cb?.closest("tr")?.classList.toggle("is-selected", !!on);
  updateWatchSelBar();
}
function watchToggleAll(on) {
  document.querySelectorAll(WATCH_CBS).forEach(cb => {
    const id = +cb.dataset.id; if (!id) return;
    cb.checked = !!on;
    on ? selWatch.add(id) : selWatch.delete(id);
    cb.closest("tr")?.classList.toggle("is-selected", !!on);
  });
  updateWatchSelBar();
}
function watchSelAllToggle() {
  const ids = [...document.querySelectorAll(WATCH_CBS)].map(cb => +cb.dataset.id).filter(Boolean);
  const allSel = ids.length > 0 && ids.every(id => selWatch.has(id));
  watchToggleAll(!allSel);
}
function watchSelClear() {
  selWatch.clear();
  document.querySelectorAll(WATCH_CBS).forEach(cb => {
    cb.checked = false;
    cb.closest("tr")?.classList.remove("is-selected");
  });
  updateWatchSelBar();
}
function updateWatchSelBar() {
  const n = selWatch.size;
  const ids = [...document.querySelectorAll(WATCH_CBS)].map(cb => +cb.dataset.id).filter(Boolean);
  const selectedInView = ids.filter(id => selWatch.has(id)).length;
  const allSel = ids.length > 0 && selectedInView === ids.length;
  const countEl = $("watch-selcount"), bar = $("watch-selbar");
  if (countEl) {
    countEl.textContent = (n && selectedInView !== n)
      ? `Selected ${n}  items (current view ${selectedInView}  items)`
      : `Selected ${n} items`;
  }
  if (bar) bar.style.display = n ? "inline-flex" : "none";
  const barWrap = bar?.closest?.(".wb-bulk-bar");
  if (barWrap) barWrap.hidden = !n;
  const btn = $("watch-selall-btn");
  if (btn) { btn.textContent = allSel ? "Deselect all" : "Select all"; btn.disabled = ids.length === 0; }
  const sa = $("watch-selall");
  if (sa) { sa.checked = allSel; sa.indeterminate = selectedInView > 0 && !allSel; sa.disabled = ids.length === 0; }
}
async function watchBatchDelete() {
  if (!selWatch.size) return;
  const ids = [...selWatch];
  const btn = evtBtn();
  if (!await uiConfirm({
    title: "Bulk delete comment monitoring",
    message: `Are you sure you want to delete the selected $?{ids.length}  comment monitoring configurations? Fetched comment records will be kept and marked that the original task has been deleted.`,
    okText: "Delete",
    danger: true,
  })) return;
  await withBusy(btn, "Deleting…", async () => {
    try {
      const r = await api("/api/comment-watches/batch-delete", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids, with_comments: false }),
      });
      toast(`Deleted ${r.deleted || 0}  comment monitors; comment records kept`, "ok");
      selWatch.clear();
      await refreshWatches();
      await refreshComments(true);
    } catch (e) { toast("Bulk delete failed:" + e.message, "err"); }
  });
}
function watchRow(w) {
  const base = esc(watchBaseName(w));
  const isNotePlatform = w.platform === "xhs" || w.platform === "rednote";
  const kindLabel = w.kind === "video" ? (isNotePlatform ? "Note" : "Video") : (isNotePlatform ? "Creator" : "Account");
  const srcLabel = isNotePlatform ? "Public" : (SRC[w.mode] || w.mode);
  const selected = selWatch.has(w.id);
  return `<tr${selected ? ' class="is-selected"' : ""}>
    <td class="task-check-cell"><label class="task-selection" title="Select this comment monitor"><input type="checkbox" data-id="${w.id}" aria-label="Select comment monitor ${base}" onchange="watchToggleOne(${w.id}, this.checked)"${selected ? " checked" : ""}></label></td>
    <td><div class="user-cell">${w.avatar ? `<img class="avatar" src="${esc(safeMediaUrl(w.avatar))}" referrerpolicy="no-referrer">` : `<span class="wb-avatar-fallback" style="width:30px;height:30px;flex:0 0 30px;font-size:13px;border-radius:50%" aria-hidden="true">${esc((watchBaseName(w) || "Comment").slice(0, 1))}</span>`}<div><span title="${base}">${base}</span>${w.alias ? `<div class="alias-line" title="${esc(w.alias)}">${esc(w.alias)}</div>` : ""}</div></div></td>
    <td>${metaChips(w)}</td>
    <td>${kindLabel} · <span class="mut">${srcLabel}</span></td>
    <td class="num"><button type="button" class="ghost sm monitor-record-link" data-comment-records="${w.id}" onclick="showWatchRecords('comment',${w.id})">View logs <span>${fmtNum(w.comment_count || 0)}</span></button></td>
    <td class="num">${monitorIntervalText(w.interval_seconds)}
      ${w.kind === "user" && (w.recent_works || w.recent_days) ? `<div class="mut" style="font-size:11px">${w.recent_works ? `Last ${w.recent_works} ` : "Global content count"} · ${w.recent_days ? `${w.recent_days} days` : "Global days"}</div>` : ""}</td>
    <td class="mut">${w.last_scan_at ? new Date(w.last_scan_at + "Z").toLocaleString() : "—"}${w.last_error ? ` <span class="warn-ic" title="${esc(w.last_error)}">${ic("i-info")}</span>` : ""}${autoRunHint(w.next_auto_run_at)}</td>
    <td><span class="pill ${w.enabled ? "active" : "paused"}">${w.enabled ? "Monitoring" : "Paused"}</span></td>
    <td class="acttd">
      <button class="ghost sm" onclick="scanWatch(${w.id})">Fetch Now</button>
      <button class="ghost sm" onclick="editWatchMeta(${w.id})">Edit</button>
      <button class="ghost sm" onclick="toggleWatch(${w.id}, ${!w.enabled})">${w.enabled ? "Pause" : "Enable"}</button>
      <button class="ghost sm danger" onclick="delWatch(${w.id})">${ic("i-trash")}Delete</button>
    </td></tr>`;
}
function renderWatchRows() {
  const groupName = $("watch-group") ? $("watch-group").value : "";
  const tag = $("watch-tag") ? $("watch-tag").value : "";
  const status = $("watch-status") ? $("watch-status").value : "";
  const query = (($("watch-search") && $("watch-search").value) || "").trim().toLocaleLowerCase();
  const rows = WATCHES.filter(w => {
    if (!matchesMeta(w, groupName, tag)) return false;
    if (status === "enabled" && !w.enabled) return false;
    if (status === "paused" && w.enabled) return false;
    if (status === "error" && !w.last_error) return false;
    if (!query) return true;
    return [watchBaseName(w), w.alias, w.group_name, ...itemTags(w)]
      .join(" ").toLocaleLowerCase().includes(query);
  });
  if ($("watch-filter-count")) $("watch-filter-count").textContent = `Show ${rows.length} / ${WATCHES.length}`;
  $("watch-table").innerHTML = rows.map(watchRow).join("")
    || empty(9, "No matching comment monitors", "i-msg", WATCHES.length ? "Adjust groups, tags, or search criteria" : "Add posts or accounts to start collecting new comments.", WATCHES.length ? "" : "comments");
  updateWatchSelBar();
}
async function refreshWatches() {
  const isCurrent = beginViewRequest("watches");
  const ws = await api("/api/comment-watches?platform=" + PLATFORM);
  if (!isCurrent()) return;
  WATCHES = ws; pruneSel(selWatch, ws.map(w => w.id)); populateWatchFacets(); populateCommentSrc();
  if ($("tb-watch")) $("tb-watch").textContent = ws.length;
  renderWatchRows();
}
async function editWatchMeta(id) {
  const item = watchById(id); if (!item) return;
  const allAccounts = ACCOUNTS.filter(a => a.platform === item.platform && a.status !== "invalid");
  const canCreator = item.platform === "douyin" && item.kind === "user";
  const buildWatchAccountOptions = (modeVal) => {
    const creatorOnly = canCreator && modeVal === "creator";
    const list = creatorOnly ? allAccounts.filter(a => a.has_creator) : _preferCrawlAccounts(allAccounts);
    const ph = creatorOnly
      ? (list.length ? "Select a creator account (required)" : "No creator account; please log in as a creator first")
      : (item.account_id ? "Keep current binding" : "No account specified");
    return accOptions(list, ph, { preferCrawler: !creatorOnly });
  };
  const initialMode = canCreator ? (item.mode || "public") : "public";
  const intervalOptions = monitorIntervalOptions(item.interval_seconds || 600);
  const recentOptions = numericSelectOptions(item.recent_works || 0, [
    [0, "Follow global settings"], [3, "Last 3 posts"], [5, "Last 5 posts"],
    [10, "Last 10 posts"], [20, "Last 20 posts"], [50, "Last 50 posts"],
  ]);
  const dayOptions = numericSelectOptions(item.recent_days || 0, [
    [0, "Follow global settings"], [3, "Last 3 days"], [7, "Last 7 days"],
    [14, "Last 14 days"], [30, "Last 30 days"], [90, "Last 90 days"],
  ]);
  const depthOptions = numericSelectOptions(item.max_scrolls || 0, [
    [0, "Follow global settings"], [3, "Shallow crawl"], [6, "Standard scraping"],
    [12, "Deep scraping"], [20, "Max scrape"],
  ]);
  const value = await new Promise(res => {
    _uiResolve = res; _uiCancelVal = null;
    _uiGetVal = () => ({
      alias: $("ew-alias").value.trim(),
      group_name: getMetaValue("ew-group").trim(),
      tags: parseTags(getMetaValue("ew-tags")),
      interval_seconds: monitorIntervalSeconds("ew-interval"),
      account_id: item.platform === "shipinhao"
        ? null
        : ($("ew-account") && $("ew-account").value ? +$("ew-account").value : null),
      mode: $("ew-mode") ? $("ew-mode").value : "public",
      recent_works: $("ew-recent") ? +$("ew-recent").value : item.recent_works || 0,
      recent_days: $("ew-days") ? +$("ew-days").value : item.recent_days || 0,
      max_scrolls: $("ew-depth") ? +$("ew-depth").value : item.max_scrolls || 0,
    });
    $("ui-body").innerHTML = `
      <fieldset class="monitor-config-group">
        <legend>Labeling & categorization</legend>
        <div><label class="field" for="ew-alias">Manage aliases</label>
          <input id="ew-alias" maxlength="60" value="${esc(item.alias || "")}" placeholder="For quick identification"></div>
        <div class="row">
          <div><label class="field" for="ew-group">Group</label><input id="ew-group" data-meta-combo="group"></div>
          <div><label class="field" for="ew-tags">Tags</label><input id="ew-tags" data-meta-combo="tags"></div>
        </div>
      </fieldset>
      <fieldset class="monitor-config-group">
        <legend>Fetch strategy</legend>
        <div class="row">
          <div><label class="field" for="ew-interval">Fetch frequency</label>
            <select id="ew-interval">${intervalOptions}</select></div>
          ${item.platform === "shipinhao"
            ? ""
            : `<div><label class="field" for="ew-account">Fetch account</label><select id="ew-account">${buildWatchAccountOptions(initialMode)}</select></div>`}
        </div>
        ${canCreator ? `<div><label class="field" for="ew-mode">Comment source</label>
          <select id="ew-mode"><option value="public">Public comment section</option><option value="creator">Creator Center (own accounts only)</option></select></div>` : ""}
        ${item.kind === "user" ? `<div class="row">
          <div><label class="field" for="ew-recent">Check recent post count</label><select id="ew-recent">${recentOptions}</select></div>
          <div><label class="field" for="ew-days">Post Time Range</label><select id="ew-days">${dayOptions}</select></div>
        </div>` : ""}
        ${item.platform === "xhs" ? "" : `<div><label class="field" for="ew-depth">Comment section crawl depth</label>
          <select id="ew-depth">${depthOptions}</select></div>`}
      </fieldset>`;
    enhanceMetaControl($("ew-group"), "group"); enhanceMetaControl($("ew-tags"), "tags");
    setMetaValue("ew-group", item.group_name || ""); setMetaValue("ew-tags", itemTags(item).join(","));
    setupMonitorInterval("ew-interval", item.interval_seconds || 600);
    if ($("ew-account")) $("ew-account").value = item.account_id ? String(item.account_id) : "";
    if ($("ew-mode")) {
      $("ew-mode").value = initialMode;
      $("ew-mode").addEventListener("change", () => {
        const accSel = $("ew-account");
        if (!accSel) return;
        const prev = accSel.value;
        const m = $("ew-mode").value;
        accSel.innerHTML = buildWatchAccountOptions(m);
        if ([...accSel.options].some(o => o.value === prev)) accSel.value = prev;
        else if (m === "creator" && accSel.options.length > 1) accSel.value = accSel.options[1].value;
        accSel._csSync?.();
      });
    }
    if ($("ew-recent")) $("ew-recent").value = String(item.recent_works || 0);
    if ($("ew-days")) $("ew-days").value = String(item.recent_days || 0);
    if ($("ew-depth")) $("ew-depth").value = String(item.max_scrolls || 0);
    ["ew-interval", "ew-account", "ew-mode", "ew-recent", "ew-days", "ew-depth"]
      .forEach(key => { const el = $(key); if (el) enhanceSelect(el); });
    _uiOpen("Edit comment monitoring", "The monitor target stays the same. To monitor a different work or creator, please create a new comment monitor.", {
      okText: "Save changes", wide: true, icon: "i-msg",
      submit: value => api("/api/comment-watches/" + id, {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(value),
      }),
    });
  });
  if (value === null) return;
  toast("Comment monitoring settings updated", "ok"); refreshWatches(); refreshComments();
}
async function scanWatch(id) {
  const btn = evtBtn();
  toast("Fetching… pulling comment section", "info", 7000);
  await withBusy(btn, "Fetching", async () => {
    try { const r = await api("/api/comment-watches/" + id + "/scan-now", { method: "POST" }); toast(`Comment scraping complete, added ${r.new_comments ?? 0} items`, "ok"); }
    catch (e) { toast("Fetch failed:" + e.message, "err"); }
  });
  refreshWatches(); refreshComments();
}
async function toggleWatch(id, on) { try { await api("/api/comment-watches/" + id, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ enabled: on }) }); refreshWatches(); } catch (e) { toast("Operation failed:" + e.message, "err"); } }
async function delWatch(id) {
  if (!await uiConfirm({ title: "Delete comment monitor", message: "Delete only this monitoring config; captured comment records will be kept and marked as from a deleted task.", okText: "Delete", danger: true })) return;
  try {
    await api("/api/comment-watches/" + id + "?with_comments=false", { method: "DELETE" });
    selWatch.delete(id);
    toast("Monitor deleted, comment records retained", "ok"); await refreshWatches(); await refreshComments(true);
  } catch (e) { toast("Failed to delete:" + e.message, "err"); }
}

function renderCommentPager(meta) {
  const pager = $("comment-pager");
  if (!pager) return;
  const total = Math.max(0, Number(meta && meta.total || 0));
  const pageSize = Math.max(1, Number(meta && meta.page_size || COMMENT_PAGE_SIZE));
  const pages = Math.max(1, Number(meta && meta.pages || Math.ceil(total / pageSize) || 1));
  const page = Math.max(1, Number(meta && meta.page || COMMENT_PAGE));
  COMMENT_TOTAL = total;
  COMMENT_PAGE_SIZE = pageSize;
  COMMENT_PAGE = page;
  if ($("comment-page-size")) $("comment-page-size").value = String(pageSize);
  if ($("comment-page-input")) {
    $("comment-page-input").value = String(page);
    $("comment-page-input").max = String(pages);
  }
  if ($("comment-page-info")) $("comment-page-info").textContent =
    "No. " + page + " / " + pages + " Page · of " + fmtNum(total) + " items";
  if ($("comment-first")) $("comment-first").disabled = page <= 1;
  if ($("comment-prev")) $("comment-prev").disabled = page <= 1;
  if ($("comment-next")) $("comment-next").disabled = page >= pages;
  if ($("comment-last")) $("comment-last").disabled = page >= pages;
  pager.hidden = total <= pageSize;
}
function commentPageCount() {
  return Math.max(1, Math.ceil(COMMENT_TOTAL / COMMENT_PAGE_SIZE));
}
function goCommentPage(page) {
  const pages = commentPageCount();
  const target = page <= 0 ? pages : Math.min(pages, Math.max(1, Math.round(Number(page) || 1)));
  if (target === COMMENT_PAGE) return;
  COMMENT_PAGE = target;
  refreshComments();
}
function changeCommentPage(delta) { goCommentPage(COMMENT_PAGE + Number(delta || 0)); }
function jumpCommentPage() {
  const input = $("comment-page-input");
  const value = input ? Number(input.value) : 1;
  if (!Number.isFinite(value) || value < 1) {
    if (input) { input.value = String(COMMENT_PAGE); input.focus(); }
    return;
  }
  goCommentPage(value);
}
function handleCommentPageInput(event) {
  if (event && event.key === "Enter") { event.preventDefault(); jumpCommentPage(); }
}
function setCommentPageSize() {
  const value = +(($('comment-page-size') && $('comment-page-size').value) || 10);
  COMMENT_PAGE_SIZE = [10, 20, 50, 100, 200].includes(value) ? value : 10;
  COMMENT_PAGE = 1;
  refreshComments();
}
async function refreshComments(resetPage = false) {
  const isCurrent = beginViewRequest("comments");
  const load = prepareWatchRecordLoad("comment", resetPage); if (!load) return;
  const params = new URLSearchParams({
    platform: PLATFORM, page: String(COMMENT_PAGE),
    page_size: String(COMMENT_PAGE_SIZE), paginate: "true",
  });
  if (COMMENT_SRC) params.set("watch_id", COMMENT_SRC);
  for (const [key, value] of Object.entries(load.bounds)) params.set(key, value);
  if (COMMENT_GROUP) params.set("group_name", COMMENT_GROUP);
  if (COMMENT_TAG) params.set("tag", COMMENT_TAG);
  const query = (($('comment-query') && $('comment-query').value) || "").trim();
  const ipLabel = (($('comment-ip-label') && $('comment-ip-label').value) || "").trim();
  const replyType = ($('comment-type') && $('comment-type').value) || "";
  const minLikes = +(($('comment-min-likes') && $('comment-min-likes').value) || 0);
  if (query) params.set("q", query);
  if (ipLabel) params.set("ip_label", ipLabel);
  if (replyType) params.set("reply_type", replyType);
  if (Number.isFinite(minLikes) && minLikes > 0) params.set("min_like_count", String(Math.floor(minLikes)));
  params.set("sort", ($('comment-sort') && $('comment-sort').value) || "captured_desc");
  let payload;
  try { payload = await api("/api/comments?" + params.toString()); }
  catch (e) { if (isCurrent()) watchRecordLoadError("comment", e, load.clear); return; }
  if (!isCurrent()) return;
  const meta = Array.isArray(payload)
    ? { items: payload, total: payload.length, page: 1, page_size: COMMENT_PAGE_SIZE,
        pages: Math.max(1, Math.ceil(payload.length / COMMENT_PAGE_SIZE)) }
    : (payload || {});
  const pages = Math.max(1, Number(meta.pages || 1));
  if (COMMENT_PAGE > pages) { COMMENT_PAGE = pages; return refreshComments(); }
  const rows = Array.isArray(meta.items) ? meta.items : [];
  cacheWatchRecordSources("comment", meta, rows);
  if ($("comment-filter-count")) $("comment-filter-count").textContent =
    `Show ${rows.length} / ${Number(meta.total || rows.length)}`;
  $("comment-table").innerHTML = rows.map(r => {
    return `<tr>
    <td class="watch-record-check"><label class="watch-record-selection" title="Select this comment"><input type="checkbox" data-id="${r.id}" aria-label="Select this comment" onchange="commentToggleOne(${r.id}, this.checked)" ${selComment.has(r.id) ? "checked" : ""}></label></td>
    <td class="watch-record-main"><div class="watch-record-text">${r.is_reply ? '<span class="mut">Reply · </span>' : ""}${esc(r.text || "")}</div>${watchRecordSourceMarkup("comment", r)}</td>
    <td class="mut comment-user watch-record-user" data-label="Users"><div>${esc(r.user_nickname || "")}${r.ip_label ? ` · ${esc(r.ip_label)}` : ""}</div>${r.user_sec_uid ? `<div class="comment-user-sec" title="${esc(r.user_sec_uid)}">sec_uid: ${esc(r.user_sec_uid)}</div>` : ""}</td>
    <td class="mut num watch-record-likes" data-label="Likes">${fmtNum(r.like_count)}</td>
    <td class="watch-record-time">${watchRecordTimeMarkup("comment", r)}</td>
    <td class="acttd watch-record-actions"><button class="ghost sm danger" onclick="delComment(${r.id})">${ic("i-trash")}Delete</button></td>
  </tr>`;
  }).join("") || empty(6, "No comments", "i-msg", "After adding a comment monitor, newly captured comments will appear here and can trigger notifications");
  updateCommentSelBar(); renderCommentPager(meta);
}
async function delComment(id) {
  if (!await uiConfirm({ title: "Delete comment record", message: "Are you sure you want to delete this comment record?", okText: "Delete", danger: true })) return;
  try { await api("/api/comments/" + id, { method: "DELETE" }); toast("Comment history deleted", "ok"); selComment.delete(id); refreshComments(); }
  catch (e) { toast("Failed to delete:" + e.message, "err"); }
}
async function clearComments() {
  if (!await uiConfirm({ title: "Clear Comments", message: "Clear all comment records?", okText: "Clear All", danger: true })) return;
  try { const r = await api("/api/comments", { method: "DELETE" }); toast(`Cleared ${r.deleted}  comments`, "ok"); refreshComments(); }
  catch (e) { toast("Failed to clear:" + e.message, "err"); }
}

// ─── Preview lightbox (swipe left/right for gallery)───
let PV_N = 0, PV_I = 0, PV_REQ = 0;
function _pvRender(d) {
  const box = $("pv-media"), cap = $("pv-cap");
  const vid = (d.medias || []).find(m => m.kind === "video");
  if (d.media_type === "video" && (d.local_url || vid)) {
    const videoUrl = d.local_url || vid.url;
    box.innerHTML = `<video src="${esc(videoUrl)}" controls autoplay playsinline preload="metadata" poster="${esc(safeMediaUrl(d.cover_url || ""))}" referrerpolicy="no-referrer"></video>`;
    const video = box.querySelector("video");
    let triedRemote = !d.local_url || !vid || !vid.url;
    video.addEventListener("error", () => {
      if (video !== box.querySelector("video")) return;
      if (!triedRemote) {
        triedRemote = true;
        video.src = vid.url;
        video.load();
        return;
      }
      const reason = d.local_url && vid && vid.url
        ? "Neither local file nor original link is available"
        : (d.local_url ? "Please check that the local file is complete" : "The original video link may have expired");
      box.innerHTML = `<div class="pv-loading">Failed to load video,${reason}</div>`;
    });
  } else {
    const imgs = (d.medias || []).filter(m => m.kind === "image");
    const list = imgs.length ? imgs : (d.cover_url ? [{ url: d.cover_url }] : []);
    if (!list.length) {
      box.innerHTML = `<div class="pv-loading">No media to preview</div>`;
    } else {
      PV_N = list.length; PV_I = 0;
      const slides = list.map(m => `<div class="pv-slide"><img src="${esc(safeMediaUrl(m.url))}" referrerpolicy="no-referrer" alt=""></div>`).join("");
      const nav = PV_N > 1 ? `
        <button class="pv-arrow left" id="pv-prev" onclick="pvNav(-1)" aria-label="Previous image">${ic("i-prev")}</button>
        <button class="pv-arrow right" id="pv-next" onclick="pvNav(1)" aria-label="Next image">${ic("i-next")}</button>
        <div class="pv-counter" id="pv-counter"></div>` : "";
      box.innerHTML = `<div class="pv-carousel"><div class="pv-track" id="pv-track">${slides}</div>${nav}</div>`;
      _pvBindSwipe();
      pvUpdate();
    }
  }
  cap.textContent = d.desc || "";
}
async function _pvOpen(fetcher, startIdx) {
  const ov = $("preview"), box = $("pv-media");
  const req = ++PV_REQ;
  PV_N = 0; PV_I = 0;
  box.innerHTML = `<div class="pv-loading">Loading…</div>`; $("pv-cap").textContent = "";
  ov.style.display = "flex";
  modalOpened(ov);
  setTimeout(() => ov.querySelector(".pv-close").focus(), 0);
  try {
    const data = await fetcher();
    if (req !== PV_REQ) return;
    _pvRender(data);
    if (startIdx && PV_N > 1) { PV_I = Math.max(0, Math.min(startIdx, PV_N - 1)); pvUpdate(); }
  }
  catch (e) {
    if (req === PV_REQ) box.innerHTML = `<div class="pv-loading">Preview failed: ${esc(e.message)}</div>`;
  }
}
function openPreview(id, startIdx) {
  return _pvOpen(() => api("/api/contents/" + id + "/media"), startIdx || 0);
}
function openPubPreview(accId, noteId, tok, src) {
  return _pvOpen(() => api(`/api/publish/note-media?account_id=${accId}&note_id=${encodeURIComponent(noteId)}&xsec_token=${encodeURIComponent(tok || "")}&xsec_source=${encodeURIComponent(src || "")}`));
}
async function openPubComments(accId, noteId, tok, src) {
  const ov = $("preview"), box = $("pv-media"), cap = $("pv-cap");
  const req = ++PV_REQ;
  PV_N = 0; PV_I = 0;
  box.innerHTML = `<div class="pv-loading">Loading comments…</div>`; cap.textContent = ""; ov.style.display = "flex";
  modalOpened(ov);
  setTimeout(() => ov.querySelector(".pv-close").focus(), 0);
  try {
    const d = await api(`/api/publish/note-comments?account_id=${accId}&note_id=${encodeURIComponent(noteId)}&xsec_token=${encodeURIComponent(tok || "")}&xsec_source=${encodeURIComponent(src || "")}`);
    if (req !== PV_REQ) return;
    cap.textContent = `Total ${d.total}  comments` + (d.has_more ? "(Home page only)" : "");
    box.innerHTML = `<div class="cmt-wrap">` + ((d.comments || []).map(c => `
      <div class="cmt-item">
        <div class="cmt-head"><b>${esc(c.user_nickname || "Users")}</b><span class="like">${ic("i-heart")}${fmtNum(c.like_count)}</span></div>
        <div class="cmt-text">${c.is_reply ? '<span class="mut">↳ </span>' : ""}${esc(c.text || "")}</div>
        <div class="cmt-time">${fmtTime(c.create_time)}</div>
      </div>`).join("") || `<div class="pv-loading">No comments</div>`) + `</div>`;
  } catch (e) {
    if (req === PV_REQ) box.innerHTML = `<div class="pv-loading">Failed to load: ${esc(e.message)}</div>`;
  }
}
function pvUpdate() {
  const tr = $("pv-track"); if (!tr) return;
  tr.style.transform = `translateX(-${PV_I * 100}%)`;
  const c = $("pv-counter"); if (c) c.textContent = `${PV_I + 1} / ${PV_N}`;
  const p = $("pv-prev"), n = $("pv-next");
  if (p) p.disabled = PV_I <= 0;
  if (n) n.disabled = PV_I >= PV_N - 1;
}
function pvNav(delta) {
  if (!PV_N) return;
  PV_I = Math.max(0, Math.min(PV_N - 1, PV_I + delta));
  pvUpdate();
}
function _pvBindSwipe() {
  const tr = $("pv-track"); if (!tr) return;
  let x0 = null;
  tr.addEventListener("touchstart", e => { x0 = e.touches[0].clientX; }, { passive: true });
  tr.addEventListener("touchend", e => {
    if (x0 === null) return;
    const dx = e.changedTouches[0].clientX - x0;
    if (Math.abs(dx) > 40) pvNav(dx < 0 ? 1 : -1);
    x0 = null;
  }, { passive: true });
}
function hidePreview() {
  PV_REQ++;
  const v = $("pv-media").querySelector("video"); if (v) { try { v.pause(); } catch (e) {} }
  $("preview").style.display = "none"; $("pv-media").innerHTML = ""; $("pv-cap").textContent = "";
  PV_N = 0; PV_I = 0;
  modalClosed($("preview"));
}
document.addEventListener("keydown", e => {
  const modal = _visibleModal();
  if (!modal) return;
  if (e.key === "Tab") {
    const items = _modalFocusables(modal);
    if (!items.length) { e.preventDefault(); modal.focus(); return; }
    const first = items[0], last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    return;
  }
  if (modal === $("uimodal")) return; // Generic modal handles confirm/cancel via _uiKey
  if (e.key === "Escape") {
    e.preventDefault();
    if (modal === $("repost")) hideRepost();
    else if (modal === $("wcmodal")) hideWorkComments();
    else if (modal === $("collection-comments-modal")) hideCollectionComments();
    else if (modal === $("risk-event-modal")) hideRiskEvents();
    else if (modal === $("preview")) hidePreview();
    return;
  }
  if (modal === $("preview") && e.key === "ArrowLeft") pvNav(-1);
  else if (modal === $("preview") && e.key === "ArrowRight") pvNav(1);
});
