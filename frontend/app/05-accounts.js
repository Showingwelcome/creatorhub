// 05-accounts.js — Account list rendering, environment fingerprint editing, browser kernel catalog, and account-level actions.
// ─── Account ───
let ACCOUNTS = [], ALL_ACCOUNTS = [];
function findAnyAccount(id) {
  const num = Number(id);
  return ALL_ACCOUNTS.find(x => Number(x.id) === num) || ACCOUNTS.find(x => Number(x.id) === num);
}
let BROWSER_RUNTIMES = [];
let BROWSER_RUNTIME_ROOT = "";
let MONITORS = [], WATCHES = [], CONTENTS = [];
let COLLECTION_JOBS = [], COLLECTION_JOB_ID = 0, COLLECTION_PAGE = 1;
let COLLECTION_COMMENT_CONTENT_ID = 0, COLLECTION_COMMENT_PAGE = 1;
let COLLECTION_COMMENT_TIMER = null, COLLECTION_COMMENT_REQUEST = 0;
let DANMAKU_WATCHES = [];
let CHANNELS = [], PUBLISH_TASKS = [], WEBHOOKS = [], WEBHOOK_EDIT_ID = 0;
let CONTENT_SRC = "", CONTENT_GROUP = "", CONTENT_TAG = "";
const CONTENT_SOURCE_CACHE = new Map();
let CONTENT_RENDER_SCOPE = "";
const WATCH_RECORD_STATE = { comment: { cache: new Map(), scope: "" }, danmaku: { cache: new Map(), scope: "" } };
let COMMENT_SRC = "", COMMENT_GROUP = "", COMMENT_TAG = "";
let DANMAKU_SRC = "";
let CONTENT_PAGE = 1, CONTENT_PAGE_SIZE = 10, CONTENT_TOTAL = 0;
let COMMENT_PAGE = 1, COMMENT_PAGE_SIZE = 10, COMMENT_TOTAL = 0;
let DANMAKU_PAGE = 1, DANMAKU_PAGE_SIZE = 10, DANMAKU_TOTAL = 0;
function parseTags(raw) {
  const seen = new Set();
  return String(raw || "").split(/[,，、;；\s]+/).map(x => x.trim()).filter(x => {
    const key = x.toLocaleLowerCase();
    if (!x || seen.has(key)) return false;
    seen.add(key); return true;
  }).slice(0, 12);
}
function parseDanmakuKeywords(raw) {
  const seen = new Set();
  return String(raw || "").split(/[,，、;；\n]+/).map(x => x.trim()).filter(x => {
    const key = x.toLocaleLowerCase();
    if (!x || seen.has(key)) return false;
    seen.add(key); return true;
  }).slice(0, 12);
}
function parseDownloadKeywords(raw) {
  const seen = new Set();
  return String(raw || "").split(/[,，、;；\n]+/).map(x => x.trim()).filter(x => {
    const key = x.toLocaleLowerCase();
    if (!x || seen.has(key)) return false;
    seen.add(key); return true;
  }).slice(0, 30);
}
function itemTags(item) { return Array.isArray(item && item.tags) ? item.tags : []; }
let OPEN_META_COMBO = null;
function metaCatalog(kind) {
  // Both monitor types share the current platform's category lexicon; switching platforms does not carry over data from other platforms.
  const items = [...MONITORS, ...WATCHES, ...DANMAKU_WATCHES].filter(item => item.platform === PLATFORM);
  const values = kind === "group"
    ? items.map(item => item.group_name)
    : items.flatMap(itemTags);
  return [...new Set(values.filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, "zh-CN"));
}
function getMetaValue(id) {
  const input = typeof id === "string" ? $(id) : id;
  if (!input) return "";
  if (input._metaControl) return input._metaControl.value();
  return input.value || "";
}
function setMetaValue(id, value) {
  const input = typeof id === "string" ? $(id) : id;
  if (!input) return;
  if (input._metaControl) input._metaControl.set(value);
  else input.value = value || "";
}
function enhanceMetaControl(input, kind) {
  if (!input || input._metaControl) return;
  kind = kind || input.dataset.metaCombo || "group";
  const initial = input.value || "";
  const wrap = document.createElement("div");
  wrap.className = "meta-combo";
  input.parentNode.insertBefore(wrap, input);
  wrap.appendChild(input);
  input.type = "hidden";

  const box = document.createElement("div");
  box.className = "meta-combo-box";
  const query = document.createElement("input");
  query.type = "text";
  query.className = "meta-combo-query";
  query.autocomplete = "off";
  query.maxLength = kind === "group" ? 40 : 24;
  query.placeholder = input.getAttribute("placeholder") || (kind === "group" ? "Select or enter a new group" : "Select or enter a new tag");
  query.setAttribute("aria-label", kind === "group" ? "Select or create a group" : "Select or create a tag");
  const arrow = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  arrow.setAttribute("class", "meta-combo-arr");
  arrow.setAttribute("viewBox", "0 0 24 24");
  arrow.setAttribute("fill", "none");
  arrow.setAttribute("stroke", "currentColor");
  arrow.setAttribute("stroke-width", "2");
  arrow.innerHTML = '<path d="m6 9 6 6 6-6"/>';
  const panel = document.createElement("div");
  panel.className = "meta-combo-panel";
  panel.hidden = true;
  panel.setAttribute("role", "listbox");
  if (kind === "tags") panel.setAttribute("aria-multiselectable", "true");
  box.appendChild(query);
  wrap.appendChild(box);
  wrap.appendChild(arrow);
  wrap.appendChild(panel);

  let selected = kind === "tags" ? parseTags(initial) : String(initial || "").trim();
  function syncHidden() {
    input.value = kind === "tags" ? selected.join(",") : selected;
  }
  function renderTokens() {
    box.querySelectorAll(".meta-token").forEach(node => node.remove());
    if (kind !== "tags") return;
    selected.forEach(tag => {
      const chip = document.createElement("span");
      chip.className = "meta-token";
      const label = document.createElement("span");
      label.textContent = tag;
      const remove = document.createElement("button");
      remove.type = "button";
      remove.textContent = "×";
      remove.setAttribute("aria-label", "Remove tag " + tag);
      remove.addEventListener("click", event => {
        event.stopPropagation();
        selected = selected.filter(value => value !== tag);
        syncHidden(); renderTokens(); renderPanel();
        input.dispatchEvent(new Event("change", { bubbles: true }));
      });
      chip.append(label, remove);
      box.insertBefore(chip, query);
    });
  }
  function choose(value, create = false) {
    value = String(value || "").trim().slice(0, kind === "group" ? 40 : 24);
    if (kind === "group") {
      selected = value;
      query.value = value;
      syncHidden();
      close();
    } else if (value) {
      selected = selected.includes(value)
        ? selected.filter(item => item !== value)
        : [...selected, value].slice(0, 12);
      query.value = "";
      syncHidden(); renderTokens(); renderPanel();
      query.focus();
    }
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }
  function addOption(value, label, { isSelected = false, create = false, clear = false } = {}) {
    const option = document.createElement("button");
    option.type = "button";
    option.className = "meta-combo-opt" + (isSelected ? " selected" : "") + (create ? " create" : "");
    option.setAttribute("role", "option");
    option.setAttribute("aria-selected", isSelected ? "true" : "false");
    const mark = document.createElement("span");
    mark.className = "mark";
    mark.textContent = clear ? "×" : create ? "+" : isSelected ? "✓" : "";
    const text = document.createElement("span");
    text.textContent = label;
    option.append(mark, text);
    option.addEventListener("mousedown", event => event.preventDefault());
    option.addEventListener("click", () => choose(value, create));
    panel.appendChild(option);
  }
  function renderPanel() {
    panel.innerHTML = "";
    const rawQuery = query.value.trim();
    const needle = (kind === "group" && rawQuery === selected)
      ? "" : rawQuery.toLocaleLowerCase();
    let values = metaCatalog(kind);
    if (kind === "tags") values = [...new Set([...selected, ...values])];
    values = values.filter(value => !needle || value.toLocaleLowerCase().includes(needle));
    if (kind === "group" && !needle && selected) {
      addOption("", "No group set", { clear: true });
    }
    values.forEach(value => addOption(value, value, {
      isSelected: kind === "group" ? selected === value : selected.includes(value),
    }));
    const raw = rawQuery;
    const exact = metaCatalog(kind).some(value => value.toLocaleLowerCase() === raw.toLocaleLowerCase());
    if (raw && !exact && (kind === "group" ? raw !== selected : !selected.includes(raw))) {
      addOption(raw, `New ${kind === "group" ? "Group" : "Tags"}“${raw}”`, { create: true });
    }
    if (!panel.children.length) {
      const empty = document.createElement("div");
      empty.className = "meta-combo-empty";
      empty.textContent = `No selectable ${kind === "group" ? "Group" : "Tags"}, enter a name to create a new one`;
      panel.appendChild(empty);
    }
  }
  function open() {
    if (OPEN_META_COMBO && OPEN_META_COMBO !== control) OPEN_META_COMBO.close();
    OPEN_META_COMBO = control;
    renderPanel();
    panel.hidden = false;
    wrap.classList.add("open");
  }
  function close() {
    panel.hidden = true;
    wrap.classList.remove("open");
    if (OPEN_META_COMBO === control) OPEN_META_COMBO = null;
  }
  function commit() {
    const raw = query.value.trim();
    if (kind === "tags" && raw) {
      const tag = raw.slice(0, 24);
      if (!selected.includes(tag) && selected.length < 12) selected.push(tag);
      query.value = "";
      syncHidden(); renderTokens();
      input.dispatchEvent(new Event("change", { bubbles: true }));
    }
    else if (kind === "group") {
      selected = raw.slice(0, 40);
      syncHidden();
    }
  }
  const control = {
    close,
    value() { commit(); return input.value || ""; },
    set(value) {
      selected = kind === "tags" ? parseTags(value) : String(value || "").trim().slice(0, 40);
      query.value = kind === "group" ? selected : "";
      syncHidden(); renderTokens();
      if (!panel.hidden) renderPanel();
    },
  };
  input._metaControl = control;
  query.addEventListener("focus", open);
  query.addEventListener("input", () => {
    if (kind === "group") {
      selected = query.value.trim().slice(0, 40);
      syncHidden();
    } else if (/[,，、;；]$/.test(query.value)) {
      parseTags(query.value).forEach(tag => {
        if (!selected.includes(tag) && selected.length < 12) selected.push(tag);
      });
      query.value = ""; syncHidden(); renderTokens();
    }
    open();
  });
  query.addEventListener("keydown", event => {
    if (event.key === "Enter") {
      event.preventDefault(); event.stopPropagation();
      const raw = query.value.trim();
      if (raw) choose(raw, true);
      else if (kind === "group") close();
    } else if (event.key === "Backspace" && kind === "tags" && !query.value && selected.length) {
      selected.pop(); syncHidden(); renderTokens(); renderPanel();
    } else if (event.key === "Escape") {
      close();
    }
  });
  box.addEventListener("mousedown", event => {
    if (event.target !== query && !event.target.closest(".meta-token button")) {
      event.preventDefault(); query.focus(); open();
    }
  });
  if (input.id) {
    const label = document.querySelector(`label[for="${input.id}"]`);
    if (label) label.addEventListener("click", event => {
      event.preventDefault(); query.focus(); open();
    });
  }
  control.set(initial);
}
function enhanceAllMetaControls(root) {
  (root || document).querySelectorAll("input[data-meta-combo]").forEach(input =>
    enhanceMetaControl(input, input.dataset.metaCombo));
}
document.addEventListener("mousedown", event => {
  if (OPEN_META_COMBO && !event.target.closest(".meta-combo")) OPEN_META_COMBO.close();
}, true);
function monitorBaseName(t) { return t.target_kind === "keyword" ? "#" + t.keyword : (t.nickname || (t.sec_uid || "").slice(0, 12)); }
function watchBaseName(w) { return w.title || w.aweme_id || (w.sec_uid || "").slice(0, 12); }
function monitorName(t) { const base = monitorBaseName(t); return t.alias ? `${t.alias} · ${base}` : base; }
function watchName(w) { const base = watchBaseName(w); return w.alias ? `${w.alias} · ${base}` : base; }
function monitorById(id) { return MONITORS.find(t => t.id === id); }
function watchById(id) { return WATCHES.find(w => w.id === id); }
function srcChip(name) { return `<span class="src-chip" title="Source monitor: ${esc(name)}">${ic("i-target")}${esc(name)}</span>`; }
function metaChips(item, limit = 2) {
  const tags = itemTags(item), shown = tags.slice(0, limit), rest = tags.length - shown.length;
  const parts = [];
  if (item && item.group_name) parts.push(`<span class="meta-chip group" title="Group:${esc(item.group_name)}">${esc(item.group_name)}</span>`);
  shown.forEach(tag => parts.push(`<span class="meta-chip tag" title="Tags: ${esc(tag)}">#${esc(tag)}</span>`));
  if (rest > 0) parts.push(`<span class="meta-chip more" title="${esc(tags.slice(limit).join("、"))}">+${rest}</span>`);
  return parts.length ? `<div class="meta-stack">${parts.join("")}</div>` : `<span class="meta-empty">Ungrouped</span>`;
}
function sourceMeta(item) {
  if (!item) return "";
  const meta = (item.group_name || itemTags(item).length) ? metaChips(item, 1) : "";
  return `<div style="margin-top:4px">${srcChip(item.alias || (item.target_kind !== undefined ? monitorBaseName(item) : watchBaseName(item)))}</div>${meta ? `<div style="margin-top:4px">${meta}</div>` : ""}`;
}
function setFacetOptions(id, emptyLabel, values) {
  const sel = $(id); if (!sel) return "";
  const old = sel.value;
  const unique = [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b, "zh-CN"));
  sel.innerHTML = `<option value="">${emptyLabel}</option>` +
    unique.map(v => `<option value="${esc(v)}">${esc(v)}</option>`).join("");
  sel.value = unique.includes(old) ? old : "";
  if (sel._csSync) sel._csSync();
  return sel.value;
}
function populateMonitorFacets() {
  setFacetOptions("mon-group", "All groups", MONITORS.map(x => x.group_name));
  setFacetOptions("mon-tag", "All tags", MONITORS.flatMap(itemTags));
  CONTENT_GROUP = setFacetOptions("content-group", "All groups", MONITORS.map(x => x.group_name));
  CONTENT_TAG = setFacetOptions("content-tag", "All tags", MONITORS.flatMap(itemTags));
}
function populateWatchFacets() {
  setFacetOptions("watch-group", "All groups", WATCHES.map(x => x.group_name));
  setFacetOptions("watch-tag", "All tags", WATCHES.flatMap(itemTags));
  COMMENT_GROUP = setFacetOptions("comment-group", "All groups", WATCHES.map(x => x.group_name));
  COMMENT_TAG = setFacetOptions("comment-tag", "All tags", WATCHES.flatMap(itemTags));
}
function populateContentSrc() {
  const sel = $("content-src"); if (!sel) return;
  const sources = new Map(CONTENT_SOURCE_CACHE);
  MONITORS.filter(t => t.platform === PLATFORM).forEach(t => sources.set(String(t.id), {
    id: t.id, name: monitorName(t), deleted: false, target_kind: t.target_kind,
  }));
  if (CONTENT_SRC && !sources.has(CONTENT_SRC)) sources.set(CONTENT_SRC, {
    id: CONTENT_SRC, name: `Task #${CONTENT_SRC}(Source pending confirmation)`,
  });
  sel.innerHTML = `<option value="">All monitoring tasks</option>` +
    [...sources.values()].map(t => `<option value="${esc(String(t.id))}">${esc(t.name)}${t.deleted ? "" : ` · #${esc(String(t.id))}`}</option>`).join("");
  sel.value = CONTENT_SRC;
  if (sel._csSync) sel._csSync();
  updateContentScope();
}

function contentSource(r) {
  if (r.source && String(r.source.id) === String(r.target_id)) return r.source;
  const cached = CONTENT_SOURCE_CACHE.get(String(r.target_id));
  if (cached) return cached;
  const t = MONITORS.find(item => item.platform === PLATFORM && String(item.id) === String(r.target_id));
  return t ? { id: t.id, name: monitorName(t), deleted: false, target_kind: t.target_kind }
    : CONTENT_SOURCE_CACHE.get(String(r.target_id)) || { id: r.target_id, name: `Task #${r.target_id}(Source pending confirmation)` };
}
function contentSourceMarkup(r) {
  const source = contentSource(r), id = Number(source.id);
  const kind = source.deleted ? "Original task deleted; history retained" : source.target_kind === "keyword" ? "Historical keyword monitoring (discontinued)" : "Profile post monitoring";
  const label = esc(source.name || `Task #${id}`);
  return `<div class="content-origin"><span class="content-origin-label">Source task</span>
    ${Number.isSafeInteger(id) && id > 0 ? `<button type="button" class="content-source-link" onclick="showMonitorRecords(${id})" title="View logs for this task">${label}</button>` : `<span>${label}</span>`}
    <span class="content-origin-meta">${id > 0 ? `Task #${esc(String(source.id))} · ${kind}` : "Source task info not recorded"}</span></div>`;
}
function updateContentScope() {
  const title = $("content-scope-name"), hint = $("content-scope-hint");
  const source = CONTENT_SRC ? contentSource({ target_id: CONTENT_SRC }) : null;
  if (title) title.textContent = source ? source.name : "All monitoring tasks";
  if (hint) hint.textContent = source
    ? `View task #$ only{CONTENT_SRC} 's records${source.deleted ? " · Original task deleted" : ""}; crawl time refers to when it was first stored; retries won't change it.`
    : "Task summary for the current platform; click a source task to view it individually. Scrape time and post publish time are recorded separately.";
  if ($("content-show-all")) $("content-show-all").hidden = !CONTENT_SRC;
}
function showMonitorRecords(id) {
  const value = id == null ? "" : String(id);
  if (value && !/^[1-9]\d*$/.test(value)) return;
  CONTENT_SRC = value; CONTENT_GROUP = CONTENT_TAG = "";
  ["content-group", "content-tag", "content-search", "content-type", "content-status",
    "content-min-likes", "content-min-comments", "content-captured-from", "content-captured-to"].forEach(key => {
    const node = $(key); if (node) { node.value = ""; if (node._csSync) node._csSync(); }
  });
  if ($("content-sort")) { $("content-sort").value = "captured_desc"; $("content-sort")._csSync?.(); }
  selContent.clear(); populateContentSrc();
  globalThis.CreatorHubBridge?.navigate?.("monitors", true);
  globalThis.CreatorHubWorkbench?.showSection?.("monitors", "records");
  refreshContents(true);
  requestAnimationFrame(() => $("content-scope-name")?.focus({ preventScroll: true }));
}
function backToMonitorTasks() {
  globalThis.CreatorHubWorkbench?.showSection?.("monitors", "targets");
  requestAnimationFrame(() => document.querySelector(`[data-monitor-records="${CONTENT_SRC}"]`)?.focus({ preventScroll: true }));
}
function contentCaptureBounds(prefix = "content") {
  const from = $(prefix + "-captured-from")?.value || "", to = $(prefix + "-captured-to")?.value || "";
  if (from && to && from > to) throw new Error("Fetch start date must be earlier than or equal to the end date");
  const bounds = {};
  for (const [key, value] of [["captured_from", from], ["captured_before", to]]) {
    if (!value) continue;
    const date = new Date(value + "T00:00:00");
    if (!Number.isFinite(date.getTime())) throw new Error("Please enter a valid scrape date");
    if (key === "captured_before") date.setDate(date.getDate() + 1);
    bounds[key] = date.toISOString();
  }
  return bounds;
}
function contentCapturedTime(raw, milliseconds = false) {
  if (!raw) return `<span class="mut">Not recorded</span>`;
  const value = String(raw), date = new Date(/(?:Z|[+-]\d{2}:?\d{2})$/i.test(value) ? value : value + "Z");
  if (!Number.isFinite(date.getTime())) return `<span class="mut">Not recorded</span>`;
  return `<time class="content-captured-time" datetime="${esc(date.toISOString())}"><span>${esc(date.toLocaleDateString("zh-CN", { year: "numeric", month: "2-digit", day: "2-digit" }))}</span><span>${esc(date.toLocaleTimeString("zh-CN", { hour12: false }))}${milliseconds ? "." + String(date.getMilliseconds()).padStart(3, "0") : ""}</span></time>`;
}
function populateCommentSrc() {
  populateWatchRecordSource("comment");
}

// Shared task provenance for comments and danmaku; acquisition channel remains separate.
function watchRecordConfig(kind) {
  if (kind !== "comment" && kind !== "danmaku") throw new Error("Unknown record type");
  return kind === "comment"
    ? { module: "comments", label: "Comment", src: COMMENT_SRC, watches: WATCHES, refresh: refreshComments,
        pager: renderCommentPager, pageSize: COMMENT_PAGE_SIZE, state: WATCH_RECORD_STATE.comment }
    : { module: "danmaku", label: "Danmaku", src: DANMAKU_SRC, watches: DANMAKU_WATCHES, refresh: refreshDanmaku,
        pager: renderDanmakuPager, pageSize: DANMAKU_PAGE_SIZE, state: WATCH_RECORD_STATE.danmaku };
}
function watchRecordSource(kind, row) {
  const view = watchRecordConfig(kind), id = Number(row.watch_id || 0), source = row.watch_source;
  if (source && source.module === view.module && source.platform === PLATFORM && Number(source.id) === id) return source;
  const watch = view.watches.find(w => w.platform === PLATFORM && Number(w.id) === id);
  if (watch) return { id, module: view.module, platform: PLATFORM, name: watchName(watch), kind: watch.kind, deleted: false };
  const cached = view.state.cache.get(String(id));
  if (cached && cached.module === view.module && cached.platform === PLATFORM) return cached;
  return { id, module: view.module, platform: PLATFORM, unassigned: id === 0,
    name: id > 0 ? `${view.label}Task #${id}(Source pending confirmation)` : `Not linked ${view.label}Monitor` };
}
function updateWatchRecordScope(kind) {
  const view = watchRecordConfig(kind), source = view.src !== "" ? watchRecordSource(kind, { watch_id: view.src }) : null;
  if ($(kind + "-scope-name")) $(kind + "-scope-name").textContent = source ? source.name : `All ${view.label}Monitoring Tasks`;
  if ($(kind + "-scope-hint")) $(kind + "-scope-hint").textContent = source
    ? `${source.unassigned ? "Show only records not linked to monitoring" : `View only ${view.label}Task #${view.src} 's records`}${source.deleted ? " · Original task deleted" : ""}; crawl time refers to when it was first stored, not ${view.label}Send time.`
    : `Current platform's ${view.label}Record summary; click a source task to view it individually. Capture time refers to when it was first stored.`;
  if ($(kind + "-show-all")) $(kind + "-show-all").hidden = view.src === "";
}
function populateWatchRecordSource(kind) {
  const view = watchRecordConfig(kind), sel = $(kind + "-src"); if (!sel) return;
  const sources = new Map([...view.state.cache].filter(([, s]) => s.platform === PLATFORM && s.module === view.module));
  view.watches.filter(w => w.platform === PLATFORM).forEach(w => sources.set(String(w.id), watchRecordSource(kind, { watch_id: w.id })));
  sources.set("0", watchRecordSource(kind, { watch_id: 0 }));
  if (view.src !== "" && !sources.has(view.src)) sources.set(view.src, watchRecordSource(kind, { watch_id: view.src }));
  sel.innerHTML = `<option value="">All ${view.label}Monitoring Tasks</option>` + [...sources.values()].map(s =>
    `<option value="${esc(String(s.id))}">${esc(s.name)}${s.id > 0 && !s.deleted ? ` · #${esc(String(s.id))}` : ""}</option>`).join("");
  sel.value = view.src; sel._csSync?.(); updateWatchRecordScope(kind);
}
function showWatchRecords(kind, id) {
  if (kind !== "comment" && kind !== "danmaku") return;
  const value = id == null ? "" : String(id);
  if (value !== "" && (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value)))) return;
  const view = watchRecordConfig(kind);
  if (kind === "comment") { COMMENT_SRC = value; COMMENT_GROUP = COMMENT_TAG = ""; selComment.clear(); }
  else DANMAKU_SRC = value;
  for (const suffix of ["query", "ip-label", "group", "tag", "type", "min-likes", "time-start", "time-end", "captured-from", "captured-to"]) {
    const node = $(kind + "-" + suffix); if (node) { node.value = ""; node._csSync?.(); }
  }
  if ($(kind + "-sort")) { $(kind + "-sort").value = "captured_desc"; $(kind + "-sort")._csSync?.(); }
  populateWatchRecordSource(kind);
  globalThis.CreatorHubBridge?.navigate?.(view.module, true);
  globalThis.CreatorHubWorkbench?.showSection?.(view.module, "records");
  view.refresh(true);
  requestAnimationFrame(() => $(kind + "-scope-name")?.focus({ preventScroll: true }));
}
function backToWatchTasks(kind) {
  const view = watchRecordConfig(kind);
  globalThis.CreatorHubWorkbench?.showSection?.(view.module, "targets");
  requestAnimationFrame(() => document.querySelector(`[data-${kind}-records="${view.src}"]`)?.focus({ preventScroll: true }));
}
function watchRecordSourceMarkup(kind, row) {
  const view = watchRecordConfig(kind), source = watchRecordSource(kind, row), id = Number(source.id);
  const label = esc(source.name), linked = Number.isSafeInteger(id) && id >= 0;
  const detail = source.unassigned ? "Source monitoring info not recorded" : `${view.label}Task #${id}${source.deleted ? " · Original task deleted, history preserved" : source.kind === "user" ? " · Account monitoring" : " · Single post"}`;
  return `<div class="content-origin"><span class="content-origin-label">Source task</span>
    ${linked ? `<button type="button" class="content-source-link" onclick="showWatchRecords('${kind}',${id})" title="View logs for this source">${label}</button>` : `<span>${label}</span>`}
    <span class="content-origin-meta">${esc(detail)}</span>
    ${row.aweme_id ? `<span class="watch-record-work">Post ID: ${esc(row.aweme_id)}</span>` : ""}</div>`;
}
function watchRecordTimeMarkup(kind, row) {
  const captured = row.captured_at !== undefined ? row.captured_at : row.created_at;
  return `<span class="content-origin-label">Fetched & stored</span>${contentCapturedTime(captured, kind === "danmaku")}
    <div class="content-published-time">${kind === "comment" ? "Comment posting" : "Danmaku sending"} · ${fmtTime(row.create_time)}</div>`;
}
function prepareWatchRecordLoad(kind, resetPage) {
  const view = watchRecordConfig(kind), scope = PLATFORM + ":" + view.src;
  const clear = resetPage || view.state.scope !== scope; view.state.scope = scope;
  updateWatchRecordScope(kind);
  if (clear) {
    if (kind === "comment") { COMMENT_PAGE = 1; selComment.clear(); updateCommentSelBar(); }
    else DANMAKU_PAGE = 1;
    $(kind + "-table").innerHTML = empty(6, "Reading records for the current source…", "i-clock");
    view.pager({ total: 0, page: 1, page_size: view.pageSize });
    if ($(kind + "-filter-count")) $(kind + "-filter-count").textContent = "Reading…";
  }
  const hint = $(kind + "-capture-help");
  try {
    const bounds = contentCaptureBounds(kind);
    if (hint) { hint.textContent = "Filtered by device's current timezone, including the end day; capture time is the first time stored."; delete hint.dataset.error; }
    ["from", "to"].forEach(end => $(kind + "-captured-" + end)?.removeAttribute("aria-invalid"));
    return { bounds, clear };
  } catch (e) {
    if (hint) { hint.textContent = e.message; hint.dataset.error = "true"; }
    ["from", "to"].forEach(end => $(kind + "-captured-" + end)?.setAttribute("aria-invalid", "true"));
    $(kind + "-table").innerHTML = empty(6, e.message, "i-info");
    if ($(kind + "-filter-count")) $(kind + "-filter-count").textContent = "Please check the date range";
    toast(e.message, "err"); return null;
  }
}
function watchRecordLoadError(kind, error, clear) {
  if (clear) {
    $(kind + "-table").innerHTML = empty(6, "Failed to load records, please reload", "i-info");
    if ($(kind + "-filter-count")) $(kind + "-filter-count").textContent = "Failed to load";
  }
  toast("Failed to load records:" + error.message, "err");
}
function cacheWatchRecordSources(kind, meta, rows) {
  const view = watchRecordConfig(kind);
  const sources = rows.filter(r => r.watch_source && Number(r.watch_source.id) === Number(r.watch_id || 0)).map(r => r.watch_source);
  if (meta.watch_source && view.src !== "" && String(meta.watch_source.id) === view.src) sources.push(meta.watch_source);
  for (const source of sources) {
    if (source && source.platform === PLATFORM && source.module === view.module && Number.isSafeInteger(Number(source.id)) && Number(source.id) >= 0)
      view.state.cache.set(String(source.id), source);
  }
  populateWatchRecordSource(kind);
}
function onContentSrc() { CONTENT_SRC = $("content-src").value; selContent.clear(); updateContentScope(); refreshContents(true); }
function onCommentSrc() { COMMENT_SRC = $("comment-src").value; selComment.clear(); refreshComments(true); }
function onContentMetaFilter() {
  CONTENT_GROUP = $("content-group").value; CONTENT_TAG = $("content-tag").value;
  selContent.clear(); refreshContents(true);
}
function onCommentMetaFilter() {
  COMMENT_GROUP = $("comment-group").value; COMMENT_TAG = $("comment-tag").value;
  selComment.clear(); refreshComments(true);
}
function matchesMeta(item, groupName, tag) {
  return (!groupName || item.group_name === groupName) && (!tag || itemTags(item).includes(tag));
}
function onMonitorFilter() { renderMonitorRows(); }
function onWatchFilter() { renderWatchRows(); }
// A late refresh must not replace the row underneath an open menu or its dialog.
// Resume on real DOM/focus changes instead of polling or delaying the user's action.
function waitForAccountPaint(isCurrent) {
  const interacting = () => globalThis.CreatorHubWorkbench?.isInteracting?.()
    || !!_visibleModal() || !!document.querySelector("[data-ui-closing]")
    || !!document.activeElement?.closest("[data-account-menu]");
  if (!interacting() || !isCurrent()) return Promise.resolve();
  return new Promise(resolve => {
    const finish = () => {
      if (isCurrent() && interacting()) return;
      observer.disconnect(); document.removeEventListener("focusin", finish);
      document.removeEventListener("focusout", focusChanged); window.removeEventListener("hashchange", finish); resolve();
    };
    const focusChanged = () => queueMicrotask(finish);
    const observer = new MutationObserver(finish);
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["style", "class", "data-state", "data-ui-closing"] });
    document.addEventListener("focusin", finish); document.addEventListener("focusout", focusChanged);
    window.addEventListener("hashchange", finish); finish();
  });
}
async function refreshAccounts() {
  const isCurrent = beginViewRequest("accounts");
  let allAccs, workbench = [];
  const scopePf = GLOBAL_MODE ? "" : PLATFORM;
  try {
    [allAccs, workbench] = await Promise.all([
      api("/api/accounts"),
      api("/api/accounts/workbench" + (scopePf ? "?platform=" + scopePf : "")).catch(() => []),
    ]);
  }
  catch (e) {
    if (isCurrent() && !$("acc-table").querySelector("[data-account-id]")) $("acc-table").querySelector("tbody").innerHTML = empty(3, "Account not loaded yet", "i-info", "After checking the connection, click Refresh at the top right of the page.");
    return;
  }
  if (!isCurrent()) return;
  await waitForAccountPaint(isCurrent);
  if (!isCurrent()) return;
  ALL_ACCOUNTS = Array.isArray(allAccs) ? allAccs : [];
  ACCOUNTS = ALL_ACCOUNTS.filter(a => a.platform === PLATFORM);
  const accs = GLOBAL_MODE ? ALL_ACCOUNTS : ACCOUNTS;
  const accountWork = new Map((workbench || []).map(value => [Number(value.account_id), value]));
  $("stat-acc").textContent = accs.length;
  $("acc-table").querySelector("tbody").innerHTML = accs.map(a => {
    const work = accountWork.get(Number(a.id)) || { tasks: {}, unread_dm: 0, browser_open: false };
    const task = work.tasks || {};
    const isXhs = a.platform === "xhs";
    const isKs = a.platform === "kuaishou";
    const isChannels = a.platform === "shipinhao";
    const isTikTok = a.platform === "tiktok";
    const isBili = a.platform === "bilibili";
    const isIg = a.platform === "instagram";
    const isTw = a.platform === "twitter";
    const isFb = a.platform === "facebook";
    const isYt = a.platform === "youtube";
    const idName = isXhs ? "Xiaohongshu ID " : isKs ? "Kuaishou ID " : isChannels ? "Channels " : isTikTok ? "TikTok account " : isBili ? "UID " : (isIg || isTw || isYt) ? "@ " : isFb ? "FB " : "Douyin ID ";
    const secName = isChannels ? "finder_id " : isKs ? "Profile ID " : isXhs ? "user_id " : isTikTok ? "unique_id " : isBili ? "mid " : isIg ? "pk " : isTw ? "screen_name " : isFb ? "UID " : isYt ? "Channel ID " : "sec_uid ";
    const rawSecUid = String(a.sec_uid || "");
    const shortSecUid = rawSecUid.length > 18 ? rawSecUid.slice(0, 18) + "…" : rawSecUid;
    const idline = [
      a.douyin_id ? idName + esc(a.douyin_id) : null,
      a.sec_uid ? secName + esc(shortSecUid) : null,
    ].filter(Boolean).join(" · ");
    const loginDetails = isXhs
      ? [a.has_read_login ? "Read login saved" : "Read login not configured",
         a.has_creator ? "Creator login saved" : "Creator login not configured"]
      : [a.has_storage
          ? (a.status === "invalid" ? "Login state saved but verification failed" : "Login state valid")
          : "No login session"];
    const ksGender = ({ M: "Male", F: "Female", MALE: "Male", FEMALE: "Female" })[
      String(a.gender || "").toUpperCase()
    ] || String(a.gender || "");
    const detail = [
      isKs || a.aweme_count ? fmtNum(a.aweme_count || 0) + (isXhs ? " Note" : " Posts") : null,
      isKs ? fmtNum(a.following_count || 0) + " Follow" : null,
      isKs || a.follower_count ? fmtNum(a.follower_count || 0) + " Followers" : null,
      isKs ? fmtNum(a.total_favorited || 0) + " Likes received" : null,
      isKs && ksGender ? "Gender " + ksGender : null,
      isXhs ? "QR code login" : (a.login_type === "cookie" ? "Cookie login" : "QR code login"),
      ...loginDetails,
      `By ${a.monitor_count}  monitors in use`,
      `Task ${Number(task.pending || 0)} Pending execution / ${Number(task.running || 0)} Running / ${Number(task.blocked || 0)} Blocked / ${Number(task.failed || 0)} Failed`,
      work.unread_dm ? `${Number(work.unread_dm)} unread DMs` : null,
      a.created_at ? "Logged in at " + new Date(a.created_at + "Z").toLocaleString() : null,
    ].filter(Boolean).join(" · ");
    const pill = isXhs
      ? (a.has_creator
          ? `<span class="pill active has-ic ic-text" title="Creator login complete, ready to publish">${ic("i-film")}Creator account</span>`
          : `<span class="pill bare has-ic ic-text" title="Monitor/read only; creator platform not authorized, cannot publish">${ic("i-eye")}Load accounts</span>`)
      : `<span class="pill ${a.has_creator ? "active" : "bare"} has-ic ic-text" title="${a.has_creator ? "Creator login; works for Creator Center comment mode and can also be used for scraping" : "Regular scraping account"}">${a.has_creator ? ic("i-film") + "Creator account" : ic("i-card") + "Scraper account"}</span>`;
    // Proxy (risk-control isolation): with a proxy, show masked address + status + shared-use reminder; without one, highlight the direct-connection risk (neither forcibly blocks)
    const pxText = { ok: "Proxy OK", rotating: "Proxy OK (rotating exit)", drifted: "Proxy OK (exit IP changed)", bad: "Proxy unavailable", disabled: "Pool node disabled", bound: "Proxy bound (pending check)", unknown: "Proxy bound (not checked)", auth_error: "Proxy authentication failed", blocked: "Proxy blocked" };
    const pxCls = ["ok", "rotating", "drifted"].includes(a.proxy_status) ? "active" : ["bad", "auth_error", "blocked", "disabled"].includes(a.proxy_status) ? "invalid" : "bare";
    const pxWarnings = Array.isArray(a.proxy_warnings) ? a.proxy_warnings : [];
    const pxWarnTitle = pxWarnings.join("；");
    const sharedBadge = a.shared_proxy
      ? `<span class="pill pending" title="${esc(pxWarnTitle || "Multiple accounts on the same platform are sharing this proxy or exit IP; use one dedicated proxy per account whenever possible")}">⚠️ Shared proxy (${Number(a.shared_proxy_count || 2)}account)</span>`
      : (a.cross_platform_shared_proxy ? `<span class="pill bare" title="${esc(pxWarnTitle || "Reuse the same proxy across platforms")}">Cross-platform reuse</span>` : "");
    const directPill = pxWarnings.length
      ? `<span class="pill pending" title="${esc(pxWarnTitle)}">⚠️ Local direct connection</span>`
      : `<span class="mut" title="Currently using the local real network; a dedicated proxy is recommended for multiple accounts or overseas platforms">Local direct connection</span>`;
    const proxyWarnDetail = pxWarnings.length
      ? `<div class="ic-text" style="font-size:11px;margin-top:3px;color:var(--warn)">${ic("i-info")}${esc(pxWarnTitle)}</div>`
      : "";
    const proxyLine = a.has_proxy
      ? `<div class="mut" style="font-size:11px;margin-top:2px">Proxy <code>${esc(a.proxy)}</code> <span class="pill ${pxCls}">${pxText[a.proxy_status] || a.proxy_status}</span> ${sharedBadge}</div>${proxyWarnDetail}`
      : `<div class="ic-text" style="font-size:11px;margin-top:2px;color:var(--warn)">${ic("i-info")}${esc(pxWarnTitle || "No proxy configured (currently using direct local connection; tasks are not blocked. For multiple accounts on the same platform, it is recommended to configure separate proxies to prevent linking)")}</div>`;
    const browserLine = a.environment
      ? `<div class="mut" style="font-size:11px;margin-top:2px">Browser ${esc(loginEnvironmentText(a.environment))}</div>`
      : "";
    const fingerprintPlace = [a.fingerprint_country, a.fingerprint_region, a.fingerprint_city]
      .filter(Boolean).join(" · ");
    const fingerprintLine = a.fingerprint_ip
      ? `<div class="mut" style="font-size:11px;margin-top:2px">Fingerprint ${esc(a.fingerprint_id || "-")} · IP ${esc(a.fingerprint_ip)} · ${esc(fingerprintPlace || a.fingerprint_timezone || "Unknown region")}${a.exit_ip && !a.fingerprint_ip_matches_exit ? ' <span class="pill invalid">Does not match the current exit</span>' : ""}</div>`
      : `<div class="mut" style="font-size:11px;margin-top:2px">Fingerprint not yet generated by exit IP</div>`;
    const isolationLine = a.profile_isolated
      ? `<div class="mut" style="font-size:11px;margin-top:2px">Environment isolation <span class="pill active">Standalone Profile ${esc(a.profile_isolation_id || "")}</span></div>`
      : `<div class="ic-text" style="font-size:11px;margin-top:2px;color:var(--danger)">${ic("i-info")}Environment isolation issue: Profile duplicates another account or is unassigned</div>`;
    const environmentCheck = a.environment_check;
    const checkLine = environmentCheck && environmentCheck.enabled
      ? `<div class="mut" style="font-size:11px;margin-top:2px">Environment checkup <span class="pill ${environmentCheck.required ? "pending" : "active"}">${environmentCheck.required ? "Pending open" : "Prompted"}</span>${environmentCheck.last_opened_at ? ` · ${new Date(environmentCheck.last_opened_at).toLocaleString()}` : " · Auto-opens on first launch in a new environment"}</div>`
      : "";
    const reloginButton = isXhs && !a.has_read_login
      ? `<button class="sm warning-action" onclick="relogin(${a.id},'read')">Redo read login</button>`
      : (a.status === "invalid"
          ? `<button class="sm warning-action" onclick="relogin(${a.id})">Log in again</button>`
          : `<button class="ghost sm" onclick="relogin(${a.id})" title="${isXhs ? "Rescan QR code to log in to the current authorization" : "Rescan QR code to log in"}">Log in again</button>`);
    const creatorLoginButton = isXhs && !a.has_creator
      ? `<button class="ghost sm" onclick="relogin(${a.id},'creator')">Redo creator login</button>` : "";
    const accountStatusLabel = a.status === "invalid"
      ? "Login expired" : (isXhs && !a.has_read_login && a.has_creator ? "Creator login OK" : "Normal");
    return `<tr data-account-id="${a.id}">
      <td>
        <div class="user-cell">
          ${a.avatar ? `<img class="avatar" src="${esc(safeMediaUrl(a.avatar))}" alt="" referrerpolicy="no-referrer">` : `<span class="wb-avatar-fallback" aria-hidden="true">${esc((a.nickname || "Account").slice(0, 1))}</span>`}
          <div>
            <button type="button" class="wb-account-name" data-account-detail="${a.id}" aria-haspopup="dialog">${esc(a.nickname || "Unnamed account")}${ic("i-next")}</button>
            <div class="wb-account-meta">${idline || `Account #${a.id}`} · ${a.monitor_count || 0}  monitors</div>
            <div class="wb-account-pills">${pill}${!a.has_proxy ? directPill : `<span class="pill ${pxCls}">${pxText[a.proxy_status] || "Proxy status unknown"}</span>${sharedBadge}`}</div>
          </div>
        </div>
        <div data-account-info hidden><div class="wb-inspector-block"><h3>Account profile</h3><p>${idline}</p><p>${esc(detail)}</p></div>
          <div class="wb-inspector-block"><h3>Network & environment</h3>${proxyLine}${browserLine}${fingerprintLine}${isolationLine}${checkLine}</div></div>
      </td>
      <td><span class="pill ${a.status}">${accountStatusLabel}</span>${work.browser_open ? '<div class="mut" style="margin-top:6px"><span class="pill downloading">Browser is open</span></div>' : ""}${Number(task.total || 0) ? `<div class="mut" style="margin-top:6px">${Number(task.running || 0)} Running · ${Number(task.blocked || 0)} Blocked · ${Number(task.failed || 0)} Failed</div>` : ""}${work.unread_dm ? `<div class="mut" style="margin-top:4px">${Number(work.unread_dm)} unread DMs</div>` : ""}</td>
      <td class="acttd wb-account-actions">
        <button class="ghost sm" onclick="openAccountHub(${a.id})" title="View this account's own posts and data">Account Management</button>
        ${a.status === "invalid" ? reloginButton : `<button class="ghost sm" onclick="openAccountBrowser(${a.id})">Open browser</button>`}
        <span data-account-menu></span>
        <div data-account-actions>
        ${reloginButton}
        ${creatorLoginButton}
        <button class="ghost sm" onclick="refreshProfile(${a.id})">Refresh profile</button>
        <button class="ghost sm" onclick="openAccountHub(${a.id})" title="View this account's own posts and data">Account Management</button>
        <button class="ghost sm" onclick="openAccountBrowser(${a.id})" title="Open a real browser window with this account's login session to manually send/receive DMs, maintain, or capture APIs (changes are saved when the window closes)">Open browser</button>
        <button class="ghost sm" onclick="setBrowserBackend(${a.id})" title="Select local Chrome/Patchright or the open-source Fingerprint Chromium kernel">Environment</button>
        <button class="ghost sm" onclick="manageFingerprint(${a.id})" title="Generate a stable fingerprint, timezone, language, and geolocation based on the account's current exit IP">Fingerprint</button>
        ${environmentCheck && environmentCheck.enabled ? `<button class="ghost sm" onclick="checkBrowserEnvironment(${a.id})" title="Open the environment check page in this account's isolated profile to view actual IP, timezone, WebRTC, and fingerprint">Environment check</button>` : ""}
        <button class="ghost sm" onclick="setProxy(${a.id})" title="Set/assign a dedicated proxy for this account (prevents multi-account linking)">Proxy</button>
        ${a.has_proxy ? `<button class="ghost sm" onclick="testProxy(${a.id})" title="Verified with one live connection through this proxy">Test proxy</button>` : ""}
        <button class="ghost sm danger" onclick="delAccount(${a.id})" aria-label="Delete account">${ic("i-trash")}Delete</button>
        </div>
      </td>
    </tr>`;
  }).join("") || empty(3, "No accounts yet", "i-user", "Scan the QR code with the button above, or paste a Cookie to add an account");
  globalThis.CreatorHubWorkbench?.accountsUpdated?.();
  if ($("tb-acc")) $("tb-acc").textContent = accs.length;
  populateAccountSelect();
  if (typeof applyWatchForm === "function") applyWatchForm(false);
  else populateWatchAccount();
  populateCollectionAccount();
  if (["douyin", "bilibili"].includes(PLATFORM)) applyDanmakuForm(false);
  else populateDanmakuAccount();
  populatePubAcc();
  populateAcAccount();
  populateHubAccounts();
  populateTikTokAccounts();
  populateYouTubeToolsAccounts();
  const at = document.querySelector('.navitem.active');
  if (at && at.dataset.tab === "hub") refreshHubPanel();
}

let TIKTOK_USERS = [];
function populateTikTokAccounts() {
  const accounts = ACCOUNTS.filter(a => a.platform === "tiktok" && a.status !== "invalid" && a.has_storage);
  const options = accOptions(accounts, accounts.length ? "Select a TikTok account" : "No available TikTok accounts");
  for (const id of ["tk-account", "tk-comment-account"]) {
    const select = $(id);
    if (!select) continue;
    const previous = select.value;
    select.innerHTML = options;
    if (accounts.some(account => String(account.id) === previous)) select.value = previous;
    else if (accounts.length) select.value = String(accounts[0].id);
    select._csSync?.();
  }
  if (!TIKTOK_USERS.length) renderTikTokUsers();
}
function renderTikTokUsers() {
  const body = $("tk-user-results");
  if (!body) return;
  body.innerHTML = TIKTOK_USERS.map((user, index) => {
    const uniqueId = String(user.unique_id || "");
    const secUid = String(user.sec_uid || "");
    const avatar = user.avatar
      ? '<img class="avatar" src="' + esc(safeMediaUrl(user.avatar)) + '" alt="" referrerpolicy="no-referrer">'
      : '<span class="wb-avatar-fallback" aria-hidden="true">' + esc((user.nickname || uniqueId || "T").slice(0, 1)) + '</span>';
    const disabled = uniqueId ? "" : " disabled";
    return '<tr><td><div class="user-cell">' + avatar + '<div><b>'
      + esc(user.nickname || uniqueId || "Unnamed user") + '</b><div class="mut">'
      + (uniqueId ? "@" + esc(uniqueId) : "Missing unique_id") + '</div></div></div></td>'
      + '<td><code>' + esc(user.uid || "—") + '</code><div class="mut" title="' + esc(secUid)
      + '">sec_uid ' + esc(secUid ? secUid.slice(0, 22) + (secUid.length > 22 ? "…" : "") : "—") + '</div></td>'
      + '<td>' + fmtNum(user.follower_count || 0) + ' Followers<div class="mut">'
      + fmtNum(user.following_count || 0) + ' Following · ' + fmtNum(user.video_count || 0) + ' Video</div></td>'
      + '<td class="wrap" style="max-width:260px" title="' + esc(user.signature || "") + '">' + esc((user.signature || "—").slice(0, 120)) + '</td>'
      + '<td class="acttd"><button class="ghost sm"' + disabled + ' onclick="runTikTokUserAction(' + index + ',\'follow\')">Follow</button>'
      + '<button class="ghost sm"' + disabled + ' onclick="runTikTokUserAction(' + index + ',\'unfollow\')">Unfollow</button>'
      + '<button class="ghost sm"' + disabled + ' onclick="runTikTokUserAction(' + index + ',\'send_dm\')">DM</button></td></tr>';
  }).join("") || empty(5, "No TikTok user results", "i-user", "Select a logged-in account and enter a nickname or unique_id to search");
}
async function searchTikTokUsers() {
  const accountId = Number($("tk-account")?.value || 0);
  const keyword = $("tk-user-query")?.value.trim() || "";
  const maxResults = Math.max(1, Math.min(100, Number($("tk-user-limit")?.value || 30)));
  let valid = true;
  valid = setFieldError($("tk-account"), !accountId ? "Select a TikTok account" : "") && valid;
  valid = setFieldError($("tk-user-query"), !keyword ? "Enter user keywords" : "") && valid;
  if (!valid) return;
  const status = $("tk-user-status");
  if (status) status.textContent = "Searching via the logged-in page…";
  await withBusy(evtBtn(), "Searching", async () => {
    try {
      const result = await api("/api/tiktok/users/search", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ account_id: accountId, keyword, max_results: maxResults }),
      });
      TIKTOK_USERS = Array.isArray(result.items) ? result.items : [];
      renderTikTokUsers();
      if (status) status.textContent = result.error
        ? "Back " + TIKTOK_USERS.length + "  results;" + result.error
        : "Found " + TIKTOK_USERS.length + "  users";
    } catch (e) {
      TIKTOK_USERS = [];
      renderTikTokUsers();
      if (status) status.textContent = "Search failed: " + e.message;
      toast("TikTok user search failed:" + e.message, "err");
    }
  });
}
async function runTikTokUserAction(index, action) {
  const user = TIKTOK_USERS[index];
  if (!user) return;
  const accountId = Number($("tk-account")?.value || 0);
  if (!accountId) { toast("Select a TikTok execution account", "err"); return; }
  const labels = { follow: "Follow", unfollow: "Unfollow", send_dm: "DM" };
  let content = "";
  if (action === "send_dm") {
    const value = await uiPrompt({
      title: "DM @" + (user.unique_id || user.nickname || "TikTok Users"),
      hint: "After submission, tasks are subject to unified rate limiting and risk control; manual verification is required when no explicit receipt is returned.",
      multiline: true, rows: 4,
    });
    if (value === null) return;
    content = value.trim();
    if (!content) { toast("DM content cannot be empty", "err"); return; }
  } else if (!await uiConfirm({
    title: labels[action] + "Confirm",
    message: "Confirm action on @" + (user.unique_id || user.nickname || "This user") + " Run" + labels[action] + "？",
    danger: action === "unfollow",
  })) return;
  const runNow = Boolean($("tk-action-run-now")?.checked);
  try {
    const result = await api("/api/account-actions", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        account_id: accountId, action, target_uid: user.uid || "",
        target_sec_uid: user.unique_id || "", target_nick: user.nickname || user.unique_id || "",
        content, run_now: runNow,
      }),
    });
    const uncertain = result.status === "uncertain"
      || String(result.execution_error || "").startsWith("write_uncertain:");
    const message = uncertain
      ? labels[action] + "Submitted; result pending verification:" + (result.execution_error || "Please check on TikTok")
      : result.ran ? labels[action] + "Success" : labels[action] + "Task #" + result.id + " Queued";
    toast(message, uncertain ? "info" : result.ran ? "ok" : "info", 7000);
    refreshTaskQueueBadge();
  } catch (e) { toast(labels[action] + "Failed:" + e.message, "err"); }
}
async function createTikTokCommentTask() {
  const accountId = Number($("tk-comment-account")?.value || 0);
  const awemeId = $("tk-aweme-id")?.value.trim() || "";
  const authorUniqueId = $("tk-author-id")?.value.trim() || "";
  const content = $("tk-comment-content")?.value.trim() || "";
  const targetCommentId = $("tk-target-comment-id")?.value.trim() || "";
  const targetText = $("tk-target-text")?.value.trim() || "";
  let valid = true;
  valid = setFieldError($("tk-comment-account"), !accountId ? "Select a TikTok account" : "") && valid;
  valid = setFieldError($("tk-aweme-id"), !awemeId ? "Enter a post link or ID" : "") && valid;
  valid = setFieldError($("tk-author-id"), /^\d+$/.test(awemeId) && !authorUniqueId ? "When entering only the post ID, the author's @username is required" : "") && valid;
  valid = setFieldError($("tk-comment-content"), !content ? "Enter a comment" : "") && valid;
  valid = setFieldError($("tk-target-text"), targetCommentId && !targetText ? "Reply tasks require the original text of the target comment" : "") && valid;
  if (!valid) return;
  await withBusy(evtBtn(), "Submitting", async () => {
    try {
      const result = await api("/api/tiktok/comment-tasks", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          account_id: accountId, aweme_id: awemeId, author_unique_id: authorUniqueId, content,
          target_comment_id: targetCommentId, target_text: targetText,
          target_nick: $("tk-target-nick")?.value.trim() || "",
          run_now: Boolean($("tk-comment-run-now")?.checked),
        }),
      });
      const uncertain = result.status === "uncertain"
        || String(result.execution_error || "").startsWith("write_uncertain:");
      const message = uncertain
        ? "Comment submitted, result pending verification:" + (result.execution_error || "Please check on TikTok")
        : result.ran ? "Comment published" : "Comment task #" + result.id + " Queued";
      toast(message, uncertain ? "info" : result.ran ? "ok" : "info", 7000);
      if (!uncertain) {
        $("tk-comment-content").value = "";
        $("tk-target-comment-id").value = "";
        $("tk-target-text").value = "";
        $("tk-target-nick").value = "";
      }
      refreshCommentTasks();
      refreshTaskQueueBadge();
    } catch (e) { toast("Failed to create TikTok comment task:" + e.message, "err"); }
  });
}

// ── YouTube engagement, real watching, warming & multi-channel tools ──
let YT_SEARCH_ITEMS = [];
let YT_SEARCH_SCOPE = "videos";
let YT_MANAGED_CHANNELS = [];
let YT_WARMUP_ITEMS = [];

function populateYouTubeToolsAccounts() {
  const accounts = ACCOUNTS.filter(a => a.platform === "youtube" && a.status !== "invalid" && a.has_storage);
  const options = accOptions(accounts, accounts.length ? "Select a YouTube account" : "No available YouTube accounts");
  for (const id of ["yt-act-account", "yt-watch-account", "yt-warmup-account", "yt-search-account"]) {
    const select = $(id);
    if (!select) continue;
    const previous = select.value;
    select.innerHTML = options;
    if (accounts.some(account => String(account.id) === previous)) select.value = previous;
    else if (accounts.length) select.value = String(accounts[0].id);
    select._csSync?.();
  }
  syncYouTubeInteractForm();
  syncYouTubeWatchForm();
  syncYouTubeSearchForm();
  if (!YT_SEARCH_ITEMS.length) renderYouTubeSearchResults();
  if (!YT_MANAGED_CHANNELS.length) renderYouTubeManagedChannels();
  if (!YT_WARMUP_ITEMS.length) renderYouTubeWarmupResults();
}

function syncYouTubeInteractForm() {
  const act = $("yt-act-type")?.value || "like";
  const isRename = act === "change_profile_name";
  const isComment = act === "comment" || act === "reply_comment";
  const isReply = act === "reply_comment";
  const isBatchLike = act === "like_video_comments";
  const isSub = act === "subscribe" || act === "unsubscribe";
  const isCommentLike = act === "like_comment" || act === "unlike_comment";

  $("yt-act-target-row")?.classList.toggle("hidden", isRename);
  $("yt-act-cid-row")?.classList.toggle("hidden", !isReply);
  $("yt-act-comment-row")?.classList.toggle("hidden", !isComment);
  $("yt-act-batch-row")?.classList.toggle("hidden", !isBatchLike);
  $("yt-act-name-row")?.classList.toggle("hidden", !isRename);

  const lbl = $("yt-act-target-label");
  const inp = $("yt-act-target");
  if (lbl && inp) {
    if (isSub) {
      lbl.textContent = "Target channel or video link";
      inp.placeholder = "https://www.youtube.com/@handle, /channel/UC..., or any video link from that channel";
    } else if (isCommentLike || isReply) {
      lbl.textContent = "Target comment link or video link";
      inp.placeholder = "Contains a direct comment link with ?lc=..., or paste the video link and enter the target comment ID below";
    } else {
      lbl.textContent = "Target video / Shorts link or 11-character ID";
      inp.placeholder = "https://www.youtube.com/watch?v=..., youtu.be/..., /shorts/..., or an 11-character video ID";
    }
  }
}

function syncYouTubeWatchForm() {
  const pctMode = ($("yt-watch-mode")?.value || "seconds") === "percentage";
  $("yt-watch-sec-row")?.classList.toggle("hidden", pctMode);
  $("yt-watch-pct-row")?.classList.toggle("hidden", !pctMode);
  $("yt-watch-limit-row")?.classList.toggle("hidden", !pctMode);
}

function syncYouTubeSearchForm() {
  const isVideos = ($("yt-search-scope")?.value || "videos") === "videos";
  for (const id of ["yt-search-date-row", "yt-search-dur-row", "yt-search-sort-row"]) {
    $(id)?.classList.toggle("hidden", !isVideos);
  }
}

async function runYouTubeInteract() {
  const accountId = Number($("yt-act-account")?.value || 0);
  const action = $("yt-act-type")?.value || "like";
  const targetUrl = $("yt-act-target")?.value.trim() || "";
  const commentText = $("yt-act-comment")?.value.trim() || "";
  const targetCommentId = $("yt-act-cid")?.value.trim() || "";
  const likeCount = Math.max(1, Math.min(20, Number($("yt-act-like-count")?.value || 3)));
  const isRandom = Boolean($("yt-act-random")?.checked);
  const newName = $("yt-act-new-name")?.value.trim() || "";
  const channelName = $("yt-act-channel")?.value.trim() || "";

  let valid = true;
  valid = setFieldError($("yt-act-account"), !accountId ? "Select an available YouTube account" : "") && valid;
  if (action !== "change_profile_name") {
    valid = setFieldError($("yt-act-target"), !targetUrl ? "Enter the target link or ID" : "") && valid;
  } else {
    setFieldError($("yt-act-target"), "");
    valid = setFieldError($("yt-act-new-name"), !newName ? "Enter a new channel display name" : "") && valid;
  }
  if (action === "comment" || action === "reply_comment") {
    valid = setFieldError($("yt-act-comment"), !commentText ? "Enter a comment or reply" : "") && valid;
  } else {
    setFieldError($("yt-act-comment"), "");
  }
  if (!valid) return;

  const actionLabels = {
    like: "Video like", unlike: "Unlike", dislike: "Video dislike", undislike: "Remove dislike",
    subscribe: "Subscribe to channel", unsubscribe: "Unsubscribe",
    comment: "Post comment", reply_comment: "Reply to comments",
    like_comment: "Like comment", unlike_comment: "Unlike comment",
    like_video_comments: "Bulk like comments", change_profile_name: "Edit channel name",
  };
  const label = actionLabels[action] || action;
  const status = $("yt-act-status");
  if (status) status.textContent = `Opening isolated browser to run "${label}」…`;

  await withBusy(evtBtn(), "Running", async () => {
    try {
      const res = await api("/api/youtube/interact", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          account_id: accountId, action, target_url: targetUrl,
          comment_text: commentText, target_comment_id: targetCommentId,
          like_count: likeCount, is_random: isRandom,
          new_name: newName, channel_name: channelName,
        }),
      });
      let extra = "";
      if (res.result && typeof res.result === "object") {
        if (typeof res.result.liked_count === "number") extra = `(Total likes ${res.result.liked_count}  comments)`;
        else if (res.result.comment_id) extra = `(Comment link/ID: ${res.result.comment_id}）`;
        else if (res.result.new_name) extra = `(New name: ${res.result.new_name}）`;
      }
      if (status) status.textContent = `${label}Execution succeeded${extra}`;
      toast(`YouTube ${label}Success ${extra}`, "ok", 6000);
      if (action === "comment" || action === "reply_comment") $("yt-act-comment").value = "";
      refreshTaskQueueBadge();
    } catch (e) {
      if (status) status.textContent = `${label}Failed: ${e.message}`;
      toast(`YouTube ${label}Failed: ${e.message}`, "err", 7000);
    }
  });
}

