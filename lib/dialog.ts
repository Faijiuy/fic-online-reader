"use client";

import { useSyncExternalStore } from "react";

// The app's own confirm / prompt boxes, used instead of window.confirm / window.prompt (which look like the browser,
// not the app). Promise-based like the browser ones: `if (await confirmDialog({ … })) …`. Shown by components/dialog-host.tsx.
type Base = { title: string; message?: string; confirmLabel?: string; cancelLabel?: string };
export type ConfirmOptions = Base & { danger?: boolean };
export type PromptOptions = Base & { label?: string; defaultValue?: string; placeholder?: string; multiline?: boolean; maxLength?: number; required?: boolean };
export type OpenDialog =
  | { id: number; kind: "confirm"; options: ConfirmOptions; resolve: (value: boolean) => void }
  | { id: number; kind: "prompt"; options: PromptOptions; resolve: (value: string | null) => void };

let current: OpenDialog | null = null;
let nextId = 1;
const listeners = new Set<() => void>();
const emit = (next: OpenDialog | null) => { current = next; listeners.forEach(listener => listener()); };

// A new dialog while one is open answers the old one with "cancel" first.
function cancelCurrent() {
  if (!current) return;
  if (current.kind === "confirm") current.resolve(false); else current.resolve(null);
}

export function confirmDialog(options: ConfirmOptions): Promise<boolean> {
  cancelCurrent();
  return new Promise(resolve => emit({ id: nextId++, kind: "confirm", options, resolve }));
}

/** Resolves with the text entered, or null when cancelled. */
export function promptDialog(options: PromptOptions): Promise<string | null> {
  cancelCurrent();
  return new Promise(resolve => emit({ id: nextId++, kind: "prompt", options, resolve }));
}

/** Closes the open dialog with an answer (DialogHost). */
export function settleDialog(id: number, value: boolean | string | null) {
  if (!current || current.id !== id) return;
  const dialog = current;
  emit(null);
  if (dialog.kind === "confirm") dialog.resolve(value === true);
  else dialog.resolve(typeof value === "string" ? value : null);
}

export function useOpenDialog() {
  return useSyncExternalStore(
    listener => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    () => current,
    () => null
  );
}
