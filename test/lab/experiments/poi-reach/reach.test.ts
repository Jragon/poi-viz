import { describe, expect, it } from "vitest";
import type { PlaneId, PlaneSide } from "@/engine/types";
import type { Side } from "@/lab/experiments/poi-performer/staging";
import {
  ease,
  handPoint,
  openChest,
  toChest,
  type Body,
  type Spot
} from "@/lab/experiments/poi-reach/reach";

const body: Body = { size: 1, mobility: 1, step: false };
const spot = (plane: PlaneId, side: PlaneSide, angle: number): Spot => ({ plane, side, angle });
const wheel = (hand: Side, angle: number) => spot("wheel", hand === "right" ? "a" : "b", angle);
function open(left: Spot, right: Spot, change: Partial<Body> = {}, near = 0) {
  const next = { ...body, ...change };
  return openChest(
    { left: handPoint(left, next.size), right: handPoint(right, next.size) },
    next,
    near
  );
}
/** The same pose in a mirror. */
function mirror({ plane, side, angle }: Spot): Spot {
  if (plane === "wheel") return { plane, side: side === "a" ? "b" : "a", angle };
  return { plane, side, angle: 180 - angle };
}

describe("plane circles", () => {
  it("puts each side where the performer would call it, facing forward", () => {
    expect(handPoint(spot("wall", "a", 30), 1).z).toBeGreaterThan(0.3);
    expect(handPoint(spot("wall", "b", 30), 1).z).toBeLessThan(-0.3);
    expect(handPoint(spot("wheel", "a", 30), 1).x).toBeGreaterThan(0.3);
    expect(handPoint(spot("wheel", "b", 30), 1).x).toBeLessThan(-0.3);
    const above = handPoint(spot("floor", "a", 30), 1).y;
    expect(above).toBeGreaterThan(handPoint(spot("floor", "b", 30), 1).y);
    // The shoulder joints sit at 0.24. The horizontal circle runs just under them.
    expect(above).toBeLessThan(0.24);
  });

  it("turns the chest to the right for a positive angle", () => {
    const ahead = toChest({ x: 1, y: 0, z: 0 }, 90);
    expect(ahead.x).toBeCloseTo(0);
    expect(ahead.z).toBeCloseTo(1);
  });
});

describe("opening the chest", () => {
  it("stays facing forward when both hands are easy there", () => {
    for (const verdict of [
      open(wheel("left", 0), wheel("right", 0)),
      open(spot("wall", "a", 180), spot("wall", "a", 0))
    ]) {
      expect(ease(verdict)).toBe("easy");
      expect(verdict.turn).toBe(0);
    }
  });

  it("opens towards the arm that goes back", () => {
    const left = open(wheel("left", 180), wheel("right", 0));
    const right = open(wheel("left", 0), wheel("right", 180));
    expect(left.turn).toBeLessThan(-30);
    expect(right.turn).toBeGreaterThan(30);
    expect([ease(left), ease(right)]).toEqual(["easy", "easy"]);
  });

  it.each([0.7, 1])("refuses both hands straight back at %s arm lengths", (size) => {
    const verdict = open(wheel("left", 180), wheel("right", 180), { size });
    expect(ease(verdict)).toBe("no");
    // Some people can. It should still never look comfortable.
    expect(ease(open(wheel("left", 180), wheel("right", 180), { size, mobility: 1.6 }))).toBe(
      "stretch"
    );
  });

  it("lets stepping feet turn round to hands that are behind", () => {
    const behind = spot("floor", "a", 270);
    expect(open(behind, behind, { size: 0.7 }).amount).toBeGreaterThan(0.4);
    const stepped = open(behind, behind, { size: 0.7, step: true });
    expect(ease(stepped)).toBe("easy");
    expect(Math.abs(stepped.turn)).toBeGreaterThan(90);
  });

  it("carries on turning the same way when stepping past the back", () => {
    const behind = spot("floor", "a", 270);
    expect(open(behind, behind, { size: 0.7, step: true }, 170).turn).toBeGreaterThan(90);
    expect(open(behind, behind, { size: 0.7, step: true }, -170).turn).toBeLessThan(-90);
  });

  it("treats left and right alike", () => {
    const planes = [
      ["wall", "a"],
      ["wall", "b"],
      ["floor", "a"],
      ["wheel", "a"],
      ["wheel", "b"]
    ] as const;
    for (const [plane, side] of planes)
      for (const [otherPlane, otherSide] of planes)
        for (let a = 10; a < 360; a += 70)
          for (let b = 25; b < 360; b += 70) {
            const left = spot(plane, side, a);
            const right = spot(otherPlane, otherSide, b);
            const one = open(left, right);
            const two = open(mirror(right), mirror(left));
            // Two turns can tie, so compare how it feels rather than which turn won.
            expect(two.amount).toBeCloseTo(one.amount, 6);
          }
  });
});
