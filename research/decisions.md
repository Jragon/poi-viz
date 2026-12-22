## 2026-04-30: Continuous Loop Trails Are Visualizer Overlay Behavior

Trail continuity is handled in the visualizer, not the engine. Engine sequence evaluation keeps its existing non-negative modulo wrapping and half-open segment semantics.

- Trail loop period is `PreparedMultiRigSequence.maxSequenceDuration`, matching the transport window.
- Automatic trail looping is enabled by default, with an `Off` visualizer toggle.
- Automatic mode wraps only finite trail windows and only when all rigs are polar-continuous at the transport boundary within visual tolerance.
- Continuity means hand and head phase/radius match at `t = 0` and the exact left-limit pose at the transport boundary, modulo whole turns. Tangent/velocity continuity is intentionally not required.
- The exact final boundary is evaluated from the left for continuity checks because normal engine evaluation at `D` wraps to `0`.
- PNG sequence export records and uses the selected trail loop mode so export output matches interactive visualization.

## 2026-05-01: Atomic Plane Breaks POC: Plane Metadata and Projection Adapter

Plane-break support starts with three orthogonal atomic planes and compile-layer boundary validation, not arbitrary 3D motion.

- Atomic plane ids are `wall`, `wheel`, and `floor`.
- Omitted segment `planeId` values resolve to `wall` during sequence preparation.
- `Segment` owns duration and plane context; authored segments compile to engine segments.
- Local pose evaluation remains 2D. Evaluated segments expose resolved `planeId` so visual consumers can project poses through an adapter.
- Projection preference defaults to `auto`: wall-only sequences stay front orthographic, while any non-`wall` segment switches the effective view to tilted orthographic. Display settings can still force flat or tilted projection and adjust yaw/pitch.
- Authored plane changes are valid only when the previous end pose lies on the source plane's shared axis and the head is collinear with the hand.
- `wheel <-> floor` remaps both hand and head by the same absolute phase offset, preserving relative phase.
- Explicit boundary mode fields, zero-point annotations, body-aware weaves, toroids, continuous plane bends, and WebGL remain future work.

## 2026-05-02: Time-Keyed Node Radius Profiles

Radius variation is modeled as an optional per-node profile layered onto the existing circular phase driver.

- `Segment` remains a two-node polar chain; this is not a body-aware arm model.
- The same radius profile mechanism applies to either node: hand radius is from the root/shoulder origin, head radius is from the hand.
- Profile keys are segment-local time values, not normalized fractions. Authored key times must satisfy `0 < t <= durationUnits`.
- `t = 0` is implicit and comes from the node `startPose.radius`; first segments expose that as editable authored start radius, while continuation segments derive it from the previous evaluated end pose.
- Radius interpolation is linear between the implicit start anchor and keyed values. After the final key, the final keyed radius is held through segment end.
- Radius values are nonnegative. Radius `0` is allowed; signed radius is excluded because it is phase-equivalent to a nonnegative radius plus a phase offset.
- The editor should keep the default large-screen segment layout dense. Radius profile rows are progressive per-node controls, not a segment-level path selector.

## 2026-05-06: Generic Plane-Side Metadata

Body-tracing side concepts start as generic engine metadata, not Mel/body vocabulary in runtime.

- `PlaneSide` values are `a` and `b`.
- `Segment.planeSide` is optional and remains optional through preparation/evaluation; the engine does not default it to `a`.
- `planeSide` is valid for every atomic plane.
- Local segment evaluation remains unchanged. Side offsets are visualization-layer choices, not engine pose behavior.
- Trail continuity compares `planeSide` so visual loop wrapping does not hide side-state boundaries.
- Authoring controls and authored document compile support were added on 2026-07-15; new segments
  write side `a` explicitly while imported legacy omission is preserved.
- Crosspoint and side-transition legality is future engine boundary-validation work. Keep it separate from structural sequence validation and do not implement it in Vue components.

## 2026-05-06: Self-Contained Engine Segments

Engine `Segment` is the executable interval. The `SegmentPlacement` wrapper is removed rather than kept as a compatibility alias.

- `Segment` owns `durationUnits`, optional `planeId`, optional `planeSide`, and the hand/head node motion.
- `SequenceSpec.segments` and `PreparedSequence.segments` are flat segment arrays.
- `prepareSequence` derives `startUnit` and `endUnit` onto prepared segments and resolves omitted `planeId` to `wall`.
- `planeSide` remains optional and is only included in evaluated/world pose metadata when authored.
- This avoids a hollow wrapper type and lets segments execute independently in tests, experiments, and visualizer code.

## 2026-05-06: Body Rig World-Space Convention

Body-rig geometry uses normal y-up `Vec3` coordinates until projection, with projection and canvas conversion kept as explicit boundary steps.

- `+X` is the performer's right side and screen-right in the neutral wall view.
- `+Y` is up.
- `+Z` is forward from the torso toward the viewer/camera, out of the neutral wall plane.
- Neutral torso basis derives `torsoRight` as `cross(worldUp, torsoForward)`, so `worldUp = +Y` and `torsoForward = +Z` produce `torsoRight = +X`.
- The body rig's anatomical elbow policy prefers forward depth first and native-side outward only as a secondary cue.
- Left native outward is `-torsoRight`; right native outward is `+torsoRight`.
- Native-side correction must not pull the elbow backward or inject a vertical snap near horizontal full extension; if a 2D projection would make that tempting, the elbow comes forward in `+Z` instead.

## 2026-05-10: Low Common Cosmo Beat Graph Side Metadata

Mel-style low common cosmo in the poi beat graph is represented with authored per-row side metadata, not runtime body-tracing state.

- `PoiBeatRow.planeSide` is optional. Center rows default to side `a`; non-center rows default to side `b`.
- BTB is derived per node as side differing from that lane default. No BTB state machine is required for phase-one graph rendering.
- `center-side-switch` is a first-class interval kind for center-to-center side changes. It renders as a solid rounded arc.
- Non-`center-side-switch` connectors render dotted when either endpoint is derived BTB.
- Moving a graph row to another lane clears authored side so lane moves do not accidentally preserve BTB intent. Side toggling is an explicit second click on the selected node.
- A `lane-switch -> center-side-switch -> lane-switch` chain compiles as a compiler-local keyed runtime hand path: entry lane -> mirrored BTB-adjacent non-center lane -> exit lane. The mirrored point lands at the midpoint of the center-side-switch interval.
- All compiled cosmo segments remain on `planeId: "wall"`; `planeSide` changes segment metadata only. Plane-normal side offsets remain later visualization work.

## 2026-05-06: Driver-Specific Options and Hand Point-To-Point

Driver selection owns the motion law and that driver's options.

- Circle drivers own `omega` and optional time-keyed `radiusProfile`.
- Generic node-level `radiusProfile` is removed from engine and authored document shapes.
- Point-to-point is a hand-only engine driver in this slice; head drivers were circle-only at the time. Runtime head drivers superseded that restriction on 2026-07-15, while point-to-point remains hand-only.
- Point-to-point stores a polar `endPose` to match the existing pose model, but evaluates by local Cartesian interpolation between start and end points.
- Endpoint evaluation is exact: `progress <= 0` returns `startPose`, and `progress >= 1` returns `endPose`.
- Point-to-point output phase is geometric `atan2`, not a monotonic clock. Metronome hand and relative sources opt out while hand point-to-point is active; absolute head sources remain available.
- Authored point-to-point controls are deferred. Engine-to-authored round-trip fails explicitly for point-to-point rather than losing endpoint data.
- A temporary localStorage migration mapped old authored `node.radiusProfile` fields to `node.driver.radiusProfile`, with a removal target of 2026-05-27. It was removed on 2026-07-15 without a compatibility fallback; invalid legacy snapshots now fall back to seed data and are overwritten on persistence.

