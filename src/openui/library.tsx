import { createLibrary, defineComponent, reactive, useIsStreaming, useStateField } from "@openuidev/react-lang";
import { useEffect, useRef, useState } from "react";
import { z } from "zod/v4";
import { layout, useBlock } from "../flock/layout";
import { Pane } from "../flock/Pane";
import { overlap, wm, type Geo, type PaneHandle } from "../flock/windows";
import { clamp, formatNumber, snap, useFlock, withUnit } from "./store";

const scalar = z.union([z.number(), z.string()]);

const Text = defineComponent({
  name: "Text",
  description: "One or two plain sentences inside a Card.",
  props: z.object({ text: z.string() }),
  component: ({ props }) => (typeof props.text === "string" && props.text.trim() ? <p className="text">{props.text}</p> : null),
});

const Stat = defineComponent({
  name: "Stat",
  description: "One big number inside a Card. `value` may be an expression over $variables, so it updates live.",
  props: z.object({ label: z.string(), value: scalar, unit: z.string().optional().describe('"$" or "€" go before the number, anything else after') }),
  component: ({ props }) => (
    <div className="stat">
      <span className="stat-value">{withUnit(props.value, props.unit)}</span>
      <span className="stat-label">{props.label}</span>
    </div>
  ),
});

const Line = defineComponent({
  name: "Line",
  description: "A label and value row inside a Card. `value` may be an expression.",
  props: z.object({ label: z.string(), value: scalar }),
  component: ({ props }) => (
    <div className="line">
      <span>{props.label}</span>
      <b>{formatNumber(props.value)}</b>
    </div>
  ),
});

const CARD_W = 300;

const Card = defineComponent({
  name: "Card",
  description:
    "A window of facts: Text, Stat and Line items. The user can close it, or drop it on another Card to merge the two. Give every Card a unique title.",
  props: z.object({ title: z.string(), items: z.array(z.union([Text.ref, Stat.ref, Line.ref])) }),
  component: ({ props, renderNode }) => {
    const key = `card:${props.title}`;
    const host = useFlock();
    const [height, setHeight] = useState(132);
    const origin = useBlock(key, CARD_W, height);
    const dragFrom = useRef<Geo | null>(null);
    if (host.dismissed.has(key)) return null;
    return (
      <Pane
        paneKey={key}
        title={props.title}
        kind="card"
        geo={origin && { ...origin, w: CARD_W, h: height }}
        autoHeight={(h) => setHeight(clamp(h, 90, 520))}
        onClose={() => host.dismiss(key, props.title)}
        onMove={() => {
          if (!dragFrom.current && origin) dragFrom.current = { ...origin, w: CARD_W, h: height };
        }}
        onSettle={(h) => {
          const from = dragFrom.current;
          dragFrom.current = null;
          layout.pin(key, { x: h.geo.x, y: h.geo.y });
          if (performance.now() < host.settledAt) return;
          const need = (o: PaneHandle) => 0.3 * Math.min(h.geo.w * h.geo.h, o.geo.w * o.geo.h);
          // Cards a crowded layout already stacked do not merge; the drag has to bring them together.
          const other = wm
            .all()
            .filter((o) => o.kind === "card" && o !== h)
            .map((o) => ({ o, area: overlap(h.geo, o.geo) }))
            .filter(({ o, area }) => area > need(o) && !(from && overlap(from, o.geo) > need(o)))
            .sort((a, b) => b.area - a.area)[0];
          if (other) host.combine(props.title, other.o.key.slice("card:".length));
        }}
      >
        {renderNode(props.items)}
      </Pane>
    );
  },
});

const RAIL_W = 440;
const RAIL_H = 62;
const THUMB_W = 92;
const THUMB_H = 48;
const THUMB_DROP = 38;
const PAD = 10;

