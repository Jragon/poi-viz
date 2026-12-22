<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from "vue";
import type { PlaneId, PlaneSide } from "@/engine/types";
import type { View } from "../poi-performer/scene";
import { sides, type Side } from "../poi-performer/staging";
import { ease, type Poi, type Spot, type Verdict } from "./reach";
import { createReachStage } from "./reachStage";

const views = ["Angle", "Front", "Side", "Rear", "Overhead"] as const satisfies readonly View[];
const planes: readonly { id: PlaneId; label: string }[] = [
  { id: "wall", label: "Wall" },
  { id: "floor", label: "Horizontal" },
  { id: "wheel", label: "Wheel" }
];
/** What each poi side is called, seen from the arm. */
function sideLabel(plane: PlaneId, hand: Side, side: PlaneSide) {
  if (plane === "wall") return side === "a" ? "in front of arm" : "behind arm";
  if (plane === "floor") return side === "a" ? "above arm" : "below arm";
  return (side === "a") === (hand === "right") ? "outside arm" : "inside arm";
}
const spot = (plane: PlaneId, angle: number): Spot => ({ plane, angle });
const presets: readonly { name: string; left: Spot; right: Spot }[] = [
  { name: "Both forward", left: spot("wheel", 0), right: spot("wheel", 0) },
  { name: "Open left", left: spot("wheel", 180), right: spot("wheel", 0) },
  { name: "Open right", left: spot("wheel", 0), right: spot("wheel", 180) },
  { name: "Both back", left: spot("wheel", 180), right: spot("wheel", 180) },
  { name: "Arms out", left: spot("wall", 180), right: spot("wall", 0) },
  { name: "Both to the right", left: spot("wall", 0), right: spot("wall", 0) },
  { name: "Right crosses", left: spot("wheel", 0), right: spot("wall", 180) },
  { name: "Both cross", left: spot("wall", 0), right: spot("wall", 180) }
];

const canvas = ref<HTMLCanvasElement>();
const hands = reactive<Record<Side, Spot>>({ left: presets[1].left, right: presets[1].right });
// Each poi remembers its side of every plane. On the wheel both start outside the arms.
const poiSides = reactive<Record<Side, Record<PlaneId, PlaneSide>>>({
  left: { wall: "a", floor: "a", wheel: "b" },
  right: { wall: "a", floor: "a", wheel: "a" }
});
/** Degrees from pointing straight out along the arm. */
const poiAngles = reactive<Record<Side, number>>({ left: 0, right: 0 });
/** Poi turns for each turn of the hand. Negative goes against the hand. */
const poiTurns = ref(-3);
const active = ref<Side>("right");
const size = ref(1);
const mobility = ref(1);
const step = ref(false);
const straight = ref(false);
const auto = ref(true);
const turn = ref(0);
const view = ref<View | null>("Angle");
const playing = ref(false);
const opposite = ref(false);
const ready = ref(false);
const error = ref("");
const verdict = ref<Verdict | null>(null);

const current = computed(() => hands[active.value]);
const angle = (value: number) => ((Math.round(value) % 360) + 360) % 360;

let stage: ReturnType<typeof createReachStage> | undefined;
let frame = 0;
let last: number | undefined;

function usePreset({ left, right }: (typeof presets)[number]) {
  playing.value = false;
  Object.assign(hands, { left, right });
  Object.assign(poiAngles, { left: 0, right: 0 });
}

const poiOf = (side: Side): Poi => ({
  side: poiSides[side][hands[side].plane],
  angle: poiAngles[side]
});
const petals = computed(() => {
  const count = Math.abs(poiTurns.value - 1);
  if (!count) return "extension";
  if (!poiTurns.value) return "pointing one way";
  return `${count}-petal ${poiTurns.value > 0 ? "inspin" : "antispin"}`;
});
const state = computed(() => ({
  hands: { left: hands.left, right: hands.right },
  poi: { left: poiOf("left"), right: poiOf("right") },
  active: active.value,
  body: { size: size.value, mobility: mobility.value, step: step.value, straight: straight.value },
  turn: auto.value ? null : turn.value
}));
function show(next: typeof state.value) {
  if (!stage) return;
  verdict.value = stage.show(next);
  // Stepping can wind the turn past a full circle. The slider shows where the chest faces.
  const { turn: opened } = verdict.value;
  if (auto.value) turn.value = Math.round(opened - 360 * Math.round(opened / 360));
}
watch(
  state,
  (next) => {
    show(next);
  },
  { flush: "post" }
);

