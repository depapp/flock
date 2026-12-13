import { createContext, useContext } from "react";

export interface FlockHost {
  /** Keys of windows the user closed; they stay closed until the next answer. */
  dismissed: ReadonlySet<string>;
  dismiss: (key: string, title: string) => void;
  /** The user dropped one card window onto another. */
  combine: (a: string, b: string) => void;
  /** Window gestures only count once the answer has finished arriving. */
  settledAt: number;
}

export const FlockContext = createContext<FlockHost>({ dismissed: new Set(), dismiss: () => {}, combine: () => {}, settledAt: 0 });
export const useFlock = () => useContext(FlockContext);

const PREFIX = /^(\$|€|£|¥|Rp|₹)$/;

export function formatNumber(value: unknown): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return value == null ? "" : String(value);
  const abs = Math.abs(value);
  return value.toLocaleString("en-US", { maximumFractionDigits: abs >= 100 ? 0 : abs >= 10 ? 1 : 2 });
}

export function withUnit(value: unknown, unit?: string): string {
  if (!unit) return formatNumber(value);
  if (!PREFIX.test(unit)) return `${formatNumber(value)} ${unit}`;
  const negative = typeof value === "number" && value < 0;
  return `${negative ? "-" : ""}${unit}${unit.length > 1 ? " " : ""}${formatNumber(negative ? -(value as number) : value)}`;
}

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Snaps to the step grid, without float noise. */
export function snap(value: number, min: number, max: number, step = 1): number {
  const s = step > 0 ? step : 1;
  const snapped = min + Math.round((clamp(value, min, max) - min) / s) * s;
  return Number(clamp(snapped, min, max).toFixed(6));
}
