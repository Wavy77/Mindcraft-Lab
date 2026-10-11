# Default Concept resource approach

Updated 2026-10-11. `ConceptApproachTrial` retains its historical class and IPC mode names for compatibility; it is now the default for iron ore, deepslate iron ore, gravel and bucket-water collection. The existing construct-nether concept alias remains valid. Ordinary construct-nether and standalone collection no longer need an opt-in. Other resources, lava approach and direct-coordinate commands keep their existing behavior.

## Planning and execution

Resource search and patch estimation remain shared. Concept collection follows the estimator's first usable patch or water approach instead of pricing every patch or a batch of water routes. `ConceptApproachQueries` reuses `PrimitivePathPlanner.rankCandidates` to choose one marker before a route query, and `NativeTargeting.findResourceInteractionApproaches` for mining stance geometry. It prices that approach with `ConceptGrowSearch`, rather than first running voxel A*. Live approaches stop at the first verified Concept route; independent preview searches retain their refinement behavior.

The selected route can be handed directly to the Concept executor if the source and endpoint still match. Coarse endpoints are returned as a compatibility cost receipt to existing collectors; that receipt is never executed as a voxel route. Actual-eye acquisition, target/tool eligibility, mining, the existing gravel surface-column shortcut, drop identity and inventory verification stay with their existing modules.

RUN uses the existing motor bus; ASCENDING uses forward/sprint/jump; bounded DIG_DOWN and cardinal DIG_SIDE reuse their native task adapters. Swimming, placing and other unwired skills currently trigger ordinary A* recovery. Concept planning is cooperative and limited to five seconds per approach. Motor failure, stalling after bounded replans, or an unsupported route also invokes A* for the selected endpoint, preserving protected resource blocks. Precise water interaction and the existing visible-source reflex remain owned by water acquisition.

Pickup and service returns do not go through Concept execution. Nearby dry item drops first use `LocalItemPickup`, which follows the live entity through the shared swept-body `WalkCorridor` safety check and verifies inventory on every collector tick. A blocked, distant, vertically separated or stalled pickup falls back to the existing pickup stance/route pipeline.

## Breathing

Emergency water safety permits autonomous work by default, including portal replay and future tasks. An explicit conservative-breathing opt-out can restore early intervention. The default emergency threshold is 30 air units, approximately one bubble or 1.5 seconds at normal air consumption. Existing task-owned distance-based retreats can start earlier; the emergency grace does not replace their breathing anchor or retreat logic. Once emergency safety takes ownership it waits for air recovery before releasing.

## Diagnostics

Each enabled collection creates a resource-specific Concept JSONL in `bots/andy/path-plan log/`. Events include `approach_query`, route finalization, actual motor requests/calls/completion and `voxel_fallback_started` with its reason. BODY telemetry reports the effective planner and a separate `concept_approach` object, so Concept execution can be distinguished from observational concept values and from voxel recovery.

Service-anchor return still comes from `NativeBlockCollector.finishSuccessfulCollection()` and `shouldReturnToServiceAnchor()`: reactive excavation returns to its remembered service anchor before reporting success. Changing that to a Concept-based surface return is deferred.

Automated regression tests and build/install checks are separate from live Minecraft movement validation. The October 11 starter-hole tower and downhill overshoot traces are covered by geometry/completion regressions; live gameplay remains required to confirm their behavior.
