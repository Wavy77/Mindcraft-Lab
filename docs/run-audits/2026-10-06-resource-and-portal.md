# Resource and portal audit — 2026-10-06

## Evidence and runtime

Main run: `chain_construct_nether_2026-10-06T17-20-00-515Z`, from 17:20:00 to 17:31:35 UTC (10:20–10:31 PDT). Also checked initial log collection in the preceding 17:18:12 run. This is an inspection, with no behavior changes, restart, or world edits.

The latest BODY restarted at 17:17:32 UTC. Its telemetry includes `local_patch_route_node_limit=384`, `placement_support_actions_queued`, and actual `active_patch_local_approach` selections. The latest changes were loaded and exercised; this run cannot be dismissed as an old BODY build. The active BODY socket owner at inspection was PID 75687.

Raw evidence, preserved:

- `bots/andy/debug logs/chain_construct_nether_2026-10-06T17-20-00-515Z.txt`: 6,950 BODY snapshots plus commands and outputs.
- `bots/andy/path-plan log/path_plans_2026-10-06T17-17-37.726470Z.txt`: route query results and explicit step edits.
- Corresponding ranking, function, keystroke, and motion trajectory logs.

## 1. Logs: the immediate mining rule is running

Initial three-log command:

| UTC | Observed action |
| --- | --- |
| 17:20:00.655 | Starts discovery; crosshair hits a vine, and the sampled view contains no logs. |
| 17:20:06.449 | Removes a vine through `clear_resource_plant`. |
| 17:20:07.681 | Mines a jungle log through `current_eye_resource`. |
| 17:20:11.076 | Log broke; starts drop verification. |
| 17:20:11.561 | First pickup confirmed; enters `searching`. |
| 17:20:11.654 | Mines the next visible log through `current_eye_resource`, about 93 ms later. |
| 17:20:15.075–17.265 | Drop verification and movement, followed by the third immediate log break. |
| 17:20:21.680 | Three logs collected. |

The word `searching` in task status does not itself mean a new world scan. BODY's actual `search_pending` rises once for this three-log task and once for the later nine-log task, with no new world scan after each pickup. The preceding 17:18 run also began directly with `current_eye_resource` and mined its second log about 99 ms after confirming the first pickup.

There are remaining coverage gaps:

- Local acquisition considers the current crosshair, selected target, and cached resource candidates. When the crosshair hits a vine and no patch has been discovered, it lacks the hidden log coordinate until discovery completes.
- The later nine-log task rejects a jumped/airborne stance with `MINING_APPROACH_DISPLACED` at 17:21:56.784. The actor is around Y=64.495. Discrete stance verification can invalidate a transiently reachable log before another local check runs.
- With no currently valid local interaction and no successful bounded patch route, the collector can resume broader comparisons of cached patches. Local continuation is active, but is not a guarantee to exhaust an entire tree.

Source: `NativeBlockCollector.tick()/tryLocalResourceAcquisition()/confirmCollected()`, `LocalResourceAcquisition.find()`, `MotorProgramReplay.tickInteraction()`.

## 2. Iron: safety interrupts travel before dive management begins

Iron collection started at 17:23:26.091. The macro route selected upper staging for ore `(1016,49,1299)`, then used reactive tactical steps to descend.

Between 17:23:45 and 17:25:09, water safety took over **20 times**, always at air 279 or 280 out of 300. Its direct control time was approximately **28.4 seconds**. The resource planner repeatedly reported `paused_for_water_safety`. `task_managed_dive` and the collector's `managed_dive` stayed false throughout iron collection.

The shared `ManagedDiveController` exists and is resource neutral. `prepareManagedDive()` calls `managedDive.begin()` before its gravel-specific tracking guard. This is not a gravel-only implementation. However, its activation is connected to selected underwater mining approaches and acquired mining interactions; `beginNextReactiveExcavation()` never activates it during underwater travel. BODY checks safety before ticking that travel stage, so safety repeatedly interrupts it at the ordinary 280-air threshold.

The tactical planner supports swimming and reports `allow_water_thrust=true` during the reactive descent. The problem is the missing travel-time dive ownership, rather than a universal ban on water navigation. Upper staging deliberately chooses dry ground markers.

Once ore became visible, the four blocks were mined through `current_eye_resource`, with local patch continuation used twice. After the fourth pickup at 17:25:51.986, the task returned to its recorded service anchor before reporting success at 17:26:33.580. That approximately 41.6-second return belongs to the resource task's completion policy.

Source: `BodyRuntime.tick()`, `NativeWaterSafetyController.shouldTakeOver()`, `NativeBlockCollector.prepareManagedDive()/beginNextReactiveExcavation()/beginAcquiredTarget()`, `ManagedDiveController`.

## 3. Gravel: five-second planning stalls before acquisition

The gravel/flint task started at 17:27:28.173. Its first gravel interaction began at 17:30:28.046, approximately **180 seconds later**. Andy was never touching or submerged in water during this task, and water safety never activated.

