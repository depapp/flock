import { useEffect, useRef, useState } from "react";
import { FRAME_SLACK, isElectron, wm, workArea } from "./windows";

export interface Point {
  x: number;
  y: number;
}

interface Block {
  key: string;
  order: number;
  w: number;
  h: number;
  /** Where the user left it; pinned blocks are skipped by the flow. */
  pinned?: Point;
  origin?: Point;
  notify: (p: Point) => void;
}

const GAP = 14;
const MARGIN = 24;

/** Packs blocks of windows into centred rows below the nest window. */
export function flow(blocks: { key: string; w: number; h: number }[], area: { x: number; y: number; w: number; h: number }, chrome = 0): Map<string, Point> {
  const rows: { items: typeof blocks; w: number; h: number }[] = [];
  for (const b of blocks) {
    const row = rows[rows.length - 1];
    if (row && row.w + GAP + b.w <= area.w) {
      row.items.push(b);
      row.w += GAP + b.w;
      row.h = Math.max(row.h, b.h);
    } else rows.push({ items: [b], w: b.w, h: b.h });
  }
  const out = new Map<string, Point>();
  // Too many rows for the screen: let them overlap like a fanned deck instead of falling off the bottom.
  const total = rows.reduce((sum, r) => sum + r.h + chrome + GAP, -GAP);
  const last = (rows[rows.length - 1]?.h ?? 0) + chrome;
  const squeeze = total > area.h && total > last ? Math.max(0.15, (area.h - last) / (total - last)) : 1;
  let y = area.y;
  for (const row of rows) {
    let x = area.x + Math.max(0, (area.w - row.w) / 2);
    for (const b of row.items) {
      out.set(b.key, { x: Math.round(x), y: Math.round(y) });
      x += b.w + GAP;
    }
    y += (row.h + chrome + GAP) * squeeze;
  }
  return out;
}

class Layout {
  private blocks = new Map<string, Block>();
  private counter = 0;
  private timer = 0;

  upsert(key: string, w: number, h: number, notify: (p: Point) => void) {
    const existing = this.blocks.get(key);
    if (existing) {
      const changed = existing.w !== w || existing.h !== h;
      existing.w = w;
      existing.h = h;
      existing.notify = notify;
      if (existing.origin) notify(existing.pinned ?? existing.origin);
      if (changed) this.schedule();
      return;
    }
    this.blocks.set(key, { key, order: this.counter++, w, h, notify });
    this.schedule();
  }

  private refs = new Map<string, number>();

  retain(key: string) {
    this.refs.set(key, (this.refs.get(key) ?? 0) + 1);
  }

  /** A remount (refinement) retains again straight away, so wait before giving the slot up. */
  release(key: string) {
    this.refs.set(key, (this.refs.get(key) ?? 1) - 1);
    window.setTimeout(() => {
      if ((this.refs.get(key) ?? 0) > 0) return;
      this.refs.delete(key);
      if (this.blocks.delete(key)) this.schedule();
    }, 500);
  }

  pin(key: string, p: Point) {
    const b = this.blocks.get(key);
    if (!b) return;
    b.pinned = p;
    b.origin = p;
    b.notify(p);
    this.schedule();
  }

  /** Forgets where the user dragged things and lines everything up again. */
  gather() {
    for (const b of this.blocks.values()) b.pinned = undefined;
    this.reflow();
  }

  private schedule() {
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.reflow(), 70);
  }

  private reflow() {
    const area = workArea();
    // The app's nest is a small strip; a browser page can fill the screen, so the flock lands over it.
    const nest = document.querySelector(".nest")?.getBoundingClientRect().bottom ?? 0;
    const top = isElectron ? window.screenY + window.outerHeight + GAP + 8 : window.screenY + window.outerHeight - window.innerHeight + FRAME_SLACK + nest + GAP;
    const y = Math.max(area.y + MARGIN, top);
    const free = { x: area.x + MARGIN, y, w: area.w - MARGIN * 2, h: area.y + area.h - MARGIN - y };
    const flowing = [...this.blocks.values()].filter((b) => !b.pinned).sort((a, b) => a.order - b.order);
    const placed = flow(flowing, free, wm.chromeH);
    for (const b of flowing) {
      const p = placed.get(b.key)!;
      if (b.origin && b.origin.x === p.x && b.origin.y === p.y) continue;
      b.origin = p;
      b.notify(p);
    }
  }
}

export const layout = new Layout();

/** Reserves a w×h area of the screen for a component's windows and returns its top-left corner. */
export function useBlock(key: string, w: number, h: number): Point | null {
  const [origin, setOrigin] = useState<Point | null>(null);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    layout.upsert(key, w, h, (p) => live.current && setOrigin((o) => (o && o.x === p.x && o.y === p.y ? o : p)));
  }, [key, w, h]);
  useEffect(() => {
    layout.retain(key);
    return () => {
      live.current = false;
      layout.release(key);
    };
  }, [key]);
  return origin;
}
