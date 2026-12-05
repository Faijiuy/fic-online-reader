"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Check, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/lib/toast";
import { readJson } from "@/lib/read-json";

export function MarkProjectCompleteButton({ slug, initialStatus }: { slug: string; initialStatus?: string }) {
  const router = useRouter();
  const [completed, setCompleted] = useState(initialStatus === "Completed");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  async function markComplete() {
    setNotice("");
    setBusy(true);
    try {
      const response = await fetch(`/api/projects/${encodeURIComponent(slug)}/complete`, { method: "POST" });
      const result = await readJson(response);
      if (!response.ok) throw new Error(result.error || "Could not update project status.");
      setCompleted(true);
      toast.success(result.message || "Project marked as complete.");
      router.refresh();
    } catch (error) {
      const text = error instanceof Error ? error.message : "Could not update project status.";
      setNotice(text);
      toast.error(text);
    } finally { setBusy(false); }
  }

  return <div className="grid justify-items-start gap-1">
    <Button type="button" variant={completed ? "secondary" : "outline"} disabled={completed || busy} onClick={markComplete} className="h-11">
      {busy ? <LoaderCircle size={16} className="animate-spin"/> : <Check size={16}/>} {completed ? "Completed" : "Mark as complete"}
    </Button>
    {notice && <p role="status" className="text-xs text-[var(--app-muted)]">{notice}</p>}
  </div>;
}