Its path log contains **28 `SEARCH_LIMIT` results**, all reporting `planning_wall-time_budget_exhausted`. **15 expanded zero nodes**. Others expanded very few: 1, 2, 3, 6, 8, 9, 11, etc. No gravel query in this interval exhausted the tactical 768-node limit.

Examples from the path-plan log:

| UTC | Destination | Expanded | Outcome |
| --- | --- | --- | --- |
| 17:27:56.839 | `(1010,60,1312)` | 0 | Five-second wall timeout |
| 17:28:01.790 | `(1011,60,1313)` | 8 | Five-second wall timeout |
| 17:28:32.198 | `(1007,59,1313)` | 0 | Five-second wall timeout |
| 17:29:17.942 | `(1007,57,1311)` | 0 | Five-second wall timeout |

The shared hierarchy generated nearby excavation destinations, but each still went through `goToTacticalStepPreserving()` and voxel A*. A failure rejects that destination and selects another, producing repeated five-second waits between completed digs. Macro decomposition limits search size; it does not currently eliminate A* from each local excavation step.

There is a scheduling defect to investigate precisely: `PlanningBudget.beginTick()` sets one 4-ms deadline for the task/planner work. The repeated local acquisition pass runs before `planner.tick()` and can test many face rays for cached, hidden resources every tick. `advanceQuery()` uses whatever remains of that deadline, while its five-second timeout counts wall time regardless of CPU time received. Thus a query can expire without expanding a node. The logs prove that searches receive inadequate progress; they do not profile which preceding function consumes each millisecond. The local visibility pass is a source-grounded likely contributor, not a measured CPU attribution.

After acquisition, nine gravel mining attempts finished in about **10.8 seconds**. The break-to-next-break gaps were mostly 0.3–0.5 seconds of drop/inventory verification. Falling gravel refilled `(1007,53,1309)`, allowing repeated mining there. Flint was obtained and Andy returned to the service anchor, reporting success at 17:30:54.379. The long earlier pauses were not flint identification.

Source: `ResourceTravelHierarchy.nextExcavationStep()`, `NativeBlockCollector.monitorReactiveExcavation()`, `NativeMotorPlanner.goToTacticalStepPreserving()/advanceQuery()`, `PlanningBudget`, `VoxelRoutePlanner.SearchSession.advance()`.

## 4. Portal: clearance climbs, removes its own support, and routes during falling

Portal support preparation first tried candidate 0, rejected an invalid exact stance, and reached candidate 1 at `(998,58,1294)`, rotation 270. At 17:31:26.906, BODY reported `constructible_pin_stance_reached`, with Andy grounded at approximately `(998.50,59,1295.51)`.

The symbolic plan was generated at 17:31:27. The subsequent climb occurred inside replay's **required air-clearance actions**, before recorded portal construction actions:

1. `clearance_06` requires removing stone `(999,61,1294)`.
2. These generated clearance actions retain legacy **`clicked_face=up`**, although breaking a block does not intrinsically require its top face. They have no recorded motor priors.
3. Target acquisition chose generated feet `(998,62,1294)`. A* found the route in **six expansions**, with **two `PLACE_UP` operations and one `STEP_UP`**. Andy climbed from Y=59 to Y=62, briefly reaching Y≈63 while jumping.
4. `clearance_07` then required air at `(998,61,1294)`—the exact block supporting Andy at feet `(998,62,1294)`.
5. Replay used the current-eye mining shortcut, broke that support, and immediately advanced the instruction chain while Andy fell.
6. `clearance_09` requested travel at 17:31:34.787, with Andy airborne at Y≈61.23. A* returned `INVALID_START`, **zero expansions**, and `no standable start near player`; replay failed rather than waiting for a stable landing.

This is an explicit clearance/navigation sequence. Water safety never activated during portal replay, and no automatic obstruction actions were inserted (`obstruction_actions_queued=0`). The previous finite-ray obstruction correction therefore was not the failing branch.

The required fixes differ from that correction: make clearance mining face independent, choose clearance viewpoints that do not depend on a block about to be removed when possible, and handle intended falling before requesting the next route. Recorded construction actions still have their ordered priors; clearance actions are separate generated actions and do not inherit them.

Source: `portal_action_log.clearanceLine()`, `portal_symbolic_plan.enrichProgram()`, `MotorProgramReplay.tickInteraction()`, `VoxelRoutePlanner.normalizeStart()`.

## Additional result and next work

Water bucket collection succeeded at 17:27:27.970 with `visible_source_fast_path_activations=1`, one use pulse, and inventory/held-item/source-removal evidence. That shortcut is connected and was used in this run.

Recommended order:

1. Reserve measurable planner work and bound/cache the repeated local visibility checks; retain the immediate current-crosshair check.
2. Connect intentional underwater resource travel to the existing managed breathing controller before ordinary safety takes over.
3. Reuse native excavation functions for directly executable local steps, with bounded A* fallback for obstructed or complicated geometry.
4. Remove unnecessary top-face requirements from clearance breaks and account for support removal/landing between clearance instructions.
5. Improve initial plant-covered resource acquisition and retain nearby patch work across transient stance failures.

These are proposals, not implementation or live validation of fixes.
