"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Check, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";

const UPLOAD_KEY_SESSION = "fiction-reader-upload-key-session";

export function MarkProjectCompleteButton({ slug, initialStatus }: { slug: string; initialStatus?: string }) {
  const router = useRouter();
  const [completed, setCompleted] = useState(initialStatus === "Completed");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  async function markComplete() {
    setNotice("");
    let key = "";
    try {
      const saved = sessionStorage.getItem(UPLOAD_KEY_SESSION);
      if (saved) key = JSON.parse(saved).key ?? "";
    } catch { /* Prompt for the key below if session data is unavailable. */ }
    if (!key) {
      setNotice("Enter your upload key in Manage to update this project.");
      return;
    }

    setBusy(true);
    try {
      const response = await fetch(`/api/projects/${encodeURIComponent(slug)}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", "x-upload-secret": key },
        body: JSON.stringify({ status: "Completed" })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not update project status.");
      setCompleted(true);
      router.refresh();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not update project status.");
    } finally { setBusy(false); }
  }

  return <div className="grid justify-items-start gap-1">
    <Button type="button" variant={completed ? "secondary" : "outline"} disabled={completed || busy} onClick={markComplete} className="h-11">
      {busy ? <LoaderCircle size={16} className="animate-spin"/> : <Check size={16}/>} {completed ? "Completed" : "Mark as complete"}
    </Button>
    {notice && <p role="status" className="text-xs text-[var(--app-muted)]">{notice} <Link href="/manage" className="font-medium text-primary underline underline-offset-2">Open Manage</Link></p>}
  </div>;
}
