import React, { useEffect, useRef, useState } from "react";
import { Icon, Tabs, SelectBox } from "./ui/primitives";
import { selectionMarker } from "./ui/motion";
import { ModelDirectory, ModelPicker } from "./agent-models";
import { ChannelList, channelName } from "./agent-channels";
import { ChatMessages, ConversationUsage } from "./agent-chat";
import { watchRun } from "./agent-stream";

const statusText = { queued: "Waiting for analysis", running: "Analyzing", completed: "Analysis complete", failed: "Incomplete", canceled: "Stopped", interrupted: "Service interrupted", draft: "Pending confirmation", applying: "Creating", applied: "Created", partial: "Partially complete" };
const platformText = { douyin: "Douyin", xhs: "Xiaohongshu", rednote: "Overseas Xiaohongshu", kuaishou: "Kuaishou", tiktok: "TikTok", shipinhao: "WeChat Channels", bilibili: "Bilibili", instagram: "Instagram", twitter: "Twitter", facebook: "Facebook", youtube: "YouTube" };
const taskText = { collections: "Collect", publishes: "Publish", comments: "Comments", actions: "Account Actions", monitors: "Monitor" };
const running = run => run && ["queued", "running"].includes(run.status);
const editableSettings = data => { const { id, ...values } = data; return { display_name: "", models: [], api_path_mode: "auto", reasoning_mode: "default", thinking_budget: 1024, ...values, api_key: "", clear_api_key: false }; };
const newChannel = () => ({ display_name: "", models: [], base_url: "", model: "", provider: "openai_compatible", enabled: false, mcp_enabled: false,
  api_path_mode: "auto", reasoning_mode: "default", thinking_budget: 1024, tool_calling: true, output_token_parameter: "max_tokens", timeout_seconds: 45, max_rounds: 4, max_output_tokens: 2048, api_key_set: false });

async function request(path, options = {}) {
  const response = await fetch("/api/agent" + path, { credentials: "same-origin", ...options,
    headers: { "Content-Type": "application/json", ...options.headers } });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (path === "/channels" && response.status === 404) throw new Error("The local backend hasn't loaded the multi-channel API yet. Restart CreatorHub and refresh the page.");
    if (path === "/models" && response.status === 404) {
      throw new Error("The local workspace's model catalog endpoint doesn't exist (404). Restart CreatorHub and refresh the page; if it persists, check the backend address or reverse proxy routing. This is not an upstream key validation result.");
    }
    const detail = result.detail;
    throw new Error(Array.isArray(detail) ? detail.map(item => `${(item.loc || []).join(".")}: ${item.msg}`).join("；")
      : typeof detail === "string" ? detail : `Request failed (${response.status}）`);
  }
  return result;
}
const post = (path, body = {}) => request(path, { method: "POST", body: JSON.stringify(body) });

function WorkflowCard({ workflow, busy, onApply }) {
  const [confirmed, setConfirmed] = useState(false);
  useEffect(() => setConfirmed(false), [workflow.id, workflow.status]);
  return <section className="agent-plan" data-status={workflow.status} aria-label="Workflow confirmation">
    <div className="agent-section-head"><h3>{workflow.plan.title}</h3><span className="agent-status-pill">{statusText[workflow.status] || workflow.status}</span></div>
    <p>{workflow.effect}</p>
    <ol className="agent-plan-steps">{workflow.plan.steps.map((step, index) => <li key={index}>
      <b>{step.kind === "create_collection" ? "Create keyword collection" : "Create continuous profile post monitoring"}</b>
      <dl><dt>Executing account</dt><dd>{platformText[step.platform]} · Account #{step.account_id}</dd>
        <dt>{step.kind === "create_collection" ? "Keywords" : "Target"}</dt><dd>{step.kind === "create_collection" ? step.keywords.join("、") : step.target}</dd>
        {step.kind === "create_monitor" && <><dt>Check interval</dt><dd>{step.interval_seconds} s · no history backfill on first run</dd></>}
        <dt>Works limit</dt><dd>{step.max_contents} items / {step.kind === "create_collection" ? "Keywords" : "Round"}</dd>
        <dt>Download media</dt><dd>{step.download_media ? "Yes" : "No, record data only"}</dd></dl>
    </li>)}</ol>
    {!!workflow.plan.notes?.length && <ul>{workflow.plan.notes.map((note, index) => <li key={index}>{note}</li>)}</ul>}
    {!!workflow.plan.unsupported?.length && <div className="agent-notice agent-notice-warn"><b>The following requirements are not yet included in the plan</b><ul>{workflow.plan.unsupported.map((note, index) => <li key={index}>{note}</li>)}</ul></div>}
    {!!workflow.results?.length && <div className="agent-notice agent-notice-ok"><b>Task created (for subsequent execution status, see the business page)</b><ul>{workflow.results.map(item => <li key={item.step}>
      Steps {item.step} · {item.kind === "create_monitor" ? "Monitor" : "Collect"} #{item.id}{item.replayed ? " · Reused original submission" : ""}
    </li>)}</ul></div>}
    {workflow.error && <p className="agent-error" role="alert">{workflow.error}</p>}
    {workflow.status !== "applied" && <>
      <label className="agent-check"><input type="checkbox" checked={confirmed} disabled={busy || workflow.status === "applying"}
        onChange={event => setConfirmed(event.target.checked)} />I've verified all parameters; confirm creation and hand off to the existing engine for execution</label>
      <button type="button" className="agent-plan-submit" disabled={!confirmed || busy || workflow.status === "applying"} onClick={() => onApply(workflow)}>
        {busy ? "Submitting…" : workflow.status === "draft" ? `Confirm and create ${workflow.plan.steps.length} tasks` : "Confirm to continue unfinished steps"}
      </button>
    </>}
  </section>;
}