/** Carries both hands round their own circles and turns the poi, keeping the timing you set. */
function spin(now: number) {
  if (last !== undefined) {
    // A background tab stops drawing. Carry on from there instead of leaping ahead.
    const by = Math.min(50, now - last) * 0.09;
    for (const side of sides) {
      const way = side === "left" && opposite.value ? -1 : 1;
      hands[side] = { ...hands[side], angle: (hands[side].angle + way * by + 360) % 360 };
      poiAngles[side] = (poiAngles[side] + way * by * (poiTurns.value - 1)) % 360;
    }
  }
  last = now;
  frame = requestAnimationFrame(spin);
}
watch(playing, (on) => {
  cancelAnimationFrame(frame);
  last = undefined;
  if (on) frame = requestAnimationFrame(spin);
});

const feel = computed(() => verdict.value && ease(verdict.value));
const headline = computed(
  () => ({ easy: "Comfortable", stretch: "A stretch", no: "Not going to happen" })[feel.value!]
);
const reason = computed(() => {
  const v = verdict.value;
  if (!v) return "";
  const opened =
    Math.abs(turn.value) < 8
      ? "Chest facing forward."
      : `Chest open ${Math.abs(turn.value)}° to the ${turn.value > 0 ? "right" : "left"}.`;
  if (feel.value === "easy") return opened;
  const arm = `The ${v.side} hand`;
  const why = {
    behind: `${arm} is too far behind the chest.`,
    across: `${arm} is too far across the body.`,
    front: `${arm} has to pass in front of the body.`,
    twist: "The hips and spine are twisting hard. Try letting the feet step."
  }[v.problem];
  return `${why} ${opened}`;
});

function setView(next: View) {
  view.value = next;
  stage?.setView(next);
}
onMounted(async () => {
  try {
    stage = createReachStage(canvas.value!, {
      orbit: () => (view.value = null),
      grab: (side) => {
        playing.value = false;
        active.value = side;
      },
      move: (side, next) => (hands[side] = next),
      turnPoi: (side, next) => (poiAngles[side] = next)
    });
    await stage.load();
    show(state.value);
    ready.value = true;
  } catch (e) {
    error.value = String(e);
  }
});
onBeforeUnmount(() => {
  cancelAnimationFrame(frame);
  stage?.dispose();
});
</script>

