# Requestable perception and observational concepts

The proposed replacement primitive architecture is saved in [Primitive concept architecture](primitive-concept-architecture.md). It separates a large catalog from up to eight attention-selected evaluator bindings, with automatic exact-block entries and normalized existence/closeness/quantity scoring. All feature weights are zero until a request enables them. This is a planning specification; it is not the current evaluation/scheduling behavior described below.

BODY measurements and concept outputs are separate channels. `perception_schema.json` is the shared sensory allowlist used by Java and Node. It includes the 49-ray view, environmental measurements, lava-patch evidence, body pose/status, actual client keys, inventory and crosshair observations. Planner/task status, catalogs, activation values and assessment outputs are excluded, including injected fields inside measurements/hits. Requests do not invoke concept evaluators or acquire control.

## Local concept-facing API

`BodyClient.perception` provides:

- `latest()` → `{ available, stale, age_ms, snapshot }` with schema `andy_sensory_latest_v1`.
- `subscribe(listener, { replayLatest: true })` → an unsubscribe function. Delivery uses existing BODY telemetry, with one notification per environment sample.
- `history()` → copied sensory snapshots, bounded to 20 samples and 10 seconds, cleared when player/world/context changes.
- `requestLatest()` → asynchronously requests the BODY's cached sensory frame.

`BodyClient.requestPerception({ history: true })` requests BODY history. Requests use `perception.snapshot.request` / `perception.snapshot.history`; the requesting peer receives `perception.snapshot.response`, correlated by `request_id`. Responses contain no concept scores. Subscription is a local facade over existing telemetry; it does not start another ray sampler or stop when the HUD is hidden.

Each `andy_sensory_snapshot_v1` has sample/context IDs, observation timestamp, validity/coverage, player identity/dimension, source labels, and the projected sensory fields. `environment_perception.view` preserves per-ray directions, statuses, deduplicated block/fluid identities, positions, face/distance and lava measurements. Multiple requests for the same sample return the same body/environment pairing. All exposed values are copies: mutating a returned snapshot cannot modify the stream or another consumer's input. Age/availability is evaluated at read time.

Call `body.perception.exteroception.requestLatest()` for the 7×7 rays, observed blocks and view metadata. Call `body.perception.proprioception.requestLatest()` for pitch and yaw in degrees, `position: {x, y, z}` in world blocks, `velocity: {x, y, z}` in blocks per tick, and `pose`. Pose reports Minecraft's current posture as `stand`, `sneak` or `crawl`, with `null` for other poses such as swimming. Each category also supports `requestHistory()`.

Scoped reads reuse the same request and response names, with a `category` selector and a matching field in the response. Each scoped sample carries the original sample/context IDs and uses its own observation time. Body availability is independent of view coverage. The 7×7 view excludes the supplementary lava patch measurement, which remains available through the full request. Omitting the selector preserves the full snapshot and flat coordinates and velocity fields. Existing subscriptions keep the same payload and cadence.

The cadence remains 500 ms per environment frame, carried in ordinary 10 Hz telemetry. Native environmental validity remains Overworld-only. The independent 20 Hz crosshair history remains available through its existing interface. History here is bounded in-memory storage, not a persistent episode database.

## Terrain rays

`body.perception.terrainRays.requestLatest()` and `requestHistory()` use the `terrain_rays` selector. BODY samples every other client tick while in a world, with independent sample/context IDs and up to 20 cached frames. Samples are available through the scoped request. `sampling_elapsed_us` records the scan time.

The 61 rays run straight down through column centers, from two blocks above to three blocks below the reference feet Y. The reference follows grounded feet Y, with a new reference when Andy leaves that vertical band. The first 49 entries are the centered 7×7 grid in world Z-then-X order. The last 12 entries are the 3-wide, 4-deep corridor at forward offsets 4 through 7. BODY points it toward the active voxel waypoint when available, then uses horizontal motion and retains the last heading when stationary. The initial heading is south. Diagonal directions use the dominant axis, with X winning ties.

Each entry has `dx`, `dz`, and a `type` of `block`, `miss`, or `unavailable`. Minecraft's outline and fluid raycast returns the first surface, including overhangs. A hit includes the block and fluid IDs, integer block position, exact hit coordinates, face, inside-block flag, and distance in blocks from the ray start. Unloaded columns return `unavailable` without a raycast.

