/* AUTO-GENERATED FROM frontend/app/*.js BY npm run build:ui — EDIT SOURCE MODULES IN frontend/app/ */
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

// 01b-progress-center.js — Global unified SSE real-time progress bus and top-bar "Active Task Center" overlay.
(() => {
  const ACTIVE_STATES = new Set(["queued", "running", "waiting_user", "blocked"]);
  const TERMINAL_STATES = new Set(["completed", "failed", "canceled"]);
  const CATEGORY_META = {
    collection: { label: "Keyword collection", tab: "collections" },
    share_download: { label: "Link Download", tab: "share-download" },
    publish: { label: "Content publishing", tab: "publish" },
    monitor_download: { label: "Monitor Downloads", tab: "monitors" },
    collection_download: { label: "Collect & download", tab: "collections" },
    monitor_scan: { label: "Profile post monitoring", tab: "monitors" },
    follow_sync: { label: "Following/Followers", tab: "hub" },
    matrix_batch: { label: "Matrix batch processing", tab: "accounts" },
    works_sync: { label: "Post sync", tab: "hub" },
    comment_rule: { label: "Auto-comment", tab: "autocomment" },
    transcript: { label: "Copy extraction", tab: "media-hub" },
    transcript_batch: { label: "Bulk extract copy", tab: "media-hub" },
    runtime: { label: "System components", tab: "accounts" },
    task: { label: "Background tasks", tab: "queue" },
  };
  const STATUS_META = {
    queued: { label: "Queued", tone: "neutral" },
    running: { label: "Running", tone: "info" },
    waiting_user: { label: "Requires manual handling", tone: "warn" },
    blocked: { label: "Risk-control delay", tone: "warn" },
    completed: { label: "Completed", tone: "ok" },
    failed: { label: "Failed", tone: "danger" },
    canceled: { label: "Canceled", tone: "neutral" },
  };

  const tasks = new Map();
  const listeners = new Set();
  const eventListeners = new Map();
  let es = null;
  let connected = false;
  let reconnectTimer = null;
  let fallbackTimer = null;
  let tickTimer = null;
  let drawerOpen = false;
  let started = false;

  function fmtBytes(bytes) {
    let n = Number(bytes || 0);
    if (!Number.isFinite(n) || n <= 0) return "0 B";
    if (n < 1024) return `${Math.round(n)} B`;
    const units = ["KB", "MB", "GB", "TB"];
    let i = -1;
    do { n /= 1024; i++; } while (n >= 1024 && i < units.length - 1);
    return `${n.toFixed(n >= 100 ? 0 : n >= 10 ? 1 : 2)} ${units[i]}`;
  }

  function fmtSpeed(bps) {
    const n = Number(bps || 0);
    if (!Number.isFinite(n) || n <= 0) return "";
    return `${fmtBytes(n)}/s`;
  }

  function fmtDuration(sec) {
    const s = Math.max(0, Math.round(Number(sec || 0)));
    if (s < 60) return `${s}s`;
    const m = Math.floor(s / 60);
    const rem = s % 60;
    if (m < 60) return rem ? `${m}min${String(rem).padStart(2, "0")}sec` : `${m}min`;
    const h = Math.floor(m / 60);
    return `${h}hours${m % 60}min`;
  }

  function fmtEta(sec) {
    const n = Number(sec);
    if (!Number.isFinite(n) || n <= 0) return "";
    return `About $ left{fmtDuration(n)}`;
  }

  function fmtCountdown(iso) {
    if (!iso) return "";
    const ts = Date.parse(iso.endsWith("Z") ? iso : iso + "Z");
    if (!Number.isFinite(ts)) return "";
    const diff = Math.ceil((ts - Date.now()) / 1000);
    if (diff <= 0) return "Restoring soon";
    const m = Math.floor(diff / 60);
    const s = diff % 60;
    if (m >= 60) return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}:${String(s).padStart(2, "0")} Resume after`;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")} Resume after`;
  }

  function elapsedSeconds(task) {
    if (TERMINAL_STATES.has(task.status)) return Math.max(0, Number(task.elapsed_seconds || 0));
    const startedTs = task.started_at ? Date.parse(task.started_at.endsWith("Z") ? task.started_at : task.started_at + "Z") : NaN;
    if (Number.isFinite(startedTs)) return Math.max(0, Math.floor((Date.now() - startedTs) / 1000));
    return Math.max(0, Number(task.elapsed_seconds || 0));
  }

  function renderProgressBar({ determinate = false, percent = null, tone = "info", label = "Task Progress", compact = false } = {}) {
    const hasPct = determinate && percent !== null && percent !== undefined && Number.isFinite(Number(percent));
    const pct = hasPct ? Math.max(0, Math.min(100, Number(percent))) : 0;
    const cls = [
      "progress-track",
      compact ? "is-compact" : "",
      hasPct ? "" : "is-indeterminate",
    ].filter(Boolean).join(" ");
    const fillCls = ["progress-fill", tone && tone !== "info" ? `tone-${tone}` : ""].filter(Boolean).join(" ");
    const widthStyle = hasPct ? `width:${pct.toFixed(1)}%` : "";
    const ariaVal = hasPct ? ` aria-valuenow="${Math.round(pct)}"` : "";
    return `<div class="${cls}" role="progressbar" aria-label="${esc(label)}" aria-valuemin="0" aria-valuemax="100"${ariaVal}><div class="${fillCls}" style="${widthStyle}"></div></div>`;
  }

  function sortedTasks() {
    const rank = { waiting_user: 0, running: 1, queued: 2, blocked: 3, failed: 4, canceled: 5, completed: 6 };
    return [...tasks.values()].sort((a, b) => {
      const ra = rank[a.status] ?? 9;
      const rb = rank[b.status] ?? 9;
      if (ra !== rb) return ra - rb;
      return String(b.updated_at || "").localeCompare(String(a.updated_at || ""));
    });
  }

  function notify(changedTask = null, kind = "update") {
    for (const fn of listeners) {
      try { fn(changedTask, kind); } catch (_) {}
    }
    renderTrigger();
    if (drawerOpen) renderDrawer();
    ensureTickLoop();
    try {
      window.dispatchEvent(new CustomEvent("creatorhub:progress:update", { detail: { task: changedTask, kind } }));
    } catch (_) {}
  }

  function emitBusinessEvent(name, payload) {
    const set = eventListeners.get(name);
    if (set) {
      for (const fn of set) {
        try { fn(payload); } catch (_) {}
      }
    }
    try {
      window.dispatchEvent(new CustomEvent(`creatorhub:sse:${name}`, { detail: payload }));
    } catch (_) {}
  }

  function applyTask(task) {
    if (!task || !task.task_key) return;
    const prev = tasks.get(task.task_key);
    tasks.set(task.task_key, task);
    if (prev && ACTIVE_STATES.has(prev.status) && TERMINAL_STATES.has(task.status)) {
      onTaskFinished(task);
    }
    if (task.category === "follow_sync") {
      syncFollowUiFromTask(task);
    }
    notify(task, "task");
  }

  function syncFollowUiFromTask(task) {
    if (typeof renderFollowSyncStatus !== "function") return;
    const dir = task.extra?.direction;
    if (!dir || String(task.account_id || "") !== String(typeof HUB_ACC !== "undefined" ? HUB_ACC : "")) return;
    const stMap = { queued: "queued", running: "running", blocked: "deferred", completed: "completed", failed: "failed", canceled: "canceled" };
    const view = {
      id: task.extra?.job_id || "",
      account_id: task.account_id,
      direction: dir,
      status: stMap[task.status] || task.status,
      phase: task.phase,
      pages: task.metrics?.pages || 0,
      fetched: task.metrics?.fetched || 0,
      saved: task.metrics?.saved || 0,
      added: task.metrics?.added || 0,
      expected_total: task.total || 0,
      percent: task.percent,
      capped: !!task.extra?.capped,
      source: task.extra?.source || "",
      error: task.error || "",
      cancelable: !!task.cancelable,
    };
    renderFollowSyncStatus(dir, view);
    if (TERMINAL_STATES.has(task.status) || task.status === "blocked") {
      if (task.status === "completed" && typeof refreshFollows === "function") {
        refreshFollows(dir, 1);
        if (typeof refreshHubSummary === "function") refreshHubSummary();
      }
    }
  }

  function onTaskFinished(task) {
    // Refresh related view badges when key background tasks complete; avoid conflicting with the user's current actions.
    if (typeof refreshTaskQueueBadge === "function") refreshTaskQueueBadge();
    if (typeof CURRENT_TAB !== "undefined" && CURRENT_TAB === "queue" && typeof refreshTaskQueue === "function") {
      refreshTaskQueue();
    }
    if (task.category === "share_download" && task.status === "completed") {
      if (typeof refreshShareHistory === "function") refreshShareHistory();
    } else if (task.category === "collection") {
      if (typeof CURRENT_TAB !== "undefined" && CURRENT_TAB === "collections" && typeof refreshCollections === "function") {
        refreshCollections();
      }
    } else if (task.category === "publish") {
      if (typeof CURRENT_TAB !== "undefined" && CURRENT_TAB === "publish" && typeof refreshPublish === "function") {
        refreshPublish();
      }
    } else if (task.category === "monitor_scan" || task.category === "monitor_download") {
      if (typeof CURRENT_TAB !== "undefined" && CURRENT_TAB === "monitors") {
        if (typeof refreshMonitors === "function") refreshMonitors();
        if (typeof refreshContents === "function") refreshContents();
      }
    } else if (task.category === "works_sync") {
      if (typeof CURRENT_TAB !== "undefined" && CURRENT_TAB === "hub") {
        if (typeof refreshMyWorks === "function") refreshMyWorks();
        if (typeof refreshHubSummary === "function") refreshHubSummary();
      }
    }
  }

  function applySnapshot(list) {
    tasks.clear();
    if (Array.isArray(list)) {
      list.forEach(item => { if (item && item.task_key) tasks.set(item.task_key, item); });
    }
    notify(null, "snapshot");
  }

  function renderTrigger() {
    const btn = $("activity-trigger");
    if (!btn) return;
    const all = [...tasks.values()];
    const active = all.filter(t => ACTIVE_STATES.has(t.status));
    const waiting = active.filter(t => t.status === "waiting_user");
    const running = active.filter(t => t.status === "running" || t.status === "queued");
    const failedRecent = all.filter(t => t.status === "failed");

    const labelEl = $("activity-trigger-label");
    const countEl = $("activity-trigger-count");
    const barEl = $("activity-trigger-bar");

    const isIdle = active.length === 0 && failedRecent.length === 0;
    btn.classList.toggle("is-idle", isIdle);
    btn.classList.toggle("is-active", active.length > 0);
    btn.classList.toggle("is-warn", waiting.length > 0);
    btn.classList.toggle("is-error", waiting.length === 0 && active.length === 0 && failedRecent.length > 0);
    btn.title = active.length > 0
      ? `Activity Task Center · ${active.length}  items in progress`
      : (failedRecent.length > 0 ? `Activity Task Center · ${failedRecent.length} items failed` : "Activity Task Center · View real-time backend progress");

    const detTasks = running.filter(t => t.determinate && Number.isFinite(Number(t.percent)));
    const avgPct = detTasks.length
      ? Math.round(detTasks.reduce((sum, t) => sum + Math.max(0, Math.min(100, Number(t.percent))), 0) / detTasks.length)
      : null;

    if (waiting.length > 0) {
      if (labelEl) labelEl.textContent = `$ to process{waiting.length}`;
    } else if (running.length > 0) {
      if (labelEl) labelEl.textContent = avgPct !== null ? `In progress · ${avgPct}%` : `In progress`;
    } else if (active.length > 0) {
      if (labelEl) labelEl.textContent = `Waiting to resume ${active.length}`;
    } else if (failedRecent.length > 0) {
      if (labelEl) labelEl.textContent = `Failed ${failedRecent.length}`;
    } else {
      if (labelEl) labelEl.textContent = "Activity Center";
    }

    if (countEl) {
      const badgeNum = active.length || all.length;
      countEl.hidden = badgeNum <= 0;
      countEl.textContent = String(badgeNum);
    }

    if (barEl) {
      const inner = barEl.firstElementChild;
      if (running.length > 0 && inner) {
        barEl.classList.add("on");
        barEl.classList.toggle("indeterminate", avgPct === null);
        inner.style.width = avgPct !== null ? `${avgPct}%` : "";
      } else {
        barEl.classList.remove("on", "indeterminate");
        if (inner) inner.style.width = "0%";
      }
    }
  }

  function taskMetaLine(task) {
    const bits = [];
    if (task.unit === "bytes" && Number(task.total) > 0) {
      bits.push(`${fmtBytes(task.current)} / ${fmtBytes(task.total)}`);
    } else if (task.unit === "bytes" && Number(task.current) > 0) {
      bits.push(`Downloaded ${fmtBytes(task.current)}`);
    } else if (Number(task.total) > 0 && task.unit === "items") {
      bits.push(`${fmtNum(task.current)} / ${fmtNum(task.total)}`);
    }
    const spd = fmtSpeed(task.speed_bps);
    if (spd) bits.push(spd);
    const eta = fmtEta(task.eta_seconds);
    if (eta) bits.push(eta);
    if (task.status === "blocked" && task.next_allowed_at) {
      const cd = fmtCountdown(task.next_allowed_at);
      if (cd) bits.push(cd);
    }
    const sec = elapsedSeconds(task);
    if (sec > 0 && ACTIVE_STATES.has(task.status)) bits.push(`Used ${fmtDuration(sec)}`);
    return bits.join(" · ");
  }

  function renderDrawerItem(task) {
    const cat = CATEGORY_META[task.category] || CATEGORY_META.task;
    const st = STATUS_META[task.status] || STATUS_META.running;
    const pfName = task.platform && typeof PF_NAME !== "undefined" ? (PF_NAME[task.platform] || task.platform) : "";
    const barTone = st.tone === "danger" ? "danger" : st.tone === "warn" ? "warn" : st.tone === "ok" ? "ok" : "info";
    const hasPct = task.determinate && task.percent !== null && task.percent !== undefined && Number.isFinite(Number(task.percent));
    const pctText = hasPct ? `${Math.round(Number(task.percent))}%` : (ACTIVE_STATES.has(task.status) ? "In progress" : st.label);
    const meta = taskMetaLine(task);
    const showBar = ACTIVE_STATES.has(task.status) || task.status === "completed";
    const actionBtn = task.action_required
      ? `<button type="button" class="sm" onclick="window.CreatorHubProgress.handleTaskAction(${jsArg(task.task_key)})">${esc(task.action_required.label || "Go handle it")}</button>`
      : "";
    return `<article class="act-item tone-${st.tone}" data-task-key="${esc(task.task_key)}">
      <div class="act-item-head">
        <div class="act-item-badges">
          <span class="pill bare">${esc(cat.label)}</span>
          ${pfName ? `<span class="pill bare">${esc(pfName)}</span>` : ""}
          <span class="pill ${st.tone === "ok" ? "done" : st.tone === "danger" ? "failed" : st.tone === "warn" ? "pending" : "downloading"} bare">${esc(st.label)}</span>
        </div>
        <span class="act-item-pct progress-num">${esc(pctText)}</span>
      </div>
      <div class="act-item-title" title="${esc(task.title)}">${esc(task.title)}</div>
      <div class="act-item-phase">
        <span>${esc(task.phase_label || st.label)}</span>
        ${task.detail ? `<span class="mut"> · ${esc(task.detail)}</span>` : ""}
      </div>
      ${showBar ? renderProgressBar({ determinate: task.determinate, percent: task.percent, tone: barTone, label: task.title, compact: true }) : ""}
      ${meta ? `<div class="act-item-meta progress-num">${esc(meta)}</div>` : ""}
      ${task.error ? `<div class="act-item-err" title="${esc(task.error)}">${esc(task.error)}</div>` : ""}
      <div class="act-item-actions">
        ${actionBtn}
        ${task.cancelable ? `<button type="button" class="ghost sm danger" onclick="window.CreatorHubProgress.cancelTask(${jsArg(task.task_key)}, this)">Cancel</button>` : ""}
        <button type="button" class="ghost sm" onclick="window.CreatorHubProgress.jumpToTask(${jsArg(task.task_key)})">Location</button>
      </div>
    </article>`;
  }

  function renderDrawer() {
    const body = $("activity-drawer-body");
    const sub = $("activity-drawer-sub");
    const clearBtn = $("activity-clear-btn");
    if (!body) return;
    const all = sortedTasks();
    const active = all.filter(t => ACTIVE_STATES.has(t.status));
    const finished = all.filter(t => TERMINAL_STATES.has(t.status));
    if (clearBtn) clearBtn.hidden = finished.length === 0;
    if (sub) {
      const connHint = connected ? "Real-time push connected" : "Auto-reconnecting";
      sub.textContent = active.length
        ? `${active.length}  items in progress · ${connHint}`
        : (finished.length ? `Recent ${finished.length} items ended · ${connHint}` : `No active background tasks · ${connHint}`);
    }
    if (!all.length) {
      setHtmlIfChanged(body, `<div class="act-empty"><div class="empty-ic">${ic("i-check")}</div><b>All idle</b><span>After starting scraping, link download, publishing, or bulk checking, you can view real-time progress here across pages.</span></div>`);
      return;
    }
    const groups = [
      ["Needs attention", all.filter(t => t.status === "waiting_user" || t.status === "blocked")],
      ["Executing", all.filter(t => t.status === "running" || t.status === "queued")],
      ["Recently ended", finished],
    ].filter(([, list]) => list.length > 0);
    const html = groups.map(([title, list]) =>
      `<section class="act-group"><h4 class="act-group-title">${esc(title)} <span>${list.length}</span></h4><div class="act-list">${list.map(renderDrawerItem).join("")}</div></section>`
    ).join("");
    setHtmlIfChanged(body, html);
  }

  function toggleDrawer(force) {
    const drawer = $("activity-drawer");
    const trigger = $("activity-trigger");
    if (!drawer) return;
    drawerOpen = typeof force === "boolean" ? force : !drawerOpen;
    drawer.hidden = !drawerOpen;
    if (trigger) trigger.setAttribute("aria-expanded", String(drawerOpen));
    if (drawerOpen) {
      renderDrawer();
      ensureTickLoop();
    }
  }

  function ensureTickLoop() {
    const hasLive = [...tasks.values()].some(t => ACTIVE_STATES.has(t.status));
    if (drawerOpen && hasLive) {
      if (!tickTimer) {
        tickTimer = setInterval(() => {
          if (drawerOpen && !document.hidden) renderDrawer();
        }, 1000);
      }
    } else if (tickTimer) {
      clearInterval(tickTimer);
      tickTimer = null;
    }
  }

  async function cancelTask(taskKey, btn = null) {
    if (!taskKey) return;
    const run = async () => {
      try {
        const res = await api(`/api/progress/tasks/${encodeURIComponent(taskKey)}/cancel`, { method: "POST" });
        if (res && res.ok) toast("Cancellation request sent", "info", 3000);
      } catch (e) {
        toast("Cancel failed:" + e.message, "err");
      }
    };
    if (btn) await withBusy(btn, "Canceling", run);
    else await run();
  }

  async function clearFinished() {
    try {
      await api("/api/progress/clear-finished", { method: "POST" });
      for (const [key, item] of [...tasks.entries()]) {
        if (TERMINAL_STATES.has(item.status)) tasks.delete(key);
      }
      notify(null, "clear_finished");
    } catch (e) {
      toast("Cleanup failed:" + e.message, "err");
    }
  }

  function jumpToTask(taskKey) {
    const task = tasks.get(taskKey);
    if (!task) return;
    const cat = CATEGORY_META[task.category] || CATEGORY_META.task;
    const targetTab = task.source_tab || cat.tab || "queue";
    if (task.platform && typeof PLATFORM !== "undefined" && task.platform !== PLATFORM && !["share-download", "accounts", "queue", "media-hub"].includes(targetTab)) {
      if (typeof switchPlatform === "function") switchPlatform(task.platform);
    }
    if (task.category === "transcript" && task.extra?.source_kind && task.extra?.source_id) {
      const preset = {
        uid: `${task.extra.source_kind}:${task.extra.source_id}`,
        source_kind: task.extra.source_kind,
        id: Number(task.extra.source_id),
      };
      window.__chMediaPreset = preset;
      if (typeof switchTab === "function") switchTab("media-hub", true);
      setTimeout(() => {
        window.dispatchEvent(new CustomEvent("creatorhub:media-select", { detail: preset }));
      }, 60);
      toggleDrawer(false);
      return;
    }
    if (typeof switchTab === "function") switchTab(targetTab, true);
    toggleDrawer(false);
  }

  function handleTaskAction(taskKey) {
    const task = tasks.get(taskKey);
    const act = task && task.action_required;
    if (!act) { jumpToTask(taskKey); return; }
    if (act.kind === "open_browser" && act.account_id && typeof openAccountBrowser === "function") {
      openAccountBrowser(act.account_id, act.url || "");
      return;
    }
    if (act.kind === "close_and_publish" && act.task_id && typeof runPublish === "function") {
      toggleDrawer(false);
      runPublish(act.task_id, true);
      return;
    }
    jumpToTask(taskKey);
  }

  async function fetchSnapshotFallback() {
    if (document.documentElement?.dataset?.preview === "true") return;
    try {
      const r = await apiFetch("/api/progress/tasks");
      if (!r.ok) return;
      const data = await r.json();
      if (data && Array.isArray(data.tasks)) applySnapshot(data.tasks);
    } catch (_) {}
  }

  function connect() {
    if (document.documentElement?.dataset?.preview === "true") return;
    if (typeof EventSource === "undefined") {
      fetchSnapshotFallback();
      if (!fallbackTimer) fallbackTimer = setInterval(fetchSnapshotFallback, 3000);
      return;
    }
    if (es) { try { es.close(); } catch (_) {} es = null; }
    clearTimeout(reconnectTimer);
    try {
      es = new EventSource("/api/progress/stream");
      es.addEventListener("snapshot", e => {
        connected = true;
        if (fallbackTimer) { clearInterval(fallbackTimer); fallbackTimer = null; }
        try {
          const data = JSON.parse(e.data || "{}");
          applySnapshot(data.tasks || []);
        } catch (_) {}
      });
      es.addEventListener("task", e => {
        connected = true;
        try { applyTask(JSON.parse(e.data || "{}")); } catch (_) {}
      });
      es.addEventListener("remove", e => {
        try {
          const data = JSON.parse(e.data || "{}");
          if (data.task_key && tasks.delete(data.task_key)) notify(null, "remove");
        } catch (_) {}
      });
      es.addEventListener("clear_finished", e => {
        try {
          const data = JSON.parse(e.data || "{}");
          (data.task_keys || []).forEach(k => tasks.delete(k));
          notify(null, "clear_finished");
        } catch (_) {}
      });
      es.addEventListener("event", e => {
        try {
          const data = JSON.parse(e.data || "{}");
          if (data.name) emitBusinessEvent(data.name, data.payload || {});
        } catch (_) {}
      });
      es.onerror = () => {
        connected = false;
        if (drawerOpen) renderDrawer();
        if (es) { try { es.close(); } catch (_) {} es = null; }
        if (!fallbackTimer) fallbackTimer = setInterval(fetchSnapshotFallback, 4000);
        clearTimeout(reconnectTimer);
        reconnectTimer = setTimeout(connect, 3500);
      };
    } catch (_) {
      connected = false;
      if (!fallbackTimer) fallbackTimer = setInterval(fetchSnapshotFallback, 4000);
    }
  }

  function start() {
    if (started) return;
    started = true;
    document.addEventListener("click", e => {
      if (!drawerOpen) return;
      const drawer = $("activity-drawer");
      const trigger = $("activity-trigger");
      if (drawer && !drawer.contains(e.target) && (!trigger || !trigger.contains(e.target))) {
        toggleDrawer(false);
      }
    });
    document.addEventListener("keydown", e => {
      if (e.key === "Escape" && drawerOpen) toggleDrawer(false);
    });
    const spinner = $("busy-spinner");
    if (spinner) {
      spinner.style.cursor = "pointer";
      spinner.title = "Click to open the Campaign Task Center";
      spinner.addEventListener("click", () => {
        if (tasks.size > 0) toggleDrawer(true);
      });
    }
    connect();
  }

  window.CreatorHubProgress = {
    start,
    isConnected: () => connected,
    getTasks: sortedTasks,
    getTask: key => tasks.get(key) || null,
    getActiveCount: () => [...tasks.values()].filter(t => ACTIVE_STATES.has(t.status)).length,
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    onEvent(name, fn) {
      if (!eventListeners.has(name)) eventListeners.set(name, new Set());
      eventListeners.get(name).add(fn);
      return () => eventListeners.get(name)?.delete(fn);
    },
    toggleDrawer,
    cancelTask,
    clearFinished,
    jumpToTask,
    handleTaskAction,
    fmtBytes,
    fmtSpeed,
    fmtDuration,
    fmtEta,
    fmtCountdown,
    renderProgressBar,
  };
})();

// 02-ui-controls.js — Progressively enhanced dropdowns, custom tooltips, date-time pickers, and overview trend charts.
// ─── Custom dropdown: progressive enhancement of the native one <select>(Beautified expanded list)───
// Mount the popup on body to dodge card overflow; on Tab, explicitly restore document order so focus doesn't land at the end of body.
let _openSelectClose = null;
function focusPopupItem(item, panel) {
  if (!item || !panel) return;
  item.focus({ preventScroll: true });
  // scrollIntoView can also scroll the document while the popup is entering.
  // Scroll only the popup; its anchor and the user's page position stay stable.
  const target = item.getBoundingClientRect(), bounds = panel.getBoundingClientRect();
  if (target.top < bounds.top + 6) panel.scrollTop -= bounds.top + 6 - target.top;
  else if (target.bottom > bounds.bottom - 6) panel.scrollTop += target.bottom - bounds.bottom + 6;
}
function focusAdjacentControl(origin, backwards = false) {
  const nodes = [...document.querySelectorAll(
    'button:not([disabled]),a[href],input:not([disabled]),textarea:not([disabled]),select:not([disabled]),[tabindex]:not([tabindex="-1"])'
  )].filter(node => node.offsetParent !== null && !node.classList.contains("cs-native") && !node.classList.contains("dt-native") && !node.closest(".cs-panel,.dt-panel"));
  const index = nodes.indexOf(origin);
  const next = nodes[index + (backwards ? -1 : 1)];
  if (next) requestAnimationFrame(() => next.focus({ preventScroll: true }));
}
function enhanceSelect(sel) {
  // React owns the assistant and matrix islands' native controls; reparenting them breaks updates.
  if (sel.dataset.cs || sel.closest(".agent-workspace,.wb-react-island")) return;
  sel.dataset.cs = "1";
  const wrap = document.createElement("div");
  wrap.className = "cs" + (sel.className ? " " + sel.className : "");
  const st = sel.getAttribute("style");
  if (st) wrap.setAttribute("style", st);
  sel.parentNode.insertBefore(wrap, sel);
  wrap.appendChild(sel);
  sel.className = "cs-native";
  sel.removeAttribute("style");
  sel.tabIndex = -1;
  sel.setAttribute("aria-hidden", "true");

  const trg = document.createElement("button");
  trg.type = "button";
  trg.className = "cs-trg";
  trg.innerHTML = `<span class="cs-lbl"></span>` +
    `<svg class="cs-arr" aria-hidden="true"><use href="#i-chevron"/></svg>`;
  trg.setAttribute("aria-haspopup", "listbox");
  trg.setAttribute("aria-expanded", "false");
  const labelEl = sel.id ? document.querySelector(`label[for="${sel.id}"]`) : null;
  const selectLabel = sel.getAttribute("aria-label") || (labelEl || {}).textContent || "Select an option";
  if (labelEl) {
    if (!labelEl.id) labelEl.id = `label-${sel.id}`;
    trg.setAttribute("aria-labelledby", labelEl.id);
    labelEl.addEventListener("click", e => { e.preventDefault(); trg.focus(); });
  } else trg.setAttribute("aria-label", selectLabel.trim());
  wrap.appendChild(trg);
  let panel = null, typeBuffer = "", typeTimer = null, anchor = null;

  function sync() {
    const o = sel.options[sel.selectedIndex];
    trg.querySelector(".cs-lbl").textContent = o ? o.textContent : "";
    trg.classList.toggle("ph", !o || o.value === "");
    trg.disabled = !!sel.disabled;
    trg.setAttribute("aria-disabled", sel.disabled ? "true" : "false");
  }
  function close() {
    if (panel) { panel.remove(); panel = null; }
    if (_openSelectClose === close) _openSelectClose = null;
    wrap.classList.remove("open");
    trg.setAttribute("aria-expanded", "false");
    trg.removeAttribute("aria-controls");
    window.removeEventListener("scroll", onScroll, true);
    window.removeEventListener("resize", close);
    document.removeEventListener("mousedown", onDoc, true);
  }
  function onDoc(e) { if (!wrap.contains(e.target) && (!panel || !panel.contains(e.target))) close(); }
  function onScroll(e) {
    if (!panel || panel.contains(e.target)) return;
    const now = trg.getBoundingClientRect();
    if (anchor && (Math.abs(now.top - anchor.top) > 1 || Math.abs(now.left - anchor.left) > 1)) position();
  }
  function position() {
    if (!panel) return;
    const r = trg.getBoundingClientRect(); anchor = r;
    if (r.bottom < 0 || r.top > window.innerHeight) { close(); return; }
    const viewportWidth = document.documentElement.clientWidth;
    panel.style.left = Math.max(6, Math.min(r.left, viewportWidth - r.width - 6)) + "px";
    panel.style.width = Math.min(r.width, viewportWidth - 12) + "px";
    const below = window.innerHeight - r.bottom - 6, above = r.top - 6;
    const placeAbove = below < 280 && above > below;
    panel.style.top = placeAbove ? "auto" : (r.bottom + 5) + "px";
    panel.style.bottom = placeAbove ? (window.innerHeight - r.top + 5) + "px" : "auto";
    panel.style.maxHeight = Math.max(80, Math.min(280, placeAbove ? above : below)) + "px";
    panel.style.maxWidth = Math.max(180, viewportWidth - 12) + "px";
  }
  function choose(i) {
    if (sel.selectedIndex !== i) {
      sel.selectedIndex = i;
      sel.dispatchEvent(new Event("input", { bubbles: true }));
      sel.dispatchEvent(new Event("change", { bubbles: true }));
    }
    sync(); close(); trg.focus({ preventScroll: true });
  }
  function focusTyped(char) {
    clearTimeout(typeTimer);
    typeBuffer += char.toLocaleLowerCase();
    typeTimer = setTimeout(() => { typeBuffer = ""; }, 650);
    if (!panel) open(false);
    requestAnimationFrame(() => {
      if (!panel) return;
      const options = [...panel.querySelectorAll('.cs-opt:not(.dis)')];
      const from = Math.max(0, options.indexOf(document.activeElement) + 1);
      const ordered = options.slice(from).concat(options.slice(0, from));
      const target = ordered.find(option => option.textContent.trim().toLocaleLowerCase().startsWith(typeBuffer));
      if (target) focusPopupItem(target, panel);
    });
  }
  function open(focusSelected = false) {
    if (sel.disabled) return;
    if (_openSelectClose && _openSelectClose !== close) _openSelectClose();
    panel = document.createElement("div");
    panel.className = "cs-panel";
    panel.id = `cs-panel-${sel.id || Math.random().toString(36).slice(2)}`;
    panel.setAttribute("role", "listbox");
    panel.setAttribute("aria-label", selectLabel.trim());
    Array.from(sel.options).forEach((o, i) => {
      if (o.hidden || o.classList.contains("hidden")) return;
      const it = document.createElement("div");
      it.className = "cs-opt" + (i === sel.selectedIndex ? " sel" : "") + (o.disabled ? " dis" : "");
      const optionLabel = document.createElement("span");
      optionLabel.className = "cs-opt-label";
      optionLabel.textContent = o.textContent;
      it.appendChild(optionLabel);
      it.setAttribute("role", "option");
      it.setAttribute("aria-selected", i === sel.selectedIndex ? "true" : "false");
      it.id = `${panel.id}-option-${i}`;
      it.tabIndex = o.disabled ? -1 : 0;
      if (!o.disabled) it.addEventListener("click", ev => { ev.preventDefault(); choose(i); });
      if (!o.disabled) it.addEventListener("keydown", ev => {
        const options = [...panel.querySelectorAll('.cs-opt:not(.dis)')];
        const index = options.indexOf(it);
        if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
          ev.preventDefault();
          focusPopupItem(options[(index + (ev.key === "ArrowDown" ? 1 : -1) + options.length) % options.length], panel);
        } else if (ev.key === "Home" || ev.key === "End") {
          ev.preventDefault(); focusPopupItem(options[ev.key === "Home" ? 0 : options.length - 1], panel);
        } else if (ev.key === "Enter" || ev.key === " ") {
          ev.preventDefault(); choose(i);
        } else if (ev.key === "Escape") {
          ev.preventDefault(); ev.stopPropagation(); close(); trg.focus({ preventScroll: true });
        } else if (ev.key === "Tab") {
          ev.preventDefault(); close(); focusAdjacentControl(trg, ev.shiftKey);
        } else if (ev.key.length === 1 && !ev.altKey && !ev.ctrlKey && !ev.metaKey) {
          focusTyped(ev.key);
        }
      });
      panel.appendChild(it);
    });
    (trg.closest('.wb-sheet,[role="dialog"]') || document.body).appendChild(panel);
    position();
    wrap.classList.add("open");
    _openSelectClose = close;
    trg.setAttribute("aria-expanded", "true");
    trg.setAttribute("aria-controls", panel.id);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", close);
    setTimeout(() => document.addEventListener("mousedown", onDoc, true), 0);
    if (focusSelected) setTimeout(() => {
      const target = panel && (panel.querySelector(".cs-opt.sel:not(.dis)") || panel.querySelector(".cs-opt:not(.dis)"));
      if (target) focusPopupItem(target, panel);
    }, 0);
  }
  trg.addEventListener("click", e => { e.preventDefault(); panel ? close() : open(false); });
  trg.addEventListener("keydown", e => {
    if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) {
      e.preventDefault(); if (!panel) open(true);
    } else if (e.key === "Escape" && panel) {
      e.preventDefault(); close();
    } else if (e.key.length === 1 && !e.altKey && !e.ctrlKey && !e.metaKey) {
      e.preventDefault(); focusTyped(e.key);
    }
  });
  sel.addEventListener("change", sync);
  sel._csSync = sync;
  new MutationObserver(sync).observe(sel, { childList: true, attributes: true, attributeFilter: ["disabled"] });
  sync();
}
function enhanceAllSelects(root) {
  const scope = root || document;
  if (scope.matches && scope.matches("select:not([data-cs])")) enhanceSelect(scope);
  if (scope.querySelectorAll) scope.querySelectorAll("select:not([data-cs])").forEach(enhanceSelect);
}
function csSyncAll() { document.querySelectorAll("select[data-cs]").forEach(s => s._csSync && s._csSync()); }

// ─── Custom tooltip: take over the native title (convert title to data-tip on first hover to avoid the system tooltip)───
const _tip = document.createElement("div"); _tip.className = "tip"; document.body.appendChild(_tip);
let _tipTarget = null, _tipTimer = null;
function _tipShow(el) {
  const text = el.getAttribute("data-tip");
  if (!text || !el.isConnected) { _tipHide(); return; }
  _tip.textContent = text;
  const r = el.getBoundingClientRect(), tr = _tip.getBoundingClientRect();
  let below = false, top = r.top - tr.height - 8;
  if (top < 6) { below = true; top = r.bottom + 8; }
  const left = Math.max(6, Math.min(r.left + r.width / 2 - tr.width / 2, window.innerWidth - tr.width - 6));
  _tip.style.left = left + "px"; _tip.style.top = top + "px";
  _tip.classList.toggle("below", below);
  _tip.classList.add("show");
}
function _tipHide() { _tip.classList.remove("show"); _tipTarget = null; clearTimeout(_tipTimer); }
document.addEventListener("mouseover", e => {
  const el = e.target.closest && e.target.closest("[title],[data-tip]");
  if (!el || el === _tip) return;
  if (el.hasAttribute("title")) {       // Move the native title to data-tip so the system tooltip never pops up again
    const t = el.getAttribute("title");
    if (t) { el.setAttribute("data-tip", t); if (!el.hasAttribute("aria-label")) el.setAttribute("aria-label", t); }
    el.removeAttribute("title");
  }
  if (el === _tipTarget) return;
  _tipTarget = el;
  clearTimeout(_tipTimer);
  _tipTimer = setTimeout(() => { if (_tipTarget === el) _tipShow(el); }, 300);
});
document.addEventListener("mouseout", e => {
  if (_tipTarget && (!e.relatedTarget || !_tipTarget.contains(e.relatedTarget))) _tipHide();
});
document.addEventListener("focusin", e => {
  const el = e.target.closest && e.target.closest("[title],[data-tip]");
  if (!el) return;
  if (el.hasAttribute("title")) {
    const t = el.getAttribute("title");
    if (t) { el.setAttribute("data-tip", t); if (!el.hasAttribute("aria-label")) el.setAttribute("aria-label", t); }
    el.removeAttribute("title");
  }
  _tipTarget = el; clearTimeout(_tipTimer); _tipTimer = setTimeout(() => _tipShow(el), 120);
});
document.addEventListener("focusout", e => {
  if (_tipTarget === e.target) _tipHide();
});
window.addEventListener("scroll", _tipHide, true);
document.addEventListener("click", _tipHide);

// ─── Custom date-time picker: progressive enhancement <input type=datetime-local> ───
const _pad2 = n => String(n).padStart(2, "0");
let _openDateClose = null;
function _dtFmt(d) { return `${d.getFullYear()}-${_pad2(d.getMonth() + 1)}-${_pad2(d.getDate())}T${_pad2(d.getHours())}:${_pad2(d.getMinutes())}`; }
function _dtDisp(d) { return `${d.getFullYear()}-${_pad2(d.getMonth() + 1)}-${_pad2(d.getDate())} ${_pad2(d.getHours())}:${_pad2(d.getMinutes())}`; }
function _dtParse(v) { const m = (v || "").match(/(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/); return m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) : null; }
function enhanceDateTime(inp) {
  if (inp.dataset.dt || inp.closest(".agent-workspace,.wb-react-island")) return; inp.dataset.dt = "1";
  const wrap = document.createElement("div");
  wrap.className = "dt" + (inp.className ? " " + inp.className : "");
  const st = inp.getAttribute("style"); if (st) wrap.setAttribute("style", st);
  inp.parentNode.insertBefore(wrap, inp); wrap.appendChild(inp);
  inp.className = "dt-native"; inp.removeAttribute("style");
  inp.tabIndex = -1; inp.setAttribute("aria-hidden", "true");
  const labelEl = inp.id ? document.querySelector(`label[for="${inp.id}"]`) : null;
  const ph = inp.getAttribute("aria-label") || (labelEl || {}).textContent || "Select date and time";
  const trg = document.createElement("button");
  trg.type = "button"; trg.className = "dt-trg";
  trg.innerHTML = `<span class="dt-lbl"></span>` +
    `<svg class="dt-ic" aria-hidden="true"><use href="#i-calendar"/></svg>`;
  trg.setAttribute("aria-haspopup", "dialog"); trg.setAttribute("aria-expanded", "false");
  if (labelEl) {
    if (!labelEl.id) labelEl.id = `label-${inp.id}`;
    trg.setAttribute("aria-labelledby", labelEl.id);
    labelEl.addEventListener("click", e => { e.preventDefault(); trg.focus(); });
  } else trg.setAttribute("aria-label", ph.trim());
  wrap.appendChild(trg);
  let panel = null, anchor = null;
  function sync() { const d = _dtParse(inp.value); trg.querySelector(".dt-lbl").textContent = d ? _dtDisp(d) : ph; trg.classList.toggle("ph", !d); trg.disabled = !!inp.disabled; }
  function close() { if (panel) { panel.remove(); panel = null; } if (_openDateClose === close) _openDateClose = null; wrap.classList.remove("open"); trg.setAttribute("aria-expanded", "false"); trg.removeAttribute("aria-controls"); window.removeEventListener("scroll", onScroll, true); window.removeEventListener("resize", close); document.removeEventListener("mousedown", onDoc, true); }
  function onDoc(e) { if (!wrap.contains(e.target) && (!panel || !panel.contains(e.target))) close(); }
  function onScroll(e) {
    if (!panel || panel.contains(e.target)) return;
    const now = trg.getBoundingClientRect();
    if (anchor && (Math.abs(now.top - anchor.top) > 1 || Math.abs(now.left - anchor.left) > 1)) position();
  }
  function position() {
    if (!panel) return;
    const r = trg.getBoundingClientRect(); anchor = r;
    if (r.bottom < 0 || r.top > window.innerHeight) { close(); return; }
    panel.style.maxHeight = "";
    const viewportWidth = document.documentElement.clientWidth;
    panel.style.maxWidth = (viewportWidth - 12) + "px";
    const popupWidth = Math.min(panel.getBoundingClientRect().width || 280, viewportWidth - 12);
    panel.style.left = Math.max(6, Math.min(r.left, viewportWidth - popupWidth - 6)) + "px";
    const below = window.innerHeight - r.bottom - 6, above = r.top - 6;
    const placeAbove = panel.getBoundingClientRect().height > below && above > below;
    panel.style.top = placeAbove ? "auto" : (r.bottom + 5) + "px";
    panel.style.bottom = placeAbove ? (window.innerHeight - r.top + 5) + "px" : "auto";
    panel.style.maxHeight = Math.max(120, placeAbove ? above : below) + "px";
  }
  function open() {
    if (inp.disabled) return;
    if (_openSelectClose) _openSelectClose();
    if (_openDateClose && _openDateClose !== close) _openDateClose();
    const init = _dtParse(inp.value) || new Date();
    let view = new Date(init.getFullYear(), init.getMonth(), 1);
    let chosen = _dtParse(inp.value);
    let h = init.getHours(), mi = init.getMinutes();
    panel = document.createElement("div"); panel.className = "dt-panel";
    panel.id = `dt-panel-${inp.id || Math.random().toString(36).slice(2)}`;
    panel.setAttribute("role", "dialog"); panel.setAttribute("aria-label", ph.trim());
    const getH = () => { const v = parseInt(panel.querySelector(".dt-h").value, 10); return isNaN(v) ? 0 : Math.max(0, Math.min(23, v)); };
    const getM = () => { const v = parseInt(panel.querySelector(".dt-m").value, 10); return isNaN(v) ? 0 : Math.max(0, Math.min(59, v)); };
    function render() {
      const y = view.getFullYear(), m = view.getMonth();
      const lead = (new Date(y, m, 1).getDay() + 6) % 7;   // Monday is the first column
      const days = new Date(y, m + 1, 0).getDate();
      const t = new Date();
      const chosenHere = chosen && chosen.getFullYear() === y && chosen.getMonth() === m;
      let cells = "";
      for (let i = 0; i < lead; i++) cells += `<span class="dt-day off"></span>`;
      for (let d = 1; d <= days; d++) {
        const today = t.getFullYear() === y && t.getMonth() === m && t.getDate() === d;
        const sel = chosen && chosen.getFullYear() === y && chosen.getMonth() === m && chosen.getDate() === d;
        cells += `<button type="button" class="dt-day${today ? " today" : ""}${sel ? " sel" : ""}" data-d="${d}" tabindex="${sel || (!chosenHere && d === 1) ? 0 : -1}" aria-label="${y} Year ${m + 1} Month ${d} Day${today ? ", today" : ""}"${sel ? ' aria-current="date"' : ""}>${d}</button>`;
      }
      panel.innerHTML =
        `<div class="dt-head"><button type="button" class="dt-nav" data-nav="-1" aria-label="Last month">${ic("i-prev")}</button>` +
        `<span class="dt-title">${y} Year ${m + 1} Month</span>` +
        `<button type="button" class="dt-nav" data-nav="1" aria-label="Next month">${ic("i-next")}</button></div>` +
        `<div class="dt-wk"><span>One</span><span>Tue</span><span>Three</span><span>Four</span><span>Five</span><span>Sat</span><span>Day</span></div>` +
        `<div class="dt-grid">${cells}</div>` +
        `<div class="dt-time"><span>Time</span><input type="number" class="dt-h" min="0" max="23" value="${_pad2(h)}" aria-label="hours"><b>:</b><input type="number" class="dt-m" min="0" max="59" value="${_pad2(mi)}" aria-label="minutes"></div>` +
        `<div class="dt-foot"><button type="button" class="ghost sm" data-act="clear">Clear</button><button type="button" class="ghost sm" data-act="now">Now</button><button type="button" class="sm" data-act="ok">OK</button></div>`;
      panel.querySelectorAll(".dt-nav").forEach(b => b.onclick = () => { h = getH(); mi = getM(); view.setMonth(view.getMonth() + (+b.dataset.nav)); render(); });
      panel.querySelectorAll(".dt-day[data-d]").forEach(c => c.onclick = () => { h = getH(); mi = getM(); chosen = new Date(view.getFullYear(), view.getMonth(), +c.dataset.d, h, mi); render(); });
      if (panel.isConnected) requestAnimationFrame(() => {
        const day = panel && (panel.querySelector(".dt-day.sel") || panel.querySelector(".dt-day[data-d]"));
        if (day) focusPopupItem(day, panel);
      });
    }
    function commit(d) { inp.value = d ? _dtFmt(d) : ""; inp.dispatchEvent(new Event("change", { bubbles: true })); sync(); close(); trg.focus({ preventScroll: true }); }
    render();
    panel.addEventListener("click", e => {
      const a = e.target.closest("[data-act]"); if (!a) return;
      if (a.dataset.act === "clear") commit(null);
      else if (a.dataset.act === "now") commit(new Date());
      else { const base = chosen || new Date(); base.setHours(getH(), getM(), 0, 0); commit(base); }
    });
    (trg.closest('.wb-sheet,[role="dialog"]') || document.body).appendChild(panel);
    position();
    wrap.classList.add("open");
    _openDateClose = close;
    trg.setAttribute("aria-expanded", "true"); trg.setAttribute("aria-controls", panel.id);
    panel.addEventListener("keydown", e => {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); trg.focus({ preventScroll: true }); return; }
      if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(e.key) && e.target.classList.contains("dt-day")) {
        e.preventDefault();
        const days = [...panel.querySelectorAll(".dt-day[data-d]")];
        const index = days.indexOf(e.target);
        const delta = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : e.key === "ArrowUp" ? -7 : e.key === "ArrowDown" ? 7 : 0;
        const target = e.key === "Home" ? days[0] : e.key === "End" ? days[days.length - 1] : days[Math.max(0, Math.min(days.length - 1, index + delta))];
        if (target) focusPopupItem(target, panel);
        return;
      }
      if (e.key === "Tab") {
        const focusables = [...panel.querySelectorAll('button:not([disabled]):not([tabindex="-1"]),input:not([disabled])')];
        const first = focusables[0], last = focusables[focusables.length - 1];
        if ((!e.shiftKey && e.target === last) || (e.shiftKey && e.target === first)) {
          e.preventDefault(); close(); focusAdjacentControl(trg, e.shiftKey);
        }
      }
    });
    window.addEventListener("scroll", onScroll, true); window.addEventListener("resize", close);
    setTimeout(() => document.addEventListener("mousedown", onDoc, true), 0);
    setTimeout(() => { const day = panel && (panel.querySelector(".dt-day.sel") || panel.querySelector(".dt-day[data-d]")); if (day) focusPopupItem(day, panel); }, 0);
  }
  trg.addEventListener("click", e => { e.preventDefault(); panel ? close() : open(); });
  inp.addEventListener("change", sync);
  inp._dtSync = sync;
  new MutationObserver(sync).observe(inp, { attributes: true, attributeFilter: ["disabled"] });
  sync();
}
function enhanceAllDateTime(root) {
  const scope = root || document;
  if (scope.matches && scope.matches("input[type=datetime-local]:not([data-dt])")) enhanceDateTime(scope);
  if (scope.querySelectorAll) scope.querySelectorAll("input[type=datetime-local]:not([data-dt])").forEach(enhanceDateTime);
}
function dtSyncAll() { document.querySelectorAll("input[type=datetime-local][data-dt]").forEach(i => i._dtSync && i._dtSync()); }

// ─── Overview mini chart (last 7 days of collection, pure SVG grouped bars)───
async function refreshOverviewChart() {
  const isCurrent = beginViewRequest("overview-chart");
  const box = $("overview-chart");
  if (!box) return;
  let d;
  try { d = await api("/api/stats/series?days=7&platform=" + PLATFORM); }
  catch (e) { if (isCurrent()) box.innerHTML = `<div class="chart-empty"><b>Trends not loaded yet</b><button class="ghost sm" onclick="refreshOverviewChart()">Reload</button></div>`; return; }
  if (!isCurrent()) return;
  const days = d.days || [], A = d.contents || [], B = d.comments || [];
  const total = A.reduce((s, n) => s + n, 0) + B.reduce((s, n) => s + n, 0);
  if (!days.length || total === 0) {
    box.innerHTML = `<div class="chart-empty">${ic("i-film")}<b>No new collections yet in the last 7 days</b><span>Once collection starts, post and comment changes will be logged here.</span></div>`;
    return;
  }
  // viewBox coordinate system, responsive scaling
  const W = Math.max(320, Math.round(box.clientWidth) || 720), H = 180, padL = 36, padR = 12, padT = 14, padB = 30;
  const iw = W - padL - padR, ih = H - padT - padB;
  const n = days.length, slot = iw / n;
  const maxV = Math.max(1, ...A, ...B);
  // y-axis reference lines (0 / mid / top)
  const ticks = [0, Math.round(maxV / 2), maxV].filter((v, i, a) => a.indexOf(v) === i);
  const y = v => padT + ih - (v / maxV) * ih;
  let gl = "", axt = "";
  ticks.forEach(t => {
    const yy = y(t).toFixed(1);
    gl += `<line class="gl" x1="${padL}" y1="${yy}" x2="${W - padR}" y2="${yy}"/>`;
    axt += `<text class="axt" x="${padL - 6}" y="${(+yy + 3).toFixed(1)}" text-anchor="end">${t}</text>`;
  });
  const bw = Math.max(5, Math.min(16, slot / 2 - 4));   // width of each bar
  let bars = "", labels = "";
  const md = (s) => s.slice(5);   // MM-DD
  for (let i = 0; i < n; i++) {
    const cx = padL + slot * i + slot / 2;
    const xa = cx - bw - 1, xb = cx + 1;
    const ha = (A[i] / maxV) * ih, hb = (B[i] / maxV) * ih;
    bars += `<rect class="bar" x="${xa.toFixed(1)}" y="${y(A[i]).toFixed(1)}" width="${bw}" height="${ha.toFixed(1)}" rx="2" fill="var(--acc)"><title>${md(days[i])} · Post ${A[i]}</title></rect>`;
    bars += `<rect class="bar" x="${xb.toFixed(1)}" y="${y(B[i]).toFixed(1)}" width="${bw}" height="${hb.toFixed(1)}" rx="2" fill="var(--chart-secondary)"><title>${md(days[i])} · Comment ${B[i]}</title></rect>`;
    labels += `<text class="axt" x="${cx.toFixed(1)}" y="${H - 8}" text-anchor="middle">${md(days[i])}</text>`;
  }
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Bar chart of daily new posts and comments over the last 7 days">${gl}${axt}${bars}${labels}</svg><details class="wb-chart-data"><summary>View daily data</summary><table><caption class="sr-only">Daily new posts and comments</caption><thead><tr><th>Date</th><th>Posts</th><th>Comment</th></tr></thead><tbody>${days.map((day, i) => `<tr><th>${esc(day)}</th><td>${Number(A[i]) || 0}</td><td>${Number(B[i]) || 0}</td></tr>`).join("")}</tbody></table></details>`;
}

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

// 04-auth-login.js — Multi-platform browser QR login, pre-login fingerprint selection, and Cookie/Token credential import.
// ─── QR code login (real browser window) ───
let qrTimer = null;
let preLoginBrowserBackend = "default";
let preLoginBrowserCatalog = null;
function browserChoiceParts(choice) {
  const [backend, runtimeId = ""] = String(choice || "default").split("::", 2);
  return { backend: backend || "default", runtimeId };
}
function browserChoiceOptions(catalog, { localOnly = false } = {}) {
  const backends = catalog.backends || [];
  const defaultBackend = backends.find(item => item.name === catalog.default);
  const local = backends.find(item => item.name === "local");
  const fingerprint = backends.find(item => item.name === "fingerprint_chromium");
  const runtimes = catalog.runtimes || [];
  const options = [];
  if (!localOnly || catalog.default === "local") options.push({
      value: "default",
      label: `Follow global (${defaultBackend ? defaultBackend.label : catalog.default}）`,
      disabled: !!defaultBackend && !defaultBackend.available,
  });
  if (local) options.push({
    value: "local", label: local.label,
    disabled: !local.available,
  });
  if (!localOnly) runtimes.forEach(runtime => options.push({
    value: `fingerprint_chromium::${runtime.runtime_id}`,
    label: `${runtime.name}${runtime.version ? ` · ${runtime.version}` : ""}${runtime.is_default ? " · Default" : ""}`
      + (runtime.available ? "" : ` · Unavailable: ${runtime.detail || "Not configured"}`),
    disabled: !runtime.available,
  }));
  if (!localOnly && !runtimes.length && fingerprint) options.push({
    value: "fingerprint_chromium",
    label: fingerprint.label + (fingerprint.available ? "" : ` · Unavailable: ${fingerprint.detail || "Not configured"}`),
    disabled: !fingerprint.available,
  });
  return options;
}
// New account isn't persisted yet, so pick the browser kernel before scanning; on success the choice is saved with the account.
function isDomesticPlatform(pf) {
  return !["tiktok", "rednote", "instagram", "twitter", "facebook", "youtube"].includes(pf || "douyin");
}
function isMainlandGeoClient(country, region, city) {
  const c = String(country || "").trim().toUpperCase();
  const r = `${region || ""} ${city || ""}`.toLowerCase();
  if (!c) return false;
  if (["HK", "MO", "TW", "HONG KONG", "MACAU", "MACAO", "TAIWAN"].includes(c)) return false;
  if (/(hong\s*kong|香港|macau|macao|澳门|taiwan|台湾)/i.test(r)) return false;
  return c === "CN" || c === "CHINA" || /China/.test(String(country || ""));
}
function proxyEndpointSummary(p) {
  const sample = String(p.masked || p.url || "").trim();
  const m = sample.match(/^([a-zA-Z0-9+.-]+):\/\/(?:[^@]*@)?([^/?#]+)/);
  const scheme = m ? m[1].toUpperCase() : "HTTP";
  const hostPort = m ? m[2] : sample;
  const rawLabel = String(p.raw_label ?? "").trim()
    || ((p.label && p.label !== p.masked) ? String(p.label).trim() : "");
  return {
    scheme,
    hostPort,
    rawLabel,
    displayName: rawLabel || hostPort || p.masked || p.label || "Unnamed proxy",
  };
}
function proxyOptionMeta(p, platform = PLATFORM, { currentProxy = "", currentProxyId = null } = {}) {
  const pf = platform || "douyin";
  const domestic = isDomesticPlatform(pf);
  const ep = proxyEndpointSummary(p);
  const isCurrent = Boolean(
    (currentProxyId && Number(p.id) === Number(currentProxyId))
    || (currentProxy && p.masked && p.masked === currentProxy)
  );
  const rawSamePf = Number((p.used_by_platform || {})[pf] || 0);
  const rawTotal = Number(p.used_by || 0);
  const otherSamePf = Math.max(0, rawSamePf - (isCurrent ? 1 : 0));
  const otherTotal = Math.max(0, rawTotal - (isCurrent ? 1 : 0));
  const healthy = p.enabled !== false && !["bad", "auth_error", "blocked"].includes(p.status);
  const geoChecked = Boolean(p.geo_checked || p.exit_ip || p.country);
  const geoMatched = !geoChecked ? null : (domestic ? Boolean(p.is_mainland) : !p.is_mainland);
  const rank = [
    isCurrent ? 0 : 1,
    p.enabled === false ? 2 : (healthy ? 0 : 1),
    geoMatched === true ? 0 : (geoMatched === null ? 1 : 2),
    otherSamePf === 0 ? 0 : 1,
    otherSamePf,
    otherTotal,
    Number(p.id || 0),
  ];
  return { ...ep, pf, domestic, isCurrent, otherSamePf, otherTotal, healthy, geoChecked, geoMatched, rank };
}
function compareProxyRank(a, b) {
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return a[i] - b[i];
  }
  return 0;
}
function formatProxyOptionLabel(p, platform = PLATFORM) {
  const meta = proxyOptionMeta(p, platform);
  const stTxt = { ok: "Connectable", bad: "Connection failed", auth_error: "Authentication failed", blocked: "Detection restricted", unknown: "Untested" };
  const geo = p.geo_loc ? ` · ${p.geo_loc}` : "";
  const geoWarn = meta.geoMatched === false
    ? (meta.domestic ? " · ⚠️Non-mainland" : " · ⚠️Mainland node")
    : "";
  const usageTag = meta.otherSamePf > 0
    ? `⚠️Shared on same platform (${meta.otherSamePf})`
    : (meta.otherTotal > 0 ? `Cross-platform (${meta.otherTotal})` : "Idle · standalone");
  return `${meta.displayName}${geo}${geoWarn} · ${usageTag} · ${stTxt[p.status] || p.status}${p.enabled === false ? " · Disabled" : ""}`;
}
function renderProxyNodeCard(p, meta, { selected = false, preview = false } = {}) {
  const stMap = {
    ok: { cls: "active", txt: "Connectable" },
    bad: { cls: "invalid", txt: "Connection failed" },
    auth_error: { cls: "invalid", txt: "Authentication failed" },
    blocked: { cls: "invalid", txt: "Detection restricted" },
    unknown: { cls: "bare", txt: "Untested" },
  };
  const st = p.enabled === false ? { cls: "bare", txt: "Disabled" } : (stMap[p.status] || stMap.unknown);
  const geoBadge = !meta.geoChecked
    ? `<span class="pill bare">Region untested</span>`
    : meta.geoMatched
      ? `<span class="pill active bare">${meta.domestic ? "Mainland match" : "Overseas match"}</span>`
      : `<span class="pill pending bare">⚠️ ${meta.domestic ? "Non-mainland node" : "Mainland node"}</span>`;
  const usageBadge = meta.otherSamePf > 0
    ? `<span class="pill pending bare" title="Same platform already has ${meta.otherSamePf}  other accounts are bound to this proxy; sharing the exit IP poses a linkage risk">⚠️ Shared on same platform (${meta.otherSamePf})</span>`
    : meta.otherTotal > 0
      ? `<span class="pill bare" title="Other platforms have ${meta.otherTotal}  accounts in use, independent within the current platform">Cross-platform (${meta.otherTotal})</span>`
      : `<span class="pill active bare">Idle · standalone</span>`;
  const curBadge = meta.isCurrent && !preview ? `<span class="pill downloading bare">Current binding</span>` : "";
  const subParts = [p.masked || p.url];
  if (p.exit_ip) subParts.push(`Egress ${p.exit_ip}`);
  if (p.note) subParts.push(p.note);
  const testBtn = p.id && !preview
    ? `<button type="button" class="ghost sm pxp-test-btn" data-pxp-test="${p.id}" title="Check the node's connectivity and exit location">Test</button>`
    : "";
  const cls = ["pxp-item", selected ? "selected" : "", preview ? "preview" : "", p.enabled === false ? "disabled-node" : ""]
    .filter(Boolean).join(" ");
  const attrs = preview
    ? ""
    : ` data-pxp-url="${esc(p.url)}" role="option" tabindex="0" aria-selected="${selected ? "true" : "false"}"`;
  return `<div class="${cls}"${attrs}>
    <div class="pxp-main">
      ${preview ? "" : `<span class="pxp-radio" aria-hidden="true"></span>`}
      <div class="pxp-copy">
        <div class="pxp-title-line">
          <span class="pxp-name" title="${esc(meta.displayName)}">${esc(meta.displayName)}</span>
          <span class="pxp-proto">${esc(meta.scheme)}</span>
          ${p.geo_loc ? `<span class="pxp-geo">${esc(p.geo_loc)}</span>` : ""}
        </div>
        <div class="pxp-sub-line" title="${esc(subParts.join(" · "))}">${esc(subParts.join(" · "))}</div>
      </div>
    </div>
    <div class="pxp-badges">${curBadge}${geoBadge}${usageBadge}<span class="pill ${st.cls}">${esc(st.txt)}</span>${testBtn}</div>
  </div>`;
}
function mountProxyPickerControl(container, {
  opts = [],
  platform = PLATFORM,
  currentProxy = "",
  currentProxyId = null,
  isAccountEdit = false,
  onSummary = null,
} = {}) {
  const pf = platform || "douyin";
  const domestic = isDomesticPlatform(pf);
  const pfName = (typeof PF_NAME !== "undefined" && PF_NAME[pf]) ? PF_NAME[pf] : pf;
  const computeItems = () => opts
    .map(p => ({ p, meta: proxyOptionMeta(p, pf, { currentProxy, currentProxyId }) }))
    .sort((a, b) => compareProxyRank(a.meta.rank, b.meta.rank));

  let items = computeItems();
  const initialCurrent = items.find(x => x.meta.isCurrent);
  const hasEnabledHealthy = items.some(x => x.meta.healthy);
  const hasCompatibleHealthy = items.some(x => x.meta.healthy && x.meta.geoMatched !== false);
  let mode = isAccountEdit
    ? (initialCurrent
        ? "pool"
        : (currentProxy ? "custom" : (hasCompatibleHealthy ? "auto" : (items.length ? "pool" : "custom"))))
    : (hasCompatibleHealthy
        ? "auto"
        : (domestic ? "direct" : (items.length ? "pool" : "custom")));
  let selectedUrl = initialCurrent
    ? initialCurrent.p.url
    : ((items.find(x => x.meta.healthy && x.meta.geoMatched !== false) || items.find(x => x.meta.healthy) || items[0])?.p?.url || "");
  let filter = "all";
  let query = "";
  let detected = null;

  const currentBarHtml = isAccountEdit ? (() => {
    if (initialCurrent) {
      return `<div class="pxp-cur-bar"><span>Current status: bound to a proxy pool node <b>${esc(initialCurrent.meta.displayName)}</b></span><code>${esc(initialCurrent.p.masked)}</code></div>`;
    }
    if (currentProxy) {
      return `<div class="pxp-cur-bar"><span>Current status: using a dedicated manual proxy</span><code>${esc(currentProxy)}</code></div>`;
    }
    return `<div class="pxp-cur-bar"><span>Current status: <b>Local direct connection</b>(No proxy bound yet)</span><span>Bind a dedicated proxy to prevent multi-account linking</span></div>`;
  })() : "";

  container.innerHTML = `<div class="pxp-wrap">
    ${currentBarHtml}
    <div class="pxp-modes" role="tablist" aria-label="Proxy assignment mode">
      <button type="button" class="pxp-mode-btn" data-pxp-mode="auto"><span class="pxp-mode-dot" id="pxp-auto-dot"></span><span>Auto-assign</span></button>
      <button type="button" class="pxp-mode-btn" data-pxp-mode="pool" id="pxp-tab-pool">Proxy pool (${opts.length})</button>
      <button type="button" class="pxp-mode-btn" data-pxp-mode="custom">Enter manually</button>
      <button type="button" class="pxp-mode-btn" data-pxp-mode="direct">${isAccountEdit && currentProxy ? "Clear (Direct)" : "Local direct connection"}</button>
    </div>
    <div id="pxp-panel-auto" class="pxp-card"></div>
    <div id="pxp-panel-pool" class="stack" style="gap:8px">
      <div class="pxp-toolbar">
        <div class="pxp-filters" id="pxp-filters">
          <button type="button" class="pxp-flt-btn" data-pxp-flt="all" id="pxp-flt-all">All</button>
          <button type="button" class="pxp-flt-btn" data-pxp-flt="idle" id="pxp-flt-idle">This platform is idle</button>
          <button type="button" class="pxp-flt-btn" data-pxp-flt="match" id="pxp-flt-match">${domestic ? "Mainland match" : "Overseas match"}</button>
        </div>
        <input id="pxp-search" class="pxp-search" type="search" placeholder="Search notes, region, IP, or port…" aria-label="Search proxy pool nodes" autocomplete="off">
      </div>
      <div id="pxp-list" class="pxp-list" role="listbox" aria-label="Proxy Pool Node List"></div>
      <div id="pxp-pool-warn" hidden></div>
    </div>
    <div id="pxp-panel-custom" class="pxp-card">
      <div class="pxp-card-head">
        <b>Enter the specified proxy address</b>
        <span class="mut" style="font-size:11px">Supports HTTP / SOCKS5 and raw host:port:user:pass</span>
      </div>
      <div class="pxp-custom-row">
        <input id="pxp-custom-url" type="text" placeholder="http://user:pass@host:port or socks5://host:port" autocomplete="off" aria-label="Proxy address">
        <button type="button" class="ghost sm" id="pxp-btn-detect">${ic("i-network")}Check connectivity</button>
      </div>
      <div id="pxp-detect-msg" class="pxp-detect-msg">Click \"Test Connectivity\" to auto-detect HTTP/SOCKS5 protocol and verify the exit location. ${isAccountEdit && currentProxy && !initialCurrent ? `To leave blank, switch to "Clear (direct)".` : ""}</div>
      <div class="pxp-save-row">
        <label class="pxp-save-chk">
          <input type="checkbox" id="pxp-save-pool" checked>
          <span>Also save to proxy pool (for easy one-click selection later)</span>
        </label>
        <input id="pxp-custom-label" class="pxp-label-inp" type="text" placeholder="Proxy pool note (optional, e.g. Residential-Guangdong-01)" autocomplete="off" aria-label="Proxy Pool Label">
      </div>
    </div>
    <div id="pxp-panel-direct" class="pxp-card">
      <div class="pxp-card-head">
        <b>${isAccountEdit && currentProxy ? "Clear proxy and switch to local direct connection" : "Use local network direct connection (no proxy)"}</b>
        <span class="pill pending bare">⚠️ Exposes this machine's real outbound IP</span>
      </div>
      <div id="pxp-direct-guard" hidden></div>
      <p>${domestic
        ? `The system does not force-block local direct connections; single-account local operation works fine; but if in「${esc(pfName)}" Running multiple accounts under it at the same time while sharing this machine's real exit IP can easily trigger association-based rate limiting or device security verification.`
        : `⚠️ 「${esc(pfName)}」 is an overseas platform; we strongly recommend binding an overseas dedicated proxy. Direct connection from this machine may time out due to local network restrictions, and multiple accounts sharing the same IP can easily trigger risk control.`}</p>
    </div>
  </div>`;

  const searchInp = container.querySelector("#pxp-search");
  const customUrlInp = container.querySelector("#pxp-custom-url");
  const customLblInp = container.querySelector("#pxp-custom-label");
  const savePoolChk = container.querySelector("#pxp-save-pool");
  const detectMsgEl = container.querySelector("#pxp-detect-msg");
  const detectBtn = container.querySelector("#pxp-btn-detect");

  const updateUI = () => {
    items = computeItems();
    const healthyItems = items.filter(x => x.meta.healthy);
    const compatibleHealthyItems = healthyItems.filter(x => x.meta.geoMatched !== false);
    const idleItems = items.filter(x => x.p.enabled !== false && x.meta.otherSamePf === 0);
    const matchItems = items.filter(x => x.p.enabled !== false && x.meta.geoMatched === true);
    const idealAutoItems = compatibleHealthyItems.filter(x => x.meta.otherSamePf === 0);
    const autoCandidate = idealAutoItems[0] || compatibleHealthyItems[0] || null;

    const directGuard = container.querySelector("#pxp-direct-guard");
    if (directGuard) {
      const showGuard = !isAccountEdit && domestic && healthyItems.length > 0 && !compatibleHealthyItems.length;
      directGuard.hidden = !showGuard;
      directGuard.innerHTML = showGuard
        ? `<div class="pxp-inline-warn">${ic("i-shield")}<span>Automatically switched to \"Local Direct Connection\" as a safeguard: all available nodes in the proxy pool are overseas IPs, and overseas residential proxy providers usually block \"${esc(pfName)}」 and other mainland domains, causing connection failure (ERR_SOCKS_CONNECTION_FAILED). For multi-account anti-association, click 「Manual Input」 to add a mainland China proxy.</span></div>`
        : "";
    }

    container.querySelectorAll("[data-pxp-mode]").forEach(btn => {
      btn.classList.toggle("active", btn.dataset.pxpMode === mode);
    });
    const dot = container.querySelector("#pxp-auto-dot");
    if (dot) dot.className = "pxp-mode-dot " + (idealAutoItems.length > 0 ? "ok" : "warn");
    const tabPool = container.querySelector("#pxp-tab-pool");
    if (tabPool) tabPool.textContent = `Proxy pool (${items.length})`;

    ["auto", "pool", "custom", "direct"].forEach(m => {
      const panel = container.querySelector(`#pxp-panel-${m}`);
      if (panel) panel.hidden = mode !== m;
    });

    // Auto panel content
    const autoPanel = container.querySelector("#pxp-panel-auto");
    if (autoPanel) {
      const statsHtml = `<div style="display:flex;flex-wrap:wrap;gap:5px">
        <span class="pill ${healthyItems.length ? "active" : "bare"} bare">Available ${healthyItems.length}/${items.length}</span>
        <span class="pill ${idleItems.length ? "active" : "pending"} bare">This platform is idle ${idleItems.length}</span>
        <span class="pill ${matchItems.length ? "active" : "bare"} bare">${domestic ? "Mainland match" : "Overseas match"} ${matchItems.length}</span>
      </div>`;
      if (!items.length || !healthyItems.length) {
        autoPanel.innerHTML = `<div class="pxp-card-head"><b>Auto-assignment strategy</b>${statsHtml}</div>
          <p>${!items.length
            ? `The current proxy pool is empty, ${isAccountEdit ? "Cannot auto-assign. Please enter a proxy under \"Manual Input\" and check \"Save to proxy pool\" first." : "Continuing login will automatically fall back to direct local connection; switch to \"Manual Input\" to add your first proxy node."}`
            : `No enabled, reachable nodes in the proxy pool yet, ${isAccountEdit ? "Switch to 'Proxy Pool' to test enabled nodes, or use 'Manual Input'." : "Continuing login will fall back to direct local connection; you can also retest nodes in \"Proxy Pool\"."}`}</p>
          <div class="row" style="gap:8px">
            <button type="button" class="ghost sm" data-pxp-jump="custom">${ic("i-plus")}Manually enter new proxy</button>
            ${items.length ? `<button type="button" class="ghost sm" data-pxp-jump="pool">View nodes in pool (${items.length})</button>` : ""}
          </div>`;
      } else if (!compatibleHealthyItems.length) {
        autoPanel.innerHTML = `<div class="pxp-card-head"><b>Auto-assignment strategy (region mismatch protection)</b>${statsHtml}</div>
          <p>${domestic
            ? `⚠️ Proxy pool currently has ${healthyItems.length}  available nodes all use overseas exit IPs (no mainland China nodes). Since overseas proxy providers commonly block mainland websites, foolproof protection is enabled for auto-assignment, ${isAccountEdit ? "Overseas nodes will not be forced; please add a mainland proxy or switch to \"Clear (Direct)\"." : "Continuing login will automatically use \"Direct Local Connection\" to avoid ERR_SOCKS_CONNECTION_FAILED."}`
            : `⚠️ All available nodes in the proxy pool use mainland China exit IPs and cannot directly reach "${esc(pfName)}」, please switch to 「Manual Input」 to add an overseas dedicated proxy.`}</p>
          <div class="row" style="gap:8px">
            <button type="button" class="ghost sm" data-pxp-jump="custom">${ic("i-plus")}Manually enter ${domestic ? "Mainland" : "Overseas"}Proxy</button>
            ${domestic ? `<button type="button" class="ghost sm" data-pxp-jump="direct">Switch to local direct connection</button>` : ""}
          </div>`;
      } else {
        const desc = idealAutoItems.length > 0
          ? `Will prioritize allocating "idle dedicated + region-matched" nodes from the pool, ensuring "{esc(pfName)}" — one account, one dedicated exit IP.`
          : `⚠️ No idle nodes matching the region in the pool; auto-assignment will reuse available nodes in the same region based on least usage. You can also switch to "Manual input" to add new nodes.`;
        autoPanel.innerHTML = `<div class="pxp-card-head"><b>Auto-assign best node</b>${statsHtml}</div>
          <p>${desc}</p>
          <div style="display:grid;gap:6px">
            <div style="display:flex;align-items:center;justify-content:space-between;font-size:11.5px;color:var(--mut)">
              <span>Preview of nodes expected to be hit first: </span>
              <button type="button" class="ghost sm" style="min-height:24px;padding:2px 8px;font-size:11px" data-pxp-jump="pool">Manually specify another node →</button>
            </div>
            ${renderProxyNodeCard(autoCandidate.p, autoCandidate.meta, { preview: true })}
          </div>`;
      }
      autoPanel.querySelectorAll("[data-pxp-jump]").forEach(btn => {
        btn.onclick = () => { mode = btn.dataset.pxpJump; updateUI(); };
      });
    }

    // Pool panel filters & list
    const fltAll = container.querySelector("#pxp-flt-all");
    const fltIdle = container.querySelector("#pxp-flt-idle");
    const fltMatch = container.querySelector("#pxp-flt-match");
    if (fltAll) fltAll.textContent = `All (${items.length})`;
    if (fltIdle) fltIdle.textContent = `Platform idle (${idleItems.length})`;
    if (fltMatch) fltMatch.textContent = `${domestic ? "Mainland match" : "Overseas match"} (${matchItems.length})`;
    container.querySelectorAll("[data-pxp-flt]").forEach(btn => {
      btn.classList.toggle("active", btn.dataset.pxpFlt === filter);
    });

    if (selectedUrl && !items.some(x => x.p.url === selectedUrl)) {
      selectedUrl = (items.find(x => x.meta.healthy) || items[0])?.p?.url || "";
    }
    const q = query.trim().toLowerCase();
    const filtered = items.filter(({ p, meta }) => {
      if (filter === "idle" && !(p.enabled !== false && meta.otherSamePf === 0)) return false;
      if (filter === "match" && !(p.enabled !== false && meta.geoMatched === true)) return false;
      if (q) {
        const hay = `${meta.displayName} ${p.masked || ""} ${p.geo_loc || ""} ${p.exit_ip || ""} ${p.note || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const listEl = container.querySelector("#pxp-list");
    if (listEl) {
      if (!items.length) {
        listEl.innerHTML = `<div class="pxp-empty">
          <span>No nodes in the proxy pool yet. Add them under 'Manual Input' and check 'Save to proxy pool'.</span>
          <button type="button" class="ghost sm" id="pxp-empty-to-custom">${ic("i-plus")}Switch to manual input</button>
        </div>`;
        const jumpBtn = listEl.querySelector("#pxp-empty-to-custom");
        if (jumpBtn) jumpBtn.onclick = () => { mode = "custom"; updateUI(); customUrlInp?.focus(); };
      } else if (!filtered.length) {
        listEl.innerHTML = `<div class="pxp-empty">
          <span>No matching proxy nodes under the current filter</span>
          <button type="button" class="ghost sm" id="pxp-reset-flt">Show all nodes (${items.length})</button>
        </div>`;
        const rst = listEl.querySelector("#pxp-reset-flt");
        if (rst) rst.onclick = () => { filter = "all"; query = ""; if (searchInp) searchInp.value = ""; updateUI(); };
      } else {
        listEl.innerHTML = filtered.map(({ p, meta }) =>
          renderProxyNodeCard(p, meta, { selected: p.url === selectedUrl })
        ).join("");
        listEl.querySelectorAll("[data-pxp-url]").forEach(row => {
          const pickRow = () => { selectedUrl = row.dataset.pxpUrl; updateUI(); };
          row.addEventListener("click", ev => {
            if (ev.target.closest("[data-pxp-test]")) return;
            pickRow();
          });
          row.addEventListener("keydown", ev => {
            if (ev.target.closest("[data-pxp-test]")) return;
            if (ev.key === " " || ev.key === "Enter") { ev.preventDefault(); ev.stopPropagation(); pickRow(); }
          });
        });
        listEl.querySelectorAll("[data-pxp-test]").forEach(btn => {
          btn.addEventListener("click", async ev => {
            ev.preventDefault(); ev.stopPropagation();
            const pid = Number(btn.dataset.pxpTest);
            const target = opts.find(o => Number(o.id) === pid);
            if (!target || btn.disabled) return;
            btn.disabled = true; btn.textContent = "Testing…";
            try {
              const r = await api(`/api/proxies/${pid}/test`, { method: "POST" });
              target.status = r.ok ? "ok" : "bad";
              if (r.geo) {
                target.exit_ip = r.geo.ip || target.exit_ip || "";
                target.country = r.geo.country || target.country || "";
                target.region = r.geo.region || target.region || "";
                target.city = r.geo.city || target.city || "";
                target.isp = r.geo.isp || target.isp || "";
                target.geo_loc = [target.country, target.region, target.city].filter(Boolean).join(" · ");
                target.geo_checked = Boolean(target.exit_ip || target.country);
                target.is_mainland = isMainlandGeoClient(target.country, target.region, target.city);
              }
              if (typeof refreshProxies === "function") refreshProxies();
            } catch (e) {
              toast("Node test failed: " + e.message, "err");
            } finally {
              updateUI();
            }
          });
        });
      }
    }

    // Selected pool node inline warning
    const warnEl = container.querySelector("#pxp-pool-warn");
    const pickedItem = items.find(x => x.p.url === selectedUrl);
    if (warnEl) {
      const reasons = [];
      if (pickedItem) {
        if (pickedItem.p.enabled === false) reasons.push("This node is currently in “Disabled” status.");
        if (["bad", "auth_error", "blocked"].includes(pickedItem.p.status)) reasons.push("The last connectivity check failed. Click \"Test\" on the right first to confirm availability");
        if (pickedItem.meta.geoMatched === false) reasons.push(domestic ? "This node uses an overseas exit IP. Most overseas residential proxy providers (e.g., IPWO) block mainland China sites outright, causing ERR_SOCKS_CONNECTION_FAILED. Choose direct connection or a mainland proxy instead." : "This node uses a mainland China exit IP, which usually can't reach overseas platforms directly. Consider switching to an overseas proxy.");
        if (pickedItem.meta.otherSamePf > 0) reasons.push(`Same platform already has ${pickedItem.meta.otherSamePf}  other accounts share this proxy, posing a same-IP linkage risk`);
      }
      warnEl.hidden = !reasons.length;
      warnEl.innerHTML = reasons.length
        ? `<div class="pxp-inline-warn">${ic("i-alert")}<span>${esc(reasons.join("；"))}(The system won't force-block; you can still keep using it).</span></div>`
        : "";
    }

    if (customLblInp && savePoolChk) {
      customLblInp.disabled = !savePoolChk.checked;
      customLblInp.style.opacity = savePoolChk.checked ? "1" : "0.5";
    }

    if (typeof onSummary === "function") {
      let summary = "";
      if (mode === "auto") {
        summary = autoCandidate
          ? `Current policy: auto-assign (estimated priority: ${autoCandidate.meta.displayName}）`
          : `Current policy: auto-assign ${!items.length && !isAccountEdit ? "(Falls back to direct local connection when pool is empty)" : ""}`;
      } else if (mode === "pool") {
        summary = pickedItem
          ? `Selected pool node: ${pickedItem.meta.displayName}${pickedItem.p.geo_loc ? " · " + pickedItem.p.geo_loc : ""}`
          : "Select a proxy node from the list";
      } else if (mode === "custom") {
        const raw = customUrlInp?.value.trim() || "";
        summary = raw ? "Manual proxy address filled in" : "Enter the proxy server address";
      } else {
        summary = isAccountEdit && currentProxy ? "Will clear the proxy and switch to direct local connection" : "Current policy: direct local connection (no proxy isolation)";
      }
      onSummary(summary);
    }
  };

  container.querySelectorAll("[data-pxp-mode]").forEach(btn => {
    btn.addEventListener("click", () => {
      mode = btn.dataset.pxpMode;
      updateUI();
      if (mode === "custom") requestAnimationFrame(() => customUrlInp?.focus());
    });
  });
  container.querySelectorAll("[data-pxp-flt]").forEach(btn => {
    btn.addEventListener("click", () => { filter = btn.dataset.pxpFlt; updateUI(); });
  });
  if (searchInp) {
    searchInp.addEventListener("input", () => { query = searchInp.value; updateUI(); });
    searchInp.addEventListener("keydown", ev => { if (ev.key === "Enter") ev.preventDefault(); });
  }
  if (customUrlInp) {
    customUrlInp.addEventListener("input", () => updateUI());
  }
  if (savePoolChk) {
    savePoolChk.addEventListener("change", () => updateUI());
  }
  if (detectBtn && customUrlInp && detectMsgEl) {
    detectBtn.addEventListener("click", async () => {
      const raw = customUrlInp.value.trim();
      if (!raw) {
        detectMsgEl.dataset.tone = "err";
        detectMsgEl.textContent = "Enter a proxy address before clicking Test";
        customUrlInp.focus();
        return;
      }
      detectBtn.disabled = true;
      const oldHtml = detectBtn.innerHTML;
      detectBtn.textContent = "Checking…";
      detectMsgEl.removeAttribute("data-tone");
      detectMsgEl.textContent = "Auto-detecting protocol and exit IP location…";
      try {
        const r = await api("/api/proxies/detect", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url: raw }),
        });
        if (!r.ok) {
          detectMsgEl.dataset.tone = "err";
          detectMsgEl.textContent = "Check failed: " + (r.error || "Connection failed");
          return;
        }
        customUrlInp.value = r.recommend || raw;
        detected = { url: customUrlInp.value, geo: r.geo || null };
        if (customLblInp && !customLblInp.value.trim() && r.geo) {
          const g = r.geo;
          customLblInp.value = [g.country, g.region, g.city].filter(Boolean).join("·");
        }
        const tag = String(r.scheme || "http").toUpperCase() + (r.auth === "required" ? " · Includes verification" : " · Password-free");
        detectMsgEl.dataset.tone = "ok";
        detectMsgEl.textContent = `✓ Connection OK (${tag}）${r.geo_text ? " · " + r.geo_text : ""}`;
        updateUI();
      } catch (e) {
        detectMsgEl.dataset.tone = "err";
        detectMsgEl.textContent = "Detection failed: " + e.message;
      } finally {
        detectBtn.disabled = false;
        detectBtn.innerHTML = oldHtml;
      }
    });
  }

  updateUI();

  return {
    getValue() {
      if (mode === "auto") return { mode: "auto", proxy: "auto", pickedNode: null };
      if (mode === "direct") return { mode: "direct", proxy: "", pickedNode: null };
      if (mode === "pool") {
        const found = items.find(x => x.p.url === selectedUrl);
        return { mode: "pool", proxy: found ? found.p.url : "", pickedNode: found ? found.p : null, pickedMeta: found ? found.meta : null };
      }
      return {
        mode: "custom",
        proxy: customUrlInp ? customUrlInp.value.trim() : "",
        saveToPool: Boolean(savePoolChk && savePoolChk.checked),
        customLabel: customLblInp ? customLblInp.value.trim() : "",
        pickedNode: null,
      };
    },
    async validateAndCommitCustom(choice) {
      if (choice.mode === "pool" && !choice.proxy) {
        uiEditorError("First select a node from the proxy pool list, or switch to another proxy mode");
      }
      if (choice.mode === "custom") {
        if (!choice.proxy) {
          uiEditorError("Enter a proxy address, or switch to 'Auto-assign / Direct connection'", "pxp-custom-url");
        }
        if (choice.saveToPool) {
          const geo = (detected && detected.url === choice.proxy) ? detected.geo : null;
          try {
            const created = await api("/api/proxies", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ url: choice.proxy, label: choice.customLabel || "", geo }),
            });
            if (created && created.url_full) choice.proxy = created.url_full;
            if (typeof refreshProxies === "function") refreshProxies();
          } catch (err) {
            if (err && err.status === 409) {
              // Already in the proxy pool; no need to interrupt the subsequent binding/login
            } else {
              uiEditorError(err.message || "Invalid proxy format", "pxp-custom-url");
            }
          }
        }
      }
      return choice;
    },
  };
}
async function uiProxyPicker({
  title = "Select proxy",
  hint = "",
  platform = PLATFORM,
  currentProxy = "",
  currentProxyId = null,
  isAccountEdit = false,
  okText = "OK",
  busyText = "Saving",
  submit = null,
} = {}) {
  let opts = [];
  try { opts = await api("/api/proxies/options"); } catch (e) { }
  return new Promise(resolve => {
    _uiResolve = resolve; _uiCancelVal = null;
    let latestSummary = "";
    const body = $("ui-body");
    body.innerHTML = `<div id="pxp-standalone-mount"></div>`;
    const picker = mountProxyPickerControl($("pxp-standalone-mount"), {
      opts, platform, currentProxy, currentProxyId, isAccountEdit,
      onSummary: text => {
        latestSummary = text;
        if (!_uiBusy && $("ui-feedback")) uiEditorNotice(text, false);
      },
    });
    _uiGetVal = () => picker.getValue();
    _uiOpen(title, hint, {
      okText,
      wide: true,
      icon: "i-globe",
      busyText,
      noticeText: latestSummary,
      submit: async choice => {
        await picker.validateAndCommitCustom(choice);
        if (submit) return await submit(choice);
      },
    });
  });
}
async function choosePreLoginBrowserBackend({ platform = "" } = {}) {
  let catalog;
  try {
    catalog = await api("/api/browser-backends");
    preLoginBrowserCatalog = catalog;
  } catch (e) {
    toast("Failed to read login environment:" + e.message, "err");
    return null;
  }
  const isXhs = platform === "xhs";
  const options = browserChoiceOptions(catalog, { localOnly: false });
  const selected = await uiSelect({
    title: "Select QR code login environment",
    hint: isXhs
      ? "For a single account, the native system Chrome/CDP environment is recommended; when running multiple Xiaohongshu accounts on the same machine, choose Fingerprint Chromium to isolate low-level hardware fingerprints."
      : "QR scan, Cookie landing, and subsequent account tasks will use the same browser kernel. The new fingerprint environment will also open an environment check tab.",
    options,
    value: isXhs && preLoginBrowserBackend === "default" ? "local" : preLoginBrowserBackend,
  });
  if (selected !== null) preLoginBrowserBackend = selected;
  return selected;
}
function notifyProxyChoiceRisk(choice, pf) {
  if (!choice) return;
  if (choice.proxy === "") {
    toast("⚠️ Note: This login uses a direct local connection. For multiple accounts or overseas platforms, watch out for real IP correlation and network risk control.", "info", 5500);
  } else if (choice.mode === "pool" && choice.pickedMeta && choice.pickedMeta.otherSamePf > 0) {
    toast(`⚠️ Note: The selected proxy is already bound on the same platform to ${choice.pickedMeta.otherSamePf}  accounts share the same exit IP, which poses a linking risk`, "info", 6000);
  }
}
// Pick a proxy before login (also usable standalone): returns "" (No) | "auto" | Specific URL | null (cancel)
async function choosePreLoginProxy({ platform = PLATFORM } = {}) {
  const pf = platform || "douyin";
  const domestic = isDomesticPlatform(pf);
  const hint = domestic
    ? "Keep 'one dedicated proxy per account' where possible. The system won't force-block direct connections or shared proxies, but multiple accounts on the same platform sharing an exit IP can easily trigger linked rate-limiting."
    : "⚠️ A dedicated overseas proxy is strongly recommended for overseas platforms; the system won't force-block local direct connections or shared proxies across accounts, but direct connections are prone to network restrictions or risk-control triggers.";
  const choice = await uiProxyPicker({
    title: "Select the proxy to use for this login",
    hint,
    platform: pf,
    isAccountEdit: false,
    okText: "Confirm proxy and continue",
    busyText: "Verifying",
  });
  if (!choice) return null;
  notifyProxyChoiceRisk(choice, pf);
  return choice.proxy;
}
function freshPreLoginFingerprint(browserBackend, platform = PLATFORM) {
  const choice = browserChoiceParts(browserBackend);
  const runtimes = (preLoginBrowserCatalog || {}).runtimes || [];
  const runtime = runtimes.find(item => item.runtime_id === choice.runtimeId)
    || runtimes.find(item => item.is_default) || {};
  const seed = (globalThis.crypto && typeof globalThis.crypto.randomUUID === "function")
    ? globalThis.crypto.randomUUID().replaceAll("-", "")
    : `${Date.now().toString(16)}${Math.random().toString(16).slice(2)}`;
  const overseas = !isDomesticPlatform(platform || "");
  return {
    seed, engine_seed: "", fingerprint_id: seed.slice(0, 12),
    source_ip: "", country: "", region: "", city: "",
    timezone: overseas ? "America/New_York" : "Asia/Shanghai",
    locale: overseas ? "en-US" : "zh-CN",
    accept_languages: "",
    viewport_w: 1280, viewport_h: 800, geo_lat: 0, geo_lon: 0,
    platform: "", platform_version: "", brand: "", brand_version: "",
    hardware_concurrency: 0, gpu_vendor: "", gpu_renderer: "",
    disable_spoofing: [], language_mode: "auto", timezone_mode: "auto",
    viewport_mode: "auto", location_mode: "auto",
    geolocation_permission: "allow", webrtc_mode: "conceal", extra_args: "",
    runtime_version: runtime.version || "",
  };
}
async function configurePreLoginFingerprint(browserBackend, platform = PLATFORM) {
  const choice = browserChoiceParts(browserBackend);
  const effectiveBackend = choice.backend === "default"
    ? (preLoginBrowserCatalog || {}).default
    : choice.backend;
  if (effectiveBackend !== "fingerprint_chromium") return "";
  const draft = freshPreLoginFingerprint(browserBackend, platform);
  const account = {
    nickname: "New account",
    environment: { runtime_version: draft.runtime_version },
  };
  const action = await uiFingerprintEditor(account, draft, { preLogin: true });
  if (!action) return null;
  return action.action === "auto" ? "" : action.data;
}
// All-in-one environment & proxy setup before QR scan: merge 'browser kernel + fingerprint mode + proxy' into a single-step dialog
async function preparePreLoginEnvironment({ platform = PLATFORM } = {}) {
  const pf = platform || "douyin";
  const domestic = isDomesticPlatform(pf);
  const isXhs = pf === "xhs";
  const pfName = (typeof PF_NAME !== "undefined" && PF_NAME[pf]) ? PF_NAME[pf] : pf;
  let catalog, opts = [];
  try {
    [catalog, opts] = await Promise.all([
      api("/api/browser-backends"),
      api("/api/proxies/options").catch(() => []),
    ]);
    preLoginBrowserCatalog = catalog;
  } catch (e) {
    toast("Failed to read login environment:" + e.message, "err");
    return null;
  }
  const backendOpts = browserChoiceOptions(catalog, { localOnly: false });
  const initialBackend = isXhs && preLoginBrowserBackend === "default" ? "local" : preLoginBrowserBackend;
  const effectiveFor = val => {
    const parts = browserChoiceParts(val);
    return parts.backend === "default" ? catalog.default : parts.backend;
  };

  const result = await new Promise(resolve => {
    _uiResolve = resolve; _uiCancelVal = null;
    let fpMode = "auto";
    let latestSummary = "";
    const body = $("ui-body");
    body.innerHTML = `
      <div class="prelogin-section">
        <div class="prelogin-sec-head">
          <span class="prelogin-sec-title">${ic("i-monitor")}<span>Browser kernel and fingerprint isolation</span></span>
          <span class="pill ${domestic ? "bare" : "pending bare"}">${esc(pfName)} · ${domestic ? "Domestic platforms" : "Overseas Platforms"}</span>
        </div>
        <select id="pl-backend" style="width:100%" aria-label="Browser kernel">
          ${backendOpts.map(o => `<option value="${esc(o.value)}"${o.value === initialBackend ? " selected" : ""}${o.disabled ? " disabled" : ""}>${esc(o.label)}</option>`).join("")}
        </select>
        <p class="prelogin-env-hint">${isXhs
          ? "For a single account, the native system Chrome/CDP environment is recommended; for running multiple Xiaohongshu accounts on the same machine, choose Fingerprint Chromium to isolate low-level hardware fingerprints."
          : "QR scan, Cookie landing, and subsequent tasks share the same isolated Profile to keep login state and environment consistent."}</p>
        <div class="prelogin-fp-row" id="pl-fp-row" hidden>
          <div>
            <b>Hardware & Environment Fingerprint</b>
            <span>By default, timezone, language, and hardware seed are auto-matched to the proxy/local egress IP—no extra popups</span>
          </div>
          <div class="fp-segment" role="group" aria-label="Fingerprint generation method">
            <button type="button" class="active" data-pl-fp="auto">Follow exit IP automatically</button>
            <button type="button" data-pl-fp="custom">Next: manual setup…</button>
          </div>
        </div>
      </div>
      <div class="prelogin-section" style="margin-bottom:0">
        <div class="prelogin-sec-head">
          <span class="prelogin-sec-title">${ic("i-globe")}<span>Proxy used for this login</span></span>
          <span class="mut" style="font-size:11px">One dedicated proxy per account recommended to prevent linking</span>
        </div>
        <div id="pl-proxy-mount"></div>
      </div>`;

    const backendSel = $("pl-backend");
    enhanceSelect(backendSel);
    const fpRow = $("pl-fp-row");
    const syncOkLabel = () => {
      const isFp = effectiveFor(backendSel.value) === "fingerprint_chromium";
      if (fpRow) fpRow.hidden = !isFp;
      const okBtn = $("ui-ok");
      if (okBtn && !_uiBusy) {
        const nextTxt = (isFp && fpMode === "custom") ? "Next: Configure fingerprint" : "Start QR code login";
        okBtn.innerHTML = `<svg aria-hidden="true"><use href="#${(isFp && fpMode === "custom") ? "i-fingerprint" : "i-qr"}"/></svg>${esc(nextTxt)}`;
      }
    };
    backendSel.addEventListener("change", syncOkLabel);
    if (fpRow) {
      fpRow.querySelectorAll("[data-pl-fp]").forEach(btn => {
        btn.addEventListener("click", () => {
          fpMode = btn.dataset.plFp;
          fpRow.querySelectorAll("[data-pl-fp]").forEach(b => b.classList.toggle("active", b === btn));
          syncOkLabel();
        });
      });
    }

    const picker = mountProxyPickerControl($("pl-proxy-mount"), {
      opts,
      platform: pf,
      isAccountEdit: false,
      onSummary: text => {
        latestSummary = text;
        if (!_uiBusy && $("ui-feedback")) uiEditorNotice(text, false);
      },
    });

    _uiGetVal = () => ({
      browserBackend: backendSel.value,
      fpMode: effectiveFor(backendSel.value) === "fingerprint_chromium" ? fpMode : "off",
      choice: picker.getValue(),
    });
    _uiOpen(
      `Set up QR code login environment · ${pfName}`,
      domestic
        ? "Confirm the browser kernel and dedicated proxy once, and the QR-scan window pops up directly."
        : "Overseas platforms should be bound to a dedicated overseas proxy. Once confirmed, a separate login window will open directly.",
      {
        okText: "Start QR code login",
        wide: true,
        icon: "i-qr",
        busyText: "Preparing",
        noticeText: latestSummary,
        submit: async payload => {
          await picker.validateAndCommitCustom(payload.choice);
        },
      },
    );
    syncOkLabel();
  });

  if (!result) return null;
  preLoginBrowserBackend = result.browserBackend;
  notifyProxyChoiceRisk(result.choice, pf);
  let fingerprint = "";
  if (result.fpMode === "custom") {
    fingerprint = await configurePreLoginFingerprint(result.browserBackend, pf);
    if (fingerprint === null) return null;
  }
  return {
    browserBackend: result.browserBackend,
    proxy: result.choice.proxy,
    fingerprint,
  };
}
function loginStartUrl(path, proxy, browserBackend) {
  const choice = browserChoiceParts(browserBackend);
  return path + "?proxy=" + encodeURIComponent(proxy)
    + "&browser_backend=" + encodeURIComponent(choice.backend)
    + "&browser_runtime_id=" + encodeURIComponent(choice.runtimeId);
}
function loginStartOptions(fingerprint) {
  if (!fingerprint || typeof fingerprint !== "object") return { method: "POST" };
  return {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(fingerprint),
  };
}
async function startLogin() {
  const session = await preparePreLoginEnvironment({ platform: "douyin" });
  if (!session) return;
  const { browserBackend, proxy, fingerprint } = session;
  $("cookiebox").style.display = "none";
  $("qrbox").style.display = "block";
  $("qrstatus").textContent = "Opening browser window…";
  try {
    const res = await api(loginStartUrl("/api/login/browser/start", proxy, browserBackend), loginStartOptions(fingerprint));
    $("qrstatus").innerHTML = `${ic("i-eye")} <b>Browser window is open</b>, please click \"Log In\" in this window and scan the QR code with the Douyin app.<br>This will refresh automatically when done.`;
    pollLogin(res.task_id);
  } catch (e) { $("qrstatus").textContent = "Failed to start: " + e.message; toast("Failed to start login:" + e.message, "err"); }
}
function loginEnvironmentText(env) {
  if (!env || !env.backend_label) return "";
  let text = env.backend_label;
  if (env.runtime_version && !text.includes(env.runtime_version)) text += " · " + env.runtime_version;
  text += env.has_proxy ? " · Account proxy" : " · Direct local connection";
  if (env.fallback_reason) text += "（" + env.fallback_reason + "）";
  return text;
}
function pollLogin(tid) {
  clearInterval(qrTimer);
  clearTimeout(qrTimer);
  let accountShown = false;
  const tick = async () => {
    try {
      const res = await api("/api/login/browser/poll?task_id=" + tid);
      const envText = loginEnvironmentText(res.environment);
      const pxWarn = res.warning || res.environment?.proxy_warning || "";
      const warnHtml = pxWarn ? `<div style="margin-top:6px;color:var(--warn);font-size:12px">⚠️ ${esc(pxWarn)}</div>` : "";
      if (["opening", "waiting"].includes(res.status) && envText) {
        $("qrstatus").innerHTML = `${ic("i-eye")} Browser is open · <b>${esc(envText)}</b><br>Please complete the login in the visible window.${warnHtml}`;
      }
      if (res.status === "verification") {
        $("qrstatus").innerHTML = `${ic("i-info")} <b>A one-time device security verification is required</b><br>${esc(res.hint || "Scan the verification QR code in the browser. Login will continue automatically after verification.")}${warnHtml}`;
      } else if (res.status === "persisted") {
        $("qrstatus").textContent = "QR scan confirmed, verifying login state and syncing account profile…";
        if (!accountShown) {
          accountShown = true;
          toast("QR scan confirmed, verifying login state", "info");
          refreshAccounts();
        }
      } else if (res.status === "confirmed") {
        clearTimeout(qrTimer);
        if (res.profile_status === "invalid") {
          $("qrstatus").textContent = "Login verification failed, please scan the QR code again";
          toast((PF_NAME[PLATFORM] || "Account") + "Login verification failed, please scan the QR code again", "err");
        } else {
          const suffix = ["error", "deferred"].includes(res.profile_status) ? "(Profiles can be refreshed later)" : "";
          $("qrstatus").textContent = "Login successful ✓ " + (res.nickname || "") + suffix;
          toast("Login successful " + (res.nickname || "") + suffix, res.profile_status === "error" ? "info" : "ok");
          if (pxWarn) setTimeout(() => toast("⚠️ " + pxWarn, "info", 6500), 350);
          setTimeout(() => { $("qrbox").style.display = "none"; }, 650);
        }
        refreshAccounts();
        return;
      } else if (res.status === "expired") {
        clearTimeout(qrTimer); $("qrstatus").textContent = "Login timed out, please try again"; toast("QR code timed out, please try again", "err");
        return;
      } else if (res.status === "error") {
        clearTimeout(qrTimer); $("qrstatus").textContent = "Error: " + (res.error || ""); toast("Login error:" + (res.error || ""), "err");
        return;
      }
      qrTimer = setTimeout(tick, 600);
    } catch (e) { clearTimeout(qrTimer); $("qrstatus").textContent = e.message; }
  };
  tick();
}

// ─── Creator login (for own-account comment mode) ───
async function startCreatorLogin() {
  const session = await preparePreLoginEnvironment({ platform: "douyin" });
  if (!session) return;
  const { browserBackend, proxy, fingerprint } = session;
  $("cookiebox").style.display = "none";
  $("qrbox").style.display = "block";
  $("qrstatus").textContent = "Opening Creator Center window…";
  try {
    const res = await api(loginStartUrl("/api/login/creator/start", proxy, browserBackend), loginStartOptions(fingerprint));
    $("qrstatus").innerHTML = `${ic("i-eye")} <b>Creator Center window is already open</b>, please scan the QR code in this window to log in to your Douyin account.<br>This login session can also be used for public scraping.`;
    pollLogin(res.task_id);
  } catch (e) { $("qrstatus").textContent = "Failed to start: " + e.message; toast("Failed to start creator login:" + e.message, "err"); }
}

// ─── Xiaohongshu QR code login ───
async function startXhsLogin() {
  const session = await preparePreLoginEnvironment({ platform: "xhs" });
  if (!session) return;
  const { browserBackend, proxy, fingerprint } = session;
  $("cookiebox").style.display = "none";
  $("qrbox").style.display = "block";
  $("qrstatus").textContent = "Opening Xiaohongshu window…";
  try {
    const res = await api(loginStartUrl("/api/login/xhs/start", proxy, browserBackend), loginStartOptions(fingerprint));
    if (res.reused) {
      $("qrstatus").innerHTML = `${ic("i-eye")} <b>Xiaohongshu scan window already exists</b>, attempted to bring it to the foreground; please continue directly in that window.`;
      toast("Scan window already exists; switched to foreground", "info");
    } else {
      $("qrstatus").innerHTML = `${ic("i-eye")} <b>Xiaohongshu homepage opened in system Chrome</b>, click \"Log In\" in the window and scan the QR code with the Xiaohongshu app.<br>If a platform security verification appears, automated tasks will pause. Please complete it only in the current window as prompted.<br>After a successful main-site login, it saves and reads the login state and automatically closes the window.<br>To publish, please click 'Creator Login' separately afterwards.`;
    }
    pollLogin(res.task_id);
  } catch (e) { $("qrstatus").textContent = "Failed to start: " + e.message; toast("Xiaohongshu login failed to start:" + e.message, "err"); }
}

// ─── Xiaohongshu creator login (for publishing) ───
async function startXhsCreatorLogin() {
  const session = await preparePreLoginEnvironment({ platform: "xhs" });
  if (!session) return;
  const { browserBackend, proxy, fingerprint } = session;
  $("cookiebox").style.display = "none";
  $("qrbox").style.display = "block";
  $("qrstatus").textContent = "Opening Xiaohongshu Creator Platform window…";
  try {
    const res = await api(loginStartUrl("/api/login/xhs-creator/start", proxy, browserBackend), loginStartOptions(fingerprint));
    if (res.reused) {
      $("qrstatus").innerHTML = `${ic("i-eye")} <b>Xiaohongshu Creator Platform QR code window already exists</b>, attempted to bring it to the foreground; please continue directly in that window.`;
      toast("Creator QR code window already exists and has been brought to the foreground", "info");
    } else {
      $("qrstatus").innerHTML = `${ic("i-eye")} <b>Xiaohongshu Creator Platform window opened</b>, please log in via QR code; this login session is used for publishing.<br>After a successful login, please wait a moment before closing the window.`;
    }
    pollLogin(res.task_id);
  } catch (e) { $("qrstatus").textContent = "Failed to start: " + e.message; toast("Failed to start creator login:" + e.message, "err"); }
}

// ─── Kuaishou QR code login ───
async function startKsLogin() {
  const session = await preparePreLoginEnvironment({ platform: "kuaishou" });
  if (!session) return;
  const { browserBackend, proxy, fingerprint } = session;
  $("cookiebox").style.display = "none";
  $("qrbox").style.display = "block";
  $("qrstatus").textContent = "Opening Kuaishou window…";
  try {
    const res = await api(loginStartUrl("/api/login/kuaishou/start", proxy, browserBackend), loginStartOptions(fingerprint));
    $("qrstatus").innerHTML = `${ic("i-eye")} <b>Kuaishou QR code window opened</b>, a login QR code will pop up automatically; scan it with the Kuaishou app.<br>When done, this will auto-detect and refresh the profile info.`;
    pollLogin(res.task_id);
  } catch (e) { $("qrstatus").textContent = "Failed to start: " + e.message; toast("Failed to start Kuaishou login:" + e.message, "err"); }
}

// ─── Kuaishou creator login (for publishing) ───
async function startKsCreatorLogin() {
  const session = await preparePreLoginEnvironment({ platform: "kuaishou" });
  if (!session) return;
  const { browserBackend, proxy, fingerprint } = session;
  $("cookiebox").style.display = "none";
  $("qrbox").style.display = "block";
  $("qrstatus").textContent = "Opening Kuaishou Creator Platform window…";
  try {
    const res = await api(loginStartUrl("/api/login/kuaishou-creator/start", proxy, browserBackend), loginStartOptions(fingerprint));
    $("qrstatus").innerHTML = `${ic("i-eye")} <b>Kuaishou Creator Platform window opened</b>. Regular Kuaishou QR-code login can now also be used for publishing; use this fallback entry only if the Creator Platform still prompts you to log in.`;
    pollLogin(res.task_id);
  } catch (e) { $("qrstatus").textContent = "Failed to start: " + e.message; toast("Failed to start creator login:" + e.message, "err"); }
}

// ─── Channels QR code login (shared for read/publish, scan with WeChat) ───
async function startChannelsLogin() {
  const session = await preparePreLoginEnvironment({ platform: "shipinhao" });
  if (!session) return;
  const { browserBackend, proxy, fingerprint } = session;
  $("cookiebox").style.display = "none";
  $("qrbox").style.display = "block";
  $("qrstatus").textContent = "Opening Channels Assistant window…";
  try {
    const res = await api(loginStartUrl("/api/login/shipinhao/start", proxy, browserBackend), loginStartOptions(fingerprint));
    $("qrstatus").innerHTML = `${ic("i-eye")} <b>Channels Assistant window opened</b>, scan with WeChat to log in; reading and posting share this login session.<br>After a successful login, please wait a moment before closing the window.`;
    pollLogin(res.task_id);
  } catch (e) { $("qrstatus").textContent = "Failed to start: " + e.message; toast("Failed to start Channels login:" + e.message, "err"); }
}

// ─── TikTok Web login (shared for reads, scraping, and write operations) ───
async function startTikTokLogin() {
  const session = await preparePreLoginEnvironment({ platform: "tiktok" });
  if (!session) return;
  const { browserBackend, proxy, fingerprint } = session;
  $("cookiebox").style.display = "none";
  $("qrbox").style.display = "block";
  $("qrstatus").textContent = "Opening TikTok window…";
  try {
    const res = await api(loginStartUrl("/api/login/tiktok/start", proxy, browserBackend), loginStartOptions(fingerprint));
    $("qrstatus").innerHTML = `${ic("i-eye")} <b>TikTok Web window is open</b>, please complete the login in that window.<br>After successful login, this account's Profile will be used for dynamic page signatures, bulk scraping, following, DMs, and comments.`;
    pollLogin(res.task_id);
  } catch (e) { $("qrstatus").textContent = "Failed to start: " + e.message; toast("Failed to start TikTok login:" + e.message, "err"); }
}

// ─── Bilibili QR code login (shared by read, Creator Center, and write operations) ───
async function startBilibiliLogin() {
  const session = await preparePreLoginEnvironment({ platform: "bilibili" });
  if (!session) return;
  const { browserBackend, proxy, fingerprint } = session;
  $("cookiebox").style.display = "none";
  $("qrbox").style.display = "block";
  $("qrstatus").textContent = "Opening Bilibili window…";
  try {
    const res = await api(loginStartUrl("/api/login/bilibili/start", proxy, browserBackend), loginStartOptions(fingerprint));
    $("qrstatus").innerHTML = `${ic("i-eye")} <b>Bilibili window is already open</b>, scan the QR code with the Bilibili app to finish logging in.<br>After successful login, the Creator Center session will sync automatically and can be used for scraping, danmaku, engagement, and posting.`;
    pollLogin(res.task_id);
  } catch (e) { $("qrstatus").textContent = "Failed to start: " + e.message; toast("Failed to start Bilibili login:" + e.message, "err"); }
}

// ─── Overseas Rednote (Rednote) Login ───
async function startRednoteLogin() {
  const session = await preparePreLoginEnvironment({ platform: "rednote" });
  if (!session) return;
  const { browserBackend, proxy, fingerprint } = session;
  $("cookiebox").style.display = "none";
  $("qrbox").style.display = "block";
  $("qrstatus").textContent = "Opening overseas Xiaohongshu (www.rednote.com) window…";
  try {
    const res = await api(loginStartUrl("/api/login/rednote/start", proxy, browserBackend), loginStartOptions(fingerprint));
    $("qrstatus").innerHTML = `${ic("i-eye")} <b>Overseas Rednote (www.rednote.com) window opened</b>, scan with Rednote / the overseas version of Xiaohongshu or log in via the web.<br>Sessions strictly isolated in <code>.rednote.com</code> domain; never mix in domestic Xiaohongshu cookies.`;
    pollLogin(res.task_id);
  } catch (e) { $("qrstatus").textContent = "Failed to start: " + e.message; toast("Overseas Rednote login failed to start:" + e.message, "err"); }
}

async function startRednoteCreatorLogin() {
  const session = await preparePreLoginEnvironment({ platform: "rednote" });
  if (!session) return;
  const { browserBackend, proxy, fingerprint } = session;
  $("cookiebox").style.display = "none";
  $("qrbox").style.display = "block";
  $("qrstatus").textContent = "Opening overseas Xiaohongshu Creator Service Platform (creator.rednote.com) window…";
  try {
    const res = await api(loginStartUrl("/api/login/rednote-creator/start", proxy, browserBackend), loginStartOptions(fingerprint));
    $("qrstatus").innerHTML = `${ic("i-eye")} <b>Overseas Rednote creator platform (creator.rednote.com) window opened</b>, please complete creator QR-code login, used for publishing image/video notes and managing your content.`;
    pollLogin(res.task_id);
  } catch (e) { $("qrstatus").textContent = "Failed to start: " + e.message; toast("Failed to start creator login:" + e.message, "err"); }
}

// ─── Instagram standalone browser login (Mobile API and Web share the same session) ───
async function startInstagramLogin() {
  const session = await preparePreLoginEnvironment({ platform: "instagram" });
  if (!session) return;
  const { browserBackend, proxy, fingerprint } = session;
  $("cookiebox").style.display = "none";
  $("qrbox").style.display = "block";
  $("qrstatus").textContent = "Opening Instagram window…";
  try {
    const res = await api(loginStartUrl("/api/login/instagram/start", proxy, browserBackend), loginStartOptions(fingerprint));
    $("qrstatus").innerHTML = `${ic("i-eye")} <b>Instagram window opened</b>, please complete login in this window (including two-step verification/TOTP).<br>Will sync automatically after successful login <code>sessionid</code> and tokens; supports scraping, interaction, DMs, and posting.`;
    pollLogin(res.task_id);
  } catch (e) { $("qrstatus").textContent = "Failed to start: " + e.message; toast("Failed to launch Instagram login:" + e.message, "err"); }
}

// ─── Twitter (X) standalone browser login (Web and Syndication/REST share the same session) ───
async function startTwitterLogin() {
  const session = await preparePreLoginEnvironment({ platform: "twitter" });
  if (!session) return;
  const { browserBackend, proxy, fingerprint } = session;
  $("cookiebox").style.display = "none";
  $("qrbox").style.display = "block";
  $("qrstatus").textContent = "Opening X (Twitter) login window…";
  try {
    const res = await api(loginStartUrl("/api/login/twitter/start", proxy, browserBackend), loginStartOptions(fingerprint));
    $("qrstatus").innerHTML = `${ic("i-eye")} <b>X (Twitter) window opened</b>, please complete account login in this window (including two-step verification/TOTP).<br>Will sync automatically after successful login <code>auth_token</code> and <code>ct0</code>, supports scraping, engagement, DMs, and tweeting.`;
    pollLogin(res.task_id);
  } catch (e) { $("qrstatus").textContent = "Failed to start: " + e.message; toast("Failed to start Twitter login:" + e.message, "err"); }
}

// ─── Facebook standalone browser login (includes personal accounts and Page Profile+ sessions) ───
async function startFacebookLogin() {
  const session = await preparePreLoginEnvironment({ platform: "facebook" });
  if (!session) return;
  const { browserBackend, proxy, fingerprint } = session;
  $("cookiebox").style.display = "none";
  $("qrbox").style.display = "block";
  $("qrstatus").textContent = "Opening Facebook login window…";
  try {
    const res = await api(loginStartUrl("/api/login/facebook/start", proxy, browserBackend), loginStartOptions(fingerprint));
    $("qrstatus").innerHTML = `${ic("i-eye")} <b>Facebook window opened</b>, please complete account login and security verification/2FA in this window.<br>Will sync automatically after successful login <code>c_user</code> and <code>xs</code>, supports scraping, Page/Group posting, multi-reaction engagement, and Messenger DMs.`;
    pollLogin(res.task_id);
  } catch (e) { $("qrstatus").textContent = "Failed to start: " + e.message; toast("Failed to launch Facebook login:" + e.message, "err"); }
}

// ─── YouTube standalone browser login (includes Google account & brand channel sessions) ───
async function startYouTubeLogin() {
  const session = await preparePreLoginEnvironment({ platform: "youtube" });
  if (!session) return;
  const { browserBackend, proxy, fingerprint } = session;
  $("cookiebox").style.display = "none";
  $("qrbox").style.display = "block";
  $("qrstatus").textContent = "Opening YouTube / Google login window…";
  try {
    const res = await api(loginStartUrl("/api/login/youtube/start", proxy, browserBackend), loginStartOptions(fingerprint));
    $("qrstatus").innerHTML = `${ic("i-eye")} <b>YouTube window opened</b>, complete Google account sign-in and 2-step verification/passkey in that window.<br>Will sync automatically after successful login <code>SAPISID</code> / <code>SID</code> sessions, supporting channel scraping, video download, Studio upload & publishing, multi-channel switching, and interactive account warming.`;
    pollLogin(res.task_id);
  } catch (e) { $("qrstatus").textContent = "Failed to start: " + e.message; toast("Failed to start YouTube login:" + e.message, "err"); }
}

// ─── Cookie login ───
function toggleCookie() {
  $("qrbox").style.display = "none";
  clearInterval(qrTimer);
  const b = $("cookiebox");
  b.style.display = b.style.display === "none" ? "block" : "none";
}
async function saveCookie() {
  const cookie = $("ck-val").value.trim();
  if (!cookie) { toast("Please paste the Cookie first", "err"); return; }
  try {
    const res = await api("/api/login/cookie", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ cookie, nickname: $("ck-nick").value.trim(), platform: PLATFORM }),
    });
    $("ck-val").value = ""; $("cookiebox").style.display = "none";
    if (res && res.warning) toast(`Account saved (${res.nickname || ""}), but status is abnormal: ${res.warning}`, "err");
    else toast((PLATFORM === "twitter" || PLATFORM === "facebook" || PLATFORM === "youtube") && res && res.nickname ? `Cookie imported: ${res.nickname}` : "Cookie saved", "ok");
    if (res && res.proxy_warning) setTimeout(() => toast("⚠️ " + res.proxy_warning, "info", 6500), 300);
    refreshAccounts();
  } catch (e) { toast("Save failed:" + e.message, "err"); }
}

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

// 06-risk-center.js — Risk control center dashboard, scenario presets and per-rule switches, manual verification release, and audit logs.
// ═══════════ Risk Control Center ═══════════
let RISK_ACCOUNTS = [];
let RISK_CONFIG = null;
let RISK_DIRTY = false;

function riskDate(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}
function riskTime(value) {
  const date = riskDate(value);
  return date ? date.toLocaleString() : "—";
}
function autoRunHint(value) {
  const date = riskDate(value);
  if (!date) return "";
  const label = date.getTime() > Date.now() ? `Earliest next ${riskTime(value)}` : "Expired, waiting for scheduling";
  return `<div class="mut" title="Earliest time auto tasks can be scheduled; account risk controls, concurrency, and queue conditions still apply">${esc(label)}</div>`;
}
function riskDuration(seconds) {
  let left = Math.max(0, Math.ceil(Number(seconds) || 0));
  if (!left) return "Expired";
  const days = Math.floor(left / 86400); left %= 86400;
  const hours = Math.floor(left / 3600); left %= 3600;
  const minutes = Math.floor(left / 60), remainder = left % 60;
  return [days ? `${days}days` : "", hours ? `${hours}hours` : "", minutes ? `${minutes}minutes` : "",
    !days && !hours && remainder ? `${remainder}sec` : ""].filter(Boolean).join("");
}
function riskRemaining(value) {
  const date = riskDate(value);
  return date ? riskDuration((date.getTime() - Date.now()) / 1000) : "—";
}
function riskPlatformLabel(platform) { return PF_NAME[platform] || platform || "—"; }
const RISK_KIND_LABELS = {
  read_light: "Light read", read_heavy: "Re-read", download: "Download", publish: "Publish",
  comment: "Comment", social: "Follow actions", dm: "DM", login: "Log in",
};
const RISK_OUTCOME_LABELS = {
  success: "Success", risk: "Platform Risk Control", auth: "Login expired", network: "Network error",
  business: "Business exception", manual: "Manual operation",
};
const RISK_MODULE_LABELS = {
  cooldown: "Exception cooldown recovery",
  write_limits: "Write operation rate limiting",
  pacing: "Read/write debounce rest",
  quiet_hours: "Night sleep",
  network_guard: "Same-exit ban isolation",
  jitter: "Random stagger",
  native_write_gate: "Write environment gate",
};

const RISK_PRESETS = {
  off: {
    label: "Disable risk control",
    risk_control: {
      enabled: false,
      cooldown_enabled: false,
      write_limits_enabled: false,
      pacing_enabled: false,
      network_guard_enabled: false,
      jitter_enabled: false,
    },
    schedule: {
      quiet_hours_enabled: false,
      quiet_hours_include_reads: false,
      native_write_gate_enabled: false,
    },
  },
  light: {
    label: "Light protection",
    risk_control: {
      enabled: true,
      mode: "custom",
      cooldown_enabled: true,
      write_limits_enabled: false,
      pacing_enabled: true,
      network_guard_enabled: false,
      jitter_enabled: true,
      cooldown_steps_seconds: [900, 3600, 10800, 43200],
      recovery_probe_gap_seconds: 600,
      recovery_successes: 2,
      read_light_gap_seconds: 5,
      read_heavy_gap_seconds: 15,
      operation_gap_min_seconds: 3,
      operation_gap_max_seconds: 8,
      session_operation_limit: 0,
      session_rest_min_seconds: 120,
      session_rest_max_seconds: 300,
      network_retry_jitter_seconds: 15,
    },
    schedule: {
      quiet_hours_enabled: false,
      quiet_hours_include_reads: false,
      quiet_hours_wake_jitter_minutes: 0,
      scan_jitter: 0.1,
      comment_jitter: 0.2,
      xhs_dm_poll_jitter: 0.15,
      initial_scan_spread_seconds: 20,
      native_write_gate_enabled: false,
    },
  },
  balanced: {
    label: "Safe protection",
    risk_control: {
      enabled: true,
      mode: "custom",
      cooldown_enabled: true,
      write_limits_enabled: true,
      pacing_enabled: true,
      network_guard_enabled: true,
      jitter_enabled: true,
      cooldown_steps_seconds: [1800, 7200, 21600, 86400],
      recovery_probe_gap_seconds: 600,
      recovery_successes: 3,
      read_light_gap_seconds: 15,
      read_heavy_gap_seconds: 45,
      operation_gap_min_seconds: 6,
      operation_gap_max_seconds: 18,
      session_operation_limit: 15,
      session_rest_min_seconds: 120,
      session_rest_max_seconds: 300,
      network_group_concurrency: 1,
      network_group_risk_accounts: 2,
      network_group_risk_window_seconds: 900,
      network_group_cooldown_seconds: 7200,
      shared_write_gap_seconds: 180,
      comment_min_gap_seconds: 300, comment_hourly_cap: 6, comment_daily_cap: 20,
      social_min_gap_seconds: 480, social_hourly_cap: 4, social_daily_cap: 15,
      dm_min_gap_seconds: 480, dm_hourly_cap: 4, dm_daily_cap: 15,
      publish_min_gap_seconds: 3600, publish_hourly_cap: 2, publish_daily_cap: 5,
      combined_action_hourly_cap: 6, combined_action_daily_cap: 20,
      network_retry_jitter_seconds: 30,
    },
    schedule: {
      quiet_hours_enabled: true,
      quiet_hours_include_reads: true,
      active_hours_start: 8,
      active_hours_end: 24,
      quiet_hours_wake_jitter_minutes: 30,
      scan_jitter: 0.15,
      comment_jitter: 0.3,
      xhs_dm_poll_jitter: 0.25,
      initial_scan_spread_seconds: 45,
      native_write_gate_enabled: false,
    },
  },
  strict: {
    label: "Strictly conservative",
    risk_control: {
      enabled: true,
      mode: "custom",
      cooldown_enabled: true,
      write_limits_enabled: true,
      pacing_enabled: true,
      network_guard_enabled: true,
      jitter_enabled: true,
      cooldown_steps_seconds: [1800, 7200, 21600, 86400],
      recovery_probe_gap_seconds: 600,
      recovery_successes: 3,
      read_light_gap_seconds: 20,
      read_heavy_gap_seconds: 60,
      operation_gap_min_seconds: 8,
      operation_gap_max_seconds: 25,
      session_operation_limit: 12,
      session_rest_min_seconds: 180,
      session_rest_max_seconds: 480,
      network_group_concurrency: 1,
      network_group_risk_accounts: 2,
      network_group_risk_window_seconds: 900,
      network_group_cooldown_seconds: 7200,
      shared_write_gap_seconds: 300,
      comment_min_gap_seconds: 600, comment_hourly_cap: 3, comment_daily_cap: 10,
      social_min_gap_seconds: 900, social_hourly_cap: 2, social_daily_cap: 8,
      dm_min_gap_seconds: 900, dm_hourly_cap: 2, dm_daily_cap: 8,
      publish_min_gap_seconds: 7200, publish_hourly_cap: 1, publish_daily_cap: 3,
      combined_action_hourly_cap: 3, combined_action_daily_cap: 10,
      network_retry_jitter_seconds: 30,
    },
    schedule: {
      quiet_hours_enabled: true,
      quiet_hours_include_reads: true,
      active_hours_start: 8,
      active_hours_end: 24,
      quiet_hours_wake_jitter_minutes: 35,
      scan_jitter: 0.15,
      comment_jitter: 0.4,
      xhs_dm_poll_jitter: 0.35,
      initial_scan_spread_seconds: 60,
      native_write_gate_enabled: true,
      native_write_require_system_chrome: true,
      native_write_require_verified_proxy: true,
      native_write_proxy_max_age_seconds: 86400,
    },
  },
};

function openRiskRulesSection() {
  if (typeof switchTab === "function") switchTab("risk-control", true);
  globalThis.CreatorHubWorkbench?.showSection?.("risk-control", "rules");
}

function setRiskConfigMsg(text, state = "") {
  const el = $("risk-config-msg");
  if (!el) return;
  el.textContent = text || "";
  if (state) el.dataset.state = state;
  else el.removeAttribute("data-state");
}

async function refreshRiskCenter(force = false, announce = force) {
  const isCurrent = beginViewRequest("risk-center");
  try {
    const shouldFillConfig = (!RISK_CONFIG || (force && !RISK_DIRTY));
    const configPromise = shouldFillConfig ? api("/api/risk-control/config") : Promise.resolve(RISK_CONFIG);
    const platformQuery = GLOBAL_MODE ? "" : ("?platform=" + encodeURIComponent(PLATFORM));
    const [summary, accounts, config] = await Promise.all([
      api("/api/risk-control/summary" + platformQuery),
      api("/api/risk-control/accounts" + platformQuery),
      configPromise,
    ]);
    if (!isCurrent()) return;
    RISK_ACCOUNTS = accounts;
    RISK_CONFIG = config;
    renderRiskSummary(summary);
    renderRiskAccounts();
    if (shouldFillConfig) fillRiskConfig(config);
    if (announce) toast("Risk-control status refreshed", "ok");
  } catch (e) {
    if (isCurrent() && (force || CURRENT_TAB === "risk-control")) toast("Failed to load Risk Control Center: " + e.message, "err");
  }
}

function renderRiskSummary(summary) {
  const counts = summary.counts || {};
  $("risk-stat-normal").textContent = counts.normal || 0;
  $("risk-stat-cooldown").textContent = (counts.cooldown || 0) + (counts.network_circuit || 0) + (counts.write_paused || 0) + (counts.network_backoff || 0);
  $("risk-stat-recovering").textContent = counts.recovering || 0;
  $("risk-stat-invalid").textContent = (counts.auth_invalid || 0) + (counts.proxy_error || 0) + (counts.verification_required || 0);
  $("risk-stat-blocked").textContent = summary.blocked_tasks || 0;
  $("risk-stat-today").textContent = summary.risk_events_today || 0;
  if ($("tb-risk")) $("tb-risk").textContent = summary.abnormal || 0;

  const banner = $("risk-status-policy-banner");
  if (banner) {
    const modules = Array.isArray(summary.active_modules) ? summary.active_modules : [];
    const enabled = Boolean(summary.policy_enabled);
    const active = (enabled && modules.length > 0) || Boolean(summary.native_write_gate_enabled);
    banner.dataset.state = active ? "on" : "off";
    const titleEl = $("risk-status-policy-title");
    const descEl = $("risk-status-policy-desc");
    if (!active) {
      if (titleEl) titleEl.textContent = "No risk-control rules are currently enabled";
      if (descEl) descEl.textContent = "All scraping, publishing, commenting, and engagement tasks will run directly, with no extra interception or cooldown.";
    } else {
      const names = modules.map(key => RISK_MODULE_LABELS[key] || key);
      if (titleEl) titleEl.textContent = `Risk-control protection active (${names.length}  items)`;
      if (descEl) descEl.textContent = "Applied:" + names.join(" · ");
    }
  }
}

function riskAccountWait(account, now = Date.now()) {
  if (account.manual_review_required || account.status === "verification_required") {
    return { label: "Awaiting manual verification", until: null, waiting: true, manual: true,
      title: "Handle the platform verification in the account browser; once confirmed complete, enter a reason and manually lift the suspension" };
  }
  const deadlines = [
    [account.cooldown_until, "Risk cooldown"], [account.next_probe_at, "Next probe"],
    [account.retry_not_before, "Network backoff"], [account.session_rest_until, "Rest after consecutive operations"],
    [account.operation_not_before, "Action interval"],
  ].map(([until, label]) => ({ until, label, time: riskDate(until)?.getTime() || 0 }))
    .filter(item => item.time > now).sort((a, b) => b.time - a.time);
  const hold = deadlines[0];
  return hold ? { ...hold, waiting: true, manual: false,
    title: `${hold.label}, earliest ${riskTime(hold.until)} Detect again` }
    : { label: account.status === "recovering" ? "Probe time reached" : "No waiting required",
      until: null, waiting: false, manual: false, title: "Run a lightweight account probe constrained by risk-control gates" };
}

function renderRiskAccounts() {
  const tbody = $("risk-account-table");
  if (!tbody) return;
  const query = ($("risk-account-search")?.value || "").trim().toLowerCase();
  const status = $("risk-status-filter")?.value || "";
  const rows = RISK_ACCOUNTS.filter(account => {
    if (status && account.status !== status) return false;
    if (!query) return true;
    return [account.nickname, account.reason, account.proxy, account.status_label]
      .some(value => String(value || "").toLowerCase().includes(query));
  });
  if ($("risk-filter-count")) $("risk-filter-count").textContent = `Show ${rows.length} / ${RISK_ACCOUNTS.length}`;
  tbody.innerHTML = rows.map(account => {
    const progress = account.risk_level > 0
      ? Math.min(100, Math.round((account.recovery_successes || 0) * 100 / Math.max(1, account.recovery_target || 1)))
      : 100;
    const wait = riskAccountWait(account);
    const timing = wait.until
      ? `<b>${esc(wait.label)} · ${esc(riskRemaining(wait.until))}</b><small>Earliest ${esc(riskTime(wait.until))}</small>`
      : `<span class="mut">${esc(wait.label)}</span>${wait.manual ? "<small>Manual release after browser handling</small>" : ""}`;
    const queue = account.queued_tasks || { total: 0 };
    const reason = account.reason || "No risk signals detected";
    const actualAccountId = account.platform_account_id
      ? `${account.platform_account_id_label || "Account ID"} ${account.platform_account_id}`
      : "Platform account ID not obtained yet";
    return `<tr>
      <td><div class="risk-account"><b>${esc(account.nickname || "Unnamed account")}</b><small title="${esc(actualAccountId)}">${esc(riskPlatformLabel(account.platform))} · ${esc(actualAccountId)}</small></div></td>
      <td><div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap"><span class="risk-status ${esc(account.status_tone)}">${esc(account.status_label)}</span><span class="pill bare num">L${Number(account.risk_level) || 0}</span></div></td>
      <td><div class="risk-reason"><span title="${esc(reason)}">${esc(reason)}</span><small>${account.last_risk_at ? "Triggered at " + esc(riskTime(account.last_risk_at)) : "No risk records yet"}</small></div></td>
      <td><div class="risk-account">${timing}<div class="risk-progress" style="margin-top:4px"><div class="risk-progress-track"><i style="width:${progress}%"></i></div><span>${account.risk_level > 0 ? `${account.recovery_successes}/${account.recovery_target}` : "Done"}</span></div></div></td>
      <td><b class="num">${account.blocked_tasks || 0} / ${queue.total || 0}</b><div class="mut" style="font-size:11px" title="${esc(account.latest_block_reason || "")}">Blocked / Pending ${account.task_next_allowed_at ? ` · ${esc(riskRemaining(account.task_next_allowed_at))}` : ""}</div></td>
      <td><div class="risk-account"><span>${account.proxy ? `<code>${esc(account.proxy)}</code>` : '<span style="color:var(--warn)">⚠️ Local direct connection</span>'}</span><small>${esc(account.proxy_status || "unknown")} · ${esc(account.network_key || "—")}</small>${account.proxy_warning ? `<small style="color:var(--warn)" title="${esc(account.proxy_warning)}">⚠️ ${esc(account.proxy_warning)}</small>` : ""}</div></td>
      <td class="acttd">
        <button class="ghost sm" onclick="probeRiskAccount(${account.account_id})" ${wait.waiting ? "disabled" : ""} title="${esc(wait.title)}">${wait.manual ? "Pending verification" : wait.waiting ? "Waiting to probe" : "Probe"}</button>
        <button class="ghost sm" onclick="showRiskEvents(${account.account_id})">Records</button>
        <button class="ghost sm" onclick="openAccountBrowser(${account.account_id})">Browser</button>
        ${account.status !== "normal" ? `<button class="ghost sm danger" onclick="clearRiskAccount(${account.account_id})">Release</button>` : ""}
      </td>
    </tr>`;
  }).join("") || empty(7, "No matching account statuses", "i-shield", "Adjust filters or add a platform account first");
}

function _riskValNum(id, fallback = 0) {
  const v = Number($(id)?.value);
  return Number.isFinite(v) ? v : fallback;
}
function _riskFmtHour(hour) {
  const h = Number(hour) || 0;
  if (h <= 24) return `${String(h).padStart(2, "0")}:00`;
  return `next day ${String(h - 24).padStart(2, "0")}:00`;
}

function detectRiskPreset() {
  const enabled = !!$("risk-enabled")?.checked;
  const nativeGate = !!$("risk-native-gate-enabled")?.checked;
  if (!enabled && !nativeGate) return "off";
  if (!enabled) return "";
  const flags = {
    cooldown: !!$("risk-cooldown-enabled")?.checked,
    write_limits: !!$("risk-write-limits-enabled")?.checked,
    pacing: !!$("risk-pacing-enabled")?.checked,
    quiet_hours: !!$("risk-quiet-enabled")?.checked,
    network_guard: !!$("risk-network-guard-enabled")?.checked,
    jitter: !!$("risk-jitter-enabled")?.checked,
    native_gate: nativeGate,
  };
  if (flags.cooldown && !flags.write_limits && flags.pacing && !flags.quiet_hours && !flags.network_guard && flags.jitter && !flags.native_gate
      && _riskValNum("risk-read-light") === 5 && _riskValNum("risk-session-limit") === 0) {
    return "light";
  }
  if (flags.cooldown && flags.write_limits && flags.pacing && flags.quiet_hours && flags.network_guard && flags.jitter && !flags.native_gate
      && _riskValNum("risk-comment-gap") === 5 && _riskValNum("risk-publish-gap") === 60) {
    return "balanced";
  }
  if (flags.cooldown && flags.write_limits && flags.pacing && flags.quiet_hours && flags.network_guard && flags.jitter && flags.native_gate
      && _riskValNum("risk-comment-gap") === 10 && _riskValNum("risk-publish-gap") === 120) {
    return "strict";
  }
  return "";
}

function syncRiskConfigUI() {
  const enabled = !!$("risk-enabled")?.checked;
  const modulesGrid = $("risk-modules-grid");
  if (modulesGrid) modulesGrid.classList.toggle("is-master-off", !enabled);
  const offHint = $("risk-master-off-hint");
  if (offHint) offHint.hidden = enabled;

  const nativeOn = !!$("risk-native-gate-enabled")?.checked;
  const nativeSub = $("risk-native-gate-sub");
  if (nativeSub) nativeSub.classList.toggle("is-disabled", !nativeOn);

  const moduleChecks = [
    ["cooldown", "risk-cooldown-enabled"],
    ["write_limits", "risk-write-limits-enabled"],
    ["pacing", "risk-pacing-enabled"],
    ["quiet_hours", "risk-quiet-enabled"],
    ["network_guard", "risk-network-guard-enabled"],
    ["jitter", "risk-jitter-enabled"],
  ];

  const activeNames = [];
  moduleChecks.forEach(([key, id]) => {
    const checked = !!$(id)?.checked;
    const effective = enabled && checked;
    const card = document.querySelector(`.risk-module[data-risk-module="${key}"]`);
    if (card) card.classList.toggle("is-active", effective);
    const badge = $(`risk-badge-${key}`);
    if (badge) {
      badge.textContent = effective ? "Active" : (checked && !enabled ? "Master switch is off" : "Off");
    }
    if (effective) activeNames.push(key);
  });

  // Simplified parameter preview for each module
  const stepsStr = ($("risk-cooldown-steps")?.value || "").split(/[,，\s]+/).filter(Boolean).join("/");
  if ($("risk-summary-cooldown")) {
    $("risk-summary-cooldown").textContent =
      `Tier ${stepsStr || "—"} min · probe interval ${_riskValNum("risk-probe-gap")} min · success ${_riskValNum("risk-recovery-count")} times then recover`;
  }
  if ($("risk-summary-write_limits")) {
    const cGap = _riskValNum("risk-comment-gap"), cH = _riskValNum("risk-comment-hourly"), cD = _riskValNum("risk-comment-daily");
    const pGap = _riskValNum("risk-publish-gap"), pD = _riskValNum("risk-publish-daily");
    const sh = _riskValNum("risk-shared-write");
    const parts = [];
    if (sh > 0) parts.push(`Shared write interval ${sh}min`);
    parts.push(`Comment ${cGap ? cGap + "min" : "Unlimited"}/${cH ? cH + "times/hour" : "Unlimited"}/${cD ? cD + "times/day" : "Unlimited"}`);
    parts.push(`Publish ${pGap ? pGap + "min" : "Unlimited"}/${pD ? pD + "times/day" : "Unlimited"}`);
    $("risk-summary-write_limits").textContent = parts.join(" · ");
  }
  if ($("risk-summary-pacing")) {
    const rl = _riskValNum("risk-read-light"), rh = _riskValNum("risk-read-heavy");
    const omin = _riskValNum("risk-operation-min"), omax = _riskValNum("risk-operation-max");
    const slim = _riskValNum("risk-session-limit"), rmin = _riskValNum("risk-rest-min"), rmax = _riskValNum("risk-rest-max");
    $("risk-summary-pacing").textContent =
      `Light/Heavy read ${rl}/${rh}sec · cross-feature ${omin}–${omax}sec · ${slim > 0 ? `Consecutive ${slim}times then rest ${rmin}–${rmax}sec` : "Disable consecutive rest"}`;
  }
  if ($("risk-summary-quiet_hours")) {
    const st = _riskFmtHour(_riskValNum("risk-active-start", 8));
    const ed = _riskFmtHour(_riskValNum("risk-active-end", 24));
    const inc = !!$("risk-quiet-include-reads")?.checked;
    const jit = _riskValNum("risk-quiet-jitter");
    $("risk-summary-quiet_hours").textContent =
      `Active ${st}–${ed} · ${inc ? "Includes background monitoring and collection" : "Restrict automatic write operations only"}${jit > 0 ? ` · ±${jit}Staggered distribution` : ""}`;
  }
  if ($("risk-summary-network_guard")) {
    const conc = _riskValNum("risk-network-concurrency", 1);
    const accs = _riskValNum("risk-network-accounts");
    const win = _riskValNum("risk-network-window");
    const cd = _riskValNum("risk-network-cooldown");
    $("risk-summary-network_guard").textContent =
      `Same-exit concurrency ${conc} · ${accs >= 2 ? `${win}within $ min{accs}Account hit circuit breaker ${cd}min` : "Disable multi-account circuit breaker"}`;
  }
  if ($("risk-summary-jitter")) {
    const sj = _riskValNum("risk-scan-jitter"), cj = _riskValNum("risk-comment-jitter");
    const dj = _riskValNum("risk-dm-poll-jitter"), sp = _riskValNum("risk-initial-spread");
    const rj = _riskValNum("risk-retry-jitter");
    $("risk-summary-jitter").textContent =
      `Scan +${sj}% · Comments +${cj}% · DMs +${dj}% · First Run ${sp}sec · retry ${rj}sec`;
  }

  // Scenario plan highlight
  const activePreset = detectRiskPreset();
  document.querySelectorAll(".risk-preset[data-risk-preset]").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.riskPreset === activePreset);
  });

  // Top status Hero
  const hero = $("risk-rules-hero");
  const titleEl = $("risk-hero-title");
  const pillEl = $("risk-hero-pill");
  const descEl = $("risk-hero-desc");
  const chipsEl = $("risk-hero-chips");
  if (!hero) return;

  if (!enabled && !nativeOn) {
    hero.dataset.state = "off";
    titleEl.textContent = "All risk-control rules are currently off";
    pillEl.textContent = "No interception by default";
    descEl.textContent = "All scraping, publishing, commenting, and engagement tasks will run directly as scheduled, with no extra interception, cooldown, or random delays. For protection, apply a preset below with one click or select individual rules.";
    if (chipsEl) { chipsEl.hidden = true; chipsEl.innerHTML = ""; }
  } else if (!enabled && nativeOn) {
    hero.dataset.state = "empty";
    titleEl.textContent = "Unified risk control is off (only the native write environment gate is on)";
    pillEl.textContent = "1 environment gate";
    descEl.textContent = "Unified rate limiting, cooldown, and sleep are all off; only the native write environment gate in advanced maintenance is active, and can be disabled under \"Advanced & Maintenance Parameters\" below.";
    if (chipsEl) {
      chipsEl.hidden = false;
      chipsEl.innerHTML = `<span class="risk-active-chip env">native environment write gate</span>`;
    }
  } else if (enabled && activeNames.length === 0 && !nativeOn) {
    hero.dataset.state = "empty";
    titleEl.textContent = "Master switch is on, but no sub-rules are enabled yet";
    pillEl.textContent = "0 in effect";
    descEl.textContent = "No additional blocking or delay is applied to tasks yet. Click a quick preset below, or select the required rule toggles and save.";
    if (chipsEl) { chipsEl.hidden = true; chipsEl.innerHTML = ""; }
  } else {
    hero.dataset.state = "on";
    const totalActive = activeNames.length + (nativeOn ? 1 : 0);
    const presetLabel = activePreset && RISK_PRESETS[activePreset] ? RISK_PRESETS[activePreset].label : "Custom combination";
    titleEl.textContent = `Unified risk control is on · ${presetLabel}`;
    pillEl.textContent = `Enabled ${totalActive} rules`;
    descEl.textContent = "Only rules marked “Active” below participate in background scheduling; all parameters are WYSIWYG and take effect immediately after saving.";
    if (chipsEl) {
      chipsEl.hidden = false;
      const chipHtml = activeNames.map(key => `<span class="risk-active-chip">${esc(RISK_MODULE_LABELS[key] || key)}</span>`);
      if (nativeOn) chipHtml.push(`<span class="risk-active-chip env">Write environment gate</span>`);
      chipsEl.innerHTML = chipHtml.join("");
    }
  }
}

function onRiskMasterToggle() {
  RISK_DIRTY = true;
  syncRiskConfigUI();
  setRiskConfigMsg("Unsaved changes · Click \"Save & Apply Now\" to apply", "dirty");
}

function onRiskModuleToggle(moduleKey) {
  const idMap = {
    cooldown: "risk-cooldown-enabled",
    write_limits: "risk-write-limits-enabled",
    pacing: "risk-pacing-enabled",
    quiet_hours: "risk-quiet-enabled",
    network_guard: "risk-network-guard-enabled",
    jitter: "risk-jitter-enabled",
  };
  const checked = !!$(idMap[moduleKey])?.checked;
  if (checked && $("risk-enabled") && !$("risk-enabled").checked) {
    $("risk-enabled").checked = true;
  }
  // When enabling random stagger alone for the first time, if all parameters are 0, auto-fill gentle default stagger values to avoid the toggle having no effect
  if (checked && moduleKey === "jitter") {
    const allZero = ["risk-scan-jitter", "risk-comment-jitter", "risk-dm-poll-jitter", "risk-initial-spread", "risk-retry-jitter"]
      .every(id => _riskValNum(id) <= 0);
    if (allZero) {
      $("risk-scan-jitter").value = 15;
      $("risk-comment-jitter").value = 30;
      $("risk-dm-poll-jitter").value = 25;
      $("risk-initial-spread").value = 45;
      $("risk-retry-jitter").value = 30;
    }
  }
  if (checked && moduleKey === "quiet_hours") {
    if (_riskValNum("risk-active-end") <= _riskValNum("risk-active-start")) {
      $("risk-active-start").value = 8;
      $("risk-active-end").value = 24;
    }
  }
  RISK_DIRTY = true;
  syncRiskConfigUI();
  setRiskConfigMsg("Unsaved changes · Click \"Save & Apply Now\" to apply", "dirty");
}

function onRiskFieldChange() {
  RISK_DIRTY = true;
  syncRiskConfigUI();
  setRiskConfigMsg("Unsaved changes · Click \"Save & Apply Now\" to apply", "dirty");
}

function applyRiskPreset(presetKey) {
  const preset = RISK_PRESETS[presetKey];
  if (!preset) return;
  const r = preset.risk_control || {};
  const s = preset.schedule || {};
  const setVal = (id, val) => { const el = $(id); if (el && val !== undefined) el.value = val; };
  const setChk = (id, val) => { const el = $(id); if (el && val !== undefined) el.checked = !!val; };

  setChk("risk-enabled", r.enabled);
  setChk("risk-cooldown-enabled", r.cooldown_enabled);
  setChk("risk-write-limits-enabled", r.write_limits_enabled);
  setChk("risk-pacing-enabled", r.pacing_enabled);
  setChk("risk-network-guard-enabled", r.network_guard_enabled);
  setChk("risk-jitter-enabled", r.jitter_enabled);

  if (Array.isArray(r.cooldown_steps_seconds)) setVal("risk-cooldown-steps", r.cooldown_steps_seconds.map(v => v / 60).join(", "));
  if (r.recovery_probe_gap_seconds !== undefined) setVal("risk-probe-gap", r.recovery_probe_gap_seconds / 60);
  setVal("risk-recovery-count", r.recovery_successes);
  setVal("risk-read-light", r.read_light_gap_seconds);
  setVal("risk-read-heavy", r.read_heavy_gap_seconds);
  setVal("risk-operation-min", r.operation_gap_min_seconds);
  setVal("risk-operation-max", r.operation_gap_max_seconds);
  setVal("risk-session-limit", r.session_operation_limit);
  setVal("risk-rest-min", r.session_rest_min_seconds);
  setVal("risk-rest-max", r.session_rest_max_seconds);
  setVal("risk-retry-jitter", r.network_retry_jitter_seconds);
  setVal("risk-network-concurrency", r.network_group_concurrency);
  setVal("risk-network-accounts", r.network_group_risk_accounts);
  if (r.network_group_risk_window_seconds !== undefined) setVal("risk-network-window", r.network_group_risk_window_seconds / 60);
  if (r.network_group_cooldown_seconds !== undefined) setVal("risk-network-cooldown", r.network_group_cooldown_seconds / 60);
  if (r.shared_write_gap_seconds !== undefined) setVal("risk-shared-write", r.shared_write_gap_seconds / 60);
  setVal("risk-combined-hourly", r.combined_action_hourly_cap);
  setVal("risk-combined-daily", r.combined_action_daily_cap);
  ["comment", "social", "dm", "publish"].forEach(key => {
    if (r[`${key}_min_gap_seconds`] !== undefined) setVal(`risk-${key}-gap`, r[`${key}_min_gap_seconds`] / 60);
    setVal(`risk-${key}-hourly`, r[`${key}_hourly_cap`]);
    setVal(`risk-${key}-daily`, r[`${key}_daily_cap`]);
  });

  setChk("risk-quiet-enabled", s.quiet_hours_enabled);
  setChk("risk-quiet-include-reads", s.quiet_hours_include_reads);
  setVal("risk-active-start", s.active_hours_start);
  setVal("risk-active-end", s.active_hours_end);
  setVal("risk-quiet-jitter", s.quiet_hours_wake_jitter_minutes);
  if (s.scan_jitter !== undefined) setVal("risk-scan-jitter", Math.round(s.scan_jitter * 100));
  if (s.comment_jitter !== undefined) setVal("risk-comment-jitter", Math.round(s.comment_jitter * 100));
  if (s.xhs_dm_poll_jitter !== undefined) setVal("risk-dm-poll-jitter", Math.round(s.xhs_dm_poll_jitter * 100));
  setVal("risk-initial-spread", s.initial_scan_spread_seconds);
  setChk("risk-native-gate-enabled", s.native_write_gate_enabled);
  setChk("risk-native-chrome", s.native_write_require_system_chrome);
  setChk("risk-native-proxy", s.native_write_require_verified_proxy);
  if (s.native_write_proxy_max_age_seconds !== undefined) setVal("risk-native-proxy-age", Math.round(s.native_write_proxy_max_age_seconds / 3600));

  RISK_DIRTY = true;
  syncRiskConfigUI();
  setRiskConfigMsg(`Applied "$"{preset.label}」 plan · Click 「Save & Apply Now」 to apply`, "dirty");
}

function resetRiskConfigToOff() {
  applyRiskPreset("off");
}

function fillRiskConfig(config) {
  if (!config) return;
  const r = config.risk_control || {}, s = config.schedule || {};
  const set = (id, value) => { const el = $(id); if (el) { el.value = value ?? ""; if (el._csSync) el._csSync(); } };
  const setChk = (id, value) => { const el = $(id); if (el) el.checked = !!value; };

  setChk("risk-enabled", r.enabled);
  setChk("risk-cooldown-enabled", r.cooldown_enabled);
  setChk("risk-write-limits-enabled", r.write_limits_enabled);
  setChk("risk-pacing-enabled", r.pacing_enabled);
  setChk("risk-network-guard-enabled", r.network_guard_enabled);
  setChk("risk-jitter-enabled", r.jitter_enabled);

  set("risk-retention", r.event_retention_days);
  set("risk-read-light", r.read_light_gap_seconds);
  set("risk-read-heavy", r.read_heavy_gap_seconds);
  set("risk-operation-min", r.operation_gap_min_seconds);
  set("risk-operation-max", r.operation_gap_max_seconds);
  set("risk-session-limit", r.session_operation_limit);
  set("risk-rest-min", r.session_rest_min_seconds);
  set("risk-rest-max", r.session_rest_max_seconds);
  set("risk-retry-jitter", r.network_retry_jitter_seconds);
  set("risk-scan-jitter", Math.round((s.scan_jitter || 0) * 100));
  set("risk-comment-jitter", Math.round((s.comment_jitter || 0) * 100));
  set("risk-dm-poll-jitter", Math.round((s.xhs_dm_poll_jitter || 0) * 100));
  set("risk-initial-spread", s.initial_scan_spread_seconds);
  set("risk-recovery-count", r.recovery_successes);
  set("risk-probe-gap", (r.recovery_probe_gap_seconds || 0) / 60);
  set("risk-cooldown-steps", (r.cooldown_steps_seconds || []).map(v => v / 60).join(", "));
  set("risk-network-concurrency", r.network_group_concurrency);
  set("risk-network-accounts", r.network_group_risk_accounts);
  set("risk-network-window", (r.network_group_risk_window_seconds || 0) / 60);
  set("risk-network-cooldown", (r.network_group_cooldown_seconds || 0) / 60);
  set("risk-account-check", (s.account_check_interval_seconds || 0) / 60);
  set("risk-captcha-wait", (s.douyin_captcha_wait_seconds || 0) / 60);
  setChk("risk-quiet-enabled", s.quiet_hours_enabled);
  setChk("risk-quiet-include-reads", s.quiet_hours_include_reads);
  set("risk-active-start", s.active_hours_start);
  set("risk-active-end", s.active_hours_end);
  set("risk-quiet-jitter", s.quiet_hours_wake_jitter_minutes ?? 0);
  setChk("risk-native-gate-enabled", s.native_write_gate_enabled);
  setChk("risk-native-chrome", s.native_write_require_system_chrome !== false);
  setChk("risk-native-proxy", s.native_write_require_verified_proxy !== false);
  set("risk-native-proxy-age", Math.round((s.native_write_proxy_max_age_seconds ?? 86400) / 3600));
  [["comment", "comment"], ["social", "social"], ["dm", "dm"], ["publish", "publish"]].forEach(([id, key]) => {
    set(`risk-${id}-gap`, (r[`${key}_min_gap_seconds`] || 0) / 60);
    set(`risk-${id}-hourly`, r[`${key}_hourly_cap`]);
    set(`risk-${id}-daily`, r[`${key}_daily_cap`]);
  });
  set("risk-shared-write", (r.shared_write_gap_seconds || 0) / 60);
  set("risk-combined-hourly", r.combined_action_hourly_cap);
  set("risk-combined-daily", r.combined_action_daily_cap);

  const legacyNote = $("risk-legacy-mode-note");
  if (legacyNote) legacyNote.hidden = !(r.enabled && r.mode === "conservative");

  if ($("risk-admin-token-btn")) {
    $("risk-admin-token-btn").style.display = config.admin_token_required ? "" : "none";
    let configured = false;
    try { configured = !!sessionStorage.getItem("creatorhub-risk-admin-token"); } catch (e) {}
    $("risk-admin-token-btn").innerHTML = `${ic("i-shield")}${configured ? "Admin passcode set" : "Set admin passcode"}`;
  }
  RISK_DIRTY = false;
  syncRiskConfigUI();
}

async function setRiskAdminToken() {
  const token = await uiPrompt({
    title: "Set risk-control admin passcode for this session",
    hint: "The passphrase is only stored in the current browser tab session. Leaving it blank clears the saved passphrase.",
    placeholder: "CREATORHUB_ADMIN_TOKEN", secret: true,
  });
  if (token === null) return;
  try {
    if (token.trim()) sessionStorage.setItem("creatorhub-risk-admin-token", token.trim());
    else sessionStorage.removeItem("creatorhub-risk-admin-token");
  } catch (e) {}
  fillRiskConfig(RISK_CONFIG);
  toast(token.trim() ? "Admin passcode saved to current session" : "Admin passcode cleared", "ok");
}

function _revealRiskField(field) {
  if (!field) return;
  for (let d = field.closest("details"); d; d = d.parentElement?.closest("details")) d.open = true;
  field.focus?.();
}

function riskNumber(id, multiplier = 1) {
  const field = $(id), raw = String(field.value ?? "").trim(), value = Number(raw);
  field.removeAttribute("aria-invalid");
  if (!raw || !Number.isFinite(value) || value < Number(field.min || 0)
      || (field.max !== undefined && field.max !== "" && value > Number(field.max))) {
    field.setAttribute("aria-invalid", "true");
    _revealRiskField(field);
    throw new Error((field.labels?.[0]?.textContent || id) + "Invalid input, please check the value range");
  }
  return Math.round(value * multiplier);
}

async function saveRiskConfig() {
  const restore = btnLoading(evtBtn() || $("risk-save-btn"), "Saving");
  INFLIGHT++; _barSync();
  try {
    const stepsField = $("risk-cooldown-steps");
    const steps = stepsField.value.split(/[,，\s]+/).filter(Boolean).map(Number);
    if (!steps.length || steps.length > 8 || steps.some(v => !Number.isFinite(v) || v <= 0)) {
      _revealRiskField(stepsField);
      throw new Error("Tier cooldown durations must be 1–8 positive numbers (minutes)");
    }
    const stepSeconds = steps.map(v => Math.round(v * 60));
    for (let i = 1; i < stepSeconds.length; i++) {
      if (stepSeconds[i] < stepSeconds[i - 1]) {
        _revealRiskField(stepsField);
        throw new Error("Tier cooldown durations must be sorted from shortest to longest (e.g. 30, 120, 360, 1440)");
      }
    }
    const r = {
      enabled: $("risk-enabled").checked,
      mode: "custom",
      cooldown_enabled: $("risk-cooldown-enabled").checked,
      write_limits_enabled: $("risk-write-limits-enabled").checked,
      pacing_enabled: $("risk-pacing-enabled").checked,
      network_guard_enabled: $("risk-network-guard-enabled").checked,
      jitter_enabled: $("risk-jitter-enabled").checked,
      network_group_concurrency: riskNumber("risk-network-concurrency"),
      read_light_gap_seconds: riskNumber("risk-read-light"),
      read_heavy_gap_seconds: riskNumber("risk-read-heavy"),
      operation_gap_min_seconds: riskNumber("risk-operation-min"),
      operation_gap_max_seconds: riskNumber("risk-operation-max"),
      session_operation_limit: riskNumber("risk-session-limit"),
      session_rest_min_seconds: riskNumber("risk-rest-min"),
      session_rest_max_seconds: riskNumber("risk-rest-max"),
      network_retry_jitter_seconds: riskNumber("risk-retry-jitter"),
      shared_write_gap_seconds: riskNumber("risk-shared-write", 60),
      cooldown_steps_seconds: stepSeconds,
      recovery_successes: riskNumber("risk-recovery-count"),
      recovery_probe_gap_seconds: riskNumber("risk-probe-gap", 60),
      event_retention_days: riskNumber("risk-retention"),
      network_group_risk_accounts: riskNumber("risk-network-accounts"),
      network_group_risk_window_seconds: riskNumber("risk-network-window", 60),
      network_group_cooldown_seconds: riskNumber("risk-network-cooldown", 60),
      combined_action_hourly_cap: riskNumber("risk-combined-hourly"),
      combined_action_daily_cap: riskNumber("risk-combined-daily"),
    };
    if (r.operation_gap_max_seconds < r.operation_gap_min_seconds) {
      _revealRiskField($("risk-operation-max"));
      throw new Error("Across features, max interval must not be less than min interval");
    }
    if (r.session_rest_max_seconds < r.session_rest_min_seconds) {
      _revealRiskField($("risk-rest-max"));
      throw new Error("Maximum rest duration must be no less than the minimum");
    }
    ["comment", "social", "dm", "publish"].forEach(key => {
      r[`${key}_min_gap_seconds`] = riskNumber(`risk-${key}-gap`, 60);
      r[`${key}_hourly_cap`] = riskNumber(`risk-${key}-hourly`);
      r[`${key}_daily_cap`] = riskNumber(`risk-${key}-daily`);
    });
    const schedule = {
      quiet_hours_enabled: $("risk-quiet-enabled").checked,
      quiet_hours_include_reads: $("risk-quiet-include-reads").checked,
      quiet_hours_wake_jitter_minutes: riskNumber("risk-quiet-jitter"),
      active_hours_start: riskNumber("risk-active-start"),
      active_hours_end: riskNumber("risk-active-end"),
      account_check_interval_seconds: riskNumber("risk-account-check", 60),
      douyin_captcha_wait_seconds: riskNumber("risk-captcha-wait", 60),
      scan_jitter: riskNumber("risk-scan-jitter") / 100,
      comment_jitter: riskNumber("risk-comment-jitter") / 100,
      xhs_dm_poll_jitter: riskNumber("risk-dm-poll-jitter") / 100,
      initial_scan_spread_seconds: riskNumber("risk-initial-spread"),
      native_write_gate_enabled: $("risk-native-gate-enabled").checked,
      native_write_require_system_chrome: $("risk-native-chrome").checked,
      native_write_require_verified_proxy: $("risk-native-proxy").checked,
      native_write_proxy_max_age_seconds: riskNumber("risk-native-proxy-age", 3600),
    };
    if (schedule.active_hours_end <= schedule.active_hours_start) {
      _revealRiskField($("risk-active-end"));
      throw new Error("Active end hour must be later than start hour");
    }
    setRiskConfigMsg("Saving…");
    RISK_CONFIG = await api("/api/risk-control/config", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ risk_control: r, schedule }),
    });
    const woken = Number(RISK_CONFIG.woken_tasks || 0);
    fillRiskConfig(RISK_CONFIG);
    setRiskConfigMsg(woken ? `Saved and applied ($ allowed{woken} waiting tasks)` : "Saved and applied", "ok");
    toast(woken ? `Risk-control rule saved and in effect; $ auto-released{woken} waiting tasks` : "Risk-control rule saved and effective immediately", "ok");
    globalThis.CreatorHubEngineSettings?.load?.();
    await refreshRiskCenter();
  } catch (e) {
    setRiskConfigMsg(e.message, "err");
    toast("Save failed:" + e.message, "err");
  }
  finally { INFLIGHT--; restore(); _barSync(); }
}

async function probeRiskAccount(accountId) {
  const button = evtBtn();
  await withBusy(button, "Probing", async () => {
    try {
      const response = await api(`/api/risk-control/accounts/${accountId}/probe`, { method: "POST" });
      const result = response.result || {};
      if (result.skipped) toast("No probe released yet:" + (result.reason || "Still in cooldown"), "info", 7000);
      else toast(`Light probe succeeded, recovery progress updated ${response.woken_tasks ? `, awakened ${response.woken_tasks} tasks` : ""}`, "ok");
    } catch (e) { toast("Probe failed:" + e.message, "err", 7000); }
    await refreshRiskCenter();
  });
}

async function clearRiskAccount(accountId) {
  const nickname = RISK_ACCOUNTS.find(account => account.account_id === accountId)?.nickname
    || ACCOUNTS.find(account => account.id === accountId)?.nickname
    || `Account ${accountId}`;
  const reason = await uiPrompt({
    title: "Enter the reason for lifting",
    hint: `Please explain what has been done to "${nickname}" manual check completed. This content will be recorded in the audit log.`,
    placeholder: "e.g. Captcha completed and proxy exit confirmed working", multiline: true, rows: 4,
  });
  if (reason === null) return;
  if (reason.trim().length < 3) { toast("Please enter an unbind reason of at least 3 characters", "err"); return; }
  if (!await uiConfirm({ title: "Release account risk-control status", message: `Please confirm manual review of "${nickname}」's login state, verification codes, and network exit. After unbinding, pending tasks may continue running.`, okText: "Confirm unblock", danger: true })) return;
  try {
    const result = await api(`/api/risk-control/accounts/${accountId}/clear`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ confirmed: true, reason: reason.trim() }),
    });
    toast(`Risk control lifted for account ${result.woken_tasks ? `, awakened ${result.woken_tasks} tasks` : ""}`, "ok");
    await refreshRiskCenter();
    if (CURRENT_TAB === "collections") await refreshCollections();
  } catch (e) { toast("Release failed:" + e.message, "err"); }
}

async function showRiskEvents(accountId) {
  const nickname = RISK_ACCOUNTS.find(account => account.account_id === accountId)?.nickname || `Account ${accountId}`;
  const modal = $("risk-event-modal");
  $("risk-event-title").textContent = `${nickname || "Account"} · Risk events`;
  $("risk-event-subtitle").textContent = "Loading recent events…";
  $("risk-event-list").innerHTML = '<div class="hint">Loading event logs…</div>';
  modal.style.display = "flex"; modalOpened(modal);
  try {
    const data = await api(`/api/risk-control/accounts/${accountId}/events?limit=100`);
    $("risk-event-subtitle").textContent = `Recent ${data.events.length} items · does not save response bodies or account credentials`;
    $("risk-event-list").innerHTML = data.events.map(event => `<div class="risk-event">
      <time>${esc(riskTime(event.occurred_at))}</time>
      <span class="risk-status ${event.outcome === "success" ? "success" : event.outcome === "manual" || event.outcome === "business" ? "warn" : "danger"}">${esc(RISK_OUTCOME_LABELS[event.outcome] || event.outcome)}</span>
      <b>${esc(RISK_KIND_LABELS[event.operation_kind] || event.operation_kind)}</b>
      <div class="risk-event-detail">${esc(event.detail || event.signal || "No additional notes")}<small>${esc(event.signal || "—")} · ${esc(event.network_key || "—")}</small></div>
    </div>`).join("") || '<div class="hint">No risk events yet; records will appear here after the account performs platform actions.</div>';
  } catch (e) { $("risk-event-list").innerHTML = `<div class="hint">Load failed: ${esc(e.message)}</div>`; }
}
function hideRiskEvents() { const modal = $("risk-event-modal"); modal.style.display = "none"; modalClosed(modal); }
async function showRiskAudit() {
  const modal = $("risk-event-modal");
  $("risk-event-title").textContent = "Risk-control management change log";
  $("risk-event-subtitle").textContent = "Loading audit records…";
  $("risk-event-list").innerHTML = '<div class="hint">Loading change history…</div>';
  modal.style.display = "flex"; modalOpened(modal);
  try {
    const rows = await api("/api/risk-control/audit?limit=100");
    $("risk-event-subtitle").textContent = `Recent ${rows.length} items · includes rule changes, manual probes, and unblock operations`;
    const labels = { policy_updated: "Edit rule", manual_probe: "Manual detection", account_risk_cleared: "Manual release", task_result_resolved: "Task Result Verification" };
    $("risk-event-list").innerHTML = rows.map(row => {
      const detail = row.detail || {};
      const changeCount = Object.values(detail.changes || {}).reduce((sum, section) => sum + Object.keys(section || {}).length, 0);
      const summary = detail.note || detail.reason || (changeCount ? `Edit ${changeCount} rules` : detail.skipped ? `Probe delay: ${detail.reason || "Risk-control gate not open"}` : "Operation completed");
      return `<div class="risk-event"><time>${esc(riskTime(row.created_at))}</time><span class="risk-status warn">${esc(labels[row.action] || row.action)}</span><b>${row.account_id ? `Account ${row.account_id}` : "Global"}</b><div class="risk-event-detail">${esc(summary)}<small>${esc(row.actor || "local-ui")}</small></div></div>`;
    }).join("") || '<div class="hint">No risk-control management change records yet.</div>';
  } catch (e) { $("risk-event-list").innerHTML = `<div class="hint">Load failed: ${esc(e.message)}</div>`; }
}
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && $("risk-event-modal")?.style.display !== "none") hideRiskEvents();
});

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

// 08-dm-center.js — DM inbox, SSE real-time message stream, history fetching, and auto-reply rules.
// ── DM ──
// ─── Real-time DM receiving (SSE): subscribe when entering the DM panel, new messages refresh instantly; disconnect on leave ───
let DM_SSE = null, DM_SSE_ACC = "", DM_AUTO_TASKS = [], DM_AUTO_RULES = [], DM_REFRESH_TIMER = null;
function startDmStream() {
  // Idempotent: don't reconnect if the same account is already connected (avoids tearing down and reconnecting on every panel refresh/incoming message)
  if ((DM_SSE || DM_REFRESH_TIMER) && DM_SSE_ACC === HUB_ACC &&
      (!DM_SSE || DM_SSE.readyState !== 2)) return;
  stopDmStream();
  if (!HUB_ACC) return;
  DM_SSE_ACC = HUB_ACC;
  if (PLATFORM !== "douyin" && PLATFORM !== "xhs") return;
  try {
    DM_SSE = new EventSource(`/api/dm/stream?account_id=${HUB_ACC}`);
    DM_SSE.onmessage = (e) => {
      let evt; try { evt = JSON.parse(e.data); } catch (_) { return; }
      if (!evt || !evt.conv_id) return;
      // If a conversation is open: refresh the thread live + mark as read (no red dot); otherwise just refresh the list (red dot will show)
      if (evt.conv_id === DM_CONV) { refreshDmMessages(); markDmRead(evt.conv_id); }
      else refreshDmConvs();
      if (PLATFORM === "xhs" && evt.type === "auto_reply") refreshDmAutomation();
    };
    DM_SSE.onerror = () => { /* EventSource has built-in reconnection */ };
  } catch (_) {}
}
function stopDmStream() {
  if (DM_SSE) { try { DM_SSE.close(); } catch (_) {} DM_SSE = null; }
  if (DM_REFRESH_TIMER) { clearInterval(DM_REFRESH_TIMER); DM_REFRESH_TIMER = null; }
  DM_SSE_ACC = "";
}

async function refreshDmConvs() {
  const isCurrent = beginViewRequest("dm-convs", () => String(HUB_ACC));
  const box = $("dm-convs"); if (!box) return;
  if (!HUB_ACC) { box.innerHTML = `<div class="empty" style="padding:24px"><div class="empty-t">Please select an account first</div></div>`; return; }
  try {
    const list = await api("/api/dm/conversations?account_id=" + HUB_ACC);
    if (!isCurrent()) return;
    DM_CONVS = list;
    if ($("hb-dm")) $("hb-dm").textContent = list.length;
    box.innerHTML = list.length ? list.map(convRow).join("")
      : `<div class="empty" style="padding:24px"><div class="empty-ic">${ic("i-send")}</div><div class="empty-t">No sessions</div><div class="empty-sub">Click \"Sync DMs\" at the top right</div></div>`;
    if (DM_CONV) { const el = box.querySelector(`.dm-conv[data-conv="${cssAttr(DM_CONV)}"]`); if (el) el.classList.add("active"); }
  } catch (e) { if (!isCurrent()) return; box.innerHTML = `<div class="empty" style="padding:24px"><div class="empty-t">Failed to load: ${esc(e.message)}</div></div>`; }
}
function cssAttr(s) { return (s || "").toString().replace(/"/g, '\\"'); }
function convRow(c) {
  return `<div class="dm-conv" data-conv="${esc(c.conv_id)}" onclick="openDmConv(this.dataset.conv)">
    ${c.peer_avatar ? `<img class="avatar" src="${esc(safeMediaUrl(c.peer_avatar))}" referrerpolicy="no-referrer" alt="">` : `<span class="avatar"></span>`}
    <div class="meta"><b>${esc(c.peer_nickname)}</b><div class="last">${esc(c.last_text || "")}</div></div>
    ${c.unread_count ? `<span class="unread">${c.unread_count}</span>` : ""}
  </div>`;
}
async function syncDm() {
  if (!HUB_ACC) { toast("Please select an account first", "err"); return; }
  await withBusy(evtBtn(), "Syncing", async () => {
    try {
      const r = await api("/api/accounts/" + HUB_ACC + "/dm/sync", { method: "POST" });
      if (r.skipped && r.cached) toast(`Check-interval protection active; already shown ${r.fetched}  existing conversations`, "ok");
      else if (r.skipped) toast(`Check-interval protection active, please try again later`, "ok");
      else toast(`Sync complete: ${r.fetched}  conversations, $ new messages{r.added}`, "ok");
    }
    catch (e) { toast("Sync failed:" + e.message, "err"); }
  });
  refreshDmConvs();
  refreshDmAutomation();
}
async function openDmConv(convId) {
  DM_CONV = convId;
  DM_NEW_TARGET = "";
  const isCurrent = beginViewRequest("open-dm-conv", () => `${HUB_ACC}:${DM_CONV}`);
  const accountId = HUB_ACC;
  document.querySelectorAll("#dm-convs .dm-conv").forEach(e => e.classList.toggle("active", e.dataset.conv === convId));
  const thread = $("dm-thread");
  if (thread) thread.innerHTML = `<div class="empty"><div class="empty-t">Loading chat history…</div></div>`;
  // Douyin: when a conversation is opened, headlessly fetch history (imapi get_by_conversation), persist it, then render
  if (PLATFORM === "douyin" || PLATFORM === "xhs") {
    try { await api(`/api/accounts/${accountId}/dm/conversations/${encodeURIComponent(convId)}/fetch-history`, { method: "POST" }); }
    catch (e) { /* If fetch fails, still show existing (last) record from the store */ }
  }
  if (!isCurrent()) return;
  markDmRead(convId);
  await refreshDmMessages();
}

function normalizeDmTarget(value) {
  let target = String(value || "").trim();
  if (!target) return "";
  try {
    const url = new URL(target);
    if (url.protocol !== "https:" || !/(^|\.)douyin\.com$/i.test(url.hostname)) return "";
    const match = url.pathname.match(/\/user\/([^/?#]+)/);
    if (!match) return "";
    target = decodeURIComponent(match[1]);
  } catch (_) {}
  return target.replace(/^@/, "").trim();
}

async function startNewDm() {
  if (!HUB_ACC) { toast("Please select an account first", "err"); return; }
  if (PLATFORM !== "douyin") return;
  const raw = await uiPrompt({
    title: "Start new DM",
    hint: "Enter the target's Douyin ID, profile link, or sec_uid. The Douyin ID is first resolved precisely into an internal UID.",
    placeholder: "Douyin ID / https://www.douyin.com/user/...",
  });
  if (raw === null) return;
  const target = normalizeDmTarget(raw);
  if (!target) { toast("Target user cannot be empty", "err"); return; }
  DM_CONV = null;
  DM_NEW_TARGET = target;
  document.querySelectorAll("#dm-convs .dm-conv").forEach(e => e.classList.remove("active"));
  const thread = $("dm-thread");
  if (thread) thread.innerHTML = `<div class="empty"><div class="empty-ic">${ic("i-send")}</div><div class="empty-t">New DM</div><div class="empty-sub">Target ${esc(target)}</div></div>`;
  const input = $("dm-input");
  if (input) { input.placeholder = "Enter the first DM…"; input.focus(); }
}

function dmRuleSummary(rule) {
  const trigger = rule.match_mode === "all" ? "All text messages" : (rule.keywords || []).join("、");
  const mode = rule.review_before_send ? "Review first" : "Auto-enqueue";
  return `<div class="dm-auto-row">
    <div class="grow"><b>${esc(rule.name)}</b>${rule.enabled ? "" : " · Disabled"}<div class="sub">${esc(trigger)} · ${mode} · Delay ${rule.min_delay_seconds}-${rule.max_delay_seconds} sec · cooldown ${Math.round(rule.cooldown_seconds / 3600)} hours</div></div>
    <button class="ghost sm" onclick="toggleDmRule(${rule.id})">${rule.enabled ? "Disable" : "Enable"}</button>
    <button class="ghost sm" onclick="deleteDmRule(${rule.id})">Delete</button>
  </div>`;
}
function dmDraftSummary(task) {
  return `<div class="dm-auto-row">
    <div class="grow"><b>${esc(task.target_nick || "DM conversation")}</b><div class="sub">${esc(task.content || "")}</div></div>
    <button class="ghost sm" onclick="editDmDraft(${task.id})">Edit</button>
    <button class="sm" onclick="approveDmDraft(${task.id})">Via</button>
    <button class="ghost sm" onclick="cancelDmDraft(${task.id})">Cancel</button>
  </div>`;
}
async function refreshDmAutomation() {
  const isCurrent = beginViewRequest("dm-automation", () => HUB_ACC);
  const panel = $("dm-auto-panel"), rulesBox = $("dm-auto-rules"), tasksBox = $("dm-auto-tasks");
  if (!panel || !rulesBox || !tasksBox) return;
  panel.style.display = PLATFORM === "xhs" ? "" : "none";
  if (PLATFORM !== "xhs" || !HUB_ACC) return;
  try {
    const [rules, tasks, monitor] = await Promise.all([
      api(`/api/dm/auto-reply-rules?account_id=${HUB_ACC}`),
      api(`/api/account-actions?account_id=${HUB_ACC}&limit=100`),
      api(`/api/accounts/${HUB_ACC}/dm/automation/status`)
    ]);
    if (!isCurrent()) return;
    const statusBox = $("dm-monitor-status");
    if (statusBox) {
      const live = monitor.realtime || {};
      const state = live.connected ? "Real-time listener connected" : (live.state === "reconnecting" ? "Real-time listener reconnecting" : "Low-frequency compensation listening");
      statusBox.innerHTML = `<b>${state}</b> · Account-level monitoring · New sessions auto-included · ${Math.round((monitor.fallback_interval_seconds || 600) / 60)} Full compensation check (minutes)`;
    }
    DM_AUTO_RULES = rules;
    rulesBox.innerHTML = rules.length ? rules.map(dmRuleSummary).join("") : `<div class="hint">No rules yet. It's recommended to first use“Review first”Observe for a while.</div>`;
    DM_AUTO_TASKS = tasks;
    const drafts = tasks.filter(t => t.action === "send_dm" && t.source_rule_id && t.status === "draft");
    tasksBox.innerHTML = drafts.length ? drafts.map(dmDraftSummary).join("") : `<div class="hint">No replies pending review</div>`;
  } catch (e) { if (isCurrent()) rulesBox.innerHTML = `<div class="hint">Load failed: ${esc(e.message)}</div>`; }
}
async function saveDmRule() {
  if (!HUB_ACC) { toast("Please select an account first", "err"); return; }
  const keywords = ($("dm-rule-keywords").value || "").split(/[，,]/).map(x => x.trim()).filter(Boolean);
  const excludes = ($("dm-rule-excludes").value || "").split(/[，,]/).map(x => x.trim()).filter(Boolean);
  const templates = ($("dm-rule-templates").value || "").split(/\r?\n/).map(x => x.trim()).filter(Boolean);
  const body = {
    account_id: +HUB_ACC, name: ($("dm-rule-name").value || "Auto-reply").trim(),
    enabled: true, match_mode: "keywords", keywords, exclude_keywords: excludes,
    reply_templates: templates, review_before_send: !$("dm-rule-auto").checked,
    min_delay_seconds: +$("dm-rule-delay-min").value || 75,
    max_delay_seconds: +$("dm-rule-delay-max").value || 300,
    cooldown_seconds: (+$("dm-rule-cooldown").value || 6) * 3600,
    max_message_age_seconds: 1800
  };
  try {
    await api("/api/dm/auto-reply-rules", { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(body) });
    toast("Auto-reply rules saved", "ok"); refreshDmAutomation();
  } catch (e) { toast("Save failed:" + e.message, "err"); }
}
async function deleteDmRule(id) {
  try { await api(`/api/dm/auto-reply-rules/${id}`, {method:"DELETE"}); toast("Rule deleted", "ok"); refreshDmAutomation(); }
  catch (e) { toast("Failed to delete:" + e.message, "err"); }
}
async function toggleDmRule(id) {
  const rule = DM_AUTO_RULES.find(r => +r.id === +id); if (!rule) return;
  const body = Object.assign({}, rule, {enabled: !rule.enabled});
  try {
    await api(`/api/dm/auto-reply-rules/${id}`, {method:"PUT", headers:{"Content-Type":"application/json"}, body:JSON.stringify(body)});
    toast(body.enabled ? "Rule enabled" : "Rule disabled", "ok"); refreshDmAutomation();
  } catch (e) { toast("Update failed:" + e.message, "err"); }
}
async function approveDmDraft(id) {
  try { await api(`/api/account-actions/${id}/approve`, {method:"POST"}); toast("Queued for rate-limited sending", "ok"); refreshDmAutomation(); }
  catch (e) { toast("Via failed:" + e.message, "err"); }
}
async function cancelDmDraft(id) {
  try { await api(`/api/account-actions/${id}/cancel`, {method:"POST"}); toast("Draft canceled", "ok"); refreshDmAutomation(); }
  catch (e) { toast("Cancel failed:" + e.message, "err"); }
}
async function editDmDraft(id) {
  const current = (DM_AUTO_TASKS.find(t => +t.id === +id) || {}).content || "";
  const content = await uiPrompt({ title: "Edit reply content", hint: "Saving only updates the draft; no messages will be sent.", value: current, multiline: true, rows: 4,
    submit: value => {
      if (!value.trim()) uiEditorError("Reply content cannot be empty", "ui-inp");
      return api(`/api/account-actions/${id}`, {method:"PUT", headers:{"Content-Type":"application/json"}, body:JSON.stringify({content:value.trim()})});
    },
  });
  if (content === null) return;
  toast("Draft updated", "ok"); refreshDmAutomation();
}
// Mark as read: clear the red dot and refresh the left list
function markDmRead(convId) {
  if (!HUB_ACC || !convId) return;
  api(`/api/accounts/${HUB_ACC}/dm/conversations/${convId}/mark-read`, { method: "POST" })
    .then(() => refreshDmConvs()).catch(() => {});
}
// Shared video card (msg_type=8): cover + title + author; click to open the video in Douyin
function dmVideoCard(c) {
  const url = c.item_id ? `https://www.douyin.com/video/${encodeURIComponent(c.item_id)}` : "#";
  const cover = c.cover
    ? `<img src="${esc(safeMediaUrl(c.cover))}" loading="lazy" referrerpolicy="no-referrer" onerror="this.style.display='none'">`
    : "";
  const avatar = c.avatar
    ? `<img class="av" src="${esc(safeMediaUrl(c.avatar))}" loading="lazy" referrerpolicy="no-referrer" onerror="this.style.display='none'">`
    : "";
  return `<a class="dm-vcard" href="${url}" target="_blank" rel="noopener">
    <div class="cov">${cover}<span class="play">▶</span></div>
    <div class="meta">
      <div class="ttl">${esc(c.title || "[Video]")}</div>
      <div class="au">${avatar}<span>${esc(c.author || "")}</span></div>
    </div>
  </a>`;
}
function dmBody(m) {
  if (m.card && m.card.kind === "video") return dmVideoCard(m.card);
  return esc(m.text);
}
async function refreshDmMessages() {
  const isCurrent = beginViewRequest("dm-messages", () => `${HUB_ACC}:${DM_CONV}`);
  const thread = $("dm-thread"); if (!thread || !HUB_ACC || !DM_CONV) return;
  try {
    const msgs = await api(`/api/dm/messages?account_id=${HUB_ACC}&conv_id=${encodeURIComponent(DM_CONV)}`);
    if (!isCurrent()) return;
    thread.innerHTML = msgs.length
      ? msgs.map(m => `<div class="dm-bubble ${m.direction === "out" ? "out" : "in"}${m.card ? " card" : ""}">${dmBody(m)}<span class="t">${fmtTime(m.create_time)}</span></div>`).join("")
      : `<div class="empty"><div class="empty-t">No message history</div><div class="empty-sub">No history to fetch for this conversation (or the other party is a system account)</div></div>`;
    thread.scrollTop = thread.scrollHeight;
  } catch (e) { if (!isCurrent()) return; thread.innerHTML = `<div class="empty"><div class="empty-t">Failed to load: ${esc(e.message)}</div></div>`; }
}
async function sendDm() {
  const inp = $("dm-input"); const text = (inp.value || "").trim();
  if (!HUB_ACC) { toast("Please select an account first", "err"); return; }
  if (!DM_CONV && !DM_NEW_TARGET) { toast("Select a session or point“New DM”", "err"); return; }
  if (!text) return;
  const c = DM_CONVS.find(x => x.conv_id === DM_CONV) || {};
  const accountId = HUB_ACC, conversationId = DM_CONV, newTarget = DM_NEW_TARGET;
  const numericTarget = /^\d+$/.test(newTarget);
  await withBusy(evtBtn(), "Sending", async () => {
    try {
      const result = await api("/api/account-actions", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          account_id: +accountId, action: "send_dm",
          target_uid: c.peer_uid || (numericTarget ? newTarget : ""),
          target_sec_uid: c.peer_sec_uid || (!numericTarget ? newTarget : ""),
          target_nick: c.peer_nickname || "", conv_id: conversationId || "",
          content: text, run_now: true,
        })
      });
      if (HUB_ACC === accountId && DM_CONV === conversationId && inp.value.trim() === text) inp.value = "";
      toast(result.ran ? "Sent" : `Task #${result.id} Kept: ${result.execution_error || "Waiting for queue send"}`, result.ran ? "ok" : "info", 6000);
      // After sending, re-fetch history to show the just-sent message (imapi has a short delay; wait a moment before fetching)
      await new Promise(r => setTimeout(r, 700));
      if (HUB_ACC !== accountId || DM_CONV !== conversationId) return;
      if (conversationId) await openDmConv(conversationId);
      else {
        await refreshDmConvs();
        const created = DM_CONVS.find(row =>
          String(row.peer_uid || "") === newTarget || String(row.peer_sec_uid || "") === newTarget);
        if (created) {
          DM_NEW_TARGET = "";
          inp.placeholder = "Enter DM content…";
          await openDmConv(created.conv_id);
        }
      }
    } catch (e) { toast("Send failed:" + e.message, "err"); }
  });
}
const MONITOR_ACCOUNT_REQUIRED = ["douyin", "xhs", "rednote", "tiktok", "instagram", "twitter", "facebook", "youtube"];
const WATCH_ACCOUNT_REQUIRED = ["xhs", "rednote", "tiktok", "instagram", "twitter", "facebook", "youtube"];

function _accountRoleTag(a, showCrawlWarn = false) {
  const role = String(a?.account_role || "hybrid").toLowerCase();
  if (role === "publish") return showCrawlWarn ? " · Main publishing account (external collection disabled)" : " · Main publishing account";
  if (role === "crawler") return " · Collection-only account";
  return "";
}
function _preferCrawlAccounts(list) {
  return [...list].sort((a, b) => {
    const aPub = String(a?.account_role || "hybrid").toLowerCase() === "publish" ? 1 : 0;
    const bPub = String(b?.account_role || "hybrid").toLowerCase() === "publish" ? 1 : 0;
    if (aPub !== bPub) return aPub - bPub;
    const aAct = a?.status === "active" ? 0 : 1;
    const bAct = b?.status === "active" ? 0 : 1;
    return aAct - bAct;
  });
}
function accOptions(list, ph, opts = {}) {
  const ordered = opts.preferCrawler ? _preferCrawlAccounts(list) : list;
  return `<option value="">${ph}</option>` +
    ordered.map(a => `<option value="${a.id}">${esc(a.nickname)}${a.has_creator ? " · Creator account" : ""}${_accountRoleTag(a, !!opts.preferCrawler)}${a.status === "invalid" ? "(Login expired)" : ""}</option>`).join("");
}
function populateAccountSelect() {
  const sel = $("t-acc"); if (!sel) return;
  const current = sel.value;
  const required = MONITOR_ACCOUNT_REQUIRED.includes(PLATFORM);
  const channels = PLATFORM === "shipinhao";
  const platformName = PF_NAME[PLATFORM] || "Current platform";
  const list = required
    ? _preferCrawlAccounts(ACCOUNTS.filter(a => a.status === "active" && (a.has_storage || a.has_creator)))
    : _preferCrawlAccounts(ACCOUNTS);
  sel.innerHTML = accOptions(
    list,
    required ? (list.length ? `Please select ${platformName}Account (required)` : `No available ${platformName}Account`) : channels ? "Uses the local WeChat client by default (no account needed)" : "No account specified (anonymous scraping)",
    { preferCrawler: true },
  );
  // For login-required platforms, default to prioritizing active accounts with non-publish roles
  if (channels) sel.value = "";
  else if (list.some(a => String(a.id) === current)) sel.value = current;
  else if (required && list.length) sel.value = String(list[0].id);
  else sel.value = "";
  if ($("t-acc-wrap")) $("t-acc-wrap").style.display = channels ? "none" : "";
  if (sel._csSync) sel._csSync();
}
function collectionRequiresAccount(platform = PLATFORM) {
  return platform !== "shipinhao";
}
function populateCollectionAccount() {
  const sel = $("col-account"); if (!sel) return;
  const current = sel.value;
  const platformName = PF_NAME[PLATFORM] || "Platform";
  const requiresAccount = collectionRequiresAccount(PLATFORM);
  const channels = PLATFORM === "shipinhao";
  const list = _preferCrawlAccounts(ACCOUNTS.filter(a => a.platform === PLATFORM && a.status !== "invalid" && a.has_storage));
  const placeholder = requiresAccount
    ? (list.length ? `Please select ${platformName}Account` : `No available ${platformName}Account`)
    : "Use local WeChat channel (no web account required)";
  sel.innerHTML = accOptions(list, placeholder, { preferCrawler: true });
  sel.required = requiresAccount;
  if ($("col-account-wrap")) $("col-account-wrap").style.display = (channels && !requiresAccount) ? "none" : "";
  if (!requiresAccount) {
    setFieldError(sel, "");
    sel.value = "";
  } else if (list.some(a => String(a.id) === current)) sel.value = current;
  else if (list.length) sel.value = String(list[0].id);
  else sel.value = "";
  if (sel._csSync) sel._csSync();
}
function onWatchKindChange() {
  applyWatchForm(true);
}
function onWatchModeChange() {
  if (PLATFORM === "douyin" && $("w-mode")?.value === "creator" && $("w-kind")?.value === "video") {
    $("w-kind").value = "user";
    $("w-kind")._csSync?.();
  }
  applyWatchForm(false);
}
function applyWatchForm(resetFeedback = false) {
  const kind = $("w-kind")?.value || "auto";
  const isVideo = kind === "video";
  const isDouyin = PLATFORM === "douyin";
  if ($("w-recent-wrap")) $("w-recent-wrap").hidden = isVideo;
  if ($("w-days-wrap")) $("w-days-wrap").hidden = isVideo;
  // Douyin Creator Center mode only supports the 'account' type; switching to a single video auto-falls back to the public comment section and hides the source toggle
  if (isDouyin && isVideo && $("w-mode") && $("w-mode").value === "creator") {
    $("w-mode").value = "public";
    $("w-mode")._csSync?.();
  }
  if ($("w-mode-wrap")) {
    $("w-mode-wrap").style.display = (isDouyin && !isVideo) ? "" : "none";
  }
  populateWatchAccount();
  if (resetFeedback && typeof resetWatchTargetState === "function") resetWatchTargetState();
}
function populateWatchAccount() {
  const sel = $("w-acc"); if (!sel) return;
  const current = sel.value;
  const channels = PLATFORM === "shipinhao";
  const required = WATCH_ACCOUNT_REQUIRED.includes(PLATFORM);
  const creatorOnly = PLATFORM === "douyin" && $("w-mode") && $("w-mode").value === "creator";
  const baseList = required
    ? ACCOUNTS.filter(a => a.status === "active" && (a.has_storage || a.has_creator))
    : creatorOnly ? ACCOUNTS.filter(a => a.has_creator) : ACCOUNTS;
  const list = creatorOnly ? baseList : _preferCrawlAccounts(baseList);
  const ph = required
    ? (list.length ? `Please select ${PF_NAME[PLATFORM] || "Current platform"}Account (required)` : `No available ${PF_NAME[PLATFORM] || "Current platform"}Account`)
    : (creatorOnly ? (list.length ? "Select a creator account (required)" : "No creator account; please log in as a creator first") : channels ? "Uses the local WeChat client by default (no account needed)" : "No account specified");
  sel.innerHTML = accOptions(list, ph, { preferCrawler: !creatorOnly });
  if (channels) sel.value = "";
  else if (list.some(a => String(a.id) === current)) sel.value = current;
  else if ((required || creatorOnly) && list.length) sel.value = String(list[0].id);
  else sel.value = "";
  if ($("w-acc-wrap")) $("w-acc-wrap").style.display = channels ? "none" : "";
  if (sel._csSync) sel._csSync();
}
function populateDanmakuAccount() {
  const sel = $("d-w-acc"); if (!sel) return;
  const current = sel.value;
  const pf = PLATFORM === "bilibili" ? "bilibili" : "douyin";
  const creatorOnly = pf === "douyin" && $("d-w-mode") && $("d-w-mode").value === "creator";
  const baseList = creatorOnly
    ? ACCOUNTS.filter(a => a.platform === "douyin" && a.has_creator)
    : ACCOUNTS.filter(a => a.platform === pf);
  const list = creatorOnly ? baseList : _preferCrawlAccounts(baseList);
  const ph = creatorOnly ? (list.length ? "Select a creator account (required)" : "No creator account; please log in as a creator first") : "No account specified";
  sel.innerHTML = accOptions(list, ph, { preferCrawler: !creatorOnly });
  if (list.some(a => String(a.id) === current)) sel.value = current;
  else if (creatorOnly && list.length) sel.value = String(list[0].id);
  else sel.value = "";
  if (sel._csSync) sel._csSync();
}
function applyDanmakuForm(resetFeedback = false) {
  const isBili = PLATFORM === "bilibili";
  if (isBili && $("d-w-mode") && $("d-w-mode").value === "creator") {
    $("d-w-mode").value = "public";
    $("d-w-mode")._csSync?.();
  }
  if ($("d-w-mode-wrap")) $("d-w-mode-wrap").style.display = isBili ? "none" : "";
  const kind = $("d-w-kind") ? $("d-w-kind").value : "auto";
  const mode = !isBili && $("d-w-mode") ? $("d-w-mode").value : "public";
  const isVideo = kind === "video";
  const recentWrap = $("d-w-recent-wrap");
  const daysWrap = $("d-w-days-wrap");
  if (recentWrap) recentWrap.hidden = isVideo;
  if (daysWrap) daysWrap.hidden = isVideo;
  const urlLabel = $("d-w-url-label");
  if (urlLabel) urlLabel.textContent = isBili
    ? (isVideo ? "Video link / full share text / BV or av number" : kind === "user" ? "Uploader space homepage / full share text / mid" : "Video BV/av / Space page / Full share text")
    : (isVideo ? "Video / Full share text / aweme_id" : kind === "user" ? "Account profile / full share text / sec_uid" : "Video / Profile page / Full share text / ID");
  if ($("d-w-url")) $("d-w-url").placeholder = isBili
    ? (isVideo ? "Paste a Bilibili video share text, link, or BV/av ID" : kind === "user" ? "Paste space homepage URL or uploader mid" : "Paste the entire Bilibili share text directly; the video or uploader will be detected automatically")
    : (isVideo ? "Paste video share text, work link, or aweme_id" : kind === "user" ? "Paste profile share text, account profile link, or sec_uid" : "Paste the entire Douyin share text and the video or account will be detected automatically");
  if (resetFeedback) resetDanmakuTargetState();
  const accLabel = $("d-w-acc-label");
  if (accLabel) accLabel.textContent = mode === "creator"
    ? "Creator Center account (required)" : "Play page account (optional)";
  const depthLabel = $("d-w-depth-label");
  if (depthLabel) depthLabel.textContent = mode === "creator"
    ? "Creator Center pagination depth" : "Danmaku loading rounds";
  const probeWrap = $("d-w-probe-wrap");
  if (probeWrap) probeWrap.hidden = mode === "creator" || isBili;
  populateDanmakuAccount();
}
async function refreshProfile(id) {
  const btn = evtBtn();
  await withBusy(btn, "\u83b7\u53d6\u4e2d", async () => {
    try {
      const r = await api("/api/accounts/" + id + "/refresh-profile", { method: "POST" });
      if (r.skipped) {
        toast("\u672c\u6b21\u672a\u6267\u884c\u8d44\u6599\u5237\u65b0:" + (r.reason || "\u8d26\u53f7\u5f53\u524d\u4e0d\u53ef\u63a2\u6d4b"), "info");
        return;
      }
      if (["xhs", "rednote"].includes(r.platform || PLATFORM) && r.login_scope === "creator" && !r.has_read_login) {
        toast("Creator platform login valid, profile updated; main site read login not yet configured", "info", 8000);
        return;
      }
      const refreshedPlatform = r.platform || PLATFORM;
      const idLbl = refreshedPlatform === "xhs" ? " · Xiaohongshu ID "
        : refreshedPlatform === "kuaishou" ? " · Kuaishou ID "
        : refreshedPlatform === "shipinhao" ? " · Channels ID "
        : refreshedPlatform === "tiktok" ? " · TikTok account "
        : refreshedPlatform === "rednote" ? " · Rednote account " : refreshedPlatform === "bilibili" ? " · UID " : " · Douyin ID ";
      toast("\u8d44\u6599\u5df2\u66f4\u65b0\uff0c\u767b\u5f55\u72b6\u6001\u5df2\u6062\u590d:" + (r.nickname || "") + (r.douyin_id ? idLbl + r.douyin_id : ""), "ok");
    } catch (e) {
      toast("\u5237\u65b0\u5931\u8d25:" + e.message, "err");
    }
  });
  await refreshAccounts();
  window.dispatchEvent(new Event("creatorhub:matrix:refresh"));
}
async function setProxy(id) {
  const a = findAnyAccount(id);
  const cur = a && a.has_proxy ? a.proxy : "";
  const curId = a ? a.proxy_id : null;
  const pf = a ? a.platform : PLATFORM;
  const pfLabel = (typeof PF_NAME !== "undefined" && PF_NAME[pf]) ? PF_NAME[pf] : (pf || "Current platform");
  let apiResult = null;
  const choice = await uiProxyPicker({
    title: `Account proxy config ${a && a.nickname ? " · " + a.nickname : ""}`,
    hint: `Platform: ${pfLabel}. Try to keep "one account, one dedicated proxy"; after switching proxies, the account's current persistent browser context will be closed automatically, and the next task will use the new network exit.`,
    platform: pf,
    currentProxy: cur,
    currentProxyId: curId,
    isAccountEdit: true,
    okText: "Save proxy configuration",
    busyText: "Saving",
    submit: async picked => {
      if (picked.mode === "auto") {
        apiResult = await api("/api/accounts/" + id + "/assign-proxy", { method: "POST" });
      } else {
        apiResult = await api("/api/accounts/" + id + "/proxy", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ proxy: picked.proxy }),
        });
      }
    },
  });
  if (!choice || !apiResult) return;
  if (choice.mode === "auto") {
    toast("Assigned from proxy pool:" + apiResult.proxy, "ok");
  } else {
    toast(choice.proxy ? "Proxy set: " + apiResult.proxy : "Proxy cleared; now using direct local connection", "ok");
  }
  if (apiResult.warning) {
    setTimeout(() => toast("⚠️ " + apiResult.warning, "info", 7000), 280);
  }
  refreshAccounts();
  refreshProxies();
  window.dispatchEvent(new Event("creatorhub:matrix:refresh"));
}

async function setBrowserBackend(id) {
  const account = findAnyAccount(id);
  if (!account) return;
  let catalog;
  try {
    catalog = await api("/api/browser-backends");
  } catch (e) {
    toast("Failed to read browser environment:" + e.message, "err");
    return;
  }
  const isXhs = account.platform === "xhs";
  const options = browserChoiceOptions(catalog, { localOnly: false });
  const currentChoice = account.browser_backend === "fingerprint_chromium" && account.browser_runtime_id
    ? `fingerprint_chromium::${account.browser_runtime_id}`
    : (account.browser_backend || (isXhs ? "local" : "default"));
  const selected = await uiSelect({
    title: "Account browser environment",
    hint: isXhs
      ? `${account.nickname} · Single account: system Chrome/CDP recommended; for multiple Rednote accounts on the same machine, switch to Fingerprint Chromium to isolate hardware fingerprints.`
      : `${account.nickname} · Switching will close the account's current browser; the next task will use the new kernel.`,
    options,
    value: currentChoice,
  });
  if (selected === null) return;
  try {
    const choice = browserChoiceParts(selected);
    const result = await api(`/api/accounts/${id}/browser-backend`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        browser_backend: choice.backend,
        browser_runtime_id: choice.runtimeId,
      }),
    });
    toast("Browser environment switched:" + loginEnvironmentText(result.environment), "ok");
    refreshAccounts();
    window.dispatchEvent(new Event("creatorhub:matrix:refresh"));
  } catch (e) {
    toast("Switch failed:" + e.message, "err");
  }
}

async function refreshBrowserRuntimes() {
  const table = $("runtime-table");
  if (!table) return;
  try {
    const result = await api("/api/browser-runtimes");
    BROWSER_RUNTIMES = result.runtimes || [];
    let rememberedRoot = "";
    try { rememberedRoot = localStorage.getItem("creatorhub-browser-runtime-root") || ""; } catch (e) {}
    BROWSER_RUNTIME_ROOT = rememberedRoot || result.root || "";
    const rootLabel = $("runtime-root");
    if (rootLabel) rootLabel.textContent = BROWSER_RUNTIME_ROOT || "Not set; enter when scanning";
    table.querySelector("tbody").innerHTML = BROWSER_RUNTIMES.map(runtime => {
      const state = !runtime.enabled ? "Disabled" : runtime.available
        ? (runtime.status === "ok" ? "Test passed" : "Available") : "File missing";
      const stateClass = runtime.enabled && runtime.available
        ? "active" : runtime.status === "bad" ? "invalid" : "bare";
      return `<tr>
        <td>
          <div><b>${esc(runtime.name || runtime.runtime_id)}</b>
            ${runtime.is_default ? '<span class="pill active">Default</span>' : ""}
            <span class="pill ${stateClass}">${esc(state)}</span>
          </div>
          <div class="mut" style="font-size:11px;margin-top:3px">Version ${esc(runtime.version || "Unknown")} · ${esc(runtime.runtime_id)}</div>
          <div class="mut" style="font-size:11px;margin-top:3px;word-break:break-all"><code>${esc(runtime.executable_path)}</code></div>
          ${runtime.last_error ? `<div style="font-size:11px;margin-top:3px;color:var(--danger)">${esc(runtime.last_error)}</div>` : ""}
        </td>
        <td class="acttd">
          <button class="ghost sm" onclick="testBrowserRuntime('${esc(runtime.runtime_id)}')">Test started</button>
          ${runtime.is_default ? "" : `<button class="ghost sm" onclick="setDefaultBrowserRuntime('${esc(runtime.runtime_id)}')" ${runtime.enabled ? "" : "disabled"}>Set as default</button>`}
          <button class="ghost sm" onclick="toggleBrowserRuntime('${esc(runtime.runtime_id)}', ${runtime.enabled ? "false" : "true"})">${runtime.enabled ? "Disable" : "Enable"}</button>
          <button class="ghost sm danger" onclick="deleteBrowserRuntime('${esc(runtime.runtime_id)}')">${ic("i-trash")}Remove</button>
        </td>
      </tr>`;
    }).join("") || empty(2, "No fingerprint kernel detected yet", "i-inbox", "Click to scan the directory, or manually add chrome.exe");
  } catch (e) {
    table.querySelector("tbody").innerHTML = empty(2, "Failed to load kernel list", "i-info", e.message);
  }
}

async function scanBrowserRuntimes() {
  const button = evtBtn();
  const root = await uiPrompt({
    title: "Scan Chromium kernel directories",
    hint: "Enter the directory containing one or more Chromium versions on this machine. Paths are configured per machine, with no restriction on drive letter or operating system.",
    value: BROWSER_RUNTIME_ROOT,
    placeholder: "e.g. browser installation directory or unified kernel directory",
  });
  if (root === null) return;
  if (!root.trim()) { toast("Enter the directory to scan", "err"); return; }
  await withBusy(button, "Scanning", async () => {
    try {
      const result = await api("/api/browser-runtimes/scan", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ root: root.trim() }),
      });
      BROWSER_RUNTIME_ROOT = result.root || root.trim();
      try { localStorage.setItem("creatorhub-browser-runtime-root", BROWSER_RUNTIME_ROOT); } catch (e) {}
      toast(`Scan complete: found ${result.found}  kernels, $ added{result.created} `, "ok");
      await refreshBrowserRuntimes();
    } catch (e) { toast("Scan failed:" + e.message, "err"); }
  });
}

async function addBrowserRuntime() {
  const path = await uiPrompt({
    title: "Add Chromium kernel",
    hint: "Enter the full path to the chrome/chromium executable on this machine. The app only records the path and does not copy or move browser files.",
    value: "",
    placeholder: "Full path to chrome.exe, chrome, or chromium",
  });
  if (path === null || !path.trim()) return;
  try {
    const result = await api("/api/browser-runtimes", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ executable_path: path.trim() }),
    });
    toast(`${result.created ? "Added" : "Updated"}：${result.runtime.name}`, "ok");
    await refreshBrowserRuntimes();
  } catch (e) { toast("Add failed:" + e.message, "err"); }
}

async function testBrowserRuntime(runtimeId) {
  const button = evtBtn();
  await withBusy(button, "Testing", async () => {
    try {
      const result = await api(`/api/browser-runtimes/${encodeURIComponent(runtimeId)}/test`, { method: "POST" });
      toast(`Kernel started normally: ${result.user_agent || runtimeId}`, "ok", 7000);
    } catch (e) { toast("Kernel test failed:" + e.message, "err", 7000); }
    await refreshBrowserRuntimes();
  });
}

async function setDefaultBrowserRuntime(runtimeId) {
  try {
    await api(`/api/browser-runtimes/${encodeURIComponent(runtimeId)}`, {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_default: true }),
    });
    toast("Default fingerprint kernel switched", "ok");
    await refreshBrowserRuntimes(); await refreshAccounts();
  } catch (e) { toast("Switch failed:" + e.message, "err"); }
}

async function toggleBrowserRuntime(runtimeId, enabled) {
  try {
    await api(`/api/browser-runtimes/${encodeURIComponent(runtimeId)}`, {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled }),
    });
    toast(enabled ? "Kernel enabled" : "Kernel disabled", "ok");
    await refreshBrowserRuntimes(); await refreshAccounts();
  } catch (e) { toast("Operation failed:" + e.message, "err"); }
}

async function deleteBrowserRuntime(runtimeId) {
  if (!await uiConfirm({
    title: "Remove kernel record",
    message: "Only removes the kernel record in CreatorHub; browser files in the original installation directory are not deleted.",
    okText: "Remove",
  })) return;
  try {
    await api(`/api/browser-runtimes/${encodeURIComponent(runtimeId)}`, { method: "DELETE" });
    toast("Kernel record removed", "ok");
    await refreshBrowserRuntimes();
  } catch (e) { toast("Removal failed: " + e.message, "err"); }
}

function uiFingerprintEditor(account, fp, options = {}) {
  const preLogin = Boolean(options.preLogin);
  const disabled = new Set(fp.disable_spoofing || []);
  const runtimeVersion = String((account.environment || {}).runtime_version || "");
  const runtimeMajor = Number(runtimeVersion.split(".")[0]) || 0;
  const gpuCustomSupported = runtimeMajor >= 139 && runtimeMajor < 144;
  const modeButtons = (name, options, current) => `<div class="fp-segment" data-fp-mode="${esc(name)}" role="group">` +
    options.map(option => `<button type="button" class="${option.value === current ? "active" : ""}" data-value="${esc(option.value)}" aria-pressed="${option.value === current ? "true" : "false"}"${option.disabled ? " disabled" : ""}>${esc(option.label)}</button>`).join("") + `</div>`;
  const surfaceMode = (name, label, custom = false) => {
    let current = disabled.has(name) ? "off" : "random";
    if (custom && gpuCustomSupported && (fp.gpu_vendor || fp.gpu_renderer)) current = "custom";
    const options = [{ value: "random", label: "Random" }];
    if (custom) options.push({ value: "custom", label: "Custom", disabled: !gpuCustomSupported });
    options.push({ value: "off", label: "Close" });
    return `<div class="fp-config-row"><div><b>${esc(label)}</b><span>Each account uses a stable, unique value</span></div>${modeButtons(name, options, current)}</div>`;
  };
  const platformMode = fp.platform ? "custom" : "auto";
  const brandMode = fp.brand ? "custom" : "auto";
  const cpuMode = Number(fp.hardware_concurrency) > 0 ? "custom" : "auto";
  return new Promise(resolve => {
    _uiResolve = resolve; _uiCancelVal = null;
    $("ui-body").innerHTML = `
      <div class="hint" style="margin:0 0 14px">${preLogin
        ? "Auto items are generated before launch based on the selected proxy or the local egress IP; after switching to custom, each item can be overridden before the first login. Once login succeeds, this config is saved along with the account and its dedicated Profile."
        : "Auto items are generated based on the source IP; after switching to custom, each item can be edited. After saving, close the account's current browser; the new config will apply on next launch."}</div>
      <div class="fp-edit-tabs" role="tablist" aria-label="Browser fingerprint settings">
        <button type="button" class="ghost sm active" role="tab" id="fp-tab-basic" aria-controls="fp-panel-basic" tabindex="0" aria-selected="true" data-fp-tab="basic">Basic settings</button>
        <button type="button" class="ghost sm" role="tab" id="fp-tab-advanced" aria-controls="fp-panel-advanced" tabindex="-1" aria-selected="false" data-fp-tab="advanced">Advanced settings</button>
      </div>
      <div class="fp-edit-panel active" id="fp-panel-basic" role="tabpanel" aria-labelledby="fp-tab-basic" data-fp-panel="basic">
        <div class="fp-runtime-summary">
          <div><span>Browser kernel</span><b>${esc(runtimeVersion || "Follow selected runtime")}</b></div>
          <div><span>Device type</span><b>Desktop device</b></div>
          <div><span>Fingerprint ID</span><b>${esc(fp.fingerprint_id || "-")}</b></div>
        </div>
        <div class="fp-settings">
          <div class="fp-config-row"><div><b>Operating system</b><span>Affects navigator.platform and Client Hints</span></div>${modeButtons("platform", [{value:"auto",label:"Auto"},{value:"custom",label:"Custom"}], platformMode)}</div>
          <div class="form-grid fp-mode-fields" data-fp-custom="platform">
            <div class="form-field"><label for="fp-edit-platform">System type</label><select id="fp-edit-platform"><option value="windows"${fp.platform === "windows" ? " selected" : ""}>Windows</option><option value="macos"${fp.platform === "macos" ? " selected" : ""}>macOS</option><option value="linux"${fp.platform === "linux" ? " selected" : ""}>Linux</option></select></div>
            <div class="form-field"><label for="fp-edit-platform-version">System version</label><input id="fp-edit-platform-version" value="${esc(fp.platform_version || "")}" placeholder="e.g. 10.0.19045"></div>
          </div>
          <div class="fp-config-row"><div><b>Browser brand and version</b><span>Affects User-Agent and UA Data</span></div>${modeButtons("brand", [{value:"auto",label:"Auto"},{value:"custom",label:"Custom"}], brandMode)}</div>
          <div class="form-grid fp-mode-fields" data-fp-custom="brand">
            <div class="form-field"><label for="fp-edit-brand">Browser brand</label><input id="fp-edit-brand" value="${esc(fp.brand || "")}" placeholder="Chrome / Edge"></div>
            <div class="form-field"><label for="fp-edit-brand-version">Browser version</label><input id="fp-edit-brand-version" value="${esc(fp.brand_version || "")}" placeholder="e.g. 148.0.0.0"></div>
          </div>
          ${fp.actual_ua ? `<div class="fp-readonly"><span>User Agent</span><code>${esc(fp.actual_ua)}</code></div>` : ""}
          <div class="fp-config-row"><div><b>Language</b><span>Auto-match based on source IP</span></div>${modeButtons("language", [{value:"auto",label:"Follow IP"},{value:"custom",label:"Custom"}], fp.language_mode || "auto")}</div>
          <div class="form-grid fp-mode-fields" data-fp-custom="language">
            <div class="form-field"><label for="fp-edit-locale">Browser language</label><input id="fp-edit-locale" value="${esc(fp.locale || "zh-CN")}"></div>
            <div class="form-field"><label for="fp-edit-accept">Accept-Language</label><input id="fp-edit-accept" value="${esc(fp.accept_languages || "")}" placeholder="e.g. zh-CN,zh"></div>
          </div>
          <div class="fp-config-row"><div><b>Time zone</b><span>Match IANA time zone based on source IP</span></div>${modeButtons("timezone", [{value:"auto",label:"Follow IP"},{value:"custom",label:"Custom"}], fp.timezone_mode || "auto")}</div>
          <div class="fp-mode-fields" data-fp-custom="timezone"><div class="form-field"><label for="fp-edit-timezone">IANA time zone</label><input id="fp-edit-timezone" value="${esc(fp.timezone || "Asia/Shanghai")}"></div></div>
          <div class="fp-config-row"><div><b>WebRTC</b><span>Hide mode blocks non-proxied UDP from exposing the local IP</span></div>${modeButtons("webrtc", [{value:"conceal",label:"Hide"},{value:"allow",label:"Allow"}], fp.webrtc_mode || "conceal")}</div>
          <div class="fp-config-row"><div><b>Geolocation permission</b><span>Controls the website's permission to read browser location</span></div>${modeButtons("geo-permission", [{value:"ask",label:"Ask"},{value:"allow",label:"Allow"},{value:"deny",label:"Forbidden"}], fp.geolocation_permission || "allow")}</div>
          <div class="fp-config-row"><div><b>Geolocation data</b><span>Auto-generate coordinates based on source IP</span></div>${modeButtons("location", [{value:"auto",label:"Follow IP"},{value:"custom",label:"Custom"}], fp.location_mode || "auto")}</div>
          <div class="form-grid fp-mode-fields" data-fp-custom="location">
            <div class="form-field"><label for="fp-edit-ip">Source IP</label><input id="fp-edit-ip" value="${esc(fp.source_ip || "")}"></div>
            <div class="form-field"><label for="fp-edit-country">Country/Region</label><input id="fp-edit-country" value="${esc(fp.country || "")}"></div>
            <div class="form-field"><label for="fp-edit-region">Region</label><input id="fp-edit-region" value="${esc(fp.region || "")}"></div>
            <div class="form-field"><label for="fp-edit-city">City</label><input id="fp-edit-city" value="${esc(fp.city || "")}"></div>
            <div class="form-field"><label for="fp-edit-lat">Dimension</label><input id="fp-edit-lat" type="number" min="-90" max="90" step="0.000001" value="${Number(fp.geo_lat) || 0}"></div>
            <div class="form-field"><label for="fp-edit-lon">Longitude</label><input id="fp-edit-lon" type="number" min="-180" max="180" step="0.000001" value="${Number(fp.geo_lon) || 0}"></div>
          </div>
          <div class="fp-config-row"><div><b>Window size</b><span>Set browser window size on open</span></div>${modeButtons("viewport", [{value:"auto",label:"Auto"},{value:"custom",label:"Custom"}], fp.viewport_mode || "auto")}</div>
          <div class="form-grid fp-mode-fields" data-fp-custom="viewport">
            <div class="form-field"><label for="fp-edit-vw">Width</label><input id="fp-edit-vw" type="number" min="320" max="7680" value="${Number(fp.viewport_w) || 1280}"></div>
            <div class="form-field"><label for="fp-edit-vh">Height</label><input id="fp-edit-vh" type="number" min="240" max="4320" value="${Number(fp.viewport_h) || 800}"></div>
          </div>
        </div>
      </div>
      <div class="fp-edit-panel" id="fp-panel-advanced" role="tabpanel" aria-labelledby="fp-tab-advanced" data-fp-panel="advanced">
        <div class="fp-settings">
          <div class="fp-config-row"><div><b>Fingerprint seed</b><span>Random values such as Canvas and Audio are deterministically derived from the seed</span></div><div class="fp-seed-badge">${preLogin ? "Generated at kernel startup" : `uint32 ${esc(String(fp.engine_seed ?? ""))}`}</div></div>
          <div class="form-field"><label for="fp-edit-seed">Seed value</label><input id="fp-edit-seed" value="${esc(fp.seed || "")}" maxlength="128"></div>
          ${surfaceMode("font", "Font")}
          ${surfaceMode("canvas", "Canvas")}
          ${surfaceMode("gpu", "WebGL / GPU", true)}
          <div class="form-grid fp-mode-fields" data-fp-custom="gpu">
            <div class="form-field"><label for="fp-edit-gpu-vendor">WebGL Vendor</label><input id="fp-edit-gpu-vendor" value="${esc(fp.gpu_vendor || "")}" placeholder="e.g. Google Inc. (Intel)"></div>
            <div class="form-field"><label for="fp-edit-gpu-renderer">WebGL Renderer</label><input id="fp-edit-gpu-renderer" value="${esc(fp.gpu_renderer || "")}" placeholder="Only supported by kernels 139–143"></div>
          </div>
          ${surfaceMode("audio", "AudioContext")}
          ${surfaceMode("clientrects", "ClientRects")}
          <div class="fp-config-row"><div><b>Hardware Concurrency</b><span>navigator.hardwareConcurrency</span></div>${modeButtons("cpu", [{value:"auto",label:"Auto"},{value:"custom",label:"Custom"}], cpuMode)}</div>
          <div class="fp-mode-fields" data-fp-custom="cpu"><div class="form-field"><label for="fp-edit-cpu">CPU logical cores</label><input id="fp-edit-cpu" type="number" min="1" max="256" value="${Number(fp.hardware_concurrency) || 8}"></div></div>
          <div class="form-field"><label for="fp-edit-extra">Additional launch arguments</label><textarea id="fp-edit-extra" rows="3" placeholder="One safety parameter per line, e.g. --mute-audio">${esc(fp.extra_args || "")}</textarea><div class="mut" style="font-size:11px">Only safe Chromium arguments are accepted; proxy, debug port, user data directory, and core fingerprint parameters are managed centrally by the system.</div></div>
        </div>
      </div>
      `;
    enhanceAllSelects($("ui-body"));
    const body = $("ui-body");
    const selectedMode = name => {
      const active = body.querySelector(`[data-fp-mode="${name}"] button.active`);
      return active ? active.dataset.value : "";
    };
    const syncCustomFields = name => {
      const enabled = selectedMode(name) === "custom";
      body.querySelectorAll(`[data-fp-custom="${name}"] input,[data-fp-custom="${name}"] select,[data-fp-custom="${name}"] textarea`).forEach(control => {
        control.disabled = !enabled;
        if (control._csSync) control._csSync();
      });
      body.querySelectorAll(`[data-fp-custom="${name}"]`).forEach(group => group.classList.toggle("enabled", enabled));
    };
    body.querySelectorAll("[data-fp-mode] button").forEach(button => {
      button.addEventListener("click", () => {
        if (button.disabled) return;
        const segment = button.closest("[data-fp-mode]");
        segment.querySelectorAll("button").forEach(item => {
          const active = item === button;
          item.classList.toggle("active", active);
          item.setAttribute("aria-pressed", active ? "true" : "false");
        });
        syncCustomFields(segment.dataset.fpMode);
        globalThis.CreatorHubMotion?.reveal?.(body.querySelector(`[data-fp-custom="${segment.dataset.fpMode}"].enabled`));
      });
    });
    ["platform", "brand", "language", "timezone", "location", "viewport", "gpu", "cpu"].forEach(syncCustomFields);
    body.querySelectorAll("[data-fp-mode]").forEach(segment => {
      const label = segment.closest(".fp-config-row")?.querySelector("b");
      if (label) { label.id = "fp-label-" + segment.dataset.fpMode; segment.setAttribute("aria-labelledby", label.id); }
    });
    body.querySelectorAll("[data-fp-tab]").forEach(tab => {
      tab.addEventListener("keydown", event => {
        if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
        event.preventDefault();
        const tabs = [...body.querySelectorAll("[data-fp-tab]")], index = tabs.indexOf(tab);
        const next = event.key === "Home" ? tabs[0] : event.key === "End" ? tabs[tabs.length - 1] : tabs[(index + (event.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length];
        next.click(); next.focus({ preventScroll: true });
      });
      tab.addEventListener("click", () => {
        const selected = tab.dataset.fpTab;
        body.querySelectorAll("[data-fp-tab]").forEach(item => {
          const active = item.dataset.fpTab === selected;
          item.classList.toggle("active", active);
          item.setAttribute("aria-selected", active ? "true" : "false");
          item.tabIndex = active ? 0 : -1;
        });
        body.querySelectorAll("[data-fp-panel]").forEach(panel => panel.classList.toggle("active", panel.dataset.fpPanel === selected));
        body.scrollTo({ top: 0, behavior: "instant" });
        globalThis.CreatorHubMotion?.reveal?.(body.querySelector(`[data-fp-panel="${selected}"]`), "x", selected === "basic" ? -1 : 1);
      });
    });
    const value = id => ($(id) || {}).value || "";
    const number = (id, fallback = 0) => { const parsed = Number(value(id)); return Number.isFinite(parsed) ? parsed : fallback; };
    _uiGetVal = () => {
      const platformCustom = selectedMode("platform") === "custom";
      const brandCustom = selectedMode("brand") === "custom";
      const gpuCustom = selectedMode("gpu") === "custom";
      const surfaces = ["font", "audio", "canvas", "clientrects", "gpu"];
      return { action: "save", data: {
        seed: value("fp-edit-seed"), source_ip: value("fp-edit-ip"),
        country: value("fp-edit-country"), region: value("fp-edit-region"), city: value("fp-edit-city"),
        timezone: value("fp-edit-timezone"), locale: value("fp-edit-locale"), accept_languages: value("fp-edit-accept"),
        viewport_w: number("fp-edit-vw", 1280), viewport_h: number("fp-edit-vh", 800),
        geo_lat: number("fp-edit-lat"), geo_lon: number("fp-edit-lon"),
        platform: platformCustom ? value("fp-edit-platform") : "",
        platform_version: platformCustom ? value("fp-edit-platform-version") : "",
        brand: brandCustom ? value("fp-edit-brand") : "",
        brand_version: brandCustom ? value("fp-edit-brand-version") : "",
        hardware_concurrency: selectedMode("cpu") === "custom" ? number("fp-edit-cpu", 8) : 0,
        gpu_vendor: gpuCustom ? value("fp-edit-gpu-vendor") : "",
        gpu_renderer: gpuCustom ? value("fp-edit-gpu-renderer") : "",
        disable_spoofing: surfaces.filter(name => selectedMode(name) === "off"),
        language_mode: selectedMode("language") || "auto",
        timezone_mode: selectedMode("timezone") || "auto",
        viewport_mode: selectedMode("viewport") || "auto",
        location_mode: selectedMode("location") || "auto",
        geolocation_permission: selectedMode("geo-permission") || "allow",
        webrtc_mode: selectedMode("webrtc") || "conceal",
        extra_args: value("fp-edit-extra"),
      }};
    };
    _uiOpen(
      `${account.nickname} · ${preLogin ? "Pre-login fingerprint configuration" : "Browser fingerprint"}`,
      preLogin ? "Once confirmed, this fingerprint will be used to create an isolated login environment." : `Fingerprint ${fp.fingerprint_id || "-"}`,
      { okText: preLogin ? "Log in with this fingerprint" : "Save configuration", wide: true, icon: "i-fingerprint", submit: options.submit || null },
    );
    const autoButton = document.createElement("button");
    autoButton.id = "ui-extra-action";
    autoButton.type = "button";
    autoButton.className = "ghost";
    autoButton.textContent = preLogin ? "Auto-configure using exit IP" : "Auto-generate by IP";
    autoButton.addEventListener("click", () => _uiClose({ action: "auto" }));
    $("ui-actions").insertBefore(autoButton, $("ui-actions").firstElementChild);
  });
}

async function manageFingerprint(id) {
  const account = findAnyAccount(id);
  if (!account) return;
  let current;
  try { current = await api(`/api/accounts/${id}/fingerprint`); }
  catch (e) { toast("Failed to read fingerprint:" + e.message, "err"); return; }
  let savedFingerprint;
  const action = await uiFingerprintEditor(account, current, {
    submit: async action => {
      savedFingerprint = await api(`/api/accounts/${id}/fingerprint`, {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(action.data),
      });
    },
  });
  if (!action) return;
  if (action.action === "auto") {
    const confirmed = await uiConfirm({
      title: "Restore auto fingerprint",
      message: "Region, timezone, language, window, and seed-derived items will be recalculated based on the account's current proxy or local exit IP, and manual overrides will be cleared.",
      okText: "Restore Auto",
    });
    if (!confirmed) return;
    try {
      const result = await api(`/api/accounts/${id}/fingerprint/from-ip`, { method: "POST" });
      toast(`Restored automatic fingerprint: ${result.fingerprint.fingerprint_id || "-"}`, "ok", 7000);
      await refreshAccounts();
      window.dispatchEvent(new Event("creatorhub:matrix:refresh"));
    } catch (e) { toast("Auto-generation failed:" + e.message, "err", 8000); }
    return;
  }
  toast(`Fingerprint saved: ${savedFingerprint?.fingerprint?.fingerprint_id || "-"}`, "ok", 7000);
  await refreshAccounts();
  window.dispatchEvent(new Event("creatorhub:matrix:refresh"));
}

// 09-proxies-settings.js — Proxy pool CRUD, connectivity & geolocation probing, compatibility matrix, and global download/AI settings.
// ─── Proxy pool ───
let PROXIES = [];
let LAST_DETECT = null;   // {url, geo} Identify the result and include the region when adding to the pool
let PROXY_FILTER = "all";
const SELECTED_PROXY_IDS = new Set();
const PROXY_TESTING_IDS = new Set();

function dismissProxyFormatHelp(event) {
  const help = $("px-format-help");
  if (!help?.open) return;
  if (event.type === "keydown") {
    if (event.key !== "Escape" || event.isComposing) return;
    help.open = false;
    $("px-format-toggle")?.focus();
    event.preventDefault();
    event.stopPropagation();
  }
}
function syncProxyFormatHelp(help) {
  const method = help.open ? "addEventListener" : "removeEventListener";
  document[method]("keydown", dismissProxyFormatHelp, true);
}
function proxyInputOptions() {
  return {
    default_scheme: $("px-proto")?.value || "http",
    input_format: $("px-format")?.value || "auto",
  };
}
function suggestGeoLabel(g, existingLabels = new Set()) {
  if (!g) return "";
  const parts = [g.country, g.city || g.region].map(x => String(x || "").trim()).filter(Boolean);
  const base = parts.join("·");
  if (!base) return "";
  if (!existingLabels.has(base)) return base;
  let seq = 2;
  while (existingLabels.has(`${base}-${String(seq).padStart(2, "0")}`)) seq++;
  return `${base}-${String(seq).padStart(2, "0")}`;
}
function showProxyDetectBanner(message, tone = "neutral") {
  const el = $("px-detect-banner");
  if (!el) return;
  if (!message) { el.hidden = true; el.innerHTML = ""; return; }
  el.hidden = false;
  if (tone === "ok" || tone === "err") el.dataset.tone = tone;
  else el.removeAttribute("data-tone");
  el.innerHTML = `<span>${esc(message)}</span><button type="button" class="ghost sm" style="min-height:22px;padding:1px 6px" onclick="showProxyDetectBanner('')">Close</button>`;
}
function filteredPoolProxies() {
  return PROXIES.filter(p => {
    if (PROXY_FILTER === "ok") return p.enabled !== false && p.status === "ok";
    if (PROXY_FILTER === "idle") return p.enabled !== false && !Number(p.used_by || 0);
    if (PROXY_FILTER === "bound") return Number(p.used_by || 0) > 0;
    if (PROXY_FILTER === "mainland") return Boolean(p.geo_checked && p.is_mainland);
    if (PROXY_FILTER === "overseas") return Boolean(p.geo_checked && !p.is_mainland);
    if (PROXY_FILTER === "issue") return p.enabled === false || ["bad", "auth_error", "blocked", "unknown"].includes(p.status);
    return true;
  });
}
function syncProxyBatchBar() {
  const validIds = new Set(PROXIES.map(p => p.id));
  for (const id of [...SELECTED_PROXY_IDS]) {
    if (!validIds.has(id)) SELECTED_PROXY_IDS.delete(id);
  }
  const bar = $("px-batch-bar");
  const cnt = $("px-sel-count");
  if (cnt) cnt.textContent = String(SELECTED_PROXY_IDS.size);
  if (bar) bar.hidden = SELECTED_PROXY_IDS.size === 0;
  const checkAll = $("px-check-all");
  if (checkAll) {
    const visible = filteredPoolProxies();
    const selVisible = visible.filter(p => SELECTED_PROXY_IDS.has(p.id)).length;
    checkAll.checked = visible.length > 0 && selVisible === visible.length;
    checkAll.indeterminate = selVisible > 0 && selVisible < visible.length;
  }
}
function setProxyPoolFilter(flt) {
  PROXY_FILTER = flt || "all";
  renderProxyPoolView();
}
function onRowProxySelect(id, checked) {
  if (checked) SELECTED_PROXY_IDS.add(Number(id));
  else SELECTED_PROXY_IDS.delete(Number(id));
  syncProxyBatchBar();
}
function toggleSelectAllProxies(checked) {
  filteredPoolProxies().forEach(p => {
    if (checked) SELECTED_PROXY_IDS.add(p.id);
    else SELECTED_PROXY_IDS.delete(p.id);
  });
  renderProxyPoolView();
}
function clearProxySelection() {
  SELECTED_PROXY_IDS.clear();
  renderProxyPoolView();
}
async function copyPoolProxyUrl(id) {
  const p = PROXIES.find(x => x.id === id);
  const text = p && (p.url_full || p.url);
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
    toast("Copied the full proxy address", "ok", 2200);
  } catch (e) {
    toast("Copy failed; you can view the full address in \"Edit\"", "err");
  }
}
function renderProxyPoolView() {
  const tb = $("proxy-table");
  if (!tb) return;
  const kpiEl = $("px-kpi-bar");
  if (kpiEl) {
    const counts = {
      all: PROXIES.length,
      ok: PROXIES.filter(p => p.enabled !== false && p.status === "ok").length,
      idle: PROXIES.filter(p => p.enabled !== false && !Number(p.used_by || 0)).length,
      bound: PROXIES.filter(p => Number(p.used_by || 0) > 0).length,
      mainland: PROXIES.filter(p => p.geo_checked && p.is_mainland).length,
      overseas: PROXIES.filter(p => p.geo_checked && !p.is_mainland).length,
      issue: PROXIES.filter(p => p.enabled === false || ["bad", "auth_error", "blocked", "unknown"].includes(p.status)).length,
    };
    const specs = [
      ["all", "All nodes", counts.all],
      ["ok", "Connection OK", counts.ok],
      ["idle", "Idle · unbound", counts.idle],
      ["bound", "Account bound", counts.bound],
      ["mainland", "Mainland node", counts.mainland],
      ["overseas", "Overseas node", counts.overseas],
      ["issue", "Untested / Abnormal", counts.issue],
    ];
    kpiEl.innerHTML = specs.map(([key, label, num]) =>
      `<button type="button" class="px-kpi-chip${PROXY_FILTER === key ? " active" : ""}" onclick="setProxyPoolFilter('${key}')"><span>${esc(label)}</span><b>${num}</b></button>`
    ).join("");
  }

  const stCls = s => s === "ok" ? "active" : ["bad", "auth_error", "blocked"].includes(s) ? "invalid" : "bare";
  const stTxt = { ok: "Connectable", bad: "Connection failed", auth_error: "Authentication failed", blocked: "Detection restricted", unknown: "Untested" };
  const geoCell = p => {
    if (!p.geo_checked) {
      return `<span class="pill bare">Not detected yet</span><div class="mut" style="font-size:11px;margin-top:3px">Click “Test” on the right to get the exit IP</div>`;
    }
    const regionBadge = p.is_mainland
      ? `<span class="pill active bare">Mainland · ${esc(p.geo_loc || "CN")}</span>`
      : `<span class="pill downloading bare" title="Overseas/HK-Macao-Taiwan exit IP, suitable for TikTok / Instagram / Twitter / Rednote; logging into domestic platforms may trigger remote-location verification">Overseas · ${esc(p.geo_loc || "Overseas")}</span>`;
    return `<div>${regionBadge}</div>` +
      (p.exit_ip ? `<div class="mut" style="font-size:11px;margin-top:3px"><code>${esc(p.exit_ip)}</code>${p.isp ? " · " + esc(p.isp) : ""}</div>` : "");
  };
  const boundCell = p => {
    const accs = Array.isArray(p.bound_accounts) ? p.bound_accounts : [];
    const count = Number(p.used_by || accs.length || 0);
    if (!count) return `<span class="pill bare">Idle · standalone</span>`;
    if (!accs.length) {
      return `<span class="pill ${count > 1 ? "pending" : "active"}">${count > 1 ? `⚠️ Shared ${count} account` : `${count}  accounts`}</span>`;
    }
    const visibleAccs = accs.slice(0, 3);
    const rest = accs.length - visibleAccs.length;
    const allNames = accs.map(a => `${(typeof PF_NAME !== "undefined" && PF_NAME[a.platform]) || a.platform} · ${a.nickname}`).join("；");
    return `<div class="px-acc-list" title="${esc(allNames)}">
      ${visibleAccs.map(a => `<span class="px-acc-chip"><small>${esc((typeof PF_NAME !== "undefined" && PF_NAME[a.platform]) || a.platform)}</small>${esc(a.nickname)}</span>`).join("")}
      ${rest > 0 ? `<span class="pill bare">+${rest}</span>` : ""}
      ${p.same_platform_shared ? `<span class="pill pending bare" title="Multiple accounts on the same platform share this proxy; use one dedicated proxy per account whenever possible">⚠️ Shared on same platform</span>` : ""}
    </div>`;
  };

  const rows = filteredPoolProxies();
  if (!PROXIES.length) {
    tb.querySelector("tbody").innerHTML = empty(5, "Proxy pool is empty", "i-shield", "Paste URLs above to add quickly, or click 'Bulk Import' in the top-right corner");
  } else if (!rows.length) {
    tb.querySelector("tbody").innerHTML = `<tr><td colspan="5"><div class="empty"><div class="empty-t">No nodes under the current filter</div><div class="empty-sub"><button type="button" class="ghost sm" onclick="setProxyPoolFilter('all')">View all nodes (${PROXIES.length})</button></div></div></td></tr>`;
  } else {
    tb.querySelector("tbody").innerHTML = rows.map(p => {
      const testing = PROXY_TESTING_IDS.has(p.id);
      const checked = SELECTED_PROXY_IDS.has(p.id);
      const scheme = String(p.scheme || (String(p.url || "").split("://")[0]) || "http").toUpperCase();
      const autoHint = !p.label && p.geo_checked ? suggestGeoLabel(p) : "";
      const titleHtml = p.label
        ? `<b>${esc(p.label)}</b>`
        : `<span class="mut"><b>${esc(autoHint || p.host_port || "(Untitled)")}</b> <small>(No note)</small></span>`;
      return `<tr>
        <td><input type="checkbox" ${checked ? "checked" : ""} onchange="onRowProxySelect(${p.id}, this.checked)" aria-label="Select proxy ${esc(p.label || p.url)}"></td>
        <td>
          <div class="px-node-head">
            ${titleHtml}
            <span class="pxp-proto">${esc(scheme)}</span>
            <span class="pill ${stCls(p.status)}">${stTxt[p.status] || p.status}</span>
            ${p.enabled === false ? '<span class="pill bare">Disabled</span>' : ""}
          </div>
          <div class="px-node-sub">
            <code>${esc(p.url)}</code>
            ${p.user_hint ? `<span class="px-user-hint" title="First and last characters of the auth username (password masked), used to distinguish channels under the same gateway">Account ${esc(p.user_hint)}</span>` : ""}
            <button type="button" class="ghost sm px-mini-copy" onclick="copyPoolProxyUrl(${p.id})" title="Copy the full proxy address including credentials">Copy</button>
          </div>
          ${p.note ? `<div class="mut" style="font-size:11px;margin-top:3px">${esc(p.note)}</div>` : ""}
        </td>
        <td>${geoCell(p)}</td>
        <td>${boundCell(p)}</td>
        <td class="acttd">
          <button class="ghost sm" ${testing ? "disabled" : ""} onclick="testPoolProxy(${p.id})">${testing ? "Testing…" : "Test"}</button>
          <button class="ghost sm" onclick="editPoolProxy(${p.id})">Edit</button>
          <button class="ghost sm" onclick="togglePoolProxy(${p.id},${p.enabled})">${p.enabled ? "Disable" : "Enable"}</button>
          <button class="ghost sm danger" onclick="delPoolProxy(${p.id},${p.used_by})">${ic("i-trash")}Delete</button>
        </td>
      </tr>`;
    }).join("");
  }
  syncProxyBatchBar();
}
async function refreshProxies() {
  const tb = $("proxy-table"); if (!tb) return;
  let rows = [];
  try { rows = await api("/api/proxies"); } catch (e) { return; }
  PROXIES = rows;
  renderProxyPoolView();
}
async function detectProxy() {
  const raw = $("px-url").value.trim();
  if (!raw) { toast("Please enter the proxy address first", "err"); $("px-url").focus(); return; }
  const btn = $("px-btn-detect") || (typeof event !== "undefined" && event?.target?.closest?.("button"));
  const oldHtml = btn ? btn.innerHTML : "";
  if (btn) { btn.disabled = true; btn.textContent = "Checking…"; }
  showProxyDetectBanner("Auto-detecting HTTP / SOCKS5 protocol and looking up exit IP location…");
  try {
    const r = await api("/api/proxies/detect", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: raw, ...proxyInputOptions() }) });
    if (!r.ok) {
      showProxyDetectBanner("Check failed: " + (r.error || "Connection failed"), "err");
      return;
    }
    if ($("px-proto") && (r.scheme === "http" || r.scheme === "socks5")) $("px-proto").value = r.scheme;
    $("px-url").value = r.recommend;
    if ($("px-format")) $("px-format").value = "auto";
    if (typeof csSyncAll === "function") csSyncAll();
    LAST_DETECT = { url: r.recommend, geo: r.geo || null };
    if (r.geo && $("px-label") && !$("px-label").value.trim()) {
      const existing = new Set(PROXIES.map(x => x.label).filter(Boolean));
      $("px-label").value = suggestGeoLabel(r.geo, existing) || "Node verified";
    }
    const tag = r.scheme.toUpperCase() + (r.auth === "required" ? " · Includes verification" : " · Password-free");
    showProxyDetectBanner(`✓ Connection OK (${tag}）${r.geo_text ? " · " + r.geo_text : ""} — Click \"Add to proxy pool\" to save`, "ok");
    if (!r.browser_ok && r.note) toast("⚠️ " + r.note, "err", 8000);
  } catch (e) {
    showProxyDetectBanner("Detection failed: " + e.message, "err");
  } finally {
    if (btn) { btn.disabled = false; btn.innerHTML = oldHtml; }
  }
}
async function addProxy() {
  const url = $("px-url").value.trim();
  if (!url) { toast("Please paste a proxy address first", "err"); $("px-url").focus(); return; }
  const matchedDetect = (LAST_DETECT && LAST_DETECT.url === url) ? LAST_DETECT : null;
  const geo = matchedDetect ? matchedDetect.geo : null;
  const existingLabels = new Set(PROXIES.map(x => x.label).filter(Boolean));
  let label = $("px-label").value.trim();
  if (!label && geo) label = suggestGeoLabel(geo, existingLabels);
  const note = $("px-note") ? $("px-note").value.trim() : "";
  try {
    const created = await api("/api/proxies", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url, label, note, geo, ...proxyInputOptions() }) });
    $("px-url").value = "";
    $("px-label").value = "";
    if ($("px-note")) $("px-note").value = "";
    LAST_DETECT = null;
    showProxyDetectBanner("");
    toast("Added to proxy pool" + (!geo ? ", auto-detecting exit node in the background…" : ""), "ok");
    await refreshProxies();
    // If 'Detect & identify' wasn't clicked beforehand, auto-probe exit IP and region once after adding (and fill the region into the note if it's empty)
    if (created && created.id && !geo) {
      runConcurrentProxyTests([created.id], { autoNameUnnamed: !label, quiet: true });
    }
  } catch (e) { toast("Add failed:" + e.message, "err"); }
}
async function delPoolProxy(id, used) {
  if (!await uiConfirm({ title: "Delete proxy node", okText: "Confirm deletion", danger: true,
    message: "Are you sure you want to remove this node from the proxy pool?" + (used ? `\n⚠️ There are currently ${used}  accounts are currently using this proxy. After deletion, please promptly check the proxy settings of these accounts.` : "") })) return;
  try {
    const res = await api("/api/proxies/" + id, { method: "DELETE" });
    SELECTED_PROXY_IDS.delete(id);
    toast("Removed from proxy pool", "ok");
    if (res && res.warning) setTimeout(() => toast("⚠️ " + res.warning, "info", 6500), 260);
    refreshProxies(); refreshAccounts();
  } catch (e) { toast("Failed to delete:" + e.message, "err"); }
}
async function editPoolProxy(id) {
  const p = PROXIES.find(x => x.id === id);
  if (!p) return;
  let detectedGeo = null;
  const saved = await new Promise(resolve => {
    _uiResolve = resolve; _uiCancelVal = null;
    const body = $("ui-body");
    const canSuggest = Boolean(p.country || p.city || p.region);
    body.innerHTML = `
      <div class="stack" style="gap:12px">
        <div class="form-field">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px">
            <label for="pxe-label" style="margin:0;color:var(--mut);font-size:12px;font-weight:550">Node notes</label>
            ${canSuggest ? `<button type="button" class="ghost sm" id="pxe-auto-lbl" style="min-height:22px;padding:1px 8px;font-size:11px">Generate based on current location</button>` : ""}
          </div>
          <input id="pxe-label" value="${esc(p.label || "")}" placeholder="e.g. US static-01 / Residential - Shenzhen, Guangdong">
        </div>
        <div class="form-field">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px">
            <label for="pxe-url" style="margin:0;color:var(--mut);font-size:12px;font-weight:550">Proxy address (changes auto-sync to bound accounts)</label>
            <button type="button" class="ghost sm" id="pxe-toggle-eye" style="min-height:22px;padding:1px 8px;font-size:11px">Show full credentials</button>
          </div>
          <div class="pxp-custom-row">
            <input id="pxe-url" type="password" value="${esc(p.url_full || "")}" placeholder="http://user:pass@host:port or socks5://host:port" autocomplete="off" spellcheck="false">
            <button type="button" class="ghost sm" id="pxe-detect">${ic("i-network")}Check connectivity</button>
          </div>
          <div id="pxe-detect-msg" class="pxp-detect-msg" style="margin-top:8px">${p.geo_checked ? `Current recorded exit: ${esc(p.exit_ip || "-")} · ${esc(p.geo_loc || "Unknown")}` : "Exit IP not recorded yet; click \"Check Connectivity\" to verify"}</div>
        </div>
        <div class="form-field">
          <label for="pxe-note">Additional notes (optional)</label>
          <input id="pxe-note" value="${esc(p.note || "")}" placeholder="e.g., dedicated static residential / expires 2026-12 / for TikTok main account">
        </div>
        <label class="pxp-save-chk" style="padding-top:2px">
          <input type="checkbox" id="pxe-enabled" ${p.enabled !== false ? "checked" : ""}>
          <span>Enable this node (allows it to participate in auto-assignment and health scheduling)</span>
        </label>
      </div>`;

    const urlInp = $("pxe-url");
    const lblInp = $("pxe-label");
    const eyeBtn = $("pxe-toggle-eye");
    const detBtn = $("pxe-detect");
    const detMsg = $("pxe-detect-msg");
    const autoLblBtn = $("pxe-auto-lbl");
    if (autoLblBtn) {
      autoLblBtn.onclick = () => {
        const existing = new Set(PROXIES.filter(x => x.id !== id).map(x => x.label).filter(Boolean));
        lblInp.value = suggestGeoLabel(detectedGeo || p, existing) || lblInp.value;
      };
    }
    if (eyeBtn && urlInp) {
      eyeBtn.onclick = () => {
        const hidden = urlInp.type === "password";
        urlInp.type = hidden ? "text" : "password";
        eyeBtn.textContent = hidden ? "Hide credentials" : "Show full credentials";
      };
    }
    if (detBtn && urlInp && detMsg) {
      detBtn.onclick = async () => {
        const raw = urlInp.value.trim();
        if (!raw) { detMsg.dataset.tone = "err"; detMsg.textContent = "Please enter the proxy address first"; urlInp.focus(); return; }
        detBtn.disabled = true; const old = detBtn.innerHTML; detBtn.textContent = "Checking…";
        detMsg.removeAttribute("data-tone"); detMsg.textContent = "Checking protocol connectivity and exit IP location…";
        try {
          const r = await api("/api/proxies/detect", {
            method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: raw }) });
          if (!r.ok) { detMsg.dataset.tone = "err"; detMsg.textContent = "Check failed: " + (r.error || "Connection failed"); return; }
          urlInp.value = r.recommend || raw;
          detectedGeo = r.geo || null;
          if (!lblInp.value.trim() && r.geo) {
            const existing = new Set(PROXIES.filter(x => x.id !== id).map(x => x.label).filter(Boolean));
            lblInp.value = suggestGeoLabel(r.geo, existing);
          }
          detMsg.dataset.tone = "ok";
          detMsg.textContent = `✓ Connection OK (${String(r.scheme || "").toUpperCase()}）${r.geo_text ? " · " + r.geo_text : ""}`;
        } catch (e) {
          detMsg.dataset.tone = "err"; detMsg.textContent = "Detection failed: " + e.message;
        } finally { detBtn.disabled = false; detBtn.innerHTML = old; }
      };
    }
    _uiGetVal = () => ({
      label: $("pxe-label").value.trim(),
      url: $("pxe-url").value.trim(),
      note: $("pxe-note").value.trim(),
      enabled: $("pxe-enabled").checked,
    });
    _uiOpen("Edit proxy node", p.used_by ? `Currently linked ${p.used_by}  accounts; the latest configuration will be synced automatically after saving.` : "You can modify the note, proxy address, credentials, or enabled status at the same time.", {
      okText: "Save changes",
      wide: true,
      icon: "i-edit",
      submit: async val => {
        if (!val.url) uiEditorError("Proxy address cannot be empty", "pxe-url");
        await api("/api/proxies/" + id, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...val, geo: detectedGeo }),
        });
      },
    });
  });
  if (!saved) return;
  toast("Proxy nodes updated", "ok");
  refreshProxies();
  refreshAccounts();
  window.dispatchEvent(new Event("creatorhub:matrix:refresh"));
}
async function togglePoolProxy(id, enabled) {
  try {
    await api("/api/proxies/" + id, {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled: !enabled }) });
    refreshProxies(); refreshAccounts();
  } catch (e) { toast("Operation failed:" + e.message, "err"); }
}
async function runConcurrentProxyTests(ids, { autoNameUnnamed = false, quiet = false, triggerBtn = null } = {}) {
  const targetIds = [...new Set(ids.map(Number).filter(Boolean))];
  if (!targetIds.length) return { okCount: 0, failCount: 0 };
  targetIds.forEach(id => PROXY_TESTING_IDS.add(id));
  renderProxyPoolView();
  const oldHtml = triggerBtn ? triggerBtn.innerHTML : "";
  if (triggerBtn) triggerBtn.disabled = true;
  let done = 0, okCount = 0, failCount = 0;
  const syncProgress = () => {
    if (triggerBtn) triggerBtn.textContent = `Testing ${done}/${targetIds.length}…`;
  };
  syncProgress();
  const queue = [...targetIds];
  const existingLabels = new Set(PROXIES.map(x => x.label).filter(Boolean));
  const worker = async () => {
    while (queue.length) {
      const pid = queue.shift();
      try {
        const r = await api("/api/proxies/" + pid + "/test", { method: "POST" });
        if (r.ok) okCount++; else failCount++;
        const row = PROXIES.find(x => x.id === pid);
        if (row) {
          row.status = r.ok ? "ok" : "bad";
          if (r.geo) {
            row.exit_ip = r.geo.ip || row.exit_ip || "";
            row.country = r.geo.country || row.country || "";
            row.region = r.geo.region || row.region || "";
            row.city = r.geo.city || row.city || "";
            row.isp = r.geo.isp || row.isp || "";
            row.geo_loc = [row.country, row.region, row.city].filter(Boolean).join(" · ");
            row.geo_checked = Boolean(row.exit_ip || row.country);
            if (typeof isMainlandGeoClient === "function") {
              row.is_mainland = isMainlandGeoClient(row.country, row.region, row.city);
            }
            if (autoNameUnnamed && !row.label) {
              const newLabel = suggestGeoLabel(r.geo, existingLabels);
              if (newLabel) {
                existingLabels.add(newLabel);
                row.label = newLabel;
                await api("/api/proxies/" + pid, {
                  method: "PUT", headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ label: newLabel }),
                }).catch(() => {});
              }
            }
          }
        }
      } catch (e) {
        failCount++;
      } finally {
        done++;
        PROXY_TESTING_IDS.delete(pid);
        syncProgress();
        renderProxyPoolView();
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(3, targetIds.length) }, () => worker()));
  if (triggerBtn) { triggerBtn.disabled = false; triggerBtn.innerHTML = oldHtml; }
  await refreshProxies();
  if (!quiet) {
    toast(`Detection complete: can connect to ${okCount}  ${failCount ? ` · Failed ${failCount} ` : ""}`, failCount && !okCount ? "err" : "ok");
  }
  return { okCount, failCount };
}
async function testPoolProxy(id) {
  if (PROXY_TESTING_IDS.has(id)) return;
  PROXY_TESTING_IDS.add(id);
  renderProxyPoolView();
  try {
    const r = await api("/api/proxies/" + id + "/test", { method: "POST" });
    toast((r.ok ? "Connection available ✓ " : "Check failed ✗ ") + (r.geo_text || r.detail || ""), r.ok ? "ok" : "err");
  } catch (e) {
    toast("Test failed:" + e.message, "err");
  } finally {
    PROXY_TESTING_IDS.delete(id);
    refreshProxies();
  }
}
async function testAllProxies() {
  if (!PROXIES.length) { toast("Proxy pool is empty; add nodes first", "info"); return; }
  const targets = filteredPoolProxies();
  const list = targets.length ? targets : PROXIES;
  await runConcurrentProxyTests(list.map(p => p.id), { triggerBtn: $("px-btn-test-all") });
}
async function batchTestPoolProxies() {
  const ids = [...SELECTED_PROXY_IDS];
  if (!ids.length) return;
  await runConcurrentProxyTests(ids, { triggerBtn: typeof event !== "undefined" ? event?.target?.closest?.("button") : null });
}
async function batchAutoNameProxies() {
  const targets = PROXIES.filter(p => SELECTED_PROXY_IDS.has(p.id) && !p.label && p.geo_checked);
  if (!targets.length) {
    toast("All selected nodes already have notes, or their locations haven't been detected yet (run a batch test first)", "info");
    return;
  }
  const usedLabels = new Set(PROXIES.map(x => x.label).filter(Boolean));
  let updated = 0;
  for (const p of targets) {
    const nextLbl = suggestGeoLabel(p, usedLabels);
    if (!nextLbl) continue;
    usedLabels.add(nextLbl);
    try {
      await api("/api/proxies/" + p.id, {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ label: nextLbl }) });
      updated++;
    } catch (e) {}
  }
  toast(`Automatically named by location ${updated}  nodes`, "ok");
  refreshProxies();
}
async function batchTogglePoolProxies(enabled) {
  const ids = [...SELECTED_PROXY_IDS];
  if (!ids.length) return;
  let count = 0;
  for (const id of ids) {
    try {
      await api("/api/proxies/" + id, {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ enabled: !!enabled }) });
      count++;
    } catch (e) {}
  }
  toast(`Batch $ completed{enabled ? "Enable" : "Disable"} ${count}  nodes`, "ok");
  refreshProxies(); refreshAccounts();
}
async function batchDeletePoolProxies() {
  const rows = PROXIES.filter(p => SELECTED_PROXY_IDS.has(p.id));
  if (!rows.length) return;
  const boundTotal = rows.reduce((s, p) => s + Number(p.used_by || 0), 0);
  if (!await uiConfirm({
    title: `Bulk delete proxies (total ${rows.length} items)`,
    okText: "Confirm batch delete",
    danger: true,
    message: `Are you sure you want to remove the selected $ from the proxy pool?{rows.length}  nodes?` + (boundTotal ? `\n⚠️ Of which $ are linked{boundTotal}  accounts reference it. After deletion, please check the proxy settings of the related accounts.` : ""),
  })) return;
  let deleted = 0;
  for (const p of rows) {
    try {
      await api("/api/proxies/" + p.id, { method: "DELETE" });
      SELECTED_PROXY_IDS.delete(p.id);
      deleted++;
    } catch (e) {}
  }
  toast(`Deleted ${deleted}  proxy nodes`, "ok");
  refreshProxies(); refreshAccounts();
}
async function importProxies() {
  const defaults = proxyInputOptions();
  let importRes = null;
  const result = await new Promise(resolve => {
    _uiResolve = resolve; _uiCancelVal = null;
    const body = $("ui-body");
    body.innerHTML = `
      <div class="stack" style="gap:12px">
        <div class="form-grid" style="grid-template-columns:1fr 1.3fr;gap:10px">
          <div class="form-field">
            <label for="pxi-proto">Defaults to this protocol when no scheme is specified</label>
            <select id="pxi-proto">
              <option value="http"${defaults.default_scheme === "http" ? " selected" : ""}>HTTP</option>
              <option value="socks5"${defaults.default_scheme === "socks5" ? " selected" : ""}>SOCKS5</option>
            </select>
          </div>
          <div class="form-field">
            <label for="pxi-format">Account:password separator format</label>
            <select id="pxi-format">
              <option value="auto"${defaults.input_format === "auto" ? " selected" : ""}>Auto-detect (recommended)</option>
              <option value="host_colon">Host:Port:Username:Password</option>
              <option value="host_csv">Host,Port,Username,Password</option>
              <option value="host_at">Host:Port@Username:Password</option>
              <option value="auth_colon">Username:Password:Host:Port</option>
              <option value="auth_at">Username:Password@Host:Port</option>
              <option value="host_hash">Host:Port##Username##Password</option>
            </select>
          </div>
        </div>
        <div class="form-field">
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px">
            <label for="pxi-text" style="margin:0;color:var(--mut);font-size:12px;font-weight:550">Paste a proxy list (one per line, optionally \"label | address\")</label>
            <span class="mut" id="pxi-count" style="font-size:11.5px">Pending paste</span>
          </div>
          <textarea id="pxi-text" rows="7" spellcheck="false" style="font-family:var(--mono);font-size:12px" placeholder="US static-01 | socks5://user:pass@us.example.com:1080&#10;proxy.example.com:8080:USER:TOKEN&#10;proxy.example.com,8080,USER,TOKEN"></textarea>
        </div>
        <label class="pxp-save-chk">
          <input type="checkbox" id="pxi-autotest" checked>
          <span>After import, automatically check connectivity and location concurrently (and auto-name nodes with empty remarks by region)</span>
        </label>
      </div>`;
    enhanceSelect($("pxi-proto"));
    enhanceSelect($("pxi-format"));
    const txt = $("pxi-text"), cnt = $("pxi-count");
    txt.addEventListener("input", () => {
      const n = txt.value.split(/\r?\n/).map(l => l.trim()).filter(l => l && !l.startsWith("#")).length;
      cnt.textContent = n ? `Identified ${n} rows pending import` : "Pending paste";
    });
    _uiGetVal = () => ({
      text: txt.value,
      default_scheme: $("pxi-proto").value,
      input_format: $("pxi-format").value,
      autoTest: $("pxi-autotest").checked,
    });
    _uiOpen("Bulk import proxies", "Auto-validates format and filters duplicate nodes in the pool; lines already prefixed with http:// or socks5:// keep their original protocol.", {
      okText: "Start import",
      wide: true,
      icon: "i-plus",
      busyText: "Importing",
      noticeText: "",
      submit: async payload => {
        if (!payload.text.trim()) uiEditorError("Please paste at least one proxy entry first", "pxi-text");
        importRes = await api("/api/proxies/import", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            text: payload.text,
            default_scheme: payload.default_scheme,
            input_format: payload.input_format,
          }),
        });
      },
    });
  });
  if (!result || !importRes) return;
  let msg = `Import complete: added ${importRes.added} items`;
  if (importRes.skipped) msg += ` · Duplicate skip ${importRes.skipped} items`;
  if (importRes.invalid) msg += ` · Invalid format ${importRes.invalid} items`;
  toast(msg, importRes.added ? "ok" : "info");
  if (importRes.invalid_samples?.length) toast(importRes.invalid_samples.join("\n"), "err", 10000);
  await refreshProxies();
  if (result.autoTest && Array.isArray(importRes.added_ids) && importRes.added_ids.length) {
    runConcurrentProxyTests(importRes.added_ids, { autoNameUnnamed: true, triggerBtn: $("px-btn-test-all") });
  }
}
async function assignAllProxies() {
  const poolTargets = (ALL_ACCOUNTS && ALL_ACCOUNTS.length) ? ALL_ACCOUNTS : ACCOUNTS;
  const noProxy = poolTargets.filter(a => !a.has_proxy).length;
  if (!noProxy) { toast("All accounts have proxies configured", "info"); return; }
  if (!await uiConfirm({ title: "Batch assign proxies", message: `will be ${noProxy}  accounts without a configured proxy will be auto-assigned from the pool (preferring idle, dedicated, region-matched nodes; when pool capacity is insufficient, the least-occupied ones are reused). Continue?` })) return;
  const btn = typeof event !== "undefined" ? event?.target?.closest?.("button") : null;
  const oldHtml = btn ? btn.innerHTML : "";
  if (btn) { btn.disabled = true; btn.textContent = "Assigning…"; }
  try {
    const r = await api("/api/accounts/assign-proxies-all", { method: "POST" });
    let msg = `Done for ${r.assigned}  accounts assigned proxies`;
    if (r.unassigned) msg += `, $ still remaining{r.unassigned}  not assigned`;
    toast(msg, r.unassigned ? "info" : "ok");
    if (r.warning) setTimeout(() => toast("⚠️ " + r.warning, "info", 7000), 280);
    refreshAccounts(); refreshProxies();
    window.dispatchEvent(new Event("creatorhub:matrix:refresh"));
  } catch (e) { toast("Assignment failed: " + e.message, "err"); }
  finally { if (btn) { btn.disabled = false; btn.innerHTML = oldHtml; } }
}
async function testProxy(id) {
  const btn = evtBtn();
  await withBusy(btn, "Testing", async () => {
    try {
      const r = await api("/api/accounts/" + id + "/test-proxy", { method: "POST" });
      toast((r.ok ? "Proxy available ✓ " : "Proxy unavailable ✗ ") + (r.detail || ""), r.ok ? "ok" : "err");
    } catch (e) { toast("Test failed:" + e.message, "err"); }
  });
  refreshAccounts();
  window.dispatchEvent(new Event("creatorhub:matrix:refresh"));
}
async function relogin(id, scope = "auto") {
  const btn = evtBtn();
  await withBusy(btn, "Starting", async () => {
    try {
      const res = await api("/api/accounts/" + id + "/relogin/start?scope=" + encodeURIComponent(scope), { method: "POST" });
      const label = res.login_scope === "creator" ? "Creator platform" : "Main site reading";
      toast("Opened" + label + "Browser window, please scan the QR code to log in to this account", "info");
      pollReloginTask(res.task_id);
    } catch (e) { toast("Failed to start:" + e.message, "err"); }
  });
}
function pollReloginTask(tid) {
  let t = null;
  let persistedShown = false;
  const tick = async () => {
    try {
      const r = await api("/api/login/browser/poll?task_id=" + tid);
      if (r.status === "persisted" && !persistedShown) {
        persistedShown = true;
        toast("QR scan confirmed, verifying login state", "info");
        refreshAccounts();
        window.dispatchEvent(new Event("creatorhub:matrix:refresh"));
      } else if (r.status === "confirmed") {
        clearTimeout(t);
        if (r.profile_status === "invalid") {
          toast("Login verification failed, please scan the QR code again", "err");
        } else {
          const suffix = ["error", "deferred"].includes(r.profile_status) ? "(Profiles can be refreshed later)" : "";
          toast("Re-login successful " + (r.nickname || "") + suffix, r.profile_status === "error" ? "info" : "ok");
          const pxWarn = r.warning || r.environment?.proxy_warning || "";
          if (pxWarn) setTimeout(() => toast("⚠️ " + pxWarn, "info", 6500), 320);
        }
        refreshAccounts();
        window.dispatchEvent(new Event("creatorhub:matrix:refresh"));
        return;
      } else if (r.status === "expired") {
        clearTimeout(t); toast("Login timed out, please try again", "err"); return;
      } else if (r.status === "error") {
        clearTimeout(t); toast("Error:" + (r.error || ""), "err"); return;
      }
      t = setTimeout(tick, 600);
    } catch (e) { clearTimeout(t); }
  };
  tick();
}
async function delAccount(id) {
  const a = findAnyAccount(id);
  const warn = a && a.monitor_count > 0 ? `\nAssociated ${a.monitor_count}  profile post monitors will also be paused.` : "";
  if (!await uiConfirm({ title: "Delete account", message: "Deleting this account will cancel pending tasks, disable associated rules, and clean up the dedicated login environment; historical content is retained. Ongoing operations must finish first." + warn, okText: "Delete and stop linked tasks", danger: true })) return;
  try {
    const result = await api("/api/accounts/" + id, { method: "DELETE" });
    toast(`Account deleted, cancelled ${result.canceled_tasks || 0}  tasks, pause ${(result.disabled_rules || 0) + (result.disabled_monitors || 0)} rules/monitors`, "ok", 6000);
    if (result.profile_cleanup_error) toast(result.profile_cleanup_error, "info", 7000);
    refreshAccounts(); refreshMonitors(); refreshCommentRules(); refreshCommentTasks(); refreshPublish();
    window.dispatchEvent(new Event("creatorhub:matrix:refresh"));
  }
  catch (e) { toast("Failed to delete:" + e.message, "err"); }
}

// ─── API compatibility matrix / multi-account environment isolation ───
let TRANSPORT_MATRIX = null;
function transportModeLabel(mode) {
  return ({ api: "Direct API connection", browser: "Browser", hybrid: "API → Browser fallback",
    auto: "Native protocol first", protocol: "Native protocol only",
    manual: "Manual draft", unavailable: "Currently unavailable", deferred: "Deferred" })[mode] || mode || "Unknown";
}
function transportModeTag(mode) {
  const safe = ["api", "browser", "hybrid", "manual", "unavailable", "deferred"].includes(mode) ? mode : "manual";
  return `<span class="transport-mode ${safe}">${esc(transportModeLabel(mode))}</span>`;
}
function transportSupportTag(enabled, label) {
  return enabled
    ? `<span class="pill done bare">${esc(label)}Available</span>`
    : `<span class="pill skipped bare">${esc(label)}—</span>`;
}
function transportRoute(platform, operation) {
  return TRANSPORT_MATRIX?.rows?.find(row => row.platform === platform && row.operation === operation) || null;
}
function transportSourceSuffix(source) {
  const labels = { api: "Direct API connection", web_api: "Direct API connection", browser: "Browser",
    browser_fallback: "Browser fallback", api_browser_context: "Browser context API" };
  return labels[source] ? ` · ${labels[source]}` : "";
}
function renderTransportMatrix(data) {
  const body = $("transport-matrix-body"), isolation = $("transport-isolation-body");
  if (!body || !isolation) return;
  const platformNames = { douyin: "Douyin", xhs: "Xiaohongshu", rednote: "Overseas Rednote", kuaishou: "Kuaishou", shipinhao: "Channels", tiktok: "TikTok", bilibili: "Bilibili", instagram: "Instagram", twitter: "Twitter", facebook: "Facebook", youtube: "YouTube" };
  const rows = Array.isArray(data?.rows) ? data.rows : [];
  body.innerHTML = rows.length ? rows.map(row => `<tr>
    <td><b>${esc(platformNames[row.platform] || row.platform)}</b></td>
    <td>${esc(row.label || row.operation)}</td>
    <td>${transportSupportTag(!!row.api, "API")}</td>
    <td>${transportSupportTag(!!row.browser, "Browser")}</td>
    <td>${transportModeTag(row.effective_mode)}${row.configured_mode !== row.effective_mode ? `<div class="isolation-note">Config: ${esc(transportModeLabel(row.configured_mode))}</div>` : ""}</td>
    <td>${esc(row.reason || row.note || (row.fallback === "browser_on_confirmed_failure" ? "Roll back on definite failure; if uncertain, write the result and don't retry" : "—"))}${row.platform === "shipinhao" && row.requires_channels_cdp ? `<div class="isolation-note"><a class="channels-inline-jump" href="#channels-protocol-card" onclick="event.preventDefault();openChannelsProtocolSettings()">${data?.settings?.channels_cdp_ready ? "Manage local WeChat channels →" : "Go configure the local WeChat channel →"}</a></div>` : ""}</td>
  </tr>`).join("") : empty(6, "No compatible matrix yet", "i-info");
  const accounts = Array.isArray(data?.accounts) ? data.accounts : [];
  isolation.innerHTML = accounts.length ? accounts.map(account => {
    const badge = (ok, yes, no) => `<span class="pill ${ok ? "done" : "pending"} bare">${esc(ok ? yes : no)}</span>`;
    return `<tr>
      <td><b>${esc(account.nickname || `Account #${account.account_id}`)}</b><div class="isolation-note">${esc(platformNames[account.platform] || account.platform)} · #${Number(account.account_id) || "-"}</div></td>
      <td>${badge(account.profile_isolated, "Standalone", "Missing/Duplicate")}</td>
      <td><div class="isolation-stack">${badge(account.credential_isolated, "Independent login sessions", "Login state pending check")}${badge(account.api_session_isolated, "Independent sessions", "Shared sessions")}${badge(account.api_environment_aligned, "Parameters aligned", "Parameters not aligned")}</div></td>
      <td>${badge(account.network_isolated, "Dedicated proxy", account.network_scope || "Shared exit")}</td>
      <td><code>${esc(account.environment_id || "-")}</code>${account.warnings?.length ? `<div class="isolation-note">${account.warnings.map(esc).join("；")}</div>` : ""}</td>
    </tr>`;
  }).join("") : empty(5, "No accounts added yet", "i-user");
}
async function refreshTransportMatrix() {
  const status = $("transport-matrix-status");
  try {
    const data = await api("/api/settings/transport-matrix");
    TRANSPORT_MATRIX = data;
    renderTransportMatrix(data);
    globalThis.CreatorHubEngineSettings?.syncPlatforms?.(data?.accounts);
    if (status) status.textContent = `Checked ${data.rows?.length || 0} capabilities, ${data.accounts?.length || 0}  account environments`;
    return data;
  } catch (error) {
    if (status) status.textContent = "Failed to read compatibility matrix:" + error.message;
    return null;
  }
}
globalThis.CreatorHubTransportMatrix = { load: refreshTransportMatrix, route: transportRoute };

// ─── Download & unified AI copy settings ───
let AI_CONFIG_STATE = null;
let AI_CHANNELS_STATE = { active_channel_id: "default", channels: [] };
let AI_CUSTOM_PRESETS = [];
let AI_ALL_PRESETS = [];

const AI_PROTO_LABELS = {
  openai_compatible: "Chat Completions",
  openai_responses: "OpenAI Responses",
  anthropic: "Anthropic Messages",
};

function openAiChannelsManager() {
  window.dispatchEvent(new Event("creatorhub:assistant:open-settings"));
}
function openAiSettingsSection() {
  if (typeof switchTab === "function") switchTab("settings", true);
  globalThis.CreatorHubWorkbench?.showSection?.("settings", "ai");
}
function openEngineSettingsSection(focusFieldId = "") {
  if (typeof switchTab === "function") switchTab("settings", true);
  globalThis.CreatorHubWorkbench?.showSection?.("settings", "engine");
  if (focusFieldId) {
    setTimeout(() => {
      const el = $(focusFieldId);
      if (!el) return;
      for (let d = el.closest("details"); d; d = d.parentElement?.closest("details")) d.open = true;
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 140);
  }
}
function _aiSelectedChannel() {
  const cid = $("ai-channel-id")?.value || AI_CHANNELS_STATE.active_channel_id || "default";
  return (AI_CHANNELS_STATE.channels || []).find(c => c.id === cid) || null;
}
function populateAiChannelSelectors(selectedId = "") {
  const sel = $("ai-channel-id");
  if (!sel) return;
  const channels = AI_CHANNELS_STATE.channels || [];
  const active = channels.find(c => c.id === AI_CHANNELS_STATE.active_channel_id);
  const activeHint = active
    ? `${active.display_name}${active.model ? `（${active.model}）` : "(No model configured)"}`
    : "Default channel";
  const opts = [`<option value="">Follow AI assistant's current channel · ${esc(activeHint)}</option>`];
  channels.forEach(c => {
    const status = c.configured ? (AI_PROTO_LABELS[c.provider] || c.provider) : "Configuration incomplete";
    opts.push(`<option value="${esc(c.id)}">${esc(c.display_name)} · ${esc(c.model || "No model selected")}（${esc(status)}）</option>`);
  });
  sel.innerHTML = opts.join("");
  if (selectedId && [...sel.options].some(o => o.value === selectedId)) sel.value = selectedId;
  else sel.value = "";
  onAiChannelChange();
}
function onAiChannelChange() {
  const ch = _aiSelectedChannel();
  const dl = $("ai-channel-models-datalist");
  if (dl) {
    const models = ch?.models || [];
    dl.innerHTML = models.map(m => `<option value="${esc(m.id)}">${esc(m.name && m.name !== m.id ? `${m.name} (${m.id})` : m.id)}</option>`).join("");
  }
  const help = $("ai-channel-help");
  if (help) {
    if (!ch) {
      help.textContent = "No available shared channels. Click \"Add/Edit Channel\" in the top right to configure a model channel in the AI assistant first.";
    } else if (!ch.configured) {
      help.textContent = `Current channel "${ch.display_name}" has no API endpoint or model ID configured yet; please complete and save it in AI Assistant model settings first.`;
    } else {
      help.textContent = `Currently pointing to: ${ch.display_name} · ${AI_PROTO_LABELS[ch.provider] || ch.provider} · Default model ${ch.model}。`;
    }
  }
  syncAiStatusBanner();
  csSyncAll();
}
function populateAiPresetSelect(selectedId = "") {
  const sel = $("ai-default-preset");
  if (!sel) return;
  sel.innerHTML = (AI_ALL_PRESETS || []).map(p =>
    `<option value="${esc(p.id)}">${esc(p.name)}${p.builtin ? "" : "(Custom)"}</option>`
  ).join("");
  if (selectedId && [...sel.options].some(o => o.value === selectedId)) sel.value = selectedId;
  onAiPresetChange();
}
function onAiPresetChange() {
  const pid = $("ai-default-preset")?.value || "natural_cn";
  const preset = (AI_ALL_PRESETS || []).find(p => p.id === pid);
  const desc = $("ai-preset-desc");
  if (desc && preset) {
    desc.textContent = `${preset.description || preset.style_prompt.slice(0, 80)}(Suggested ≤${preset.max_chars}  chars; each rule can override individually)`;
  }
}
function onAiSourceChange() {
  const isCustom = Boolean($("ai-source-custom")?.checked);
  if ($("ai-panel-channel")) $("ai-panel-channel").hidden = isCustom;
  if ($("ai-panel-custom")) $("ai-panel-custom").hidden = !isCustom;
  syncAiStatusBanner();
  csSyncAll();
}
function onAiProxyModeChange() {
  const mode = $("ai-proxy-mode")?.value || "direct";
  const wrap = $("ai-proxy-url-wrap");
  if (wrap) wrap.hidden = mode !== "custom";
  if (mode !== "custom") setFieldError($("ai-proxy-url"), "");
}
function onAiClearKeyToggle() {
  const keyEl = $("ai-key");
  const clr = Boolean($("ai-clear-key")?.checked);
  if (keyEl) {
    keyEl.disabled = clr;
    if (clr) keyEl.value = "";
  }
}
function syncAiStatusBanner() {
  const strip = $("ai-status-strip");
  const title = $("ai-status-title");
  const desc = $("ai-status-desc");
  if (!strip || !title || !desc) return;
  const enabled = Boolean($("ai-enabled")?.checked);
  const isCustom = Boolean($("ai-source-custom")?.checked);
  let ready = false, routeText = "", reason = "";
  if (isCustom) {
    const base = ($("ai-base")?.value || "").trim();
    const model = ($("ai-model")?.value || "").trim();
    const proto = AI_PROTO_LABELS[$("ai-provider")?.value || "openai_compatible"] || "OpenAI";
    ready = Boolean(base && model);
    routeText = ready ? `Standalone endpoint · ${proto} · ${model}` : "Standalone endpoint address or model incomplete";
    reason = ready ? "" : "Enter the API base URL and model name";
  } else {
    const ch = _aiSelectedChannel();
    const ovModel = ($("ai-channel-model-override")?.value || "").trim();
    const model = ovModel || ch?.model || "";
    ready = Boolean(ch?.base_url && model);
    const proto = AI_PROTO_LABELS[ch?.provider || "openai_compatible"] || "";
    routeText = ch
      ? `Reuse shared channel 「${ch.display_name}」· ${proto} · ${model || "No model selected"}`
      : "Shared model channel not configured yet";
    reason = ready ? "" : "Please configure the API endpoint and model in \"Manage Shared Model Channels\" first";
  }
  if (!enabled) {
    strip.dataset.state = "off";
    title.textContent = "AI copy generation is currently disabled";
    desc.textContent = `Current route: ${routeText}. After turning on the master switch below and saving, the checked AI auto-comment rules will take effect.`;
  } else if (ready) {
    strip.dataset.state = "ready";
    title.textContent = `AI copywriting ready · ${routeText}`;
    desc.textContent = "Auto-comment rules can use this configuration directly, or override the persona preset or specify a model per rule.";
  } else {
    strip.dataset.state = "warn";
    title.textContent = "AI copywriting is on but the model isn't ready";
    desc.textContent = `${routeText} — ${reason}。`;
  }
}
function buildAiConfigDraft() {
  const isCustom = Boolean($("ai-source-custom")?.checked);
  const rawTemp = ($("ai-temp")?.value ?? "").trim();
  const tempVal = rawTemp === "" ? null : Number(rawTemp);
  return {
    enabled: Boolean($("ai-enabled")?.checked),
    source: isCustom ? "custom" : "channel",
    channel_id: $("ai-channel-id")?.value || "",
    model_override: ($("ai-channel-model-override")?.value || "").trim(),
    provider: $("ai-provider")?.value || "openai_compatible",
    base_url: ($("ai-base")?.value || "").trim(),
    api_key: ($("ai-key")?.value || "").trim(),
    clear_api_key: Boolean($("ai-clear-key")?.checked),
    api_path_mode: $("ai-path-mode")?.value || "auto",
    model: ($("ai-model")?.value || "").trim(),
    output_token_parameter: $("ai-token-param")?.value || "max_tokens",
    temperature: Number.isFinite(tempVal) ? tempVal : null,
    max_output_tokens: Math.max(64, Math.min(2048, Number($("ai-max-output-tokens")?.value) || 256)),
    timeout_seconds: Math.max(5, Math.min(90, Number($("ai-timeout")?.value) || 25)),
    max_chars: Math.max(15, Math.min(300, Number($("ai-max-chars")?.value) || 60)),
    language_mode: $("ai-language-mode")?.value || "auto",
    disable_thinking: Boolean($("ai-disable-thinking")?.checked),
    proxy_mode: $("ai-proxy-mode")?.value || "direct",
    proxy_url: ($("ai-proxy-url")?.value || "").trim(),
    default_preset_id: $("ai-default-preset")?.value || "natural_cn",
    custom_prompt: $("ai-prompt")?.value || "",
    custom_presets: AI_CUSTOM_PRESETS || [],
  };
}
function applyAiSettingsData(s, { force = false } = {}) {
  if (!s) return;
  AI_CHANNELS_STATE = s.ai_channels || AI_CHANNELS_STATE;
  const cfg = s.ai_config || {};
  AI_CONFIG_STATE = cfg;
  AI_ALL_PRESETS = Array.isArray(cfg.presets) ? cfg.presets : [];
  AI_CUSTOM_PRESETS = Array.isArray(cfg.custom_presets) ? cfg.custom_presets : [];
  if (!$("ai-enabled")) return;
  const assign = (id, prop, val) => {
    const el = $(id);
    if (!el) return;
    if (force) {
      delete el.dataset.wbEdited;
      el[prop] = val;
    } else if (!globalThis.CreatorHubWorkbench?.isDirty?.(id)) {
      el[prop] = val;
    }
  };
  assign("ai-enabled", "checked", !!cfg.enabled);
  const isCustom = cfg.source === "custom";
  if ($("ai-source-channel")) $("ai-source-channel").checked = !isCustom;
  if ($("ai-source-custom")) $("ai-source-custom").checked = isCustom;
  populateAiChannelSelectors(cfg.channel_id || "");
  assign("ai-channel-model-override", "value", cfg.model_override || "");
  assign("ai-provider", "value", cfg.provider || "openai_compatible");
  assign("ai-path-mode", "value", cfg.api_path_mode || "auto");
  assign("ai-base", "value", cfg.base_url || "");
  assign("ai-model", "value", cfg.model || "");
  assign("ai-token-param", "value", cfg.output_token_parameter || "max_tokens");
  assign("ai-temp", "value", cfg.temperature === null || cfg.temperature === undefined ? "" : String(cfg.temperature));
  assign("ai-max-chars", "value", String(cfg.max_chars || 60));
  assign("ai-language-mode", "value", cfg.language_mode || "auto");
  assign("ai-max-output-tokens", "value", String(cfg.max_output_tokens || 256));
  assign("ai-timeout", "value", String(cfg.timeout_seconds || 25));
  assign("ai-proxy-mode", "value", cfg.proxy_mode || "direct");
  assign("ai-proxy-url", "value", cfg.proxy_url || "");
  assign("ai-disable-thinking", "checked", cfg.disable_thinking !== false);
  assign("ai-prompt", "value", cfg.custom_prompt || "");
  populateAiPresetSelect(cfg.default_preset_id || "natural_cn");
  if ($("ai-key")) {
    $("ai-key").value = "";
    $("ai-key").disabled = false;
    $("ai-key").placeholder = cfg.api_key_set ? "Saved (leave blank to keep the original key)" : "Enter the API Key; leave empty if the local service requires no authentication";
  }
  if ($("ai-clear-key")) $("ai-clear-key").checked = false;
  if ($("ai-clear-key-wrap")) $("ai-clear-key-wrap").style.display = cfg.api_key_set ? "flex" : "none";
  if ($("ai-migrate-btn")) $("ai-migrate-btn").hidden = !(isCustom && cfg.base_url && cfg.model);
  onAiProxyModeChange();
  onAiSourceChange();
  csSyncAll();
}
async function refreshAiSharedChannels() {
  try {
    const s = await api("/api/settings");
    AI_CHANNELS_STATE = s.ai_channels || AI_CHANNELS_STATE;
    populateAiChannelSelectors($("ai-channel-id")?.value || "");
    toast("Refreshed shared model channel list", "ok", 2200);
  } catch (e) { toast("Failed to refresh channel:" + e.message, "err"); }
}
async function loadSettings() {
  globalThis.CreatorHubEngineSettings?.load();
  globalThis.CreatorHubChannelsProtocol?.load?.();
  globalThis.CreatorHubDiagnostics?.load?.();
  if (typeof loadTranscriptSettings === "function") loadTranscriptSettings();
  refreshTransportMatrix();
  try {
    const s = await api("/api/settings");
    const assign = (id, property, value) => {
      if ($(id) && !globalThis.CreatorHubWorkbench?.isDirty?.(id)) $(id)[property] = value;
    };
    assign("dl-dir", "value", s.download_dir || "");
    assign("dl-quality", "value", s.video_quality || "highest");
    applyAiSettingsData(s);
    csSyncAll();
  } catch (e) {}
}
async function saveAiSettings() {
  if (!validateAiSettings(false)) return;
  $("ai-msg").textContent = "Saving…";
  const ai_config = buildAiConfigDraft();
  await withBusy(evtBtn(), "Saving", async () => {
    try {
      const s = await api("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ai_config }),
      });
      applyAiSettingsData(s, { force: true });
      $("ai-msg").textContent = "Saved ✓ " + (s.ai_config?.enabled ? "(Applied to auto-comment rules)" : "(Master switch currently off)");
      toast("AI copy settings saved", "ok");
      window.dispatchEvent(new Event("creatorhub:ai-config:updated"));
    } catch (e) {
      $("ai-msg").textContent = "Save failed:" + e.message;
      toast("Save failed:" + e.message, "err", 7000);
    }
  });
}
async function migrateAiToChannel() {
  const name = await uiPrompt({
    title: "Save as shared model channel",
    hint: "The current standalone endpoint's address, protocol, key, and model will be saved as a shared channel (shared with the AI assistant), and the mode will switch to \"Reuse shared channel\" automatically.",
    value: "AI copywriting channel",
    placeholder: "Enter channel display name",
  });
  if (name === null) return;
  try {
    const res = await api("/api/settings/ai-migrate-to-channel", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ display_name: name.trim() || "AI copywriting channel" }),
    });
    applyAiSettingsData({ ai_config: res.ai_config, ai_channels: res.ai_channels }, { force: true });
    toast("Saved to a shared channel and switched automatically ✓", "ok", 5000);
    window.dispatchEvent(new Event("creatorhub:ai-config:updated"));
  } catch (e) {
    toast("Save failed:" + e.message, "err", 7000);
  }
}
async function testAi() {
  const btn = evtBtn();
  if (!validateAiSettings(true)) return;
  if ($("ai-test-drawer")) $("ai-test-drawer").open = true;
  $("ai-msg").textContent = "Generating real-scene test…";
  const out = $("ai-test-output");
  if (out) { out.hidden = false; out.removeAttribute("data-tone"); out.textContent = "Calling the model to generate sample copy…"; }
  const payload = {
    ai_config: buildAiConfigDraft(),
    preset_id: $("ai-default-preset")?.value || "natural_cn",
    sample_platform: $("ai-test-platform")?.value || "douyin",
    sample_mode: $("ai-test-mode")?.value || "auto_reply",
    sample_work_desc: $("ai-test-work")?.value || "",
    sample_source_text: $("ai-test-source")?.value || "",
  };
  await withBusy(btn, "Testing", async () => {
    try {
      const r = await api("/api/settings/ai-test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (r.ok) {
        const meta = [r.source_label, r.model, r.preset_name, r.elapsed_ms ? `${r.elapsed_ms}ms` : ""].filter(Boolean).join(" · ");
        $("ai-msg").textContent = `Test successful ✓（${r.elapsed_ms || 0}ms）`;
        if (out) {
          out.dataset.tone = "ok";
          out.innerHTML = `<div class="mut" style="font-size:11.5px;margin-bottom:4px">${esc(meta)}</div><b>${esc(r.sample || "")}</b>`;
        }
        toast("AI real-scene generation working normally ✓", "ok", 5000);
      } else {
        $("ai-msg").textContent = "Generation failed: " + (r.error || "");
        if (out) { out.dataset.tone = "err"; out.textContent = "Test failed:" + (r.error || ""); }
        toast("AI test failed: " + (r.error || ""), "err", 8000);
      }
    } catch (e) {
      $("ai-msg").textContent = "Failed:" + e.message;
      if (out) { out.dataset.tone = "err"; out.textContent = "Test failed:" + e.message; }
      toast("Test failed:" + e.message, "err", 8000);
    }
  });
}
async function manageAiPresets() {
  let working = (AI_CUSTOM_PRESETS || []).map(x => ({ ...x }));
  const builtins = (AI_ALL_PRESETS || []).filter(p => p.builtin);
  let editingIndex = -1;

  const renderModalBody = () => {
    const body = $("ui-body");
    if (!body) return;
    body.innerHTML = `
      <div class="stack" style="gap:12px">
        <div class="ac-section-box">
          <div class="ac-section-title"><span>${editingIndex >= 0 ? "Edit custom persona" : "New custom persona"}</span></div>
          <div class="form-grid">
            <div class="form-field"><label for="ap-name">Persona name</label><input id="ap-name" maxlength="60" placeholder="e.g. beauty blogger bestie tone / cross-border indie-store customer service"></div>
            <div class="form-field"><label for="ap-lang">Language</label><select id="ap-lang"><option value="auto">Auto-match</option><option value="zh">Chinese</option><option value="en">English</option></select></div>
            <div class="form-field"><label for="ap-chars">Recommended character limit</label><input id="ap-chars" type="number" min="15" max="300" value="60"></div>
            <div class="form-field"><label for="ap-desc">Brief description</label><input id="ap-desc" maxlength="200" placeholder="Describe applicable use cases (optional)"></div>
          </div>
          <div class="form-field"><label for="ap-style">Style & persona requirements</label><textarea id="ap-style" rows="3" maxlength="2000" placeholder="Describe tone, style, forbidden words, and engagement strategy…"></textarea></div>
          <div style="display:flex;gap:8px;justify-content:flex-end">
            ${editingIndex >= 0 ? `<button type="button" class="ghost sm" id="ap-cancel-edit">Cancel editing</button>` : ""}
            <button type="button" class="sm" id="ap-add-btn">${editingIndex >= 0 ? "Update this persona" : "Add to custom persona"}</button>
          </div>
        </div>
        <div class="ac-section-box">
          <div class="ac-section-title"><span>Saved custom persona (${working.length} / 20）</span></div>
          ${working.length ? `<ul class="ai-preset-list">${working.map((p, idx) => `
            <li class="ai-preset-item">
              <div style="min-width:0;flex:1"><b>${esc(p.name)}</b> <span class="mut" style="font-size:11px">≤${p.max_chars}chars · ${p.language_mode}</span><p>${esc(p.style_prompt || p.description || "")}</p></div>
              <div style="display:flex;gap:6px;flex:0 0 auto">
                <button type="button" class="ghost sm" data-ap-edit="${idx}">Edit</button>
                <button type="button" class="ghost sm danger" data-ap-del="${idx}">Delete</button>
              </div>
            </li>`).join("")}</ul>` : `<div class="mut" style="font-size:12px">No custom personas yet; built-in ${builtins.length} sets of common presets ready to use.</div>`}
        </div>
      </div>`;
    if (editingIndex >= 0 && working[editingIndex]) {
      const cur = working[editingIndex];
      $("ap-name").value = cur.name || "";
      $("ap-lang").value = cur.language_mode || "auto";
      $("ap-chars").value = String(cur.max_chars || 60);
      $("ap-desc").value = cur.description || "";
      $("ap-style").value = cur.style_prompt || "";
    }
    enhanceSelect($("ap-lang"));
    if ($("ap-cancel-edit")) $("ap-cancel-edit").onclick = () => { editingIndex = -1; renderModalBody(); };
    $("ap-add-btn").onclick = () => {
      const name = ($("ap-name").value || "").trim();
      const style = ($("ap-style").value || "").trim();
      if (!name) { toast("Please enter a persona name", "err"); $("ap-name").focus(); return; }
      if (!style) { toast("Please enter style and persona requirements", "err"); $("ap-style").focus(); return; }
      const item = {
        id: editingIndex >= 0 ? working[editingIndex].id : `custom_${Date.now().toString(36)}`,
        name: name.slice(0, 60),
        description: ($("ap-desc").value || "").trim().slice(0, 200),
        style_prompt: style.slice(0, 2000),
        max_chars: Math.max(15, Math.min(300, Number($("ap-chars").value) || 60)),
        temperature: 0.85,
        language_mode: $("ap-lang").value || "auto",
        builtin: false,
      };
      if (editingIndex >= 0) { working[editingIndex] = item; editingIndex = -1; }
      else {
        if (working.length >= 20) { toast("You can create up to 20 custom personas", "err"); return; }
        working.push(item);
      }
      renderModalBody();
    };
    body.querySelectorAll("[data-ap-edit]").forEach(btn => {
      btn.onclick = () => { editingIndex = Number(btn.dataset.apEdit); renderModalBody(); };
    });
    body.querySelectorAll("[data-ap-del]").forEach(btn => {
      btn.onclick = () => {
        const idx = Number(btn.dataset.apDel);
        working.splice(idx, 1);
        if (editingIndex === idx) editingIndex = -1;
        renderModalBody();
      };
    });
  };

  const saved = await new Promise(resolve => {
    _uiResolve = resolve; _uiCancelVal = null;
    _uiGetVal = () => working;
    renderModalBody();
    _uiOpen("Manage custom copywriting personas", "After saving, it syncs immediately to the AI copywriting settings and the persona dropdowns in all auto-comment rules.", {
      okText: "Save persona list",
      wide: true,
      icon: "i-sparkles",
      submit: async list => {
        AI_CUSTOM_PRESETS = list;
        const draft = buildAiConfigDraft();
        draft.custom_presets = list;
        const s = await api("/api/settings", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ai_config: draft }),
        });
        applyAiSettingsData(s, { force: true });
      },
    });
  });
  if (saved) {
    toast("Custom persona saved ✓", "ok");
    window.dispatchEvent(new Event("creatorhub:ai-config:updated"));
  }
}
window.addEventListener("creatorhub:ai-channels:updated", () => {
  api("/api/settings").then(s => {
    AI_CHANNELS_STATE = s.ai_channels || AI_CHANNELS_STATE;
    populateAiChannelSelectors($("ai-channel-id")?.value || "");
  }).catch(() => {});
});
async function saveSettings() {
  $("dl-msg").textContent = "Saving…";
  await withBusy(evtBtn(), "Saving", async () => {
  try {
    const s = await api("/api/settings", {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ download_dir: $("dl-dir").value.trim(), video_quality: $("dl-quality").value }),
    });
    $("dl-dir").value = s.download_dir || "";
    $("dl-quality").value = s.video_quality || "highest";
    csSyncAll();
    $("dl-msg").textContent = "Saved ✓ New posts will be downloaded with these settings";
    toast("Download settings saved", "ok");
  } catch (e) { $("dl-msg").textContent = "Failed: " + e.message; toast("Save failed:" + e.message, "err"); }
  });
}

// 10-channels-bridge.js — WeChat Channels local channel setup, system proxy & certificate installation, and desktop WeChat control.
// ─── Visual configuration for the Channels local WeChat channel ───
function openChannelsProtocolSettings() {
  switchTab("settings");
  globalThis.CreatorHubWorkbench?.showSection?.("settings", "channels");
  globalThis.CreatorHubChannelsProtocol?.load?.();
}

const CreatorHubChannelsProtocol = (() => {
  const dirtyIds = [
    "ch-proto-read-mode",
    "ch-proto-mode",
    "ch-proto-proxy-port",
    "ch-proto-endpoint",
    "ch-proto-endpoint-file",
  ];
  const _STRIP_QUERY_KEYS = new Set([
    "exportkey", "pass_ticket", "wx_header", "uin", "key",
    "ascene", "devicetype", "version", "nettype", "abtest_cookie", "lang", "fontgear",
  ]);
  let lastStatus = null;
  let pollTimer = null;
  let pollInFlight = false;
  let prevReadyPages = 0;

  function cleanFinderUrl(rawUrl) {
    const text = String(rawUrl || "").trim();
    const qIdx = text.indexOf("?");
    if (qIdx === -1) return text.split("#")[0];
    const base = text.slice(0, qIdx);
    const queryRaw = text.slice(qIdx + 1).split("#")[0];
    const kept = queryRaw.split("&").filter(part => {
      if (!part) return false;
      const eq = part.indexOf("=");
      const k = (eq === -1 ? part : part.slice(0, eq)).trim().toLowerCase();
      return k && !_STRIP_QUERY_KEYS.has(k);
    });
    return kept.length ? `${base}?${kept.join("&")}` : base;
  }

  function stopAutoPoll() {
    if (pollTimer !== null && typeof clearTimeout === "function") {
      clearTimeout(pollTimer);
    }
    pollTimer = null;
  }

  function isCardVisibleForPoll() {
    if (typeof document === "undefined" || document.visibilityState === "hidden") return false;
    const card = $("channels-protocol-card");
    if (!card || card.hidden) return false;
    if (typeof card.closest === "function" && card.closest("[hidden]")) return false;
    return true;
  }

  async function pollOnce() {
    pollTimer = null;
    if (pollInFlight) return;
    if (!isCardVisibleForPoll()) {
      if (lastStatus?.proxy?.running && Number(lastStatus?.proxy?.ready_pages || 0) === 0 && typeof setTimeout === "function" && typeof document !== "undefined") {
        pollTimer = setTimeout(pollOnce, 3000);
      }
      return;
    }
    pollInFlight = true;
    try {
      const data = await api("/api/channels/protocol/status");
      const wasWaiting = prevReadyPages === 0;
      const nowReady = Number(data?.proxy?.ready_pages || 0);
      applyConfigToForm(data, false);
      renderStatus(data);
      if (wasWaiting && nowReady > 0) {
        setMsg("Automatically detected WeChat bridge page connection ✓ Search, profile scraping, second-level comments, and video decryption are now ready to use", "success");
        toast("WeChat Channels channel connected automatically ✓", "ok");
        globalThis.CreatorHubTransportMatrix?.load?.();
      }
    } catch {
      // Ignore transient network hiccups during background poll
    } finally {
      pollInFlight = false;
    }
  }

  function syncAutoPoll(proxy) {
    const running = !!proxy?.running;
    const readyPages = Number(proxy?.ready_pages || 0);
    prevReadyPages = readyPages;
    if (!running || readyPages > 0) {
      stopAutoPoll();
      return;
    }
    if (pollTimer === null && typeof setTimeout === "function" && typeof document !== "undefined") {
      pollTimer = setTimeout(pollOnce, 1800);
    }
  }

  function setMsg(text, state = "") {
    const el = $("ch-proto-msg");
    if (!el) return;
    el.textContent = text;
    el.dataset.state = state;
  }

  function clearDirtyFlags() {
    for (const id of dirtyIds) {
      const el = $(id);
      if (el) el.dataset.wbEdited = "false";
    }
  }

  function onModeChange() {
    const mode = $("ch-proto-mode")?.value || "none";
    const proxyWrap = $("ch-proto-proxy-wrap");
    const epWrap = $("ch-proto-endpoint-wrap");
    const fileWrap = $("ch-proto-file-wrap");
    if (proxyWrap) proxyWrap.hidden = mode !== "proxy";
    if (epWrap) epWrap.hidden = mode !== "endpoint";
    if (fileWrap) fileWrap.hidden = mode !== "endpoint_file";
    const proxyPanel = $("channels-proxy-panel");
    const bridgePanel = $("channels-bridge-panel");
    const advDetails = $("channels-advanced-details");
    if (mode === "proxy" && proxyPanel) proxyPanel.open = true;
    if (mode === "endpoint_file" && bridgePanel) bridgePanel.open = true;
    if ((mode === "endpoint" || mode === "endpoint_file") && advDetails) advDetails.open = true;
  }

  function renderCapabilities(caps, readMode) {
    const box = $("ch-proto-caps");
    if (!box) return;
    const c = caps || {};
    const items = [
      ["account_works", "Content sync for this account"],
      ["keyword_search", "Keyword search"],
      ["creator_works", "Any creator profile"],
      ["full_comment_threads", "All second-level comments"],
      ["encrypted_video_decode", "WxIsaac64 video decryption"],
      ["share_preview", "Public share preview"],
    ];
    box.innerHTML = items.map(([key, label]) => {
      const ok = !!c[key];
      const cls = ok ? "done" : "skipped";
      const suffix = !ok && readMode === "browser" && ["keyword_search", "creator_works", "full_comment_threads"].includes(key)
        ? " · Browser mode disabled"
        : "";
      return `<span class="pill ${cls} bare">${esc(label)}${esc(suffix)}</span>`;
    }).join("");
  }

  function renderProbeBox(probe) {
    const box = $("ch-proto-probe-box");
    if (!box) return;
    if (!probe) {
      box.hidden = true;
      box.innerHTML = "";
      box.dataset.state = "";
      return;
    }
    box.hidden = false;
    if (probe.ok && probe.ready) {
      box.dataset.state = "ready";
      if (probe.transport === "channels-local-proxy") {
        const rawCaps = probe.capabilities;
        const capList = Array.isArray(rawCaps)
          ? rawCaps.map(x => String(x || "").trim()).filter(Boolean)
          : Object.entries(rawCaps || {}).filter(([, v]) => !!v).map(([k]) => k);
        const cleanProbeUrl = cleanFinderUrl(probe.url || "https://channels.weixin.qq.com/web/pages/");
        box.innerHTML = `<b>Handshake successful · Built-in WeChat Channels proxy ready</b>`
          + `<div>Page:<code>${esc(cleanProbeUrl)}</code>`
          + (probe.title ? ` · Title:<b>${esc(probe.title)}</b>` : "")
          + ` · Connected pages:<b>${Number(probe.connected_pages || 1)}</b></div>`
          + (capList.length ? `<div>Mounted services:<code>${esc(capList.join(" / "))}</code></div>` : "");
        return;
      }
      const env = probe.environment || {};
      const methods = Array.isArray(probe.service?.capabilities) ? probe.service.capabilities : [];
      box.innerHTML = `<b>Handshake successful · WeChat native Channels page ready</b>`
        + `<div>Page:<code>${esc((env.host || "channels.weixin.qq.com") + (env.path || ""))}</code>`
        + ` · WeixinJSBridge：<b>${env.nativeBridge ? "Available" : "Missing"}</b>`
        + ` · WeChat UA:<b>${env.wechatUA ? "Match" : "No match"}</b></div>`
        + (methods.length ? `<div>Mounted services:<code>${esc(methods.join(" / "))}</code></div>` : "");
    } else {
      box.dataset.state = "error";
      box.innerHTML = `<b>Channel not ready</b><div>${esc(probe.error || "Cannot connect to local WeChat Finder channel")}</div>`;
    }
  }

  function renderProcesses(procs) {
    const box = $("ch-bridge-procs");
    if (!box) return;
    const list = Array.isArray(procs) ? procs : [];
    if (!list.length) {
      box.innerHTML = '<span class="field-help" style="margin:0">No running desktop WeChat (Weixin.exe / WeChat.exe / WeChatAppEx.exe) process detected.</span>';
      return;
    }
    const preview = list.slice(0, 12).map(p =>
      `<span class="pill bare">${esc(p.name)} · PID ${Number(p.pid)}</span>`
    ).join("");
    const extra = list.length > 12 ? `<span class="field-help" style="margin:0">etc., $ in total{list.length}  WeChat-related processes</span>` : "";
    box.innerHTML = preview + extra;
  }

  function renderProxy(proxy) {
    if (!proxy) return;
    const badge = $("ch-proxy-badge");
    const statusText = $("ch-proxy-status-text");
    const startBtn = $("ch-proxy-start-btn");
    const stopBtn = $("ch-proxy-stop-btn");
    const caBadge = $("ch-proxy-ca-badge");
    const caText = $("ch-proxy-ca-text");
    const caInstallBtn = $("ch-proxy-ca-install-btn");
    const caUninstallBtn = $("ch-proxy-ca-uninstall-btn");
    const pagesBox = $("ch-proxy-pages");

    const running = !!proxy.running;
    const readyPages = Number(proxy.ready_pages || 0);
    const connectedPages = Number(proxy.connected_pages || 0);
    const ca = proxy.ca || {};
    const caTrusted = !!ca.trusted;

    if (badge) {
      if (!running) {
        badge.className = "pill skipped";
        badge.textContent = "Not started";
      } else if (readyPages > 0) {
        badge.className = "pill done";
        badge.textContent = "Running · Page ready";
      } else if (connectedPages > 0) {
        badge.className = "pill pending";
        badge.textContent = "Running · Loading";
      } else {
        badge.className = "pill pending";
        badge.textContent = "Running · Awaiting WeChat";
      }
    }
    if (statusText) {
      if (running) {
        const sysProxy = proxy.system_proxy || {};
        const sysLabel = proxy.system_proxy_managed && sysProxy.proxy_enable
          ? `WinINet system proxy now points to ${sysProxy.proxy_server || ("127.0.0.1:" + (proxy.proxy_port || 2023))}`
          : "System proxy not managed (manual mode)";
        const upProxy = proxy.upstream_proxy || {};
        const upLabel = upProxy.enabled && upProxy.server
          ? ` · Chained upstream ${upProxy.server}`
          : "";
        const connLabel = readyPages > 0
          ? `$ is ready{readyPages}  Channels pages`
          : (connectedPages > 0 ? `Connected ${connectedPages} page, waiting for module to load` : "Open the bridge link or WeChat Channels page in WeChat");
        statusText.textContent = `Listening on 127.0.0.1:${proxy.proxy_port || 2023} · ${sysLabel}${upLabel} · ${connLabel} · Reposted ${Number(proxy.commands_forwarded || 0)}  requests`;
      } else if (proxy.system_proxy?.low_integrity) {
        statusText.textContent = "Detected that the backend is running at Windows Low Integrity Level (Low IL) and cannot automatically rewrite the system proxy; it is recommended to launch uvicorn with an external Python, or uncheck the toggle below and manually point the system proxy to 127.0.0.1:" + (proxy.proxy_port || 2023) + "。";
      } else {
        statusText.textContent = "Only intercepts channels.weixin.qq.com; all other site traffic passes through encrypted as-is (automatically chained to reuse the original local proxy). The system proxy is restored automatically when the software stops or exits.";
      }
    }
    if (startBtn) {
      startBtn.disabled = running;
      if (!running) {
        startBtn.innerHTML = '<svg aria-hidden="true"><use href="#i-play"/></svg>One-click connect to local WeChat';
      } else if (readyPages > 0) {
        startBtn.innerHTML = '<svg aria-hidden="true"><use href="#i-check"/></svg>Connected (auto-restores after restart)';
      } else {
        startBtn.innerHTML = '<svg aria-hidden="true"><use href="#i-refresh"/></svg>Auto-waiting for WeChat to connect…';
      }
    }
    if (stopBtn) {
      stopBtn.disabled = !running;
      stopBtn.hidden = !running;
    }

    if (caBadge) {
      if (caTrusted) {
        caBadge.className = "pill done";
        caBadge.textContent = "Root certificate is trusted";
      } else if (ca.exists) {
        caBadge.className = "pill pending";
        caBadge.textContent = "Certificate generated · Not trusted";
      } else {
        caBadge.className = "pill skipped";
        caBadge.textContent = "Root certificate not installed";
      }
    }
    if (caText) {
      if (caTrusted) {
        caText.textContent = `Installed to ${ca.store || "CurrentUser\\Root"}(Fingerprint ${String(ca.thumbprint || "").slice(0, 12)}…）。`;
      } else {
        caText.textContent = "Clicking “One-Click Connect to Local WeChat” above will automatically install the local root certificate; when prompted, click “Yes” in the Windows security pop-up.";
      }
    }
    if (caInstallBtn) caInstallBtn.disabled = caTrusted;
    if (caUninstallBtn) caUninstallBtn.disabled = !caTrusted;

    if (pagesBox) {
      const pages = Array.isArray(proxy.pages) ? proxy.pages : [];
      const bridgeUrl = String(proxy.bridge_entry_url || "https://channels.weixin.qq.com/platform/bridge");
      if (!running && !pages.length) {
        pagesBox.hidden = true;
        pagesBox.innerHTML = "";
      } else if (!pages.length) {
        pagesBox.hidden = false;
        if (!caTrusted && proxy.system_proxy_managed) {
          pagesBox.innerHTML = `<div class="channels-proxy-page-row" data-guide="waiting"><div class="channels-proxy-page-copy"><span class="field-help" style="margin:0"><b>This device's certificate must be trusted</b>: click the button on the right, then click \"Yes\" in the system dialog, to let WeChat trust the local Channels bridge.</span></div><div class="channels-proxy-page-meta"><button type="button" class="sm" onclick="CreatorHubChannelsProtocol.installProxyCert()"><svg aria-hidden="true"><use href="#i-shield"/></svg>Install root certificate</button></div></div>`;
        } else if (proxy.wechat_needs_restart) {
          const tipHtml = `<b>WeChat already running before enabling · Just click the two steps on the right in order</b>: first click "<b>① One-click restart WeChat</b>」 to let WeChat load the new proxy; after logging in, click 「<b>② Copy bridge link and open WeChat</b>" to "File Transfer Assistant" and open it once (it turns green automatically once opened, and will auto-restore after future restarts).`;
          pagesBox.innerHTML = `<div class="channels-proxy-page-row" data-guide="waiting"><div class="channels-proxy-page-copy"><span class="field-help" style="margin:0">${tipHtml}</span></div><div class="channels-proxy-page-meta"><button type="button" class="ghost sm" onclick="CreatorHubChannelsProtocol.restartWechat()">① One-click restart WeChat</button><button type="button" class="sm" onclick="CreatorHubChannelsProtocol.copyAndOpenWechat(${jsArg(bridgeUrl)})"><svg aria-hidden="true"><use href="#i-copy"/></svg>② Copy bridge link and open WeChat</button></div></div>`;
        } else {
          const tipHtml = proxy.liteapp_detected
            ? `<b>Detected WeChat 4.2+ LiteApp traffic · Final step</b>: click the button on the right to copy automatically <code>${esc(bridgeUrl)}</code> And open WeChat, paste into "File Transfer Assistant", send and open once (the page turns green automatically after opening; just keep the window minimized).`
            : `<b>Final step: open the bridge link once in desktop WeChat</b>: click the button on the right to copy automatically <code>${esc(bridgeUrl)}</code> And open WeChat, paste into "File Transfer Assistant", send and open once (the page turns green automatically after opening; keep the link and click it next time to connect).`;
          const restartBtn = proxy.wechat_running
            ? `<button type="button" class="ghost sm" onclick="CreatorHubChannelsProtocol.restartWechat()">Reopen WeChat</button>`
            : "";
          pagesBox.innerHTML = `<div class="channels-proxy-page-row" data-guide="waiting"><div class="channels-proxy-page-copy"><span class="field-help" style="margin:0">${tipHtml}</span></div><div class="channels-proxy-page-meta"><button type="button" class="sm" onclick="CreatorHubChannelsProtocol.copyAndOpenWechat(${jsArg(bridgeUrl)})"><svg aria-hidden="true"><use href="#i-copy"/></svg>Copy bridge link and open WeChat</button>${restartBtn}<button type="button" class="ghost sm" onclick="CreatorHubChannelsProtocol.copyPageUrl(${jsArg(bridgeUrl)})">Copy link only</button></div></div>`;
        }
      } else {
        pagesBox.hidden = false;
        pagesBox.innerHTML = pages.map(p => {
          const cleanUrl = cleanFinderUrl(p.url);
          const pill = p.ready
            ? '<span class="pill done bare">Protocol ready · Auto-reconnect</span>'
            : `<span class="pill pending bare">${esc(p.reason || "Waiting to load")}</span>`;
          const copyBtn = cleanUrl
            ? `<button type="button" class="ghost sm" onclick="CreatorHubChannelsProtocol.copyPageUrl(${jsArg(cleanUrl)})">Copy link</button>`
            : "";
          return `<div class="channels-proxy-page-row" data-guide="${p.ready ? "ready" : "waiting"}"><div class="channels-proxy-page-copy"><b>${esc(p.title || "WeChat Channels page")}</b> <code>${esc(cleanUrl)}</code></div><div class="channels-proxy-page-meta">${copyBtn}${pill}</div></div>`;
        }).join("");
      }
    }
  }

  function renderBridge(bridge) {
    if (!bridge) return;
    const badge = $("ch-bridge-badge");
    const statusText = $("ch-bridge-status-text");
    const startBtn = $("ch-bridge-start-btn");
    const stopBtn = $("ch-bridge-stop-btn");
    const running = !!bridge.running;
    if (badge) {
      badge.className = `pill ${running ? "done" : "skipped"}`;
      badge.textContent = running ? "Running" : "Not started";
    }
    if (statusText) {
      if (running) {
        const nativeState = bridge.native_connected ? "WeChat connected" : "Waiting for WeChat connection";
        statusText.textContent = `Listening on 127.0.0.1:${bridge.debug_listening_port || "-"} → CDP :${bridge.cdp_listening_port || "-"} · ${nativeState} · Reposted ${Number(bridge.commands_forwarded || 0)} commands / ${Number(bridge.results_forwarded || 0)} results`;
      } else {
        statusText.textContent = "Start only when the local 127.0.0.1 WMPF forwarding bridge needs to be hosted by CreatorHub.";
      }
    }
    if (startBtn) startBtn.disabled = running;
    if (stopBtn) stopBtn.disabled = !running;
    if (Array.isArray(bridge.wechat_processes)) renderProcesses(bridge.wechat_processes);
  }

  function renderStatus(data, probeOverride = null) {
    if (!data) return;
    lastStatus = data;
    const cfgState = data.config || {};
    const epInfo = cfgState.endpoint_file_info;
    const proxyState = data.proxy || {};
    const badge = $("ch-proto-badge");
    const summaryText = $("ch-proto-summary-text");
    const probe = probeOverride || data.probe || null;

    if (badge && summaryText) {
      const proxyReady = cfgState.connection_mode === "proxy" && proxyState.running && Number(proxyState.ready_pages || 0) > 0;
      if ((probe && probe.ok && probe.ready) || proxyReady) {
        badge.className = "pill done";
        badge.textContent = "Connected to WeChat Channels";
        summaryText.textContent = "Local desktop WeChat channel is running normally; search, creator profile collection, full second-level comments, and video decryption are available (auto-restored next time the app opens).";
      } else if (probe && !probe.ok) {
        badge.className = "pill failed";
        badge.textContent = "Connection not ready";
        summaryText.textContent = probe.error || "Local WeChat Finder channel is currently unreachable";
      } else if (data.configured) {
        if (cfgState.connection_mode === "proxy") {
          if (proxyState.running) {
            badge.className = "pill pending";
            badge.textContent = "Waiting for WeChat to open the link";
            summaryText.textContent = "Local proxy is ready and listening in real time. Open the bridge link in WeChat's \"File Transfer\" on your PC (it turns green automatically once opened, no manual check needed).";
          } else {
            badge.className = "pill pending";
            badge.textContent = "Saved · Not started";
            summaryText.textContent = "Click “One-Click Connect to Local WeChat” below to open the channel immediately.";
          }
        } else if (cfgState.connection_mode === "endpoint_file" && epInfo && !epInfo.exists) {
          badge.className = "pill pending";
          badge.textContent = "Passphrase file not ready";
          summaryText.textContent = "Credential file path configured, but the file doesn't exist yet; start the corresponding WMPF bridge first.";
        } else if (cfgState.connection_mode === "endpoint_file" && epInfo && !epInfo.valid) {
          badge.className = "pill failed";
          badge.textContent = "Passphrase file invalid";
          summaryText.textContent = epInfo.error || "Passphrase file failed loopback verification";
        } else {
          badge.className = "pill pending";
          badge.textContent = "Configured · Pending test";
          summaryText.textContent = cfgState.connection_mode === "endpoint_file"
            ? "WMPF control token file bound; click \"Test Channel Connection\" to verify the desktop WeChat page."
            : `Configured endpoint: ${cfgState.cdp_endpoint}; click "Test Channel Connection" to verify the desktop WeChat page.`;
        }
      } else {
        badge.className = "pill skipped";
        badge.textContent = "Not configured";
        summaryText.textContent = "Click “One-Click Connect to Local WeChat” below to complete certificate check, local proxy, and startup recovery in one click (Creator Assistant can be used directly only for syncing and publishing this account).";
      }
    }

    const fileHelp = $("ch-proto-file-help");
    if (fileHelp) {
      if (epInfo && epInfo.path) {
        fileHelp.textContent = epInfo.exists
          ? (epInfo.valid ? `Passphrase file valid (server PID ${epInfo.server_pid || "Unknown"}${epInfo.server_running === false ? ", the process has exited" : ""}）。` : `Passphrase file error: ${epInfo.error}`)
          : "No passphrase file generated for the current path yet; you can start the WMPF hosted bridge below first.";
      } else {
        fileHelp.innerHTML = "Points to <code>wmpf_cdp.LoopbackBridge</code> The generated JSON description file; auto-filled if you use the hosted bridge below.";
      }
    }

    renderCapabilities(data.capabilities, data.read_mode || cfgState.read_mode);
    renderProbeBox(probe);
    renderProxy(data.proxy);
    renderBridge(data.bridge);
    syncAutoPoll(data.proxy);
  }

  function applyConfigToForm(data, force = false) {
    const cfgState = data?.config || {};
    const assign = (id, val) => {
      const el = $(id);
      if (!el) return;
      if (force || !globalThis.CreatorHubWorkbench?.isDirty?.(id)) el.value = val;
    };
    assign("ch-proto-read-mode", cfgState.read_mode || data?.read_mode || "auto");
    assign("ch-proto-mode", cfgState.connection_mode || "none");
    assign("ch-proto-proxy-port", String(cfgState.proxy_port || data?.proxy?.proxy_port || 2023));
    assign("ch-proto-endpoint", cfgState.cdp_endpoint || "");
    assign("ch-proto-endpoint-file", cfgState.cdp_endpoint_file || "");
    const sysCheck = $("ch-proxy-manage-sysproxy");
    if (sysCheck && force && typeof cfgState.proxy_manage_sysproxy === "boolean") {
      sysCheck.checked = cfgState.proxy_manage_sysproxy;
    }
    if (force) {
      clearDirtyFlags();
    }
    onModeChange();
    csSyncAll();
  }

  async function load(force = false) {
    if (!$("channels-protocol-card")) return null;
    try {
      const data = await api("/api/channels/protocol/status");
      applyConfigToForm(data, force);
      renderStatus(data);
      return data;
    } catch (e) {
      setMsg("Failed to read channel status:" + e.message, "error");
      return null;
    }
  }

  function fillEndpoint(url) {
    if ($("ch-proto-mode")) $("ch-proto-mode").value = "endpoint";
    if ($("ch-proto-endpoint")) $("ch-proto-endpoint").value = url;
    onModeChange();
    csSyncAll();
    setMsg(`Endpoint $ filled in{url}, click "Test Channel Connection" or "Save Channel Configuration"`, "warning");
  }

  async function discover() {
    const btn = $("ch-proto-scan-btn");
    const box = $("ch-proto-discovered");
    await withBusy(btn, "Scanning", async () => {
      try {
        const res = await api("/api/channels/protocol/discover");
        renderProcesses(res.wechat_processes);
        renderBridge(res.bridge);
        const list = Array.isArray(res.endpoints) ? res.endpoints : [];
        if (box) {
          box.hidden = false;
          if (!list.length) {
            box.innerHTML = '<div class="field-help" style="margin:0">No local loopback CDP HTTP port detected (checked 9222/9223/9229/9333). The standard retail desktop WeChat does not open a CDP port by default; it is recommended to use \"Built-in Local WeChat Proxy Bridge\" directly.</div>';
          } else {
            box.innerHTML = list.map(item => {
              const targets = Array.isArray(item.finder_targets) ? item.finder_targets : [];
              const tag = item.has_finder_page
                ? `<span class="pill done bare">Found ${targets.length}  Channels pages</span>`
                : `<span class="pill skipped bare">${Number(item.total_pages || 0)}  non-Channels pages</span>`;
              const detail = targets.length
                ? targets.map(t => `${t.title || "Channels"} (${t.path})`).join("、")
                : "No channels.weixin.qq.com/web/pages/* pages on the current port";
              return `<div class="channels-proto-port">
                <div class="channels-proto-port-copy"><div><code>${esc(item.endpoint)}</code> ${tag}</div><div class="field-help" style="margin:2px 0 0">${esc(detail)}</div></div>
                <button type="button" class="ghost sm" onclick="CreatorHubChannelsProtocol.fillEndpoint(${jsArg(item.endpoint)})">Use this endpoint</button>
              </div>`;
            }).join("");
          }
        }
        setMsg(list.some(x => x.has_finder_page) ? "Detected local WeChat Channels CDP port" : "Port scan complete", list.some(x => x.has_finder_page) ? "success" : "");
      } catch (e) {
        setMsg("Port scan failed: " + e.message, "error");
      }
    });
  }

  async function probe(explicitMode = null) {
    const useProxyDirect = explicitMode === "proxy";
    const btn = useProxyDirect
      ? ($("ch-proxy-probe-btn") || $("ch-proto-probe-btn"))
      : $("ch-proto-probe-btn");
    const mode = useProxyDirect ? "proxy" : ($("ch-proto-mode")?.value || "none");
    const endpoint = $("ch-proto-endpoint")?.value.trim() || "";
    const endpointFile = $("ch-proto-endpoint-file")?.value.trim() || "";
    setMsg("Handshaking to detect the local WeChat Finder page…");
    await withBusy(btn, "Probing", async () => {
      try {
        const res = await api("/api/channels/protocol/probe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            connection_mode: mode,
            cdp_endpoint: useProxyDirect ? "" : endpoint,
            cdp_endpoint_file: useProxyDirect ? "" : endpointFile,
          }),
        });
        const probeObj = res.probe || { ok: !!res.ok, ready: !!res.ready, error: res.error || "" };
        if (lastStatus) {
          if (res.proxy) lastStatus = { ...lastStatus, proxy: res.proxy };
          renderStatus(lastStatus, probeObj);
        } else {
          if (res.proxy) renderProxy(res.proxy);
          renderProbeBox(probeObj);
        }
        if (probeObj.ok && probeObj.ready) {
          setMsg("Channel handshake successful ✓ Matched native WeChat Channels page", "success");
          toast("WeChat Channels connection is working normally ✓", "ok");
        } else {
          setMsg(probeObj.error || "Channel not ready", "error");
          toast(probeObj.error || "Channel not ready", "err", 6000);
        }
      } catch (e) {
        setMsg("Probe failed:" + e.message, "error");
        toast("Probe failed:" + e.message, "err", 6000);
      }
    });
  }

  async function save() {
    const btn = $("ch-proto-save-btn");
    const mode = $("ch-proto-mode")?.value || "none";
    const readMode = $("ch-proto-read-mode")?.value || "auto";
    const proxyPort = Number($("ch-proto-proxy-port")?.value || 2023);
    const endpoint = $("ch-proto-endpoint")?.value.trim() || "";
    const endpointFile = $("ch-proto-endpoint-file")?.value.trim() || "";

    if (mode === "proxy" && (!Number.isInteger(proxyPort) || proxyPort < 1024 || proxyPort > 65535)) {
      setMsg("Built-in proxy port must be an integer between 1024 and 65535", "error");
      $("ch-proto-proxy-port")?.focus();
      return;
    }
    if (mode === "endpoint" && !endpoint) {
      setMsg("In direct-connect mode, enter the local loopback CDP endpoint address first", "error");
      $("ch-proto-endpoint")?.focus();
      return;
    }
    if (mode === "endpoint_file" && !endpointFile) {
      setMsg("In passphrase file mode, please enter the WMPF control passphrase file path", "error");
      $("ch-proto-endpoint-file")?.focus();
      return;
    }

    setMsg("Saving…");
    await withBusy(btn, "Saving", async () => {
      try {
        const payload = {
          channels_read_mode: readMode,
          connection_mode: mode,
          channels_cdp_endpoint: mode === "endpoint" ? endpoint : "",
          channels_cdp_endpoint_file: mode === "endpoint_file" ? endpointFile : "",
        };
        if (mode === "proxy" || Number.isInteger(proxyPort)) {
          payload.channels_proxy_port = proxyPort;
        }
        const data = await api("/api/channels/protocol/config", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        applyConfigToForm(data, true);
        renderStatus(data);
        setMsg("Saved ✓ Subsequent Channels collection, monitoring, and share downloads will use this configuration", "success");
        toast("Channels WeChat channel configuration saved", "ok");
        globalThis.CreatorHubEngineSettings?.load?.();
        globalThis.CreatorHubTransportMatrix?.load?.();
      } catch (e) {
        setMsg("Save failed:" + e.message, "error");
        toast("Save failed:" + e.message, "err", 6000);
      }
    });
    if (lastStatus?.proxy) renderProxy(lastStatus.proxy);
    if (lastStatus?.bridge) renderBridge(lastStatus.bridge);
  }

  async function reset() {
    const btn = $("ch-proto-reset-btn");
    setMsg("Restoring default configuration…");
    await withBusy(btn, "Restoring", async () => {
      try {
        const data = await api("/api/channels/protocol/config", { method: "DELETE" });
        applyConfigToForm(data, true);
        renderStatus(data);
        setMsg("Restored default config.yaml / environment variable configuration", "success");
        toast("Restored default configuration", "ok");
        globalThis.CreatorHubEngineSettings?.load?.();
        globalThis.CreatorHubTransportMatrix?.load?.();
      } catch (e) {
        setMsg("Restore failed: " + e.message, "error");
      }
    });
    if (lastStatus?.proxy) renderProxy(lastStatus.proxy);
    if (lastStatus?.bridge) renderBridge(lastStatus.bridge);
  }

  async function silentCopyText(text) {
    const clean = String(text || "").trim();
    if (!clean) return false;
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(clean);
        return true;
      }
    } catch {}
    return false;
  }

  async function startProxy() {
    const btn = $("ch-proxy-start-btn");
    const proxyPort = Number($("ch-proto-proxy-port")?.value || 2023);
    const sysProxyCheck = $("ch-proxy-manage-sysproxy");
    const manageSysProxy = sysProxyCheck ? !!sysProxyCheck.checked : true;
    if (!Number.isInteger(proxyPort) || proxyPort < 1024 || proxyPort > 65535) {
      setMsg("Built-in proxy port must be an integer between 1024 and 65535", "error");
      $("ch-proto-proxy-port")?.focus();
      return;
    }
    const caAlreadyTrusted = !!lastStatus?.proxy?.ca?.trusted;
    setMsg(
      manageSysProxy && !caAlreadyTrusted
        ? "Auto-checking the root certificate (click \"Yes\" on the system prompt the first time) and enabling the WeChat channel…"
        : (manageSysProxy ? "Enabling local Channels tunnel with one click and saving auto-recovery…" : "Starting built-in local WeChat Channels proxy (does not modify system proxy)…")
    );
    await withBusy(btn, "Connecting", async () => {
      try {
        const data = await api("/api/channels/protocol/proxy/start", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            proxy_port: proxyPort,
            enable_system_proxy: manageSysProxy,
            apply_to_config: true,
            auto_install_cert: true,
          }),
        });
        applyConfigToForm(data, true);
        renderStatus(data);
        const readyNow = Number(data?.proxy?.ready_pages || 0) > 0;
        const bridgeUrl = String(data?.proxy?.bridge_entry_url || "https://channels.weixin.qq.com/platform/bridge");
        if (readyNow) {
          setMsg("WeChat Channels channel connected ✓ Auto-restore on next launch", "success");
          toast("WeChat Channels channel connected ✓", "ok");
        } else {
          const copied = await silentCopyText(bridgeUrl);
          const copyNote = copied ? "(Bridge link auto-copied)" : "";
          if (!manageSysProxy) {
            setMsg(`Built-in Channels proxy is listening on 127.0.0.1:${proxyPort}${copyNote}, please route channels.weixin.qq.com traffic to this port`, "success");
          } else if (data?.proxy?.wechat_needs_restart) {
            setMsg(`Channel enabled ${copyNote} ✓ Follow the guide above and tap "① One-click restart WeChat”→「② Copy bridge link and open WeChat」`, "success");
          } else {
            setMsg(`Channel enabled ${copyNote} ✓ Click “Copy Bridge Link and Open WeChat” above, then paste and open it in “File Transfer Assistant” to connect automatically`, "success");
          }
          toast("Local channel is open; open the bridge link in WeChat", "ok");
        }
        globalThis.CreatorHubEngineSettings?.load?.();
        globalThis.CreatorHubTransportMatrix?.load?.();
      } catch (e) {
        setMsg("One-click connect failed:" + e.message, "error");
        toast("One-click connect failed:" + e.message, "err", 7000);
      }
    });
    if (lastStatus?.proxy) renderProxy(lastStatus.proxy);
  }

  async function stopProxy() {
    const btn = $("ch-proxy-stop-btn");
    stopAutoPoll();
    setMsg("Disconnecting channel and restoring Windows system proxy…");
    await withBusy(btn, "Disconnecting", async () => {
      try {
        const data = await api("/api/channels/protocol/proxy/stop", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ disable_auto_start: true }),
        });
        applyConfigToForm(data, true);
        renderStatus(data);
        setMsg("Closed WeChat Channels WeChat channel; system proxy restored to original state", "");
        toast("Channels WeChat channel disabled", "info");
        globalThis.CreatorHubEngineSettings?.load?.();
        globalThis.CreatorHubTransportMatrix?.load?.();
      } catch (e) {
        setMsg("Failed to close channel:" + e.message, "error");
      }
    });
    if (lastStatus?.proxy) renderProxy(lastStatus.proxy);
  }

  async function copyAndOpenWechat(url) {
    const bridgeUrl = String(url || lastStatus?.proxy?.bridge_entry_url || "https://channels.weixin.qq.com/platform/bridge").trim();
    const copied = await silentCopyText(bridgeUrl);
    try {
      const res = await api("/api/channels/protocol/wechat/open", { method: "POST" });
      if (lastStatus && res?.proxy) {
        lastStatus = { ...lastStatus, proxy: res.proxy };
        renderStatus(lastStatus);
      }
      if (res?.ok) {
        setMsg(
          (copied ? "Bridge link copied; desktop WeChat has been launched ✓ " : "Launched desktop WeChat ✓ ")
            + "Paste and send via 'File Transfer' and click to open it once; this page will turn green automatically",
          "success"
        );
        toast("Link copied and WeChat opened. Please paste it in 'File Transfer' and tap to open", "ok", 4500);
      } else {
        setMsg(
          (copied ? "Bridge link copied ✓ " : "")
            + (res?.error || "Please manually switch to WeChat on PC, paste and send it via \"File Transfer\", then open it"),
          copied ? "success" : "warning"
        );
        toast(copied ? "Bridge link copied. Switch to WeChat, paste it, and open it" : (res?.error || "Please open WeChat on PC manually"), copied ? "ok" : "err", 4500);
      }
    } catch (e) {
      if (copied) {
        setMsg("Bridge link copied ✓ Switch to 'File Transfer' on desktop WeChat, paste and send, then open it", "success");
        toast("Bridge link copied. Switch to WeChat, paste it, and open it", "ok", 4000);
      } else {
        setMsg("Failed to launch WeChat:" + e.message, "error");
      }
    }
  }

  async function restartWechat() {
    const bridgeUrl = String(lastStatus?.proxy?.bridge_entry_url || "https://channels.weixin.qq.com/platform/bridge").trim();
    await silentCopyText(bridgeUrl);
    setMsg("Restarting desktop WeChat to apply the new proxy…");
    try {
      const res = await api("/api/channels/protocol/wechat/restart", { method: "POST" });
      if (lastStatus && res?.proxy) {
        lastStatus = { ...lastStatus, proxy: res.proxy };
        renderStatus(lastStatus);
      }
      if (res?.ok) {
        setMsg(res.message || "Desktop WeChat restarted ✓ After clicking “Open WeChat”, paste and open the bridge link in “File Transfer Assistant”", "success");
        toast("Desktop WeChat has been restarted (bridge link copied)✓", "ok", 5000);
      } else {
        setMsg(res?.error || "Failed to automatically restart WeChat. Please manually quit WeChat from the bottom-right system tray and reopen it", "warning");
        toast(res?.error || "Please manually quit and restart WeChat on PC", "err", 6000);
      }
    } catch (e) {
      setMsg("Failed to restart WeChat:" + e.message, "error");
      toast("Failed to restart WeChat:" + e.message, "err", 6000);
    }
  }

  async function installProxyCert() {
    const btn = $("ch-proxy-ca-install-btn");
    setMsg("Requesting to install the local CA root certificate (please click \"Yes\" in the Windows security prompt)…");
    await withBusy(btn, "Installing", async () => {
      try {
        const res = await api("/api/channels/protocol/proxy/cert/install", { method: "POST" });
        if (lastStatus && res.proxy) {
          lastStatus = { ...lastStatus, proxy: res.proxy };
          renderStatus(lastStatus);
        } else if (res.proxy) {
          renderProxy(res.proxy);
        }
        if (res.ok) {
          setMsg(res.message || "Local CA root certificate is trusted ✓", "success");
          toast("Root certificate installed successfully ✓", "ok");
        } else {
          setMsg(res.error || "Root certificate installation incomplete", "error");
          toast(res.error || "Root certificate installation incomplete", "err", 7000);
        }
      } catch (e) {
        setMsg("Failed to install root certificate: " + e.message, "error");
        toast("Failed to install root certificate: " + e.message, "err", 7000);
      }
    });
    if (lastStatus?.proxy) renderProxy(lastStatus.proxy);
  }

  async function uninstallProxyCert() {
    const btn = $("ch-proxy-ca-uninstall-btn");
    setMsg("Uninstalling from the current user's Trusted Root Certificates…");
    await withBusy(btn, "Uninstalling", async () => {
      try {
        const res = await api("/api/channels/protocol/proxy/cert/uninstall", { method: "POST" });
        if (lastStatus && res.proxy) {
          lastStatus = { ...lastStatus, proxy: res.proxy };
          renderStatus(lastStatus);
        } else if (res.proxy) {
          renderProxy(res.proxy);
        }
        if (res.ok) {
          setMsg(res.message || "Local root certificate uninstalled", "");
          toast("Local root certificate uninstalled", "info");
        } else {
          setMsg(res.error || "Failed to uninstall root certificate", "error");
          toast(res.error || "Failed to uninstall root certificate", "err", 7000);
        }
      } catch (e) {
        setMsg("Failed to uninstall root certificate:" + e.message, "error");
      }
    });
    if (lastStatus?.proxy) renderProxy(lastStatus.proxy);
  }

  function downloadProxyCert() {
    const a = document.createElement("a");
    a.href = "/api/channels/protocol/proxy/ca.cer";
    a.download = "creatorhub-channels-ca.cer";
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  async function startBridge() {
    const btn = $("ch-bridge-start-btn");
    const debugPort = Number($("ch-bridge-debug-port")?.value || 9421);
    const cdpPort = Number($("ch-bridge-cdp-port")?.value || 9422);
    const rawPids = ($("ch-bridge-pids")?.value || "").trim();
    let allowedPids = null;
    if (rawPids) {
      const parts = rawPids.split(/[\s,，]+/).filter(Boolean);
      const parsed = parts.map(Number);
      if (parsed.some(n => !Number.isInteger(n) || n <= 0)) {
        setMsg("Invalid PID format; enter positive integers (separate multiple entries with commas)", "error");
        $("ch-bridge-pids")?.focus();
        return;
      }
      allowedPids = parsed;
    }
    setMsg("Starting local WMPF loopback bridge…");
    await withBusy(btn, "Starting", async () => {
      try {
        const data = await api("/api/channels/protocol/bridge/start", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            debug_port: debugPort,
            cdp_port: cdpPort,
            allowed_pids: allowedPids,
            apply_to_config: true,
          }),
        });
        applyConfigToForm(data, true);
        renderStatus(data);
        setMsg("WMPF local loopback bridge started and current config written ✓", "success");
        toast("WMPF local bridge started", "ok");
        globalThis.CreatorHubTransportMatrix?.load?.();
      } catch (e) {
        setMsg("Failed to start bridge:" + e.message, "error");
        toast("Failed to start bridge:" + e.message, "err", 7000);
      }
    });
    if (lastStatus?.bridge) renderBridge(lastStatus.bridge);
  }

  async function stopBridge() {
    const btn = $("ch-bridge-stop-btn");
    setMsg("Stopping bridge…");
    await withBusy(btn, "Stopping", async () => {
      try {
        const data = await api("/api/channels/protocol/bridge/stop", { method: "POST" });
        applyConfigToForm(data, true);
        renderStatus(data);
        setMsg("WMPF local loopback bridge stopped", "");
        toast("WMPF local bridge stopped", "info");
        globalThis.CreatorHubTransportMatrix?.load?.();
      } catch (e) {
        setMsg("Failed to stop bridging:" + e.message, "error");
      }
    });
    if (lastStatus?.bridge) renderBridge(lastStatus.bridge);
  }

  async function copyPageUrl(url) {
    const text = String(url || "").trim();
    if (!text) return false;
    if (typeof copyTextValue === "function") {
      return copyTextValue(text, "Channels page link copied", "Copy failed. Please copy the link manually");
    }
    try {
      await navigator.clipboard.writeText(text);
      toast("Channels page link copied", "ok", 1800);
      return true;
    } catch (e) {
      toast("Copy failed. Please copy the link manually", "err");
      return false;
    }
  }

  return {
    load,
    onModeChange,
    fillEndpoint,
    discover,
    probe,
    save,
    reset,
    startProxy,
    stopProxy,
    installProxyCert,
    uninstallProxyCert,
    downloadProxyCert,
    copyPageUrl,
    copyAndOpenWechat,
    restartWechat,
    pollOnce,
    stopAutoPoll,
    startBridge,
    stopBridge,
  };
})();
globalThis.CreatorHubChannelsProtocol = CreatorHubChannelsProtocol;
const QMAP = { "": "Default", highest: "Original", "1080": "1080P", "720": "720P", "540": "540P", lowest: "Data saver" };

// 10b-diagnostics.js — Compact system log viewer, runtime debug level switching, one-click copy of troubleshooting summary, and sanitized diagnostic bundle export.
function openDiagnosticsSettings() {
  switchTab("settings");
  globalThis.CreatorHubWorkbench?.showSection?.("settings", "diagnostics");
  globalThis.CreatorHubDiagnostics?.load?.();
}

const CreatorHubDiagnostics = (() => {
  let filterLevel = "warn";
  let logSource = "memory";
  let searchTimer = null;
  let lastLogDir = "";
  let cachedEntries = [];

  function fmtBytes(bytes) {
    const n = Number(bytes || 0);
    if (n < 1024) return n + " B";
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + " KB";
    return (n / (1024 * 1024)).toFixed(2) + " MB";
  }

  function compactTimestamp(ts) {
    const s = String(ts || "").trim();
    // 2026-11-23 17:43:13.931 -> 11-23 17:43:13.931 (full timestamp kept for hover tooltip)
    return /^\d{4}-\d{2}-\d{2}\s+/.test(s) ? s.slice(5) : (s || "-");
  }

  function levelBadge(level) {
    const lv = String(level || "INFO").toUpperCase();
    if (lv === "ERROR" || lv === "CRITICAL") return `<span class="pill failed bare">${esc(lv === "CRITICAL" ? "CRIT" : "ERROR")}</span>`;
    if (lv === "WARNING" || lv === "WARN") return `<span class="pill pending bare">WARN</span>`;
    if (lv === "DEBUG") return `<span class="pill skipped bare">DEBUG</span>`;
    return `<span class="pill downloading bare">INFO</span>`;
  }

  function rowToneClass(level) {
    const lv = String(level || "").toUpperCase();
    if (lv === "ERROR" || lv === "CRITICAL") return " lvl-error";
    if (lv === "WARNING" || lv === "WARN") return " lvl-warn";
    return "";
  }

  function syncFilterButtons() {
    document.querySelectorAll("#diagnostics-card [data-diag-lvl]").forEach(btn => {
      btn.classList.toggle("active", btn.dataset.diagLvl === filterLevel);
    });
    const warnCard = $("diag-card-warn");
    const errCard = $("diag-card-err");
    if (warnCard) warnCard.classList.toggle("is-active-filter", filterLevel === "warn");
    if (errCard) errCard.classList.toggle("is-active-filter", filterLevel === "error");
  }

  function syncSearchClearButton() {
    const input = $("diag-search-input");
    const clearBtn = $("diag-search-clear");
    if (clearBtn && input) clearBtn.hidden = !input.value.length;
  }

  function renderMeta(data) {
    const counts = data?.memory_counts || {};
    const warns = Number(counts.warnings || 0);
    const errs = Number(counts.errors || 0);
    const total = Number(counts.total || 0);
    const warnPlusErr = warns + errs;
    const activeLvl = String(data?.level || "info").toLowerCase();

    // 1. Record mode cards and segmented switches
    const lvlPill = $("diag-level-pill");
    if (lvlPill) {
      const modeMap = {
        info: ["is-info", "Concise INFO"],
        debug: ["is-debug", "DEBUG"],
        warning: ["is-warn", "WARN: alert only"],
      };
      const [tone, label] = modeMap[activeLvl] || modeMap.info;
      lvlPill.className = "diag-mode-pill " + tone;
      lvlPill.innerHTML = `<i class="diag-dot"></i>${esc(label)}`;
    }
    document.querySelectorAll("#diagnostics-card [data-diag-mode]").forEach(btn => {
      btn.classList.toggle("active", btn.dataset.diagMode === activeLvl);
    });
    const modeHint = $("diag-mode-hint");
    if (modeHint) {
      modeHint.textContent = activeLvl === "debug"
        ? "Logging detailed debug info; switch back to concise after reproducing"
        : activeLvl === "warning"
          ? "Log only alerts and errors; routine operations stay silent"
          : "Silent high-frequency polling by default; only key traces and exceptions are kept";
    }

    // 2. Alert & error metric cards
    const warnNum = $("diag-warn-num");
    if (warnNum) warnNum.textContent = String(warns);
    const errNum = $("diag-err-num");
    if (errNum) errNum.textContent = String(errs);
    const warnCard = $("diag-card-warn");
    if (warnCard) warnCard.classList.toggle("has-warn", warns > 0);
    const errCard = $("diag-card-err");
    if (errCard) errCard.classList.toggle("has-err", errs > 0);

    // 3. Local storage usage card
    const filesCount = Array.isArray(data?.files) ? data.files.length : 0;
    const fileCntEl = $("diag-file-cnt");
    if (fileCntEl) fileCntEl.textContent = `${filesCount}  files`;
    const sizeValEl = $("diag-size-val");
    if (sizeValEl) sizeValEl.textContent = fmtBytes(data?.total_bytes || 0);

    // 4. Console top-bar count pills
    const cntWarn = $("diag-cnt-warn");
    if (cntWarn) cntWarn.textContent = String(warnPlusErr);
    const cntErr = $("diag-cnt-err");
    if (cntErr) cntErr.textContent = String(errs);
    const cntAll = $("diag-cnt-all");
    if (cntAll) cntAll.textContent = String(total);

    // 5. Bottom directory path display
    if (data?.log_dir) {
      lastLogDir = String(data.log_dir);
      const dirCode = $("diag-dir-code");
      if (dirCode) {
        dirCode.textContent = lastLogDir;
        dirCode.title = lastLogDir;
      }
    }
  }

  function renderEntries(entries, totalMemoryCount = 0) {
    const box = $("diag-log-list");
    if (!box) return;
    cachedEntries = Array.isArray(entries) ? entries : [];

    if (!cachedEntries.length) {
      const hasQuery = Boolean($("diag-search-input")?.value?.trim());
      if (hasQuery) {
        box.innerHTML = `<div class="diag-empty-state">
          <div class="diag-empty-halo is-neutral"><svg aria-hidden="true"><use href="#i-search"/></svg></div>
          <div class="diag-empty-title">No matching log entries</div>
          <div class="diag-empty-sub">Try shortening the search keyword, or switch the log source and retry.</div>
          <div class="diag-empty-act"><button type="button" class="ghost sm" onclick="CreatorHubDiagnostics.clearSearch()">Clear Search Criteria</button></div>
        </div>`;
        return;
      }
      const isFiltered = filterLevel !== "all";
      const actionBtn = isFiltered
        ? `<div class="diag-empty-act"><button type="button" class="ghost sm" onclick="CreatorHubDiagnostics.setFilter('all')">View all compact run logs${totalMemoryCount ? ` (${totalMemoryCount} items)` : ""}</button></div>`
        : "";
      box.innerHTML = `<div class="diag-empty-state">
        <div class="diag-empty-halo"><svg aria-hidden="true"><use href="#i-check"/></svg></div>
        <div class="diag-empty-title">${filterLevel === "error" ? "No error records yet" : isFiltered ? "Running healthy, no alerts or errors" : "No run logs yet"}</div>
        <div class="diag-empty-sub">Service startup, write-operation traces, and background scheduling are all running normally; high-frequency page polling has been auto-muted and won't cause redundant spam.</div>
        ${actionBtn}
      </div>`;
      return;
    }

    box.innerHTML = cachedEntries.map((item, idx) => {
      const reqBadge = item.req_id ? `<span class="diag-log-req">req=${esc(item.req_id)}</span>` : "";
      const excBlock = item.exception
        ? `<details class="diag-log-exc"><summary>Expand exception stack details</summary><pre>${esc(item.exception)}</pre></details>`
        : "";
      return `<div class="diag-log-row${rowToneClass(item.level)}">
        <span class="diag-log-ts" title="${esc(item.timestamp || "")}">${esc(compactTimestamp(item.timestamp))}</span>
        <span>${levelBadge(item.level)}</span>
        <span><span class="diag-log-mod" title="${esc(item.logger || "")}">${esc(item.logger || "app")}</span></span>
        <span class="diag-log-msg">${reqBadge}${esc(item.message || "")}</span>
        <button type="button" class="diag-row-copy" onclick="CreatorHubDiagnostics.copyEntry(${idx})" title="Copy this log entry">Copy</button>
        ${excBlock}
      </div>`;
    }).join("");
  }

  async function load() {
    if (!$("diagnostics-card")) return;
    syncFilterButtons();
    syncSearchClearButton();
    const q = $("diag-search-input")?.value?.trim() || "";
    const params = new URLSearchParams({
      level: filterLevel,
      source: logSource,
      limit: "150",
    });
    if (q) params.set("q", q);
    try {
      const data = await api("/api/diagnostics/logs?" + params.toString());
      renderMeta(data);
      renderEntries(data.entries || [], Number(data?.memory_counts?.total || 0));
    } catch (e) {
      const box = $("diag-log-list");
      if (box) {
        box.innerHTML = `<div class="diag-empty-state">
          <div class="diag-empty-halo is-neutral"><svg aria-hidden="true"><use href="#i-alert"/></svg></div>
          <div class="diag-empty-title">Failed to read logs</div>
          <div class="diag-empty-sub">${esc(e.message)}</div>
        </div>`;
      }
    }
  }

  function setFilter(nextLevel) {
    filterLevel = ["all", "warn", "error"].includes(nextLevel) ? nextLevel : "warn";
    syncFilterButtons();
    load();
  }

  function setSource(nextSource) {
    logSource = ["memory", "error.log", "app.log"].includes(nextSource) ? nextSource : "memory";
    load();
  }

  function onSearchInput() {
    syncSearchClearButton();
    clearTimeout(searchTimer);
    searchTimer = setTimeout(load, 200);
  }

  function clearSearch() {
    const input = $("diag-search-input");
    if (!input) return;
    input.value = "";
    syncSearchClearButton();
    input.focus();
    load();
  }

  async function changeLevel(nextLevel) {
    const msgEl = $("diag-status-msg");
    try {
      const res = await api("/api/diagnostics/log-level", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ level: nextLevel }),
      });
      if (msgEl) msgEl.textContent = res.note || "";
      toast(res.note || "Log level updated", nextLevel === "debug" ? "info" : "ok", 4200);
      await load();
    } catch (e) {
      toast("Failed to switch log level:" + e.message, "err");
      await load();
    }
  }

  async function openDir() {
    try {
      await api("/api/diagnostics/open-dir", { method: "POST" });
      toast("Log directory opened in file manager", "ok", 2200);
    } catch (e) {
      toast("Failed to open log directory:" + e.message, "err");
    }
  }

  async function clearLogs() {
    if (!await uiConfirm({
      title: "Clean Up Local History Logs",
      message: "Confirm clearing current app.log, error.log, and historical rolling backup logs? This will not affect any account profiles, databases, or media files.",
      okText: "Confirm cleanup",
      danger: true,
    })) return;
    try {
      await api("/api/diagnostics/clear-logs", { method: "POST" });
      toast("Historical log files cleaned", "ok");
      await load();
    } catch (e) {
      toast("Failed to clean up logs:" + e.message, "err");
    }
  }

  async function copyTextFallback(text) {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return;
    }
    const area = document.createElement("textarea");
    area.value = text;
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    document.execCommand("copy");
    area.remove();
  }

  async function copyDirPath() {
    if (!lastLogDir) return;
    try {
      await copyTextFallback(lastLogDir);
      toast("Copied the log directory path", "ok", 2000);
    } catch {
      toast("Failed to copy path", "err");
    }
  }

  async function copyEntry(index) {
    const item = cachedEntries[index];
    if (!item) return;
    const reqPart = item.req_id ? `[req=${item.req_id}] ` : "";
    const text = `${item.timestamp || ""} | ${item.level || "INFO"} | ${item.logger || "app"} | ${reqPart}${item.message || ""}`
      + (item.exception ? `\n${item.exception}` : "");
    try {
      await copyTextFallback(text);
      toast("Copied this log entry", "ok", 1800);
    } catch {
      toast("Copy failed", "err");
    }
  }

  async function copyReport() {
    const btn = $("diag-copy-report-btn");
    const note = $("diag-issue-note")?.value?.trim() || "";
    await withBusy(btn, "Generating", async () => {
      try {
        const res = await api("/api/diagnostics/report-text", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ note }),
        });
        await copyTextFallback(res.text || "");
        toast("Copied the sanitized troubleshooting summary — paste and send it directly to the developer", "ok", 4000);
      } catch (e) {
        toast("Failed to copy troubleshooting summary: " + e.message, "err");
      }
    });
  }

  function exportZip() {
    const note = $("diag-issue-note")?.value?.trim() || "";
    const params = new URLSearchParams();
    if (note) params.set("note", note);
    const url = "/api/diagnostics/export.zip" + (params.toString() ? "?" + params.toString() : "");
    const link = document.createElement("a");
    link.href = url;
    link.rel = "noopener";
    document.body.appendChild(link);
    link.click();
    link.remove();
    toast("Exporting anonymized diagnostic archive (.zip)…", "ok", 3200);
  }

  return {
    load,
    setFilter,
    setSource,
    onSearchInput,
    clearSearch,
    changeLevel,
    openDir,
    clearLogs,
    copyDirPath,
    copyEntry,
    copyReport,
    exportZip,
  };
})();

globalThis.CreatorHubDiagnostics = CreatorHubDiagnostics;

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

// 13b-transcripts.js — Minimal config wizard for all-platform video/image-text transcript extraction and cross-page one-click extraction.
let TR_SETTINGS_STATE = null;
let TR_ALL_PRESETS = [];
let TR_CUSTOM_PRESETS = [];
let TR_CHANNELS_STATE = { active_channel_id: "default", channels: [] };
let TR_ACTIVE_SCENE = "no_asr"; // no_asr | siliconflow | local | custom_asr

const TR_ASR_QUICK_PRESETS = {
  siliconflow: {
    base_url: "https://api.siliconflow.cn/v1",
    model: "FunAudioLLM/SenseVoiceSmall",
    hint: "Selected \"SiliconFlow SenseVoice\" — just paste your SiliconFlow API key and save",
  },
  groq: {
    base_url: "https://api.groq.com/openai/v1",
    model: "whisper-large-v3-turbo",
    hint: "Groq Whisper filled in (if on a mainland China network, the advanced option has been auto-switched to follow the system proxy)",
  },
  openai: {
    base_url: "https://api.openai.com/v1",
    model: "gpt-4o-mini-transcribe",
    hint: "OpenAI official speech-to-text API filled in. Please enter your OpenAI API Key",
  },
  local: {
    base_url: "http://127.0.0.1:8000/v1",
    model: "Systran/faster-whisper-small",
    hint: "Switched to local offline service mode (no API Key required)",
  },
};

function openTranscriptSettingsSection() {
  if (typeof switchTab === "function") switchTab("settings", true);
  globalThis.CreatorHubWorkbench?.showSection?.("settings", "transcript");
}
window.openTranscriptSettingsSection = openTranscriptSettingsSection;

function openMediaInHubForTranscript(sourceKind, sourceId, { autoExtract = true, presetId = "" } = {}) {
  const sid = Number(sourceId || 0);
  if (!sourceKind || !sid) return;
  const target = {
    uid: `${sourceKind}:${sid}`,
    source_kind: sourceKind,
    id: sid,
    autoExtract: Boolean(autoExtract),
    preset_id: presetId || "",
    keepSelection: true,
  };
  window.__chMediaPreset = target;
  if (typeof switchTab === "function") switchTab("media-hub", true);
  setTimeout(() => {
    window.dispatchEvent(new CustomEvent("creatorhub:media-select", { detail: target }));
  }, 60);
}
window.openMediaInHubForTranscript = openMediaInHubForTranscript;

async function batchExtractFromModule(sourceKind, idsIterable) {
  const ids = [...(idsIterable || [])].map(Number).filter(n => n > 0);
  if (!ids.length) {
    toast("Select at least 1 record first", "info");
    return;
  }
  if (!TR_ALL_PRESETS.length) {
    await loadTranscriptSettings().catch(() => {});
  }
  const presets = TR_ALL_PRESETS.length
    ? TR_ALL_PRESETS
    : [
        { id: "clean_copy", name: "Voiceover-polished pure copy" },
        { id: "viral_breakdown", name: "Viral structure breakdown" },
        { id: "storyboard_script", name: "Shot-by-shot verbatim script table" },
        { id: "cross_platform_rewrite", name: "Cross-platform derivative rewrite" },
      ];
  const chosenPreset = await uiSelect({
    title: `Bulk extract copy and AI breakdown (total ${ids.length} )`,
    hint: "The system reads native subtitles directly first (zero cost) and automatically reuses the cache for the same video; after submission, check real-time progress in “Activity Center” at the top right.",
    value: TR_SETTINGS_STATE?.default_preset_id || "clean_copy",
    options: presets.map(p => ({ value: p.id, label: p.name })),
  });
  if (!chosenPreset) return;

  const btn = evtBtn();
  await withBusy(btn, "Queuing", async () => {
    try {
      const res = await api("/api/transcripts/batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: ids.map(id => ({ source_kind: sourceKind, source_id: id })),
          preset_id: chosenPreset,
        }),
      });
      toast(
        `Added to batch caption extraction queue (total ${res.batch?.total_count || ids.length} ), check progress in "Activity Center" in the top bar or go to "Summary Preview Library" to review`,
        "ok",
        5500
      );
    } catch (e) {
      toast("Bulk extraction submission failed:" + e.message, "err", 6500);
    }
  });
}
window.batchExtractFromModule = batchExtractFromModule;

// ─────────────────── Scenario card detection with minimal linkage ───────────────────

function inferTrSceneFromSettings(s) {
  if (!s) return "no_asr";
  if (s.asr_mode === "subtitle_only") return "no_asr";
  if (s.asr_mode === "multimodal_audio") return "custom_asr";
  if (s.asr_source === "channel") return "custom_asr";
  const base = String(s.asr_base_url || "").trim().toLowerCase();
  if (!base) return "no_asr";
  if (base.includes("siliconflow.cn")) return "siliconflow";
  if (base.includes("127.0.0.1") || base.includes("localhost")) return "local";
  return "custom_asr";
}

function renderTrSceneCards() {
  document.querySelectorAll("[data-tr-scene]").forEach(btn => {
    const active = btn.dataset.trScene === TR_ACTIVE_SCENE;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-checked", active ? "true" : "false");
  });
  if ($("tr-scene-no-asr-note")) $("tr-scene-no-asr-note").hidden = TR_ACTIVE_SCENE !== "no_asr";
  if ($("tr-scene-sf-box")) $("tr-scene-sf-box").hidden = TR_ACTIVE_SCENE !== "siliconflow";
  if ($("tr-scene-local-box")) $("tr-scene-local-box").hidden = TR_ACTIVE_SCENE !== "local";
  if ($("tr-scene-custom-box")) $("tr-scene-custom-box").hidden = TR_ACTIVE_SCENE !== "custom_asr";
}

function maybePrepareAsrKeyChange(nextBaseUrl) {
  const savedBase = String(TR_SETTINGS_STATE?.asr_base_url || "").trim();
  if (TR_SETTINGS_STATE?.asr_api_key_set && savedBase && savedBase !== String(nextBaseUrl || "").trim()) {
    if ($("tr-clear-asr-key")) $("tr-clear-asr-key").checked = true;
  }
}

function selectTrQuickScene(scene) {
  TR_ACTIVE_SCENE = scene;
  if (scene === "no_asr") {
    if ($("tr-asr-mode")) $("tr-asr-mode").value = "subtitle_only";
    if ($("tr-asr-source")) $("tr-asr-source").value = "custom";
  } else if (scene === "siliconflow") {
    const sfBase = TR_ASR_QUICK_PRESETS.siliconflow.base_url;
    maybePrepareAsrKeyChange(sfBase);
    if ($("tr-asr-mode")) $("tr-asr-mode").value = "openai_whisper";
    if ($("tr-asr-source")) $("tr-asr-source").value = "custom";
    if ($("tr-asr-base")) $("tr-asr-base").value = sfBase;
    if ($("tr-asr-model")) $("tr-asr-model").value = TR_ASR_QUICK_PRESETS.siliconflow.model;
    if ($("tr-sf-key") && $("tr-asr-key")) $("tr-sf-key").value = $("tr-asr-key").value;
    if (TR_SETTINGS_STATE?.system_proxy_detected && $("tr-proxy-mode") && $("tr-proxy-mode").value === "direct") {
      $("tr-proxy-mode").value = "system";
      onTrProxyModeChange();
    }
  } else if (scene === "local") {
    const locBase = ($("tr-local-base")?.value || "").trim() || TR_ASR_QUICK_PRESETS.local.base_url;
    const locModel = ($("tr-local-model")?.value || "").trim() || TR_ASR_QUICK_PRESETS.local.model;
    maybePrepareAsrKeyChange(locBase);
    if ($("tr-asr-mode")) $("tr-asr-mode").value = "openai_whisper";
    if ($("tr-asr-source")) $("tr-asr-source").value = "custom";
    if ($("tr-local-base")) $("tr-local-base").value = locBase;
    if ($("tr-local-model")) $("tr-local-model").value = locModel;
    if ($("tr-asr-base")) $("tr-asr-base").value = locBase;
    if ($("tr-asr-model")) $("tr-asr-model").value = locModel;
    if (TR_SETTINGS_STATE?.asr_api_key_set && $("tr-clear-asr-key")) {
      $("tr-clear-asr-key").checked = true;
    }
  } else if (scene === "custom_asr") {
    if ($("tr-asr-mode") && $("tr-asr-mode").value === "subtitle_only") {
      $("tr-asr-mode").value = "openai_whisper";
    }
  }
  renderTrSceneCards();
  onTrAsrModeChange();
  csSyncAll();
}
window.selectTrQuickScene = selectTrQuickScene;

function syncTrInlineKeyToMain(val) {
  if ($("tr-asr-key")) {
    $("tr-asr-key").disabled = false;
    $("tr-asr-key").value = val;
  }
  if (val && $("tr-clear-asr-key")) $("tr-clear-asr-key").checked = false;
  syncTrStatusBanner();
}
window.syncTrInlineKeyToMain = syncTrInlineKeyToMain;

function syncTrLocalFields() {
  const b = ($("tr-local-base")?.value || "").trim();
  const m = ($("tr-local-model")?.value || "").trim();
  maybePrepareAsrKeyChange(b);
  if ($("tr-asr-base")) $("tr-asr-base").value = b;
  if ($("tr-asr-model")) $("tr-asr-model").value = m;
  syncTrStatusBanner();
}
window.syncTrLocalFields = syncTrLocalFields;

function syncTrMirrorModel(val) {
  if ($("tr-asr-model")) $("tr-asr-model").value = val;
  syncTrStatusBanner();
}

function applyTrAutoAsrChannel() {
  const cand = TR_SETTINGS_STATE?.auto_asr_candidate;
  if (!cand) return;
  TR_ACTIVE_SCENE = "custom_asr";
  if ($("tr-asr-mode")) $("tr-asr-mode").value = "openai_whisper";
  if ($("tr-asr-source")) $("tr-asr-source").value = "channel";
  if ($("tr-asr-channel-id")) $("tr-asr-channel-id").value = cand.channel_id;
  if ($("tr-asr-model-ch")) $("tr-asr-model-ch").value = cand.model;
  if ($("tr-asr-model")) $("tr-asr-model").value = cand.model;
  renderTrSceneCards();
  onTrAsrModeChange();
  csSyncAll();
  toast(`Reused shared channel "$"{cand.channel_name}」's voice model ${cand.model}, just tap "Save Settings" at the bottom`, "ok", 4500);
}
window.applyTrAutoAsrChannel = applyTrAutoAsrChannel;

function applyTrAsrQuickPreset(key) {
  TR_ACTIVE_SCENE = "custom_asr";
  if (key === "reuse_channel") {
    if ($("tr-asr-mode")) $("tr-asr-mode").value = "openai_whisper";
    if ($("tr-asr-source")) $("tr-asr-source").value = "channel";
    onTrAsrChannelChange();
    renderTrSceneCards();
    onTrAsrModeChange();
    csSyncAll();
    toast("Switched to reusing shared model channel; ensure the channel provider supports /audio/transcriptions", "info", 4200);
    return;
  }
  const spec = TR_ASR_QUICK_PRESETS[key];
  if (!spec) return;
  maybePrepareAsrKeyChange(spec.base_url);
  if ($("tr-asr-mode")) $("tr-asr-mode").value = "openai_whisper";
  if ($("tr-asr-source")) $("tr-asr-source").value = "custom";
  if ($("tr-asr-base")) $("tr-asr-base").value = spec.base_url;
  if ($("tr-asr-model")) $("tr-asr-model").value = spec.model;
  if ($("tr-asr-model-ch")) $("tr-asr-model-ch").value = spec.model;
  if (key === "groq" && $("tr-proxy-mode") && $("tr-proxy-mode").value === "direct") {
    $("tr-proxy-mode").value = "system";
    onTrProxyModeChange();
  }
  renderTrSceneCards();
  onTrAsrModeChange();
  csSyncAll();
  toast(spec.hint, "info", 4500);
}

// ─────────────────── Shared channel and smart filter model selector ───────────────────

function getSelectedTrLlmChannel() {
  const channels = TR_CHANNELS_STATE.channels || [];
  const chosenId = $("tr-llm-channel-id")?.value || TR_CHANNELS_STATE.active_channel_id || "default";
  return channels.find(c => c.id === chosenId) || channels[0] || null;
}

function populateTrChannelSelectors(asrChId = "", llmChId = "") {
  const channels = TR_CHANNELS_STATE.channels || [];
  const active = channels.find(c => c.id === TR_CHANNELS_STATE.active_channel_id) || channels[0];
  const activeRecModel = active?.recommended_llm_model || active?.model || "";
  const activeHint = active
    ? `${active.display_name}${activeRecModel ? `（${activeRecModel}）` : ""}`
    : "Default channel";

  const llmOptsHtml =
    `<option value="">Follow currently active channel · ${esc(activeHint)}</option>` +
    channels
      .map(c => {
        const mLabel = c.recommended_llm_model || c.model || "No model selected";
        return `<option value="${esc(c.id)}">${esc(c.display_name)} · ${esc(mLabel)}</option>`;
      })
      .join("");

  const asrOptsHtml =
    `<option value="">Follow currently active channel · ${esc(active?.display_name || "Default channel")}</option>` +
    channels
      .map(c => {
        const asrTag = c.asr_models?.length ? `(Incl. voice model ${c.asr_models[0].id}）` : "";
        return `<option value="${esc(c.id)}">${esc(c.display_name)}${esc(asrTag)}</option>`;
      })
      .join("");

  const asrSel = $("tr-asr-channel-id");
  if (asrSel) {
    asrSel.innerHTML = asrOptsHtml;
    asrSel.value = asrChId && [...asrSel.options].some(o => o.value === asrChId) ? asrChId : "";
  }
  const llmSel = $("tr-llm-channel-id");
  if (llmSel) {
    llmSel.innerHTML = llmOptsHtml;
    llmSel.value = llmChId && [...llmSel.options].some(o => o.value === llmChId) ? llmChId : "";
  }
}

function populateTrLlmModelPicker(preferredModelOverride = "") {
  const picker = $("tr-llm-model-select");
  const manualWrap = $("tr-llm-override-wrap");
  const manualInput = $("tr-llm-model-override");
  const hintEl = $("tr-model-filter-hint");
  if (!picker) return;

  const ch = getSelectedTrLlmChannel();
  const llmModels = Array.isArray(ch?.llm_models) ? ch.llm_models : [];
  const excludedModels = Array.isArray(ch?.excluded_models) ? ch.excluded_models : [];
  const recModel = ch?.recommended_llm_model || ch?.model || "";

  let html = `<option value="">Auto-use channel-recommended model${recModel ? `（${esc(recModel)}）` : ""}</option>`;
  for (const m of llmModels) {
    const vBadge = m.vision_likely ? " · Supports image-text/on-screen subtitle recognition" : "";
    html += `<option value="${esc(m.id)}">${esc(m.id)}${esc(vBadge)}</option>`;
  }
  html += `<option value="__custom__">Manually enter another model ID…</option>`;
  picker.innerHTML = html;

  const overrideVal = String(preferredModelOverride || "").trim();
  if (!overrideVal) {
    picker.value = "";
    if (manualWrap) manualWrap.hidden = true;
    if (manualInput) manualInput.value = "";
  } else if (llmModels.some(m => m.id === overrideVal)) {
    picker.value = overrideVal;
    if (manualWrap) manualWrap.hidden = true;
    if (manualInput) manualInput.value = overrideVal;
  } else {
    picker.value = "__custom__";
    if (manualWrap) manualWrap.hidden = false;
    if (manualInput) manualInput.value = overrideVal;
  }

  if (hintEl) {
    if (!ch || !ch.base_url) {
      hintEl.textContent = "Note: The selected shared channel has no API endpoint configured. Click \"Manage shared model channels\" in the top right to add one.";
    } else if (llmModels.length > 0) {
      const exNames = excludedModels.slice(0, 3).map(x => x.id).join("、");
      const exNote = excludedModels.length > 0
        ? `(Auto-hidden ${excludedModels.length}  image-generation/dedicated models: ${exNames}${excludedModels.length > 3 ? " etc." : ""}）`
        : "";
      hintEl.textContent = `✓ Removed from "${ch.display_name}」 detected ${llmModels.length}  available breakdown models${exNote}, just select it to use.`;
    } else if (recModel) {
      hintEl.textContent = `Currently will use channel model "${recModel}」; to pick from a list, you can pull the model catalog in 「Manage Shared Model Channels」.`;
    } else {
      hintEl.textContent = "The model list hasn't been fetched for this channel yet. You can select 'Manually enter another model ID' to enter the model name.";
    }
  }
  csSyncAll();
}

function onTrLlmChannelSelectChange() {
  populateTrLlmModelPicker("");
  syncTrStatusBanner();
}
window.onTrLlmChannelSelectChange = onTrLlmChannelSelectChange;

function onTrLlmModelPickerChange() {
  const picker = $("tr-llm-model-select");
  const manualWrap = $("tr-llm-override-wrap");
  const manualInput = $("tr-llm-model-override");
  if (!picker) return;
  if (picker.value === "__custom__") {
    if (manualWrap) manualWrap.hidden = false;
    if (manualInput) manualInput.focus();
  } else {
    if (manualWrap) manualWrap.hidden = true;
    if (manualInput) manualInput.value = picker.value || "";
  }
  syncTrStatusBanner();
}
window.onTrLlmModelPickerChange = onTrLlmModelPickerChange;

function onTrAsrChannelChange() {
  const cid = $("tr-asr-channel-id")?.value || TR_CHANNELS_STATE.active_channel_id || "default";
  const ch = (TR_CHANNELS_STATE.channels || []).find(c => c.id === cid);
  if (ch?.asr_models?.length && $("tr-asr-model-ch")) {
    $("tr-asr-model-ch").value = ch.asr_models[0].id;
    syncTrMirrorModel(ch.asr_models[0].id);
  }
  syncTrStatusBanner();
}
window.onTrAsrChannelChange = onTrAsrChannelChange;

async function refreshTrSharedChannels() {
  await loadTranscriptSettings();
  toast("Refreshed shared channels and available models list", "ok", 2200);
}
window.refreshTrSharedChannels = refreshTrSharedChannels;

function populateTrPresetSelector(selectedId = "") {
  const sel = $("tr-default-preset");
  if (!sel) return;
  sel.innerHTML = (TR_ALL_PRESETS || [])
    .map(p => `<option value="${esc(p.id)}">${esc(p.name)}${p.builtin ? "" : "(Custom)"}</option>`)
    .join("");
  if (selectedId && [...sel.options].some(o => o.value === selectedId)) sel.value = selectedId;
  onTrPresetSelectChange();
}

function onTrPresetSelectChange() {
  const pid = $("tr-default-preset")?.value || "clean_copy";
  const found = (TR_ALL_PRESETS || []).find(p => p.id === pid);
  if ($("tr-preset-desc") && found) {
    $("tr-preset-desc").textContent = found.description || found.system_prompt?.slice(0, 90) || "";
  }
}

function onTrAsrModeChange() {
  const mode = $("tr-asr-mode")?.value || "openai_whisper";
  const src = $("tr-asr-source")?.value || "custom";
  const isWhisper = mode === "openai_whisper";
  if ($("tr-asr-source-wrap")) $("tr-asr-source-wrap").hidden = !isWhisper;
  if ($("tr-asr-channel-box")) $("tr-asr-channel-box").hidden = !(isWhisper && src === "channel");
  if ($("tr-asr-custom-box")) $("tr-asr-custom-box").hidden = !(isWhisper && src === "custom");
  syncTrStatusBanner();
  csSyncAll();
}

function onTrLlmSourceChange() {
  const isCustom = ($("tr-llm-source")?.value || "channel") === "custom";
  if ($("tr-llm-channel-wrap")) $("tr-llm-channel-wrap").hidden = isCustom;
  if ($("tr-llm-picker-wrap")) $("tr-llm-picker-wrap").hidden = isCustom;
  if ($("tr-llm-custom-box")) $("tr-llm-custom-box").hidden = !isCustom;
  syncTrStatusBanner();
  csSyncAll();
}

function onTrProxyModeChange() {
  const mode = $("tr-proxy-mode")?.value || "direct";
  if ($("tr-proxy-url-wrap")) $("tr-proxy-url-wrap").hidden = mode !== "custom";
}

function onTrClearKeyToggle(kind) {
  if (kind === "asr") {
    const clr = Boolean($("tr-clear-asr-key")?.checked);
    const inp = $("tr-asr-key");
    if (inp) { inp.disabled = clr; if (clr) inp.value = ""; }
    if (clr && $("tr-sf-key")) $("tr-sf-key").value = "";
  } else {
    const clr = Boolean($("tr-clear-llm-key")?.checked);
    const inp = $("tr-llm-key");
    if (inp) { inp.disabled = clr; if (clr) inp.value = ""; }
  }
}

function syncTrStatusBanner() {
  const strip = $("tr-status-strip");
  const title = $("tr-status-title");
  const desc = $("tr-status-desc");
  const reuseBtn = $("tr-auto-reuse-btn");
  const reuseLbl = $("tr-auto-reuse-label");
  if (!strip || !title || !desc) return;

  const autoCand = TR_SETTINGS_STATE?.auto_asr_candidate;
  if (reuseBtn && reuseLbl) {
    if (autoCand && TR_ACTIVE_SCENE === "no_asr") {
      reuseBtn.hidden = false;
      reuseLbl.textContent = `One-click reuse of 「${autoCand.channel_name}」 voice capability`;
    } else {
      reuseBtn.hidden = true;
    }
  }

  const channels = TR_CHANNELS_STATE.channels || [];
  let asrReady = false;
  let asrLabel = "";

  if (TR_ACTIVE_SCENE === "no_asr" || $("tr-asr-mode")?.value === "subtitle_only") {
    asrReady = true;
    asrLabel = autoCand ? `Auto-reuse ${autoCand.channel_name}` : "Native subtitles + burned-in caption visual fallback (no speech key required)";
  } else if (TR_ACTIVE_SCENE === "siliconflow") {
    const hasKey = Boolean(($("tr-sf-key")?.value || $("tr-asr-key")?.value || "").trim()) ||
      (TR_SETTINGS_STATE?.asr_api_key_set && String(TR_SETTINGS_STATE?.asr_base_url || "").includes("siliconflow.cn"));
    asrReady = hasKey;
    asrLabel = hasKey ? "SiliconFlow SenseVoice" : "Paste your SiliconFlow API Key";
  } else if (TR_ACTIVE_SCENE === "local") {
    const lb = ($("tr-local-base")?.value || $("tr-asr-base")?.value || "").trim();
    asrReady = Boolean(lb);
    asrLabel = asrReady ? "Local offline voice service" : "Please enter the local service address";
  } else {
    const asrMode = $("tr-asr-mode")?.value || "openai_whisper";
    const asrSrc = $("tr-asr-source")?.value || "custom";
    if (asrMode === "multimodal_audio") {
      asrReady = true;
      asrLabel = "Multimodal native audio direct output";
    } else if (asrSrc === "channel") {
      const cid = $("tr-asr-channel-id")?.value || TR_CHANNELS_STATE.active_channel_id || "default";
      const ch = channels.find(c => c.id === cid);
      const m = ($("tr-asr-model-ch")?.value || $("tr-asr-model")?.value || "").trim();
      asrReady = Boolean(ch?.base_url && m);
      asrLabel = asrReady ? `${ch.display_name} · ${m}` : "Select a channel and enter the voice model";
    } else {
      const b = ($("tr-asr-base")?.value || "").trim();
      const m = ($("tr-asr-model")?.value || "").trim();
      asrReady = Boolean(b && m);
      asrLabel = asrReady ? `ASR · ${m}` : "Complete the voice API endpoint and model";
    }
  }

  const llmOn = $("tr-llm-enabled") ? Boolean($("tr-llm-enabled").checked) : true;
  let llmReady = !llmOn;
  let llmLabel = "AI breakdown is off";
  if (llmOn) {
    if (($("tr-llm-source")?.value || "channel") === "custom") {
      const lb = ($("tr-llm-base")?.value || "").trim();
      const lm = ($("tr-llm-model")?.value || "").trim();
      llmReady = Boolean(lb && lm);
      llmLabel = llmReady ? `Standalone parsing · ${lm}` : "Standalone parsing endpoint incomplete";
    } else {
      const lch = getSelectedTrLlmChannel();
      const pickerVal = $("tr-llm-model-select")?.value || "";
      const chosenModel = pickerVal === "__custom__"
        ? ($("tr-llm-model-override")?.value || "").trim()
        : (pickerVal || lch?.recommended_llm_model || lch?.model || "").trim();
      llmReady = Boolean(lch?.base_url && chosenModel);
      llmLabel = llmReady ? `AI breakdown · ${lch.display_name} (${chosenModel})` : "Please configure a chat model in the shared channel first";
    }
  }

  if (asrReady && llmReady) {
    strip.dataset.state = "ready";
    title.textContent = `Ready · ${asrLabel} ＋ ${llmLabel}`;
    desc.textContent = "After saving settings, you can extract copy and viral-post breakdowns with one click in \"Summary Preview Library / Link Download / Post Monitoring / Keyword Collection\".";
  } else {
    strip.dataset.state = "warn";
    title.textContent = `Last step pending · ${asrLabel} / ${llmLabel}`;
    desc.textContent = !llmReady
      ? "First click 'Manage Shared Model Channels' in the top right to configure a chat LLM, or select an available model in step 2."
      : "Complete the key indicated above, or click the first card \"✨ 「Use existing AI channels only (no voice key required)」 is available immediately.";
  }
}

function buildTranscriptSettingsDraft() {
  let asrMode = $("tr-asr-mode")?.value || "openai_whisper";
  let asrSrc = $("tr-asr-source")?.value || "custom";
  let asrBase = ($("tr-asr-base")?.value || "").trim();
  let asrModel = ($("tr-asr-model")?.value || "").trim();
  let asrKey = ($("tr-asr-key")?.value || "").trim();

  if (TR_ACTIVE_SCENE === "no_asr") {
    asrMode = "subtitle_only";
    asrSrc = "custom";
  } else if (TR_ACTIVE_SCENE === "siliconflow") {
    asrMode = "openai_whisper";
    asrSrc = "custom";
    asrBase = TR_ASR_QUICK_PRESETS.siliconflow.base_url;
    asrModel = TR_ASR_QUICK_PRESETS.siliconflow.model;
    asrKey = ($("tr-sf-key")?.value || asrKey).trim();
  } else if (TR_ACTIVE_SCENE === "local") {
    asrMode = "openai_whisper";
    asrSrc = "custom";
    asrBase = ($("tr-local-base")?.value || TR_ASR_QUICK_PRESETS.local.base_url).trim();
    asrModel = ($("tr-local-model")?.value || TR_ASR_QUICK_PRESETS.local.model).trim();
    asrKey = "";
  } else if (asrSrc === "channel") {
    asrModel = ($("tr-asr-model-ch")?.value || asrModel).trim();
  }

  const pickerVal = $("tr-llm-model-select")?.value || "";
  const llmOverride = pickerVal === "__custom__"
    ? ($("tr-llm-model-override")?.value || "").trim()
    : pickerVal.trim();

  let clearAsr = Boolean($("tr-clear-asr-key")?.checked);
  const oldBase = String(TR_SETTINGS_STATE?.asr_base_url || "").trim();
  if (asrSrc === "custom" && TR_SETTINGS_STATE?.asr_api_key_set && oldBase && oldBase !== asrBase && !asrKey) {
    clearAsr = true;
  }

  return {
    asr_mode: asrMode,
    asr_source: asrSrc,
    asr_channel_id: $("tr-asr-channel-id")?.value || "",
    asr_base_url: asrBase,
    asr_api_key: asrKey,
    clear_asr_api_key: clearAsr,
    asr_api_path_mode: "auto",
    asr_model: asrModel || "FunAudioLLM/SenseVoiceSmall",
    asr_language: $("tr-asr-lang")?.value || "",
    asr_prompt: "",
    asr_timeout_seconds: 120,
    asr_concurrency: 2,
    llm_enabled: $("tr-llm-enabled") ? Boolean($("tr-llm-enabled").checked) : true,
    llm_source: $("tr-llm-source")?.value || "channel",
    llm_channel_id: $("tr-llm-channel-id")?.value || "",
    llm_model_override: llmOverride,
    llm_provider: $("tr-llm-provider")?.value || "openai_compatible",
    llm_base_url: ($("tr-llm-base")?.value || "").trim(),
    llm_api_key: ($("tr-llm-key")?.value || "").trim(),
    clear_llm_api_key: Boolean($("tr-clear-llm-key")?.checked),
    llm_api_path_mode: "auto",
    llm_model: ($("tr-llm-model")?.value || "").trim(),
    llm_output_token_parameter: "max_tokens",
    vision_enabled: true,
    vision_channel_id: "",
    vision_model: ($("tr-vision-model")?.value || "").trim(),
    temperature: 0.35,
    max_output_tokens: Math.max(256, Math.min(8192, Number($("tr-max-tokens")?.value) || 3072)),
    llm_timeout_seconds: 90,
    proxy_mode: $("tr-proxy-mode")?.value || "direct",
    proxy_url: ($("tr-proxy-url")?.value || "").trim(),
    default_preset_id: $("tr-default-preset")?.value || "clean_copy",
    custom_prompt: $("tr-custom-prompt")?.value || "",
    custom_presets: TR_CUSTOM_PRESETS || [],
    include_comments: Boolean($("tr-include-comments")?.checked),
    auto_sidecar_md: Boolean($("tr-sidecar-md")?.checked),
    auto_sidecar_srt: Boolean($("tr-sidecar-srt")?.checked),
    sidecar_dir: ($("tr-sidecar-dir")?.value || "").trim(),
    max_concurrent_jobs: Math.max(1, Math.min(4, Number($("tr-concurrency")?.value) || 2)),
  };
}

function applyTranscriptSettingsData(s, { force = false } = {}) {
  if (!s) return;
  TR_SETTINGS_STATE = s;
  TR_CHANNELS_STATE = s.ai_channels || TR_CHANNELS_STATE;
  TR_ALL_PRESETS = Array.isArray(s.presets) ? s.presets : [];
  TR_CUSTOM_PRESETS = Array.isArray(s.custom_presets) ? s.custom_presets : [];
  if (!$("tr-asr-mode")) return;

  const assign = (id, prop, val) => {
    const el = $(id);
    if (!el) return;
    if (force) {
      delete el.dataset.wbEdited;
      el[prop] = val;
    } else if (!globalThis.CreatorHubWorkbench?.isDirty?.(id)) {
      el[prop] = val;
    }
  };

  TR_ACTIVE_SCENE = inferTrSceneFromSettings(s);

  assign("tr-asr-mode", "value", s.asr_mode || "openai_whisper");
  assign("tr-asr-source", "value", s.asr_source || "custom");
  populateTrChannelSelectors(s.asr_channel_id || "", s.llm_channel_id || "");
  assign("tr-asr-base", "value", s.asr_base_url || "");
  assign("tr-asr-model", "value", s.asr_model || "FunAudioLLM/SenseVoiceSmall");
  assign("tr-asr-model-ch", "value", s.asr_model || "FunAudioLLM/SenseVoiceSmall");
  assign("tr-asr-lang", "value", s.asr_language || "");

  assign("tr-local-base", "value", TR_ACTIVE_SCENE === "local" ? (s.asr_base_url || TR_ASR_QUICK_PRESETS.local.base_url) : TR_ASR_QUICK_PRESETS.local.base_url);
  assign("tr-local-model", "value", TR_ACTIVE_SCENE === "local" ? (s.asr_model || TR_ASR_QUICK_PRESETS.local.model) : TR_ASR_QUICK_PRESETS.local.model);

  const sfSaved = s.asr_api_key_set && String(s.asr_base_url || "").includes("siliconflow.cn");
  if ($("tr-sf-key")) {
    $("tr-sf-key").value = "";
    $("tr-sf-key").placeholder = sfSaved
      ? "✓ SiliconFlow key saved (leave blank to keep unchanged, ready to use)"
      : "Paste SiliconFlow sk-... API Key";
  }

  if ($("tr-asr-key")) {
    $("tr-asr-key").value = "";
    $("tr-asr-key").disabled = false;
    $("tr-asr-key").placeholder = s.asr_api_key_set
      ? "Saved (leave blank to keep the original key)"
      : "Enter the ASR API Key; leave empty for local offline services";
  }
  if ($("tr-clear-asr-key")) $("tr-clear-asr-key").checked = false;
  if ($("tr-clear-asr-key-wrap")) $("tr-clear-asr-key-wrap").style.display = s.asr_api_key_set ? "flex" : "none";

  assign("tr-llm-enabled", "checked", s.llm_enabled !== false);
  assign("tr-llm-source", "value", s.llm_source || "channel");
  populateTrLlmModelPicker(s.llm_model_override || "");
  assign("tr-vision-model", "value", s.vision_model || "");
  assign("tr-llm-provider", "value", s.llm_provider || "openai_compatible");
  assign("tr-llm-base", "value", s.llm_base_url || "");
  assign("tr-llm-model", "value", s.llm_model || "");

  if ($("tr-llm-key")) {
    $("tr-llm-key").value = "";
    $("tr-llm-key").disabled = false;
    $("tr-llm-key").placeholder = s.llm_api_key_set ? "Saved (leave blank to keep the original key)" : "Enter the parsing API Key";
  }
  if ($("tr-clear-llm-key")) $("tr-clear-llm-key").checked = false;
  if ($("tr-clear-llm-key-wrap")) $("tr-clear-llm-key-wrap").style.display = s.llm_api_key_set ? "flex" : "none";

  populateTrPresetSelector(s.default_preset_id || "clean_copy");
  assign("tr-sidecar-dir", "value", s.sidecar_dir || "");
  assign("tr-custom-prompt", "value", s.custom_prompt || "");
  assign("tr-include-comments", "checked", s.include_comments !== false);
  assign("tr-sidecar-md", "checked", s.auto_sidecar_md !== false);
  assign("tr-sidecar-srt", "checked", s.auto_sidecar_srt !== false);
  if ($("tr-proxy-sys-opt")) {
    $("tr-proxy-sys-opt").textContent = s.system_proxy_detected
      ? `Follow local system proxy (detected ${s.system_proxy_detected}, recommended)`
      : "Follow local system proxy (required when proxy software is running)";
  }
  assign("tr-proxy-mode", "value", s.proxy_mode || "direct");
  assign("tr-proxy-url", "value", s.proxy_url || "");
  assign("tr-concurrency", "value", String(s.max_concurrent_jobs || 2));
  assign("tr-max-tokens", "value", String(s.max_output_tokens || 3072));

  renderTrSceneCards();
  onTrProxyModeChange();
  onTrLlmSourceChange();
  onTrAsrModeChange();
  csSyncAll();
}

async function loadTranscriptSettings() {
  try {
    const s = await api("/api/transcripts/settings");
    applyTranscriptSettingsData(s);
    return s;
  } catch (_) {
    return null;
  }
}
window.loadTranscriptSettings = loadTranscriptSettings;

async function saveTranscriptSettings() {
  const draft = buildTranscriptSettingsDraft();
  if ($("tr-msg")) $("tr-msg").textContent = "Saving…";
  await withBusy(evtBtn(), "Saving", async () => {
    try {
      const saved = await api("/api/transcripts/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(draft),
      });
      applyTranscriptSettingsData(saved, { force: true });
      if ($("tr-msg")) $("tr-msg").textContent = "Saved ✓ New extraction tasks take effect immediately";
      toast("Caption extraction settings saved ✓", "ok");
      window.dispatchEvent(new Event("creatorhub:transcript-settings:updated"));
    } catch (e) {
      if ($("tr-msg")) $("tr-msg").textContent = "Save failed:" + e.message;
      toast("Save failed:" + e.message, "err", 6500);
    }
  });
}

async function testTranscriptSetup() {
  const btn = evtBtn();
  const out = $("tr-asr-test-out");
  if (out) {
    out.hidden = false;
    out.removeAttribute("data-tone");
    out.textContent = "Checking voice extraction mode and AI breakdown model connectivity…";
  }
  await withBusy(btn, "Checking", async () => {
    const draft = buildTranscriptSettingsDraft();
    try {
      let res;
      let needBackendRestart = false;
      try {
        res = await api("/api/transcripts/test-setup", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ settings: draft }),
        });
      } catch (firstErr) {
        if (/Method Not Allowed|Not Found|404|405/i.test(String(firstErr?.message || ""))) {
          needBackendRestart = true;
          if (draft.asr_mode === "subtitle_only" || !draft.asr_base_url) {
            res = {
              ok: true,
              detail: "Voice-interface-free mode requires no ASR test (Tip: Python backend restart detected as pending; restart the CreatorHub process to load the latest dual-path self-check and long-video fast sampling)",
            };
          } else {
            res = await api("/api/transcripts/test-asr", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ settings: draft }),
            });
          }
        } else {
          throw firstErr;
        }
      }
      const restartHint = needBackendRestart ? "(Please also restart the CreatorHub backend process to load the latest long-video optimizations and model list)" : "";
      if (res.ok) {
        if (out) {
          out.dataset.tone = "ok";
          out.textContent = "✓ " + (res.detail || "Configuration check passed") + restartHint;
        }
        toast("Config connectivity check passed ✓" + restartHint, "ok", 5500);
      } else {
        if (out) {
          out.dataset.tone = "err";
          out.textContent = "✗ " + (res.error || res.detail || "Configuration check failed") + restartHint;
        }
        toast("Check failed: " + (res.error || ""), "err", 7000);
      }
    } catch (e) {
      if (out) {
        out.dataset.tone = "err";
        out.textContent = "✗ " + e.message;
      }
      toast("Detection failed: " + e.message, "err", 7000);
    }
  });
}
window.testTranscriptSetup = testTranscriptSetup;
window.testTranscriptAsr = testTranscriptSetup;

async function manageTranscriptPresets() {
  let working = (TR_CUSTOM_PRESETS || []).map(x => ({ ...x }));
  const builtins = (TR_ALL_PRESETS || []).filter(p => p.builtin);
  let editingIndex = -1;

  const renderModalBody = () => {
    const body = $("ui-body");
    if (!body) return;
    body.innerHTML = `
      <div class="stack" style="gap:12px">
        <div class="ac-section-box">
          <div class="ac-section-title"><span>${editingIndex >= 0 ? "Edit custom breakdown preset" : "New custom breakdown preset"}</span></div>
          <div class="form-grid">
            <div class="form-field"><label for="tp-name">Preset name</label><input id="tp-name" maxlength="60" placeholder="e.g. mind maps for knowledge voiceovers / sales script extraction"></div>
            <div class="form-field"><label for="tp-desc">Brief description</label><input id="tp-desc" maxlength="200" placeholder="Describe this preset's output focus (optional)"></div>
          </div>
          <div class="form-field"><label for="tp-prompt">System analysis instruction</label><textarea id="tp-prompt" rows="4" maxlength="3500" placeholder="Describe in detail how the LLM should polish the copy, which dimensions to break down, or how to rewrite it…"></textarea></div>
          <div style="display:flex;gap:8px;justify-content:flex-end">
            ${editingIndex >= 0 ? `<button type="button" class="ghost sm" id="tp-cancel">Cancel editing</button>` : ""}
            <button type="button" class="sm" id="tp-add">${editingIndex >= 0 ? "Update this preset" : "Add to custom preset"}</button>
          </div>
        </div>
        <div class="ac-section-box">
          <div class="ac-section-title"><span>Saved custom preset (${working.length} / 20）</span></div>
          ${working.length ? `<ul class="ai-preset-list">${working.map((p, idx) => `
            <li class="ai-preset-item">
              <div style="min-width:0;flex:1"><b>${esc(p.name)}</b><p>${esc(p.description || p.system_prompt || "")}</p></div>
              <div style="display:flex;gap:6px;flex:0 0 auto">
                <button type="button" class="ghost sm" data-tp-edit="${idx}">Edit</button>
                <button type="button" class="ghost sm danger" data-tp-del="${idx}">Delete</button>
              </div>
            </li>`).join("")}</ul>` : `<div class="mut" style="font-size:12px">No custom presets yet; built-in ${builtins.length} sets of presets (polished copy / viral hit breakdown / storyboard script / remix rewrite) ready to use.</div>`}
        </div>
      </div>`;
    if (editingIndex >= 0 && working[editingIndex]) {
      const cur = working[editingIndex];
      $("tp-name").value = cur.name || "";
      $("tp-desc").value = cur.description || "";
      $("tp-prompt").value = cur.system_prompt || "";
    }
    if ($("tp-cancel")) $("tp-cancel").onclick = () => { editingIndex = -1; renderModalBody(); };
    $("tp-add").onclick = () => {
      const name = ($("tp-name").value || "").trim();
      const prompt = ($("tp-prompt").value || "").trim();
      if (!name) { toast("Please enter a preset name", "err"); $("tp-name").focus(); return; }
      if (!prompt) { toast("Please enter the system analysis prompt", "err"); $("tp-prompt").focus(); return; }
      const item = {
        id: editingIndex >= 0 ? working[editingIndex].id : `tr_${Date.now().toString(36)}`,
        name: name.slice(0, 60),
        description: ($("tp-desc").value || "").trim().slice(0, 240),
        system_prompt: prompt.slice(0, 4000),
        output_kind: "custom",
        builtin: false,
      };
      if (editingIndex >= 0) { working[editingIndex] = item; editingIndex = -1; }
      else {
        if (working.length >= 20) { toast("You can create up to 20 custom presets", "err"); return; }
        working.push(item);
      }
      renderModalBody();
    };
    body.querySelectorAll("[data-tp-edit]").forEach(b => {
      b.onclick = () => { editingIndex = Number(b.dataset.tpEdit); renderModalBody(); };
    });
    body.querySelectorAll("[data-tp-del]").forEach(b => {
      b.onclick = () => {
        const idx = Number(b.dataset.tpDel);
        working.splice(idx, 1);
        if (editingIndex === idx) editingIndex = -1;
        renderModalBody();
      };
    });
  };

  const saved = await new Promise(resolve => {
    _uiResolve = resolve; _uiCancelVal = null;
    _uiGetVal = () => working;
    renderModalBody();
    _uiOpen("Manage custom breakdown presets", "After saving, it syncs immediately to \"Settings\" → in the template selectors of \"Copy Extraction\" and \"Summary Preview Library\".", {
      okText: "Save preset list",
      wide: true,
      icon: "i-captions",
      submit: async list => {
        TR_CUSTOM_PRESETS = list;
        const draft = buildTranscriptSettingsDraft();
        draft.custom_presets = list;
        const res = await api("/api/transcripts/settings", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(draft),
        });
        applyTranscriptSettingsData(res, { force: true });
      },
    });
  });
  if (saved) {
    toast("Custom breakdown preset saved ✓", "ok");
    window.dispatchEvent(new Event("creatorhub:transcript-settings:updated"));
  }
}

window.addEventListener("creatorhub:ai-channels:updated", () => {
  loadTranscriptSettings();
});
window.addEventListener("creatorhub:transcript-settings:updated", e => {
  if (e?.detail?.from === "quick") loadTranscriptSettings();
});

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

// 15-publish-repost.js — Multi-platform image-text/video publishing editor, published-works management, and cross-platform reposting.
// ─── Multi-platform publishing ───
const BILI_PARTITION_CACHE = new Map();
function onBiliCopyrightChange() {
  const wrap = $("pub-bili-source-wrap");
  const isVideo = ($("pub-type")?.value || "video") === "video";
  if (wrap) wrap.style.display = (isVideo && $("pub-bili-copyright")?.value === "2") ? "" : "none";
}
function syncPublishPlatformFields() {
  const mediaType = $("pub-type")?.value || "images";
  // Bilibili: for image-text posts, hide the section / self-made/repost / derivative-work / danmaku options that only apply to video uploads
  if (PLATFORM === "bilibili") {
    const isVideo = mediaType === "video";
    ["pub-bili-tid-wrap", "pub-bili-copyright-wrap", "pub-bili-statement-wrap", "pub-bili-recreate-wrap", "pub-bili-close-danmu-wrap"].forEach(id => {
      if ($(id)) $(id).style.display = isVideo ? "" : "none";
    });
    onBiliCopyrightChange();
  }
  // Facebook: depending on the publish target (personal post/Page/Group/Story), sync Page ID, group link, visibility, and first comment
  if (PLATFORM === "facebook") {
    const target = $("pub-fb-target")?.value || "profile";
    if ($("pub-fb-page-wrap")) $("pub-fb-page-wrap").style.display = target === "profile" ? "none" : "";
    if ($("pub-fb-group-wrap")) $("pub-fb-group-wrap").style.display = target === "group" ? "" : "none";
    if ($("pub-fb-privacy-wrap")) $("pub-fb-privacy-wrap").style.display = target === "profile" ? "" : "none";
    if ($("pub-fb-first-comment-wrap")) $("pub-fb-first-comment-wrap").style.display = target === "story" ? "none" : "";
  }
  // YouTube: instant premiere only applies to public regular videos; auto-resets and hides when switched to Shorts or non-public
  if (PLATFORM === "youtube") {
    const ytKind = $("pub-yt-kind")?.value || "video";
    const ytVis = $("pub-yt-visibility")?.value || "public";
    const allowPremiere = ytKind === "video" && ytVis === "public";
    if ($("pub-yt-premiere-wrap")) $("pub-yt-premiere-wrap").style.display = allowPremiere ? "" : "none";
    if (!allowPremiere && $("pub-yt-premiere") && $("pub-yt-premiere").value !== "0") {
      $("pub-yt-premiere").value = "0";
      $("pub-yt-premiere")._csSync?.();
    }
  }
  // Instagram: the Reels "sync to profile" option only shows for auto/reels; Story hides the comment toggle
  if (PLATFORM === "instagram") {
    const igKind = $("pub-ig-kind")?.value || "auto";
    if ($("pub-ig-share-feed-wrap")) $("pub-ig-share-feed-wrap").style.display = (igKind === "auto" || igKind === "reels") ? "" : "none";
    if ($("pub-ig-comment-wrap")) $("pub-ig-comment-wrap").style.display = igKind === "story" ? "none" : "";
  }
  onPubActionChange();
}
async function loadBiliPartitions(accountId) {
  const sel = $("pub-bili-tid");
  if (!sel || !accountId || PLATFORM !== "bilibili") return;
  const current = sel.value || "21";
  let data = BILI_PARTITION_CACHE.get(Number(accountId));
  if (!data) {
    try {
      data = await api("/api/accounts/" + Number(accountId) + "/bili/partitions");
      if (data && Array.isArray(data.partitions) && data.partitions.length) {
        BILI_PARTITION_CACHE.set(Number(accountId), data);
      }
    } catch (_) { return; }
  }
  const groups = Array.isArray(data?.partitions) ? data.partitions : [];
  const opts = [];
  for (const g of groups) {
    const pName = String(g.name || "");
    const children = Array.isArray(g.children) && g.children.length ? g.children : [g];
    for (const c of children) {
      const tid = Number(c.tid || c.id || 0);
      if (!tid) continue;
      const cName = String(c.name || "");
      opts.push({ tid: String(tid), label: pName && pName !== cName ? `${pName} · ${cName}` : cName });
    }
  }
  if (!opts.length) return;
  sel.innerHTML = opts.map(o => `<option value="${esc(o.tid)}">${esc(o.label)}</option>`).join("");
  sel.value = opts.some(o => o.tid === String(current)) ? String(current) : opts[0].tid;
  sel._csSync?.();
}
function populatePubAcc() {
  const sel = $("pub-acc"); if (!sel) return;
  // Xiaohongshu publishing requires a creator account; other platforms only need a login session (via browser automation)
  const list = PLATFORM === "xhs" ? ACCOUNTS.filter(a => a.has_creator) : ACCOUNTS;
  const ph = list.length ? "Select publishing account"
    : (PLATFORM === "kuaishou" ? "Please complete \"Kuaishou QR code login\" first"
      : PLATFORM === "douyin" ? "Please complete \"Douyin QR code/Creator login\" first"
      : PLATFORM === "tiktok" ? "Please complete \"TikTok Login\" first"
      : PLATFORM === "bilibili" ? "Please complete \"Bilibili QR code login\" first"
      : PLATFORM === "instagram" ? "Please complete \"Instagram Login\" first"
      : PLATFORM === "twitter" ? "Please complete \"Twitter Login\" first"
      : PLATFORM === "facebook" ? "Please complete \"Facebook Login\" first"
      : PLATFORM === "youtube" ? "Please complete \"YouTube Login\" first"
      : PLATFORM === "rednote" ? "Please complete 'Overseas Xiaohongshu Creator Login' first"
      : "Please complete \"Xiaohongshu Creator Login\" first");
  sel.innerHTML = accOptions(list, ph);
  if (list.length) sel.value = String(list[0].id);
  if (!sel._biliBound) {
    sel._biliBound = true;
    sel.addEventListener("change", () => { if (PLATFORM === "bilibili" && sel.value) loadBiliPartitions(sel.value); });
  }
  if (PLATFORM === "bilibili" && sel.value) loadBiliPartitions(sel.value);
}
let pubFilesDT = new DataTransfer();
let pubCoverFile = null;
let pubCoverPreviewUrl = "";
let PUB_COVER_UPLOAD_CACHE = null;

function updatePubCoverHelp() {
  const help = $("pub-cover-help");
  if (!help) return;
  const mediaType = $("pub-type")?.value || "images";
  if (mediaType === "images") {
    help.textContent = ["xhs", "rednote"].includes(PLATFORM)
      ? "Image-text posts use the first image as the cover by default; if a custom cover is also uploaded, Xiaohongshu/Overseas Xiaohongshu will try to set it as the cover image."
      : "Image-text posts use the first image as the cover by default; for video posts it is automatically uploaded as a custom cover (leave blank to use the platform default).";
    return;
  }
  if (PLATFORM === "twitter") {
    help.textContent = "Note: The standard X / Twitter web tweet page usually does not support changing the video thumbnail separately. If the current account supports media editing, it will be set automatically; otherwise the default first frame is used.";
  } else if (PLATFORM === "youtube") {
    help.textContent = "YouTube Studio will automatically upload it as a custom thumbnail (choose either this or the local path below; the cover uploaded here takes priority).";
  } else if (PLATFORM === "bilibili") {
    help.textContent = "Bilibili Creator Center will automatically upload the custom cover and override the default video frame.";
  } else {
    help.textContent = "Automatically uploaded as a custom cover when publishing the video (works on all platforms; leave empty to use the platform default/first video frame).";
  }
}

function onPubActionChange() {
  const action = $("pub-action")?.value || "publish";
  const lbl = $("pub-submit-label");
  if (lbl) lbl.textContent = action === "draft" ? "Add to platform draft queue" : "Add to publish queue";
  const help = $("pub-action-help");
  if (!help) return;
  const mediaType = $("pub-type")?.value || "images";
  if (action === "draft") {
    if (PLATFORM === "bilibili" && mediaType === "images") {
      help.textContent = "Note: Bilibili image-text posts have no official draft box; only video submissions support \"Save to platform draft box\". For local saving, click \"Save as local draft\" below.";
    } else if (PLATFORM === "facebook" && ($("pub-fb-target")?.value || "profile") === "story") {
      help.textContent = "Note: Facebook Story does not support the platform draft box. Please choose a post format instead, or use \"Save as local draft\" below.";
    } else if (PLATFORM === "youtube") {
      help.textContent = "Will upload the video to YouTube Studio, set a custom cover, fill in the metadata, then close the dialog and automatically save it as a YouTube draft (not published publicly).";
    } else if (["xhs", "rednote", "instagram"].includes(PLATFORM)) {
      help.textContent = "Will automatically switch to isolated browser mode, upload media and cover, fill in the copy, then click the platform's save-draft button without publishing publicly.";
    } else {
      help.textContent = "Media and cover will be uploaded automatically, copy filled in, then the target platform's save-draft button clicked; nothing will be published publicly.";
    }
  } else {
    help.textContent = "Automatically upload media and cover at the scheduled time and publish directly; if you only want to save it locally in CreatorHub for later editing, click \"Save as Local Draft\" below.";
  }
}

function pubSetCover(file) {
  if (!file) { pubCoverClear(); return; }
  const ext = (file.name || "").split(".").pop().toLowerCase();
  if (!["jpg", "jpeg", "png", "webp"].includes(ext) && !(file.type || "").startsWith("image/")) {
    toast("Custom cover supports only JPG / PNG / WEBP images", "err");
    return;
  }
  pubCoverFile = file;
  PUB_COVER_UPLOAD_CACHE = null;
  renderPubCover();
}

function pubCoverClear() {
  pubCoverFile = null;
  PUB_COVER_UPLOAD_CACHE = null;
  const inp = $("pub-cover");
  if (inp) inp.value = "";
  renderPubCover();
}

function renderPubCover() {
  const box = $("pub-cover-list");
  if (!box) return;
  if (pubCoverPreviewUrl) { URL.revokeObjectURL(pubCoverPreviewUrl); pubCoverPreviewUrl = ""; }
  if (!pubCoverFile) { box.innerHTML = ""; return; }
  pubCoverPreviewUrl = URL.createObjectURL(pubCoverFile);
  box.innerHTML = `<span class="fp-chip"><img src="${pubCoverPreviewUrl}" alt="Custom cover"><span title="${esc(pubCoverFile.name)}">${esc(pubCoverFile.name)}</span><button type="button" onclick="pubCoverClear()" aria-label="Remove cover">${ic("i-x")}</button></span>`;
}

function bindPubCoverPicker() {
  const inp = $("pub-cover"), zone = $("pub-cover-drop");
  if (!inp || !zone || inp._coverBound) return;
  inp._coverBound = true;
  inp.addEventListener("change", e => {
    const f = e.target.files && e.target.files[0];
    if (f) pubSetCover(f);
  });
  ["dragenter", "dragover"].forEach(ev => zone.addEventListener(ev, e => { e.preventDefault(); zone.classList.add("drag"); }));
  ["dragleave", "drop"].forEach(ev => zone.addEventListener(ev, e => {
    e.preventDefault();
    if (ev === "dragleave" && zone.contains(e.relatedTarget)) return;
    zone.classList.remove("drag");
  }));
  zone.addEventListener("drop", e => {
    const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (f) pubSetCover(f);
  });
  const fbTarget = $("pub-fb-target");
  if (fbTarget && !fbTarget._draftHelpBound) {
    fbTarget._draftHelpBound = true;
    fbTarget.addEventListener("change", () => onPubActionChange());
  }
}

async function uploadSingleCoverFile(file) {
  if (!file) return "";
  if (PUB_COVER_UPLOAD_CACHE && PUB_COVER_UPLOAD_CACHE.file === file && PUB_COVER_UPLOAD_CACHE.path) {
    return PUB_COVER_UPLOAD_CACHE.path;
  }
  const fd = new FormData();
  fd.append("files", file);
  const up = await api("/api/publish/upload", { method: "POST", body: fd });
  const path = (up.files && up.files[0] && up.files[0].path) || "";
  if (!path) throw new Error("Custom cover upload failed: no valid path returned");
  PUB_COVER_UPLOAD_CACHE = { file, path };
  return path;
}

function onPubType() {
  const v = $("pub-type").value, inp = $("pub-files"), lbl = $("pub-files-label");
  if (!inp) return;
  const ig = PLATFORM === "instagram", tw = PLATFORM === "twitter", fb = PLATFORM === "facebook";
  if (v === "video") {
    inp.accept = ig ? "video/*,image/*" : "video/*";
    inp.multiple = ig;
    lbl.textContent = ig ? "Select video files (single Reels/Story, or multi-select up to 10 items for a mixed carousel)" : tw ? "Select video or GIF (single; leave empty to post a text-only tweet)" : fb ? "Select video file (single; leave empty to post a text-only post)" : "Select video file (single)";
  } else {
    inp.accept = ig ? "image/*,video/*" : "image/*";
    inp.multiple = true;
    lbl.textContent = ig ? "Select images/videos (multiple allowed, up to 10 items for carousel)" : tw ? "Select images (multiple allowed, up to 4; leave empty to post text-only tweet)" : fb ? "Select images (multiple allowed, up to 20; leave empty to post text-only)" : "Select images (multiple allowed, up to 18)";
  }
  pubFilesClear();
  updatePubCoverHelp();
  syncPublishPlatformFields();
}
function pubFilesClear() { pubFilesDT = new DataTransfer(); _pubSync(); }
function _pubSync() { const inp = $("pub-files"); if (inp) inp.files = pubFilesDT.files; renderPubFiles(); }
function pubAddFiles(files) {
  const isVideo = $("pub-type").value === "video";
  const ig = PLATFORM === "instagram", tw = PLATFORM === "twitter", fb = PLATFORM === "facebook";
  const maxItems = tw ? 4 : ig ? 10 : fb ? 20 : 18;
  for (const f of files) {
    if (isVideo && !ig) { pubFilesDT = new DataTransfer(); pubFilesDT.items.add(f); break; }
    if ([...pubFilesDT.files].some(x => x.name === f.name && x.size === f.size)) continue;
    if (pubFilesDT.files.length >= maxItems) break;
    pubFilesDT.items.add(f);
  }
  _pubSync();
}
function pubRemoveFile(i) {
  const dt = new DataTransfer();
  [...pubFilesDT.files].forEach((f, idx) => { if (idx !== i) dt.items.add(f); });
  pubFilesDT = dt; _pubSync();
}
let PUB_THUMB_URLS = [];
function renderPubFiles() {
  const box = $("pub-filelist"); if (!box) return;
  PUB_THUMB_URLS.forEach(url => URL.revokeObjectURL(url)); PUB_THUMB_URLS = [];
  box.innerHTML = [...pubFilesDT.files].map((f, i) => {
    const url = f.type.startsWith("image/") ? URL.createObjectURL(f) : "";
    if (url) PUB_THUMB_URLS.push(url);
    const thumb = f.type.startsWith("image/")
      ? `<img src="${url}" alt="">`
      : `<span class="fp-ph">${ic("i-play")}</span>`;
    return `<span class="fp-chip">${thumb}<span title="${esc(f.name)}">${esc(f.name)}</span><button type="button" onclick="pubRemoveFile(${i})" aria-label="Remove">${ic("i-x")}</button></span>`;
  }).join("");
  globalThis.CreatorHubWorkbench?.previewUpdated?.();
}
function bindPubFilePicker() {
  const inp = $("pub-files"), zone = $("pub-drop");
  if (inp && zone && !inp._pubBound) {
    inp._pubBound = true;
    inp.addEventListener("change", e => { pubAddFiles(e.target.files); });
    ["dragenter", "dragover"].forEach(ev => zone.addEventListener(ev, e => { e.preventDefault(); zone.classList.add("drag"); }));
    ["dragleave", "drop"].forEach(ev => zone.addEventListener(ev, e => { e.preventDefault(); if (ev === "dragleave" && zone.contains(e.relatedTarget)) return; zone.classList.remove("drag"); }));
    zone.addEventListener("drop", e => { if (e.dataTransfer && e.dataTransfer.files.length) pubAddFiles(e.dataTransfer.files); });
  }
  bindPubCoverPicker();
  bindRepostCoverPicker();
  updatePubCoverHelp();
  syncPublishPlatformFields();
}
let PUB_SUBMITTING = false, PUB_UPLOAD_CACHE = null, PUB_UPLOAD_ABORT = null;
function renderPubUploadProgress(info) {
  const box = $("pub-upload-progress");
  if (!box) return;
  if (!info) { box.hidden = true; box.innerHTML = ""; return; }
  const P = window.CreatorHubProgress;
  const pct = info.percent != null ? `${Math.round(info.percent)}%` : "Uploading";
  const bytes = info.total > 0 && P ? `${P.fmtBytes(info.loaded)} / ${P.fmtBytes(info.total)}` : "";
  const spd = info.speedBps > 0 && P ? P.fmtSpeed(info.speedBps) : "";
  const eta = info.etaSeconds > 0 && P ? P.fmtEta(info.etaSeconds) : "";
  const meta = [bytes, spd, eta].filter(Boolean).join(" · ");
  box.innerHTML = `
    <div class="pub-upload-progress-head">
      <span>Uploading assets ${meta ? ` · <span class="mut progress-num">${esc(meta)}</span>` : ""}</span>
      <span style="display:inline-flex;align-items:center;gap:8px">
        <b class="progress-num">${esc(pct)}</b>
        ${info.percent < 100 ? `<button type="button" class="ghost sm danger" style="min-height:22px;padding:1px 7px" onclick="cancelPubUpload()">Cancel</button>` : ""}
      </span>
    </div>
    ${P ? P.renderProgressBar({ determinate: info.percent != null, percent: info.percent, tone: info.percent === 100 ? "ok" : "info", label: "Asset upload progress", compact: true }) : ""}`;
  box.hidden = false;
}
function cancelPubUpload() {
  if (PUB_UPLOAD_ABORT) { try { PUB_UPLOAD_ABORT.abort(); } catch (_) {} }
}
function publishFormPayload(opts = {}) {
  const saveAsDraft = Boolean(opts && opts.saveAsDraft);
  const tiktok = PLATFORM === "tiktok", bili = PLATFORM === "bilibili", ig = PLATFORM === "instagram", tw = PLATFORM === "twitter", fb = PLATFORM === "facebook", yt = PLATFORM === "youtube";
  const mediaType = $("pub-type").value;
  const publishAction = $("pub-action")?.value === "draft" ? "draft" : "publish";
  let biliOptions, igOptions, twOptions, fbOptions, ytOptions;
  if (bili) {
    const copyright = +($("pub-bili-copyright")?.value || 1);
    const source = ($("pub-bili-source")?.value || "").trim();
    if (!saveAsDraft && mediaType === "video" && copyright === 2 && !source) {
      throw new Error("Please specify the repost source for reposted articles");
    }
    const stmtVal = +($("pub-bili-statement")?.value || -1);
    biliOptions = {
      tid: +($("pub-bili-tid")?.value || 21),
      copyright,
      source,
      creation_statement_id: stmtVal,
      declaration_index: stmtVal,
      recreate: +($("pub-bili-recreate")?.value || -1),
      up_close_danmu: $("pub-bili-close-danmu")?.value === "1",
      up_close_reply: $("pub-bili-close-reply")?.value === "1",
      up_selection_reply: $("pub-bili-selection-reply")?.value === "1",
      is_only_self: $("pub-bili-visibility")?.value === "private" ? 1 : 0,
    };
  }
  if (tw) {
    twOptions = {
      reply_permission: $("pub-tw-reply-perm")?.value || "everyone",
      long_text: $("pub-tw-long")?.value === "1",
      first_comment: ($("pub-tw-first-comment")?.value || "").trim(),
    };
  }
  if (fb) {
    const targetType = $("pub-fb-target")?.value || "profile";
    const groupUrl = ($("pub-fb-group-url")?.value || "").trim();
    const pageId = ($("pub-fb-page-id")?.value || "").trim();
    if (!saveAsDraft && targetType === "group" && !groupUrl) {
      throw new Error("When publishing to a Facebook group, please enter the target group link or group ID");
    }
    fbOptions = {
      target_type: targetType,
      page_id: pageId,
      group_url: groupUrl,
      privacy: $("pub-fb-privacy")?.value || "public",
      first_comment: ($("pub-fb-first-comment")?.value || "").trim(),
    };
  }
  if (yt) {
    const rawTags = ($("pub-yt-tags")?.value || "").trim();
    const rawPlaylists = ($("pub-yt-playlists")?.value || "").trim();
    ytOptions = {
      post_kind: $("pub-yt-kind")?.value || "video",
      visibility: $("pub-yt-visibility")?.value || "public",
      made_for_kids: $("pub-yt-mfk")?.value === "1",
      channel_name: ($("pub-yt-channel")?.value || "").trim(),
      tags: rawTags ? rawTags.split(/[,，\n]/).map(s => s.trim()).filter(Boolean) : [],
      playlists: rawPlaylists ? rawPlaylists.split(/[,，\n]/).map(s => s.trim()).filter(Boolean) : [],
      thumbnail_path: ($("pub-yt-thumbnail")?.value || "").trim(),
      premiere: $("pub-yt-premiere")?.value === "1",
      first_comment: ($("pub-yt-first-comment")?.value || "").trim(),
    };
  }
  if (ig) {
    igOptions = {
      post_kind: $("pub-ig-kind")?.value || "auto",
      share_to_feed: $("pub-ig-share-feed")?.value !== "0",
    };
  }
  return { account_id: +$("pub-acc").value, media_type: mediaType,
    publish_action: publishAction,
    title: $("pub-title").value.trim(), desc: $("pub-desc").value,
    topics: $("pub-topics").value.trim(), scheduled_at: scheduleToApi($("pub-when").value || null),
    location: $("pub-location") ? $("pub-location").value.trim() : "",
    visibility: yt ? ($("pub-yt-visibility")?.value || "public") : fb ? (($("pub-fb-privacy")?.value || "public") === "only_me" ? "private" : ($("pub-fb-privacy")?.value || "public")) : bili ? ($("pub-bili-visibility")?.value || "public") : (tiktok ? $("pub-tk-visibility").value : $("pub-visibility") ? $("pub-visibility").value : "public"),
    allow_save: $("pub-allowsave") ? $("pub-allowsave").value !== "0" : true,
    allow_comment: bili ? ($("pub-bili-close-reply")?.value !== "1") : ig ? ($("pub-ig-comment")?.value !== "0") : tw ? (($("pub-tw-reply-perm")?.value || "everyone") !== "mentioned") : (tiktok ? $("pub-tk-comment").value !== "0" : true),
    allow_duet: tiktok ? $("pub-tk-duet").value !== "0" : true,
    allow_stitch: tiktok ? $("pub-tk-stitch").value !== "0" : true,
    ...(bili ? { bili_options: biliOptions } : {}),
    ...(ig ? { ig_options: igOptions } : {}),
    ...(tw ? { tw_options: twOptions } : {}),
    ...(fb ? { fb_options: fbOptions } : {}),
    ...(yt ? { yt_options: ytOptions } : {}) };
}
async function addPublish(opts = {}) {
  if (PUB_SUBMITTING) return;
  const saveAsDraft = Boolean(opts && opts.saveAsDraft);
  const acc = $("pub-acc").value;
  if (!acc) { toast("Please select" + (PF_NAME[PLATFORM] || "Publish") + "Account", "err"); return; }
  const files = Array.from($("pub-files").files);
  const coverSnap = pubCoverFile;
  const hasText = Boolean($("pub-title").value.trim() || $("pub-desc").value.trim() || $("pub-topics").value.trim());
  const ytThumbText = PLATFORM === "youtube" ? ($("pub-yt-thumbnail")?.value || "").trim() : "";
  if (saveAsDraft) {
    if (!files.length && !coverSnap && !ytThumbText && !hasText) {
      toast("To save a local draft, fill in at least the title/body or select media/cover files", "err");
      return;
    }
  } else {
    if (!files.length && PLATFORM !== "twitter" && PLATFORM !== "facebook") { toast("Please select the files to publish first", "err"); return; }
    if (!files.length && (PLATFORM === "twitter" || PLATFORM === "facebook") && !hasText) { toast(PLATFORM === "facebook" ? "Enter the post text or select media files" : "Please enter the tweet text or select media files", "err"); return; }
  }
  let body;
  try { body = publishFormPayload({ saveAsDraft }); }
  catch (e) { $("pub-msg").textContent = e.message; toast(e.message, "err"); return; }
  const btn = evtBtn() || (saveAsDraft ? $("pub-draft-btn") : $("pub-submit-btn"));
  PUB_SUBMITTING = true;
  $("pub-msg").textContent = files.length || coverSnap ? "Uploading…" : "Saving…";
  try { await withBusy(btn, saveAsDraft ? "Staging" : "Submitting", async () => {
    try {
      if (!files.length) {
        PUB_UPLOAD_CACHE = { files: [], paths: [] };
      } else if (!PUB_UPLOAD_CACHE || PUB_UPLOAD_CACHE.files.length !== files.length ||
          !PUB_UPLOAD_CACHE.files.every((file, index) => file === files[index])) {
        const fd = new FormData(); for (const f of files) fd.append("files", f);
        PUB_UPLOAD_ABORT = new AbortController();
        renderPubUploadProgress({ loaded: 0, total: files.reduce((s, f) => s + (f.size || 0), 0), percent: 0, speedBps: 0 });
        try {
          const up = await apiUploadWithProgress("/api/publish/upload", fd, {
            signal: PUB_UPLOAD_ABORT.signal,
            onProgress: prog => {
              renderPubUploadProgress(prog);
              if (prog.percent != null) $("pub-msg").textContent = `Uploading assets ${prog.percent}%…`;
            },
          });
          PUB_UPLOAD_CACHE = { files, paths: (up.files || []).map(f => f.path) };
        } finally {
          PUB_UPLOAD_ABORT = null;
          renderPubUploadProgress(null);
        }
      }
      let coverPath = ytThumbText;
      if (coverSnap) {
        $("pub-msg").textContent = "Uploading custom cover…";
        coverPath = await uploadSingleCoverFile(coverSnap);
      }
      const paths = PUB_UPLOAD_CACHE.paths;
      await api("/api/publish", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...body, media_paths: paths, cover_path: coverPath, save_as_draft: saveAsDraft }),
      });
      // A late response must not erase edits made during a slow upload.
      let unchanged = false;
      try { unchanged = JSON.stringify(publishFormPayload({ saveAsDraft })) === JSON.stringify(body) &&
          Array.from($("pub-files").files).length === files.length &&
          Array.from($("pub-files").files).every((file, index) => file === files[index]) &&
          pubCoverFile === coverSnap; } catch (_) {}
      if (unchanged) {
        pubFilesClear(); pubCoverClear();
        $("pub-title").value = ""; $("pub-desc").value = ""; $("pub-topics").value = ""; $("pub-when").value = "";
        if ($("pub-location")) $("pub-location").value = "";
        if ($("pub-tw-first-comment")) $("pub-tw-first-comment").value = "";
        if ($("pub-fb-first-comment")) $("pub-fb-first-comment").value = "";
        if ($("pub-yt-first-comment")) $("pub-yt-first-comment").value = "";
        if ($("pub-yt-thumbnail")) $("pub-yt-thumbnail").value = "";
        dtSyncAll();
        PUB_UPLOAD_CACHE = null;
        PUB_COVER_UPLOAD_CACHE = null;
      }
      if (saveAsDraft) {
        $("pub-msg").textContent = "Saved as a local draft ✓";
        toast("Saved as a local draft (edit or queue it for execution anytime)", "ok");
      } else if (body.publish_action === "draft") {
        $("pub-msg").textContent = body.scheduled_at ? "Added to scheduled platform draft queue ✓" : "Added to platform draft queue ✓";
        toast("Added to platform draft queue", "ok");
      } else {
        $("pub-msg").textContent = body.scheduled_at ? "Added to scheduled queue ✓" : "Added to publish queue ✓";
        toast("Added to publish queue", "ok");
      }
    } catch (e) { $("pub-msg").textContent = "Submission unconfirmed:  " + e.message + "; retrying the same content reuses the original submission ID."; toast("Submission unconfirmed: " + e.message, "err"); }
  }); } finally { PUB_SUBMITTING = false; }
  refreshPublish();
}
const PUB_ST = { draft: "Local drafts", pending: "Queued", publishing: "Publishing", uncertain: "Result pending confirmation", done: "Published", failed: "Failed", canceled: "Canceled" };
const PUB_PILL = { draft: "draft", pending: "pending", publishing: "downloading", uncertain: "downloading", done: "done", failed: "failed", canceled: "invalid" };
const PUB_SELECTED_TASKS = new Set();
function pubIsRemovableTask(t) {
  return Boolean(t && !["publishing", "uncertain"].includes(t.status));
}
function pubFilteredRows() {
  const filter = $("pub-status-filter")?.value || "";
  const query = ($("pub-task-search")?.value || "").trim().toLocaleLowerCase();
  const allRows = Array.isArray(PUBLISH_TASKS) ? PUBLISH_TASKS : [];
  return allRows.filter(t => {
    if (filter && t.status !== filter) return false;
    if (!query) return true;
    const accObj = (typeof findAnyAccount === "function" && findAnyAccount(t.account_id)) || ACCOUNTS.find(a => a.id === t.account_id);
    const accName = accObj ? (accObj.alias || accObj.nickname || "") : "";
    const pfName = PF_NAME[t.platform] || t.platform || "";
    const stName = pubStatusLabel(t);
    return [t.title, t.desc, t.topics, accName, pfName, stName, t.error].filter(Boolean).join(" ").toLocaleLowerCase().includes(query);
  });
}
function syncPubSelectionBar() {
  const allRows = Array.isArray(PUBLISH_TASKS) ? PUBLISH_TASKS : [];
  const validIds = new Set(allRows.filter(pubIsRemovableTask).map(t => t.id));
  for (const id of [...PUB_SELECTED_TASKS]) { if (!validIds.has(id)) PUB_SELECTED_TASKS.delete(id); }
  const bar = $("pub-sel-bar"), info = $("pub-sel-info"), delBtn = $("pub-sel-delete-btn");
  if (bar) bar.hidden = PUB_SELECTED_TASKS.size === 0;
  if (info) info.textContent = `Selected ${PUB_SELECTED_TASKS.size} publish records`;
  if (delBtn) delBtn.innerHTML = `${ic("i-trash")}Batch delete${PUB_SELECTED_TASKS.size ? `（${PUB_SELECTED_TASKS.size}）` : ""}`;
  const clearBtn = $("pub-clear-btn");
  if (clearBtn) clearBtn.disabled = validIds.size === 0;
  const allChk = $("pub-check-all");
  if (allChk) {
    const visibleRemovable = pubFilteredRows().filter(pubIsRemovableTask);
    const chosen = visibleRemovable.filter(t => PUB_SELECTED_TASKS.has(t.id)).length;
    allChk.disabled = visibleRemovable.length === 0;
    allChk.checked = visibleRemovable.length > 0 && chosen === visibleRemovable.length;
    allChk.indeterminate = chosen > 0 && chosen < visibleRemovable.length;
  }
}
function onPubTaskSelect(id, checked) {
  if (checked) PUB_SELECTED_TASKS.add(Number(id));
  else PUB_SELECTED_TASKS.delete(Number(id));
  const row = document.querySelector(`#pub-table tr[data-pub-id="${Number(id)}"]`);
  if (row) row.classList.toggle("is-selected", checked);
  syncPubSelectionBar();
}
function toggleSelectAllPubTasks(checked) {
  pubFilteredRows().filter(pubIsRemovableTask).forEach(t => {
    if (checked) PUB_SELECTED_TASKS.add(t.id); else PUB_SELECTED_TASKS.delete(t.id);
  });
  renderPublishRows();
}
function clearPubSelection() {
  PUB_SELECTED_TASKS.clear();
  renderPublishRows();
}
function pubStatusLabel(t) {
  if (!t) return "";
  if (t.status === "draft") return t.schedule_needs_confirmation ? "Reservation pending confirmation" : "Local drafts";
  if (t.status === "done" && t.publish_action === "draft") return "Saved as a platform draft";
  if (t.status === "publishing" && t.publish_action === "draft") return "Saving draft";
  return PUB_ST[t.status] || t.status;
}
function pubStatusPill(t) {
  if (!t) return "pending";
  if (t.status === "draft") return t.schedule_needs_confirmation ? "pending" : "draft";
  return PUB_PILL[t.status] || "pending";
}
function openPubCoverPreview(taskId, title = "Custom cover") {
  return _pvOpen(async () => ({
    media_type: "images",
    desc: title || "Custom cover",
    medias: [{ url: `/api/publish/${taskId}/cover?t=${Date.now()}`, kind: "image", ext: "jpg", index: 0 }],
  }));
}
async function enqueuePublish(id) {
  const btn = evtBtn();
  await withBusy(btn, "Queuing", async () => {
    try {
      await api("/api/publish/" + id + "/enqueue", { method: "POST" });
      toast("Draft added to execution queue ✓", "ok");
    } catch (e) {
      toast("Failed to queue:" + e.message, "err");
    }
  });
  refreshPublish();
}
async function editPublish(id) {
  const task = PUBLISH_TASKS.find(x => x.id === id); if (!task) return;
  const accounts = (ALL_ACCOUNTS.length ? ALL_ACCOUNTS : ACCOUNTS).filter(a => a.platform === task.platform);
  const accountOptions = accounts.map(a =>
    `<option value="${a.id}">${esc(a.nickname)}${a.has_creator ? " · Creator account" : ""}</option>`
  ).join("");
  const isLocalDraft = task.status === "draft" && !task.schedule_needs_confirmation;
  let epCoverRemoved = false;
  let epPreviewBlobUrl = "";
  const value = await new Promise(res => {
    _uiResolve = res; _uiCancelVal = null;
    const curBili = task.bili_options || {};
    _uiGetVal = () => ({
      account_id: +$("ep-account").value,
      title: $("ep-title").value.trim(),
      desc: $("ep-desc").value,
      topics: $("ep-topics").value.trim(),
      scheduled_at: $("ep-when").value || null,
      publish_action: $("ep-action") ? $("ep-action").value : (task.publish_action || "publish"),
      keep_draft: $("ep-save-mode") ? $("ep-save-mode").value === "draft" : false,
      location: $("ep-location") ? $("ep-location").value.trim() : "",
      visibility: $("ep-visibility") ? $("ep-visibility").value : "public",
      allow_save: $("ep-allowsave") ? $("ep-allowsave").value !== "0" : true,
      allow_comment: $("ep-tk-comment") ? $("ep-tk-comment").value !== "0" : true,
      allow_duet: $("ep-tk-duet") ? $("ep-tk-duet").value !== "0" : true,
      allow_stitch: $("ep-tk-stitch") ? $("ep-tk-stitch").value !== "0" : true,
      ...(task.platform === "bilibili" ? {
        bili_options: {
          ...curBili,
          tid: +($("ep-bili-tid")?.value || curBili.tid || 21),
          copyright: +($("ep-bili-copyright")?.value || curBili.copyright || 1),
          source: ($("ep-bili-source")?.value ?? curBili.source ?? "").trim(),
          is_only_self: ($("ep-visibility")?.value || "public") === "private" ? 1 : 0,
        },
      } : {}),
    });
    const editCap = task.platform === "facebook" ? 5000 : task.platform === "twitter" ? (task.tw_options?.long_text ? 4000 : 280) : task.platform === "instagram" ? 2200 : task.platform === "youtube" ? 100 : task.platform === "bilibili" ? 80 : task.platform === "rednote" ? 40 : task.platform === "douyin" ? 30 : task.platform === "shipinhao" ? 16 : 20;
    const showVisOpts = ["douyin", "xhs", "rednote", "kuaishou"].includes(task.platform);
    const mediaAccept = task.media_type === "video"
      ? (task.platform === "instagram" ? "video/*,image/*" : "video/*")
      : (task.platform === "instagram" ? "image/*,video/*" : "image/*");
    const mediaMulti = task.media_type !== "video" || task.platform === "instagram";
    $("ui-body").innerHTML = `
      <div><label class="field" for="ep-account">Publishing accounts</label>
        <select id="ep-account">${accountOptions}</select></div>
      <div><label class="field" for="ep-title">Title (≤${editCap}  chars)</label>
        <input id="ep-title" maxlength="${editCap}" value="${esc(task.title || "")}"></div>
      <div><label class="field" for="ep-desc">Body text</label>
        <textarea id="ep-desc" rows="4">${esc(task.desc || "")}</textarea></div>
      <div><label class="field" for="ep-topics">Topic</label>
        <input id="ep-topics" value="${esc(task.topics || "")}" placeholder="Comma-separated, no # needed"></div>
      <div class="form-grid">
        <div><label class="field" for="ep-when">Scheduled publish</label>
          <input type="datetime-local" id="ep-when" aria-label="Scheduled publish (leave empty = publish ASAP)"></div>
        <div><label class="field" for="ep-action">Submission mode</label>
          <select id="ep-action">
            <option value="publish">Publish post directly</option>
            <option value="draft">Save to platform drafts</option>
          </select></div>
      </div>
      <div>
        <label class="field" for="ep-save-mode">Queue status after saving</label>
        <select id="ep-save-mode">
          <option value="enqueue">Save and add to execution queue (queued for execution)</option>
          <option value="draft">Save as CreatorHub local draft (won't auto-run yet)</option>
        </select>
      </div>
      <div>
        <label class="field" for="ep-cover-file">Custom cover (JPG / PNG / WEBP, optional)</label>
        <div class="ep-cover-row">
          ${task.has_cover ? `<img id="ep-cover-img" class="ep-cover-preview" src="${esc(task.cover_url || (`/api/publish/${task.id}/cover`))}?t=${Date.now()}" alt="Current cover" title="Click to preview" onclick="openPubCoverPreview(${task.id}, ${jsArg(task.title || 'Custom cover')})">` : `<img id="ep-cover-img" class="ep-cover-preview" style="display:none" alt="Cover preview">`}
          <div class="ep-cover-meta">
            <b id="ep-cover-name">${task.has_cover ? esc(task.cover_name || "Custom cover set") : "No custom cover set (using platform default)"}</b>
            <div class="row" style="gap:8px;flex-wrap:wrap">
              <input type="file" id="ep-cover-file" accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp" style="max-width:220px;font-size:12px">
              <button type="button" class="ghost sm danger" id="ep-cover-clear" style="${task.has_cover ? "" : "display:none"}">Remove cover</button>
            </div>
          </div>
        </div>
      </div>
      <div>
        <label class="field" for="ep-media-files">${task.media_count ? `Replace media attachment (currently attached ${task.media_count} items; leave blank to keep unchanged)` : "Add media attachments (none currently; upload before queuing for publishing)"}</label>
        <input type="file" id="ep-media-files" accept="${mediaAccept}" ${mediaMulti ? "multiple" : ""}>
      </div>
      ${task.platform === "shipinhao" ? `<div><label class="field" for="ep-location">Location</label>
        <input id="ep-location" value="${esc(task.location || "")}" placeholder="City or place name"></div>` : ""}
      ${showVisOpts ? `<fieldset class="publish-permissions">
        <legend>Interaction & Permissions</legend>
        <div class="publish-permission"><label class="field" for="ep-visibility">Who can view</label>
          <select id="ep-visibility"><option value="public">Public</option><option value="friends">Visible to friends</option><option value="private">Visible to me only</option></select></div>
        ${task.platform === "douyin" ? `<div class="publish-permission"><label class="field" for="ep-allowsave">Save permission</label>
          <select id="ep-allowsave"><option value="1">Allow others to save</option><option value="0">Not allowed</option></select></div>` : ""}
      </fieldset>` : ""}
      ${task.platform === "tiktok" ? `<fieldset class="publish-permissions">
        <legend>TikTok visibility & engagement</legend>
        <div class="publish-permission"><label class="field" for="ep-visibility">Who can view</label>
          <select id="ep-visibility"><option value="public">Everyone</option><option value="friends">Friends</option><option value="private">Only me</option></select></div>
        <div class="publish-permission"><label class="field" for="ep-tk-comment">Comment</label>
          <select id="ep-tk-comment"><option value="1">Allow</option><option value="0">Close</option></select></div>
        <div class="publish-permission"><label class="field" for="ep-tk-duet">Duet</label>
          <select id="ep-tk-duet"><option value="1">Allow</option><option value="0">Close</option></select></div>
        <div class="publish-permission"><label class="field" for="ep-tk-stitch">Stitch</label>
          <select id="ep-tk-stitch"><option value="1">Allow</option><option value="0">Close</option></select></div>
      </fieldset>` : ""}
      ${task.platform === "bilibili" ? `<fieldset class="publish-permissions">
        <legend>Bilibili upload settings</legend>
        <div class="publish-permission"><label class="field" for="ep-bili-tid">Category tid</label>
          <input id="ep-bili-tid" type="number" min="1" value="${Number(curBili.tid || 21)}"></div>
        <div class="publish-permission"><label class="field" for="ep-bili-copyright">Submission type</label>
          <select id="ep-bili-copyright"><option value="1">Self-made</option><option value="2">Repost</option></select></div>
        <div class="publish-permission"><label class="field" for="ep-bili-source">Repost source</label>
          <input id="ep-bili-source" value="${esc(curBili.source || "")}" placeholder="Fill in the source when reposting"></div>
        <div class="publish-permission"><label class="field" for="ep-visibility">Visibility</label>
          <select id="ep-visibility"><option value="public">Publicly visible</option><option value="private">Visible to me only</option></select></div>
      </fieldset>` : ""}`;
    $("ep-account").value = task.account_id ? String(task.account_id) : "";
    $("ep-when").value = localDateTimeValue(task.scheduled_at);
    if ($("ep-action")) $("ep-action").value = task.publish_action === "draft" ? "draft" : "publish";
    if ($("ep-save-mode")) $("ep-save-mode").value = isLocalDraft ? "draft" : "enqueue";
    if ($("ep-visibility")) $("ep-visibility").value = task.visibility || "public";
    if ($("ep-allowsave")) $("ep-allowsave").value = task.allow_save === false ? "0" : "1";
    if ($("ep-tk-comment")) $("ep-tk-comment").value = task.allow_comment === false ? "0" : "1";
    if ($("ep-tk-duet")) $("ep-tk-duet").value = task.allow_duet === false ? "0" : "1";
    if ($("ep-tk-stitch")) $("ep-tk-stitch").value = task.allow_stitch === false ? "0" : "1";
    if ($("ep-bili-copyright")) $("ep-bili-copyright").value = String(curBili.copyright || 1);
    const epCoverInput = $("ep-cover-file");
    const epCoverImg = $("ep-cover-img");
    const epCoverName = $("ep-cover-name");
    const epCoverClear = $("ep-cover-clear");
    if (epCoverInput) {
      epCoverInput.addEventListener("change", () => {
        const f = epCoverInput.files && epCoverInput.files[0];
        if (!f) return;
        epCoverRemoved = false;
        if (epPreviewBlobUrl) URL.revokeObjectURL(epPreviewBlobUrl);
        epPreviewBlobUrl = URL.createObjectURL(f);
        if (epCoverImg) { epCoverImg.src = epPreviewBlobUrl; epCoverImg.style.display = ""; epCoverImg.onclick = null; }
        if (epCoverName) epCoverName.textContent = `New cover: ${f.name}`;
        if (epCoverClear) epCoverClear.style.display = "";
      });
    }
    if (epCoverClear) {
      epCoverClear.addEventListener("click", () => {
        epCoverRemoved = true;
        if (epCoverInput) epCoverInput.value = "";
        if (epCoverImg) epCoverImg.style.display = "none";
        if (epCoverName) epCoverName.textContent = "Custom cover removed (takes effect after saving)";
        epCoverClear.style.display = "none";
      });
    }
    ["ep-account", "ep-action", "ep-save-mode", "ep-visibility", "ep-allowsave", "ep-tk-comment", "ep-tk-duet", "ep-tk-stitch", "ep-bili-copyright"].forEach(key => { const el = $(key); if (el) enhanceSelect(el); });
    enhanceDateTime($("ep-when"));
    _uiOpen(isLocalDraft ? "Edit local draft" : "Edit publishing task", `Currently attached ${task.media_count || 0}  media files. You can adjust the caption, custom cover, draft/publish mode, and attachments.`, {
      okText: "Save changes", wide: true, icon: "i-send",
      submit: async value => {
        if (!value.account_id) uiEditorError("Select a publishing account", "ep-account");
        const payload = { ...value, scheduled_at: scheduleToApi(value.scheduled_at) };
        const newCoverFile = epCoverInput && epCoverInput.files && epCoverInput.files[0];
        if (newCoverFile) {
          payload.cover_path = await uploadSingleCoverFile(newCoverFile);
        } else if (epCoverRemoved) {
          payload.cover_path = "";
        }
        const newMediaFiles = Array.from(($("ep-media-files") && $("ep-media-files").files) || []);
        if (newMediaFiles.length) {
          const fd = new FormData();
          for (const f of newMediaFiles) fd.append("files", f);
          const up = await api("/api/publish/upload", { method: "POST", body: fd });
          payload.media_paths = (up.files || []).map(f => f.path);
        }
        return api("/api/publish/" + id, {
          method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
        });
      },
    });
  });
  if (epPreviewBlobUrl) { URL.revokeObjectURL(epPreviewBlobUrl); epPreviewBlobUrl = ""; }
  if (value === null) return;
  toast(value.keep_draft ? "Local draft saved" : "Publish task updated", "ok"); refreshPublish();
}
function renderPublishStepsHtml(steps = []) {
  if (!Array.isArray(steps) || !steps.length) return "";
  return `<div class="pub-stepper">${steps.map(st => {
    const cls = st.state === "done" ? "done" : st.state === "warn" ? "warn" : st.state === "active" ? "active" : "";
    return `<span class="pub-step ${cls}">${esc(st.label)}</span>`;
  }).join("")}</div>`;
}
function inferPublishStepsClient(stage) {
  const labels = ["Preparing environment", "Upload media", "Enter the caption", "Validate / Verify", "Submission confirmation"];
  const text = String(stage || "");
  let idx = 0;
  if (/提交|点击Publish|确认Publish|完成Publish|等待结果/.test(text)) idx = 4;
  else if (/verification|slider|QR scan|captcha|validation|risk control/.test(text)) idx = 3;
  else if (/title|body|caption|topic|category|tag|fill in/.test(text)) idx = 2;
  else if (/upload|asset|video|image|cover|transcode/.test(text)) idx = 1;
  const warn = /security verification|captcha|slider|QR scan/.test(text);
  return labels.map((label, i) => ({
    label,
    state: i < idx ? "done" : i === idx ? (warn ? "warn" : "active") : "pending",
  }));
}
const PUB_VERIFY_TOASTED = new Set();
if (typeof window !== "undefined") {
  window.addEventListener("creatorhub:progress:update", e => {
    const task = e.detail?.task;
    if (!task || task.category !== "publish") return;
    const tid = Number(task.extra?.task_id || 0);
    if (!tid) return;
    const stageText = String(task.phase_label || "").trim();
    const rowStage = $(`pub-stage-${tid}`);
    if (rowStage && stageText) rowStage.textContent = stageText;
    const rowStepper = $(`pub-stepper-${tid}`);
    if (rowStepper) {
      rowStepper.innerHTML = renderPublishStepsHtml(task.steps?.length ? task.steps : inferPublishStepsClient(stageText));
    }
    if (task.status === "waiting_user" && stageText && !PUB_VERIFY_TOASTED.has(`${tid}:${stageText}`)) {
      PUB_VERIFY_TOASTED.add(`${tid}:${stageText}`);
      toast(stageText, "info", 10000);
    }
    if (["completed", "failed", "canceled"].includes(task.status)) {
      const isDraftTask = task.extra?.publish_action === "draft" || /Draft/.test(stageText);
      if (task.status === "completed") toast(`「${task.title}」${isDraftTask ? "Saved as a platform draft ✓" : "Published successfully ✓"}`, "ok", 5500);
      else if (task.status === "failed" && task.error) toast(`${isDraftTask ? "Save Platform Drafts" : "Publish"}Failed: ${task.error}`, "err", 7000);
      if (typeof CURRENT_TAB !== "undefined" && CURRENT_TAB === "publish") refreshPublish();
    }
  });
}

function renderPublishRows() {
  const tbody = $("pub-table");
  if (!tbody) return;
  const filter = $("pub-status-filter")?.value || "";
  const query = ($("pub-task-search")?.value || "").trim();
  const allRows = Array.isArray(PUBLISH_TASKS) ? PUBLISH_TASKS : [];
  const rows = pubFilteredRows();
  if ($("tb-pub")) $("tb-pub").textContent = allRows.length;
  if ($("pub-task-count")) {
    $("pub-task-count").textContent = !allRows.length
      ? ""
      : (query || filter)
        ? `Show ${fmtNum(rows.length)} / ${fmtNum(allRows.length)} items`
        : `Total ${fmtNum(allRows.length)} items`;
  }
  tbody.innerHTML = rows.map(t => {
    const accObj = (typeof findAnyAccount === "function" && findAnyAccount(t.account_id)) || ACCOUNTS.find(a => a.id === t.account_id);
    const pubAcc = accObj ? (accObj.alias || accObj.nickname || `Account #${t.account_id}`) : (t.account_id ? `Account #${t.account_id}` : "—");
    const pfBadge = GLOBAL_MODE ? `<span class="mx-mini-pf inline" style="margin-right:6px">${esc(PF_NAME[t.platform] || t.platform)}</span>` : "";
    const liveTask = window.CreatorHubProgress?.getTask?.(`publish:${t.id}`);
    const stageText = String(liveTask?.phase_label || t.live_stage || "Running, please wait for the result");
    const stepsHtml = t.status === "publishing"
      ? `<div id="pub-stepper-${t.id}">${renderPublishStepsHtml(liveTask?.steps?.length ? liveTask.steps : inferPublishStepsClient(stageText))}</div>`
      : "";
    const isLocalDraft = t.status === "draft" && !t.schedule_needs_confirmation;
    const isPlatformDraft = t.publish_action === "draft";
    const metaBadges = [];
    if (isPlatformDraft) {
      metaBadges.push(`<span class="pub-badge-mini draft" title="After execution, save to the target platform's drafts; not published publicly">Platform Drafts</span>`);
    }
    if (t.has_cover) {
      const coverSrc = esc(t.cover_url || `/api/publish/${t.id}/cover`);
      metaBadges.push(`<img class="pub-cover-thumb" src="${coverSrc}" alt="Custom cover" title="Click to preview custom cover" onclick="openPubCoverPreview(${t.id}, ${jsArg(t.title || 'Custom cover')})">`);
      metaBadges.push(`<span class="pub-badge-mini cover" title="${esc(t.cover_name || 'Custom cover set')}">Custom cover</span>`);
    }
    const mediaCell = isLocalDraft && !(t.media_count || 0) && t.platform !== "twitter" && t.platform !== "facebook"
      ? `<span class="mut">No material selected (draft)</span>`
      : ((t.platform === "twitter" || t.platform === "facebook") && !(t.media_count || 0)
        ? "Plain text"
        : `${t.media_type === "video" ? "Video" : "Image-text"} · <span class="mut num">${t.media_count || 0}</span>`);
    const openInCreatorBrowser = Boolean(
      isPlatformDraft
      || ["kuaishou", "shipinhao", "tiktok"].includes(t.platform)
      || (t.platform === "bilibili" && String(t.result_url || "").includes("member.bilibili.com"))
    );
    const resultLink = t.result_url
      ? (openInCreatorBrowser
        ? ` <a href="javascript:void(0)" onclick="openPubInBrowser(${Number(t.account_id)}, ${jsArg(t.result_url)}, ${jsArg(t.platform)}, ${jsArg(t.publish_action || 'publish')})">${isPlatformDraft ? "Open drafts" : "View"}</a>`
        : ` <a href="${esc(safeHttpUrl(t.result_url))}" target="_blank" rel="noopener noreferrer">View</a>`)
      : "";
    const runLabel = isPlatformDraft ? "Save Draft Now" : "Publish now";
    const selectable = pubIsRemovableTask(t);
    const checked = PUB_SELECTED_TASKS.has(t.id);
    return `<tr data-pub-id="${t.id}"${checked ? ' class="is-selected"' : ""}>
    <td class="task-check-cell"><input type="checkbox" ${selectable ? "" : "disabled"} ${checked ? "checked" : ""} onchange="onPubTaskSelect(${t.id}, this.checked)" aria-label="Select publish task #${t.id}"></td>
    <td class="wrap" style="max-width:250px"><b>${esc(t.title || "(No title)")}</b>${metaBadges.length ? `<div class="pub-meta-badges">${metaBadges.join("")}</div>` : ""}</td>
    <td>${pfBadge}${esc(pubAcc)}</td>
    <td>${mediaCell}</td>
    <td>${t.source_platform ? esc(PF_NAME[t.source_platform] || t.source_platform) + " Share" : "Manual"}</td>
    <td class="mut num">${t.scheduled_at ? new Date(t.scheduled_at).toLocaleString() : "ASAP"}${t.next_allowed_at ? `<div class="mut" title="Reservation stays unchanged while waiting for the risk-control interval to end">Risk control earliest at ${esc(riskTime(t.next_allowed_at))}</div>` : ""}</td>
    <td><span class="pill ${pubStatusPill(t)}">${pubStatusLabel(t)}</span>${t.error ? ` <span class="warn-ic" title="${esc(t.error)}">${ic("i-info")}</span>` : ""}${resultLink}${t.status === "publishing" ? `<div class="mut" id="pub-stage-${t.id}" style="margin-top:4px;white-space:normal;max-width:240px">${esc(stageText)}</div>${stepsHtml}` : (t.status === "pending" && t.blocked_reason ? `<div class="mut" style="margin-top:4px;white-space:normal;max-width:220px;color:var(--warn)">${esc(t.blocked_reason)}</div>` : "")}</td>
    <td class="acttd">
      ${isLocalDraft ? `<button class="ghost sm" onclick="enqueuePublish(${t.id})">${isPlatformDraft ? "Add to draft queue" : "Queue for publish"}</button>` : ""}
      ${(isLocalDraft || ["pending", "failed"].includes(t.status)) ? `<button class="ghost sm" onclick="runPublish(${t.id})">${runLabel}</button>` : ""}
      ${["draft", "pending", "failed", "canceled"].includes(t.status) ? `<button class="ghost sm" onclick="editPublish(${t.id})">${t.schedule_needs_confirmation ? "Confirm scheduled time" : "Edit"}</button>` : ""}
      ${t.status === "uncertain" ? `<button class="ghost sm" onclick="resolveTaskResult('publishes',${t.id})">Verification result</button>` : t.status === "publishing" ? "" : `<button class="ghost sm danger" onclick="delPublish(${t.id})">${ic("i-trash")}Delete</button>`}
    </td></tr>`;
  }).join("") || empty(8, (query || filter) ? "No matching publish tasks" : "No publishing tasks", "i-send",
      (query || filter) ? "Adjust search keywords or switch status filters"
      : PLATFORM === "kuaishou" ? "Upload galleries/videos to add to queue or save as local draft (published to Kuaishou Creator Platform)"
      : PLATFORM === "douyin" ? "Upload galleries/videos to add to queue or save as local draft (published to Douyin Creator Platform)"
      : PLATFORM === "tiktok" ? "Upload a single video to add to queue or save as local draft (published to TikTok Studio)"
      : PLATFORM === "bilibili" ? "Upload video submissions or image-text posts to add to queue or save as local draft (published to Bilibili Creator Center)"
      : PLATFORM === "instagram" ? "Upload a single image / carousel / Reels / Story to add to queue (published to Instagram)"
      : PLATFORM === "twitter" ? "Write a plain-text tweet, or upload up to 4 images / a single video to the queue (publish to X / Twitter)"
      : PLATFORM === "facebook" ? "Write a plain-text post, or upload up to 20 images / a single video to the queue (publish to Facebook profile/Page/group/Story)"
      : PLATFORM === "youtube" ? "Upload videos or Shorts to add to queue (auto-filled and published via YouTube Studio)"
      : "Upload galleries/videos to add to queue, save as local draft, or repost across platforms with one click from the works list");
  syncPubSelectionBar();
}

async function refreshPublish() {
  const isCurrent = beginViewRequest("publish");
  if (!$("pub-table")) return;
  const rows = await api("/api/publish" + (GLOBAL_MODE ? "" : "?platform=" + (pfHasPublish(PLATFORM) ? PLATFORM : "xhs")));
  if (!isCurrent()) return;
  PUBLISH_TASKS = rows;
  renderPublishRows();
}
// Creator platform management pages/drafts must reuse the account's own login session; never hand off to the system browser.
async function openPubInBrowser(accountId, url, platform = "shipinhao", publishAction = "publish") {
  if (!accountId) { toast("Missing account info", "err"); return; }
  const isDraft = publishAction === "draft";
  const pfLabel = PF_NAME[platform] || "Creator platform";
  const pageName = isDraft
    ? `${pfLabel}Drafts`
    : (platform === "kuaishou" ? "Kuaishou works management page"
      : platform === "tiktok" ? "TikTok Studio content page"
      : platform === "bilibili" ? "Bilibili content management page"
      : platform === "shipinhao" ? "Channels management page" : `${pfLabel}Creator page`);
  toast("Opening in this account's browser" + pageName + "…", "info", 5000);
  try {
    await api("/api/accounts/" + accountId + "/open-browser?url=" + encodeURIComponent(url || ""), { method: "POST" });
  } catch (e) { toast("Failed to open:" + e.message, "err"); }
}
async function runPublish(id, closeOpenBrowser = false) {
  const btn = closeOpenBrowser ? null : evtBtn();
  const taskMeta = PUBLISH_TASKS.find(item => item.id === id);
  const isPlatformDraft = taskMeta?.publish_action === "draft";
  let res = null;
  await withBusy(btn, "Starting", async () => {
    try {
      const qs = `?async_mode=true${closeOpenBrowser ? "&close_open_browser=true" : ""}`;
      res = await api("/api/publish/" + id + "/run-now" + qs, { method: "POST" });
      if (!res?.ok && res?.blocked_by === "open_browser" && !closeOpenBrowser) {
        return;
      }
      if (res?.ok && res?.queued) {
        toast(closeOpenBrowser
          ? `Closed manual window and started background ${isPlatformDraft ? "Save platform draft" : "Publish"}, step progress will be pushed in real time`
          : `Started background ${isPlatformDraft ? "Save platform draft" : "Publish"}, step progress can be viewed in real time in the list and the Activity Center at the top right`, "info", 5500);
      } else {
        toast(res.ok ? (isPlatformDraft ? "Saved as a platform draft ✓" : "Published successfully ✓") : "Execution unsuccessful:" + (res.error || ""), res.ok ? "ok" : "err", 6000);
      }
    } catch (e) { toast("Failed to start:" + e.message, "err"); }
  });
  if (res && !res.ok && res.blocked_by === "open_browser" && !closeOpenBrowser) {
    const task = PUBLISH_TASKS.find(item => item.id === id);
    const aid = res.account_id || task?.account_id;
    const accObj = aid ? ((typeof findAnyAccount === "function" && findAnyAccount(aid)) || ACCOUNTS.find(a => a.id === aid)) : null;
    const accLabel = accObj ? (accObj.alias || accObj.nickname || `Account #${aid}`) : (aid ? `Account #${aid}` : "This account");
    const ok = await uiConfirm({
      title: "This account's browser window is still open",
      message: `Account "${accLabel}」 The dedicated browser window opened manually is still open; to avoid a Profile conflict, it cannot run at the same time. Save the login state and close that window first, then immediately $?{isPlatformDraft ? "Save platform draft" : "Publish"}？`,
      okText: isPlatformDraft ? "Close window and save draft" : "Close window and publish",
    });
    if (ok) {
      return runPublish(id, true);
    }
    toast("Execution deferred; it will run automatically after closing this account's browser window", "info", 5000);
  }
  refreshPublish();
}
async function delPublish(id) {
  if (!await uiConfirm({ title: "Delete publish task", message: "Are you sure you want to clear this publishing task from the list? Completed records will be archived automatically to preserve publishing risk-control counts, and local source materials will not be deleted.", okText: "Confirm cleanup", danger: true })) return;
  try {
    await api("/api/publish/" + id, { method: "DELETE" });
    PUB_SELECTED_TASKS.delete(id);
    toast("Cleaned", "ok");
    await refreshPublish();
    refreshTaskQueueBadge();
  } catch (e) { toast("Failed to delete:" + e.message, "err"); }
}
async function batchDeleteSelectedPubTasks() {
  const allRows = Array.isArray(PUBLISH_TASKS) ? PUBLISH_TASKS : [];
  const selected = allRows.filter(t => PUB_SELECTED_TASKS.has(t.id) && pubIsRemovableTask(t));
  if (!selected.length) { toast("Select the publishing records to clean up first", "info"); return; }
  const ids = selected.map(t => t.id);
  const pendingCnt = selected.filter(t => t.status === "pending").length;
  const doneCnt = selected.filter(t => t.status === "done").length;
  const msg = `About to clear the selected ${selected.length} publish records.`
    + (pendingCnt ? `Including ${pendingCnt} queued tasks; clearing them will cancel their publish schedules.` : "")
    + (doneCnt ? `Of which ${doneCnt} completed records will be archived automatically to preserve today's publishing risk-control counts.` : "")
    + "This operation will not delete local source media files.";
  if (!await uiConfirm({ title: `Batch delete ${selected.length} publish records`, message: msg, okText: "Confirm cleanup", danger: true })) return;
  try {
    const res = await api("/api/publish/batch-delete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids }),
    });
    ids.forEach(id => PUB_SELECTED_TASKS.delete(id));
    toast(`Cleaned ${res.deleted || 0} publish records${res.skipped ? `(Skip ${res.skipped} running/pending-confirmation tasks)` : ""}`, "ok");
    await refreshPublish();
    refreshTaskQueueBadge();
  } catch (e) { toast("Bulk delete failed:" + e.message, "err"); }
}
async function openPubClearModal() {
  const allRows = Array.isArray(PUBLISH_TASKS) ? PUBLISH_TASKS : [];
  const removable = allRows.filter(pubIsRemovableTask);
  if (!removable.length) {
    toast("No publish records to clean up", "info");
    return;
  }
  const scopePlatform = GLOBAL_MODE ? "" : (pfHasPublish(PLATFORM) ? PLATFORM : "xhs");
  const scopeLabel = GLOBAL_MODE ? "All platforms (current global mode)" : (PF_NAME[scopePlatform] || scopePlatform);
  const failedCanceledCnt = allRows.filter(t => t.status === "failed" || t.status === "canceled").length;
  const finishedCnt = allRows.filter(t => ["done", "failed", "canceled"].includes(t.status)).length;
  const draftCnt = allRows.filter(t => t.status === "draft").length;
  const pendingCnt = allRows.filter(t => t.status === "pending").length;
  const protectedCnt = allRows.length - removable.length;
  const scopes = [
    {
      value: "failed_canceled",
      title: "Failed & canceled records",
      count: failedCanceledCnt,
      desc: "Clean up history records that failed to publish or were canceled.",
    },
    {
      value: "finished",
      title: "All finished records (completed + failed + canceled)",
      count: finishedCnt,
      desc: "One-click clear of finished records, keeping local drafts and queued tasks; completed records are auto-archived to preserve risk-control counters.",
    },
    {
      value: "draft",
      title: "All local drafts",
      count: draftCnt,
      desc: "Delete CreatorHub local drafts cached within the current scope.",
    },
    {
      value: "all",
      title: "All cleanable records (drafts + queued + history)",
      count: removable.length,
      desc: pendingCnt
        ? `Contains ${pendingCnt} queued tasks; clearing them will cancel their publish schedules (running/pending-confirmation tasks are not affected).`
        : "Clear all non-running publish records within the current scope.",
      warn: pendingCnt > 0,
    },
  ];
  const defaultScope = (scopes.find(s => s.count > 0) || scopes[0]).value;
  let apiResult = null;
  const confirmed = await new Promise(resolve => {
    _uiResolve = resolve; _uiCancelVal = null;
    _uiGetVal = () => {
      const checked = $("ui-body").querySelector('input[name="pub-clear-scope"]:checked');
      return { scope: checked ? checked.value : defaultScope };
    };
    $("ui-body").innerHTML = `
      <div class="stack" style="gap:10px">
        <div class="cleanup-scope-banner">
          <span>Cleanup scope:<b>${esc(scopeLabel)}</b></span>
          <span>Total cleanable:  <b>${fmtNum(removable.length)}</b> items</span>
        </div>
        <div class="cleanup-scope-list" role="radiogroup" aria-label="Select publish record cleanup scope">
          ${scopes.map(s => `
            <label class="cleanup-scope-opt${s.count === 0 ? " is-disabled" : ""}">
              <input type="radio" name="pub-clear-scope" value="${esc(s.value)}"${s.value === defaultScope ? " checked" : ""}${s.count === 0 ? " disabled" : ""}>
              <span class="cleanup-scope-copy">
                <span class="cleanup-scope-head"><b>${esc(s.title)}</b><span class="cleanup-scope-count">${fmtNum(s.count)} items</span></span>
                <small${s.warn ? ' class="is-warn"' : ""}>${esc(s.desc)}</small>
              </span>
            </label>`).join("")}
        </div>
        <div class="cleanup-guard-note">${ic("i-info")}<span>Clears task records only; local source materials are not deleted. Completed records are auto-archived, preserving today's risk-control count ${protectedCnt ? `, and automatically protect <b>${fmtNum(protectedCnt)} items</b>Running / Pending confirmation tasks` : ""}。</span></div>
      </div>`;
    _uiOpen("One-click cleanup of \"Publish Records\"", "Batch clean publish task records by status; the task queue and overview schedule will be updated accordingly.", {
      okText: "Confirm cleanup", danger: true, icon: "i-trash", busyText: "Cleaning up",
      noticeText: "",
      submit: async val => {
        apiResult = await api("/api/publish/clear", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ platform: scopePlatform, scope: val.scope }),
        });
        return true;
      },
    });
  });
  if (!confirmed || !apiResult) return;
  PUB_SELECTED_TASKS.clear();
  const cleared = Number(apiResult.cleared || 0);
  const prot = Number(apiResult.skipped_protected || 0);
  toast(
    `Cleaned ${fmtNum(cleared)} publish records${prot ? `(Auto-kept ${fmtNum(prot)} running/pending-confirmation tasks)` : ""}`,
    "ok",
    5000,
  );
  await refreshPublish();
  refreshTaskQueueBadge();
}

let PUB_NOTES = [], PUB_ACC = "", PUB_GOOD = false;
async function loadPublished() {
  const acc = $("pub-acc").value;
  if (!acc) { toast("Please select first" + (PF_NAME[PLATFORM] || "Xiaohongshu") + "Account", "err"); return; }
  PUB_ACC = acc;
  const btn = evtBtn();
  $("published-msg").textContent = "Fetching… (via creator platform, may take a few seconds)";
  $("published-grid").innerHTML = "";
  await withBusy(btn, "Fetching", async () => {
    try {
      const d = await api("/api/publish/published?account_id=" + acc);
      PUB_NOTES = d.notes || []; PUB_GOOD = !!d.good_tokens;
      $("published-msg").innerHTML = `Total ${d.total} items` + (PUB_GOOD ? "" :
        ` · <span style="color:var(--warn)">Video preview/comments require 'Xiaohongshu QR-code login' for this account first (read login)</span>`);
      $("published-grid").innerHTML = PUB_NOTES.map((n, i) => `<div class="ncard">
        ${n.cover ? `<img class="ncard-cover" src="${esc(safeMediaUrl(n.cover))}" referrerpolicy="no-referrer" loading="lazy" alt="" onclick="pubPreview(${i})">` : `<div class="ncard-cover ph" onclick="pubPreview(${i})">${ic("i-image")}</div>`}
        <span class="ncard-type">${ic(n.type === "video" ? "i-play" : "i-image")}${n.type === "video" ? "Video" : "Image-text"}</span>
        <div class="ncard-body"><p class="ncard-title">${esc(n.title || "(No title)")}</p>
          <div class="ncard-foot"><span>${n.time ? new Date((n.time + "").length > 10 ? n.time : n.time * 1000).toLocaleDateString() : ""}</span><span class="like">${ic("i-heart")}${fmtNum(n.like)}</span></div>
          <div class="ncard-actions"><button class="ghost sm" onclick="pubComments(${i})">${ic("i-msg")}Comment</button></div>
        </div></div>`).join("") || `<div class="mut" style="columns:1">This account has no published posts yet</div>`;
    } catch (e) { $("published-msg").textContent = "Failed:" + e.message; toast("Fetch failed:" + e.message, "err"); }
  });
}
function pubPreview(i) {
  const n = PUB_NOTES[i]; if (!n) return;
  if (n.images && n.images.length) {   // Image-text: use the full image from the list directly, no extra request needed
    return _pvOpen(async () => ({
      media_type: "images", desc: n.title || "",
      medias: n.images.map((u, idx) => ({ url: u, kind: "image", ext: "jpeg", index: idx })),
    }));
  }
  return openPubPreview(PUB_ACC, n.note_id, n.xsec_token, n.xsec_source);  // Videos use the detail API
}
function pubComments(i) {
  const n = PUB_NOTES[i]; if (!n) return;
  return openPubComments(PUB_ACC, n.note_id, n.xsec_token, n.xsec_source);
}

// ─── Cross-platform: Douyin posts → Xiaohongshu ───
let REPOST_ID = null;
let REPOST_TARGET = "xhs";           // xhs / douyin / shipinhao
const repostXhs = (id) => openRepost(id, "xhs");
const repostDouyin = (id) => openRepost(id, "douyin");
const repostChannels = (id) => openRepost(id, "shipinhao");
const repostKuaishou = (id) => openRepost(id, "kuaishou");
const repostTiktok = (id) => openRepost(id, "tiktok");
const repostBilibili = (id) => openRepost(id, "bilibili");
const repostRednote = (id) => openRepost(id, "rednote");
const repostInstagram = (id) => openRepost(id, "instagram");
const repostTwitter = (id) => openRepost(id, "twitter");
const repostFacebook = (id) => openRepost(id, "facebook");
const repostYouTube = (id) => openRepost(id, "youtube");
async function pickRepostTarget(id) {
  const rec = CONTENTS.find(r => r.id === id);
  const options = [
    { value: "xhs", label: "Xiaohongshu" },
    { value: "rednote", label: "Overseas Rednote" },
    { value: "douyin", label: "Douyin" },
    { value: "kuaishou", label: "Kuaishou" },
    { value: "shipinhao", label: "Channels" },
    { value: "bilibili", label: "Bilibili" },
    { value: "instagram", label: "Instagram" },
    { value: "twitter", label: "Twitter" },
    { value: "facebook", label: "Facebook" },
  ];
  if (!rec || rec.media_type === "video") {
    options.push({ value: "tiktok", label: "TikTok" });
    options.push({ value: "youtube", label: "YouTube" });
  }
  const target = await uiSelect({
    title: "Share post",
    hint: "Select the platform to publish to. You can continue editing the title, caption, and publish time in the next step.",
    options,
    value: "shipinhao",
  });
  if (target === null) return;
  openRepost(id, target);
}
let rpCoverFile = null;
let rpCoverPreviewUrl = "";
function rpSetCover(file) {
  if (!file) { rpClearCover(); return; }
  const ext = (file.name || "").split(".").pop().toLowerCase();
  if (!["jpg", "jpeg", "png", "webp"].includes(ext) && !(file.type || "").startsWith("image/")) {
    toast("Custom cover supports only JPG / PNG / WEBP images", "err");
    return;
  }
  rpCoverFile = file;
  renderRpCover();
}
function rpClearCover() {
  rpCoverFile = null;
  const inp = $("rp-cover");
  if (inp) inp.value = "";
  renderRpCover();
}
function renderRpCover() {
  const box = $("rp-cover-list");
  if (!box) return;
  if (rpCoverPreviewUrl) { URL.revokeObjectURL(rpCoverPreviewUrl); rpCoverPreviewUrl = ""; }
  if (!rpCoverFile) { box.innerHTML = ""; return; }
  rpCoverPreviewUrl = URL.createObjectURL(rpCoverFile);
  box.innerHTML = `<span class="fp-chip"><img src="${rpCoverPreviewUrl}" alt="Custom cover"><span title="${esc(rpCoverFile.name)}">${esc(rpCoverFile.name)}</span><button type="button" onclick="rpClearCover()" aria-label="Remove cover">${ic("i-x")}</button></span>`;
}
function onRpActionChange() {
  const action = $("rp-action")?.value || "publish";
  const btn = $("rp-submit");
  if (btn && !btn.disabled) {
    btn.innerHTML = `<svg aria-hidden="true"><use href="#i-send"/></svg>${action === "draft" ? "Push to platform drafts" : "Confirm push"}`;
  }
  const msg = $("rp-msg");
  if (msg && msg.dataset.tone === "neutral") {
    msg.textContent = action === "draft" ? "Once confirmed, it will be added to the target platform's draft queue (not published publicly)." : "Once confirmed, it will be added to the publishing queue.";
  }
}
function bindRepostCoverPicker() {
  const inp = $("rp-cover"), zone = $("rp-cover-drop");
  if (inp && zone && !inp._rpCoverBound) {
    inp._rpCoverBound = true;
    inp.addEventListener("change", e => {
      const f = e.target.files && e.target.files[0];
      if (f) rpSetCover(f);
    });
    ["dragenter", "dragover"].forEach(ev => zone.addEventListener(ev, e => { e.preventDefault(); zone.classList.add("drag"); }));
    ["dragleave", "drop"].forEach(ev => zone.addEventListener(ev, e => {
      e.preventDefault();
      if (ev === "dragleave" && zone.contains(e.relatedTarget)) return;
      zone.classList.remove("drag");
    }));
    zone.addEventListener("drop", e => {
      const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) rpSetCover(f);
    });
  }
  const actionSel = $("rp-action");
  if (actionSel && !actionSel._rpActionBound) {
    actionSel._rpActionBound = true;
    actionSel.addEventListener("change", () => onRpActionChange());
  }
}
async function openRepost(id, target) {
  const rec = CONTENTS.find(r => r.id === id);
  // Fetch publishable accounts for the target platform: Xiaohongshu needs a creator account; other platforms just need any logged-in session
  const all = await api("/api/accounts?platform=" + target);
  const accs = target === "xhs"
    ? all.filter(a => a.has_creator)
    : all.filter(a => a.has_storage || a.has_creator);
  if (!accs.length) {
    const loginHint = target === "xhs"
      ? "Please complete \"Creator Login\" on the Xiaohongshu account page first (for publishing)"
      : target === "rednote"
        ? "Please log in first on the overseas Xiaohongshu account page"
        : target === "shipinhao"
        ? "Please complete \"Channels Login\" on the WeChat Channels account page first"
        : target === "kuaishou"
          ? "Please log in first on the Kuaishou account page"
          : target === "tiktok"
            ? "Please log in first on the TikTok account page"
            : target === "bilibili"
              ? "Please log in first on the Bilibili account page"


              : target === "instagram" ? "Please log in first on the Instagram account page"
                : target === "twitter"
                  ? "Please log in first on the Twitter account page"
                  : target === "facebook"
                    ? "Please log in first on the Facebook account page"
                  : target === "youtube"
                    ? "Please log in first on the YouTube account page"
                : "Please log in first on the Douyin account page (QR code / Creator / Cookie)";
    toast(loginHint, "err");
    return;
  }
  REPOST_ID = id; REPOST_TARGET = target;
  const isDy = target === "douyin";
  const isChannels = target === "shipinhao";
  const isKs = target === "kuaishou";
  const isTk = target === "tiktok";
  const isBili = target === "bilibili";
  const isRn = target === "rednote";
  const isIg = target === "instagram";
  const isTw = target === "twitter";
  const isFb = target === "facebook";
  const isYt = target === "youtube";
  const cap = isFb ? 5000 : isTw ? 280 : isIg ? 2200 : isYt ? 100 : isBili ? 80 : isRn ? 40 : isDy ? 30 : isChannels ? 16 : 20;
  const pname = isDy ? "Douyin" : isChannels ? "Channels" : isKs ? "Kuaishou" : isTk ? "TikTok" : isBili ? "Bilibili" : isIg ? "Instagram" : isTw ? "Twitter" : isFb ? "Facebook" : isYt ? "YouTube" : isRn ? "Overseas Rednote" : "Xiaohongshu";
  $("rp-head").textContent = "Post" + pname + " · Push after edit";
  $("rp-title-label").textContent = `Title (≤${cap}  chars)`;
  $("rp-title").maxLength = cap;
  $("rp-title").placeholder = target === "xhs" ? "Give your note a title" : "Give your work a title";
  $("rp-acc").innerHTML = accs.map(a => `<option value="${a.id}">${esc(a.nickname)}</option>`).join("");
  const desc = (rec && rec.desc) || "";
  $("rp-title").value = desc.slice(0, cap);   // Default: use first few chars of post description as title
  $("rp-desc").value = desc;
  $("rp-topics").value = "";
  $("rp-when").value = ""; dtSyncAll();
  if ($("rp-action")) { $("rp-action").value = "publish"; $("rp-action")._csSync?.(); }
  rpClearCover();
  $("rp-msg").textContent = "Once confirmed, it will be added to the publishing queue.";
  $("rp-msg").dataset.tone = "neutral";
  $("rp-msg").setAttribute("role", "status");
  $("rp-src").textContent = rec ? `Source: ${rec.media_type === "images" ? "Gallery" : "Video"} · ${esc((rec.desc || "(No description)").slice(0, 30))}` : "";
  // Douyin publish settings (visibility / save permission) show only when the target is Douyin
  if ($("rp-dy-opts")) $("rp-dy-opts").style.display = isDy ? "flex" : "none";
  if (isDy) { if ($("rp-visibility")) $("rp-visibility").value = "public"; if ($("rp-allowsave")) $("rp-allowsave").value = "1"; }
  renderRepostThumbs(id);   // Async fetch of media thumbnails without blocking the popup
  $("rp-submit").disabled = false;
  if ($("rp-save-draft")) $("rp-save-draft").disabled = false;
  onRpActionChange();
  $("repost").style.display = "flex";
  $("rp-body").scrollTop = 0;
  modalOpened($("repost"));
  $("rp-head").focus({ preventScroll: true });
}
let RP_MEDIA = [];         // editable gallery: [{url, idx}](idx=original index, returned on submit)
let RP_MEDIA_LEN = 0;      // total original image count (to detect edits)
let RP_IS_VIDEO = false;
async function renderRepostThumbs(id) {
  const box = $("rp-thumbs"); if (!box) return;
  RP_MEDIA = []; RP_MEDIA_LEN = 0; RP_IS_VIDEO = false;
  box.style.display = "none"; box.innerHTML = "";
  try {
    const d = await api("/api/contents/" + id + "/media");
    if (REPOST_ID !== id) return;   // popup has switched/closed
    const vid = (d.medias || []).find(m => m.kind === "video");
    if (d.media_type === "video" && (d.local_url || vid)) {
      RP_IS_VIDEO = true;
      box.innerHTML = `<div class="rp-th-ph" onclick="openPreview(${id})" title="Click to preview video">${ic("i-play")}</div>`;
      box.style.display = "flex";
      return;
    }
    const imgs = (d.medias || []).filter(m => m.kind === "image").map(m => m.url);
    const all = imgs.length ? imgs : (d.cover_url ? [d.cover_url] : []);
    RP_MEDIA = all.map((u, i) => ({ url: u, idx: i }));
    RP_MEDIA_LEN = RP_MEDIA.length;
    rpDrawThumbs();
  } catch (e) { /* Preview failure does not affect reposting */ }
}
function rpDrawThumbs() {
  const box = $("rp-thumbs"); if (!box) return;
  if (!RP_MEDIA.length) { box.style.display = "none"; box.innerHTML = ""; return; }
  const n = RP_MEDIA.length;
  box.innerHTML = RP_MEDIA.map((m, pos) => `
    <div class="rp-th" draggable="true" data-pos="${pos}"
         ondragstart="rpDragStart(${pos},event)" ondragover="rpDragOver(${pos},event)"
         ondragleave="rpDragLeave(event)" ondrop="rpDrop(${pos},event)" ondragend="rpDragEnd()">
      <img src="${esc(safeMediaUrl(m.url))}" referrerpolicy="no-referrer" draggable="false" alt="" title="Click to view full image" onclick="openPreview(${REPOST_ID},${m.idx})">
      <span class="rp-th-badge${pos === 0 ? " cover" : ""}">${pos === 0 ? "Cover" : pos + 1}</span>
      <button type="button" class="rp-th-x" title="Remove this image" aria-label="Remove this image" onclick="rpImgRemove(${pos})">${ic("i-x")}</button>
      <div class="rp-th-mv">
        <button type="button" onclick="rpImgMove(${pos},-1)" ${pos === 0 ? "disabled" : ""} title="Move up (first position = cover)" aria-label="Move up">${ic("i-prev")}</button>
        <button type="button" onclick="rpImgMove(${pos},1)" ${pos === n - 1 ? "disabled" : ""} title="Move later" aria-label="Move later">${ic("i-next")}</button>
      </div>
    </div>`).join("") + `<span class="rp-th-more">Total ${n} images · drag to sort · first image as cover</span>`;
  box.style.display = "flex";
}
let RP_DRAG = -1;
function rpDragStart(pos, ev) {
  RP_DRAG = pos;
  try { ev.dataTransfer.effectAllowed = "move"; ev.dataTransfer.setData("text/plain", String(pos)); } catch (e) {}
}
function rpDragOver(pos, ev) {
  ev.preventDefault();
  try { ev.dataTransfer.dropEffect = "move"; } catch (e) {}
  if (RP_DRAG !== -1 && pos !== RP_DRAG && ev.currentTarget) ev.currentTarget.classList.add("dragover");
}
function rpDragLeave(ev) { if (ev.currentTarget) ev.currentTarget.classList.remove("dragover"); }
function rpDrop(pos, ev) {
  ev.preventDefault();
  const from = RP_DRAG; RP_DRAG = -1;
  if (from < 0 || from >= RP_MEDIA.length || from === pos) { rpDrawThumbs(); return; }
  const [item] = RP_MEDIA.splice(from, 1);
  RP_MEDIA.splice(pos, 0, item);   // Drop at target position (others shift down)
  rpDrawThumbs();
}
function rpDragEnd() {
  RP_DRAG = -1;
  document.querySelectorAll("#rp-thumbs .rp-th.dragover").forEach(e => e.classList.remove("dragover"));
}
function rpImgRemove(pos) {
  if (RP_MEDIA.length <= 1) { toast("Keep at least one image", "err"); return; }
  RP_MEDIA.splice(pos, 1); rpDrawThumbs();
}
function rpImgMove(pos, dir) {
  const j = pos + dir;
  if (j < 0 || j >= RP_MEDIA.length) return;
  [RP_MEDIA[pos], RP_MEDIA[j]] = [RP_MEDIA[j], RP_MEDIA[pos]];
  rpDrawThumbs();
}
// Only send back media_order if images were edited (deleted/reordered); if untouched, pass null to keep the original order
function rpMediaOrder() {
  if (RP_IS_VIDEO || !RP_MEDIA.length) return null;
  const order = RP_MEDIA.map(m => m.idx);
  const unchanged = order.length === RP_MEDIA_LEN && order.every((v, i) => v === i);
  return unchanged ? null : order;
}
function hideRepost() {
  if ($("rp-submit").disabled || $("rp-save-draft")?.disabled) return;
  rpClearCover();
  $("repost").style.display = "none"; REPOST_ID = null;
  modalClosed($("repost"));
}
async function submitRepost(opts = {}) {
  const saveAsDraft = Boolean(opts && opts.saveAsDraft);
  if (REPOST_ID === null || $("rp-submit").disabled || $("rp-save-draft")?.disabled) return;
  const accId = +$("rp-acc").value;
  if (!accId) { toast("Select a publishing account", "err"); return; }
  const btn = saveAsDraft ? ($("rp-save-draft") || $("rp-submit")) : $("rp-submit");
  const modal = $("repost");
  let success = false;
  $("rp-body").inert = true; modal.setAttribute("aria-busy", "true");
  modal.querySelectorAll(".pv-close,#rp-actions button").forEach(button => { button.disabled = true; });
  $("rp-msg").dataset.tone = "neutral"; $("rp-msg").setAttribute("role", "status");
  $("rp-msg").textContent = rpCoverFile ? "Uploading custom cover…" : "Submitting…";
  $("rp-msg").focus({ preventScroll: true });
  const publishAction = $("rp-action")?.value === "draft" ? "draft" : "publish";
  const body = {
    account_id: accId,
    title: $("rp-title").value.trim(),
    desc: $("rp-desc").value,
    topics: $("rp-topics").value.trim(),
    scheduled_at: $("rp-when").value,
    visibility: $("rp-visibility") ? $("rp-visibility").value : "public",
    allow_save: $("rp-allowsave") ? $("rp-allowsave").value !== "0" : true,
    media_order: rpMediaOrder(),
    cover_path: "",
    publish_action: publishAction,
    save_as_draft: saveAsDraft,
  };
  const pname = REPOST_TARGET === "douyin" ? "Douyin"
    : REPOST_TARGET === "shipinhao" ? "Channels"
    : REPOST_TARGET === "kuaishou" ? "Kuaishou"
    : REPOST_TARGET === "tiktok" ? "TikTok"
    : REPOST_TARGET === "bilibili" ? "Bilibili"
    : REPOST_TARGET === "instagram" ? "Instagram"
    : REPOST_TARGET === "twitter" ? "Twitter"
    : REPOST_TARGET === "facebook" ? "Facebook"
    : REPOST_TARGET === "youtube" ? "YouTube"
    : REPOST_TARGET === "rednote" ? "Overseas Rednote" : "Xiaohongshu";
  try {
    body.scheduled_at = scheduleToApi(body.scheduled_at);
    const r = await withBusy(btn, saveAsDraft ? "Staging" : "Submitting", async () => {
      if (rpCoverFile) {
        body.cover_path = await uploadSingleCoverFile(rpCoverFile);
        $("rp-msg").textContent = "Submitting…";
      }
      return api("/api/contents/" + REPOST_ID + "/repost-" + REPOST_TARGET, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
    });
    if (saveAsDraft) {
      toast(`Saved as ${pname}Local draft (task #${r.task_id})`, "ok");
    } else if (publishAction === "draft") {
      toast(`Added to ${pname}Platform Draft Queue (Task #${r.task_id})`, "ok");
    } else {
      toast((body.scheduled_at ? "Added to scheduled publish queue" : `Added to ${pname}Publishing queue`) + "(Task #" + r.task_id + ")", "ok");
    }
    success = true;
  } catch (e) {
    $("rp-msg").textContent = "Submission incomplete: " + e.message;
    $("rp-msg").dataset.tone = "error"; $("rp-msg").setAttribute("role", "alert");
    $("rp-msg").focus({ preventScroll: true });
  } finally {
    $("rp-body").inert = false; modal.removeAttribute("aria-busy");
    modal.querySelectorAll(".pv-close,#rp-actions button").forEach(button => { button.disabled = false; });
  }
  if (success) { hideRepost(); if (typeof refreshPublish === "function") refreshPublish(); }
}

// 16-autocomment-queue-boot.js — Auto-comment rules, dry-run preview, review & rewrite, unified task queue, polling main loop, and CreatorHubBridge.
// ─── Auto-comment ───
let AC_RULES = [];
let AC_TASKS = [];
let AC_TASK_STATS = null;
let AC_POLICY_META = null;
let AC_REVIEW_USER_CHOICE = null;
let AC_REVIEW_PLATFORM = "";
const AC_SELECTED_TASKS = new Set();

const AC_MODE_T = { auto_reply: "Auto-reply", auto_comment: "Auto-comment" };
const AC_KIND_T = { self: "Your recent works", work: "Specified posts", creator: "Specify blogger", keyword: "Keywords" };
const AC_COMPOSE_T = {
  template_only: "Local template",
  ai_with_fallback: "AI first",
  ai_only_draft: "AI only (draft fallback)",
  ai_only_skip: "AI only (skip on failure)",
};
const AC_SCOPE_T = { all: "All comments", top_only: "Level-1 comments only", reply_only: "Level-2 replies only" };
const AC_SRC_META = {
  ai: ["AI Generate", "ai"],
  template: ["Local template", ""],
  ai_fallback: ["Fall back to template if AI fails", "fallback"],
  ai_empty_draft: ["AI failed, pending manual fill", "empty"],
  manual: ["Manual editing", ""],
};
const AC_TASK_ST = { draft: "Draft pending review", pending: "Queued", doing: "Sending", uncertain: "Result pending confirmation", done: "Sent", failed: "Failed", canceled: "Canceled" };
const AC_TASK_PILL = { draft: "downloading", pending: "pending", doing: "downloading", uncertain: "downloading", done: "done", failed: "failed", canceled: "invalid" };
const AC_KEYWORD_PLATFORMS = ["xhs", "bilibili", "instagram", "twitter", "facebook", "youtube"];

function acKindOptionsFor(platform, mode) {
  if (mode === "auto_comment") {
    let html = '<option value="creator">Specify blogger</option>';
    if (AC_KEYWORD_PLATFORMS.includes(platform)) html += '<option value="keyword">Search keywords</option>';
    return html;
  }
  return '<option value="self">Your recent works</option><option value="work">Specified posts</option>';
}
function acTargetMeta(platform, mode, kind) {
  const xhs = platform === "xhs", bili = platform === "bilibili", ig = platform === "instagram", tw = platform === "twitter", fb = platform === "facebook", yt = platform === "youtube";
  if (mode === "auto_reply") {
    if (kind === "self") return { show: false, label: "Target", ph: "" };
    return {
      show: true,
      label: xhs ? "Note link / ID" : tw ? "Tweet link / status_id" : fb ? "Post / Reel / Watch link" : yt ? "YouTube video / Shorts link" : "Post Link / id",
      ph: xhs ? "explore link / xhslink / note_id" : bili ? "Video link / BV or av number / opus link" : ig ? "instagram.com/p/... or /reel/... link" : tw ? "x.com/.../status/... link or numeric tweet ID" : fb ? "facebook.com post/Reel/Watch link or fb.watch short link" : yt ? "youtube.com/watch?v=..., youtu.be/..., or /shorts/..." : "Post Link / Short Link / Numeric id",
    };
  }
  if (kind === "keyword") {
    return {
      show: true,
      label: "Search keywords",
      ph: tw ? "e.g. AI agent / #buildinpublic" : fb ? "e.g. cross-border e-commerce / marketing tips" : yt ? "e.g. AI tutorial / tech review" : ig ? "e.g. #travel / skincare" : "e.g. camping gear / lipstick try-on",
    };
  }
  return {
    show: true,
    label: xhs ? "Creator profile / ID" : bili ? "Uploader space homepage / mid" : (ig || tw) ? "Creator profile / @username" : fb ? "Profile / Page / Group link" : yt ? "YouTube channel / @handle" : "Creator profile / sec_uid",
    ph: xhs ? "Profile link / xhslink / user_id" : bili ? "space.bilibili.com link / mid" : ig ? "instagram.com/<username> or @username" : tw ? "x.com/<username> or @username" : fb ? "facebook.com/<page>、/groups/<id> or profile.php?id=..." : yt ? "youtube.com/@handle or /channel/UC..." : "Profile link / short link / sec_uid",
  };
}
function acParseKwInput(text) {
  return String(text || "").split(/[,，、;；\r\n]+/).map(s => s.trim()).filter(Boolean);
}
function acNeedsTemplates(composeMode) {
  return composeMode === "template_only" || composeMode === "ai_with_fallback";
}
function acUsesAi(composeMode) {
  return composeMode !== "template_only";
}
function acPresetOptionsHtml(selectedId = "") {
  const presets = AC_POLICY_META?.ai_presets || [];
  const defId = AC_POLICY_META?.ai_default_preset_id || "natural_cn";
  const defName = (presets.find(p => p.id === defId) || {}).name || "Default persona";
  const opts = [`<option value="">Follow global default (${esc(defName)}）</option>`];
  presets.forEach(p => {
    opts.push(`<option value="${esc(p.id)}"${p.id === selectedId ? " selected" : ""}>${esc(p.name)}${p.builtin ? "" : "(Custom)"}</option>`);
  });
  if (selectedId && !presets.some(p => p.id === selectedId)) {
    opts.push(`<option value="${esc(selectedId)}" selected>${esc(selectedId)}</option>`);
  }
  return opts.join("");
}
function acChannelOptionsHtml(selectedId = "") {
  const channels = AC_POLICY_META?.ai_channels?.channels || [];
  const opts = [`<option value="">Follow \"Settings\" → \"AI Copywriting\" default route</option>`];
  channels.forEach(c => {
    opts.push(`<option value="${esc(c.id)}"${c.id === selectedId ? " selected" : ""}>${esc(c.display_name)} · ${esc(c.model || "No model selected")}</option>`);
  });
  if (selectedId && !channels.some(c => c.id === selectedId)) {
    opts.push(`<option value="${esc(selectedId)}" selected>Channel ${esc(selectedId)}</option>`);
  }
  return opts.join("");
}
function populateAcAiSelectors() {
  if ($("ac-ai-preset")) {
    const prev = $("ac-ai-preset").value;
    $("ac-ai-preset").innerHTML = acPresetOptionsHtml(prev);
  }
  if ($("ac-ai-channel")) {
    const prev = $("ac-ai-channel").value;
    $("ac-ai-channel").innerHTML = acChannelOptionsHtml(prev);
  }
  csSyncAll();
}
function openAcEngineReviewSettings(policyOverride = null) {
  const p = policyOverride || AC_POLICY_META?.policy;
  const pf = p?.platform || PLATFORM;
  const focusId = p?.xhs_manual_only
    ? "engine-xhs_comment_write_mode"
    : (pf === "xhs" ? "engine-xhs_comment_review_before_publish" : "");
  if ($("uimodal") && getComputedStyle($("uimodal")).display !== "none" && typeof _uiClose === "function") {
    _uiClose(null);
  }
  if (typeof openEngineSettingsSection === "function") {
    openEngineSettingsSection(focusId);
  }
}
function resetAcReviewDefaultForPlatform(pf = PLATFORM) {
  AC_REVIEW_PLATFORM = pf;
  AC_REVIEW_USER_CHOICE = null;
  const cb = $("ac-review");
  if (cb) {
    cb.disabled = false;
    cb.checked = pf === "xhs";
  }
  syncAcCreatePolicySummary();
}
function onAcReviewToggle() {
  AC_REVIEW_PLATFORM = PLATFORM;
  AC_REVIEW_USER_CHOICE = Boolean($("ac-review")?.checked);
  syncAcCreatePolicySummary();
}
function renderAcPolicyBars() {
  const p = AC_POLICY_META?.policy;
  if (!p || p.platform !== PLATFORM) return;
  const aiTxt = !p.ai_enabled
    ? "AI copywriting master switch is off"
    : p.ai_route?.ready
      ? `AI ready (${p.ai_route.label}）`
      : `AI not ready (${p.ai_route?.reason || "No model configured"}）`;
  const capParts = [];
  if (p.account_daily_cap > 0) capParts.push(`Account daily limit ${p.account_daily_cap} items`);
  if (p.account_hourly_cap > 0) capParts.push(`Per hour ${p.account_hourly_cap} items`);
  if (p.risk_comment_min_gap_seconds > 0 || p.legacy_comment_min_gap_seconds > 0) {
    capParts.push(`Global minimum interval ${Math.max(p.risk_comment_min_gap_seconds, p.legacy_comment_min_gap_seconds)} sec`);
  }
  const limitTxt = capParts.length ? capParts.join(" · ") : "Risk-control comment limit not enabled (only each rule's own parameters apply)";
  const xhsLocked = Boolean(p.xhs_manual_only || p.xhs_review_forced);
  const reviewTxt = p.xhs_manual_only
    ? "Xiaohongshu is currently in \"Save Draft Only\" mode and won't send automatically (changeable in Collection & Run Settings)"
    : p.xhs_review_forced
      ? "Xiaohongshu \"global force review first\" is on; it overrides individual rule settings and sends everything to drafts first (can be turned off in collection & run settings)"
      : "Review status is determined by each rule's own \"pre-publish review\" toggle";

  const rulesBar = $("ac-rules-policy-bar");
  if (rulesBar) {
    rulesBar.dataset.state = ((p.ai_enabled && !p.ai_route?.ready) || xhsLocked) ? "warn" : "ok";
    if ($("ac-rules-policy-title")) $("ac-rules-policy-title").textContent = `${PF_NAME[PLATFORM] || PLATFORM} Active policy · ${aiTxt}`;
    if ($("ac-rules-policy-desc")) $("ac-rules-policy-desc").textContent = `${limitTxt} · ${reviewTxt}`;
  }
  syncAcCreatePolicySummary();
}
function syncAcCreatePolicySummary() {
  const rawPolicy = AC_POLICY_META?.policy;
  const p = (rawPolicy && rawPolicy.platform === PLATFORM) ? rawPolicy : null;
  if (AC_REVIEW_PLATFORM !== PLATFORM) {
    AC_REVIEW_PLATFORM = PLATFORM;
    AC_REVIEW_USER_CHOICE = null;
  }
  const userReviewChoice = AC_REVIEW_USER_CHOICE !== null ? AC_REVIEW_USER_CHOICE : (PLATFORM === "xhs");
  const xhsManualOnly = Boolean(p?.xhs_manual_only);
  const xhsReviewForced = Boolean(p?.xhs_review_forced);
  const reviewLocked = xhsManualOnly || xhsReviewForced;

  const reviewCb = $("ac-review");
  if (reviewCb) {
    reviewCb.disabled = reviewLocked;
    reviewCb.checked = reviewLocked ? true : userReviewChoice;
  }
  if ($("ac-review-row")) $("ac-review-row").classList.toggle("is-locked", reviewLocked);
  if ($("ac-review-title")) {
    $("ac-review-title").textContent = reviewLocked
      ? "Save as draft for manual review before publishing (locked by global settings)"
      : "Save as draft for manual review before publishing";
  }
  if ($("ac-review-unlock-btn")) {
    $("ac-review-unlock-btn").hidden = !reviewLocked;
    $("ac-review-unlock-btn").textContent = xhsManualOnly ? "Go change the send method →" : "Go to settings to turn it off →";
  }
  if ($("ac-review-help")) {
    $("ac-review-help").textContent = xhsManualOnly
      ? "The current Xiaohongshu comment channel is \"Save Draft Only\"; regardless of individual rule settings, all tasks only save drafts and are not sent automatically."
      : xhsReviewForced
        ? "Current \"Settings → \"Collection & Operation\" has enabled Xiaohongshu global forced pre-review, which overrides individual rule settings; turn off the global lock to switch freely."
        : PLATFORM === "xhs"
          ? "Checked by default for new Xiaohongshu rules to reduce risk control; once unchecked, newly generated comments will be queued and sent directly."
          : "Recommended on: after generation, go to \"Tasks & Review\" to check the original text and draft post, then publish with throttling after approval.";
  }

  const banner = $("ac-create-policy-banner");
  if (!banner || !p) return;
  const cm = $("ac-compose-mode")?.value || "template_only";
  const ruleGap = Math.max(1, Number($("ac-gap")?.value) || 90);
  const ruleCap = Math.max(0, Number($("ac-cap")?.value) || 0);
  const effGap = Math.max(ruleGap, p.risk_comment_min_gap_seconds || 0, p.legacy_comment_min_gap_seconds || 0);
  const reviewOn = reviewLocked || userReviewChoice;
  const warnReasons = [];
  if (acUsesAi(cm) && !p.ai_enabled) warnReasons.push("AI generation is selected, but \"Settings → \"AI Copywriting\" master switch is not enabled yet");
  else if (acUsesAi(cm) && !p.ai_route?.ready) warnReasons.push(`AI model not ready (${p.ai_route?.reason || "Please configure first"}）`);

  const accId = Number($("ac-acc")?.value || 0);
  const acc = ACCOUNTS.find(a => a.id === accId);
  if ($("ac-mode")?.value === "auto_comment" && acc && String(acc.account_role || "hybrid").toLowerCase() === "publish") {
    warnReasons.push("The selected account is a \"Primary publishing account (publish)\"; proactive comment rules cannot be created for it");
  }
  if (xhsManualOnly) {
    warnReasons.push("Xiaohongshu comment sending mode is \"Save Draft Only\"; generated tasks won't be sent automatically");
  } else if (xhsReviewForced) {
    warnReasons.push("Xiaohongshu \"global force review first\" is on; it overrides individual rule settings and sends everything to drafts first");
  }
  banner.dataset.state = warnReasons.length ? "warn" : "ok";
  if ($("ac-create-policy-title")) {
    $("ac-create-policy-title").textContent = warnReasons.length
      ? `Configure alerts: ${warnReasons[0]}`
      : `Effective preview: minimum interval ${effGap} sec · ${ruleCap === 0 ? "Rule daily cap: no separate limit" : `Rule daily cap ${ruleCap} items`}${p.account_daily_cap ? `(Total account limit ${p.account_daily_cap} )` : ""} · ${reviewOn ? "Review before posting" : "Queued on generation"}`;
  }
  if ($("ac-create-policy-desc")) {
    $("ac-create-policy-desc").textContent = warnReasons.length > 1
      ? warnReasons.join("；")
      : `AI routing: ${p.ai_enabled ? (p.ai_route?.label || "Not configured") : "Disabled"} · Default scan range: last ${p.global_recent_works} posts / ${p.global_recent_days} days.`;
  }
}
async function refreshAcPolicyMeta() {
  const reqPlatform = PLATFORM;
  try {
    const data = await api("/api/comment-rules/effective-policy?platform=" + encodeURIComponent(reqPlatform));
    if (reqPlatform !== PLATFORM) return;
    AC_POLICY_META = data;
    populateAcAiSelectors();
    renderAcPolicyBars();
  } catch (e) {}
}
function onAcComposeModeChange() {
  const cm = $("ac-compose-mode")?.value || "template_only";
  if ($("ac-ai-opts")) $("ac-ai-opts").hidden = !acUsesAi(cm);
  if ($("ac-tpl-label")) {
    $("ac-tpl-label").textContent = acNeedsTemplates(cm)
      ? (cm === "ai_with_fallback" ? "Local fallback template (required, used automatically when AI fails)" : "Local copy template (one per line, required)")
      : "Local copy template (can be left empty in pure AI mode)";
  }
  syncAcCreatePolicySummary();
  csSyncAll();
}
function previewAcTemplates(textareaId) {
  const raw = ($(textareaId)?.value || "").split("\n").map(s => s.trim()).filter(Boolean);
  if (!raw.length) { toast("Enter at least one template before previewing", "info"); return; }
  const picked = raw[Math.floor(Math.random() * raw.length)];
  const expanded = picked.replace(/\{([^{}|]+(?:\|[^{}|]+)+)\}/g, (_, g) => {
    const parts = g.split("|"); return parts[Math.floor(Math.random() * parts.length)];
  }).replaceAll("{nick}", "Mountain Wind Traveler").replaceAll("{kw}", "Camping").replaceAll("{author}", "Outdoor influencer").replaceAll("{work_title}", "Lightweight panoramic sunroof field test");
  toast("Random render example:" + expanded, "info", 5500);
}
function onAcMode() {
  const k = $("ac-kind"); if (!k) return;
  const prev = k.value;
  k.innerHTML = acKindOptionsFor(PLATFORM, $("ac-mode").value);
  if ([...k.options].some(o => o.value === prev)) k.value = prev;
  onAcKind();
}
function syncAcFilterLinkage() {
  const matchMode = $("ac-match-mode")?.value || "any";
  const kwInput = $("ac-include-kw");
  const kwWrap = $("ac-include-kw-wrap");
  const disabled = matchMode === "all";
  if (kwInput) {
    kwInput.disabled = disabled;
    kwInput.placeholder = disabled
      ? "Currently in \"No Filter\" mode; include keywords have no effect"
      : "e.g. link, where to buy, tutorial, how much (leave blank = no filter)";
  }
  if (kwWrap) kwWrap.style.opacity = disabled ? "0.55" : "";
  const isSingleWork = $("ac-mode")?.value === "auto_reply" && $("ac-kind")?.value === "work";
  if ($("ac-recent-works-wrap")) $("ac-recent-works-wrap").style.display = isSingleWork ? "none" : "";
  if ($("ac-recent-days-wrap")) $("ac-recent-days-wrap").style.display = isSingleWork ? "none" : "";
}
function onAcKind() {
  const mode = $("ac-mode").value, kind = $("ac-kind").value;
  const meta = acTargetMeta(PLATFORM, mode, kind);
  $("ac-target-wrap").style.display = meta.show ? "" : "none";
  $("ac-target-label").textContent = meta.label;
  $("ac-target").placeholder = meta.ph;
  if ($("ac-scope-wrap")) $("ac-scope-wrap").style.display = mode === "auto_reply" ? "" : "none";
  onAcComposeModeChange();
  syncAcFilterLinkage();
  syncAcCreatePolicySummary();
  csSyncAll();
}
function populateAcAccount() {
  const sel = $("ac-acc"); if (!sel) return;
  sel.innerHTML = accOptions(ACCOUNTS, `Please select ${PF_NAME[PLATFORM] || "Current platform"}Account (required)`);
  if (ACCOUNTS.length) sel.value = String(ACCOUNTS[0].id);
  syncAcCreatePolicySummary();
  csSyncAll();
}
async function addCommentRule() {
  const acc = $("ac-acc").value;
  if (!acc) { toast("Select an account", "err"); return; }
  const compose_mode = $("ac-compose-mode")?.value || "template_only";
  const templates = $("ac-templates").value.split("\n").map(s => s.trim()).filter(Boolean);
  if (acNeedsTemplates(compose_mode) && !templates.length) {
    toast("The current copywriting mode requires at least one template (if you only need AI, switch to \"AI Only\")", "err");
    return;
  }
  const inc = acParseKwInput($("ac-include-kw")?.value || "");
  const exc = acParseKwInput($("ac-skip")?.value || "");
  const activePolicy = (AC_POLICY_META?.policy?.platform === PLATFORM) ? AC_POLICY_META.policy : null;
  const reviewLocked = Boolean(activePolicy && (activePolicy.xhs_review_forced || activePolicy.xhs_manual_only));
  const requireReviewVal = reviewLocked
    ? Boolean(AC_REVIEW_USER_CHOICE !== null ? AC_REVIEW_USER_CHOICE : (PLATFORM === "xhs"))
    : Boolean($("ac-review").checked);
  const body = {
    platform: PLATFORM,
    name: ($("ac-name")?.value || "").trim(),
    mode: $("ac-mode").value,
    account_id: +acc,
    target_kind: $("ac-kind").value,
    target: $("ac-target").value.trim(),
    templates,
    compose_mode,
    use_ai: acUsesAi(compose_mode),
    ai_channel_id: $("ac-ai-channel")?.value || "",
    ai_model: ($("ac-ai-model")?.value || "").trim(),
    ai_preset_id: $("ac-ai-preset")?.value || "",
    ai_prompt: ($("ac-ai-prompt")?.value || "").trim(),
    ai_max_chars: Math.max(0, Number($("ac-ai-max-chars")?.value) || 0),
    require_review: requireReviewVal,
    match_mode: $("ac-match-mode")?.value || "any",
    include_keywords: inc,
    exclude_keywords: exc,
    reply_filter: inc.join(", "),
    skip_keywords: exc.join(", "),
    comment_scope: $("ac-comment-scope")?.value || "all",
    min_source_length: Math.max(0, Number($("ac-min-len")?.value) || 0),
    max_source_age_hours: Math.max(0, Number($("ac-max-age")?.value) || 0),
    recent_works: Math.max(0, Number($("ac-recent-works")?.value) || 0),
    recent_days: Math.max(0, Number($("ac-recent-days")?.value) || 0),
    daily_cap: Math.max(0, Number($("ac-cap").value) || 0),
    min_gap_seconds: Math.max(1, Number($("ac-gap").value) || 90),
    max_per_run: Math.max(1, Number($("ac-max").value) || 5),
    interval_seconds: Math.max(60, Number($("ac-interval").value) || 1800),
    enabled: false,
  };
  await withBusy(evtBtn(), "Creating…", async () => {
    try {
      await api("/api/comment-rules", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if ($("ac-name")) $("ac-name").value = "";
      $("ac-templates").value = ""; $("ac-target").value = "";
      if ($("ac-ai-prompt")) $("ac-ai-prompt").value = "";
      if ($("ac-include-kw")) $("ac-include-kw").value = "";
      if ($("ac-skip")) $("ac-skip").value = "";
      resetAcReviewDefaultForPlatform(PLATFORM);
      $("ac-msg").textContent = "Rule created (off by default). Click 'Test Run Preview' to check matches and copy before enabling ✓";
      toast("Rule created", "ok"); refreshCommentRules();
      globalThis.CreatorHubWorkbench?.completed?.("autocomment");
    } catch (e) { $("ac-msg").textContent = "Failed: " + e.message; toast("Failed to create:" + e.message, "err"); }
  });
}

// ─── Edit rule: standalone popup (identical to the create dialog, supports all platforms and all new fields)───
let EM_PF = "douyin";
function emOnMode() {
  const k = $("em-kind"); if (!k) return;
  const prev = k.value;
  k.innerHTML = acKindOptionsFor(EM_PF, $("em-mode").value);
  if ([...k.options].some(o => o.value === prev)) k.value = prev;
  emOnKind();
}
function emSyncFilterLinkage() {
  const disabled = ($("em-match-mode")?.value || "any") === "all";
  const kwInput = $("em-include-kw");
  const kwWrap = $("em-include-kw-wrap");
  if (kwInput) {
    kwInput.disabled = disabled;
    kwInput.placeholder = disabled ? "Currently in \"No Filter\" mode; include keywords have no effect" : "Separate with commas/Chinese commas/line breaks; leave empty for no limit";
  }
  if (kwWrap) kwWrap.style.opacity = disabled ? "0.55" : "";
  const isSingleWork = $("em-mode")?.value === "auto_reply" && $("em-kind")?.value === "work";
  if ($("em-recent-works-wrap")) $("em-recent-works-wrap").style.display = isSingleWork ? "none" : "";
  if ($("em-recent-days-wrap")) $("em-recent-days-wrap").style.display = isSingleWork ? "none" : "";
}
function emOnKind() {
  const mode = $("em-mode").value, kind = $("em-kind").value;
  const meta = acTargetMeta(EM_PF, mode, kind);
  $("em-target-wrap").style.display = meta.show ? "" : "none";
  $("em-target-label").textContent = meta.label;
  $("em-target").placeholder = meta.ph;
  if ($("em-scope-wrap")) $("em-scope-wrap").style.display = mode === "auto_reply" ? "" : "none";
  emSyncFilterLinkage();
  csSyncAll();
}
function emOnComposeMode() {
  const cm = $("em-compose-mode")?.value || "template_only";
  if ($("em-ai-opts")) $("em-ai-opts").hidden = !acUsesAi(cm);
  if ($("em-tpl-label")) {
    $("em-tpl-label").textContent = acNeedsTemplates(cm)
      ? (cm === "ai_with_fallback" ? "Local fallback template (required)" : "Local copy template (required)")
      : "Local copy template (can be left empty in pure AI mode)";
  }
  csSyncAll();
}
function editRule(id) {
  const r = AC_RULES.find(x => x.id === id); if (!r) return;
  EM_PF = r.platform;
  const accOpts = accOptions(ACCOUNTS.filter(a => a.platform === EM_PF), `Please select ${PF_NAME[EM_PF] || "Corresponding platform"}Account`);
  const activePolicy = (AC_POLICY_META?.policy?.platform === EM_PF) ? AC_POLICY_META.policy : null;
  const emManualOnly = EM_PF === "xhs" && Boolean(activePolicy?.xhs_manual_only);
  const emReviewForced = EM_PF === "xhs" && Boolean(activePolicy?.xhs_review_forced);
  const emReviewLocked = emManualOnly || emReviewForced;
  new Promise(res => {
    _uiResolve = res; _uiCancelVal = null;
    _uiGetVal = () => {
      const compose_mode = $("em-compose-mode").value || "template_only";
      const inc = acParseKwInput($("em-include-kw").value);
      const exc = acParseKwInput($("em-skip").value);
      return {
        name: $("em-name").value.trim(),
        mode: $("em-mode").value,
        target_kind: $("em-kind").value,
        target: $("em-target").value.trim(),
        account_id: +$("em-acc").value || null,
        templates: $("em-templates").value.split("\n").map(s => s.trim()).filter(Boolean),
        compose_mode,
        use_ai: acUsesAi(compose_mode),
        ai_channel_id: $("em-ai-channel").value || "",
        ai_model: $("em-ai-model").value.trim(),
        ai_preset_id: $("em-ai-preset").value || "",
        ai_prompt: $("em-ai-prompt").value.trim(),
        ai_max_chars: Math.max(0, Number($("em-ai-max-chars").value) || 0),
        require_review: emReviewLocked ? !!r.require_review : $("em-review").checked,
        match_mode: $("em-match-mode").value || "any",
        include_keywords: inc,
        exclude_keywords: exc,
        reply_filter: inc.join(", "),
        skip_keywords: exc.join(", "),
        comment_scope: $("em-comment-scope").value || "all",
        min_source_length: Math.max(0, Number($("em-min-len").value) || 0),
        max_source_age_hours: Math.max(0, Number($("em-max-age").value) || 0),
        recent_works: Math.max(0, Number($("em-recent-works").value) || 0),
        recent_days: Math.max(0, Number($("em-recent-days").value) || 0),
        daily_cap: Math.max(0, Number($("em-cap").value) || 0),
        min_gap_seconds: Math.max(1, Number($("em-gap").value) || 90),
        max_per_run: Math.max(1, Number($("em-max").value) || 5),
        interval_seconds: Math.max(60, Number($("em-interval").value) || 1800),
      };
    };
    $("ui-body").innerHTML = `
      <fieldset class="ui-form-group"><legend>Rules and targets</legend>
        <div><label class="field" for="em-name">Rule name</label><input id="em-name" maxlength="100" placeholder="Helps identify this rule"></div>
        <div class="form-grid">
          <div><label class="field" for="em-mode">Interaction method</label><select id="em-mode" onchange="emOnMode()"><option value="auto_reply">Reply to comments on your own posts</option><option value="auto_comment">Comment on others' posts</option></select></div>
          <div><label class="field" for="em-kind">Target range</label><select id="em-kind" onchange="emOnKind()"></select></div>
        </div>
        <div><label class="field" for="em-acc">Use account</label><select id="em-acc">${accOpts}</select></div>
        <div id="em-target-wrap"><label class="field" id="em-target-label" for="em-target">Target</label><input id="em-target"></div>
      </fieldset>
      <fieldset class="ui-form-group"><legend>Copy & AI</legend>
        <div><label class="field" for="em-compose-mode">Generation method</label><select id="em-compose-mode" onchange="emOnComposeMode()">
          <option value="template_only">Use local template library only</option>
          <option value="ai_with_fallback">AI generation first, falls back to template on failure</option>
          <option value="ai_only_draft">AI only; failures saved as empty drafts for manual handling</option>
          <option value="ai_only_skip">AI only; skip on failure</option>
        </select></div>
        <div id="em-ai-opts" class="stack" style="gap:10px" hidden>
          <div class="form-grid">
            <div><label class="field" for="em-ai-preset">Copy persona presets</label><select id="em-ai-preset">${acPresetOptionsHtml(r.ai_preset_id || "")}</select></div>
            <div><label class="field" for="em-ai-max-chars">Reply character limit (0=follow preset)</label><input type="number" id="em-ai-max-chars" min="0" max="300"></div>
            <div><label class="field" for="em-ai-channel">Specify model channel</label><select id="em-ai-channel">${acChannelOptionsHtml(r.ai_channel_id || "")}</select></div>
            <div><label class="field" for="em-ai-model">Specify model ID (optional)</label><input id="em-ai-model" maxlength="160" placeholder="Leave blank to follow the default"></div>
          </div>
          <div><label class="field" for="em-ai-prompt">Rule-specific AI prompt</label><textarea id="em-ai-prompt" rows="2" maxlength="2000" placeholder="Optional additional instructions"></textarea></div>
        </div>
        <div>
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:4px"><label class="field" id="em-tpl-label" for="em-templates" style="margin:0">Caption template</label><button type="button" class="ghost sm" onclick="previewAcTemplates('em-templates')">Random preview</button></div>
          <textarea id="em-templates" rows="4" aria-describedby="em-templates-hint"></textarea>
          <p class="field-help" id="em-templates-hint">One per line, supports {nick}、{kw}、{author}、{work_title} and random phrases {Good|Nice|Great}。</p>
        </div>
      </fieldset>
      <fieldset class="ui-form-group"><legend>Filters & discovery scope</legend>
        <div class="form-grid">
          <div><label class="field" for="em-match-mode">Contain-word match mode</label><select id="em-match-mode" onchange="emSyncFilterLinkage()">
            <option value="any">Matches any include keyword</option><option value="all_terms">Matches all words</option><option value="regex">Regex match</option><option value="all">No filter</option>
          </select></div>
          <div id="em-scope-wrap"><label class="field" for="em-comment-scope">Comment level</label><select id="em-comment-scope">
            <option value="all">All comments</option><option value="top_only">Level-1 top-level comments only</option><option value="reply_only">Level-2 sub-comments only</option>
          </select></div>
          <div id="em-include-kw-wrap"><label class="field" for="em-include-kw">Contains keywords</label><input id="em-include-kw" placeholder="Separate with commas/Chinese commas/line breaks; leave empty for no limit"></div>
          <div><label class="field" for="em-skip">Exclude / skip keywords</label><input id="em-skip" placeholder="Skip if any match"></div>
          <div><label class="field" for="em-min-len">Min word count (0=unlimited)</label><input type="number" id="em-min-len" min="0" max="500"></div>
          <div><label class="field" for="em-max-age">Within last N hours (0 = by day)</label><input type="number" id="em-max-age" min="0" max="8760"></div>
          <div id="em-recent-works-wrap"><label class="field" for="em-recent-works">Number of recent posts to scan (0 = global)</label><input type="number" id="em-recent-works" min="0" max="50"></div>
          <div id="em-recent-days-wrap"><label class="field" for="em-recent-days">Number of recent days to scan (0 = global)</label><input type="number" id="em-recent-days" min="0" max="365"></div>
        </div>
      </fieldset>
      <fieldset class="ui-form-group"><legend>Review and execution frequency</legend>
        <label class="ui-toggle${emReviewLocked ? " is-locked" : ""}">
          <span>
            <b>Pre-publish review${emReviewLocked ? "(Locked by global settings)" : ""}</b>
            <small>${emManualOnly
              ? `The current Xiaohongshu comment channel is "Save Draft Only"; all tasks only save drafts; this rule was originally set to "${r.require_review ? "Enable" : "Close"}」。`
              : emReviewForced
                ? `Current "Settings → "Collection & Operation" has enabled Xiaohongshu global forced pre-review, which will override this toggle; this rule was originally set to "${r.require_review ? "Enable" : "Close"}」。`
                : "Generate a draft first; send only after you review the original and approve"}</small>
          </span>
          <input type="checkbox" role="switch" id="em-review"${emReviewLocked ? " disabled" : ""}>
        </label>
        ${emReviewLocked ? `<div class="ac-lock-notice">
          <span>To queue sends directly using this rule's settings, please first go to 'Settings → "Collection & Operation" disabled global restrictions.</span>
          <button type="button" class="ghost sm" onclick="openAcEngineReviewSettings()">${emManualOnly ? "Go change the send method →" : "Go disable global forced pre-review →"}</button>
        </div>` : ""}
        <div class="form-grid">
          <div><label class="field" for="em-cap">Daily limit (0 = follow account risk control)</label><input type="number" id="em-cap" min="0" inputmode="numeric"></div>
          <div><label class="field" for="em-gap">Min interval (sec)</label><input type="number" id="em-gap" min="1" inputmode="numeric"></div>
          <div><label class="field" for="em-max">Per-round limit (items)</label><input type="number" id="em-max" min="1" max="100" inputmode="numeric"></div>
          <div><label class="field" for="em-interval">Check frequency</label><select id="em-interval">${numericSelectOptions(r.interval_seconds || 1800, [[900, "Every 15 minutes"], [1800, "Every 30 minutes"], [3600, "Every hour"], [7200, "Every 2 hours"]], " sec")}</select></div>
        </div>
      </fieldset>`;
    $("em-name").value = r.name || "";
    $("em-mode").value = r.mode; emOnMode();
    $("em-kind").value = r.target_kind; emOnKind();
    if ($("em-acc").querySelector(`option[value="${r.account_id}"]`)) $("em-acc").value = String(r.account_id);
    $("em-target").value = r.mode === "auto_comment"
      ? (r.target_kind === "keyword" ? r.keyword : r.sec_uid)
      : (r.target_kind === "work" ? r.aweme_id : "");
    $("em-compose-mode").value = r.compose_mode || (r.use_ai ? "ai_with_fallback" : "template_only");
    $("em-ai-model").value = r.ai_model || "";
    $("em-ai-prompt").value = r.ai_prompt || "";
    $("em-ai-max-chars").value = String(r.ai_max_chars || 0);
    $("em-templates").value = (r.templates || []).join("\n");
    emOnComposeMode();
    $("em-match-mode").value = r.match_mode || "any";
    $("em-comment-scope").value = r.comment_scope || "all";
    $("em-include-kw").value = (r.include_keywords && r.include_keywords.length ? r.include_keywords.join(", ") : r.reply_filter) || "";
    $("em-skip").value = (r.exclude_keywords && r.exclude_keywords.length ? r.exclude_keywords.join(", ") : r.skip_keywords) || "";
    $("em-min-len").value = String(r.min_source_length || 0);
    $("em-max-age").value = String(r.max_source_age_hours || 0);
    $("em-recent-works").value = String(r.recent_works || 0);
    $("em-recent-days").value = String(r.recent_days || 0);
    emSyncFilterLinkage();
    $("em-review").checked = emReviewLocked ? true : !!r.require_review;
    $("em-cap").value = r.daily_cap; $("em-gap").value = r.min_gap_seconds;
    $("em-max").value = r.max_per_run;
    if ([...$("em-interval").options].some(o => o.value === String(r.interval_seconds))) $("em-interval").value = String(r.interval_seconds);
    _uiOpen("Edit rule #" + id, "Adjust interaction targets, AI strategy, filters, and execution frequency.", {
      okText: "Save changes", wide: true, icon: "i-automation",
      submit: val => {
        if (acNeedsTemplates(val.compose_mode) && !val.templates.length) uiEditorError("The current copywriting mode requires at least one template", "em-templates");
        if (!val.account_id) uiEditorError("Select an account matching the rule's platform", "em-acc");
        return api("/api/comment-rules/" + id, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(val) });
      },
    });
    ["em-mode", "em-kind", "em-acc", "em-compose-mode", "em-ai-preset", "em-ai-channel", "em-match-mode", "em-comment-scope", "em-interval"].forEach(idd => { const el = $(idd); if (el) enhanceSelect(el); });
  }).then(async val => {
    if (!val) return;
    toast("Rule updated", "ok"); refreshCommentRules();
  });
}
async function duplicateRule(id) {
  const r = AC_RULES.find(x => x.id === id); if (!r) return;
  const pfAccs = ACCOUNTS.filter(a => a.platform === r.platform);
  const targetAcc = await uiSelect({
    title: `Copy rule 「${r.name}」`,
    hint: "Select the account to bind the new rule to (you can quickly copy it to other accounts on the same platform; new rules are disabled by default).",
    value: String(r.account_id || (pfAccs[0]?.id || "")),
    options: pfAccs.map(a => ({ value: String(a.id), label: `${a.nickname || `Account #${a.id}`}${a.id === r.account_id ? "(Current account)" : ""}` })),
  });
  if (!targetAcc) return;
  try {
    await api(`/api/comment-rules/${id}/duplicate`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ account_id: Number(targetAcc) }),
    });
    toast("Rule duplicated (off by default)✓", "ok");
    refreshCommentRules();
  } catch (e) { toast("Copy failed: " + e.message, "err"); }
}
async function refreshCommentRules() {
  const isCurrent = beginViewRequest("comment-rules");
  if (!$("ac-rule-table")) return;
  const [, rows] = await Promise.all([
    refreshAcPolicyMeta(),
    api("/api/comment-rules?platform=" + PLATFORM),
  ]);
  if (!isCurrent()) return;
  if ($("tb-ac")) $("tb-ac").textContent = rows.length;
  AC_RULES = rows;
  const presets = AC_POLICY_META?.ai_presets || [];
  const policy = (AC_POLICY_META?.policy?.platform === PLATFORM) ? AC_POLICY_META.policy : null;
  const xhsLocked = Boolean(policy && (policy.xhs_manual_only || policy.xhs_review_forced));
  $("ac-rule-table").innerHTML = rows.map(r => {
    const tgt = r.mode === "auto_comment"
      ? (r.target_kind === "keyword" ? "#" + esc(r.keyword) : esc((r.sec_uid || "").slice(0, 14)))
      : (r.target_kind === "work" ? esc(r.aweme_id) : "");
    const acc = (ACCOUNTS.find(a => a.id === r.account_id) || {}).nickname || ("#" + r.account_id);
    const cm = r.compose_mode || (r.use_ai ? "ai_with_fallback" : "template_only");
    const presetName = r.ai_preset_id ? (presets.find(p => p.id === r.ai_preset_id)?.name || r.ai_preset_id) : "";
    const badges = [
      `<span class="pill ${acUsesAi(cm) ? "downloading" : "skipped"} bare" style="font-size:10px">${esc(AC_COMPOSE_T[cm] || cm)}</span>`,
      presetName ? `<span class="pill bare" style="font-size:10px">${esc(presetName)}</span>` : "",
      r.require_review
        ? `<span class="pill pending bare" style="font-size:10px">Draft review</span>`
        : (r.platform === "xhs" && xhsLocked)
          ? `<span class="pill downloading bare" style="font-size:10px" title="Review is unchecked for this rule, but Xiaohongshu global settings are forcing it to drafts.">${policy.xhs_manual_only ? "Globally save drafts only" : "Globally force review before posting"}</span>`
          : "",
      (r.include_keywords?.length) ? `<span class="pill bare" style="font-size:10px">Includes ${r.include_keywords.length} Words</span>` : "",
      (r.comment_scope && r.comment_scope !== "all" && r.mode === "auto_reply") ? `<span class="pill bare" style="font-size:10px">${esc(AC_SCOPE_T[r.comment_scope] || r.comment_scope)}</span>` : "",
    ].filter(Boolean).join("");
    const capTxt = r.daily_cap > 0 ? `${r.daily_cap}/day` : "Unlimited (follows risk control)";
    return `<tr>
      <td><b>${esc(r.name)}</b><div class="ac-rule-meta">${badges}</div></td>
      <td>${AC_MODE_T[r.mode] || r.mode}</td>
      <td class="wrap" style="max-width:180px">${AC_KIND_T[r.target_kind] || r.target_kind}${tgt ? `<div class="mut">${tgt}</div>` : ""}</td>
      <td>${esc(acc)}</td>
      <td class="mut num">${esc(capTxt)} · ${Math.round(r.interval_seconds / 60)}min<div class="mut">Single round≤${r.max_per_run} · ≥${r.min_gap_seconds}s</div></td>
      <td class="mut num">${r.last_run_at ? new Date(r.last_run_at + "Z").toLocaleString() : "—"}${r.last_error ? ` <span class="warn-ic" title="${esc(r.last_error)}">${ic("i-info")}</span>` : ""}${autoRunHint(r.next_auto_run_at)}</td>
      <td><span class="pill ${r.enabled ? "done" : "paused"}">${r.enabled ? "Running" : "Disabled"}</span></td>
      <td class="acttd">
        <button class="ghost sm" onclick="previewRule(${r.id})">Dry-run preview</button>
        <button class="ghost sm" onclick="editRule(${r.id})">Edit</button>
        <button class="ghost sm" onclick="duplicateRule(${r.id})">Copy</button>
        <button class="ghost sm" onclick="toggleRule(${r.id}, ${r.enabled ? "false" : "true"})">${r.enabled ? "Disable" : "Enable"}</button>
        <button class="ghost sm danger" onclick="delRule(${r.id})">${ic("i-trash")}Delete</button>
      </td></tr>`;
  }).join("") || empty(8, "No comment rules yet", "i-msg", "After creating a rule, use “Trial Run” to preview matches and reply text, then enable it once everything looks right.", "autocomment");
}
async function toggleRule(id, en) {
  try { await api("/api/comment-rules/" + id, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ enabled: en }) }); toast(en ? "Enabled" : "Disabled", "ok"); refreshCommentRules(); }
  catch (e) { toast("Operation failed:" + e.message, "err"); }
}
async function previewRule(id) {
  const btn = evtBtn();
  const rule = AC_RULES.find(x => x.id === id);
  toast("Running trial preview (won't write to the queue or post comments); may take 10+ seconds…", "info", 8000);
  let res = null;
  await withBusy(btn, "Previewing", async () => {
    try { res = await api(`/api/comment-rules/${id}/preview?limit=8`, { method: "POST" }); }
    catch (e) { toast("Preview failed: " + e.message, "err", 7000); }
  });
  if (!res) return;
  if (!res.ok) { toast("Preview check failed: " + (res.error || "Unknown reason"), "err", 8000); return; }

  const items = res.items || [];
  const ep = res.effective_policy || {};
  const willReview = Boolean(res.review || res.manual_only);
  const forcedByGlobal = Boolean(ep.xhs_manual_only || ep.xhs_review_forced);
  const action = await new Promise(resolve => {
    _uiResolve = resolve; _uiCancelVal = null; _uiGetVal = () => (willReview ? "draft" : "live");
    $("ui-body").innerHTML = `
      <div class="stack" style="gap:10px">
        <div class="ac-policy-strip" data-state="${(res.ai_warning || forcedByGlobal) ? "warn" : "ok"}">
          <div class="ac-policy-copy">
            <b>Found ${res.candidates || 0}  candidates · $ hits this time{items.length}  (preview only, no comments posted)</b>
            <p>${esc(res.note || "All candidates have been filtered by the current filter and dedup criteria.")}${res.ai_warning ? ` ⚠️ ${esc(res.ai_warning)}` : ""}</p>
          </div>
        </div>
        ${forcedByGlobal && !(rule && rule.require_review) ? `<div class="ac-lock-notice">
          <span>${ep.xhs_manual_only ? "The current Xiaohongshu comment channel is \"Save Draft Only\"; even in formal runs, only drafts are saved." : "This rule has review unchecked, but \"Settings → \"Collection & Operation\" has enabled Xiaohongshu global forced pre-review, so items will still go to drafts first."}</span>
          <button type="button" class="ghost sm" id="ac-prev-open-engine">${ep.xhs_manual_only ? "Go change the send method →" : "Go disable global forced pre-review →"}</button>
        </div>` : ""}
        ${items.length ? `<div class="ac-preview-list">${items.map(it => {
          const [srcLabel, srcCls] = AC_SRC_META[it.content_source] || ["Template", ""];
          return `<div class="ac-preview-item">
            <div class="ac-preview-meta">
              <code>${esc((it.aweme_id || "").slice(0, 20))}</code>
              ${it.target_nick ? `<span>@${esc(it.target_nick)}</span>` : ""}
              <span class="ac-src-tag ${srcCls}">${esc(srcLabel)}</span>
              <span class="pill ${it.would_status === "draft" ? "downloading" : "pending"} bare" style="font-size:10px">${it.would_status === "draft" ? "Production runs will be saved as drafts" : "Production runs will be queued directly"}</span>
            </div>
            ${it.work_desc ? `<div class="mut" style="font-size:11px">Post: ${esc(it.work_desc.slice(0, 90))}</div>` : ""}
            <div class="ac-task-origin"><b>Their content:</b>${esc(it.source_text || "(No body text)")}</div>
            <div class="ac-task-reply${it.content ? "" : " empty-reply"}"><b>Draft caption:</b>${esc(it.content || "(Empty draft; needs manual completion)")}</div>
            ${it.ai_error ? `<div class="mut" style="color:var(--warn);font-size:11px">AI tip: ${esc(it.ai_error)}</div>` : ""}
          </div>`;
        }).join("")}</div>` : `<div class="empty"><div class="empty-t">No eligible targets matched this run</div><div class="empty-sub">${esc(res.note || "Check keyword filters or the recent posts range")}</div></div>`}
        ${items.length && !willReview ? `<div style="display:flex;justify-content:flex-end;gap:8px;padding-top:4px">
          <button type="button" class="ghost sm" id="ac-prev-run-draft">Saved as draft pending review this time</button>
        </div>` : ""}
      </div>`;
    if ($("ac-prev-run-draft")) {
      $("ac-prev-run-draft").onclick = () => { _uiClose("draft"); };
    }
    if ($("ac-prev-open-engine")) {
      $("ac-prev-open-engine").onclick = () => { openAcEngineReviewSettings(ep); };
    }
    _uiOpen(`Dry-run preview · ${rule ? rule.name : "#" + id}`, "Fetches and generates samples only; nothing is written to the queue or sent. Run this round after confirming you're satisfied.", {
      okText: items.length ? (willReview ? (res.manual_only ? "Generate manual posting draft" : "Generate draft for review") : "Run one official round by the rules") : "Close",
      wide: true,
      icon: "i-sparkles",
    });
  });
  if (!action || !items.length) return;
  await runRule(id, action === "draft");
}
async function runRule(id, asDraft = false) {
  toast(asDraft ? "Generating draft for review…" : "Executing rules for real…", "info", 8000);
  try {
    const r = await api(`/api/comment-rules/${id}/run-now${asDraft ? "?as_draft=true" : ""}`, { method: "POST" });
    if (!r.ok) toast("Not generated:" + (r.error || ""), "err", 7000);
    else if (r.created > 0) toast(`Generated ${r.created} items${r.manual_only ? "Manual draft publishing" : r.review ? "Drafts pending review" : "Pending tasks"}(Found ${r.candidates}  targets)`, "ok", 6000);
    else toast(`Found ${r.candidates}  targets, generated 0 items` + (r.note ? `：${r.note}` : ""), "info", 9000);
  } catch (e) { toast("Execution failed:" + e.message, "err"); }
  refreshCommentRules(); refreshCommentTasks();
}
async function delRule(id) {
  if (!await uiConfirm({ title: "Delete rule", message: "Delete this rule and its unsent tasks?", okText: "Delete", danger: true })) return;
  try { await api("/api/comment-rules/" + id, { method: "DELETE" }); toast("Deleted", "ok"); refreshCommentRules(); refreshCommentTasks(); }
  catch (e) { toast("Failed to delete:" + e.message, "err"); }
}
function acIsRemovableTask(t) {
  return Boolean(t && !["doing", "uncertain"].includes(t.status));
}
function acFilteredTasks() {
  const query = (($("ac-task-search") && $("ac-task-search").value) || "").trim().toLocaleLowerCase();
  if (!query) return AC_TASKS;
  return AC_TASKS.filter(t => {
    const accName = (ACCOUNTS.find(a => a.id === t.account_id) || {}).nickname || "";
    return [t.content, t.target_text, t.work_desc, t.aweme_id, t.target_nick, accName].filter(Boolean).join(" ").toLocaleLowerCase().includes(query);
  });
}
function syncAcTaskSelectionBar() {
  const validIds = new Set(AC_TASKS.filter(acIsRemovableTask).map(t => t.id));
  for (const id of [...AC_SELECTED_TASKS]) { if (!validIds.has(id)) AC_SELECTED_TASKS.delete(id); }
  const bar = $("ac-sel-bar"), info = $("ac-sel-info");
  if (bar) bar.hidden = AC_SELECTED_TASKS.size === 0;
  const selectedRows = AC_TASKS.filter(t => AC_SELECTED_TASKS.has(t.id));
  const draftReadyCnt = selectedRows.filter(t => t.status === "draft" && (t.content || "").trim()).length;
  const draftCnt = selectedRows.filter(t => t.status === "draft").length;
  const cancelableCnt = selectedRows.filter(t => ["draft", "pending", "failed"].includes(t.status)).length;
  const finishedCnt = selectedRows.filter(t => ["done", "canceled"].includes(t.status)).length;
  if (info) {
    const parts = [];
    if (draftCnt) parts.push(`Draft ${draftCnt}`);
    if (finishedCnt) parts.push(`Ended ${finishedCnt}`);
    const otherCnt = selectedRows.length - draftCnt - finishedCnt;
    if (otherCnt > 0) parts.push(`Other ${otherCnt}`);
    info.textContent = `Selected ${selectedRows.length} tasks${parts.length ? `（${parts.join(" · ")}）` : ""}`;
  }
  const approveBtn = $("ac-sel-approve-btn");
  if (approveBtn) approveBtn.hidden = draftReadyCnt === 0;
  const cancelBtn = $("ac-sel-cancel-btn");
  if (cancelBtn) cancelBtn.hidden = cancelableCnt === 0;
  const delBtn = $("ac-sel-delete-btn");
  if (delBtn) delBtn.innerHTML = `${ic("i-trash")}Batch delete${selectedRows.length ? `（${selectedRows.length}）` : ""}`;

  const allChk = $("ac-task-check-all");
  if (allChk) {
    const selectable = acFilteredTasks().filter(acIsRemovableTask);
    const chosen = selectable.filter(t => AC_SELECTED_TASKS.has(t.id)).length;
    allChk.disabled = selectable.length === 0;
    allChk.checked = selectable.length > 0 && chosen === selectable.length;
    allChk.indeterminate = chosen > 0 && chosen < selectable.length;
  }
}
function onAcTaskSelect(id, checked) {
  if (checked) AC_SELECTED_TASKS.add(Number(id));
  else AC_SELECTED_TASKS.delete(Number(id));
  const row = document.querySelector(`#ac-task-table tr[data-ac-id="${Number(id)}"]`);
  if (row) row.classList.toggle("is-selected", checked);
  syncAcTaskSelectionBar();
}
function toggleSelectAllAcTasks(checked) {
  acFilteredTasks().filter(acIsRemovableTask).forEach(t => {
    if (checked) AC_SELECTED_TASKS.add(t.id); else AC_SELECTED_TASKS.delete(t.id);
  });
  renderCommentTaskRows();
}
function clearAcTaskSelection() {
  AC_SELECTED_TASKS.clear();
  renderCommentTaskRows();
}
async function refreshCommentTasks() {
  const isCurrent = beginViewRequest("comment-tasks");
  if (!$("ac-task-table")) return;
  const st = $("ac-task-filter") ? $("ac-task-filter").value : "";
  const [rows, stats] = await Promise.all([
    api("/api/comment-tasks?platform=" + encodeURIComponent(PLATFORM) + (st ? "&status=" + encodeURIComponent(st) : "")),
    api("/api/comment-tasks/stats?platform=" + encodeURIComponent(PLATFORM)).catch(() => null),
  ]);
  if (!isCurrent()) return;
  AC_TASKS = rows;
  AC_TASK_STATS = stats;
  const clearBtn = $("ac-clear-btn");
  if (clearBtn) {
    const removable = stats ? Number(stats.removable || 0) : rows.filter(acIsRemovableTask).length;
    clearBtn.disabled = removable === 0;
  }
  const drafts = rows.filter(t => t.status === "draft");
  const readyDrafts = drafts.filter(t => (t.content || "").trim());
  const emptyDrafts = drafts.length - readyDrafts.length;
  if ($("ac-draft-bar")) {
    $("ac-draft-bar").style.display = drafts.length ? "flex" : "none";
    if (drafts.length) {
      $("ac-draft-count").textContent = `Has ${drafts.length} drafts pending review (sendable ${readyDrafts.length} items${emptyDrafts ? ` · ${emptyDrafts} items with failed AI empty drafts pending edit/rewrite` : ""}）`;
    }
  }
  renderCommentTaskRows();
}
function renderCommentTaskRows() {
  if (!$("ac-task-table")) return;
  const query = (($("ac-task-search") && $("ac-task-search").value) || "").trim();
  const statusFilter = $("ac-task-filter") ? $("ac-task-filter").value : "";
  const filtered = acFilteredTasks();
  if ($("ac-task-count")) {
    const dbTotal = AC_TASK_STATS
      ? (statusFilter ? Number(AC_TASK_STATS.counts?.[statusFilter] || 0) : Number(AC_TASK_STATS.total || 0))
      : AC_TASKS.length;
    if (!AC_TASKS.length && !dbTotal) {
      $("ac-task-count").textContent = "";
    } else if (query) {
      $("ac-task-count").textContent = `Match ${filtered.length} / Loaded ${AC_TASKS.length}${dbTotal > AC_TASKS.length ? `(Total ${fmtNum(dbTotal)}）` : ""}`;
    } else if (dbTotal > AC_TASKS.length) {
      $("ac-task-count").textContent = `Show latest ${AC_TASKS.length} / Total ${fmtNum(dbTotal)} items`;
    } else {
      $("ac-task-count").textContent = `Total ${fmtNum(filtered.length)} items`;
    }
  }
  $("ac-task-table").innerHTML = filtered.map(t => {
    const isDraft = t.status === "draft", canSend = t.status === "pending" || t.status === "failed";
    const editable = isDraft || canSend;
    const selectable = acIsRemovableTask(t);
    const checked = AC_SELECTED_TASKS.has(t.id);
    const accName = (ACCOUNTS.find(a => a.id === t.account_id) || {}).nickname || (t.account_id ? `Account #${t.account_id}` : "");
    const [srcLabel, srcCls] = AC_SRC_META[t.content_source] || (t.content_source ? [t.content_source, ""] : ["", ""]);
    const hasContent = Boolean((t.content || "").trim());
    return `<tr data-ac-id="${t.id}"${checked ? ' class="is-selected"' : ""}>
    <td class="task-check-cell"><input type="checkbox" ${selectable ? "" : "disabled"} ${checked ? "checked" : ""} onchange="onAcTaskSelect(${t.id}, this.checked)" aria-label="Select task #${t.id}"></td>
    <td class="wrap"><div class="ac-task-pair">
      ${(t.target_text || t.work_desc) ? `<div class="ac-task-origin">${t.target_text ? `<b>${t.target_comment_id ? "Their comment:" : "Target post:"}</b>${esc(t.target_text)}` : ""}${t.work_desc && t.work_desc !== t.target_text ? `<div style="margin-top:2px;opacity:.85">Post: ${esc(t.work_desc.slice(0, 70))}</div>` : ""}</div>` : ""}
      <div class="ac-task-reply${hasContent ? "" : " empty-reply"}">${hasContent ? esc(t.content) : "(Caption is empty; click \"AI Rewrite\" or \"Edit\" to fill it in)"}</div>
      <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
        ${srcLabel ? `<span class="ac-src-tag ${srcCls}"${t.ai_error ? ` title="${esc(t.ai_error)}"` : ""}>${esc(srcLabel)}</span>` : ""}
        ${t.ai_error ? `<span class="mut" style="font-size:11px;color:var(--warn)" title="${esc(t.ai_error)}">${esc(t.ai_error.slice(0, 48))}</span>` : ""}
      </div>
    </div></td>
    <td><code title="${esc(t.aweme_id || "")}">${esc((t.aweme_id || "—").slice(0, 18))}</code>${accName ? `<div class="mut">${esc(accName)}</div>` : ""}</td>
    <td>${t.target_comment_id ? "Reply " + esc(t.target_nick || "") : "Top-level comment"}</td>
    <td class="mut num">${t.scheduled_at ? new Date(t.scheduled_at + "Z").toLocaleString() : "ASAP"}${t.next_allowed_at ? `<div class="mut" title="Reservation stays unchanged while waiting for the risk-control interval to end">Risk control earliest at ${esc(riskTime(t.next_allowed_at))}</div>` : ""}</td>
    <td class="mut">${t.method === "browser" ? "Browser page" : t.method === "api" ? "API compatibility mode" : t.method === "manual" ? "Manual draft" : "—"}</td>
    <td><span class="pill ${AC_TASK_PILL[t.status] || "pending"}">${AC_TASK_ST[t.status] || t.status}</span>${t.error ? ` <span class="warn-ic" title="${esc(t.error)}">${ic("i-info")}</span>` : ""}</td>
    <td class="acttd">
      ${isDraft && hasContent ? `<button class="sm" onclick="approveTask(${t.id})">Via</button>` : ""}
      ${editable ? `<button class="ghost sm" onclick="regenerateTask(${t.id})">AI Rewrite</button>` : ""}
      ${editable ? `<button class="ghost sm" onclick="editTaskContent(${t.id})">Edit</button>` : ""}
      ${canSend && hasContent ? `<button class="ghost sm" onclick="runTask(${t.id})">Post now</button>` : ""}
      ${editable ? `<button class="ghost sm" onclick="cancelTask(${t.id})">${isDraft ? "Deprecated" : "Cancel"}</button>` : ""}
      ${t.status === "uncertain" ? `<button class="ghost sm" onclick="resolveTaskResult('comments',${t.id})">Verification result</button>` : t.status !== "doing" ? `<button class="ghost sm danger" onclick="delTask(${t.id})">${ic("i-trash")}Delete</button>` : ""}
    </td></tr>`;
  }).join("") || empty(8, query ? "No matching comment tasks" : "No comment tasks", "i-msg", query ? "Adjust search terms or clear filters" : "After enabling rules or clicking \"Trial Run Preview\", comments pending review and pending posting will appear here");
  syncAcTaskSelectionBar();
}
async function regenerateTask(id) {
  const btn = evtBtn();
  await withBusy(btn, "Rewriting", async () => {
    try {
      await api(`/api/comment-tasks/${id}/regenerate`, { method: "POST" });
      toast("Generated new copy with AI ✓", "ok");
      refreshCommentTasks();
    } catch (e) { toast("AI rewrite failed: " + e.message, "err", 7000); }
  });
}
async function approveTask(id) {
  try { await api("/api/comment-tasks/" + id + "/approve", { method: "POST" }); toast("Passed, moved to pending-publish queue", "ok"); refreshCommentTasks(); }
  catch (e) { toast("Operation failed:" + e.message, "err"); }
}
async function approveSelectedDrafts() {
  const platform = PLATFORM;
  const ids = AC_TASKS.filter(t => AC_SELECTED_TASKS.has(t.id) && t.status === "draft" && (t.content || "").trim()).map(t => t.id);
  if (!ids.length) { toast("No non-empty drafts to send among the selected tasks", "info"); return; }
  if (!await uiConfirm({ title: "Bulk approve selected drafts", message: `Via the selected ${ids.length} drafts? Once approved, the engine will send them out gradually according to risk-control limits and minimum intervals.`, okText: "Confirm approval" })) return;
  try {
    const r = await api("/api/comment-tasks/batch-approve", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids, platform }) });
    ids.forEach(id => AC_SELECTED_TASKS.delete(id));
    toast(`Passed ${r.approved} items`, "ok"); refreshCommentTasks();
  } catch (e) { toast("Operation failed:" + e.message, "err"); }
}
async function cancelSelectedTasks() {
  const ids = AC_TASKS.filter(t => AC_SELECTED_TASKS.has(t.id) && ["draft", "pending", "failed"].includes(t.status)).map(t => t.id);
  if (!ids.length) return;
  if (!await uiConfirm({ title: "Bulk deprecate/cancel", message: `Are you sure you want to cancel the selected $?{ids.length} tasks?`, okText: "Confirm cancellation", danger: true })) return;
  try {
    const r = await api("/api/comment-tasks/batch-cancel", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids }) });
    ids.forEach(id => AC_SELECTED_TASKS.delete(id));
    toast(`Canceled ${r.canceled} items`, "ok"); refreshCommentTasks();
  } catch (e) { toast("Operation failed:" + e.message, "err"); }
}
async function approveAllDrafts() {
  const platform = PLATFORM;
  const ids = AC_TASKS.filter(t => t.status === "draft" && (t.content || "").trim()).map(t => t.id);
  if (!ids.length) { toast("No non-empty drafts available to send (edit empty drafts first or rewrite them with AI)", "info"); return; }
  if (!await uiConfirm({ title: "Review drafts in current list", message: `Via $ in the current list{PF_NAME[platform] || platform} 's ${ids.length} publishable drafts? Once approved, the engine will send them out gradually according to per-account daily limits and minimum intervals.`, okText: "Via these drafts" })) return;
  try { const r = await api("/api/comment-tasks/batch-approve", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids, platform }) }); toast(`Passed ${r.approved} items`, "ok"); refreshCommentTasks(); }
  catch (e) { toast("Operation failed:" + e.message, "err"); }
}
async function editTaskContent(id) {
  const t = AC_TASKS.find(x => x.id === id); if (!t) return;
  const originHint = t.target_text ? `Their original text: "${t.target_text.slice(0, 120)}」` : "Saving only updates the copy; no comments will be sent.";
  const v = await uiPrompt({ title: "Edit comment text", hint: originHint, value: t.content || "", multiline: true, rows: 3,
    submit: value => {
      if (!value.trim()) uiEditorError("Copy cannot be empty", "ui-inp");
      return api("/api/comment-tasks/" + id, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ content: value.trim() }) });
    },
  });
  if (v === null) return;
  toast("Copy updated", "ok"); refreshCommentTasks();
}
async function runTask(id) {
  const btn = evtBtn();
  toast("Sending… opening browser to post comment (headed window will pop up)", "info", 8000);
  await withBusy(btn, "Sending", async () => {
    try { const r = await api("/api/comment-tasks/" + id + "/run-now", { method: "POST" }); toast(r.ok ? "Sent ✓" : "Failed:" + (r.error || ""), r.ok ? "ok" : "err", 7000); }
    catch (e) { toast("Send failed:" + e.message, "err"); }
  });
  refreshCommentTasks();
}
async function cancelTask(id) {
  try { await api("/api/comment-tasks/" + id + "/cancel", { method: "POST" }); AC_SELECTED_TASKS.delete(id); toast("Canceled", "ok"); refreshCommentTasks(); }
  catch (e) { toast("Operation failed:" + e.message, "err"); }
}
async function delTask(id) {
  if (!await uiConfirm({ title: "Delete comment task", message: "Are you sure you want to clear this comment task from the list? Sent records will be archived automatically to preserve daily limits and deduplication protection.", okText: "Confirm cleanup", danger: true })) return;
  try {
    await api("/api/comment-tasks/" + id, { method: "DELETE" });
    AC_SELECTED_TASKS.delete(id);
    toast("Cleaned", "ok");
    await refreshCommentTasks();
    refreshTaskQueueBadge();
  } catch (e) { toast("Failed to delete:" + e.message, "err"); }
}
async function batchDeleteSelectedAcTasks() {
  const selected = AC_TASKS.filter(t => AC_SELECTED_TASKS.has(t.id) && acIsRemovableTask(t));
  if (!selected.length) { toast("Select the tasks to delete first", "info"); return; }
  const ids = selected.map(t => t.id);
  const doneCnt = selected.filter(t => t.status === "done").length;
  const pendingCnt = selected.filter(t => t.status === "pending").length;
  const nonDoneCnt = selected.length - doneCnt;
  let apiResult = null;
  const choice = await new Promise(resolve => {
    _uiResolve = resolve; _uiCancelVal = null;
    _uiGetVal = () => ({ keep_dedupe: nonDoneCnt > 0 ? Boolean($("ac-batch-keep-dedupe")?.checked) : true });
    $("ui-body").innerHTML = `
      <div class="stack" style="gap:10px">
        <div class="cleanup-scope-banner">
          <span>About to clear the selected items <b>${selected.length} items</b>Comment task</span>
          <span>${esc(PF_NAME[PLATFORM] || PLATFORM)}</span>
        </div>
        ${pendingCnt > 0 ? `<div class="cleanup-guard-note">${ic("i-info")}<span>Including <b>${pendingCnt} queued tasks</b>, the send schedule will be canceled after cleanup.</span></div>` : ""}
        ${doneCnt > 0 ? `<div class="cleanup-guard-note">${ic("i-info")}<span>Of which <b>${doneCnt} sent records</b>Will be auto-archived and hidden, ensuring daily/hourly risk-control limits and dedup protection are unaffected.</span></div>` : ""}
        ${nonDoneCnt > 0 ? `<label class="cleanup-check-row" for="ac-batch-keep-dedupe">
          <input type="checkbox" id="ac-batch-keep-dedupe" checked>
          <span class="cleanup-check-copy">
            <b>Keep dedup protection (recommended)</b>
            <small>Archiving hides these unsent records so active rules won't re-fetch the same targets in the next scan; unchecking removes them entirely, allowing the rules to regenerate them.</small>
          </span>
        </label>` : ""}
      </div>`;
    _uiOpen(`Batch delete ${selected.length} tasks`, "Tasks that are sending or awaiting result confirmation are automatically skipped by protection.", {
      okText: "Confirm cleanup", danger: true, icon: "i-trash", busyText: "Cleaning up",
      noticeText: "",
      submit: async val => {
        apiResult = await api("/api/comment-tasks/batch-delete", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ids, keep_dedupe: val.keep_dedupe }),
        });
        return true;
      },
    });
  });
  if (!choice || !apiResult) return;
  ids.forEach(id => AC_SELECTED_TASKS.delete(id));
  const deleted = Number(apiResult.deleted || 0);
  const skipped = Number(apiResult.skipped || 0);
  toast(
    `Cleaned ${fmtNum(deleted)} tasks${choice.keep_dedupe ? "(Dedup protection retained)" : ""}${skipped ? `, auto-skip ${fmtNum(skipped)} running/pending-confirmation tasks` : ""}`,
    skipped && !deleted ? "info" : "ok",
    5000,
  );
  await refreshCommentTasks();
  refreshTaskQueueBadge();
}
async function openAcClearModal() {
  const pf = PLATFORM;
  const pfLabel = PF_NAME[pf] || pf;
  let stats = null;
  try {
    stats = await api("/api/comment-tasks/stats?platform=" + encodeURIComponent(pf));
  } catch (e) {
    toast("Failed to load task statistics:" + e.message, "err");
    return;
  }
  if (!stats || !stats.removable) {
    toast(`${pfLabel}No comment tasks available to clean up`, "info");
    return;
  }
  const scopes = [
    {
      value: "canceled_failed",
      title: "Canceled and failed tasks",
      count: Number(stats.canceled_failed || 0),
      desc: "Clean up all backlog records that are deprecated, canceled, or failed to send.",
    },
    {
      value: "finished",
      title: "All finished records (sent + failed + canceled)",
      count: Number(stats.finished || 0),
      desc: "One-click clear of history, keeping only pending-review drafts and queued tasks; sent records are auto-archived to preserve quota.",
    },
    {
      value: "draft",
      title: "All drafts pending review",
      count: Number(stats.draft || 0),
      desc: "Clear backlogged draft tasks pending review; queued tasks and history are unaffected.",
    },
    {
      value: "all",
      title: "All cleanable tasks (drafts + queued + history)",
      count: Number(stats.removable || 0),
      desc: stats.pending
        ? `Contains ${stats.pending} queued tasks; clearing them will cancel their send schedules (sending/pending-confirmation tasks are not affected).`
        : "Clear all non-running task records for the current platform.",
      warn: Number(stats.pending || 0) > 0,
    },
  ];
  const defaultScope = (scopes.find(s => s.count > 0) || scopes[0]).value;
  let apiResult = null;
  const confirmed = await new Promise(resolve => {
    _uiResolve = resolve; _uiCancelVal = null;
    _uiGetVal = () => {
      const checked = $("ui-body").querySelector('input[name="ac-clear-scope"]:checked');
      return {
        scope: checked ? checked.value : defaultScope,
        keep_dedupe: Boolean($("ac-clear-keep-dedupe")?.checked),
      };
    };
    $("ui-body").innerHTML = `
      <div class="stack" style="gap:10px">
        <div class="cleanup-scope-banner">
          <span>Cleanup scope is limited to the current platform:<b>${esc(pfLabel)}</b></span>
          <span>Total cleanable:  <b>${fmtNum(stats.removable)}</b> items</span>
        </div>
        <div class="cleanup-scope-list" role="radiogroup" aria-label="Select cleanup scope">
          ${scopes.map(s => `
            <label class="cleanup-scope-opt${s.count === 0 ? " is-disabled" : ""}">
              <input type="radio" name="ac-clear-scope" value="${esc(s.value)}"${s.value === defaultScope ? " checked" : ""}${s.count === 0 ? " disabled" : ""}>
              <span class="cleanup-scope-copy">
                <span class="cleanup-scope-head"><b>${esc(s.title)}</b><span class="cleanup-scope-count">${fmtNum(s.count)} items</span></span>
                <small${s.warn ? ' class="is-warn"' : ""}>${esc(s.desc)}</small>
              </span>
            </label>`).join("")}
        </div>
        <label class="cleanup-check-row" for="ac-clear-keep-dedupe">
          <input type="checkbox" id="ac-clear-keep-dedupe" checked>
          <span class="cleanup-check-copy">
            <b>Keep dedup and risk-control protection (recommended)</b>
            <small>Sent records are always auto-archived to preserve daily quotas and deduplication. When checked, unsent drafts/canceled/failed tasks are also archived and hidden, preventing active rules from re-scraping the same targets in the next round.</small>
          </span>
        </label>
        ${stats.protected > 0 ? `<div class="cleanup-guard-note">${ic("i-info")}<span>Auto-protected <b>${fmtNum(stats.protected)} items</b>Tasks in "Sending / Awaiting result confirmation" will not be touched by this cleanup.</span></div>` : ""}
      </div>`;
    _uiOpen(`One-click cleanup of "Tasks & Review"`, `Batch clean by status ${pfLabel} 's comment tasks; the list and task queue will update in sync.`, {
      okText: "Confirm cleanup", danger: true, icon: "i-trash", busyText: "Cleaning up",
      noticeText: "",
      submit: async val => {
        apiResult = await api("/api/comment-tasks/clear", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ platform: pf, scope: val.scope, keep_dedupe: val.keep_dedupe }),
        });
        return true;
      },
    });
  });
  if (!confirmed || !apiResult) return;
  AC_SELECTED_TASKS.clear();
  const cleared = Number(apiResult.cleared || 0);
  const prot = Number(apiResult.skipped_protected || 0);
  toast(
    `Cleaned ${fmtNum(cleared)}  comments task ${prot ? `(Auto-kept ${fmtNum(prot)} running/pending-confirmation tasks)` : ""}`,
    "ok",
    5000,
  );
  await refreshCommentTasks();
  refreshTaskQueueBadge();
}
window.addEventListener("creatorhub:ai-config:updated", () => refreshAcPolicyMeta());
window.addEventListener("creatorhub:ai-channels:updated", () => refreshAcPolicyMeta());
window.addEventListener("creatorhub:engine-settings:updated", () => refreshAcPolicyMeta());

// ─── Unified task queue ───
let TASK_QUEUE_PAGE = 1;
let TASK_QUEUE_PAGE_SIZE = 20;
let TASK_QUEUE_PAGES = 1;
let TASK_QUEUE_LOADING = false;
let TASK_QUEUE_REFRESH_PENDING = false;
let TASK_QUEUE_BADGE_LOADING = false;
const TASK_QUEUE_SELECTED = new Set();

const TASK_QUEUE_RAW_STATUS = {
  draft: "Draft pending review", pending: "Waiting to execute", running: "Collecting", publishing: "Publishing",
  doing: "Running", downloading: "Downloading", done: "Completed", failed: "Failed",
  partial: "Partially completed", uncertain: "Result pending confirmation", canceled: "Canceled", skipped: "Skipped",
};
const TASK_QUEUE_STATE_META = {
  pending: ["Waiting to execute", "pending"], running: ["Executing", "queue-running"],
  blocked: ["Risk-control delay", "queue-blocked"], failed: ["Execution failed", "failed"],
  completed: ["Completed", "queue-completed"],
};

function updateTaskQueuePlatformLabel() {
  const wrap = $("queue-platform-wrap");
  if (wrap) wrap.classList.toggle("hidden", !GLOBAL_MODE);
  const select = $("queue-platform");
  if (!select) return;
  if (GLOBAL_MODE) {
    const prev = select.value;
    const opts = ['<option value="all">All platforms</option>']
      .concat(Object.entries(PF_NAME).map(([pf, label]) => `<option value="${esc(pf)}">${esc(label)}</option>`));
    select.innerHTML = opts.join("");
    select.value = (prev === "all" || PF_NAME[prev]) ? prev : "all";
  } else {
    select.innerHTML = `<option value="${esc(PLATFORM)}">Current platform (${esc(PF_NAME[PLATFORM] || PLATFORM)}）</option>`;
    select.value = PLATFORM;
  }
  if (select._csSync) select._csSync();
}

function taskQueuePlatform() {
  if (!GLOBAL_MODE) return PLATFORM;
  const value = $("queue-platform")?.value || "all";
  return value === "current" ? PLATFORM : value;
}

function taskQueueDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("zh-CN", {
    month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
    hour12: false,
  });
}

function taskQueueSourceLabel(tab) {
  return ({
    collections: "Keyword collection", publish: "Publish task", autocomment: "Comment task",
    hub: "Account management", monitors: "Profile post monitoring",
  })[tab] || "View";
}

function queueProgressTaskKey(item) {
  const id = Number(item?.id || 0);
  if (!id) return "";
  if (item.queue_type === "collections") return `collection:${id}`;
  if (item.queue_type === "publishes") return `publish:${id}`;
  if (item.queue_type === "monitor_downloads") return `download:content:${id}`;
  if (item.queue_type === "collection_downloads") return `download:collection:${id}`;
  return "";
}

function renderTaskQueueProgressHtml(item, liveTask = null) {
  const prog = window.CreatorHubProgress;
  const p = liveTask
    ? {
        percent: liveTask.percent,
        determinate: !!liveTask.determinate,
        phase_label: liveTask.phase_label || "",
        speed_bps: liveTask.speed_bps,
        eta_seconds: liveTask.eta_seconds,
        current: liveTask.current,
        total: liveTask.total,
        unit: liveTask.unit,
        status: liveTask.status,
        next_allowed_at: liveTask.next_allowed_at || item.next_allowed_at,
      }
    : (item.progress || null);
  const st = liveTask?.status === "running"
    ? "running"
    : liveTask?.status === "waiting_user" || liveTask?.status === "blocked"
      ? "blocked"
      : liveTask?.status === "completed"
        ? "completed"
        : liveTask?.status === "failed"
          ? "failed"
          : (item.state || "pending");
  const nextAt = p?.next_allowed_at || item.next_allowed_at;
  if (st === "blocked" && nextAt) {
    const cd = prog?.fmtCountdown?.(nextAt) || "Waiting to resume";
    const phase = p?.phase_label || "Cooling down";
    return `<div class="queue-progress-cell"><div class="queue-progress-head"><span>${esc(phase)}</span></div><div class="queue-progress-meta progress-num" data-countdown-iso="${esc(nextAt)}">${esc(cd)}</div></div>`;
  }
  if (st === "running") {
    const det = !!(p && p.determinate && p.percent !== null && p.percent !== undefined && Number.isFinite(Number(p.percent)));
    const pct = det ? Math.max(0, Math.min(100, Math.round(Number(p.percent)))) : null;
    const bar = prog?.renderProgressBar
      ? prog.renderProgressBar({ determinate: det, percent: pct, tone: "info", label: item.title || "Execution progress", compact: true })
      : `<div class="progress-track is-compact${det ? "" : " is-indeterminate"}"><div class="progress-fill" style="${det ? `width:${pct}%` : ""}"></div></div>`;
    const meta = [];
    if (p?.unit === "bytes" && Number(p.total) > 0) {
      meta.push(`${prog?.fmtBytes?.(p.current) || ""} / ${prog?.fmtBytes?.(p.total) || ""}`);
    } else if (p?.unit === "bytes" && Number(p.current) > 0) {
      meta.push(prog?.fmtBytes?.(p.current) || "");
    }
    const spd = p?.speed_bps ? (prog?.fmtSpeed?.(p.speed_bps) || "") : "";
    if (spd) meta.push(spd);
    const eta = p?.eta_seconds ? (prog?.fmtEta?.(p.eta_seconds) || "") : "";
    if (eta) meta.push(eta);
    return `<div class="queue-progress-cell"><div class="queue-progress-head"><span title="${esc(p?.phase_label || "Running")}">${esc(p?.phase_label || "Running")}</span><b class="progress-num">${det ? `${pct}%` : "In progress"}</b></div>${bar}${meta.length ? `<div class="queue-progress-meta progress-num">${esc(meta.join(" · "))}</div>` : ""}</div>`;
  }
  if (st === "completed") {
    return `<div class="queue-progress-cell"><div class="queue-progress-meta">${esc(p?.phase_label || (item.status === "canceled" ? "Canceled" : item.status === "skipped" ? "Skipped" : "100% · Completed"))}</div></div>`;
  }
  if (st === "failed") {
    return `<div class="queue-progress-cell"><div class="queue-progress-meta" style="color:var(--danger)">${esc(p?.phase_label || "Execution interrupted")}</div></div>`;
  }
  if (p && p.determinate && Number.isFinite(Number(p.percent)) && Number(p.percent) > 0) {
    const pct = Math.max(0, Math.min(100, Math.round(Number(p.percent))));
    const bar = prog?.renderProgressBar
      ? prog.renderProgressBar({ determinate: true, percent: pct, tone: "warn", label: item.title || "Task Progress", compact: true })
      : `<div class="progress-track is-compact"><div class="progress-fill tone-warn" style="width:${pct}%"></div></div>`;
    return `<div class="queue-progress-cell"><div class="queue-progress-head"><span>${esc(p.phase_label || "Waiting to continue")}</span><b class="progress-num">${pct}%</b></div>${bar}</div>`;
  }
  return `<div class="queue-progress-cell"><div class="queue-progress-meta">${esc(p?.phase_label || "Waiting for scheduling")}</div></div>`;
}

function taskQueueRow(item) {
  const stateMeta = TASK_QUEUE_STATE_META[item.state] || [item.state || "Unknown", "skipped"];
  const rawStatus = TASK_QUEUE_RAW_STATUS[item.status] || item.status || "Unknown";
  const account = item.account_name || (item.account_id ? `Account #${item.account_id}` : item.platform === "shipinhao" ? "Local WeChat client" : "No account bound");
  const scheduled = item.scheduled_at ? `<b>Plan ${taskQueueDate(item.scheduled_at)}${item.schedule_needs_confirmation ? "(Time zone pending confirmation)" : ""}</b>` : "";
  const created = item.created_at ? `<small>Create ${taskQueueDate(item.created_at)}</small>` : "";
  const nextAllowed = item.next_allowed_at ? `<small>Earliest resume: ${taskQueueDate(item.next_allowed_at)}</small>` : "";
  const reason = item.blocked_reason || item.error || "—";
  const reasonClass = item.error && !item.blocked_reason ? " has-error" : "";
  const signal = item.blocked_signal ? `<small>Signal: ${esc(item.blocked_signal)}</small>` : "";
  const stopKey = `${item.queue_type}:${Number(item.id)}`;
  const progKey = queueProgressTaskKey(item);
  const liveTask = progKey ? window.CreatorHubProgress?.getTask?.(progKey) : null;
  const selectable = ["collections", "publishes", "comments", "actions"].includes(item.queue_type)
    && !["done", "canceled", "skipped", "uncertain"].includes(item.status);
  return `<tr data-queue-key="${esc(stopKey)}"${progKey ? ` data-progress-key="${esc(progKey)}"` : ""}>
    <td class="task-check-cell"><input type="checkbox" class="queue-select" data-queue-type="${esc(item.queue_type)}" data-task-id="${Number(item.id)}" aria-label="Select task ${Number(item.id)}" onchange="toggleTaskQueueItem(this)"${selectable ? "" : " disabled"}${TASK_QUEUE_SELECTED.has(stopKey) ? " checked" : ""}></td>
    <td><span class="pill q bare">${esc(item.queue_label)}</span><small class="mut" style="display:block;margin-top:5px">${esc(PF_NAME[item.platform] || item.platform || "—")}</small></td>
    <td><div class="queue-copy"><b title="${esc(item.title)}">${esc(item.title)}</b>${item.detail ? `<small title="${esc(item.detail)}">${esc(item.detail)}</small>` : ""}</div></td>
    <td><div class="queue-account"><b>${esc(account)}</b>${item.account_id ? `<small>ID ${Number(item.account_id)}</small>` : ""}</div></td>
    <td><div class="queue-time">${scheduled || "Run ASAP"}${created}</div></td>
    <td><span class="pill ${stateMeta[1]}">${esc(stateMeta[0])}</span><small class="mut" style="display:block;margin-top:5px">${esc(rawStatus)}</small></td>
    <td class="queue-col-progress" data-queue-prog-cell="${esc(progKey || stopKey)}">${renderTaskQueueProgressHtml(item, liveTask)}</td>
    <td><div class="queue-reason${reasonClass}">${esc(reason)}${signal}${nextAllowed}</div></td>
    <td class="acttd">${item.status === "uncertain" ? `<button type="button" class="ghost sm" onclick="resolveTaskResult(${jsArg(item.queue_type)},${Number(item.id)})">Verification result</button>` : ""}<button type="button" class="ghost sm" onclick="openTaskQueueSource(${jsArg(item.source_tab)})">${esc(taskQueueSourceLabel(item.source_tab))}</button></td>
  </tr>`;
}

window.addEventListener("creatorhub:progress:update", e => {
  const task = e?.detail?.task;
  if (!task || !task.task_key) return;
  if (typeof CURRENT_TAB !== "undefined" && CURRENT_TAB !== "queue") return;
  const cells = document.querySelectorAll(`#queue-table td[data-queue-prog-cell]`);
  for (const cell of cells) {
    if (cell.dataset.queueProgCell === task.task_key) {
      cell.innerHTML = renderTaskQueueProgressHtml({ title: task.title, state: task.status, status: task.status, next_allowed_at: task.next_allowed_at }, task);
    }
  }
});

setInterval(() => {
  if (document.hidden || typeof CURRENT_TAB === "undefined" || CURRENT_TAB !== "queue") return;
  const prog = window.CreatorHubProgress;
  if (!prog?.fmtCountdown) return;
  document.querySelectorAll("#queue-table [data-countdown-iso]").forEach(el => {
    const iso = el.dataset.countdownIso;
    if (iso) el.textContent = prog.fmtCountdown(iso) || "Restoring soon";
  });
}, 1000);

function updateTaskQueueSelection() {
  const button = $("queue-batch-stop");
  if (button) {
    button.disabled = TASK_QUEUE_SELECTED.size === 0;
    button.lastChild.textContent = TASK_QUEUE_SELECTED.size ? `Stop selected (${TASK_QUEUE_SELECTED.size}）` : "Stop selected";
  }
}
function toggleTaskQueueItem(input) {
  const key = `${input.dataset.queueType}:${Number(input.dataset.taskId)}`;
  if (input.checked) TASK_QUEUE_SELECTED.add(key); else TASK_QUEUE_SELECTED.delete(key);
  updateTaskQueueSelection();
}
function toggleTaskQueuePage(checked) {
  document.querySelectorAll("#queue-table .queue-select:not(:disabled)").forEach(input => {
    input.checked = checked; toggleTaskQueueItem(input);
  });
}
async function batchStopSelectedTasks() {
  if (!TASK_QUEUE_SELECTED.size) return;
  if (!await uiConfirm({ title: "Batch stop tasks", message: `Will safely stop ${TASK_QUEUE_SELECTED.size}  selected tasks. Ongoing posts, comments, and DMs will not be forcibly interrupted.`, okText: "Stop selected", danger: true })) return;
  const items = [...TASK_QUEUE_SELECTED].map(value => {
    const split = value.lastIndexOf(":");
    return { queue_type: value.slice(0, split), id: Number(value.slice(split + 1)) };
  });
  try {
    const result = await api("/api/task-queue/batch-stop", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ items }),
    });
    (result.stopped || []).forEach(item => TASK_QUEUE_SELECTED.delete(`${item.queue_type}:${item.id}`));
    toast(`Stopped ${result.stopped_count || 0}  tasks ${result.skipped_count ? `, skip ${result.skipped_count}  running tasks` : ""}`, result.skipped_count ? "info" : "ok");
    updateTaskQueueSelection();
    await refreshTaskQueue();
  } catch (e) { toast("Batch stop failed:" + e.message, "err"); }
}

async function resolveTaskResult(queueType, id) {
  const outcome = await uiSelect({
    title: `Verify task #${id} 's platform results`,
    hint: "Check on the platform first to confirm it has taken effect. This action only records the verification result and won't send or retry. Cancel if you haven't verified yet.",
    value: "",
    options: [{ value: "", label: "Select a verification result", disabled: true },
      { value: "done", label: "Verified: platform operation succeeded" },
      { value: "canceled", label: "Cancel subsequent processing; no more retries" }],
  });
  if (!["done", "canceled"].includes(outcome)) return;
  const note = await uiPrompt({ title: "Enter verification notes", hint: "e.g. platform post link, verification time and result; do not enter account credentials.", placeholder: "Required, up to 500 characters" });
  if (note === null) return;
  if (!note.trim() || note.trim().length > 500) { toast("Verification notes must be 1–500 characters", "err"); return; }
  try {
    await api(`/api/task-queue/${encodeURIComponent(queueType)}/${Number(id)}/resolve`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ outcome, note: note.trim() }),
    });
    toast("Verification result saved; the task will not be retried automatically", "ok");
    if (CURRENT_TAB === "publish") await refreshPublish();
    else if (CURRENT_TAB === "autocomment") await refreshCommentTasks();
    else if (CURRENT_TAB === "queue") await refreshTaskQueue();
    await refreshTaskQueueBadge();
  } catch (e) { toast("Failed to save verification results:" + e.message, "err"); }
}

function renderTaskQueuePager(data) {
  const pager = $("queue-pager");
  if (!pager) return;
  TASK_QUEUE_PAGE = Math.max(1, Number(data.page || 1));
  TASK_QUEUE_PAGE_SIZE = Math.max(1, Number(data.page_size || TASK_QUEUE_PAGE_SIZE));
  TASK_QUEUE_PAGES = Math.max(1, Number(data.pages || 1));
  $("queue-page-info").textContent = `No. ${TASK_QUEUE_PAGE} / ${TASK_QUEUE_PAGES} Page · of ${fmtNum(data.total || 0)} items`;
  $("queue-first").disabled = TASK_QUEUE_PAGE <= 1;
  $("queue-prev").disabled = TASK_QUEUE_PAGE <= 1;
  $("queue-next").disabled = TASK_QUEUE_PAGE >= TASK_QUEUE_PAGES;
  $("queue-last").disabled = TASK_QUEUE_PAGE >= TASK_QUEUE_PAGES;
  if ($("queue-page-size")) $("queue-page-size").value = String(TASK_QUEUE_PAGE_SIZE);
  pager.hidden = Number(data.total || 0) <= TASK_QUEUE_PAGE_SIZE && TASK_QUEUE_PAGES <= 1;
}

function renderTaskQueueSummary(summary = {}) {
  if (taskQueuePlatform() === PLATFORM) globalThis.CreatorHubWorkbench?.queueSummary?.(summary);
  ["active", "pending", "running", "blocked", "failed"].forEach(name => {
    const el = $(`queue-stat-${name}`);
    if (el) el.textContent = fmtNum(Number(summary[name] || 0));
  });
  const badge = $("tb-queue");
  if (badge) badge.textContent = fmtNum(Number(summary.active || 0));
  const selected = $("queue-state")?.value || "active";
  document.querySelectorAll("[data-queue-state]").forEach(button =>
    button.classList.toggle("active", button.dataset.queueState === selected));
}

async function refreshTaskQueue(resetPage = false) {
  const body = $("queue-table");
  if (resetPage) TASK_QUEUE_PAGE = 1;
  if (!body) return;
  if (TASK_QUEUE_LOADING) { VIEW_REQUESTS.delete("task-queue"); TASK_QUEUE_REFRESH_PENDING = true; return; }
  const isCurrent = beginViewRequest("task-queue");
  TASK_QUEUE_LOADING = true;
  $("queue-table-wrap")?.classList.add("stale");
  const params = new URLSearchParams({
    platform: taskQueuePlatform(),
    queue_type: $("queue-type")?.value || "",
    state: $("queue-state")?.value || "active",
    q: $("queue-query")?.value.trim() || "",
    page: String(TASK_QUEUE_PAGE),
    page_size: String(TASK_QUEUE_PAGE_SIZE),
  });
  try {
    const data = await api("/api/task-queue?" + params.toString());
    if (!isCurrent()) return;
    const html = data.items?.length
      ? data.items.map(taskQueueRow).join("")
      : empty(9, "No tasks within the current filter range", "i-inbox", GLOBAL_MODE ? "Switch status or platform scope to view" : "Switch task status or queue type to view");
    setHtmlIfChanged(body, html);
    updateTaskQueueSelection();
    renderTaskQueueSummary(data.summary || {});
    renderTaskQueuePager(data);
  } catch (e) {
    if (!isCurrent()) return;
    setHtmlIfChanged(body, empty(9, "Failed to load task queue", "i-info", e.message || "Please try again later"));
    if (CURRENT_TAB === "queue") toast("Failed to load task queue: " + e.message, "err");
  } finally {
    TASK_QUEUE_LOADING = false;
    $("queue-table-wrap")?.classList.remove("stale");
    if (TASK_QUEUE_REFRESH_PENDING) {
      TASK_QUEUE_REFRESH_PENDING = false;
      setTimeout(() => refreshTaskQueue(), 0);
    }
  }
}

async function refreshTaskQueueBadge() {
  if (TASK_QUEUE_BADGE_LOADING || CURRENT_TAB === "queue") return;
  const isCurrent = beginViewRequest("task-queue-badge");
  TASK_QUEUE_BADGE_LOADING = true;
  try {
    const params = new URLSearchParams({ platform: GLOBAL_MODE ? "all" : PLATFORM });
    const data = await api("/api/task-queue/summary?" + params.toString());
    if (!isCurrent() || CURRENT_TAB === "queue") return;
    globalThis.CreatorHubWorkbench?.queueSummary?.(data.summary || {});
    const badge = $("tb-queue");
    if (badge) badge.textContent = fmtNum(Number(data.summary?.active || 0));
  } catch (e) {
    // Nav badges are auxiliary info; on failure keep the last value and don't interrupt the current page operation.
  } finally { TASK_QUEUE_BADGE_LOADING = false; }
}

function setTaskQueueState(state) {
  const select = $("queue-state");
  if (!select) return;
  select.value = state;
  if (select._csSync) select._csSync();
  refreshTaskQueue(true);
}

function goTaskQueuePage(page) {
  const target = Math.max(1, Math.min(TASK_QUEUE_PAGES, Number(page) || 1));
  if (target === TASK_QUEUE_PAGE) return;
  TASK_QUEUE_PAGE = target;
  refreshTaskQueue();
}

function setTaskQueuePageSize(value) {
  TASK_QUEUE_PAGE_SIZE = Math.max(10, Math.min(100, Number(value) || 20));
  refreshTaskQueue(true);
}

function openTaskQueueSource(tab) {
  if (!PAGE_META[tab]) return;
  switchTab(tab, true);
}

function esc(s) { return (s || "").toString().replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])); }

async function refreshOverviewSummary() {
  const isCurrent = beginViewRequest("overview-summary");
  const data = await api("/api/overview/summary?platform=" + PLATFORM);
  if (!isCurrent()) return;
  for (const [key, id] of Object.entries({ accounts: "stat-acc", monitors: "stat-mon", downloaded: "stat-dl", comments: "stat-cmt" })) {
    if ($(id)) $(id).textContent = fmtNum(data[key]);
  }
}
let POLL_RUNNING = false, POLL_TIMER = null, POLL_DELAY = 8000;
async function loop() {
  if (POLL_RUNNING) return;
  clearTimeout(POLL_TIMER);
  if (INFLIGHT > 0 || document.hidden || globalThis.CreatorHubWorkbench?.isInteracting?.()) {
    POLL_TIMER = setTimeout(loop, POLL_DELAY);
    return;
  }
  POLL_RUNNING = true;
  const tab = CURRENT_TAB, platform = PLATFORM;
  const failuresBefore = _apiFailures;
  const focused = document.activeElement;
  const editing = focused && focused.matches("input, textarea, select, .cs-trg, .dt-trg, [contenteditable='true']");
  const refreshers = {
    overview: [refreshOverviewSummary, refreshOverviewChart],
    accounts: [refreshAccounts],
    monitors: [refreshMonitors, refreshContents],
    comments: [refreshWatches, refreshComments],
    danmaku: [refreshDanmakuWatches, refreshDanmaku],
    autocomment: [refreshCommentRules, refreshCommentTasks],
    publish: [refreshPublish],
    collections: [refreshCollections],
    "risk-control": [refreshRiskCenter],
    queue: [refreshTaskQueue],
    hub: [refreshHubSummary],
  };
  const jobs = editing ? [] : (refreshers[tab] || []);
  if (tab !== "queue") jobs.push(refreshTaskQueueBadge);
  try {
    const results = await Promise.allSettled(jobs.map(fn => Promise.resolve().then(() => fn())));
    const failed = _apiFailures > failuresBefore || results.some(result => result.status === "rejected");
    POLL_DELAY = failed ? Math.min(POLL_DELAY * 2, 60000) : 8000;
    const panel = document.querySelector(`[data-panel="${tab}"]`);
    if (panel && CURRENT_TAB === tab && PLATFORM === platform) {
      panel.dataset.refreshState = failed ? "stale" : "ready";
      if (failed) panel.setAttribute("aria-label", "Refresh failed temporarily; showing last result. Retrying automatically.");
      else panel.removeAttribute("aria-label");
    }
  } finally {
    POLL_RUNNING = false;
    POLL_TIMER = setTimeout(loop, CURRENT_TAB !== tab || PLATFORM !== platform ? 0 : POLL_DELAY);
  }
}

// initial skeletons while data loads
$("mon-table").innerHTML = skeleton(8);
$("content-table").innerHTML = skeleton(8);
$("sd-history-body").innerHTML = skeleton(8);
$("watch-table").innerHTML = skeleton(8);
$("comment-table").innerHTML = skeleton(6);
$("danmaku-watch-table").innerHTML = skeleton(8);
$("danmaku-table").innerHTML = skeleton(6);
$("collection-job-table").innerHTML = collectionTaskSkeleton(3);
$("collection-content-list").innerHTML = collectionResultSkeleton(4);
$("queue-table").innerHTML = skeleton(9);

// restore last-selected platform & global mode BEFORE restoring tab so global-mode tab guards apply cleanly
PLATFORM = (() => { try { const p = localStorage.getItem("dym-pf"); return ["xhs", "rednote", "douyin", "kuaishou", "shipinhao", "tiktok", "bilibili", "instagram", "twitter", "facebook", "youtube"].includes(p) ? p : "douyin"; } catch (e) { return "douyin"; } })();
GLOBAL_MODE = (() => { try { const g = localStorage.getItem("dym-global"); return g === null ? true : g === "1"; } catch (e) { return true; } })();
if ($("queue-platform") && GLOBAL_MODE) $("queue-platform").value = "all";

// restore last-selected section (default: Overview); the four legacy standalone pages have been merged into "Account Management"
const VALID_TABS = ["overview", "media-hub", "accounts", "risk-control", "queue", "collections", "monitors", "comments", "danmaku", "hub", "tiktok-tools", "youtube-tools", "publish", "autocomment", "share-download", "notifications", "settings"];
const LEGACY_HUB_TABS = ["myworks", "following", "fans", "dm"];
switchTab((() => {
  try {
    const hashTab = decodeURIComponent(location.hash.replace(/^#/, ""));
    if (hashTab === "agent" || (!hashTab && localStorage.getItem("dym-tab") === "agent")) {
      window.CreatorHubOpenAssistant = true;
      return "overview";
    }
    const candidate = VALID_TABS.includes(hashTab)
      ? hashTab
      : (() => {
          const t = localStorage.getItem("dym-tab");
          if (LEGACY_HUB_TABS.includes(t)) { HUB_TAB = t; return "hub"; }
          return VALID_TABS.includes(t) ? t : "overview";
        })();
    if (GLOBAL_MODE && SINGLE_PF_ONLY_TABS.includes(candidate)) return "overview";
    return candidate;
  } catch (e) { return "overview"; }
})());
switchHubTab(HUB_TAB);   // Restore last visited sub-tab (My Posts / Following / Followers / DMs)
applyPlatformUI();
updateTaskQueuePlatformLabel();

setupMonitorInterval("t-interval", 300);
setupMonitorInterval("w-interval", 600);
setupMonitorInterval("d-w-interval", 0, true);
onTypeChange(); bindPubFilePicker(); onPubType(); populateWatchAccount(); applyDanmakuForm(); resetAcReviewDefaultForPlatform(PLATFORM); onAcMode(); loadSettings(); refreshAccounts(); refreshBrowserRuntimes(); refreshProxies(); refreshChannels(); window.CreatorHubProgress?.start?.(); loop();
enhanceAllSelects();   // turns all native <select> Upgrade to styled dropdown
if (typeof syncShareHistoryPlatformControl === "function") syncShareHistoryPlatformControl();
enhanceAllMetaControls(); // groups/tags: searchable dropdown from the current platform's vocabulary, with add-new
enhanceAllDateTime();  // upgrade datetime-local to a custom date picker
// Edit dialogs and async lists insert controls dynamically; apply progressive enhancement uniformly to avoid mixing old and new styles.
const controlEnhancer = new MutationObserver(records => {
  records.forEach(record => record.addedNodes.forEach(node => {
    if (node.nodeType !== 1) return;
    enhanceAllSelects(node);
    enhanceAllDateTime(node);
  }));
});
controlEnhancer.observe(document.body, { childList: true, subtree: true });

// shell interactions: browser forward/back, keyboard platform switching, back-to-top on long pages.
window.addEventListener("hashchange", () => {
  const tab = decodeURIComponent(location.hash.replace(/^#/, ""));
  if (tab === "agent") {
    history.replaceState(null, "", "#" + CURRENT_TAB);
    window.dispatchEvent(new Event("creatorhub:assistant:open"));
    return;
  }
  if (VALID_TABS.includes(tab) && tab !== CURRENT_TAB) {
    switchTab(tab);
    globalThis.CreatorHubWorkbench?.restoreScroll?.();
  }
});
document.querySelector(".pswitch").addEventListener("keydown", e => {
  if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
  const buttons = [...document.querySelectorAll('.pswitch button[role="tab"]:not(.ps-overflow-hidden):not(.ps-idle-hidden)')];
  if (!buttons.length) return;
  let index = buttons.indexOf(document.activeElement);
  if (index < 0) return;
  e.preventDefault();
  if (e.key === "Home") index = 0;
  else if (e.key === "End") index = buttons.length - 1;
  else index = (index + (e.key === "ArrowRight" ? 1 : -1) + buttons.length) % buttons.length;
  buttons[index].focus();
  switchPlatform(buttons[index].dataset.pf);
});
let _backTopTick = false;
window.addEventListener("scroll", () => {
  if (_backTopTick) return;
  _backTopTick = true;
  requestAnimationFrame(() => {
    const visible = window.scrollY > 520, button = $("backtop");
    button.classList.toggle("show", visible);
    button.tabIndex = visible ? 0 : -1;
    button.setAttribute("aria-hidden", String(!visible));
    _backTopTick = false;
  });
}, { passive: true });
document.addEventListener("visibilitychange", () => { if (!document.hidden) loop(); });

function launchPlatformLogin(pf, mode = "main") {
  if (pf && pf !== "all" && PLATFORM !== pf) {
    PLATFORM = pf;
    ACCOUNTS = ALL_ACCOUNTS.filter(a => a.platform === PLATFORM);
    applyPlatformUI();
  }
  if (mode === "cookie") {
    toggleCookie();
    requestAnimationFrame(() => $("ck-val")?.focus());
    return;
  }
  const creator = mode === "creator";
  if (pf === "xhs") return creator ? startXhsCreatorLogin() : startXhsLogin();
  if (pf === "rednote") return creator ? startRednoteCreatorLogin() : startRednoteLogin();
  if (pf === "kuaishou") return creator ? startKsCreatorLogin() : startKsLogin();
  if (pf === "shipinhao") return startChannelsLogin();
  if (pf === "tiktok") return startTikTokLogin();
  if (pf === "bilibili") return startBilibiliLogin();
  if (pf === "instagram") return startInstagramLogin();
  if (pf === "twitter") return startTwitterLogin();
  if (pf === "facebook") return startFacebookLogin();
  if (pf === "youtube") return startYouTubeLogin();
  return creator ? startCreatorLogin() : startLogin();
}

// Narrow bridge for React islands; business mutations remain in their original handlers.
window.CreatorHubBridge = {
  selectPlatform: switchPlatform,
  getContext: () => ({ tab: CURRENT_TAB, platform: PLATFORM, scope: GLOBAL_MODE ? "all" : PLATFORM, globalMode: GLOBAL_MODE }),
  getAgentContext() {
    const job = CURRENT_TAB === "collections" && COLLECTION_JOB_ID
      ? COLLECTION_JOBS.find(item => item.id === COLLECTION_JOB_ID && item.platform === PLATFORM) : null;
    return { tab: CURRENT_TAB, platform: GLOBAL_MODE ? "all" : PLATFORM, title: (PAGE_META[CURRENT_TAB] || PAGE_META.overview).title,
      task: job ? { task_type: "collections", id: job.id, platform: job.platform, status: job.status } : null };
  },
  navigate: switchTab,
  openAccount: openAccountHub,
  openAggregatedDm,
  launchPlatformLogin,
  accountActions: {
    openBrowser: id => openAccountBrowser(Number(id)),
    relogin: (id, scope = "auto") => relogin(Number(id), scope),
    refreshProfile: id => refreshProfile(Number(id)),
    setProxy: id => setProxy(Number(id)),
    testProxy: id => testProxy(Number(id)),
    setBrowserBackend: id => setBrowserBackend(Number(id)),
    manageFingerprint: id => manageFingerprint(Number(id)),
    checkEnvironment: id => checkBrowserEnvironment(Number(id)),
    delAccount: id => delAccount(Number(id)),
    refreshAll: () => { refreshAccounts(); refreshProxies(); },
  },
  openQueue(state, allPlatforms = GLOBAL_MODE) {
    updateTaskQueuePlatformLabel();
    if ($("queue-platform")) {
      $("queue-platform").value = GLOBAL_MODE ? (allPlatforms ? "all" : PLATFORM) : PLATFORM;
      $("queue-platform")._csSync?.();
    }
    $("queue-state").value = state; $("queue-state")._csSync?.();
    $("queue-query").value = ""; $("queue-type").value = ""; $("queue-type")._csSync?.();
    TASK_QUEUE_PAGE = 1;
    switchTab("queue", true);
  },
  async retry() {
    const refreshers = {
      overview: [refreshOverviewSummary, refreshOverviewChart, refreshTaskQueueBadge, () => window.dispatchEvent(new Event("creatorhub:matrix:refresh"))],
      "media-hub": [() => window.dispatchEvent(new Event("creatorhub:matrix:refresh"))],
      accounts: [refreshAccounts, refreshBrowserRuntimes, refreshProxies, () => window.dispatchEvent(new Event("creatorhub:matrix:refresh"))],
      monitors: [refreshMonitors, refreshContents], comments: [refreshWatches, refreshComments],
      danmaku: [refreshDanmakuWatches, refreshDanmaku], collections: [refreshCollections],
      queue: [refreshTaskQueue], publish: [refreshPublish, () => window.dispatchEvent(new Event("creatorhub:matrix:refresh"))],
      autocomment: [refreshCommentRules, refreshCommentTasks],
      notifications: [refreshChannels, refreshWebhooks], settings: [loadSettings],
      "risk-control": [refreshRiskCenter], hub: [refreshHubSummary, refreshHubPanel, () => window.dispatchEvent(new Event("creatorhub:matrix:refresh"))],
      "share-download": [refreshShareHistory],
    };
    await Promise.allSettled((refreshers[CURRENT_TAB] || []).map(fn => Promise.resolve().then(() => fn())));
  },
};
