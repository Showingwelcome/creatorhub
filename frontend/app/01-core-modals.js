// 01-core-modals.js — Core network request wrapper, global busy indicator, form helpers, and generic dialog modals.
const $ = (id) => document.getElementById(id);
// While a user-initiated slow operation (opening a browser to scrape/post comments, parsing links, etc.) is running, pause the 8s polling refresh,
// Otherwise the periodic re-render will wipe the button's "…" loading state.
let INFLIGHT = 0;
// Global busy badge:>Only shows after 350ms (no flicker during fast polling); spinning ring + seconds waited + concurrency.
// Real progress percentage isn't available (browser automation / API calls are opaque), so fake it with a timer"In progress"clear visibility.
// Busy = pending requests (_apiActive) or user slow operations (INFLIGHT); concurrency count uses INFLIGHT (number of user-triggered operations).
let _apiActive = 0, _apiFailures = 0, _barTimer = null, _busyStart = 0, _busyTick = null, _busyHint = "";
function _isBusy() { return _apiActive > 0 || INFLIGHT > 0; }
function _busyShow() {
  const sp = $("busy-spinner");
  if (sp && _isBusy()) { sp.classList.add("on"); sp.setAttribute("aria-hidden", "false"); }
}
function _busyLabel() {
  const l = $("bs-label"); if (!l) return;
  const sec = Math.floor((Date.now() - _busyStart) / 1000);
  l.textContent = "Processing " + (INFLIGHT > 1 ? "×" + INFLIGHT + " · " : "") + sec + " sec" + (_busyHint ? " · " + _busyHint : "");
}
function _barSync() {
  if (_isBusy()) {
    if (!_barTimer) {                 // Idle -> Busy: start timer; only actually shown after 350ms
      _busyStart = Date.now();
      _barTimer = setTimeout(_busyShow, 350);
      _busyTick = setInterval(_busyLabel, 250);
    }
  } else {                            // All finished: clean up and hide
    clearTimeout(_barTimer); _barTimer = null;
    clearInterval(_busyTick); _busyTick = null;
    _busyHint = "";
    const sp = $("busy-spinner"); if (sp) { sp.classList.remove("on"); sp.setAttribute("aria-hidden", "true"); }
    const l = $("bs-label"); if (l) l.textContent = "Processing";
  }
}
// A late response must never repaint another platform/account or an older query.
const VIEW_REQUESTS = new Map();
let VIEW_SERIAL = 0;
function beginViewRequest(key, scope = () => "") {
  const serial = ++VIEW_SERIAL, platform = PLATFORM, extra = scope();
  VIEW_REQUESTS.set(key, serial);
  return () => VIEW_REQUESTS.get(key) === serial && PLATFORM === platform && scope() === extra;
}
function apiErrorMessage(detail, status) {
  if (Array.isArray(detail)) return detail.map(item => {
    const field = (item.loc || []).filter(x => x !== "body").join(".");
    return `${field ? field + ": " : ""}${item.msg || "Invalid input format"}`;
  }).join("；");
  return typeof detail === "string" ? detail : `Request failed (${status}）`;
}
function scheduleToApi(value) {
  if (!value) return null;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) throw new Error("Invalid reservation time format");
  if (localDateTimeValue(date.toISOString()) !== value.slice(0, 16)) throw new Error("This local time doesn't exist; please select again");
  return date.toISOString();
}
function localDateTimeValue(value) {
  if (!value) return "";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  const pad = n => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
function safeHttpUrl(value) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  try {
    const url = new URL(raw, typeof location === "undefined" ? "http://localhost" : location.href);
    if (!["http:", "https:"].includes(url.protocol)) return "";
    return url.href;
  } catch (_) { return ""; }
}
function safeMediaUrl(value) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  if (raw.startsWith("/api/") || raw.startsWith("blob:") || raw.startsWith("data:image/")) return raw;
  try {
    const baseHref = typeof location === "undefined" ? "http://localhost" : location.href;
    const pageOrigin = typeof location === "undefined" ? "http://localhost" : location.origin;
    const url = new URL(raw, baseHref);
    if (!["http:", "https:"].includes(url.protocol)) return "";
    const host = (url.hostname || "").toLowerCase();
    const isPreview = typeof document !== "undefined" && document.documentElement?.dataset?.preview === "true";
    if (!isPreview && url.protocol === "https:" && (host === "twimg.com" || host.endsWith(".twimg.com"))) {
      return `/api/tw-media-thumb?url=${encodeURIComponent(url.href)}`;
    }
    if (!isPreview && url.protocol === "https:" && (host.endsWith(".cdninstagram.com") || host.endsWith(".fbcdn.net"))) {
      return `/api/ig-media-thumb?url=${encodeURIComponent(url.href)}`;
    }
    if (!isPreview && url.origin !== pageOrigin) {
      return `/api/thumb?url=${encodeURIComponent(url.href)}`;
    }
    return url.href;
  } catch (_) { return ""; }
}
function setHtmlIfChanged(el, nextHtml) {
  if (!el) return false;
  const html = String(nextHtml ?? "");
  if (el._lastHtml === html && el._lastDomHtml === el.innerHTML && el.childNodes.length > 0) return false;
  el._lastHtml = html;
  el.innerHTML = html;
  el._lastDomHtml = el.innerHTML;
  return true;
}
// JSON encoding handles the JS string, then HTML encoding handles the attribute.
function jsArg(value) { return esc(JSON.stringify(String(value ?? ""))); }

