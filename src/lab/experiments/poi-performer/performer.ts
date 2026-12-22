import type { VRM, VRMHumanBoneName } from "@pixiv/three-vrm";
import { Matrix4, MathUtils, Vector3 as V, type Object3D } from "three";
import { buildVrmRigProfile, type TargetRigSide } from "../vrm-rig/vrmRigProfile";
import type { PerformerTargets, PoiTarget } from "./patterns";

const sides = ["left", "right"] as const;
const sign = (side: TargetRigSide) => (side === "right" ? 1 : -1);
const position = (bone: Object3D) => bone.getWorldPosition(new V());
const front = new V(0, 0, -1); // Aurora in the normalized T-pose
const down = new V(0, -1, 0);
const up = new V(0, 1, 0);

// Orient both the long axis and the hinge. A shortest swing alone leaves
// forearm roll undefined at the opposite shoulder.
function basis(axis: V, reference: V) {
  const x = axis.clone().normalize();
  const z = new V().crossVectors(x, reference);
  if (z.lengthSq() < 1e-10) z.crossVectors(x, Math.abs(x.y) < 0.9 ? up : front);
  z.normalize();
  return new Matrix4().makeBasis(x, new V().crossVectors(z, x), z);
}

function aim(bone: Object3D, rest: V, axis: V, roll: V) {
  const inverse = bone.parent!.matrixWorld.clone().invert();
  const axes = basis(
    axis.clone().transformDirection(inverse),
    roll.clone().transformDirection(inverse)
  );
  bone.quaternion.setFromRotationMatrix(axes.multiply(basis(rest, front).transpose()));
  bone.updateWorldMatrix(false, true);
}

// The pole selects a point on the elbow/knee circle. Saturate unreachable
// chains without stretching the mesh. The real grip remains measurable.
function hinge(base: V, target: V, first: number, second: number, pole: V) {
  const ray = target.clone().sub(base);
  const distance = ray.length();
  if (distance < 1e-5) ray.copy(down);
  const d = MathUtils.clamp(distance, Math.abs(first - second) + 1e-6, first + second - 1e-6);
  ray.normalize();
  const along = (first ** 2 - second ** 2 + d ** 2) / (2 * d);
  const radius = Math.sqrt(Math.max(0, first ** 2 - along ** 2));
  const normal = pole.clone().projectOnPlane(ray);
  if (normal.lengthSq() < 1e-10)
    normal.copy(Math.abs(ray.y) < 0.9 ? up : front).projectOnPlane(ray);
  const proximal = ray.clone().multiplyScalar(along).addScaledVector(normal.normalize(), radius);
  return { proximal, distal: ray.multiplyScalar(d).sub(proximal) };
}

function crossing(target: PoiTarget, side: TargetRigSide) {
  return MathUtils.clamp(0.5 - sign(side) * target.hand.x, 0, 1);
}

export function conflictingTurns(targets: PerformerTargets) {
  const { left, right } = targets;
  return !!(
    left &&
    right &&
    left.route * right.route > 0 &&
    crossing(left, "left") > 0.7 &&
    crossing(right, "right") > 0.7
  );
}

function torsoTurn(targets: PerformerTargets) {
  let turn = 0,
    count = 0;
  for (const side of sides) {
    const target = targets[side];
    if (!target) continue;
    const across = crossing(target, side);
    // Let the shoulders alternate on a native reel. As the hands cross,
    // turn into the wrap instead, with both arms voting on a single yaw.
    turn += sign(side) * (0.52 * target.hand.z * (1 - across) - target.route * across);
    count++;
  }
  return (1.18 * turn) / Math.max(1, count);
}

