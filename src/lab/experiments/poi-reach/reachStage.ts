import * as T from "three";
import { getPlaneSideOffset } from "@/engine/planeSide";
import type { PlaneId, Vec3 } from "@/engine/types";
import { createPerformer } from "../poi-performer/performer";
import { createPoi, createScene, type View } from "../poi-performer/scene";
import { sides, sideSign, smoothstep, type Side, type StagedArm } from "../poi-performer/staging";
import {
  ease,
  handAt,
  handPoint,
  judge,
  openChest,
  PLANES,
  relaxedHold,
  shoulderAt,
  tether,
  toChest,
  type Body,
  type Ease,
  type Hands,
  type Poi,
  type Spot,
  type Verdict
} from "./reach";

export interface ReachState {
  readonly hands: Hands;
  readonly poi: Readonly<Record<Side, Poi>>;
  readonly active: Side;
  readonly body: Body;
  /** A fixed chest turn in degrees, or null to let the chest open by itself. */
  readonly turn: number | null;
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
const LABEL_ANGLE: Record<PlaneId, number> = { wall: 45, floor: 320, wheel: 125 };
const LABEL_TEXT: Record<PlaneId, string> = { wall: "Wall", floor: "Horizontal", wheel: "Wheel" };
const wrap = (degrees: number) => degrees - 360 * Math.round(degrees / 360);

/** A closed curve that keeps one tube ring per sample, so each colour stays at its own spot. */
class SampledLoop extends T.CatmullRomCurve3 {
  constructor(points: T.Vector3[]) {
    super(points, true);
  }
  override getPointAt(u: number, target?: T.Vector3) {
    return this.getPoint(u, target);
  }
  override getTangentAt(u: number, target?: T.Vector3) {
    return this.getTangent(u, target);
  }
}

export function createReachStage(
  canvas: HTMLCanvasElement,
  on: {
    orbit(): void;
    grab(side: Side): void;
    move(side: Side, spot: Spot): void;
    /** The poi was turned to this angle from straight out along the arm. */
    turnPoi(side: Side, angle: number): void;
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
      new T.SphereGeometry(0.048, 32, 24),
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
    PLANES.map((plane) => {
      const label = createLabel(LABEL_TEXT[plane]);
      scene.add(label);
      return [plane, label];
    })
  ) as Record<PlaneId, T.Sprite>;
  const poi = { left: createPoi(scene, HAND.left), right: createPoi(scene, HAND.right) };

  let performer: ReturnType<typeof createPerformer> | undefined;
  let state: ReachState | undefined;
  let shown: Record<Side, Vec3> | undefined;
  /** Each poi's angle round its plane and its side, 1 for A and -1 for B, easing towards the state. */
  let swings: Record<Side, { angle: number; beside: number }> | undefined;
  let turn = 0;
  let last: number | undefined;
  let frame = 0;
  let ringKey = "";
  let ringTurn: number | null = null;
  let colours: T.Color[][] = [];

  const solve = ({ hands, body, turn: fixed }: ReachState, near = turn): Verdict =>
    fixed === null ? openChest(hands, body, near) : judge(hands, fixed, body);

  /** Colours the active hand's circles by how each spot would feel with the other hand as it is. */
  function colourRings(next: ReachState) {
    const { hands, active, body } = next;
    const other = active === "left" ? "right" : "left";
    const key = JSON.stringify([active, hands[other], body, next.turn]);
    if (key === ringKey) return;
    ringKey = key;
    ringTurn = null;
    colours = PLANES.map((plane) =>
      Array.from({ length: SAMPLES }, (_, i) => {
        const spot = { plane, angle: (360 * i) / SAMPLES };
        // Judge every spot from the same start, so the colours do not depend on the last pose.
        return EASE[ease(solve({ ...next, hands: { ...hands, [active]: spot } }, 0))];
      })
    );
  }

  /**
   * Draws where the hands can really go with the chest as it is now. A straight arm's circles move with
   * its shoulder. A relaxed arm's circles flatten where the arm runs out.
   */
  function drawRings({ hands, active, body }: ReachState) {
    if (ringTurn !== null && Math.abs(ringTurn - turn) < 0.1) return;
    ringTurn = turn;
    for (const child of [...rings.children] as T.Mesh[]) {
      child.geometry.dispose();
      (child.material as T.Material).dispose();
      rings.remove(child);
    }
    // The other hand's own circle, faintly in its colour.
    const other = active === "left" ? "right" : "left";
    const path = Array.from({ length: SAMPLES }, (_, i) =>
      toScene(handAt({ ...hands[other], angle: (360 * i) / SAMPLES }, other, turn, body))
    );
    rings.add(
      new T.Mesh(
        new T.TubeGeometry(new SampledLoop(path), SAMPLES, 0.005, 6, true),
        new T.MeshBasicMaterial({ color: HAND[other], transparent: true, opacity: 0.45 })
      )
    );
    PLANES.forEach((plane, c) => {
      const at = (angle: number) => toScene(handAt({ plane, angle }, active, turn, body));
      const middle = toScene(handPoint({ plane, angle: 0 }, active, 0));
      labels[plane].position
        .copy(at(LABEL_ANGLE[plane]))
        .sub(middle)
        .multiplyScalar(1.09)
        .add(middle);
      const points = Array.from({ length: SAMPLES }, (_, i) => at((360 * i) / SAMPLES));
      const tube = new T.TubeGeometry(new SampledLoop(points), SAMPLES, 0.011, 8, true);
      const colour = new Float32Array(tube.attributes.position.count * 3);
      // TubeGeometry lays out one ring of nine vertices per sample.
      for (let v = 0; v < colour.length / 3; v++)
        colours[c][Math.floor(v / 9) % SAMPLES].toArray(colour, v * 3);
      tube.setAttribute("color", new T.BufferAttribute(colour, 3));
      rings.add(new T.Mesh(tube, new T.MeshBasicMaterial({ vertexColors: true })));
    });
  }

  function arm(side: Side, hand: Vec3, chest: Vec3, straight: boolean): StagedArm {
    const own = sideSign(side) * chest.x;
    return {
      hand,
      head: { ...hand, y: hand.y - 0.6 },
      across: smoothstep(-own, -0.5, 0.5),
      height: smoothstep(hand.y, -0.3, 0.3),
      route: Math.tanh(4 * chest.z),
      stack: 0,
      hold: relaxedHold(chest, side, straight)
    };
  }

  function pose(points: Record<Side, Vec3>, { body, hands }: ReachState) {
    const step = body.step
      ? turn - Math.max(-TWIST_BEFORE_STEP, Math.min(TWIST_BEFORE_STEP, turn))
      : 0;
    feet.rotation.y = 0;
    feet.updateMatrixWorld(true);
    const arms = Object.fromEntries(
      sides.map((side) => [
        side,
        arm(side, toChest(points[side], step), toChest(points[side], turn), body.straight)
      ])
    );
    const grips = performer!({
      yaw: T.MathUtils.degToRad(turn - step),
      arms,
      beat: arms.right.head.y - arms.right.hand.y
    });
    feet.rotation.y = -T.MathUtils.degToRad(step);
    feet.updateMatrixWorld(true);
    for (const side of sides) {
      // A straight arm carries its marker. Otherwise the marker shows where the hand should be.
      const grip = feet.localToWorld(grips[side].clone());
      const { angle, beside } = swings![side];
      const shoulder = shoulderAt(side, turn);
      const cord = toScene(tether(hands[side].plane, angle, beside, points[side], shoulder));
      poi[side].position(grip, cord.add(grip));
      if (body.straight) handles[side].mesh.position.copy(grip);
      else handles[side].mesh.position.copy(toScene(points[side]));
      handles[side].halo.visible = side === state!.active;
    }
  }

  function tick(now: number) {
    frame = 0;
    if (!performer || !state) return;
    const dt = last === undefined ? 1 / 60 : Math.min(0.05, (now - last) / 1000);
    last = now;
    // The body is heavier than the hands, so it follows more slowly.
    const { turn: wanted } = solve(state);
    turn += (wanted - turn) * (1 - Math.exp(-dt / 0.13));
    const { hands, body } = state;
    const goal = {
      left: handAt(hands.left, "left", turn, body),
      right: handAt(hands.right, "right", turn, body)
    };
    shown ??= goal;
    const follow = 1 - Math.exp(-dt / 0.07);
    let moving = Math.abs(wanted - turn) / 100;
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
    // The poi trail by the same moment as the hands, so their timing together stays exact.
    const swingGoal = (side: Side) => ({
      angle: hands[side].angle + state!.poi[side].angle,
      beside: getPlaneSideOffset(state!.poi[side].side)
    });
    swings ??= { left: swingGoal("left"), right: swingGoal("right") };
    for (const side of sides) {
      const from = swings[side];
      const to = swingGoal(side);
      const swing = wrap(to.angle - from.angle);
      moving = Math.max(moving, Math.abs(swing) / 100, Math.abs(to.beside - from.beside));
      swings[side] = {
        angle: from.angle + swing * follow,
        beside: from.beside + (to.beside - from.beside) * follow
      };
    }
    pose(shown, state);
    drawRings(state);
    render();
    if (moving > 1e-4) wake();
    else last = undefined;
  }
  function wake() {
    frame ||= requestAnimationFrame(tick);
  }

  // Dragging a hand or a poi. This runs before the camera controls and stops them when a one is caught.
  let dragging: { side: Side; poi: boolean } | null = null;
  function onScreen(point: Vec3) {
    const { x, y } = toScene(point).project(camera);
    return { x: ((x + 1) / 2) * canvas.clientWidth, y: ((1 - y) / 2) * canvas.clientHeight };
  }
  function pointer(event: PointerEvent) {
    const box = canvas.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  }
  function poiAt(side: Side, angle: number): Vec3 {
    const hand = shown![side];
    const { plane } = state!.hands[side];
    const { x, y, z } = tether(plane, angle, swings![side].beside, hand, shoulderAt(side, turn));
    return { x: hand.x + x, y: hand.y + y, z: hand.z + z };
  }
  function dragPoi(side: Side, at: { x: number; y: number }) {
    let best = { cost: Infinity, angle: 0 };
    for (let angle = 0; angle < 360; angle += 3) {
      const { x, y } = onScreen(poiAt(side, angle));
      const jump = Math.abs(wrap(angle - swings![side].angle)) / 90;
      const cost = Math.hypot(x - at.x, y - at.y) + 15 * jump;
      if (cost < best.cost) best = { cost, angle };
    }
    on.turnPoi(side, wrap(best.angle - state!.hands[side].angle));
  }
  function down(event: PointerEvent) {
    if (event.button !== 0 || !state || !shown || !swings) return;
    const at = pointer(event);
    const [near] = sides
      .flatMap((side) => [
        { side, poi: false, point: shown![side] },
        { side, poi: true, point: poiAt(side, swings![side].angle) }
      ])
      .map(({ side, poi, point }) => {
        const { x, y } = onScreen(point);
        return { side, poi, gap: Math.hypot(x - at.x, y - at.y) };
      })
      .sort((a, b) => a.gap - b.gap || (a.side === state!.active ? -1 : 1));
    if (near.gap > PICK_RADIUS) return;
    event.stopImmediatePropagation();
    canvas.setPointerCapture(event.pointerId);
    dragging = near;
    on.grab(near.side);
  }
  function drag(event: PointerEvent) {
    if (!dragging || !state) return;
    event.stopImmediatePropagation();
    const at = pointer(event);
    const { side } = dragging;
    if (dragging.poi) return dragPoi(side, at);
    const here = handAt(state.hands[side], side, turn, state.body);
    let best: { cost: number; spot: Spot } | undefined;
    for (const plane of PLANES) {
      for (let angle = 0; angle < 360; angle += 3) {
        const spot = { plane, angle };
        const point = handAt(spot, side, turn, state.body);
        const { x, y } = onScreen(point);
        // Circles overlap on screen. Prefer to carry on from where the hand already is.
        const jump = Math.hypot(point.x - here.x, point.y - here.y, point.z - here.z);
        const cost = Math.hypot(x - at.x, y - at.y) + 45 * jump;
        if (!best || cost < best.cost) best = { cost, spot };
      }
    }
    if (best) on.move(side, best.spot);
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
  /** Pulled back a little, so a poi straight up still fits. */
  function setView(view: View) {
    aim(view);
    camera.zoom = 0.68;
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
      colourRings(next);
      wake();
      return solve(next);
    },
    dispose() {
      cancelAnimationFrame(frame);
      for (const [name, listener] of listeners)
        canvas.removeEventListener(name, listener, { capture: true });
      dispose();
    }
  };
}
