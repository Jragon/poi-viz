import { describe, expect, it } from "vitest";

import { compileMotion, beatPresets } from "@/lab/experiments/poi-performer/patterns";
import { choreograph, sides } from "@/lab/experiments/poi-performer/staging";

const TETHER = 0.6;

describe("performer staging", () => {
  it.each(beatPresets())("$id keeps the tether's length and phase", ({ graph }) => {
    const motion = compileMotion(graph);
    const { sample, duration } = motion;
    const pose = choreograph(motion);
    for (let t = 0; t < duration; t += 1 / 32) {
      const targets = sample(t);
      const { arms } = pose(t);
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
      choreograph(compileMotion(beatPresets().find((p) => p.id === id)!.graph))(t).yaw;
    expect(yaw("low-open", 0)).toBeGreaterThan(0.5);
    expect(yaw("low-open", 2)).toBeLessThan(-0.5);
    expect(yaw("low-closed", 0)).toBeCloseTo(0);
    expect(yaw("low-closed", 2)).toBeCloseTo(0);
  });

  it.each([
    ["low-half-closed-left", "left"],
    ["low-half-closed-right", "right"],
    ["low-closed", "right"]
  ] as const)("tucks the first hand of %s under in front and above behind", (id, first) => {
    const motion = compileMotion(beatPresets().find((p) => p.id === id)!.graph);
    const pose = choreograph(motion);
    const later = first === "left" ? "right" : "left";
    expect(motion.meetings).toHaveLength(2);
    for (const { start, end, route } of motion.meetings) {
      const { arms } = pose((start + end) / 2);
      expect(arms[first]!.stack).toBeLessThan(-0.7);
      expect(arms[later]!.stack).toBeGreaterThan(0.7);
      // Mel's first hand is lower in front and slightly higher behind his back.
      expect(route * (arms[later]!.hand.y - arms[first]!.hand.y)).toBeGreaterThan(0.08);
    }
  });

  it("does not stack arms that never share a side", () => {
    const motion = compileMotion(beatPresets().find((p) => p.id === "low-open")!.graph);
    const pose = choreograph(motion);
    expect(motion.meetings).toEqual([]);
    for (const t of [0, 1, 2, 3]) expect(pose(t).arms.left!.stack).toBeCloseTo(0);
  });

  it("repeats exactly after seeking, and moves one hand the same way with the other hidden", () => {
    const motion = compileMotion(
      beatPresets().find((p) => p.id === "low-half-closed-right")!.graph
    );
    const pose = choreograph(motion);
    const first = pose(0.3);
    pose(2.9);
    expect(pose(0.3)).toEqual(first);
    const alone = choreograph(motion, ["right"])(0.3);
    expect(alone.arms.left).toBeUndefined();
    expect(alone.arms.right!.stack).toBeCloseTo(first.arms.right!.stack, 10);
  });
});