## 2026-05-19: Humanoid Body Rig Solver Migration

Decision: migrate body rendering to a solver-first humanoid rig contract centered on `BodyRigPose.skeleton` and `BodySkeletonFrame`.

Rationale: 2D and 3D consumers need one deterministic solved skeleton rather than separate shoulder, pelvis, and elbow heuristics. The shared contract exposes semantic humanoid joints, segment descriptors, orientation cues, support-pose metadata, and solver diagnostics without renderer-specific mesh state.

Consequences:

- `BodySkeletonFrame` is the renderer-agnostic body pose contract for 2D and 3D adapters.
- Semantic joints include chest, pelvis center, clavicles, shoulders, elbows, hands, hips, knees, feet, neck, and head center.
- `canonicalPatternSpace` owns canonical wall-plane origin/unit-radius normalization; wheel and floor projections import that normalization instead of recomputing plane-local body scale.
- Shoulder-girdle solving exposes lift, protraction, retraction, lateral travel, overhead ambiguity, and limit diagnostics per side.
- `BodyHumanoidRenderer` renders simple torso, pelvis, and head volumes plus skeletal segment capsules and hand-only joint nodes.
- No old aliases, legacy compatibility layers, or deprecated body-rig field names are part of the migrated contract.

Validation: body-rig, visualizer, and lab tests cover the migrated skeleton contract, canonical pattern space, shoulder diagnostics, and renderer adapter behavior. Completion requires `pnpm test`, `pnpm typecheck`, `pnpm lint`, and a stale-term documentation search.

## 2026-07-15: Defensive Preparation with an Explicit Unsafe Runtime Escape Hatch

Engine preparation is the runtime trust boundary for declarative sequence input. Runtime drivers remain deliberately unsafe so lab evaluators can express motion that does not fit built-in drivers.

- `prepareSequence` and `prepareMultiRigSequence` accept `unknown` and defensively decode execution-critical structure.
- Decoding remains semi-flexible: unrelated properties are ignored, while missing, malformed, non-finite, negative, overflowing, or non-advancing execution data is rejected with structured errors.
- Built-in circle and point-to-point drivers receive numeric and semantic validation. Circle phase range and time-keyed radius profiles are checked across the segment contract.
- Runtime drivers are allowed on hand and head nodes. Preparation validates only a non-empty label and callback shape; callback output, purity, captured state, exceptions, and determinism are caller-owned.
- Successful preparation returns a cloned, deeply frozen snapshot. Runtime callback functions are retained by reference and remain callable.
- Point-to-point interpolation uses the convex Cartesian form `start * (1 - progress) + end * progress` to avoid avoidable subtraction overflow while preserving exact endpoints.
- Multi-rig IDs must be strings and unique by exact equality. Otherwise arbitrary string IDs are supported, including object-prototype names, and evaluated records are constructed without prototype-key assignment hazards.

The deterministic engine guarantee now applies explicitly to built-in drivers. Code using runtime drivers must treat that path as unsafe rather than relying on validation to make it declarative or pure.

## 2026-07-15: Quarter-Time Stall Patterns Use a Canonical Codec and Continuous Graph Layouts

Quarter-time stall patterns are authored as serializable lab data and identified by a compact,
versioned codec such as `q1.4.URDL.RDLU`.

- Pattern data contains beat count and optional left/right cardinal tracks. `_` is an unfinished
  beat and `-` is an absent hand. Editor selection, visibility, and layout are not pattern data.
- The editor defaults to one continuous horizontal, left-to-right timeline with internal scrolling
  and fixed cardinal labels. Vertical rendering remains available as a view preference.
- The fit-to-card full-pattern rendering is the canonical thumbnail for selection and saved-pattern
  surfaces. It remains recognizable for patterns longer than 22 beats.
- Wrapped multi-staff rendering is rejected. It fragments the continuous cycle without adding
  enough value for either editing or article comparison.
- Article examples are backed directly by codecs rather than requiring semantic pattern names.
- This remains lab notation and compilation behavior; it does not add quarter-time concepts to the
  engine runtime.

## 2026-07-15: Reproducible V2 Verification and Expired Migration Removal

The supported V2 toolchain and verification gates are explicit:

- Node.js 22 is pinned by `.node-version` and `package.json`.
- pnpm 10.34.5 is pinned by `packageManager` and both V2 GitHub Actions workflows.
- Clean CI and deployment installs use `pnpm install --frozen-lockfile`.
- `pnpm typecheck` uses `vue-tsc --noEmit`, so TypeScript and Vue single-file components are checked.
- Pull requests and pushes to `main` run lint, Vue-aware typecheck, tests, and build.

The expired authored radius-profile localStorage migration is removed. Backward compatibility and preservation of invalid legacy snapshots are not requirements: if no valid stored documents remain, the authoring library restores seed documents and persists the current snapshot shape.

## 2026-07-15: Canonical Standing Body and Coupled Planted Turn

The body policy is independent of avatar measurements. `BodyRigDimensions` defines one canonical
human target scaled so the maximum hand-overlap circle has radius one; a loaded VRM measures only its
own scale and retargeting constraints.

- World torso search has an 80-degree ceiling.
- Pelvis yaw is capped at 40 degrees and prefers 45 percent of the requested turn.
- Chest twist relative to the pelvis is capped at 45 degrees.
- The deterministic allocation uses the feasible intersection of those limits; it does not introduce
  a history-dependent animation state or iterative full-body solver.
- Hips and knees are rebuilt from the solved skeleton while feet remain at their neutral support
  points. Both the main canvas and 3D/VRM adapters consume that same solved skeleton.
- Canonical thigh and shin ratios are `0.82` and `0.765` of arm reach. The combined `1.585` ratio
  corrects the previous short-legged standing body while retaining a small planted-knee bend.

Validation uses fixed far-side targets to require non-zero pelvis yaw, greater chest yaw, exact planted
feet, preserved limb lengths, and successful bilateral hand reach where physically feasible.

## 2026-07-15: Explicit Authoring Side and Legacy Display Default

Engine semantics remain unchanged: omitted `Segment.planeSide` is unspecified and stays omitted through
preparation and evaluation. Defaults belong to consumers, not the runtime engine.

- New authoring documents, tracks, appended segments, and duplicates write side `a` explicitly.
- The editor exposes A/B on every segment and compile/import round-trips explicit values without
  inventing metadata for imported legacy omissions.
- The visualizer treats omission as side `a` only while calculating display offsets. Its default
  plane-normal separation is `0.12` world units.
- Display fallback does not add `planeSide` to world/evaluated pose metadata, so loop continuity and
  engine behavior remain inspectable and unchanged.

## 2026-07-15: Aurora as the Visual VRM Default

Aurora replaces the stylized VRM 1.0 constraint sample as the lab's visual default. Aurora is a VRM
0.x asset exported by Polygonal Mind with embedded CC0 metadata and a complete humanoid mapping.

- Runtime posing continues through `three-vrm` normalized bones; no Aurora raw bone names enter the
  body solver or adapter contract.
