# Concept Grid

For side-view block physics and seeded challenges, see the [Physical Diffuser](physical/README.md).

A local 15×15 smoke-test environment for concept-conditioned exploration and completion. It needs JDK 21+; the viewer uses a browser. It does not load Minecraft, contact BODY, call an LLM, fetch packages, or use a CDN. The simulator and regression suite use only the Java standard library.

Double-click **Open Concept Grid.command** in this folder to start/reopen the viewer at <http://127.0.0.1:8773>. Alternatively, from any directory:

```sh
sh "/Users/wavy/Documents/Internshit/Mindcraft/mindcraft-native-andy/tools/concept-grid/run.sh" serve
```

Run the deterministic suite:

```sh
sh "/Users/wavy/Documents/Internshit/Mindcraft/mindcraft-native-andy/tools/concept-grid/run.sh" test
```

`npm run concept-grid` and `npm run test:concept-grid` are aliases from the repository root. Native Gradle `test` also depends on `conceptGridSmoke`, so changes to the native goal policy run against this grid automatically. No Minecraft client is launched by these tests.

## Observation contract

- The blue agent occupies one open cell. Its heading is east, south, west, or north.
- Vision is a **1×15 vector**, with rays spread uniformly across 90°. Exact 2D cell traversal stops rays at opaque walls and the board boundary, including diagonal corner contact.
- Gaussian density is sampled at intervals of 0.125 cell along each visible ray, to a maximum of 15 cells. A blob has amplitude `a`, center `(cx,cy)`, and width `sigma`; density is `a exp(-r² / (2 sigma²))`, truncated at `3 sigma`. Overlapping blobs combine by maximum, not sum.
- A ray response is `max_visible_sample(density / (1 + range² / 16))`; responses below 0.002 become zero. Range is distance along the ray to a sampled point, not distance to an object's center.
- **TREE activation is one scalar**, the arithmetic mean of the 15 responses. It is specific to the grid's Gaussian recognition model. Changing the blob shape changes this activation sequence while preserving the semantic name TREE.
- The agent's policy receives observations and bounds of sampled visible evidence. It is not given a blob center, object ID, a target bearing, or a target distance. The sensor and renderer alone access blob definitions. Traversability queries supply the grid's local geometry.
- The selected scalar is also this environment's local evidence for CLOSE. Completion requires current evidence, confidence ≥ 0.6, and CLOSE ≥ 0.45. TREE memory can remain positive after evidence disappears, but cannot complete the goal.

Green bands on the board render Gaussian **world density**. They are not a precomputed navigation or completion field. The grid viewer is an overhead observer; the simulated agent only receives the ray observations.

## OFF exploration policy (default)

The default mode uses `conceptcore/ExplorationPolicy.java`, which also drives Andy's
named getto/geto navigation. Its sequence is:

1. An active applicable immediate instruction keeps priority until its finite step finishes.
2. With no instruction, OFF ≥ 0.65, increasing OFF, stalled evidence, or blocked forward geometry starts a same-position vision scan.
3. A safe scanned direction must contain current concept activation and reduce OFF by at least 0.03 from the frozen pre-scan baseline to be selected for following.
4. Otherwise choose randomly among the least-visited safe neighbors and walk one to three local steps, checking geometry before each move.
5. Turn/move, observe again, and finish only from actual fresh CLOSE.

The grid physically rotates the blue agent at its current cell through four cardinal
headings. All exploration frames have `probe == agent`; no future-cell views are used.
Minecraft uses eight headings and waits for new aligned real-camera samples. The
shared pure decision policy receives only scalar activations, OFF, and safe direction
metadata. It contains no blob position, Minecraft block recognition, or world lookup.

The grid stops after 2,400 policy operations when evidence remains insufficient.
`budget_exhausted` is a bounded failure, not proof that a concept is absent. The
legacy **Frontier baseline** mode remains available for comparing hypothetical search.
The following description of frontier branches applies to that baseline.

Placement regressions include six blob/agent layouts, four initial headings, five
seeds (120 runs), and nine additional fixtures. The fixed matrix covers Gaussian
widths 0.5–2.0, multiple board regions, and different starting distances. Results,
including all failures, are retained in `build/exploration-results.json`.

## Shared code and scope

The standalone build compiles the actual production sources in `conceptcore`, including `ExplorationPolicy.java` and:

