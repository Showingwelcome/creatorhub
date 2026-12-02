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
