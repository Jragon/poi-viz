import type { VRM, VRMHumanBoneName } from "@pixiv/three-vrm";
import { Matrix4, MathUtils, Quaternion, Vector3 as V, type Object3D } from "three";
import { buildVrmRigProfile } from "../vrm-rig/vrmRigProfile";
import { sideSign, STRAIGHT, type Side, type StagedArm, type Staging } from "./staging";

const position = (bone: Object3D) => bone.getWorldPosition(new V());
const front = new V(0, 0, -1); // VRM 0.x normalized T-pose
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

/** The same aim with half the twist left out, so the sleeve does not wring at the shoulder. */
function aimSoftly(bone: Object3D, rest: V, axis: V, roll: V) {
  const local = axis.clone().transformDirection(bone.parent!.matrixWorld.clone().invert());
  const swing = new Quaternion().setFromUnitVectors(rest.clone().normalize(), local);
  aim(bone, rest, axis, roll);
  // Near half a turn the shortest twist switches direction. Keep the
  // hinge orientation there, easing back to half twist away from the seam.
  const twist = Math.abs(bone.quaternion.dot(swing));
  const alignment = rest.clone().normalize().dot(local);
  bone.quaternion.slerp(
    swing,
    0.5 * MathUtils.smoothstep(twist, 0, 0.65) * MathUtils.smoothstep(alignment, -1, -0.8)
  );
  bone.updateWorldMatrix(false, true);
}

const FLOOR_STANCE = 0.27;
/** World height of the shoulder sockets. The graph's lanes are measured from the origin. */
export const SHOULDER_HEIGHT = 0.24;
/** Arm reach in world units, which sets the avatar's scale. */
export const ARM_REACH = 0.99;

const mix = (a: V, b: V, t: number) => a.clone().lerp(b, t);

/** Elbow directions in the turned torso frame: outward, up and forward. */
const poles = {
  native: { low: new V(1, 0.05, -0.55), high: new V(1, -0.25, 0.1) },
  front: { low: new V(0.3, -0.3, 1), high: new V(0.5, -0.5, 1) },
  back: { low: new V(0.85, -0.4, -1), high: new V(0.7, 1, 0.35) }
};

const hanging = new V(0.7, -1, -0.5);
const overhead = new V(1, 0.3, 0.3);

/** `compact` is 1 when the grip is close to its own shoulder and the elbow simply hangs. */
function elbowPole({ across, height, route, stack }: StagedArm, compact: number) {
  const at = ({ low, high }: { low: V; high: V }) => mix(low, high, height);
  const wrapped = mix(at(poles.back), at(poles.front), (1 + route) / 2);
  // Folded in front, the later elbow rides a little higher so the first hand can tuck under it.
  wrapped.y += 0.125 * (1 + route) * stack;
  // A crossed arm changing from front to back lifts its elbow over the head along with the hand.
  const over =
    MathUtils.smoothstep(height * (1 - route ** 2), 0.02, 1) *
    MathUtils.smoothstep(across, 0.5, 0.85);
  return mix(mix(mix(at(poles.native), hanging, compact), wrapped, across), overhead, over);
}