const Slide = defineComponent({
  name: "Slide",
  description:
    "A number the user sets by dragging a small window along a rail window. Bind `value` to a $variable whose default is the suggested number. Use for the 1 to 4 inputs that matter most.",
  props: z.object({
    label: z.string(),
    value: reactive(z.number()),
    min: z.number(),
    max: z.number(),
    step: z.number().optional(),
    unit: z.string().optional(),
  }),
  component: ({ props }) => {
    const key = `slide:${props.label}`;
    const field = useStateField(key, props.value);
    // Under a browser pop-up's own bars the thumb would hide the rail, so it hangs below instead.
    const drop = wm.chromeH ? RAIL_H + wm.chromeH : THUMB_DROP;
    const origin = useBlock(key, RAIL_W, drop + THUMB_H);
    const thumb = useRef<PaneHandle | null>(null);
    const [thumbW, setThumbW] = useState(THUMB_W);
    const grab = useRef<{ x: number; value: number } | null>(null);
    const { min, max } = props;
    const value = clamp(typeof field.value === "number" ? field.value : min, min, max);
    const frac = max > min ? (value - min) / (max - min) : 0;
    const travel = RAIL_W - PAD * 2 - thumbW;
    const thumbGeo = origin && { x: Math.round(origin.x + PAD + frac * travel), y: origin.y + drop, w: thumbW, h: THUMB_H };
    return (
      <>
        <Pane
          paneKey={`${key}:rail`}
          title={props.label}
          kind="rail"
          geo={origin && { ...origin, w: RAIL_W, h: RAIL_H }}
          onSettle={(h) => layout.pin(key, { x: h.geo.x, y: h.geo.y })}
          onFocus={() => thumb.current?.raise()}
        >
          <div className="rail-value">{withUnit(value, props.unit)}</div>
          <div className="rail-track">
            <div className="rail-fill" style={{ width: `${PAD + frac * travel + thumbW / 2}px` }} />
          </div>
          <div className="rail-ends">
            <span>{formatNumber(min)}</span>
            <span>{formatNumber(max)}</span>
          </div>
        </Pane>
        <Pane
          paneKey={`${key}:thumb`}
          title={`${props.label}: ${withUnit(value, props.unit)}`}
          kind="thumb"
          snap
          tone="accent"
          geo={thumbGeo}
          onHandle={(h) => {
            thumb.current = h;
            // A browser pop-up cannot be as narrow as we ask.
            if (h && h.geo.w > thumbW + 4) setThumbW(h.geo.w);
          }}
          onMove={(h) => {
            if (!origin) return;
            const f = clamp((h.geo.x - origin.x - PAD) / travel, 0, 1);
            const next = snap(min + f * (max - min), min, max, props.step);
            if (next !== field.value) field.setValue(next);
          }}
          onSettle={(h) => thumbGeo && h.set(thumbGeo)}
        >
          {/* The app drags the window itself; a browser pop-up needs its face to be the handle. */}
          <div
            className="thumb-face"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              grab.current = { x: e.screenX, value };
            }}
            onPointerMove={(e) => {
              if (!grab.current || travel <= 0) return;
              const next = snap(grab.current.value + ((e.screenX - grab.current.x) / travel) * (max - min), min, max, props.step);
              if (next !== field.value) field.setValue(next);
            }}
            onPointerUp={() => (grab.current = null)}
            onPointerCancel={() => (grab.current = null)}
          >
            <span className="thumb-grip">⇆</span>
            <span className="thumb-value">{formatNumber(value)}</span>
          </div>
        </Pane>
      </>
    );
  },
});

const STRETCH_MIN = 210;
const STRETCH_MAX = 560;
const STRETCH_H = 112;

const Stretch = defineComponent({
  name: "Stretch",
  description:
    "A number the user sets by resizing a window: wider is more. Bind `value` to a $variable. Use at most one per answer, for a quantity that feels like a size (people, hours, portions, area).",
  props: z.object({ label: z.string(), value: reactive(z.number()), min: z.number(), max: z.number(), unit: z.string().optional() }),
  component: ({ props }) => {
    const key = `stretch:${props.label}`;
    const field = useStateField(key, props.value);
    const { min, max } = props;
    const value = clamp(typeof field.value === "number" ? field.value : min, min, max);
    const frac = max > min ? (value - min) / (max - min) : 0;
    const width = Math.round(STRETCH_MIN + frac * (STRETCH_MAX - STRETCH_MIN));
    const origin = useBlock(key, STRETCH_MAX, STRETCH_H);
    const geo = origin && { ...origin, w: width, h: STRETCH_H };
    return (
      <Pane
        paneKey={key}
        title={props.label}
        kind="stretch"
        geo={geo}
        onMove={(h) => {
          const f = clamp((h.geo.w - STRETCH_MIN) / (STRETCH_MAX - STRETCH_MIN), 0, 1);
          const next = snap(min + f * (max - min), min, max, 1);
          if (next !== field.value) field.setValue(next);
        }}
        onSettle={(h) => {
          // A resize alone keeps the slot; only a real move pins the window.
          if (origin && (Math.abs(h.geo.x - origin.x) > 2 || Math.abs(h.geo.y - origin.y) > 2)) layout.pin(key, { x: h.geo.x, y: h.geo.y });
          h.set({ w: width, h: STRETCH_H });
        }}
      >
        <div className="stretch-value">{withUnit(value, props.unit)}</div>
        <div className="stretch-hint">↔ resize this window</div>
      </Pane>
    );
  },
});

const Bar = defineComponent({
  name: "Bar",
  description: "One bar of a Bars chart. `value` is usually an expression over $variables.",
  props: z.object({ label: z.string(), value: z.number() }),
  component: () => null,
});

const BAR_W = 116;
const BAR_GAP = 10;
const BAR_MIN = 58;
const BAR_MAX = 280;
const SHELF_H = 40;

