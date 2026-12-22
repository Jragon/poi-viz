import { describe, it, expect } from "vitest";
import { seedDocuments } from "@/authoring/seedDocuments";
import type { AuthoredFirstSegment } from "@/authoring/types";
import type { PlaneId, PlaneSide, Vec3 } from "@/engine/types";
import { patterns } from "@/lab/experiments/poi-performer/patterns";
import { planReach } from "@/lab/experiments/poi-performer/planReach";
import type { PlaneSource } from "@/lab/experiments/poi-performer/planeMotion";
import { handPoint, TETHER, toChest } from "@/lab/experiments/poi-reach/reach";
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
const authored = seedDocuments.map(({ document }) => ({
  name: document.name,
  source: { kind: "authoring", document } as const
}));
const stalls = patterns([])
  .filter((p) => p.source.kind === "stall-graph")
  .map((p) => ({ name: p.name, source: p.source as PlaneSource }));
const saved = [...stalls, ...authored].map((p) => ({ ...p, move: null }));
const all = [
  ...saved,
  ...saved
    .filter(({ source }) => planReach(source).plane === "wall")
    .map((p) => ({ ...p, name: `${p.name} on the wheel`, move: "wheel" as const }))
];

/** Fastest and hardest-pushed moments of a looping track, in world units and seconds. */
function movement(track: readonly Vec3[], step: number) {
  let speed = 0;
  let push = 0;
  for (const [i, p] of track.entries()) {
    const before = track.at(i - 1)!;
    const after = track[(i + 1) % track.length];
    speed = Math.max(speed, distance(p, after) / step);
    const bend = (k: "x" | "y" | "z") => after[k] - 2 * p[k] + before[k];
    push = Math.max(push, Math.hypot(bend("x"), bend("y"), bend("z")) / step ** 2);
  }
  return { speed, push };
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
  it.each(all)("$name moves at the beat graphs' pace, without jerking", ({ source, move }) => {
    const { pose, duration, hands, warnings } = planReach(source, move);
    expect(warnings).toEqual([]);
    const count = Math.round(duration * 60);
    const step = duration / count;
    const frames = Array.from({ length: count }, (_, i) => pose(i * step));
    for (const side of hands) {
      const { speed, push } = movement(
        frames.map(({ arms }) => arms[side]!.hand),
        step
      );
      // Mel's presets reach about 3 and 20. The first version of this reached 13 and 1,600.
      expect(speed).toBeLessThan(5);
      expect(push).toBeLessThan(30);
    }
    const turning = frames.map(({ yaw }, i) => Math.abs(frames[(i + 1) % count].yaw - yaw) / step);
    expect((Math.max(...turning) * 180) / Math.PI).toBeLessThan(210);
    for (const { yaw } of frames) expect(Math.abs(yaw)).toBeLessThan((101 * Math.PI) / 180);
    // It closes, and a time always gives the same pose however it was reached.
    expect(pose(duration)).toEqual(pose(0));
    const then = pose(duration * 0.6);
    pose(duration * 0.1);
    expect(pose(duration * 0.6)).toEqual(then);
  });

  it.each(all)(
    "$name keeps low hands in front of the body when they cross over",
    ({ source, move }) => {
      const { pose, duration, hands } = planReach(source, move);
      for (let i = 0; i < duration * 60; i++) {
        const { arms, yaw } = pose(i / 60);
        for (const side of hands) {
          const { x, y, z } = toChest(arms[side]!.hand, (yaw * 180) / Math.PI);
          const over = side === "left" ? x : -x;
          if (over > 0.1 && y < 0.7) expect(z).toBeGreaterThan(0);
        }
      }
    }
  );

  it("slows a fast pattern to about one poi turn a second and leaves a slow one alone", () => {
    const fast = planReach(single(circle("wall")));
    expect(fast.pace).toBeLessThan(1 / 5);
    const slow = circle("wall");
    for (const { driver } of [slow.hand, slow.head])
      if (driver.kind === "circle") driver.omega = Math.sign(driver.omega) * 0.25;
    expect(planReach(single(slow)).pace).toBe(1);
  });

  it("keeps the hands on the reach lab's planes, in circles of their real size", () => {
    for (const [plane, axis] of [
      ["wall", "z"],
      ["wheel", "x"],
      ["floor", "y"]
    ] as const) {
      const { pose, duration } = planReach(single(circle(plane)));
      const frames = Array.from({ length: 60 }, (_, i) => pose((duration * i) / 60).arms.left!);
      const middle = { x: 0, y: 0, z: 0 };
      for (const { hand, head } of frames) {
        for (const k of ["x", "y", "z"] as const) middle[k] += hand[k] / 60;
        expect(distance(hand, head)).toBeCloseTo(TETHER, 6);
        // A hand crossing the chest comes a little forward to clear it.
        const off = hand[axis] - handPoint({ plane, angle: 0 }, "left", 0)[axis];
        expect(Math.abs(off)).toBeLessThan(0.12);
      }
      for (const { hand } of frames) {
        expect(distance(hand, middle)).toBeGreaterThan(0.4);
        expect(distance(hand, middle)).toBeLessThan(0.62);
      }
    }
  });

  it.each([
    ["wheel", "x", -1],
    ["wall", "z", 1],
    ["floor", "y", 1]
  ] as const)("keeps %s hands and chest the same for poi side A and B", (plane, axis, usual) => {
    const a = planReach(single(circle(plane, "a")));
    const b = planReach(single(circle(plane, "b")));
    const unsaid = planReach(single(circle(plane)));
    for (let i = 0; i < 12; i++) {
      const time = (a.duration * i) / 12;
      const expected = a.pose(time);
      for (const [plan, sign] of [
        [a, 1],
        [b, -1],
        [unsaid, usual]
      ] as const) {
        const { arms, yaw } = plan.pose(time);
        const { hand, head } = arms.left!;
        expect(hand).toEqual(expected.arms.left!.hand);
        expect(yaw).toBe(expected.yaw);
        expect((head[axis] - hand[axis]) * sign).toBeGreaterThan(0);
      }
    }
  });

  it("opens the chest to the flower on the wheel", () => {
    const { pose, duration, ticks } = planReach(example("wheel-flower"));
    // The chest faces the front arm's side, so the back arm never reaches behind it.
    let open = 0;
    for (const time of [0, ...ticks]) {
      const { arms, yaw } = pose(time);
      const reach = arms.left!.hand.z - arms.right!.hand.z;
      if (Math.abs(reach) < 1) continue;
      open++;
      expect(Math.sign(reach) * yaw).toBeGreaterThan(0.6);
    }
    expect(open).toBeGreaterThanOrEqual(2);
    expect(duration).toBeGreaterThan(3);
  });

  it("plays smaller and in front when both hands go back together", () => {
    const track = ["U", "B", "D", "F"] as const;
    const { pose, duration } = planReach({
      kind: "stall-graph",
      draft: { version: 1, beatCount: 4, tracks: { left: track, right: track } }
    });
    // The chest cannot open to both hands, so it should not try.
    for (let i = 0; i < 60; i++) {
      const { arms, yaw } = pose((duration * i) / 60);
      expect(Math.abs(yaw)).toBeLessThan(0.1);
      expect(arms.left!.hand.z).toBeGreaterThan(0);
      expect(arms.right!.hand.z).toBeCloseTo(arms.left!.hand.z, 1);
    }
  });

  it("moves a one-plane pattern to another plane, and leaves a mixed one alone", () => {
    const wall = single(circle("wall"));
    const moved = planReach(wall, "wheel");
    const wheel = planReach(single(circle("wheel")));
    expect(moved.plane).toBe("wall");
    expect(moved.duration).toBe(wheel.duration);
    for (const t of [0, 0.4, 1.1]) expect(moved.pose(t)).toEqual(wheel.pose(t));
    expect(planReach(wall, "wall").pose(0.4)).toEqual(planReach(wall).pose(0.4));
    const mixed = example("three-planes");
    expect(planReach(mixed).plane).toBeNull();
    expect(planReach(mixed, "wheel").pose(1.3)).toEqual(planReach(mixed).pose(1.3));
  });

  it("eases a sudden peak in the hand's radius", () => {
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
    const { pose, duration } = planReach(single(segment));
    const step = duration / 600;
    const hand = Array.from({ length: 600 }, (_, i) => pose(i * step).arms.left!.hand);
    expect(movement(hand, step).speed).toBeLessThan(5);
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
    expect(plan.duration * plan.pace).toBeCloseTo(3, 9);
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
