import { describe, expect, it } from "vitest";
import type { PlaneId } from "@/engine/types";
import type { Side } from "@/lab/experiments/poi-performer/staging";
import {
  ARM,
  ease,
  handAt,
  handPoint,
  openChest,
  PLANES,
  POI_OFFSET,
  relaxedHold,
  SHOULDER_WIDTH,
  shoulderAt,
  tether,
  toChest,
  type Body,
  type Spot
} from "@/lab/experiments/poi-reach/reach";

const body: Body = { size: 1, mobility: 1, step: false, straight: false };
const spot = (plane: PlaneId, angle: number): Spot => ({ plane, angle });
const wheel = (angle: number) => spot("wheel", angle);
function open(left: Spot, right: Spot, change: Partial<Body> = {}, near = 0) {
  return openChest({ left, right }, { ...body, ...change }, near);
}
/** The same pose in a mirror. */
const mirror = ({ plane, angle }: Spot): Spot =>
  plane === "wheel" ? { plane, angle } : { plane, angle: 180 - angle };

const normal = { wall: "z", floor: "y", wheel: "x" } as const;

describe("plane circles", () => {
  it("puts each plane where the performer would call it, facing forward", () => {
    expect(handPoint(spot("wall", 30), "right", 1).z).toBeGreaterThan(0.3);
    expect(handPoint(wheel(30), "right", 1).x).toBeGreaterThan(SHOULDER_WIDTH);
    expect(handPoint(wheel(30), "left", 1).x).toBeLessThan(-SHOULDER_WIDTH);
    // The horizontal circle runs just under the shoulders, where the wall circle is centred.
    const level = handPoint(spot("wall", 0), "right", 1).y;
    expect(handPoint(spot("floor", 30), "right", 1).y).toBeLessThan(level);
  });

  it("swings the poi to one side of the hand's plane or the other", () => {
    for (const plane of PLANES)
      for (let angle = 0; angle < 360; angle += 30) {
        const hand = handPoint(spot(plane, 70), "right", 1);
        const poi = (side: number) => tether(plane, angle, side, hand, shoulderAt("right", 0));
        const [a, b] = [poi(1), poi(-1)];
        expect(a[normal[plane]]).toBeGreaterThanOrEqual(POI_OFFSET);
        expect(b[normal[plane]]).toBeLessThanOrEqual(-POI_OFFSET);
        expect(Math.hypot(a.x, a.y, a.z)).toBeCloseTo(Math.hypot(b.x, b.y, b.z), 9);
      }
  });

  it("points a poi straight out along the arm at the hand's own angle", () => {
    for (const plane of PLANES) {
      const hand = handPoint(spot(plane, 70), "right", 1);
      const middle = handPoint(spot(plane, 70), "right", 0);
      const out = tether(plane, 70, 0, hand, shoulderAt("right", 0));
      const along =
        out.x * (hand.x - middle.x) + out.y * (hand.y - middle.y) + out.z * (hand.z - middle.z);
      expect(along).toBeCloseTo(ARM * Math.hypot(out.x, out.y, out.z), 6);
    }
  });

  it.each([1, -1])("keeps a folding poi on its own side of a slanting arm, side %s", (side) => {
    for (const plane of PLANES)
      for (let angle = 0; angle < 360; angle += 15) {
        const { turn } = open(spot(plane, angle + 180), spot(plane, angle), { straight: true });
        const hand = handAt(spot(plane, angle), "right", turn, { ...body, straight: true });
        const shoulder = shoulderAt("right", turn);
        const poi = tether(plane, angle + 180, side, hand, shoulder);
        // Where the arm is beside the poi, the same way along from the hand to the shoulder.
        const along = Math.hypot(poi.x, poi.y, poi.z) / ARM;
        const arm = (shoulder[normal[plane]] - hand[normal[plane]]) * along;
        expect(side * (poi[normal[plane]] - arm)).toBeGreaterThan(0.1);
      }
  });

  it("turns the chest to the right for a positive angle", () => {
    const ahead = toChest({ x: 1, y: 0, z: 0 }, 90);
    expect(ahead.x).toBeCloseTo(0);
    expect(ahead.z).toBeCloseTo(1);
  });
});

