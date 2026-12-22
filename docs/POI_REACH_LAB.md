# Poi Reach Lab

`/lab/poi-reach` is an experiment for finding out where a performer's hands can go, and how the body
opens to let them. It poses hands and spins simple flowers. For saved patterns, the
[Poi Performer lab](POI_PERFORMER_LAB.md) follows the same planes, comfort scores and relaxed
arms, and plans the chest across the whole loop.

## Planes

Planes belong to a performer who faces forward, towards the audience. The camera and the turn of the
body never change them.

Each hand moves on one plane. A and B say which side of that plane its poi is on, and so which side of the
arm the poi passes.

| Plane      | Where the hand moves                  | Poi on A                | Poi on B               |
| ---------- | ------------------------------------- | ----------------------- | ---------------------- |
| Wall       | In front of the chest, facing forward | in front of the arm     | behind the arm         |
| Horizontal | Just under the shoulders              | above the arm           | below the arm          |
| Wheel      | Level with that hand's own shoulder   | to the right of the arm | to the left of the arm |

On the wheel, A is outside the right arm and inside the left arm. B is the other way round.

Circle sizes are in arm lengths, measured from the shoulder joint to the grip.

A and B follow the engine's plane normals.

## Comfort

`reach.ts` scores one arm by how far it points behind or across the chest. A bent
elbow may wrap further. An arm that is already behind the body can hardly cross it.

The wall plane is in front of the body, so an arm that crosses over passes in front of the chest. Opening by
itself, the chest never sends it round the back. An arm out to its own side may still open past the chest.

Below 0.4 of the limit is comfortable, below 1 is a stretch, and beyond that is out of reach.

The angle limits are round-number estimates, not measured data. The mobility control scales them.

The chest opens to the turn where both arms are easiest. Planted feet leave that to the hips and spine.
Feet that can step carry the whole body round. Ties go to the turn nearest the current one, so this view
depends on how you reached a pose. The performer plans playback separately so seeking always gives the same pose.

## Arms

Arms are held relaxed. The elbow hangs, and the shoulder stays down unless the hand goes well overhead.
The arm usually gives up half its twist. Near a half-turn it follows the elbow to avoid a sudden
sleeve flip. Mel playback keeps its own arm cues.
The elbow's direction is kept clear of the arm's own line, because an elbow that points along the arm whips
round as the arm passes. In a relaxed wheel spin it stays within about 11 cm behind the shoulder.
An arm that crosses in front carries its elbow forward, off the ribs.

A relaxed hand goes out to the circle size, or less where the arm runs out. The circle flattens there. The
chest opens towards the full circle when it can.

With straight arms on, each hand keeps its plane and angle and moves out until its arm is nearly
at full length. About 20 degrees of slack stays in the elbow.
The arm swings round its own shoulder, so its circle stays round but moves with the chest. The other hand's
circle is drawn faintly. Hands stay within about 5 cm of their circles, because the shoulder joint also moves
a little.

Circle colours show how each spot would feel for the selected hand with the other hand where it is.

## Poi

The poi keeps to its own plane beside the hand's, about 11 cm away. When the shoulder is off the hand's plane
the arm slants, so a poi folding back past it leans out round the arm. With straight arms
the middle of the poi stays at least 7 cm from the middle of the arm. Spin turns each poi a whole number of times per circle, which makes flowers and
extensions.

## Known limits

- The model does not move off its spot, lean, or lift its heels. Stepping only turns it.
- Arms and poi are not checked against the head, the torso or each other. On the wall, a poi behind the arm
  can go through the chest.
- A bent elbow hangs off the line to the shoulder, so a folding poi can still touch it.
- A real spinner scoops the arms to make room for a poi inside them. Here only the poi leans.
- With both hands straight back, no chest turn helps. The chest picks a side and can swing suddenly.
