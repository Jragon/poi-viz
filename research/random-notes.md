- https://www.youtube.com/@PierreUsedToPost/videos
- https://www.youtube.com/watch?v=OgvbYlGTRQI&list=PLAFEAC5F91178B4FB&index=26 3rd order stuff

### under the leg

- should fit neatly into mel's system. Is either a front utl or back utl, so can replace either a low hip or low back hip ... i think...
- wonder if we could actually animate the legs.

### shit to do

- plane sides by default in editor
- inside outside arm
- hmm how to work for wheel plane ... should have left right hand planes due to shoulder offset
  - here makes more snese to have inside the arm and outside the arm as definitons
  - i suppose inside outside arm works nicely, but we need to accept that there are two planes for both the arms in either wall, wheel and floor - all above / below or inside / outside or front / back. Interestttting....
- would be interesting to try and just project the circles of the possible extended arm planes and then figure out how to match them and notate them. and then also gain an understanding of where the hand is in relation to the poi plane.
- i think for simplicity the hand stays on one plane and then either side of the arm there's two planes a / b. So in total we get 18 circles? 3 planes per arm + 3 per side per arm for poi (6) so 9 \* 2.
- then each of these planes should have a maximal overlapping plane with the other hand. ie when we're making wall plane flower patterns we're aiming to get have the maximal overlapping circle - so we get 1 pattern with two poi.
- so how do we start managing the fact that our hips have to move in order to make these patterns...?
- the two patterns which work in wall plane are split opp flowers and tog same flowers. tog opp and split same need wall plane so that the hips can move (due to cross points at the horizion meaning that the arms eventually will have to cross on one side to go other cross point.)
- switchy switchy for wall plane is complicated.
- okay so what if we figured out how to freely move the hand in space, and then just simulated what the poi head does around it?

### tim's lane thinking

- degrees of twist
- split opps lanes
- realising that the thread the needle fifth beat thing I do can be done with either hand on tangled
- finally read part of the spherculist manifesto
- degrees of twist is super interesting we should take it into account.
- in split opps think of each poi in a specific lane.
- adding a degree of twist switches the lanes
- either hand can add a degree and then hold it right ...
- could be thought of as twist and anti twist (ie inspin twist vs anti spin twist. ie2 in inwards ttn taking bottom hand and putitng on top is inspin taking top hand and putting it on bototm is anti spin. both very valid)
- can stack the degrees ie go from -1 -> +1 without going through 0 by coming up the inside space (in a crosser)

### to do before publication

- decide on the landing page
- create a better library
- create a library to save beat graphs.
- beat graph article showing off favourites.
- finish quarter time article with the timings infinite l split l same l etc. show some good stalling patterns.
- hide metronome in display settings maybe
- find brighter colour scheme
- register poi lab.com
- maybe mine the dave statik for some nice patterns.
- make nice chasing patterns in qt time.
- qt stall editor? atm it's a faff to make them. wonder if there could be a better thing like the beat graph ... hmm i mean each stall poin it just a node on the graph and qt timing has a specific feeling of hitting stuff at the same time hmmmmmmm this could be fun.

### Rastaxel pendulum settings to revisit

Build a larger exploration around this configuration. Scope is open.

Open the Rastaxel pendulum experiment at `/lab/pendulum`. Each poi repeats one full gravity pendulum cycle (two downswings) followed by one full circle. The motif spans 2 units across 8 quarter steps.

| Setting | Left | Right |
| --- | --- | --- |
| Track offset | 0 | 4 quarter steps (1.00 unit, half a motif) |
| Hand radius | 0.5 | 0.5 |
| Hand start phase | −180° | −180° |
| Hand speed (ω) | 0.5 circles/unit | 0.5 circles/unit |
| Direction | Inward | Outward |

- Pendulum amplitude was 64°. Playback was set to 0.25×.
- In the paused reference pose, both tethers point straight down. The blue trail loops above the hands, and the red trail forms a shallow arc below.
