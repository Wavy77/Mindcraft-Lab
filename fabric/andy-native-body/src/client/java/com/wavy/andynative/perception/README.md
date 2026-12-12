# Shared environment observations and perception view

The BODY includes `environment_perception` in its existing 10 Hz `state.telemetry` messages. Measurements refresh every 500 ms. Cognition consumes each sample once and publishes concept activation through the existing operator HUD relay.

`environment_perception.view` adds a **7×7 grid of eye rays**, not a 7×7 world footprint. Forty-nine rays sample cell centers across the BODY player's yaw/pitch, latest rendered dynamic FOV and framebuffer aspect ratio. Reach is 32 blocks; rays stop at outline geometry or fluid surfaces and are clipped before unloaded columns. This is a deterministic geometric visibility approximation, not RGB vision or pixel-perfect alpha visibility. Repeated hits are deduplicated. A snapshot can contain zero to 49 block coordinates. Selection uses no random numbers: eye position, yaw/pitch, rendered FOV, framebuffer aspect, loaded geometry and fluid state determine each first hit. Movement, looking, sprint/FOV changes, resizing and world/chunk updates can change the hit set; a new sample ID is emitted every sampling interval even when the set is unchanged.

The view snapshot includes its sample ID/time, eye pose, projection, per-ray hit/miss/unavailable status, observation coverage, ray count, sampling duration in microseconds and unique block/fluid hits. Each hit includes the coordinate, block/fluid identity, source-fluid flag, face, hit position and distance. No world control is submitted by sampling.

`EyeRayPerception` is the shared side-effect-free sampler for live Andy and hypothetical diffuser eyes. Its input is eye position, yaw/pitch, projection and a read-only field. `environment_perception.view.features` (`features_source=eye_ray_grid_v1`) measures visible wood/leaves/water, upper-ray openness, downward terrain hits and visible enclosure/geology from these same rays. SURFACE/CAVE and LOG/LEAVES/TREE consume these visual features. Their evidence metadata now follows view coverage/freshness. Older saved recordings without the view feature contract retain their original feature adapter.

The previous 3×3 terrain-column measurements and enclosure probes remain in `environment_perception.features` as explicitly privileged supplementary data. They no longer override the new visual features in the live observer. Collision and skill-applicability checks still use loaded-world geometry; they are not visual concept evidence. No scoring output is inserted into the sensory stream.

## Lava cycle

Any observed lava fluid can seed a measurement. Source hits take precedence over flowing-only hits; a flowing-only seed has zero connected source-lava evidence. The helper `LavaPatchMeasurement` is also used by `PortalAnchorSelector`, preserving its existing same-level, four-neighbor flood fill. The perception probe spends at most 64 queue operations per client tick and retains at most 512 source blocks. It never scans for portal candidates or starts a portal task.

The established seed is remeasured while nearby. Hits on the measured component reuse that seed. Looking away does not instantly erase the patch; walking beyond observation range or changing world/player context clears it. A rechecked removed seed produces known zero evidence. An unloaded boundary remains unavailable. A block-limit result is identified as limited rather than complete.

`view.lava_patch` carries seed, source block count, X/Z spans, timestamp, validity and limit/completeness flags. It is explicitly marked `source=privileged_world_probe`, `scope=same_layer_source_lava`: it can inspect blocks outside the visible-hit set. No lava in a complete ray sample means only **no lava observed in those rays**, not no lava anywhere nearby.

Cognition's pure `lava_pool_concept.js` scores normalized area times breadth: area saturates at 16 connected source blocks; breadth saturates when both horizontal spans reach four. A one-block-wide strip has at most 0.25 raw activation; a 4×4 patch reaches 1. Scores are hand-written V1 evidence strengths, not learned probabilities or portal suitability. Existing activation smoothing applies. Lava availability expires independently after 1.5 seconds; missing lava evidence does not invalidate SURFACE/CAVE. Raw counts and coordinates remain metadata.

## Lava scenario associations

`lava_pool_scenarios.js` adds SURFACEPOOL, BURIEDPOOL, OPEN, WALL, ISOLATED and FLOWDANGER.
They read **only** the existing `view.lava_patch`, `view.blocks` and `view.rays` stream,
with its sample time, coverage and seed. No new BODY terrain probe, sky/heightmap query,
portal scan, stance inspection or task-state input is introduced. Each update visits at
most the existing 49 hits/rays. Scores are approximate associations, not exact geometry
predicates or learned probabilities. A narrow view cannot prove an island or survey an
entire pool. SURFACEPOOL here describes exposed lava in an open view, independently of
the portal selector's exact source-layer eligibility.

