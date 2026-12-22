import { describe, expect, it } from "vitest";

import {
  deriveRowIsBTB,
  getOrderedRows,
  getPoiBeatLane
} from "@/lab/experiments/mel-body-tracing/beat-graph/graphHelpers";
import type { PoiBeatGraph } from "@/lab/experiments/mel-body-tracing/beat-graph/types";
import {
  buildCosmoBeatGraph,
  VALID_COSMO_PAIRS
} from "@/lab/experiments/mel-body-tracing/explorers/cosmoRules";
import type { CosmoOffset } from "@/lab/experiments/mel-body-tracing/explorers/cosmoTypes";
import {
  buildWrapBeatGraph,
  VALID_WRAP_PAIRS
} from "@/lab/experiments/mel-body-tracing/explorers/wrapRules";
import type { WrapOffset } from "@/lab/experiments/mel-body-tracing/explorers/wrapTypes";
import {
  compileMotion,
  patterns,
  type PerformerTargets
} from "@/lab/experiments/poi-performer/patterns";
import { overlap, sides, stage, type Side } from "@/lab/experiments/poi-performer/staging";

const HALF_BEAT = 0.5;
const directions = [
  { mode: "opposite", flow: "inwards" },
  { mode: "opposite", flow: "outwards" },
  { mode: "same", direction: "clockwise" }
] as const;

/**
 * Reads arrivals straight off the beat graph's rows, independently of the sampled motion. A visit
 * is a run of rows with the hand in one lane on its far side, in front or behind.
 */
function visits(graph: PoiBeatGraph, side: Side) {
  const rows = getOrderedRows(graph.tracks.find(({ hand }) => hand === side)!);
  const place = (step: number) => {
    const row = rows[(step + rows.length) % rows.length];
    const { lateral } = getPoiBeatLane(row.laneId);
    if (lateral === "center" || lateral === side) return null;
    return `${row.laneId} ${deriveRowIsBTB(row) ? -1 : 1}`;
  };
  return rows.flatMap((_, start) => {
    if (!place(start) || place(start) === place(start - 1)) return [];
    let length = 1;
    while (length < rows.length && place(start + length) === place(start)) length++;
    return [
      { start, length, lane: rows[start].laneId, route: deriveRowIsBTB(rows[start]) ? -1 : 1 }
    ];
  });
}

/** Who arrived first according to the rows: a hand, null for a tie, or why the rows can't say. */
function leaderFromRows(graph: PoiBeatGraph, time: number, route: number) {
  // Vertical far-side wraps go up and down on the far side, so both arms stay crossed in front for
  // the whole loop and nobody arrives. Cosmos come back round their own side between visits.
  const alwaysCrossed = sides.every((side) => {
    const stays = visits(graph, side);
    return (
      new Set(stays.map(({ lane }) => lane)).size === 2 && stays.every((stay) => stay.route === 1)
    );
  });
  if (alwaysCrossed) return "always crossed";
  const ages = sides.map((side) => {
    const visit = visits(graph, side)
      .filter((v) => v.route === route)
      .map(({ start, length }) => ({
        // The hand sets off half a beat before its first row there, and leaves after its last.
        age: (time / HALF_BEAT - start + 1 + 2 * graph.cycleSteps) % graph.cycleSteps,
        stay: length + 1
      }))
      .find(({ age, stay }) => age <= stay);
    return visit?.age;
  });
  const [left, right] = ages;
  if (left === undefined || right === undefined) return "passing";
  return Math.abs(left - right) < 1e-6 ? null : left > right ? "left" : "right";
}

const cosmos = directions.flatMap((direction) =>
  VALID_COSMO_PAIRS.flatMap(([a, b]) =>
    ([0, 1, 2, 3, 4, 5, 6, 7] as CosmoOffset[]).map((offset) => ({
      name: `cosmo ${a} / ${b}, offset ${offset}, ${Object.values(direction).join(" ")}`,
      graph: buildCosmoBeatGraph({ left: { a, b }, right: { a, b }, offset, direction })
    }))
  )
);
const wraps = directions.flatMap((direction) =>
  VALID_WRAP_PAIRS.flatMap(([a, b]) =>
    ([0, 1, 2, 3, 4, 5] as WrapOffset[]).map((offset) => ({
      name: `wrap ${a} / ${b}, offset ${offset}, ${Object.values(direction).join(" ")}`,
      graph: buildWrapBeatGraph({ left: { a, b }, right: { a, b }, offset, direction })
    }))
  )
);

