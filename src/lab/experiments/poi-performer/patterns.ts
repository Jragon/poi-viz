import { evalPreparedMultiRigSequenceAt, prepareMultiRigSequence } from "@/engine/multirig";
import { toWorldMultiRigPose } from "@/engine/planeProjection";
import type { Vec3 } from "@/engine/types";
import {
  compilePoiBeatGraph,
  DEFAULT_POI_BEAT_COMPILER_OPTIONS
} from "@/lab/experiments/mel-body-tracing/beat-graph/compileBeatGraph";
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
import type { PatternEntry } from "@/patterns/types";
import { applyPlaneSideTransitionOffsets } from "@/visualizer/planeSideDisplay";

export interface PerformerPattern {
  id: string;
  name: string;
  graph: PoiBeatGraph;
  saved: boolean;
}

/** Mel's five distinct cosmo timings, as half-beats between the hands (of eight). */
const COSMO_TIMINGS = [
  ["open", 4],
  ["half-open", 3],
  ["linked", 2],
  ["half-closed", 1],
  ["closed", 0]
] as const satisfies readonly (readonly [string, CosmoOffset])[];

const LOW: CosmoPositionPair = { a: "low-non-native", b: "low-back" };

function cosmo(pair: CosmoPositionPair, offset: CosmoOffset = 4): PoiBeatGraph {
  return buildCosmoBeatGraph({ ...DEFAULT_COSMO_CONFIG, left: pair, right: pair, offset });
}

export function patterns(entries: readonly PatternEntry[]): PerformerPattern[] {
  return [
    {
      id: "reel",
      name: "Low reel",
      graph: buildReelBeatGraph({ ...DEFAULT_REEL_CONFIG, offset: 2 }),
      saved: false
    },
    ...COSMO_TIMINGS.map(([timing, offset]) => ({
      id: `low-${timing}`,
      name: `Low cosmo, ${timing}`,
      graph: cosmo(LOW, offset),
      saved: false
    })),
    {
      id: "high",
      name: "High cosmo, open",
      graph: cosmo({ a: "high-non-native", b: "high-back" }),
      saved: false
    },
    {
      id: "diagonal",
      name: "Upper diagonal cosmo, open",
      graph: cosmo({ a: "low-non-native", b: "high-back" }),
      saved: false
    },
    ...entries.flatMap(({ id, name, source }) =>
      source.kind === "beat-graph"
        ? [{ id: `saved:${id}`, name, graph: source.graph, saved: true }]
        : []
    )
  ];
}

export interface PoiTarget {
  hand: Vec3;
  head: Vec3;
  /** Arm route, independent of the poi plane. +1 in front, −1 behind the back. */
  route: number;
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

  function sample(time: number): PerformerTargets {
    const evaluation = evalPreparedMultiRigSequenceAt(prepared, time);
    if (!evaluation.ok) throw new Error(evaluation.reason);
    const poses = applyPlaneSideTransitionOffsets(toWorldMultiRigPose(evaluation.poses), prepared, {
      sideADepthWorld: 0.32,
      sideBDepthWorld: 0.32,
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
        route: from + (to - from) * t * t * (3 - 2 * t)
      };
    }
    return targets;
  }

  return {
    duration: prepared.maxSequenceDuration,
    sample,
    warnings: crosspointDiagnostics.map(
      ({ trackId, step, code }) => `${trackId} · step ${step + 1} · ${code}`
    )
  };
}