<template>
  <main class="poi-reach" aria-label="Poi reach">
    <canvas ref="canvas" aria-label="Performer with a circle for each plane" />
    <header>
      <RouterLink to="/lab/poi-performer" aria-label="Back to performer" title="Back to performer">
        <svg viewBox="0 0 24 24"><path d="M20 12H4m7-7-7 7 7 7" /></svg>
      </RouterLink>
      <h1>Poi reach</h1>
      <div class="segment views" role="group" aria-label="Camera">
        <button v-for="v in views" :key="v" :aria-pressed="view === v" @click="setView(v)">
          {{ v }}
        </button>
      </div>
    </header>

    <p v-if="error || !ready" class="loading" role="status">{{ error || "Loading performer…" }}</p>
    <div v-else class="verdict" :class="feel">
      <strong>{{ headline }}</strong>
      <span>{{ reason }}</span>
    </div>

    <aside aria-label="Controls">
      <section>
        <div class="segment wide" role="group" aria-label="Hand to move">
          <button v-for="s in sides" :key="s" :aria-pressed="active === s" @click="active = s">
            <i :class="s" />{{ s }} hand
          </button>
        </div>
        <div class="segment wide" role="group" aria-label="Plane">
          <button
            v-for="p in planes"
            :key="p.id"
            :aria-pressed="current.plane === p.id"
            @click="hands[active] = { ...current, plane: p.id }"
          >
            {{ p.label }}
          </button>
        </div>
        <label>
          <span
            >Around the circle <output>{{ angle(current.angle) }}°</output></span
          >
          <input
            type="range"
            min="0"
            max="359"
            :value="angle(current.angle)"
            @input="
              hands[active] = {
                ...current,
                angle: Number(($event.target as HTMLInputElement).value)
              }
            "
          />
        </label>
      </section>

      <section>
        <h2>Poi</h2>
        <div class="segment wide" role="group" aria-label="Side of the arm">
          <button
            v-for="s in ['a', 'b'] as const"
            :key="s"
            :aria-pressed="poiSides[active][current.plane] === s"
            @click="poiSides[active][current.plane] = s"
          >
            <b>{{ s }}</b> {{ sideLabel(current.plane, active, s) }}
          </button>
        </div>
        <label>
          <span
            >Angle from the arm <output>{{ angle(poiAngles[active]) }}°</output></span
          >
          <input
            type="range"
            min="0"
            max="359"
            :value="angle(poiAngles[active])"
            @input="poiAngles[active] = Number(($event.target as HTMLInputElement).value)"
          />
        </label>
        <label>
          <span
            >Flower <output>{{ petals }}</output></span
          >
          <input v-model.number="poiTurns" type="range" min="-5" max="5" step="1" />
        </label>
        <div class="row">
          <button class="solid" @click="playing = !playing">
            {{ playing ? "Stop" : "Spin" }}
          </button>
          <label class="check"
            ><input v-model="opposite" type="checkbox" />Opposite directions</label
          >
        </div>
      </section>

      <section>
        <h2>Body</h2>
        <label class="check"><input v-model="straight" type="checkbox" />Straight arms</label>
        <label class="check"><input v-model="auto" type="checkbox" />Open the chest for me</label>
        <label>
          <span
            >Chest turn <output>{{ turn }}°</output></span
          >
          <input
            v-model.number="turn"
            type="range"
            :min="step ? -180 : -100"
            :max="step ? 180 : 100"
            :disabled="auto"
          />
        </label>
        <label class="check"><input v-model="step" type="checkbox" />Feet can step</label>
        <label>
          <span
            >Circle size
            <output>{{
              straight ? "set by the arms" : `up to ${size.toFixed(2)} arms`
            }}</output></span
          >
          <input
            v-model.number="size"
            type="range"
            min="0.5"
            max="1.4"
            step="0.05"
            :disabled="straight"
          />
        </label>
        <label>
          <span
            >Mobility <output>{{ Math.round(mobility * 100) }}%</output></span
          >
          <input v-model.number="mobility" type="range" min="0.7" max="1.6" step="0.05" />
        </label>
      </section>

      <section>
        <h2>Try</h2>
        <div class="presets">
          <button v-for="p in presets" :key="p.name" @click="usePreset(p)">{{ p.name }}</button>
        </div>
      </section>
    </aside>

    <footer>
      <span><i class="easy" />Comfortable</span><span><i class="stretch" />Stretch</span
      ><span><i class="no" />Can’t reach</span>
      <small>Drag a hand or a poi. Drag anywhere else to orbit.</small>
    </footer>
  </main>
</template>

