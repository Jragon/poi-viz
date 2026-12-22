import { describe, it, expect } from "vitest";
import { seedDocuments } from "@/authoring/seedDocuments";
import type { AuthoredFirstSegment } from "@/authoring/types";
import type { PlaneId, PlaneSide, Vec3 } from "@/engine/types";
import { patterns } from "@/lab/experiments/poi-performer/patterns";
import { planReach } from "@/lab/experiments/poi-performer/planReach";
import type { PlaneSource } from "@/lab/experiments/poi-performer/planeMotion";
import { toChest } from "@/lab/experiments/poi-reach/reach";
import { createPatternRegistry } from "@/patterns/usePatternRegistry";

function example(id: string) {
  const { source } = patterns([]).find((p) => p.id === id)!;
  if (source.kind !== "stall-graph") throw Error("Missing example");
  return source;
}

const distance = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
function circle(planeId: PlaneId, planeSide?: PlaneSide, radius = 0.55): AuthoredFirstSegment {
  return {
    kind: "first",
    durationUnits: 1,
    planeId,
    ...(planeSide ? { planeSide } : {}),
    hand: {
      startPose: { phaseDeg: 0, radius },
      driver: { kind: "circle", omega: 2, omegaUnit: "circles-per-unit" }
    },
    head: {
      startPose: { phaseDeg: 0, radius: 0.8 },
      driver: { kind: "circle", omega: -6, omegaUnit: "circles-per-unit" }
    }
  };
}
function single(segment: AuthoredFirstSegment): PlaneSource {
  return {
    kind: "authoring",
    document: { name: "Fast", description: null, tracks: { left: { segments: [segment] } } }
  };
}

