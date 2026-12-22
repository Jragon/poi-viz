import * as T from "three";
import { createPerformer } from "./performer";
import { createPoi, createScene, type View } from "./scene";
import { sides, type Side, type Staging } from "./staging";

export const views = [
  "Front",
  "Angle",
  "Side",
  "Rear",
  "Overhead"
] as const satisfies readonly View[];

export function createStage(canvas: HTMLCanvasElement, onOrbit: () => void) {
  const { scene, render, setView, setBounds, load, ground, dispose } = createScene(canvas, onOrbit);
  const poi = { left: createPoi(scene, 0x0084ad), right: createPoi(scene, 0xf04a27) };
  let performer: ReturnType<typeof createPerformer> | undefined;
  setView("Front");
  return {
    setView,
    setBounds,
    async load() {
      const vrm = await load();
      if (!vrm) return;
      performer = createPerformer(vrm);
      ground(vrm);
    },
    draw(staging: Staging, visible: Side | "both" = "both") {
      if (!performer) return "";
      let error = 0;
      const grips = performer(staging);
      for (const side of sides) {
        const arm = staging.arms[side];
        poi[side].group.visible = !!arm && (visible === "both" || side === visible);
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