- The existing measured rest-basis correction handles the avatar's source coordinate convention and
  maps it onto engine `+X/+Y/+Z` semantics.
- The official VRM 1.0 constraint sample stays checked in as the loader/constraint regression fixture.
- An asset contract test parses the shipped GLB metadata and fails if required humanoid mappings or
  the declared model identity disappear.
- VRM 1.0 remains the preferred format for future Blender exports, but format conversion is not a
  prerequisite for using a structurally valid VRM 0.x asset through the normalized API.

## 2026-07-15: Playback Yaw Continuity and Palm-Centred POI Attachment

The static body solve remains a pure function of the current hand targets. That is useful for tests and
fixed pose inspection, but an opposed continuous hand circle has equally valid left- and right-facing
torso solutions. Independent per-frame minimization can therefore bounce between branches.

- `BodyRigMotionSolver` is a display-layer chronological adapter, not an engine feature. It adds an
  explicit cost for departing from the previously accepted torso yaw and resets when playback moves
  backwards or the sequence changes.
- The main visualizer, 3D debug renderer, and VRM lab all use that adapter during playback; fixed pose
  cases keep the stateless solve.
- POI hand coordinates now mean palm centres for a loaded VRM. The adapter measures the index/middle/
  ring knuckle line and uses its midpoint from the wrist as the palm centre; sparse humanoid mappings
  deliberately fall back to the wrist rather than inventing an offset.

## 2026-07-21: Unified Source Pattern Registry with Explicit Save

Saved patterns are application-level source documents, not compiled engine sequences. The registry
supports three incompatible source kinds: authoring documents, stall-graph drafts, and beat graphs.

- One global selected pattern drives the main visualizer, Three.js debug visualizer, and VRM visualizer.
- Each editor accepts only its own source kind. Incompatible registry entries remain visible but are
  disabled. An editor with an incompatible global selection loads its existing default source.
- Editors use deep-cloned working copies. Editing does not write the registry. Save overwrites the
  loaded source record; Save As creates a new record and selects it globally.
- Runtime drivers are compiler-created behavior and are never persisted. Beat-graph sources are
  persisted so their runtime callbacks can be recreated by the compiler.
- Registry entries own displayed names, descriptions, folders, and selection. Authoring's legacy
  name and description fields are kept synchronized at registry persistence boundaries so there is
  one canonical value in practice. Folder deletion is rejected while patterns or child folders
  remain inside.
- Stored snapshots are accepted atomically: duplicate identities, broken or cyclic folder links,
  invalid sources, and dangling selections reject the snapshot instead of silently dropping or
  relocating records. Save cannot replace a pattern with an incompatible editor source kind.
- Persistence starts in a single versioned localStorage snapshot. JSON import/export and a bundled
  Git catalogue remain future extensions of the same JSON-compatible shape.
- Existing authoring localStorage data is migrated once into the registry without retaining a second
  active authoring library or deleting the old storage key.

## 2026-07-22: Compact Pattern Registry UI

The registry is a small application-wide utility rather than a full-screen browser on desktop.

- Desktop uses a compact, body-level teleported floating panel so it remains above navigation and
  sticky editor columns. Mobile uses the same component as a full-viewport, non-draggable panel.
- Folders expand inline in one tree. Pattern and folder management actions live behind click-operated
  row menus; the permanent management toolbar is removed.
- Editor pages default to a checked `Compatible patterns only` filter. Visualizer pages omit the
  filter because all source kinds are displayable there. Search, keyboard navigation, and
  drag-and-drop remain out of scope.
- App-level controls are compressed to a pattern-name opener, explicit Save, and Save As actions.

## 2026-07-22: Pendulum Is a Built-In Kinematic Oscillator with Lab-Owned Compositions

Pendulum motion is represented by a serializable deterministic built-in driver rather than a runtime callback or gravity simulation.

- The driver stores `amplitudeRad`, `cyclesPerUnit`, and `swingPhaseRad`, and evaluates `startPhaseAbs + amplitudeRad * (sin(swingPhaseRad + 2π * cyclesPerUnit * tLocal) - sin(swingPhaseRad))` at constant radius.
- Preparation requires amplitude in `(0, π/2]`, positive finite frequency, a finite oscillator phase and phase range, and a wall or wheel segment plane. Floor-plane pendulums are rejected.
- A head pendulum must be centred on local down. A hand pendulum may be centred elsewhere because the upper hand arc is required by the simple fixed-midpoint isolated-pendulum composition.
- The engine driver is kinematic, not a gravity, energy, drag, or forced-oscillator integrator. A complete oscillator cycle contains two apex-to-apex pendulum beats.
- The wall-plane pendulum lab owns ordinary, extended, simple isolated, same-time, quarter-time, mirrored, and extendulum presets. Same-time, quarter-time, and mirrored use extended pendulums on both poi. Extendulum locks one hand circle to one head oscillator cycle, or two apex-to-apex downswings. These are compositions of existing node drivers, not additional engine laws.
- Production authoring exposes a per-node circle/pendulum driver selector and the pendulum's amplitude, cycles-per-unit, and swing-phase controls. Pendulum authoring data is explicit and serializable; there are no segment-level composition presets. Appended and duplicated pendulum segments advance oscillator phase to preserve continuity.
- The pattern registry exposes the seven lab compositions as bundled saved authoring documents. This is an application-level conversion into ordinary authored node drivers, not an authoring-core dependency on lab theory or a new runtime motion law. Registry version 2 merges these examples once into existing version 1 libraries and then treats them as normal editable/deletable saved entries.
- Stalls, dead-point plane changes, forcing impulses, point isolations, and radius modulation remain deferred.

Validation: engine tests cover deterministic landmarks, exact segment starts, dead-point behavior, numeric domains, head centre, and plane restrictions. Lab tests prepare every preset on wall, verify the isolated preset's fixed tether midpoint, require extended timing pairs, and assert the extendulum frequency ratio.

## 2026-07-23: Pendulum Lab Starts with Normalized Circle-vs-Pendulum Calibration

The first new pendulum experiment compares one fixed-hand circle against one fixed-hand pendulum over a one-unit interval. One unit is defined as one circle or one complete pendulum cycle; at 90° amplitude both paths cover one revolution-equivalent of total angular travel. The experiment exposes circle and pendulum rates, directions, amplitude, gravity as the default working curve, deterministic sine/constant-speed comparison curves, cardinal checkpoints, and sampled angular-speed diagnostics. The gravity reference is intentionally a lab-only runtime driver; it does not change the built-in pendulum contract.

The Rastaxel follow-up treats a full motif as two units: one pendulum cycle followed by one circle. Each track is compiled as eight explicit quarter-unit segments; each segment stores its boundary pose and a lab runtime callback for only that slice. Each hand has an independent inward/outward flow control, resolved through the beat-graph handedness convention (left inward/right inward are clockwise/counterclockwise respectively). The resolved phase direction is shared by that hand's pendulum swings and circle handoff, so signed velocity direction is preserved at the join. Optional hand-driver controls are independent of poi flow: each hand has its own radius, start phase, and signed omega in authored circles-per-unit (zero is static, one is one full circle per time unit). The right-hand offset phase-shifts the selected hand driver along with that track's poi motif, while the motion remains continuous at segment boundaries. The graph reports both tracks' instantaneous speed in circle-equivalents and makes the raw pendulum-bottom-to-circle handoff visible, including its speed discontinuity. This is an experiment for calibrating timing and gravity-derived speed; it is not a new engine driver law.

