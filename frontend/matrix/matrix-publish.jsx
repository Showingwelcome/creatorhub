import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { Icon, SelectBox } from "../ui/primitives";
import {
  PLATFORMS,
  PF_MAP,
  ROLE_META,
  matrixApi,
  matrixToast,
} from "./constants";

export function MatrixBatchPublisher({ ctx }) {
  const [accounts, setAccounts] = useState([]);
  const [groups, setGroups] = useState([]);
  const [selectedAccIds, setSelectedAccIds] = useState(() => new Set(window.__chPublishPresetAccounts || []));
  const [mediaType, setMediaType] = useState("video");
  const [uploadedFiles, setUploadedFiles] = useState([]); // [{ path, name }]
  const [coverFile, setCoverFile] = useState(null); // { path, name, previewUrl }
  const [uploadingCover, setUploadingCover] = useState(false);
  const [publishAction, setPublishAction] = useState("publish"); // publish | draft
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(null); // { percent, loaded, total, speedBps, etaSeconds }
  const uploadAbortRef = useRef(null);
  const [submitting, setSubmitting] = useState(false);

  const [title, setTitle] = useState("");
  const [desc, setDesc] = useState("");
  const [topics, setTopics] = useState("");
  const [scheduledAt, setScheduledAt] = useState("");
  const [staggerMinutes, setStaggerMinutes] = useState("10");
  const [sourceMeta, setSourceMeta] = useState({ source_platform: "", source_content_id: null });
  const [overrides, setOverrides] = useState({}); // { [platform]: { title, visibility } }

  const loadAccounts = useCallback(async () => {
    try {
      const res = await matrixApi("/api/matrix/accounts");
      setAccounts(Array.isArray(res.items) ? res.items : []);
      setGroups(Array.isArray(res.groups) ? res.groups : []);
    } catch (_) {}
  }, []);

  useEffect(() => {
    loadAccounts();
    const applyPreset = preset => {
      if (!preset) return;
      if (Array.isArray(preset.accountIds)) {
        setSelectedAccIds(new Set(preset.accountIds));
      }
      if (preset.media_paths?.length) {
        setMediaType(preset.media_type === "images" ? "images" : "video");
        setUploadedFiles(preset.media_paths.map(p => ({ path: p, name: String(p).split(/[\\/]/).pop() || p })));
      }
      if (preset.title !== undefined) setTitle(preset.title);
      if (preset.desc !== undefined) setDesc(preset.desc);
      if (preset.topics !== undefined) setTopics(preset.topics);
      if (preset.source_platform !== undefined || preset.source_content_id !== undefined) {
        setSourceMeta({
          source_platform: preset.source_platform || "",
          source_content_id: preset.source_content_id || null,
        });
      }
    };
    if (window.__chPublishPresetAccounts) {
      applyPreset({ accountIds: window.__chPublishPresetAccounts });
      window.__chPublishPresetAccounts = null;
    }
    if (window.__chPublishMediaPreset) {
      applyPreset(window.__chPublishMediaPreset);
      window.__chPublishMediaPreset = null;
    }
    const onPreset = e => applyPreset(e.detail);
    const onRefresh = () => loadAccounts();
    window.addEventListener("creatorhub:publish-preset", onPreset);
    window.addEventListener("creatorhub:matrix:refresh", onRefresh);
    return () => {
      window.removeEventListener("creatorhub:publish-preset", onPreset);
      window.removeEventListener("creatorhub:matrix:refresh", onRefresh);
    };
  }, [loadAccounts]);

  const pfMeta = PF_MAP[ctx.platform] || PLATFORMS[0];
  const pfName = pfMeta.name;
  const videoOnlyPlatform = !ctx.globalMode && (ctx.platform === "tiktok" || ctx.platform === "youtube");

  const scopedAccounts = useMemo(
    () => (ctx.globalMode ? accounts : accounts.filter(a => a.platform === ctx.platform)),
    [accounts, ctx.globalMode, ctx.platform]
  );

  const scopedGroups = useMemo(() => {
    if (ctx.globalMode) return groups;
    const used = new Set(scopedAccounts.map(a => a.group_name).filter(Boolean));
    return groups.filter(g => used.has(g.name));
  }, [groups, scopedAccounts, ctx.globalMode]);

  useEffect(() => {
    if (videoOnlyPlatform && mediaType !== "video") {
      setMediaType("video");
      setUploadedFiles([]);
    }
  }, [videoOnlyPlatform, mediaType]);

  useEffect(() => {
    if (ctx.globalMode || !accounts.length) return;
    const allowedIds = new Set(scopedAccounts.map(a => a.id));
    setSelectedAccIds(prev => {
      if (!prev.size) return prev;
      let changed = false;
      const next = new Set();
      prev.forEach(id => {
        if (allowedIds.has(id)) next.add(id);
        else changed = true;
      });
      return changed ? next : prev;
    });
  }, [ctx.globalMode, ctx.platform, accounts.length, scopedAccounts]);

  const toggleAcc = id => {
    setSelectedAccIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const selectByGroup = groupName => {
    const matching = scopedAccounts.filter(a => a.group_name === groupName && a.status !== "invalid").map(a => a.id);
    if (!matching.length) {
      matrixToast("No online accounts available in this group", "info");
      return;
    }
    setSelectedAccIds(prev => {
      const next = new Set(prev);
      const allIn = matching.every(id => next.has(id));
      matching.forEach(id => { if (allIn) next.delete(id); else next.add(id); });
      return next;
    });
  };

  const selectAllPublishRoles = () => {
    const ids = scopedAccounts.filter(a => a.status !== "invalid" && a.account_role === "publish").map(a => a.id);
    if (!ids.length) {
      const fallback = scopedAccounts.filter(a => a.status !== "invalid" && a.account_role !== "crawler").map(a => a.id);
      setSelectedAccIds(new Set(fallback));
      return;
    }
    setSelectedAccIds(new Set(ids));
  };

  const handleFileChange = async e => {
    const rawFiles = Array.from(e.target.files || []);
    if (!rawFiles.length) return;
    setUploading(true);
    const totalBytes = rawFiles.reduce((s, f) => s + (f.size || 0), 0);
    setUploadProgress({ loaded: 0, total: totalBytes, percent: 0, speedBps: 0, etaSeconds: null });
    const controller = new AbortController();
    uploadAbortRef.current = controller;
    try {
      const fd = new FormData();
      rawFiles.forEach(f => fd.append("files", f));
      const res = typeof window.apiUploadWithProgress === "function"
        ? await window.apiUploadWithProgress("/api/publish/upload", fd, {
            signal: controller.signal,
            onProgress: prog => setUploadProgress(prog),
          })
        : await matrixApi("/api/publish/upload", { method: "POST", body: fd });
      const saved = Array.isArray(res.files) ? res.files : [];
      setUploadedFiles(prev => (mediaType === "video" ? saved.slice(0, 1) : [...prev, ...saved].slice(0, 18)));
      matrixToast(`Uploaded, ready: ${saved.length} asset files`, "ok");
    } catch (err) {
      matrixToast("Media upload failed:" + err.message, "err");
    } finally {
      uploadAbortRef.current = null;
      setUploading(false);
      setUploadProgress(null);
      e.target.value = "";
    }
  };

  const handleCoverChange = async e => {
    const file = (e.target.files || [])[0];
    if (!file) return;
    setUploadingCover(true);
    try {
      const fd = new FormData();
      fd.append("files", file);
      const res = await matrixApi("/api/publish/upload", { method: "POST", body: fd });
      const saved = Array.isArray(res.files) ? res.files[0] : null;
      if (!saved?.path) throw new Error("Cover upload returned empty");
      setCoverFile(prev => {
        if (prev?.previewUrl) {
          try { URL.revokeObjectURL(prev.previewUrl); } catch (_) {}
        }
        return { path: saved.path, name: saved.name || file.name, previewUrl: URL.createObjectURL(file) };
      });
      matrixToast(`Uploaded custom cover: ${file.name}`, "ok");
    } catch (err) {
      matrixToast("Custom cover upload failed:" + err.message, "err");
    } finally {
      setUploadingCover(false);
      e.target.value = "";
    }
  };

  const clearCover = () => {
    setCoverFile(prev => {
      if (prev?.previewUrl) {
        try { URL.revokeObjectURL(prev.previewUrl); } catch (_) {}
      }
      return null;
    });
  };

  const selectedAccounts = useMemo(
    () => scopedAccounts.filter(a => selectedAccIds.has(a.id)),
    [scopedAccounts, selectedAccIds]
  );

  const selectedPlatforms = useMemo(
    () => [...new Set(selectedAccounts.map(a => a.platform))],
    [selectedAccounts]
  );

  const crawlerSelectedCount = selectedAccounts.filter(a => a.account_role === "crawler").length;

  const submitBatch = async (e, { saveAsDraft = false } = {}) => {
    if (e?.preventDefault) e.preventDefault();
    if (!selectedAccounts.length) {
      matrixToast("Select at least 1 target publishing account", "err");
      return;
    }
    const requiresMedia = selectedAccounts.some(a => a.platform !== "twitter" && a.platform !== "facebook");
    if (!saveAsDraft && requiresMedia && uploadedFiles.length === 0) {
      matrixToast("The selected platform requires at least 1 video or image asset to be uploaded", "err");
      return;
    }
    if (uploadedFiles.length === 0 && !(title.trim() || desc.trim() || coverFile?.path)) {
      matrixToast(saveAsDraft ? "To save a local draft, enter a title/body or upload media/cover" : "To publish plain text, enter a title or body text, or upload image/video media", "err");
      return;
    }
    setSubmitting(true);
    try {
      let isoWhen = null;
      if (scheduledAt) {
        const dt = new Date(scheduledAt);
        if (Number.isNaN(dt.getTime())) throw new Error("Invalid scheduled time format");
        isoWhen = dt.toISOString();
      }
      const res = await matrixApi("/api/matrix/publish-batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          account_ids: selectedAccounts.map(a => a.id),
          media_type: mediaType,
          media_paths: uploadedFiles.map(f => f.path),
          cover_path: coverFile?.path || "",
          publish_action: publishAction,
          save_as_draft: Boolean(saveAsDraft),
          title,
          desc,
          topics,
          scheduled_at: isoWhen,
          stagger_minutes: Number(staggerMinutes || 0),
          source_platform: sourceMeta.source_platform,
          source_content_id: sourceMeta.source_content_id,
          platform_overrides: overrides,
        }),
      });
      const kindLabel = saveAsDraft
        ? "Local drafts"
        : (publishAction === "draft" ? "Platform draft push task" : "Cross-account publishing task");
      matrixToast(
        `Successfully created ${res.created_count} items${kindLabel}${res.skipped_count ? `(skipped ${res.skipped_count} accounts that don't meet the criteria)` : ""}`,
        "ok",
        6000
      );
      setTitle("");
      setDesc("");
      setTopics("");
      setUploadedFiles([]);
      clearCover();
      setSourceMeta({ source_platform: "", source_content_id: null });
      if (typeof window.refreshPublish === "function") window.refreshPublish();
      window.CreatorHubWorkbench?.showSection?.("publish", "records");
    } catch (err) {
      matrixToast("Matrix broadcast submission failed: " + err.message, "err");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form className="mx-pub-wrap" onSubmit={submitBatch}>
      <div className="mx-sec-head">
        <div>
          <h3><Icon name="send" />{ctx.globalMode ? "Cross-platform / multi-account matrix staggered bulk posting" : `${pfName} · Staggered multi-account posting on the same platform`}</h3>
          <p className="mut" style={{ margin: "4px 0 0", fontSize: "12.5px" }}>
            {ctx.globalMode
              ? "Upload media and main copy once, select multiple accounts with one click via cross-platform matrix groups, auto-fit each platform's title limit, and stagger queueing by set intervals."
              : `Upload media and main copy once, then select multiple ${pfName} Accounts join the queue at staggered intervals as configured.`}
          </p>
        </div>
      </div>

      {/* Account Matrix Picker */}
      <div className="mx-pub-step">
        <div className="mx-pub-step-head">
          <b>
            {ctx.globalMode
              ? `1. Select distribution target accounts ($ selected{selectedAccounts.length} accounts, across ${selectedPlatforms.length} platforms)`
              : `1. Select ${pfName} Publish accounts (selected ${selectedAccounts.length} accounts)`}
          </b>
          <div className="mx-pub-quick-picks">
            <button type="button" className="ghost sm" onClick={selectAllPublishRoles}>One-click select main creation account</button>
            {scopedGroups.map(g => (
              <button key={g.name} type="button" className="ghost sm" onClick={() => selectByGroup(g.name)}>
                <Icon name="folder" /><span>{g.name}</span>
              </button>
            ))}
            {selectedAccounts.length > 0 && (
              <button type="button" className="ghost sm" onClick={() => setSelectedAccIds(new Set())}>Clear</button>
            )}
          </div>
        </div>

        {crawlerSelectedCount > 0 && (
          <div className="mx-inline-warn">
            <Icon name="alert" />
            <span>Note: currently checked {crawlerSelectedCount} accounts marked as "collection alts" — confirm whether they should also be used for public posting.</span>
          </div>
        )}

        <div className="mx-pub-acc-grid">
          {scopedAccounts.length === 0 ? (
            <div className="mx-empty-compact">
              {ctx.globalMode
                ? "No connected accounts yet. Go to \"Account Matrix\" to scan the QR code and add an account first."
                : `No connected $ yet{pfName}  accounts. Please go to 'Account Matrix' to add accounts first.`}
            </div>
          ) : (
            scopedAccounts.map(acc => {
              const pf = PF_MAP[acc.platform] || { short: acc.platform, color: "#64748b" };
              const checked = selectedAccIds.has(acc.id);
              const disabled = acc.status === "invalid"
                || (acc.platform === "xhs" && !acc.has_creator)
                || (mediaType === "images" && (acc.platform === "tiktok" || acc.platform === "youtube"));
              return (
                <label
                  key={acc.id}
                  className={`mx-pub-acc-item ${checked ? "checked" : ""} ${disabled ? "disabled" : ""}`}
                  title={disabled ? "Login expired, missing creator authorization, or the platform only supports video" : acc.display_name}
                >
                  <input
                    type="checkbox"
                    disabled={disabled}
                    checked={checked && !disabled}
                    onChange={() => toggleAcc(acc.id)}
                  />
                  <span className="mx-mini-pf inline" style={{ "--pf-c": pf.color }}>{pf.short}</span>
                  <span className="mx-pub-acc-name">{acc.display_name}</span>
                  {acc.group_name && <small className="mut">({acc.group_name})</small>}
                  <span className={`mx-role-dot role-${acc.account_role}`} title={ROLE_META[acc.account_role]?.label} />
                </label>
              );
            })
          )}
        </div>
      </div>

      {/* Media & Master Copy */}
      <div className="mx-pub-columns">
        <div className="stack">
          <div className="form-grid">
            <div className="form-field">
              <label>Media type</label>
              <SelectBox
                full
                value={mediaType}
                onChange={val => { setMediaType(val); setUploadedFiles([]); }}
                ariaLabel="Media type"
                options={videoOnlyPlatform ? [
                  { value: "video", label: `Video (${pfName} videos only)`, icon: "film" },
                ] : [
                  { value: "video", label: ctx.globalMode ? "Short video (one video works across all platforms)" : "Video", icon: "film" },
                  { value: "images", label: ctx.globalMode ? "Image & text / Gallery (multi-image carousel, except TikTok / YouTube)" : "Image & text / Gallery (multi-image carousel)", icon: "image" },
                ]}
              />
            </div>
            <div className="form-field">
              <label>Upload local file {uploading ? "(Uploading…)" : ""}</label>
              <label className="mx-file-drop">
                <input
                  type="file"
                  accept={mediaType === "video" ? "video/*" : "image/*"}
                  multiple={mediaType === "images"}
                  onChange={handleFileChange}
                />
                <Icon name="download" />
                <span>{uploading ? `Uploading asset ${uploadProgress?.percent != null ? ` ${uploadProgress.percent}%` : ""}…` : (mediaType === "video" ? "Click to select a local video file" : "Click to select images (multiple selection supported)")}</span>
              </label>
              {uploading && uploadProgress && (() => {
                const P = window.CreatorHubProgress;
                const pct = uploadProgress.percent != null ? Math.round(uploadProgress.percent) : null;
                const meta = [
                  uploadProgress.total > 0 && P ? `${P.fmtBytes(uploadProgress.loaded)} / ${P.fmtBytes(uploadProgress.total)}` : "",
                  uploadProgress.speedBps > 0 && P ? P.fmtSpeed(uploadProgress.speedBps) : "",
                  uploadProgress.etaSeconds > 0 && P ? P.fmtEta(uploadProgress.etaSeconds) : "",
                ].filter(Boolean).join(" · ");
                return (
                  <div className="pub-upload-progress">
                    <div className="pub-upload-progress-head">
                      <span className="mut progress-num">{meta || "Writing local assets…"}</span>
                      <span style={{ display: "inline-flex", alignItems: "center", gap: "8px" }}>
                        <b className="progress-num">{pct != null ? `${pct}%` : "Uploading"}</b>
                        <button type="button" className="ghost sm danger" style={{ minHeight: "22px", padding: "1px 7px" }} onClick={() => uploadAbortRef.current?.abort()}>Cancel</button>
                      </span>
                    </div>
                    <div className={`progress-track is-compact ${pct == null ? "is-indeterminate" : ""}`}>
                      <div className="progress-fill" style={pct != null ? { width: `${pct}%` } : undefined} />
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>

          {uploadedFiles.length > 0 && (
            <div className="mx-uploaded-pills">
              {uploadedFiles.map((f, i) => (
                <span key={`${f.path}-${i}`} className="mx-file-pill">
                  <Icon name={mediaType === "video" ? "film" : "image"} />
                  <span>{f.name}</span>
                  <button type="button" onClick={() => setUploadedFiles(prev => prev.filter((_, idx) => idx !== i))} aria-label="Remove"><Icon name="x" /></button>
                </span>
              ))}
            </div>
          )}

          <div className="form-grid">
            <div className="form-field">
              <label>Custom cover (optional, JPG / PNG / WEBP){uploadingCover ? "(Uploading…)" : ""}</label>
              <label className="mx-file-drop">
                <input
                  type="file"
                  accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                  onChange={handleCoverChange}
                />
                <Icon name="image" />
                <span>{uploadingCover ? "Uploading cover image…" : (coverFile ? `Change cover (selected: ${coverFile.name}）` : "Click to select a custom cover image (leave blank to use default/first frame)")}</span>
              </label>
              {coverFile && (
                <div className="mx-uploaded-pills" style={{ marginTop: "6px" }}>
                  <span className="mx-file-pill mx-cover-pill">
                    {coverFile.previewUrl && <img src={coverFile.previewUrl} alt="" />}
                    <span>{coverFile.name}</span>
                    <button type="button" onClick={clearCover} aria-label="Remove cover"><Icon name="x" /></button>
                  </span>
                </div>
              )}
            </div>
            <div className="form-field">
              <label>Actions per platform</label>
              <SelectBox
                full
                value={publishAction}
                onChange={setPublishAction}
                ariaLabel="Actions per platform"
                options={[
                  { value: "publish", label: "Publish posts directly", icon: "send" },
                  { value: "draft", label: "Save to each platform's drafts (not published directly)", icon: "edit" },
                ]}
              />
            </div>
          </div>

          <div>
            <label className="field">General main title (auto-truncated safely if over platform limits; can also be customized per platform on the right)</label>
            <input
              value={title}
              onChange={e => setTitle(e.target.value)}
              placeholder="Enter the main title of the work…"
              maxLength={120}
            />
          </div>

          <div>
            <label className="field">General body description</label>
            <textarea
              rows={4}
              value={desc}
              onChange={e => setDesc(e.target.value)}
              placeholder="Enter the body description shared across platforms…"
            />
          </div>

          <div className="form-grid">
            <div className="form-field">
              <label>Hashtags (comma-separated, no # needed)</label>
              <input value={topics} onChange={e => setTopics(e.target.value)} placeholder="e.g., product recommendations, outdoor camping" />
            </div>
            <div className="form-field">
              <label>Matrix auto-stagger interval (prevents simultaneous-batch risk control)</label>
              <SelectBox
                full
                value={staggerMinutes}
                onChange={setStaggerMinutes}
                ariaLabel="Matrix auto-stagger interval"
                options={[
                  { value: "0", label: "No off-peak staggering (enter the queue simultaneously)" },
                  { value: "5", label: "Stagger 5 minutes per account" },
                  { value: "10", label: "Stagger 10 minutes per account (recommended)" },
                  { value: "20", label: "Stagger 20 minutes per account" },
                  { value: "30", label: "Stagger 30 minutes per account" },
                ]}
              />
            </div>
          </div>

          <div className="form-field">
            <div className="mx-label-row">
              <label htmlFor="mx-pub-when">Base start publish time (leave empty to have account 1 post immediately, with subsequent accounts staggered)</label>
              {scheduledAt && (
                <button type="button" className="ghost sm" onClick={() => setScheduledAt("")}>Set to publish immediately</button>
              )}
            </div>
            <input id="mx-pub-when" type="datetime-local" value={scheduledAt} onChange={e => setScheduledAt(e.target.value)} />
          </div>
        </div>

        {/* Right Preview & Per-Platform Title Cap / Override Inspector */}
        <aside className="mx-pub-side">
          <h4>{ctx.globalMode ? "Per-platform compatibility checks and fine-tuning" : `${pfName} Title length check and fine-tuning`}</h4>
          {selectedPlatforms.length === 0 ? (
            <p className="mut" style={{ fontSize: "12.5px" }}>
              {ctx.globalMode
                ? "Select accounts above first; this area shows real-time character-count validation and individual rewrite boxes for each target platform."
                : `First select $ above{pfName}  accounts. Title character limit validation is shown here in real time.`}
            </p>
          ) : (
            <div className="mx-pf-overrides">
              {selectedPlatforms.map(pfId => {
                const meta = PF_MAP[pfId] || PLATFORMS[0];
                const ov = overrides[pfId] || {};
                const effTitle = ov.title !== undefined ? ov.title : title;
                const overCap = effTitle.length > meta.titleCap;
                return (
                  <div key={pfId} className="mx-pf-ov-box">
                    <div className="mx-pf-ov-head">
                      <span className="mx-mini-pf inline" style={{ "--pf-c": meta.color }}>{meta.name}</span>
                      <span className={`mx-cap-cnt ${overCap ? "warn" : ""}`}>
                        Title {effTitle.length} / {meta.titleCap}
                      </span>
                    </div>
                    <input
                      value={ov.title ?? ""}
                      onChange={e => setOverrides(prev => ({
                        ...prev,
                        [pfId]: { ...prev[pfId], title: e.target.value || undefined },
                      }))}
                      placeholder={`Optional: override individually ${meta.name}Title (leave blank to use main title)`}
                    />
                  </div>
                );
              })}
            </div>
          )}

          <div className="mx-pub-submit-box">
            <button type="submit" disabled={submitting || uploading || uploadingCover || selectedAccounts.length === 0}>
              <Icon name="send" />
              <span>
                {submitting
                  ? "Splitting and enqueueing…"
                  : (publishAction === "draft"
                    ? `One-click push platform drafts (${selectedAccounts.length} accounts)`
                    : `One-click queue & distribute (${selectedAccounts.length} accounts)`)}
              </span>
            </button>
            <button
              type="button"
              className="ghost"
              disabled={submitting || uploading || uploadingCover || selectedAccounts.length === 0}
              onClick={ev => submitBatch(ev, { saveAsDraft: true })}
            >
              <Icon name="edit" />
              <span>Save as local draft ({selectedAccounts.length} accounts)</span>
            </button>
          </div>
        </aside>
      </div>
    </form>
  );
}
