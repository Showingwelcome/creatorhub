import React, { memo, useEffect, useRef, useState } from "react";
import { Icon } from "./ui/primitives";

function CopyText({ text, label = "Copy reply" }) {
  const [result, setResult] = useState("");
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  const finish = value => {
    setResult(value);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setResult(""), 2000);
  };
  return <button type="button" className="ghost agent-copy" data-copied={result === "Copied" || undefined} aria-label={label} onClick={async () => {
    try { await navigator.clipboard.writeText(text); finish("Copied"); }
    catch { finish("Please select and copy manually"); }
  }}><Icon name={result === "Copied" ? "check" : "copy"} /><span>{result || label}</span></button>;
}

const inline = text => text.split(/(`[^`\n]+`|\*\*[^*\n]+\*\*)/g).map((part, index) =>
  part.startsWith("**") && part.endsWith("**") ? <strong key={index}>{part.slice(2, -2)}</strong>
    : part.startsWith("`") && part.endsWith("`") ? <code key={index}>{part.slice(1, -1)}</code> : part);

const number = value => value == null ? "—" : value.toLocaleString("zh-CN");
const pending = run => ["queued", "running"].includes(run.status);
const usageFor = run => run.usage || {
  input_tokens: run.input_tokens || null, output_tokens: run.output_tokens || null,
  total_tokens: run.input_tokens || run.output_tokens ? (run.input_tokens || 0) + (run.output_tokens || 0) : null,
  status: run.input_tokens || run.output_tokens ? "legacy" : "unavailable", costs: [],
};

function Reasoning({ run }) {
  const records = run.reasoning || [], visible = records.some(item => item.text);
  if (!records.length) return <p className="agent-reasoning-empty">{pending(run)
    ? "Streaming connection in progress, waiting for upstream to return reasoning content or a response"
    : "Upstream returned no displayable reasoning content; check model capabilities and advanced reasoning settings."}</p>;
  return <details className="agent-reasoning" open={pending(run)}><summary><span>Thinking / reasoning content</span><small>{visible ? pending(run) ? "Receiving" : "Upstream returned" : "Protected content only"}</small></summary>
    <p className="field-help">Only shows the summary or reasoning text returned by the model API, which is not the same as the full internal thinking; displayed separately from the tool execution log below.</p>
    <div className="agent-reasoning-body">{records.map((item, index) => <section key={index}>
      <h4>No. {item.round} model calls · {item.kind === "summary" ? "Inference summary" : "Upstream reasoning text"}</h4>
      {item.text ? <p>{item.text}</p> : <p>This round returned only protected content; there is no text to display.</p>}
      {item.truncated && <p className="field-help">Content is long; only the beginning is kept.</p>}
    </section>)}</div>
  </details>;
}

function TokenUsage({ run }) {
  const usage = usageFor(run), costs = usage.costs || [];
  const hint = usage.status === "legacy" ? "Usage from legacy records; full details not logged"
    : usage.status === "partial" ? `Returned portion only · ${usage.reported_requests}/${usage.requests} calls with complete usage data`
    : usage.status === "reported" ? `${usage.requests} model calls in total`
    : pending(run) ? "Waiting for upstream usage; will update when a stats event is received" : "Upstream returned incomplete usage, which does not mean consumption is 0";
  return <div className="agent-token-usage" aria-label="Token usage for this message" aria-live="off">
    <dl><div><dt>Enter token</dt><dd>{number(usage.input_tokens)}</dd></div><div><dt>Output tokens</dt><dd>{number(usage.output_tokens)}</dd></div><div><dt>Total tokens consumed</dt><dd>{number(usage.total_tokens)}</dd></div></dl>
    <p className="agent-token-breakdown">{usage.reasoning_tokens != null && <span>Inference {number(usage.reasoning_tokens)}(already included in output)</span>}
      {usage.cached_input_tokens != null && <span>Cache hit {number(usage.cached_input_tokens)}(already included in input)</span>}
      {usage.cache_write_input_tokens != null && <span>Cache write {number(usage.cache_write_input_tokens)}(already included in input)</span>}</p>
    <p className="agent-usage-hint">{hint} · {((run.duration_ms || 0) / 1000).toFixed(1)} s</p>
    <p className="agent-usage-cost">Cost: {costs.length ? `${usage.cost_complete ? "" : "Partially returned "}${costs.map(cost => `${cost.currency} ${cost.amount}`).join(" + ")}(Reported by upstream; actual billing prevails)`
      : pending(run) ? "Waiting for upstream report" : "Upstream returned no verifiable amount; refer to the upstream bill"}</p>
  </div>;
}

export function ConversationUsage({ turns }) {
  if (!turns.length) return null;
  const usages = turns.map(usageFor), totals = usages.filter(item => item.total_tokens != null);
  return <p className="agent-conversation-usage">Currently showing {turns.length} Round · Total known consumption {totals.length ? number(totals.reduce((sum, item) => sum + item.total_tokens, 0)) : "—"} token
    {usages.some(item => item.status !== "reported") ? "(incl. missing / incomplete usage records)" : "(incl. model calls for tool round-trips)"}</p>;
}

// A deliberately small Markdown subset. Every upstream byte stays React text:
// no raw HTML, external image loading, dangerous link schemes or code execution.
export const MessageBody = memo(function MessageBody({ text }) {
  const lines = text.split("\n"), blocks = [];
  for (let i = 0; i < lines.length;) {
    if (lines[i].startsWith("```")) {
      const language = lines[i++].slice(3).trim().slice(0, 30), code = [];
      while (i < lines.length && !lines[i].startsWith("```")) code.push(lines[i++]);
      if (i < lines.length) i++;
      const value = code.join("\n");
      blocks.push(<div className="agent-code-block" key={i}><div><span>{language || "Code"}</span><CopyText text={value} label="Copy code" /></div><pre><code>{value}</code></pre></div>);
    } else if (/^#{1,3}\s/.test(lines[i])) {
      blocks.push(<h4 key={i}>{inline(lines[i++].replace(/^#{1,3}\s+/, ""))}</h4>);
    } else if (/^\s*(?:[-*]|\d+\.)\s/.test(lines[i])) {
      const ordered = /^\s*\d+\./.test(lines[i]), items = [], matcher = ordered ? /^\s*\d+\.\s+/ : /^\s*[-*]\s+/;
      while (i < lines.length && matcher.test(lines[i])) items.push(<li key={i}>{inline(lines[i++].replace(matcher, ""))}</li>);
      blocks.push(ordered ? <ol key={i}>{items}</ol> : <ul key={i}>{items}</ul>);
    } else if (!lines[i].trim()) i++;
    else {
      const paragraph = [lines[i++]];
      while (i < lines.length && lines[i].trim() && !/^(?:```|#{1,3}\s|\s*(?:[-*]|\d+\.)\s)/.test(lines[i])) paragraph.push(lines[i++]);
      blocks.push(<p key={i}>{inline(paragraph.join("\n"))}</p>);
    }
  }
  return <div className="agent-answer">{blocks}</div>;
});

export function ChatMessages({ turns, busy, statusText, platformText, onRetry, renderWorkflow }) {
  return <div className="agent-transcript" role="log" aria-label="Conversation messages" aria-live="polite" aria-relevant="additions text">
    {turns.map((run, index) => <section className="agent-result agent-turn" key={run.id} data-run-id={run.id} data-status={run.status} aria-label={`No. ${index + 1} Conversation rounds`}>
      <div className="agent-user-message"><span>You</span><p className="agent-result-question">{run.prompt}</p></div>
      <div className="agent-assistant-message">
        <div className="agent-message-top">
          <div className="agent-message-heading"><span className="agent-message-avatar"><Icon name="sparkles" /></span><strong>AI Assistant</strong><span className="agent-model-chip">{run.model_name}</span></div>
          <h3 className="agent-message-status">{statusText[run.status] || run.status}</h3>
        </div>
        {pending(run) && <p className="agent-working"><span className="agent-working-dot" />{run.partial_answer ? "Streaming output…" : "Reading evidence or receiving model events…"}</p>}
        {run.error && <p className="agent-error">{run.error}</p>}
        <Reasoning run={run} />
        {run.answer && <MessageBody text={run.answer} />}
        {!run.answer && run.partial_answer && <div className="agent-stream-preview"><p className="agent-partial-label">{pending(run) ? "Generating · Content not yet complete" : "Partially received content · not completed this time"}</p><MessageBody text={run.partial_answer} /></div>}
        {(run.workflows || []).map(workflow => <details className="agent-chat-plan" open key={workflow.id}><summary>Workflow card · {statusText[workflow.status] || workflow.status}</summary>{renderWorkflow(workflow, run.id)}</details>)}
        <div className="agent-message-meta">Scope for this run:{platformText[run.platform] || "All platforms"}{run.account_id ? ` · Account #${run.account_id}` : ""}{run.channel_name ? ` · ${run.channel_name}` : ""}</div>
        <TokenUsage run={run} />
        <details className="agent-details agent-message-evidence"><summary>Execution records & evidence ({run.evidence?.length || 0}）</summary>
          <p className="field-help">Evidence IDs apply only to messages in this turn. Input includes system instructions, context, and tool results; output includes reasoning tokens counted upstream, not estimated from reply length.</p>
          {!!run.model_calls?.length && <ul className="agent-call-usage">{run.model_calls.map(call => <li key={call.round}>Model Calls {call.round} · Input {number(call.usage?.input_tokens)} / Output {number(call.usage?.output_tokens)} / Total {number(call.usage?.total_tokens)} token · {call.status === "completed" ? "Returned" : call.status === "running" ? "Waiting for return" : "Incomplete"}</li>)}</ul>}
          <ol>{(run.steps || []).map((step, n) => <li key={n}>{step.tool} · {step.status}{step.evidence_id && ` · ${step.evidence_id}`}{step.error && ` · ${step.error}`}</li>)}</ol>
          {(run.evidence || []).map(item => <details key={item.id}><summary>{item.id} · {item.tool}</summary><pre>{JSON.stringify(item.data, null, 2)}</pre></details>)}
        </details>
        <div className="agent-message-actions">{run.answer && <CopyText text={run.answer} />}
          {["failed", "canceled", "interrupted"].includes(run.status) && <button type="button" className="ghost" disabled={busy} onClick={() => onRetry(run.prompt)}><Icon name="edit" />Edit and retry</button>}</div>
      </div>
    </section>)}
  </div>;
}
