import React, { useState, useEffect, useLayoutEffect, useMemo, useCallback, useRef } from "react";
import { createPortal } from "react-dom";
import { Icon, SelectBox } from "../ui/primitives";
import {
  PLATFORMS,
  PF_MAP,
  ROLE_META,
  GROUP_COLOR_META,
  matrixApi,
  matrixToast,
  fmtCount,
  fmtDelta,
  safeThumb,
} from "./constants";

const HEALTH_FILTERS = [
  { key: "all", label: "All Accounts", tone: "neutral" },
  { key: "invalid", label: "Login expired", tone: "danger" },
  { key: "proxy_issue", label: "Proxy failure", tone: "danger" },
  { key: "shared_proxy", label: "Shared Proxy Reminder", tone: "warn" },
  { key: "no_proxy", label: "Direct connection risk notice", tone: "warn" },
  { key: "risk", label: "Risk-control cooldown", tone: "warn" },
  { key: "unread_dm", label: "Unread DMs", tone: "accent" },
  { key: "healthy", label: "Healthy & available", tone: "ok" },
];

const HEALTH_BADGE = {
  healthy: { text: "Health normal", cls: "ok" },
  invalid: { text: "Login expired", cls: "danger" },
  proxy_issue: { text: "Proxy failure", cls: "danger" },
  shared_proxy: { text: "Shared Proxy Reminder", cls: "warn" },
  risk: { text: "Risk control / cooldown", cls: "warn" },
  no_proxy: { text: "Local direct connection alert", cls: "warn" },
};

function AccountContextMenu({ menu, items, onClose }) {
  const menuRef = useRef(null);
  const [pos, setPos] = useState(() => ({ left: menu.x, top: menu.y, ready: false }));
  const [activeIdx, setActiveIdx] = useState(-1);

  const actionItems = useMemo(
    () => items.filter(it => it && it.type !== "separator" && !it.disabled),
    [items]
  );

  useLayoutEffect(() => {
    const el = menuRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pad = 10;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let left;
    let top;
    if (menu.anchorRect) {
      left = menu.anchorRect.right - rect.width;
      top = menu.anchorRect.bottom + 6;
      if (top + rect.height > vh - pad) {
        top = menu.anchorRect.top - rect.height - 6;
      }
    } else {
      left = menu.x;
      top = menu.y;
      if (left + rect.width > vw - pad) left = menu.x - rect.width;
      if (top + rect.height > vh - pad) top = menu.y - rect.height;
    }
    left = Math.max(pad, Math.min(left, vw - rect.width - pad));
    top = Math.max(pad, Math.min(top, vh - rect.height - pad));
    setPos({ left, top, ready: true });
    setActiveIdx(-1);
    el.focus({ preventScroll: true });
  }, [menu.x, menu.y, menu.anchorRect, menu.acc.id]);

  const invokeItem = useCallback(item => {
    if (!item || item.disabled) return;
    onClose();
    setTimeout(() => item.onSelect?.(), 0);
  }, [onClose]);

  useEffect(() => {
    const onPointerDown = e => {
      if (menuRef.current?.contains(e.target)) return;
      const trigger = e.target?.closest?.("[data-mx-ctx-trigger]");
      if (trigger && menu.fromButton && Number(trigger.dataset.mxCtxTrigger) === menu.acc.id) return;
      onClose();
    };
    const onContextMenuOutside = e => {
      if (menuRef.current?.contains(e.target)) {
        e.preventDefault();
        return;
      }
      onClose();
    };
    const onScroll = e => {
      if (menuRef.current?.contains(e.target)) return;
      onClose();
    };
    const onResizeOrBlur = () => onClose();
    const onKeyDown = e => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }
      if (!actionItems.length) return;
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setActiveIdx(prev => (prev + 1) % actionItems.length);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setActiveIdx(prev => (prev <= 0 ? actionItems.length - 1 : prev - 1));
      } else if (e.key === "Home") {
        e.preventDefault();
        setActiveIdx(0);
      } else if (e.key === "End") {
        e.preventDefault();
        setActiveIdx(actionItems.length - 1);
      } else if ((e.key === "Enter" || e.key === " ") && activeIdx >= 0 && actionItems[activeIdx]) {
        e.preventDefault();
        invokeItem(actionItems[activeIdx]);
      }
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("contextmenu", onContextMenuOutside, true);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onResizeOrBlur);
    window.addEventListener("blur", onResizeOrBlur);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("contextmenu", onContextMenuOutside, true);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onResizeOrBlur);
      window.removeEventListener("blur", onResizeOrBlur);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [onClose, actionItems, activeIdx, invokeItem, menu.acc.id, menu.fromButton]);

  const pf = PF_MAP[menu.acc.platform] || { name: menu.acc.platform, short: menu.acc.platform, color: "#64748b" };
  let cursor = -1;

  return createPortal(
    <div
      ref={menuRef}
      role="menu"
      tabIndex={-1}
      aria-label={`${menu.acc.display_name} Account Actions Menu`}
      className="wb-menu mx-context-menu"
      data-state="open"
      style={{
        left: `${pos.left}px`,
        top: `${pos.top}px`,
        visibility: pos.ready ? "visible" : "hidden",
      }}
      onContextMenu={e => e.preventDefault()}
    >
      <div className="wb-menu-label mx-ctx-head">
        <span className="mx-sel-dot" style={{ background: pf.color }} aria-hidden="true" />
        <span className="mx-ctx-title" title={menu.acc.display_name}>{menu.acc.display_name}</span>
        <span className="mx-ctx-pf">{pf.short}</span>
      </div>
      {items.map((item, idx) => {
        if (!item) return null;
        if (item.type === "separator") {
          return <div key={`sep-${idx}`} role="separator" className="wb-menu-separator" />;
        }
        const actionIndex = item.disabled ? -1 : ++cursor;
        const highlighted = actionIndex >= 0 && activeIdx === actionIndex;
        return (
          <div
            key={item.key || idx}
            role="menuitem"
            tabIndex={-1}
            className="wb-menu-item"
            data-danger={item.danger ? "" : undefined}
            data-disabled={item.disabled ? "" : undefined}
            data-highlighted={highlighted ? "" : undefined}
            aria-disabled={item.disabled || undefined}
            onPointerEnter={() => { if (actionIndex >= 0) setActiveIdx(actionIndex); }}
            onPointerLeave={() => { if (activeIdx === actionIndex) setActiveIdx(-1); }}
            onClick={e => {
              e.stopPropagation();
              invokeItem(item);
            }}
          >
            {item.icon && <Icon name={item.icon} />}
            <span className="mx-ctx-lbl">{item.label}</span>
          </div>
        );
      })}
    </div>,
    document.body
  );
}