async function runYouTubeWatch() {
  const accountId = Number($("yt-watch-account")?.value || 0);
  const videoUrl = $("yt-watch-url")?.value.trim() || "";
  const usePercentage = ($("yt-watch-mode")?.value || "seconds") === "percentage";
  const durationSeconds = Math.max(5, Math.min(600, Number($("yt-watch-seconds")?.value || 35)));
  const percentage = Math.max(5, Math.min(100, Number($("yt-watch-pct")?.value || 50)));
  const percentageLimit = Math.max(10, Math.min(600, Number($("yt-watch-pct-limit")?.value || 120)));
  const skipAds = Boolean($("yt-watch-skip-ads")?.checked);
  const likeVideo = Boolean($("yt-watch-like")?.checked);
  const subscribeChannel = Boolean($("yt-watch-sub")?.checked);
  const commentText = $("yt-watch-comment")?.value.trim() || "";
  const channelName = $("yt-watch-channel")?.value.trim() || "";

  let valid = true;
  valid = setFieldError($("yt-watch-account"), !accountId ? "Select an available YouTube account" : "") && valid;
  valid = setFieldError($("yt-watch-url"), !videoUrl ? "Enter a video/Shorts link or 11-character ID" : "") && valid;
  if (!valid) return;

  const status = $("yt-watch-status");
  const resultBox = $("yt-watch-result");
  if (status) status.textContent = "Actually playing the video in the isolated browser; do not close the window early…";
  if (resultBox) { resultBox.classList.add("hidden"); resultBox.innerHTML = ""; }

  await withBusy(evtBtn(), "Watching", async () => {
    try {
      const res = await api("/api/youtube/watch", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          account_id: accountId, video_url: videoUrl,
          duration_seconds: durationSeconds, use_percentage: usePercentage,
          percentage, percentage_limit: percentageLimit,
          like_video: likeVideo, subscribe_channel: subscribeChannel,
          comment_text: commentText, skip_ads: skipAds, channel_name: channelName,
        }),
      });
      const st = res.stats || {};
      const pctText = st.view_percentage != null ? `${st.view_percentage}%` : "—";
      const durText = st.video_duration ? `${st.video_duration}s` : "Unknown";
      if (status) status.textContent = `Watch completed: watched ${st.view_time || 0} sec (approx. ${pctText}）`;
      if (resultBox) {
        resultBox.classList.remove("hidden");
        resultBox.innerHTML =
          `<div class="platform-callout" role="status"><svg aria-hidden="true"><use href="#i-check"/></svg>`
          + `<div><b>Real full watch · ${esc(res.video_id || "")}</b>`
          + `<p>Actual views <b>${esc(String(st.view_time || 0))} sec</b>(Watch-through rate ${esc(pctText)} / Total video length ${esc(durText)}）`
          + ` · Likes: ${st.liked ? "Liked" : "Not executed"} · Subscribed: ${st.subscribed ? "Subscribed" : "Not executed"} · Comment: ${st.commented ? "Published" : "Not executed"}</p></div></div>`;
      }
      toast("YouTube video watch completed", "ok", 6000);
      refreshTaskQueueBadge();
    } catch (e) {
      if (status) status.textContent = "Watch failed:" + e.message;
      toast("YouTube video watch failed:" + e.message, "err", 7000);
    }
  });
}

