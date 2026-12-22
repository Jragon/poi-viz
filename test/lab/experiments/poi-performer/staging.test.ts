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

  it("stacks forearms only while both wrap on the same side", () => {
    const at = (id: string, t: number) =>
      stage(compileMotion(patterns([]).find((p) => p.id === id)!.graph).sample(t)).arms;
    for (const t of [0, 2]) {
      const { left, right } = at("low-closed", t);
      expect(left!.stack).toBeCloseTo(1);
      expect(right!.stack).toBeCloseTo(-1);
      expect(left!.hand.y - right!.hand.y).toBeGreaterThan(0.2);
      expect(at("low-open", t).left!.stack).toBeCloseTo(0);
    }
  });
});
