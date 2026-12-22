import * as T from "three";
import type { Vec3 } from "@/engine/types";
import { createPerformer } from "../poi-performer/performer";
import { createScene, type View } from "../poi-performer/scene";
import { sides, sideSign, smoothstep, type Side, type StagedArm } from "../poi-performer/staging";
import {
  circlesFor,
  ease,
  handPoint,
  judge,
  openChest,
  toChest,
  type Body,
  type Ease,
  type Hands,
  type Spot,
  type Verdict
} from "./reach";

export interface ReachState {
  readonly hands: Hands;
  readonly active: Side;
  readonly body: Body;
  /** A fixed chest turn in degrees, or null to let the chest open by itself. */
  readonly turn: number | null;
  /** Which side of the wall and horizontal planes the active hand uses. */
  readonly circles: ReturnType<typeof circlesFor>;
}

const HAND = { left: 0x0084ad, right: 0xf04a27 } as const;
const EASE: Record<Ease, T.Color> = {
  easy: new T.Color(0x1fa574),
  stretch: new T.Color(0xeab62c),
  no: new T.Color(0xaab2ba)
};
const SAMPLES = 72;
/** Hips and spine turn this far before stepping feet follow. */
const TWIST_BEFORE_STEP = 35;
const PICK_RADIUS = 34;

const toScene = ({ x, y, z }: Vec3) => new T.Vector3(x, y, -z);
const circlePoint = (circle: Omit<Spot, "angle">, i: number, size: number) =>
  handPoint({ ...circle, angle: (360 * i) / SAMPLES }, size);

/** A name floating beside a circle, so four overlapping rings stay readable. */
function createLabel(text: string) {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 48;
  const context = canvas.getContext("2d")!;
  context.font = "600 30px system-ui, sans-serif";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.lineWidth = 7;
  context.strokeStyle = "#f6f7f7";
  context.fillStyle = "#46535f";
  context.strokeText(text, 128, 24);
  context.fillText(text, 128, 24);
  const label = new T.Sprite(
    new T.SpriteMaterial({ map: new T.CanvasTexture(canvas), depthTest: false })
  );
  label.scale.set(0.62, 0.116, 1);
  label.renderOrder = 1;
  return label;
}
/** Where each name sits on its circle, picked so that no two meet. */
const LABEL_ANGLE = { wall: 45, floor: 320, wheel: 125 } as const;
const labelText = ({ plane, side }: Omit<Spot, "angle">) =>
  plane === "wheel"
    ? side === "a"
      ? "Right wheel"
      : "Left wheel"
    : plane === "wall"
      ? "Wall"
      : "Horizontal";

