import { describe, expect, it } from "vitest";

import { compileMotion, patterns } from "@/lab/experiments/poi-performer/patterns";
import { sides, stage } from "@/lab/experiments/poi-performer/staging";

const TETHER = 0.6;

describe("performer staging", () => {
  it.each(patterns([]))("$id keeps the tether's length and phase", ({ graph }) => {
    const { sample, duration } = compileMotion(graph);
    for (let t = 0; t < duration; t += 1 / 32) {
      const targets = sample(t);
      const { arms } = stage(targets);
      for (const side of sides) {
        const from = targets[side]!;
        const { hand, head } = arms[side]!;
        const dx = head.x - hand.x;
        const dy = head.y - hand.y;
        expect(Math.hypot(dx, dy, head.z - hand.z)).toBeCloseTo(TETHER, 10);
        // Same direction in the authored plane, never flipped or collapsed.
        const planar = Math.hypot(dx, dy);
        expect(planar).toBeGreaterThan(0.3);
        expect(dx / planar).toBeCloseTo((from.head.x - from.hand.x) / TETHER, 10);
        expect(dy / planar).toBeCloseTo((from.head.y - from.hand.y) / TETHER, 10);
      }
    }
  });

  it("turns into an open cosmo, and stays square when both arms wrap the same way", () => {
    const yaw = (id: string, t: number) =>
      stage(compileMotion(patterns([]).find((p) => p.id === id)!.graph).sample(t)).yaw;
    expect(yaw("low-open", 0)).toBeGreaterThan(0.5);
    expect(yaw("low-open", 2)).toBeLessThan(-0.5);
    expect(yaw("low-closed", 0)).toBeCloseTo(0);
    expect(yaw("low-closed", 2)).toBeCloseTo(0);
  });

  it.each([
    ["low-half-closed-left", "left"],
    ["low-half-closed-right", "right"],
    ["low-linked-left", "left"],
    ["low-linked-right", "right"],
    ["low-closed", "right"]
  ] as const)("puts the first arm of %s underneath, in front and behind", (id, under) => {
    const { sample, meetings } = compileMotion(patterns([]).find((p) => p.id === id)!.graph);
    const over = under === "left" ? "right" : "left";
    expect(meetings).toHaveLength(2);
    for (const { start, end, route } of meetings) {
      const { arms } = stage(sample((start + end) / 2));
      expect(arms[under]!.stack).toBeCloseTo(-1);
      expect(arms[over]!.stack).toBeCloseTo(1);
      // Mel's first hand is lower in front and higher behind his back.
      expect(route * (arms[over]!.hand.y - arms[under]!.hand.y)).toBeGreaterThan(0.2);
    }
  });

  it("does not stack arms that never share a side", () => {
    const { sample, meetings } = compileMotion(
      patterns([]).find((p) => p.id === "low-open")!.graph
    );
    expect(meetings).toEqual([]);
    for (const t of [0, 1, 2, 3]) expect(stage(sample(t)).arms.left!.stack).toBeCloseTo(0);
  });
});
