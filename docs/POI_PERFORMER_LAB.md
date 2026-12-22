# Poi Performer Lab

`/lab/poi-performer` shows one plain performer spinning a compiled beat graph. It is a verification
view for Mel's patterns. Source remains authoritative when this document and the code disagree.

## Pipeline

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

## Staging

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

## Patterns and references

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