function apiFetch(path, options) {
  return fetch(path, { ...options, credentials: "same-origin" });
}

// FormData upload wrapper with real byte progress, speed, and cancel (replaces the progress-less fetch upload).
function apiUploadWithProgress(path, formData, { onProgress = null, signal = null } = {}) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", path, true);
    xhr.withCredentials = true;
    try {
      const adminToken = sessionStorage.getItem("creatorhub-risk-admin-token") || "";
      if (adminToken) xhr.setRequestHeader("X-CreatorHub-Admin-Token", adminToken);
    } catch (e) {}
    xhr.setRequestHeader("X-CreatorHub-Actor", "creatorhub-web");
    const startedAt = Date.now();
    if (xhr.upload && typeof onProgress === "function") {
      xhr.upload.onprogress = e => {
        const loaded = Number(e.loaded || 0);
        const total = e.lengthComputable ? Number(e.total || 0) : 0;
        const elapsedSec = Math.max(0.1, (Date.now() - startedAt) / 1000);
        const speedBps = loaded / elapsedSec;
        const percent = total > 0 ? Math.min(99, Math.round((loaded * 100) / total)) : null;
        const etaSeconds = (total > loaded && speedBps > 0) ? Math.max(1, Math.round((total - loaded) / speedBps)) : null;
        try { onProgress({ loaded, total, percent, speedBps, etaSeconds }); } catch (_) {}
      };
    }
    const onAbort = () => { try { xhr.abort(); } catch (_) {} };
    if (signal) {
      if (signal.aborted) { onAbort(); reject(new Error("Upload canceled")); return; }
      signal.addEventListener("abort", onAbort, { once: true });
    }
    const cleanup = () => { if (signal) signal.removeEventListener("abort", onAbort); };
    xhr.onload = () => {
      cleanup();
      let body = {};
      try { body = JSON.parse(xhr.responseText || "{}"); } catch (_) {}
      if (xhr.status >= 200 && xhr.status < 300) {
        if (typeof onProgress === "function") {
          try { onProgress({ loaded: 1, total: 1, percent: 100, speedBps: 0, etaSeconds: 0 }); } catch (_) {}
        }
        resolve(body);
        return;
      }
      const err = new Error(apiErrorMessage(body.detail, xhr.status));
      err.status = xhr.status;
      err.detail = body.detail;
      reject(err);
    };
    xhr.onerror = () => { cleanup(); reject(new Error("Network error while uploading, please retry")); };
    xhr.onabort = () => { cleanup(); reject(new Error("Upload canceled")); };
    xhr.send(formData);
  });
}
window.apiUploadWithProgress = apiUploadWithProgress;