function renderYouTubeWarmupResults() {
  const body = $("yt-warmup-results");
  if (!body) return;
  body.innerHTML = YT_WARMUP_ITEMS.map(item => {
    const url = String(item.url || "");
    const safe = safeUrl(url);
    const linkHtml = safe
      ? `<a href="${esc(safe)}" target="_blank" rel="noopener noreferrer">${esc(url)}</a>`
      : esc(url || "—");
    return `<tr><td class="wrap">${linkHtml}</td>`
      + `<td>${esc(String(item.watched_seconds || 0))} sec</td>`
      + `<td><span class="pill ${item.liked ? "ok" : ""}">${item.liked ? "Random likes completed" : "Watch only"}</span></td></tr>`;
  }).join("") || empty(3, "No account-warming records", "i-sparkles", "Enter interest keywords, then click \"Start Account-Warming Browsing\" to run");
}

async function runYouTubeWarmup() {
  const accountId = Number($("yt-warmup-account")?.value || 0);
  const keyword = $("yt-warmup-keyword")?.value.trim() || "";
  const maxVideos = Math.max(1, Math.min(8, Number($("yt-warmup-count")?.value || 2)));
  const watchSeconds = Math.max(5, Math.min(180, Number($("yt-warmup-sec")?.value || 20)));
  const likeProbability = Math.max(0, Math.min(100, Number($("yt-warmup-prob")?.value || 50))) / 100;

  let valid = true;
  valid = setFieldError($("yt-warmup-account"), !accountId ? "Select an available YouTube account" : "") && valid;
  valid = setFieldError($("yt-warmup-keyword"), !keyword ? "Enter account-warming search keywords" : "") && valid;
  if (!valid) return;

  const status = $("yt-warmup-status");
  if (status) status.textContent = `Searching "${keyword}」 and simulate browsing/watching (total ${maxVideos} )…`;

  await withBusy(evtBtn(), "Farming in progress", async () => {
    try {
      const res = await api("/api/youtube/warmup", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          account_id: accountId, keyword,
          max_videos: maxVideos, watch_seconds: watchSeconds, like_probability: likeProbability,
        }),
      });
      const sum = res.summary || {};
      YT_WARMUP_ITEMS = Array.isArray(sum.videos) ? sum.videos : [];
      renderYouTubeWarmupResults();
      const likedN = sum.liked_count != null ? sum.liked_count : YT_WARMUP_ITEMS.filter(v => v.liked).length;
      if (status) status.textContent = `Farming completed: watched ${sum.watched_count || YT_WARMUP_ITEMS.length} videos, randomly like ${likedN} items`;
      toast(`YouTube warming completed (watched ${sum.watched_count || YT_WARMUP_ITEMS.length} items / likes ${likedN} )`, "ok", 6000);
      refreshTaskQueueBadge();
    } catch (e) {
      if (status) status.textContent = "Farming failed:" + e.message;
      toast("YouTube warming failed:" + e.message, "err", 7000);
    }
  });
}