describe("saved plane patterns", () => {
  it("selects saved stall and authored sources by ID even when names collide", () => {
    let n = 0;
    const registry = createPatternRegistry({
      storage: null,
      seedPatterns: [],
      createId: () => String(n++)
    });
    registry.saveAs(example("three-planes"), { name: "Test" });
    registry.saveAs(single(circle("wall")), { name: "Test" });
    const saved = patterns(registry.entries.value).filter((p) => p.saved);
    expect(saved).toHaveLength(2);
    expect(saved[0].id).not.toBe(saved[1].id);
    expect(
      saved.map(({ source }) => {
        if (source.kind === "beat-graph") throw Error("Unexpected beat graph");
        return planReach(source).hands;
      })
    ).toEqual([["left", "right"], ["left"]]);
  });
  it("opens toward the back arm, crosses centre at vertical and keeps both wheels round", () => {
    const { pose, scale } = planReach(example("wheel-flower"));
    expect(scale).toBe(1);
    expect(pose(0).yaw).toBeLessThan(-0.65);
    expect(pose(0.5).yaw).toBeGreaterThan(0.65);
    for (const t of [0.25, 0.75]) expect(Math.abs(pose(t).yaw)).toBeLessThan(0.1);
    for (let i = 0; i < 80; i++) {
      const t = i / 80;
      for (const [side, sign] of [
        ["left", -1],
        ["right", 1]
      ] as const) {
        const { hand, head } = pose(t).arms[side]!;
        expect(hand.x).toBeCloseTo(sign * 0.45, 9);
        expect(hand.z).toBeCloseTo(sign * Math.cos(2 * Math.PI * t), 9);
        expect(hand.y).toBeCloseTo(0.15 - sign * Math.sin(2 * Math.PI * t), 9);
        expect(sign * (head.x - hand.x)).toBeGreaterThan(0);
        expect(distance(hand, head)).toBeCloseTo(0.5, 9);
      }
    }
  });
  it.each([
    ["wheel", "x", -1],
    ["wall", "z", 1],
    ["floor", "y", 1]
  ] as const)("keeps %s hand path and torso independent of A/B", (plane, axis, defaultSign) => {
    const a = planReach(single(circle(plane, "a")));
    const b = planReach(single(circle(plane, "b")));
    const other = planReach(single(circle(plane)));
    for (const t of [0, 0.03, 0.125, 0.45, 0.77, 0.9]) {
      const arm = a.pose(t).arms.left!;
      for (const [plan, sign] of [
        [a, 1],
        [b, -1],
        [other, defaultSign]
      ] as const) {
        const { hand, head } = plan.pose(t).arms.left!;
        expect(hand).toEqual(arm.hand);
        expect(plan.pose(t).yaw).toBe(a.pose(t).yaw);
        expect((head[axis] - hand[axis]) * sign).toBeGreaterThan(0);
        expect(distance(hand, head)).toBeCloseTo(0.8 * plan.scale, 8);
      }
    }
  });
  it("keeps authored speed, a reversal and the exact stall instant", () => {
    const { pose, scale } = planReach(single(circle("wall")));
    for (let i = 0; i < 64; i++) {
      const time = i / 64;
      const { hand, head } = pose(time).arms.left!;
      expect(hand.x).toBeCloseTo(0.55 * scale * Math.cos(4 * Math.PI * time), 9);
      expect(hand.y).toBeCloseTo(0.15 + 0.55 * scale * Math.sin(4 * Math.PI * time), 9);
      const phase = -12 * Math.PI * time;
      expect((head.x - hand.x) * Math.sin(phase) - (head.y - hand.y) * Math.cos(phase)).toBeCloseTo(
        0,
        9
      );
    }
    const back = planReach({
      kind: "stall-graph",
      draft: { version: 1, beatCount: 2, tracks: { left: ["U", "R"], right: null } }
    });
    const x = (t: number) => back.pose(t).arms.left!.hand.x;
    expect(x(0.25)).toBeCloseTo(back.scale, 9);
    expect(x(0.249)).toBeCloseTo(x(0.251), 9);
    expect(x(0.24)).toBeLessThan(x(0.25));
  });
  it("meets exactly across all three planes at each stall, including the seam", () => {
    const itai = seedDocuments.find((e) => e.document.name === "itai 3d")!;
    for (const source of [
      example("three-planes"),
      example("open-stalls"),
      example("cross-stalls"),
      { kind: "authoring" as const, document: itai.document }
    ]) {
      const { pose, duration, ticks, scale, warnings } = planReach(source);
      expect(warnings).toEqual([]);
      expect(ticks).toEqual([0.25, 0.5, 0.75, 1, 1.25]);
      expect(scale).toBeGreaterThan(0.84);
      expect(scale).toBeLessThan(1);
      for (const t of [...ticks, duration]) {
        const then = pose(t);
        pose(t * 0.34);
        expect(pose(t)).toEqual(then);
        for (const side of ["left", "right"] as const) {
          const a = then.arms[side]!;
          const axis = (["y", "x", "z"] as const)[Math.round(t * 4) % 3];
          expect(distance(a.head, a.hand)).toBeCloseTo(scale / 2, 8);
          expect(Math.abs(a.head[axis] - a.hand[axis])).toBeCloseTo(scale / 2, 8);
          if (axis !== "x") expect(a.hand.x).toBeCloseTo(side === "left" ? -0.45 : 0.45, 8);
          if (axis !== "z") expect(a.hand.z).toBeCloseTo(0.4, 8);
          if (axis === "y") expect(Math.abs(a.hand.y - 0.15)).toBeCloseTo(scale, 8);
          for (const dt of [-1e-7, 1e-7]) {
            const b = pose(t + dt).arms[side]!;
            expect(distance(a.hand, b.hand)).toBeLessThan(1e-5);
            expect(distance(a.head, b.head)).toBeLessThan(1e-5);
          }
        }
      }
      expect(pose(0)).toEqual(pose(duration));
    }
  });
  it("keeps itai's two forward reaches and alternates which arm crosses on top", () => {
    const { document } = seedDocuments.find((e) => e.document.name === "itai 3d")!;
    const { pose, scale } = planReach({ kind: "authoring", document });
    expect(scale).toBeGreaterThan(0.88);
    for (const start of [0, 0.75]) {
      const sign = start === 0 ? 1 : -1;
      expect(sign * pose(start + 0.15).yaw).toBeGreaterThan(0.25);
      const crossed = pose(start + 0.25).arms;
      expect(crossed.left!.hand.x).toBeGreaterThan(0.4);
      expect(crossed.right!.hand.x).toBeLessThan(-0.4);
      for (const dt of [0.25, 0.32, 0.42, 0.5]) {
        const { left, right } = pose(start + dt).arms;
        expect(sign * (right!.hand.y - left!.hand.y)).toBeCloseTo(0.22, 8);
        expect(left!.hand.y).toBeCloseTo(crossed.left!.hand.y, 8);
        expect(right!.hand.y).toBeCloseTo(crossed.right!.hand.y, 8);
      }
      const { arms } = pose(start + 0.5);
      expect(arms.left!.hand.z).toBeCloseTo(scale, 8);
      expect(arms.right!.hand.z).toBeCloseTo(scale, 8);
    }
  });
  it.each(["three-planes", "open-stalls", "cross-stalls"])(
    "%s opens into each opposing reach",
    (id) => {
      const { pose } = planReach(example(id));
      for (const [time, sign] of [
        [0.5, 1],
        [1.25, -1]
      ]) {
        const { arms, yaw } = pose(time);
        expect(sign * yaw).toBeGreaterThan(0.9);
        expect(sign * arms.left!.hand.z).toBeGreaterThan(1.1);
        expect(sign * arms.right!.hand.z).toBeLessThan(-1.1);
      }
    }
  );
  it("lets both shoulders reach back together without twisting away or bending the wheels", () => {
    const track = ["U", "B", "D", "F"] as const;
    const { pose, scale } = planReach({
      kind: "stall-graph",
      draft: { version: 1, beatCount: 4, tracks: { left: track, right: track } }
    });
    const width = pose(0).arms.right!.hand.x;
    expect(width).toBeGreaterThan(0.7);
    for (let i = 0; i < 120; i++) {
      const { arms, yaw } = pose(i / 120);
      expect(Math.abs(yaw)).toBeLessThan(0.05);
      expect(arms.left!.hand.x).toBeCloseTo(-width, 8);
      expect(arms.right!.hand.x).toBeCloseTo(width, 8);
      expect(arms.right!.hand.z).toBeCloseTo(-scale * Math.sin((i * Math.PI) / 60), 8);
    }
  });

  it("carries a wall and floor transfer around the ribs without a wheel track", () => {
    const { pose, duration, ticks } = planReach({
      kind: "stall-graph",
      draft: {
        version: 1,
        beatCount: 4,
        tracks: { left: ["U", "R", "F", "L"], right: ["D", "L", "B", "R"] }
      }
    });
    for (let i = 0; i < 120; i++) {
      const { arms } = pose(i / 120);
      for (const { hand } of Object.values(arms)) {
        if (Math.abs(hand.y - 0.15) < 0.22) expect(Math.hypot(hand.x, hand.z)).toBeGreaterThan(0.4);
      }
    }
    for (const time of [...ticks, duration]) {
      for (const side of ["left", "right"] as const) {
        const before = pose(time - 1e-7).arms[side]!;
        const after = pose(time + 1e-7).arms[side]!;
        expect(distance(before.hand, after.hand)).toBeLessThan(1e-5);
        expect(distance(before.head, after.head)).toBeLessThan(1e-5);
      }
    }
  });

  it("fits both hands and tethers together, including a narrow radius peak", () => {
    const segment = circle("wall", "b");
    if (segment.hand.driver.kind !== "circle") throw Error();
    segment.hand.driver.radiusProfile = {
      kind: "time-keyed",
      keys: [
        { t: 0.249, radius: 0.55 },
        { t: 0.2501, radius: 2 },
        { t: 0.251, radius: 0.55 },
        { t: 1, radius: 0.55 }
      ]
    };
    const { pose, scale } = planReach({
      kind: "authoring",
      document: {
        name: "Peak",
        description: null,
        tracks: { right: { segments: [segment] }, left: { segments: [circle("wall")] } }
      }
    });
    expect(scale).toBeLessThan(0.6);
    const { arms, yaw } = pose(0.2501);
    expect(distance(arms.right!.hand, { x: 0.14, y: 0.15, z: 0.4 })).toBeCloseTo(scale * 2, 8);
    expect(toChest(arms.right!.hand, (yaw * 180) / Math.PI).z).toBeGreaterThan(0.1);
    expect(distance(arms.left!.hand, { x: -0.14, y: 0.15, z: 0.4 })).toBeCloseTo(scale * 0.55, 8);
    for (const { hand, head } of Object.values(arms))
      expect(distance(hand, head)).toBeCloseTo(0.8 * scale, 8);
  });
  it("uses independent track periods, warns on an open loop and reports bad stalls", () => {
    const left = circle("wheel"),
      right = circle("wheel");
    left.durationUnits = 1.5;
    const plan = planReach({
      kind: "authoring",
      document: {
        name: "Test",
        description: null,
        tracks: { left: { segments: [left] }, right: { segments: [right] } }
      }
    });
    expect(plan.duration).toBe(3);
    expect(plan.warnings).toEqual([]);
    left.durationUnits = 0.23;
    expect(planReach(single(left)).warnings[0]).toMatch(/does not close/);
    expect(() =>
      planReach({
        kind: "stall-graph",
        draft: { version: 1, beatCount: 2, tracks: { left: ["U", "D"], right: null } }
      })
    ).toThrow(/ILLEGAL_EDGE/);
  });
});
