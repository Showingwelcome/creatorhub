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
