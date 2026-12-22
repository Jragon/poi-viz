<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref, watch } from "vue";
import FrameStableSelect from "@/components/FrameStableSelect.vue";
import type { PlaneId } from "@/engine/types";
import { usePatternRegistry } from "@/patterns/usePatternRegistry";
import { compileMotion, patterns } from "./patterns";
import type { View } from "./scene";
import { createStage, views } from "./stage";
import { planReach } from "./planReach";
import { choreograph, sides } from "./staging";

const canvas = ref<HTMLCanvasElement>();
const registry = usePatternRegistry();
const choices = computed(() => patterns(registry.entries.value));
const labels = { authoring: "Authored", "stall-graph": "Stall", "beat-graph": "Beat" };
const options = computed(() =>
  choices.value.map(({ id, name, saved, source }) => ({
    value: id,
    label: saved ? `${labels[source.kind]} · ${name}` : name
  }))
);
const id = ref("reel");
const selected = computed(() => choices.value.find((p) => p.id === id.value)!);
const hand = ref<"both" | "left" | "right">("both");
const view = ref<View | null>("Front");
const playing = ref(true);
const mel = computed(() => selected.value.source.kind === "beat-graph");
const speed = ref(1);
/** Where to play patterns that stay on one plane. Null leaves each on the plane it was saved with. */
const movedTo = ref<PlaneId | null>(null);
const planes = computed(() => {
  const saved = motion.value.plane;
  const choice = (label: string, id: PlaneId, move: PlaneId | null = id) => ({ label, id, move });
  return [
    choice("Wall", "wall"),
    choice("Wheel", "wheel"),
    // Hands on a horizontal plane keep having to pass the body, so nothing is moved there.
    ...(saved === "floor" ? [choice("Horizontal", "floor", null)] : [])
  ];
});
const time = ref(0);
const ready = ref(false);
const error = ref("");
const poseWarning = ref("");
const motion = computed(() => {
  try {
    const { source } = selected.value;
    if (source.kind !== "beat-graph") return { ...planReach(source, movedTo.value), error: "" };
    const { graph } = source;
    const mel = compileMotion(graph);
    return {
      bounds: undefined,
      plane: null,
      duration: mel.duration,
      warnings: mel.warnings,
      hands: graph.tracks.map((track) => track.hand),
      ticks: Array.from(
        { length: graph.cycleSteps - 1 },
        (_, i) => ((i + 1) * mel.duration) / graph.cycleSteps
      ),
      pose: choreograph(mel, hand.value === "both" ? sides : [hand.value]),
      error: ""
    };
  } catch (e) {
    return {
      bounds: undefined,
      plane: null,
      error: String(e),
      duration: 0,
      warnings: [],
      pose: null,
      hands: [] as (typeof sides)[number][],
      ticks: []
    };
  }
});
const duration = computed(() => motion.value.duration);
let stage: ReturnType<typeof createStage> | undefined;
let last: number | undefined;
let frame: number;
function draw() {
  if (!ready.value || !motion.value.pose) return;
  poseWarning.value =
    stage?.draw(motion.value.pose(time.value), mel.value ? "both" : hand.value) ?? "";
}
function tick(now: number) {
  if (last !== undefined && duration.value)
    time.value = (time.value + (speed.value * (now - last)) / 1000) % duration.value;
  last = now;
  draw();
  if (playing.value) frame = requestAnimationFrame(tick);
}
function refresh() {
  cancelAnimationFrame(frame);
  last = undefined;
  draw();
  if (playing.value && ready.value && duration.value) frame = requestAnimationFrame(tick);
}
watch([playing, ready, hand, speed], refresh);
watch(selected, () => {
  const { hands, bounds } = motion.value;
  stage?.setBounds(bounds);
  hand.value = hands.length === 1 ? hands[0] : "both";
  time.value = 0;
  refresh();
});
// The loop keeps its length on another plane, so it can carry on from where it is.
watch(movedTo, () => {
  stage?.setBounds(motion.value.bounds);
  refresh();
});
function seek(event: Event) {
  playing.value = false;
  time.value = Number((event.target as HTMLInputElement).value);
  draw();
}
function setView(next: View) {
  view.value = next;
  stage?.setView(next);
}
function shortcut(e: KeyboardEvent) {
  if (e.code === "Space" && e.target === document.body) {
    e.preventDefault();
    playing.value = !playing.value;
  }
}
onMounted(async () => {
  window.addEventListener("keydown", shortcut);
  try {
    stage = createStage(canvas.value!, () => (view.value = null));
    await stage.load();
    stage.setBounds(motion.value.bounds);
    ready.value = true;
  } catch (e) {
    error.value = String(e);
  }
});
onBeforeUnmount(() => {
  window.removeEventListener("keydown", shortcut);
  cancelAnimationFrame(frame);
  stage?.dispose();
});
</script>
<template>
  <main aria-label="Poi performer" class="poi-performer">
    <header>
      <div class="pattern">
        <RouterLink to="/" title="Back to visualizer" aria-label="Back to visualizer"
          ><svg viewBox="0 0 24 24"><path d="M20 12H4m7-7-7 7 7 7" /></svg
        ></RouterLink>
        <div>
          <h1>Poi performer</h1>
          <label class="picker"
            ><FrameStableSelect v-model="id" :options="options" aria-label="Pattern" /><svg
              viewBox="0 0 24 24"
            >
              <path d="m6 9 6 6 6-6" /></svg
          ></label>
        </div>
      </div>
      <div class="segment" aria-label="Camera" role="group">
        <button v-for="v in views" :key="v" :aria-pressed="view === v" @click="setView(v)">
          {{ v }}
        </button>
      </div>
    </header>
    <section>
      <canvas v-show="!motion.error" ref="canvas" aria-label="3D poi performer" />
      <p v-if="error || motion.error || !ready" role="status">
        {{ error || motion.error || "Loading performer…" }}
      </p>
      <aside v-else-if="motion.warnings.length || poseWarning">
        {{ motion.warnings[0] || poseWarning }}
      </aside>
    </section>
    <footer>
      <div class="options">
        <div class="hands" role="group" :aria-label="mel ? 'Active hands' : 'Visible poi'">
          <small v-if="!mel">Show poi</small>
          <button
            v-for="h in ['left', 'both', 'right'] as const"
            :key="h"
            :aria-pressed="hand === h"
            :disabled="h === 'both' ? motion.hands.length !== 2 : !motion.hands.includes(h)"
            @click="hand = h"
          >
            <i v-if="h !== 'both'" :class="h" />{{ h }}
          </button>
        </div>
        <div v-if="motion.plane" class="segment" role="group" aria-label="Plane">
          <button
            v-for="p in planes"
            :key="p.id"
            :aria-pressed="(movedTo ?? motion.plane) === p.id"
            @click="movedTo = p.move"
          >
            {{ p.label }}
          </button>
        </div>
      </div>
      <div v-if="motion.pose" class="player">
        <button class="play" :aria-label="playing ? 'Pause' : 'Play'" @click="playing = !playing">
          <svg viewBox="0 0 24 24">
            <path :d="playing ? 'M6 4h4v16H6zM14 4h4v16h-4z' : 'M6 3v18l15-9z'" />
          </svg>
        </button>
        <div class="timeline">
          <div class="rail" :style="{ '--progress': (100 * time) / (duration || 1) + '%' }">
            <i v-for="n in motion.ticks" :key="n" :style="{ left: (100 * n) / duration + '%' }" />
          </div>
          <input
            aria-label="Scrub pattern"
            type="range"
            :value="time"
            :max="duration"
            step="0.001"
            min="0"
            @input="seek"
          />
        </div>
        <span class="time"
          >{{ time.toFixed(2) }} <span>/ {{ duration.toFixed(2) }}s</span></span
        >
        <div class="segment" role="group" aria-label="Playback speed">
          <button
            v-for="s in [0.25, 0.5, 1]"
            :key="s"
            :aria-pressed="speed === s"
            @click="speed = s"
          >
            {{ s }}×
          </button>
        </div>
      </div>
      <small
        >Drag to orbit · Right-drag to pan · Scroll to zoom ·
        <RouterLink class="reach" to="/lab/poi-reach"
          >Try single poses in Poi Reach</RouterLink
        ></small
      >
    </footer>
  </main>
