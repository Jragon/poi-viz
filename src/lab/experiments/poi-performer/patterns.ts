import { evalPreparedMultiRigSequenceAt, prepareMultiRigSequence } from "@/engine/multirig";
import { toWorldMultiRigPose } from "@/engine/planeProjection";
import type { Vec3 } from "@/engine/types";
import {
  compilePoiBeatGraph,
  DEFAULT_POI_BEAT_COMPILER_OPTIONS
} from "@/lab/experiments/mel-body-tracing/beat-graph/compileBeatGraph";
import { decodeBeatGraphFromUrlParams } from "@/lab/experiments/mel-body-tracing/beat-graph/beatGraphUrlCodec";
import type {
  PoiBeatGraph,
  PoiBeatHand
} from "@/lab/experiments/mel-body-tracing/beat-graph/types";
import {
  buildCosmoBeatGraph,
  DEFAULT_COSMO_CONFIG
} from "@/lab/experiments/mel-body-tracing/explorers/cosmoRules";
import type {
  CosmoOffset,
  CosmoPositionPair
} from "@/lab/experiments/mel-body-tracing/explorers/cosmoTypes";
import {
  buildReelBeatGraph,
  DEFAULT_REEL_CONFIG
} from "@/lab/experiments/mel-body-tracing/explorers/reelRules";
import type { Cardinal } from "../qt-stall-graph/cardinals";
import type { PatternEntry } from "@/patterns/types";
import { applyPlaneSideTransitionOffsets } from "@/visualizer/planeSideDisplay";
import { sides } from "./staging";
import { findMeetings, wrapOrder } from "./stacking";

interface BeatPreset {
  id: string;
  name: string;
  graph: PoiBeatGraph;
}

/**
 * Mel's eight cosmo timings, as half-beats the right hand trails the left (of eight), with the hand
 * that leads the movement.
 *
 * Half-closed hands follow each other round the same side of the body, half a beat apart. From
 * linked onwards they pair up across it instead: one wraps in front while the other wraps behind, in
 * one turn of the shoulders. The hand that starts each turn leads, so the names swap over there.
 */
const COSMO_TIMINGS = [
  ["open", "open", 4],
  ["half-open-left", "half-open, left leads", 5],
  ["half-open-right", "half-open, right leads", 3],
  ["linked-left", "linked, left leads", 6],
  ["linked-right", "linked, right leads", 2],
  ["half-closed-left", "half-closed, left leads", 1],
  ["half-closed-right", "half-closed, right leads", 7],
  ["closed", "closed", 0]
] as const satisfies readonly (readonly [string, string, CosmoOffset])[];

const LOW: CosmoPositionPair = { a: "low-non-native", b: "low-back" };

function cosmo(pair: CosmoPositionPair, offset: CosmoOffset = 4): PoiBeatGraph {
  return buildCosmoBeatGraph({ ...DEFAULT_COSMO_CONFIG, left: pair, right: pair, offset });
}

/** Rory's Bennis, `/lab/beat-graph?s=8&lt=cw-up-3d5d3b1d3d4d4d3d&rt=ccw-down-1d3b5d3d2d2d3d3d`. */
const BENNIS = (() => {
  const result = decodeBeatGraphFromUrlParams({
    s: "8",
    lt: "cw-up-3d5d3b1d3d4d4d3d",
    rt: "ccw-down-1d3b5d3d2d2d3d3d"
  });
  if (!result.ok) throw new Error(result.reason);
  return result.graph;
})();

export function beatPresets(): BeatPreset[] {
  return [
    {
      id: "reel",
      name: "Low reel",
      graph: buildReelBeatGraph({ ...DEFAULT_REEL_CONFIG, offset: 2 })
    },
    ...COSMO_TIMINGS.map(([id, timing, offset]) => ({
      id: `low-${id}`,
      name: `Low cosmo, ${timing}`,
      graph: cosmo(LOW, offset)
    })),
    {
      id: "high",
      name: "High cosmo, open",
      graph: cosmo({ a: "high-non-native", b: "high-back" })
    },
    {
      id: "diagonal",
      name: "Upper diagonal cosmo, open",
      graph: cosmo({ a: "low-non-native", b: "high-back" })
    },
    { id: "bennis", name: "Bennis", graph: BENNIS }
  ];
}

function stallExample(id: string, name: string, left: Cardinal[], right: Cardinal[]) {
  const source = {
    kind: "stall-graph",
    draft: { version: 1, beatCount: left.length, tracks: { left, right } }
  } as const;
  return { id, name, source, saved: false };
}

