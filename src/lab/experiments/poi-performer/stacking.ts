import type { PerformerTargets, PoiTarget } from "./patterns";
import { level, overlap, sides, smoothstep, wrapped, type Side } from "./staging";

type Route = 1 | -1;

/** A stretch of the loop in which both arms wrap the same side of the body. */
export interface Meeting {
  readonly start: number;
  readonly end: number;
  readonly route: Route;
  /** The arm that was there first, or null when both arrive together. */
  readonly first: Side | null;
  /** How far both arms overlap at most, from 0 to 1. */
  readonly strength: number;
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
      let strength = 0;
      for (; meets(end); end++) strength = Math.max(strength, overlap(at(end), route));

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
        strength,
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

/**
 * An arm's place in the shared wrap it is nearest to in time. The arm settles into its place as it
 * travels rather than dodging once the other arm is there, so the cue starts early and fades slowly.
 */
export function wrapOrder(meetings: readonly Meeting[], duration: number) {
  return (time: number, side: Side, route: number) => {
    let nearest = Infinity;
    let order = 0;
    for (const { start, end, route: shared, first, strength } of meetings) {
      if (shared * route <= 0) continue;
      const since = (((time - start) % duration) + duration) % duration;
      const away = since <= end - start ? 0 : Math.min(since - (end - start), duration - since);
      if (away >= nearest) continue;
      nearest = away;
      order = ((first ?? TIE) === side ? -1 : 1) * strength * (1 - smoothstep(away, 0.5, 1));
    }
    return order;
  };
}
