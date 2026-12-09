"use client";

import { useEffect, useRef } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";

type Props = {
  /** Selection keys of every item in this group. */
  keys: string[];
  /** Everything currently selected (may include keys from other groups). */
  selected: string[];
  /** Plural noun for the label, e.g. "chapters". */
  noun: string;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  className?: string;
};

/** "Select all" row for a group of checkboxes: ticked when all are selected, a dash when only some are. Hidden for groups of fewer than two. */
export function SelectAllCheckbox({ keys, selected, noun, onChange, disabled, className }: Props) {
  const ref = useRef<HTMLInputElement>(null);
  const selectedSet = new Set(selected);
  const count = keys.filter(key => selectedSet.has(key)).length;
  const all = keys.length > 0 && count === keys.length;
  const some = count > 0 && !all;
  useEffect(() => { if (ref.current) ref.current.indeterminate = some; }, [some]);
  if (keys.length < 2) return null;
  return <label className={cn("select-all-row flex cursor-pointer items-center gap-2 rounded-md py-1 text-xs font-medium text-[var(--app-muted)] hover:text-[var(--app-fg)]", className)}>
    <Checkbox ref={ref} checked={all} disabled={disabled} onChange={event => onChange(event.target.checked)} aria-checked={some ? "mixed" : all}/>
    <span>Select all {noun} <span className="font-normal">({some ? `${count} of ${keys.length}` : keys.length})</span></span>
  </label>;
}
