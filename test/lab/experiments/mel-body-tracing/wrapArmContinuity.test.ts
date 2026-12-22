import { describe, expect, it } from "vitest";

import { BodyRigMotionSolver } from "@/body-rig/bodyRigMotion";
import { evalPreparedMultiRigSequenceAt, prepareMultiRigSequence } from "@/engine/multirig";
import { toWorldMultiRigPose } from "@/engine/planeProjection";
import type { Vec3 } from "@/engine/types";
import { compilePoiBeatGraph } from "@/lab/experiments/mel-body-tracing/beat-graph/compileBeatGraph";
import {
  buildWrapBeatGraph,
  DEFAULT_WRAP_CONFIG
} from "@/lab/experiments/mel-body-tracing/explorers/wrapRules";
import type { WrapPositionPair } from "@/lab/experiments/mel-body-tracing/explorers/wrapTypes";
import { solveVisualizerBodyRig } from "@/visualizer/bodyRigSolve";
import { applyPlaneSideTransitionOffsets } from "@/visualizer/planeSideDisplay";
import { createSceneLayout } from "@/visualizer/sceneLayout";

function distance(a: Vec3, b: Vec3): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

describe("wrap arm continuity", () => {
  it.each<WrapPositionPair>([
    { a: "high-native", b: "low-native" },
    { a: "high-non-native", b: "low-non-native" },
    { a: "high-native", b: "low-non-native" }
  ])(
    "keeps both elbows continuous for $a → $b, including loop boundaries",
    (pair) => {
      const compiled = compilePoiBeatGraph(
        buildWrapBeatGraph({ ...DEFAULT_WRAP_CONFIG, left: pair, right: pair })
      );
      const preparation = prepareMultiRigSequence(compiled.sequence);
      if (!preparation.ok) throw new Error(JSON.stringify(preparation.errors));
      const prepared = preparation.prepared;
      const layout = createSceneLayout({ cssWidth: 800, cssHeight: 600 });
      const maximumSteps: number[] = [];

      for (const sampleRate of [120, 240]) {
        const solver = new BodyRigMotionSolver();
        let previousElbows: Vec3[] | undefined;
        let previousVelocities: Vec3[] | undefined;
        let firstElbows: Vec3[] | undefined;
        let maximumStep = 0;
        let maximumAcceleration = 0;

        // Two complete three-second cycles exercise entry, exit and restart.
        for (let index = 0; index <= 6 * sampleRate; index += 1) {
          const time = index / sampleRate;
          const evaluated = evalPreparedMultiRigSequenceAt(prepared, time);
          if (!evaluated.ok) throw new Error(evaluated.reason);
          const worldPoses = applyPlaneSideTransitionOffsets(
            toWorldMultiRigPose(evaluated.poses),
            prepared,
            { sideADepthWorld: 0.2, sideBDepthWorld: 0.2, defaultSide: "a" }
          );
          const result = solveVisualizerBodyRig({ worldPoses, layout, motionSolver: solver, time });
          if (!result) throw new Error("Expected a body pose for both wrap tracks");
          const arms = [result.pose.solve.leftArm, result.pose.solve.rightArm];
          const elbows = arms.map((arm) => arm.elbow);
          const velocities = previousElbows?.map((previous, side) => ({
            x: (elbows[side].x - previous.x) * sampleRate,
            y: (elbows[side].y - previous.y) * sampleRate,
            z: (elbows[side].z - previous.z) * sampleRate
          }));

          for (const [side, arm] of arms.entries()) {
            expect(distance(arm.shoulder, arm.elbow)).toBeCloseTo(
              result.pose.body.rigConfig.upperArmLength,
              9
            );
            expect(distance(arm.elbow, arm.hand)).toBeCloseTo(
              result.pose.body.rigConfig.forearmLength,
              9
            );
            expect(distance(arm.hand, arm.handTarget)).toBeLessThan(1e-9);
            if (previousElbows)
              maximumStep = Math.max(maximumStep, distance(elbows[side], previousElbows[side]));
            if (velocities && previousVelocities) {
              maximumAcceleration = Math.max(
                maximumAcceleration,
                distance(velocities[side], previousVelocities[side]) * sampleRate
              );
            }
            if (firstElbows && index % (3 * sampleRate) === 0) {
              expect(distance(elbows[side], firstElbows[side])).toBeLessThan(1e-9);
            }
          }
          firstElbows ??= elbows;
          previousElbows = elbows;
          previousVelocities = velocities;
        }
        // Display-quality regression limits at the explorer's default tempo,
        // not physiological joint limits. The previous policy reached 18 world
        // units/s and 1,734 world units/s² for the native vertical wrap at 240 Hz.
        expect(maximumStep * sampleRate).toBeLessThan(10);
        expect(maximumAcceleration).toBeLessThan(400);
        maximumSteps.push(maximumStep);
      }

      // Continuous motion converges as the sample interval shrinks. The old
      // threshold jump stayed above 0.4 world units at both sampling rates.
      expect(maximumSteps[1]).toBeLessThan(maximumSteps[0] * 0.6);
    },
    30_000
  );
});