export function patterns(entries: readonly PatternEntry[]) {
  return [
    ...beatPresets().map(({ id, name, graph }) => ({
      id,
      name,
      source: { kind: "beat-graph", graph } as const,
      saved: false
    })),
    stallExample(
      "wheel-flower",
      "Wheel flower · split time",
      ["B", "U", "F", "D"],
      ["F", "D", "B", "U"]
    ),
    stallExample(
      "three-planes",
      "Three-plane stalls",
      ["U", "R", "F", "D", "L", "B"],
      ["D", "L", "B", "U", "R", "F"]
    ),
    stallExample(
      "open-stalls",
      "Three-plane stalls · open",
      ["D", "L", "F", "U", "L", "B"],
      ["U", "R", "B", "D", "R", "F"]
    ),
    stallExample(
      "cross-stalls",
      "Three-plane stalls · crossed",
      ["D", "R", "F", "U", "R", "B"],
      ["U", "L", "B", "D", "L", "F"]
    ),
    stallExample("wheel-wall", "Wheel and wall", ["B", "U", "F", "D"], ["L", "D", "R", "U"]),
    ...entries.map(({ id, name, source }) => ({ id: `saved:${id}`, name, source, saved: true }))
  ];
}

/** Distance of the poi planes from the body's centre, about 22 cm. Any closer and poi hit it. */
const PLANE_DEPTH = 0.4;

export interface PoiTarget {
  hand: Vec3;
  head: Vec3;
  /** Arm route, independent of the poi plane. +1 in front, −1 behind the back. */
  route: number;
  /** −1 for the arm that got to a shared wrap first, +1 for the later one, 0 when wrapping alone. */
  order: number;
}

export type PerformerTargets = Partial<Record<PoiBeatHand, PoiTarget>>;

export function compileMotion(graph: PoiBeatGraph) {
  // Registry IDs are arbitrary. Only the track's hand identifies an anatomical arm.
  const hands = new Map(graph.tracks.map(({ id, hand }) => [id, hand]));
  if (new Set(hands.values()).size !== graph.tracks.length) {
    throw new Error("The performer needs one track per active hand.");
  }
  // Calibrate the graph's low/high lanes to the avatar’s waist and head.
  // The graph owns the timing, direction, hand path and tether radius.
  const { sequence, diagnostics, crosspointDiagnostics } = compilePoiBeatGraph(graph, {
    ...DEFAULT_POI_BEAT_COMPILER_OPTIONS,
    handVerticalOffset: 0.58
  });
  if (diagnostics.length) throw new Error(diagnostics.map(({ code }) => code).join(", "));
  const result = prepareMultiRigSequence(sequence);
  if (!result.ok) throw new Error(result.errors.map(({ code }) => code).join(", "));
  const { prepared } = result;

  function flat(time: number): PerformerTargets {
    const evaluation = evalPreparedMultiRigSequenceAt(prepared, time);
    if (!evaluation.ok) throw new Error(evaluation.reason);
    const poses = applyPlaneSideTransitionOffsets(toWorldMultiRigPose(evaluation.poses), prepared, {
      sideADepthWorld: PLANE_DEPTH,
      sideBDepthWorld: PLANE_DEPTH,
      defaultSide: null
    });
    const targets: PerformerTargets = {};
    for (const {
      rigId,
      prepared: { segments }
    } of prepared.rigs) {
      const { segmentIndex, tLocal } = evaluation.poses[rigId];
      const current = segments[segmentIndex];
      const next = segments[(segmentIndex + 1) % segments.length];
      // The compiler marks the *start* row's arm route. Blend it only as a body
      // cue through this half-beat, including the last-to-first interval.
      const t = tLocal / current.durationUnits;
      const from = current.behindBody ? -1 : 1;
      const to = next.behindBody ? -1 : 1;
      const { handPosition, headPosition } = poses[rigId];
      targets[hands.get(rigId)!] = {
        hand: handPosition,
        head: headPosition,
        route: from + (to - from) * t * t * (3 - 2 * t),
        order: 0
      };
    }
    return targets;
  }

  const duration = prepared.maxSequenceDuration;
  const meetings = findMeetings(flat, duration);
  const order = wrapOrder(meetings, duration);
  function sample(time: number): PerformerTargets {
    const targets = flat(time);
    for (const side of sides) {
      const target = targets[side];
      if (target) target.order = order(time, side, target.route);
    }
    return targets;
  }

  return {
    duration,
    sample,
    meetings,
    warnings: crosspointDiagnostics.map(
      ({ trackId, step, code }) => `${trackId} · step ${step + 1} · ${code}`
    )
  };
}
