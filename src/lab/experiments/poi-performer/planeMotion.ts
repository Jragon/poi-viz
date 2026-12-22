import { evalSegment } from "@/engine/engine";
import { evalPreparedMultiRigSequenceAt, prepareMultiRigSequence } from "@/engine/multirig";
import { embedPlanePoint, getPlaneNormal, toWorldRigPose } from "@/engine/planeProjection";
import { getPlaneSideOffset } from "@/engine/planeSide";
import type { PreparedSegment } from "@/engine/sequence";
import type { PlaneId, Vec3 } from "@/engine/types";
import { compilePatternSource } from "@/patterns/patternAdapters";
import type { PatternSource } from "@/patterns/types";
import { handPoint, POI_OFFSET, SHOULDER_WIDTH } from "../poi-reach/reach";
import { sideSign, smoothstep, type Side } from "./staging";

export type PlaneSource = Exclude<PatternSource, { kind: "beat-graph" }>;
export interface ReachTarget {
  side: Side;
  plane: PlaneId;
  centre: Vec3;
  displacement: Vec3;
  cord: Vec3;
  outerWall: boolean;
}

export function scaledPoint(origin: Vec3, offset: Vec3, scale: number): Vec3 {
  return {
    x: origin.x + offset.x * scale,
    y: origin.y + offset.y * scale,
    z: origin.z + offset.z * scale
  };
}

// Each plane pins one coordinate. The other two can move the centre
// within the plane, with the same offset on both sides of every join.
// Wall and wheel circles keep fixed centres throughout a single-plane loop.
function placement(
  side: Side,
  segments: readonly PreparedSegment[],
  paired: boolean,
  shared?: PlaneId
) {
  const anchor = (plane: PlaneId) => handPoint({ plane, angle: 0 }, side, 0);
  const uses = (plane: PlaneId) => segments.some((s) => s.planeId === plane);
  const s = sideSign(side);
  const shoulder = anchor("wall").y;
  // A horizontal run still needs to get around the ribs when one of
  // the vertical planes isn't in the graph.
  const around = uses("floor") && (paired || uses("wall") || uses("wheel"));
  const wheel = uses("wheel") || around ? anchor("wheel").x : 0;
  const wall = uses("wall") || around ? anchor("wall").z : 0;
  const level = anchor("floor").y + (shared === "floor" ? 0.15 * s : 0);
  // Carry the upper hand over the lower one through the whole horizontal
  // passage. Pick its height once, including runs crossing the loop seam.
  const heights = segments.map(() => shoulder);
  const firstVertical = segments.findIndex((s) => s.planeId !== "floor");
  let height = level;
  for (let i = 1; i <= segments.length; i++) {
    const j = (firstVertical + i) % segments.length;
    if (segments[j].planeId !== "floor") continue;
    const prev = segments.at(j - 1)!;
    if (paired && prev.planeId !== "floor") {
      const before = Math.min(0.05, prev.durationUnits / 2);
      const entry = evalSegment(prev, prev.durationUnits - before).handPose;
      const up = Math.sin(entry.phaseAbs);
      height = shoulder + 0.11 * (Math.abs(up) < 1e-6 ? s : Math.sign(up));
    }
    heights[j] = height;
  }
  return (index: number, local: number, point: Vec3) => {
    const segment = segments[index];
    let y = heights[index];
    if (segment.planeId !== "floor") {
      const from = heights.at(index - 1)!;
      const to = heights[(index + 1) % segments.length];
      y = from + (to - from) * smoothstep(local / segment.durationUnits, 0, 1);
    }
    // Shed wall depth on the way to F/B. Release it earlier going
    // forward, where it would otherwise add to the length of the arm.
    const depth = 1 - Math.min(1, point.z ** 2);
    const out = Math.max(0, s * point.x);
    const lateral = shared === "wall" ? s * 0.14 : wheel * (1 - 0.36 * Math.min(1, out ** 2));

    // A crossed horizontal arc going back needs to pass *around* the
    // ribs. The product peaks halfway through a quarter circle, and
    // vanishes at both cardinals. These offsets stay in the floor plane.
    const inward = Math.max(0, -s * point.x);
    const back = Math.max(0, -point.z);
    const sweep = wheel && wall ? Math.min(1, 2 * inward * back) : 0;
    return {
      x: lateral + s * 0.88 * sweep,
      y,
      z: wall * (point.z > 0 ? depth ** 2 : depth) + 0.8 * sweep
    };
  };
}

