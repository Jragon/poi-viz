# Poi Performer Lab

`/lab/poi-performer` plays saved authored patterns, stall graphs and Mel beat graphs on the same
VRM. The picker reads the pattern registry in this browser. The five stall examples and Mel presets
live in the lab and never write to the registry. Pick **Angle** for depth, **Side** for a wheel
flower, or **Overhead** to inspect a crossing. The timeline ticks mark compiled segment boundaries.

## Authored patterns and stall graphs

At quarter speed, compare these patterns in Front, Angle and Side views.

| Pattern | What to look for |
| --- | --- |
| Authored · itai 3d | Both hands go forward twice. The arm coming down crosses above the other and stays above until the grips separate. |
| Three-plane stalls | A crossed pass followed by an open pass. At 0.50 and 1.25 seconds the hands reach in opposite directions. |
| Three-plane stalls · open | Both hands travel on their own sides before opening front and back. |
| Three-plane stalls · crossed | Both passes cross. The hand going back has to come around the ribs first. |
| Wheel and wall | One hand opens back as the other reaches across in front. |
| Wheel flower · split time | Chest turns towards the arm travelling back and passes through centre at vertical. |

**Show poi** hides the other prop while both arms continue moving. A missing track leaves its arm at rest.

`planeMotion.ts` uses the registry compiler, prepares the result once and evaluates the engine
at the requested time. Each plane fixes one coordinate in the original forward-facing frame.
The camera and the chest never turn the planes.

| Plane | Fixed coordinate | Poi A | Poi B | Unspecified |
| --- | --- | --- | --- | --- |
| Wall | In front of chest | In front of arm | Behind arm | Front |
| Wheel | At that shoulder | Right of arm | Left of arm | Outside, left B and right A |
| Horizontal (floor) | One height per horizontal passage | Above arm | Below arm | Above |

Single-plane hands trace the source path about a fixed centre. When both hands share wall,
the centres sit 0.14 units either side of the midline. On a shared horizontal plane the centres
sit 0.15 units above and below [Reach](POI_REACH_LAB.md)'s chest height.

For mixed planes the centre can move **within** the current plane. This changes the shape of
the transfer while keeping its timing. The grip at a shared cardinal is continuous.

- Wall depth falls away when reaching forward or back. A crossed hand travelling towards the
  back sweeps out around the ribs. Paired three-plane patterns use extra shoulder travel when
  one hand reaches forward and the other reaches back.
- A horizontal run carries the height of its entry, high or low, all the way to its exit.
  The neighbouring vertical segments ease into and out of that height. Planning wraps around
  the loop so the seam can fall in the middle of a run.

Only the tether gets the side offset. Its perpendicular component eases through zero at a side
or plane change over at most 80 ms on either side. The projected direction retains the evaluated
phase and the cord retains its evaluated length after scaling. No arm scooping or collision response.

`planReach.ts` compares planted chest angles across the loop using Reach's arm and wall comfort
scores, reach distance and the cost of changing angle. A back reach invites a turn towards that
side. Through a high/low crossing the lower shoulder comes forward. The planner chooses a seam
pose, then repeats the search with the closing transition included. A second search chooses
elbow directions near the relaxed hold, leaving room over the ribs and penalising elbows too
far back. Only body cues are filtered. Stalls and reversals retain their evaluated timing.

If a reach exceeds the soft arm limit or drives the elbow too far back, the planner fits both
hand displacements and both cords by one factor about the staged centres. It rechecks posture at the
smaller size. **Fit** reports this scale. The fit uses a sampled shoulder model, with additional
checks at segment boundaries and radius keys. The stage reports any remaining grip error.

Tracks repeat independently. The player looks for a common period within 32 repeats of the
longer track and 256 of either. A source that does not join shows a reset warning. A partially
valid stall graph plays its valid hand with a diagnostic. Planning is limited to 12,000 body
samples or 256 repeats per track and reports an error above those limits.

The clearance checks cover the example crossings. Other combinations, especially coincident
tracks, can still overlap. The planner does not detect contact between meshes or move an arm
to avoid a passing poi.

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

The menu has a low reel, the low cosmo in all eight timings, open high and upper diagonal cosmos, and
every saved beat graph. The offset is how many half-beats the right hand trails the left.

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

- Arms and poi clip behind the head in the closed, half-closed and linked timings of the high and
  diagonal cosmos. Those timings are not in the menu, but a saved graph can contain them.
- Cords still cut through the torso or the other arm for part of each low cosmo. The poi balls stay
  out of the torso.
- Crossed forearms can touch or overlap slightly, mostly while the arms are folding or unfolding.
- Recordings only show the front, so the order behind the back is inferred from hand height.
- Feet stay planted, and there is no cloth, finger contact or tether collision.

The avatar, its licence and the conversion command are described in `public/models/vrm/README.md`.
