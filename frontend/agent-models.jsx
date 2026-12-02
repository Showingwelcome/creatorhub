import React, { useEffect, useMemo, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Icon } from "./ui/primitives";

const MAX_MODELS = 1000;

// Selection is a local draft. Neither fetching nor closing this dialog changes
// the provider's configured directory; only its explicit apply action does.
export function ModelPicker({ open, available, configured, onOpenChange, onApply, returnFocus }) {
  const [query, setQuery] = useState(""), [selected, setSelected] = useState(new Set());
  const [page, setPage] = useState(0), [error, setError] = useState("");
  const search = useRef(null);
  const rows = useMemo(() => {
    const existing = new Map(configured.map(item => [item.id, item]));
    const ids = new Set(available.map(item => item.id));
    return [...available.map(item => ({ ...(existing.get(item.id) || item), local: false })),
      ...configured.filter(item => !ids.has(item.id)).map(item => ({ ...item, local: true }))];
  }, [available, configured]);
  useEffect(() => {
    if (!open) return;
    setQuery(""); setPage(0); setError("");
    setSelected(new Set((configured.length ? configured : available).map(item => item.id)));
  }, [open, available, configured]);
  const filtered = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    return rows.filter(item => `${item.id} ${item.name}`.toLocaleLowerCase().includes(needle));
  }, [rows, query]);
  const pages = Math.max(1, Math.ceil(filtered.length / 100));
  const select = (ids, checked) => {
    const next = new Set(selected);
    ids.forEach(id => checked ? next.add(id) : next.delete(id));
    if (next.size > MAX_MODELS) { setError("You can configure up to 1000 models. Please reduce the number selected."); return; }
    setSelected(next); setError("");
  };
  const apply = () => {
    onApply(rows.filter(item => selected.has(item.id)).map(({ id, name }) => ({ id, name })));
    onOpenChange(false);
  };
  return <Dialog.Root open={open} onOpenChange={onOpenChange}>
    <Dialog.Portal>
      <Dialog.Overlay className="agent-picker-overlay" />
      <Dialog.Content className="agent-model-picker agent-global agent-workspace" data-agent-model-picker
        onOpenAutoFocus={event => { event.preventDefault(); search.current?.focus(); }}
        onCloseAutoFocus={event => { event.preventDefault(); returnFocus.current?.focus(); }}
        onEscapeKeyDown={event => event.stopPropagation()}>
        <div className="agent-picker-heading"><Dialog.Title>Select model</Dialog.Title>
          <Dialog.Close className="ghost agent-icon-button" aria-label="Close Model Selection"><Icon name="x" /></Dialog.Close></div>
        <Dialog.Description className="field-help agent-picker-description">Select the models to add to the directory, then click \"Update Directory\". Existing display names will be kept; this action does not save the configuration yet.</Dialog.Description>
        <div className="agent-picker-toolbar"><label htmlFor="agent-model-search">Search models<input id="agent-model-search" ref={search} type="search" maxLength={200} value={query}
          placeholder="Search model ID or display name" onChange={event => { setQuery(event.target.value); setPage(0); }} /></label>
          <div className="agent-catalog-actions"><button type="button" className="ghost" onClick={() => select(filtered.map(item => item.id), true)} disabled={!filtered.length}>{query ? "Select all search results" : "Select all"}</button>
            <button type="button" className="ghost" onClick={() => { setSelected(new Set()); setError(""); }} disabled={!selected.size}>Deselect all</button></div>
        </div>
        <p className="field-help agent-picker-count" role="status">Found {filtered.length} models · selected {selected.size} items</p>
        {error && <p className="agent-error agent-picker-error" role="alert">{error}</p>}
        <div className="agent-picker-results" role="group" aria-label="Model selectable">
          {!filtered.length ? <p className="agent-catalog-empty">No matching models found. Try other keywords or clear the search.</p>
            : filtered.slice(page * 100, (page + 1) * 100).map(item => <label key={item.id} className="agent-picker-option">
              <input type="checkbox" checked={selected.has(item.id)} onChange={event => select([item.id], event.target.checked)} aria-label={`Select model ${item.id}`} />
              <span><strong>{item.id}</strong>{item.name && item.name !== item.id && <small>{item.name}</small>}{item.local && <small>Already in directory · not returned by upstream this time</small>}</span>
            </label>)}
        </div>
        {pages > 1 && <div className="agent-model-pagination"><button type="button" className="ghost" disabled={!page} onClick={() => setPage(value => value - 1)} aria-label="Previous page of available models">Previous page</button>
          <span>{page + 1} / {pages} Page</span><button type="button" className="ghost" disabled={page + 1 >= pages} onClick={() => setPage(value => value + 1)} aria-label="Next page of selectable models">Next page</button></div>}
        <div className="agent-picker-footer"><Dialog.Close className="ghost">Cancel</Dialog.Close><button type="button" onClick={apply}>Update directory</button></div>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}

export function ModelDirectory({ models, currentModel, busy, onRename, onEdit, onRemove }) {
  const [page, setPage] = useState(0);
  const pages = Math.max(1, Math.ceil(models.length / 20));
  useEffect(() => setPage(value => Math.min(value, pages - 1)), [pages]);
  return <div className="agent-directory">
    <ul className="agent-directory-list" aria-label="Model configured">{models.slice(page * 20, (page + 1) * 20).map(item => <li key={item.id} data-model-id={item.id} data-current={currentModel === item.id}>
      <div className="agent-directory-fields"><label><span className="agent-directory-label-row"><span>Model ID</span>{currentModel === item.id && <span className="agent-current-model">Currently using</span>}</span><input value={item.id} title={item.id} readOnly aria-label={`Model ${item.id} 's ID`} /></label>
        <label><span className="agent-directory-label-row"><span>Display Name</span></span><input value={item.name} title={item.name || item.id} maxLength={200} placeholder={item.id} disabled={busy} aria-label={`Model ${item.id} 's display name`} onChange={event => onRename(item.id, event.target.value)} /></label></div>
      <div className="agent-directory-actions"><button type="button" className="ghost agent-icon-button" disabled={busy} aria-label={`Configure model ${item.id}`} title="Edit model ID and display name" onClick={() => onEdit(item)}><Icon name="edit" /></button>
        <button type="button" className="ghost agent-icon-button agent-directory-remove" disabled={busy} aria-label={`Remove model ${item.id}`} title="Remove from directory" onClick={() => onRemove(item.id)}><Icon name="trash" /></button></div>
    </li>)}</ul>
    {pages > 1 && <div className="agent-model-pagination"><button type="button" className="ghost" disabled={!page} onClick={() => setPage(value => value - 1)} aria-label="Previous page of configured models">Previous page</button>
      <span>{page + 1} / {pages} Page</span><button type="button" className="ghost" disabled={page + 1 >= pages} onClick={() => setPage(value => value + 1)} aria-label="Next page of configured models">Next page</button></div>}
  </div>;
}