const menu = (id: string) => compileMotion(patterns([]).find((p) => p.id === id)!.graph);

describe("who goes underneath", () => {
  it.each([...cosmos, ...wraps])("agrees with the rows: $name", ({ graph }) => {
    const { meetings, sample } = compileMotion(graph);
    for (const { start, end, route, first } of meetings) {
      const middle = (start + end) / 2;
      const expected = leaderFromRows(graph, middle, route);
      if (expected === "always crossed") {
        // One arm stays under the other for the whole loop.
        expect(first).toBe(meetings[0].first);
      } else if (expected === null && first) {
        // The rows tie, but the hands came by different paths. The leader is further across.
        const { left, right } = sample(start);
        expect(first).toBe(left!.hand.x > -right!.hand.x ? "left" : "right");
      } else if (expected !== "passing") {
        expect(first).toBe(expected);
      }
      for (let t = start + 1 / 120; t < end - 1 / 240; t += 1 / 60) {
        expect(sample(t).left!.under).toBe((first ?? "right") === "left");
      }
    }
  });

  it("is settled by the rows for most meetings", () => {
    const tally: Record<string, number> = {};
    for (const { graph } of [...cosmos, ...wraps]) {
      for (const { start, end, route, first } of compileMotion(graph).meetings) {
        const rows = leaderFromRows(graph, (start + end) / 2, route);
        const key = rows === null && first ? "tie split by path" : rows === null ? "tie" : rows;
        tally[key] = (tally[key] ?? 0) + 1;
      }
    }
    expect(tally).toEqual({
      left: 144,
      right: 144,
      tie: 46,
      "tie split by path": 2,
      "always crossed": 26,
      // Short overlaps while one hand leaves as the other comes in.
      passing: 40
    });
  });

  it("only changes the order while the arms are apart", () => {
    for (const { graph } of [...cosmos, ...wraps]) {
      const { sample, duration } = compileMotion(graph);
      let last = sample(-1 / 240 + duration);
      for (let i = 0; i <= duration * 240; i++) {
        const now = sample(i / 240);
        if (now.left!.under !== last.left!.under) {
          for (const targets of [last, now]) {
            expect(overlap(targets, 1) + overlap(targets, -1)).toBeLessThan(1e-3);
          }
        }
        last = now;
      }
    }
  });

  it.each([
    ["low-half-closed-left", "left"],
    ["low-half-closed-right", "right"],
    ["low-linked-left", "left"],
    ["low-linked-right", "right"],
    ["low-closed", null]
  ])("%s has the same leader in front and behind", (id, leader) => {
    const { meetings } = menu(id);
    expect(meetings.map(({ route }) => route).sort()).toEqual([-1, 1]);
    for (const { first } of meetings) expect(first).toBe(leader);
  });

  it.each(["half-open", "linked", "half-closed"])(
    "makes the two %s versions exact mirror images",
    (timing) => {
      const left = menu(`low-${timing}-left`);
      const right = menu(`low-${timing}-right`);
      const lead = { "half-open": 3, linked: 2, "half-closed": 1 }[timing]! * HALF_BEAT;
      for (let t = 0; t < left.duration; t += 1 / 24) {
        const a = stage(left.sample(t + lead));
        const b = stage(right.sample(t));
        expect(b.yaw).toBeCloseTo(-a.yaw, 6);
        for (const [side, other] of [
          ["left", "right"],
          ["right", "left"]
        ] as const) {
          for (const point of ["hand", "head"] as const) {
            expect(b.arms[side]![point].x).toBeCloseTo(-a.arms[other]![point].x, 6);
            expect(b.arms[side]![point].y).toBeCloseTo(a.arms[other]![point].y, 6);
            expect(b.arms[side]![point].z).toBeCloseTo(a.arms[other]![point].z, 6);
          }
        }
      }
    }
  );

  it("does not depend on playback history", () => {
    const { sample } = menu("low-half-closed-right");
    const read = (t: number): PerformerTargets => sample(t);
    const first = read(0.25);
    read(2.3);
    expect(read(0.25)).toEqual(first);
    expect(read(4.25)).toEqual(first);
  });
});