<style scoped>
:global(.app-shell:has(.poi-reach) > nav) {
  display: none;
}
.poi-reach {
  --blue: #007ba4;
  --orange: #e44420;
  position: fixed;
  inset: 0;
  z-index: 60;
  overflow: hidden;
  background: radial-gradient(ellipse at 45% 42%, #fcfcfb, #e8ebee);
  color: #202833;
  color-scheme: light;
  font-size: 13px;
}
canvas {
  position: absolute;
  inset: 0 280px 0 0;
  width: calc(100% - 280px);
  height: 100%;
  touch-action: none;
  cursor: grab;
}
canvas:active {
  cursor: grabbing;
}
header {
  position: absolute;
  top: 20px;
  left: 24px;
  right: 304px;
  display: flex;
  align-items: center;
  gap: 14px;
  pointer-events: none;
}
header > * {
  pointer-events: auto;
}
h1 {
  font-size: 20px;
  font-weight: 600;
  letter-spacing: -0.03em;
}
a {
  display: grid;
  place-items: center;
  width: 38px;
  height: 38px;
  border: 1px solid #12233817;
  border-radius: 50%;
  background: #ffffff9c;
}
svg {
  width: 19px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.8;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.views {
  margin-left: auto;
}
.segment {
  display: flex;
  gap: 2px;
  padding: 3px;
  border-radius: 11px;
  background: #1926340d;
}
.wide button {
  flex: 1;
}
button {
  padding: 7px 10px;
  border-radius: 8px;
  color: #53606c;
  font-weight: 550;
  cursor: pointer;
}
button::first-letter {
  text-transform: uppercase;
}
button:hover {
  background: #fff9;
}
button[aria-pressed="true"] {
  background: white;
  color: #1b2631;
  box-shadow: 0 1px 4px #1622391a;
}
b {
  text-transform: uppercase;
}
i {
  display: inline-block;
  width: 9px;
  height: 9px;
  margin-right: 6px;
  border-radius: 50%;
}
i.left {
  background: var(--blue);
}
i.right {
  background: var(--orange);
}
i.easy {
  background: #1fa574;
}
i.stretch {
  background: #eab62c;
}
i.no {
  background: #aab2ba;
}
.loading,
.verdict {
  position: absolute;
  bottom: 62px;
  left: calc((100% - 280px) / 2);
  transform: translateX(-50%);
}
.verdict {
  display: flex;
  flex-direction: column;
  gap: 2px;
  width: max-content;
  max-width: min(440px, calc(100% - 320px));
  padding: 10px 18px;
  border-radius: 14px;
  background: #ffffffe6;
  box-shadow: 0 6px 28px #1b304114;
  text-align: center;
  pointer-events: none;
}
.verdict strong {
  font-size: 15px;
}
.verdict span {
  color: #596873;
  font-variant-numeric: tabular-nums;
}
.easy strong {
  color: #117a53;
}
.stretch strong {
  color: #8a6300;
}
.no strong {
  color: #59636d;
}
aside {
  position: absolute;
  inset: 0 0 0 auto;
  width: 280px;
  padding: 20px;
  overflow-y: auto;
  background: #ffffffd9;
  border-left: 1px solid #12233812;
}
aside section {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
aside section + section {
  margin-top: 20px;
  padding-top: 18px;
  border-top: 1px solid #12233812;
}
h2 {
  font-size: 13px;
  font-weight: 650;
}
label > span {
  display: flex;
  justify-content: space-between;
  color: #53606c;
}
output {
  color: #202833;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
input[type="range"] {
  width: 100%;
  accent-color: #202833;
  cursor: pointer;
}
input:disabled {
  opacity: 0.45;
  cursor: default;
}
.check {
  display: flex;
  align-items: center;
  gap: 8px;
  cursor: pointer;
}
.check input {
  accent-color: #202833;
}
.row {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.solid,
.solid:hover {
  padding: 8px 14px;
  background: #202833;
  color: white;
}
.presets {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
}
.presets button {
  background: #1926340a;
}
.presets button:hover {
  background: #19263417;
}
footer {
  position: absolute;
  bottom: 20px;
  left: 24px;
  right: 304px;
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 4px 16px;
  color: #53606c;
  font-size: 12px;
  pointer-events: none;
}
@media (max-width: 760px) {
  canvas {
    inset: 0 0 46% 0;
    width: 100%;
    height: 54%;
  }
  header {
    top: 12px;
    left: 12px;
    right: 12px;
    flex-wrap: wrap;
    gap: 8px;
  }
  .views {
    margin-left: 0;
  }
  .loading,
  .verdict {
    bottom: calc(46% + 10px);
    left: 50%;
    max-width: 92%;
  }
  aside {
    inset: 54% 0 0 0;
    width: auto;
    border-left: 0;
    border-top: 1px solid #12233812;
  }
  footer {
    display: none;
  }
}
</style>
