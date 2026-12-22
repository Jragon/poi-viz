import { embedPlanePoint } from "@/engine/planeProjection";
import type { PlaneId, PlaneSide, Vec3 } from "@/engine/types";
import { getPlaneSideOffset } from "@/engine/planeSide";
import { ARM_REACH, SHOULDER_HEIGHT } from "../poi-performer/performer";
import { sideSign, sides, smoothstep, type Side } from "../poi-performer/staging";

/**
 * Where the hands can go on each plane's circle, and how the chest opens to let them.
 *
 * Planes belong to the performer facing forward (+Z), whatever the body or camera does next. The
 * joint limits are round-number estimates for a flexible adult, meant to be argued with.
 */

export interface Spot {
  readonly plane: PlaneId;
  /** Wall: A in front, B behind. Floor: A above, B below. Wheel: A right of the body, B left. */
  readonly side: PlaneSide;
  /** Degrees round the circle. Wall and floor start at the right, wheel starts at the front. */
  readonly angle: number;
}
export type Hands = Readonly<Record<Side, Spot>>;

export interface Body {
  /** Circle radius in arm lengths. */
  readonly size: number;
  /** Multiplies every joint limit. 1 is typical. */
  readonly mobility: number;
  /** Whether the feet may move, so the whole body can turn. */
  readonly step: boolean;
}

/** Shoulder joint, out from the centre of the chest. */
export const SHOULDER_WIDTH = 0.37;
const offsets: Record<PlaneId, number> = { wall: 0.4, wheel: 0.42, floor: 0.1 };
/** Roughly nipple height, just under the shoulders. */
const CHEST_HEIGHT = SHOULDER_HEIGHT - 0.16;

const rad = Math.PI / 180;
const wrap = (degrees: number) => ((((degrees + 180) % 360) + 360) % 360) - 180;

export function handPoint({ plane, side, angle }: Spot, size: number): Vec3 {
  const r = size * ARM_REACH;
  const { x, y, z } = embedPlanePoint(plane, {
    x: r * Math.cos(angle * rad),
    y: r * Math.sin(angle * rad)
  });
  const offset = getPlaneSideOffset(side) * offsets[plane];
  return {
    x: x + (plane === "wheel" ? offset : 0),
    y: y + (plane === "floor" ? CHEST_HEIGHT + offset : SHOULDER_HEIGHT),
    z: z + (plane === "wall" ? offset : 0)
  };
}

/** A point as the turned chest sees it. Positive turn faces the performer's right. */
export function toChest({ x, y, z }: Vec3, turn: number): Vec3 {
  const cos = Math.cos(turn * rad);
  const sin = Math.sin(turn * rad);
  return { x: x * cos - z * sin, y, z: x * sin + z * cos };
}

export type Problem = "reach" | "behind" | "across" | "twist";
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
  const up = local.y - SHOULDER_HEIGHT;
  const distance = Math.hypot(out, up, local.z) || 1e-6;
  const reach = distance / ARM_REACH;
  // A bent elbow lets the hand wrap further round than a straight arm can point.
  const bend = 35 * (1 - smoothstep(reach, 0.75, 1));
  const raised = (1 + up / distance) / 2;
  const behind = Math.asin(-local.z / distance) / rad;
  const across = Math.asin(-out / distance) / rad;
  const crossingBack = smoothstep(behind, 0, 30);
  const strains: Strain[] = [
    // The shoulder blade slides after the hand. The model's hands really get this far.
    { problem: "reach", amount: past(reach, 1, 1.16) },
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
        lerp(25, 0, crossingBack) * mobility + bend,
        lerp(50, 18, crossingBack) * mobility + bend
      )
    }
  ];
  return strains.reduce((worst, next) => (next.amount > worst.amount ? next : worst));
}

/** Planted feet leave the turn to the hips and spine. */
function twistStrain(turn: number, { step, mobility }: Body): Strain {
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

export function judge(points: Readonly<Record<Side, Vec3>>, turn: number, body: Body): Verdict {
  let worst: Verdict = { ...twistStrain(turn, body), turn, side: null };
  for (const side of sides) {
    const strain = armStrain(points[side], side, turn, body.mobility);
    if (strain.amount > worst.amount) worst = { ...strain, turn, side };
  }
  return worst;
}

const TURN_STEP = 4;

/**
 * Opens the chest to wherever both arms are easiest. `near` is where the chest is now: it settles
 * ties, so the body does not swing round for nothing.
 */
export function openChest(points: Readonly<Record<Side, Vec3>>, body: Body, near = 0): Verdict {
  const limit = body.step ? 180 : Math.min(120, 100 * body.mobility);
  let best = { cost: Infinity, turn: 0 };
  for (let offset = -limit; offset <= limit; offset += TURN_STEP) {
    // Stepping can carry on round either way. Planted feet always come back to the front.
    const turn = body.step ? near + offset : offset;
    let cost = 0.12 * Math.abs(wrap(turn) / 90) + 0.05 * Math.abs((turn - near) / 90);
    const twist = twistStrain(turn, body).amount;
    cost += Math.max(0, twist + 0.2) ** 2;
    for (const side of sides) {
      const { amount } = armStrain(points[side], side, turn, body.mobility);
      cost += Math.max(0, amount + 0.4) ** 2;
    }
    if (cost < best.cost) best = { cost, turn };
  }
  return judge(points, best.turn, body);
}

export type Ease = "easy" | "stretch" | "no";
export const ease = ({ amount }: Strain): Ease =>
  amount < 0.4 ? "easy" : amount < 1 ? "stretch" : "no";

/** Every circle a hand could be on, with the sides it is currently using. */
export function circlesFor(wall: PlaneSide, floor: PlaneSide): Omit<Spot, "angle">[] {
  return [
    { plane: "wall", side: wall },
    { plane: "floor", side: floor },
    { plane: "wheel", side: "a" },
    { plane: "wheel", side: "b" }
  ];
}
