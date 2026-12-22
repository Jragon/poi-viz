import type { Vec3 } from "@/engine/types";
import type { PerformerTargets, PoiTarget } from "./patterns";

/**
 * Lab-only pose cues between the compiled pattern and the avatar.
 *
 * A beat graph puts both hands on the same flat lanes and slides them straight through the body.
 * Staging bends that path around the torso (or head), turns the torso into a wrap, and gives two arms
 * that wrap on the same side slightly different heights. The result is then smoothed over the loop.
 * Clean movement comes first: crossed arms and cords may brush each other, as they do in life. Poi
 * phase, hand order and tether length never change.
 */

export type Side = "left" | "right";
export const sides = ["left", "right"] as const;
/** +X is the performer's right. */
export const sideSign = (side: Side) => (side === "right" ? 1 : -1);

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export function smoothstep(value: number, from: number, to: number) {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

const MAX_YAW = 0.62;
/** The shoulder joint, and how close a hand comes to it on its way past. */
const SHOULDER = { x: 0.37, y: 0.24, room: 0.36 };

/** Everything about an arm's pose except where the poi is in its circle. */
interface ArmCues {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** 0 on the hand's own side, 1 fully wrapped across the body. */
  readonly across: number;
  /** 0 on the low lane, 1 on the high lane. */
  readonly height: number;
  /** +1 in front of the body, −1 behind it. */
  readonly route: number;
  /** Up to +1 for the later and outer of two crossed arms, down to −1 for the first one. */
  readonly stack: number;
}

/** How much of its full length a straight arm uses. The rest is slack, about 20 degrees at the elbow. */
export const STRAIGHT = 0.985;

/** Sets how an arm is held directly, instead of leaving it to the wrap cues. */
export interface ArmHold {
  /** Which way the elbow points, in the turned chest: out to the arm's own side, up, forward. */
  readonly elbow: Vec3;
  /** Radians the shoulder rises, or sinks when negative. */
  readonly lift: number;
  /** Radians the shoulder blade slides forward, or back when negative. */
  readonly slide: number;
  /** Keep the arm at its long, straight length, pointing at the hand target. */
  readonly straight: boolean;
}

export interface StagedArm extends Omit<ArmCues, "x" | "y" | "z"> {
  readonly hand: Vec3;
  readonly head: Vec3;
  readonly hold?: ArmHold;
}

export interface Staging {
  /** Vertical beat cue for the pelvis, independent of the displayed poi. */
  readonly beat: number;
  /** Torso turn. Positive brings the performer's left shoulder forward. */
  readonly yaw: number;
  /** Turn of the toes and knees, for a chest that turns further than the hips can. */
  readonly pivot?: number;
  readonly arms: Partial<Record<Side, StagedArm>>;
}

/** The hand's lateral position, from +0.5 on its own side to −0.5 across the body. */
const lateral = (target: PoiTarget, side: Side) => sideSign(side) * target.hand.x;

/**
 * How far a crossed hand has its poi out in front. Mel's cosmos only cross with the poi behind, so this
 * is zero for them.
 */
const inFrontOf = ({ hand, route }: PoiTarget, side: Side) =>
  smoothstep(-sideSign(side) * hand.x, 0.4, 0.5) * smoothstep(hand.z, 0, 0.4) * Math.max(0, route);

function torsoYaw(targets: PerformerTargets) {
  let turn = 0;
  for (const side of sides) {
    const target = targets[side];
    if (!target) continue;
    const across = smoothstep(-lateral(target, side), -0.5, 0.5);
    // Reels let the shoulders follow the poi plane. Wraps turn towards the wrapping arm.
    // Two crossed arms would cancel out, so the one with its poi behind the body wins.
    const wrap = target.route * across * (1 - 0.7 * inFrontOf(target, side));
    turn += sideSign(side) * (0.4 * target.hand.z * (1 - across) - wrap);
  }
  return MAX_YAW * Math.tanh(0.9 * turn);
}

/** How far a hand is into a wrap on this side of the body. Zero at its own side. */
export const wrapped = (target: PoiTarget, side: Side, route: 1 | -1) =>
  smoothstep(-lateral(target, side), -0.45, -0.15) * Math.max(0, route * target.route);

/** Hands on different lanes already pass clear of each other. */
export const level = (a: PoiTarget, b: PoiTarget) =>
  1 - smoothstep(Math.abs(a.hand.y - b.hand.y), 0.3, 0.8);

/** How much both arms occupy the same side of the body at once. */
export function overlap({ left, right }: PerformerTargets, route: 1 | -1) {
  if (!left || !right) return 0;
  return level(left, right) * wrapped(left, "left", route) * wrapped(right, "right", route);
}

function armCues(target: PoiTarget, side: Side, yaw: number): ArmCues {
  const { hand, route, order } = target;
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  const s = sideSign(side);
  const u = s * hand.x;
  const across = smoothstep(-u, -0.5, 0.5);
  const height = smoothstep(hand.y, -0.3, 0.3);
  const inFront = (1 + route) / 2;
  const stack = order * across;
  const outer = Math.max(0, stack);

  // Wrap around the torso in its own turned frame, then hand over to the authored lane.
  const native = smoothstep(u, 0, 0.5);
  const reach = lerp(lerp(0.62, 0.32, height), lerp(0.78, 0.7, height), inFront);
  const clearance = lerp(0.39, 0.32, height);
  // A hand behind the head stays behind it. A hand at the waist comes round to the side.
  const end = lerp(lerp(0.12, 0.28, height), lerp(0.12, 0.16, height), inFront);
  const crossing = Math.max(0, Math.cos(Math.PI * u));
  const wrapX = s * u * reach;
  // Crossed right over while the poi swings in front, the hand pushes out in front too. Folded against
  // the chest it would look stuck, and the poi would have no room.
  const wrapZ = lerp(
    route * (lerp(end, clearance, crossing) + 0.06 * outer),
    0.5,
    inFrontOf(target, side)
  );

  // In front the first hand tucks in under the other elbow. Behind the back it sits a little higher,
  // because the later arm comes in outside and below it.
  const lift = lerp(lerp(0.2, 0.36, inFront), lerp(-0.1, -0.22, inFront), height);
  const spread = lerp(lerp(-0.07, 0.07, height), 0.1, inFront);
  const x = lerp(wrapX * cos + wrapZ * sin, hand.x, native);
  const y = hand.y + across * lift + stack * spread;
  const z = lerp(wrapZ * cos - wrapX * sin, hand.z, native);
  // One that comes forward past its own shoulder goes over it. Through the joint, the elbow whips round.
  const near = Math.hypot(s * x - SHOULDER.x, y - SHOULDER.y, z);

  const dropping = 1 - smoothstep(hand.y, 0.5, 0.58);
  const clear = 2 * Math.max(0, SHOULDER.room - near) * native * dropping;
  // A hand that goes round behind the neck from the far side passes over the head, not through it.
  const over = height * (1 - route ** 2) ** 0.35 * smoothstep(-u, 0, 0.3);
  const halo = (value: number, top: number) => lerp(value, top, over);
  return {
    x: halo(x + s * clear, s * 0.05),
    y: halo(y + clear, 1.15),
    z: halo(z + 0.5 * clear, 0.1 + 0.4 * route),
    across,
    height,
    route,
    stack
  };
}

const RATE = 120;
/** Seconds. Long enough to round off the beat graph's stops and starts, short enough to keep time. */
const SMOOTHING = 0.09;

/** A looping track, blurred over time and read back at any moment. */
export function smoothLoop(values: readonly number[], duration: number, smoothing = SMOOTHING) {
  const count = values.length;
  const wrap = (i: number) => ((i % count) + count) % count;
  const spread = (smoothing * count) / duration;
  const radius = Math.ceil(3 * spread);
  const weights = Array.from({ length: 2 * radius + 1 }, (_, i) =>
    Math.exp(-0.5 * ((i - radius) / spread) ** 2)
  );
  const total = weights.reduce((sum, w) => sum + w, 0);
  const smooth = values.map(
    (_, i) => weights.reduce((sum, w, k) => sum + w * values[wrap(i + k - radius)], 0) / total
  );
  return (time: number) => {
    const position = (time / duration) * count;
    const i = Math.floor(position);
    const t = position - i;
    // A cubic B-spline has no kinks between frames.
    return (
      ((1 - t) ** 3 * smooth[wrap(i - 1)] +
        (3 * t ** 3 - 6 * t ** 2 + 4) * smooth[wrap(i)] +
        (-3 * t ** 3 + 3 * t ** 2 + 3 * t + 1) * smooth[wrap(i + 1)] +
        t ** 3 * smooth[wrap(i + 2)]) /
      6
    );
  };
}

/** Leave the head on its authored plane and phase. Foreshorten its circle by the depth the tether
 * now spans, so the tether stays the same length. */
function swing({ hand, head }: PoiTarget, grip: Vec3): Vec3 {
  const dx = head.x - hand.x;
  const dy = head.y - hand.y;
  const length = Math.hypot(dx, dy);
  // The cord leans only so far. Ease into that limit, because a hard stop makes the poi snap.
  const lean = (head.z - grip.z) / (0.85 * length);
  const depth = (0.85 * length * lean) / (1 + lean ** 4) ** 0.25;
  const planar = Math.sqrt(length ** 2 - depth ** 2) / length;
  return { x: grip.x + dx * planar, y: grip.y + dy * planar, z: grip.z + depth };
}

/**
 * Plans the whole loop up front, then returns the pose at any time. Because the loop is known in
 * advance, smoothing adds no lag and no playback history: a time always gives the same pose.
 */
export function choreograph(
  { sample, duration }: { sample(time: number): PerformerTargets; duration: number },
  active: readonly Side[] = sides
): (time: number) => Staging {
  const read = (time: number) => {
    const targets = sample(time);
    for (const side of sides) if (!active.includes(side)) delete targets[side];
    return targets;
  };
  const count = Math.round(duration * RATE);
  const frames = Array.from({ length: count }, (_, i) => {
    const targets = read((i * duration) / count);
    const yaw = torsoYaw(targets);
    const cues: Partial<Record<Side, ArmCues>> = {};
    for (const side of sides) {
      const target = targets[side];
      if (target) cues[side] = armCues(target, side, yaw);
    }
    return { yaw, cues };
  });
  const yaw = smoothLoop(
    frames.map((frame) => frame.yaw),
    duration
  );
  const present = sides.filter((side) => frames[0].cues[side]);
  const tracks = present.map((side) => {
    const track = (key: keyof ArmCues) =>
      smoothLoop(
        frames.map(({ cues }) => cues[side]![key]),
        duration
      );
    return {
      side,
      x: track("x"),
      y: track("y"),
      z: track("z"),
      across: track("across"),
      height: track("height"),
      route: track("route"),
      stack: track("stack")
    };
  });

  return (time) => {
    const targets = read(time);
    const arms: Partial<Record<Side, StagedArm>> = {};
    for (const { side, x, y, z, across, height, route, stack } of tracks) {
      const hand = { x: x(time), y: y(time), z: z(time) };
      arms[side] = {
        hand,
        head: swing(targets[side]!, hand),
        across: across(time),
        height: height(time),
        route: route(time),
        stack: stack(time)
      };
    }
    const lead = arms.right ?? arms.left;
    return { yaw: yaw(time), arms, beat: lead ? lead.head.y - lead.hand.y : 0 };
  };
}
