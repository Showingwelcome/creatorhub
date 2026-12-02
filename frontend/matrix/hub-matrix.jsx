import React, { useState, useEffect, useCallback } from "react";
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
  fmtShortTime,
  safeThumb,
  platformExternalWorkUrl,
} from "./constants";

export function HubMatrixDashboard({ ctx }) {
  const bridge = window.CreatorHubBridge;
  const [mode, setMode] = useState(() => {
    const preset = window.__chHubPresetMode || (ctx.globalMode ? "analytics" : "analytics");
    window.__chHubPresetMode = "";
    return preset === "works_abnormal" ? "works" : preset;
  });
  const [workFilter, setWorkFilter] = useState(() => (window.__chHubPresetMode === "works_abnormal" ? "abnormal" : "all"));
  const [pfFilter, setPfFilter] = useState("auto");
  const [groupFilter, setGroupFilter] = useState("");
  const [workSort, setWorkSort] = useState("latest");
  const [query, setQuery] = useState("");
  const [accSort, setAccSort] = useState("followers");
  const [unreadOnly, setUnreadOnly] = useState(false);

  const [analytics, setAnalytics] = useState({ kpi: {}, accounts: [], works: { items: [], total: 0, page: 1, pages: 1 } });
  const [inbox, setInbox] = useState({ items: [], unread: 0 });
  const [groups, setGroups] = useState([]);
  const [syncingAll, setSyncingAll] = useState(false);

  const pfName = PF_MAP[ctx.platform]?.name || ctx.platform || "Current platform";
  const effectivePf = ctx.globalMode ? (pfFilter === "auto" ? "all" : pfFilter) : ctx.platform;

  useEffect(() => {
    setPfFilter("auto");
    setGroupFilter("");
    if (ctx.globalMode && mode === "single") setMode("analytics");
  }, [ctx.platform, ctx.globalMode]);

  // Toggle visibility of legacy #hub-single-account-card based on mode
  useEffect(() => {
    const singleCard = document.getElementById("hub-single-account-card");
    if (singleCard) {
      singleCard.style.display = (mode === "single" && !ctx.globalMode) ? "" : "none";
    }
  }, [mode, ctx.globalMode]);

  useEffect(() => {
    const onHubMode = e => {
      const m = e.detail?.mode;
      if (m === "works_abnormal") {
        setMode("works");
        setWorkFilter("abnormal");
      } else if (m) {
        setMode(m);
      }
    };
    window.addEventListener("creatorhub:hub-mode", onHubMode);
    return () => window.removeEventListener("creatorhub:hub-mode", onHubMode);
  }, []);

  const loadData = useCallback(async () => {
    if (ctx.tab !== "hub") return;
    try {
      const params = new URLSearchParams({
        platform: effectivePf,
        work_filter: workFilter,
        sort: workSort,
      });
      if (groupFilter) params.set("group_name", groupFilter);
      if (query.trim()) params.set("q", query.trim());

      const dmParams = new URLSearchParams({ limit: "200" });
      if (effectivePf && effectivePf !== "all") dmParams.set("platform", effectivePf);
      if (unreadOnly) dmParams.set("unread_only", "true");

      const [anaRes, dmRes, accRes] = await Promise.all([
        matrixApi(`/api/matrix/hub-analytics?${params.toString()}`),
        matrixApi(`/api/dm/inbox?${dmParams.toString()}`).catch(() => ({ items: [], unread: 0 })),
        matrixApi("/api/matrix/accounts").catch(() => ({ groups: [] })),
      ]);
      setAnalytics(anaRes);
      setInbox(dmRes);
      if (Array.isArray(accRes.groups)) {
        if (ctx.globalMode) {
          setGroups(accRes.groups);
        } else {
          const usedNames = new Set(
            (Array.isArray(accRes.items) ? accRes.items : [])
              .filter(a => a.platform === ctx.platform && a.group_name)
              .map(a => a.group_name)
          );
          setGroups(accRes.groups.filter(g => usedNames.has(g.name)));
        }
      }
    } catch (_) {}
  }, [ctx.tab, ctx.globalMode, ctx.platform, effectivePf, groupFilter, workFilter, workSort, query, unreadOnly]);

  useEffect(() => {
    loadData();
    const onRefresh = () => loadData();
    window.addEventListener("creatorhub:matrix:refresh", onRefresh);
    return () => window.removeEventListener("creatorhub:matrix:refresh", onRefresh);
  }, [loadData]);

  const syncAllVisibleWorks = async () => {
    const valid = (analytics.accounts || []).filter(a => a.status !== "invalid");
    if (!valid.length || syncingAll) return;
    setSyncingAll(true);
    let ok = 0;
    for (const acc of valid.slice(0, 15)) {
      try {
        const r = await matrixApi(`/api/accounts/${acc.id}/works/sync`, { method: "POST" });
        if (!r.skipped) ok++;
      } catch (_) {}
    }
    setSyncingAll(false);
    matrixToast(`Completed ${ok} account posts refreshed in sync`, "ok");
    loadData();
  };

  const sortedAccounts = [...(analytics.accounts || [])].sort((a, b) => {
    if (accSort === "delta") return b.fans_delta - a.fans_delta;
    if (accSort === "plays") return b.plays_total - a.plays_total;
    if (accSort === "likes") return b.likes_total - a.likes_total;
    if (accSort === "works") return b.aweme_count - a.aweme_count;
    if (accSort === "abnormal") return b.abnormal_count - a.abnormal_count;
    return (Number(b.pinned) - Number(a.pinned)) || (b.follower_count - a.follower_count);
  });

  const kpi = analytics.kpi || {};

  return (
    <div className="mx-hub-wrap">
      {/* Top Mode Switcher */}
      <div className="mx-source-tabs" role="tablist" aria-label={ctx.globalMode ? "Matrix operations view switch" : `${pfName} Operations view toggle`}>
        <button type="button" role="tab" aria-selected={mode === "analytics"} className={`mx-stab ${mode === "analytics" ? "active" : ""}`} onClick={() => setMode("analytics")}>
          <Icon name="overview" /><span>{ctx.globalMode ? "Full-matrix account comparison" : `${pfName} Account Comparison`}</span><b>{kpi.accounts_count || 0}</b>
        </button>
        <button type="button" role="tab" aria-selected={mode === "works"} className={`mx-stab ${mode === "works" ? "active" : ""}`} onClick={() => setMode("works")}>
          <Icon name="film" /><span>{ctx.globalMode ? "Full-matrix published posts wall" : `${pfName} Posted to works wall`}</span>
          {kpi.abnormal_works_total > 0 && <b className="warn">{kpi.abnormal_works_total} Abnormal</b>}
        </button>
        <button type="button" role="tab" aria-selected={mode === "inbox"} className={`mx-stab ${mode === "inbox" ? "active" : ""}`} onClick={() => setMode("inbox")}>
          <Icon name="msg" /><span>{ctx.globalMode ? "All-platform aggregated DMs" : `${pfName} Aggregated DMs`}</span>
          {(inbox.unread || kpi.unread_dm_total) > 0 && <b className="accent">{inbox.unread || kpi.unread_dm_total}</b>}
        </button>
        {!ctx.globalMode && (
          <button type="button" role="tab" aria-selected={mode === "single"} className={`mx-stab ${mode === "single" ? "active" : ""}`} onClick={() => setMode("single")}>
            <Icon name="user" /><span>Fine-grained single-account management</span>
          </button>
        )}
      </div>

      {mode !== "single" && (
        <>
          {/* Shared KPI Strip */}
          <div className="mx-kpi-strip" style={{ marginTop: "12px" }}>
            <div className="mx-kpi-box">
              <span className="mx-kpi-label">Summarize follower scale</span>
              <div className="mx-kpi-val">
                <b>{fmtCount(kpi.followers_total || 0)}</b>
                {kpi.fans_delta_total ? <em className={kpi.fans_delta_total > 0 ? "up" : "down"}>{fmtDelta(kpi.fans_delta_total)}</em> : null}
              </div>
              <span className="mx-kpi-sub">Overwrite {kpi.accounts_count || 0} own accounts</span>
            </div>
            <div className="mx-kpi-box">
              <span className="mx-kpi-label">Synced total plays</span>
              <div className="mx-kpi-val"><b>{fmtCount(kpi.plays_total || 0)}</b></div>
              <span className="mx-kpi-sub">Total posts {fmtCount(kpi.works_total || 0)} posts</span>
            </div>
            <div className="mx-kpi-box">
              <span className="mx-kpi-label">Total likes / comments</span>
              <div className="mx-kpi-val"><b>{fmtCount(kpi.likes_total || 0)}</b><small>Comment {fmtCount(kpi.comments_total || 0)}</small></div>
              <span className="mx-kpi-sub">Summarized from synced posts</span>
            </div>
            <div className="mx-kpi-box" onClick={() => { setMode("works"); setWorkFilter("abnormal"); }} role="button" tabIndex={0}>
              <span className="mx-kpi-label">0-view / abnormal alert posts</span>
              <div className="mx-kpi-val">
                <b style={{ color: kpi.abnormal_works_total > 0 ? "var(--danger)" : undefined }}>
                  {kpi.abnormal_works_total || 0}
                </b>
              </div>
              <span className="mx-kpi-sub">Unread DMs {kpi.unread_dm_total || 0} items</span>
            </div>
          </div>

          {/* Filter Bar */}
          <div className="mx-acc-toolbar" style={{ marginTop: "12px" }}>
            <label className="mx-search-box">
              <Icon name="search" />
              <input
                type="search"
                value={query}
                onChange={e => setQuery(e.target.value)}
                placeholder="Search notes / nicknames / groups…"
                aria-label="Search matrix accounts & posts"
              />
            </label>
            {ctx.globalMode && (
              <SelectBox
                value={effectivePf}
                onChange={setPfFilter}
                ariaLabel="Filter by platform"
                options={[
                  { value: "all", label: "All Platforms", icon: "globe" },
                  ...PLATFORMS.map(p => ({ value: p.id, label: p.name, dot: p.color })),
                ]}
              />
            )}
            <SelectBox
              value={groupFilter}
              onChange={setGroupFilter}
              ariaLabel="Filter by matrix group"
              options={[
                { value: "", label: "All Matrix Groups", icon: "layers" },
                ...groups.map(g => ({
                  value: g.name,
                  label: g.name,
                  dot: GROUP_COLOR_META[g.color]?.dot || "#3b82f6",
                })),
                { value: "__ungrouped__", label: "Ungrouped" },
              ]}
            />

            {mode === "analytics" && (
              <>
                <SelectBox
                  value={accSort}
                  onChange={setAccSort}
                  ariaLabel="Sort by Account Ranking"
                  options={[
                    { value: "followers", label: "Rank by follower count" },
                    { value: "delta", label: "Rank by net follower growth" },
                    { value: "plays", label: "Rank by total views" },
                    { value: "likes", label: "Rank by total likes" },
                    { value: "works", label: "Rank by post count" },
                    { value: "abnormal", label: "Abnormal alerts first" },
                  ]}
                />
                <button type="button" className="ghost sm" disabled={syncingAll} onClick={syncAllVisibleWorks}>
                  <Icon name="refresh" />{syncingAll ? "Syncing posts…" : "One-click sync all accounts' posts"}
                </button>
              </>
            )}

            {mode === "works" && (
              <>
                <SelectBox
                  value={workFilter}
                  onChange={setWorkFilter}
                  ariaLabel="Works health status filter"
                  options={[
                    { value: "all", label: "All Published Works" },
                    { value: "abnormal", label: "Show only 0-play / abnormal status", icon: "alert" },
                    { value: "zero_play", label: "Show only persistent 0-play alerts" },
                  ]}
                />
                <SelectBox
                  value={workSort}
                  onChange={setWorkSort}
                  ariaLabel="Works sorting"
                  options={[
                    { value: "latest", label: "Newest posts first" },
                    { value: "plays_desc", label: "Highest plays first" },
                    { value: "likes_desc", label: "Highest likes first" },
                    { value: "comments_desc", label: "Most comments first" },
                  ]}
                />
              </>
            )}

            {mode === "inbox" && (
              <label className="mx-inline-check">
                <input type="checkbox" checked={unreadOnly} onChange={e => setUnreadOnly(e.target.checked)} />
                <span>Show only unread conversations</span>
              </label>
            )}
          </div>
        </>
      )}

      {/* Cross-Account Comparison Table */}
      {mode === "analytics" && (
        <div className="mx-ov-card" style={{ marginTop: "12px" }}>
          <div className="table-wrap">
            <table className="mx-dense-table" aria-label="Cross-platform account data comparison ranking">
              <thead>
                <tr>
                  <th>Account / Matrix Group</th>
                  <th>Platform / Role</th>
                  <th>Follower count (vs. previous)</th>
                  <th>Total posts (last 7 days)</th>
                  <th>Synced total plays</th>
                  <th>Synced total likes</th>
                  <th>Works health</th>
                  <th style={{ textAlign: "right" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {sortedAccounts.length === 0 ? (
                  <tr><td colSpan={8}><div className="mx-empty-compact">No matching logged-in accounts</div></td></tr>
                ) : (
                  sortedAccounts.map(acc => {
                    const pf = PF_MAP[acc.platform] || { name: acc.platform, short: acc.platform, color: "#64748b" };
                    const role = ROLE_META[acc.account_role] || ROLE_META.hybrid;
                    return (
                      <tr key={acc.id}>
                        <td>
                          <div className="mx-td-acc">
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
                              <b>{acc.display_name}</b>
                              <div className="mut" style={{ fontSize: "11.5px" }}>{acc.group_name ? acc.group_name : "Ungrouped"}</div>
                            </div>
                          </div>
                        </td>
                        <td>
                          <span className="mx-mini-pf inline" style={{ "--pf-c": pf.color }}>{pf.short}</span>
                          <span className={`mx-role-tag role-${acc.account_role}`} style={{ marginLeft: "6px" }}>{role.label}</span>
                        </td>
                        <td>
                          <b>{fmtCount(acc.follower_count)}</b>
                          {acc.fans_delta ? <em className={`mx-delta ${acc.fans_delta > 0 ? "up" : "down"}`}>{fmtDelta(acc.fans_delta)}</em> : null}
                        </td>
                        <td>
                          <b>{fmtCount(acc.aweme_count)}</b>
                          <span className="mut"> (7-day +{acc.recent_7d_works})</span>
                        </td>
                        <td><b>{fmtCount(acc.plays_total)}</b></td>
                        <td><b>{fmtCount(acc.likes_total)}</b> <span className="mut">· Comment {fmtCount(acc.comments_total)}</span></td>
                        <td>
                          {acc.abnormal_count > 0 ? (
                            <span className="mx-st-pill danger"><Icon name="alert" />{acc.abnormal_count} posts abnormal</span>
                          ) : (
                            <span className="mx-st-pill ok">Normal</span>
                          )}
                          {acc.unread_dm > 0 && <span className="mx-dm-chip" style={{ marginLeft: "6px" }}><Icon name="msg" />{acc.unread_dm}</span>}
                        </td>
                        <td className="acttd">
                          <button type="button" className="ghost sm" onClick={() => bridge?.openAccount?.(acc.id)}>
                            Account details / Posts<Icon name="next" />
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Cross-Account Published Works Wall */}
      {mode === "works" && (
        <div className="mx-ov-card" style={{ marginTop: "12px" }}>
          {(analytics.works?.items || []).length === 0 ? (
            <div className="mx-empty-box">
              <Icon name="film" />
              <b>No matching published posts of your own</b>
              <span>
                {ctx.globalMode
                  ? "Click \"Full-Matrix Account Comparison → One-click sync all accounts' posts', then review hits and zero-view posts across platforms here."
                  : `Click "${pfName} Account Comparison → One-click sync all accounts' posts', then review this platform's hits and zero-view posts here.`}
              </span>
            </div>
          ) : (
            <div className="mx-gallery-grid">
              {analytics.works.items.map(w => {
                const pf = PF_MAP[w.platform] || { short: w.platform, color: "#64748b" };
                const ext = platformExternalWorkUrl(w.platform, w.item_id);
                const isTextPost = (w.platform === "twitter" || w.platform === "facebook") && !w.cover_url && w.media_type !== "video";
                const kindLabel = isTextPost ? "Plain text" : (w.media_type === "images" ? "Image & text" : "Video");
                return (
                  <article key={w.id} className="mx-gcard">
                    <div className="mx-gcard-cover" onClick={() => ext && window.open(ext, "_blank", "noopener")}>
                      {w.cover_url ? (
                        <>
                          <img
                            src={safeThumb(w.cover_url)}
                            alt=""
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            onError={e => {
                              e.currentTarget.style.display = "none";
                              if (e.currentTarget.nextElementSibling) e.currentTarget.nextElementSibling.style.display = "";
                            }}
                          />
                          <div className="mx-mini-ph" style={{ display: "none" }}><Icon name={w.media_type === "images" ? "image" : "film"} /></div>
                        </>
                      ) : isTextPost ? (
                        <div className="mx-mini-ph" style={{ padding: "14px", textAlign: "left", alignItems: "flex-start" }}>
                          <span style={{ fontSize: "12.5px", lineHeight: 1.55, color: "var(--fg-2)", display: "-webkit-box", WebkitLineClamp: 5, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
                            {w.desc}
                          </span>
                        </div>
                      ) : (
                        <div className="mx-mini-ph"><Icon name={w.media_type === "images" ? "image" : "film"} /></div>
                      )}
                      <span className="mx-mini-pf" style={{ "--pf-c": pf.color }}>{pf.short}</span>
                      <span className="mx-mini-kind">{kindLabel}</span>
                      {(w.zero_play_alerted || w.status_alerted) && (
                        <span className="mx-mini-local warn">{w.zero_play_alerted ? "0-view alert" : w.status_alerted}</span>
                      )}
                    </div>
                    <div className="mx-gcard-body">
                      <p className="mx-gcard-title">{w.desc}</p>
                      <div className="mx-gcard-sub">
                        <b>{w.account_name}</b>
                        <span className="mut">{fmtShortTime(w.create_time)}</span>
                      </div>
                      <div className="mx-gcard-foot">
                        <span className="mx-icon-num"><Icon name="play" />{fmtCount(w.play_count)}</span>
                        <span className="mx-metrics-inline">
                          <b><Icon name="heart" />{fmtCount(w.like_count)}</b>
                          <span><Icon name="msg" />{fmtCount(w.comment_count)}</span>
                        </span>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Cross-Platform Aggregated DM Inbox */}
      {mode === "inbox" && (
        <div className="mx-ov-card" style={{ marginTop: "12px" }}>
          <div className="table-wrap">
            <table className="mx-dense-table" aria-label="All-platform aggregated DM inbox">
              <thead>
                <tr>
                  <th>Receiving account</th>
                  <th>Counterparty</th>
                  <th>Latest message</th>
                  <th>Time</th>
                  <th style={{ textAlign: "right" }}>Quick process</th>
                </tr>
              </thead>
              <tbody>
                {(inbox.items || []).length === 0 ? (
                  <tr>
                    <td colSpan={5}>
                      <div className="mx-empty-compact">No DM conversations in the current filter yet (they'll appear here automatically after syncing on the per-account DM page).</div>
                    </td>
                  </tr>
                ) : (
                  inbox.items.map(row => {
                    const pf = PF_MAP[row.platform] || { short: row.platform, color: "#64748b" };
                    return (
                      <tr key={row.id}>
                        <td>
                          <span className="mx-mini-pf inline" style={{ "--pf-c": pf.color }}>{pf.short}</span>
                          <b style={{ marginLeft: "6px" }}>{row.account_name || `Account #${row.account_id}`}</b>
                        </td>
                        <td>
                          <b>{row.peer_nickname || row.peer_uid || "Unknown user"}</b>
                          {row.unread_count > 0 && <span className="mx-dm-chip" style={{ marginLeft: "6px" }}>{row.unread_count} Unread</span>}
                        </td>
                        <td style={{ maxWidth: "360px" }}>
                          <div className="mx-clamp-2">{row.last_text || "(non-text message)"}</div>
                        </td>
                        <td className="mut">{row.last_time ? fmtShortTime(row.last_time) : "—"}</td>
                        <td className="acttd">
                          <div className="mx-row-btns">
                            <button type="button" className="sm" onClick={() => bridge?.openAggregatedDm?.(row.account_id, row.conv_id)}>
                              <Icon name="send" />Reply
                            </button>
                            <button type="button" className="ghost sm" onClick={() => bridge?.accountActions?.openBrowser?.(row.account_id)}>
                              Browser
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