export function createReachStage(
  canvas: HTMLCanvasElement,
  on: {
    orbit(): void;
    grab(side: Side): void;
    move(side: Side, spot: Spot): void;
  }
) {
  const {
    scene,
    camera,
    render,
    setView: aim,
    load,
    ground,
    dispose
  } = createScene(canvas, on.orbit);
  // Stepping turns the whole model. The performer still solves its limbs facing forward.
  const feet = new T.Group();
  const rings = new T.Group();
  scene.add(feet, rings);
  function createHandle(side: Side) {
    const color = HAND[side];
    const mesh = new T.Mesh(
      new T.SphereGeometry(0.06, 32, 24),
      new T.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: 0.25,
        roughness: 0.4
      })
    );
    const halo = new T.Mesh(
      new T.SphereGeometry(0.095, 32, 24),
      new T.MeshBasicMaterial({ color, transparent: true, opacity: 0.22, depthWrite: false })
    );
    mesh.add(halo);
    scene.add(mesh);
    return { mesh, halo };
  }
  const handles = { left: createHandle("left"), right: createHandle("right") };

  const labels = Object.fromEntries(
    ["Wall", "Horizontal", "Right wheel", "Left wheel"].map((text) => {
      const label = createLabel(text);
      scene.add(label);
      return [text, label];
    })
  );

  let performer: ReturnType<typeof createPerformer> | undefined;
  let state: ReachState | undefined;
  let shown: Record<Side, Vec3> | undefined;
  let turn = 0;
  let last: number | undefined;
  let frame = 0;
  let ringKey = "";

  function solve(points: Record<Side, Vec3>, { body, turn: fixed }: ReachState): Verdict {
    return fixed === null ? openChest(points, body, turn) : judge(points, fixed, body);
  }
  const targets = ({ hands, body }: ReachState) => ({
    left: handPoint(hands.left, body.size),
    right: handPoint(hands.right, body.size)
  });

  /** Colours the active hand's circles by how each spot would feel with the other hand as it is. */
  function drawRings(next: ReachState) {
    const { hands, active, body, circles } = next;
    const other = active === "left" ? "right" : "left";
    const key = JSON.stringify([active, hands[other], body, circles, next.turn]);
    if (key === ringKey) return;
    ringKey = key;
    for (const child of [...rings.children] as T.Mesh[]) {
      child.geometry.dispose();
      (child.material as T.Material).dispose();
      rings.remove(child);
    }
    const fixed = handPoint(hands[other], body.size);
    for (const circle of circles) {
      labels[labelText(circle)].position.copy(
        toScene(handPoint({ ...circle, angle: LABEL_ANGLE[circle.plane] }, body.size + 0.09))
      );
      const points = Array.from({ length: SAMPLES }, (_, i) => circlePoint(circle, i, body.size));
      const curve = new T.CatmullRomCurve3(points.map(toScene), true);
      const tube = new T.TubeGeometry(curve, SAMPLES, 0.011, 8, true);
      const colours = points.map((point) => {
        const both = { [active]: point, [other]: fixed } as Record<Side, Vec3>;
        const verdict = next.turn === null ? openChest(both, body) : judge(both, next.turn, body);
        return EASE[ease(verdict)];
      });
      const colour = new Float32Array(tube.attributes.position.count * 3);
      // TubeGeometry lays out one ring of nine vertices per sample.
      for (let v = 0; v < colour.length / 3; v++)
        colours[Math.floor(v / 9) % SAMPLES].toArray(colour, v * 3);
      tube.setAttribute("color", new T.BufferAttribute(colour, 3));
      rings.add(new T.Mesh(tube, new T.MeshBasicMaterial({ vertexColors: true })));
    }
  }

  function arm(side: Side, hand: Vec3, chest: Vec3): StagedArm {
    const own = sideSign(side) * chest.x;
    return {
      hand,
      head: { ...hand, y: hand.y - 0.6 },
      across: smoothstep(-own, -0.5, 0.5),
      height: smoothstep(hand.y, -0.3, 0.3),
      route: Math.tanh(4 * chest.z),
      stack: 0
    };
  }

  function pose(points: Record<Side, Vec3>, { body }: ReachState) {
    const step = body.step
      ? turn - Math.max(-TWIST_BEFORE_STEP, Math.min(TWIST_BEFORE_STEP, turn))
      : 0;
    feet.rotation.y = 0;
    feet.updateMatrixWorld(true);
    const arms = Object.fromEntries(
      sides.map((side) => [
        side,
        arm(side, toChest(points[side], step), toChest(points[side], turn))
      ])
    );
    performer!({ yaw: T.MathUtils.degToRad(turn - step), arms });
    feet.rotation.y = -T.MathUtils.degToRad(step);
    for (const side of sides) {
      handles[side].mesh.position.copy(toScene(points[side]));
      handles[side].halo.visible = side === state!.active;
    }
  }

  function tick(now: number) {
    frame = 0;
    if (!performer || !state) return;
    const dt = last === undefined ? 1 / 60 : Math.min(0.05, (now - last) / 1000);
    last = now;
    const goal = targets(state);
    shown ??= goal;
    const follow = 1 - Math.exp(-dt / 0.07);
    let moving = 0;
    for (const side of sides) {
      const from = shown[side];
      const to = goal[side];
      moving = Math.max(moving, Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z));
      shown[side] = {
        x: from.x + (to.x - from.x) * follow,
        y: from.y + (to.y - from.y) * follow,
        z: from.z + (to.z - from.z) * follow
      };
    }
    // The body is heavier than the hands, so it follows more slowly.
    const { turn: wanted } = solve(goal, state);
    moving = Math.max(moving, Math.abs(wanted - turn) / 100);
    turn += (wanted - turn) * (1 - Math.exp(-dt / 0.13));
    pose(shown, state);
    render();
    if (moving > 1e-4) wake();
    else last = undefined;
  }
  function wake() {
    frame ||= requestAnimationFrame(tick);
  }

  // Dragging a hand. This runs before the camera controls and stops them when a hand is caught.
  let dragging: Side | null = null;
  function onScreen(point: Vec3) {
    const { x, y } = toScene(point).project(camera);
    return { x: ((x + 1) / 2) * canvas.clientWidth, y: ((1 - y) / 2) * canvas.clientHeight };
  }
  function pointer(event: PointerEvent) {
    const box = canvas.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  }
  function down(event: PointerEvent) {
    if (event.button !== 0 || !state || !shown) return;
    const at = pointer(event);
    const [near] = sides
      .map((side) => {
        const { x, y } = onScreen(shown![side]);
        return { side, gap: Math.hypot(x - at.x, y - at.y) };
      })
      .sort((a, b) => a.gap - b.gap || (a.side === state!.active ? -1 : 1));
    if (near.gap > PICK_RADIUS) return;
    event.stopImmediatePropagation();
    canvas.setPointerCapture(event.pointerId);
    dragging = near.side;
    on.grab(near.side);
  }
  function drag(event: PointerEvent) {
    if (!dragging || !state) return;
    event.stopImmediatePropagation();
    const at = pointer(event);
    const { size } = state.body;
    const here = handPoint(state.hands[dragging], size);
    let best: { cost: number; spot: Spot } | undefined;
    for (const circle of state.circles) {
      for (let angle = 0; angle < 360; angle += 3) {
        const spot = { ...circle, angle };
        const point = handPoint(spot, size);
        const { x, y } = onScreen(point);
        // Circles overlap on screen. Prefer to carry on from where the hand already is.
        const jump = Math.hypot(point.x - here.x, point.y - here.y, point.z - here.z);
        const cost = Math.hypot(x - at.x, y - at.y) + 45 * jump;
        if (!best || cost < best.cost) best = { cost, spot };
      }
    }
    if (best) on.move(dragging, best.spot);
  }
  function up(event: PointerEvent) {
    if (!dragging) return;
    event.stopImmediatePropagation();
    dragging = null;
  }
  const listeners = [
    ["pointerdown", down],
    ["pointermove", drag],
    ["pointerup", up],
    ["pointercancel", up]
  ] as const;
  for (const [name, listener] of listeners)
    canvas.addEventListener(name, listener, { capture: true });
  /** Pulled back a little, so the largest circles fit. */
  function setView(view: View) {
    aim(view);
    camera.zoom = 0.84;
    camera.updateProjectionMatrix();
    render();
  }
  setView("Angle");

  return {
    setView,
    async load() {
      const vrm = await load();
      if (!vrm) return;
      performer = createPerformer(vrm);
      ground(vrm);
      feet.add(vrm.scene);
      wake();
    },
    /** Shows a new state and says how it feels. */
    show(next: ReachState): Verdict {
      state = next;
      drawRings(next);
      wake();
      return solve(targets(next), next);
    },
    dispose() {
      cancelAnimationFrame(frame);
      for (const [name, listener] of listeners)
        canvas.removeEventListener(name, listener, { capture: true });
      dispose();
    }
  };
}
