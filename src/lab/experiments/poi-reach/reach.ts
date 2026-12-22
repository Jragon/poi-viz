import { embedPlanePoint } from "@/engine/planeProjection";
import type { PlaneId, PlaneSide, Vec3 } from "@/engine/types";
import {
  sideSign,
  sides,
  smoothstep,
  STRAIGHT,
  type ArmHold,
  type Side
} from "../poi-performer/staging";

/**
 * Where the hands can go on each plane's circle, and how the chest opens to let them.
 *
 * Planes belong to the performer facing forward (+Z), whatever the body or camera does next. The
 * joint limits are round-number estimates for a flexible adult, meant to be argued with.
 */

/** The plane the hand moves on. The wheel has one for each hand, level with its shoulder. */
export interface Spot {
  readonly plane: PlaneId;
  /** Degrees round the circle. Wall and floor start at the right, wheel starts at the front. */
  readonly angle: number;
}
/**
 * The poi beside the hand's plane. Wheel: A is to the right of the arm and B to the left, so A is outside
 * the right arm and inside the left. Wall: A in front of the arm, B behind. Floor: A above, B below.
 */
export interface Poi {
  readonly side: PlaneSide;
  /** Degrees from pointing straight out along the arm. 180 folds it back towards the shoulder. */
  readonly angle: number;
}
export type Hands = Readonly<Record<Side, Spot>>;

export interface Body {
  /** Largest circle radius in arm lengths. A hand comes in closer where the arm runs out. */
  readonly size: number;
  /** Multiplies every joint limit. 1 is typical. */
  readonly mobility: number;
  /** Whether the feet may move, so the whole body can turn. */
  readonly step: boolean;
  /** Hold both arms at full length. Each hand then sets its own circle size. */
  readonly straight: boolean;
}

/** Shoulder joint to the middle of the grip with the arm locked, about 63 cm on this avatar. */
export const ARM = 1.13;
/** Height of the shoulder joints when they are relaxed. */
const SHOULDER_HEIGHT = 0.15;
/** Shoulder joint, out from the centre of the chest. */
export const SHOULDER_WIDTH = 0.37;
/** How far the wall plane is in front of the chest. */
const WALL_PLANE = 0.4;
/** Each hand's wheel plane, out from the centre. Just outside the shoulder joint. */
const WHEEL_PLANE = 0.45;
/** Hand to the middle of the poi, about 45 cm. */
export const TETHER = 0.8;
/** How far the poi swings to its side of the hand's plane, so that it passes the arm. */
export const POI_OFFSET = 0.2;
/** Roughly nipple height, just under the shoulders. */
const CHEST_HEIGHT = SHOULDER_HEIGHT - 0.12;

const rad = Math.PI / 180;

/** How far the shoulder joint rises with the hand. `up` is the hand's height above it, in arms. */
const shoulderRise = (up: number) => 0.1 * smoothstep(up, 0.3, 1);
const wrap = (degrees: number) => ((((degrees + 180) % 360) + 360) % 360) - 180;

export function handPoint({ plane, angle }: Spot, hand: Side, size: number): Vec3 {
  const r = size * ARM;
  const { x, y, z } = embedPlanePoint(plane, {
    x: r * Math.cos(angle * rad),
    y: r * Math.sin(angle * rad)
  });
  return {
    x: x + (plane === "wheel" ? sideSign(hand) * WHEEL_PLANE : 0),
    y: y + (plane === "floor" ? CHEST_HEIGHT : SHOULDER_HEIGHT),
    z: z + (plane === "wall" ? WALL_PLANE : 0)
  };
}

/** The shoulder joint, turned with the chest. */
export function shoulderAt(side: Side, turn: number): Vec3 {
  const across = sideSign(side) * SHOULDER_WIDTH;
  return {
    x: across * Math.cos(turn * rad),
    y: SHOULDER_HEIGHT,
    z: -across * Math.sin(turn * rad)
  };
}

const NORMAL = { wall: "z", floor: "y", wheel: "x" } as const;

/**
 * Hand to poi. `angle` is measured round the plane like a hand's. `side` is 1 for A and -1 for B, or
 * between them while the poi changes sides.
 *
 * The poi keeps to its own plane beside the hand's. The arm slants off the hand's plane when the
 * shoulder is not on it, so a poi folding back past the arm on that side leans out round it.
 */
export function tether(
  plane: PlaneId,
  angle: number,
  side: number,
  hand: Vec3,
  shoulder: Vec3,
  length = TETHER
): Vec3 {
  const normal = NORMAL[plane];
  const out = embedPlanePoint(plane, { x: Math.cos(angle * rad), y: Math.sin(angle * rad) });
  const arm = { x: shoulder.x - hand.x, y: shoulder.y - hand.y, z: shoulder.z - hand.z };
  const reach = Math.hypot(arm.x, arm.y, arm.z);
  const folded = Math.max(0, (out.x * arm.x + out.y * arm.y + out.z * arm.z) / reach);
  const slant = Math.max(0, (Math.sign(side) * arm[normal]) / reach);
  const offset = side * (Math.min(POI_OFFSET, length / 4) + slant * length * folded ** 2);
  const lean = Math.max(-0.98 * length, Math.min(0.98 * length, offset));
  const r = Math.sqrt(length ** 2 - lean ** 2);
  const { x, y, z } = { x: out.x * r, y: out.y * r, z: out.z * r };
  return { x, y, z, [normal]: lean };
}

