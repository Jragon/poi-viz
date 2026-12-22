# Poi Performer Lab

`/lab/poi-performer` shows one plain performer spinning a compiled beat graph. It is a verification
view for Mel's patterns. Source remains authoritative when this document and the code disagree.

## Pipeline

```text
PoiBeatGraph (built in, or saved in the pattern registry)
  -> existing beat-graph compiler and engine        patterns.ts
  -> flat hand/head targets and arm route           patterns.ts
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
- when both arms wrap on the same side, the left forearm goes above and outside the right;
- the head keeps its authored plane and phase angle. Its circle is foreshortened by the depth the
  tether now spans, so the tether length stays constant.

Drawn hand positions therefore differ from the compiled coordinates. Use the beat-graph editor to
inspect exact engine output.

## Patterns and references

The menu has a low reel, the low cosmo in Mel's five timings, open high and upper diagonal cosmos,
and every saved beat graph. Timings map to half-beat offsets: closed 0, half-closed 1, linked 2,
half-open 3, open 4. The low cosmos were compared with Mel's recordings, which stay local in
`research/mel-turning/local/cosmo-reference/`.

## Known limits

- Hands or forearms brush in half-closed and linked timings of the high and diagonal cosmos. Those
  timings are not in the menu, but a saved graph can contain them.
- Forearms rest close together for a moment as the second hand enters a low half-closed or linked
  wrap.
- The stacking order is fixed, with the left arm on top.
- Feet stay planted, and there is no cloth, finger contact or tether collision.

The avatar, its licence and the conversion command are described in `public/models/vrm/README.md`.
