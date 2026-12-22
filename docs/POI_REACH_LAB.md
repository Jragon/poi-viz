# Poi Reach Lab

`/lab/poi-reach` is an experiment for finding out where a performer's hands can go, and how the body
opens to let them. It moves hands only. It plays no patterns and changes nothing in the
[Poi Performer lab](POI_PERFORMER_LAB.md), which shares its avatar, scene and limb solve.

## Planes

Planes belong to a performer who faces forward, towards the audience. The camera and the turn of the
body never change them.

| Circle      | Where                          | A        | B      |
| ----------- | ------------------------------ | -------- | ------ |
| Wall        | A flat circle before the body  | in front | behind |
| Horizontal  | Just under the shoulder joints | above    | below  |
| Right wheel | Beside the right shoulder      | A        |        |
| Left wheel  | Beside the left shoulder       |          | B      |

Circle sizes are in arm lengths, measured from the shoulder joint to the grip.

A and B follow the engine's plane normals, so wheel A is the right of the body and B is the left. Either
hand can use either wheel.

## Comfort

`reach.ts` scores one arm by its distance from the shoulder, and by how far it points behind or across
the chest. A bent elbow may wrap further. An arm that is already behind the body can hardly cross it.
Below 0.4 of the limit is comfortable, below 1 is a stretch, and beyond that is out of reach.

The angle limits are round-number estimates, not measured data. The mobility control scales them.

The chest opens to the turn where both arms are easiest. Planted feet leave that to the hips and spine.
Feet that can step carry the whole body round. Ties go to the turn nearest the current one, so this view
depends on how you reached a pose. Pattern playback needs a whole-loop plan instead.

## Arms

Arms are held relaxed. The elbow hangs, and the shoulder stays down unless the hand goes well overhead.
Half the upper arm's twist is left out, so the sleeve does not wring. Mel playback keeps its own arm cues.

With straight arms on, each hand keeps its plane and angle and moves out until its arm is at full length.
The arm swings round its own shoulder, so its circle stays round but moves with the chest. The other hand's
circle is drawn faintly. Hands stay within about 5 cm of their circles, because the shoulder joint also moves
a little.

Circle colours show how each spot would feel for the selected hand with the other hand where it is.

## Known limits

- The model does not move off its spot, lean, or lift its heels. Stepping only turns it.
- Arms are not checked against the head, the torso or each other.
- A hand beyond reach stops short of its marker.