describe("opening the chest", () => {
  it("stays facing forward when both hands are easy there", () => {
    for (const verdict of [open(wheel(0), wheel(0)), open(spot("wall", 180), spot("wall", 0))]) {
      expect(ease(verdict)).toBe("easy");
      expect(verdict.turn).toBe(0);
    }
  });

  it("opens towards the arm that goes back", () => {
    const left = open(wheel(180), wheel(0));
    const right = open(wheel(0), wheel(180));
    expect(left.turn).toBeLessThan(-30);
    expect(right.turn).toBeGreaterThan(30);
    expect([ease(left), ease(right)]).toEqual(["easy", "easy"]);
  });

  it.each([0.7, 1])("refuses both hands straight back at %s arm lengths", (size) => {
    const verdict = open(wheel(180), wheel(180), { size });
    expect(ease(verdict)).toBe("no");
    // Some very mobile people can. It should still never look comfortable.
    const mobile = open(wheel(180), wheel(180), { size, mobility: 1.6 });
    expect(ease(mobile)).not.toBe("easy");
  });

  it.each([true, false])(
    "passes a front wall hand in front of the body, straight %s",
    (straight) => {
      for (const other of [0, 60, 120, 180, 240, 300])
        for (const angle of [120, 144, 165, 186, 210, 240]) {
          const right = spot("wall", angle);
          const { turn } = open(wheel(other), right, { straight });
          const { z } = toChest(handAt(right, "right", turn, { ...body, straight }), turn);
          expect(z).toBeGreaterThan(0.1);
        }
    }
  );

  it("finds crossing in front comfortable, and crossing both arms possible", () => {
    const crossing = open(wheel(0), spot("wall", 186));
    expect(crossing.turn).toBeLessThan(-20);
    expect(ease(crossing)).toBe("easy");
    expect(ease(open(spot("wall", 0), spot("wall", 180)))).toBe("stretch");
  });

  it("brings a relaxed hand in rather than past the end of the arm", () => {
    const { x } = handAt(spot("wall", 180), "right", 0, body);
    expect(x).toBeLessThan(-0.5);
    expect(x).toBeGreaterThan(-0.9);
    expect(handAt(wheel(0), "right", 0, { ...body, size: 0.6 }).z).toBeCloseTo(0.6 * ARM, 6);
  });

  it("lets stepping feet turn round to hands that are behind", () => {
    const behind = spot("floor", 270);
    expect(open(behind, behind, { size: 0.7 }).amount).toBeGreaterThan(0.4);
    const stepped = open(behind, behind, { size: 0.7, step: true });
    expect(ease(stepped)).toBe("easy");
    expect(Math.abs(stepped.turn)).toBeGreaterThan(90);
  });

  it("carries on turning the same way when stepping past the back", () => {
    const behind = spot("floor", 270);
    expect(open(behind, behind, { size: 0.7, step: true }, 170).turn).toBeGreaterThan(90);
    expect(open(behind, behind, { size: 0.7, step: true }, -170).turn).toBeLessThan(-90);
  });

  it("treats left and right alike", () => {
    for (const plane of PLANES)
      for (const otherPlane of PLANES)
        for (let a = 10; a < 360; a += 70)
          for (let b = 25; b < 360; b += 70) {
            const left = spot(plane, a);
            const right = spot(otherPlane, b);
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
      handAt(wheel(angle), "right", turn, { ...body, straight: true })
    );
    const shoulder = {
      y: handPoint(wheel(0), "right", 0).y,
      z: -SHOULDER_WIDTH * Math.sin((turn * Math.PI) / 180)
    };
    const radii = points.map(({ y, z }) => Math.hypot(y - shoulder.y, z - shoulder.z));
    for (const radius of radii) expect(radius).toBeCloseTo(radii[0], 9);
  });

  it("reaches further forward and back when the chest opens", () => {
    const { turn } = open(wheel(180), wheel(0), straight);
    expect(turn).toBeLessThan(-30);
    expect(size(wheel(0), "right", turn)).toBeGreaterThan(1.1);
    expect(size(wheel(180), "left", turn)).toBeGreaterThan(1.1);
    expect(size(wheel(0), "right", 0)).toBeCloseTo(1, 1);
  });

  it("still refuses both hands straight back", () => {
    expect(ease(open(wheel(180), wheel(180), straight))).toBe("no");
  });

  it("hangs the elbow and keeps the shoulder down unless the hand is overhead", () => {
    for (const z of [-1, 0, 1]) {
      const { elbow, lift } = relaxedHold({ x: 0.4, y: 0.15, z }, "right", false);
      expect(elbow.y).toBeLessThan(-0.8);
      expect(lift).toBeLessThan(0);
    }
    expect(relaxedHold({ x: 0.4, y: 1.2, z: 0 }, "right", false).lift).toBeGreaterThan(0.1);
  });

  it.each([true, false])(
    "never lines the elbow up with the arm in a spin, straight %s",
    (straight) => {
      for (const plane of ["wheel", "wall"] as const)
        for (const apart of [0, 180])
          for (let angle = 0; angle < 360; angle += 3) {
            const hand = spot(plane, angle);
            const { turn } = open(spot(plane, angle + apart), hand, { straight });
            const at = handAt(hand, "right", turn, { ...body, straight });
            const { x, y, z } = shoulderAt("right", turn);
            const arm = toChest({ x: at.x - x, y: at.y - y, z: at.z - z }, turn);
            const { elbow } = relaxedHold(toChest(at, turn), "right", straight);
            const dot = arm.x * elbow.x + arm.y * elbow.y + arm.z * elbow.z;
            const lengths = Math.hypot(arm.x, arm.y, arm.z) * Math.hypot(elbow.x, elbow.y, elbow.z);
            // At least 8 degrees apart. Any closer and the elbow whips round as the arm passes.
            expect(Math.abs(dot / lengths)).toBeLessThan(Math.cos((8 * Math.PI) / 180));
          }
    }
  );
});