function renderYouTubeSearchResults() {
  const body = $("yt-search-results");
  if (!body) return;
  if (YT_SEARCH_SCOPE === "channels") {
    body.innerHTML = YT_SEARCH_ITEMS.map((ch, idx) => {
      const handle = String(ch.unique_id || ch.sec_uid || ch.uid || "");
      const url = String(ch.url || (handle ? `https://www.youtube.com/${handle.startsWith("@") ? handle : "channel/" + handle}` : ""));
      const safe = safeUrl(url);
      const av = ch.avatar
        ? `<img class="avatar" src="${esc(safeMediaUrl(ch.avatar))}" alt="" referrerpolicy="no-referrer">`
        : `<span class="wb-avatar-fallback" aria-hidden="true">${esc((ch.nickname || "Y").slice(0, 1))}</span>`;
      return `<tr><td><div class="user-cell">${av}<div><b>${esc(ch.nickname || handle || "Unnamed channel")}</b><div class="mut">${esc((ch.signature || "").slice(0, 80))}</div></div></div></td>`
        + `<td><code>${esc(handle || "—")}</code></td>`
        + `<td>${fmtNum(ch.follower_count || 0)} Subscribe<div class="mut">${fmtNum(ch.aweme_count || 0)} Video</div></td>`
        + `<td class="acttd"><button class="ghost sm" onclick="quickYouTubeResultAction(${idx},'subscribe')">Subscribe</button>`
        + (safe ? `<a class="btn ghost sm" href="${esc(safe)}" target="_blank" rel="noopener noreferrer">Profile</a>` : "")
        + `</td></tr>`;
    }).join("") || empty(4, "No channel search results", "i-search", "Enter keywords and select \"Channels\" as the search scope");
    return;
  }

  body.innerHTML = YT_SEARCH_ITEMS.map((v, idx) => {
    const vid = String(v.video_id || "");
    const title = String(v.title || v.desc || vid || "Untitled video");
    const author = String(v.author_name || "");
    const handle = String(v.channel_handle || v.channel_id || "");
    const url = String(v.source_url || (vid ? `https://www.youtube.com/watch?v=${vid}` : ""));
    const safe = safeUrl(url);
    const dur = v.duration ? `${Math.floor(v.duration / 60)}:${String(v.duration % 60).padStart(2, "0")}` : "";
    return `<tr><td class="wrap" style="max-width:340px"><b>${esc(title.slice(0, 96))}</b><div class="mut">${esc(vid)}${dur ? " · " + esc(dur) : ""}${v.published_text ? " · " + esc(v.published_text) : ""}</div></td>`
      + `<td>${esc(author || "—")}<div class="mut"><code>${esc(handle || "—")}</code></div></td>`
      + `<td>${fmtNum(v.play_count || 0)} Plays</td>`
      + `<td class="acttd">`
      + `<button class="ghost sm" onclick="quickYouTubeResultAction(${idx},'like')">Like</button>`
      + `<button class="ghost sm" onclick="quickYouTubeResultAction(${idx},'watch')">Watch</button>`
      + `<button class="ghost sm" onclick="quickYouTubeResultAction(${idx},'comment')">Comment</button>`
      + (safe ? `<a class="btn ghost sm" href="${esc(safe)}" target="_blank" rel="noopener noreferrer">Open</a>` : "")
      + `</td></tr>`;
  }).join("") || empty(4, "No YouTube search results", "i-search", "Enter keywords to filter searched videos or channels, and import likes / views / comments with one click");
}

