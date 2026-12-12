# Perception scene concepts

The ten concepts in `src/native/observational_concepts/scene.js` interpret copied sensory snapshots and their bounded history. Definitions, labels, colors, evidence requirements, and activation expressions live in `src/native/scene_concept.json`. `src/native/scene_concepts.js` owns interpretation; `SceneGeometry.java` measures already observed geometry. There are no planner, task, motor-policy, world-query, or experience-journal inputs to these evaluators.

| Concept | Evidence |
| --- | --- |
| SAFESTAND | Observed footprint support and body/overhead clearance. Known hazards or obstructions inhibit it. |
| CLOSENESS | Three-dimensional eye distance to a stable observed attention anchor. Near does not imply reachable. |
| UNCERTAINTY | Missing ray, footprint, or overhead observations in a fresh sensory frame. Its ID is `PERCEPTION_UNCERTAINTY`, separate from route `UNCERTAINTY`. |
| EDGE | An observed support boundary followed by observed missing floor in the forward samples. |
| GAP | Supported near side, a known unsupported interval, and supported far side. Unknown cells cannot establish a gap. |
| HEADROOM | Observed clearance above the current body envelope. A forward miss does not establish overhead clearance. |
| LANDING | A visible nearby support patch with observed body clearance and sufficient extent. This does not certify a jump trajectory. |
| OCCLUDED | An observed nearer first hit on the finite line to a recently attended target. Looking away is unavailable evidence. |
| APPROACHING | Decreasing distance to the same target anchor over at least 500 ms. Moving the hit point within a block does not count as movement. |
| STUCK | Actual grounded movement keys over a continuous 1.5 second window, with little traveled distance. Idle, GUI, water, jumping, missing controls, and large sampling gaps cannot establish an attempted grounded movement. |

The shared 49-ray eye sensor includes bounded collision boxes for first-hit blocks, per-ray first-hit distances, and a `view.scene` measurement. Measurement never scans unseen neighboring cells. Partial block shapes remain partial. Clear samples are bounded neighborhoods of known ray segments, ending before the first hit. Support and clearance are sampled evidence, not collision guarantees.

Geometry may combine observations from the last 1.5 seconds only while the body envelope remains effectively stationary (less than 0.08 block displacement and unchanged dimensions). A new known measurement replaces an older measurement. Other history is bounded to 2.5 seconds within the stream's existing 20-frame limit and world/player/context identity. Motion windows retain the sample just before their boundary to accommodate normal 500 ms sampling jitter, while gaps over 800 ms invalidate them.

Attention uses the observed crosshair block, falling back to the shared center ray. Its identity includes coordinates, block, and available block state. The initial hit anchor stays fixed while that target is tracked. A blocked target can be retained for up to 1.5 seconds; target changes reset attention-scoped activation. No longer observed or stale targets are unavailable, rather than inheriting a previous target's activation.

All ten are in the existing **Observed** HUD columns and Concept Web scope. Internal experience concepts remain separate. Missing evidence appears as `--`. Fresh incomplete observations can activate UNCERTAINTY; a disconnected or stale frame cannot. The Concept Web inspector includes reasons, sample IDs, target position, distance, and closing rate when available.

Activation publications and the existing concept JSONL/chain logs include assessments, raw features, target identity, supporting samples, and per-concept availability. Availability and target changes also trigger concept log entries even if the numeric activation remains zero. Replay preserves this evidence and keeps live observation concepts separate from hypothetical route concepts. These new concepts do not add route costs, motor associations, or navigation goals.

Validation covers perception isolation, unknown/stale evidence, partial shapes, occlusion versus looking away, stable anchors, target/context changes, geometry history, control telemetry, sampling jitter, and traveled distance. The isolated Minecraft HUD probe renders the production catalog and checks visibility persistence; the scene browser probe checks all ten live nodes, stale feed behavior, and replay without touching live cognition publications.

## REPETITION

`REPETITION` is an additional observed concept defined by `repetition_concept.json` and interpreted by `repetition_concept.js`. It uses up to 20 sensory frames over 10 seconds, requiring a continuous observed suffix and at least 1.5 seconds of history. Applied controls, stance, view direction, and interaction-target identity establish recurring cycles of two to six distinct phases. Two complete cycles activate it partially; three activate it fully. Position and view tolerances allow small observation jitter.

Idle time, a single held action, and steady travel through new positions do not count as recurring cycles. GUI observations, missing controls, gaps longer than 800 ms, or a changed player/world/context break the run. No task retry count, planner status, or experience event is read. Assessments retain phase timestamps, sample IDs, held inputs, positions, target identities, and cycle counts for the existing concept logs and replay. The catalog publishes REPETITION to the Observed HUD and Concept Web automatically.

## Route HUD layout

Conceptgrow and getto share the route HUD. Its footer and backplate now follow the actual number of concept rows, including LOG, LEAVES, TREE, and LAVA_POOL. The complete panel fits beside the motor HUD and scales down on short viewports. Observed/internal meters reserve space below those panels, wrap into columns, and scale as needed while retaining separate groups. These are display changes and do not affect route selection or controls.
