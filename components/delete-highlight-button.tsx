"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { confirmDialog } from "@/lib/dialog";
import { toast } from "@/lib/toast";

/** Deletes a highlight and its note from the database, on the All highlights page. */
export function DeleteHighlightButton({ id, hasNote }: { id: string; hasNote: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function remove() {
    if (!(await confirmDialog({ title: hasNote ? "Delete this note and highlight?" : "Delete this highlight?", message: "It is removed for good.", confirmLabel: "Delete", danger: true }))) return;
    setBusy(true);
    const response = await fetch("/api/highlights", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) }).catch(() => null);
    setBusy(false);
    if (!response?.ok) { toast.error("Could not delete the highlight."); return; }
    toast.success(hasNote ? "Note and highlight deleted." : "Highlight deleted.");
    router.refresh();
  }
  return <button type="button" className="highlight-entry-delete-note" onClick={() => void remove()} disabled={busy}><Trash2 size={13} aria-hidden="true"/>Delete</button>;
}
