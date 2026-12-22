# Poi Mirror investigation and practice-tool proposal

Investigated: 2026-10-22. **Research and proposal; no application design is adopted by this document.**

## Findings

Poi Mirror demonstrates that a useful practice mirror can run locally in a browser using conventional image processing. Its deployed implementation uses JavaScript, WebGL2 and Web Audio, rather than a pose-estimation model. Its learning features combine geometric targets, inferred motion events, musical feedback and practice structure.

The strongest opportunity for poi-viz is connecting observed practice to its existing authored patterns and deterministic reference motion. A reliable mirror is the first deliverable; trustworthy assessment is a separate, harder deliverable.

Three distinctions matter:

1. The linked **Poi Trails** repository is not the source repository for the current Playpoi application.
2. Some features present in Playpoi's delivered HTML/JavaScript are deliberately hidden or unpopulated in the public build.
3. A pleasing trail, a tracked head and a valid assessment of technique require different evidence.

## Sources and investigation scope

### Playpoi

- [Live Poi Mirror](https://playpoi.com/poi-mirror/), displaying `v3 · build 2026-10-19.8`.
- Retrieved the complete delivered HTML and inspected its approximately 155 kB main inline JavaScript block, including rendering, detection, calibration, scoring, audio, recording, public/lab switches, lessons and account integration.
- [Service worker](https://playpoi.com/poi-mirror/sw), retrieved separately.
- Main-script SHA-256: `877423959b4626f56ae03e0ed0956277d421ec7f4ddad52bb8a64dc10a59a97c`.
- The source map below uses function names, because Playpoi's deployed script has no immutable repository link. These findings describe the retrieved build, which can change.

### Linked repository

- [cconstantine/poi_trails](https://github.com/cconstantine/poi_trails).
- Inspected the repository tree, README, Cargo manifest and all Rust modules, plus the HTML shell and service worker.
- Inspected revision: [`5a5fc292e64eec5254ffbaec295ea103e29a2bbc`](https://github.com/cconstantine/poi_trails/tree/5a5fc292e64eec5254ffbaec295ea103e29a2bbc).
- Primary implementation references: [trails.rs](https://github.com/cconstantine/poi_trails/blob/5a5fc292e64eec5254ffbaec295ea103e29a2bbc/src/trails.rs), [gpu.rs](https://github.com/cconstantine/poi_trails/blob/5a5fc292e64eec5254ffbaec295ea103e29a2bbc/src/gpu.rs), [app.rs](https://github.com/cconstantine/poi_trails/blob/5a5fc292e64eec5254ffbaec295ea103e29a2bbc/src/app.rs), [camera.rs](https://github.com/cconstantine/poi_trails/blob/5a5fc292e64eec5254ffbaec295ea103e29a2bbc/src/camera.rs), [delay.rs](https://github.com/cconstantine/poi_trails/blob/5a5fc292e64eec5254ffbaec295ea103e29a2bbc/src/delay.rs), [record.rs](https://github.com/cconstantine/poi_trails/blob/5a5fc292e64eec5254ffbaec295ea103e29a2bbc/src/record.rs).

### Search for the Playpoi repository

Searches covered web results, GitHub repository names/descriptions, the deployed page's links and code searches for distinctive identifiers and its URL. No current public source repository was found. This does not establish that none exists: it may be private, unindexed or differently named.

[deezone/playpoi](https://github.com/deezone/playpoi) is a real public Playpoi repository. It describes a community website; its tree contains Drupal modules and themes, and its custom module declares Drupal 8. Repository metadata reports the last push in July 2015. It contains no Poi Mirror implementation in the inspected tree. It is not a useful starting point for this feature.

Playpoi's current page contains WordPress REST endpoint configuration and a comment referencing `build_snippet.py`, consistent with a separately built application embedded in WordPress. This is an inference from delivered source, not access to its server-side project. A comment mentioning `x-outputs/poi-trails/` is a local project-path clue, not a public repository URL or proof of lineage from the linked Rust project.

### Verification limits

This was source inspection, local repository comparison and small numerical probes of the inspected formulas. No camera, microphone, account creation, recording or live spinning session was used. No performance or real-world tracking accuracy was measured. Comments describing experiments by Playpoi's author are not independent validation.

## What is actually available in Playpoi

| Capability         | What the retrieved build implements                                                                                     | Qualification                                                                               |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Camera mirror      | Camera selection, mirroring, zoom/pan, exposure compensation when supported, full screen and side-on duplicate views    | Requests 1080p and 60 fps; optional 4K. Actual camera settings may differ.                  |
| Trails             | Color-preserving decay, threshold controls, static-light suppression, broad-patch rejection, optional bridging and glow | These are image effects; bridging adds inferred straight segments.                          |
| Targets            | Rings, direction layouts, triangles, two flower overlays, rotation and length ratio                                     | Analytic two-circle flowers, not a general sequence model.                                  |
| Fit to extensions  | Fits a center and radius; estimates arm/poi ratio from LED handle or a second flower exercise                           | Assumptions and failure modes are described below.                                          |
| Replay delay       | GPU ring of recent processed images, stored at reduced resolution                                                       | Feedback detection remains live.                                                            |
| Metronome          | Tempo, meter, accents and direction flashes                                                                             | Visual timing offset accommodates audio-device latency.                                     |
| Strings            | Detects inswings/extensions, maps directions to notes; one- or two-poi mode                                             | Heuristic tracking, using one shared center.                                                |
| Music listening    | Local microphone spectrum/chroma analysis to choose a compatible scale                                                  | Pauses estimation while app strings sound to avoid listening to itself.                     |
| Plane check        | Estimates an oval from head positions and reports flatness                                                              | Restricted diagnostic for plain circles; covariance has speed bias.                         |
| Practice structure | Timed flower progression, random order, hand prompts, mirror attention cycles and chimes                                | Useful independently of automatic scoring.                                                  |
| Recording          | Composites video/trails and overlays, mixes app audio and optional microphone, downloads MP4/WebM                       | Records the displayed composite rather than a structured motion session.                    |
| Accuracy           | Extension/inswing angle scoring and calibration code are delivered                                                      | **Public mode hides and disables the accuracy panel.**                                      |
| Lessons            | Lesson playback, drill-setting and access-tier scaffolding                                                              | **The retrieved `LESSONS` array is empty; public lessons are hidden.**                      |
| Accounts           | Settings synchronization and membership/feedback integrations                                                           | A backend exists for these features; camera processing remains local in the inspected code. |
| Offline launch     | Network-first service-worker cache for the page and application assets                                                  | Does not establish offline operation of account or hosted lesson services.                  |

The public page has `data-public`; the script derives `LAB` from its absence. In public mode it unchecks accuracy feedback, hides that section and disables its keyboard shortcut. It also hides advanced audio-input choices. Raw HTML text extraction therefore overstates the public feature set. The separate calibration gate is disabled by `CAL_OFF=true` even in the delivered scoring implementation.

## How the implementations work

### Poi Trails: a compact GPU mirror

The linked project uses Rust, egui/eframe, WebAssembly and WebGL2. Browser frames upload directly from an HTML video element into a GPU texture. The web path does not read full camera frames back into CPU memory. A CPU reference implementation supports synthetic native previews and unit tests.

Its effect is a peak-hold filter with slow release. Per pixel, the displayed RGB value becomes the maximum of the current target and the previous displayed value multiplied by a time-based decay. The target blends between dimmed camera color and boosted light color according to brightness and difference from a slowly learned background. Two sets of GPU state textures alternate between reads and writes.

Important details:

- Brightness uses Rec.709 weights. At its default threshold of 0.6, a pure saturated red pixel measures 0.2126 and a pure blue pixel 0.0722; neither qualifies. A pure green pixel measures 0.7152. Real LEDs may clip toward white, but the threshold is color-biased.
- Fade duration is a half-life in seconds. This is more stable than a fixed multiplier per frame.
- The adaptive background absorbs static clutter, but can also absorb a light that stops moving.
- The browser delay buffer holds full-resolution RGBA8 textures at up to 30 stored frames/second. Allocation failure can cap the achieved delay. The UI estimates buffer memory.
- Delay selects the source before trail processing, so the effect follows delayed input.
- Recording captures the canvas through MediaRecorder, selects a supported MP4/WebM format, hides controls and has a 60-second limit.
- Native tests exercise trail decay, gating, reset and delay behavior. They do not establish GPU/CPU parity or browser performance by themselves.

This is a reference for a small mirror implementation. It has no semantic hand/head model, flower coach or body pose estimation. The inspected tree has no license file and the GitHub license field is null; no explicit reuse grant was found. Plan an independent implementation unless reuse permission is established.

### Playpoi: JavaScript processing plus practice features

Its main path is plain JavaScript, WebGL2 shaders and a Canvas 2D overlay. There is no pose-model dependency or ML inference in the inspected application script.

The frame loop prefers `requestVideoFrameCallback`, falling back to `requestAnimationFrame`. Each frame uploads to a texture, optionally runs live detection, processes trails, renders the camera composite, selects a delayed display image if requested, then renders feedback/recording views.

**Light extraction and trails.** The shader thresholds the maximum RGB channel, which avoids the saturated-red/blue problem. Trail duration is defined as time to decay to 10%, unlike Poi Trails' half-life. Half-float textures are preferred; an 8-bit fallback subtracts a small amount to ensure trails reach black. Glow affects display rather than repeatedly blurring stored history.

For static clutter, a 160-pixel-wide scan maintains time-smoothed occupancy of bright pixels. Frequently bright locations are excluded. Broad bright regions are rejected using chamfer distance transforms, with thickness scaled to overlay size. An optional automatic threshold uses a high brightness percentile. These masks feed trails and bridging, but **the accuracy detector's shader does not sample that suppression mask**. Good-looking trails therefore do not guarantee reliable scoring input.

**Bridging.** A separate image, around 320 pixels on its long side, finds connected bright components. Greedy nearest-pair matching between consecutive frames draws up to 16 connecting segments, within a distance limit. This can fill sampling gaps, but can also connect the wrong lights at crossings. It does not reconstruct an occluded trajectory.

**Detection for feedback.** `detect()` reads a 240-pixel-wide brightness image and returns the brightness-weighted center of all qualifying pixels near the overlay. With two lights, this can be a point between them. `lightsNear()` separately extracts connected components for two-poi audio, fitting and plane checks. Those paths should not be mistaken for general multi-object identity tracking.

**Flower geometry.** `shapeGeo()` sums an arm circle and a poi circle. For petal count N, its poi/hand angular ratio is `1-N` for antispin and `N+1` for inspin. Rotation aligns selected extrema with directions. This fits the same broad two-node idea as this engine, but a general learning tool should obtain reference motion from our existing sequence evaluator instead of duplicating a flower-specific motion implementation.

**Accuracy.** `patStep()` uses three samples to find local radial maxima/minima around the configured center, interpolates the event and uses a midpoint gate to avoid double-counting. At an inswing it estimates the arm's direction from the perpendicular to the head's velocity. `scoreEvent()` compares the event angle with the nearest configured target and colors it by angular error. Its recent event buffers hold up to eight events per kind.

Consequences:

- This is an angular landmark score, not a full-trajectory distance or technique score.
- It does not check actual hand position, wrist mechanics, depth or tether tension.
- The event score does not compare the measured extremum radius with the target radius.
- Its signed early/late label is angular displacement along inferred circulation. It is not measured beat timing.
- Head loss for half a second resets tracking, but there is no general confidence model.

**Auto fit.** Step one gathers roughly six seconds of extensions and fits a circle. It checks angular coverage. An inner light sufficiently aligned with the outer light is treated as an LED handle; otherwise step two observes flower inswings. Without a handle, the inner and outer radii determine arm and poi lengths only after assuming poi length does not exceed arm length. The source explicitly makes that assumption. Camera perspective, center movement, outliers and incorrect component selection remain possible errors. Clamping results into UI ranges should not become silent calibration repair in our implementation.

**Plane check.** `planeStep()` uses up to 1.5 seconds of samples, requires broad angular coverage and obtains ellipse axes from the position covariance matrix. It reports the square root of the small/large eigenvalue ratio. That is a reasonable exploratory visualization under uniform sampling of a stable circle, but speed affects covariance independently of geometry. It also cannot determine which direction the plane leans in depth.

**Sound and latency.** Strings associate two bright components using constant-velocity predictions when two-poi mode is selected. Events pluck synthesized notes through Web Audio. Recent changes include contact-based extension triggers and camera/audio timestamp handling. Timestamp alignment cannot make an already-observed past event audible in the past; the scheduler clamps to current audio time. Reactive sound still includes camera delivery, event-detection and output latency.

**Delay and memory.** Playpoi stores the processed camera/trail composite at approximately 30 fps and caps stored height at 720 pixels for delays up to two seconds, otherwise 540. Detection stays live while the displayed image is delayed; the interface advises switching delay off for feedback. A practice tool should explicitly synchronize delayed observations and feedback, or disable that combination.

**Privacy boundary.** No camera-frame upload path was found in the inspected application logic. The page also loads analytics, account integrations, feedback services and optional YouTube embeds. Local video processing should not be described as a guarantee that the whole page makes no external requests.

### Function map for later implementation work

| Concern                      | Playpoi source names                                |
| ---------------------------- | --------------------------------------------------- |
| GPU rendering                | `TRAIL_FS`, `SHOW_FS`, `resizeBuffers`, `frame`     |
| Bright blobs and bridging    | `lights`, `bridges`                                 |
| Static/broad-light filtering | `lightScan`, `chamfer`, `broad`, `stillAt`          |
| Feedback detection           | `DETECT_FS`, `detect`, `lightsNear`, `accuracyStep` |
| Landmark scoring             | `patStep`, `aims`, `scoreEvent`, `showHud`          |
| Fitting                      | `fitCircle`, `fitStep`, `fitDone1`, `fitDone2`      |
| Plane visualization          | `planeStep`, `drawPlane`                            |
| Musical response             | `strTwo`, `strStep`, `strike`, `pluck`, `soundAt`   |
| Music analysis               | `chromaFrame`, `keyOf`, `earTick`                   |
| Recording and delay          | `recToggle`, `recFrame`, `ensureRing`, `frame`      |
| Public visibility            | `LAB`, `fbOpts`, `lessonsRender`                    |

## Numerical checks and failure modes

These are formula probes, not camera benchmarks.

**Plane estimate.** Generated 720 points exactly on a unit circle. Sampling density over angle was proportional to `1 + 0.8 cos(2θ)`, representing varying speed around the same circle. Every one of the estimator's 24 angular bins was covered. The inspected covariance formula returned **0.6547 flatness**, although the geometric path was perfectly circular. Coverage alone cannot remove this bias. A geometric ellipse fit or angularly balanced sampling merits comparison, with confidence and explicit circle-only restrictions.

**Memory.** Raw RGBA8 frames require width × height × 4 bytes each:

| Hypothetical buffer            | Raw image memory only |
| ------------------------------ | --------------------- |
| 1080p, 2 s, 30 fps             | 474.6 MiB             |
| 720p, 2 s, 30 fps plus 2 slots | 218.0 MiB             |
| 4K, 5 s, 30 fps                | 4.63 GiB              |

These exclude driver overhead, other textures and recording buffers. Delay needs an explicit memory budget, not just a maximum number of seconds. GPU processing does not make frame storage cheap.

Other critical failure cases are merged heads, bright handles mistaken for heads, reflections, exposure bloom, saturated colors losing hue information, body occlusion, camera movement, low frame rates and genuine pauses suppressed as background. Distinguish observed, predicted, ambiguous and missing positions. Cosmetic gap filling must not create evidence for a score.

## Existing poi-viz foundations

| Existing source                                                              | Reusable foundation                                                                              | Missing capability or drift                                                                                                                                                                        |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `experiments/cv/notebooks/01_toy_masks_and_trails.ipynb`                     | Synthetic colored heads, body occluder, HSV/luma masks and max-with-decay trails                 | No persistent tracking or assessment. Useful seed for deterministic fixtures.                                                                                                                      |
| `experiments/cv/notebooks/02_hsl_mask.ipynb`                                 | Real video inspection, value/saturation comparisons, RGB trail compositing and full-video export | Despite its filename it uses HSV, not HSL. Source/output paths point at the old `notwork/poi-v2` checkout. Preview reads repeatedly reopen/seek the video; the full renderer streams sequentially. |
| `experiments/cv/fuse/PoiTrailFuse.fuse` and `PoiTrailFuseReload.fuse`        | Masked history samples, faded Lighten compositing and Resolve experimentation                    | No object tracking. Fuse README's installation path also references the old checkout.                                                                                                              |
| `src/visualizer/useWebcam.ts`                                                | Camera acquisition, error display, track disposal                                                | Requests generic `video: true`; no camera picker, negotiated-quality display, processing or replay.                                                                                                |
| `src/visualizer/PoiCanvasViewport.vue`                                       | Mirrored video beneath a transparent simulation canvas                                           | `object-cover` video crop needs explicit alignment with detection/reference coordinates. No observed trails.                                                                                       |
| `src/patterns/useSelectedPatternSequence.ts` and `patternAdapters.ts`        | Selected saved pattern compiled into a sequence                                                  | A practice exercise still needs explicit reference compatibility and calibration.                                                                                                                  |
| `src/engine/multirig.ts`                                                     | Deterministic prepared evaluation and sampling                                                   | Should remain independent of camera state.                                                                                                                                                         |
| `src/visualizer/trailSampling.ts`, `worldTrailSampling.ts`, `sceneLayout.ts` | Reference traces and display projection                                                          | Display geometry is not automatically a calibrated physical camera model.                                                                                                                          |
| `src/visualizer/usePhaseMetronome.ts`                                        | Phase crossings and audio scheduling for ideal playback                                          | Observed motion needs its own timestamped events; this controller is coupled to simulation playback.                                                                                               |

The project is not starting from zero. It already has a webcam overlay and a richer reference-motion model than either mirror. The Python work establishes masking/trails, but not a working pose tracker. Documentation drift above is recorded here; the original files were not modified.

## Proposal

### 1. Problem statement

Help a spinner compare actual motion with an explicitly chosen reference, review the attempt and receive feedback that identifies a useful correction without pretending to observe hidden technique.

An initial exercise should have constrained conditions: one visible LED poi, a stationary camera, a front-facing wall-plane pattern and manual alignment. Non-LED props, unconstrained body movement, mixed planes and full trick recognition are separate research problems.

### 2. Options

| Option                                          | Benefits                                                                                                                 | Costs and failure modes                                                                                                            |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| A: Independent browser mirror in the Vue lab    | Immediate practice value; local processing; reuses pattern selection, rendering and transport; supports phone/laptop use | Camera/browser differences, GPU resource lifecycle and timestamp handling require care.                                            |
| B: Extend Python into the primary analysis tool | Strong OpenCV/debug workflow; reproducible offline video analysis; easier annotation and algorithm comparison            | Poorer everyday practice workflow, environment setup and another application/runtime to maintain.                                  |
| C: Adopt a Rust/WASM mirror core                | CPU reference/tests and GPU design already illustrated; attractive if a reusable high-performance core becomes necessary | Additional build/runtime boundary, egui/Vue mismatch and no explicit reuse license found in Poi Trails; does not solve assessment. |

### 3. Tradeoffs and risks

Favor trustworthy narrow measurements over broad scores. Camera geometry and motion observability are the limiting factors, not whether the pixel loop is written in Rust or TypeScript. Keep Python for fixtures and offline evaluation. Begin with simple TypeScript processing at reduced resolution; add GPU trails or worker isolation where profiling demonstrates a need.

A head trajectory alone generally cannot uniquely recover hand motion. In two dimensions, many hand positions lie one tether length from the same observed head. In three dimensions, depth introduces more ambiguity. A matching projected path is evidence about that projection, not proof of the intended arm motion, plane or technique. Known pattern constraints may support an inference, but the interface must identify it as an inference.

Head-plus-handle tracking is a particularly useful progression: it makes the projected hand position and tether angle directly observable, enabling hand/poi phase comparisons under stated camera assumptions. Body pose estimation can later help anchor the torso, but it does not eliminate occlusion or depth ambiguity.

### 4. Recommended option and stages

**Recommend A, supported by B for research.** Create a lab-owned practice mirror that consumes the existing engine and pattern registry. Do not put tracking or scoring in `src/engine/`. Proposed paths below do not exist yet.

1. **Useful mirror:** camera picker, actual resolution/fps display, consistent mirrored/cropped coordinate mapping, bright-light masks and trails, selected-pattern ghost overlay, manual center/scale/rotation, bounded replay and local clip import/export. A selected reference can be shown before it is eligible for scoring. Keep processed-video appearance separate from motion observations.
2. **Single-head observations:** connected components, region/color selection, identity and confidence, explicit gaps and deterministic replay of timestamped observations. Support prerecorded footage as well as live capture so failures can be reproduced.
3. **One validated exercise:** distinguish shape from timing. Initially assess one circular or simple flower exercise with explicit calibration. Report radial consistency and/or angular landmarks where valid. Add reference-relative timing only after the phase and timestamps are established.
4. **Two heads and handles:** evaluate crossings, occlusions and color changes before displaying left/right timing or hand-versus-poi phase. Use tagged LED handles if reliable hand tracking is the goal. Report projected tether length/angle with calibration limits.
5. **Training structure:** exercise definitions referencing saved patterns, adjustable targets, graded difficulty, mirror-on/off practice, audio cues and session review. Add progression based on repeatable measurements rather than a generic percentage.

The first learning experience could be: select a four-petal antispin, align the target, practise with trails, then review the latest attempt and a few clearly identified extension landmarks. Later report a concrete issue such as one extension consistently landing clockwise of its target. Do not turn an angular error into a millisecond early/late claim without a timing reference.

Potential later differentiators include beat-graph checkpoints, phase relationship drills, stalls/pendulum exercises, comparisons between attempts and teacher-recorded reference traces. Saved patterns beyond the validated exercise class should remain viewable targets without automatic assessment.

Suggested separation:

- `src/lab/experiments/practice-mirror/`: page, exercise policy, observation state, calibration and comparison.
- Reuse the existing visualizer and pattern APIs as consumers. Extract browser capture/render helpers only when there is an actual second consumer.
- `experiments/cv/`: annotated clips, synthetic fixtures, algorithm notebooks and exports.
- Independent versioned practice sessions: source pattern snapshot, calibration, timestamps, observations, confidence, explicit gaps and metric definitions. Do not insert noisy captured traces into authored sequences or persist prepared callbacks in the pattern registry.

Maintain separate alignment policies. A fixed target evaluates holding a location/scale; a body-following target evaluates relative motion. Continuously fitting translation, scale and phase to the same attempt being scored can erase the very errors the exercise is meant to reveal. Calibration should be a deliberate step, frozen during a scored attempt, with an explicit invalidation rule when the camera or spinner changes position.

### 5. Validation plan

Proposed acceptance targets below are engineering goals to test and revise, not measured capabilities or validated coaching standards.

| Area                | Proposed evidence or invariant                                                                                                                                                                                     |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Determinism         | Same ordered observations, calibration and exercise settings produce identical metric/event output. Live camera input itself is not claimed deterministic.                                                         |
| Coordinate mapping  | Synthetic marker positions remain aligned through mirroring, aspect-ratio crop, zoom, resize and DPR changes; aim for at most one processing pixel of mapping error.                                               |
| Basic detection     | Label single-head clips in supported conditions; initially target at least 95% visible-frame recall and median centroid error below 1% of calibrated outer radius. Publish false positives and missing frames too. |
| Identity            | Report identity switches through crossings and occlusion. Do not enable two-poi scoring based only on average position error.                                                                                      |
| Missing evidence    | No scoring from ambiguous/predicted frames; no interpolation across unbounded gaps. Detection loss is not counted as a learner failure.                                                                            |
| Events              | Synthetic reference traces establish true extrema/checkpoints; target event-angle error below 3 degrees in the supported synthetic cases. Timing uncertainty must include sample spacing.                          |
| Honest metrics      | Spatial path error is separate from tempo, phase error and calibration drift. Free timing warps cannot validate beat accuracy.                                                                                     |
| Frame-rate behavior | Equivalent continuous motion sampled at 30/60 fps and with dropped frames retains time-based fade and stable metrics within declared tolerances.                                                                   |
| Plane diagnostic    | Test uniform/variable-speed circles, known ellipses, moving centers and incomplete arcs. Reject unsupported conditions; do not claim a general 3D plane solution.                                                  |
| Replay              | Video, observation markers and scores use the same source timestamps and documented delay semantics.                                                                                                               |
| Performance         | Profile representative phones/laptops; initially target sustained 30 fps and processing below 10 ms/frame at the chosen reduced resolution. Measure capture-to-display latency separately.                         |
| Resource bounds     | Explicit delay memory budget, bounded recording/session state, texture disposal, camera release and clean context-loss handling.                                                                                   |
| Human usefulness    | Test whether a small number of prompts correspond to corrections a spinner/teacher recognizes, rather than merely producing stable numbers.                                                                        |

Use engine-generated motion as known geometric/temporal truth, then render synthetic head/handle images with exposure, noise, occlusion and dropped-frame variations. Also test annotated real clips: perfect mathematical simulation alone cannot establish detector reliability on actual spinning.

Behavior implementation must pass lint, Vue-aware typecheck, tests and build using Node 22 and pinned pnpm. Any adopted design choice should update `research/decisions.md` alongside implementation. No existing decision-log changes were made for this proposal.

### 6. Migration impact and unresolved decisions

An additive lab route requires no engine or saved-pattern schema migration. Practice-session persistence should have its own schema and versioning. Existing webcam behavior can remain available until a shared capture helper is justified.

Before scoring work, resolve the first exercise and supported camera conditions; whether hand tracking uses LED handles or a pose model; acceptable replay resolution/memory; and the distinction between fixed-target versus body-relative assessment. These do not prevent building the first mirror, manual overlay and reproducible clip-analysis workflow.

## Investigation changes and checks

This investigation adds only this research document. Existing source changes and decision-log edits in the working tree were left untouched. No runtime API, dependency or behavior changed. Numerical brightness, covariance and buffer-size probes were run; no application quality-gate result or live-camera benchmark is claimed by this report.
