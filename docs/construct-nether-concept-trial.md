# Default Concept navigation

Updated 2026-10-12. `ConceptApproachTrial` retains its historical class and IPC mode names for compatibility. The main BODY planner now routes all selected stance and point requests through Concept by default, including wood, iron, gravel, water, portal replay, pickup recovery and service returns. The construct-nether concept alias remains valid.

`concept_pathfinding_blacklist` in the BODY's `andy-native-body.json` defaults to `[]`. Entries may name a resource (for example `any_log`), a `PlannerPort` method (for example `goToStanceWithoutDigging`), or `*`. Explicit collection mode `voxel` / `astar` also retains ordinary A* for that task. The dedicated emergency water-safety controller remains independent of the main task planner.

## Planning and execution

Resource search and patch estimation remain shared. Concept collection follows the estimator's first usable patch or water approach instead of pricing every patch or a batch of water routes. `ConceptApproachQueries` reuses `PrimitivePathPlanner.rankCandidates` to choose one marker before a route query, and `NativeTargeting.findResourceInteractionApproaches` for mining stance geometry. It prices that approach with `ConceptGrowSearch`, rather than first running voxel A*. Live approaches stop at the first verified Concept route; independent preview searches retain their refinement behavior.

The selected route can be handed directly to the Concept executor if the source and endpoint still match. Coarse endpoints are returned as a compatibility cost receipt to existing collectors; that receipt is never executed as a voxel route. Actual-eye acquisition, target/tool eligibility, mining, the existing gravel surface-column shortcut, drop identity and inventory verification stay with their existing modules.

RUN uses the existing motor bus; ASCENDING uses forward/sprint/jump; bounded DIG_DOWN and cardinal DIG_SIDE reuse their native task adapters. Swimming, placing and other unwired skills currently trigger ordinary A* recovery. Concept planning is cooperative and limited to five seconds per approach. Motor failure, stalling after bounded replans, or an unsupported route also invokes A* for the selected endpoint, preserving protected resource blocks. Precise water interaction and the existing visible-source reflex remain owned by water acquisition.

Pickup route recovery and service returns go through the default Concept adapter. Nearby dry item drops first use `LocalItemPickup`, which follows the live entity through the shared swept-body `WalkCorridor` safety check and verifies inventory on every collector tick. A blocked, distant, vertically separated or stalled pickup falls back to the existing pickup stance/route pipeline.

After Concept reports pickup-route success without inventory gain, `PickupArrivalRecovery` reopens one short `LocalItemPickup` pursuit, even if the initial pursuit exhausted before navigation. Resource and crafting-table collectors check inventory before every recovery tick and release motion immediately when pickup is confirmed. This does not alter general travel arrival radii or waypoint completion.

Portal support hands its final `QuantizedStanceGoal` directly to Concept, with protected lava and placement permission. Resource excavation selects one constructible final stance through shared `BlockInteractionGoal` geometry; Concept owns the decomposition instead of receiving successive tactical approach points. Ordinary A* recovers the same final request when Concept cannot execute it.

Macro travel now checks its swept body corridor using `SkillEdgeGenerator` geometry. Breakable obstructions enter existing excavation generation, unbreakable/protected walls invalidate that crossing, and stalled travel segments are excluded from the next Concept search. Preview and execution share these checks and visualize the actual selected motor. This is a body-clearance check, not a new landing or general arrival policy.

Placement prediction uses the intended crouched eye height for recorded poses and the active interaction pose for generated/local viewpoints. Replay adopts required sneaking before predicting a placement, preserves recorded sneaking through aiming/clicking, and rejects failed feet positions per attachment face instead of rejecting the entire face after one failed stance.

## Portal symbolic replay

The portal builder uses symbolic actions and verified world/inventory results. Motor episodes supply ordered stance, head-pose and sneak preferences; movement trajectories and key timing are adapted by the native executor. This is not a literal recording of every key press or an unconditional face requirement: bucket pickup accepts any face of the intended source, while placement uses a valid attachment face.

After placing bottom casting water, the builder checks each bottom frame cell for existing obsidian. A finished cell skips its clearing, lava acquisition and cast; an unfinished cell follows the existing clear/acquire/cast sequence and stone/cobblestone repair loop. Each cell is independent, and final frame validation still runs before ignition.

The native graph's “replay portal template action chain” is a read-only projection of the same symbolic topology builder, including bottom-obsidian checks and repair branches. Its coordinates are relative to the pin in `(X, up, Z)` order; legacy-template player/head observations are omitted. It does not execute detached display nodes.

## Bridge motor (V1)

`BridgeFunction` is an input-only muscle: face opposite the travel bearing, pitch down 80 degrees, hold sneak, S and use. `NativeBridgeTask` owns takeoff alignment, the existing `RouteEquipment`/sticky scaffolding service, live corridor checks, outward-face click validation, support verification, and bounded failure. It releases controls on success, cancellation or no progress. Direction transforms support all four cardinal bearings; a segment is level and at most 32 blocks. Turns are separate Concept segments.

Concept generates `BRIDGE` for a clear body corridor with missing, replaceable floor supports, preserves protected portal/lava cells, and carries planned placements into subsequent route hypotheses so it can turn from newly built support. Ordinary supported valley travel remains RUN. The BRIDGE concept declares 0.5 per missing support alongside existing travel work (0.15 per block); the existing dominant-concept preference rule still applies. Preview and execution expose the same BRIDGE motor intent. Live approaches discard motors they cannot execute before selecting a route; ordinary A* remains recovery.

