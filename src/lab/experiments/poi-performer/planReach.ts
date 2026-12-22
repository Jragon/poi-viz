import type { PlaneId, Vec3 } from "@/engine/types";
import {
  armStrain,
  reachAlong,
  relaxedHold,
  shoulderAt,
  SHOULDER_WIDTH,
  tether,
  toChest,
  twistStrain
} from "../poi-reach/reach";
import { distance, planeMotion, type PlaneSource, type PlaneTarget } from "./planeMotion";
import {
  sideSign,
  sides,
  smoothLoop,
  smoothstep,
  type Side,
  type StagedArm,
  type Staging
} from "./staging";

/**
 * Plays a pattern on the planes with the body the reach lab poses. The hands keep to its circles, the
 * chest opens by its comfort scores and the arms hang by its relaxed hold. The one difference is that
 * the whole loop is known, so the chest is planned ahead and never has to change its mind.
 */

const RATE = 60;
const TURN_STEP = 4;
const TURNS = Array.from({ length: 51 }, (_, i) => (i - 25) * TURN_STEP);
/** Seconds of blur. The body is heavier than the hands. */
const HAND_SMOOTHING = 0.09;
const BODY_SMOOTHING = 0.2;
/** How far apart two arms pass, each way from where they would meet. */
const LAYER = 0.12;
/** How far in front of the middle of the chest a hand folds in, and the least time it takes. */
const FRONT = 0.42;
const FOLD = 0.9;
/** How far in front of the shoulders a hand on the far side goes. */
const CLEAR = 0.5;
/** The feet pivot to take what is left of a turn past this many degrees. */
const TWIST_BEFORE_PIVOT = 30;

const rad = Math.PI / 180;
const add = (a: Vec3, b: Vec3, scale = 1): Vec3 => ({
  x: a.x + b.x * scale,
  y: a.y + b.y * scale,
  z: a.z + b.z * scale
});

/** 1 for a hand over on the other arm's side of the body. */
const crossed = (hand: Vec3, side: Side) => smoothstep(-sideSign(side) * hand.x, -0.2, 0.3);

/**
 * Two arms cannot share a place. The one that comes from above stays above until they part. Every
 * meeting is settled once, so the order does not depend on how the timeline is scrubbed.
 */
function layerArms(frames: readonly PlaneTarget[][]): number[] {
  const count = frames.length;
  const at = (i: number) => {
    const targets = frames[((i % count) + count) % count];
    return targets.map(({ centre, offset }) => add(centre, offset));
  };
  const meeting = frames.map((targets, i) => {
    if (targets.length < 2) return 0;
    const [a, b] = at(i);
    const level = 1 - smoothstep(Math.abs(a.y - b.y), 0.25, 0.7);
    const both = crossed(a, targets[0].side) * crossed(b, targets[1].side) * level;
    return Math.max(both, 1 - smoothstep(distance(a, b), 0.15, 0.55));
  });
  const order = new Array<number>(count).fill(0);
  const height = (i: number) => {
    const [a, b] = at(i);
    return a.y - b.y;
  };
  const start = meeting.findIndex((m, i) => m > 0 && !meeting.at(i - 1));
  // Hands that never part keep the left one on top throughout.
  if (start < 0) return meeting;
  for (let n = 0; n < count; n++) {
    const i = (start + n) % count;
    if (!meeting[i]) continue;
    const before = (i - 1 + count) % count;
    if (meeting[before] && n > 0) order[i] = order[before];
    else {
      const gap = height(i);
      order[i] = Math.abs(gap) < 0.05 ? 1 : Math.sign(gap);
    }
  }
  return meeting.map((m, i) => m * order[i]);
}

/** How uncomfortable the body is with the chest turned this far. The same scores as the reach lab. */
function effort(targets: readonly PlaneTarget[], points: readonly Vec3[], turn: number) {
  let cost = 0.12 * Math.abs(turn / 90);
  cost += Math.max(0, twistStrain(turn, { step: false, mobility: 1 }).amount + 0.2) ** 2;
  for (const [i, { side, centre, offset }] of targets.entries()) {
    const point = points[i];
    cost += Math.max(0, armStrain(point, side, turn, 1).amount + 0.4) ** 2;
    const local = toChest(point, turn);
    const out = sideSign(side) * local.x - SHOULDER_WIDTH;
    // On every plane, an arm that crosses over goes in front of the chest.
    cost += 8 * (smoothstep(-out, -0.4, 0) * Math.max(0, (0.3 - local.z) / 0.2)) ** 2;
    const radius = Math.hypot(offset.x, offset.y, offset.z);
    if (radius < 1e-6) continue;
    const way = { x: offset.x / radius, y: offset.y / radius, z: offset.z / radius };
    cost += 1.5 * Math.max(0, radius - reachAlong(centre, way, side, turn)) ** 2;
  }
  return cost;
}

