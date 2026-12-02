import React, { useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Icon } from "./ui/primitives";

export const channelName = item => item.display_name || (item.id === "default" ? "Default channel" : "Unnamed channel");
const protocols = { openai_compatible: "Chat Completions", openai_responses: "Responses", anthropic: "Anthropic Messages" };

export function ChannelList({ channels, activeId, editingId, busy, dirty, onEdit, onAdd, onActivate, onDelete }) {
  const [removing, setRemoving] = useState(null);
  const [deleteError, setDeleteError] = useState("");
  const addButton = useRef(null), deleteButton = useRef(null);
  return <section className="agent-channels" aria-label="Model Channel Management">
    <div className="agent-section-head"><h3>Model Channels</h3><span className="field-help">Saved {channels.length} / 20 items</span></div>
    <p className="field-help">Each channel saves its address, key, model, and advanced settings independently. Switching only affects subsequent analyses and does not mean connectivity has been verified.</p>
    <ul className="agent-channel-list">{channels.map(item => <li key={item.id} data-channel-id={item.id} data-editing={item.id === editingId} data-active={item.id === activeId || undefined}>
      <div className="agent-channel-info"><strong>{channelName(item)}</strong>
        <span className="agent-channel-badges">{item.id === activeId ? <b className="agent-channel-active">Currently using</b> : null}<i className="agent-channel-state" data-enabled={item.enabled || undefined}>{item.enabled ? "Enabled" : "Not enabled"}</i></span>
        <small>{protocols[item.provider]} · {item.model || "No model selected yet"}</small></div>
      <div className="agent-channel-actions">
        <button type="button" className="ghost" disabled={busy || dirty} aria-label={`Edit channel ${channelName(item)}`} onClick={() => onEdit(item)}>Edit</button>
        {item.id !== activeId && <><button type="button" className="ghost" disabled={busy || dirty || !item.base_url || !item.model} aria-label={`Use channel ${channelName(item)}`} onClick={() => onActivate(item.id)}>Use</button>
          <button type="button" className="ghost agent-channel-delete" disabled={busy || dirty} aria-label={`Delete channel ${channelName(item)}`} onClick={event => { deleteButton.current = event.currentTarget; setDeleteError(""); setRemoving(item); }}>Delete</button></>}
      </div>
    </li>)}</ul>
    <button type="button" className="ghost agent-add-channel" ref={addButton} disabled={busy || dirty || channels.length >= 20} onClick={onAdd}><Icon name="plus" />Add model channel</button>
    {dirty && <p className="field-help">Save or cancel your current changes before switching, adding, or deleting channels.</p>}
    <Dialog.Root open={!!removing} onOpenChange={value => { if (!busy && !value) setRemoving(null); }}>
      <Dialog.Portal><Dialog.Overlay className="agent-picker-overlay" />
        <Dialog.Content className="agent-model-picker agent-global agent-workspace agent-channel-confirm" data-agent-channel-dialog
          onEscapeKeyDown={event => event.stopPropagation()} onCloseAutoFocus={event => {
            event.preventDefault(); (deleteButton.current?.isConnected ? deleteButton.current : addButton.current)?.focus();
          }}>
          <Dialog.Title>Delete model channel?</Dialog.Title>
          <Dialog.Description>Will delete "{removing ? channelName(removing) : ""}'s local config, keys, and model directory. Upstream accounts and analysis history will not be deleted.</Dialog.Description>
          {deleteError && <p className="agent-error" role="alert">{deleteError}</p>}
          <div className="agent-picker-footer"><Dialog.Close className="ghost" disabled={busy}>Keep channel</Dialog.Close>
            <button type="button" className="danger" disabled={busy} onClick={async () => { if (await onDelete(removing.id)) setRemoving(null); else setDeleteError("Deletion incomplete; the channel remains. You can retry, or close the dialog to view detailed errors."); }}>Confirm channel deletion</button></div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  </section>;
}