async function searchYouTubeTools() {
  const accountId = Number($("yt-search-account")?.value || 0);
  const keyword = $("yt-search-query")?.value.trim() || "";
  const scope = $("yt-search-scope")?.value || "videos";
  const uploadDate = $("yt-search-date")?.value || "";
  const duration = $("yt-search-dur")?.value || "";
  const sortBy = $("yt-search-sort")?.value || "";
  const limit = Math.max(1, Math.min(120, Number($("yt-search-limit")?.value || 20)));

  let valid = true;
  valid = setFieldError($("yt-search-account"), !accountId ? "Select an available YouTube account" : "") && valid;
  valid = setFieldError($("yt-search-query"), !keyword ? "Enter search keywords" : "") && valid;
  if (!valid) return;

  const status = $("yt-search-status");
  if (status) status.textContent = "Searching YouTube…";

  await withBusy(evtBtn(), "Searching", async () => {
    try {
      const res = await api("/api/youtube/search", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          account_id: accountId, keyword, scope,
          upload_date: scope === "videos" ? uploadDate : "",
          duration: scope === "videos" ? duration : "",
          sort_by: scope === "videos" ? sortBy : "",
          limit, max_pages: Math.max(1, Math.min(6, Math.ceil(limit / 15))),
        }),
      });
      YT_SEARCH_SCOPE = scope;
      YT_SEARCH_ITEMS = Array.isArray(res.items) ? res.items : [];
      renderYouTubeSearchResults();
      if (status) {
        status.textContent = res.error
          ? `Back to ${YT_SEARCH_ITEMS.length}  (${res.source || "api"}）；${res.error}`
          : `Found $ in total{YT_SEARCH_ITEMS.length} items${scope === "channels" ? "Channel" : "Video"}(Channel: ${res.source || "api"}）`;
      }
    } catch (e) {
      YT_SEARCH_ITEMS = [];
      renderYouTubeSearchResults();
      if (status) status.textContent = "Search failed: " + e.message;
      toast("YouTube search failed:" + e.message, "err");
    }
  });
}

