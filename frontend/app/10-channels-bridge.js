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
