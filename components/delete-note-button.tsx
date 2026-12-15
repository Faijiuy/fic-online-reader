"use client";

import { confirmDialog } from "@/lib/dialog";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Eraser } from "lucide-react";
import { toast } from "@/lib/toast";

/** Removes the note of a highlight on the All highlights page. The highlight itself stays. */
export function DeleteNoteButton({ id }: { id: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function deleteNote() {
    if (!(await confirmDialog({ title: "Delete this note?", message: "The highlight stays.", confirmLabel: "Delete note", danger: true }))) return;
    setBusy(true);
    const response = await fetch("/api/highlights", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, note: "" }) }).catch(() => null);
    setBusy(false);
    if (!response?.ok) { toast.error("Could not delete the note."); return; }
    toast.success("Note deleted.");
    router.refresh();
  }
  return <button type="button" className="highlight-entry-delete-note" onClick={() => void deleteNote()} disabled={busy}><Eraser size={13} aria-hidden="true"/>Delete note</button>;
}
