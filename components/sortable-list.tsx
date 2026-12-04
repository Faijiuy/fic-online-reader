"use client";

import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";

type Drag = { key: string; from: number; to: number; startY: number; clientY: number; dy: number; tops: number[]; heights: number[]; gap: number };
export type SortableHandleProps = {
  onPointerDown: (event: ReactPointerEvent<HTMLElement>) => void;
  style: { touchAction: "none"; cursor: string };
  "aria-hidden": true;
};
type Props<T> = {
  items: T[];
  getKey: (item: T) => string;
  /** Called with every key in the new order after a drop. Resolve false when saving failed, to undo the move. */
  onReorder: (keys: string[]) => Promise<boolean>;
  disabled?: boolean;
  className?: string;
  renderItem: (item: T, state: { index: number; dragging: boolean; handleProps: SortableHandleProps }) => ReactNode;
};

const EDGE = 72;

function targetIndex(drag: Drag) {
  const center = drag.tops[drag.from] + drag.heights[drag.from] / 2 + drag.dy;
  let to = drag.from;
  for (let i = drag.from + 1; i < drag.tops.length; i++) if (center > drag.tops[i] + drag.heights[i] / 2) to = i;
  for (let i = drag.from - 1; i >= 0; i--) if (center < drag.tops[i] + drag.heights[i] / 2) to = i;
  return to;
}

/**
 * Vertical list reordered by dragging a handle. Uses pointer events, so it works with mouse, pen and touch,
 * and scrolls the page while an item is held near the top or bottom edge of the screen.
 */
export function SortableList<T>({ items, getKey, onReorder, disabled = false, className, renderItem }: Props<T>) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const [pending, setPending] = useState<string[] | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const nodes = useRef(new Map<string, HTMLElement>());
  const itemsKey = items.map(getKey).join("|");

  // Show the dropped order straight away; fresh data from the server replaces it.
  useEffect(() => { setPending(null); }, [itemsKey]);
  const shown = useMemo(() => {
    if (!pending) return items;
    const byKey = new Map(items.map(item => [getKey(item), item]));
    const ordered = pending.map(key => byKey.get(key)).filter((item): item is T => item !== undefined);
    return ordered.length === items.length ? ordered : items;
  }, [items, pending, getKey]);

  function update(next: Drag | null) { dragRef.current = next; setDrag(next); }

  useEffect(() => {
    if (!drag) return;
    let frame = 0;
    const recompute = () => {
      const current = dragRef.current;
      if (!current) return;
      const dy = current.clientY + window.scrollY - current.startY;
      const moved = { ...current, dy };
      update({ ...moved, to: targetIndex(moved) });
    };
    const onMove = (event: PointerEvent) => {
      if (!dragRef.current) return;
      event.preventDefault();
      dragRef.current = { ...dragRef.current, clientY: event.clientY };
      recompute();
    };
    const finish = (commit: boolean) => {
      const current = dragRef.current;
      update(null);
      if (!commit || !current || current.to === current.from) return;
      const keys = shown.map(getKey);
      const [moved] = keys.splice(current.from, 1);
      keys.splice(current.to, 0, moved);
      setPending(keys);
      void onReorder(keys).then(ok => { if (!ok) setPending(null); });
    };
    const onUp = () => finish(true);
    const onCancel = () => finish(false);
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") finish(false); };
    // Scroll the page while the item is held near the top or bottom of the screen.
    const tick = () => {
      const current = dragRef.current;
      if (current) {
        const y = current.clientY;
        const speed = y < EDGE ? -(EDGE - y) / 4 : y > window.innerHeight - EDGE ? (y - (window.innerHeight - EDGE)) / 4 : 0;
        if (speed) { window.scrollBy({ top: speed, behavior: "instant" as ScrollBehavior }); recompute(); }
      }
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    window.addEventListener("pointermove", onMove, { passive: false });
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    window.addEventListener("keydown", onKey);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      window.removeEventListener("keydown", onKey);
    };
    // Listeners only need to be attached once per drag; they read the latest state from dragRef.
  }, [drag !== null]);

  function start(key: string, index: number, event: ReactPointerEvent<HTMLElement>) {
    if (disabled || shown.length < 2 || (event.pointerType === "mouse" && event.button !== 0)) return;
    event.preventDefault();
    const rects = shown.map(item => nodes.current.get(getKey(item))?.getBoundingClientRect());
    if (rects.some(rect => !rect)) return;
    const tops = rects.map(rect => rect!.top + window.scrollY);
    const heights = rects.map(rect => rect!.height);
    const gap = tops.length > 1 ? Math.max(0, tops[1] - tops[0] - heights[0]) : 0;
    update({ key, from: index, to: index, startY: event.clientY + window.scrollY, clientY: event.clientY, dy: 0, tops, heights, gap });
  }

  function offsetOf(index: number) {
    if (!drag) return 0;
    if (index === drag.from) return drag.dy;
    const shift = drag.heights[drag.from] + drag.gap;
    if (drag.from < drag.to && index > drag.from && index <= drag.to) return -shift;
    if (drag.to < drag.from && index >= drag.to && index < drag.from) return shift;
    return 0;
  }

  return <div className={className} data-sorting={drag ? "true" : undefined}>
    {shown.map((item, index) => {
      const key = getKey(item);
      const dragging = drag?.key === key;
      return <div key={key} ref={node => { if (node) nodes.current.set(key, node); else nodes.current.delete(key); }}
        className={"sortable-item" + (dragging ? " is-dragging" : "")}
        style={{ transform: drag ? `translate3d(0, ${offsetOf(index)}px, 0)` : undefined, transition: drag && !dragging ? "transform .16s ease" : "none" }}>
        {renderItem(item, { index, dragging, handleProps: { onPointerDown: event => start(key, index, event), style: { touchAction: "none", cursor: disabled ? "default" : dragging ? "grabbing" : "grab" }, "aria-hidden": true } })}
      </div>;
    })}
  </div>;
}
