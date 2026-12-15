"use client";

import { useCallback, useEffect, useState } from "react";
import { findOccurrence, occurrenceBefore, stripJoiners } from "@/lib/highlight-text";
import { toast } from "@/lib/toast";

export type Highlight = { id: string; chapterKey: string; text: string; occurrence: number; note: string };

// The chapter's visible text as one string (word joiners removed), with a way back to the text node and offset.
function flatten(root: HTMLElement) {
  const nodes: { node: Text; start: number; raw: string }[] = [];
  let flat = "";
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    nodes.push({ node, start: flat.length, raw: node.data });
    flat += stripJoiners(node.data);
  }
  // Flat index → (text node, offset in that node's raw text, which may contain joiners).
  const locate = (index: number): [Text, number] | null => {
    for (let i = nodes.length - 1; i >= 0; i--) {
      if (nodes[i].start > index) continue;
      let remaining = index - nodes[i].start, offset = 0;
      for (; offset < nodes[i].raw.length && remaining > 0; offset++) if (nodes[i].raw[offset] !== "⁠") remaining--;
      return [nodes[i].node, offset];
    }
    return null;
  };
  // (text node, raw offset) → flat index.
  const indexOf = (node: Node, offset: number): number | null => {
    const entry = nodes.find(item => item.node === node);
    return entry ? entry.start + stripJoiners(entry.raw.slice(0, offset)).length : null;
  };
  return { flat, locate, indexOf };
}

export function rangeForHighlight(root: HTMLElement, highlight: Pick<Highlight, "text" | "occurrence">): Range | null {
  const { flat, locate } = flatten(root);
  const start = findOccurrence(flat, highlight.text, highlight.occurrence);
  if (start < 0) return null;
  const from = locate(start), to = locate(start + highlight.text.length);
  if (!from || !to) return null;
  const range = document.createRange();
  range.setStart(from[0], from[1]);
  range.setEnd(to[0], to[1]);
  return range;
}

/** First place `text` appears in `root`, ignoring case and runs of spaces (used for ?find= from the Search page). */
export function rangeForSearch(root: HTMLElement, text: string): Range | null {
  const { flat, locate } = flatten(root);
  const pattern = new RegExp(text.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+"), "i");
  const found = flat.match(pattern);
  if (!found || found.index === undefined) return null;
  const from = locate(found.index), to = locate(found.index + found[0].length);
  if (!from || !to) return null;
  const range = document.createRange();
  range.setStart(from[0], from[1]);
  range.setEnd(to[0], to[1]);
  return range;
}

/** The current text selection inside `root`, as something that can be saved and found again. */
export function selectionInside(root: HTMLElement): { text: string; occurrence: number; rect: DOMRect } | null {
  const selection = window.getSelection();
  if (!selection || selection.isCollapsed || !selection.rangeCount) return null;
  const range = selection.getRangeAt(0);
  if (!root.contains(range.commonAncestorContainer)) return null;
  const text = stripJoiners(selection.toString()).trim();
  if (!text || text.length > 2000) return null;
  const { flat, indexOf } = flatten(root);
  const start = range.startContainer.nodeType === Node.TEXT_NODE ? indexOf(range.startContainer, range.startOffset) : null;
  // The selected copy is the first one at or after where the selection starts (it may start on a space).
  const at = start === null ? -1 : flat.indexOf(text, start);
  const occurrence = at < 0 ? 0 : occurrenceBefore(flat, text, at);
  return { text, occurrence, rect: range.getBoundingClientRect() };
}

/** Loads, adds, edits and deletes the highlights of one chapter. */
export function useHighlights(chapterKey: string) {
  const [highlights, setHighlights] = useState<Highlight[]>([]);
  useEffect(() => {
    let cancelled = false;
    setHighlights([]);
    fetch("/api/highlights?chapterKey=" + encodeURIComponent(chapterKey), { cache: "no-store" })
      .then(response => response.ok ? response.json() : { highlights: [] })
      .then(data => { if (!cancelled) setHighlights(Array.isArray(data.highlights) ? data.highlights : []); })
      .catch(() => { /* highlights are optional; the chapter still reads fine */ });
    return () => { cancelled = true; };
  }, [chapterKey]);

  const add = useCallback(async (text: string, occurrence: number, note = "") => {
    const response = await fetch("/api/highlights", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chapterKey, text, occurrence, note }) }).catch(() => null);
    const data = response ? await response.json().catch(() => ({})) : {};
    if (!response?.ok || !data.highlight) { toast.error(data.error || "Could not save the highlight."); return false; }
    setHighlights(current => [...current, data.highlight]);
    toast.success(note ? "Note saved." : "Highlighted.");
    return true;
  }, [chapterKey]);

  const saveNote = useCallback(async (id: string, note: string) => {
    const response = await fetch("/api/highlights", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, note }) }).catch(() => null);
    if (!response?.ok) { toast.error(note.trim() ? "Could not save the note." : "Could not delete the note."); return false; }
    setHighlights(current => current.map(item => item.id === id ? { ...item, note: note.trim() } : item));
    toast.success(note.trim() ? "Note saved." : "Note deleted."); // an empty note deletes it; the highlight stays
    return true;
  }, []);

  const remove = useCallback(async (id: string) => {
    const response = await fetch("/api/highlights", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) }).catch(() => null);
    if (!response?.ok) { toast.error("Could not delete the highlight."); return; }
    setHighlights(current => current.filter(item => item.id !== id));
    toast.success("Highlight removed.");
  }, []);

  return { highlights, add, saveNote, remove };
}
