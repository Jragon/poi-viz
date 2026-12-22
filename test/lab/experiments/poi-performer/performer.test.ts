import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { VRMLoaderPlugin, type VRM, type VRMHumanBoneName } from "@pixiv/three-vrm";
import { Line3, Vector3 } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { beforeAll, describe, expect, it } from "vitest";

import {
  buildCosmoBeatGraph,
  VALID_COSMO_PAIRS
} from "@/lab/experiments/mel-body-tracing/explorers/cosmoRules";
import { planReach } from "@/lab/experiments/poi-performer/planReach";
import { createPatternRegistry } from "@/patterns/usePatternRegistry";
import { compileMotion, beatPresets, patterns } from "@/lab/experiments/poi-performer/patterns";
import { createPerformer } from "@/lab/experiments/poi-performer/performer";
import { choreograph } from "@/lab/experiments/poi-performer/staging";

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
  beforeAll(async () => {
    vrm = await loadRig();
    perform = createPerformer(vrm);
  });
  function point(name: VRMHumanBoneName) {
    return vrm.humanoid.getRawBoneNode(name)!.getWorldPosition(new Vector3());
  }
  // Frozen before introducing authored and stall playback. Sample the actual avatar,
  // including the in-between poses, to a millionth of a scene unit.
  it.each(beatPresets())("$id retains Mel's complete movement", ({ graph }) => {
    const motion = compileMotion(graph);
    const pose = choreograph(motion);
    const trace = createHash("sha256");
    for (let i = 0; i < 120; i++) {
      const frame = pose((motion.duration * i) / 120);
      const grips = perform(frame);
      const values = [motion.duration, frame.yaw, ...point("chest").toArray()];
      for (const side of ["left", "right"] as const) {
        const { x, y, z } = frame.arms[side]!.head;
        values.push(
          ...point(`${side}UpperArm`).toArray(),
          ...point(`${side}LowerArm`).toArray(),
          ...point(`${side}Hand`).toArray(),
          ...grips[side].toArray(),
          x,
          y,
          z
        );
      }
      trace.update(JSON.stringify(values.map((n) => Math.round(n * 1e6))));
    }
    expect(trace.digest("hex")).toMatchSnapshot();
  });

  const registry = createPatternRegistry({ storage: null });
  const planePatterns = patterns(registry.entries.value).filter(
    (p) => p.source.kind !== "beat-graph"
  );
  it.each(planePatterns)(
    "$name keeps grips, elbows and sleeves continuous on the actual rig",
    ({ source }) => {
      if (source.kind === "beat-graph") throw Error("Expected a plane pattern");
      const { pose, duration, hands, warnings } = planReach(source);
      expect(warnings).toEqual([]);
      const frames = Math.ceil(duration * 120);
      const measure = (side: "left" | "right") => ({
        elbow: point(`${side}LowerArm`),
        upper: vrm.humanoid.getRawBoneNode(`${side}UpperArm`)!.quaternion.clone(),
        lower: vrm.humanoid.getRawBoneNode(`${side}LowerArm`)!.quaternion.clone(),
        foot: point(`${side}Foot`)
      });
      perform(pose(0));
      const last = { left: measure("left"), right: measure("right") };
      let error = 0,
        back = 0,
        extension = 0,
        jump = 0,
        twist = 0;
      for (let i = 1; i <= frames; i++) {
        const frame = pose((duration * i) / frames);
        const grips = perform(frame);
        for (const side of hands) {
          const { x, y, z } = frame.arms[side]!.hand;
          const now = measure(side);
          const shoulder = point(`${side}UpperArm`);
          const relative = now.elbow.clone().sub(shoulder);
          const before = last[side];
          error = Math.max(
            error,
            grips[side].distanceTo(new Vector3(x, y, -z)),
            now.foot.distanceTo(before.foot)
          );
          extension = Math.max(extension, grips[side].distanceTo(shoulder));
          back = Math.max(
            back,
            relative.z * Math.cos(frame.yaw) - relative.x * Math.sin(frame.yaw)
          );
          jump = Math.max(jump, now.elbow.distanceTo(before.elbow));
          twist = Math.max(twist, now.upper.angleTo(before.upper), now.lower.angleTo(before.lower));
          last[side] = now;
        }
      }
      expect(error).toBeLessThan(1e-5);
      expect(extension).toBeLessThan(1.1);
      expect(back).toBeLessThan(0.26);
      expect(jump).toBeLessThan(0.11);
      expect(twist).toBeLessThan(0.45);
    }
  );

  it.each([
    ...planePatterns.filter((p) => p.name === "itai 3d" || p.source.kind === "stall-graph"),
    {
      name: "Split wall",
      source: {
        kind: "stall-graph",
        draft: {
          version: 1,
          beatCount: 4,
          tracks: { left: ["U", "R", "D", "L"], right: ["D", "L", "U", "R"] }
        }
      } as const
    }
  ])(
    "$name leaves room between the grips and forearms through each crossing",
    ({ source, name }) => {
      if (source.kind === "beat-graph") throw Error();
      const { pose, duration } = planReach(source);
      let hands = Infinity,
        forearms = Infinity,
        ball = Infinity,
        ribs = Infinity;
      for (let i = 0; i < duration * 120; i++) {
        const frame = pose(i / 120);
        const grips = perform(frame);
        const left = new Line3(point("leftLowerArm"), grips.left);
        const right = new Line3(point("rightLowerArm"), grips.right);
        hands = Math.min(hands, grips.left.distanceTo(grips.right));
        for (const side of ["left", "right"] as const) {
          const line = side === "left" ? left : right;
          const { x, y, z } = frame.arms[side]!.head;
          const centre = new Vector3(x, y, -z);
          ball = Math.min(
            ball,
            centre.distanceTo(line.closestPointToPoint(centre, true, new Vector3()))
          );
        }
        for (let k = 0; k <= 20; k++) {
          const p = left.at(k / 20, new Vector3());
          forearms = Math.min(
            forearms,
            p.distanceTo(right.closestPointToPoint(p, true, new Vector3()))
          );
        }
        // Check elbow depth against the turned chest, not world Z.
        if (name === "itai 3d")
          for (const { start } of [left, right]) {
            const elbow = start.clone().applyAxisAngle(new Vector3(0, 1, 0), frame.yaw);
            if (Math.abs(elbow.x) < 0.26 && elbow.y < 0.35) ribs = Math.min(ribs, -elbow.z);
          }
      }
      // Distances are between centre lines. At the tightest crossings the
      // sleeves should nearly brush (about 8–10 cm between forearm axes).
      expect(hands).toBeGreaterThan(0.2);
      expect(forearms).toBeGreaterThan(0.13);
      if (
        ["itai 3d", "Three-plane stalls", "Three-plane stalls · crossed", "Split wall"].includes(
          name
        )
      )
        expect(forearms).toBeLessThan(0.19);
      expect(ball).toBeGreaterThan(name === "Split wall" ? 0.1 : 0.13);
      if (name === "itai 3d") {
        expect(Number.isFinite(ribs)).toBe(true);
        expect(ribs).toBeGreaterThan(0.3);
      }
    }
  );

  const low = compileMotion(beatPresets().find((p) => p.id === "low-open")!.graph);
  const both = choreograph(low);
  const rightOnly = choreograph(low, ["right"]);

  it("keeps the elbow behind the waist at the back hold and opens through the native gate", () => {
    for (const [time, side] of [
      [0, 1],
      [0.75, 1],
      [1.75, -1],
      [2, -1],
      [2.75, -1],
      [3.75, 1]
    ]) {
      perform(rightOnly(time));
      const elbow = point("rightLowerArm");
      expect(elbow.z * side).toBeGreaterThan(0.15);
      expect(elbow.y).toBeLessThan(point("rightUpperArm").y);
      expect(point("leftHand").y).toBeLessThan(-0.6);
    }
    perform(both(1.25));
    expect(point("rightLowerArm").x).toBeGreaterThan(0.5);
  });

  it.each(beatPresets())(
    "$id keeps measured lengths, planted feet, grip exits and continuous elbows through the loop",
    ({ graph }) => {
      const motion = compileMotion(graph);
      const pose = choreograph(motion);
      const rest = perform(pose(0));
      for (const side of ["left", "right"] as const) {
        const start = point(`${side}LowerArm`);
        const foot = point(`${side}Foot`);
        const upper = start.distanceTo(point(`${side}UpperArm`));
        const lower = start.distanceTo(point(`${side}Hand`));
        let last = start;
        let maxStep = 0,
          maxError = 0;
        for (let i = 1; i <= 120 * motion.duration; i++) {
          const staging = pose(i / 120);
          const grip = perform(staging)[side];
          const { x, y, z } = staging.arms[side]!.hand;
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
        expect(perform(pose(motion.duration))[side]).toEqual(rest[side]);
      }
    }
  );
  // Bone centre lines against a slim body, in world units (one unit is about 56 cm).
  function clearances(motion: ReturnType<typeof compileMotion>) {
    let torso = Infinity,
      head = Infinity,
      gripError = 0;
    const pose = choreograph(motion);
    for (let i = 0; i < 60 * motion.duration; i++) {
      const staging = pose(i / 60);
      const grips = perform(staging);
      const cos = Math.cos(staging.yaw),
        sin = Math.sin(staging.yaw);
      for (const side of ["left", "right"] as const) {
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
      }
    }
    return { torso, head, gripError };
  }

  it.each(beatPresets())("$id keeps the arms outside the torso and head", ({ graph }) => {
    const { torso, head } = clearances(compileMotion(graph));
    expect(torso).toBeGreaterThan(0.98);
    expect(head).toBeGreaterThan(1.1);
  });

  it.each(beatPresets())(
    "$id moves the hands, elbows and poi without snapping",
    ({ id, graph }) => {
      const motion = compileMotion(graph);
      const pose = choreograph(motion);
      const step = 1 / 240;
      const count = Math.round(motion.duration * 240);
      const tracks: Record<string, Vector3[]> = { hand: [], elbow: [], poi: [] };
      for (let i = 0; i < count; i++) {
        const staging = pose(i * step);
        tracks.hand.push(perform(staging).right.clone());
        tracks.elbow.push(point("rightLowerArm"));
        const { x, y, z } = staging.arms.right!.head;
        tracks.poi.push(new Vector3(x, y, z));
      }
      // Peak jerk in world units/s³. The beat graph's own hands reach about 800, and stacking arms as
      // they met used to reach 45,000.
      const jerk = (track: Vector3[]) =>
        Math.max(
          ...track.map((p, i) => {
            const at = (k: number) => track[(i + k + count) % count];
            const change = at(2)
              .clone()
              .addScaledVector(at(1), -3)
              .addScaledVector(p, 3)
              .sub(at(-1));
            return change.length() / step ** 3;
          })
        );
      expect(jerk(tracks.hand)).toBeLessThan(400);
      expect(jerk(tracks.poi)).toBeLessThan(1500);
      // Elbows swing round quickly behind the head.
      expect(jerk(tracks.elbow)).toBeLessThan(id === "high" || id === "diagonal" ? 2600 : 1000);
    }
  );

  it.each(beatPresets())("$id keeps the poi balls out of the torso", ({ graph }) => {
    const motion = compileMotion(graph);
    const pose = choreograph(motion);
    for (let i = 0; i < 60 * motion.duration; i++) {
      const { yaw, arms } = pose(i / 60);
      for (const side of ["left", "right"] as const) {
        const { x, y, z } = arms[side]!.head;
        if (y > 0.2 || y < -0.75) continue;
        const across = x * Math.cos(yaw) - z * Math.sin(yaw);
        const depth = x * Math.sin(yaw) + z * Math.cos(yaw);
        expect(Math.hypot(across / 0.31, depth / 0.2)).toBeGreaterThan(1.1);
      }
    }
  });

  // Saved graphs can hold any cosmo, so the rig has to generalise past the menu. Crossed arms may
  // brush each other anywhere: smooth movement matters more.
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
      perform(both(0.8));
      vrm.scene.updateMatrixWorld(true);
      return Object.values(vrm.humanoid.rawHumanBones).map((b) => b.node.matrixWorld.toArray());
    };
    const first = snapshot();
    perform(both(2.2));
    perform(rightOnly(3.9));
    expect(snapshot()).toEqual(first);
  });
});
