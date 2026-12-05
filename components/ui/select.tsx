"use client";

import * as React from "react";
import * as PopoverPrimitive from "@radix-ui/react-popover";
import { Check, ChevronDown, Search } from "lucide-react";
import { cn } from "@/lib/utils";

// A custom dropdown that looks the same on every OS and browser (no native picker).
// It keeps the <select> API: pass <option> children, value/defaultValue, onChange, name, required, disabled.
// Desktop: styled popover list. Phones (<= 640px): bottom sheet with large touch rows (see globals.css).
// A visually hidden native <select> stays in the DOM so form submission and "required" validation keep working.
// `searchable` adds a filter box above the options (typing anywhere in the open list goes into it).

type Option = { value: string; text: string; disabled: boolean };

function collectOptions(children: React.ReactNode, out: Option[] = []): Option[] {
  React.Children.forEach(children, child => {
    if (!React.isValidElement(child)) return;
    const props = child.props as { value?: string | number; disabled?: boolean; children?: React.ReactNode };
    if (child.type === React.Fragment || child.type === "optgroup") { collectOptions(props.children, out); return; }
    if (child.type !== "option") return;
    const text = React.Children.toArray(props.children).join("");
    out.push({ value: props.value !== undefined ? String(props.value) : text, text, disabled: Boolean(props.disabled) });
  });
  return out;
}

const normalize = (value: string) => value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

const THEME_VARS = ["--reader-popover-bg", "--reader-popover-fg", "--reader-popover-border", "--reader-popover-muted"];

type SelectProps = React.SelectHTMLAttributes<HTMLSelectElement> & { searchable?: boolean };

