import type { Vec3 } from "@/engine/types";
import type { PerformerTargets, PoiTarget } from "./patterns";

/**
 * Lab-only pose cues between the compiled pattern and the avatar.
 *
 * A beat graph puts both hands on the same flat lanes and slides them straight through the body.
 * Staging bends that path around the torso (or head), turns the torso into a wrap, and stacks two
 * forearms that wrap on the same side. It never changes timing, phase, hand order or tether length.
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

export interface StagedArm {
  readonly hand: Vec3;
  readonly head: Vec3;
  /** 0 on the hand's own side, 1 fully wrapped across the body. */
  readonly across: number;
  /** 0 on the low lane, 1 on the high lane. */
  readonly height: number;
  /** +1 in front of the body, −1 behind it. */
  readonly route: number;
  /** +1 for the upper and outer of two stacked forearms, −1 for the lower and inner one. */
  readonly stack: number;
}

export interface Staging {
  /** Torso turn. Positive brings the performer's left shoulder forward. */
  readonly yaw: number;
  readonly arms: Partial<Record<Side, StagedArm>>;
}

/** The hand's lateral position, from +0.5 on its own side to −0.5 across the body. */
const lateral = (target: PoiTarget, side: Side) => sideSign(side) * target.hand.x;

function torsoYaw(targets: PerformerTargets) {
  let turn = 0;
  for (const side of sides) {
    const target = targets[side];
    if (!target) continue;
    const across = smoothstep(-lateral(target, side), -0.5, 0.5);
    // Reels let the shoulders follow the poi plane. Wraps turn towards the wrapping arm.
    turn += sideSign(side) * (0.4 * target.hand.z * (1 - across) - target.route * across);
  }
  return MAX_YAW * Math.tanh(0.9 * turn);
}

/** How much both arms occupy the same side of the body at once. */
function overlap(targets: PerformerTargets, route: 1 | -1) {
  const { left, right } = targets;
  if (!left || !right) return 0;
  const share = (target: PoiTarget, side: Side) =>
    smoothstep(-lateral(target, side), -0.45, -0.15) * Math.max(0, route * target.route);
  // Hands on different lanes already pass clear of each other.
  const level = 1 - smoothstep(Math.abs(left.hand.y - right.hand.y), 0.3, 0.8);
  return level * share(left, "left") * share(right, "right");
}

export function stage(targets: PerformerTargets): Staging {
  const yaw = torsoYaw(targets);
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  const front = overlap(targets, 1);
  const back = overlap(targets, -1);
  const arms: Partial<Record<Side, StagedArm>> = {};

  for (const side of sides) {
    const target = targets[side];
    if (!target) continue;
    const { hand, head, route } = target;
    const s = sideSign(side);
    const u = lateral(target, side);
    const across = smoothstep(-u, -0.5, 0.5);
    const height = smoothstep(hand.y, -0.3, 0.3);
    const inFront = (1 + route) / 2;

    // Wrap around the torso in its own turned frame, then hand over to the authored lane.
    const native = smoothstep(u, 0, 0.5);
    const reach = lerp(lerp(0.62, 0.32, height), lerp(0.78, 0.7, height), inFront);
    const clearance = lerp(0.39, 0.32, height);
    // A hand behind the head stays behind it. A hand at the waist comes round to the side.
    const end = lerp(lerp(0.12, 0.28, height), lerp(0.1, 0.16, height), inFront);
    const wrapX = s * u * reach;
    // The left forearm goes on top and outside, as it does in Mel's closed cosmo.
    const stack = -s * (front + back);
    const outside = Math.max(0, stack) * lerp(0.26, 0.14, inFront) + 0.05 * back;
    const wrapZ = route * (lerp(end, clearance, Math.max(0, Math.cos(Math.PI * u))) + outside);
    const x = lerp(wrapX * cos + wrapZ * sin, hand.x, native);
    const z = lerp(wrapZ * cos - wrapX * sin, hand.z, native);

    // Most of the gap comes from raising the upper arm. The lower one has little room below it.
    // Behind the back the shoulder can't lift the elbow far, so depth does more of the work.
    const spread = stack > 0 ? lerp(0.17, 0.26, inFront) * stack : 0.05 * stack;
    const lift =
      across * lerp(lerp(0.17, 0.27, inFront), lerp(-0.1, -0.22, inFront), height) + spread;
    const y = hand.y + lift;

    // Leave the head on its authored plane and phase. Foreshorten its circle by the depth
    // the tether now spans so the tether stays the same length.
    const dx = head.x - hand.x;
    const dy = head.y - hand.y;
    const length = Math.hypot(dx, dy);
    const depth = Math.min(0.85 * length, Math.max(-0.85 * length, head.z - z));
    const planar = Math.sqrt(length ** 2 - depth ** 2) / length;
    arms[side] = {
      hand: { x, y, z },
      head: { x: x + dx * planar, y: y + dy * planar, z: z + depth },
      across,
      height,
      route,
      stack
    };
  }
  return { yaw, arms };
}