const Bars = defineComponent({
  name: "Bars",
  description: "A bar chart made of windows: each Bar is its own window whose height is its value, standing on a shelf window. 2 to 6 bars.",
  props: z.object({ title: z.string(), bars: z.array(Bar.ref), unit: z.string().optional() }),
  component: ({ props }) => {
    const key = `bars:${props.title}`;
    const bars = (props.bars as unknown as { props?: { label?: string; value?: number } }[])
      .map((b) => ({ label: String(b?.props?.label ?? ""), value: Number(b?.props?.value) }))
      .filter((b) => b.label);
    const width = Math.max(1, bars.length) * (BAR_W + BAR_GAP) - BAR_GAP;
    const shelfY = BAR_MAX + BAR_GAP + wm.chromeH;
    const origin = useBlock(key, width, shelfY + SHELF_H);
    // Heights rank by value: zero and below get the shortest bar.
    const top = Math.max(1, ...bars.map((b) => (Number.isFinite(b.value) ? b.value : 0)));
    return (
      <>
        <Pane
          paneKey={`${key}:shelf`}
          title={props.title}
          kind="shelf"
          geo={origin && { x: origin.x, y: origin.y + shelfY, w: width, h: SHELF_H }}
          onSettle={(h) => layout.pin(key, { x: h.geo.x, y: h.geo.y - shelfY })}
        />
        {bars.map((b, i) => {
          const h = Math.round(BAR_MIN + (BAR_MAX - BAR_MIN) * clamp((b.value || 0) / top, 0, 1));
          const geo = origin && { x: origin.x + i * (BAR_W + BAR_GAP), y: origin.y + BAR_MAX - h, w: BAR_W, h };
          return (
            <Pane key={b.label} paneKey={`${key}:${b.label}`} title={b.label} kind="bar" snap tone={i % 2 ? "plain" : "accent"} geo={geo} onSettle={(hd) => geo && hd.set(geo)}>
              <span className="bar-value">{withUnit(b.value, props.unit)}</span>
            </Pane>
          );
        })}
      </>
    );
  },
});

const Option = defineComponent({
  name: "Option",
  description: "One choice of a Pick. `value` is a short id; `detail` is one line that helps choose.",
  props: z.object({ value: scalar, label: z.string(), detail: z.string().optional() }),
  component: () => null,
});

const OPTION_W = 200;
const OPTION_H = 104;

const Pick = defineComponent({
  name: "Pick",
  description:
    "A choice between 2 to 4 options, each its own window. The window the user clicks or brings to the front is the choice. Bind `value` to a $variable holding the chosen Option value.",
  props: z.object({ label: z.string(), value: reactive(scalar), options: z.array(Option.ref) }),
  component: ({ props }) => {
    const key = `pick:${props.label}`;
    const field = useStateField(key, props.value);
    const host = useFlock();
    const streaming = useIsStreaming();
    const options = (props.options as unknown as { props?: { value?: string | number; label?: string; detail?: string } }[])
      .map((o) => ({ value: o?.props?.value ?? "", label: String(o?.props?.label ?? ""), detail: o?.props?.detail }))
      .filter((o) => o.value !== "" && o.label);
    const width = Math.max(1, options.length) * (OPTION_W + BAR_GAP) - BAR_GAP;
    const origin = useBlock(key, width, OPTION_H);
    const armed = useRef(false);
    useEffect(() => {
      armed.current = false;
      if (streaming) return;
      const t = window.setTimeout(() => (armed.current = true), 1200);
      return () => clearTimeout(t);
    }, [streaming, options.length, host.settledAt]);
    return (
      <>
        {options.map((o, i) => {
          const geo = origin && { x: origin.x + i * (OPTION_W + BAR_GAP), y: origin.y, w: OPTION_W, h: OPTION_H };
          const chosen = String(field.value) === String(o.value);
          return (
            <Pane
              key={String(o.value)}
              paneKey={`${key}:${o.value}`}
              title={`${props.label}: ${o.label}`}
              kind="option"
              snap
              tone={chosen ? "accent" : "plain"}
              geo={geo}
              onFocus={() => armed.current && !chosen && field.setValue(o.value)}
              onSettle={(h) => geo && h.set(geo)}
            >
              <button type="button" className="option" onClick={() => field.setValue(o.value)}>
                <span className="option-mark">{chosen ? "●" : "○"}</span>
                <span className="option-label">{o.label}</span>
                {o.detail && <span className="option-detail">{o.detail}</span>}
              </button>
            </Pane>
          );
        })}
      </>
    );
  },
});

const Flock = defineComponent({
  name: "Flock",
  description: "The whole answer: a flock of desktop windows. `title` names it in 2 to 5 words. Every item becomes one or more real OS windows.",
  props: z.object({ title: z.string(), windows: z.array(z.union([Card.ref, Slide.ref, Stretch.ref, Bars.ref, Pick.ref])) }),
  component: ({ props, renderNode }) => <div className="inline-flock">{renderNode(props.windows)}</div>,
});

export const library = createLibrary({
  root: "Flock",
  components: [Flock, Card, Text, Stat, Line, Slide, Stretch, Bars, Bar, Pick, Option],
});
