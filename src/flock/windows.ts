/** Opens, tracks and moves the real OS windows that make up an answer. */

export interface Geo {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type PaneKind = "card" | "rail" | "thumb" | "bar" | "shelf" | "option" | "stretch" | "source";

export interface OpenOptions {
  title: string;
  kind: PaneKind;
  w: number;
  h: number;
  /** Where the window first appears; it then glides to its slot. */
  from?: { x: number; y: number };
}

type Listener = (event: "move" | "settle" | "closed" | "focus") => void;

const QUIET_MS = 260;
const SETTLE_MS = 220;
const RELEASE_MS = 500;
/** Some desktops draw a title bar the browser does not report in its outer size. */
export const FRAME_SLACK = 30;

export class PaneHandle {
  readonly body: HTMLElement;
  geo: Geo;
  /** Set once the user has dragged or resized this window themselves. */
  userMoved = false;
  closed = false;
  /** Where a window that snaps back belongs. */
  rest?: Geo;
  private listeners = new Set<Listener>();
  private quietUntil = 0;
  private lastUserChange = 0;
  private settled = true;
  private returns = 0;
  private animation = 0;
  refs = 0;
  releaseTimer = 0;

  constructor(
    readonly key: string,
    readonly win: Window,
    readonly kind: PaneKind,
    /** Size the OS adds around the content (title and address bars in a browser popup). */
    readonly chrome: { w: number; h: number },
    private readonly frame: string,
  ) {
    this.body = win.document.getElementById("pane")!;
    this.geo = this.read();
    // The window manager may still be placing the new window.
    this.quietUntil = performance.now() + 700;
    win.addEventListener("focus", () => this.emit("focus"));
  }

  private read(): Geo {
    const w = this.win;
    return { x: w.screenX, y: w.screenY, w: w.outerWidth - this.chrome.w, h: w.outerHeight - this.chrome.h };
  }

  on(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(event: Parameters<Listener>[0]) {
    for (const l of [...this.listeners]) l(event);
  }

  get dragging(): boolean {
    return !this.settled;
  }

  /** Called on every tick: notices what the user did to the window. */
  poll(now: number) {
    if (this.closed) return;
    if (this.win.closed) {
      this.closed = true;
      this.emit("closed");
      return;
    }
    const next = this.read();
    const g = this.geo;
    const changed = next.x !== g.x || next.y !== g.y || next.w !== g.w || next.h !== g.h;
    if (changed) {
      this.geo = next;
      if (now >= this.quietUntil) {
        this.userMoved = true;
        this.settled = false;
        this.lastUserChange = now;
        this.returns = 0;
        this.emit("move");
      }
    } else if (!this.settled && now - this.lastUserChange > SETTLE_MS) {
      this.settled = true;
      this.emit("settle");
    } else if (this.settled && this.rest && now >= this.quietUntil && now - this.lastUserChange > 500) {
      // A drag that paused before release can end after the settle; put the window back where it belongs.
      const r = this.rest;
      // A browser may refuse the exact spot, so give up after a few tries.
      if ((Math.abs(r.x - g.x) > 2 || Math.abs(r.y - g.y) > 2) && this.returns++ < 3) this.set({ x: r.x, y: r.y });
    }
  }

  private apply(target: Partial<Geo>) {
    const w = this.win;
    if (w.closed) return;
    this.quietUntil = performance.now() + QUIET_MS;
    const g = { ...this.geo, ...target };
    if (native) {
      const b: Record<string, number> = {};
      if (target.x !== undefined || target.y !== undefined) (b.x = g.x), (b.y = g.y);
      if (target.w !== undefined || target.h !== undefined) (b.width = g.w), (b.height = g.h);
      native.setBounds(this.frame, b);
      return;
    }
    try {
      if (target.w !== undefined || target.h !== undefined) w.resizeTo(Math.round(g.w + this.chrome.w), Math.round(g.h + this.chrome.h));
      if (target.x !== undefined || target.y !== undefined) w.moveTo(Math.round(g.x), Math.round(g.y));
    } catch {
      /* the window is going away */
    }
  }

  /** Moves or resizes the window, gliding there unless `instant`. */
  set(target: Partial<Geo>, instant = false) {
    cancelAnimationFrame(this.animation);
    const start = { ...this.geo };
    const end = { ...start, ...target };
    const distance = Math.abs(end.x - start.x) + Math.abs(end.y - start.y) + Math.abs(end.w - start.w) + Math.abs(end.h - start.h);
    if (distance < 1) return;
    if (instant || distance < 6) {
      this.apply(end);
      this.geo = end;
      return;
    }
    const t0 = performance.now();
    const duration = Math.min(420, 160 + distance * 0.35);
    const step = () => {
      const t = Math.min(1, (performance.now() - t0) / duration);
      const e = 1 - Math.pow(1 - t, 3);
      const now: Geo = {
        x: start.x + (end.x - start.x) * e,
        y: start.y + (end.y - start.y) * e,
        w: start.w + (end.w - start.w) * e,
        h: start.h + (end.h - start.h) * e,
      };
      const partial: Partial<Geo> = {};
      if (end.x !== start.x || end.y !== start.y) (partial.x = now.x), (partial.y = now.y);
      if (end.w !== start.w || end.h !== start.h) (partial.w = now.w), (partial.h = now.h);
      this.apply(partial);
      this.geo = { ...this.geo, ...partial };
      if (t < 1) this.animation = requestAnimationFrame(step);
    };
    this.animation = requestAnimationFrame(step);
  }

  raise() {
    try {
      this.win.focus();
    } catch {
      /* ignore */
    }
  }

  close() {
    cancelAnimationFrame(this.animation);
    this.closed = true;
    try {
      this.win.close();
    } catch {
      /* ignore */
    }
  }
}

export const isElectron = typeof navigator !== "undefined" && /Electron/i.test(navigator.userAgent);

const native = typeof window !== "undefined" ? (window as Window & { flockNative?: { setBounds(frame: string, b: Record<string, number>): void } }).flockNative : undefined;

class WindowManager {
  private handles = new Map<string, PaneHandle>();
  private timer = 0;
  private listeners = new Set<() => void>();
  /** True once the browser has refused to open a window. */
  blocked = false;
  css = "";
  /** Height of the title and address bars a browser adds to every pop-up. */
  chromeH = isElectron ? 0 : 62 + FRAME_SLACK;