async function quickYouTubeResultAction(index, mode) {
  const item = YT_SEARCH_ITEMS[index];
  if (!item) return;
  const accountId = Number($("yt-search-account")?.value || 0);
  if (!accountId) { toast("Please select a YouTube execution account first", "err"); return; }
  const isCh = YT_SEARCH_SCOPE === "channels";
  const targetUrl = isCh
    ? String(item.url || (item.unique_id ? `https://www.youtube.com/${item.unique_id}` : item.sec_uid || ""))
    : String(item.source_url || (item.video_id ? `https://www.youtube.com/watch?v=${item.video_id}` : ""));
  if (!targetUrl) { toast("This entry is missing a valid link", "err"); return; }

  if (mode === "watch") {
    if ($("yt-watch-account")) { $("yt-watch-account").value = String(accountId); $("yt-watch-account")._csSync?.(); }
    if ($("yt-watch-url")) $("yt-watch-url").value = targetUrl;
    globalThis.CreatorHubWorkbench?.showSection?.("youtube-tools", "yt-watch");
    toast("Pre-filled the \"Real Viewing\" form. Adjust the duration and start watching", "info");
    return;
  }
  if (mode === "comment") {
    if ($("yt-act-account")) { $("yt-act-account").value = String(accountId); $("yt-act-account")._csSync?.(); }
    if ($("yt-act-type")) { $("yt-act-type").value = "comment"; $("yt-act-type")._csSync?.(); }
    syncYouTubeInteractForm();
    if ($("yt-act-target")) $("yt-act-target").value = targetUrl;
    globalThis.CreatorHubWorkbench?.showSection?.("youtube-tools", "yt-interact");
    $("yt-act-comment")?.focus();
    toast("Pre-filled \"Interaction\" → \"Post main comment\", fill in the content, then execute", "info");
    return;
  }
  const label = mode === "subscribe" ? "Subscribe to this channel" : "Like this video";
  const okConfirm = await uiConfirm({
    title: `Confirm ${label}`,
    message: `Confirm using the currently selected YouTube account for "${item.title || item.nickname || targetUrl}」 run ${label}？`,
  });
  if (!okConfirm) return;
  try {
    await api("/api/youtube/interact", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        account_id: accountId,
        action: mode === "subscribe" ? "subscribe" : "like",
        target_url: targetUrl,
        channel_name: $("yt-act-channel")?.value.trim() || "",
      }),
    });
    toast(`YouTube ${label}Success`, "ok", 5000);
    refreshTaskQueueBadge();
  } catch (e) {
    toast(`YouTube ${label}Failed: ${e.message}`, "err", 7000);
  }
}

