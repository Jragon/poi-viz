import { VRMLoaderPlugin, VRMUtils, type VRM } from "@pixiv/three-vrm";
import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

const directions = {
  Front: [0, 0.55, -8],
  Rear: [0, 0.55, 8],
  Side: [8, 0.55, 0],
  Angle: [4.4, 2.6, -6.2],
  Overhead: [0, 8, -0.001]
} as const;
export interface MotionBounds {
  radius: number;
  top: number;
  bottom: number;
}
export type View = keyof typeof directions;

export function createPoi(scene: T.Scene, color: number) {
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

/** Lights, floor shadow, orbiting camera and the performer model. Shared by the performer labs. */
export function createScene(canvas: HTMLCanvasElement, onOrbit: () => void) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  const scene = new T.Scene();
  const camera = new T.OrthographicCamera(-2, 2, 2, -2, 0.01, 40);
  const controls = new OrbitControls(camera, canvas);
  controls.minZoom = 0.65;
  controls.maxZoom = 4;
  controls.addEventListener("start", onOrbit);
  const render = () => renderer.render(scene, camera);
  controls.addEventListener("change", render);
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
  scene.add(shadow);
  let disposed = false;
  let overhead = false;
  let bounds: MotionBounds | undefined;
  function resize() {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    const diameter = bounds ? 2 * (bounds.radius + 0.16) : 2.65;
    const height = bounds
      ? overhead
        ? diameter
        : bounds.top - bounds.bottom + 0.48
      : overhead
        ? 1.9
        : 4.05;
    const span = Math.max(height, (diameter * h) / w);
    camera.top = span / 2;
    camera.bottom = -span / 2;
    camera.right = (span * w) / h / 2;
    camera.left = -camera.right;
    camera.updateProjectionMatrix();
    render();
  }
  function centreY() {
    return overhead ? 0 : bounds ? (bounds.top + bounds.bottom) / 2 : -0.63;
  }
  function setView(view: View) {
    overhead = view === "Overhead";
    controls.target.set(0, centreY(), 0);
    camera.position.copy(controls.target).add(new T.Vector3(...directions[view]));
    camera.zoom = 1;
    controls.update();
    resize();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  return {
    scene,
    camera,
    render,
    setView,
    setBounds(next: MotionBounds | undefined) {
      if (bounds === next) return;
      bounds = next;
      camera.position.y += centreY() - controls.target.y;
      controls.target.y = centreY();
      controls.update();
      resize();
    },
    async load() {
      const loader = new GLTFLoader().register((parser) => new VRMLoaderPlugin(parser));
      const asset = await loader.loadAsync(
        `${import.meta.env.BASE_URL}models/vrm/NeutralPerformer.vrm`
      );
      const vrm = asset.userData.vrm as VRM | undefined;
      if (disposed || !vrm) {
        VRMUtils.deepDispose(asset.scene);
        if (!vrm) throw Error("Missing VRM humanoid");
        return;
      }
      vrm.scene.updateMatrixWorld(true);
      scene.add(vrm.scene);
      vrm.scene.traverse((node) => {
        node.frustumCulled = false;
      });
      return vrm;
    },
    /** Rests the shadow under the soles once the avatar has its working scale. */
    ground(vrm: VRM) {
      shadow.position.y = new T.Box3().setFromObject(vrm.scene, true).min.y - 0.002;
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