const Select = React.forwardRef<HTMLSelectElement, SelectProps>(({ className, children, value, defaultValue, onChange, name, required, disabled, id, multiple, size, searchable = false, ...rest }, ref) => {
  const options = React.useMemo(() => collectOptions(children), [children]);
  const [inner, setInner] = React.useState(() => String(defaultValue ?? options[0]?.value ?? ""));
  const [open, setOpen] = React.useState(false);
  const [themeVars, setThemeVars] = React.useState<React.CSSProperties>({});
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const itemRefs = React.useRef<Array<HTMLDivElement | null>>([]);
  const typeahead = React.useRef({ text: "", timer: 0 });
  const searchRef = React.useRef<HTMLInputElement>(null);
  const [query, setQuery] = React.useState("");
  const visible = React.useMemo(() => {
    const term = normalize(query.trim());
    return options.map((_, index) => index).filter(index => !term || normalize(options[index].text).includes(term));
  }, [options, query]);
  const visibleSet = React.useMemo(() => new Set(visible), [visible]);

  const current = value !== undefined ? String(value) : inner;
  const selectedIndex = options.findIndex(option => option.value === current);
  const selected = selectedIndex >= 0 ? options[selectedIndex] : undefined;
  const isPlaceholder = !selected || selected.value === "";

  if (multiple || (size && size > 1)) {
    return <select ref={ref} id={id} name={name} required={required} disabled={disabled} multiple={multiple} size={size} value={value} defaultValue={defaultValue} onChange={onChange} className={cn("select-field flex h-10 w-full border border-input bg-background px-3 py-2 text-sm text-foreground shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50", className)} {...rest}>{children}</select>;
  }

  function choose(next: Option) {
    if (next.disabled) return;
    if (value === undefined) setInner(next.value);
    if (next.value !== current) onChange?.({ target: { value: next.value, name }, currentTarget: { value: next.value, name } } as unknown as React.ChangeEvent<HTMLSelectElement>);
    setOpen(false);
  }

  function focusItem(index: number) {
    const element = itemRefs.current[index];
    if (!element) return;
    element.focus({ preventScroll: true });
    element.scrollIntoView({ block: "nearest" });
  }

  function step(from: number, direction: 1 | -1) {
    for (let i = from + direction; i >= 0 && i < options.length; i += direction) if (!options[i].disabled && visibleSet.has(i)) return i;
    return from;
  }

  function onSearchKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") { event.preventDefault(); event.stopPropagation(); focusItem(step(-1, 1)); }
    else if (event.key === "Enter") {
      event.preventDefault(); event.stopPropagation();
      const first = visible.find(index => !options[index].disabled);
      if (first !== undefined) choose(options[first]);
    }
    else if (event.key !== "Escape" && event.key !== "Tab") event.stopPropagation();
  }

  function onListKeyDown(event: React.KeyboardEvent) {
    if (event.target === searchRef.current) return;
    const active = itemRefs.current.findIndex(item => item === document.activeElement);
    const key = event.key;
    if (key === "ArrowDown") { event.preventDefault(); focusItem(active < 0 ? step(-1, 1) : step(active, 1)); }
    else if (key === "ArrowUp") { event.preventDefault(); focusItem(active < 0 ? step(options.length, -1) : step(active, -1)); }
    else if (key === "Home") { event.preventDefault(); focusItem(step(-1, 1)); }
    else if (key === "End") { event.preventDefault(); focusItem(step(options.length, -1)); }
    else if (key === "Enter" || key === " ") { event.preventDefault(); if (active >= 0) choose(options[active]); }
    else if (key === "Tab") setOpen(false);
    else if (searchable && key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      // Typing while an option is focused continues the search instead of jumping.
      event.preventDefault();
      setQuery(text => text + key);
      searchRef.current?.focus();
    }
    else if (searchable && key === "Backspace") { event.preventDefault(); setQuery(text => text.slice(0, -1)); searchRef.current?.focus(); }
    else if (key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      window.clearTimeout(typeahead.current.timer);
      typeahead.current.text += key.toLowerCase();
      typeahead.current.timer = window.setTimeout(() => { typeahead.current.text = ""; }, 600);
      const match = options.findIndex(option => !option.disabled && option.text.toLowerCase().startsWith(typeahead.current.text));
      if (match >= 0) focusItem(match);
    }
  }

  function onOpenChange(next: boolean) {
    if (next && triggerRef.current) {
      // The list is portaled outside the reader popover, so copy its theme variables across.
      const styles = getComputedStyle(triggerRef.current);
      const vars: Record<string, string> = {};
      for (const variable of THEME_VARS) { const found = styles.getPropertyValue(variable).trim(); if (found) vars[variable] = found; }
      setThemeVars(vars as React.CSSProperties);
      setQuery("");
    }
    setOpen(next);
  }

  return <div className="cselect">
    <select ref={ref} name={name} required={required} disabled={disabled} value={current} onChange={() => {}} tabIndex={-1} aria-hidden="true" className="cselect-native">{children}</select>
    <PopoverPrimitive.Root open={open} onOpenChange={onOpenChange} modal>
      <PopoverPrimitive.Trigger asChild>
        <button ref={triggerRef} type="button" id={id} disabled={disabled} role="combobox" aria-haspopup="listbox" aria-expanded={open} aria-required={required || undefined}
          data-placeholder={isPlaceholder ? "true" : undefined}
          onKeyDown={event => { if (event.key === "ArrowDown" || event.key === "ArrowUp") { event.preventDefault(); onOpenChange(true); } }}
          className={cn("cselect-trigger flex h-10 w-full items-center justify-between gap-2 border border-input bg-background px-3 py-2 text-left text-sm text-foreground shadow-sm focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50", className)}
          {...(rest as React.ButtonHTMLAttributes<HTMLButtonElement>)}>
          <span className="cselect-value">{selected?.text || " "}</span>
          <ChevronDown size={16} className="cselect-chevron" aria-hidden="true"/>
        </button>
      </PopoverPrimitive.Trigger>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content className="cselect-content" side="bottom" align="start" sideOffset={6} collisionPadding={12} style={themeVars}
          onOpenAutoFocus={event => {
            event.preventDefault();
            // Desktop: start in the search box. Touch screens: focus the selected option instead, so the keyboard does not pop up until the search box is tapped.
            if (searchable && window.matchMedia("(pointer: fine)").matches) { window.requestAnimationFrame(() => searchRef.current?.focus()); if (selectedIndex >= 0) window.requestAnimationFrame(() => itemRefs.current[selectedIndex]?.scrollIntoView({ block: "nearest" })); return; }
            const index = selectedIndex >= 0 && !options[selectedIndex].disabled ? selectedIndex : step(-1, 1);
            window.requestAnimationFrame(() => focusItem(index));
          }}
          onKeyDown={onListKeyDown}>
          {searchable && <div className="cselect-search">
            <Search size={15} aria-hidden="true"/>
            <input ref={searchRef} type="text" value={query} onChange={event => setQuery(event.target.value)} onKeyDown={onSearchKeyDown}
              placeholder="Type to search…" aria-label="Search options" autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="go"/>
          </div>}
          <div role="listbox" className="cselect-list" aria-label={(rest["aria-label"] as string | undefined) ?? undefined}>
            {options.map((option, index) => visibleSet.has(index) && <div key={option.value + ":" + index} role="option" tabIndex={-1} aria-selected={index === selectedIndex} aria-disabled={option.disabled || undefined}
              ref={element => { itemRefs.current[index] = element; }} className="cselect-option" onClick={() => choose(option)}>
              <span className="cselect-option-text">{option.text || " "}</span>
              {index === selectedIndex && <Check size={16} className="cselect-check" aria-hidden="true"/>}
            </div>)}
            {searchable && !visible.length && <p className="cselect-empty">No matches for “{query.trim()}”</p>}
          </div>
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  </div>;
});
Select.displayName = "Select";
export { Select };