const api = async (path, opts) => {
  const workbenchRequest = globalThis.CreatorHubWorkbench?.requestStarted?.({ path, method: (opts?.method || "GET").toUpperCase() });
  _apiActive++; _barSync();
  let timeout = null, timedOut = false;
  try {
    opts = { ...(opts || {}) };
    if (typeof navigator !== "undefined" && !navigator.onLine && opts.method && opts.method.toUpperCase() !== "GET") {
      throw new Error("Currently offline, content saved; please submit manually once the connection is restored");
    }
    // Bound read-only refreshes; never abort a write and imply it was not sent.
    if ((!opts.method || opts.method.toUpperCase() === "GET") && !opts.signal) {
      const controller = new AbortController();
      opts.signal = controller.signal;
      timeout = setTimeout(() => { timedOut = true; controller.abort(); }, 60000);
    }
    const headers = new Headers(opts.headers || {});
    try {
      const adminToken = sessionStorage.getItem("creatorhub-risk-admin-token") || "";
      if (adminToken) headers.set("X-CreatorHub-Admin-Token", adminToken);
    } catch (e) {}
    headers.set("X-CreatorHub-Actor", "creatorhub-web");
    opts.headers = headers;
    const send = async options => {
      const r = await apiFetch(path, options);
      if (!r.ok) {
        const body = await r.json().catch(() => ({}));
        const error = new Error(apiErrorMessage(body.detail, r.status));
        error.status = r.status;
        error.detail = body.detail;
        throw error;
      }
      return await r.json();
    };
    const result = window.CreatorHubSubmissions ? await window.CreatorHubSubmissions.run(path, opts, send) : await send(opts);
    globalThis.CreatorHubWorkbench?.requestResult?.({ path, request: workbenchRequest, ok: true, method: (opts.method || "GET").toUpperCase() });
    return result;
  } catch (e) {
    _apiFailures++;
    globalThis.CreatorHubWorkbench?.requestResult?.({ path, request: workbenchRequest, ok: false, method: (opts?.method || "GET").toUpperCase() });
    if (timedOut) throw new Error("Read timed out, please try again later");
    throw e;
  } finally { clearTimeout(timeout); _apiActive--; _barSync(); }
};

// ─── UI helpers ───
const ic = (id) => `<svg aria-hidden="true"><use href="#${id}"/></svg>`;
// Button loading state: swap to spinner+label and return restore(). With INFLIGHT pausing polling, the loading state survives re-renders.
function btnLoading(btn, label) {
  if (!btn) return () => {};
  const html = btn.innerHTML, dis = btn.disabled;
  // Preserve occupied width through nested busy states, without freezing mobile layout.
  const minWidth = btn.style.minWidth, width = btn.style.width;
  const measured = typeof btn.getBoundingClientRect === "function" ? Math.ceil(btn.getBoundingClientRect().width) : 0;
  if (measured) btn.style.width = btn.style.minWidth = `min(${measured}px, 100%)`;
  const busy = btn.getAttribute("aria-busy");
  btn.setAttribute("aria-busy", "true");
  btn.disabled = true; btn.classList.add("busy");
  btn.innerHTML = `<span class="spin"></span>${label ? `<span>${esc(label)}</span>` : ""}`;
  return () => { try {
    btn.innerHTML = html; btn.disabled = dis; btn.style.minWidth = minWidth; btn.style.width = width; btn.classList.remove("busy");
    if (busy === null) btn.removeAttribute("aria-busy"); else btn.setAttribute("aria-busy", busy);
  } catch (e) {} };
}
// Wrap a user-initiated slow operation: button spinner + pause polling (so the 8s re-render doesn't wipe the loading state).
// btn can be null (no-button case); fn is the actual async logic.
async function withBusy(btn, label, fn) {
  const restore = btnLoading(btn, label);
  INFLIGHT++; _barSync();
  try { return await fn(); }
  finally { INFLIGHT--; restore(); _barSync(); }
}
// Get the clicked button from the inline onclick handler (the event is valid only during the synchronous phase)
function evtBtn() { try { return event.target.closest("button"); } catch (e) { return null; } }
function toast(msg, type = "info", ms = 3600) {
  // Composer errors belong beside its return action, not over the retry button.
  if (globalThis.CreatorHubWorkbench?.feedback?.({ message: msg, type })) return;
  const box = $("toasts");
  const el = document.createElement("div");
  el.className = `toast ${type}`;
  el.setAttribute("role", type === "err" ? "alert" : "status");
  const sym = type === "ok" ? "i-check" : type === "err" ? "i-x" : "i-info";
  el.innerHTML = `${ic(sym)}<span>${esc(msg)}</span>` +
    `<button class="toast-close" type="button" aria-label="Disable notifications">${ic("i-x")}</button>`;
  box.appendChild(el);
  let timer = null;
  const dismiss = () => {
    if (!el.isConnected || el.classList.contains("hide")) return;
    clearTimeout(timer); el.classList.add("hide"); setTimeout(() => el.remove(), 250);
  };
  el.querySelector(".toast-close").addEventListener("click", dismiss);
  // Long errors remain readable; pointer/keyboard interaction pauses dismissal.
  const duration = type === "err" ? Math.max(ms, 8000) : ms;
  const resume = () => {
    clearTimeout(timer);
    if (!el.matches(":hover") && !el.contains(document.activeElement)) timer = setTimeout(dismiss, duration);
  };
  el.addEventListener("mouseenter", () => clearTimeout(timer));
  el.addEventListener("mouseleave", resume);
  el.addEventListener("focusin", () => clearTimeout(timer));
  el.addEventListener("focusout", resume);
  timer = setTimeout(dismiss, duration);
}
const empty = (cols, text, icon = "i-inbox", sub = "", composer = "") =>
  `<tr><td colspan="${cols}"><div class="empty">` +
  `<div class="empty-ic">${ic(icon)}</div><div class="empty-t">${esc(text)}</div>` +
  `${sub ? `<div class="empty-sub">${esc(sub)}</div>` : ""}${composer ? `<button type="button" class="ghost sm" data-open-composer="${esc(composer)}">${ic("i-plus")}New</button>` : ""}</div></td></tr>`;