function beside(segment: PreparedSegment, side: Side) {
  if (segment.planeSide) return getPlaneSideOffset(segment.planeSide);
  return segment.planeId === "wheel" ? sideSign(side) : 1;
}

// At a switch the tether passes through the shared axis. Only the
// perpendicular component eases. Never blur the phase or the grip path.
function cordAt(
  segments: readonly PreparedSegment[],
  side: Side,
  index: number,
  local: number,
  phase: number,
  length: number
) {
  const segment = segments[index];
  const plane = segment.planeId;
  const sign = beside(segment, side);
  const window = Math.min(0.08, segment.durationUnits / 2);
  function ease(neighbour: PreparedSegment, time: number) {
    return neighbour.planeId === plane && beside(neighbour, side) === sign
      ? 1
      : smoothstep(time, 0, window);
  }
  const depth =
    sign *
    Math.min(POI_OFFSET, length * 0.24) *
    ease(segments.at(index - 1)!, local) *
    ease(segments[(index + 1) % segments.length], segment.durationUnits - local);
  const radius = Math.sqrt(Math.max(0, length ** 2 - depth ** 2));
  return scaledPoint(
    embedPlanePoint(plane, { x: radius * Math.cos(phase), y: radius * Math.sin(phase) }),
    getPlaneNormal(plane),
    depth
  );
}

function closes(segments: readonly PreparedSegment[]) {
  const first = segments[0],
    last = segments.at(-1)!;
  const a = toWorldRigPose(evalSegment(first, 0), first.planeId);
  const b = toWorldRigPose(evalSegment(last, last.durationUnits), last.planeId);
  return (["handPosition", "headPosition"] as const).every((key) => {
    const delta = scaledPoint(a[key], b[key], -1);
    return Math.hypot(delta.x, delta.y, delta.z) < 1e-6;
  });
}

