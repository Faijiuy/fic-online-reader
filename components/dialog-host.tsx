"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, MessageSquareText } from "lucide-react";
import { settleDialog, useOpenDialog, type OpenDialog } from "@/lib/dialog";

/** Shows confirmDialog / promptDialog (lib/dialog.ts). Mounted once in the root layout. */
export function DialogHost() {
  const dialog = useOpenDialog();
  if (!dialog) return null;
  // An open sheet (e.g. the reader's chapter menu) keeps keyboard focus inside itself, so the dialog is placed inside
  // it; otherwise its text box could not be typed in. It still shows above everything (showModal).
  const sheets = typeof document === "undefined" ? [] : [...document.querySelectorAll<HTMLElement>('[role="dialog"][data-state="open"]')];
  const box = <AppDialog key={dialog.id} dialog={dialog}/>;
  return sheets.length ? createPortal(box, sheets[sheets.length - 1]) : box;
}

function AppDialog({ dialog }: { dialog: OpenDialog }) {
  const ref = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const isPrompt = dialog.kind === "prompt";
  const options = dialog.options;
  const [text, setText] = useState(isPrompt ? dialog.options.defaultValue ?? "" : "");
  const danger = dialog.kind === "confirm" && dialog.options.danger;
  const required = isPrompt && dialog.options.required;

  // showModal: focus stays inside, the page behind cannot be clicked, Escape cancels.
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    if (!element.open) element.showModal();
    if (isPrompt) requestAnimationFrame(() => { inputRef.current?.focus(); inputRef.current?.select(); });
    return () => { if (element.open) element.close(); };
  }, [isPrompt]);

  const cancel = () => settleDialog(dialog.id, isPrompt ? null : false);
  const accept = () => {
    if (required && !text.trim()) { inputRef.current?.focus(); return; }
    settleDialog(dialog.id, isPrompt ? text : true);
  };

  return <dialog ref={ref} className="app-dialog" data-danger={danger || undefined} aria-labelledby={`app-dialog-title-${dialog.id}`}
    onCancel={event => { event.preventDefault(); cancel(); }}
    onClick={event => { if (event.target === event.currentTarget) cancel(); }}>
    <form method="dialog" className="app-dialog-body" onSubmit={event => { event.preventDefault(); accept(); }}>
      <div className="app-dialog-head">
        <span className="app-dialog-icon" aria-hidden="true">{danger ? <AlertTriangle size={18}/> : isPrompt ? <MessageSquareText size={18}/> : <AlertTriangle size={18}/>}</span>
        <div className="min-w-0">
          <h2 id={`app-dialog-title-${dialog.id}`}>{options.title}</h2>
          {options.message && <p>{options.message}</p>}
        </div>
      </div>
      {dialog.kind === "prompt" && <label className="app-dialog-field">
        {dialog.options.label && <span>{dialog.options.label}</span>}
        {dialog.options.multiline
          ? <textarea ref={inputRef} value={text} onChange={event => setText(event.target.value)} rows={4} maxLength={dialog.options.maxLength} placeholder={dialog.options.placeholder}
              onKeyDown={event => { if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) { event.preventDefault(); accept(); } }}/>
          : <input ref={inputRef} value={text} onChange={event => setText(event.target.value)} maxLength={dialog.options.maxLength} placeholder={dialog.options.placeholder}/>}
      </label>}
      <div className="app-dialog-actions">
        <button type="button" className="app-dialog-button" onClick={cancel}>{options.cancelLabel ?? "Cancel"}</button>
        <button type="submit" className="app-dialog-button is-primary" disabled={Boolean(required && !text.trim())}>{options.confirmLabel ?? "OK"}</button>
      </div>
    </form>
  </dialog>;
}