Persistent embodied history and internal concepts use the separate [experience stream](experience-stream.md); sensory snapshots remain unchanged.

The ten [scene concepts](scene-concepts.md) use bounded sensory history and explicit observed collision geometry. They appear in the Observed HUD and Concept Web, including a perception UNCERTAINTY distinct from route UNCERTAINTY.

## Startup discovery

Cognition loads `src/native/observational_concepts/*.js` and `*.mjs` once at startup. Each module exports a default descriptor or descriptor array. A new concept needs its evaluator and metadata in one module; no observer list, Java enum or HUD row changes are needed. `builtin.js` describes existing evaluators, whose scoring behavior remains in `ConceptActivationObserver`.

A descriptor has:

- `id`: stable uppercase identifier; `kind: 'observational'`.
- `label`, `color` (`#RRGGBB`), and optional numeric `order`.
- `inputs`: required dot paths into the sensory snapshot, or `sensory` for the complete snapshot.
- `evidence`: `environment` (default), `view`, `body`, `LAVA_POOL`, `LAVA_SCENARIOS`, `experience`, or `perception`, selecting the observation's freshness/coverage. The perception evaluator returns an independent `observation` with validity, coverage, and timestamp.
- `evaluate(features, priorConceptValues, sensorySnapshot, experience, sensoryHistory, now)` returning `{ raw, contributions?, inhibition?, unavailable?, reason?, evidence_ids?, observation? }`.

`features` are the existing numeric adapter outputs; `sensorySnapshot` exposes raw geometry/IDs for concepts requiring richer evidence. Prior activations are explicit cognition state, not fields inside the sensory snapshot. Evaluators receive isolated observation copies and frozen feature/prior objects. New raw measurement fields require an explicit sensory-schema extension rather than accidentally inheriting arbitrary BODY status fields.

Discovery validates descriptors and rejects duplicate IDs. The catalog is bounded to 128 concepts. A failed custom evaluator marks its own observation unavailable; independent concepts continue. The catalog and per-concept observation validity are published with every concept frame so late-joining operators and restarted cognition remain consistent. Motor/route concepts are not part of this registry.

## Operator HUD

The native Fabric operator HUD renders the published catalog, including independently stale/unavailable rows shown as `--`. Rows have transparent backgrounds with tracks, fills, markers and numeric scores. Layout grows above the health area and wraps into columns as needed.

**U** cycles this concept HUD through **All concepts → Top 4 activations → Off → All concepts**. It is remappable under Andy Native Body → Cycle Concept HUD (all / top 4 / off). Top 4 shows at most four fresh observations across all groups, ordered by latest activation; ties use stable concept IDs. Expired/unavailable rows are excluded, and fewer available concepts produce fewer rows. Internal labels retain their pink color. Rank changes slide rows over 200 ms, while the numbers show the latest actual readings. All mode retains the complete catalog and separate group columns. With no fresh readings, Top 4 displays an awaiting-data message.

The selected mode persists as `concept_hud_mode` (`all`, `top_four`, or `off`) in the profile's existing `config/andy-native-body.json`. The legacy `show_concept_hud` field stays in sync; old preferences restore All or Off. Scoring, sampling and subscriptions continue while hidden. On first operator tick, a collision with the default U binding selects the first free fallback among semicolon, backslash and F12; saved custom remaps are respected. Current gameplay bindings leave U free.

The HUD mode update itself needs only an operator client restart; it changes no scoring or BODY telemetry.

Both Java telemetry and rendering are catalog-driven; legacy frames without a catalog remain supported during upgrades. The latest cognition source, BODY classes and installed operator mod need a restart to load the changes.

## Validation

Native regression tests cover projection isolation, immutable sample access, bounded history, request correlation, startup module discovery and concept validity. Java tests cover the shared schema, dynamic unknown concept IDs, independent expiry and unavailable timestamps. `tools/observational-hud-probe` provides an isolated production-mapping client check with a fake BODY socket and separately validates sensory RPC against a real isolated BODY. The diagnostic JAR is excluded from the release and is not installed in the gameplay profile.
