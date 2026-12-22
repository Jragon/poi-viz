import { describe, expect, it } from "vitest";

import { createLowerWrapBeatGraph } from "@/lab/experiments/mel-body-tracing/beat-graph/lowerWrapSeed";
import { compileMotion, beatPresets, patterns } from "@/lab/experiments/poi-performer/patterns";
import { createPatternRegistry } from "@/patterns/usePatternRegistry";

describe("poi performer motion", () => {
  it("loads a saved single-hand graph by anatomical hand, independently of track and preset IDs", () => {
    const registry = createPatternRegistry({ storage: null, createId: () => "low-open" });
    const wrap = createLowerWrapBeatGraph();
    registry.saveAs(
      { kind: "beat-graph", graph: { ...wrap, tracks: [{ ...wrap.tracks[0], id: "other" }] } },
      { name: "My right wrap" }
    );
    const options = patterns(registry.entries.value);
    const saved = options.filter((item) => item.saved && item.source.kind === "beat-graph");
    expect(saved).toHaveLength(1);
    expect(saved[0].name).toBe("My right wrap");
    expect(new Set(options.map(({ id }) => id)).size).toBe(options.length);
    const source = saved[0].source;
    if (source.kind !== "beat-graph") throw Error("Expected a beat graph");
    const motion = compileMotion(source.graph);
    expect(motion.duration).toBe(3);
    expect(motion.sample(0).left).toBeUndefined();
    expect(motion.sample(0).right!.hand.x).toBeCloseTo(0.5);
    expect(motion.sample(1.5).right!.hand.x).toBeCloseTo(-0.5);
  });

  it("retains the low cosmo's six outward crossings and changes the arm route only at the native gate", () => {
    const { sample, duration } = compileMotion(
      beatPresets().find(({ id }) => id === "low-open")!.graph
    );
    expect(duration).toBe(4);
    expect(sample(0).right).toMatchObject({ hand: { z: 0.4 }, route: -1 });
    expect(sample(2).right).toMatchObject({ hand: { z: -0.4 }, route: 1 });
    expect(sample(1.125).right!.route).toBeCloseTo(-0.6875);
    for (const [time, x, route] of [
      [0.75, -0.29012346, -1],
      [1.25, 0.5, 0],
      [1.75, -0.29012346, 1],
      [2.75, -0.29012346, 1],
      [3.25, 0.5, 0],
      [3.75, -0.29012346, -1]
    ]) {
      const { hand, head, route: actual } = sample(time).right!;
      expect(actual).toBe(route);
      expect(hand.x).toBeCloseTo(x, 7);
      expect(hand.y).toBeCloseTo(-0.58);
      expect(hand.z).toBeCloseTo(0);
      expect(head.x - hand.x).toBeCloseTo(Math.sign(x) * 0.6);
    }
  });

  it.each(beatPresets())(
    "$id preserves the tether and repeats at the seam and after seeking",
    ({ graph }) => {
      const { sample, duration, warnings } = compileMotion(graph);
      expect(warnings).toEqual([]);
      const first = sample(0);
      for (let t = 0; t < duration; t += 1 / 32) {
        for (const { hand, head } of Object.values(sample(t))) {
          expect(Math.hypot(head.x - hand.x, head.y - hand.y)).toBeCloseTo(0.6, 10);
          expect(head.z).toBe(hand.z);
        }
      }
      const end = sample(duration - 1e-6);
      for (const side of ["left", "right"] as const) {
        for (const point of ["hand", "head"] as const) {
          for (const axis of ["x", "y", "z"] as const) {
            expect(end[side]![point][axis]).toBeCloseTo(first[side]![point][axis], 4);
          }
        }
        expect(end[side]!.route).toBeCloseTo(first[side]!.route);
      }
      expect(sample(duration)).toEqual(first);
      expect(sample(0)).toEqual(first);
    }
  );

  it("reports illegal crosspoints and rejects ambiguous arm assignment", () => {
    const graph = createLowerWrapBeatGraph();
    const track = graph.tracks[0];
    const reversed = { ...track, initialPhase: "down" as const };
    const motion = compileMotion({ ...graph, tracks: [reversed] });
    expect(motion.warnings[0]).toContain("POI_POINTS_THROUGH_BODY");
    expect(() => compileMotion({ ...graph, tracks: [track, { ...track, id: "second" }] })).toThrow(
      /one track per active hand/
    );
  });
});
