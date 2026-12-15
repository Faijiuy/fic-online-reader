"use client";

import { useId, useMemo, useRef, useState } from "react";
import { Plus, X } from "lucide-react";

export type TagSuggestion = { value: string; count?: number };

type Props = {
  /** Submitted as one comma-separated field (the same format a plain text box sent before). */
  name?: string;
  value?: string[];
  defaultValue?: string[];
  onChange?: (tags: string[]) => void;
  suggestions: TagSuggestion[];
  placeholder?: string;
  disabled?: boolean;
  max?: number;
  className?: string;
};

const same = (a: string, b: string) => a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase();

/**
 * Chips for a short list (e.g. Universe / fandoms): pick from what already exists or add a new one.
 * Enter or comma adds, Backspace on an empty box removes the last chip, arrow keys move through suggestions.
 * A name typed in another case uses the existing spelling, so the same fandom is not saved twice.
 */
export function TagInput({ name, value, defaultValue = [], onChange, suggestions, placeholder, disabled, max = 10, className = "" }: Props) {
  const [own, setOwn] = useState<string[]>(defaultValue);
  const tags = value ?? own;
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();
  const full = tags.length >= max;

  const setTags = (next: string[]) => { if (value === undefined) setOwn(next); onChange?.(next); };
  const query = text.trim();
  const matches = useMemo(() => suggestions
    .filter(item => !tags.some(tag => same(tag, item.value)))
    .filter(item => !query || item.value.toLocaleLowerCase().includes(query.toLocaleLowerCase()))
    .slice(0, 8), [suggestions, tags, query]);
  const exact = suggestions.find(item => same(item.value, query));
  // Options: existing matches, then "Add …" for a new name.
  const options = [...matches.map(item => ({ kind: "existing" as const, ...item })), ...(query && !exact && !tags.some(tag => same(tag, query)) ? [{ kind: "new" as const, value: query, count: undefined }] : [])];

  function add(raw: string) {
    const clean = raw.replace(/,/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
    if (!clean || full) return;
    const existing = suggestions.find(item => same(item.value, clean))?.value ?? clean;
    if (!tags.some(tag => same(tag, existing))) setTags([...tags, existing]);
    setText(""); setActive(0);
  }
  const remove = (tag: string) => { setTags(tags.filter(item => item !== tag)); inputRef.current?.focus(); };

  return <div className={"tag-input " + className} data-disabled={disabled || undefined} onClick={() => inputRef.current?.focus()}>
    {name && <input type="hidden" name={name} value={tags.join(", ")}/>}
    <ul className="tag-input-chips">
      {tags.map(tag => <li key={tag} className="tag-chip">
        <span>{tag}</span>
        {!disabled && <button type="button" aria-label={`Remove ${tag}`} onClick={event => { event.stopPropagation(); remove(tag); }}><X size={12}/></button>}
      </li>)}
      <li className="tag-input-entry">
        <input ref={inputRef} value={text} disabled={disabled || full} placeholder={full ? `Up to ${max}` : tags.length ? "Add another…" : placeholder}
          role="combobox" aria-expanded={open && options.length > 0} aria-controls={listId} aria-autocomplete="list"
          onChange={event => {
            const next = event.target.value;
            if (next.includes(",")) { next.split(",").slice(0, -1).forEach(add); setText(next.split(",").pop() ?? ""); }
            else setText(next);
            setOpen(true); setActive(0);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => window.setTimeout(() => setOpen(false), 120)}
          onKeyDown={event => {
            if (event.key === "Enter") {
              event.preventDefault(); // never submits the surrounding form
              const option = open ? options[active] : undefined;
              add(option ? option.value : text);
            } else if (event.key === "Backspace" && !text && tags.length) {
              setTags(tags.slice(0, -1));
            } else if (event.key === "ArrowDown" && options.length) {
              event.preventDefault(); setOpen(true); setActive(index => (index + 1) % options.length);
            } else if (event.key === "ArrowUp" && options.length) {
              event.preventDefault(); setActive(index => (index - 1 + options.length) % options.length);
            } else if (event.key === "Escape") setOpen(false);
          }}/>
      </li>
    </ul>
    {open && !disabled && !full && options.length > 0 && <ul id={listId} role="listbox" className="tag-input-menu">
      {options.map((option, index) => <li key={option.kind + option.value} role="option" aria-selected={index === active}
        className="tag-input-option" data-active={index === active || undefined}
        onMouseDown={event => { event.preventDefault(); add(option.value); }} onMouseEnter={() => setActive(index)}>
        {option.kind === "new"
          ? <><Plus size={13} aria-hidden="true"/><span>Add “{option.value}”</span><small>new</small></>
          : <><span>{option.value}</span>{option.count ? <small>{option.count} {option.count === 1 ? "story" : "stories"}</small> : null}</>}
      </li>)}
    </ul>}
  </div>;
}