## 2026-07-23: Minimum-Effort Taut Circle Is a Lab-Only Gravity Reference

The pendulum lab adds a fixed-pivot wall-plane circle experiment. It treats string tautness as a hard constraint rather than turning the production pendulum driver into a physics simulator. With angle measured from the bottom, radius `r`, gravity `g`, and speed `v`, the radial tension is `T = m(v²/r + g cos(theta))`; a valid string path requires `T >= 0`. The top of the circle is therefore the limiting point, with `v_top² >= g r`.

The ideal minimum-effort profile sets the top speed to that boundary (or to a configurable safety margin) and conserves energy around the rest of the circle: `v(theta)² = g r (3 + 2 cos(theta))` at the boundary. This is intentionally distinguished from a minimum constant-speed circle, which requires signed energy exchange throughout the rotation. The lab owns the gravity model, time-warped sampling, speed/tension diagnostics, and explanatory article; the engine's serializable pendulum driver remains a deterministic kinematic oscillator. Hand translation, absorption, stalls, string elasticity, and plane changes remain deferred.

## 2026-07-22: Beat-Graph Crosspoints Are Derived Interval Semantics

Beat-graph rows remain the authored source of truth. A plane-side crosspoint is derived by the
beat-graph compiler when adjacent resolved row sides differ; it is not an authored row, an engine
fixup, or visualizer geometry.

- Lane motion and plane-side motion are independent interval properties.
- Every A/B transition crosses at exactly 50 percent of its interval.
- A crosspoint at `x = 0` is illegal. A left/right crosspoint is legal only when the poi points
  outward on that body side.
- The compiler emits a resolved analysis plan and separate physical-legality diagnostics. It does
  not silently repair illegal graphs, and structural compilation diagnostics remain distinct.
- High, mid, and low are compiler-derived crosspoint levels. A direct high-to-low or low-to-high
  side transition crosses at mid.
- Plane A/B widths and continuous display depth remain visualizer properties. They do not enter the
  beat graph or its legality rules. Independent A/B depths are inputs to the shared time-aware
  playback display adapter, so VRM, canvas, projected poses, and trails use one transition path.
- Wrap legality is validated as single-hand behavior for left/right hands and inward/outward flow;
  two-hand combinations and cycle rotations are not separate oracle cases.
- Reel legality follows the same single-hand policy. Native, non-native, and back positions are
  checked at high and low for both flows; flow changes rotation direction while phase keeps the
  crosspoint orientation outward.

## 2026-07-25: Gravity Lab Uses a Physical Tether Ledger and Moving-Pivot Comparison

The gravity lab keeps physics experimental and separate from the production kinematic drivers.
Its ideal tether model uses physical `g`, tether length, and mass, and reports relative tether
motion separately from world motion. Tension, gravity power, hand power, drive power, mechanical
energy, boundary work, and catch dissipation are tracked as distinct channels so a simulation can
be checked with an energy-balance residual instead of relying on visual plausibility.

The first moving-pivot comparison is a deterministic circular hand path with exact position,
velocity, and acceleration. It is shown beside the fixed-hand reference and exposes radial hand
velocity, hand work, tension, relative/world speed, and energy. The analytic constant-speed circle
remains an internal target curve rather than a claimed actuator: a real hand can add or absorb
energy, while the lab should make that signed exchange visible. General hand paths, string mass,
elasticity, drag, collisions, and 3D effects remain later experiments.

This supersedes the earlier placement of the gravity-led taut-circle surface in the Pendulum lab.
The duplicate runtime-driver experiment is removed; the Pendulum lab retains authored timing and
composition experiments, while stateful gravity simulation lives only in the Gravity lab.

## 2026-07-27: Gravity Experiment 2 Uses Prescribed Paths and First-Loop Scans

The moving-pivot experiment defaults to an ellipse because it separates horizontal and vertical
hand travel while retaining circle and sinusoidal line modes as isolating cases. Every path returns
analytic position, velocity, and acceleration; no path is treated as a hidden actuator or optimized
inside the solver.

Experiment 2 is evaluated over the first complete poi revolution. The lab marks bottom, side, top,
and release/catch events, reports speed ripple, minimum tension, signed hand work, and an energy
residual, and scans hand phase at fixed path parameters. The scan is deliberately diagnostic rather
than an optimizer: it identifies promising timing relationships before adding more degrees of
freedom or a control objective.

## 2026-07-28: Mel Turning Is an Isolated Coupled Beat-Graph Extension

Mel turning remains a lab experiment layered over the existing Mel body-tracing beat graph. The
original experiment does not gain body-turn state or coupled-hand semantics while the model is
still being established.

- Turning owns a separate trace model and renderer under `src/lab/experiments/mel-turning`.
- One adapter is the only permitted dependency from turning into Mel body tracing. It reuses Mel's
  five lane definitions and phase derivation without exposing turning concepts back into Mel.
- Each hand remains a vertical beat-graph track, but a 180-degree body turn is one shared event
  spanning both tracks. The turn consumes one half-beat and never pauses or resets poi phase.
- Body-relative rendering keeps anatomical left/right lanes fixed. Observer-relative rendering is a
  pure view projection that mirrors left/right lanes and hand annotation sides after facing reaches
  180 degrees. Center, A/B, timing, phase, events, and the underlying trace remain unchanged.
- Coincident hand nodes retain the same lane coordinate. Each hand's A/B and phase annotation sits
  on its own side, ordered node → chevron → plane-side letter. Verified research tables are compiled
  into deterministic fixtures rather than parsed from CSV at runtime.
- A shared turn-edge contract requires exactly one track per hand, aligned consecutive source and
  target nodes, a facing flip, and uninterrupted half-beat phase. Its analysis derives per-hand
  hold/cross motion and midpoint poi direction. Physical status is `verified` only when supplied by
  a physically checked fixture; structurally valid unverified edges remain explicitly unresolved.
- The legality matrix is a derived positive-evidence index, not a closed-world rule table. For low
  reels, a hand is marked as prepared when its turn-source graph position differs from the same
  phase four halfbeats earlier. Missing combinations remain unverified rather than being inferred
  illegal.
- Midpoint poi direction is diagnostic data, not a crosspoint-gate oracle. Verified B→A, back, and
  non-native examples show that the horizontal poi arrow can oppose the named turn side.
- The static Mel crosspoint oracle is not reused as a body-turn verdict. Compact center nodes can
  realize a side-gate crossing while the body rotates, which the static wall-plane compiler cannot
  represent without a hidden hand-path witness.
- Turn generation, crosspoint legality solving, editing, wraps, weaves, and production body-rig
  integration remain deferred until the static representation is physically checked.

Validation requires fixture timing invariants, shared-event rendering, route integration, and source
boundary tests that prevent reverse or bypass imports.

## 2026-07-29: Low-Reel Turn Topology Separates Poi Circle, Hand Placement, and Gate

Mel turning now applies a partial low-reel topology after the shared timing contract. It remains
isolated under `src/lab/experiments/mel-turning`; the original Mel body-tracing graph and engine are
unchanged.

- `C`, `Lb`, and `Rb` place the poi on the performer-front circle. `L`, `R`, and `Cb` place it on
  the performer-back circle. This classification is distinct from the normalized `wall` versus
  `behind-body` hand placement.
- Facing 0 maps the front circle to plane A and the back circle to B. Facing 180 reverses that
  mapping. Source and target nodes are checked against their event endpoint facing.