/** A point as the turned chest sees it. Positive turn faces the performer's right. */
export function toChest({ x, y, z }: Vec3, turn: number): Vec3 {
  const cos = Math.cos(turn * rad);
  const sin = Math.sin(turn * rad);
  return { x: x * cos - z * sin, y, z: x * sin + z * cos };
}

/** A relaxed arm stops a little short of locked. */
const SOFT = 0.97;

/** How far out from the centre of its circle a hand gets, in arm lengths, keeping its plane and angle. */
function radiusAt(spot: Spot, side: Side, turn: number, { size, straight }: Body): number {
  const centre = handPoint(spot, side, 0);
  const edge = handPoint(spot, side, 1 / ARM);
  const way = { x: edge.x - centre.x, y: edge.y - centre.y, z: edge.z - centre.z };
  const furthest = reachAlong(centre, way, side, turn, straight) / ARM;
  return straight ? furthest : Math.min(size, furthest);
}

/** How far a hand gets from `centre` in the unit direction `way` before its arm runs out. */
export function reachAlong(
  centre: Vec3,
  way: Vec3,
  side: Side,
  turn: number,
  straight = false
): number {
  const arm = (straight ? STRAIGHT : SOFT) * ARM;
  const shoulder = shoulderAt(side, turn);
  const from = {
    x: centre.x - shoulder.x,
    y: centre.y - shoulder.y - shoulderRise(way.y),
    z: centre.z - shoulder.z
  };
  const along = from.x * way.x + from.y * way.y + from.z * way.z;
  const gap = from.x ** 2 + from.y ** 2 + from.z ** 2 - arm ** 2;
  return Math.max(0, -along + Math.sqrt(Math.max(0, along ** 2 - gap)));
}

/**
 * Where a hand is with the chest turned this far. A straight arm pushes out until it runs out. A
 * relaxed one stops at the circle, or sooner if it cannot get there.
 */
export const handAt = (spot: Spot, side: Side, turn: number, body: Body): Vec3 =>
  handPoint(spot, side, radiusAt(spot, side, turn, body));
const handsAt = (hands: Hands, turn: number, body: Body) => ({
  left: handAt(hands.left, "left", turn, body),
  right: handAt(hands.right, "right", turn, body)
});

export type Problem = "behind" | "across" | "front" | "twist";
export interface Strain {
  /** 0 or less is easy, 1 is the limit. */
  readonly amount: number;
  readonly problem: Problem;
}

const past = (value: number, easy: number, limit: number) => (value - easy) / (limit - easy);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** How hard it is for one arm to reach a point with the chest turned this far. */
export function armStrain(point: Vec3, side: Side, turn: number, mobility: number): Strain {
  const local = toChest(point, turn);
  const out = sideSign(side) * local.x - SHOULDER_WIDTH;
  const level = local.y - SHOULDER_HEIGHT;
  const up = level - shoulderRise(level / ARM);
  const distance = Math.hypot(out, up, local.z) || 1e-6;
  const reach = distance / ARM;
  // A bent elbow lets the hand wrap further round than a straight arm can point.
  const bend = 35 * (1 - smoothstep(reach, 0.65, 0.9));
  const raised = (1 + up / distance) / 2;
  const behind = Math.asin(-local.z / distance) / rad;
  const across = Math.asin(-out / distance) / rad;
  const crossingBack = smoothstep(behind, 0, 30);
  const strains: Strain[] = [
    {
      problem: "behind",
      amount: past(
        behind,
        lerp(30, 10, raised) * mobility + bend / 2,
        lerp(60, 35, raised) * mobility + bend / 2
      )
    },
    {
      problem: "across",
      // An arm that is already behind the body can hardly cross it as well.
      amount: past(
        across,
        lerp(35, 0, crossingBack) * mobility + bend,
        lerp(70, 18, crossingBack) * mobility + bend
      )
    }
  ];
  return strains.reduce((worst, next) => (next.amount > worst.amount ? next : worst));
}

/**
 * The wall plane is in front of the body, so an arm that crosses over passes in front of the chest. An
 * arm out to its own side may open past the chest, since the body is not in the way.
 */
function wallStrain(
  spot: Pick<Spot, "plane">,
  point: Vec3,
  side: Side,
  turn: number
): Strain | null {
  if (spot.plane !== "wall") return null;
  const local = toChest(point, turn);
  const out = sideSign(side) * local.x - SHOULDER_WIDTH;
  const crossing = smoothstep(-out, -0.4, 0);
  return {
    problem: "front",
    amount: crossing * past(local.z, 0.3, 0.1)
  };
}