/** The cheapest way round the loop: comfort at each moment, plus the cost of turning between them. */
function planChest(costs: readonly number[][]): number[] {
  const step = TURN_STEP * RATE;
  const move = TURNS.map((_, k) => ((k * step) / 300) ** 2);
  const solve = (start?: number) => {
    let last = costs[0].map((c, j) => (start === undefined || j === start ? c : Infinity));
    const from = costs.map(() => new Uint8Array(TURNS.length));
    for (let i = 1; i < costs.length; i++)
      last = costs[i].map((cost, j) => {
        let best = Infinity;
        for (let k = Math.max(0, j - 4); k < Math.min(TURNS.length, j + 5); k++) {
          const next = last[k] + move[Math.abs(k - j)];
          if (next < best) {
            best = next;
            from[i][j] = k;
          }
        }
        return cost + best;
      });
    if (start !== undefined) last = last.map((c, j) => c + move[Math.abs(j - start)]);
    let j = last.indexOf(Math.min(...last));
    const path = new Array<number>(costs.length);
    for (let i = costs.length - 1; i >= 0; i--) {
      path[i] = j;
      j = from[i][j];
    }
    return path;
  };
  // The first pass finds a good pose for the seam. The second starts and ends on it.
  return solve(solve()[0]).map((j) => TURNS[j]);
}

/** The smaller of two lengths, easing from one to the other. */
const softMin = (a: number, b: number) => (a + b - Math.sqrt((a - b) ** 2 + 0.004)) / 2;

/** Brings a hand in along its own circle's radius to where the arm runs out. */
function withinReach({ side, centre, offset }: PlaneTarget, turn: number): Vec3 {
  const radius = Math.hypot(offset.x, offset.y, offset.z);
  if (radius < 1e-6) return centre;
  const way = { x: offset.x / radius, y: offset.y / radius, z: offset.z / radius };
  return add(centre, way, Math.max(0, softMin(radius, reachAlong(centre, way, side, turn))));
}

/**
 * An arm across the chest has to go round it. A hand that is over on the far side reaches out in front,
 * and not as far across, so that the upper arm clears the ribs.
 */
function clearChest(point: Vec3, side: Side, turn: number): Vec3 {
  const { x, y, z } = toChest(point, turn);
  const over =
    smoothstep(-sideSign(side) * x, -0.05, 0.4) *
    (1 - smoothstep(y, 0.4, OVERHEAD)) *
    smoothstep(z, -0.1, 0.15);
  if (!over) return point;
  const clear = { x, y, z: z + over * Math.max(0, CLEAR - softMin(z, CLEAR)) };
  const shoulder = shoulderAt(side, 0);
  const far = distance(clear, shoulder);
  const near = far + (softMin(far, 1.02) - far) * over;
  const way = add(clear, shoulder, -1);
  return toChest(add(shoulder, way, near / far), -turn);
}

/** Degrees round the chest from straight ahead, positive towards the hand's own side. */
const around = (local: Vec3, side: Side) => Math.atan2(sideSign(side) * local.x, local.z) / rad;
/** Overhead there is nothing in the way. */
const OVERHEAD = 0.75;

/**
 * No arm can cross the body and then carry on round behind it. Where a circle asks for that, the hand
 * folds in and sweeps across the front instead, while the chest turns past it.
 */
function foldAcross(points: Vec3[], turns: readonly number[], side: Side): Vec3[] {
  const count = points.length;
  const wrap = (i: number) => ((i % count) + count) % count;
  const local = points.map((p, i) => toChest(p, turns[i]));
  // Positions behind the back, from just past fully crossed to just short of straight back.
  const behind = local.map((p) => {
    const turned = around(p, side);
    return p.y < OVERHEAD && Math.hypot(p.x, p.z) > 0.15 && (turned < -115 || turned > 170);
  });
  const result = [...points];
  const first = behind.findIndex((b, i) => b && !behind[wrap(i - 1)]);
  if (first < 0) return result;
  for (let n = 0; n < count; n++) {
    const start = wrap(first + n);
    if (!behind[start] || behind[wrap(start - 1)]) continue;
    let length = 1;
    while (behind[wrap(start + length)]) length++;
    const pad = Math.max(0.15 * RATE, (FOLD * RATE - length) / 2);
    const from = Math.floor(first + n - pad);
    const to = Math.ceil(first + n + length + pad);
    const a = local[wrap(from)];
    const b = local[wrap(to)];
    const [turnA, turnB] = [around(a, side), around(b, side)];
    const [farA, farB] = [Math.hypot(a.x, a.z), Math.hypot(b.x, b.z)];
    // A hand that comes back out the way it went in hardly folds at all.
    const sweep = Math.min(1, Math.abs(turnB - turnA) / 180);
    for (let i = from + 1; i < to; i++) {
      const u = (i - from) / (to - from);
      const t = u ** 3 * (u * (6 * u - 15) + 10);
      const turned = (turnA + (turnB - turnA) * t) * rad;
      const far = farA + (farB - farA) * t;
      const radius = far - Math.max(0, far - FRONT) * 0.8 * sweep * Math.sin(Math.PI * t) ** 2;
      const point = {
        x: sideSign(side) * radius * Math.sin(turned),
        y: a.y + (b.y - a.y) * t,
        z: radius * Math.cos(turned)
      };
      result[wrap(i)] = toChest(point, -turns[wrap(i)]);
    }
  }
  return result;
}

