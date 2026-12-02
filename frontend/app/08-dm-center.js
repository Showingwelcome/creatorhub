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