- A crossing flips A/B and facing while preserving its compact low-reel location. Its gate is the
  poi's outward horizontal midpoint direction. Front-circle crossings use the body-turn-side gate;
  back-circle crossings use the opposite gate.
- A hold preserves A/B while its performer-relative circle changes. Known hold targets are stored
  as a hand-, source-location-, and turn-direction relation. Missing `Cb`, `Lb`, and `Rb` source
  rules remain explicitly unresolved.
- Legality is a relation rather than a deterministic target function. The same shared source can
  have both cross-and-turn and open-and-hold targets. Ergonomic preference is not encoded as
  legality.
- Structural, topology, and evidence status remain separate. Known-invalid topology is rejected;
  partial-table gaps do not erase physically verified evidence.
- Corrected but not reverified fixtures are removed from the verified selectors and retained as
  unverified candidates. The current normalized evidence has 24 verified one-hand and 26 verified
  two-hand turns.

Validation covers the complete facing/location table, front- and back-circle gate selection,
hand-specific holds, branching cross/hold targets, corrected fixtures, and adversarial topology
mutations.

## 2026-07-29: Low-Weave Turns Use Exact-Target Product-Graph Search

Low-weave turn generation is a deterministic Mel-turning lab operation, not a change to Mel body
tracing or the engine.

- A search state is the synchronized pair of left/right low-weave nodes plus body facing and
  whether the shared 180-degree turn has occurred.
- Source and target are exact Mel reel configurations, including direction and internal offset.
  The search may start on any source-cycle phase and stops on first entry into the fixed target
  cycle.
- Each path contains exactly one shared turn edge. Poi directions must reverse in the
  performer-relative target configuration so observer-fixed rotation remains unchanged after the
  body turns.
- Normal edges come from Mel's native/non-native low-reel cycles. Turn targets come from the partial
  hand topology. The product search returns every equal-shortest path rather than choosing an
  ergonomic winner.
- Adjacent legal turn-edge phases are retained. A discrete halfbeat annotation does not imply an
  instantaneous torso rotation; continuous performance may centre the turn across that edge and
  overlap the neighbouring phase's turn window.
- Joint arm openness, collisions, and balance remain physical verification data. A
  pair of individually legal hand edges is not treated as proof of two-arm performability.

The reusable search stays under `src/lab/experiments/mel-turning`; Mel body tracing remains
unchanged and is accessed only through the existing turning adapter.

## 2026-07-29: Model Explorer Uses Exact Low-Reel Bridges and Explicit Root Facing

This supersedes the equal-shortest product-graph search above. The first interactive turning
surface needs inspectable visual output for an exact source and target, not synthesized multi-edge
paths whose intermediate reel changes have not been physically established.

- The model explorer is separate from the finished Mel Body Tracing Explorer and replaces the old
  `/lab/mel-turning` surface. Its endpoint controls use the same derived Mel reel model: left and
  right low native, low non-native, or low back position; four direction combinations; and exact
  right-hand offsets 0 through 3. This covers all 144 low-reel endpoint configurations, including
  weave and mill families, without copying Mel cycle semantics into turning.
- Search enumerates exact source-row to target-row alignments for one uninterrupted halfbeat and one
  shared 180-degree body turn. It does not splice ordinary reel edges before or after the turn and
  does not claim a globally shortest movement path.
- Timing and observer-fixed poi rotation are hard compatibility conditions. Target
  performer-relative directions must reverse across 180 degrees. Known topology classifies a
  compatible alignment as valid or invalid; missing topology stays unresolved rather than becoming
  silently legal or illegal. Rejected alignments remain available as diagnostics.
- Endpoint reels are closed Mel cycles, but the displayed turn is a finite contextual trace. At its
  boundary transport resets and stops by default. Optional repeat simply replays that finite trace;
  it does not assert that one 180-degree turn is itself a closed movement cycle. A future second
  turn may close a repeatable 360-degree sequence.
- Playback uses the existing engine evaluator and visualizer. A lab adapter supplies continuous
  root facing from 0 to plus or minus 180 degrees while hand and poi targets remain in observer
  space. The body rig turns shoulders, pelvis, hips, knees, feet, and support targets as one root
  pose. The finite adapter also supplies each rig's initial A/B side so display depth does not infer
  a false transition from the target-context tail back to the source-context head. Anatomical left
  is cyan, anatomical right is red, and the facing cue makes the observer-side shoulder exchange
  explicit at 180 degrees.
- The research article under the explorer documents the current split between observer and
  performer frames, compact low-reel locations, A/B hold and cross behavior, direction continuity,
  offsets, known rules, and unresolved physical questions. It is explanatory lab material, not an
  engine contract or a closed-world claim.
- Multi-edge routing, continuous turn-window timing, collision and joint-limit checks, ergonomic
  ranking, more physical verification, wraps, cosmos, and arbitrary Mel beat graphs remain later
  work.

Validation covers every low-reel adapter configuration, exact direct-search classifications,
finite-trace compilation, reset-versus-repeat transport, root-pose geometry, fixed world-space hand
targets, observer-side shoulder exchange, URL state, graph projection, source dependency boundaries,
Vue type checking, live canvas inspection, and the normal repository quality gates.

## 2026-07-29: Timing Orbit Quantization Is a Lab-Owned Analysis Lens

Timing Orbit compares two normally authored tracks without adding quantization or hybrid theory to
the engine or authoring document.

- The selected source must be an authoring document with `left` and `right` tracks. Each track's
  total authored duration is its independent cycle period, and engine-style per-track looping is
  retained.
- Each track owns an integer uniform-time landmark count. Landmark widths may differ; the lab
  overlays the resulting event trains on one real-time axis instead of forcing both tracks onto one
  source grid.
- When a small rational relationship exists, the observation horizon is the least joint track
  period. Search is bounded by repeat count and duration; an explicit bounded window is used rather
  than manufacturing a very large or numerically unreliable common period.
- Right-track offset is canonical time displacement modulo the right period. It shifts the whole
  right motion and its landmark train. The UI supports continuous displacement plus snapping to
  left, right, or derived shared intervals.
- The shared interval is derived only when the joint period produces a bounded integer grid. It is
  a convenience for stepping offsets, not a prerequisite for evaluating or displaying the two
  independent event trains.
- The saved source is never mutated. A lab-only observation sequence samples the prepared authored
  tracks through explicit runtime callbacks, splits at original source boundaries, preserves plane
  metadata, and extends transport to the chosen observation horizon.
- Semantic landmarks such as petal tips, crossings, cardinals, and pendulum downbeats; arbitrary
  landmark mappings; quantized playback; and saved lab configurations remain deferred.

Validation covers unequal 3- and 5-unit cycles, 3- and 10-part landmark trains, the 15-unit joint
period, continuous and snapped offsets, source immutability, bounded-period fallback, route
integration, Vue type checking, and the normal repository quality gates.

## 2026-07-29: Animation-Driven Pages Isolate Native Editable Controls

Playback clocks update reactive time at animation frequency. A page that reads that clock can render
roughly once per frame, and Vue deliberately patches dynamic native `value` properties even when the
rendered value appears unchanged. That can overwrite an in-progress number edit and, in Firefox,
cancel a native select's transient popup selection before its change event commits.

- Native selects are owned by a frame-stable child component with option data passed as stable
  arrays. Parent playback renders do not update the child unless its value, options, disabled state,
  or other actual attributes change.
