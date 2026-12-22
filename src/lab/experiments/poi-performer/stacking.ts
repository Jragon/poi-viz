import type { PerformerTargets, PoiTarget } from "./patterns";
import { level, overlap, sides, wrapped, type Side } from "./staging";

type Route = 1 | -1;

/** A stretch of the loop in which both arms wrap the same side of the body. */
export interface Meeting {
  readonly start: number;
  readonly end: number;
  readonly route: Route;
  /** The arm that was there first, or null when both arrive together. */
  readonly first: Side | null;
}

const RATE = 120;

/**
 * Finds every meeting in one loop, and which hand reached that place first. The later hand has to
 * go over an arm that is already there, so the first one is underneath. The order is settled when
 * the arms meet and holds until they part, however the timeline is scrubbed.
 */
export function findMeetings(
  sample: (time: number) => PerformerTargets,
  duration: number
): Meeting[] {
  const count = Math.round(duration * RATE);
  const frames = Array.from({ length: count }, (_, i) => sample((i * duration) / count));
  const at = (i: number) => frames[((i % count) + count) % count];
  const meetings: Meeting[] = [];

  for (const route of [1, -1] as const) {
    const meets = (i: number) => overlap(at(i), route) > 0;
    for (let i = 0; i < count; i++) {
      // The seam can fall inside a meeting, so only look for its true start.
      if (!meets(i) || meets(i - 1)) continue;
      let end = i;
      while (meets(end)) end++;

      const waited = (there: (own: PoiTarget, side: Side, other: PoiTarget) => boolean) => {
        const [left, right] = sides.map((side) => {
          const other = at(i)[side === "left" ? "right" : "left"]!;
          let steps = 0;
          while (steps < count && there(at(i - steps - 1)[side]!, side, other)) steps++;
          return steps;
        });
        // Hands that cross together can land on neighbouring frames.
        return Math.abs(left - right) <= 1 ? null : left > right ? "left" : "right";
      };
      meetings.push({
        // Include the frame either side, so the order never changes while the arms overlap.
        start: ((i - 1) * duration) / count,
        end: (end * duration) / count,
        route,
        // First to wrap this side of the body, then first to the height where they meet.
        first:
          waited((own, side) => wrapped(own, side, route) > 0) ??
          waited((own, side, other) => wrapped(own, side, route) * level(own, other) > 0)
      });
    }
  }
  return meetings;
}

/** Mel's closed cosmo is a tie, and he keeps his right arm underneath. */
const TIE: Side = "right";

/** The arm that goes underneath at a given time. It only matters while the arms meet. */
export function underArm(meetings: readonly Meeting[], duration: number) {
  return (time: number, targets: PerformerTargets): Side => {
    const route = (targets.right?.route ?? 1) > 0 ? 1 : -1;
    const meeting = meetings.find(
      ({ start, end, route: side }) =>
        side === route && (((time - start) % duration) + duration) % duration <= end - start
    );
    return meeting?.first ?? TIE;
  };
}