const skeleton = (cols, rows = 3) => {
  let out = "";
  for (let i = 0; i < rows; i++) {
    let tds = "";
    for (let c = 0; c < cols; c++) tds += `<td><span class="sk" style="width:${40 + ((i + c) % 4) * 18}%"></span></td>`;
    out += `<tr>${tds}</tr>`;
  }
  return out;
};

// ─── form interaction helpers ───
function setFieldError(el, message = "") {
  if (!el) return false;
  const field = el.closest(".form-field") || el.parentElement;
  const errorId = el.id ? el.id + "-error" : "";
  let error = errorId ? $(errorId) : field && field.querySelector(".field-error");
  if (message) {
    el.setAttribute("aria-invalid", "true");
    if (!error && field) {
      error = document.createElement("p");
      error.className = "field-error";
      if (errorId) error.id = errorId;
      error.setAttribute("role", "alert");
      field.appendChild(error);
    }
    if (error) {
      error.textContent = message;
      if (errorId) {
        const ids = new Set((el.getAttribute("aria-describedby") || "").split(/\s+/).filter(Boolean));
        ids.add(errorId); el.setAttribute("aria-describedby", [...ids].join(" "));
      }
    }
    return false;
  }
  el.removeAttribute("aria-invalid");
  if (errorId) {
    const ids = (el.getAttribute("aria-describedby") || "").split(/\s+/).filter(id => id && id !== errorId);
    if (ids.length) el.setAttribute("aria-describedby", ids.join(" "));
    else el.removeAttribute("aria-describedby");
  }
  if (error) error.remove();
  return true;
}
function toggleSecretInput(id, btn) {
  const input = $(id);
  if (!input) return;
  const show = input.type === "password";
  input.type = show ? "text" : "password";
  if (btn) {
    btn.setAttribute("aria-pressed", show ? "true" : "false");
    btn.setAttribute("aria-label", show ? "Hide API Key" : "Show API Key");
    btn.innerHTML = ic(show ? "i-eye-off" : "i-eye");
  }
  input.focus({ preventScroll: true });
}
function insertTextVar(inputId, token) {
  const el = $(inputId);
  if (!el) return;
  const start = el.selectionStart ?? el.value.length;
  const end = el.selectionEnd ?? el.value.length;
  el.value = el.value.slice(0, start) + token + el.value.slice(end);
  const next = start + token.length;
  el.focus();
  try { el.setSelectionRange(next, next); } catch (e) {}
  el.dispatchEvent(new Event("input", { bubbles: true }));
}
function isAiCustomSource() {
  return Boolean($("ai-source-custom")?.checked);
}
function isAiCustomRequired() {
  return isAiCustomSource() && Boolean($("ai-enabled")?.checked);
}
function validateAiField(el, required = false) {
  if (!el) return true;
  const value = el.value.trim();
  if (required && !value) return setFieldError(el, el.id === "ai-model" ? "Enter the model name" : "Enter the API endpoint");
  if (el.id === "ai-base" && value) {
    try {
      const url = new URL(value);
      if (!/^https?:$/.test(url.protocol)) throw new Error("protocol");
    } catch (e) { return setFieldError(el, "Enter a valid address starting with http:// or https://"); }
  }
  if (el.id === "ai-proxy-url" && $("ai-proxy-mode")?.value === "custom") {
    if (!value) return setFieldError(el, "Please enter the proxy address when selecting a custom proxy");
    try {
      const url = new URL(value);
      if (!/^(https?|socks5h?):$/.test(url.protocol)) throw new Error("protocol");
    } catch (e) { return setFieldError(el, "Enter a valid proxy address (http:// or socks5://)"); }
  }
  if (el.id === "ai-temp" && value) {
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0 || n > 2) return setFieldError(el, "Temperature must be a number between 0–2, or left blank");
  }
  return setFieldError(el, "");
}
function validateAiSettings(requireConfigured = false) {
  const custom = isAiCustomSource();
  const required = requireConfigured || Boolean($("ai-enabled")?.checked);
  const fields = [$("ai-temp"), $("ai-proxy-url")];
  if (custom) fields.unshift($("ai-base"), $("ai-model"));
  else {
    setFieldError($("ai-base"), "");
    setFieldError($("ai-model"), "");
  }
  const valid = fields.filter(Boolean).map(el =>
    validateAiField(el, custom && required && (el.id === "ai-base" || el.id === "ai-model"))
  ).every(Boolean);
  if (!valid) {
    const first = fields.find(el => el && el.getAttribute("aria-invalid") === "true");
    if (first) first.focus({ preventScroll: false });
    if ($("ai-msg")) $("ai-msg").textContent = "Fix the configuration items marked in red first";
  }
  return valid;
}
function validateNotificationConfig() {
  const el = $("n-config");
  try {
    const value = JSON.parse(el.value || "{}");
    if (!value || Array.isArray(value) || typeof value !== "object") throw new Error("object");
    return setFieldError(el, "");
  } catch (e) {
    return setFieldError(el, "Enter a valid JSON object, e.g. {\"token\":\"...\"}");
  }
}

