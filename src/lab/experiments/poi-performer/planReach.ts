import { Vector3 } from "three";
import { getPlaneNormal } from "@/engine/planeProjection";
import type { Vec3 } from "@/engine/types";
import {
  ARM,
  SHOULDER_WIDTH,
  armStrain,
  relaxedHold,
  shoulderAt,
  toChest,
  wallStrain
} from "../poi-reach/reach";
import {
  planLanes,
  planeMotion,
  scaledPoint,
  type PlaneSource,
  type ReachTarget
} from "./planeMotion";
import { sideSign, smoothstep, type Staging, type Side } from "./staging";

const rad = Math.PI / 180;
const angles = Array.from({ length: 39 }, (_, i) => (i - 19) * 4);

// Allow for the socket sinking as the pelvis turns, and rising with a high
// reach. Keep a margin for clavicle glide and a soft elbow on the real VRM.
function socketAt(hand: Vec3, side: Side, turn: number) {
  const socket = shoulderAt(side, turn);
  const lift =
    0.037 + 0.064 * smoothstep((hand.y - socket.y) / ARM, 0.1, 1) - 0.054 * (turn * rad) ** 2;
  return { ...socket, y: socket.y + lift };
}
function distance(hand: Vec3, side: Side, turn: number) {
  const socket = socketAt(hand, side, turn);
  return Math.hypot(hand.x - socket.x, hand.y - socket.y, hand.z - socket.z);
}
const reach = ARM * 0.94;

// Measured upper arm and elbow-to-grip lengths on NeutralPerformer.
const upper = 0.508;
const lower = 0.621;
function elbowCircle(d: number) {
  const along = (upper ** 2 - lower ** 2 + d * d) / (2 * d);
  return { along, radius: Math.sqrt(Math.max(0, upper ** 2 - along ** 2)) };
}

const shoulderHeight = shoulderAt("left", 0).y;
function effort(frame: ReachTarget[], turn: number, scale: number) {
  let cost = 0.12 * Math.abs(turn / 90) + Math.max(0, (Math.abs(turn) - 58) / 35) ** 2;
  let opening = 0;
  for (const target of frame) {
    const { side, centre, displacement } = target;
    const hand = scaledPoint(centre, displacement, scale);
    // Start opening with the back reach even before reach limits force
    // it. On a stacked crossing, bring the low arm's shoulder forward.
    const sign = sideSign(side);
    const cross = Math.max(0, -sign * displacement.x);
    const stacked = smoothstep(Math.abs(centre.y - shoulderHeight), 0, 0.04);
    const lead = stacked * cross * 46 * Math.tanh((hand.y - shoulderHeight) * 3);
    if (target.outerWall) opening -= sign * 40 * cross;
    opening += sign * (Math.max(0, -displacement.z) * 68 + lead);
    const arm = armStrain(hand, side, turn, 1);
    const wall = wallStrain(target, hand, side, turn);
    cost += Math.max(0, arm.amount + 0.4) ** 2;
    cost += 8 * Math.max(0, wall?.amount ?? 0) ** 2;
    const d = distance(hand, side, turn);
    cost += 18 * Math.max(0, d - reach) ** 2;
    cost += 100 * Math.max(0, 0.32 - d) ** 2;
    cost += 10 * Math.max(0, -toChest(hand, turn).z - 0.35) ** 2;
  }
  return cost + Math.min(1, Math.abs(opening) / 12) * ((turn - opening) / 29) ** 2;
}

// Minimise effort plus the cost of moving between poses. One free pass
// chooses a seam pose, then a second pass fixes that pose at both ends.
function cyclicPath(costs: number[][], change: (i: number, k: number, j: number) => number) {
  function solve(start?: number) {
    let last = costs[0].map((cost, j) => (start === undefined || j === start ? cost : Infinity));
    const previous = costs.map(() => new Uint8Array(costs[0].length));
    for (let i = 1; i < costs.length; i++) {
      last = costs[i].map((cost, j) => {
        let best = Infinity;
        for (let k = 0; k < last.length; k++) {
          const candidate = last[k] + change(i, k, j);
          if (candidate < best) {
            best = candidate;
            previous[i][j] = k;
          }
        }
        return cost + best;
      });
    }
    if (start !== undefined) last = last.map((cost, j) => cost + change(0, j, start));
    let j = last.indexOf(Math.min(...last));
    const path = new Int32Array(costs.length);
    for (let i = costs.length - 1; i >= 0; i--) {
      path[i] = j;
      j = previous[i][j];
    }
    return path;
  }
  return solve(solve()[0]);
}