- Editable number fields that coexist directly with a playback clock use a local draft component.
  Finite values publish on `input`; incomplete text remains local until it becomes valid or the
  field loses focus.
- Pausing playback on focus is rejected because it changes transport semantics and still leaves
  browser behavior dependent on event ordering.
- The application routes all native selects through the shared boundary, including currently
  isolated authoring and display controls, so moving them under a frame-driven parent cannot
  reintroduce the bug.

Validation requires a source-level ownership invariant for native selects, Vue type checking, live
editing while playback runs, and the normal lint, test, and build gates.

## 2026-07-30: Low-Reel Route Search Is a Review-First Research Model

The direct turning explorer gains physically resolved context without making the new multi-edge
grammar an established movement law.

- Endpoint compatibility is a shared turning-lab invariant. Source and target timing must match.
  Same clockwise targets same counterclockwise and vice versa; opposite inwards targets opposite
  outwards and vice versa. Observer-fixed poi rotation therefore continues and the two poi remain
  either same-direction or opposite-direction. The model does not synthesize stalls or reversals.
- For a chosen target hand-position pair, exactly two Mel offsets preserve source timing. Offset
  parity matches for mill→mill or weave→weave and flips for mill↔weave. The explorer derives and
  locks target direction, enables only those two offsets, normalizes URL state, and retains
  defensive compatibility diagnostics at model entry points.
- Turning's existing adapter asks Mel's cyclic compiler for each reel row's resolved hand point.
  Playback uses those points instead of treating compact `C` as a literal torso-centre coordinate.
  The original Mel Body Tracing Explorer remains unchanged.
- A selected direct bridge is displayed with one closed four-halfbeat source cycle before it and
  one closed four-halfbeat target cycle after it. Reset and repeat remain finite transport behavior;
  they do not assert that one 180-degree turn closes a physical movement cycle.

A separate deterministic low-reel solver is introduced for candidate generation:

- Its route grammar is `preparation* → one halfbeat body turn → recovery*`.
- State identity includes facing, timing, both hands' compact notation, hand placement,
  Mel-compiler-resolved boundary point, and observer-fixed poi direction. Exact Mel
  configuration/step occurrences remain as provenance. Compact-node equality alone cannot join
  paths.
- Exact synchronized Mel reel intervals are model-valid continuation edges. The only generated
  normal edge is a same-anchor circle extension: at least one hand stays on its resolved anchor,
  side, lane, placement, and direction while phase advances one halfbeat. A second hand may use
  another extension or an exact Mel continuation.
- Every generated circle extension is an unresolved research hypothesis unless an exact physically
  reviewed complete route supplies stronger evidence. Known-invalid turn topology is excluded;
  missing hold knowledge remains optionally searchable as unresolved.
- Search starts on any row of the exact source cycle, stops on first entry into the exact target
  cycle, and uses deterministic breadth-first distance. It counts all shortest paths and
  materializes a capped, stable prefix; research calls may also request simple alternatives up to
  two halfbeats longer.
- Structural/model status, exact-route evidence, and physical possibility are separate. A shortest
  model route is not automatically a legal or preferred two-arm movement.

The direct-turn search remains the interactive explorer's route source while the wider solver
generates deterministic JSON workbench batches. Physical review must record corrections explicitly,
then pass through normalization before changing runtime evidence or expanding the explorer. This
supersedes only the earlier deferral of all multi-edge modelling; it does not supersede the
isolation, coordinate-frame, finite-transport, or evidence boundaries of the 2026-07-29 Model
Explorer decision.

The solver currently stores Mel-resolved interval endpoints and provenance, not complete continuous
compiler drivers. Collision, joint limits, balance, direction changes, a second closing
turn, wraps, cosmos, and arbitrary Mel graphs remain outside this decision.

Validation requires exhaustive endpoint-compatibility coverage, deterministic route identity and
ordering, exactly one turn per route, known direct and prepared verified controls, latent centre
anchors that remain distinct, full source/bridge/target playback, unchanged original Mel behavior,
and the normal repository quality gates.

## 2026-07-30: Turning Candidate Review Uses a JSON Workbench

Generated route review moves from editable CSV columns to a separate lab workbench and a versioned,
self-contained JSON artifact.

- The generated candidate batch is immutable input. It includes complete structured nodes, edges,
  source/target metadata, evidence status, and provenance, so the review page never reruns the
  solver.
- The page presents one candidate at a time with the existing turning graph and a detailed step
  table. It deliberately has no movement visualizer or keyboard shortcut layer.
- Review outcome is `possible`, `not-possible`, or `inconclusive`. Pending is represented by no
  review. Skill, familiarity, difficulty, comfort, confidence, and detailed body semantics are not
  structured fields.
- Each review has one verbatim freeform notes field. Later normalization may interpret those notes,
  but the workbench does not force them into a premature body model.
- A notation-level edit is stored beside the generated original. It may change compact location,
  A/B side, phase, continuation kind, row count, and the single selected turn boundary. The
  generated candidate remains available for comparison.
- Browser-local drafts are keyed by batch ID and generated-content hash and survive refresh.
  Import conflicts require an explicit resume-or-replace choice; there is no implicit merge.
- Export produces reviewed JSON. Neither local drafts nor exports alter repository evidence,
  solver behavior, or explorer choices until a separate normalization step is performed.
- `cases.csv` and `steps.csv` remain deterministic diagnostic projections, not review storage.

Validation requires strict artifact parsing, deterministic serialization, persistence round trips,
edit invariants, immutable-original comparison, route registration, live refresh testing, and the
normal repository quality gates.

## 2026-07-30: First Turning Review Batch Fixes One Opposite Left-Weave Matrix

The broad diversity-sampled solver pack is not used as the first physical-review queue. Mixing
timings, hand positions, reel families, route lengths, and unresolved edge kinds makes a small
number of reviews difficult to interpret.

- Review batches contain at most 16 routes and answer one narrow question.
- The first batch fixes the ordered hands at `low-native / low-non-native`, representing a left low
  weave, and fixes the direction transition at opposite inwards to opposite outwards.
- It includes both SO and TO timing and both left and right body turns. Direction and timing remain
  compatibility constraints; the generator does not reverse poi or change timing to create a
  route.
- Only shortest one-halfbeat bridges are included. No preparation or recovery hypothesis is mixed
  into this batch.
- All same-offset direct phase variants come first: four per turn direction for SO offset 0→0 and
  two per turn direction for TO offset 1→1, for twelve routes.
- The remaining four slots contain one deterministic representative per alternate-offset query:
  SO 0→2 and TO 1→3, each turning left and right.
- One additional phase route exists for each alternate-offset query. Those four partners are
  deferred solely because of the batch cap; the decision does not treat departure or arrival
  phases as equivalent.
- The old `solver-review-001` files remain checked in as a superseded generator-history artifact.

Validation requires exact matrix counts and ordering, deterministic serialization, one body-turn
edge per route, valid shortest one-halfbeat bridges, complete source and target playback cycles,
and the normal repository quality gates.

## 2026-07-30: Model Explorer Plays Shortest Solver Routes

The Model Explorer replaces its direct-edge candidate selector with the deterministic low-reel
route solver.

- Endpoint controls and compatibility constraints remain unchanged.
- The explorer requests `maxExtraHalfbeats = 0`, includes unresolved model edges, and materializes
  at most 40 routes. It displays only shortest routes, ordering model-valid routes before unresolved
  routes while retaining deterministic order within each status.