function renderYouTubeManagedChannels() {
  const body = $("yt-channel-results");
  if (!body) return;
  body.innerHTML = YT_MANAGED_CHANNELS.map((ch, idx) => {
    const name = String(ch.name || ch.title || "");
    const handle = String(ch.handle || ch.channel_id || "");
    const av = ch.avatar
      ? `<img class="avatar" src="${esc(safeMediaUrl(ch.avatar))}" alt="" referrerpolicy="no-referrer">`
      : `<span class="wb-avatar-fallback" aria-hidden="true">${esc((name || "C").slice(0, 1))}</span>`;
    return `<tr><td><div class="user-cell">${av}<div><b>${esc(name || "Unnamed channel")}</b></div></div></td>`
      + `<td><code>${esc(handle || "—")}</code></td>`
      + `<td>${esc(ch.subscribers_text || (ch.subscribers_count ? fmtNum(ch.subscribers_count) : "—"))}</td>`
      + `<td><span class="pill ${ch.is_selected ? "ok" : ""}">${ch.is_selected ? "Current default" : "Switchable"}</span></td>`
      + `<td class="acttd"><button class="ghost sm" onclick="applyYouTubeBrandChannel(${idx})">Set as active channel</button></td></tr>`;
  }).join("") || empty(5, "Multi-channel list not synced yet", "i-user", "Click “Sync Multiple Channels Under Account” to read all personal and brand channels under this Google account");
}

