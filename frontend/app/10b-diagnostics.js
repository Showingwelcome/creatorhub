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