Visible top lava faces/open rays support SURFACEPOOL and OPEN; raised visible land
supports WALL and enclosed-pool evidence. Nearby lava dominating the view supports
ISOLATED. Weighted previous activations feed back into the network: ISOLATED and OPEN
excite FLOWDANGER, WALL/BURIEDPOOL suppress it, SURFACEPOOL suppresses BURIEDPOOL, and
OPEN/WALL inhibit one another. Existing 500 ms rise / 1500 ms fall smoothing applies.
A new pool seed resets the six scenario activations; world/player context resets the observer as before. Unavailable
views contribute no positive scene evidence. Raw measurements remain perception data.

These six scores never change candidate, stance, route or motor selection. Their sole
action consumer is `PortalFlowDangerGate`: before **upper casting water**, fresh
FLOWDANGER **>= 0.60** from a nearby observed pool enables one latched containment
group. Low, stale, missing, malformed or unrelated-pool evidence skips the group; it is
not proof of safety. The latch finishes all three cells even if the camera or score
changes. It resets when a new replay program is loaded. Replay status records activation,
threshold, evidence sample, availability and the decision. This is the only exception to
the earlier entirely observational observer contract; snapshots list it in `action_consumers`.

The pin convention is **(right, up, away)**: at template rotation zero, right=+Z,
up=+Y, away=-X (behind the scaffold), then apply the template's quarter-turn rotation.
The cells `(1,1,2)`, `(0,1,3)`, `(-1,1,2)` therefore become local X/Y/Z
`(-2,1,1)`, `(-3,1,0)`, `(-2,1,-1)`. They do not overlap the eleven required air cells.
When enabled, the existing solid-support checker accepts already present solid blocks;
missing cells use ordinary replay placement with sneaking and the program's sticky,
nonflammable, non-gravity scaffolding choice. Before these placements, the gated supply
check counts only missing containment cells (0..3); it does not raise the unconditional
six-block scaffold preflight. Insufficient stock reports the existing scaffold preflight
failure before any containment placement. It does not introduce another collection policy.

The operator HUD displays six additional meters. Concept Web displays excitation,
suppression and the single containment threshold edge. The portal-chain projection
quotes the runtime's gated nodes and pin offsets. These displays do not dispatch motors.

## BODY display

**F10**, remappable under Andy Native Body controls, cycles **off → overlay → filtered → off**. It is registered only in the BODY client. **F8** retains its existing independent simplified-texture toggle.

Overlay draws neutral outlines around the stream's observed cells. Filtered mode builds terrain meshes only for that same hit set; the source world used by raycasts, collision and gameplay is untouched. The filter runs before Indigo's model-render redirection and covers blocks, fluids and block entities. Unsampled entities, sky, clouds, weather and particles are suppressed in filtered mode. It uses original geometry and the currently selected resource pack; it introduces no semantic color code. The player hand and GUI remain as controls/display context.

The HUD identifies the source sample and hit count. Terrain uploads are asynchronous: the displayed mesh may briefly lag its source snapshot during section rebuilds. Only sections whose hit membership changed are scheduled after each sample. Entering/leaving filtered mode marks existing terrain sections for rebuild at a maximum of 32 sections per client tick, keeping terrain storage/GPU buffers alive. It never calls the full renderer reload, which can block waiting for background terrain preparation. Every section build freezes its filter mode and observed set for the duration of that build. Mode transitions and queue sizes are logged under `andy_native_body/perception_view`. The world-data lava probe and legacy terrain summary are supplementary evidence and are **not** drawn as visible observations.

The operator's concept HUD now renders cognition's startup-discovered observational catalog, with independent per-concept freshness and transparent row backgrounds. U toggles its visibility and remembers the choice; scoring continues while hidden. Rows grow above the health area and wrap into columns. The clean sensory snapshot API and module contract are documented in `docs/perception-stream.md` at the native repository root.

## Verification boundary

Unit/regression checks cover ray direction/budget, component separation, per-tick probe limits, unknown boundaries, removed seeds, activation shape ranking and independent expiry. Renderer mixin startup and F10 transitions are checked separately in disposable clients. The patched BODY completed 24 actual F10 key-handler presses with changing yaw/pitch against an isolated flat server on port 25567: frames continued across eight entries/exits, terrain-storage identity stayed constant, and a captured frame showed filtered sampled surfaces. The Fabric test/build passed 437 tests; the six native keybinding/interaction checks passed. The reported forced-quit run ended without a stack trace, and pre-fix controlled transitions did not reproduce its freeze; removing the synchronous reload is a preventive fix, not a confirmed deadlock diagnosis. Final geometry/HUD appearance still needs visual inspection in the actual gameplay session. The existing running processes retain their loaded classes until restarted.
