"use client";

import { useSyncExternalStore } from "react";

// Small antd-style `message` API: toast.success("Saved.") shows a short notice at the top of the page.
export type ToastKind = "success" | "error" | "info";
export type Toast = { id: number; kind: ToastKind; text: string; duration: number };

const DEFAULT_DURATION: Record<ToastKind, number> = { success: 3000, info: 3000, error: 5000 };
const MAX_TOASTS = 4;
const EMPTY: Toast[] = [];
let toasts: Toast[] = EMPTY;
let nextId = 1;
const listeners = new Set<() => void>();

function emit(next: Toast[]) {
  toasts = next;
  listeners.forEach(listener => listener());
}

function show(kind: ToastKind, text: string, duration = DEFAULT_DURATION[kind]) {
  const value = text.trim();
  if (!value) return -1;
  // The same notice twice in a row restarts the existing one instead of stacking duplicates.
  const rest = toasts.filter(item => !(item.kind === kind && item.text === value));
  const toast = { id: nextId++, kind, text: value, duration };
  emit([...rest, toast].slice(-MAX_TOASTS));
  return toast.id;
}

export function dismissToast(id: number) {
  if (toasts.some(item => item.id === id)) emit(toasts.filter(item => item.id !== id));
}

export const toast = {
  success: (text: string, duration?: number) => show("success", text, duration),
  error: (text: string, duration?: number) => show("error", text, duration),
  info: (text: string, duration?: number) => show("info", text, duration),
  dismiss: dismissToast
};

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useToasts() {
  return useSyncExternalStore(subscribe, () => toasts, () => EMPTY);
}
