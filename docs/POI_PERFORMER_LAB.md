# Poi Performer Lab

`/lab/poi-performer` plays authored patterns, stall graphs and Mel beat graphs on the same avatar. It is
in the main navigation as **Performer**. The picker lists every pattern saved in this browser. Five stall
examples and the Mel presets, including Bennis, live in the lab and never write to the registry. Pick
**Angle** for depth, **Side** for a wheel flower, or **Overhead** for a crossing.

## Authored patterns and stall graphs

These use the body rules worked out in [Poi Reach](POI_REACH_LAB.md): the same planes, poi sides, chest
comfort and relaxed arms. The planner adds what a moving pattern needs.

```text
Authored document or stall graph
  -> registry compiler and engine                   planeMotion.ts
  -> pace, size and hand circles on the planes      planeMotion.ts
  -> chest, reach and crossings for the whole loop  planReach.ts
  -> torso, shoulder, two-bone arm and leg solve    performer.ts
```

### Pace

Saved patterns count time in their own units, often with three to five poi turns in each. Played one unit
a second, hands moved four to five times faster than Mel's. At 1× the performer now slows a pattern
until its faster poi averages one turn a second and its faster hand about one metre a second. Slower
patterns keep their own pace. The timeline is in seconds, and its ticks mark segment boundaries.

### Planes

Wall, wheel and horizontal belong to a performer facing forward. The camera and the chest never turn them.

- The poi keeps a real 45 cm cord. The pattern's hand circle is capped at about 56 cm.
- Full wheel and horizontal circles go round the shoulder. Smaller ones are held out in front, where the
  elbow has room.
- When both hands go back together the chest cannot open to both, so the pattern is played smaller and in
  front.
- Two hands on the wall sit slightly to either side of the middle, so they do not land on each other.
- Between planes the hand eases across for up to half a second on either side of the join.

Most authored patterns stay on one plane, usually the wall, where both arms keep crossing in front. For those,
**Wall / Wheel** plays the same pattern on the other plane. It changes only this view, not the saved
pattern. Horizontal is not offered, because its hands keep having to pass the body.

### Body

- The chest is planned round the whole loop from Reach's comfort scores and the cost of turning, so it opens
  to the flower and closes smoothly. Past 30 degrees the feet and knees pivot with it.
- A hand comes in along its own circle where a relaxed arm runs out.
- An arm that crosses the chest reaches out in front of the ribs, not through them. If its circle would carry
  on behind the back, the hand folds in and sweeps across the front instead.
- Where two arms meet, the one from above stays above until they part.
- Hands are blurred over about a tenth of a second and the chest over a fifth. Stalls soften slightly.

Drawn hands therefore leave the exact compiled path in places. Use the pattern's own editor for exact output.

Tracks repeat at their own rates. The player looks for a common period within 32 repeats of the longer
track. A pattern that does not close shows a warning. **Show poi** hides one prop while both arms keep moving.

## Mel beat graphs

The original beat graph path retains its own plane offsets, wrapping, hand isolation and timing.
The regression snapshots in `performer.test.ts` cover 120 poses per preset on the actual rig,
including the chest, shoulders, elbows, wrists, grips and poi. Investigate a difference before
updating a snapshot.

```text
PoiBeatGraph (built in, or saved in the pattern registry)
  -> existing beat-graph compiler and engine        patterns.ts
  -> flat hand/head targets and arm route           patterns.ts
  -> which arm is underneath, from arrival order    stacking.ts
  -> lab-only pose cues, smoothed over the loop     staging.ts
  -> torso, shoulder, two-bone arm and leg solve    performer.ts
  -> VRM humanoid, tether and camera                stage.ts
```

Every stage is a pure function of time, so scrubbing and looping reproduce the same pose. Staging plans
the whole loop when a pattern is chosen, then reads poses back from that plan.

### Beat graph staging

A beat graph puts both hands on the same lanes and moves them straight through the body. Staging
changes where the hands are drawn, not their order or the poi's phase:

- the hand path bends around the torso or head on the arm's authored side;
- an arm that is right across while its poi swings in front pushes out in front of the chest;
- a crossed hand that changes from front to back goes over the head, and one that passes its own shoulder
  goes over that. Bennis does both. None of the cosmos do, so they are unchanged;
- the torso turns up to about 35 degrees into a wrap, and stays square when both arms wrap alike;
- when both arms wrap on the same side, the first hand there goes underneath;
- hands, torso turn and arm cues are blurred over about a tenth of a second, centred, so nothing snaps
  and nothing lags;
- the head keeps its authored plane and phase angle. Its circle is foreshortened by the depth the
  tether now spans, so the tether length stays constant.

Clean movement comes before exact contact. Arms and cords may brush or cut through each other where they
cross. Real planes also drift there, because of the body.

The order comes from the whole loop, not from playback, so scrubbing cannot change it. In front the first
hand tucks in under the other elbow and the later forearm rests about 10 cm above it. Behind the back the
first hand is slightly higher. If both hands arrive together, the right arm goes underneath.

Drawn hand positions therefore differ from the compiled coordinates. Use the beat-graph editor to
inspect exact engine output.

### Beat graph patterns and references

The menu has a low reel, the low cosmo in all eight timings, open high and upper diagonal cosmos,
Bennis, and every saved beat graph. The offset is how many half-beats the right hand trails the left.

| Timing      | Left leads | Right leads |
| ----------- | ---------- | ----------- |
| closed      | 0 (tie)    | 0 (tie)     |
| half-closed | 1          | 7           |
| linked      | 6          | 2           |
| half-open   | 5          | 3           |
| open        | 4 (tie)    | 4 (tie)     |

Leading means starting the movement, which is not always the same as reaching a place first:

- Half-closed hands follow each other round the same side, half a beat apart. The leader is also the
  first to each place.
- Half-open hands go to opposite sides, half a beat apart: one wraps in front, then the other wraps
  behind. The follower is the first to the _same_ place, but only because it is a long way ahead there.
- Linked crossings are evenly spaced, so timing alone is a tie. The shoulders decide it. A front wrap by
  one hand and a back wrap by the other are one turn of the body, and the leader starts each turn.

Which arm goes underneath still depends on who reaches the shared place first. In Mel's recordings the
half-closed cosmo leads with the right hand, and linked and half-open lead with the left. The recordings
stay local in `research/mel-turning/local/cosmo-reference/`.

## Known limits

- In Bennis both arms stay crossed in front for about a second and a half. The graph holds them there. The
  elbows also move faster over the head than in the cosmos.
- Arms and poi clip behind the head in the closed, half-closed and linked timings of the high and
  diagonal cosmos. Those timings are not in the menu, but a saved graph can contain them.
- Cords still cut through the torso or the other arm for part of each low cosmo. The poi balls stay
  out of the torso.
- Crossed forearms can touch or overlap in every kind of pattern.
- Recordings only show the front, so the order behind the back is inferred from hand height.
- The feet turn but never step, and there is no cloth, finger contact or tether collision.

The avatar, its licence and the conversion command are described in `public/models/vrm/README.md`.
