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
