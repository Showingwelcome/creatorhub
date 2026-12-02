// 13-monitors-contents.js — Profile post monitor target management, captured content library search, batch actions, and local file locating.
async function addMonitor() {
  const btn = evtBtn() || document.querySelector('button[onclick="addMonitor()"]');
  if (btn?.disabled) return;
  await withBusy(btn, "Detecting", async () => {
  const normalizedTarget = await normalizeMonitorTarget(null, { quiet: true, toastErrors: true });
  if (normalizedTarget === null) return;
  const url_or_secuid = $("t-url").value.trim();
  if (!url_or_secuid) { toast("Enter creator profile link / short link / ID", "err"); return; }
  if (MONITOR_ACCOUNT_REQUIRED.includes(PLATFORM) && !$("t-acc").value) {
    const platformName = PF_NAME[PLATFORM] || "Current platform";
    const available = ACCOUNTS.filter(a => a.status === "active" && (a.has_storage || a.has_creator));
    if (!available.length) { toast(`Please complete this in "Account Matrix" first${platformName}Log in`, "err"); switchTab("accounts"); return; }
    toast(`${platformName}Profile posts monitoring requires selecting a logged-in account`, "err"); return;
  }
  const downloadMode = $("t-download").value;
  $("add-msg").textContent = "Parsing…";
  await withBusy(btn, "Parsing", async () => {
    try {
      await api("/api/monitors", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url_or_secuid, platform: PLATFORM, target_kind: "creator",
          account_id: PLATFORM === "shipinhao" ? null : ($("t-acc").value ? +$("t-acc").value : null),
          interval_seconds: monitorIntervalSeconds("t-interval"),
          initial_backfill_count: !["xhs", "rednote"].includes(PLATFORM)
            ? ($("t-backfill").value === "" ? null : +$("t-backfill").value) : 0,
          download_dir: downloadMode === "none" ? "" : $("t-dir").value.trim(),
          video_quality: QUALITY_PLATFORMS.includes(PLATFORM) && downloadMode !== "none" && downloadMode !== "images" ? $("t-quality").value : "",
          download_enabled: downloadMode !== "none",
          media_filter: downloadMode === "none" ? "all" : downloadMode,
          download_keywords: downloadMode === "none" ? [] : parseDownloadKeywords($("t-dl-keywords")?.value),
          max_scrolls: +$("t-max-scrolls").value,
          max_items_per_scan: +$("t-max-items").value,
          record_media_filter: $("t-record-media").value,
          recent_days: Math.max(0, +$("t-recent-days").value || 0),
          min_like_count: Math.max(0, +$("t-min-likes").value || 0),
          min_comment_count: Math.max(0, +$("t-min-comments").value || 0),
          include_keywords: parseDanmakuKeywords($("t-include-keywords").value),
          exclude_keywords: parseDanmakuKeywords($("t-exclude-keywords").value),
          alias: $("t-alias").value.trim(), group_name: getMetaValue("t-group").trim(),
          tags: parseTags(getMetaValue("t-tags")),
        }),
      });
      ["t-url", "t-dir", "t-alias", "t-dl-keywords"].forEach(id => { if ($(id)) $(id).value = ""; });
      setMetaValue("t-group", ""); setMetaValue("t-tags", "");
      resetMonitorTargetState();
      $("add-msg").textContent = "Added ✓";
      toast("Started monitoring homepage posts", "ok");
      globalThis.CreatorHubWorkbench?.completed?.("monitors");
    } catch (e) { $("add-msg").textContent = "Failed: " + e.message; toast("Add failed:" + e.message, "err"); }
  });
  refreshMonitors();
  });
}
function numericSelectOptions(current, choices, unit = "") {
  const values = choices.map(([value]) => String(value));
  const rows = values.includes(String(current)) || current == null
    ? choices : [[current, `${current}${unit}(Current)`], ...choices];
  return rows.map(([value, label]) =>
    `<option value="${value}">${esc(label)}</option>`).join("");
}
function monitorIntervalText(seconds) {
  let left = Number(seconds);
  if (!Number.isFinite(left) || left <= 0) return "—";
  const parts = [];
  for (const [size, unit] of [[86400, "days"], [3600, "hours"], [60, "minutes"]]) {
    const count = Math.floor(left / size);
    if (count) parts.push(`${count} ${unit}`);
    left %= size;
  }
  if (left) parts.push(`${left} sec`);
  return parts.join(" ");
}
function monitorIntervalOptions(current, allowGlobal = false) {
  const choices = [1, 5, 10, 15, 30, 60, 300, 600, 1800, 3600, 21600, 86400]
    .map(seconds => [seconds, `Per ${monitorIntervalText(seconds)}`]);
  if (allowGlobal) choices.unshift([0, "Follow global settings"]);
  const selected = choices.some(([seconds]) => seconds === Number(current)) ? String(current) : "custom";
  choices.push(["custom", "Custom…"]);
  return choices.map(([value, label]) =>
    `<option value="${value}"${String(value) === selected ? " selected" : ""}>${esc(label)}</option>`).join("");
}
function setupMonitorInterval(id, seconds, allowGlobal = false) {
  const select = $(id);
  select.innerHTML = monitorIntervalOptions(seconds, allowGlobal);
  select.dataset.allowGlobalInterval = String(allowGlobal);
  select.insertAdjacentHTML("afterend", `<div id="${id}-custom" class="monitor-interval-custom" hidden>
    <div class="form-field"><label for="${id}-amount">Interval value</label>
      <input id="${id}-amount" type="number" inputmode="decimal" required aria-describedby="${id}-custom-help"></div>
    <div class="form-field"><label for="${id}-unit">Time unit</label>
      <select id="${id}-unit"><option value="1">sec</option><option value="60">minutes</option></select></div>
    <p id="${id}-custom-help" class="field-help">Range 1–86400 seconds; minutes may use decimals but must convert to a whole number of seconds.</p>
  </div>`);
  const amount = $(id + "-amount"), unit = $(id + "-unit"), custom = $(id + "-custom");
  const initial = seconds > 0 ? seconds : 300;
  let previousScale = initial % 60 === 0 ? 60 : 1;
  unit.value = String(previousScale); amount.value = String(initial / previousScale);
  const sync = () => {
    const active = select.value === "custom", scale = Number(unit.value);
    custom.hidden = !active; amount.disabled = unit.disabled = !active;
    amount.min = String(1 / scale); amount.max = String(86400 / scale);
    amount.step = scale === 1 ? "1" : "any";
    previousScale = scale;
    setFieldError(amount, "");
    unit._csSync?.(); select._csSync?.();
  };
  select._monitorIntervalSync = sync;
  select.addEventListener("change", sync);
  unit.addEventListener("change", () => {
    if (amount.value.trim() && Number.isFinite(Number(amount.value))) {
      amount.value = String(Number(amount.value) * previousScale / Number(unit.value));
    }
    sync();
  });
  amount.addEventListener("input", () => setFieldError(amount, ""));
  sync();
}
function monitorIntervalSeconds(id) {
  const select = $(id), custom = select.value === "custom";
  const input = custom ? $(id + "-amount") : select;
  const raw = input.value.trim();
  const scale = custom ? Number($(id + "-unit").value) : 1;
  const seconds = Number(raw) * scale, rounded = Math.round(seconds);
  if (!custom && raw === "0" && select.dataset.allowGlobalInterval === "true") return 0;
  if (!raw || ![1, 60].includes(scale) || !Number.isFinite(seconds)
      || rounded < 1 || rounded > 86400 || Math.abs(seconds - rounded) > 1e-6) {
    const message = "Enter an interval of 1–86400 seconds; the converted value must be a whole number of seconds";
    setFieldError(input, message); input.focus();
    uiEditorError(message, input.id);
  }
  setFieldError(input, "");
  return rounded;
}
async function editMonitor(id) {
  const item = monitorById(id); if (!item) return;
  const accounts = _preferCrawlAccounts(ACCOUNTS.filter(a => a.platform === item.platform && a.status !== "invalid"));
  const supportsQuality = QUALITY_PLATFORMS.includes(item.platform);
  const accountOptions = accOptions(accounts, item.account_id ? "Keep current binding" : "No account specified", { preferCrawler: true });
  const intervalOptions = monitorIntervalOptions(item.interval_seconds || 300);
  const backfillOptions = numericSelectOptions(item.initial_backfill_count ?? 0, [
    [0, "Don't backfill history"], [5, "Last 5 items"], [20, "Last 20 items"], [-1, "As complete as possible"],
  ], " items");
  const depthOptions = numericSelectOptions(item.max_scrolls ?? 0, [
    [0, "Platform Default"], [3, "3 swipes"], [6, "6 scrolls down"],
    [12, "12 swipes"], [20, "20 swipes"], [30, "30 swipes"],
    [50, "50 scrolls down"], [100, "100 swipes"],
  ]);
  const itemLimitOptions = numericSelectOptions(item.max_items_per_scan ?? 0, [
    [0, "Platform Default"], [5, "5 items"], [12, "12 items"], [20, "20 items"],
    [50, "50 items"], [100, "100 items"], [200, "200 items"], [500, "500 items"], [1000, "1000 items"],
  ]);
  const syncEditMonitorDownload = () => {
    const dlMode = $("em-download")?.value || "all";
    const recMedia = $("em-record-media")?.value || "all";
    const isNone = dlMode === "none";
    if ($("em-dir-wrap")) $("em-dir-wrap").style.display = isNone ? "none" : "";
    if ($("em-quality-wrap")) $("em-quality-wrap").style.display = (supportsQuality && !isNone && dlMode !== "images") ? "" : "none";
    if ($("em-dl-keywords-wrap")) $("em-dl-keywords-wrap").style.display = isNone ? "none" : "";
    const warnEl = $("em-download-conflict");
    if (warnEl) {
      const warnings = [];
      if (!isNone && ((recMedia === "video" && dlMode === "images") || (recMedia === "images" && dlMode === "video"))) {
        warnings.push(`Save type (${recMedia === "video" ? "Videos only" : "Image/text only"}) and auto-download range (${dlMode === "images" ? "Gallery only" : "Videos only"}) are mutually exclusive; media downloads will not be triggered.`);
      }
      if (!isNone) {
        const dlTerms = parseDownloadKeywords($("em-dl-keywords")?.value);
        const excTerms = parseDanmakuKeywords($("em-exclude-keywords")?.value);
        if (dlTerms.length && excTerms.length) {
          const excSet = new Set(excTerms.map(x => x.toLocaleLowerCase()));
          const overlap = dlTerms.filter(x => excSet.has(x.toLocaleLowerCase()));
          if (overlap.length) {
            warnings.push(`Download keyword "${overlap.join("、")}\" is also in the intake exclusion keywords; matching works will be discarded at the intake stage.`);
          }
        }
      }
      warnEl.hidden = !warnings.length;
      warnEl.textContent = warnings.length ? "Note: " + warnings.join(" ") : "";
    }
  };
  const value = await new Promise(res => {
    _uiResolve = res; _uiCancelVal = null;
    _uiGetVal = () => {
      const downloadMode = $("em-download").value;
      const result = {
        alias: $("em-alias").value.trim(),
        group_name: getMetaValue("em-group").trim(),
        tags: parseTags(getMetaValue("em-tags")),
        interval_seconds: monitorIntervalSeconds("em-interval"),
        account_id: item.platform === "shipinhao"
          ? null
          : ($("em-account") && $("em-account").value ? +$("em-account").value : null),
        download_dir: downloadMode === "none" ? "" : $("em-dir").value.trim(),
        video_quality: $("em-quality") ? $("em-quality").value : "",
        download_enabled: downloadMode !== "none",
        media_filter: downloadMode === "none" ? "all" : downloadMode,
        download_keywords: downloadMode === "none" ? [] : parseDownloadKeywords($("em-dl-keywords")?.value),
        max_scrolls: +$("em-max-scrolls").value,
        max_items_per_scan: +$("em-max-items").value,
        record_media_filter: $("em-record-media").value,
        recent_days: Math.max(0, +$("em-recent-days").value || 0),
        min_like_count: Math.max(0, +$("em-min-likes").value || 0),
        min_comment_count: Math.max(0, +$("em-min-comments").value || 0),
        include_keywords: parseDanmakuKeywords($("em-include-keywords").value),
        exclude_keywords: parseDanmakuKeywords($("em-exclude-keywords").value),
      };
      if ($("em-backfill")) result.initial_backfill_count = +$("em-backfill").value;
      return result;
    };
    $("ui-body").innerHTML = `
      <fieldset class="monitor-config-group">
        <legend>Labeling & categorization</legend>
        <div><label class="field" for="em-alias">Manage aliases</label>
          <input id="em-alias" maxlength="60" value="${esc(item.alias || "")}" placeholder="For quick identification"></div>
        <div class="row">
          <div><label class="field" for="em-group">Group</label><input id="em-group" data-meta-combo="group"></div>
          <div><label class="field" for="em-tags">Tags</label><input id="em-tags" data-meta-combo="tags"></div>
        </div>
      </fieldset>
      <fieldset class="monitor-config-group">
        <legend>Fetch strategy</legend>
        <div class="row">
          <div><label class="field" for="em-interval">Fetch frequency</label>
            <select id="em-interval">${intervalOptions}</select></div>
          ${item.platform === "shipinhao"
            ? ""
            : `<div><label class="field" for="em-account">Fetch account</label><select id="em-account">${accountOptions}</select></div>`}
        </div>
        ${(!["xhs", "rednote"].includes(item.platform) && (!item.last_scan_at || !(item.content_count > 0))) ? `<div><label class="field" for="em-backfill">First-time history backfill</label>
          <select id="em-backfill">${backfillOptions}</select></div>` : ""}
        <div class="form-grid cols-4">
          <div><label class="field" for="em-max-scrolls">Fetch depth</label><select id="em-max-scrolls">${depthOptions}</select></div>
          <div><label class="field" for="em-max-items">Max posts per round</label><select id="em-max-items">${itemLimitOptions}</select></div>
          <div><label class="field" for="em-record-media">Content types to save</label><select id="em-record-media"><option value="all">Add all to library</option><option value="video">Videos only</option><option value="images">Image-text/gallery only</option></select></div>
          <div><label class="field" for="em-recent-days">Publish time range</label><input id="em-recent-days" type="number" min="0" max="3650" inputmode="numeric"><div class="field-help">Last N days; 0 means unlimited</div></div>
        </div>
        <div class="form-grid cols-4">
          <div><label class="field" for="em-min-likes">Minimum like count</label><input id="em-min-likes" type="number" min="0" max="1000000000" inputmode="numeric"></div>
          <div><label class="field" for="em-min-comments">Minimum comment count</label><input id="em-min-comments" type="number" min="0" max="1000000000" inputmode="numeric"></div>
          <div><label class="field" for="em-include-keywords">Must include to save</label><input id="em-include-keywords" maxlength="320" placeholder="Separate multiple terms with commas"></div>
          <div><label class="field" for="em-exclude-keywords">Exclusion keywords for saving</label><input id="em-exclude-keywords" maxlength="320" placeholder="Separate multiple terms with commas"></div>
        </div>
        <div class="field-help">The filter here determines whether items are saved to the database; the higher the crawl depth, the longer each round takes and the more frequently the account is accessed.</div>
      </fieldset>
      <fieldset class="monitor-config-group">
        <legend>Records & downloads</legend>
        <div class="row">
          <div><label class="field" for="em-download">Auto-download scope</label>
            <select id="em-download"><option value="all">All posts</option><option value="video">Videos only</option><option value="images">Gallery only</option><option value="none">Log only, no downloads</option></select>
            <div class="field-help" id="em-download-conflict" style="color:var(--warn)" hidden></div></div>
          ${supportsQuality ? `<div id="em-quality-wrap"><label class="field" for="em-quality">Video quality</label>
            <select id="em-quality"><option value="">Follow global default</option><option value="highest">Original/Highest</option><option value="1080">1080P</option><option value="720">720P</option><option value="540">540P</option><option value="lowest">Minimum data saving</option></select></div>` : ""}
        </div>
        <div id="em-dl-keywords-wrap"><label class="field" for="em-dl-keywords">Download keyword filter (optional) <span class="field-scope">Leave blank to download all</span></label>
          <input id="em-dl-keywords" maxlength="600" placeholder="Separate multiple terms with commas; downloads on any match, case-insensitive">
          <div class="field-help">Posts that don't match keywords are still saved as metadata (record only), without downloading media.</div></div>
        <div id="em-dir-wrap"><label class="field" for="em-dir">Download directory</label>
          <input id="em-dir" value="${esc(item.download_dir || "")}" placeholder="Leave blank to follow the global default"></div>
      </fieldset>`;
    enhanceMetaControl($("em-group"), "group"); enhanceMetaControl($("em-tags"), "tags");
    setMetaValue("em-group", item.group_name || ""); setMetaValue("em-tags", itemTags(item).join(","));
    setupMonitorInterval("em-interval", item.interval_seconds || 300);
    if ($("em-account")) $("em-account").value = item.account_id ? String(item.account_id) : "";
    if ($("em-backfill")) $("em-backfill").value = String(item.initial_backfill_count ?? 0);
    if ($("em-quality")) $("em-quality").value = item.video_quality || "";
    $("em-download").value = item.download_enabled === false ? "none" : (item.media_filter || "all");
    $("em-dl-keywords").value = (item.download_keywords || []).join(", ");
    $("em-max-scrolls").value = String(item.max_scrolls ?? 0);
    $("em-max-items").value = String(item.max_items_per_scan ?? 0);
    $("em-record-media").value = item.record_media_filter || "all";
    $("em-recent-days").value = String(item.recent_days || 0);
    $("em-min-likes").value = String(item.min_like_count || 0);
    $("em-min-comments").value = String(item.min_comment_count || 0);
    $("em-include-keywords").value = (item.include_keywords || []).join(", ");
    $("em-exclude-keywords").value = (item.exclude_keywords || []).join(", ");
    $("em-download")?.addEventListener("change", syncEditMonitorDownload);
    $("em-record-media")?.addEventListener("change", syncEditMonitorDownload);
    $("em-dl-keywords")?.addEventListener("input", syncEditMonitorDownload);
    $("em-exclude-keywords")?.addEventListener("input", syncEditMonitorDownload);
    ["em-interval", "em-account", "em-backfill", "em-quality", "em-download",
      "em-max-scrolls", "em-max-items", "em-record-media"]
      .forEach(key => { const el = $(key); if (el) enhanceSelect(el); });
    syncEditMonitorDownload();
    _uiOpen("Edit profile post monitoring", "The monitor target stays the same. To monitor a different creator profile, please create a new profile works monitor.", {
      okText: "Save changes", wide: true, icon: "i-eye",
      submit: value => api("/api/monitors/" + id, {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(value),
      }),
    });
  });
  if (value === null) return;
  toast("Profile posts monitor configuration updated", "ok"); refreshMonitors(); refreshContents();
}
function monitorStrategySummary(t) {
  const defaultDepthByPlatform = {
    xhs: 6, rednote: 6, shipinhao: 10,
    bilibili: 4, instagram: 4, twitter: 4, facebook: 4, youtube: 4,
  };
  const depth = t.max_scrolls || defaultDepthByPlatform[t.platform] || 12;
  const limit = t.max_items_per_scan || (["xhs", "rednote"].includes(t.platform) ? 12 : 0);
  const filters = [];
  if (t.record_media_filter && t.record_media_filter !== "all") filters.push(t.record_media_filter === "video" ? "Video" : "Image-text");
  if (t.recent_days) filters.push(`${t.recent_days}within days`);
  if (t.min_like_count) filters.push(`Likes≥${fmtNum(t.min_like_count)}`);
  if (t.min_comment_count) filters.push(`Comment≥${fmtNum(t.min_comment_count)}`);
  if ((t.include_keywords || []).length) filters.push(`Includes ${t.include_keywords.join("/")}`);
  if ((t.exclude_keywords || []).length) filters.push(`Exclude ${t.exclude_keywords.join("/")}`);
  const dlKw = t.download_enabled !== false && Array.isArray(t.download_keywords) ? t.download_keywords : [];
  const dlKwText = dlKw.length ? `Download keyword ${dlKw.join("/")}` : "";
  const filterLabel = filters.length ? filters.join(" · ") : "No import filter";
  return `${dlKwText ? `<span class="pill q bare" title="${esc(dlKwText)}">${esc(dlKwText)}</span>` : ""}<span class="pill q bare" title="${esc(filterLabel)}">Deep ${depth}</span><span class="pill q bare" title="${esc(filterLabel)}">Max ${limit || "Unlimited"}</span>${filters.length ? `<span class="pill q bare" title="${esc(filterLabel)}">${esc(filterLabel)}</span>` : ""}`;
}
const selMon = new Set();
const MON_CBS = '#mon-table input[type="checkbox"][data-id]';
function monToggleOne(id, on) {
  on ? selMon.add(id) : selMon.delete(id);
  const cb = document.querySelector(`#mon-table input[type="checkbox"][data-id="${id}"]`);
  cb?.closest("tr")?.classList.toggle("is-selected", !!on);
  updateMonSelBar();
}
function monToggleAll(on) {
  document.querySelectorAll(MON_CBS).forEach(cb => {
    const id = +cb.dataset.id; if (!id) return;
    cb.checked = !!on;
    on ? selMon.add(id) : selMon.delete(id);
    cb.closest("tr")?.classList.toggle("is-selected", !!on);
  });
  updateMonSelBar();
}
function monSelAllToggle() {
  const ids = [...document.querySelectorAll(MON_CBS)].map(cb => +cb.dataset.id).filter(Boolean);
  const allSel = ids.length > 0 && ids.every(id => selMon.has(id));
  monToggleAll(!allSel);
}
function monSelClear() {
  selMon.clear();
  document.querySelectorAll(MON_CBS).forEach(cb => {
    cb.checked = false;
    cb.closest("tr")?.classList.remove("is-selected");
  });
  updateMonSelBar();
}
function updateMonSelBar() {
  const n = selMon.size;
  const ids = [...document.querySelectorAll(MON_CBS)].map(cb => +cb.dataset.id).filter(Boolean);
  const selectedInView = ids.filter(id => selMon.has(id)).length;
  const allSel = ids.length > 0 && selectedInView === ids.length;
  const countEl = $("mon-selcount"), bar = $("mon-selbar");
  if (countEl) {
    countEl.textContent = (n && selectedInView !== n)
      ? `Selected ${n}  items (current view ${selectedInView}  items)`
      : `Selected ${n} items`;
  }
  if (bar) bar.style.display = n ? "inline-flex" : "none";
  const barWrap = bar?.closest?.(".wb-bulk-bar");
  if (barWrap) barWrap.hidden = !n;
  const btn = $("mon-selall-btn");
  if (btn) { btn.textContent = allSel ? "Deselect all" : "Select all"; btn.disabled = ids.length === 0; }
  const sa = $("mon-selall");
  if (sa) { sa.checked = allSel; sa.indeterminate = selectedInView > 0 && !allSel; sa.disabled = ids.length === 0; }
}
async function monBatchDelete() {
  if (!selMon.size) return;
  const ids = [...selMon];
  const btn = evtBtn();
  if (!await uiConfirm({
    title: "Bulk delete profile post monitoring",
    message: `Are you sure you want to delete the selected $?{ids.length}  profile post monitor tasks? Scraped post records and local files will be kept.`,
    okText: "Delete",
    danger: true,
  })) return;
  await withBusy(btn, "Deleting…", async () => {
    try {
      const r = await api("/api/monitors/batch-delete", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids }),
      });
      toast(`Deleted ${r.deleted || 0}  profile post monitors`, "ok");
      selMon.clear();
      await refreshMonitors();
      refreshContents();
    } catch (e) { toast("Bulk delete failed:" + e.message, "err"); }
  });
}
function monRow(t) {
  const isLegacyKeyword = (t.target_kind || "creator") !== "creator";
  const plainLabel = isLegacyKeyword
    ? `#${t.keyword || ""}` : (t.nickname || (t.sec_uid || "").slice(0, 12));
  const label = isLegacyKeyword
    ? `<span class="ic-text">${ic("i-hash")}${esc(t.keyword)}</span> <span class="pill q bare" title="Keyword monitoring has been discontinued; only viewing and deleting historical records is available. For keyword-based search, use Keyword Collection.">Historical keywords (discontinued)</span>`
    : esc(t.nickname || (t.sec_uid || "").slice(0, 12));
  const acc = ACCOUNTS.find(a => a.id === t.account_id);
  const accRequired = MONITOR_ACCOUNT_REQUIRED.includes(t.platform);
  const accTag = t.platform === "shipinhao"
    ? `<div class="mut" style="font-size:11px;margin-top:2px">${acc ? `Channel: Local WeChat client (account: ${esc(acc.nickname)}）` : "Channel: Local WeChat client"}</div>`
    : acc
    ? `<div class="mut" style="font-size:11px;margin-top:2px">Account: ${esc(acc.nickname)}</div>`
    : accRequired
    ? `<div class="ic-text" style="font-size:11px;margin-top:2px;color:var(--danger)">${ic("i-info")}No account bound</div>`
    : `<div class="mut" style="font-size:11px;margin-top:2px">Anonymous scraping (no linked account)</div>`;
  const downloadLabel = t.download_enabled === false ? "Log only"
    : ({ all: "Download all", video: "Videos only", images: "Gallery only" }[t.media_filter] || "Download all");
  const showQualityPill = QUALITY_PLATFORMS.includes(t.platform) && t.download_enabled !== false && t.media_filter !== "images";
  const selected = selMon.has(t.id);
  return `<tr${selected ? ' class="is-selected"' : ""}>
    <td class="task-check-cell"><label class="task-selection" title="Select this profile's post monitor"><input type="checkbox" data-id="${t.id}" aria-label="Select profile post monitoring ${esc(plainLabel)}" onchange="monToggleOne(${t.id}, this.checked)"${selected ? " checked" : ""}></label></td>
    <td><div class="user-cell">${t.avatar ? `<img class="avatar" src="${esc(safeMediaUrl(t.avatar))}" alt="" referrerpolicy="no-referrer">` : `<span class="wb-avatar-fallback" style="width:30px;height:30px;flex:0 0 30px;font-size:13px;border-radius:50%" aria-hidden="true">${esc((plainLabel || "Monitor").replace(/^#/, "").slice(0, 1))}</span>`}<div><span title="${esc(plainLabel)}">${label}</span>${t.alias ? `<div class="alias-line" title="${esc(t.alias)}">${esc(t.alias)}</div>` : ""}${accTag}</div></div></td>
    <td>${metaChips(t)}</td>
    <td class="num"><button type="button" class="ghost sm monitor-record-link" data-monitor-records="${t.id}" onclick="showMonitorRecords(${t.id})">View logs <span>${t.content_count || 0}</span></button></td>
    <td class="num">${monitorIntervalText(t.interval_seconds)}</td>
    <td class="wrap" style="max-width:240px">
      <div style="display:flex;gap:4px;flex-wrap:wrap;align-items:center"><span class="pill q bare">${downloadLabel}</span>${showQualityPill ? `<span class="pill q bare">${QMAP[t.video_quality] || "Default quality"}</span>` : ""}${monitorStrategySummary(t)}</div>
      ${t.download_dir ? `<div class="mut" title="${esc(t.download_dir)}" style="font-size:11px;margin-top:3px;max-width:210px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">Directory: ${esc(t.download_dir)}</div>` : ""}</td>
    <td class="mut">${t.last_scan_at ? new Date(t.last_scan_at + "Z").toLocaleString() : "—"}${t.last_error ? ` <span class="warn-ic" title="${esc(t.last_error)}">${ic("i-info")}</span>` : ""}${isLegacyKeyword ? "" : autoRunHint(t.next_auto_run_at)}</td>
    <td><span class="pill ${isLegacyKeyword ? "paused" : (t.enabled ? "active" : "paused")}">${isLegacyKeyword ? "Offline" : (t.enabled ? "Monitoring" : "Paused")}</span></td>
    <td class="acttd">
      ${isLegacyKeyword ? "" : `<button class="ghost sm" onclick="runNow(${t.id})">Fetch Now</button>
      <button class="ghost sm" onclick="editMonitor(${t.id})">Edit</button>
      <button class="ghost sm" onclick="toggleMon(${t.id})">${t.enabled ? "Pause" : "Enable"}</button>`}
      <button class="ghost sm danger" onclick="delMon(${t.id})">${ic("i-trash")}Delete</button>
    </td></tr>`;
}
function renderMonitorRows() {
  const groupName = $("mon-group") ? $("mon-group").value : "";
  const tag = $("mon-tag") ? $("mon-tag").value : "";
  const status = $("mon-status") ? $("mon-status").value : "";
  const query = (($("mon-search") && $("mon-search").value) || "").trim().toLocaleLowerCase();
  const rows = MONITORS.filter(t => {
    if (!matchesMeta(t, groupName, tag)) return false;
    if (status === "enabled" && !t.enabled) return false;
    if (status === "paused" && t.enabled) return false;
    if (status === "error" && !t.last_error) return false;
    if (!query) return true;
    return [monitorBaseName(t), t.alias, t.group_name, ...itemTags(t)]
      .join(" ").toLocaleLowerCase().includes(query);
  });
  if ($("mon-filter-count")) $("mon-filter-count").textContent = `Show ${rows.length} / ${MONITORS.length}`;
  $("mon-table").innerHTML = rows.map(monRow).join("")
    || empty(9, "No matching monitors", "i-target", MONITORS.length ? "Adjust groups, tags, or search criteria" : "After adding a target, view collection progress here.", MONITORS.length ? "" : "monitors");
  updateMonSelBar();
}
async function refreshMonitors() {
  const isCurrent = beginViewRequest("monitors");
  let ts;
  try { ts = await api("/api/monitors?platform=" + PLATFORM); }
  catch (e) {
    if (isCurrent() && !MONITORS.length) $("mon-table").innerHTML = empty(9, "Monitors not loaded yet", "i-info", "Please check the connection and reload.");
    return;
  }
  if (!isCurrent()) return;
  MONITORS = ts; pruneSel(selMon, ts.map(t => t.id)); populateMonitorFacets(); populateContentSrc();
  $("stat-mon").textContent = ts.filter(t => t.enabled).length;
  if ($("tb-mon")) $("tb-mon").textContent = ts.length;
  renderMonitorRows();
}
const _WATCHED_MONITOR_SCANS = new Set();
function renderInlineDownloadProgHtml(recordId, downloadStatus = "", liveTask = null) {
  const prog = window.CreatorHubProgress;
  const task = liveTask || prog?.getTask?.("download:content:" + recordId);
  const active = task && ["queued", "running"].includes(task.status);
  if (!active && downloadStatus !== "downloading") return "";
  const det = !!(task && task.determinate && task.percent !== null && task.percent !== undefined && Number.isFinite(Number(task.percent)));
  const pct = det ? Math.max(0, Math.min(100, Math.round(Number(task.percent)))) : null;
  const bar = prog?.renderProgressBar
    ? prog.renderProgressBar({ determinate: det, percent: pct, tone: "info", label: "Media download progress", compact: true })
    : `<div class="progress-track is-compact${det ? "" : " is-indeterminate"}"><div class="progress-fill" style="${det ? `width:${pct}%` : ""}"></div></div>`;
  const parts = [];
  if (task?.phase_label) parts.push(task.phase_label);
  if (det) parts.push(`${pct}%`);
  if (task && task.unit === "bytes" && Number(task.total) > 0) {
    parts.push(`${prog?.fmtBytes?.(task.current) || ""} / ${prog?.fmtBytes?.(task.total) || ""}`);
  } else if (task && task.unit === "bytes" && Number(task.current) > 0) {
    parts.push(prog?.fmtBytes?.(task.current) || "");
  }
  const spd = task?.speed_bps ? (prog?.fmtSpeed?.(task.speed_bps) || "") : "";
  if (spd) parts.push(spd);
  const eta = task?.eta_seconds ? (prog?.fmtEta?.(task.eta_seconds) || "") : "";
  if (eta) parts.push(eta);
  return `<div class="dl-inline-prog">${bar}<div class="dl-inline-prog-meta progress-num">${esc(parts.join(" · ") || "Downloading…")}</div></div>`;
}
let _CONTENT_DL_REFRESH_TIMER = null;
window.addEventListener("creatorhub:progress:update", e => {
  const task = e?.detail?.task;
  if (!task) return;
  if (task.category === "monitor_scan" && _WATCHED_MONITOR_SCANS.has(task.task_key)) {
    if (["completed", "failed", "canceled"].includes(task.status)) {
      _WATCHED_MONITOR_SCANS.delete(task.task_key);
      const r = task.extra?.result;
      const tid = Number(task.extra?.target_id || 0);
      if (task.status === "failed") {
        toast("Fetch unsuccessful:" + (task.error || task.phase_label || "Unknown error"), "err", 10000);
      } else if (r) {
        if (r.skipped) toast(r.reason || "Skipped this round, please check the monitoring status", "info", 6000);
        else if (r.partial) toast(`Partially completed: fetched ${r.captured ?? r.new} posts, ${r.failed || 0}  details failed. ${r.error || ""}`, "info", 10000);
        else if (r.error) toast("Fetch unsuccessful:" + r.error, "err", 10000);
        else if (r.refreshed) toast(`Fetch complete, added ${r.new} records; refreshed ${r.refreshed} access parameters of failed records; you can manually retry them in the post records.`, "info", 10000);
        else if ((r.scanned ?? 0) === 0 && (r.new ?? 0) === 0 && !r.filtered && (r.backfill_count === 0 || monitorById(tid)?.initial_backfill_count === 0)) {
          toast("No works captured: current \"First-time History Backfill\" is \"Don't backfill history (0 items)\"; only new posts published after creation are monitored. Change it in \"Edit\" to \"Last 5 items\" and re-fetch.", "info", 8000);
        }
        else toast(`Fetch complete, check ${r.scanned ?? r.new}  items, $ filtered out{r.filtered || 0}  items, $ new{r.new} items`, "ok");
      }
    }
    return;
  }
  if (task.category === "monitor_download" && typeof CURRENT_TAB !== "undefined" && CURRENT_TAB === "monitors") {
    const recId = Number(task.extra?.record_id || String(task.task_key || "").split(":")[2] || 0);
    if (!recId) return;
    document.querySelectorAll(`[data-dl-prog="${recId}"]`).forEach(slot => {
      slot.innerHTML = renderInlineDownloadProgHtml(recId, ["queued", "running"].includes(task.status) ? "downloading" : "", task);
    });
    if (["completed", "failed"].includes(task.status)) {
      clearTimeout(_CONTENT_DL_REFRESH_TIMER);
      _CONTENT_DL_REFRESH_TIMER = setTimeout(() => {
        if (typeof CURRENT_TAB !== "undefined" && CURRENT_TAB === "monitors") refreshContents(false);
      }, 450);
    }
  }
});
async function runNow(id) {
  const btn = evtBtn();
  await withBusy(btn, "Initiating", async () => {
    try {
      const r = await api("/api/monitors/" + id + "/run-now?async_mode=true", { method: "POST" });
      if (r.async && r.queued) {
        if (r.task_key) _WATCHED_MONITOR_SCANS.add(r.task_key);
        toast(r.already_running ? "This monitor is fetching in the background. Check progress in 'Activity Center' at the top right." : "Background scraping started; check real-time progress in Activity Center at the top right", "info", 4500);
        return;
      }
      if (r.skipped) toast(r.reason || "Skipped this round, please check the monitoring status", "info", 6000);
      else if (r.partial) toast(`Partially completed: fetched ${r.captured ?? r.new} posts, ${r.failed || 0}  details failed. ${r.error || ""}`, "info", 10000);
      else if (r.error) toast("Fetch unsuccessful:" + r.error, "err", 10000);
      else if (r.refreshed) toast(`Fetch complete, added ${r.new} records; refreshed ${r.refreshed} access parameters of failed records; you can manually retry them in the post records.`, "info", 10000);
      else if ((r.scanned ?? 0) === 0 && (r.new ?? 0) === 0 && !r.filtered && (r.backfill_count === 0 || monitorById(id)?.initial_backfill_count === 0)) {
        toast("No works captured: current \"First-time History Backfill\" is \"Don't backfill history (0 items)\"; only new posts published after creation are monitored. Change it in \"Edit\" to \"Last 5 items\" and re-fetch.", "info", 8000);
      }
      else toast(`Fetch complete, check ${r.scanned ?? r.new}  items, $ filtered out{r.filtered || 0}  items, $ new{r.new} items`, "ok");
      refreshMonitors(); refreshContents();
    } catch (e) { toast("Fetch failed:" + e.message, "err"); }
  });
}
async function toggleMon(id) { try { await api("/api/monitors/" + id + "/toggle", { method: "POST" }); refreshMonitors(); } catch (e) { toast("Operation failed:" + e.message, "err"); } }
async function delMon(id) { if (await uiConfirm({ title: "Delete monitor", message: "Delete this monitor?", okText: "Delete", danger: true })) { try { await api("/api/monitors/" + id, { method: "DELETE" }); selMon.delete(id); toast("Monitor deleted", "ok"); refreshMonitors(); } catch (e) { toast("Failed to delete:" + e.message, "err"); } } }

// ─── Content ───
function fmtTime(unix) { return unix ? new Date(unix * 1000).toLocaleString() : "—"; }
function fmtDur(sec) { if (!sec) return ""; const m = Math.floor(sec / 60), s = sec % 60; return `${m}:${String(s).padStart(2, "0")}`; }
function fmtNum(n) { return n >= 10000 ? (n / 10000).toFixed(1) + "w" : (n || 0); }
function contentTimeCell(unix) {
  if (!unix) return `<span class="mut">—</span>`;
  const date = new Date(unix * 1000);
  const day = date.toLocaleDateString("zh-CN", { year: "numeric", month: "2-digit", day: "2-digit" });
  const time = date.toLocaleTimeString("zh-CN", { hour12: false });
  return `<div class="content-time"><span>${esc(day)}</span><span>${esc(time)}</span></div>`;
}
function contentStatusLabel(status) {
  return ({ pending: "Waiting", downloading: "Downloading", done: "Downloaded", failed: "Failed", skipped: "Log only" })[status] || status || "Unknown";
}

function contentPathMeta(r) {
  const raw = String(r.local_path || "").trim();
  if (!raw) return null;
  const splitAt = Math.max(raw.lastIndexOf("\\"), raw.lastIndexOf("/"));
  const parent = splitAt >= 0 ? raw.slice(0, splitAt) : "";
  let leaf = splitAt >= 0 ? raw.slice(splitAt + 1) : raw;
  const prefix = String(r.aweme_id || "") + "_";
  if (r.aweme_id && leaf.startsWith(prefix)) leaf = leaf.slice(prefix.length);
  const dot = leaf.lastIndexOf(".");
  const hasExt = dot > 0 && leaf.length - dot <= 10;
  const name = hasExt ? leaf.slice(0, dot) : leaf;
  const ext = hasExt ? leaf.slice(dot + 1).toUpperCase() : "";
  const dirs = parent.split(/[\\/]+/).filter(Boolean);
  return { name: name || leaf, ext, dir: dirs.slice(-2).join("\\") };
}
function contentPathCell(r) {
  const p = contentPathMeta(r);
  if (!p) return "";
  const rawPath = String(r.local_path || "").trim();
  return `<div class="local-path" title="${esc(rawPath)}">
    <div class="local-path-info">
      <div class="local-path-file"><span class="local-path-name" title="${esc(rawPath)}">${esc(p.name)}</span>${p.ext ? `<span class="local-path-ext">${esc(p.ext)}</span>` : ""}</div>
      <div class="local-path-dir" title="${esc(p.dir || "Current directory")}">${esc(p.dir || "Current directory")}</div>
    </div>
  </div>`;
}
async function revealContentPath(id, btn) {
  const old = btn && btn.innerHTML;
  if (btn) { btn.disabled = true; btn.innerHTML = `<span class="spin"></span>`; }
  try {
    await api(`/api/contents/${id}/reveal`, {
      method: "POST", headers: { "X-CreatorHub-Local-Action": "reveal" },
    });
    toast("Shown in folder", "ok", 1800);
  } catch (e) {
    toast("Failed to open folder:" + e.message, "err");
  } finally {
    if (btn && btn.isConnected) { btn.disabled = false; btn.innerHTML = old; }
  }
}

// ─── Bulk select ───
const selContent = new Set(), selComment = new Set();
function pruneSel(set, ids) { const p = new Set(ids); [...set].forEach(id => { if (!p.has(id)) set.delete(id); }); }
const CONTENT_CBS = '#content-table input[type="checkbox"], #content-cards input[type="checkbox"]';
function contentToggleOne(id, on) { on ? selContent.add(id) : selContent.delete(id); updateContentSelBar(); }
function contentToggleAll(on) { document.querySelectorAll(CONTENT_CBS).forEach(cb => { const id = +cb.dataset.id; if (!id) return; cb.checked = on; on ? selContent.add(id) : selContent.delete(id); }); updateContentSelBar(); }
function contentSelAllToggle() {
  const ids = [...document.querySelectorAll(CONTENT_CBS)].map(cb => +cb.dataset.id).filter(Boolean);
  const allSel = ids.length > 0 && ids.every(id => selContent.has(id));
  contentToggleAll(!allSel);
}
function contentSelClear() { selContent.clear(); const sa = $("content-selall"); if (sa) sa.checked = false; refreshContents(); }
function updateContentSelBar() {
  const n = selContent.size;
  $("content-selcount").textContent = "Selected " + n + " items";
  $("content-selbar").style.display = n ? "inline-flex" : "none";
  const barWrap = $("content-selbar")?.closest?.(".wb-bulk-bar");
  if (barWrap) barWrap.hidden = !n;
  const ids = [...document.querySelectorAll(CONTENT_CBS)].map(cb => +cb.dataset.id).filter(Boolean);
  const allSel = ids.length > 0 && ids.every(id => selContent.has(id));
  const selectedOnPage = ids.filter(id => selContent.has(id)).length;
  const btn = $("content-selall-btn"); if (btn) btn.textContent = allSel ? "Deselect all" : "Select all";
  const sa = $("content-selall"); if (sa) { sa.checked = allSel; sa.indeterminate = selectedOnPage > 0 && !allSel; }
}
async function contentBatchDownload() {
  if (!selContent.size) return;
  const ids = [...selContent];
  const btn = evtBtn() || $("content-batch-dl-btn");
  await withBusy(btn, "Submitting", async () => {
    try {
      const r = await api("/api/contents/batch-download", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids }),
      });
      const queued = Number(r.queued || 0);
      const skipDone = Number(r.skipped_done || 0);
      const skipRun = Number(r.skipped_running || 0);
      const extras = [];
      if (skipDone) extras.push(`Skip already downloaded ${skipDone} items`);
      if (skipRun) extras.push(`Downloading ${skipRun} items`);
      if (queued > 0) {
        toast(`Moved ${queued} posts added to the background download queue${extras.length ? `（${extras.join("，")}）` : ""}, you can check progress in the \"Activity Center\" at the top right`, "ok", 6000);
      } else {
        toast(`Selected posts don't need to be re-downloaded${extras.length ? `（${extras.join("，")}）` : ""}`, "info", 4500);
      }
      selContent.clear();
      refreshContents(false);
    } catch (e) { toast("Batch download failed:" + e.message, "err"); }
  });
}
async function contentBatchDelete() {
  if (!selContent.size) return;
  if (!await uiConfirm({ title: "Bulk delete posts", message: `Delete selected ${selContent.size} posts and their local files?`, okText: "Delete", danger: true })) return;
  try { const r = await api("/api/contents/batch-delete", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: [...selContent], with_file: true }) }); toast(`Deleted ${r.deleted} items (cleaning ${r.files_removed}  files)`, "ok"); selContent.clear(); refreshContents(); }
  catch (e) { toast("Bulk delete failed:" + e.message, "err"); }
}
const COMMENT_CBS = '#comment-table input[type="checkbox"]';
function commentToggleOne(id, on) { on ? selComment.add(id) : selComment.delete(id); updateCommentSelBar(); }
function commentToggleAll(on) { document.querySelectorAll(COMMENT_CBS).forEach(cb => { const id = +cb.dataset.id; if (!id) return; cb.checked = on; on ? selComment.add(id) : selComment.delete(id); }); updateCommentSelBar(); }
function commentSelAllToggle() {
  const ids = [...document.querySelectorAll(COMMENT_CBS)].map(cb => +cb.dataset.id).filter(Boolean);
  const allSel = ids.length > 0 && ids.every(id => selComment.has(id));
  commentToggleAll(!allSel);
}
function commentSelClear() { selComment.clear(); const sa = $("comment-selall"); if (sa) sa.checked = false; refreshComments(); }
function updateCommentSelBar() {
  const n = selComment.size; const c = $("comment-selcount"), bar = $("comment-selbar");
  if (c) c.textContent = "Selected " + n + " items";
  if (bar) bar.style.display = n ? "inline-flex" : "none";
  const barWrap = bar?.closest?.(".wb-bulk-bar");
  if (barWrap) barWrap.hidden = !n;
  const ids = [...document.querySelectorAll(COMMENT_CBS)].map(cb => +cb.dataset.id).filter(Boolean);
  const allSel = ids.length > 0 && ids.every(id => selComment.has(id));
  const selectedOnPage = ids.filter(id => selComment.has(id)).length;
  const btn = $("comment-selall-btn"); if (btn) btn.textContent = allSel ? "Deselect all" : "Select all";
  const sa = $("comment-selall"); if (sa) { sa.checked = allSel; sa.indeterminate = selectedOnPage > 0 && !allSel; }
}
async function commentBatchDelete() {
  if (!selComment.size) return;
  if (!await uiConfirm({ title: "Bulk delete comments", message: `Delete selected ${selComment.size}  comments?`, okText: "Delete", danger: true })) return;
  try { const r = await api("/api/comments/batch-delete", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: [...selComment] }) }); toast(`Deleted ${r.deleted}  comments`, "ok"); selComment.clear(); refreshComments(); }
  catch (e) { toast("Bulk delete failed:" + e.message, "err"); }
}

