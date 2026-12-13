import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { wm, type Geo, type PaneHandle, type PaneKind } from "./windows";

export interface PaneProps {
  /** Stable identity: the same key keeps the same OS window across re-renders. */
  paneKey: string;
  title: string;
  kind: PaneKind;
  /** Content size and screen position. Null until the layout has a slot. */
  geo: Geo | null;
  /** Grow or shrink the window to fit its content's height. */
  autoHeight?: (h: number) => void;
  onHandle?: (h: PaneHandle | null) => void;
  onClose?: () => void;
  /** The user let go of the window after dragging or resizing it. */
  onSettle?: (h: PaneHandle) => void;
  onMove?: (h: PaneHandle) => void;
  onFocus?: () => void;
  /** The window always returns to `geo` after the user lets go. */
  snap?: boolean;
  tone?: "accent" | "plain";
  children?: ReactNode;
}

/** Renders its children into a real OS window, or inline when pop-ups are blocked. */
export function Pane({ paneKey, title, kind, geo, autoHeight, onHandle, onClose, onSettle, onMove, onFocus, snap, tone, children }: PaneProps) {
  const [handle, setHandle] = useState<PaneHandle | null>(null);
  const blocked = useSyncExternalStore(wm.subscribe, wm.isBlocked);
  const ready = geo !== null;
  const first = useRef(geo);
  first.current = geo;
  const fit = useRef(autoHeight);
  fit.current = autoHeight;
  const closed = useRef(onClose);
  closed.current = onClose;
  const events = useRef({ onSettle, onMove, onFocus });
  events.current = { onSettle, onMove, onFocus };

  useEffect(() => {
    if (!ready) return;
    const g = first.current!;
    const h = wm.acquire(paneKey, { title, kind, w: g.w, h: g.h });
    setHandle(h);
    onHandle?.(h);
    if (!h) return;
    const off = h.on((e) => {
      if (e === "closed") closed.current?.();
      else if (e === "settle") events.current.onSettle?.(h);
      else if (e === "move") events.current.onMove?.(h);
      else if (e === "focus") events.current.onFocus?.();
    });
    return () => {
      off();
      onHandle?.(null);
      wm.release(paneKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paneKey, kind, ready, blocked]);

  useEffect(() => {
    if (handle && !handle.closed) handle.win.document.title = title;
  }, [handle, title]);

  useEffect(() => {
    if (handle) handle.rest = snap && geo ? geo : undefined;
    if (!handle || !geo || handle.dragging) return;
    handle.set(geo);
  }, [handle, snap, geo?.x, geo?.y, geo?.w, geo?.h]);

  useLayoutEffect(() => {
    if (!handle || !fit.current) return;
    const inner = handle.body.querySelector<HTMLElement>(".pane-fit");
    const bar = handle.body.querySelector<HTMLElement>(".pane-head");
    if (!inner) return;
    const Observer = (handle.win as Window & typeof globalThis).ResizeObserver;
    const ro = new Observer(() => fit.current?.(Math.ceil(inner.getBoundingClientRect().height + (bar?.offsetHeight ?? 0) + 23)));
    ro.observe(inner);
    return () => ro.disconnect();
  }, [handle]);

  const content = (
    <div className={`pane pane-${kind} tone-${tone ?? "plain"}`}>
      <header className="pane-head">
        <span className="pane-title">{title}</span>
        {onClose && (
          <button type="button" className="pane-close" aria-label={`Close ${title}`} onClick={() => (handle ? handle.win.close() : onClose())}>
            ×
          </button>
        )}
      </header>
      <div className="pane-body">
        <div className="pane-fit">{children}</div>
      </div>
    </div>
  );

  if (handle && !handle.closed) return createPortal(content, handle.body);
  if (blocked) return <div className="inline-pane">{content}</div>;
  return null;
}
