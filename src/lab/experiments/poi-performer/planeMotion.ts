import { evalSegment } from "@/engine/engine";
import { evalPreparedMultiRigSequenceAt, prepareMultiRigSequence } from "@/engine/multirig";
import { toWorldRigPose } from "@/engine/planeProjection";
import { getPlaneSideOffset } from "@/engine/planeSide";
import type { PreparedSegment } from "@/engine/sequence";
import type { MultiRigSequence, PlaneId, Vec3 } from "@/engine/types";
import { compilePatternSource } from "@/patterns/patternAdapters";
import type { PatternSource } from "@/patterns/types";
import { handPoint, TETHER } from "../poi-reach/reach";
import { sideSign, smoothstep, type Side } from "./staging";

export type PlaneSource = Exclude<PatternSource, { kind: "beat-graph" }>;

/** Where one hand and its poi want to be, before the arm's reach is taken into account. */
export interface PlaneTarget {
  readonly side: Side;
  readonly plane: PlaneId;
  /** Centre of the hand's circle. */
  readonly centre: Vec3;
  /** Hand from that centre. */
  readonly offset: Vec3;
  /** Poi direction round the plane, in radians. */
  readonly phase: number;
  /** Which side of the hand's plane the poi is on. 1 for A, -1 for B, 0 as it changes over. */
  readonly beside: number;
  readonly tether: number;
}

/**
 * The beat graphs turn a poi once a second, which is a comfortable pace to watch and to spin. Saved
 * patterns count time in their own units, often three to five turns to a unit.
 */
const TURNS_PER_SECOND = 1;
/** Average hand speed on a big circle, about one metre a second. The beat graphs' hands move at 1.4. */
const HAND_SPEED = 1.8;
/** Largest hand circle. Relaxed arms cannot follow anything bigger all the way round. */
const HAND_CIRCLE = 1;
/** How far in front of the shoulder the smallest wheel and horizontal circles are held. */
const HOLD = 1.1;
/** The largest when both hands go back together. The chest can only open to one of them. */
const SHARED_CIRCLE = 0.4;
/** Seconds to ease between planes on either side of a change. */
const CHANGEOVER = 0.5;

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const mix = (a: Vec3, b: Vec3, t: number): Vec3 => ({
  x: lerp(a.x, b.x, t),
  y: lerp(a.y, b.y, t),
  z: lerp(a.z, b.z, t)
});
export const distance = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/** Average of a value over a track. */
function average(segments: readonly PreparedSegment[], value: (s: PreparedSegment) => number) {
  let sum = 0;
  let time = 0;
  for (const segment of segments) {
    sum += value(segment) * segment.durationUnits;
    time += segment.durationUnits;
  }
  return sum / time;
}

/** Radians a unit, on average. */
function turning({ driver }: PreparedSegment["hand"] | PreparedSegment["head"]) {
  if (driver.kind === "circle") return Math.abs(driver.omega);
  if (driver.kind === "pendulum") return 4 * driver.amplitudeRad * driver.cyclesPerUnit;
  return 0;
}

/** Outside the arm on the wheel, in front of it on the wall and above it on the floor. */
const usualSide = (plane: PlaneId, side: Side) => (plane === "wheel" ? sideSign(side) : 1);

function closes(segments: readonly PreparedSegment[]) {
  const last = segments.at(-1)!;
  const a = toWorldRigPose(evalSegment(segments[0], 0), segments[0].planeId);
  const b = toWorldRigPose(evalSegment(last, last.durationUnits), last.planeId);
  return (
    distance(a.handPosition, b.handPosition) < 1e-6 &&
    distance(a.headPosition, b.headPosition) < 1e-6
  );
}

/** A common period for tracks that repeat at their own rates, or the longest track if there is none. */
function commonPeriod(periods: readonly number[]) {
  const longest = Math.max(...periods);
  for (let n = 1; n <= 32; n++) {
    const fits = periods.every((period) => {
      const repeats = (n * longest) / period;
      return Math.abs(repeats - Math.round(repeats)) < 1e-8 && repeats <= 256;
    });
    if (fits) return { units: n * longest, aligned: true };
  }
  return { units: longest, aligned: false };
}

/** The plane a whole pattern stays on, or null when it uses several. */
export function onlyPlane(sequence: MultiRigSequence): PlaneId | null {
  const planes = new Set(
    sequence.rigs.flatMap((rig) => rig.sequence.segments.map((s) => s.planeId ?? "wall"))
  );
  return planes.size === 1 ? [...planes][0] : null;
}

/**
 * Reads a stall graph or an authored pattern as hand and poi targets on the reach lab's circles, at
 * the same pace and size as the beat graphs. All times are seconds. `move` puts a pattern that stays on
 * one plane onto another, and does nothing to one that uses several.
 */
