"use client";

import { useEffect, useRef, useState } from "react";
import { CheckCircle2, Info, X, XCircle } from "lucide-react";
import { dismissToast, useToasts, type Toast } from "@/lib/toast";

const ICONS = { success: CheckCircle2, error: XCircle, info: Info };

function ToastItem({ toast }: { toast: Toast }) {
  const [paused, setPaused] = useState(false);
  const remaining = useRef(toast.duration);
  const Icon = ICONS[toast.kind];

  // Counts down only while the pointer is not over the toast, so it can be read in full.
  useEffect(() => {
    if (paused) return;
    const started = Date.now();
    const timer = window.setTimeout(() => dismissToast(toast.id), remaining.current);
    return () => { window.clearTimeout(timer); remaining.current -= Date.now() - started; };
  }, [paused, toast.id]);

  return <div role={toast.kind === "error" ? "alert" : "status"} className={"app-toast app-toast-" + toast.kind}
    onPointerEnter={() => setPaused(true)} onPointerLeave={() => setPaused(false)}>
    <Icon size={17} className="app-toast-icon" aria-hidden="true"/>
    <p className="app-toast-text">{toast.text}</p>
    <button type="button" className="app-toast-close" onClick={() => dismissToast(toast.id)} aria-label="Dismiss notification"><X size={14}/></button>
  </div>;
}

export function Toaster() {
  const toasts = useToasts();
  return <div className="app-toaster" aria-live="polite">
    {toasts.map(item => <ToastItem key={item.id} toast={item}/>)}
  </div>;
}
