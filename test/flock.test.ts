import { createParser } from "@openuidev/lang-core";
import { describe, expect, it } from "vitest";
import { clean } from "../src/api";
import { flow } from "../src/flock/layout";
import { EXAMPLES, buildUserMessage } from "../src/openui/prompt";
import spec from "../src/openui/spec.json";
import { snap, withUnit } from "../src/openui/store";
import { overlap } from "../src/flock/windows";

describe("layout", () => {
  it("wraps blocks into rows that never overlap", () => {
    const blocks = [440, 440, 440, 368, 300, 300].map((w, i) => ({ key: String(i), w, h: 100 + i * 10 }));
    const placed = flow(blocks, { x: 24, y: 200, w: 1232, h: 800 });
    const rects = blocks.map((b) => ({ ...placed.get(b.key)!, w: b.w, h: b.h }));
    for (const a of rects) for (const b of rects) if (a !== b) expect(overlap(a, b)).toBe(0);
    for (const r of rects) expect(r.x + r.w).toBeLessThanOrEqual(24 + 1232);
  });
});

describe("values", () => {
  it("snaps to the step and stays in range", () => {
    expect(snap(133, 40, 400, 10)).toBe(130);
    expect(snap(999, 40, 400, 10)).toBe(400);
    expect(snap(6.4, 3, 10, 0.25)).toBe(6.5);
  });
  it("puts currency before and words after", () => {
    expect(withUnit(1309, "$")).toBe("$1,309");
    expect(withUnit(12, "people")).toBe("12 people");
  });
});

describe("prompt", () => {
  it("examples parse against the component spec without errors", () => {
    for (const example of EXAMPLES) {
      const program = example.split("\n").slice(1).join("\n");
      const result = createParser(spec.schema as never).parse(program);
      expect(result.root?.typeName).toBe("Flock");
      expect(result.meta.errors).toEqual([]);
      expect(result.meta.unresolved).toEqual([]);
    }
  });
  it("sends the program, moved values and closed windows when changing", () => {
    const msg = buildUserMessage({ intent: "add flights", program: "root = Flock()", state: { $days: 9 }, closed: ["Tip"] });
    expect(msg).toContain("Current program:");
    expect(msg).toContain("$days = 9");
    expect(msg).toContain("- Tip");
    expect(buildUserMessage({ intent: "hi" })).toBe("User: hi");
  });
  it("rewrites ceiling and floor with the argument kept whole", () => {
    expect(clean("a = @Ceil($x ? 2.005 : 1)")).toBe("a = (0 - @Round(0 - ($x ? 2.005 : 1) - 0.5))");
    expect(clean("a = @Floor(@Ceil($x) / 2)")).toBe("a = @Round(((0 - @Round(0 - ($x) - 0.5)) / 2) - 0.5)");
    expect(clean("a = @Ceil($x / (2")).toBe("a = @Ceil($x / (2");
    expect(clean("a = @Floor($s == '2) Large' ? 2.5 : 1)")).toBe("a = @Round(($s == '2) Large' ? 2.5 : 1) - 0.5)");
  });
  it("strips code fences", () => expect(clean("```\nroot = Flock()\n```")).toBe("root = Flock()"));
});