- Direct turns require no special mode: they appear as one-halfbeat shortest routes. If no direct
  route exists, the same selector presents the shortest preparation and/or recovery routes.
- Unresolved routes are playable research hypotheses, not disabled errors. Their route and
  interval badges remain explicit, and physical evidence status stays separate.
- A lab-owned projection converts one selected route into exactly one full source cycle, the
  complete bridge, and one full target cycle. The existing playback compiler and visualizer consume
  that finite trace unchanged.
- Body-relative graph, observer-relative graph, and read-only steps table are three views of the
  same projection. Table selection scrubs the existing transport rather than owning a second
  playback cursor.
- The direct-edge search remains available for focused topology diagnostics but no longer supplies
  interactive explorer choices.

Validation requires direct and multi-edge projection fixtures, one body-turn event at the projected
route boundary, Mel-resolved hand points on every playback node, table/playback synchronization,
unchanged endpoint compatibility, live visual inspection, and the normal repository quality gates.

## 2026-10-13: Folded Elbow Forward Correction Fades Continuously

The body-tracing explorer's high-native / low-native vertical wrap exposed a discontinuity in the
world arm solver. The forward-facing correction switched off when the projected forward pole's
usability crossed 0.2. At 120 samples per second, the elbow jumped 0.40 world units while its hand
moved 0.007 world units; smaller time steps did not reduce that jump.

- Fade the correction over the existing forward-reference usability blend range (0.2–0.85), using
  the same smoothstep weight as the forward/outward pole blend.
- Retain the analytic arm solve, exact reachable hand placement, arm lengths, and deterministic
  fixed-pose evaluation. The change belongs to the body-rig layer and applies to its shared consumers.
- Playback filtering would introduce history dependence; changing the compiled hand path would
  change the wrap. Neither is needed to repair this orientation threshold.
- No public API or authored-data migration is required. Fixed elbow poses within the correction's
  transition range intentionally change.

Validation covers both arms on either side of the threshold, front and back depth, above and below
shoulder height, repeatable fixed solves, and exact segment lengths. Explorer regression samples
native and non-native vertical wraps plus high-native / low-non-native diagonal wraps through two
cycles at 120 and 240 samples per second. Maximum elbow steps must remain bounded and decrease with
finer sampling; reachable targets and cycle closure must remain exact. Normal repository quality
gates also apply.

## 2026-10-14: Compact Arms Prefer a Body-Relative Rest Direction

Removing the vertical-wrap elbow discontinuity did not remove its excessive swivel. With the first
fix, the native wrap still reached about 17.9 world units/s in elbow speed and 1,734 world units/s²
in sampled acceleration at 240 Hz. Continuity alone was an insufficient display-quality criterion.

- Compact reaches use `outward - worldUp + torsoForward` as a preferred elbow rest direction,
  projected onto the exact two-bone elbow circle's plane. This is a display heuristic, not a claim
  that the rig enforces anatomical joint limits.
- The rest preference is full below 45% of total arm reach and fades with smoothstep to zero at 80%.
  Keep the projected reference's magnitude when blending; normalizing a nearly degenerate reference
  before blending would amplify its influence. Retain the existing extended-arm policy and fallback.
- Prefer this stateless pose policy over trajectory planning or full anatomical constraints for this
  iteration. It has no new runtime state, preserves scrubbing and fixed-pose determinism, and leaves
  compiled hand paths unchanged. A static reference cannot guarantee natural motion for all targets;
  sequence-level elbow planning remains a separate option if specific paths still require it.
- Compact horizontal poses intentionally permit a downward elbow pole instead of requiring nearly
  pure forward depth. Existing extension, overhead, mirroring, and length invariants remain covered.
- There is no public API or authored-data migration. Shared body-rig consumers inherit the revised
  compact poses. Built-in engine motion is unchanged.

Validation adds compact rest-position assertions, deterministic exact solves, and sampled speed and
acceleration regressions for both arms over native/non-native vertical and diagonal wrap cycles.
At the default explorer tempo, tested paths must stay below 10 world units/s and 400 world units/s²
at 120 and 240 Hz, retaining exact lengths, reachable hand targets, cycle closure, and sample-step
convergence. These thresholds are regression limits, not physiological limits. Shoulder-policy
transitions can still produce acceleration corners at finer sampling; this change does not impose
a globally smooth shoulder model. The native wrap now measures about 8.7 world units/s and 349 world
units/s² at 240 Hz. Full repository gates and browser pose inspection are required.

## 2026-12-22: Poi Performer Stages Hands Around The Body

The performer lab first drove an avatar straight from compiled hand targets. Both hands share flat
lanes that cross the torso, so the open cosmo needed a 68 degree body turn, and the closed cosmo put
both arms through the body.

- Options were a larger torso turn, changing the compiled hand path, or a separate display layer.
  More turn cannot help when the two arms ask for opposite turns. Changing the compiler would put
  body-aware theory into shared pattern output.
- Add a lab-only staging layer between compiled targets and the avatar. It routes each hand around
  the body, limits the turn to about 35 degrees, and stacks forearms that wrap on the same side.
- Timing, phase angle, hand order and tether length are preserved. Drawn hand positions and the
  in-plane tether radius are not, so this view is not a readout of engine coordinates.
- Replace Aurora in this lab with a neutral mannequin converted from Microsoft Rocketbox (MIT). The
  VRM rig lab keeps Aurora.
- Engine, compiler and shared body-rig behaviour are unchanged, and there is no data migration.

Validation covers tether length and phase, exact grips, loop closure, seek determinism, and arm
clearance from the torso, head and other arm. A wider test covers all six cosmo position pairs, five
timings and two direction modes. The five low timings were compared by eye with Mel's recordings.

## 2026-12-22: The First Hand To Arrive Goes Underneath

The performer always stacked the left arm on top. That is only right when the right hand leads. Mel's
cosmo timings 1-3 and 5-7 are the same moves with the other hand leading, so half the lab's
half-closed and linked cosmos were the wrong way round.

- Options were to read arrival order from the compiled loop, to author an order per pattern, or to
  remember the order during playback. An authored order would also be needed on every saved graph.
  Playback memory would make a pose depend on how the viewer reached it.
- Find each stretch where both arms wrap the same side of the body once, when a graph is compiled.
  The hand that was already there goes underneath until the arms part. Hands that arrive together put
  the right arm underneath, as Mel does in his closed cosmo.
- Underneath means against the body. In front the first arm is also the lower one. Behind the back it
  is the higher one: in Mel's half-closed and linked recordings his first hand sits about 8 cm above
  the second. The lab exaggerates this to about 20 cm to keep the arms apart.
- The menu lists left-leading and right-leading versions of each asymmetric timing. The old
  `low-half-open`, `low-linked` and `low-half-closed` ids are gone. They were never stored.
- Move the lab's poi planes from 18 cm to 22 cm from the body's centre, so the balls clear the torso.

Validation reads the expected leader from the graph rows, separately from the sampled motion, for 288
cosmo and wrap graphs. Other tests require mirrored timings to be exact mirror images, the order to
change only while the arms are apart, both arms to stay about 4.5 cm apart along their centre lines,
the later forearm to cross outside the first arm, and the poi balls to stay out of the torso. Hands
behind the head keep their earlier spacing, and close high timings still clip.

## 2026-12-22: Smooth Arms Matter More Than Separated Arms

