# Poi Performer Lab

`/lab/poi-performer` shows one plain performer spinning a compiled beat graph. It is a verification
view for Mel's patterns. Source remains authoritative when this document and the code disagree.

## Pipeline

```text
PoiBeatGraph (built in, or saved in the pattern registry)
  -> existing beat-graph compiler and engine        patterns.ts
  -> flat hand/head targets and arm route           patterns.ts
  -> which arm is underneath, from arrival order    stacking.ts
  -> lab-only pose cues                             staging.ts
  -> torso, shoulder, two-bone arm and leg solve    performer.ts
  -> VRM humanoid, tether and camera                stage.ts
```

Every stage is a pure function of time, so scrubbing and looping reproduce the same pose.

## Staging

A beat graph puts both hands on the same lanes and moves them straight through the body. Staging
changes where the hands are drawn, never when or in which order:

- the hand path bends around the torso or head on the arm's authored side;
- the torso turns up to about 35 degrees into a wrap, and stays square when both arms wrap alike;
- when both arms wrap on the same side, the first hand there goes underneath, against the body;
- the head keeps its authored plane and phase angle. Its circle is foreshortened by the depth the
  tether now spans, so the tether length stays constant.

The order comes from the whole loop, not from playback, so scrubbing cannot change it. It holds from
when the arms meet until they part. In front the first arm is the lower one. Behind the back it is the
higher one, tucked between the body and the second arm, as in Mel's recordings. If both hands arrive
together, the right arm goes underneath.

Drawn hand positions therefore differ from the compiled coordinates. Use the beat-graph editor to
inspect exact engine output.

## Patterns and references

The menu has a low reel, the low cosmo in all eight timings, open high and upper diagonal cosmos, and
every saved beat graph. Timings map to half-beat offsets: closed 0, half-closed 1, linked 2, half-open
3, open 4. The left hand leads in those. Offsets 7, 6 and 5 are half-closed, linked and half-open with
the right hand leading, which is how Mel performs half-closed and linked in the recordings. The low cosmos were compared with Mel's recordings, which stay local in
`research/mel-turning/local/cosmo-reference/`.

## Known limits

- Arms and poi clip behind the head in the closed, half-closed and linked timings of the high and
  diagonal cosmos. Those timings are not in the menu, but a saved graph can contain them.
- Cords still cut through the torso or the other arm for part of each low cosmo. The poi balls stay
  out of the torso.
- The first hand sits about 20 cm above the second behind the back. Mel's sits about 8 cm above.
- Recordings only show the front, so the order behind the back is inferred from hand height.
- Feet stay planted, and there is no cloth, finger contact or tether collision.

The avatar, its licence and the conversion command are described in `public/models/vrm/README.md`.