export function AccountMatrixCenter({ ctx }) {
  const bridge = window.CreatorHubBridge;
  const actions = bridge?.accountActions;

  const [payload, setPayload] = useState({ items: [], groups: [], all_tags: [] });
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState(() => {
    try { return localStorage.getItem("dym-acc-view") || "groups"; } catch { return "groups"; }
  });
  const [pfFilter, setPfFilter] = useState("auto"); // auto follows ctx, or explicit "all" / pf
  const [healthFilter, setHealthFilter] = useState(() => {
    const preset = window.__chAccountPresetFilter || "all";
    window.__chAccountPresetFilter = "";
    return preset;
  });
  const [groupFilter, setGroupFilter] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [query, setQuery] = useState("");
  const [sortBy, setSortBy] = useState("default");
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [collapsedGroups, setCollapsedGroups] = useState(() => new Set());

  // Quick Add Account bar platform selector
  const [loginPf, setLoginPf] = useState(ctx.platform || "douyin");

  // Modals / Inline Wizards
  const [editingMeta, setEditingMeta] = useState(null); // single account meta editor
  const [groupModal, setGroupModal] = useState(null); // { mode: 'create'|'edit', name, rename_to, color, description, preferred_country }
  const [contextMenu, setContextMenu] = useState(null); // { acc, x, y, anchorRect, fromButton }
  const contextMenuRef = useRef(null);
  contextMenuRef.current = contextMenu;
  const [batchTask, setBatchTask] = useState(null); // Backend concurrent batch task synced from global SSE
  const [dismissedBatchKey, setDismissedBatchKey] = useState("");
  const sseRefreshTimerRef = useRef(null);
  const completedBatchToastRef = useRef(new Set());
  const batchRunning = !!(batchTask && (batchTask.status === "queued" || batchTask.status === "running"));

  // Sequential Relogin Queue
  const [reloginQueue, setReloginQueue] = useState(null); // { list: [...], index: 0, statusText: '', running: false }
  const reloginPollRef = useRef(null);

  useEffect(() => {
    setPfFilter("auto");
    setGroupFilter("");
    setSelectedIds(new Set());
    setContextMenu(null);
    if (!ctx.globalMode && ctx.platform) setLoginPf(ctx.platform);
  }, [ctx.globalMode, ctx.platform]);

  useEffect(() => {
    if (ctx.tab !== "accounts") setContextMenu(null);
  }, [ctx.tab]);

  const effectivePf = ctx.globalMode
    ? (pfFilter === "auto" ? "all" : pfFilter)
    : ctx.platform;
  const activeLoginPf = ctx.globalMode ? loginPf : (ctx.platform || "douyin");

  const load = useCallback(async () => {
    try {
      const res = await matrixApi("/api/matrix/accounts");
      const items = Array.isArray(res.items) ? res.items : [];
      setPayload({
        items,
        groups: Array.isArray(res.groups) ? res.groups : [],
        all_tags: Array.isArray(res.all_tags) ? res.all_tags : [],
      });
      const validIds = new Set(items.map(item => item.id));
      setSelectedIds(prev => {
        if (!prev.size) return prev;
        let changed = false;
        const next = new Set();
        prev.forEach(id => {
          if (validIds.has(id)) next.add(id);
          else changed = true;
        });
        return changed ? next : prev;
      });
      setContextMenu(prev => {
        if (!prev) return prev;
        const updated = items.find(item => item.id === prev.acc.id);
        return updated ? { ...prev, acc: updated } : null;
      });
    } catch (_) {
      // keep existing items on transient failure
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const onRefresh = () => load();
    const onPreset = e => {
      if (e.detail) {
        setHealthFilter(e.detail);
        setViewMode("table");
      }
    };
    window.addEventListener("creatorhub:matrix:refresh", onRefresh);
    window.addEventListener("creatorhub:account-filter", onPreset);

    const syncBatchFromHub = () => {
      const list = (window.CreatorHubProgress?.getTasks?.() || []).filter(t => t.category === "matrix_batch");
      const active = list.find(t => t.status === "queued" || t.status === "running");
      const picked = active || list[0] || null;
      setBatchTask(picked);
      if (picked && ["completed", "failed", "canceled"].includes(picked.status) && !completedBatchToastRef.current.has(picked.task_key)) {
        completedBatchToastRef.current.add(picked.task_key);
        const m = picked.metrics || {};
        if (picked.status === "completed") {
          matrixToast(`${picked.title}Done: success ${m.ok || 0} items${m.failed ? `, failed/skipped ${m.failed} items` : ""}`, m.failed ? "info" : "ok", 5500);
        } else if (picked.status === "canceled") {
          matrixToast(`${picked.title}Stopped (completed ${m.done || 0}/${m.total || 0}）`, "info", 4500);
        }
        const deletedIds = picked.extra?.deleted_ids || [];
        if (deletedIds.length) {
          const removedSet = new Set(deletedIds);
          setSelectedIds(prev => {
            const next = new Set();
            prev.forEach(id => { if (!removedSet.has(id)) next.add(id); });
            return next;
          });
          window.refreshMonitors?.();
          window.refreshCommentRules?.();
          window.refreshCommentTasks?.();
          window.refreshPublish?.();
        }
        load();
        window.refreshAccounts?.();
      }
    };
    const onProgressUpdate = e => {
      const t = e.detail?.task;
      if (!t || t.category === "matrix_batch") syncBatchFromHub();
    };
    const onAccountRowUpdated = () => {
      if (sseRefreshTimerRef.current) return;
      sseRefreshTimerRef.current = setTimeout(() => {
        sseRefreshTimerRef.current = null;
        load();
      }, 650);
    };
    syncBatchFromHub();
    window.addEventListener("creatorhub:progress:update", onProgressUpdate);
    window.addEventListener("creatorhub:sse:matrix.account_updated", onAccountRowUpdated);

    const timer = setInterval(() => {
      if (!document.hidden && ctx.tab === "accounts" && !editingMeta && !groupModal && !contextMenuRef.current) load();
    }, 9000);
    return () => {
      clearInterval(timer);
      clearTimeout(sseRefreshTimerRef.current);
      window.removeEventListener("creatorhub:matrix:refresh", onRefresh);
      window.removeEventListener("creatorhub:account-filter", onPreset);
      window.removeEventListener("creatorhub:progress:update", onProgressUpdate);
      window.removeEventListener("creatorhub:sse:matrix.account_updated", onAccountRowUpdated);
      clearTimeout(reloginPollRef.current);
    };
  }, [load, ctx.tab, editingMeta, groupModal]);

  // Hide legacy 3-column #acc-table UI while keeping DOM nodes intact
  useEffect(() => {
    const card = document.querySelector('[data-panel="accounts"] [data-section="accounts"]');
    if (!card) return;
    card.classList.add("mx-accounts-enhanced");
    return () => card.classList.remove("mx-accounts-enhanced");
  }, []);

  const switchView = mode => {
    setContextMenu(null);
    setViewMode(mode);
    try { localStorage.setItem("dym-acc-view", mode); } catch {}
  };

  // Scope accounts by platform first (for accurate health pill counts)
  const pfScopedItems = useMemo(() => {
    if (!effectivePf || effectivePf === "all") return payload.items;
    return payload.items.filter(a => a.platform === effectivePf);
  }, [payload.items, effectivePf]);

  const healthCounts = useMemo(() => {
    const c = { all: pfScopedItems.length, invalid: 0, proxy_issue: 0, shared_proxy: 0, risk: 0, no_proxy: 0, unread_dm: 0, healthy: 0 };
    pfScopedItems.forEach(a => {
      if (c[a.health_state] !== undefined) c[a.health_state]++;
      if (a.unread_dm > 0) c.unread_dm++;
    });
    return c;
  }, [pfScopedItems]);

  const filteredItems = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const list = pfScopedItems.filter(a => {
      if (healthFilter !== "all") {
        if (healthFilter === "unread_dm") {
          if (!(a.unread_dm > 0)) return false;
        } else if (a.health_state !== healthFilter) {
          return false;
        }
      }
      if (groupFilter === "__ungrouped__" && a.group_name) return false;
      if (groupFilter && groupFilter !== "__ungrouped__" && a.group_name !== groupFilter) return false;
      if (roleFilter && a.account_role !== roleFilter) return false;
      if (!needle) return true;
      const hay = [
        a.display_name, a.nickname, a.alias, a.douyin_id, a.sec_uid,
        a.group_name, a.exit_ip, a.fp_country, a.fp_city, PF_MAP[a.platform]?.name,
        ...(a.tags || []),
      ].join(" ").toLowerCase();
      return hay.includes(needle);
    });

    const sorted = [...list];
    if (sortBy === "followers") sorted.sort((a, b) => b.follower_count - a.follower_count);
    else if (sortBy === "delta") sorted.sort((a, b) => b.fans_delta - a.fans_delta);
    else if (sortBy === "unread") sorted.sort((a, b) => b.unread_dm - a.unread_dm);
    else if (sortBy === "tasks") sorted.sort((a, b) => (b.tasks?.total || 0) - (a.tasks?.total || 0));
    else sorted.sort((a, b) => (Number(b.pinned) - Number(a.pinned)) || (a.sort_order - b.sort_order) || (a.id - b.id));
    return sorted;
  }, [pfScopedItems, healthFilter, groupFilter, roleFilter, query, sortBy]);

  // Group buckets for Group Matrix View
  const groupedBuckets = useMemo(() => {
    const groupMetaByName = new Map(payload.groups.map(g => [g.name, g]));
    const map = new Map();
    payload.groups.forEach(g => {
      map.set(g.name, { meta: g, accounts: [] });
    });
    const ungrouped = [];
    filteredItems.forEach(acc => {
      if (!acc.group_name) {
        ungrouped.push(acc);
      } else {
        if (!map.has(acc.group_name)) {
          map.set(acc.group_name, {
            meta: groupMetaByName.get(acc.group_name) || { name: acc.group_name, color: "blue", description: "" },
            accounts: [],
          });
        }
        map.get(acc.group_name).accounts.push(acc);
      }
    });
    const out = [...map.values()].filter(b => (
      b.accounts.length > 0
      || (ctx.globalMode && !query && healthFilter === "all" && !roleFilter && (!groupFilter || groupFilter === b.meta.name))
      || (!ctx.globalMode && groupFilter && groupFilter === b.meta.name)
    ));
    if (ungrouped.length > 0 || out.length === 0) {
      out.push({
        meta: {
          name: "",
          label: "Ungrouped accounts",
          color: "slate",
          description: ctx.globalMode
            ? "Recommended: group by cross-platform persona or business team for easy one-click bulk sending and batch management"
            : "Can be grouped by business line or persona for easier batch management and same-platform multi-account mass sends",
        },
        accounts: ungrouped,
        isUngrouped: true,
      });
    }
    return out;
  }, [filteredItems, payload.groups, query, healthFilter, roleFilter, groupFilter, ctx.globalMode]);

  const toggleOne = id => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const toggleGroupSelection = accounts => {
    const ids = accounts.map(a => a.id);
    setSelectedIds(prev => {
      const next = new Set(prev);
      const allSelected = ids.length > 0 && ids.every(id => next.has(id));
      ids.forEach(id => { if (allSelected) next.delete(id); else next.add(id); });
      return next;
    });
  };

  const toggleSelectAllVisible = () => {
    const ids = filteredItems.map(a => a.id);
    const allIn = ids.length > 0 && ids.every(id => selectedIds.has(id));
    if (allIn) {
      setSelectedIds(prev => {
        const next = new Set(prev);
        ids.forEach(id => next.delete(id));
        return next;
      });
    } else {
      setSelectedIds(prev => new Set([...prev, ...ids]));
    }
  };

  const refreshEverything = async () => {
    await load();
    actions?.refreshAll?.();
  };

  // Single account pin quick toggle
  const togglePin = async acc => {
    try {
      await matrixApi(`/api/accounts/${acc.id}/meta`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pinned: !acc.pinned }),
      });
      load();
    } catch (e) {
      matrixToast("Failed to update pin:" + e.message, "err");
    }
  };

  // Batch operations
  const runBatchApi = async (body, okMsg) => {
    const ids = [...selectedIds];
    if (!ids.length) return;
    try {
      const res = await matrixApi("/api/matrix/accounts/batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ account_ids: ids, ...body }),
      });
      matrixToast(typeof okMsg === "function" ? okMsg(res) : okMsg, "ok");
      if (res && res.warning) {
        setTimeout(() => matrixToast("⚠️ " + res.warning, "info", 6500), 280);
      }
      await refreshEverything();
    } catch (e) {
      matrixToast("Batch operation failed:" + e.message, "err");
    }
  };

  const handleBatchGroup = async () => {
    const options = [
      ...payload.groups.map(g => ({ value: g.name, label: g.name })),
      { value: "__new__", label: "Enter new matrix group name…" },
      { value: "", label: "Remove from group (set as ungrouped)" },
    ];
    const picked = await window.uiSelect?.({
      title: `Batch assign matrix groups (selected ${selectedIds.size} accounts)`,
      hint: "Cross-platform accounts can be grouped into the same IP persona group or business group for easy aggregated comparison and one-click bulk posting.",
      options,
      value: payload.groups[0]?.name || "__new__",
    });
    if (picked === null || picked === undefined) return;
    let groupName = picked;
    if (picked === "__new__") {
      const custom = await window.uiPrompt?.({
        title: "New Matrix Group and Move Selected Accounts In",
        hint: "e.g., Outdoor camping – main IP, Beauty matrix group A, scraping-only tool account pool",
        placeholder: "Enter matrix group name",
      });
      if (!custom || !custom.trim()) return;
      groupName = custom.trim();
      await matrixApi("/api/matrix/groups", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: groupName, color: "blue" }),
      }).catch(() => {});
    }
    await runBatchApi({ action: "set_group", group_name: groupName }, groupName ? `Moved into "${groupName}」` : "Removed from group");
  };

  const handleBatchRole = async () => {
    const picked = await window.uiSelect?.({
      title: `Batch set account roles (selected ${selectedIds.size} accounts)`,
      hint: "Mark your core main account as \"Creator Main\" to avoid accidentally using it for high-frequency crawling; mark tool alt accounts as \"Collection Alts\".",
      options: [
        { value: "publish", label: "Main creator account (focused on posting / DMs, avoiding high-frequency scraping)" },
        { value: "crawler", label: "Alt accounts for collection (dedicated to monitoring / keyword & comment collection)" },
        { value: "hybrid", label: "General-purpose (for both publishing and collection)" },
      ],
      value: "publish",
    });
    if (!picked) return;
    await runBatchApi({ action: "set_role", account_role: picked }, `Bulk set to "$"{ROLE_META[picked]?.label || picked}」`);
  };

  const handleBatchTags = async () => {
    const raw = await window.uiPrompt?.({
      title: `Batch add tags (selected ${selectedIds.size} accounts)`,
      hint: "Separate multiple tags with commas; type CLEAR to clear the selected account's tags.",
      placeholder: "e.g., main monetization, daily updates, US region",
    });
    if (raw === null || raw === undefined || !raw.trim()) return;
    if (raw.trim().toUpperCase() === "CLEAR") {
      await runBatchApi({ action: "clear_tags" }, "Cleared tags for selected accounts");
    } else {
      await runBatchApi({ action: "add_tags", tags: raw }, "Bulk-added tags");
    }
  };

  const handleBatchRuntime = async () => {
    let catalog;
    try {
      catalog = await matrixApi("/api/browser-backends");
    } catch (e) {
      matrixToast("Failed to load kernel list:" + e.message, "err");
      return;
    }
    const opts = typeof window.browserChoiceOptions === "function"
      ? window.browserChoiceOptions(catalog, { localOnly: false })
      : [{ value: "default", label: "Follow global default" }, { value: "local", label: "System Chrome / Patchright" }];
    const selected = await window.uiSelect?.({
      title: `Batch switch browser kernel (selected ${selectedIds.size} accounts)`,
      hint: "If Xiaohongshu accounts are included, they will automatically keep the system's native Chrome environment, while other platforms switch to the selected kernel.",
      options: opts,
      value: "default",
    });
    if (!selected) return;
    const [backend, runtimeId = ""] = String(selected).split("::", 2);
    await runBatchApi(
      { action: "set_browser_backend", browser_backend: backend || "default", browser_runtime_id: runtimeId },
      res => `Switched to ${res.updated} account kernels ${res.skipped_xhs ? `(auto-skipped ${res.skipped_xhs} native Xiaohongshu accounts)` : ""}`
    );
  };

  const startBackendBatchJob = async (action, targetIds = null) => {
    const ids = Array.isArray(targetIds) ? targetIds : [...selectedIds];
    if (!ids.length || batchRunning) return;
    setDismissedBatchKey("");
    try {
      const job = await matrixApi("/api/matrix/batch-jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, account_ids: ids }),
      });
      matrixToast(`Started "$"{job.label}」（${job.total} accounts · concurrency ${job.concurrency}), continues in the background even when switching pages`, "info", 4200);
    } catch (e) {
      matrixToast("Failed to start batch task:" + e.message, "err");
    }
  };

  const handleBatchSequentialCheck = async kind => {
    await startBackendBatchJob(kind === "proxy" ? "test_proxy" : "refresh_profile");
  };

  const handleBatchDelete = async () => {
    const ids = [...selectedIds];
    if (!ids.length || batchRunning) return;
    const targets = ids.map(id => payload.items.find(a => a.id === id)).filter(Boolean);
    const preview = targets.slice(0, 5).map(a => a.display_name).join("、");
    const suffix = targets.length > 5 ? ` etc., $ in total{targets.length} accounts` : `(Total ${ids.length} accounts)`;
    const ok = await window.uiConfirm?.({
      title: `Batch delete ${ids.length} accounts`,
      message: `About to delete: ${preview || `Selected accounts`}${suffix}。\nDelete后将Cancel未执行任务、停用关联规则与Monitor并清理独占登录环境，历史内容保留；有任务正在执行中的Account将自动跳过。`,
      okText: `Confirm delete (${ids.length})`,
      danger: true,
    });
    if (!ok) return;
    await startBackendBatchJob("delete_accounts", ids);
  };

  const openEditMeta = useCallback(acc => {
    setEditingMeta({
      id: acc.id,
      nickname: acc.nickname,
      platform: acc.platform,
      alias: acc.alias || "",
      group_name: acc.group_name || "",
      account_role: acc.account_role || "hybrid",
      tagsText: (acc.tags || []).join(", "),
      pinned: !!acc.pinned,
    });
  }, []);

  const closeSingleBrowser = useCallback(async acc => {
    try {
      await matrixApi("/api/matrix/accounts/batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ account_ids: [acc.id], action: "close_browsers" }),
      });
      matrixToast("Closed the browser window for this account", "ok");
      load();
    } catch (e) {
      matrixToast("Failed to close browser:" + e.message, "err");
    }
  }, [load]);

  const closeContextMenu = useCallback(() => setContextMenu(null), []);

  const openAccountMenu = useCallback((acc, e, fromButton = false) => {
    if (!fromButton && e.shiftKey) return;
    e.preventDefault();
    e.stopPropagation();
    if (fromButton) {
      const rect = e.currentTarget.getBoundingClientRect();
      setContextMenu(prev => (
        prev && prev.fromButton && prev.acc.id === acc.id
          ? null
          : { acc, x: rect.right, y: rect.bottom + 6, anchorRect: rect, fromButton: true }
      ));
      return;
    }
    setContextMenu({ acc, x: e.clientX, y: e.clientY, anchorRect: null, fromButton: false });
  }, []);

  const contextMenuItems = useMemo(() => {
    if (!contextMenu?.acc) return [];
    const acc = contextMenu.acc;
    const checked = selectedIds.has(acc.id);
    const items = [];
    if (acc.health_state === "invalid") {
      items.push({ key: "relogin", icon: "qr", label: "Rescan QR code to complete login", onSelect: () => actions?.relogin?.(acc.id) });
    } else {
      items.push({
        key: "browser",
        icon: "external",
        label: acc.browser_open ? "Bring to front / Restart browser" : "Launch standalone browser",
        onSelect: () => actions?.openBrowser?.(acc.id),
      });
    }
    if (acc.browser_open) {
      items.push({ key: "close-browser", icon: "x", label: "Close Browser Window", onSelect: () => closeSingleBrowser(acc) });
    }
    items.push({ key: "hub", icon: "library", label: "View data / DMs", onSelect: () => bridge?.openAccount?.(acc.id) });
    items.push({ key: "refresh", icon: "refresh", label: "Refresh profile and login state", onSelect: () => actions?.refreshProfile?.(acc.id) });
    if (acc.health_state !== "invalid") {
      items.push({ key: "relogin-alt", icon: "qr", label: "Rescan QR code to log in", onSelect: () => actions?.relogin?.(acc.id) });
    }
    items.push({ type: "separator" });
    items.push({ key: "meta", icon: "edit", label: "Edit category / notes / tags", onSelect: () => openEditMeta(acc) });
    items.push({ key: "pin", icon: "star", label: acc.pinned ? "Unpin" : "Pin core account", onSelect: () => togglePin(acc) });
    items.push({ key: "select", icon: "check", label: checked ? "Uncheck" : "Select this account", onSelect: () => toggleOne(acc.id) });
    items.push({ type: "separator" });
    items.push({ key: "proxy", icon: "globe", label: "Configure dedicated proxy", onSelect: () => actions?.setProxy?.(acc.id) });
    if (acc.has_proxy) {
      items.push({ key: "test-proxy", icon: "network", label: "Test proxy connectivity", onSelect: () => actions?.testProxy?.(acc.id) });
    }
    items.push({ key: "fp", icon: "fingerprint", label: "Device fingerprint configuration", onSelect: () => actions?.manageFingerprint?.(acc.id) });
    items.push({ key: "backend", icon: "settings", label: "Switch browser kernel", onSelect: () => actions?.setBrowserBackend?.(acc.id) });
    if (acc.browser_backend === "fingerprint_chromium") {
      items.push({ key: "env-check", icon: "shield", label: "Open environment check page", onSelect: () => actions?.checkEnvironment?.(acc.id) });
    }
    items.push({ type: "separator" });
    items.push({ key: "delete", icon: "trash", label: "Delete account", danger: true, onSelect: () => actions?.delAccount?.(acc.id) });
    return items;
  }, [contextMenu, selectedIds, actions, bridge, closeSingleBrowser, openEditMeta]);

  // Sequential Relogin Wizard for invalid accounts
  const startSequentialRelogin = list => {
    const invalidList = list.filter(a => a.health_state === "invalid" || a.status === "invalid");
    if (!invalidList.length) {
      matrixToast("No expired accounts need re-login", "info");
      return;
    }
    const queueObj = { list: invalidList, index: 0, statusText: "Preparing to launch the login window for account 1…", running: true };
    setReloginQueue(queueObj);
    triggerReloginStep(invalidList, 0);
  };

  const triggerReloginStep = async (list, idx) => {
    clearTimeout(reloginPollRef.current);
    if (idx >= list.length) {
      setReloginQueue(null);
      matrixToast("All items in the continuous QR-scan re-registration queue are complete ✓", "ok", 5000);
      refreshEverything();
      return;
    }
    const acc = list[idx];
    setReloginQueue({ list, index: idx, statusText: `Opening "${acc.display_name}」(${PF_MAP[acc.platform]?.name}) login window…`, running: true });
    try {
      const res = await matrixApi(`/api/accounts/${acc.id}/relogin/start?scope=auto`, { method: "POST" });
      setReloginQueue({ list, index: idx, statusText: "Scan the QR code to log in from the pop-up browser window; the next account will load automatically after success…", running: true });
      const poll = async () => {
        try {
          const st = await matrixApi(`/api/login/browser/poll?task_id=${encodeURIComponent(res.task_id)}`);
          if (st.status === "confirmed") {
            matrixToast(`「${acc.display_name}' backfilled successfully`, "ok");
            refreshEverything();
            triggerReloginStep(list, idx + 1);
            return;
          }
          if (st.status === "expired" || st.status === "error") {
            setReloginQueue({ list, index: idx, statusText: `QR scan not completed (${st.error || st.status}), you can retry or skip to the next`, running: false });
            return;
          }
          reloginPollRef.current = setTimeout(poll, 800);
        } catch (_) {
          setReloginQueue({ list, index: idx, statusText: "Status polling interrupted; retry manually or move on to the next", running: false });
        }
      };
      poll();
    } catch (e) {
      setReloginQueue({ list, index: idx, statusText: `Failed to start: ${e.message}`, running: false });
    }
  };

  const saveAccountMetaModal = async e => {
    e.preventDefault();
    if (!editingMeta) return;
    try {
      await matrixApi(`/api/accounts/${editingMeta.id}/meta`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          alias: editingMeta.alias,
          group_name: editingMeta.group_name,
          account_role: editingMeta.account_role,
          tags: editingMeta.tagsText,
          pinned: editingMeta.pinned,
        }),
      });
      matrixToast("Account matrix grouping saved", "ok");
      setEditingMeta(null);
      refreshEverything();
    } catch (err) {
      matrixToast("Save failed: " + err.message, "err");
    }
  };

  const saveGroupModal = async e => {
    e.preventDefault();
    if (!groupModal) return;
    try {
      await matrixApi("/api/matrix/groups", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: groupModal.mode === "edit" ? groupModal.originalName : groupModal.name,
          rename_to: groupModal.name,
          color: groupModal.color,
          description: groupModal.description,
          preferred_country: groupModal.preferred_country,
        }),
      });
      matrixToast("Matrix groups saved", "ok");
      setGroupModal(null);
      load();
    } catch (err) {
      matrixToast("Failed to save group:" + err.message, "err");
    }
  };

  const deleteGroup = async name => {
    const ok = await window.uiConfirm?.({
      title: `Disband matrix group "${name}」`,
      message: "This only removes the group classification (accounts in the group will become ungrouped; no accounts or login sessions will be deleted). Continue?",
      okText: "Remove group",
      danger: true,
    });
    if (!ok) return;
    try {
      await matrixApi(`/api/matrix/groups/${encodeURIComponent(name)}`, { method: "DELETE" });
      matrixToast(`Removed group "${name}」`, "ok");
      setGroupModal(null);
      if (groupFilter === name) setGroupFilter("");
      load();
    } catch (err) {
      matrixToast("Failed to delete group:" + err.message, "err");
    }
  };

  const jumpGroupPublish = accounts => {
    const scoped = ctx.globalMode ? accounts : accounts.filter(a => a.platform === ctx.platform);
    const validIds = scoped.filter(a => a.status !== "invalid").map(a => a.id);
    window.__chPublishPresetAccounts = validIds;
    window.dispatchEvent(new CustomEvent("creatorhub:publish-preset", { detail: { accountIds: validIds } }));
    bridge?.navigate?.("publish", true);
    setTimeout(() => window.CreatorHubWorkbench?.showSection?.("publish", "matrix"), 0);
  };

  const loginPfMeta = PF_MAP[activeLoginPf] || PLATFORMS[0];
  const openCount = pfScopedItems.filter(a => a.browser_open).length;
  const invalidInScope = pfScopedItems.filter(a => a.health_state === "invalid");
  const visibleFilterGroups = useMemo(() => {
    if (ctx.globalMode) return payload.groups;
    const usedNames = new Set(pfScopedItems.map(a => a.group_name).filter(Boolean));
    return payload.groups.filter(g => usedNames.has(g.name) || g.name === groupFilter);
  }, [payload.groups, pfScopedItems, ctx.globalMode, groupFilter]);

  return (
    <div className="mx-acc-wrap">
      {/* Add Account & Fast Actions Ribbon */}
      <div className="mx-add-acc-bar">
        <div className="mx-add-acc-left">
          <span className="mx-bar-kicker"><Icon name="plus" />{ctx.globalMode ? "Quickly onboard new accounts" : `Connect ${loginPfMeta.name}Account`}</span>
          {ctx.globalMode && (
            <SelectBox
              value={loginPf}
              onChange={setLoginPf}
              ariaLabel="Select the target platform for adding an account"
              options={PLATFORMS.map(p => ({ value: p.id, label: p.name, dot: p.color }))}
            />
          )}
          <button type="button" className="sm" onClick={() => bridge?.launchPlatformLogin?.(activeLoginPf, "main")}>
            <Icon name="qr" /><span>{loginPfMeta.name}Scan QR / web login</span>
          </button>
          {loginPfMeta.hasCreatorLogin && (
            <button type="button" className="ghost sm" onClick={() => bridge?.launchPlatformLogin?.(activeLoginPf, "creator")}>
              <Icon name="send" /><span>Creator Center login</span>
            </button>
          )}
          {loginPfMeta.hasCookie && (
            <button type="button" className="ghost sm" onClick={() => bridge?.launchPlatformLogin?.(activeLoginPf, "cookie")}>
              <Icon name="cookie" /><span>Cookie / Token Import</span>
            </button>
          )}
        </div>
        <div className="mx-add-acc-right">
          {invalidInScope.length > 0 && (
            <button
              type="button"
              className="sm warning-action"
              onClick={() => startSequentialRelogin(invalidInScope)}
            >
              <Icon name="scan" /><span>Continuous re-registration {invalidInScope.length} invalid accounts</span>
            </button>
          )}
          <button
            type="button"
            className="ghost sm"
            onClick={() => setGroupModal({ mode: "create", name: "", originalName: "", color: "blue", description: "", preferred_country: "" })}
          >
            <Icon name="folder" /><span>New Matrix Group</span>
          </button>
        </div>
      </div>

      {/* Sequential Relogin Active Banner */}
      {reloginQueue && (
        <div className="mx-wizard-bar" role="region" aria-label="Continuous QR-scan re-registration wizard">
          <div className="mx-wizard-info">
            <span className="mx-st-pill warn">Backfill progress {reloginQueue.index + 1} / {reloginQueue.list.length}</span>
            <b>{reloginQueue.list[reloginQueue.index]?.display_name}</b>
            <span className="mut">({PF_MAP[reloginQueue.list[reloginQueue.index]?.platform]?.name})</span>
            <span className="mx-wizard-status">{reloginQueue.statusText}</span>
          </div>
          <div className="mx-wizard-actions">
            <button type="button" className="ghost sm" onClick={() => triggerReloginStep(reloginQueue.list, reloginQueue.index)}>
              Retry current account
            </button>
            <button type="button" className="ghost sm" onClick={() => triggerReloginStep(reloginQueue.list, reloginQueue.index + 1)}>
              Skip, next
            </button>
            <button type="button" className="ghost sm danger" onClick={() => { clearTimeout(reloginPollRef.current); setReloginQueue(null); }}>
              Finish wizard
            </button>
          </div>
        </div>
      )}

      {/* Backend Concurrent Batch Job Progress Card */}
      {batchTask && batchTask.task_key !== dismissedBatchKey && (() => {
        const m = batchTask.metrics || {};
        const pct = Math.max(0, Math.min(100, Math.round(Number(batchTask.percent || 0))));
        const failedIds = Array.isArray(batchTask.extra?.failed_ids) ? batchTask.extra.failed_ids : [];
        const failedSamples = Array.isArray(batchTask.extra?.failed_samples) ? batchTask.extra.failed_samples : [];
        const isActive = batchTask.status === "queued" || batchTask.status === "running";
        const canRetryFailed = !isActive && failedIds.length > 0 && batchTask.extra?.action !== "delete_accounts";
        const tone = batchTask.status === "completed" ? (failedIds.length ? "warn" : "ok") : batchTask.status === "failed" ? "danger" : "info";
        const etaTxt = isActive && batchTask.eta_seconds ? window.CreatorHubProgress?.fmtEta?.(batchTask.eta_seconds) : "";
        return (
          <div className="mx-batch-progress-card" role="status">
            <div className="mx-batch-progress-head">
              <div className="mx-wizard-info">
                <b>{batchTask.title}</b>
                <span className="pill bare">Concurrency {m.concurrency || 1}</span>
                <span>{batchTask.phase_label}</span>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                <b className="progress-num" style={{ fontSize: "13px" }}>{pct}%</b>
                {isActive ? (
                  <button
                    type="button"
                    className="ghost sm danger"
                    onClick={() => window.CreatorHubProgress?.cancelTask?.(batchTask.task_key)}
                  >
                    Stop batch task
                  </button>
                ) : (
                  <>
                    {canRetryFailed && (
                      <button
                        type="button"
                        className="ghost sm"
                        onClick={() => startBackendBatchJob(batchTask.extra.action, failedIds)}
                      >
                        Retry failed items ({failedIds.length})
                      </button>
                    )}
                    {failedIds.length > 0 && (
                      <button
                        type="button"
                        className="ghost sm"
                        onClick={() => setSelectedIds(new Set(failedIds))}
                      >
                        Check failed items only
                      </button>
                    )}
                    <button
                      type="button"
                      className="ghost sm"
                      onClick={() => setDismissedBatchKey(batchTask.task_key)}
                    >
                      Close
                    </button>
                  </>
                )}
              </div>
            </div>
            <div className="progress-track" role="progressbar" aria-label={batchTask.title} aria-valuemin="0" aria-valuemax="100" aria-valuenow={pct}>
              <div className={`progress-fill ${tone !== "info" ? `tone-${tone}` : ""}`} style={{ width: `${pct}%` }} />
            </div>
            <div className="mx-batch-progress-stats progress-num">
              <span>Progress <b>{m.done || 0} / {m.total || 0}</b></span>
              <span>Success <b style={{ color: "var(--success)" }}>{m.ok || 0}</b></span>
              <span>Failed/Skipped <b style={{ color: (m.failed || 0) ? "var(--danger)" : "inherit" }}>{m.failed || 0}</b></span>
              {etaTxt && <span>{etaTxt}</span>}
              {failedSamples.length > 0 && !isActive && (
                <span style={{ color: "var(--danger)" }} title={failedSamples.join("\n")}>
                  Example:{failedSamples[0]}
                </span>
              )}
            </div>
          </div>
        );
      })()}

      {/* Health Status Quick-Filter Pills */}
      <div className="mx-health-pills" role="tablist" aria-label="Quick filter by account health status">
        {HEALTH_FILTERS.map(f => {
          const cnt = healthCounts[f.key] || 0;
          const active = healthFilter === f.key;
          return (
            <button
              key={f.key}
              type="button"
              role="tab"
              aria-selected={active}
              className={`mx-hpill tone-${f.tone} ${active ? "active" : ""} ${cnt === 0 && f.key !== "all" ? "zero" : ""}`}
              onClick={() => setHealthFilter(f.key)}
            >
              <span>{f.label}</span>
              <b>{cnt}</b>
            </button>
          );
        })}
      </div>

      {/* Multi-Dimensional Filter Toolbar + View Switcher */}
      <div className="mx-acc-toolbar">
        <label className="mx-search-box">
          <Icon name="search" />
          <input
            type="search"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Search remark / nickname / platform ID / group / tag / egress IP…"
            aria-label="Search matrix accounts"
          />
        </label>

        {ctx.globalMode && (
          <SelectBox
            value={effectivePf}
            onChange={setPfFilter}
            ariaLabel="Platform filter"
            options={[
              { value: "all", label: "All Platforms", icon: "globe", count: payload.items.length },
              ...PLATFORMS.map(p => ({
                value: p.id,
                label: p.name,
                dot: p.color,
                count: payload.items.filter(x => x.platform === p.id).length,
              })),
            ]}
          />
        )}

        <SelectBox
          value={groupFilter}
          onChange={setGroupFilter}
          ariaLabel="Matrix group filter"
          options={[
            { value: "", label: "All Matrix Groups", icon: "layers" },
            ...visibleFilterGroups.map(g => ({
              value: g.name,
              label: g.name,
              dot: GROUP_COLOR_META[g.color]?.dot || "#3b82f6",
            })),
            { value: "__ungrouped__", label: "Ungrouped accounts" },
          ]}
        />

        <SelectBox
          value={roleFilter}
          onChange={setRoleFilter}
          ariaLabel="Filter by role"
          options={[
            { value: "", label: "All Roles" },
            { value: "publish", label: "Main creator account", icon: "film" },
            { value: "crawler", label: "Collect alt accounts", icon: "target" },
            { value: "hybrid", label: "General-purpose", icon: "refresh" },
          ]}
        />

        <SelectBox
          value={sortBy}
          onChange={setSortBy}
          ariaLabel="Account Sorting"
          options={[
            { value: "default", label: "Sort: pinned first" },
            { value: "followers", label: "Sort: followers, high to low" },
            { value: "delta", label: "Sort: Fastest recent follower growth" },
            { value: "unread", label: "Sort: unread DMs first" },
            { value: "tasks", label: "Sort: task load first" },
          ]}
        />

        <div className="mx-view-seg" role="group" aria-label="Switch Account View">
          <button type="button" className={viewMode === "groups" ? "active" : ""} onClick={() => switchView("groups")} title="Group and collapse by cross-platform persona or business">
            <Icon name="layers" /><span>Matrix group</span>
          </button>
          <button type="button" className={viewMode === "table" ? "active" : ""} onClick={() => switchView("table")} title="High-density 100-account inspection table">
            <Icon name="list" /><span>High-density table</span>
          </button>
          <button type="button" className={viewMode === "browsers" ? "active" : ""} onClick={() => switchView("browsers")} title="Real-time browser windows & work session grid">
            <Icon name="monitor" /><span>Browser wall{openCount > 0 ? ` (${openCount})` : ""}</span>
          </button>
        </div>
      </div>

      {/* Floating / Sticky Batch Operations Bar */}
      {selectedIds.size > 0 && (
        <div className="mx-batch-bar" role="region" aria-label="Batch Account Operations Toolbar">
          <div className="mx-batch-count">
            <b>Checked {selectedIds.size} accounts</b>
            <button type="button" className="ghost sm" onClick={toggleSelectAllVisible}>
              {filteredItems.every(a => selectedIds.has(a.id)) ? "Deselect all on this page" : `Select all filtered results (${filteredItems.length})`}
            </button>
            <button type="button" className="ghost sm" onClick={() => setSelectedIds(new Set())}>Clear selection</button>
          </div>
          <div className="mx-batch-actions">
            <button type="button" className="ghost sm" onClick={handleBatchGroup}><Icon name="folder" />Set as matrix group</button>
            <button type="button" className="ghost sm" onClick={handleBatchRole}><Icon name="shield" />Set functional role</button>
            <button type="button" className="ghost sm" onClick={handleBatchTags}><Icon name="hash" />Add tags</button>
            <button
              type="button"
              className="ghost sm"
              onClick={() => runBatchApi(
                { action: "assign_proxies", overwrite_existing_proxy: false },
                r => `Done for ${r.assigned} accounts without a proxy assigned pool node ${r.shared_assigned ? `(including reused ${r.shared_assigned} )` : ""}${r.unassigned ? `, unassigned ${r.unassigned} items` : ""}`
              )}
            >
              <Icon name="globe" />Auto-assign proxy
            </button>
            <button
              type="button"
              className="ghost sm"
              onClick={async () => {
                const ok = await window.uiConfirm?.({
                  title: `Batch switch to local direct connection (selected ${selectedIds.size} accounts)`,
                  message: "After clearing the proxy, the selected accounts will connect directly from this machine (tasks won't be blocked, but the real IP will be exposed; multiple accounts on the same platform or overseas platforms carry linked risk-control risk). Confirm clearing?",
                  okText: "Clear proxy and switch to direct connection",
                });
                if (!ok) return;
                await runBatchApi({ action: "clear_proxy" }, r => `Cleared ${r.updated} account proxies (currently switched to local direct connection)`);
              }}
            >
              <Icon name="x" />Clear proxy (direct connection)
            </button>
            <button type="button" className="ghost sm" onClick={handleBatchRuntime}><Icon name="settings" />Switch kernel</button>
            <button type="button" className="ghost sm" disabled={batchRunning} onClick={() => handleBatchSequentialCheck("proxy")}>
              <Icon name="network" />Batch test proxies
            </button>
            <button type="button" className="ghost sm" disabled={batchRunning} onClick={() => handleBatchSequentialCheck("profile")}>
              <Icon name="refresh" />Batch update profiles
            </button>
            <button
              type="button"
              className="sm"
              onClick={() => jumpGroupPublish(pfScopedItems.filter(a => selectedIds.has(a.id)))}
            >
              <Icon name="send" />{ctx.globalMode ? "Go to multi-account mass send" : "Same-platform mass send"}
            </button>
            <button
              type="button"
              className="ghost sm danger"
              disabled={batchRunning}
              onClick={handleBatchDelete}
            >
              <Icon name="trash" />Batch delete
            </button>
          </div>
        </div>
      )}

      {/* Cross-Platform Matrix Group View */}
      {viewMode === "groups" && (
        <div className="mx-groups-stack">
          {loading && !payload.items.length ? (
            <div className="mx-empty-box"><span>{ctx.globalMode ? "Reading multi-platform account matrix…" : `Reading ${loginPfMeta.name} Account list…`}</span></div>
          ) : filteredItems.length === 0 && pfScopedItems.length === 0 ? (
            <div className="mx-empty-box">
              <Icon name="card" />
              <b>{ctx.globalMode ? "No platform accounts connected yet" : `No $ connected yet{loginPfMeta.name} Account`}</b>
              <span>
                {ctx.globalMode
                  ? "Select the target platform above and click \"Scan QR / Web Login\". It is recommended to group accounts with the same persona across platforms into the same matrix group."
                  : `Click the "$ above{loginPfMeta.name}Scan QR / web login」${loginPfMeta.hasCookie ? "or \"Cookie / Token import\"" : ""}to connect the account.`}
              </span>
            </div>
          ) : (
            groupedBuckets.map(bucket => {
              const gKey = bucket.meta.name || "__ungrouped__";
              const collapsed = collapsedGroups.has(gKey);
              const colorDot = GROUP_COLOR_META[bucket.meta.color]?.dot || "#3b82f6";
              const followersSum = bucket.accounts.reduce((s, a) => s + (a.follower_count || 0), 0);
              const healthyCount = bucket.accounts.filter(a => a.health_state === "healthy").length;
              const allGroupChecked = bucket.accounts.length > 0 && bucket.accounts.every(a => selectedIds.has(a.id));

              return (
                <section key={gKey} className="mx-group-card">
                  <header className="mx-group-head">
                    <div
                      className="mx-group-title"
                      onClick={() => setCollapsedGroups(prev => {
                        const next = new Set(prev);
                        if (next.has(gKey)) next.delete(gKey); else next.add(gKey);
                        return next;
                      })}
                      role="button"
                      tabIndex={0}
                    >
                      <span className="mx-group-dot" style={{ background: colorDot }} />
                      <h3>{bucket.meta.label || bucket.meta.name}</h3>
                      <span className="mx-group-badge">{bucket.accounts.length} accounts</span>
                      <span className="mut" style={{ fontSize: "12px" }}>
                        {healthyCount}/{bucket.accounts.length} Healthy · Total {fmtCount(followersSum)} Followers
                      </span>
                      {bucket.meta.description && <span className="mx-group-desc">· {bucket.meta.description}</span>}
                    </div>
                    <div className="mx-group-actions">
                      {bucket.accounts.length > 0 && (
                        <>
                          <button type="button" className="ghost sm" onClick={() => toggleGroupSelection(bucket.accounts)}>
                            {allGroupChecked ? "Deselect this group" : "Select all in this group"}
                          </button>
                          <button type="button" className="ghost sm" onClick={() => jumpGroupPublish(bucket.accounts)}>
                            <Icon name="send" />Mass send for this group
                          </button>
                        </>
                      )}
                      {!bucket.isUngrouped && (
                        <button
                          type="button"
                          className="ghost sm"
                          onClick={() => setGroupModal({
                            mode: "edit",
                            originalName: bucket.meta.name,
                            name: bucket.meta.name,
                            color: bucket.meta.color || "blue",
                            description: bucket.meta.description || "",
                            preferred_country: bucket.meta.preferred_country || "",
                          })}
                        >
                          <Icon name="edit" />Settings
                        </button>
                      )}
                    </div>
                  </header>

                  {!collapsed && (
                    bucket.accounts.length > 0 ? (
                      <div className="mx-acc-cards">
                        {bucket.accounts.map(acc => {
                          const pf = PF_MAP[acc.platform] || { short: acc.platform, name: acc.platform, color: "#64748b" };
                          const hb = HEALTH_BADGE[acc.health_state] || HEALTH_BADGE.healthy;
                          const role = ROLE_META[acc.account_role] || ROLE_META.hybrid;
                          const checked = selectedIds.has(acc.id);
                          const menuOpenHere = contextMenu?.acc?.id === acc.id;
                          return (
                            <div
                              key={acc.id}
                              className={`mx-acc-card ${checked ? "is-selected" : ""} ${menuOpenHere ? "is-context-open" : ""} health-${acc.health_state}`}
                              onContextMenu={e => openAccountMenu(acc, e, false)}
                            >
                              <div className="mx-acc-card-top">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleOne(acc.id)}
                                  aria-label={`Select ${acc.display_name}`}
                                />
                                <span className="mx-mini-pf inline" style={{ "--pf-c": pf.color }}>{pf.name}</span>
                                <span className={`mx-role-tag role-${acc.account_role}`} title={role.hint}>{role.label}</span>
                                <span className={`mx-st-pill ${hb.cls}`} style={{ marginLeft: "auto" }}>{hb.text}</span>
                              </div>

                              <div className="mx-acc-identity">
                                {acc.avatar ? (
                                  <>
                                    <img
                                      className="avatar"
                                      src={safeThumb(acc.avatar)}
                                      alt=""
                                      referrerPolicy="no-referrer"
                                      onError={e => {
                                        e.currentTarget.style.display = "none";
                                        if (e.currentTarget.nextElementSibling) e.currentTarget.nextElementSibling.style.display = "";
                                      }}
                                    />
                                    <span className="wb-avatar-fallback" style={{ display: "none" }}>{(acc.display_name || "No.").slice(0, 1)}</span>
                                  </>
                                ) : (
                                  <span className="wb-avatar-fallback">{(acc.display_name || "No.").slice(0, 1)}</span>
                                )}
                                <div className="mx-acc-names">
                                    <div className="mx-acc-title-row">
                                      <b title={acc.display_name}>{acc.display_name}</b>
                                      <button
                                        type="button"
                                        className={`mx-pin-btn ${acc.pinned ? "pinned" : ""}`}
                                        onClick={() => togglePin(acc)}
                                        title={acc.pinned ? "Unpin" : "Pin core account"}
                                        aria-label={acc.pinned ? "Unpin" : "Pin core account"}
                                      >
                                        <Icon name="star" />
                                      </button>
                                    </div>
                                    <small>
                                      {acc.alias && acc.nickname && acc.alias !== acc.nickname ? `Original name: ${acc.nickname} · ` : ""}
                                      {acc.douyin_id || `#${acc.id}`}
                                    </small>
                                  </div>
                                  <button
                                    type="button"
                                    className={`mx-card-more-btn ${menuOpenHere ? "active" : ""}`}
                                    data-mx-ctx-trigger={acc.id}
                                    onClick={e => openAccountMenu(acc, e, true)}
                                    title="More actions (you can also right-click the card to open the menu)"
                                    aria-label={`More actions: ${acc.display_name}`}
                                    aria-haspopup="menu"
                                    aria-expanded={menuOpenHere}
                                  >
                                    <Icon name="more" />
                                  </button>
                                </div>

                                <div className="mx-acc-stats-line">
                                  <span>Followers <b>{fmtCount(acc.follower_count)}</b>{acc.fans_delta ? <em className={acc.fans_delta > 0 ? "up" : "down"}>{fmtDelta(acc.fans_delta)}</em> : null}</span>
                                  <span>Works <b>{fmtCount(acc.aweme_count)}</b></span>
                                  {acc.unread_dm > 0 && <span className="mx-dm-chip"><Icon name="msg" />{acc.unread_dm} Unread</span>}
                                </div>

                              <div className="mx-acc-env-line">
                                <span title={(acc.proxy_warnings && acc.proxy_warnings.length) ? acc.proxy_warnings.join("；") : (acc.proxy || "Currently using direct local connection")}>
                                  <Icon name="globe" />
                                  {acc.has_proxy ? (acc.exit_country || acc.fp_city || acc.proxy) : "⚠️ Local direct connection"}
                                </span>
                                {acc.shared_proxy && (
                                  <span className="mx-mini-tag warn" title={(acc.proxy_warnings || []).join("；") || "Multiple accounts on the same platform are currently sharing this proxy or egress IP; one proxy per account is recommended where possible"}>
                                    ⚠️ Shared ({acc.shared_proxy_count || 2}No.)
                                  </span>
                                )}
                                {!acc.shared_proxy && acc.cross_platform_shared && (
                                  <span className="mx-mini-tag info" title={(acc.proxy_warnings || []).join("；") || "Reuse the same proxy across platforms"}>Cross-platform reuse</span>
                                )}
                                {acc.browser_open && <span className="mx-open-chip">Window opened</span>}
                                {(acc.tags || []).slice(0, 2).map(t => (
                                  <span key={t} className="mx-tag-chip">#{t}</span>
                                ))}
                              </div>

                              <div className="mx-acc-card-foot">
                                {acc.health_state === "invalid" ? (
                                  <button type="button" className="sm warning-action" onClick={() => actions?.relogin?.(acc.id)}>Rescan QR code</button>
                                ) : (
                                  <button type="button" className="ghost sm" onClick={() => actions?.openBrowser?.(acc.id)}>Open browser</button>
                                )}
                                <button type="button" className="ghost sm" onClick={() => bridge?.openAccount?.(acc.id)}>Data / DMs</button>
                                <button
                                  type="button"
                                  className="ghost sm"
                                  onClick={() => openEditMeta(acc)}
                                  title="Edit notes, alias, matrix group, role, and tags"
                                >
                                  Categorize
                                </button>
                                <button type="button" className="ghost sm" onClick={() => actions?.setProxy?.(acc.id)} title="Configure dedicated proxy">Proxy</button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="mx-empty-compact">No accounts in this group under the current filters. Check other accounts and click \"Set Matrix Group\" to move them here.</div>
                    )
                  )}
                </section>
              );
            })
          )}
        </div>
      )}

      {/* High-Density Operations DataGrid */}
      {viewMode === "table" && (
        <div className="table-wrap mx-dense-table-wrap">
          <table className="mx-dense-table" aria-label="High-density multi-platform account ops table">
            <thead>
              <tr>
                <th style={{ width: "38px" }}>
                  <input
                    type="checkbox"
                    checked={filteredItems.length > 0 && filteredItems.every(a => selectedIds.has(a.id))}
                    onChange={toggleSelectAllVisible}
                    aria-label="Select all accounts in the current list"
                  />
                </th>
                <th>Platform / Account identity</th>
                <th>Matrix groups / roles</th>
                <th>Health & risk-control status</th>
                <th>Proxy & network environment</th>
                <th>Followers / Load / DMs</th>
                <th style={{ textAlign: "right" }}>Quick ops</th>
              </tr>
            </thead>
            <tbody>
              {filteredItems.length === 0 ? (
                <tr>
                  <td colSpan={7}>
                    <div className="mx-empty-compact">No accounts match the current filter. Click \"All Accounts\" above to reset the filter.</div>
                  </td>
                </tr>
              ) : (
                filteredItems.map(acc => {
                  const pf = PF_MAP[acc.platform] || { name: acc.platform, short: acc.platform, color: "#64748b" };
                  const hb = HEALTH_BADGE[acc.health_state] || HEALTH_BADGE.healthy;
                  const role = ROLE_META[acc.account_role] || ROLE_META.hybrid;
                  const checked = selectedIds.has(acc.id);
                  const menuOpenHere = contextMenu?.acc?.id === acc.id;
                  return (
                    <tr
                      key={acc.id}
                      className={`${checked ? "is-selected" : ""} ${menuOpenHere ? "is-context-open" : ""}`.trim() || undefined}
                      onContextMenu={e => openAccountMenu(acc, e, false)}
                    >
                      <td>
                        <input type="checkbox" checked={checked} onChange={() => toggleOne(acc.id)} aria-label={`Select ${acc.display_name}`} />
                      </td>
                      <td>
                        <div className="mx-td-acc">
                          <button type="button" className={`mx-pin-btn ${acc.pinned ? "pinned" : ""}`} onClick={() => togglePin(acc)} title="Pin" aria-label="Pin"><Icon name="star" /></button>
                          <span className="mx-mini-pf inline" style={{ "--pf-c": pf.color }}>{pf.short}</span>
                          {acc.avatar ? (
                            <>
                              <img
                                className="avatar sm"
                                src={safeThumb(acc.avatar)}
                                alt=""
                                referrerPolicy="no-referrer"
                                onError={e => {
                                  e.currentTarget.style.display = "none";
                                  if (e.currentTarget.nextElementSibling) e.currentTarget.nextElementSibling.style.display = "";
                                }}
                              />
                              <span className="wb-avatar-fallback sm" style={{ display: "none" }}>{(acc.display_name || "No.").slice(0, 1)}</span>
                            </>
                          ) : (
                            <span className="wb-avatar-fallback sm">{(acc.display_name || "No.").slice(0, 1)}</span>
                          )}
                          <div>
                            <div className="mx-td-name">
                              <b>{acc.display_name}</b>
                              {acc.alias && acc.nickname && acc.alias !== acc.nickname && <span className="mut">({acc.nickname})</span>}
                            </div>
                            <div className="mut" style={{ fontSize: "11.5px" }}>{acc.douyin_id || acc.sec_uid?.slice(0, 16) || `ID #${acc.id}`}</div>
                          </div>
                        </div>
                      </td>
                      <td>
                        <div className="mx-td-meta">
                          {acc.group_name ? <span className="mx-grp-chip"><Icon name="folder" />{acc.group_name}</span> : <span className="mut">Ungrouped</span>}
                          <span className={`mx-role-tag role-${acc.account_role}`}>{role.label}</span>
                          {(acc.tags || []).map(t => <span key={t} className="mx-tag-chip">#{t}</span>)}
                        </div>
                      </td>
                      <td>
                        <span className={`mx-st-pill ${hb.cls}`}>{hb.text}</span>
                        {acc.risk_level > 0 && <span className="mx-mini-tag warn" style={{ marginLeft: "4px" }}>L{acc.risk_level}</span>}
                        {acc.risk_reason && <div className="mut" style={{ fontSize: "11px", marginTop: "3px" }} title={acc.risk_reason}>{acc.risk_reason.slice(0, 28)}</div>}
                      </td>
                      <td>
                        {acc.has_proxy ? (
                          <div title={(acc.proxy_warnings || []).join("；")}>
                            <code style={{ fontSize: "11.5px" }}>{acc.proxy}</code>
                            <div className="mut" style={{ fontSize: "11px", display: "flex", alignItems: "center", gap: "4px", flexWrap: "wrap" }}>
                              <span>{acc.proxy_status}{acc.exit_ip ? ` · ${acc.exit_ip}` : ""}</span>
                              {acc.shared_proxy && <span className="mx-mini-tag warn">⚠️ Shared ({acc.shared_proxy_count || 2}No.)</span>}
                              {!acc.shared_proxy && acc.cross_platform_shared && <span className="mx-mini-tag info">Cross-platform reuse</span>}
                              {!acc.ip_matches_exit && <span className="mx-mini-tag warn">Exit drift</span>}
                            </div>
                          </div>
                        ) : (
                          <div title={(acc.proxy_warnings || []).join("；") || "Currently using direct local connection (tasks not intercepted; proxy recommended for multiple accounts or overseas platforms)"}>
                            <span className="mx-mini-tag warn">⚠️ Local direct connection</span>
                          </div>
                        )}
                      </td>
                      <td>
                        <div style={{ fontSize: "12.5px" }}>
                          <b>{fmtCount(acc.follower_count)}</b> fans
                          {acc.fans_delta ? <em className={`mx-delta ${acc.fans_delta > 0 ? "up" : "down"}`}>{fmtDelta(acc.fans_delta)}</em> : null}
                          <span className="mut"> · {acc.monitor_count} Monitor</span>
                        </div>
                        <div className="mut" style={{ fontSize: "11px", display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                          <span>Queue {acc.tasks?.running || 0} Run / {acc.tasks?.pending || 0} Queued</span>
                          {acc.unread_dm > 0 && <span className="mx-dm-chip"><Icon name="msg" />{acc.unread_dm}</span>}
                        </div>
                      </td>
                      <td className="acttd">
                        <div className="mx-row-btns">
                          {acc.health_state === "invalid" ? (
                            <button type="button" className="sm warning-action" onClick={() => actions?.relogin?.(acc.id)}>Backfill</button>
                          ) : (
                            <button type="button" className="ghost sm" onClick={() => actions?.openBrowser?.(acc.id)}>Browser</button>
                          )}
                          <button type="button" className="ghost sm" onClick={() => bridge?.openAccount?.(acc.id)}>Data</button>
                          <button
                            type="button"
                            className="ghost sm"
                            onClick={() => setEditingMeta({
                              id: acc.id, nickname: acc.nickname, platform: acc.platform,
                              alias: acc.alias || "", group_name: acc.group_name || "",
                              account_role: acc.account_role || "hybrid",
                              tagsText: (acc.tags || []).join(", "), pinned: !!acc.pinned,
                            })}
                          >
                            Categorize
                          </button>
                          <button type="button" className="ghost sm" onClick={() => actions?.setProxy?.(acc.id)}>Proxy</button>
                          <button type="button" className="ghost sm" onClick={() => actions?.manageFingerprint?.(acc.id)}>Fingerprint</button>
                          <button type="button" className="ghost sm" onClick={() => actions?.setBrowserBackend?.(acc.id)}>Kernel</button>
                          <button type="button" className="ghost sm danger" onClick={() => actions?.delAccount?.(acc.id)} aria-label="Delete"><Icon name="trash" /></button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Live Browser Session Grid Wall */}
      {viewMode === "browsers" && (
        <div>
          <div className="mx-browser-wall-head">
            <span className="mut">
              Live view of all standalone Profile browser statuses:<b>{openCount}</b> manual windows open. While a manual window is open, background auto-collection automatically yields and pauses; the latest Cookie is saved automatically when the window closes.
            </span>
            {openCount > 0 && (
              <button
                type="button"
                className="ghost sm danger"
                onClick={async () => {
                  const openIds = pfScopedItems.filter(a => a.browser_open).map(a => a.id);
                  if (!openIds.length) return;
                  await matrixApi("/api/matrix/accounts/batch", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ account_ids: openIds, action: "close_browsers" }),
                  });
                  matrixToast(`Safely closed and saved ${openIds.length} browser sessions`, "ok");
                  load();
                }}
              >
                <Icon name="x" />One-click close all opened windows ({openCount})
              </button>
            )}
          </div>
          <div className="mx-browser-grid">
            {filteredItems.map(acc => {
              const pf = PF_MAP[acc.platform] || { name: acc.platform, color: "#64748b" };
              const state = acc.browser_open ? "open" : acc.worker_running ? "worker" : "idle";
              const menuOpenHere = contextMenu?.acc?.id === acc.id;
              return (
                <div
                  key={acc.id}
                  className={`mx-bcard state-${state} ${menuOpenHere ? "is-context-open" : ""}`.trim()}
                  onContextMenu={e => openAccountMenu(acc, e, false)}
                >
                  <div className="mx-bcard-head">
                    <span className="mx-mini-pf inline" style={{ "--pf-c": pf.color }}>{pf.name}</span>
                    <span className={`mx-st-pill ${state === "open" ? "ok" : state === "worker" ? "info" : "muted"}`}>
                      <span className="mx-st-dot" />
                      {state === "open" ? "Window is open" : state === "worker" ? "Running in background" : "Idle, standing by"}
                    </span>
                  </div>
                  <div className="mx-bcard-main">
                    <b>{acc.display_name}</b>
                    <small>{acc.group_name ? `${acc.group_name} · ` : ""}{acc.has_proxy ? acc.proxy : "Local network"}</small>
                  </div>
                  <div className="mx-bcard-actions">
                    <button type="button" className="ghost sm" onClick={() => actions?.openBrowser?.(acc.id)}>
                      <Icon name="external" />{acc.browser_open ? "Bring to front / Reopen window" : "Launch standalone browser"}
                    </button>
                    {acc.browser_open && (
                      <button
                        type="button"
                        className="ghost sm"
                        onClick={() => closeSingleBrowser(acc)}
                      >
                        Close
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Single Account Matrix Meta Editor */}
      {editingMeta && (
        <div className="mx-modal-backdrop" onClick={e => { if (e.target === e.currentTarget) setEditingMeta(null); }}>
          <form className="mx-modal-card" onSubmit={saveAccountMetaModal}>
            <div className="mx-modal-head">
              <h3>Account Matrix Grouping & Role Settings</h3>
              <button type="button" className="ghost wb-icon-button" onClick={() => setEditingMeta(null)} aria-label="Close"><Icon name="x" /></button>
            </div>
            <p className="mut" style={{ margin: "-4px 0 12px", fontSize: "12.5px" }}>
              Platform:{PF_MAP[editingMeta.platform]?.name} · Original nickname: {editingMeta.nickname || `#${editingMeta.id}`}
            </p>
            <div className="stack">
              <div>
                <label className="field">Internal note/alias (shown first, so you can spot accounts at a glance among dozens)</label>
                <input
                  value={editingMeta.alias}
                  onChange={e => setEditingMeta({ ...editingMeta, alias: e.target.value })}
                  placeholder="e.g., Beauty main account – Xiaoya – Douyin 01"
                  maxLength={60}
                  autoFocus
                />
              </div>
              <div className="form-grid">
                <div className="form-field">
                  <label>Cross-platform matrix group</label>
                  <input
                    list="mx-group-datalist"
                    value={editingMeta.group_name}
                    onChange={e => setEditingMeta({ ...editingMeta, group_name: e.target.value })}
                    placeholder="Select an existing group name or enter a new one"
                    maxLength={40}
                  />
                  <datalist id="mx-group-datalist">
                    {payload.groups.map(g => <option key={g.name} value={g.name} />)}
                  </datalist>
                </div>
                <div className="form-field">
                  <label>Account Functional Role</label>
                  <SelectBox
                    full
                    value={editingMeta.account_role}
                    onChange={val => setEditingMeta({ ...editingMeta, account_role: val })}
                    ariaLabel="Account Functional Role"
                    options={[
                      { value: "publish", label: "Main creator account (core posting/DMs)", icon: "film" },
                      { value: "crawler", label: "Alt accounts for collection (monitoring / bulk scraping)", icon: "target" },
                      { value: "hybrid", label: "General-purpose", icon: "refresh" },
                    ]}
                  />
                </div>
              </div>
              <div>
                <label className="field">Multi-dimensional tags (comma-separated)</label>
                <input
                  value={editingMeta.tagsText}
                  onChange={e => setEditingMeta({ ...editingMeta, tagsText: e.target.value })}
                  placeholder="e.g., main monetization, daily updates, Guangdong IP"
                />
              </div>
              <label className="check-row">
                <input
                  type="checkbox"
                  checked={editingMeta.pinned}
                  onChange={e => setEditingMeta({ ...editingMeta, pinned: e.target.checked })}
                />
                <span>Pin this account (ranks first in the matrix list and data dashboard)</span>
              </label>
            </div>
            <div className="mx-modal-foot">
              <button type="button" className="ghost" onClick={() => setEditingMeta(null)}>Cancel</button>
              <button type="submit"><Icon name="check" />Save settings</button>
            </div>
          </form>
        </div>
      )}

      {/* Create / Edit Matrix Group */}
      {groupModal && (
        <div className="mx-modal-backdrop" onClick={e => { if (e.target === e.currentTarget) setGroupModal(null); }}>
          <form className="mx-modal-card" onSubmit={saveGroupModal}>
            <div className="mx-modal-head">
              <h3>{groupModal.mode === "edit" ? `编辑矩阵组「${groupModal.originalName}」` : "New Cross-Platform Matrix Group"}</h3>
              <button type="button" className="ghost wb-icon-button" onClick={() => setGroupModal(null)} aria-label="Close"><Icon name="x" /></button>
            </div>
            <div className="stack">
              <div>
                <label className="field">Group name (e.g., same-IP persona, business line, or scraping account pool)</label>
                <input
                  required
                  value={groupModal.name}
                  onChange={e => setGroupModal({ ...groupModal, name: e.target.value })}
                  placeholder="e.g., Outdoor outfits – main IP group"
                  maxLength={40}
                  autoFocus
                />
              </div>
              <div className="form-grid">
                <div className="form-field">
                  <label>Visual color swatches</label>
                  <SelectBox
                    full
                    value={groupModal.color}
                    onChange={val => setGroupModal({ ...groupModal, color: val })}
                    ariaLabel="Visual color swatches"
                    options={Object.entries(GROUP_COLOR_META).map(([k, v]) => ({
                      value: k,
                      label: v.label,
                      dot: v.dot,
                    }))}
                  />
                </div>
                <div className="form-field">
                  <label>Expected proxy region code (optional)</label>
                  <input
                    value={groupModal.preferred_country}
                    onChange={e => setGroupModal({ ...groupModal, preferred_country: e.target.value })}
                    placeholder="e.g. CN / US / JP"
                    maxLength={8}
                  />
                </div>
              </div>
              <div>
                <label className="field">Operations notes / persona description (optional)</label>
                <input
                  value={groupModal.description}
                  onChange={e => setGroupModal({ ...groupModal, description: e.target.value })}
                  placeholder="e.g., Handles daily synced posting on Douyin + Xiaohongshu + WeChat Channels"
                  maxLength={160}
                />
              </div>
            </div>
            <div className="mx-modal-foot">
              {groupModal.mode === "edit" && (
                <button type="button" className="ghost danger" style={{ marginRight: "auto" }} onClick={() => deleteGroup(groupModal.originalName)}>
                  Disband this group
                </button>
              )}
              <button type="button" className="ghost" onClick={() => setGroupModal(null)}>Cancel</button>
              <button type="submit"><Icon name="check" />Save group</button>
            </div>
          </form>
        </div>
      )}
      {contextMenu && (
        <AccountContextMenu
          menu={contextMenu}
          items={contextMenuItems}
          onClose={closeContextMenu}
        />
      )}
    </div>
  );
}