// ─── dialog focus / scroll management ───
const _modalTriggers = new WeakMap();
function _visibleModal() {
  return [...document.querySelectorAll(".pv-overlay[role='dialog']")].reverse()
    .find(el => !el.hasAttribute("data-ui-closing") && getComputedStyle(el).display !== "none");
}
function modalOpened(el) {
  if (!el) return;
  const active = document.activeElement;
  if (active && active !== document.body) _modalTriggers.set(el, active);
  document.body.classList.add("modal-open");
  globalThis.CreatorHubMotion?.modalOpened?.(el);
}
function modalClosed(el) {
  if (!el) return;
  globalThis.CreatorHubMotion?.modalClosed?.(el);
  if (!_visibleModal()) document.body.classList.remove("modal-open");
  const trigger = _modalTriggers.get(el);
  _modalTriggers.delete(el);
  if (trigger && trigger.isConnected && typeof trigger.focus === "function") {
    setTimeout(() => { if (!_visibleModal()) trigger.focus({ preventScroll: true }); }, 0);
  }
}
function _modalFocusables(el) {
  return [...el.querySelectorAll(
    'button:not([disabled]),a[href],input:not([disabled]),textarea:not([disabled]),select:not([disabled]),[tabindex]:not([tabindex="-1"])'
  )].filter(node => node.offsetParent !== null);
}

