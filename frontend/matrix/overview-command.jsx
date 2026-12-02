import React, { useState, useEffect, useCallback } from "react";
import { Icon } from "../ui/primitives";
import {
  PF_MAP,
  matrixApi,
  fmtCount,
  fmtDelta,
  fmtShortTime,
  safeThumb,
  syncHeaderPlatformBadges,
} from "./constants";

const PUB_STATUS_LABELS = {
  draft: { text: "Booking pending confirmation", cls: "warn" },
  pending: { text: "Queued for posting", cls: "info" },
  publishing: { text: "Publishing", cls: "info" },
  uncertain: { text: "Pending manual review", cls: "warn" },
  done: { text: "Published", cls: "ok" },
  failed: { text: "Publish failed", cls: "danger" },
  canceled: { text: "Canceled", cls: "muted" },
};

export function MatrixOverviewCommand({ ctx }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [hideIdlePlatforms, setHideIdlePlatforms] = useState(() => {
    try { return localStorage.getItem("dym-hide-idle-pf") === "1"; } catch { return false; }
  });
  const bridge = window.CreatorHubBridge;
  const scope = ctx.globalMode ? "all" : ctx.platform;

  const load = useCallback(async () => {
    try {
      const res = await matrixApi(`/api/matrix/overview?platform=${encodeURIComponent(scope)}`);
      setData(res);
      syncHeaderPlatformBadges(res.platform_strip, hideIdlePlatforms, scope);
    } catch (_) {
      // Fall back gracefully if offline
    } finally {
      setLoading(false);
    }
  }, [scope, hideIdlePlatforms]);

  useEffect(() => {
    setLoading(true);
    load();
    const timer = setInterval(() => {
      if (!document.hidden && ctx.tab === "overview") load();
    }, 10000);
    const onRefresh = () => load();
    window.addEventListener("creatorhub:matrix:refresh", onRefresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener("creatorhub:matrix:refresh", onRefresh);
    };
  }, [load, ctx.tab]);

  useEffect(() => {
    if (data?.platform_strip) {
      syncHeaderPlatformBadges(data.platform_strip, hideIdlePlatforms, scope);
    }
  }, [data, hideIdlePlatforms, scope]);

  // Hide superseded static stats/grid when Matrix Overview is mounted
  useEffect(() => {
    const panel = document.querySelector('[data-panel="overview"]');
    if (!panel) return;
    panel.classList.add("mx-overview-enhanced");
    return () => panel.classList.remove("mx-overview-enhanced");
  }, []);

  const toggleIdle = () => {
    const next = !hideIdlePlatforms;
    setHideIdlePlatforms(next);
    try { localStorage.setItem("dym-hide-idle-pf", next ? "1" : "0"); } catch {}
  };

  const jumpAccountFilter = filterKey => {
    window.__chAccountPresetFilter = filterKey;
    window.dispatchEvent(new CustomEvent("creatorhub:account-filter", { detail: filterKey }));
    bridge?.navigate?.("accounts", true);
  };

  const jumpMediaItem = item => {
    window.__chMediaPreset = { uid: item.uid, source_kind: item.source_kind, id: item.id };
    window.dispatchEvent(new CustomEvent("creatorhub:media-select", { detail: window.__chMediaPreset }));
    bridge?.navigate?.("media-hub", true);
  };

  const jumpHubMode = mode => {
    window.__chHubPresetMode = mode;
    window.dispatchEvent(new CustomEvent("creatorhub:hub-mode", { detail: { mode } }));
    bridge?.navigate?.("hub", true);
  };

  const jumpPublish = () => {
    bridge?.navigate?.("publish", true);
    setTimeout(() => window.CreatorHubWorkbench?.showSection?.("publish", ctx.globalMode ? "matrix" : "editor"), 0);
  };

  const pfMeta = PF_MAP[ctx.platform] || { name: ctx.platform || "Current platform", color: "#3b82f6" };
  const pfName = pfMeta.name;
  const alerts = data?.alerts || {};
  const totals = data?.totals || {};
  const strip = data?.platform_strip || [];
  const visibleStrip = hideIdlePlatforms
    ? strip.filter(p => p.accounts_total > 0 || p.monitors_enabled > 0 || p.today_contents > 0 || p.platform === scope)
    : strip;

  const alertPills = [
    alerts.invalid_accounts > 0 && {
      key: "invalid", tone: "danger", icon: "alert",
      label: `${alerts.invalid_accounts} accounts with expired logins`, sub: "Click for continuous QR scan login",
      onClick: () => jumpAccountFilter("invalid"),
    },
    alerts.proxy_issues > 0 && {
      key: "proxy", tone: "danger", icon: "network",
      label: `${alerts.proxy_issues} proxies with connection errors / fingerprint drift`, sub: "Check node status or switch back to direct connection",
      onClick: () => jumpAccountFilter("proxy_issue"),
    },
    alerts.shared_proxy_accounts > 0 && {
      key: "sharedproxy", tone: "warn", icon: "network",
      label: `${alerts.shared_proxy_accounts} same-platform accounts sharing a proxy / IP`, sub: "Not enforced · use one proxy per account where possible to prevent account linking",
      onClick: () => jumpAccountFilter("shared_proxy"),
    },
    alerts.risk_accounts > 0 && {
      key: "risk", tone: "warn", icon: "shield",
      label: `${alerts.risk_accounts} accounts in risk-control cooldown`, sub: "View cooldown countdown",
      onClick: () => bridge?.navigate?.("risk-control", true),
    },
    alerts.no_proxy_accounts > 0 && {
      key: "noproxy", tone: "warn", icon: "globe",
      label: `${alerts.no_proxy_accounts} accounts using local direct connection (no proxy)`, sub: "Not enforced · proxy recommended for multi-account or overseas use",
      onClick: () => jumpAccountFilter("no_proxy"),
    },
    alerts.unread_dm > 0 && {
      key: "dm", tone: "accent", icon: "msg",
      label: `${alerts.unread_dm} unread DMs pending`, sub: ctx.globalMode ? "Open cross-platform inbox" : `Open ${pfName} DM inbox`,
      onClick: () => jumpHubMode("inbox"),
    },
    alerts.abnormal_works > 0 && {
      key: "abn", tone: "warn", icon: "eye",
      label: `${alerts.abnormal_works} own posts with 0 plays / status warning`, sub: "Locate anomalous posts",
      onClick: () => jumpHubMode("works_abnormal"),
    },
    alerts.failed_tasks > 0 && {
      key: "failed", tone: "danger", icon: "x",
      label: `${alerts.failed_tasks} tasks failed`, sub: "View queue reason",
      onClick: () => bridge?.openQueue?.("failed", ctx.globalMode),
    },
    alerts.pending_reviews > 0 && {
      key: "review", tone: "info", icon: "check",
      label: `${alerts.pending_reviews} auto-engagement drafts pending review`, sub: "Send after manual confirmation",
      onClick: () => bridge?.openQueue?.("pending", ctx.globalMode),
    },
  ].filter(Boolean);

  const series = data?.series_7d || { days: [], contents: [], comments: [], publishes: [] };
  const maxSeries = Math.max(1, ...(series.contents || []), ...(series.comments || []), ...(series.publishes || []));

  return (
    <div className="mx-overview wb-react-island">
      {/* Scope Bar & Global KPI Ribbon */}
      <div className="mx-ov-topbar">
        <div className="mx-ov-scope">
          {ctx.globalMode ? (
            <>
              <button
                type="button"
                className="mx-chip-btn active"
                onClick={() => bridge?.selectPlatform?.("all")}
              >
                <Icon name="globe" />
                <span>All-platform global dashboard</span>
              </button>
              <button type="button" className="ghost sm mx-fold-toggle" onClick={toggleIdle}>
                <Icon name={hideIdlePlatforms ? "eye" : "eye-off"} />
                <span>{hideIdlePlatforms ? "Show all 11 platforms" : "Hide empty platforms"}</span>
              </button>
            </>
          ) : (
            <span className="mx-scope-current" style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
              <span className="mx-sel-dot" style={{ background: pfMeta.color }} aria-hidden="true" />
              Current focus:<b>{pfName}</b>
            </span>
          )}
        </div>
        <div className="mx-ov-quick-btns">
          <button type="button" className="ghost sm" onClick={() => bridge?.navigate?.("accounts", true)}>
            <Icon name="card" /><span>Account Matrix</span>
          </button>
          <button type="button" className="ghost sm" onClick={() => bridge?.navigate?.("media-hub", true)}>
            <Icon name="image" /><span>Summarize preview library</span>
          </button>
          <button type="button" className="ghost sm" onClick={() => window.exportMonitorReport?.()}>
            <Icon name="download" /><span>Export monitoring report</span>
          </button>
          <button type="button" className="sm" onClick={jumpPublish}>
            <Icon name="send" /><span>{ctx.globalMode ? "Matrix multi-account broadcast" : `Publish ${pfName} Content`}</span>
          </button>
        </div>
      </div>

      {/* KPI Metrics Strip */}
      <div className="mx-kpi-strip" aria-label="Key aggregate metrics">
        <div className="mx-kpi-box" onClick={() => bridge?.navigate?.("accounts", true)} role="button" tabIndex={0}>
          <span className="mx-kpi-label">Online / Total accounts</span>
          <div className="mx-kpi-val">
            <b>{loading && !data ? "—" : `${totals.active_accounts || 0} / ${totals.accounts || 0}`}</b>
          </div>
          <span className="mx-kpi-sub">
            {ctx.globalMode
              ? `Cross ${strip.filter(x => x.accounts_total > 0).length} connected platforms`
              : `Current ${pfName} Platform account`}
          </span>
        </div>
        <div className="mx-kpi-box" onClick={() => jumpHubMode("analytics")} role="button" tabIndex={0}>
          <span className="mx-kpi-label">{ctx.globalMode ? "Total matrix followers" : `${pfName} Total followers`}</span>
          <div className="mx-kpi-val">
            <b>{loading && !data ? "—" : fmtCount(totals.followers || 0)}</b>
            {totals.fans_delta ? (
              <em className={totals.fans_delta > 0 ? "up" : "down"}>{fmtDelta(totals.fans_delta)}</em>
            ) : null}
          </div>
          <span className="mx-kpi-sub">Own published works {fmtCount(totals.own_works_total || 0)} posts</span>
        </div>
        <div className="mx-kpi-box" onClick={() => bridge?.navigate?.("media-hub", true)} role="button" tabIndex={0}>
          <span className="mx-kpi-label">Captured posts / downloaded</span>
          <div className="mx-kpi-val">
            <b>{loading && !data ? "—" : fmtCount(totals.contents_total || 0)}</b>
            <small>Local {fmtCount(totals.downloaded_total || 0)}</small>
          </div>
          <span className="mx-kpi-sub">Newly scraped today +{fmtCount(totals.today_contents || 0)} items · run monitor {totals.monitors || 0}</span>
        </div>
        <div className="mx-kpi-box" onClick={() => bridge?.openQueue?.("active", ctx.globalMode)} role="button" tabIndex={0}>
          <span className="mx-kpi-label">Comment library / Active tasks</span>
          <div className="mx-kpi-val">
            <b>{loading && !data ? "—" : fmtCount(totals.comments_total || 0)}</b>
            <small>Queue {alerts.active_tasks || 0}</small>
          </div>
          <span className="mx-kpi-sub">New comments today +{fmtCount(totals.today_comments || 0)} items</span>
        </div>
      </div>

      {/* Actionable Health & Todo Alerts */}
      <div className="mx-alert-bar" role="region" aria-label="Pending items">
        {alertPills.length > 0 ? (
          alertPills.map(item => (
            <button
              key={item.key}
              type="button"
              className={`mx-alert-pill tone-${item.tone}`}
              onClick={item.onClick}
            >
              <Icon name={item.icon} />
              <span className="mx-alert-text">
                <b>{item.label}</b>
                <small>{item.sub}</small>
              </span>
              <Icon name="next" />
            </button>
          ))
        ) : (
          <div className="mx-alert-ok">
            <Icon name="check" />
            <span>
              <b>Running smoothly in current scope</b> · No login dropouts, proxy errors, or failures blocking tasks.
            </span>
          </div>
        )}
      </div>

      {/* Nine-Platform Matrix Health Strip */}
      {ctx.globalMode && (
        <section className="mx-pf-section" aria-label="Per-platform matrix health status">
          <div className="mx-sec-head">
            <h3><Icon name="overview" />Per-platform matrix status</h3>
            <span className="mut">Click any platform card to focus that platform's workspace, or go straight to its account list</span>
          </div>
          <div className="mx-pf-grid">
            {(visibleStrip.length ? visibleStrip : strip.slice(0, 5)).map(item => {
              const meta = PF_MAP[item.platform] || { name: item.platform, color: "#64748b" };
              const hasIssue = item.accounts_invalid > 0 || item.accounts_proxy_issue > 0;
              const hasWarn = !hasIssue && (item.accounts_risk > 0 || item.failed_tasks > 0);
              return (
                <div
                  key={item.platform}
                  className={`mx-pf-card ${hasIssue ? "is-danger" : hasWarn ? "is-warn" : item.accounts_total > 0 ? "is-ready" : "is-empty"}`}
                  onClick={() => bridge?.selectPlatform?.(item.platform)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={e => { if (e.key === "Enter") bridge?.selectPlatform?.(item.platform); }}
                >
                  <div className="mx-pf-card-top">
                    <span className="mx-pf-badge" style={{ "--pf-c": meta.color }}>{meta.name}</span>
                    <span className={`mx-pf-health ${hasIssue ? "danger" : hasWarn ? "warn" : item.accounts_total > 0 ? "ok" : "idle"}`}>
                      {item.accounts_total > 0 ? `${item.accounts_active}/${item.accounts_total} Online` : "Not connected"}
                    </span>
                  </div>
                  <div className="mx-pf-metrics">
                    <div><span>Followers</span><b>{fmtCount(item.followers_total)}</b></div>
                    <div><span>Monitor</span><b>{item.monitors_enabled}</b></div>
                    <div><span>Newly scraped today</span><b>+{item.today_contents}</b></div>
                  </div>
                  {(item.accounts_invalid > 0 || item.accounts_shared_proxy > 0 || item.accounts_no_proxy > 0 || item.unread_dm > 0 || item.active_tasks > 0) && (
                    <div className="mx-pf-tags">
                      {item.accounts_invalid > 0 && <span className="mx-mini-tag danger">{item.accounts_invalid} Invalid</span>}
                      {item.accounts_shared_proxy > 0 && <span className="mx-mini-tag warn" title="Notice: multiple same-platform accounts share a proxy (tasks are not blocked)">{item.accounts_shared_proxy} Shared Proxy</span>}
                      {item.accounts_no_proxy > 0 && <span className="mx-mini-tag warn" title="Local direct connection alert (does not block tasks)">{item.accounts_no_proxy} Direct connection</span>}
                      {item.unread_dm > 0 && <span className="mx-mini-tag accent">{item.unread_dm} DM</span>}
                      {item.active_tasks > 0 && <span className="mx-mini-tag info">{item.active_tasks} Running</span>}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Visual Preview: Hot Captured Feed + Today's Publish Schedule & 7D Trend */}
      <div className="mx-ov-columns">
        <section className="mx-ov-card mx-ov-feed">
          <div className="mx-sec-head">
            <h3><Icon name="film" />Recent captures & top-liked content at a glance</h3>
            <button type="button" className="ghost sm" onClick={() => bridge?.navigate?.("media-hub", true)}>
              Open summary preview library<Icon name="next" />
            </button>
          </div>
          {(data?.hot_contents || []).length > 0 ? (
            <div className="mx-mini-gallery">
              {data.hot_contents.map(item => {
                const pf = PF_MAP[item.platform] || { short: item.platform, color: "#64748b" };
                return (
                  <article
                    key={item.uid}
                    className="mx-mini-media"
                    onClick={() => jumpMediaItem(item)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={e => { if (e.key === "Enter") jumpMediaItem(item); }}
                  >
                    <div className="mx-mini-thumb">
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
                          <div className="mx-mini-ph" style={{ display: "none" }}><Icon name={item.media_type === "images" ? "image" : "play"} /></div>
                        </>
                      ) : (
                        <div className="mx-mini-ph"><Icon name={item.media_type === "images" ? "image" : "play"} /></div>
                      )}
                      <span className="mx-mini-pf" style={{ "--pf-c": pf.color }}>{pf.short}</span>
                      <span className="mx-mini-kind">{(item.platform === "twitter" || item.platform === "facebook") && !item.cover_url && !item.local_ready && item.media_type !== "video" ? "Plain text" : (item.media_type === "images" ? "Image & text" : "Video")}</span>
                      {item.local_ready && <span className="mx-mini-local" title="Downloaded locally">Local</span>}
                    </div>
                    <div className="mx-mini-body">
                      <p className="mx-mini-title">{item.desc}</p>
                      <div className="mx-mini-meta">
                        <span className="mx-mini-author" title={item.author_name}>{item.author_name}</span>
                        <span className="mx-mini-likes"><Icon name="heart" />{fmtCount(item.like_count)}</span>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="mx-empty-box">
              <Icon name="image" />
              <b>No captured post content yet</b>
              <span>After adding "Profile Post Monitoring" or starting "Keyword Collection", the latest post covers and engagement data will be aggregated here in real time.</span>
              <div className="mx-empty-actions">
                <button type="button" className="ghost sm" onClick={() => bridge?.navigate?.("monitors", true)}>Add profile post monitoring</button>
                <button type="button" className="ghost sm" onClick={() => bridge?.navigate?.("collections", true)}>Create new keyword collection</button>
              </div>
            </div>
          )}
        </section>

        <div className="mx-ov-side">
          <section className="mx-ov-card">
            <div className="mx-sec-head">
              <h3><Icon name="calendar" />Publish schedule & posts</h3>
              <button type="button" className="ghost sm" onClick={jumpPublish}>
                <Icon name="plus" />{ctx.globalMode ? "Bulk send" : "Publish"}
              </button>
            </div>
            {(data?.schedule_items || []).length > 0 ? (
              <div className="mx-sched-list">
                {data.schedule_items.slice(0, 7).map(task => {
                  const pf = PF_MAP[task.platform] || { short: task.platform, color: "#64748b" };
                  const st = PUB_STATUS_LABELS[task.status] || { text: task.status, cls: "muted" };
                  return (
                    <div key={task.id} className="mx-sched-row" onClick={() => bridge?.navigate?.("publish", true)} role="button" tabIndex={0}>
                      <span className="mx-mini-pf inline" style={{ "--pf-c": pf.color }}>{pf.short}</span>
                      <div className="mx-sched-main">
                        <b>{task.title}</b>
                        <small>{task.account_name} · {task.scheduled_at ? fmtShortTime(task.scheduled_at) : "Publish ASAP"}</small>
                      </div>
                      <span className={`mx-st-pill ${st.cls}`}>{st.text}</span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="mx-empty-compact">
                <span>
                  {ctx.globalMode
                    ? "No pending publishing schedules today. One set of assets can be distributed to accounts across multiple platforms with one click at staggered times."
                    : `No pending publishing schedules today; go to "Content Publishing" to create ${pfName} Task published.`}
                </span>
              </div>
            )}
          </section>

          <section className="mx-ov-card">
            <div className="mx-sec-head">
              <h3><Icon name="bolt" />{ctx.globalMode ? "Cross-platform output trend (last 7 days)" : `Last 7 days ${pfName} Output trend`}</h3>
              <span className="mut" style={{ fontSize: "11.5px" }}>Works / Comments / Publish</span>
            </div>
            <div className="mx-mini-bars">
              {(series.days || []).map((day, idx) => {
                const cVal = series.contents?.[idx] || 0;
                const mVal = series.comments?.[idx] || 0;
                const pVal = series.publishes?.[idx] || 0;
                return (
                  <div key={day} className="mx-bar-col" title={`${day.slice(5)}: post ${cVal} · Comment ${mVal} · Post ${pVal}`}>
                    <div className="mx-bar-pair">
                      <i className="b-content" style={{ height: `${Math.max(3, Math.round((cVal / maxSeries) * 68))}px` }} />
                      <i className="b-comment" style={{ height: `${Math.max(3, Math.round((mVal / maxSeries) * 68))}px` }} />
                    </div>
                    <span>{day.slice(5)}</span>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