The successful portal run explicitly confirmed by the user is `bots/andy/debug logs/chain_build_nether_portal_from_lava_pool_2026-10-16T20-13-19-902Z.txt`. Its original concise/debug files have `.keep` sidecars and are exempt from generated-log cleanup. The preceding run was operator-cancelled during stance preparation after Concept rejected diagonal DIG_SIDE and voxel recovery stalled placing route supports. Neither run invoked a return-to-surface command.

## Tower and alignment motors

A* `PLACE_UP` dispatch checks `IsAlignedFunction.isAligned()` for a body footprint contained in the target column. If necessary it calls `AlignFunction.align()` through the shared native column observer to reach the stricter center region. `RouteEquipment` reuses the existing sticky scaffold selector and `NativeInventoryAutomation` hotbar acquisition; selection and equipment have no path search.

After equipment is ready, `PlannedTowerUp` calls the existing `TowerUpFunction` muscle with the A* node's heights. It acquires a valid support-face ray before jumping and gates use on that ray, without a redundant angular condition on the face center. Verified placed support plus grounded landing completes the route step. Jump apex alone cannot complete it. After four seconds without placement, execution releases the primitive and tries the ordinary `TowerBlockSkillFollower`; ray failures do not teach false late timing, and falling is not reclassified as ascent.

The separate `returntosurface()` extension point is deliberately empty. The command reports `NOT_IMPLEMENTED_EMPTY_PLACEHOLDER`, issues no motor input, and is not wired into service returns.

## Breathing

Emergency water safety permits autonomous work by default, including portal replay and future tasks. An explicit conservative-breathing opt-out can restore early intervention. The default emergency threshold is 30 air units, approximately one bubble or 1.5 seconds at normal air consumption. Existing task-owned distance-based retreats can start earlier; the emergency grace does not replace their breathing anchor or retreat logic. Once emergency safety takes ownership it waits for air recovery before releasing.

## Visualization

Resource stance evaluation and execution both publish the actual `ConceptGrowSearch.snapshot()` through the same `planner.conceptgrow` event and `ConceptGrowHud`/`MacroPlanOverlay` renderer used by the manual preview command. No second search is run to draw the route. Pending stance queries publish at most every 200 ms, with immediate updates when the query changes or finishes. The HUD identifies the resource, evaluation/execution phase, costs and current motor step.

Automatic approaches use the `concept_approach` overlay channel, leaving manual `conceptgrow` drawings independent. Replans replace the approach graph; cancellation, collection reset and A* fallback clear it. The HUD reports fallback rather than displaying the abandoned Concept graph as an active route. This covers selected stance and point requests throughout construct-nether, including portal replay. Recorded sub-block navigation points, arrival radii, required supports, protected blocks, excavation/placement restrictions, and motor input source are preserved. Broad Concept movement finishes with bounded local settlement; failed settlement invokes the original A* request.

## Diagnostics

Each enabled collection creates a resource-specific Concept JSONL in `bots/andy/path-plan log/`. Events include `approach_query`, route finalization, actual motor requests/calls/completion and `voxel_fallback_started` with its reason. BODY telemetry reports the effective planner and a separate `concept_approach` object, so Concept execution can be distinguished from observational concept values and from voxel recovery.

Service-anchor return still comes from `NativeBlockCollector.finishSuccessfulCollection()` and `shouldReturnToServiceAnchor()`: reactive excavation returns to its remembered service anchor before reporting success. Changing that to a Concept-based surface return is deferred.

Automated regression tests and build/install checks are separate from live Minecraft movement validation. The October 11 starter-hole tower and downhill overshoot traces are covered by geometry/completion regressions; live gameplay remains required to confirm their behavior.

## Shared construction requirements (2026-10-23)

`MotorProgramReplay` no longer converts all past and future `result_coord`,
`clicked_block` and recorded support coordinates into a protected block set.
`ConstructionRequirements` is the shared chain/planner state: future writes are
intentions, completed outputs are world requirements, and existing supports are
dependencies of their consumers. Selected recorded viewpoints add their actual
support to that same state. This applies to every block material.

Concept candidates may clear required blocks and carry predicted restoration
obligations. A placement liability is charged once per uniquely removed required
cell as physical work, alongside the single dominant concept cost. Hypothetical
branches do not commit execution debts. The voxel recovery adapter receives the
same requirements and restoration pricing; its search algorithm is unchanged.

Replay observes actual changes, inserts ordinary native break/place actions before
the next dependent action, and resumes that action afterward. Completed outputs
are also checked before program completion. An intentional later write supersedes
the previous output; temporary route/obstruction clearance does not. Repair actions
use existing attachment acquisition, inventory readiness, scaffold selection and
world-result verification. Missing materials fail explicitly through that existing
path; this does not add a material gathering controller. Exact outputs use the
chain's existing block-identifier contract, while support requirements permit a
suitable replacement. Fluid/gravity propagation, oriented block-state recreation
and block-entity contents are not simulated by this V1.

Replay status exposes `world_requirements`, future writes, disturbed requirements
and `restoration_actions_queued`; Concept frames/events expose
`predicted_restorations`. Required-block restoration is a chain responsibility,
not an input policy added to raw motors. Resource target preservation remains
owned by the resource task.