// ─── Universal modal (replaces native prompt / confirm: dropdown / text input / confirm)───
let _uiResolve = null, _uiGetVal = null, _uiCancelVal = null, _uiSubmit = null, _uiBusy = false, _uiBusyText = "Saving";
function _uiClose(val) {
  if (_uiBusy) return;
  if (typeof _openSelectClose === "function") _openSelectClose();
  if (typeof _openDateClose === "function") _openDateClose();
  if (typeof OPEN_META_COMBO !== "undefined" && OPEN_META_COMBO) OPEN_META_COMBO.close();
  const modal = $("uimodal");
  modal.style.display = "none";
  modalClosed(modal);
  document.removeEventListener("keydown", _uiKey);
  const r = _uiResolve; _uiResolve = null; _uiGetVal = null; _uiSubmit = null;
  if (r) r(val);
}
function _uiKey(e) {
  if (e.isComposing || e.defaultPrevented) return;
  if (e.key === "Escape") uiModalCancel();
  else if (e.key === "Enter" && document.activeElement
      && !["TEXTAREA", "BUTTON"].includes(document.activeElement.tagName)) uiModalOk();
}
function uiModalCancel() { _uiClose(_uiCancelVal); }
function uiEditorError(message, fieldId = "") {
  const error = new Error(message); error.fieldId = fieldId; throw error;
}
function uiEditorNotice(message, error = false) {
  const feedback = $("ui-feedback");
  feedback.hidden = !message;
  feedback.dataset.tone = error ? "error" : "neutral";
  feedback.setAttribute("role", error ? "alert" : "status");
  feedback.textContent = message;
}
async function uiModalOk() {
  if (_uiBusy) return;
  if (!_uiSubmit) { _uiClose(_uiGetVal ? _uiGetVal() : ""); return; }
  const body = $("ui-body"), modal = $("uimodal");
  let value, success = false;
  try {
    const invalid = [...body.querySelectorAll("input,textarea,select")].find(el => el.willValidate && !el.validity.valid);
    if (invalid) uiEditorError(invalid.validationMessage, invalid.id);
    value = _uiGetVal ? _uiGetVal() : "";
    _uiBusy = true; body.inert = true; modal.setAttribute("aria-busy", "true");
    modal.querySelectorAll(".pv-close,#ui-actions .ghost").forEach(button => { button.disabled = true; });
    uiEditorNotice(_uiBusyText === "Saving" ? "Saving, please wait…" : `${_uiBusyText}, please wait…`);
    $("ui-feedback").focus({ preventScroll: true });
    success = await withBusy($("ui-ok"), _uiBusyText, () => _uiSubmit(value)) !== false;
  } catch (error) {
    uiEditorNotice(error.fieldId ? error.message : (_uiBusyText === "Saving" ? "Save incomplete:" : "") + error.message, true);
    body.inert = false;
    const field = error.fieldId && $(error.fieldId);
    if (field) {
      setFieldError(field, error.message);
      const details = field.closest("details"); if (details) details.open = true;
      const target = field.closest(".cs,.dt")?.querySelector(".cs-trg,.dt-trg") || field;
      if (target !== field) {
        target.setAttribute("aria-invalid", "true");
        target.setAttribute("aria-describedby", field.getAttribute("aria-describedby") || "");
      }
      target.focus();
    } else $("ui-feedback").focus({ preventScroll: true });
  } finally {
    _uiBusy = false; body.inert = false; modal.removeAttribute("aria-busy");
    modal.querySelectorAll(".pv-close,#ui-actions .ghost").forEach(button => { button.disabled = false; });
  }
  if (success) _uiClose(value);
}
function _uiOpen(title, hint, { okText = "OK", danger = false, wide = false, submit = null, icon = "i-edit", busyText = "Saving", noticeText = undefined } = {}) {
  const previousExtraAction = $("ui-extra-action");
  if (previousExtraAction) previousExtraAction.remove();
  $("ui-title").textContent = title || "";
  $("ui-hint").textContent = hint || "";
  $("ui-hint").hidden = !hint;
  $("ui-icon").setAttribute("href", "#" + (danger ? "i-trash" : icon));
  _uiSubmit = submit; _uiBusy = false; _uiBusyText = busyText || "Saving";
  uiEditorNotice(noticeText !== undefined ? noticeText : (submit ? "Changes take effect only after saving" : ""));
  const ok = $("ui-ok");
  ok.innerHTML = `<svg aria-hidden="true"><use href="#${danger ? "i-trash" : "i-check"}"/></svg>` + esc(okText);
  ok.classList.toggle("danger", !!danger);
  ok.style.cssText = "flex:0 0 auto";
  const modal = $("uimodal");
  modal.dataset.editor = String(wide);
  modal.dataset.danger = String(!!danger);
  modal.querySelector(".rp-box").style.width = wide ? "min(94vw,720px)" : "min(94vw,480px)";
  const body = $("ui-body"); body.inert = false; body.scrollTop = 0;
  body.oninput = body.onchange = event => {
    const field = event.target;
    if (field.getAttribute("aria-invalid") !== "true") return;
    setFieldError(field, "");
    const target = field.closest(".cs,.dt")?.querySelector(".cs-trg,.dt-trg");
    if (target) {
      target.removeAttribute("aria-invalid");
      if (field.getAttribute("aria-describedby")) target.setAttribute("aria-describedby", field.getAttribute("aria-describedby"));
      else target.removeAttribute("aria-describedby");
    }
  };
  modal.style.display = "flex";
  modalOpened(modal);
  document.addEventListener("keydown", _uiKey);
  setTimeout(() => {
    if (modal.style.display === "none" || modal.dataset.uiClosing || _uiBusy) return;
    const el = [...body.querySelectorAll("input,textarea,.cs-trg,.dt-trg,select,button")]
      .find(node => node.offsetParent !== null && !node.classList.contains("cs-native") && !node.classList.contains("dt-native"));
    if (wide) { $("ui-title").tabIndex = -1; $("ui-title").focus({ preventScroll: true }); }
    else if (el) el.focus({ preventScroll: true });
    else (danger ? modal.querySelector("#ui-actions .ghost") : ok).focus();
  }, 30);
}
// Confirm dialog. Returns true / false. With danger=true the OK button is red (dangerous actions)
function uiConfirm({ title = "Confirm", message = "", okText = "OK", danger = false } = {}) {
  return new Promise(res => {
    _uiResolve = res; _uiGetVal = () => true; _uiCancelVal = false;
    $("ui-body").innerHTML = "";
    _uiOpen(title, message, { okText, danger, icon: "i-info" });
  });
}
// Dropdown select. options:[{value,label,disabled}]. Returns the selected value or null (cancel)
function uiSelect({ title, hint, options, value }) {
  return new Promise(res => {
    _uiResolve = res; _uiCancelVal = null;
    _uiGetVal = () => { const el = $("ui-body").querySelector("select,input,textarea"); return el ? el.value : ""; };
    $("ui-body").innerHTML =
      `<select id="ui-sel" style="width:100%" aria-labelledby="ui-title">` +
      options.map(o => `<option value="${esc(o.value)}"${o.value === value ? " selected" : ""}${o.disabled ? " disabled" : ""}>${esc(o.label)}</option>`).join("") +
      `</select>`;
    enhanceSelect($("ui-sel"));
    _uiOpen(title, hint, { icon: "i-list" });
  });
}
// Text input (single- or multi-line). Returns a string, or null if canceled
function uiPrompt({ title, hint, value, placeholder, multiline, rows, secret = false, submit = null }) {
  return new Promise(res => {
    _uiResolve = res; _uiCancelVal = null;
    _uiGetVal = () => { const el = $("ui-body").querySelector("select,input,textarea"); return el ? el.value : ""; };
    $("ui-body").innerHTML = multiline
      ? `<textarea id="ui-inp" aria-labelledby="ui-title" rows="${rows || 6}" placeholder="${esc(placeholder || "")}">${esc(value || "")}</textarea>`
      : `<input id="ui-inp" aria-labelledby="ui-title" type="${secret ? "password" : "text"}" value="${esc(value || "")}" placeholder="${esc(placeholder || "")}" autocomplete="${secret ? "current-password" : "off"}">`;
    _uiOpen(title, hint, { submit, wide: !!multiline, okText: submit ? "Save changes" : "OK" });
  });
}
