import { readFileSync } from "node:fs";
import { VRMLoaderPlugin, type VRM, type VRMHumanBoneName } from "@pixiv/three-vrm";
import { Vector3 } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { beforeAll, describe, expect, it } from "vitest";

import { compileMotion, patterns } from "@/lab/experiments/poi-performer/patterns";
import { createPerformer } from "@/lab/experiments/poi-performer/performer";

// Exercise the actual skinned rig without DOM image decoding. Only the
// in-memory copy loses its textures. The GLB binary chunk stays untouched.
async function loadRig(): Promise<VRM> {
  const bytes = readFileSync(new URL("../../../../public/models/vrm/Aurora.vrm", import.meta.url));
  const end = 20 + bytes.readUInt32LE(12);
  const gltf = JSON.parse(bytes.toString("utf8", 20, end));
  gltf.materials = gltf.materials.map(() => ({}));
  delete gltf.extensions.VRM.materialProperties;
  delete gltf.extensions.VRM.meta.texture;
  delete gltf.images;
  delete gltf.textures;
  bytes.fill(32, 20, end);
  bytes.write(JSON.stringify(gltf), 20);
  const loader = new GLTFLoader().register((parser) => new VRMLoaderPlugin(parser));
  const asset = await loader.parseAsync(Uint8Array.from(bytes).buffer, "");
  return asset.userData.vrm;
}

describe("Aurora performer", () => {
  let vrm: VRM;
  let pose: ReturnType<typeof createPerformer>;
  beforeAll(async () => {
    vrm = await loadRig();
    pose = createPerformer(vrm);
  });
  function point(name: VRMHumanBoneName) {
    return vrm.humanoid.getRawBoneNode(name)!.getWorldPosition(new Vector3());
  }
  const low = compileMotion(patterns([]).find((p) => p.id === "low")!.graph);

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
          const { x, y, z } = targets[side]!.hand;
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
        expect(maxStep).toBeLessThan(0.075);
        expect(last.distanceTo(start)).toBeLessThan(1e-7);
        expect(pose(motion.sample(motion.duration))[side]).toEqual(rest[side]);
      }
    }
  );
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