// Periodic low pass and cubic interpolation on body cues only.
function curve(values: number[], duration: number, passes: number) {
  const rate = values.length / duration;
  let turns = values;
  const n = turns.length;
  const at = (i: number) => turns[(i + n) % n];
  // Round the angular velocity changes across the seam. The hand and head
  // still come straight from the evaluator at the requested instant.
  for (let pass = 0; pass < passes; pass++)
    turns = turns.map((a, i) => (at(i - 1) + 2 * a + at(i + 1)) / 4);
  return (time: number) => {
    const p = time * rate;
    const i = Math.floor(p),
      t = p - i;
    return (
      ((1 - t) ** 3 * at(i - 1) +
        (3 * t ** 3 - 6 * t * t + 4) * at(i) +
        (-3 * t ** 3 + 3 * t * t + 3 * t + 1) * at(i + 1) +
        t ** 3 * at(i + 2)) /
      6
    );
  };
}

function chestPath(frames: ReachTarget[][], duration: number, scale: number) {
  const costs = frames.map((frame) => angles.map((turn) => effort(frame, turn, scale)));
  const rate = frames.length / duration;
  const change = angles.map((a) => angles.map((b) => (((a - b) * rate) / 1200) ** 2));
  const path = cyclicPath(costs, (_, k, j) => change[k][j]);
  return curve(
    Array.from(path, (j) => angles[j]),
    duration,
    6
  );
}

// Near a folded arm the hanging direction can line up with the grip ray.
// Choose a continuous direction on the elbow circle instead of letting the
// projection onto that circle flip through 180 degrees.
function elbowPath(
  frames: ReachTarget[][],
  duration: number,
  track: number,
  scale: number,
  turnAt: (time: number) => number
) {
  const rings = frames.map((frame, i) => {
    const { side, centre, displacement } = frame[track];
    const hand = scaledPoint(centre, displacement, scale);
    const turn = turnAt((i * duration) / frames.length);
    const socket = socketAt(hand, side, turn);
    const local = toChest(scaledPoint(hand, socket, -1), turn);
    const ray = new Vector3(sideSign(side) * local.x, local.y, local.z);
    const d = Math.max(0.115, ray.length());
    ray.normalize();
    const { elbow } = relaxedHold(toChest(hand, turn), false);
    const preferred = new Vector3(elbow.x, elbow.y, elbow.z);
    const u = (Math.abs(ray.y) < 0.9 ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0))
      .projectOnPlane(ray)
      .normalize();
    const v = new Vector3().crossVectors(ray, u);
    const { along, radius } = elbowCircle(d);
    // Keep the upper elbow up while the other grip slips underneath.
    // It needs the most room when that hand is heading around the ribs.
    const passing = frame.some((other) => other !== frame[track] && other.displacement.z < -0.01);
    const over =
      smoothstep(centre.y - shoulderHeight, 0, 0.1) *
      smoothstep(-sideSign(side) * hand.x, -0.25, 0.32);
    return Array.from({ length: 24 }, (_, k) => {
      const a = (2 * Math.PI * k) / 24;
      const pole = u.clone().multiplyScalar(Math.cos(a)).addScaledVector(v, Math.sin(a));
      const z = ray.z * along + radius * pole.z;
      // Fade the required forward clearance towards the outside of
      // the rib cage, so the elbows can still hang beside the body.
      const x = SHOULDER_WIDTH + ray.x * along + radius * pole.x;
      const front = (frame[track].outerWall ? 0.64 : 0.415) * (1 - smoothstep(x, 0.15, 0.46));
      const clearance = smoothstep(local.z, -0.1, 0.32) * Math.max(0, front - z);
      const ribs = Math.max(0, 0.47 - Math.hypot(x, z * 1.4));
      const outside = (1 - smoothstep(local.z, -0.32, 0.05)) * Math.max(0, 0.46 - x);
      const drop = Math.max(0, 0.045 - ray.y * along - radius * pole.y);
      return {
        pole,
        cost:
          1 -
          pole.dot(preferred) +
          90 * Math.max(0, -z - 0.13) ** 2 +
          90 * clearance ** 2 +
          150 * (ribs ** 2 + outside ** 2) +
          over * (passing ? 90 : 10) * drop ** 2
      };
    });
  });
  const path = cyclicPath(
    rings.map((r) => r.map((c) => c.cost)),
    (i, k, j) => {
      const before = rings.at(i - 1)![k].pole;
      return before.distanceToSquared(rings[i][j].pole) * 4;
    }
  );
  const component = (key: "x" | "y" | "z") =>
    curve(
      rings.map((ring, i) => ring[path[i]].pole[key]),
      duration,
      3
    );
  const x = component("x"),
    y = component("y"),
    z = component("z");
  return (time: number) => ({ x: x(time), y: y(time), z: z(time) });
}

