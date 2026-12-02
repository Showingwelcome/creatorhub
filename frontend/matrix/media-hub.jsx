import React, { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { createPortal } from "react-dom";
import { Icon, SelectBox } from "../ui/primitives";
import {
  PLATFORMS,
  PF_MAP,
  matrixApi,
  matrixToast,
  fmtCount,
  fmtShortTime,
  safeThumb,
  platformExternalWorkUrl,
} from "./constants";

const SOURCE_TABS = [
  { key: "all", label: "All content" },
  { key: "monitor", label: "Profile post monitoring" },
  { key: "collection", label: "Keyword Collection" },
  { key: "own", label: "Own published" },
  { key: "share", label: "Link download" },
  { key: "local", label: "Local extraction" },
];

const FALLBACK_PRESETS = [
  { id: "clean_copy", name: "Proofread voiceover script (text only)" },
  { id: "viral_breakdown", name: "Viral structure breakdown" },
  { id: "storyboard_script", name: "Storyboard word-for-word script table" },
  { id: "cross_platform_rewrite", name: "Cross-platform derivative rewrite" },
];

const ACTIVE_TR_STATES = new Set(["queued", "preparing", "transcribing", "analyzing"]);

const EXTRACT_SOURCE_LABELS = {
  subtitle_native: "Native subtitles · Zero cost",
  asr_api: "ASR Speech Transcription",
  multimodal_llm: "Multimodal direct audio output",
  ocr_vlm: "Visual frame extraction",
  metadata_only: "Original post caption",
};

function fmtClock(sec) {
  const s = Math.max(0, Math.floor(Number(sec || 0)));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  const h = Math.floor(m / 60);
  const pad = n => String(n).padStart(2, "0");
  return h > 0 ? `${pad(h)}:${pad(m % 60)}:${pad(rem)}` : `${pad(m)}:${pad(rem)}`;
}

function parseStartSecondsFromRange(raw) {
  const m = String(raw || "").match(/(?:(\d{1,2}):)?(\d{1,2}):(\d{2})/);
  if (!m) return null;
  const h = m[1] ? Number(m[1]) : 0;
  return h * 3600 + Number(m[2]) * 60 + Number(m[3]);
}

export function MediaHubGallery({ ctx }) {
  const bridge = window.CreatorHubBridge;
  const [sourceKind, setSourceKind] = useState("all");
  const [pfFilter, setPfFilter] = useState("auto");
  const [mediaType, setMediaType] = useState("");
  const [localOnly, setLocalOnly] = useState(false);
  const [transcriptOnly, setTranscriptOnly] = useState(false);
  const [minLikes, setMinLikes] = useState("");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("latest");
  const [layout, setLayout] = useState("grid"); // grid | table
  const [page, setPage] = useState(1);

  const [data, setData] = useState({ items: [], total: 0, page: 1, pages: 1, source_counts: {} });
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(() => {
    const p = window.__chMediaPreset || null;
    window.__chMediaPreset = null;
    return p;
  });
  const [lastViewedUid, setLastViewedUid] = useState(() => selected?.uid || "");
  const [checkedMap, setCheckedMap] = useState(() => new Map()); // uid -> { source_kind, source_id, transcript_id }
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [slideIdx, setSlideIdx] = useState(0);
  const [captionExpanded, setCaptionExpanded] = useState(false);

  // Transcript & AI Breakdown state
  const [presets, setPresets] = useState(FALLBACK_PRESETS);
  const [presetId, setPresetId] = useState("clean_copy");
  const [transcript, setTranscript] = useState(null);
  const [trTab, setTrTab] = useState("polished"); // polished | segments | breakdown | comments
  const [editedPolished, setEditedPolished] = useState("");
  const [polishedDirty, setPolishedDirty] = useState(false);
  const [savingPolished, setSavingPolished] = useState(false);
  const [extractBusy, setExtractBusy] = useState(false);
  const [extraInstruction, setExtraInstruction] = useState("");
  const [showPromptBox, setShowPromptBox] = useState(false);
  const [liveProgress, setLiveProgress] = useState(null);
  const [videoTime, setVideoTime] = useState(0);

  // Local Upload Modal state
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [uploadFiles, setUploadFiles] = useState([]);
  const [uploadTitle, setUploadTitle] = useState("");
  const [uploadPreset, setUploadPreset] = useState("clean_copy");
  const [uploadBusy, setUploadBusy] = useState(false);
  const [exportingXlsx, setExportingXlsx] = useState(false);

  // Quick Inline Setup Modal state (no-redirect quick setup wizard)
  const [trMeta, setTrMeta] = useState(null);
  const [quickSetupOpen, setQuickSetupOpen] = useState(false);
  const [qsScene, setQsScene] = useState("no_asr"); // no_asr | siliconflow | local | groq
  const [qsSfKey, setQsSfKey] = useState("");
  const [qsLocalBase, setQsLocalBase] = useState("http://127.0.0.1:8000/v1");
  const [qsGroqKey, setQsGroqKey] = useState("");
  const [qsChannelId, setQsChannelId] = useState("");
  const [qsModelOverride, setQsModelOverride] = useState("");
  const [qsProxyMode, setQsProxyMode] = useState("direct");
  const [qsSaving, setQsSaving] = useState(false);
  const [qsTesting, setQsTesting] = useState(false);
  const [qsTestMsg, setQsTestMsg] = useState(null);

  const videoRef = useRef(null);
  const autoExtractRef = useRef(null);

  const pfName = PF_MAP[ctx.platform]?.name || ctx.platform || "Current platform";
  const effectivePf = ctx.globalMode ? (pfFilter === "auto" ? "all" : pfFilter) : ctx.platform;
  const scopeKeyRef = useRef(`${ctx.globalMode ? "all" : ctx.platform}`);

  // Load presets & channel metadata from transcript settings
  const loadTranscriptMeta = useCallback(async () => {
    try {
      const s = await matrixApi("/api/transcripts/settings");
      setTrMeta(s);
      if (Array.isArray(s.presets) && s.presets.length) {
        setPresets(s.presets.map(p => ({ id: p.id, name: p.name })));
      }
      if (s.default_preset_id) {
        setPresetId(prev => prev || s.default_preset_id);
        setUploadPreset(s.default_preset_id);
      }
    } catch (_) {}
  }, []);

  useEffect(() => {
    loadTranscriptMeta();
    const onSettingsUpdated = () => loadTranscriptMeta();
    window.addEventListener("creatorhub:transcript-settings:updated", onSettingsUpdated);
    return () => window.removeEventListener("creatorhub:transcript-settings:updated", onSettingsUpdated);
  }, [loadTranscriptMeta]);

  useEffect(() => {
    const nextScope = `${ctx.globalMode ? "all" : ctx.platform}`;
    setPfFilter("auto");
    setPage(1);
    if (scopeKeyRef.current !== nextScope) {
      scopeKeyRef.current = nextScope;
      setSelected(null);
      setLastViewedUid("");
      setDetail(null);
      setTranscript(null);
      setCheckedMap(new Map());
    }
  }, [ctx.platform, ctx.globalMode]);

  const loadList = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    try {
      const params = new URLSearchParams({
        platform: effectivePf,
        source_kind: sourceKind,
        sort,
        page: String(page),
        page_size: "24",
      });
      if (mediaType) params.set("media_type", mediaType);
      if (localOnly) params.set("local_only", "true");
      if (transcriptOnly) params.set("transcript_only", "true");
      if (Number(minLikes) > 0) params.set("min_likes", String(Math.floor(Number(minLikes))));
      if (query.trim()) params.set("q", query.trim());
      const res = await matrixApi(`/api/matrix/media-hub?${params.toString()}`);
      setData(res);
    } catch (e) {
      if (!silent) matrixToast("Failed to load summary preview library:" + e.message, "err");
    } finally {
      if (!silent) setLoading(false);
    }
  }, [effectivePf, sourceKind, mediaType, localOnly, transcriptOnly, minLikes, query, sort, page]);

  useEffect(() => {
    if (ctx.tab === "media-hub") loadList();
  }, [loadList, ctx.tab]);

  const syncTranscriptState = useCallback(tr => {
    setTranscript(tr || null);
    if (tr) {
      setEditedPolished(tr.polished_text || tr.raw_transcript || "");
      setPolishedDirty(false);
      if (tr.analysis_preset) setPresetId(tr.analysis_preset);
      if (tr.analysis_preset === "viral_breakdown" || tr.analysis_preset === "storyboard_script") {
        setTrTab(prev => (prev === "polished" && tr.structured && (tr.structured.hook || tr.structured.storyboard?.length) ? "breakdown" : prev));
      }
    } else {
      setEditedPolished("");
      setPolishedDirty(false);
    }
  }, []);

  const refreshSelectedTranscript = useCallback(async (sk, sid) => {
    if (!sk || !sid) return;
    try {
      const res = await matrixApi(`/api/transcripts?source_kind=${encodeURIComponent(sk)}&source_id=${encodeURIComponent(sid)}&page_size=1`);
      if (res?.latest) {
        syncTranscriptState(res.latest);
        setData(prev => ({
          ...prev,
          items: (prev.items || []).map(it =>
            it.source_kind === sk && Number(it.id) === Number(sid)
              ? { ...it, transcript_id: res.latest.id, transcript_status: res.latest.status, transcript_preset: res.latest.analysis_preset }
              : it
          ),
        }));
      }
    } catch (_) {}
  }, [syncTranscriptState]);

  useEffect(() => {
    const onRefresh = () => { if (ctx.tab === "media-hub") loadList({ silent: true }); };
    const onSelect = e => {
      if (e.detail?.source_kind && e.detail?.id) {
        setSourceKind("all");
        if (ctx.globalMode) setPfFilter("all");
        const target = {
          uid: `${e.detail.source_kind}:${e.detail.id}`,
          source_kind: e.detail.source_kind,
          id: Number(e.detail.id),
          keepSelection: true,
        };
        if (e.detail.autoExtract) {
          autoExtractRef.current = {
            uid: target.uid,
            preset_id: e.detail.preset_id || "",
          };
        }
        setLastViewedUid(target.uid);
        setSelected(target);
      }
    };
    const onTrEvent = e => {
      const payload = e.detail || {};
      if (!payload.source_kind || !payload.source_id) return;
      setData(prev => ({
        ...prev,
        items: (prev.items || []).map(it =>
          it.source_kind === payload.source_kind && Number(it.id) === Number(payload.source_id)
            ? { ...it, transcript_id: payload.id, transcript_status: payload.status, transcript_preset: payload.analysis_preset }
            : it
        ),
      }));
      if (selected?.source_kind === payload.source_kind && Number(selected?.id) === Number(payload.source_id)) {
        refreshSelectedTranscript(payload.source_kind, payload.source_id);
      }
    };
    const onProg = e => {
      const task = e.detail?.task;
      if (!task) return;
      if (task.category === "transcript" && selected?.source_kind === task.extra?.source_kind && Number(selected?.id) === Number(task.extra?.source_id)) {
        if (["queued", "running"].includes(task.status)) {
          setLiveProgress(task);
        } else {
          setLiveProgress(null);
          refreshSelectedTranscript(selected.source_kind, selected.id);
        }
      } else if (task.category === "transcript_batch" && ["completed", "failed", "canceled"].includes(task.status)) {
        if (ctx.tab === "media-hub") loadList({ silent: true });
      }
    };

    window.addEventListener("creatorhub:matrix:refresh", onRefresh);
    window.addEventListener("creatorhub:media-select", onSelect);
    window.addEventListener("creatorhub:sse:transcript_updated", onTrEvent);
    window.addEventListener("creatorhub:progress:update", onProg);
    return () => {
      window.removeEventListener("creatorhub:matrix:refresh", onRefresh);
      window.removeEventListener("creatorhub:media-select", onSelect);
      window.removeEventListener("creatorhub:sse:transcript_updated", onTrEvent);
      window.removeEventListener("creatorhub:progress:update", onProg);
    };
  }, [loadList, ctx.tab, ctx.globalMode, selected?.source_kind, selected?.id, refreshSelectedTranscript]);

  const studioOpen = Boolean(selected && ctx.tab === "media-hub");

  const openItem = useCallback(item => {
    if (!item) return;
    setLastViewedUid(item.uid);
    setSelected({ uid: item.uid, source_kind: item.source_kind, id: item.id });
  }, []);

  const closeStudio = useCallback(() => {
    setSelected(null);
    setDetail(null);
    setTranscript(null);
    setShowPromptBox(false);
    setCaptionExpanded(false);
  }, []);

  // Load Studio Workbench Detail whenever selected item changes
  useEffect(() => {
    if (!selected?.source_kind || !selected?.id || ctx.tab !== "media-hub") return;
    let alive = true;
    setDetailLoading(true);
    setSlideIdx(0);
    setVideoTime(0);
    setCaptionExpanded(false);
    setLiveProgress(null);
    matrixApi(`/api/matrix/media-hub/detail?source_kind=${encodeURIComponent(selected.source_kind)}&id=${encodeURIComponent(selected.id)}`)
      .then(res => {
        if (!alive) return;
        setDetail(res);
        syncTranscriptState(res.transcript || null);
        if (res.transcript?.id && ACTIVE_TR_STATES.has(res.transcript.status)) {
          const live = window.CreatorHubProgress?.getTask?.(`transcript:${res.transcript.id}`);
          if (live) setLiveProgress(live);
        }
        // Handle cross-page auto-extract trigger
        if (autoExtractRef.current && autoExtractRef.current.uid === `${res.source_kind}:${res.id}`) {
          const reqPreset = autoExtractRef.current.preset_id || "";
          autoExtractRef.current = null;
          if (!res.transcript || res.transcript.status === "failed" || res.transcript.status === "canceled") {
            triggerExtract(res.source_kind, res.id, { overridePreset: reqPreset });
          }
        }
      })
      .catch(() => {
        if (alive) {
          setDetail(null);
          setTranscript(null);
        }
      })
      .finally(() => { if (alive) setDetailLoading(false); });
    return () => { alive = false; };
  }, [selected?.uid, selected?.source_kind, selected?.id, ctx.tab]);

  // Lock background page scroll while Studio Workbench modal is open
  useEffect(() => {
    if (!studioOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prevOverflow; };
  }, [studioOpen]);

  // Keyboard shortcuts inside Studio Workbench: Esc close, ←/→ or K/J step prev/next
  useEffect(() => {
    if (!studioOpen || quickSetupOpen || uploadModalOpen) return;
    const onKey = e => {
      if (e.key === "Escape") {
        if (document.querySelector(".mx-select-menu")) return;
        e.preventDefault();
        closeStudio();
        return;
      }
      if (e.target.matches("input,textarea,select,[contenteditable='true']")) return;
      const list = data.items || [];
      if (!list.length) return;
      const idx = list.findIndex(x => x.uid === selected?.uid);
      if (idx < 0) return;
      if (e.key === "j" || e.key === "J" || e.key === "ArrowRight") {
        if (idx < list.length - 1) {
          e.preventDefault();
          openItem(list[idx + 1]);
        }
      } else if (e.key === "k" || e.key === "K" || e.key === "ArrowLeft") {
        if (idx > 0) {
          e.preventDefault();
          openItem(list[idx - 1]);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [studioOpen, quickSetupOpen, uploadModalOpen, data.items, selected?.uid, openItem, closeStudio]);

  const triggerExtract = async (sk, sid, { forceAsr = false, overridePreset = "" } = {}) => {
    if (!sk || !sid) return;
    setExtractBusy(true);
    try {
      const chosenPreset = overridePreset || presetId || "clean_copy";
      const res = await matrixApi("/api/transcripts/extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          source_kind: sk,
          source_id: Number(sid),
          preset_id: chosenPreset,
          custom_instruction: extraInstruction.trim(),
          force_asr: Boolean(forceAsr),
        }),
      });
      if (res.transcript) {
        syncTranscriptState(res.transcript);
      }
      matrixToast(
        res.already_running
          ? "Extracting copy for this post, please wait"
          : (res.reused_transcript ? "Reused local transcription cache; running AI breakdown…" : "Started copy extraction and AI breakdown"),
        "info",
        3000
      );
    } catch (e) {
      matrixToast("Failed to start caption extraction:" + e.message, "err", 6500);
    } finally {
      setExtractBusy(false);
    }
  };

  const triggerReanalyze = async (overridePreset = "") => {
    if (!transcript?.id) return;
    const targetPreset = overridePreset || presetId || "clean_copy";
    if (overridePreset) setPresetId(overridePreset);
    setExtractBusy(true);
    try {
      const res = await matrixApi(`/api/transcripts/${transcript.id}/reanalyze`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          preset_id: targetPreset,
          custom_instruction: extraInstruction.trim(),
        }),
      });
      if (res.transcript) syncTranscriptState(res.transcript);
      matrixToast("Reused transcription text; re-running AI breakdown with the selected preset (0 voice cost)", "info", 3200);
    } catch (e) {
      matrixToast("Re-parse failed: " + e.message, "err", 6000);
    } finally {
      setExtractBusy(false);
    }
  };

  const cancelRunningTranscript = async () => {
    if (!transcript?.id) return;
    try {
      const res = await matrixApi(`/api/transcripts/${transcript.id}/cancel`, { method: "POST" });
      if (res.transcript) syncTranscriptState(res.transcript);
      setLiveProgress(null);
      matrixToast("Canceled this copy extraction", "info");
    } catch (e) {
      matrixToast("Failed to cancel:" + e.message, "err");
    }
  };

  const saveEditedPolished = async () => {
    if (!transcript?.id) return;
    setSavingPolished(true);
    try {
      const updated = await matrixApi(`/api/transcripts/${transcript.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ polished_text: editedPolished }),
      });
      syncTranscriptState(updated);
      matrixToast("Proofread copy saved (local .transcript.md updated in sync)", "ok");
    } catch (e) {
      matrixToast("Save failed: " + e.message, "err");
    } finally {
      setSavingPolished(false);
    }
  };

  const seekVideoTo = sec => {
    const v = videoRef.current;
    if (!v || !Number.isFinite(Number(sec))) {
      matrixToast("The current preview is not a seekable timeline audio/video", "info", 2200);
      return;
    }
    try {
      v.currentTime = Math.max(0, Number(sec));
      v.play?.().catch(() => {});
    } catch (_) {}
  };

  const copyText = (text, okLabel = "Copied to clipboard") => {
    if (!text) return;
    if (typeof window.copyTextValue === "function") {
      window.copyTextValue(text, okLabel);
    } else {
      navigator.clipboard?.writeText(text);
      matrixToast(okLabel, "ok");
    }
  };

  const exportSingleFormat = fmt => {
    if (!transcript?.id) return;
    const a = document.createElement("a");
    a.href = `/api/transcripts/${transcript.id}/export?format=${encodeURIComponent(fmt)}`;
    a.download = "";
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const revealLocal = async () => {
    if (!detail) return;
    try {
      await matrixApi("/api/matrix/media-hub/reveal", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CreatorHub-Local-Action": "reveal" },
        body: JSON.stringify({ source_kind: detail.source_kind, id: detail.id }),
      });
      matrixToast("Located the file in the system folder", "ok");
    } catch (e) {
      matrixToast("Failed to open local directory:" + e.message, "err");
    }
  };

  const sendToMatrixPublish = (mode = "original") => {
    const rw = transcript?.structured?.rewrite || {};
    let pubTitle = "";
    let pubDesc = "";
    let pubTopics = "";

    if (mode === "rewrite" && (rw.title || rw.body)) {
      pubTitle = (rw.title || "").slice(0, 40);
      pubDesc = rw.body || editedPolished || "";
      pubTopics = Array.isArray(rw.topics) ? rw.topics.join(", ") : "";
    } else if (mode === "transcript" && (editedPolished || transcript?.polished_text || transcript?.raw_transcript)) {
      const bodyTxt = editedPolished || transcript.polished_text || transcript.raw_transcript || "";
      pubTitle = (rw.title || bodyTxt.split(/\r?\n/)[0] || detail?.desc || "").slice(0, 30);
      pubDesc = bodyTxt;
      pubTopics = Array.isArray(rw.topics) && rw.topics.length
        ? rw.topics.join(", ")
        : (Array.isArray(transcript?.structured?.keywords) ? transcript.structured.keywords.slice(0, 5).join(", ") : "");
    } else {
      if (!detail?.local_file_paths?.length) {
        matrixToast("Download this asset locally first, or extract its copy before adding it to matrix broadcast", "info");
        return;
      }
      pubTitle = (detail.desc || "").split(/\r?\n/)[0].slice(0, 30);
      pubDesc = detail.desc || "";
    }

    const preset = {
      media_type: detail?.media_type === "images" ? "images" : "video",
      media_paths: detail?.local_file_paths || [],
      title: pubTitle,
      desc: pubDesc,
      topics: pubTopics,
      source_platform: detail?.platform || "",
      source_content_id: detail?.source_kind === "monitor" ? detail.id : null,
    };
    window.__chPublishMediaPreset = preset;
    window.dispatchEvent(new CustomEvent("creatorhub:publish-preset", { detail: preset }));
    closeStudio();
    bridge?.navigate?.("publish", true);
    setTimeout(() => window.CreatorHubWorkbench?.showSection?.("publish", "matrix"), 0);
    matrixToast(
      ctx.globalMode
        ? "Loaded copy and assets into the \"Matrix Multi-Account Mass Send\" editor"
        : `Loaded copy and assets into "$"{pfName} Same-platform multi-account mass send" editor`,
      "ok"
    );
  };

  // Batch check helpers
  const toggleCheckItem = (item, e) => {
    if (e) e.stopPropagation();
    setCheckedMap(prev => {
      const next = new Map(prev);
      if (next.has(item.uid)) {
        next.delete(item.uid);
      } else {
        next.set(item.uid, {
          source_kind: item.source_kind,
          source_id: item.id,
          transcript_id: item.transcript_id || null,
        });
      }
      return next;
    });
  };

  const toggleCheckPage = () => {
    const list = data.items || [];
    if (!list.length) return;
    const allIn = list.every(it => checkedMap.has(it.uid));
    setCheckedMap(prev => {
      const next = new Map(prev);
      list.forEach(it => {
        if (allIn) next.delete(it.uid);
        else next.set(it.uid, { source_kind: it.source_kind, source_id: it.id, transcript_id: it.transcript_id || null });
      });
      return next;
    });
  };

  const submitBatchExtract = async () => {
    const items = [...checkedMap.values()];
    if (!items.length) return;
    try {
      const res = await matrixApi("/api/transcripts/batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items,
          preset_id: presetId || "clean_copy",
        }),
      });
      matrixToast(`Created batch copy extraction queue (total ${res.batch?.total_count || items.length} items). You can view real-time progress in the top bar's 'Activity Center'`, "ok", 5000);
      setCheckedMap(new Map());
    } catch (e) {
      matrixToast("Failed to create batch extraction:" + e.message, "err");
    }
  };

  const exportTranscriptsExcel = async ({ selectedOnly = false } = {}) => {
    setExportingXlsx(true);
    try {
      const ids = selectedOnly
        ? [...checkedMap.values()].map(x => x.transcript_id).filter(Boolean)
        : [];
      if (selectedOnly && !ids.length) {
        matrixToast("No copy has been extracted yet in the selected records; please run extraction first", "info");
        return;
      }
      const resp = await fetch("/api/transcripts/export.xlsx", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ids,
          platform: effectivePf === "all" ? "" : effectivePf,
          source_kind: sourceKind === "all" ? "" : sourceKind,
          q: query.trim(),
        }),
      });
      if (!resp.ok) {
        const errBody = await resp.json().catch(() => ({}));
        throw new Error(errBody.detail || `Export failed (${resp.status})`);
      }
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `creatorhub_transcripts_${new Date().toISOString().slice(0, 10)}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      matrixToast("Copy extraction master Excel exported", "ok");
    } catch (e) {
      matrixToast("Excel export failed: " + e.message, "err");
    } finally {
      setExportingXlsx(false);
    }
  };

  const submitLocalUploadExtract = async e => {
    e.preventDefault();
    if (!uploadFiles.length) {
      matrixToast("Select a local video, audio, or image file first", "err");
      return;
    }
    setUploadBusy(true);
    try {
      const fd = new FormData();
      uploadFiles.forEach(f => fd.append("files", f));
      if (uploadTitle.trim()) fd.append("title", uploadTitle.trim());
      fd.append("platform", ctx.globalMode ? "generic" : (ctx.platform || "generic"));
      fd.append("preset_id", uploadPreset || presetId || "clean_copy");
      const res = typeof window.apiUploadWithProgress === "function"
        ? await window.apiUploadWithProgress("/api/transcripts/extract-upload", fd)
        : await matrixApi("/api/transcripts/extract-upload", { method: "POST", body: fd });
      const tr = res.transcript;
      setUploadModalOpen(false);
      setUploadFiles([]);
      setUploadTitle("");
      if (tr?.id) {
        setSourceKind("local");
        setPage(1);
        setLastViewedUid(`local:${tr.id}`);
        setSelected({ uid: `local:${tr.id}`, source_kind: "local", id: tr.id, keepSelection: true });
      }
      loadList({ silent: true });
      matrixToast("Local file uploaded; caption extraction started", "ok");
    } catch (err) {
      matrixToast("Upload/extraction failed: " + err.message, "err");
    } finally {
      setUploadBusy(false);
    }
  };

  const jumpToFullTranscriptSettings = () => {
    setQuickSetupOpen(false);
    if (typeof window.openTranscriptSettingsSection === "function") {
      window.openTranscriptSettingsSection();
    } else {
      bridge?.navigate?.("settings", true);
      setTimeout(() => window.CreatorHubWorkbench?.showSection?.("settings", "transcript"), 50);
    }
  };

  const openQuickSetupModal = async () => {
    let s = trMeta;
    try {
      s = await matrixApi("/api/transcripts/settings");
      setTrMeta(s);
    } catch (_) {}
    if (s) {
      const base = String(s.asr_base_url || "").toLowerCase();
      if (s.asr_mode === "subtitle_only" || (!base && s.asr_source === "custom")) {
        setQsScene("no_asr");
      } else if (base.includes("siliconflow.cn")) {
        setQsScene("siliconflow");
      } else if (base.includes("127.0.0.1") || base.includes("localhost")) {
        setQsScene("local");
        setQsLocalBase(s.asr_base_url || "http://127.0.0.1:8000/v1");
      } else {
        setQsScene("groq");
      }
      setQsChannelId(s.llm_channel_id || "");
      setQsModelOverride(s.llm_model_override || "");
      setQsProxyMode(
        s.proxy_mode === "direct" && s.system_proxy_detected ? "system" : (s.proxy_mode || "direct")
      );
      setQsSfKey("");
      setQsGroqKey("");
    }
    setQsTestMsg(null);
    setQuickSetupOpen(true);
  };

  const buildQuickSetupPayload = () => {
    const base = trMeta ? { ...trMeta } : {};
    delete base.presets;
    delete base.ffmpeg_ready;
    delete base.ai_channels;
    delete base.auto_asr_candidate;
    delete base.resolved;
    delete base.asr_api_key_set;
    delete base.llm_api_key_set;

    const oldAsrBase = String(trMeta?.asr_base_url || "").trim();
    let asrMode = "subtitle_only";
    let asrBase = "";
    let asrModel = "FunAudioLLM/SenseVoiceSmall";
    let asrKey = "";
    let proxyMode = qsProxyMode || base.proxy_mode || "direct";

    if (qsScene === "siliconflow") {
      asrMode = "openai_whisper";
      asrBase = "https://api.siliconflow.cn/v1";
      asrModel = "FunAudioLLM/SenseVoiceSmall";
      asrKey = qsSfKey.trim();
    } else if (qsScene === "local") {
      asrMode = "openai_whisper";
      asrBase = qsLocalBase.trim() || "http://127.0.0.1:8000/v1";
      asrModel = "Systran/faster-whisper-small";
      asrKey = "";
    } else if (qsScene === "groq") {
      asrMode = "openai_whisper";
      asrBase = "https://api.groq.com/openai/v1";
      asrModel = "whisper-large-v3-turbo";
      asrKey = qsGroqKey.trim();
      if (proxyMode === "direct") proxyMode = "system";
    }

    const clearAsrKey = Boolean(trMeta?.asr_api_key_set && oldAsrBase && oldAsrBase !== asrBase && !asrKey);

    return {
      ...base,
      asr_mode: asrMode,
      asr_source: "custom",
      asr_base_url: asrBase,
      asr_model: asrModel,
      asr_api_key: asrKey,
      clear_asr_api_key: clearAsrKey,
      llm_enabled: true,
      llm_source: "channel",
      llm_channel_id: qsChannelId || "",
      llm_model_override: qsModelOverride || "",
      llm_api_key: "",
      clear_llm_api_key: false,
      proxy_mode: proxyMode,
    };
  };

  const handleQuickSetupTest = async () => {
    setQsTesting(true);
    setQsTestMsg(null);
    const payload = buildQuickSetupPayload();
    try {
      let res;
      let needRestart = false;
      try {
        res = await matrixApi("/api/transcripts/test-setup", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ settings: payload }),
        });
      } catch (firstErr) {
        if (/Method Not Allowed|Not Found|404|405/i.test(String(firstErr?.message || ""))) {
          needRestart = true;
          if (payload.asr_mode === "subtitle_only" || !payload.asr_base_url) {
            res = { ok: true, detail: "Voice-free API mode ready (restart the CreatorHub backend process to load the latest API)" };
          } else {
            res = await matrixApi("/api/transcripts/test-asr", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ settings: payload }),
            });
          }
        } else {
          throw firstErr;
        }
      }
      const suffix = needRestart ? "(restart the backend process to fully apply all new optimizations)" : "";
      if (res.ok) {
        setQsTestMsg({ ok: true, text: "✓ " + (res.detail || "Check passed") + suffix });
      } else {
        setQsTestMsg({ ok: false, text: "✗ " + (res.error || "Check failed") + suffix });
      }
    } catch (e) {
      setQsTestMsg({ ok: false, text: "✗ " + e.message });
    } finally {
      setQsTesting(false);
    }
  };

  const handleQuickSetupSave = async e => {
    e?.preventDefault?.();
    setQsSaving(true);
    try {
      const saved = await matrixApi("/api/transcripts/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildQuickSetupPayload()),
      });
      setTrMeta(saved);
      setQuickSetupOpen(false);
      window.dispatchEvent(new CustomEvent("creatorhub:transcript-settings:updated", { detail: { from: "quick" } }));
      matrixToast("Copy extraction config saved. You can now click \"Extract Copy\" directly.", "ok", 3500);
    } catch (err) {
      matrixToast("Save failed: " + err.message, "err", 5500);
    } finally {
      setQsSaving(false);
    }
  };

  const openTranscriptSettings = openQuickSetupModal;

  // Assemble playable / viewable slides for Quick-Look right pane
  const mediaSlides = (() => {
    if (!detail) return [];
    if (detail.local_medias?.length) return detail.local_medias;
    if (detail.remote_medias?.length) return detail.remote_medias;
    if (detail.cover_url) return [{ kind: "image", url: detail.cover_url }];
    return [];
  })();

  const activeSlide = mediaSlides[Math.min(slideIdx, Math.max(0, mediaSlides.length - 1))];
  const counts = data.source_counts || {};
  const extUrl = detail ? (detail.source_url || platformExternalWorkUrl(detail.platform, detail.aweme_id)) : "";
  const isTrRunning = Boolean(transcript && ACTIVE_TR_STATES.has(transcript.status));
  const hasTrContent = Boolean(
    transcript && (transcript.polished_text || transcript.raw_transcript || transcript.visual_ocr_text)
  );
  const segments = useMemo(() => (Array.isArray(transcript?.segments) ? transcript.segments : []), [transcript]);
  const structured = transcript?.structured || {};
  const rewriteObj = structured.rewrite || {};
  const presetOptions = useMemo(
    () => presets.map(p => ({ value: p.id, label: p.name, icon: "sparkles" })),
    [presets]
  );

  const pageAllChecked = data.items.length > 0 && data.items.every(it => checkedMap.has(it.uid));
  const listItems = data.items || [];
  const selectedIndex = selected ? listItems.findIndex(it => it.uid === selected.uid) : -1;
  const selectedListItem = selectedIndex >= 0 ? listItems[selectedIndex] : null;
  const hasPrevItem = selectedIndex > 0;
  const hasNextItem = selectedIndex >= 0 && selectedIndex < listItems.length - 1;
  const hasStructuredBreakdown = Boolean(
    structured.summary ||
    structured.hook ||
    structured.pain_points?.length ||
    structured.sections?.length ||
    structured.comment_insights ||
    structured.storyboard?.length ||
    rewriteObj.title ||
    rewriteObj.body
  );
  const commentList = Array.isArray(detail?.comments) ? detail.comments : [];
  const detailMatchesSelected = Boolean(
    detail && selected && `${detail.source_kind}:${detail.id}` === selected.uid
  );
  const headPlatform = detail?.platform || selectedListItem?.platform || "";
  const headPf = PF_MAP[headPlatform] || { name: headPlatform === "generic" ? "Local assets" : headPlatform, color: "#64748b" };
  const headSourceLabel = selectedListItem?.source_label || SOURCE_TABS.find(t => t.key === (detail?.source_kind || selected?.source_kind))?.label || "";
  const headAuthor = selectedListItem?.author_name || "";
  const headTime = selectedListItem?.create_time || selectedListItem?.captured_at || 0;
  const headLikes = detail ? detail.like_count : (selectedListItem?.like_count || 0);
  const headComments = detail ? detail.comment_count : (selectedListItem?.comment_count || 0);
  const breakdownPresets = useMemo(
    () => presets.filter(p => p.id !== "clean_copy"),
    [presets]
  );

  return (
    <div className="mx-media-hub">
      {/* Source Tabs */}
      <div className="mx-source-tabs" role="tablist" aria-label="Switch content source">
        {SOURCE_TABS.map(tab => (
          <button
            key={tab.key}
            type="button"
            role="tab"
            aria-selected={sourceKind === tab.key}
            className={`mx-stab ${sourceKind === tab.key ? "active" : ""}`}
            onClick={() => { setSourceKind(tab.key); setPage(1); }}
          >
            <span>{tab.label}</span>
            <b>{fmtCount(counts[tab.key] || 0)}</b>
          </button>
        ))}
        <span className="mx-kbd-hint">Click a post to open the breakdown workspace · in popup <kbd>←</kbd> / <kbd>→</kbd> Continuous paging · <kbd>Esc</kbd> Back</span>
      </div>

      {/* Filter & View Bar */}
      <div className="mx-acc-toolbar">
        <label className="mx-search-box">
          <Icon name="search" />
          <input
            type="search"
            value={query}
            onChange={e => { setQuery(e.target.value); setPage(1); }}
            placeholder="Search caption keywords / author / monitor note / post ID…"
            aria-label="Search aggregated materials"
          />
        </label>

        {ctx.globalMode && (
          <SelectBox
            value={effectivePf}
            onChange={val => { setPfFilter(val); setPage(1); }}
            ariaLabel="Filter by platform"
            options={[
              { value: "all", label: "All Platforms", icon: "globe" },
              ...PLATFORMS.map(p => ({ value: p.id, label: p.name, dot: p.color })),
            ]}
          />
        )}

        <SelectBox
          value={mediaType}
          onChange={val => { setMediaType(val); setPage(1); }}
          ariaLabel="Filter by media type"
          options={[
            { value: "", label: "All Carriers" },
            { value: "video", label: "Video", icon: "film" },
            { value: "images", label: "Image & text / Gallery", icon: "image" },
          ]}
        />

        <input
          type="number"
          min="0"
          className="mx-num-input"
          value={minLikes}
          onChange={e => { setMinLikes(e.target.value); setPage(1); }}
          placeholder="Minimum like count"
          aria-label="Minimum likes"
        />

        <label className="mx-inline-check">
          <input
            type="checkbox"
            checked={localOnly}
            onChange={e => { setLocalOnly(e.target.checked); setPage(1); }}
          />
          <span>Downloaded only</span>
        </label>

        <label className="mx-inline-check">
          <input
            type="checkbox"
            checked={transcriptOnly}
            onChange={e => { setTranscriptOnly(e.target.checked); setPage(1); }}
          />
          <span>Extracted copy only</span>
        </label>

        <SelectBox
          value={sort}
          onChange={val => { setSort(val); setPage(1); }}
          ariaLabel="Sort by"
          options={[
            { value: "latest", label: "Last scraped into library" },
            { value: "publish_desc", label: "Latest publish time" },
            { value: "likes_desc", label: "Likes: high to low" },
            { value: "comments_desc", label: "Comments: high to low" },
          ]}
        />

        <button type="button" className="ghost sm" onClick={toggleCheckPage} disabled={!data.items.length}>
          {pageAllChecked ? "Deselect this page" : "Select all on this page"}
        </button>

        <button type="button" className="ghost sm" onClick={() => setUploadModalOpen(true)}>
          <Icon name="plus" /><span>Extract captions from local file</span>
        </button>

        <button type="button" className="ghost sm" disabled={exportingXlsx} onClick={() => exportTranscriptsExcel({ selectedOnly: false })}>
          <Icon name="download" /><span>{exportingXlsx ? "Exporting…" : "Export captions sheet"}</span>
        </button>

        <div className="mx-view-seg" role="group" aria-label="Switch layout">
          <button type="button" className={layout === "grid" ? "active" : ""} onClick={() => setLayout("grid")}>
            <Icon name="grid" /><span>Gallery</span>
          </button>
          <button type="button" className={layout === "table" ? "active" : ""} onClick={() => setLayout("table")}>
            <Icon name="list" /><span>Table</span>
          </button>
        </div>
      </div>

      {/* Batch Transcript Action Bar */}
      {checkedMap.size > 0 && (
        <div className="mx-batch-strip" role="region" aria-label="Batch copy extraction toolbar">
          <span className="mx-batch-cnt">Selected <b>{checkedMap.size}</b> assets</span>
          <SelectBox
            value={presetId}
            onChange={setPresetId}
            ariaLabel="Batch analysis preset templates"
            options={presetOptions}
          />
          <button type="button" className="sm" onClick={submitBatchExtract}>
            <Icon name="captions" />Batch extract copy & breakdown
          </button>
          <button type="button" className="ghost sm" disabled={exportingXlsx} onClick={() => exportTranscriptsExcel({ selectedOnly: true })}>
            <Icon name="download" />Export selected captions (.xlsx)
          </button>
          <button type="button" className="ghost sm" onClick={() => setCheckedMap(new Map())}>
            Clear selection
          </button>
        </div>
      )}

      {/* Full-Width Gallery / Table Body */}
      <div className="mx-hub-body">
        {loading && !data.items.length ? (
          <div className="mx-empty-box"><span>{ctx.globalMode ? "Aggregating multi-platform content library…" : `Loading ${pfName} Works library…`}</span></div>
        ) : data.items.length === 0 ? (
          <div className="mx-empty-box">
            <Icon name="image" />
            <b>No matching content records</b>
            <span>Adjust the filters, click "Extract Copy from Local Files" above, or go to "Profile Post Monitoring / Keyword Collection / Link Download" to capture new content.</span>
          </div>
        ) : layout === "grid" ? (
          <div className="mx-gallery-grid">
            {data.items.map(item => {
              const pf = PF_MAP[item.platform] || { short: item.platform === "generic" ? "Local" : item.platform, color: "#64748b" };
              const active = selected?.uid === item.uid || lastViewedUid === item.uid;
              const isChecked = checkedMap.has(item.uid);
              const trSt = item.transcript_status;
              return (
                <article
                  key={item.uid}
                  className={`mx-gcard ${active ? "is-active" : ""}`}
                  onClick={() => openItem(item)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openItem(item); } }}
                >
                  <div className="mx-gcard-cover">
                    <label className="mx-gcard-check" onClick={e => e.stopPropagation()} title="Select for batch caption extraction">
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={e => toggleCheckItem(item, e)}
                        aria-label={`Select work ${item.desc}`}
                      />
                    </label>
                    {item.cover_url ? (
                      <>
                        <img
                          src={safeThumb(item.cover_url)}
                          alt=""
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          onError={e => {
                            e.currentTarget.style.display = "none";
                            if (e.currentTarget.nextElementSibling) e.currentTarget.nextElementSibling.style.display = "";
                          }}
                        />
                        <div className="mx-mini-ph" style={{ display: "none" }}><Icon name={item.media_type === "images" ? "image" : "film"} /></div>
                      </>
                    ) : (item.platform === "twitter" || item.platform === "facebook") && !item.local_ready && item.media_type !== "video" ? (
                      <div className="mx-mini-ph" style={{ padding: "14px", textAlign: "left", alignItems: "flex-start" }}>
                        <span style={{ fontSize: "12.5px", lineHeight: 1.55, color: "var(--fg-2)", display: "-webkit-box", WebkitLineClamp: 5, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
                          {item.desc}
                        </span>
                      </div>
                    ) : (
                      <div className="mx-mini-ph"><Icon name={item.media_type === "images" ? "image" : "film"} /></div>
                    )}
                    <span className="mx-mini-pf" style={{ "--pf-c": pf.color }}>{pf.short}</span>
                    <span className="mx-mini-kind">{(item.platform === "twitter" || item.platform === "facebook") && !item.cover_url && !item.local_ready && item.media_type !== "video" ? "Plain text" : (item.media_type === "images" ? "Gallery" : "Video")}</span>
                    {trSt === "done" ? (
                      <span className="mx-mini-tr done"><Icon name="captions" />Copy extracted</span>
                    ) : ACTIVE_TR_STATES.has(trSt) ? (
                      <span className="mx-mini-tr running">Extracting…</span>
                    ) : item.local_ready ? (
                      <span className="mx-mini-local">Saved locally</span>
                    ) : null}
                  </div>
                  <div className="mx-gcard-body">
                    <p className="mx-gcard-title">{item.desc}</p>
                    <div className="mx-gcard-sub">
                      <span className="mx-src-pill">{item.source_label}</span>
                      <span className="mut" title={item.author_name}>{item.author_name}</span>
                    </div>
                    <div className="mx-gcard-foot">
                      <span>{fmtShortTime(item.create_time || item.captured_at)}</span>
                      <span className="mx-metrics-inline">
                        <b><Icon name="heart" />{fmtCount(item.like_count)}</b>
                        <span><Icon name="msg" />{fmtCount(item.comment_count)}</span>
                      </span>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="table-wrap">
            <table className="mx-dense-table">
              <thead>
                <tr>
                  <th style={{ width: "34px" }}>
                    <input type="checkbox" checked={pageAllChecked} onChange={toggleCheckPage} aria-label="Select all on this page" />
                  </th>
                  <th>Platform / Source</th>
                  <th>Work content</th>
                  <th>Author / Task</th>
                  <th>Engagement metrics</th>
                  <th>Media & caption status</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map(item => {
                  const pf = PF_MAP[item.platform] || { short: item.platform, color: "#64748b" };
                  const active = selected?.uid === item.uid || lastViewedUid === item.uid;
                  const isChecked = checkedMap.has(item.uid);
                  return (
                    <tr
                      key={item.uid}
                      className={active ? "is-selected" : ""}
                      style={{ cursor: "pointer" }}
                      onClick={() => openItem(item)}
                    >
                      <td onClick={e => e.stopPropagation()}>
                        <input type="checkbox" checked={isChecked} onChange={e => toggleCheckItem(item, e)} aria-label="Select this row" />
                      </td>
                      <td>
                        <span className="mx-mini-pf inline" style={{ "--pf-c": pf.color }}>{pf.short}</span>
                        <div className="mut" style={{ fontSize: "11px", marginTop: "2px" }}>{item.source_label}</div>
                      </td>
                      <td style={{ maxWidth: "360px" }}>
                        <div className="mx-clamp-2">{item.desc}</div>
                      </td>
                      <td>{item.author_name}</td>
                      <td>
                        <span className="mx-metrics-inline">
                          <b><Icon name="heart" />{fmtCount(item.like_count)}</b>
                          <span><Icon name="msg" />{fmtCount(item.comment_count)}</span>
                        </span>
                      </td>
                      <td>
                        <div style={{ display: "flex", gap: "5px", flexWrap: "wrap" }}>
                          <span className={`mx-st-pill ${item.local_ready ? "ok" : "muted"}`}>
                            {item.local_ready ? "Saved locally" : (item.download_status === "own" ? "Own works" : "Metadata only")}
                          </span>
                          {item.transcript_status === "done" && (
                            <span className="mx-st-pill tr-ok">Copy extracted</span>
                          )}
                          {ACTIVE_TR_STATES.has(item.transcript_status) && (
                            <span className="mx-st-pill tr-run">Extracting</span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        {data.pages > 1 && (
          <div className="mx-pager">
            <button type="button" className="ghost sm" disabled={page <= 1} onClick={() => setPage(p => Math.max(1, p - 1))}>
              <Icon name="prev" />Previous page
            </button>
            <span className="mut">No. {data.page} / {data.pages} Page · of {fmtCount(data.total)} items</span>
            <button type="button" className="ghost sm" disabled={page >= data.pages} onClick={() => setPage(p => Math.min(data.pages, p + 1))}>
              Next page<Icon name="next" />
            </button>
          </div>
        )}
      </div>

      {/* Wide Two-Column Studio Workbench Modal */}
      {studioOpen && createPortal(
        <div
          className="mx-studio-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Work details & AI breakdown workbench"
          onClick={e => { if (e.target === e.currentTarget) closeStudio(); }}
        >
          <div className="mx-studio-dialog">
            {/* Top Studio Header Bar */}
            <header className="mx-studio-head">
              <div className="mx-studio-head-meta">
                {headPlatform && (
                  <span className="mx-mini-pf inline" style={{ "--pf-c": headPf.color }}>
                    {headPf.name || headPlatform}
                  </span>
                )}
                {headSourceLabel && <span className="mx-src-pill">{headSourceLabel}</span>}
                {headAuthor && <span className="mx-studio-author" title={headAuthor}>{headAuthor}</span>}
                {headTime ? <span className="mut mx-studio-time">{fmtShortTime(headTime)}</span> : null}
                <span className="mx-metrics-inline">
                  <b><Icon name="heart" />{fmtCount(headLikes)}</b>
                  <span><Icon name="msg" />{fmtCount(headComments)}</span>
                </span>
                {detail?.local_file_paths?.length > 0 && (
                  <span className="mx-st-pill ok">Local file ({detail.local_file_paths.length})</span>
                )}
                {detailLoading && (
                  <span className="mx-st-pill tr-run">Loading…</span>
                )}
              </div>

              <div className="mx-studio-head-ctrl">
                {selectedIndex >= 0 && (
                  <div className="mx-studio-nav" role="group" aria-label="Switch between previous/next works">
                    <button
                      type="button"
                      className="ghost sm"
                      disabled={!hasPrevItem}
                      onClick={() => hasPrevItem && openItem(listItems[selectedIndex - 1])}
                      title="Previous post (← or K)"
                    >
                      <Icon name="prev" /><span>Previous</span>
                    </button>
                    <span className="mx-studio-counter">{selectedIndex + 1} / {listItems.length}</span>
                    <button
                      type="button"
                      className="ghost sm"
                      disabled={!hasNextItem}
                      onClick={() => hasNextItem && openItem(listItems[selectedIndex + 1])}
                      title="Next post (→ or J)"
                    >
                      <span>Next item</span><Icon name="next" />
                    </button>
                  </div>
                )}
                <button
                  type="button"
                  className="ghost sm mx-studio-close"
                  onClick={closeStudio}
                  aria-label="Close Workbench"
                  title="Close Workbench (Esc)"
                >
                  <Icon name="x" />
                </button>
              </div>
            </header>

            {/* Studio Main Body */}
            {detailLoading && !detail ? (
              <div className="mx-studio-loading">
                <span>Loading media and copy details…</span>
              </div>
            ) : detail ? (
              <div className={`mx-studio-body ${detailLoading && !detailMatchesSelected ? "is-switching" : ""}`}>
                {/* Left Fixed Media & Origin Column */}
                <section className="mx-studio-left" aria-label="Media playback & original work info">
                  <div className="mx-studio-stage">
                    {activeSlide ? (
                      activeSlide.kind === "video" ? (
                        <video
                          ref={videoRef}
                          key={activeSlide.url}
                          src={activeSlide.url}
                          poster={safeThumb(detail.cover_url)}
                          controls
                          playsInline
                          preload="metadata"
                          onTimeUpdate={e => setVideoTime(e.currentTarget.currentTime || 0)}
                        />
                      ) : (
                        <img
                          key={activeSlide.url}
                          src={activeSlide.url.startsWith("/api/") ? activeSlide.url : safeThumb(activeSlide.url)}
                          alt=""
                          referrerPolicy="no-referrer"
                        />
                      )
                    ) : (
                      <div className="mx-detail-empty"><Icon name="image" /><span>No playable media stream</span></div>
                    )}

                    {mediaSlides.length > 1 && (
                      <div className="mx-slide-bar">
                        <button type="button" className="ghost sm" disabled={slideIdx <= 0} onClick={() => setSlideIdx(i => Math.max(0, i - 1))}>
                          <Icon name="prev" />
                        </button>
                        <span>{slideIdx + 1} / {mediaSlides.length}</span>
                        <button type="button" className="ghost sm" disabled={slideIdx >= mediaSlides.length - 1} onClick={() => setSlideIdx(i => Math.min(mediaSlides.length - 1, i + 1))}>
                          <Icon name="next" />
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="mx-studio-origin">
                    {detail.desc && (
                      <div className="mx-studio-caption-wrap">
                        <div className={`mx-studio-caption ${captionExpanded ? "is-expanded" : ""}`}>
                          {detail.desc}
                        </div>
                        {detail.desc.length > 90 && (
                          <button
                            type="button"
                            className="mx-studio-cap-toggle"
                            onClick={() => setCaptionExpanded(v => !v)}
                          >
                            {captionExpanded ? "Collapse description" : "Expand all descriptions"}
                          </button>
                        )}
                      </div>
                    )}

                    <div className="mx-detail-actions-grid">
                      <button type="button" className="ghost sm" onClick={() => copyText(detail.desc, "Original post description copied")} disabled={!detail.desc}>
                        <Icon name="copy" /><span>Copy description</span>
                      </button>
                      {detail.local_file_paths?.length > 0 && (
                        <button type="button" className="ghost sm" onClick={revealLocal}>
                          <Icon name="folder" /><span>Locate file</span>
                        </button>
                      )}
                      {extUrl && (
                        <a className="mx-btn-link ghost sm" href={extUrl} target="_blank" rel="noopener noreferrer">
                          <Icon name="external" /><span>Original page</span>
                        </a>
                      )}
                      {detail.can_repost && (
                        <button type="button" className="ghost sm" onClick={() => sendToMatrixPublish("original")}>
                          <Icon name="send" /><span>Mass send as-is</span>
                        </button>
                      )}
                    </div>
                  </div>
                </section>

                {/* Right Spacious AI Copywriting, Breakdown & Comments Workbench */}
                <section className="mx-studio-right" aria-label="AI Copywriting & Breakdown Workspace">
                  {/* Pinned Top Controls & Tabs */}
                  <div className="mx-studio-toolbar">
                    <div className="mx-studio-ai-bar">
                      <div className="mx-tr-head-title">
                        <Icon name="captions" />
                        <h4>AI Copywriting & Breakdown</h4>
                        {transcript?.extract_source && (
                          <span className="mx-tr-src-badge">
                            {EXTRACT_SOURCE_LABELS[transcript.extract_source] || transcript.extract_source}
                          </span>
                        )}
                      </div>

                      <div className="mx-studio-ai-controls">
                        <SelectBox
                          value={presetId}
                          onChange={setPresetId}
                          ariaLabel="Select copy analysis preset template"
                          options={presetOptions}
                        />
                        <button
                          type="button"
                          className="sm"
                          disabled={extractBusy || isTrRunning}
                          onClick={() => (hasTrContent ? triggerReanalyze() : triggerExtract(detail.source_kind, detail.id))}
                          title={hasTrContent ? "Reuse extracted text and re-run AI breakdown with the selected preset (0 voice cost)" : "Start extracting copy and run AI breakdown"}
                        >
                          <Icon name={hasTrContent ? "sparkles" : "captions"} />
                          <span>{isTrRunning ? "Extracting…" : (hasTrContent ? "Re-parse with a different template" : "One-click extract")}</span>
                        </button>
                        {hasTrContent && (
                          <button
                            type="button"
                            className="ghost sm mx-icon-sq-btn"
                            disabled={extractBusy || isTrRunning}
                            onClick={() => triggerExtract(detail.source_kind, detail.id, { forceAsr: true })}
                            title="Re-extract media subtitles/audio and visuals"
                            aria-label="Re-extract media"
                          >
                            <Icon name="refresh" />
                          </button>
                        )}
                        <button
                          type="button"
                          className="ghost sm mx-tr-cfg-btn"
                          onClick={openQuickSetupModal}
                          title="Lightning-fast setup of voice and AI breakdown models"
                        >
                          <Icon name="settings" />
                          <span>API configuration</span>
                        </button>
                      </div>
                    </div>

                    {/* 4-Tab Primary Navigation */}
                    <div className="mx-studio-tabs" role="tablist" aria-label="Workspace view toggle">
                      <button
                        type="button"
                        role="tab"
                        aria-selected={trTab === "polished"}
                        className={trTab === "polished" ? "active" : ""}
                        onClick={() => setTrTab("polished")}
                      >
                        <span>Proofread copy</span>
                        {polishedDirty && <em className="mx-studio-dirty-dot" title="Unsaved changes" />}
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={trTab === "segments"}
                        className={trTab === "segments" ? "active" : ""}
                        onClick={() => setTrTab("segments")}
                      >
                        <span>{segments.length > 0 ? "Transcript" : (transcript?.visual_ocr_text ? "On-screen text" : "Original draft")}</span>
                        {segments.length > 0 && <b className="mx-studio-tab-cnt">{segments.length}</b>}
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={trTab === "breakdown"}
                        className={trTab === "breakdown" ? "active" : ""}
                        onClick={() => setTrTab("breakdown")}
                      >
                        <span>AI Breakdown</span>
                        {hasStructuredBreakdown && <span className="mx-studio-tab-dot" aria-hidden="true" />}
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={trTab === "comments"}
                        className={trTab === "comments" ? "active" : ""}
                        onClick={() => setTrTab("comments")}
                      >
                        <span>Top-liked comments</span>
                        {commentList.length > 0 && <b className="mx-studio-tab-cnt">{commentList.length}</b>}
                      </button>
                    </div>
                  </div>

                  {/* Live Extraction Progress / Error Banner */}
                  {(isTrRunning || (!isTrRunning && transcript?.status === "failed")) && (
                    <div className="mx-studio-status-slot">
                      {isTrRunning && (
                        <div className="mx-tr-prog-box" role="status" aria-live="polite">
                          <div className="mx-tr-prog-top">
                            <b>{liveProgress?.phase_label || (transcript?.status === "analyzing" ? "Running AI deep breakdown…" : "Quickly sampling media and recognizing content…")}</b>
                            <button type="button" className="ghost sm danger" onClick={cancelRunningTranscript}>Cancel</button>
                          </div>
                          <div className={`progress-track is-compact ${liveProgress?.percent != null ? "" : "is-indeterminate"}`}>
                            <div className="progress-fill" style={liveProgress?.percent != null ? { width: `${Math.min(100, Math.max(3, liveProgress.percent))}%` } : undefined} />
                          </div>
                        </div>
                      )}

                      {!isTrRunning && transcript?.status === "failed" && (
                        <div className="mx-tr-err-box" role="alert">
                          <div className="mx-tr-err-msg">
                            <Icon name="alert" />
                            <span>{transcript.error || "Extraction incomplete. Check the media file or model API settings."}</span>
                          </div>
                          <div className="mx-tr-err-actions">
                            <button type="button" className="sm" onClick={() => triggerExtract(detail.source_kind, detail.id, { forceAsr: true })}>
                              <Icon name="refresh" /><span>Retry now</span>
                            </button>
                            <button type="button" className="ghost sm" onClick={openQuickSetupModal}>
                              <Icon name="settings" /><span>Check configuration</span>
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Single-Scroll Spacious Reading & Editing Canvas */}
                  <div className="mx-studio-canvas">
                    {trTab === "comments" ? (
                      commentList.length > 0 ? (
                        <div className="mx-studio-pane">
                          <div className="mx-tr-hint-row">
                            <span className="mut">Aggregated local top-liked comments {commentList.length} items (the AI viral breakdown automatically matches audience pain points)</span>
                            <button
                              type="button"
                              className="ghost sm"
                              onClick={() => {
                                const text = commentList
                                  .map(c => `${c.user_nickname}${c.ip_label ? `(${c.ip_label})` : ""} [${fmtCount(c.like_count)}Likes]: ${c.text}`)
                                  .join("\n");
                                copyText(text, `Copied all ${commentList.length} comments`);
                              }}
                            >
                              <Icon name="copy" /><span>Copy all comments</span>
                            </button>
                          </div>
                          <div className="mx-studio-cmt-list">
                            {commentList.map(c => (
                              <div key={c.id} className="mx-studio-cmt-row">
                                <div className="mx-cmt-top">
                                  <b>{c.user_nickname}</b>
                                  {c.ip_label && <span className="mut">· {c.ip_label}</span>}
                                  <span className="mx-cmt-like"><Icon name="heart" />{fmtCount(c.like_count)}</span>
                                </div>
                                <p>{c.is_reply ? "↳ " : ""}{c.text}</p>
                              </div>
                            ))}
                          </div>
                        </div>
                      ) : (
                        <div className="mx-studio-empty-cta">
                          <Icon name="msg" />
                          <b>No local comment details yet</b>
                          <p>Comments scraped from this post will be aggregated here automatically and factored into the audience-interest analysis when running the AI viral post breakdown.</p>
                        </div>
                      )
                    ) : !hasTrContent ? (
                      <div className="mx-studio-empty-cta">
                        <Icon name="captions" />
                        <b>{isTrRunning ? "Extracting copy and AI breakdown…" : "Captions for this post have not been extracted yet"}</b>
                        <p>
                          {isTrRunning
                            ? "When done, the refined clean caption, a seekable timestamped verbatim transcript, and a structured breakdown report will appear automatically; you can also switch to “Top Comments” first to browse engagement."
                            : "Supports direct native subtitle reading (zero cost), high-speed ASR speech transcription, and on-screen text recognition; after extraction, switch templates anytime to re-analyze repeatedly."}
                        </p>
                        {!isTrRunning && (
                          <div className="mx-studio-empty-actions">
                            <button
                              type="button"
                              disabled={extractBusy}
                              onClick={() => triggerExtract(detail.source_kind, detail.id)}
                            >
                              <Icon name="captions" /><span>One-click extract copy</span>
                            </button>
                            <button type="button" className="ghost" onClick={openQuickSetupModal}>
                              <Icon name="settings" /><span>Voice & Model Configuration</span>
                            </button>
                          </div>
                        )}
                      </div>
                    ) : trTab === "polished" ? (
                      /* Tab 1: Full-Canvas Editable Polished Copy */
                      <div className="mx-studio-editor-wrap">
                        <div className="mx-tr-pane-actions">
                          <span className="mut" style={{ fontSize: "12px" }}>
                            Total {editedPolished.length} characters
                            {transcript.sidecar_md_path ? " · Local .md auto-synced" : ""}
                            {polishedDirty ? " · Unsaved changes" : ""}
                          </span>
                          <div style={{ display: "flex", gap: "8px", marginLeft: "auto" }}>
                            {polishedDirty && (
                              <button type="button" className="sm" disabled={savingPolished} onClick={saveEditedPolished}>
                                <Icon name="save" /><span>{savingPolished ? "Saving…" : "Save changes"}</span>
                              </button>
                            )}
                            <button type="button" className="ghost sm" onClick={() => copyText(editedPolished, "Proofread copy copied")}>
                              <Icon name="copy" /><span>Copy caption</span>
                            </button>
                          </div>
                        </div>
                        <textarea
                          className="mx-studio-editor"
                          value={editedPolished}
                          onChange={e => { setEditedPolished(e.target.value); setPolishedDirty(true); }}
                          placeholder="Proofread voiceover/image-text plain copy — fine-tune and save online…"
                          aria-label="Proofread copy editor"
                        />
                      </div>
                    ) : trTab === "segments" ? (() => {
                      /* Tab 2: Interactive Timestamped Segments & Visual OCR */
                      const cleanOcr = String(transcript.visual_ocr_text || "")
                        .replace(/^#{1,4}\s*/gm, "【")
                        .replace(/^【(.+)$/gm, (_, rest) => (rest.includes("】") ? `【${rest}` : `【${rest.trim()}】`))
                        .replace(/\*\*(.*?)\*\*/g, "$1")
                        .trim();
                      return (
                        <div className="mx-studio-pane">
                          {segments.length > 0 ? (
                            <>
                              <div className="mx-tr-hint-row">
                                <span className="mut">
                                  Click any timestamp to instantly jump the video on the left to that point{/sensevoice|mini-transcribe/i.test(transcript.asr_model || "") ? "(speech rate auto-synced to track)" : ""}
                                </span>
                                <button type="button" className="ghost sm" onClick={() => copyText(transcript.raw_transcript, "Transcript copied")}>
                                  <Icon name="copy" /><span>Copy full text</span>
                                </button>
                              </div>
                              <div className="mx-studio-seg-list">
                                {segments.map((seg, idx) => {
                                  const st = Number(seg.start || 0);
                                  const ed = Number(seg.end || st + 2);
                                  const isCurrent = videoTime >= st && videoTime < ed && videoTime > 0;
                                  return (
                                    <div
                                      key={idx}
                                      className={`mx-tr-seg-item mx-studio-seg-item ${isCurrent ? "is-current" : ""}`}
                                      onClick={() => seekVideoTo(st)}
                                      role="button"
                                      tabIndex={0}
                                      onKeyDown={e => { if (e.key === "Enter") seekVideoTo(st); }}
                                    >
                                      <span className="mx-tr-time"><Icon name="play" />{fmtClock(st)}</span>
                                      <span className="mx-tr-seg-txt">{seg.text}</span>
                                    </div>
                                  );
                                })}
                              </div>
                              {cleanOcr && (
                                <details className="mx-tr-ocr-details">
                                  <summary>Add recognized on-screen text</summary>
                                  <div className="mx-tr-ocr-body">
                                    <pre>{cleanOcr}</pre>
                                  </div>
                                </details>
                              )}
                            </>
                          ) : cleanOcr ? (
                            <div className="mx-tr-ocr-clean-card">
                              <div className="mx-tr-hint-row">
                                <span className="mut">Keyframe on-screen text and visual key points</span>
                                <button type="button" className="ghost sm" onClick={() => copyText(cleanOcr, "On-screen text copied")}>
                                  <Icon name="copy" /><span>Copy content</span>
                                </button>
                              </div>
                              <div className="mx-studio-raw-box">
                                <pre>{cleanOcr}</pre>
                              </div>
                            </div>
                          ) : transcript.raw_transcript ? (
                            <div className="mx-studio-raw-box">
                              <pre>{transcript.raw_transcript}</pre>
                            </div>
                          ) : (
                            <div className="mx-studio-empty-cta">
                              <Icon name="captions" />
                              <b>No segmented transcript yet</b>
                              <p>No timeline segments generated for this asset; see "Refined Copy" or "AI Breakdown" directly.</p>
                            </div>
                          )}
                        </div>
                      );
                    })() : (
                      /* Tab 3: Spacious Structured AI Breakdown / Storyboard / Rewrite */
                      <div className="mx-studio-breakdown">
                        {structured.summary && (
                          <div className="mx-tr-card mx-studio-card">
                            <b>Core summary</b>
                            <p>{structured.summary}</p>
                            {Array.isArray(structured.keywords) && structured.keywords.length > 0 && (
                              <div className="mx-tr-kws">
                                {structured.keywords.map((kw, i) => <span key={i}>#{kw}</span>)}
                              </div>
                            )}
                          </div>
                        )}

                        {structured.hook && (
                          <div className="mx-tr-card mx-studio-card accent">
                            <b>Golden first-3-second hook (Hook)</b>
                            <p>{structured.hook}</p>
                          </div>
                        )}

                        {Array.isArray(structured.pain_points) && structured.pain_points.length > 0 && (
                          <div className="mx-tr-card mx-studio-card">
                            <b>Key pain points and standout value points</b>
                            <ul>
                              {structured.pain_points.map((pt, i) => <li key={i}>{pt}</li>)}
                            </ul>
                          </div>
                        )}

                        {Array.isArray(structured.sections) && structured.sections.map((sec, i) => (
                          <div key={i} className="mx-tr-card mx-studio-card">
                            <b>{sec.title}</b>
                            <p style={{ whiteSpace: "pre-wrap" }}>{sec.content}</p>
                          </div>
                        ))}

                        {structured.comment_insights && (
                          <div className="mx-tr-card mx-studio-card">
                            <b>Comment-section audience focus comparison</b>
                            <p style={{ whiteSpace: "pre-wrap" }}>{structured.comment_insights}</p>
                          </div>
                        )}

                        {Array.isArray(structured.storyboard) && structured.storyboard.length > 0 && (
                          <div className="mx-tr-card mx-studio-card">
                            <b>Storyboard word-for-word script table (click a timestamp to sync the player on the left)</b>
                            <div className="mx-tr-sb-wrap">
                              <table className="mx-tr-sb-table mx-studio-sb-table">
                                <thead>
                                  <tr>
                                    <th style={{ width: "92px" }}>Time</th>
                                    <th style={{ width: "24%" }}>Visuals / Stylized text</th>
                                    <th style={{ width: "44%" }}>Voiceover script</th>
                                    <th>Editing suggestions</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {structured.storyboard.map((row, idx) => {
                                    const startSec = parseStartSecondsFromRange(row.time);
                                    return (
                                      <tr key={idx}>
                                        <td>
                                          {startSec !== null ? (
                                            <button type="button" className="mx-tr-time-btn" onClick={() => seekVideoTo(startSec)}>
                                              {row.time}
                                            </button>
                                          ) : (
                                            <span>{row.time}</span>
                                          )}
                                        </td>
                                        <td>{row.visual}</td>
                                        <td>{row.lines}</td>
                                        <td className="mut">{row.notes}</td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        )}

                        {(rewriteObj.title || rewriteObj.body) && (
                          <div className="mx-tr-card mx-studio-card mx-tr-rw-box">
                            <div className="mx-tr-rw-head">
                              <b>Cross-platform derivative rewrite output</b>
                              <div style={{ display: "flex", gap: "6px" }}>
                                <button
                                  type="button"
                                  className="ghost sm"
                                  onClick={() => {
                                    const full = [
                                      rewriteObj.title,
                                      rewriteObj.body,
                                      Array.isArray(rewriteObj.topics) && rewriteObj.topics.length
                                        ? rewriteObj.topics.map(t => `#${t}`).join(" ")
                                        : "",
                                    ].filter(Boolean).join("\n\n");
                                    copyText(full, "Remix title + body + hashtags copied");
                                  }}
                                >
                                  <Icon name="copy" />Copy full set
                                </button>
                                <button type="button" className="sm" onClick={() => sendToMatrixPublish("rewrite")}>
                                  <Icon name="send" />Use this rewrite for mass sending
                                </button>
                              </div>
                            </div>
                            {rewriteObj.title && <div className="mx-tr-rw-title">Title:{rewriteObj.title}</div>}
                            {rewriteObj.body && <p style={{ whiteSpace: "pre-wrap" }}>{rewriteObj.body}</p>}
                            {Array.isArray(rewriteObj.topics) && rewriteObj.topics.length > 0 && (
                              <div className="mx-tr-kws">
                                {rewriteObj.topics.map((t, i) => <span key={i}>#{t}</span>)}
                              </div>
                            )}
                          </div>
                        )}

                        {!hasStructuredBreakdown && (
                          <div className="mx-studio-empty-cta">
                            <Icon name="sparkles" />
                            <b>No structured AI breakdown generated yet</b>
                            <p>Reused this voice transcription cache (0 voice cost); select any template below to instantly generate an in-depth breakdown report:</p>
                            <div className="mx-studio-empty-actions">
                              {breakdownPresets.map(p => (
                                <button
                                  key={p.id}
                                  type="button"
                                  className="ghost sm"
                                  disabled={extractBusy || isTrRunning}
                                  onClick={() => triggerReanalyze(p.id)}
                                >
                                  <Icon name="sparkles" /><span>{p.name}</span>
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Pinned Studio Footer Bar */}
                  <div className="mx-studio-footer">
                    {showPromptBox && (
                      <div className="mx-tr-extra-prompt">
                        <input
                          type="text"
                          value={extraInstruction}
                          onChange={e => setExtraInstruction(e.target.value)}
                          onKeyDown={e => {
                            if (e.key === "Enter" && hasTrContent && !extractBusy && !isTrRunning) {
                              e.preventDefault();
                              triggerReanalyze();
                            }
                          }}
                          placeholder="Enter additional requirements (e.g. 'Rewrite in Xiaohongshu seeding tone, under 200 characters'), press Enter or click 'Switch Template & Parse' above…"
                        />
                      </div>
                    )}

                    <div className="mx-tr-footer-bar">
                      {hasTrContent ? (
                        <div className="mx-tr-export-pills" role="group" aria-label="Export format">
                          <span className="mut">Export</span>
                          <button type="button" className="ghost sm" onClick={() => exportSingleFormat("txt")}>TXT</button>
                          <button type="button" className="ghost sm" onClick={() => exportSingleFormat("srt")}>SRT</button>
                          <button type="button" className="ghost sm" onClick={() => exportSingleFormat("md")}>MD</button>
                          <button type="button" className="ghost sm" onClick={() => exportSingleFormat("json")}>JSON</button>
                        </div>
                      ) : (
                        <span className="mut" style={{ fontSize: "12px" }}>Once extraction completes, export as TXT / SRT / MD / JSON</span>
                      )}

                      <div className="mx-tr-footer-cta">
                        <button
                          type="button"
                          className="ghost sm"
                          onClick={() => setShowPromptBox(v => !v)}
                          title="Add custom supplementary breakdown instructions"
                        >
                          {showPromptBox ? "Collapse prompt" : "+Command"}
                        </button>
                        {hasTrContent ? (
                          <button type="button" className="sm" onClick={() => sendToMatrixPublish("transcript")}>
                            <Icon name="send" /><span>Add to bulk send</span>
                          </button>
                        ) : detail.can_repost ? (
                          <button type="button" className="sm" onClick={() => sendToMatrixPublish("original")}>
                            <Icon name="send" /><span>Mass send as-is</span>
                          </button>
                        ) : null}
                      </div>
                    </div>
                  </div>
                </section>
              </div>
            ) : (
              <div className="mx-studio-loading">
                <span>Details for this post not found. Switch to another post and try again.</span>
              </div>
            )}
          </div>
        </div>,
        document.body
      )}

      {/* Local Media Upload for Transcript Modal */}
      {uploadModalOpen && createPortal(
        <div className="mx-modal-backdrop" role="dialog" aria-modal="true" aria-label="Upload local file to extract copy" onClick={e => { if (e.target === e.currentTarget && !uploadBusy) setUploadModalOpen(false); }}>
          <form className="mx-modal-card" onSubmit={submitLocalUploadExtract}>
            <div className="mx-modal-head">
              <h3>Local audio/video / gallery caption extraction</h3>
              <button type="button" className="ghost sm" disabled={uploadBusy} onClick={() => setUploadModalOpen(false)} aria-label="Close">
                <Icon name="x" />
              </button>
            </div>
            <div className="stack">
              <div className="form-field">
                <label>Select local video, audio, or multiple images for an image-text post</label>
                <label className="mx-file-drop">
                  <input
                    type="file"
                    multiple
                    accept="video/*,audio/*,image/*"
                    onChange={e => setUploadFiles(Array.from(e.target.files || []))}
                  />
                  <Icon name="download" />
                  <span>{uploadFiles.length ? `Selected ${uploadFiles.length} files (${uploadFiles.map(f => f.name).join("、").slice(0, 46)}）` : "Click to select local files such as MP4 / MOV / MP3 / M4A / JPG / PNG"}</span>
                </label>
              </div>
              <div className="form-grid">
                <div className="form-field">
                  <label>Note title (optional)</label>
                  <input
                    type="text"
                    value={uploadTitle}
                    onChange={e => setUploadTitle(e.target.value)}
                    placeholder="Leave blank to use the file name by default"
                  />
                </div>
                <div className="form-field">
                  <label>AI Breakdown Presets</label>
                  <SelectBox
                    full
                    value={uploadPreset}
                    onChange={setUploadPreset}
                    ariaLabel="Select breakdown preset"
                    options={presetOptions}
                  />
                </div>
              </div>
            </div>
            <div className="mx-modal-foot">
              <button type="button" className="ghost" disabled={uploadBusy} onClick={() => setUploadModalOpen(false)}>Cancel</button>
              <button type="submit" disabled={uploadBusy || !uploadFiles.length}>
                <Icon name="captions" /><span>{uploadBusy ? "Uploading and submitting…" : "Upload and start extraction"}</span>
              </button>
            </div>
          </form>
        </div>,
        document.body
      )}

      {/* Quick setup wizard modal without redirect */}
      {quickSetupOpen && (() => {
        const chList = trMeta?.ai_channels?.channels || [];
        const activeChId = trMeta?.ai_channels?.active_channel_id || "default";
        const curCh = chList.find(c => c.id === (qsChannelId || activeChId)) || chList[0] || null;
        const llmModels = curCh?.llm_models || [];
        const exCount = curCh?.excluded_count || 0;
        const recModel = curCh?.recommended_llm_model || curCh?.model || "";
        const sfKeySaved = Boolean(trMeta?.asr_api_key_set && String(trMeta?.asr_base_url || "").includes("siliconflow.cn"));
        const groqKeySaved = Boolean(trMeta?.asr_api_key_set && String(trMeta?.asr_base_url || "").includes("groq.com"));

        return createPortal(
          <div className="mx-modal-backdrop" role="dialog" aria-modal="true" aria-label="Copy extraction quick setup" onClick={e => { if (e.target === e.currentTarget && !qsSaving) setQuickSetupOpen(false); }}>
            <form className="mx-modal-card mx-quick-setup-modal" onSubmit={handleQuickSetupSave}>
              <div className="mx-modal-head">
                <h3><Icon name="captions" /> Copy extraction quick setup (ready to use after selection)</h3>
                <button type="button" className="ghost sm" disabled={qsSaving} onClick={() => setQuickSetupOpen(false)} aria-label="Close">
                  <Icon name="x" />
                </button>
              </div>
              <div className="stack" style={{ gap: "12px" }}>
                <div className="form-field" style={{ margin: 0 }}>
                  <label>1. Select voice extraction method</label>
                  <div className="tr-scene-grid is-compact">
                    <button type="button" className={`tr-scene-card ${qsScene === "no_asr" ? "active" : ""}`} onClick={() => setQsScene("no_asr")}>
                      <div className="tr-scene-top"><b>✨ Use existing AI channels only</b><span className="tr-scene-badge ok">No key setup required</span></div>
                      <p>Reads native subtitles directly + visual extraction of on-screen hard subtitles/image-text; 0 extra keys, ready to use immediately</p>
                    </button>
                    <button type="button" className={`tr-scene-card ${qsScene === "siliconflow" ? "active" : ""}`} onClick={() => setQsScene("siliconflow")}>
                      <div className="tr-scene-top"><b>🎙️ SiliconFlow voice</b><span className="tr-scene-badge accent">Domestic voiceover</span></div>
                      <p>Built-in SenseVoice high-speed Chinese transcription; just paste 1 SiliconFlow Key</p>
                    </button>
                    <button type="button" className={`tr-scene-card ${qsScene === "local" ? "active" : ""}`} onClick={() => setQsScene("local")}>
                      <div className="tr-scene-top"><b>💻 Local offline service</b><span className="tr-scene-badge">Free, no key required</span></div>
                      <p>Connect to a local faster-whisper / whisper.cpp port on this machine</p>
                    </button>
                    <button type="button" className={`tr-scene-card ${qsScene === "groq" ? "active" : ""}`} onClick={() => setQsScene("groq")}>
                      <div className="tr-scene-top"><b>🌐 Groq Whisper</b><span className="tr-scene-badge">Overseas Express</span></div>
                      <p>Use Groq Whisper-Large-V3-Turbo for high-speed speech transcription</p>
                    </button>
                  </div>
                </div>

                {qsScene === "siliconflow" && (
                  <div className="form-field" style={{ margin: 0 }}>
                    <label>Paste SiliconFlow API Key</label>
                    <input
                      type="password"
                      value={qsSfKey}
                      onChange={e => setQsSfKey(e.target.value)}
                      placeholder={sfKeySaved ? "✓ Key saved (leave blank to keep unchanged)" : "Paste sk-... key"}
                    />
                  </div>
                )}

                {qsScene === "local" && (
                  <div className="form-field" style={{ margin: 0 }}>
                    <label>Local speech service address (no API Key required)</label>
                    <input
                      type="url"
                      value={qsLocalBase}
                      onChange={e => setQsLocalBase(e.target.value)}
                      placeholder="http://127.0.0.1:8000/v1"
                    />
                  </div>
                )}

                {qsScene === "groq" && (
                  <div className="form-field" style={{ margin: 0 }}>
                    <label>Paste Groq API Key</label>
                    <input
                      type="password"
                      value={qsGroqKey}
                      onChange={e => setQsGroqKey(e.target.value)}
                      placeholder={groqKeySaved ? "✓ Key saved (leave blank to keep unchanged)" : "Paste gsk_... key"}
                    />
                  </div>
                )}

                <div className="form-grid" style={{ margin: 0 }}>
                  <div className="form-field" style={{ margin: 0 }}>
                    <label>2. AI breakdown shared channels</label>
                    <SelectBox
                      full
                      value={qsChannelId}
                      onChange={val => { setQsChannelId(val); setQsModelOverride(""); }}
                      ariaLabel="Select shared model channel"
                      options={[
                        { value: "", label: `Follow current active channel ${curCh ? `（${curCh.display_name}）` : ""}` },
                        ...chList.map(c => ({ value: c.id, label: `${c.display_name} · ${c.recommended_llm_model || c.model || "No model selected"}` })),
                      ]}
                    />
                  </div>
                  <div className="form-field" style={{ margin: 0 }}>
                    <label>Select breakdown model{exCount > 0 ? `(filtered out ${exCount} image/dedicated models)` : ""}</label>
                    <SelectBox
                      full
                      value={qsModelOverride}
                      onChange={setQsModelOverride}
                      ariaLabel="Select breakdown model"
                      options={[
                        { value: "", label: `Auto-recommended (${recModel || "Channel default"}）` },
                        ...llmModels.map(m => ({
                          value: m.id,
                          label: `${m.id}${m.vision_likely ? " · Vision" : ""}`,
                        })),
                      ]}
                    />
                  </div>
                </div>

                <div className="form-field" style={{ margin: 0 }}>
                  <label>3. Network access method</label>
                  <SelectBox
                    full
                    value={qsProxyMode}
                    onChange={setQsProxyMode}
                    ariaLabel="Select network access method"
                    options={[
                      {
                        value: "system",
                        label: trMeta?.system_proxy_detected
                          ? `Follow local system proxy (detected ${trMeta.system_proxy_detected}, recommended)`
                          : "Follow local system proxy (required when Clash/v2ray is enabled)",
                      },
                      { value: "direct", label: "Direct connection (select when no proxy software is running)" },
                    ]}
                  />
                </div>

                {qsTestMsg && (
                  <div className="ai-test-result" data-tone={qsTestMsg.ok ? "ok" : "err"} style={{ margin: 0 }}>
                    {qsTestMsg.text}
                  </div>
                )}
              </div>
              <div className="mx-modal-foot" style={{ justifyContent: "space-between" }}>
                <button type="button" className="ghost sm" onClick={jumpToFullTranscriptSettings}>
                  Open full advanced settings →
                </button>
                <div style={{ display: "flex", gap: "8px" }}>
                  <button type="button" className="ghost" disabled={qsTesting || qsSaving} onClick={handleQuickSetupTest}>
                    <Icon name="bolt" /><span>{qsTesting ? "Detecting…" : "One-click check"}</span>
                  </button>
                  <button type="submit" disabled={qsSaving}>
                    <Icon name="check" /><span>{qsSaving ? "Saving…" : "Save & apply"}</span>
                  </button>
                </div>
              </div>
            </form>
          </div>,
          document.body
        );
      })()}
    </div>
  );
}