// One instance for the whole application. Hiding it never unmounts drafts or runs.
export function AgentAssistant({ page }) {
  const readPage = () => window.CreatorHubBridge?.getAgentContext?.() || page;
  const [open, setOpen] = useState(!!window.CreatorHubOpenAssistant), [expanded, setExpanded] = useState(false);
  const [view, setView] = useState("chat"), [scope, setScope] = useState("follow");
  const [pageContext, setPageContext] = useState(readPage);
  const platform = scope === "follow" ? page.platform : scope;
  const [settings, setSettings] = useState(null), [dirty, setDirty] = useState(false);
  const [channels, setChannels] = useState([]), [activeChannelId, setActiveChannelId] = useState("default"), [editingChannelId, setEditingChannelId] = useState("default");
  const activeSettings = channels.find(item => item.id === activeChannelId) || settings;
  const [catalog, setCatalog] = useState(null), [catalogLoading, setCatalogLoading] = useState(false), [catalogError, setCatalogError] = useState("");
  const [addingModel, setAddingModel] = useState(false), [modelDraft, setModelDraft] = useState({ id: "", name: "" });
  const [modelDraftError, setModelDraftError] = useState("");
  const [pickerOpen, setPickerOpen] = useState(false), [editingModel, setEditingModel] = useState(null);
  const [context, setContext] = useState(null), [history, setHistory] = useState([]);
  const [prompt, setPrompt] = useState(""), [mode, setMode] = useState("chat");
  const [account, setAccount] = useState(""), [task, setTask] = useState("");
  const [run, setRun] = useState(null), [busy, setBusy] = useState(false);
  const [turns, setTurns] = useState([]), [hasOlderTurns, setHasOlderTurns] = useState(false), [forceNew, setForceNew] = useState(false);
  const [chatModel, setChatModel] = useState(""), [historyQuery, setHistoryQuery] = useState("");
  const [newMessages, setNewMessages] = useState(false);
  const [error, setError] = useState(""), [notice, setNotice] = useState("");
  const [streamIssue, setStreamIssue] = useState("");
  const [reload, setReload] = useState(0);
  const epoch = useRef(0), lock = useRef(false), submission = useRef(null), alert = useRef(null);
  const mounted = useRef(true), openRef = useRef(open), launcher = useRef(null), dialog = useRef(null), title = useRef(null);
  const scroll = useRef(null), composing = useRef(false), stickToBottom = useRef(true), composer = useRef(null), chatOptions = useRef(null);
  const pendingContextTask = useRef(null);
  const savedSettings = useRef(null), addModelButton = useRef(null), modelIdInput = useRef(null);
  const fetchModelsButton = useRef(null), tabsList = useRef(null);
  openRef.current = open;
  const updateTurn = next => {
    setRun(next); setTurns(previous => previous.some(item => item.id === next.id)
      ? previous.map(item => item.id === next.id ? next : item) : [...previous, next]);
  };
  const focusComposer = () => requestAnimationFrame(() => composer.current?.focus({ preventScroll: true }));
  const newConversation = () => {
    setRun(null); setTurns([]); setHasOlderTurns(false); setForceNew(false); setError(""); setNotice("");
    submission.current = null; stickToBottom.current = true; setNewMessages(false); setView("chat"); focusComposer();
  };
  const editChannel = (item, focus = true) => {
    savedSettings.current = item; setEditingChannelId(item.id || ""); setSettings(editableSettings(item)); setDirty(false);
    setCatalog(null); setCatalogError(""); setPickerOpen(false); setAddingModel(false); setEditingModel(null); setModelDraft({ id: "", name: "" }); setModelDraftError("");
    setError(""); setNotice("");
    if (focus) requestAnimationFrame(() => document.getElementById("agent-display-name")?.focus());
  };
  const acceptChannels = data => {
    setChannels(data.channels); setActiveChannelId(data.active_channel_id);
    window.dispatchEvent(new CustomEvent("creatorhub:ai-channels:updated", { detail: data }));
  };
  const updateSetting = (key, value) => {
    const connectionChanged = ["provider", "base_url", "api_key", "clear_api_key"].includes(key);
    setDirty(true); setSettings(previous => ({ ...previous, ...(connectionChanged ? { models: [] } : {}), ...(key === "provider" ? { reasoning_mode: "default" } : {}), [key]: value })); setNotice("");
    if (connectionChanged) { setCatalog(null); setCatalogError(""); setModelDraftError(""); setPickerOpen(false); setAddingModel(false); setEditingModel(null); }
  };
  const closeModelEditor = () => {
    setAddingModel(false); setEditingModel(null); setModelDraft({ id: "", name: "" }); setModelDraftError("");
    requestAnimationFrame(() => addModelButton.current?.focus({ preventScroll: true }));
  };
  const addModel = () => {
    const id = modelDraft.id.trim(), name = modelDraft.name.trim() || id;
    if (!id || /[\u0000-\u001f\u007f]/.test(id + name)) { setModelDraftError("Enter a valid model ID; the field must not contain control characters."); modelIdInput.current?.focus(); return; }
    if (settings.models.some(item => item.id === id && item.id !== editingModel)) { setModelDraftError("This model is already in the catalog; select it directly."); modelIdInput.current?.focus(); return; }
    if (!editingModel && settings.models.length >= 1000) { setModelDraftError("The directory has reached 1000 models. Please remove unneeded models first."); return; }
    setSettings(previous => ({ ...previous, model: !editingModel || previous.model === editingModel ? id : previous.model,
      models: editingModel ? previous.models.map(item => item.id === editingModel ? { id, name } : item) : [...previous.models, { id, name }] }));
    setDirty(true); setNotice(""); closeModelEditor();
  };
  const cancelSettings = () => {
    if (!savedSettings.current) return;
    const restored = editingChannelId ? savedSettings.current : activeSettings;
    setEditingChannelId(restored.id || activeChannelId); savedSettings.current = restored;
    setSettings(editableSettings(restored)); setDirty(false); setError(""); setNotice("");
    setCatalog(null); setCatalogError(""); setAddingModel(false); setModelDraft({ id: "", name: "" }); setModelDraftError("");
    setPickerOpen(false); setEditingModel(null);
    setView("chat");
    requestAnimationFrame(() => dialog.current?.querySelector('[role="tab"][data-state="active"]')?.focus({ preventScroll: true }));
  };
  const minimize = () => { setOpen(false); requestAnimationFrame(() => launcher.current?.focus({ preventScroll: true })); };
  const show = () => { setPageContext(readPage()); setOpen(true); };

  useEffect(() => {
    mounted.current = true;
    window.CreatorHubOpenAssistant = false;
    const refreshPage = () => setPageContext(readPage());
    const showSettings = () => { setPageContext(readPage()); setOpen(true); setView("settings"); };
    window.addEventListener("creatorhub:assistant:open", show);
    window.addEventListener("creatorhub:assistant:open-settings", showSettings);
    window.addEventListener("creatorhub:agent-context", refreshPage);
    return () => {
      mounted.current = false;
      window.removeEventListener("creatorhub:assistant:open", show);
      window.removeEventListener("creatorhub:assistant:open-settings", showSettings);
      window.removeEventListener("creatorhub:agent-context", refreshPage);
    };
  }, []);
  useEffect(() => setPageContext(readPage()), [page.platform, page.tab]);
  useEffect(() => setChatModel(activeSettings?.model || ""), [activeChannelId, activeSettings?.model]);
  useEffect(() => {
    if (!open) return;
    const cleanMarker = selectionMarker(tabsList.current, '[role="tab"][data-state="active"]');
    title.current?.focus({ preventScroll: true });
    // A nonmodal window leaves the workbench usable. Minimize only if keyboard
    // focus moves to a background control that would be covered by this window.
    const revealFocus = event => {
      const target = event.target;
      if (!dialog.current || dialog.current.contains(target) || launcher.current?.contains(target) || target.closest?.("[data-agent-model-picker],[data-agent-channel-dialog]") || !target.getBoundingClientRect) return;
      const a = target.getBoundingClientRect(), b = dialog.current.getBoundingClientRect();
      if (a.width && a.height && a.left >= b.left && a.right <= b.right && a.top >= b.top && a.bottom <= b.bottom) setOpen(false);
    };
    document.addEventListener("focusin", revealFocus);
    return () => { cleanMarker(); document.removeEventListener("focusin", revealFocus); };
  }, [open]);
  useEffect(() => { if (scroll.current) scroll.current.scrollTop = view === "chat" && turns.length ? scroll.current.scrollHeight : 0; }, [view]);
  useEffect(() => { if (addingModel) modelIdInput.current?.focus(); }, [addingModel]);
  useEffect(() => {
    if (openRef.current && scroll.current && view === "chat" && turns.length) {
      if (stickToBottom.current) { scroll.current.scrollTop = scroll.current.scrollHeight; setNewMessages(false); }
      else setNewMessages(true);
    }
  }, [turns, open, view]);
  // Scope changes affect future requests only: the displayed run keeps its own
  // platform/account provenance, and a pending request is not discarded.
  useEffect(() => {
    epoch.current++; setAccount(""); setTask(pendingContextTask.current || ""); setContext(null);
    pendingContextTask.current = null;
  }, [platform]);
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController(), generation = epoch.current;
    Promise.all([
      request(`/context?platform=${encodeURIComponent(platform)}`, { signal: controller.signal }),
      request("/runs?limit=50", { signal: controller.signal }),
      settings ? Promise.resolve(null) : request("/channels", { signal: controller.signal }),
    ]).then(([data, records, config]) => {
      if (controller.signal.aborted || generation !== epoch.current) return;
      setContext(data); setHistory(records);
      if (config) { acceptChannels(config); editChannel(config.channels.find(item => item.id === config.active_channel_id), false); }
    }).catch(exception => { if (exception.name !== "AbortError" && generation === epoch.current) setError(exception.message); });
    return () => controller.abort();
  }, [platform, open, reload]);

  // Stream an existing run even when minimized. Retry GET subscription only;
  // upstream generation is neither restarted nor switched to non-streaming.
  useEffect(() => {
    if (!running(run)) { setStreamIssue(""); return; }
    const controller = new AbortController();
    let timer, retry = 1200;
    const subscribe = async () => {
      try {
        await watchRun(run.id, next => {
          if (controller.signal.aborted) return;
          updateTurn(next); setStreamIssue(""); retry = 1200;
          if (!running(next)) setReload(value => value + 1);
        }, controller.signal);
      } catch (exception) {
        if (exception.name !== "AbortError" && !controller.signal.aborted) {
          setStreamIssue(exception.message);
          if (exception.retryable !== false) { timer = setTimeout(subscribe, retry); retry = Math.min(10000, retry * 2); }
        }
      }
    };
    subscribe();
    return () => { clearTimeout(timer); controller.abort(); };
  }, [run?.id, !!running(run), reload]);

  async function perform(operation) {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError(""); setNotice("");
    const current = () => mounted.current;
    try { return await operation(current); }
    catch (exception) { if (current()) { setError(exception.message); if (openRef.current) requestAnimationFrame(() => alert.current?.focus()); } }
    finally { lock.current = false; if (current()) setBusy(false); }
  }
  const save = event => { event.preventDefault(); perform(async current => {
    const { api_key_set, ...values } = settings;
    const data = await request(editingChannelId ? `/channels/${editingChannelId}` : "/channels", { method: editingChannelId ? "PUT" : "POST", body: JSON.stringify(values) });
    if (current()) { acceptChannels(data); editChannel(data.channel, false); if (data.channel.id === data.active_channel_id) setForceNew(true); setNotice(data.channel.id === data.active_channel_id
      ? "Configuration saved. Future analyses will use the new configuration; running analyses keep the original one." : "Configuration saved; it takes effect after you click \"Use\" for that channel. The current channel is unchanged."); }
  }); };
  const activateChannel = id => perform(async current => {
    const data = await post(`/channels/${id}/activate`);
    if (current()) { acceptChannels(data); editChannel(data.channel, false); setForceNew(true); setNotice("Current channel switched. Running analyses keep the original channel; the next message will start a new conversation without the old channel's history."); }
  });
  const removeChannel = id => perform(async current => {
    const data = await request(`/channels/${id}`, { method: "DELETE" });
    if (current()) { acceptChannels(data); if (editingChannelId === id) editChannel(data.channels.find(item => item.id === data.active_channel_id), false); setNotice("Channel deleted; analysis history has been retained."); }
    return true;
  });
  const loadModels = () => perform(async current => {
    setCatalogLoading(true); setCatalogError("");
    try {
      const { provider, base_url, api_key, clear_api_key } = settings;
      const data = await post("/models", { provider, base_url, api_key, clear_api_key, channel_id: editingChannelId });
      if (current()) {
        setCatalog(data);
        if (data.models.length) setPickerOpen(true);
      }
    } catch (exception) {
      if (current()) setCatalogError(exception.message);
    } finally {
      if (current()) setCatalogLoading(false);
    }
  });
  const submit = event => { event.preventDefault(); perform(async current => {
    if (!canSend) return;
    const [task_type, id] = task.split(":");
    const body = { prompt, platform, account_id: account ? Number(account) : null, mode, channel_id: activeChannelId, model: chatModel,
      ...(canContinue ? { parent_run_id: run.id } : {}),
      ...(mode === "diagnose" ? { task_type, task_id: Number(id) } : {}) };
    const signature = JSON.stringify(body);
    if (submission.current?.signature !== signature) submission.current = { signature, id: crypto.randomUUID() };
    const data = await post("/runs", { ...body, request_id: submission.current.id });
    submission.current = null; // Keep this ID on failure, so manual retry replays.
    if (current()) {
      stickToBottom.current = true;
      if (!body.parent_run_id) { setTurns([data]); setHasOlderTurns(false); } else setTurns(previous => [...previous, data].slice(-30));
      if (body.parent_run_id && turns.length >= 30) setHasOlderTurns(true);
      setRun(data); setPrompt(""); setForceNew(false); setReload(value => value + 1); focusComposer();
    }
  }); };
  const apply = (workflow, runId) => perform(async current => {
    const updated = await post(`/workflows/${workflow.id}/apply`, { confirmed: true, plan_hash: workflow.plan_hash });
    if (current()) {
      const patch = item => item.id === runId ? { ...item, workflows: item.workflows.map(plan => plan.id === updated.id ? updated : plan) } : item;
      setTurns(previous => previous.map(patch)); setRun(previous => previous ? patch(previous) : previous);
    }
  });
  const loadRun = id => perform(async current => {
    const data = await request(`/runs/${id}/conversation`);
    if (current()) { setTurns(data.runs); setRun(data.runs.at(-1)); setHasOlderTurns(data.has_more); setForceNew(false); stickToBottom.current = true; setView("chat"); focusComposer(); }
  });
  const stop = () => perform(async current => { const data = await post(`/runs/${run.id}/cancel`); if (current()) updateTurn(data); });
  const accounts = context?.accounts?.accounts || [];
  const tasks = (context?.tasks?.tasks || []).filter(item => !account || String(item.account_id) === account);
  const currentTask = pageContext?.task;
  const useCurrentTask = () => {
    if (platform !== page.platform) pendingContextTask.current = `${currentTask.task_type}:${currentTask.id}`;
    setScope("follow"); setAccount(""); setMode("diagnose"); setView("chat");
    if (chatOptions.current) chatOptions.current.open = true;
    setTask(`${currentTask.task_type}:${currentTask.id}`);
    if (!prompt.trim()) setPrompt(`Analyze ${taskText[currentTask.task_type]}Task #${currentTask.id} 's status, possible causes, and handling steps.`);
  };
  const availableTasks = [...tasks];
  if (currentTask && (!platform || platform === page.platform) && !account &&
      !tasks.some(item => item.task_type === currentTask.task_type && item.id === currentTask.id)) availableTasks.unshift(currentTask);
  const metrics = context?.metrics;
  const counts = Object.values(metrics?.task_status_counts || {});
  const total = counts.reduce((sum, group) => sum + Object.values(group).reduce((a, b) => a + b, 0), 0);
  const failures = counts.reduce((sum, group) => sum + (group.failed || 0) + (group.partial || 0) + (group.uncertain || 0), 0);
  const canContinue = !!run?.can_continue && !forceNew && !running(run) && run.platform === platform
    && (run.account_id || null) === (account ? Number(account) : null) && run.mode === mode && run.channel_id === activeChannelId
    && (mode !== "diagnose" || `${run.task_type}:${run.task_id}` === task);
  const canSend = !busy && !dirty && !addingModel && !running(run) && activeSettings?.enabled && !!chatModel.trim() && !!prompt.trim() && (mode !== "diagnose" || !!task);
  const modelChoices = [...(activeSettings?.models || [])];
  if (activeSettings?.model && !modelChoices.some(item => item.id === activeSettings.model)) modelChoices.unshift({ id: activeSettings.model, name: activeSettings.model });
  const conversationMap = new Map();
  history.forEach(item => { const id = item.conversation_id || item.id; if (!conversationMap.has(id)) conversationMap.set(id, item); });
  const conversationList = [...conversationMap.values()].filter(item => `${item.conversation_title || ""} ${item.prompt}`.toLocaleLowerCase().includes(historyQuery.trim().toLocaleLowerCase()));

  return <div className="agent-global">
    <section id="agent-dialog" className={`agent-window agent-workspace${view === "settings" ? " is-configuring" : ""}${expanded ? " is-expanded" : ""}`} hidden={!open}
      role="dialog" aria-modal="false" aria-labelledby="agent-title" aria-describedby="agent-description" ref={dialog}
      onKeyDown={event => { if (event.key === "Escape" && !event.defaultPrevented) { event.preventDefault(); event.stopPropagation(); minimize(); } }}>
      <header className="agent-window-header">
        <span className="agent-avatar"><Icon name="automation" /></span>
        <div className="agent-window-heading"><h2 id="agent-title" tabIndex={-1} ref={title}>AI Assistant</h2><p id="agent-description">Global assistant · Analyzes issues, assists with actions</p></div>
        <button type="button" className="ghost agent-icon-button" data-spinning={busy || undefined} disabled={busy} aria-label="Refresh assistant data and records" title="Refresh data and records"
          onClick={() => { setError(""); setReload(value => value + 1); }}><Icon name="refresh" /></button>
        <button type="button" className="ghost agent-icon-button agent-expand" aria-label={expanded ? "Restore floating window size" : "Expand assistant"} title={expanded ? "Restore floating window size" : "Expand assistant"}
          aria-pressed={expanded} onClick={() => setExpanded(value => !value)}><Icon name={expanded ? "overview" : "scan"} /></button>
        <button type="button" className="ghost agent-icon-button" aria-label="Collapse AI assistant" title="Collapse (keeps input & analysis)" onClick={minimize}><Icon name="chevron" /></button>
      </header>
      <Tabs.Root value={view} onValueChange={setView} className="agent-tabs-root">
        <Tabs.List className="agent-tabs" ref={tabsList} aria-label="Assistant features">
          <Tabs.Trigger value="chat"><Icon name="sparkles" />Assistant</Tabs.Trigger>
          <Tabs.Trigger value="history"><Icon name="clock" />History</Tabs.Trigger>
          <Tabs.Trigger value="settings" aria-label="Model Settings" title={dirty ? "Model Settings (unsaved changes)" : "Model Settings"}><Icon name="settings" />Model Settings{dirty && <span className="agent-unsaved" aria-hidden="true" />}</Tabs.Trigger>
        </Tabs.List>
        {error && <div className="agent-error agent-banner" role="alert" tabIndex={-1} ref={alert}>{error}</div>}
        {streamIssue && <div className="agent-notice agent-banner agent-stream-issue" role="status">{streamIssue}</div>}
        {notice && <div className="agent-notice agent-banner" role="status">{notice}</div>}
        <div className="agent-chat-toolbar" hidden={view !== "chat"}>
          <div className="agent-toolbar-field"><label htmlFor="agent-active-channel">Current channel</label>
            <SelectBox id="agent-active-channel" full value={activeChannelId} disabled={busy || dirty || addingModel}
              onChange={val => activateChannel(val)}
              options={channels.map(item => ({ value: item.id, label: `${channelName(item)}${!item.enabled ? "(not enabled)" : ""}`, disabled: !item.base_url || !item.model }))} /></div>
          <div className="agent-toolbar-field"><label htmlFor="agent-chat-model">Current model</label>
            <SelectBox id="agent-chat-model" full value={chatModel} disabled={busy || dirty || addingModel || !modelChoices.length}
              onChange={val => setChatModel(val)}
              options={modelChoices.length ? modelChoices.map(item => ({ value: item.id, label: item.name || item.id })) : [{ value: "", label: "Configure a model first" }]} /></div>
          <button type="button" className="ghost agent-icon-button" disabled={busy || running(run)} aria-label="New Conversation" title="New Conversation (keep input draft)" onClick={newConversation}><Icon name="plus" /></button>
        </div>
        <div className="agent-scroll" ref={scroll} onScroll={() => {
          if (view !== "chat" || !scroll.current) return;
          stickToBottom.current = scroll.current.scrollHeight - scroll.current.scrollTop - scroll.current.clientHeight < 72;
          if (stickToBottom.current) setNewMessages(false);
        }}>
          <Tabs.Content value="chat" forceMount hidden={view !== "chat"} className="agent-chat">
            <details className="agent-chat-options" ref={chatOptions}><summary>Conversation options · {mode === "diagnose" ? "Task diagnostics" : mode === "workflow" ? "Workflow draft" : "Data Q&A"} · {platformText[platform] || "All platforms"}</summary>
              <div className="agent-form">
                <div className="agent-scope-row"><label htmlFor="agent-scope">Analysis scope</label>
                  <SelectBox id="agent-scope" full value={scope} onChange={val => setScope(val)} disabled={busy}
                    options={[
                      { value: "follow", label: `Follow current page · ${platformText[page.platform] || "All platforms"}` },
                      { value: "", label: "All platforms" },
                      ...Object.entries(platformText).map(([key, name]) => ({ value: key, label: name })),
                    ]} /></div>
                <div className="agent-fields">
                  <div className="agent-field-stack"><label htmlFor="agent-mode">Work mode</label>
                    <SelectBox id="agent-mode" full value={mode} onChange={val => setMode(val)} disabled={busy}
                      options={[
                        { value: "chat", label: "Data Q&A / Reports" },
                        { value: "diagnose", label: "Task diagnostics" },
                        { value: "workflow", label: "Generate workflow draft" },
                      ]} /></div>
                  <div className="agent-field-stack"><label htmlFor="agent-account">Analyze accounts</label>
                    <SelectBox id="agent-account" full value={account} onChange={val => { setAccount(val); setTask(""); }} disabled={busy}
                      options={[
                        { value: "", label: platform ? "All accounts in current scope" : "All platforms, all accounts" },
                        ...accounts.map(item => ({ value: String(item.id), label: `#${item.id} · ${item.nickname || "Unnamed"}${!platform ? ` · ${platformText[item.platform]}` : ""}` })),
                      ]} /></div></div>
                {mode === "diagnose" && <div className="agent-field-stack"><label htmlFor="agent-task">Diagnostic tasks</label>
                  <SelectBox id="agent-task" full value={task} onChange={val => setTask(val)} disabled={busy}
                    options={[
                      { value: "", label: "Select a recent task" },
                      ...availableTasks.map(item => ({
                        value: `${item.task_type}:${item.id}`,
                        label: `${taskText[item.task_type]} #${item.id} · ${item.status || (item.enabled ? "Enable" : "Pause")}${!platform && item.platform ? ` · ${platformText[item.platform]}` : ""}${item.error || item.last_error ? " · Error records found" : ""}`,
                      })),
                    ]} /></div>}
                <details className="agent-details agent-local-summary"><summary>Local data summary{metrics ? ` · ${metrics.accounts} accounts / ${total} tasks` : ""}</summary>
                  <p className="field-help">Of tasks created in the last 7 days, failed / partially completed / uncertain:{metrics ? failures : "—"} items. Filtered by UTC creation time; counts reflect current status and do not represent historical success rates. Data is not refreshed to the platform in real time; account selection only limits this analysis.</p></details>
              </div>
            </details>
            <p className="agent-page-context">Current page:{pageContext?.title || "Workbench"}{scope === "follow" ? " · Follow page range" : " · Use specified range"}</p>
            {currentTask && <button type="button" className="ghost agent-context-action" onClick={useCurrentTask} disabled={busy}>Load into current task for diagnosis <Icon name="next" /></button>}
            {activeSettings && !activeSettings.enabled && <div className="agent-setup-notice"><span>Configure and enable a model first, then you can start chatting.</span><button type="button" className="ghost" onClick={() => setView("settings")}>Configure model <Icon name="next" /></button></div>}
            {!turns.length && <div className="agent-welcome"><span className="agent-welcome-mark"><Icon name="sparkles" /></span><h3>How can I help you?</h3><p>Discuss data, trace root causes, and turn requests into actions pending confirmation.</p>
              <div className="agent-suggestions">{[
                ["Analyze recent anomalies", "chat", "Analyze recent failed tasks, listing evidence, possible causes, and fix verification steps."],
                ["Summarize run status", "chat", "Summarize tasks and account metrics for the last seven days, noting anomalies and data gaps."],
                ["Create workflow", "workflow", "Help me plan keyword collection and profile post monitoring; ask me first if any parameters are missing."],
              ].map(([label, nextMode, value]) => <button key={label} type="button" className="ghost" disabled={busy} onClick={() => { setMode(nextMode); setPrompt(value); focusComposer(); }}>{label}<Icon name="next" /></button>)}</div>
            </div>}
            {hasOlderTurns && <p className="field-help">Showing the last 30 rounds of messages; older records remain stored locally.</p>}
            <ChatMessages turns={turns} busy={busy || running(run)} statusText={statusText} platformText={platformText}
              onRetry={value => { setPrompt(value); focusComposer(); }} renderWorkflow={(workflow, runId) => <WorkflowCard workflow={workflow} busy={busy} onApply={item => apply(item, runId)} />} />
            <ConversationUsage turns={turns} />
          </Tabs.Content>
          <Tabs.Content value="history" forceMount hidden={view !== "history"}>
            <div className="agent-section-head"><h3>Chat history</h3><button type="button" className="ghost agent-new-chat-btn" disabled={busy || running(run)} onClick={newConversation}><Icon name="plus" />New Conversation</button></div>
            <p className="field-help">Opening a conversation won't re-invoke the model. Recent records are grouped by conversation; you can keep asking within the same scope and channel.</p>
            <label className="agent-history-search" htmlFor="agent-history-search">Search conversations<input id="agent-history-search" type="search" maxLength={200} value={historyQuery} placeholder="Search titles or recent questions" onChange={event => setHistoryQuery(event.target.value)} /></label>
            {!conversationList.length ? <div className="agent-empty"><Icon name="clock" /><p>{historyQuery ? "No matching conversations" : "No conversation history yet"}</p></div> : <ul className="agent-history">{conversationList.map(item => {
              const rawTs = item.created_at ? String(item.created_at) : "";
              const parsedTs = rawTs ? new Date(rawTs.endsWith("Z") || /[+-]\d\d:\d\d$/.test(rawTs) ? rawTs : `${rawTs}Z`) : null;
              const timeLabel = parsedTs && !Number.isNaN(parsedTs.getTime()) ? parsedTs.toLocaleString(undefined, { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }) : "";
              return <li key={item.id}><button type="button" className="ghost" disabled={busy || running(run)}
                aria-pressed={(run?.conversation_id || run?.id) === (item.conversation_id || item.id)} onClick={() => loadRun(item.id)}><span>{item.conversation_title || item.prompt}</span><small>{platformText[item.platform] || "All platforms"} · {item.model_name} · {statusText[item.status] || item.status}{timeLabel ? ` · ${timeLabel}` : ""}</small></button></li>;
            })}</ul>}
          </Tabs.Content>
          <Tabs.Content value="settings" forceMount hidden={view !== "settings"}>
            {!!channels.length && <ChannelList channels={channels} activeId={activeChannelId} editingId={editingChannelId} busy={busy} dirty={dirty || addingModel}
              onEdit={editChannel} onActivate={activateChannel} onDelete={removeChannel} onAdd={() => { editChannel(newChannel()); setDirty(true); }} />}
            {settings && <p className="agent-channel-editing">{editingChannelId ? `Editing: ${channelName({ ...settings, id: editingChannelId })}${editingChannelId === activeChannelId ? " · Current channel" : " · Not current channel"}` : "Add new channel · Save, then select to use"}</p>}
            {!settings ? <p role="status">{error ? "Failed to load configuration. Click Refresh at the top to retry." : "Reading configuration…"}</p> : <form id="agent-settings-form" className="agent-form agent-provider-form" onSubmit={save}>
              <label htmlFor="agent-display-name">Display Name<input id="agent-display-name" value={settings.display_name} maxLength={80} placeholder="e.g., My model service"
                onChange={event => updateSetting("display_name", event.target.value)} disabled={busy} /></label>
              <label htmlFor="agent-base">API Address<input id="agent-base" type="url" value={settings.base_url} maxLength={500} placeholder="https://HOST/v1" aria-describedby="agent-base-hint"
                onChange={event => updateSetting("base_url", event.target.value)} disabled={busy} /></label>
              <p id="agent-base-hint" className="field-help agent-input-hint">Enter a domain or a base URL with a prefix such as /v1, without /models or query parameters. In auto mode, inference endpoints entered as a plain domain use the /v1 prefix; for custom root-path endpoints, choose \"Append as-is\" in advanced settings.</p>
              <div className="agent-field-stack agent-protocol-field"><label htmlFor="agent-provider">API Protocol</label>
                <SelectBox id="agent-provider" full value={settings.provider} onChange={val => updateSetting("provider", val)} disabled={busy}
                  options={[
                    { value: "openai_compatible", label: "OpenAI Chat Completions" },
                    { value: "openai_responses", label: "OpenAI Responses" },
                    { value: "anthropic", label: "Anthropic Messages" },
                  ]} /></div>
              <label htmlFor="agent-key">API Key<input id="agent-key" type="password" autoComplete="off" value={settings.api_key} maxLength={4096}
                placeholder={settings.api_key_set ? "Saved; leave blank to keep" : "Enter API key; leave blank if the local service has no authentication"} onChange={event => updateSetting("api_key", event.target.value)} disabled={busy || settings.clear_api_key} /></label>
              {settings.api_key_set && <div className="agent-key-options"><label className="agent-check"><input type="checkbox" checked={settings.clear_api_key}
                onChange={event => updateSetting("clear_api_key", event.target.checked)} disabled={busy} />Clear saved keys</label>
                <p className="field-help">Changing the address or protocol requires re-entering or clearing the key.</p></div>}
              <div className="agent-model-catalog" aria-busy={catalogLoading}>
                <div className="agent-section-head"><label htmlFor="agent-model-catalog">Model Catalog</label>
                  <button type="button" className="ghost" ref={fetchModelsButton} data-spinning={catalogLoading || undefined} disabled={busy || addingModel || !settings.base_url.trim()} onClick={loadModels} aria-label={catalogLoading ? "Fetching…" : "Fetch available models"} title="Fetch the catalog using the current address and key—no need to save first; the generation API is not called">
                    <Icon name="refresh" />{catalogLoading ? "Fetching…" : "Fetch available models"}</button></div>
                {!settings.models.length && <div className="agent-catalog-empty">The model catalog is empty. You can fetch upstream models or add them manually.<br />IDs outside the directory can still be used directly.</div>}
                {!!settings.models.length && <ModelDirectory models={settings.models} currentModel={settings.model} busy={busy || addingModel}
                  onRename={(id, name) => updateSetting("models", settings.models.map(item => item.id === id ? { ...item, name } : item))}
                  onRemove={id => updateSetting("models", settings.models.filter(item => item.id !== id))}
                  onEdit={item => { setEditingModel(item.id); setModelDraft({ id: item.id, name: item.name }); setModelDraftError(""); setAddingModel(true); }} />}
                {!!settings.models.length && <label htmlFor="agent-model-catalog">Model in use</label>}
                <SelectBox id="agent-model-catalog" full hidden={!settings.models.length} value={settings.models.some(item => item.id === settings.model) ? settings.model : ""}
                  disabled={busy || !settings.models.length} onChange={val => { if (val) updateSetting("model", val); }} ariaDescribedBy="agent-catalog-status"
                  options={[
                    { value: "", label: settings.models.length ? "Select a model, or enter an ID directly below" : "No models added yet" },
                    ...settings.models.map(item => ({ value: item.id, label: item.name && item.name !== item.id ? `${item.name} · ${item.id}` : item.id })),
                  ]} />
                <p id="agent-catalog-status" className="field-help" role="status">{catalogLoading ? "Reading upstream model catalog…" : catalog
                  ? `Fetched this time: ${catalog.count} models${catalog.truncated ? "(List may be incomplete)" : ""}${catalog.skipped ? `, ignored ${catalog.skipped} invalid entries` : ""}。${catalog.count ? `Directory total: ${settings.models.length} , check the updates before saving the config.` : "Upstream returned no selectable models; you can still enter a model ID manually."}${catalog.path_prefix_added ? "The directory uses the /v1/models path; the inference path is determined by the path pattern in advanced settings." : ""}`
                  : settings.models.length ? `Directory total: ${settings.models.length} models.` : ""}</p>
                {catalogError && <div className="agent-error" role="alert">{catalogError}{catalog?.models.length ? " The last successfully fetched list has been retained." : ""}</div>}
                <div className="agent-catalog-actions"><button type="button" className="ghost" ref={addModelButton} aria-expanded={addingModel} aria-controls="agent-add-model" disabled={busy || addingModel}
                  onClick={() => { setModelDraftError(""); setAddingModel(true); }}><Icon name="plus" />Add model</button>
                  {!!catalog?.models.length && <button type="button" className="ghost" disabled={busy || addingModel} onClick={() => setPickerOpen(true)}>Reselect model</button>}
                  {settings.models.some(item => item.id === settings.model) && <button type="button" className="ghost" disabled={busy || addingModel} aria-label="Remove from directory" title="Remove from directory only, keep the ID currently in use"
                    onClick={() => updateSetting("models", settings.models.filter(item => item.id !== settings.model))}>Remove from directory</button>}</div>
                {addingModel && <div id="agent-add-model" className="agent-model-editor" role="group" aria-label={editingModel ? "Configure model" : "Add model"}
                  onKeyDown={event => { if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); closeModelEditor(); }
                    else if (event.key === "Enter" && event.target.tagName === "INPUT") { event.preventDefault(); if (!busy) addModel(); } }}>
                  <label htmlFor="agent-new-model-id">Model ID<input id="agent-new-model-id" ref={modelIdInput} maxLength={160} value={modelDraft.id} placeholder="Enter upstream model ID" disabled={busy}
                    aria-invalid={!!modelDraftError} aria-describedby={modelDraftError ? "agent-model-draft-error" : undefined}
                    onChange={event => { setModelDraft(previous => ({ ...previous, id: event.target.value })); setModelDraftError(""); }} /></label>
                  <label htmlFor="agent-new-model-name">Model display name (optional)<input id="agent-new-model-name" maxLength={200} value={modelDraft.name} placeholder="Leave blank to use the model ID" disabled={busy}
                    onChange={event => setModelDraft(previous => ({ ...previous, name: event.target.value }))} /></label>
                  {modelDraftError && <p id="agent-model-draft-error" className="agent-error" role="alert">{modelDraftError}</p>}
                  <div className="agent-catalog-actions"><button type="button" className="ghost" disabled={busy} onClick={closeModelEditor}>{editingModel ? "Cancel edit" : "Cancel add"}</button><button type="button" disabled={busy} onClick={addModel}>{editingModel ? "Save model" : "Add and use"}</button></div>
                </div>}
                <label htmlFor="agent-model">Current model ID<input id="agent-model" value={settings.model} maxLength={160} placeholder="Select from the directory, or enter a model ID directly"
                  onChange={event => updateSetting("model", event.target.value)} disabled={busy} /></label>
              </div>
              <label className="agent-check"><input type="checkbox" checked={settings.enabled} onChange={event => updateSetting("enabled", event.target.checked)} disabled={busy} />Enable AI assistant</label>
              <details className="agent-details agent-advanced-settings"><summary>Advanced settings · Tool calls & MCP</summary><div className="agent-form">
                <div className="agent-field-stack"><label htmlFor="agent-path-mode">Inference API path</label>
                  <SelectBox id="agent-path-mode" full value={settings.api_path_mode} onChange={val => updateSetting("api_path_mode", val)} disabled={busy}
                    options={[
                      { value: "auto", label: "Auto: append /v1 to bare domains; keep existing prefixes" },
                      { value: "exact", label: "Concatenate as-is: keep custom root path" },
                    ]} /></div>
                <label className="agent-check"><input type="checkbox" checked={settings.tool_calling} onChange={event => updateSetting("tool_calling", event.target.checked)} disabled={busy} />Model supports native tool calling</label>
                <p className="field-help">The model catalog does not mean tool capabilities have been verified. Turn this off if tool calling is not supported.</p>
                <div className="agent-field-stack"><label htmlFor="agent-reasoning-mode">Inference / thinking requests</label>
                  <SelectBox id="agent-reasoning-mode" full value={settings.reasoning_mode} onChange={val => updateSetting("reasoning_mode", val)} disabled={busy} ariaDescribedBy="agent-reasoning-hint"
                    options={[
                      { value: "default", label: "Follow upstream default (no extra params)" },
                      ...(settings.provider === "openai_responses"
                        ? [{ value: "summary", label: "Request a displayable reasoning summary" }]
                        : settings.provider === "anthropic"
                          ? [{ value: "adaptive", label: "Adaptive thinking (adaptive)" }, { value: "enabled", label: "Budgeted thinking (enabled, legacy model)" }]
                          : [{ value: "enabled", label: "Enable thinking parameter (e.g., DeepSeek-compatible APIs)" }]),
                    ]} /></div>
                <p id="agent-reasoning-hint" className="field-help">Enabled only when the selected model and channel support it; may increase latency and usage. All modes use streaming requests, showing reasoning content and replies as upstream events arrive. A clear notice appears when only encrypted content exists or the upstream returns nothing; no simulated thinking is generated, and there is no fallback to non-streaming.</p>
                {settings.provider === "anthropic" && settings.reasoning_mode === "enabled" && <label htmlFor="agent-thinking-budget">Thinking budget (tokens)<input id="agent-thinking-budget" type="number" min="1024" max={Math.min(7168, settings.max_output_tokens - 1)} value={settings.thinking_budget} disabled={busy} onChange={event => updateSetting("thinking_budget", Number(event.target.value))} /><span className="field-help">The budget must be smaller than the per-response output cap below to leave room for the final answer.</span></label>}
                <div className="agent-fields agent-fields-3">
                  <label htmlFor="agent-rounds">Maximum analysis rounds<input id="agent-rounds" type="number" min="1" max="6" value={settings.max_rounds} onChange={event => updateSetting("max_rounds", Number(event.target.value))} disabled={busy} /></label>
                  <label htmlFor="agent-timeout">Timeout per request (seconds)<input id="agent-timeout" type="number" min="5" max="90" value={settings.timeout_seconds} onChange={event => updateSetting("timeout_seconds", Number(event.target.value))} disabled={busy} /></label>
                  <label htmlFor="agent-tokens">Max output per request<input id="agent-tokens" type="number" min="256" max="8192" value={settings.max_output_tokens} onChange={event => updateSetting("max_output_tokens", Number(event.target.value))} disabled={busy} /></label>
                </div>
                <div className="agent-field-stack"><label htmlFor="agent-token-param">Compatible API output parameters</label>
                  <SelectBox id="agent-token-param" full value={settings.output_token_parameter} onChange={val => updateSetting("output_token_parameter", val)} disabled={busy}
                    options={[
                      { value: "max_tokens", label: "max_tokens" },
                      { value: "max_completion_tokens", label: "max_completion_tokens" },
                    ]} /></div>
              <label className="agent-check"><input type="checkbox" checked={settings.mcp_enabled} onChange={event => updateSetting("mcp_enabled", event.target.checked)} disabled={busy} />Enable local MCP queries</label>
              <p className="field-help">Enable toggles, tool calls, and MCP are saved and switched per channel. MCP runs in a separate stdio process and exposes only 5 query tools. See the user guide for installation and client configuration.</p>
              </div></details>
            </form>}
          </Tabs.Content>
        </div>
      </Tabs.Root>
      <button type="button" className="ghost agent-jump-latest" hidden={!newMessages || view !== "chat"} onClick={() => { stickToBottom.current = true; scroll.current.scrollTop = scroll.current.scrollHeight; setNewMessages(false); }}>View latest messages ↓</button>
      <div className="agent-composer-dock" hidden={view !== "chat"}>
        <form id="agent-composer-form" onSubmit={submit}>
          <label className="agent-compose-label" htmlFor="agent-prompt"><span>Issue or request</span><textarea id="agent-prompt" ref={composer} rows={2} maxLength={4000} required value={prompt}
            placeholder={mode === "workflow" ? "Describe the task you want to create; review the draft before confirming…" : turns.length ? "Ask a follow-up, or describe a new issue…" : "Type a message, press Enter to send…"}
            onChange={event => setPrompt(event.target.value)} disabled={busy}
            onCompositionStart={() => { composing.current = true; }} onCompositionEnd={() => { composing.current = false; }}
            onKeyDown={event => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing && !composing.current && event.nativeEvent.keyCode !== 229) {
              event.preventDefault(); if (canSend) event.currentTarget.form.requestSubmit();
            } }} /></label>
          <div className="agent-compose-controls"><span className="agent-compose-state">{dirty || addingModel ? "Model configuration has unsaved changes. Please save first." : !activeSettings?.enabled ? "Configure and enable a model first" : running(run) ? "Analyzing · can stop or collapse" : turns.length ? canContinue ? "Continuous conversation · references up to the last 8 turns" : "Scope or channel has changed · next message will start a new conversation" : "Send only desensitized info for the selected scope"}</span>
            {running(run) ? <button type="button" className="agent-send-button agent-stop-button" disabled={busy} onClick={stop}><Icon name="x" />Stop analysis</button> : <button type="submit" className="agent-send-button" disabled={!canSend}><Icon name="send" />{busy ? "Sending…" : mode === "workflow" ? "Generate draft" : "Send"}</button>}
          </div>
        </form>
        <p className="agent-keyboard-help">Enter to send · Shift+Enter for newline · Confirm before actions</p>
      </div>
      <div className="agent-settings-footer" hidden={view !== "settings" || !settings}>
        <button type="button" className="ghost agent-test-connection" disabled={busy || dirty || !editingChannelId || !settings?.base_url || !settings?.model}
          onClick={() => perform(async current => { const data = await post(`/channels/${editingChannelId}/test`); if (current()) (data.ok ? setNotice : setError)(data.detail); })}>Test saved configuration</button>
        <button type="button" className="ghost" disabled={busy} onClick={cancelSettings}>Cancel</button>
        <button type="submit" form="agent-settings-form" disabled={busy || addingModel} aria-label="Save configuration" title={addingModel ? "Add or cancel the current model first" : undefined}>{busy ? "Processing…" : "Save configuration"}</button>
      </div>
      <footer className="agent-window-footer"><Icon name="shield" /><span>Evidence-based analysis · Confirm before proceeding</span><span>{running(run) ? "Analyzing" : "CreatorHub"}</span></footer>
    </section>
    {settings && <ModelPicker open={pickerOpen && open && view === "settings"} available={catalog?.models || []} configured={settings.models}
      returnFocus={fetchModelsButton} onOpenChange={setPickerOpen} onApply={models => {
        setSettings(previous => ({ ...previous, models, model: previous.model || models[0]?.id || "" })); setDirty(true); setNotice("");
      }} />}
    <button id="agent-launcher" type="button" ref={launcher} className="agent-launcher" aria-label={open ? "Collapse global AI assistant" : "Open global AI assistant"}
      aria-expanded={open} aria-haspopup="dialog" aria-controls="agent-dialog" onClick={() => open ? minimize() : show()}>
      <Icon name="automation" /><span>{open ? "Collapse assistant" : running(run) ? "Analyzing…" : "AI Assistant"}</span>
      {running(run) && <span className="agent-running-dot" aria-hidden="true" />}
    </button>
  </div>;
}
