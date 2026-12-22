import * as T from "three";
import { createPerformer } from "./performer";
import { createScene, type View } from "./scene";
import { sides, type Staging } from "./staging";

export const views = ["Front", "Rear", "Overhead"] as const satisfies readonly View[];

function createPoi(scene: T.Scene, color: number) {
  const group = new T.Group();
  const finish = new T.MeshStandardMaterial({
    color,
    roughness: 0.45,
    emissive: color,
    emissiveIntensity: 0.18
  });
  const ball = new T.Mesh(new T.SphereGeometry(0.065, 32, 24), finish);
  const grip = new T.Mesh(new T.SphereGeometry(0.036, 24, 16), finish);
  const cord = new T.Mesh(
    new T.CylinderGeometry(0.006, 0.006, 1, 12),
    new T.MeshBasicMaterial({ color })
  );
  group.add(ball, grip, cord);
  scene.add(group);
  return {
    group,
    position(start: T.Vector3, end: T.Vector3) {
      ball.position.copy(end);
      grip.position.copy(start);
      const delta = end.clone().sub(start);
      cord.scale.y = delta.length();
      cord.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), delta.normalize());
      cord.position.lerpVectors(start, end, 0.5);
    }
  };
}

export function createStage(canvas: HTMLCanvasElement, onOrbit: () => void) {
  const { scene, render, setView, load, ground, dispose } = createScene(canvas, onOrbit);
  const poi = { left: createPoi(scene, 0x0084ad), right: createPoi(scene, 0xf04a27) };
  let performer: ReturnType<typeof createPerformer> | undefined;
  setView("Front");
  return {
    setView,
    async load() {
      const vrm = await load();
      if (!vrm) return;
      performer = createPerformer(vrm);
      ground(vrm);
    },
    draw(staging: Staging) {
      if (!performer) return "";
      let error = 0;
      const grips = performer(staging);
      for (const side of sides) {
        const arm = staging.arms[side];
        poi[side].group.visible = !!arm;
        if (!arm) continue;
        const { hand, head } = arm;
        error = Math.max(error, grips[side].distanceTo(new T.Vector3(hand.x, hand.y, -hand.z)));
        poi[side].position(grips[side], new T.Vector3(head.x, head.y, -head.z));
      }
      render();
      return error > 0.001 ? "Grip outside reach · " + error.toFixed(3) + " units short" : "";
    },
    dispose
  };
}