// Estimate the forearm from the same pole and elbow circle used in planning.
// A folding poi must pass the slanted forearm on its authored side.
function clearForearm(target: ReachTarget, hand: Vec3, turn: number, pole: Vec3) {
  const { side, cord, plane } = target;
  const normal = new Vector3().copy(getPlaneNormal(plane));
  const line = new Vector3().copy(cord);
  const length = line.length();
  const depth = line.dot(normal);
  if (!depth || !length) return cord;
  const s = sideSign(side);
  const socket = socketAt(hand, side, turn);
  const ray = new Vector3().copy(hand).sub(socket);
  const d = ray.length();
  const { along, radius } = elbowCircle(Math.max(0.115, d));
  const bend = new Vector3(s * pole.x, pole.y, pole.z)
    .applyAxisAngle(new Vector3(0, 1, 0), turn * rad)
    .projectOnPlane(ray.normalize())
    .normalize();
  const arm = ray
    .multiplyScalar(along - d)
    .addScaledVector(bend, radius)
    .normalize();
  const slant = Math.sign(depth) * arm.dot(normal);
  if (slant <= -0.25) return cord;
  const out = line.projectOnPlane(normal).normalize();
  const alignment = arm.projectOnPlane(normal).dot(out) / Math.max(0.6, arm.length());
  const fold = smoothstep(alignment, 0.25, 0.94);
  const lean = Math.max(0, 0.18 + Math.asin(Math.min(1, slant))) * fold;
  const angle = Math.min(
    1.37,
    Math.asin(Math.abs(depth) / length) + lean * smoothstep(Math.abs(depth) / length, 0, 0.24)
  );
  return out
    .multiplyScalar(length * Math.cos(angle))
    .addScaledVector(normal, Math.sign(depth) * length * Math.sin(angle));
}

export function planReach(source: PlaneSource) {
  const motion = planeMotion(source);
  const { duration, frequency, ticks, keys } = motion;
  const count = Math.max(32, Math.ceil(duration * Math.max(40, 32 * frequency)));
  if (count > 12000) throw Error("Pattern too long or fast for the performer");
  const frames = Array.from({ length: count }, (_, i) => motion.sample((duration * i) / count));
  const place = planLanes(frames);
  frames.forEach(place);
  const sample = (time: number) => place(motion.sample(time));
  const checkTimes = [
    ...Array.from({ length: 4 * count }, (_, i) => (duration * i) / (4 * count)),
    ...ticks,
    ...keys
  ];
  const checks = checkTimes.map((time) => ({ time, targets: sample(time) }));
  function fit(turnAt: (time: number) => number) {
    let scale = 1;
    for (const { time, targets } of checks) {
      const turn = turnAt(time);
      for (const { centre, displacement, side } of targets) {
        const fits = (s: number) => {
          const hand = scaledPoint(centre, displacement, s);
          const d = distance(hand, side, turn);
          if (d > reach) return false;
          // If even the most forward elbow would be behind the back,
          // shorten the entire pattern instead of locking out this arm.
          const z = toChest(hand, turn).z;
          if (z >= -0.35) return true;
          const { along, radius } = elbowCircle(d);
          const forward = radius * Math.sqrt(Math.max(0, 1 - (z / d) ** 2));
          return (z / d) * along + forward >= -0.16;
        };
        if (fits(scale)) continue;
        let low = 0,
          high = scale;
        for (let i = 0; i < 18; i++) {
          const mid = (low + high) / 2;
          if (fits(mid)) low = mid;
          else high = mid;
        }
        scale = low;
      }
    }
    return scale;
  }
  let turnAt = chestPath(frames, duration, 1);
  let scale = fit(turnAt);
  if (scale < 0.99) {
    // Reconsider posture at the fitted size, so a single oversized reach
    // does not leave the whole loop working harder than necessary.
    turnAt = chestPath(frames, duration, scale);
    scale = fit(turnAt);
  }
  const elbows = motion.hands.map((_, i) => elbowPath(frames, duration, i, scale, turnAt));
  function pose(time: number): Staging {
    const turn = turnAt(time % duration);
    const arms: Staging["arms"] = {};
    for (const [i, target] of sample(time).entries()) {
      const { side, centre, displacement } = target;
      const elbow = elbows[i](time % duration);
      const hand = scaledPoint(centre, displacement, scale);
      arms[side] = {
        hand,
        head: scaledPoint(hand, clearForearm(target, hand, turn, elbow), scale),
        hold: { ...relaxedHold(toChest(hand, turn), false), elbow },
        route: 1,
        across: 0,
        height: 0,
        stack: 0
      };
    }
    return { arms, yaw: turn * rad, beat: 0 };
  }
  // Frame the whole loop once, including the outside of each poi circle.
  // Each cord can sweep a full radius between the sampled hand positions.
  let radius = 0.9,
    top = 1,
    bottom = -2.45;
  for (const { targets } of checks)
    for (const { centre, displacement, cord } of targets) {
      const hand = scaledPoint(centre, displacement, scale);
      const length = scale * Math.hypot(cord.x, cord.y, cord.z);
      radius = Math.max(radius, Math.hypot(hand.x, hand.z) + length);
      top = Math.max(top, hand.y + length);
      bottom = Math.min(bottom, hand.y - length);
    }
  return {
    duration,
    pose,
    scale,
    ticks,
    hands: motion.hands,
    warnings: motion.warnings,
    bounds: { radius, top, bottom }
  };
}