function smoothPath(points: readonly Vec3[], duration: number, smoothing: number) {
  const [x, y, z] = (["x", "y", "z"] as const).map((key) =>
    smoothLoop(
      points.map((p) => p[key]),
      duration,
      smoothing
    )
  );
  return (time: number): Vec3 => ({ x: x(time), y: y(time), z: z(time) });
}

/** Plans the whole loop up front, so a time always gives the same pose. `move` is as in `planeMotion`. */
export function planReach(source: PlaneSource, move: PlaneId | null = null) {
  const motion = planeMotion(source, move);
  const { duration, hands } = motion;
  const count = Math.max(48, Math.round(duration * RATE));
  if (count > 12000) throw Error("This pattern is too long for the performer");
  const frames = Array.from({ length: count }, (_, i) => motion.sample((duration * i) / count));
  const layers = layerArms(frames);
  const layered = frames.map((targets, i) =>
    targets.map((target, n) => {
      const up = (n ? -1 : 1) * layers[i] * LAYER;
      // The upper arm also passes a little further out, over the other elbow.
      const out = 0.06 * Math.abs(layers[i]) + 0.5 * up;
      const { centre } = target;
      return { ...target, centre: { x: centre.x, y: centre.y + up, z: centre.z + out } };
    })
  );
  const costs = layered.map((targets) => {
    const points = targets.map(({ centre, offset }) => add(centre, offset));
    return TURNS.map((turn) => effort(targets, points, turn));
  });
  const turnAt = smoothLoop(planChest(costs), duration, BODY_SMOOTHING);
  const times = frames.map((_, i) => (duration * i) / count);
  const tracks = hands.map((side, n) => {
    const turns = times.map(turnAt);
    const reached = layered.map((targets, i) =>
      clearChest(withinReach(targets[n], turns[i]), side, turns[i])
    );
    return { side, at: smoothPath(foldAcross(reached, turns, side), duration, HAND_SMOOTHING) };
  });

  function pose(time: number): Staging {
    const now = ((time % duration) + duration) % duration;
    const turn = turnAt(now);
    const targets = motion.sample(now);
    const arms: Partial<Record<Side, StagedArm>> = {};
    let beat = 0;
    for (const [n, { side, at }] of tracks.entries()) {
      const hand = at(now);
      const { plane, phase, beside, tether: length } = targets[n];
      const cord = tether(plane, phase / rad, beside, hand, shoulderAt(side, turn), length);
      beat = cord.y;
      arms[side] = {
        hand,
        head: add(hand, cord),
        hold: relaxedHold(toChest(hand, turn), side, false),
        route: 1,
        across: 0,
        height: 0,
        stack: 0
      };
    }
    const pivot = Math.sign(turn) * Math.max(0, Math.abs(turn) - TWIST_BEFORE_PIVOT) * rad;
    return { arms, yaw: turn * rad, beat, pivot };
  }

  // Frame the whole loop once, with room for a full poi circle round every hand position.
  const bounds = { radius: 0.9, top: 1, bottom: -2.45 };
  for (let i = 0; i < count; i++) {
    const { arms } = pose((duration * i) / count);
    for (const side of sides) {
      const arm = arms[side];
      if (!arm) continue;
      bounds.radius = Math.max(bounds.radius, Math.hypot(arm.head.x, arm.head.z));
      bounds.top = Math.max(bounds.top, arm.head.y);
      bounds.bottom = Math.min(bounds.bottom, arm.head.y);
    }
  }
  const { pace, plane, ticks, warnings } = motion;
  return { duration, pace, plane, pose, ticks, hands, warnings, bounds };
}