`fabric/andy-native-body/src/client/java/com/wavy/andynative/conceptcore/ConceptGoalPolicy.java`

The following native code delegates to it:

| Native caller | Shared behavior exercised in the grid |
| --- | --- |
| `ConceptAttention` | Confidence decay, current CLOSE, same-region progress, stalling, completion threshold, priority penalty |
| `OffConcept` | OFF from related evidence, CLOSE, regression, and movement-dependent stalling |
| `DiffuserPerception` | Latched recognition memory and temporal smoothing primitives |
| `ConceptGrowSearch.selectParent` | Stable priority sorting and seeded exploration/exploitation selection |

The grid's TREE memory uses the shared latch; smoothing is available to future recognition adapters. The grid does **not** copy Minecraft's block recognition, `ConceptField` clustering, or tree geometry into fake logs/leaves. The native field recognizer is unchanged.

The shared `AlignmentPolicy` is also compiled here. `GridCellAlignment` derives
an angular correction only from contiguous support in the 1×15 observed response
vector, and uses the native OFF composition/deadband/interrupt rule. Grid smoke
tests cover left/right symmetry, unchanged recognition, and interruption priority.
The main grid simulator keeps its existing discrete navigation for comparison;
this adapter test is not a 7×7 Minecraft motor or continuous-corridor simulation.

`GridSimulation` provides a reduced finite grid adapter: forward one cell and turn 90°, branch-local observations and clocks, travel/turn costs of 0.15/0.10, and a frontier scored by prefix cost plus the shared attention penalty. Native skill proposal generation, terrain costs, 3D motors, and the entire `ConceptGrowSearch` orchestration are not run in this standalone harness. This is a regression test of the shared concept goal policy, not full Minecraft navigation equivalence. OFFDIRECTION has no coordinate goal in this named-concept experiment; height-dependent concepts need another terrain adapter.

The grid keeps the cheapest known prefix per `(x,y,heading)` and limits search to 3,600 expansions. This finite-state simplification does not preserve every possible history at one pose. It can intentionally return `budget_exhausted`, and should not be used as a completeness proof for Minecraft. Exhaustion means only that this finite grid search found no qualifying view.

Hypothetical views stay on their own immutable branches. After a candidate is selected, the real grid agent executes the route and resamples. A hypothetical completion never directly becomes actual success. The disappear-after-planning fixture verifies this boundary.

## Viewer

Choose a preset and seed, then **Run getto(TREE)**. The exploration mode replays actual camera turns, follow decisions, random steps, and confirmation. The frontier baseline can replay all search hypotheses or filter to actual agent observations. A dashed outline marks the hypothetical pose; the filled blue cell remains at the real agent. The activation chart follows the selected branch's ancestry, so unrelated sibling hypotheses are not plotted as one temporal sequence. Branch time is virtual time along that branch.

Use the edit selector to place the agent, add Gaussian trees, toggle walls, or erase an object at its center cell. Change the heading and Gaussian width, then run again. Export saves the full layout, seed, ray vectors, scalar activations, branch/parent IDs, route, and actual confirmation frames as JSON. Exports reproduce a layout through its recorded parameters; the viewer currently exports traces but does not import them.

## Regressions

Nine fixtures in both policy modes cover visible, behind-agent, detour, two-tree, fully occluded, absent, disappeared, already-close, and narrower-Gaussian cases. Tests also cover:

- replay determinism and identical results across cooperative operation budgets;
- 20 seeds across the five approach/exploration fixtures;
- a 15-value sensor vector and finite scalar TREE values;
- no wall penetration, opaque occlusion, and diagonal corner occlusion;
- rising activation, regressing evidence, movement without progress, and stationary observation;
- missing/low-confidence evidence, stale memory, and independent sibling histories;
- zero-operation budgets, cancellation, and fresh confirmation of a zero-length route.

To add a world regression, add its layout and expected terminal state to `Scenarios`, include its ID in `IDS`, and add any scenario-specific invariants to `GridSmokeTest`. To test a new temporal rule independently of geometry, feed a scalar sequence into `ConceptGoalPolicy.observe` in `GridSmokeTest`.

Optional browser verification uses the existing local Chrome installation and Node 20's experimental WebSocket flag. It checks editing, playback, hypothesis/agent separation, export, and mobile layout; the simulator itself does not require Node or Chrome. Evidence is written under `verification/concept-grid/`.