  subscribe = (l: () => void) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };
  private notify() {
    for (const l of this.listeners) l();
  }
  isBlocked = () => this.blocked;

  get(key: string) {
    return this.handles.get(key);
  }

  all() {
    return [...this.handles.values()].filter((h) => !h.closed);
  }

  /** Returns the window for `key`, opening it if needed. Null when the browser blocks pop-ups. */
  acquire(key: string, o: OpenOptions): PaneHandle | null {
    let handle = this.handles.get(key);
    if (handle && !handle.closed) {
      clearTimeout(handle.releaseTimer);
      handle.refs++;
      return handle;
    }
    if (this.blocked) return null;
    const from = o.from ?? { x: window.screenX + window.outerWidth / 2 - o.w / 2, y: window.screenY + window.outerHeight + 12 };
    const features = `popup,width=${Math.round(o.w)},height=${Math.round(o.h)},left=${Math.round(from.x)},top=${Math.round(from.y)}`;
    const frame = `flock-${o.kind}-${Math.random().toString(36).slice(2)}`;
    let win: Window | null = null;
    try {
      win = window.open("about:blank", frame, features);
    } catch {
      win = null;
    }
    if (!win) {
      // A click lets one window through; an answer split between it and the page is worse than none.
      this.blocked = true;
      this.closeAll();
      this.notify();
      return null;
    }
    const doc = win.document;
    doc.title = o.title;
    const style = doc.createElement("style");
    style.textContent = this.css;
    doc.head.appendChild(style);
    doc.documentElement.dataset.host = isElectron ? "electron" : "browser";
    doc.body.innerHTML = '<div id="pane"></div>';
    const chrome = isElectron ? { w: 0, h: 0 } : { w: Math.max(0, win.outerWidth - win.innerWidth), h: Math.max(0, win.outerHeight - win.innerHeight) };
    if (chrome.h) this.chromeH = chrome.h + FRAME_SLACK;
    handle = new PaneHandle(key, win, o.kind, chrome, frame);
    if (native) handle.set({ w: o.w, h: o.h }, true);
    handle.refs = 1;
    this.handles.set(key, handle);
    if (!this.timer) this.timer = window.setInterval(() => this.tick(), 33);
    return handle;
  }

  /** Closes the window soon, unless something acquires it again first (a re-render or a refinement). */
  release(key: string) {
    const handle = this.handles.get(key);
    if (!handle) return;
    handle.refs--;
    if (handle.refs > 0) return;
    clearTimeout(handle.releaseTimer);
    handle.releaseTimer = window.setTimeout(() => {
      if (handle.refs > 0) return;
      handle.close();
      this.handles.delete(key);
    }, RELEASE_MS);
  }

  /** Lets the next answer try to open windows again. */
  retry() {
    if (!this.blocked) return;
    this.blocked = false;
    this.notify();
  }

  closeAll() {
    for (const h of this.handles.values()) h.close();
    this.handles.clear();
  }

  private tick() {
    const now = performance.now();
    for (const h of this.handles.values()) h.poll(now);
  }
}

export const wm = new WindowManager();

if (typeof window !== "undefined") window.addEventListener("beforeunload", () => wm.closeAll());

/** The part of the screen windows may be placed on. */
export function workArea(): Geo {
  const s = window.screen as Screen & { availLeft?: number; availTop?: number };
  return { x: s.availLeft ?? 0, y: s.availTop ?? 0, w: s.availWidth, h: s.availHeight };
}

export const overlap = (a: Geo, b: Geo) =>
  Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