/** Planted feet leave the turn to the hips and spine. */
export function twistStrain(
  turn: number,
  { step, mobility }: Pick<Body, "step" | "mobility">
): Strain {
  return {
    problem: "twist",
    amount: step ? -1 : past(Math.abs(turn), 65 * mobility, 100 * mobility)
  };
}

export interface Verdict extends Strain {
  /** Chest turn in degrees. Positive faces the performer's right. */
  readonly turn: number;
  /** The arm with the problem, or null when it is the twist. */
  readonly side: Side | null;
}

export function judge(hands: Hands, turn: number, body: Body): Verdict {
  const points = handsAt(hands, turn, body);
  let worst: Verdict = { ...twistStrain(turn, body), turn, side: null };
  for (const side of sides) {
    const arm = armStrain(points[side], side, turn, body.mobility);
    const wall = wallStrain(hands[side], points[side], side, turn);
    for (const strain of wall ? [arm, wall] : [arm])
      if (strain.amount > worst.amount) worst = { ...strain, turn, side };
  }
  return worst;
}

const TURN_STEP = 4;

/**
 * Opens the chest to wherever both arms are easiest. `near` is where the chest is now: it settles
 * ties, so the body does not swing round for nothing.
 */
export function openChest(hands: Hands, body: Body, near = 0): Verdict {
  const limit = body.step ? 180 : Math.min(120, 100 * body.mobility);
  function cost(turn: number) {
    const points = handsAt(hands, turn, body);
    let total = 0.12 * Math.abs(wrap(turn) / 90) + 0.05 * Math.abs((turn - near) / 90);
    total += Math.max(0, twistStrain(turn, body).amount + 0.2) ** 2;
    for (const side of sides) {
      const { amount } = armStrain(points[side], side, turn, body.mobility);
      total += Math.max(0, amount + 0.4) ** 2;
      // Going round the wrong side of the body is never worth it, however easy the shoulder finds it.
      total += 8 * Math.max(0, wallStrain(hands[side], points[side], side, turn)?.amount ?? 0) ** 2;
      // Open towards a circle that the arm cannot quite get out to.
      if (!body.straight) total += 1.5 * (body.size - radiusAt(hands[side], side, turn, body)) ** 2;
    }
    return total;
  }
  // Stepping can carry on round either way. Planted feet always come back to the front.
  const middle = body.step ? near : 0;
  let best = { cost: Infinity, turn: 0 };
  const consider = (turn: number) => {
    const next = cost(turn);
    if (next < best.cost) best = { cost: next, turn };
  };
  for (let offset = -limit; offset <= limit; offset += TURN_STEP) consider(middle + offset);
  for (let fine = TURN_STEP / 2; fine >= 0.25; fine /= 2) {
    const { turn } = best;
    if (Math.abs(turn - fine - middle) <= limit) consider(turn - fine);
    if (Math.abs(turn + fine - middle) <= limit) consider(turn + fine);
  }
  return judge(hands, best.turn, body);
}

/** Elbow directions for a low and a high hand: out to the arm's side, up and forward. */
const ELBOW = { low: { x: -0.1, y: -1, z: -0.3 }, high: { x: 0.6, y: -0.2, z: 0.3 } };

/** Added for an arm that crosses in front of the body. */
const CROSSED = { x: 0.3, z: 0.9 };

/**
 * How a relaxed arm is held. The shoulder stays down and a little forward, rising only for a hand well
 * overhead. `chest` is the hand as the turned chest sees it.
 *
 * The elbow hangs. Its direction must never line up with the arm, or it whips round as the arm passes.
 * These lean slightly in and back for a low hand, and out for a high one, clear of where arms go.
 */
export function relaxedHold(chest: Vec3, side: Side, straight: boolean): ArmHold {
  const up = (chest.y - SHOULDER_HEIGHT) / ARM;
  const { low, high } = ELBOW;
  const t = smoothstep(up, -0.4, 1);
  // An arm that crosses in front carries its elbow forward, off the ribs.
  const across = smoothstep(-sideSign(side) * chest.x, -0.3, 0.3) * smoothstep(chest.z, 0, 0.35);
  return {
    elbow: {
      x: lerp(low.x, high.x, t) + CROSSED.x * across,
      y: lerp(low.y, high.y, t),
      z: lerp(low.z, high.z, t) + CROSSED.z * across
    },
    lift: -0.07 + 0.26 * smoothstep(up, 0.1, 1),
    slide: 0.05 + 0.14 * Math.tanh(1.5 * chest.z),
    straight
  };
}

export type Ease = "easy" | "stretch" | "no";
export const ease = ({ amount }: Strain): Ease =>
  amount < 0.4 ? "easy" : amount < 1 ? "stretch" : "no";

export const PLANES: readonly PlaneId[] = ["wall", "floor", "wheel"];
