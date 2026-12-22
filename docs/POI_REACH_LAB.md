# Poi Reach Lab

`/lab/poi-reach` is an experiment for finding out where a performer's hands can go, and how the body
opens to let them. It moves hands only. It plays no patterns and changes nothing in the
[Poi Performer lab](POI_PERFORMER_LAB.md), which shares its avatar, scene and limb solve.

## Planes

Planes belong to a performer who faces forward, towards the audience. The camera and the turn of the
body never change them.

| Circle     | Where                         | A              | B             |
| ---------- | ----------------------------- | -------------- | ------------- |
| Wall       | Upright, facing the audience  | in front       | behind        |
| Horizontal | Just under the shoulders      | above          | below         |
| Wheel      | Upright, beside each shoulder | right of plane | left of plane |

Each hand has its own wheel plane, so there are four wheel circles: left hand A and B, and right hand A
and B. For the right hand A is the outside of the arm. For the left hand B is.

Circle sizes are in arm lengths, measured from the shoulder joint to the grip.

A and B follow the engine's plane normals.

## Comfort

`reach.ts` scores one arm by how far it points behind or across the chest. A bent
elbow may wrap further. An arm that is already behind the body can hardly cross it.

A hand on the wall stays on its own side of the body. On A the arm crosses the chest, and on B it crosses the
back. Opening by itself, the chest never sends a crossing arm round the wrong side. An arm out to its own side
may still open past the chest.

Below 0.4 of the limit is comfortable, below 1 is a stretch, and beyond that is out of reach.

The angle limits are round-number estimates, not measured data. The mobility control scales them.

The chest opens to the turn where both arms are easiest. Planted feet leave that to the hips and spine.
Feet that can step carry the whole body round. Ties go to the turn nearest the current one, so this view
depends on how you reached a pose. Pattern playback needs a whole-loop plan instead.

## Arms

Arms are held relaxed. The elbow hangs, and the shoulder stays down unless the hand goes well overhead.
Half the upper arm's twist is left out, so the sleeve does not wring. Mel playback keeps its own arm cues.

A relaxed hand goes out to the circle size, or less where the arm runs out. The circle flattens there. The
chest opens towards the full circle when it can.

With straight arms on, each hand keeps its plane and angle and moves out until its arm is at full length.
The arm swings round its own shoulder, so its circle stays round but moves with the chest. The other hand's
circle is drawn faintly. Hands stay within about 5 cm of their circles, because the shoulder joint also moves
a little.

Circle colours show how each spot would feel for the selected hand with the other hand where it is.

## Known limits

- The model does not move off its spot, lean, or lift its heels. Stepping only turns it.
- Arms are not checked against the head, the torso or each other.
- With both hands straight back, no chest turn helps. The chest picks a side and can swing suddenly.
