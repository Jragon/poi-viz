import { finishAurora } from "./finish";
import { VRMLoaderPlugin, VRMUtils, type VRM } from "@pixiv/three-vrm";
import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { buildVrmRigModelUrl } from "../vrm-rig/vrmModel";
import { createPerformer, conflictingTurns } from "./performer";
import type { PerformerTargets } from "./patterns";

export const views = ["Front", "Rear", "Overhead"] as const;
export type View = (typeof views)[number];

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
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  const scene = new T.Scene();
  const camera = new T.OrthographicCamera(-2, 2, 2, -2, 0.01, 40);
  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = false;
  controls.minZoom = 0.65;
  controls.maxZoom = 4;
  controls.addEventListener("start", onOrbit);
  const render = () => renderer.render(scene, camera);
  controls.addEventListener("change", render);
  const poi = { left: createPoi(scene, 0x0084ad), right: createPoi(scene, 0xf04a27) };
  scene.add(new T.HemisphereLight(0xfffcf8, 0xc6cee1, 1.65));
  const key = new T.DirectionalLight(0xfff6ef, 2.0);
  key.position.set(4, 6, -4);
  const rim = new T.DirectionalLight(0xd7e7ff, 1.8);
  rim.position.set(-3, 4, 4);
  scene.add(key, rim);
  const shadow = new T.Mesh(
    new T.PlaneGeometry(2.4, 1.25),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader:
        "varying vec2 p; void main(){ p=uv-.5; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }",
      fragmentShader:
        "varying vec2 p; void main(){vec2 d=vec2(abs(p.x)-.12,p.y); gl_FragColor=vec4(.12,.15,.18,.14*exp(-16.*dot(p,p))+.22*exp(-dot(d*d,vec2(180.,55.))));}"
    })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(0, -2.465, -0.07);
  scene.add(shadow);
  let performer: ReturnType<typeof createPerformer> | undefined;
  let disposed = false;
  let overhead = false;
  function resize() {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    const span = Math.max(overhead ? 1.9 : 4.05, (2.65 * h) / w);
    camera.top = span / 2;
    camera.bottom = -span / 2;
    camera.right = (span * w) / h / 2;
    camera.left = -camera.right;
    camera.updateProjectionMatrix();
    render();
  }
  function setView(view: View) {
    overhead = view === "Overhead";
    controls.target.set(0, overhead ? 0 : -0.63, 0);
    camera.position
      .copy(controls.target)
      .add(
        overhead ? new T.Vector3(0, 8, -0.001) : new T.Vector3(0, 0.55, view === "Front" ? -8 : 8)
      );
    camera.zoom = 1;
    controls.update();
    resize();
  }
  setView("Front");
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  return {
    setView,
    async load() {
      const loader = new GLTFLoader().register((parser) => new VRMLoaderPlugin(parser));
      const asset = await loader.loadAsync(buildVrmRigModelUrl(import.meta.env.BASE_URL));
      const vrm = asset.userData.vrm as VRM | undefined;
      if (disposed || !vrm) {
        VRMUtils.deepDispose(asset.scene);
        if (!vrm) throw Error("Missing VRM humanoid");
        return;
      }
      vrm.scene.updateMatrixWorld(true);
      finishAurora(vrm.scene);
      scene.add(vrm.scene);
      vrm.scene.traverse((node) => {
        node.frustumCulled = false;
      });
      performer = createPerformer(vrm);
    },
    draw(targets: PerformerTargets, playing: boolean) {
      controls.enabled = !playing;
      if (!performer) return "";
      let error = 0;
      const grips = performer(targets);
      for (const side of ["left", "right"] as const) {
        const target = targets[side];
        poi[side].group.visible = !!target;
        if (target) {
          const { hand, head } = target;
          error = Math.max(error, grips[side].distanceTo(new T.Vector3(hand.x, hand.y, -hand.z)));
          poi[side].position(grips[side], new T.Vector3(head.x, head.y, -head.z));
        }
      }
      render();
      if (conflictingTurns(targets))
        return "Opposing body turns · Isolate a hand to check this wrap";
      return error > 0.001 ? "Grip outside reach · " + error.toFixed(3) + " units short" : "";
    },
    dispose() {
      disposed = true;
      observer.disconnect();
      controls.dispose();
      VRMUtils.deepDispose(scene);
      renderer.dispose();
    }
  };
}