export function planeMotion(source: PlaneSource, move: PlaneId | null = null) {
  const compiled = compilePatternSource(source);
  if (!compiled.ok) throw Error(compiled.message);
  const result = prepareMultiRigSequence(compiled.sequence);
  if (!result.ok) throw Error(result.errors.map((e) => e.code).join(", "));
  const { prepared } = result;
  const plane = onlyPlane(compiled.sequence);
  const moved = plane && move && move !== plane ? move : null;
  const planeOf = (segment: PreparedSegment) => moved ?? segment.planeId;
  const poiSide = (segment: PreparedSegment, side: Side) => {
    const usual = usualSide(planeOf(segment), side);
    if (!segment.planeSide) return usual;
    // A side means something different on each plane, so a moved pattern only keeps its changes of side.
    return getPlaneSideOffset(segment.planeSide) * (moved ? usual : 1);
  };
  const tracks = prepared.rigs.map(({ rigId, prepared: { segments, totalDuration } }) => {
    if (rigId !== "left" && rigId !== "right") throw Error("Expected a left or right hand");
    return { side: rigId as Side, segments, totalDuration };
  });
  const { units, aligned } = commonPeriod(tracks.map((t) => t.totalDuration));

  // One size for the whole pattern. The longest tether is a real one, unless the hands would then
  // need a circle that is too big. A hand and poi of equal radius stay equal, as isolations need.
  let handRadius = 0;
  let headRadius = 0;
  let together = 0;
  for (let i = 0; i < 480; i++) {
    const at = evalPreparedMultiRigSequenceAt(prepared, (units * i) / 480);
    if (!at.ok) throw Error(at.reason);
    const back = tracks.map(({ side, segments }) => {
      const { pose, segmentIndex } = at.poses[side];
      handRadius = Math.max(handRadius, pose.handPose.radius);
      headRadius = Math.max(headRadius, pose.headPose.radius);
      return -toWorldRigPose(pose, planeOf(segments[segmentIndex])).handPosition.z;
    });
    if (back.length === 2) together = Math.max(together, Math.min(...back));
  }
  const tetherScale = TETHER / (headRadius || 1);
  const largest = lerp(
    HAND_CIRCLE,
    SHARED_CIRCLE,
    smoothstep(together / (handRadius || 1), 0.1, 0.6)
  );
  const handScale = Math.min(tetherScale, largest / (handRadius || 1));

  const poiTurns = Math.max(
    ...tracks.map((t) => average(t.segments, (s) => turning(s.head)) / (2 * Math.PI))
  );
  const handSpeed = Math.max(
    ...tracks.map((t) => average(t.segments, (s) => turning(s.hand) * s.hand.startPose.radius))
  );
  // Units a second. A pattern that is already slow keeps its own pace.
  const pace = Math.min(
    1,
    TURNS_PER_SECOND / (poiTurns || 1),
    HAND_SPEED / (handSpeed * handScale || 1)
  );
  const duration = units / pace;

  const centre = (plane: PlaneId, side: Side): Vec3 => {
    const middle = handPoint({ plane, angle: 0 }, side, 0);
    // Two hands on the wall share its plane. Side by side they do not land on one another.
    if (plane === "wall")
      return tracks.length === 2 ? { ...middle, x: 0.1 * sideSign(side) } : middle;
    // Full circles go round the shoulder. Small ones are held out in front, where the elbow has room.
    return { ...middle, z: middle.z + HOLD * (1 - handRadius * handScale) };
  };

  const ticks = new Set<number>();
  for (const { segments, totalDuration } of tracks)
    for (let start = 0; start < units - 1e-9; start += totalDuration)
      for (const { startUnit } of segments)
        if (start + startUnit > 0 && start + startUnit < units)
          ticks.add(Number(((start + startUnit) / pace).toFixed(6)));

  function sample(time: number): PlaneTarget[] {
    const at = evalPreparedMultiRigSequenceAt(prepared, (time * pace) % units);
    if (!at.ok) throw Error(at.reason);
    return tracks.map(({ side, segments }) => {
      const { pose, segmentIndex: i, tLocal } = at.poses[side];
      const segment = segments[i];
      const planeId = planeOf(segment);
      const { x, y, z } = toWorldRigPose(pose, planeId).handPosition;
      const window = Math.min(segment.durationUnits / 2, CHANGEOVER * pace);
      // The two circles do not quite meet, so the hand crosses over halfway between them.
      const own = centre(planeId, side);
      let middle = own;
      let beside = poiSide(segment, side);
      for (const [neighbour, away] of [
        [segments.at(i - 1)!, tLocal],
        [segments[(i + 1) % segments.length], segment.durationUnits - tLocal]
      ] as const) {
        const settled = smoothstep(away, 0, window);
        const beyond = planeOf(neighbour);
        if (beyond !== planeId) middle = mix(mix(own, centre(beyond, side), 0.5), middle, settled);
        if (beyond !== planeId || poiSide(neighbour, side) !== poiSide(segment, side))
          beside *= settled;
      }
      return {
        side,
        plane: planeId,
        centre: middle,
        offset: { x: x * handScale, y: y * handScale, z: z * handScale },
        phase: pose.headPose.phaseAbs,
        beside,
        tether: pose.headPose.radius * tetherScale
      };
    });
  }

  const warnings = [...compiled.diagnostics];
  if (!aligned || tracks.some((t) => !closes(t.segments)))
    warnings.push("This pattern does not close · it jumps back on repeat");
  return {
    duration,
    pace,
    plane,
    sample,
    warnings,
    hands: tracks.map((t) => t.side),
    ticks: [...ticks].sort((a, b) => a - b)
  };
}