export function createPerformer(vrm: VRM) {
  const profile = buildVrmRigProfile(vrm);
  function bone(name: VRMHumanBoneName) {
    const node = vrm.humanoid.getNormalizedBoneNode(name);
    if (!node) throw Error("Missing performer bone " + name);
    return node;
  }
  const { scene, humanoid } = vrm;
  const scale = ARM_REACH / profile.modelArmReach;
  // +X is the performer's right in Mel's rear diagrams. A VRM 0.x avatar faces -Z.
  const socket = profile.arms.right.shoulderSocket;
  scene.scale.setScalar(scale);
  scene.position.set(0, SHOULDER_HEIGHT - socket.y * scale, -socket.z * scale);
  scene.updateMatrixWorld(true);
  const pelvis = bone("hips");
  const hipsRest = pelvis.position.clone();

  function prepareSide(side: Side) {
    const s = sideSign(side);
    const shoulder = bone(`${side}Shoulder`);
    const upper = bone(`${side}UpperArm`);
    const lower = bone(`${side}LowerArm`);
    const hand = bone(`${side}Hand`);
    const thigh = bone(`${side}UpperLeg`);
    const shin = bone(`${side}LowerLeg`);
    const foot = bone(`${side}Foot`);
    const planted = position(foot);
    planted.x = s * FLOOR_STANCE;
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

    return (staged: StagedArm | undefined, yaw: number, pivot: number) => {
      const turned = (x: number, y: number, z: number) => new V(x, y, z).applyAxisAngle(up, -pivot);
      const support = hinge(
        position(thigh),
        planted,
        leg.upperLegLength * scale,
        leg.lowerLegLength * scale,
        turned(0.32 * s + yaw * 0.32, 0, -1)
      );
      aim(thigh, shin.position, support.proximal, turned(0.24 * s, 0, -1));
      aim(shin, foot.position, support.distal, turned(0.24 * s, 0, -1));
      aim(foot, down, down, turned(0.13 * s, 0, -1));

      const hold = staged?.hold;
      const { across, height, route } = staged ?? { across: 0, height: 0, route: 1 };
      // The shoulder girdle leads the wrap: forward in front, back behind, up for a high hand.
      shoulder.rotation.set(
        0,
        s * (hold ? hold.slide : route * across * (route > 0 ? 0.42 : 0.3)),
        s * (hold ? hold.lift : staged ? 0.3 * height + 0.06 * across : -0.04)
      );
      shoulder.updateWorldMatrix(true, true);

      const curl = staged ? 1 : 0.25;
      for (const joint of fingers) joint.rotation.z = -s * 1.15 * curl;
      thumb.rotation.y = -s * 0.7 * curl;
      hand.rotation.y = staged && !hold ? 0.2 * (staged.head.x - staged.hand.x) : 0;
      hand.rotation.z = hold
        ? -s * 0.06
        : staged
          ? -s * (0.25 - 0.14 * (staged.head.y - staged.hand.y))
          : 0;

      const grip = staged
        ? new V(staged.hand.x, staged.hand.y, -staged.hand.z)
        : new V(0.5 * s, -0.86, -0.1).applyAxisAngle(up, -yaw * 0.8);
      const socket = position(upper);
      const compact = 1 - MathUtils.smoothstep(grip.distanceTo(socket), 0.3, 0.7);
      const { x, y, z } = hold
        ? hold.elbow
        : staged
          ? elbowPole(staged, compact)
          : new V(0.3, 0, -1);
      const pole = new V(s * x, y, -z).applyAxisAngle(up, -yaw);
      const toExit = hand.position.clone().add(exit.clone().applyQuaternion(hand.quaternion));
      const forearm = toExit.length() * scale;
      if (hold?.straight) {
        const length = STRAIGHT * (arm.upperArmLength * scale + forearm);
        grip.sub(socket).setLength(length).add(socket);
      }
      const { proximal, distal } = hinge(socket, grip, arm.upperArmLength * scale, forearm, pole);
      (hold ? aimSoftly : aim)(upper, lower.position, proximal, distal);
      aim(lower, toExit, distal, proximal.clone().negate());
      return hand.localToWorld(exit.clone());
    };
  }
  const left = prepareSide("left"),
    right = prepareSide("right");

  return ({ yaw, arms, beat, pivot = 0 }: Staging) => {
    humanoid.resetNormalizedPose();
    pelvis.position.copy(hipsRest);
    pelvis.position.y -= 0.02 + 0.03 * yaw * yaw - 0.008 * beat;
    pelvis.position.x += 0.02 * yaw;
    // The hips lead a little. The spine carries the rest, and the head stays with the audience.
    pelvis.rotation.y = -yaw * 0.3 - pivot * 0.4;
    bone("spine").rotation.y = -yaw * 0.2 + pivot * 0.4;
    bone("chest").rotation.y = -yaw * 0.25;
    bone("upperChest").rotation.y = -yaw * 0.25;
    bone("neck").rotation.y = yaw * 0.35;
    bone("head").rotation.y = yaw * 0.35;
    humanoid.normalizedHumanBonesRoot.updateMatrixWorld(true);
    const grips = { left: left(arms.left, yaw, pivot), right: right(arms.right, yaw, pivot) };
    vrm.update(0);
    return grips;
  };
}
