import { describe, expect, it } from "vitest";
import type { PlaneId, PlaneSide } from "@/engine/types";
import type { Side } from "@/lab/experiments/poi-performer/staging";
import {
  ARM,
  ease,
  handAt,
  handPoint,
  openChest,
  relaxedHold,
  SHOULDER_WIDTH,
  toChest,
  type Body,
  type Spot
} from "@/lab/experiments/poi-reach/reach";

const body: Body = { size: 1, mobility: 1, step: false, straight: false };
const spot = (plane: PlaneId, side: PlaneSide, angle: number): Spot => ({ plane, side, angle });
const wheel = (hand: Side, angle: number) => spot("wheel", hand === "right" ? "a" : "b", angle);
function open(left: Spot, right: Spot, change: Partial<Body> = {}, near = 0) {
  return openChest({ left, right }, { ...body, ...change }, near);
}
/** The same pose in a mirror. */
function mirror({ plane, side, angle }: Spot): Spot {
  if (plane === "wheel") return { plane, side: side === "a" ? "b" : "a", angle };
  return { plane, side, angle: 180 - angle };
}

describe("plane circles", () => {
  it("puts each side where the performer would call it, facing forward", () => {
    expect(handPoint(spot("wall", "a", 30), "right", 1).z).toBeGreaterThan(0.3);
    expect(handPoint(spot("wall", "b", 30), "right", 1).z).toBeLessThan(-0.3);
    const above = handPoint(spot("floor", "a", 30), "right", 1).y;
    expect(above).toBeGreaterThan(handPoint(spot("floor", "b", 30), "right", 1).y);
    // The horizontal circle runs just under the shoulders, where the wall circle is centred.
    expect(above).toBeLessThan(handPoint(spot("wall", "a", 0), "right", 1).y);
  });

  it("gives each hand its own wheel plane with a side either way", () => {
    const x = (side: PlaneSide, hand: Side) => handPoint(spot("wheel", side, 30), hand, 1).x;
    // Left hand B, left hand A, right hand B, right hand A, from the performer's left to right.
    const across = [x("b", "left"), x("a", "left"), x("b", "right"), x("a", "right")];
    expect(across).toEqual([...across].sort((a, b) => a - b));
    expect((across[0] + across[1]) / 2).toBeLessThan(-SHOULDER_WIDTH);
    expect((across[2] + across[3]) / 2).toBeGreaterThan(SHOULDER_WIDTH);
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
    // Some very mobile people can. It should still never look comfortable.
    const mobile = open(wheel("left", 180), wheel("right", 180), { size, mobility: 1.6 });
    expect(ease(mobile)).not.toBe("easy");
  });

  it.each([true, false])(
    "passes a front wall hand in front of the body, straight %s",
    (straight) => {
      for (const other of [0, 60, 120, 180, 240, 300])
        for (const angle of [120, 144, 165, 186, 210, 240]) {
          const right = spot("wall", "a", angle);
          const { turn } = open(wheel("left", other), right, { straight });
          const { z } = toChest(handAt(right, "right", turn, { ...body, straight }), turn);
          expect(z).toBeGreaterThan(0.1);
        }
    }
  );

  it("finds crossing in front comfortable, and crossing both arms possible", () => {
    const crossing = open(wheel("left", 0), spot("wall", "a", 186));
    expect(crossing.turn).toBeLessThan(-20);
    expect(ease(crossing)).toBe("easy");
    expect(ease(open(spot("wall", "a", 0), spot("wall", "a", 180)))).toBe("stretch");
  });

  it("brings a relaxed hand in rather than past the end of the arm", () => {
    const { x } = handAt(spot("wall", "a", 180), "right", 0, body);
    expect(x).toBeLessThan(-0.5);
    expect(x).toBeGreaterThan(-0.9);
    expect(handAt(wheel("right", 0), "right", 0, { ...body, size: 0.6 }).z).toBeCloseTo(
      0.6 * ARM,
      6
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

describe("straight arms", () => {
  const straight = { straight: true };
  const size = (hand: Spot, side: Side, turn: number) => {
    const { x, y, z } = handAt(hand, side, turn, { ...body, straight: true });
    const middle = handPoint(hand, side, 0);
    return Math.hypot(x - middle.x, y - middle.y, z - middle.z) / ARM;
  };

  it.each([0, -50, 80])("traces round circles with the chest at %s degrees", (turn) => {
    // Below shoulder height, where the shoulder joint stays put.
    const points = [180, 215, 250, 290, 330].map((angle) =>
      handAt(wheel("right", angle), "right", turn, { ...body, straight: true })
    );
    const shoulder = {
      y: handPoint(wheel("right", 0), "right", 0).y,
      z: -SHOULDER_WIDTH * Math.sin((turn * Math.PI) / 180)
    };
    const radii = points.map(({ y, z }) => Math.hypot(y - shoulder.y, z - shoulder.z));
    for (const radius of radii) expect(radius).toBeCloseTo(radii[0], 9);
  });

  it("reaches further forward and back when the chest opens", () => {
    const { turn } = open(wheel("left", 180), wheel("right", 0), straight);
    expect(turn).toBeLessThan(-30);
    expect(size(wheel("right", 0), "right", turn)).toBeGreaterThan(1.1);
    expect(size(wheel("left", 180), "left", turn)).toBeGreaterThan(1.1);
    expect(size(wheel("right", 0), "right", 0)).toBeCloseTo(1, 1);
  });

  it("still refuses both hands straight back", () => {
    expect(ease(open(wheel("left", 180), wheel("right", 180), straight))).toBe("no");
  });

  it("hangs the elbow and keeps the shoulder down unless the hand is overhead", () => {
    for (const z of [-1, 0, 1]) {
      const { elbow, lift } = relaxedHold({ x: 0.4, y: 0.15, z }, false);
      expect(elbow.y).toBeLessThan(-0.8);
      expect(lift).toBeLessThan(0);
    }
    expect(relaxedHold({ x: 0.4, y: 1.2, z: 0 }, false).lift).toBeGreaterThan(0.1);
  });
});