export function planeMotion(source: PlaneSource) {
  const compiled = compilePatternSource(source);
  if (!compiled.ok) throw Error(compiled.message);
  const result = prepareMultiRigSequence(compiled.sequence);
  if (!result.ok) throw Error(result.errors.map((e) => e.code).join(", "));
  const { prepared } = result;
  const planes = new Set(prepared.rigs.flatMap((r) => r.prepared.segments.map((s) => s.planeId)));
  const paired = prepared.rigs.length === 2;
  const shared = paired && planes.size === 1 ? [...planes][0] : undefined;
  const tracks = prepared.rigs.map(({ rigId, prepared: { segments, totalDuration } }) => {
    if (rigId !== "left" && rigId !== "right") throw Error("Expected a left or right hand");
    const side: Side = rigId;
    return { side, segments, totalDuration, place: placement(side, segments, paired, shared) };
  });
  const threePlanePair =
    paired && tracks.every(({ segments }) => new Set(segments.map((s) => s.planeId)).size === 3);
  // Independent tracks wrap at their own durations. Seek a short common
  // period, otherwise make the source reset explicit.
  const longest = prepared.maxSequenceDuration;
  let duration = longest;
  const aligned = (period: number) =>
    tracks.every(({ totalDuration }) => {
      const repeats = period / totalDuration;
      return Math.abs(repeats - Math.round(repeats)) < 1e-8 && repeats <= 256;
    });
  for (let n = 2; n <= 32 && !aligned(duration); n++) duration = longest * n;
  if (!aligned(duration)) duration = longest;
  const warnings = [...compiled.diagnostics];
  if (!aligned(duration) || tracks.some((t) => !closes(t.segments)))
    warnings.push("Source does not close · resets on repeat");
  const ticks = new Set<number>();
  const keys = new Set<number>();
  let frequency = 0;
  for (const { segments, totalDuration } of tracks) {
    const repeats = Math.ceil(duration / totalDuration);
    if (repeats > 256) throw Error("Too many repeats for the performer");
    for (let n = 0; n < repeats; n++)
      for (const segment of segments) {
        const time = n * totalDuration + segment.startUnit;
        if (time >= duration) continue;
        if (time > 0) ticks.add(time);
        const head = segment.head.driver;
        if (head.kind === "circle")
          for (const key of head.radiusProfile?.keys ?? []) keys.add(time + key.t);
        const driver = segment.hand.driver;
        if (driver.kind === "circle") {
          frequency = Math.max(frequency, Math.abs(driver.omega) / (2 * Math.PI));
          for (const key of driver.radiusProfile?.keys ?? []) keys.add(time + key.t);
        } else if (driver.kind === "pendulum")
          frequency = Math.max(frequency, driver.cyclesPerUnit * 3);
      }
  }
  function sample(time: number): ReachTarget[] {
    const result = evalPreparedMultiRigSequenceAt(prepared, time % duration);
    if (!result.ok) throw Error(result.reason);
    const targets = tracks.map(({ side, segments, place }) => {
      const { pose, planeId, segmentIndex, tLocal } = result.poses[side];
      const displacement = toWorldRigPose(pose, planeId).handPosition;
      return {
        side,
        plane: planeId,
        outerWall: false,
        centre: place(segmentIndex, tLocal, displacement),
        displacement,
        cord: cordAt(
          segments,
          side,
          segmentIndex,
          tLocal,
          pose.headPose.phaseAbs,
          pose.headPose.radius
        )
      };
    });
    // Opposing front/back stalls open the shoulder line. Let both
    // grips use that extra travel, easing to zero at a wall transfer.
    if (threePlanePair) {
      const opposite = -targets[0].displacement.z * targets[1].displacement.z;
      const travel = SHOULDER_WIDTH * 0.8 * smoothstep(opposite, 0, 1);
      for (const target of targets) target.centre.z += Math.sign(target.displacement.z) * travel;
    }
    return targets;
  }
  return {
    duration,
    sample,
    warnings,
    hands: tracks.map((t) => t.side),
    ticks: [...ticks].sort((a, b) => a - b),
    keys: [...keys],
    frequency
  };
}

// Pick lanes once for the loop. A fixed depth difference lets the hands
// exchange sides on the wall without either forearm cutting through the other.
// When both arms reach back, the chest cannot turn towards both shoulders.
export function planLanes(frames: ReachTarget[][]) {
  const together = ([a, b]: ReachTarget[]) =>
    b ? smoothstep(Math.min(-a.displacement.z, -b.displacement.z), 0, 1) : 0;
  const width = Math.max(...frames.map(together));
  const layered = frames.some(
    ([a, b]) =>
      b &&
      a.plane === "wall" &&
      b.plane === "wall" &&
      -sideSign(a.side) * a.displacement.x > 0.25 &&
      -sideSign(b.side) * b.displacement.x > 0.25 &&
      Math.abs(a.centre.y + a.displacement.y - b.centre.y - b.displacement.y) < 0.16
  );
  return (targets: ReachTarget[]) => {
    for (const target of targets) {
      const spread = width * (1 - smoothstep(Math.abs(target.displacement.x), 0, 1));
      target.centre.x += sideSign(target.side) * 0.4 * spread;
      if (layered && target.side === "right") {
        target.outerWall = target.plane === "wall";
        target.centre.z += 0.26 * (1 - smoothstep(Math.abs(target.displacement.z), 0, 1));
      }
    }
    return targets;
  };
}