</template>
<style scoped>
:global(.app-shell:has(.poi-performer) > nav) {
  display: none;
}
.poi-performer {
  position: fixed;
  inset: 0;
  z-index: 60;
  background: radial-gradient(ellipse at 50% 42%, #fcfcfb, #e8ebee);
  color: #202833;
  color-scheme: light;
  display: flex;
  flex-direction: column;
  align-items: center;
  --border: #12233817;
  --blue: #007ba4;
  --orange: #e44420;
  font-size: 13px;
}
header,
.pattern,
.player,
.segment,
.hands,
button,
a,
.picker,
footer {
  display: flex;
  align-items: center;
}
header {
  width: 100%;
  justify-content: space-between;
  padding: 24px 32px 0;
  gap: 12px;
}
.pattern {
  gap: 16px;
  min-width: 0;
}
.pattern > div {
  min-width: 0;
}
h1 {
  text-transform: uppercase;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.17em;
  color: #67727c;
}
a,
.play {
  border-radius: 50%;
  justify-content: center;
  width: 40px;
  height: 40px;
  flex: none;
}
a {
  background: #ffffff9c;
  border: 1px solid var(--border);
}
svg {
  width: 20px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.8;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.picker {
  width: fit-content;
  max-width: 100%;
  position: relative;
}
.picker :deep(select) {
  appearance: none;
  cursor: pointer;
  font-size: 22px;
  font-weight: 600;
  background: transparent;
  letter-spacing: -0.035em;
  padding-right: 26px;
  field-sizing: content;
  max-width: min(50vw, 100%);
  text-overflow: ellipsis;
}
.picker svg {
  position: absolute;
  right: 0;
  width: 16px;
  pointer-events: none;
}
.segment,
.hands {
  border-radius: 12px;
  padding: 3px;
  gap: 2px;
  background: #1926340a;
}
button {
  justify-content: center;
  border-radius: 9px;
  cursor: pointer;
  font-weight: 550;
  color: #53606c;
  padding: 8px 14px;
  font-size: 13px;
}
button:disabled {
  cursor: default;
  opacity: 0.4;
}
button:hover:enabled,
a:hover {
  background: #fff9;
}
button[aria-pressed="true"] {
  background: white;
  color: #1b2631;
  box-shadow: 0 1px 4px #1622391a;
}
section {
  flex: 1;
  position: relative;
  width: 100%;
  min-height: 0;
}
canvas {
  position: absolute;
  inset: 0;
  height: 100%;
  width: 100%;
  touch-action: none;
}
canvas {
  cursor: grab;
}
canvas:active {
  cursor: grabbing;
}
p,
aside {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  color: #596873;
}
aside {
  top: auto;
  bottom: 0;
  color: #923910;
  transform: translateX(-50%);
  width: max-content;
  max-width: 94%;
  text-align: center;
  background: #fff9;
  padding: 5px 10px;
  border-radius: 8px;
  pointer-events: none;
}
footer {
  flex-direction: column;
  width: min(740px, 96%);
  gap: 10px;
  padding-bottom: 16px;
}
.options {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  align-items: center;
  gap: 6px 18px;
}
.hands {
  background: none;
}
.hands button {
  text-transform: capitalize;
  gap: 7px;
  border-radius: 20px;
  padding: 6px 13px;
}
.hands i {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: var(--blue);
}
.hands .right {
  background: var(--orange);
}
.player {
  width: 100%;
  padding: 12px 16px;
  gap: 18px;
  background: #ffffffeb;
  border-radius: 20px;
  box-shadow:
    0 6px 28px #1b30410d,
    0 1px 3px #1b30410d;
}
.play,
.play:hover:enabled {
  background: #202833;
  color: white;
}
.play svg {
  fill: currentColor;
  stroke: none;
}
.timeline {
  flex: 1;
  position: relative;
  display: flex;
  align-items: center;
}
.rail {
  position: absolute;
  left: 6px;
  right: 6px;
  height: 4px;
  border-radius: 3px;
  background: linear-gradient(to right, #24313c var(--progress), #dae0e4 var(--progress));
}
.rail i {
  position: absolute;
  top: -2px;
  height: 8px;
  width: 1px;
  background: #89949c;
}
input {
  position: relative;
  appearance: none;
  width: 100%;
  cursor: pointer;
  height: 26px;
  background: transparent;
}
input::-webkit-slider-thumb {
  appearance: none;
  border-radius: 50%;
  width: 13px;
  height: 13px;
  background: var(--orange);
}
input::-moz-range-thumb {
  border: none;
  border-radius: 50%;
  width: 13px;
  height: 13px;
  background: var(--orange);
}
.time {
  font-variant-numeric: tabular-nums;
  font-size: 12px;
  font-weight: 600;
}
.time span,
small {
  color: #687481;
}
small {
  font-size: 12px;
}
.reach {
  display: inline;
  background: none;
  border: none;
  color: var(--blue);
}
.reach:hover {
  text-decoration: underline;
}
@media (max-width: 680px) {
  header {
    padding: 14px 14px 0;
    flex-wrap: wrap;
  }
  .pattern {
    gap: 10px;
  }
  .picker :deep(select) {
    font-size: 18px;
    max-width: calc(100vw - 94px);
  }
  button {
    padding: 6px 9px;
    font-size: 12px;
  }
  .player {
    gap: 8px;
    padding: 10px;
  }
  .time span {
    display: none;
  }
  footer {
    gap: 6px;
    padding-bottom: 8px;
  }
  .play {
    width: 34px;
    height: 34px;
  }
}
</style>