function applyYouTubeBrandChannel(index) {
  const ch = YT_MANAGED_CHANNELS[index];
  if (!ch) return;
  const name = String(ch.name || ch.title || ch.handle || "").trim();
  if (!name) return;
  for (const id of ["yt-act-channel", "yt-watch-channel", "pub-yt-channel"]) {
    if ($(id)) $(id).value = name;
  }
  toast(`Moved "$"{name}」 as the current brand channel for operations (Interact / Watch / Publish filled in sync)`, "ok", 5000);
}

async function syncYouTubeManagedChannels() {
  const accountId = Number($("yt-search-account")?.value || $("yt-act-account")?.value || 0);
  if (!accountId) { toast("Please select an available YouTube account first", "err"); return; }
  const status = $("yt-search-status");
  if (status) status.textContent = "Reading the list of manageable channels under the current Google account…";
  await withBusy(evtBtn(), "Syncing", async () => {
    try {
      const res = await api("/api/youtube/channels", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ account_id: accountId }),
      });
      YT_MANAGED_CHANNELS = Array.isArray(res.items) ? res.items : [];
      renderYouTubeManagedChannels();
      if (status) {
        status.textContent = res.error
          ? `Read ${YT_MANAGED_CHANNELS.length}  channels; ${res.error}`
          : `Synced ${YT_MANAGED_CHANNELS.length}  manageable channels (tunnel: ${res.source || "api"}）`;
      }
      toast(`Synced ${YT_MANAGED_CHANNELS.length}  YouTube channels`, "ok");
    } catch (e) {
      if (status) status.textContent = "Failed to sync multiple channels:" + e.message;
      toast("Failed to sync multiple channels:" + e.message, "err");
    }
  });
}
