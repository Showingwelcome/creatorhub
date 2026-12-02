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