Keeping two crossed forearms apart made the hands jump up to 20 cm in about a tenth of a second as the
arms met. Peak hand jerk was up to 50 times that of the authored path, and it looked wrong. The menu also
named the wrong leading hand for linked and half-open.

- Options were to slow the existing separation ramps, to add a collision solver, or to accept contact and
  smooth the pose. Slower ramps still fight the pattern. A solver needs playback state, and real planes
  drift at these crossings anyway.
- Keep only small height differences: the first hand tucks under the other elbow in front, and sits
  slightly higher behind the back. Each arm settles into its place over the whole wrap.
- Plan the loop when a pattern is chosen and blur it with a centred 0.09 second Gaussian. This adds no lag
  or playback state. Poi phase and tether length are still exact, and the cord eases into its lean limit.
- Drop the requirement that crossed arms stay apart. Arms must still clear the torso and head.
- The leader is the hand that starts the movement. In linked and half-open that hand wraps one side and
  the other answers on the opposite side in the same body turn. Reaching the same place first still
  decides which arm is underneath. This swaps the `linked` and `half-open` ids: left leads offsets 6 and
  5, right leads 2 and 3. Mel's linked and half-open recordings lead with the left hand.

This replaces the arm separation, the 20 cm rise and the leader names in the entry above. Validation
bounds hand, elbow and poi jerk for every menu pattern, and derives the leader from the body turns.

## 2026-12-22: Try Body Opening By Hand Before Building It Into Playback

Saved authored patterns and stall graphs use hand circles that the performer cannot reach facing
forward. How the body should open for them was a guess.

- Options were to build body turning straight into pattern playback, to copy one reference flower, or to
  first build a hand-posing view. Building first would tune several patterns against an untested body
  model. One reference would not show the poses that fail, such as both hands straight back.
- Add the separate Poi Reach lab. It has wall, horizontal and wheel circles, draggable hands, and a chest that opens to wherever both arms are easiest.
- Planes are named from the performer facing forward, never from the camera. Each hand moves on one plane, and
  has its own wheel plane at its shoulder. Plane side belongs to the poi: A or B is the side of the arm it
  passes. Moving the hand to that side instead was tried first and was wrong.
- A folding poi leans round a slanting arm. Keeping it strictly flat cut through the arm whenever the chest
  opened.
- An arm crossing over on the wall passes in front of the chest. The chest may not turn to send it round the
  back, even when that is easier for the shoulder.
- A relaxed hand comes in where the arm runs out, instead of the pose being refused.
- Joint limits are estimates with a mobility control. They stay in the lab until tried by hand.
- Hold arms relaxed by default, with elbows and shoulders down, and offer straight arms with a little slack.
  Straight arms set their own circle size, because one fixed circle cannot keep both arms straight while the
  chest opens.
- The poi leans to pass inside an arm. Scooping the arms to make room, as a spinner does, is left for later.
- The avatar scene moves to a module both labs share. Mel playback, the engine and saved data are
  unchanged.

Validation covers poi sides, arm clearance, left and right symmetry, chest direction, and both hands back being refused
at normal mobility.

## 2026-12-22: Plan authored and stall playback around shared plane intersections

Mel's wraps need smoothed lanes and arrival order. That smoothing shrinks fast circles and rounds
stalls. Solving each pose independently as in Reach can switch between equally good chest angles
or flip a folded elbow. Use separate loop planning for authored and stall sources, with the same
VRM, limb solve and player as Mel.

- A hand changing planes could jump between centres, blend its path around the join, or share a
  centre across the planes it visits. Use the intersection so shared cardinals meet exactly. This
  trades some room for a large circle for an unmodified path at the join.
- Keep a forward-facing frame independent of chest rotation. Use the engine phase directly. Ease
  only the poi's side offset through a change. Default to outside on wheel, front on wall and above
  on horizontal. Hiding a prop leaves the new choreography intact.
- Plan chest angles and elbow directions around the seam using Reach's comfort and relaxed hold.
  Prefer one scale for the entire pattern over flattening individual arcs. Feet stay planted.
  Future steps or changes of facing belong outside this local pose solve.
- Preserve Mel's wrap choreography and hand controls. No engine, saved format or registry migration.

Validation covers the eleven pre-change Mel traces, actual VRM motion on the seeded authored
library and two stall examples, shared cardinals in itai 3d, exact reversals, A/B, tether length,
radius profiles, track periods and repeated seeks.

## 2026-12-22 — Give three-plane transfers room to open

This replaces the fixed-intersection choice above. Carrying wall depth all the way to the
front stalled both grips together on itai 3d, reduced its scale to 63% and shortened back
reaches on Three-plane stalls. Increasing the scale alone would lock out the arms. Moving
individual frames away from collisions would introduce changes of speed near stalls.

Keep each plane's normal coordinate fixed for the passage and move the centre within it.
Carry entry height through horizontal runs, release wall depth towards front and back, and
use the shoulder travel of opposing reaches. Accept changed intermediate grip geometry
in mixed patterns to keep continuous transfers, full crossings and the source timing. Keep
single-plane centres fixed and separate paired wall centres slightly. Open the chest with
the back reach even when a square chest would be feasible. Guide the elbows forward over
the ribs within the existing cyclic solve.

Check itai 3d and five compiled stall examples against the skinned avatar at 120 Hz.
Measure grip and forearm separation, elbow travel, reach and backward extension. Check
both directions of opening and all three plane joins. The saved sources, engine, camera
frame and Mel choreography are unchanged.

## 2026-12-22: Play Saved Patterns At Mel's Pace With The Reach Lab's Arms

This replaces the two entries above. That version played saved patterns one unit a second, so poi turned
three to five times a second and hands moved four to five times faster than Mel's. It kept stalls exact, which
gave the hands up to 80 times Mel's acceleration. It solved elbows with its own rules instead of the
relaxed hold, and shrank whole patterns to make them fit. The arms ended up in strange places.

- Options were to tune that solver, to pose each frame with the reach lab, or to plan the loop on top of
  the reach lab's rules. Tuning kept two sets of arm rules. Posing single frames lets the chest change its mind.
  Planning keeps one set of rules and stays smooth, but the hands leave the compiled path in places.
- Plan the loop. Keep the reach lab's circles, real tether, comfort scores and relaxed hold.
- Set the pace from the pattern: at most one poi turn a second and about one metre a second for the hands.
  A fixed slowdown would leave some patterns crawling, and showing units left the player guessing.
- Soften stalls slightly. An exact stop reads as a jolt on a body.
- Bring a hand in where the arm runs out, instead of shrinking the pattern. A crossed arm goes in front of the
  ribs. One that would carry on behind the back folds in and sweeps across the front.
- Hold small wheel circles in front of the shoulder. Play smaller when both hands go back together.
- Offer Wall and Wheel for patterns that stay on one plane, as a view that does not change the saved
  pattern. Changing the seeded patterns would rewrite what people saved. Horizontal was tried and dropped: arms
  went through the body and the chest swung at over 300 degrees a second.
- Add Bennis as a preset. Its crossed hands went through the head and shoulder, so they now go over both.
  Mel's eleven existing presets still match their frozen poses exactly.

No engine, saved format or registry change. Validation bounds hand speed and acceleration, chest speed, elbow
steps and body clearance on the real avatar, for every stall example and authored pattern, and for the
wall patterns moved to the wheel. Crossed forearms may still overlap.