export function createPerformer(vrm: VRM) {
  const profile = buildVrmRigProfile(vrm);
  function bone(name: VRMHumanBoneName) {
    const node = vrm.humanoid.getNormalizedBoneNode(name);
    if (!node) throw Error("Missing performer bone " + name);
    return node;
  }
  const { scene, humanoid } = vrm;
  const scale = 0.99 / profile.modelArmReach;
  // +X is the performer's right in Mel's rear diagrams. Aurora faces -Z.
  scene.scale.setScalar(scale);
  scene.position.set(0, 0.24 - profile.arms.right.shoulderSocket.y * scale, -0.073);
  scene.updateMatrixWorld(true);
  const pelvis = bone("hips");
  const hipsRest = pelvis.position.clone();

  function prepareSide(side: TargetRigSide) {
    const s = sign(side);
    const shoulder = bone(`${side}Shoulder`);
    const upper = bone(`${side}UpperArm`);
    const lower = bone(`${side}LowerArm`);
    const hand = bone(`${side}Hand`);
    const thigh = bone(`${side}UpperLeg`);
    const shin = bone(`${side}LowerLeg`);
    const foot = bone(`${side}Foot`);
    const planted = position(foot);
    planted.x = s * 0.29;
    // Exit just inside the index knuckle, on the palm side of the fist.
    const exit = bone(`${side}IndexProximal`).position.clone();
    exit.y -= 0.024;
    exit.x *= 0.83;
    const fingers = (["Index", "Middle", "Ring", "Little"] as const).flatMap((f) =>
      (["Proximal", "Intermediate", "Distal"] as const).map((j) => bone(`${side}${f}${j}`))
    );
    const thumb = bone(`${side}ThumbProximal`);
    const arm = profile.arms[side];
    const leg = profile.legs[side];

    return (target: PoiTarget | undefined, yaw: number) => {
      const support = hinge(
        position(thigh),
        planted,
        leg.upperLegLength * scale,
        leg.lowerLegLength * scale,
        new V(0.32 * s + yaw * 0.32, 0, -1)
      );
      aim(thigh, shin.position, support.proximal, new V(0.24 * s, 0, -1));
      aim(shin, foot.position, support.distal, new V(0.24 * s, 0, -1));
      aim(foot, down, down, new V(0.13 * s, 0, -1));

      const route = target?.route ?? 1;
      const across = target ? crossing(target, side) : 0;
      const height = target ? MathUtils.smoothstep(target.hand.y, -0.28, 0.27) : 0;
      const grip = target
        ? new V(target.hand.x, target.hand.y, -target.hand.z)
        : new V(0.46 * s, -0.93, -0.17).applyAxisAngle(up, -yaw * 0.65);
      shoulder.rotation.set(
        0,
        s * route * across * 0.55,
        s * (height * 0.32 * across - 0.1 + 0.2 * (1 - across) * (1 - height))
      );
      const elevation = height * 2 - 1;
      // Share axial rotation with the clavicle and forearm, keeping the
      // elbow and grip fixed even when the upper arm turns behind the back.
      const twist = target ? elevation * (0.51 - 0.31 * route) : 0;
      shoulder.rotateOnAxis(upper.position.clone().normalize(), s * twist * 0.36);
      shoulder.updateWorldMatrix(true, true);

      // Use the arm route through the native gate, even when the poi is
      // currently spinning on the other plane. Raise the pole on high lanes.
      const flank = 1 - across;
      const pole = new V(
        s * (flank - 0.62 * across),
        (height * 2 - 1) * (0.12 + 0.38 * across),
        -route * across * 1.53 +
          flank ** 4 * (0.22 + 0.26 * (1 - height) + 2.15 * (target?.hand.z ?? 0))
      );
      if (!target) pole.set(0.2 * s, -0.6, 1);
      const curl = target ? 1 : 0.25;
      for (const joint of fingers) joint.rotation.z = -s * 1.15 * curl;
      thumb.rotation.y = -s * 0.7 * curl;
      hand.rotation.y = target ? 0.28 * (target.head.x - target.hand.x) : 0;
      hand.rotation.z = target ? -s * (0.49 - 0.14 * (target.head.y - target.hand.y)) : 0;
      const toExit = hand.position.clone().add(exit.clone().applyQuaternion(hand.quaternion));
      const { proximal, distal } = hinge(
        position(upper),
        grip,
        arm.upperArmLength * scale,
        toExit.length() * scale,
        pole
      );
      aim(upper, lower.position, proximal, distal);
      upper.rotateOnAxis(lower.position.clone().normalize(), -s * twist * 0.78);
      upper.updateWorldMatrix(false, true);
      aim(lower, toExit, distal, proximal.clone().negate());
      return hand.localToWorld(exit.clone());
    };
  }
  const left = prepareSide("left"),
    right = prepareSide("right");
  return (targets: PerformerTargets) => {
    humanoid.resetNormalizedPose();
    const yaw = torsoTurn(targets);
    pelvis.position.copy(hipsRest);
    const lead = targets.right ?? targets.left;
    const beat = lead ? lead.head.y - lead.hand.y : 0;
    pelvis.position.y -= 0.043 + 0.055 * yaw * yaw - 0.012 * beat;
    pelvis.position.x += 0.022 * yaw;
    pelvis.rotation.y = -yaw * 0.34;
    bone("spine").rotation.y = -yaw * 0.23;
    bone("chest").rotation.y = -yaw * 0.23;
    bone("upperChest").rotation.y = -yaw * 0.2;
    bone("neck").rotation.y = yaw * 0.36;
    bone("head").rotation.y = yaw * 0.24;
    humanoid.normalizedHumanBonesRoot.updateMatrixWorld(true);
    const grips = { left: left(targets.left, yaw), right: right(targets.right, yaw) };
    vrm.update(0);
    return grips;
  };
}
