import { readFileSync } from "node:fs";
import { VRMLoaderPlugin, type VRM, type VRMHumanBoneName } from "@pixiv/three-vrm";
import { Line3, Vector3 } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { beforeAll, describe, expect, it } from "vitest";

import {
  buildCosmoBeatGraph,
  VALID_COSMO_PAIRS
} from "@/lab/experiments/mel-body-tracing/explorers/cosmoRules";
import {
  compileMotion,
  patterns,
  type PerformerTargets
} from "@/lab/experiments/poi-performer/patterns";
import { createPerformer } from "@/lab/experiments/poi-performer/performer";
import { stage } from "@/lab/experiments/poi-performer/staging";

// Exercise the actual skinned rig. The converted avatar has no textures to decode.
async function loadRig(): Promise<VRM> {
  const bytes = readFileSync(
    new URL("../../../../public/models/vrm/NeutralPerformer.vrm", import.meta.url)
  );
  const loader = new GLTFLoader().register((parser) => new VRMLoaderPlugin(parser));
  const asset = await loader.parseAsync(Uint8Array.from(bytes).buffer, "");
  return asset.userData.vrm;
}

describe("neutral performer", () => {
  let vrm: VRM;
  let perform: ReturnType<typeof createPerformer>;
  const pose = (targets: PerformerTargets) => perform(stage(targets));
  beforeAll(async () => {
    vrm = await loadRig();
    perform = createPerformer(vrm);
  });
  function point(name: VRMHumanBoneName) {
    return vrm.humanoid.getRawBoneNode(name)!.getWorldPosition(new Vector3());
  }
  const low = compileMotion(patterns([]).find((p) => p.id === "low-open")!.graph);

  it("keeps the elbow behind the waist at the back hold and opens through the native gate", () => {
    for (const [time, side] of [
      [0, 1],
      [0.75, 1],
      [1.75, -1],
      [2, -1],
      [2.75, -1],
      [3.75, 1]
    ]) {
      const right = low.sample(time).right!;
      pose({ right });
      const elbow = point("rightLowerArm");
      expect(elbow.z * side).toBeGreaterThan(0.15);
      expect(elbow.y).toBeLessThan(point("rightUpperArm").y);
      expect(point("leftHand").y).toBeLessThan(-0.6);
    }
    pose(low.sample(1.25));
    expect(point("rightLowerArm").x).toBeGreaterThan(0.5);
  });

  it.each(patterns([]))(
    "$id keeps measured lengths, planted feet, grip exits and continuous elbows through the loop",
    ({ graph }) => {
      const motion = compileMotion(graph);
      const rest = pose(motion.sample(0));
      for (const side of ["left", "right"] as const) {
        const start = point(`${side}LowerArm`);
        const foot = point(`${side}Foot`);
        const upper = start.distanceTo(point(`${side}UpperArm`));
        const lower = start.distanceTo(point(`${side}Hand`));
        let last = start;
        let maxStep = 0,
          maxError = 0;
        for (let i = 1; i <= 120 * motion.duration; i++) {
          const targets = motion.sample(i / 120);
          const grip = pose(targets)[side];
          const { x, y, z } = stage(targets).arms[side]!.hand;
          const elbow = point(`${side}LowerArm`),
            wrist = point(`${side}Hand`);
          maxError = Math.max(
            maxError,
            grip.distanceTo(new Vector3(x, y, -z)),
            point(`${side}Foot`).distanceTo(foot),
            Math.abs(elbow.distanceTo(point(`${side}UpperArm`)) - upper),
            Math.abs(elbow.distanceTo(wrist) - lower)
          );
          expect(grip.distanceTo(wrist)).toBeGreaterThan(0.12);
          maxStep = Math.max(maxStep, elbow.distanceTo(last));
          last = elbow;
        }
        expect(maxError).toBeLessThan(1e-5);
        expect(maxStep).toBeLessThan(0.06);
        expect(last.distanceTo(start)).toBeLessThan(1e-7);
        expect(pose(motion.sample(motion.duration))[side]).toEqual(rest[side]);
      }
    }
  );
  // Bone centre lines against a slim body, in world units (one unit is about 56 cm).
  function clearances(motion: ReturnType<typeof compileMotion>) {
    let torso = Infinity,
      head = Infinity,
      forearms = Infinity,
      gripError = 0;
    for (let i = 0; i < 60 * motion.duration; i++) {
      const staging = stage(motion.sample(i / 60));
      const grips = perform(staging);
      const cos = Math.cos(staging.yaw),
        sin = Math.sin(staging.yaw);
      const lines = (["left", "right"] as const).map((side) => {
        const elbow = point(`${side}LowerArm`);
        const { x: gx, y: gy, z: gz } = staging.arms[side]!.hand;
        gripError = Math.max(gripError, grips[side].distanceTo(new Vector3(gx, gy, -gz)));
        const forearm = new Line3(elbow, grips[side]);
        const upperHalf = new Line3(elbow, point(`${side}UpperArm`).lerp(elbow, 0.5));
        for (const line of [forearm, upperHalf]) {
          for (let q = 0; q <= 1; q += 0.1) {
            const { x, y, z } = line.at(q, new Vector3());
            const across = x * cos + z * sin;
            const depth = x * sin - z * cos;
            if (y < 0.05 && y > -0.75)
              torso = Math.min(torso, Math.hypot(across / 0.31, depth / 0.2));
            if (y > 0.38) head = Math.min(head, Math.hypot(x / 0.15, (z + 0.03) / 0.18));
          }
        }
        return forearm;
      });
      for (let q = 0; q <= 1; q += 0.05) {
        const p = lines[0].at(q, new Vector3());
        const nearest = lines[1].closestPointToPoint(p, true, new Vector3());
        forearms = Math.min(forearms, p.distanceTo(nearest));
      }
    }
    return { torso, head, forearms, gripError };
  }

  it.each(patterns([]))(
    "$id keeps the arms outside the torso, head and each other",
    ({ graph }) => {
      const { torso, head, forearms } = clearances(compileMotion(graph));
      expect(torso).toBeGreaterThan(0.98);
      expect(head).toBeGreaterThan(1.1);
      expect(forearms).toBeGreaterThan(0.075);
    }
  );

  // Two arms sharing one side of the body, along their whole visible length.
  function meeting(motion: ReturnType<typeof compileMotion>) {
    let gap = Infinity,
      outside = Infinity;
    for (let i = 0; i < 60 * motion.duration; i++) {
      const targets = motion.sample(i / 60);
      const staging = stage(targets);
      const grips = perform(staging);
      const over = targets.left!.under ? "right" : "left";
      const under = targets.left!.under ? "left" : "right";
      const arm = (side: "left" | "right") => {
        const elbow = point(`${side}LowerArm`);
        const upper = new Line3(point(`${side}UpperArm`).lerp(elbow, 0.35), elbow);
        return [upper, new Line3(elbow, grips[side])];
      };
      const [outer, inner] = [arm(over), arm(under)];
      for (const a of outer) {
        for (const b of inner) {
          for (const [line, other] of [
            [a, b],
            [b, a]
          ]) {
            for (let q = 0; q <= 1; q += 0.1) {
              const p = line.at(q, new Vector3());
              gap = Math.min(gap, p.distanceTo(other.closestPointToPoint(p, true, new Vector3())));
            }
          }
        }
      }
      if (Math.abs(staging.arms.left!.stack) < 0.05) continue;
      // Where the later forearm crosses the first arm, seen from the front or back.
      const { start: a, end: b } = outer[1];
      for (const { start: c, end: d } of inner) {
        const cross = (b.x - a.x) * (d.y - c.y) - (b.y - a.y) * (d.x - c.x);
        const t = ((c.x - a.x) * (d.y - c.y) - (c.y - a.y) * (d.x - c.x)) / cross;
        const u = ((c.x - a.x) * (b.y - a.y) - (c.y - a.y) * (b.x - a.x)) / cross;
        if (!(t >= 0 && t <= 1 && u >= 0 && u <= 1)) continue;
        // The avatar faces -Z.
        const outward = targets.left!.route > 0 ? -1 : 1;
        const depth = a.z + t * (b.z - a.z) - (c.z + u * (d.z - c.z));
        outside = Math.min(outside, outward * depth);
      }
    }
    return { gap, outside };
  }

  it.each(patterns([]).filter(({ id }) => id !== "reel"))(
    "$id keeps the first arm against the body and the whole of both arms apart",
    ({ graph }) => {
      const { gap, outside } = meeting(compileMotion(graph));
      expect(gap).toBeGreaterThan(0.08);
      expect(outside).toBeGreaterThan(0.08);
    }
  );

  it.each(patterns([]))("$id keeps the poi balls out of the torso", ({ graph }) => {
    const motion = compileMotion(graph);
    for (let i = 0; i < 60 * motion.duration; i++) {
      const { yaw, arms } = stage(motion.sample(i / 60));
      for (const side of ["left", "right"] as const) {
        const { x, y, z } = arms[side]!.head;
        if (y > 0.2 || y < -0.75) continue;
        const across = x * Math.cos(yaw) - z * Math.sin(yaw);
        const depth = x * Math.sin(yaw) + z * Math.cos(yaw);
        expect(Math.hypot(across / 0.31, depth / 0.2)).toBeGreaterThan(1.1);
      }
    }
  });

  // Saved graphs can hold any cosmo, so the rig has to generalise past the menu. Forearm contact
  // is not asserted here: hands do brush in the closer high-back timings.
  const variations = VALID_COSMO_PAIRS.flatMap(([a, b]) =>
    ([0, 1, 2, 3, 4] as const).flatMap((offset) =>
      (
        [
          { mode: "opposite", flow: "inwards" },
          { mode: "same", direction: "clockwise" }
        ] as const
      ).map((direction) => ({ a, b, offset, direction, mode: direction.mode }))
    )
  );
  it.each(variations)("reaches around the body for $a / $b, offset $offset, $mode", (config) => {
    const { a, b, offset, direction } = config;
    const graph = buildCosmoBeatGraph({ left: { a, b }, right: { a, b }, offset, direction });
    const { torso, head, gripError } = clearances(compileMotion(graph));
    expect(gripError).toBeLessThan(1e-5);
    expect(torso).toBeGreaterThan(0.85);
    expect(head).toBeGreaterThan(1.1);
  });

  it("reconstructs the same raw skeleton after seeking across a transfer", () => {
    const snapshot = () => {
      pose(low.sample(0.8));
      vrm.scene.updateMatrixWorld(true);
      return Object.values(vrm.humanoid.rawHumanBones).map((b) => b.node.matrixWorld.toArray());
    };
    const first = snapshot();
    pose(low.sample(2.2));
    pose({ right: low.sample(3.9).right! });
    expect(snapshot()).toEqual(first);
  });
});