function srcOf(r) {
  return contentSourceMarkup(r);
}
let CONTENT_VIEW_MODE = (() => {
  try { return localStorage.getItem("dym-content-view") || "auto"; } catch (e) { return "auto"; }
})();
function effectiveContentViewMode() {
  if (CONTENT_VIEW_MODE === "cards" || CONTENT_VIEW_MODE === "table") return CONTENT_VIEW_MODE;
  return PLATFORM === "xhs" ? "cards" : "cards";
}
function setContentViewMode(mode) {
  CONTENT_VIEW_MODE = mode === "table" ? "table" : "cards";
  try { localStorage.setItem("dym-content-view", CONTENT_VIEW_MODE); } catch (e) {}
  refreshContents(false);
}
function noteCard(r) {
  const typeIc = r.media_type === "images" ? "i-image" : "i-play";
  const durText = r.duration ? (typeof fmtDur === "function" ? " " + fmtDur(r.duration) : "") : "";
  const typeLabel = (r.media_type === "images" ? "Image-text" : "Video") + durText;
  const cover = r.cover_url
    ? `<img class="ncard-cover" src="${esc(safeMediaUrl(r.cover_url))}" alt="${esc((r.desc || "Posts").slice(0, 20))}" referrerpolicy="no-referrer" loading="lazy" onclick="openPreview(${r.id})">`
    : `<div class="ncard-cover ph" onclick="openPreview(${r.id})">${ic(r.media_type === "images" ? "i-image" : "i-film")}</div>`;
  const hasLocal = Boolean(String(r.local_path || "").trim());
  const canPickRepost = ["douyin", "bilibili", "instagram", "twitter", "facebook", "youtube"].includes(PLATFORM) && r.download_status === "done";
  return `<div class="ncard">
    ${cover}
    <span class="ncard-type">${ic(typeIc)}${esc(typeLabel)}</span>
    <label class="ncard-selection" title="Select this post"><input type="checkbox" class="ncard-sel" data-id="${r.id}" aria-label="Select this post" onchange="contentToggleOne(${r.id}, this.checked)" ${selContent.has(r.id) ? "checked" : ""}></label>
    <div class="ncard-body">
      <p class="ncard-title" style="cursor:pointer" onclick="openPreview(${r.id})">${esc(r.desc || "(No title)")}</p>
      ${srcOf(r)}
      <div class="ncard-captured"><span class="content-origin-label">Fetched & stored</span>${contentCapturedTime(r.captured_at)}</div>
      <div class="ncard-foot">
        <span>${fmtTime(r.create_time)}</span>
        <span class="like">${ic("i-heart")}${fmtNum(r.like_count)} · 💬${fmtNum(r.comment_count)}</span>
      </div>
      <div data-dl-prog="${r.id}">${renderInlineDownloadProgHtml(r.id, r.download_status)}</div>
      <div class="ncard-actions">
        <span class="pill ${r.download_status}" title="${esc(r.error || "")}">${contentStatusLabel(r.download_status)}${r.error ? " ⓘ" : ""}</span>
        ${(hasLocal || ((PLATFORM === "twitter" || PLATFORM === "facebook") && r.desc)) ? `<button type="button" class="ghost sm ncard-icon-btn" onclick="openMediaInHubForTranscript('monitor',${r.id})" title="Extract copy & AI breakdown" aria-label="Extract copy">${ic("i-captions")}</button>` : ""}
        ${hasLocal ? `<button type="button" class="ghost sm ncard-icon-btn" onclick="revealContentPath(${r.id},this)" title="Open folder" aria-label="Open folder">${ic("i-folder")}</button>` : ""}
        ${["failed", "skipped"].includes(r.download_status) ? `<button type="button" class="ghost sm" onclick="retryDl(${r.id})">${r.download_status === "skipped" ? "Download" : "Retry"}</button>` : ""}
        ${canPickRepost ? `<button type="button" class="ghost sm" onclick="pickRepostTarget(${r.id})">Share</button>` : ""}
        ${(PLATFORM === "xhs" && r.download_status === "done") ? `<button type="button" class="ghost sm" onclick="repostDouyin(${r.id})">Post to Douyin</button>` : ""}
        <button type="button" class="ghost sm danger ncard-icon-btn" onclick="delContent(${r.id})" title="Delete" aria-label="Delete">${ic("i-trash")}</button>
      </div>
    </div>
  </div>`;
}
function renderContentPager(meta) {
  const pager = $("content-pager");
  if (!pager) return;
  const total = Math.max(0, Number(meta && meta.total || 0));
  const pageSize = Math.max(1, Number(meta && meta.page_size || CONTENT_PAGE_SIZE));
  const pages = Math.max(1, Number(meta && meta.pages || Math.ceil(total / pageSize) || 1));
  const page = Math.max(1, Number(meta && meta.page || CONTENT_PAGE));
  CONTENT_TOTAL = total;
  CONTENT_PAGE_SIZE = pageSize;
  CONTENT_PAGE = page;
  if ($("content-page-size")) $("content-page-size").value = String(pageSize);
  if ($("content-page-input")) {
    $("content-page-input").value = String(page);
    $("content-page-input").max = String(pages);
  }
  if ($("content-page-info")) $("content-page-info").textContent =
    "No. " + page + " / " + pages + " Page · of " + fmtNum(total) + " items";
  if ($("content-first")) $("content-first").disabled = page <= 1;
  if ($("content-prev")) $("content-prev").disabled = page <= 1;
  if ($("content-next")) $("content-next").disabled = page >= pages;
  if ($("content-last")) $("content-last").disabled = page >= pages;
  pager.hidden = total <= pageSize;
}
function contentPageCount() {
  return Math.max(1, Math.ceil(CONTENT_TOTAL / CONTENT_PAGE_SIZE));
}
function goContentPage(page) {
  const pages = contentPageCount();
  const target = page <= 0 ? pages : Math.min(pages, Math.max(1, Math.round(Number(page) || 1)));
  if (target === CONTENT_PAGE) return;
  CONTENT_PAGE = target;
  refreshContents();
}
function changeContentPage(delta) { goContentPage(CONTENT_PAGE + Number(delta || 0)); }
function jumpContentPage() {
  const input = $("content-page-input");
  const value = input ? Number(input.value) : 1;
  if (!Number.isFinite(value) || value < 1) {
    if (input) { input.value = String(CONTENT_PAGE); input.focus(); }
    return;
  }
  goContentPage(value);
}
function handleContentPageInput(event) {
  if (event && event.key === "Enter") { event.preventDefault(); jumpContentPage(); }
}
function setContentPageSize() {
  const value = +(($('content-page-size') && $('content-page-size').value) || 10);
  CONTENT_PAGE_SIZE = [10, 20, 50, 100, 200].includes(value) ? value : 10;
  CONTENT_PAGE = 1;
  refreshContents();
}
async function refreshContents(resetPage = false) {
  const isCurrent = beginViewRequest("contents");
  const scope = PLATFORM + ":" + CONTENT_SRC;
  const clearResults = resetPage || scope !== CONTENT_RENDER_SCOPE;
  CONTENT_RENDER_SCOPE = scope;
  if (clearResults) {
    CONTENT_PAGE = 1;
    CONTENTS = []; selContent.clear();
    $("content-cards").innerHTML = `<div class="empty" role="status">Reading records for the current task…</div>`;
    $("content-table").innerHTML = empty(8, "Reading records for the current task…", "i-clock");
    renderContentPager({total:0, page:1, page_size:CONTENT_PAGE_SIZE});
    if ($("content-filter-count")) $("content-filter-count").textContent = "Reading…";
    updateContentSelBar();
  }
  let captureBounds;
  const dateHint = $("content-capture-help");
  try { captureBounds = contentCaptureBounds(); }
  catch (e) {
    if (dateHint) { dateHint.textContent = e.message; dateHint.dataset.error = "true"; }
    ["content-captured-from", "content-captured-to"].forEach(id => $(id)?.setAttribute("aria-invalid", "true"));
    if (clearResults) {
      $("content-cards").innerHTML = `<div class="empty" role="status">${esc(e.message)}</div>`;
      $("content-table").innerHTML = empty(8, e.message, "i-info");
      if ($("content-filter-count")) $("content-filter-count").textContent = "Please check the date range";
    }
    toast(e.message, "err"); return;
  }
  if (dateHint) {
    dateHint.textContent = "Filtered by device's current timezone, including the end day; capture time is the first time stored.";
    delete dateHint.dataset.error;
  }
  ["content-captured-from", "content-captured-to"].forEach(id => $(id)?.removeAttribute("aria-invalid"));
  const params = new URLSearchParams({
    platform: PLATFORM, page: String(CONTENT_PAGE),
    page_size: String(CONTENT_PAGE_SIZE), paginate: "true",
  });
  if (CONTENT_SRC) params.set("target_id", CONTENT_SRC);
  if (CONTENT_GROUP) params.set("group_name", CONTENT_GROUP);
  if (CONTENT_TAG) params.set("tag", CONTENT_TAG);
  for (const [key, value] of Object.entries(captureBounds)) params.set(key, value);
  const query = (($('content-search') && $('content-search').value) || "").trim();
  const mediaType = ($('content-type') && $('content-type').value) || "";
  const status = ($('content-status') && $('content-status').value) || "";
  const minLikes = +(($('content-min-likes') && $('content-min-likes').value) || 0);
  const minComments = +(($('content-min-comments') && $('content-min-comments').value) || 0);
  if (query) params.set("q", query);
  if (mediaType) params.set("media_type", mediaType);
  if (status) params.set("download_status", status);
  if (Number.isFinite(minLikes) && minLikes > 0) params.set("min_like_count", String(Math.floor(minLikes)));
  if (Number.isFinite(minComments) && minComments > 0) params.set("min_comment_count", String(Math.floor(minComments)));
  params.set("sort", ($('content-sort') && $('content-sort').value) || "captured_desc");
  let payload;
  try { payload = await api("/api/contents?" + params.toString()); }
  catch (e) {
    if (isCurrent()) {
      if (clearResults) {
        $("content-cards").innerHTML = `<div class="empty" role="status">Failed to load records, please reload.</div>`;
        $("content-table").innerHTML = empty(8, "Failed to load records, please reload", "i-info");
        if ($("content-filter-count")) $("content-filter-count").textContent = "Failed to load";
      }
      toast("Failed to load records:" + e.message, "err");
    }
    return;
  }
  if (!isCurrent()) return;
  const meta = Array.isArray(payload)
    ? { items: payload, total: payload.length, page: 1, page_size: CONTENT_PAGE_SIZE,
        pages: Math.max(1, Math.ceil(payload.length / CONTENT_PAGE_SIZE)) }
    : (payload || {});
  const pages = Math.max(1, Number(meta.pages || 1));
  if (CONTENT_PAGE > pages) { CONTENT_PAGE = pages; return refreshContents(); }
  const rows = Array.isArray(meta.items) ? meta.items : [];
  rows.forEach(row => {
    if (row.source && row.source.platform === PLATFORM && String(row.source.id) === String(row.target_id))
      CONTENT_SOURCE_CACHE.set(String(row.target_id), row.source);
  });
  if (meta.source && meta.source.platform === PLATFORM && String(meta.source.id) === CONTENT_SRC)
    CONTENT_SOURCE_CACHE.set(CONTENT_SRC, meta.source);
  populateContentSrc();
  CONTENTS = rows;
  if ($("content-filter-count")) $("content-filter-count").textContent =
    `Show ${rows.length} / ${Number(meta.total || rows.length)}`;
  const xhs = PLATFORM === "xhs";
  const useCards = effectiveContentViewMode() === "cards";
  $("content-title").textContent = xhs ? "Note records" : "Post Records";
  if ($("content-view-cards")) $("content-view-cards").classList.toggle("active", useCards);
  if ($("content-view-table")) $("content-view-table").classList.toggle("active", !useCards);
  $("content-table-wrap").style.display = useCards ? "none" : "";
  $("content-cards").style.display = useCards ? "" : "none";
  if (useCards) {
    setHtmlIfChanged($("content-cards"), rows.map(noteCard).join("")
      || `<div class="empty" style="columns:1">${ic("i-image")}<div class="empty-t">No post records</div></div>`);
    updateContentSelBar(); renderContentPager(meta);
    return;
  }
  const tableHtml = rows.map(r => {
    const description = esc(r.desc || "(No post caption entered)");
    const durText = r.duration ? (typeof fmtDur === "function" ? fmtDur(r.duration) : String(r.duration)) : "";
    const durBadge = durText ? `<span class="thumb-dur">${esc(durText)}</span>` : "";
    const specSub = [r.quality, durText].filter(Boolean).join(" · ");
    const hasLocal = Boolean(String(r.local_path || "").trim());
    return `<tr>
      <td class="content-check-cell"><label class="content-selection" title="Select this post"><input type="checkbox" data-id="${r.id}" aria-label="Select this post" onchange="contentToggleOne(${r.id}, this.checked)" ${selContent.has(r.id) ? "checked" : ""}></label></td>
      <td class="content-cover-cell"><span class="content-cover-box" onclick="openPreview(${r.id})" title="Click to preview in-app">${r.cover_url ? `<img class="thumb" src="${esc(safeMediaUrl(r.cover_url))}" alt="Cover" loading="lazy" referrerpolicy="no-referrer">` : `<span class="content-cover-empty">${ic(r.media_type === "images" ? "i-image" : "i-film")}</span>`}${durBadge}</span></td>
      <td class="content-desc-cell">
        <div class="content-desc-text clickable" title="${description}" onclick="openPreview(${r.id})">${description}</div>
        ${contentSourceMarkup(r)}
      </td>
      <td class="content-type-cell"><span class="content-kind">${((PLATFORM === "twitter" || PLATFORM === "facebook") && r.media_type === "images" && !r.cover_url && !hasLocal && !r.quality) ? "Plain text" : (r.media_type === "images" ? "Gallery" : "Video")}</span>${specSub ? `<span class="content-quality">${esc(specSub)}</span>` : ""}</td>
      <td class="content-record-time"><span class="content-origin-label">Fetched & stored</span>${contentCapturedTime(r.captured_at)}<div class="content-published-time">Publish · ${fmtTime(r.create_time)}</div></td>
      <td class="content-metrics num"><span class="metric like">${ic("i-heart")}${fmtNum(r.like_count)}</span><span class="metric">${ic("i-msg")}${fmtNum(r.comment_count)}</span></td>
      <td class="content-status-cell">
        <div class="content-status-row"><span class="pill ${r.download_status}">${contentStatusLabel(r.download_status)}</span>${r.error ? `<span class="warn-ic" data-tip="${esc(r.error)}" title="${esc(r.error)}">${ic("i-info")}</span>` : ""}</div>
        <div data-dl-prog="${r.id}">${renderInlineDownloadProgHtml(r.id, r.download_status)}</div>
        ${contentPathCell(r)}
      </td>
      <td class="content-action-cell acttd">
        <div class="content-action-buttons">
          <button type="button" class="ghost sm content-icon-btn" onclick="openPreview(${r.id})" data-tip="In-App Preview" title="In-App Preview" aria-label="Preview post">${ic("i-eye")}</button>
          ${(hasLocal || ((PLATFORM === "twitter" || PLATFORM === "facebook") && r.desc)) ? `<button type="button" class="ghost sm content-icon-btn" onclick="openMediaInHubForTranscript('monitor',${r.id})" data-tip="Extract copy & AI breakdown" title="Extract copy & AI breakdown" aria-label="Extract copy">${ic("i-captions")}</button>` : ""}
          ${hasLocal ? `<button type="button" class="ghost sm content-icon-btn local-path-action reveal" onclick="revealContentPath(${r.id},this)" data-tip="Show in folder" title="Show in folder" aria-label="Show in folder">${ic("i-folder")}</button>` : ""}
          ${["failed", "skipped"].includes(r.download_status) ? `<button type="button" class="ghost sm" onclick="retryDl(${r.id})">${r.download_status === "skipped" ? "Download" : "Retry"}</button>` : ""}
          ${(["douyin", "bilibili", "instagram", "twitter", "facebook", "youtube"].includes(PLATFORM) && r.download_status === "done") ? `<button type="button" class="ghost sm content-action-primary" onclick="pickRepostTarget(${r.id})">${ic("i-send")}Share</button>` : ""}
          ${(PLATFORM === "xhs" && r.download_status === "done") ? `<button class="ghost sm content-action-primary" onclick="repostDouyin(${r.id})">${ic("i-send")}Post to Douyin</button>` : ""}
          <button type="button" class="ghost sm content-action-delete danger" onclick="delContent(${r.id})" data-tip="Delete post" title="Delete post" aria-label="Delete post">${ic("i-trash")}</button>
        </div>
      </td>
    </tr>`;
  }).join("") || empty(8, "No posts", "i-film", "New works from monitored targets are automatically scraped and downloaded, and shown here");
  setHtmlIfChanged($("content-table"), tableHtml);
  updateContentSelBar(); renderContentPager(meta);
}
async function retryDl(id) {
  const btn = evtBtn();
  await withBusy(btn, "Retrying", async () => {
    try {
      const result = await api("/api/contents/" + id + "/retry-download", { method: "POST" });
      if (!result.ok) throw new Error(result.error || "Download incomplete");
      toast("Retry succeeded, post downloaded", "ok");
    } catch (e) { toast("Retry failed:" + e.message, "err", 7000); }
  });
  await refreshContents();
}
async function delContent(id) {
  if (!await uiConfirm({ title: "Delete post", message: "Delete this post record and its downloaded local files?", okText: "Delete", danger: true })) return;
  try { const r = await api("/api/contents/" + id + "?with_file=true", { method: "DELETE" }); toast(`Deleted (cleaned ${r.files_removed}  files)`, "ok"); refreshContents(); }
  catch (e) { toast("Failed to delete:" + e.message, "err"); }
}
