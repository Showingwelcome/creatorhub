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
