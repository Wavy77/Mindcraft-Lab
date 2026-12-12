# Conceptgrow V1

A separate stochastic, incremental **preview**. It never calls voxel A*, changes
live motor controls, cancels collection, or attacks/edits blocks. Existing `conceptplan`,
`macroplan`, `getto`, and `gettownodeslegacy` retain their behavior.

Command templates (replace x/y/z with a loaded destination **feet block**):

- `/andy conceptgrow(x,y,z)` starts/replaces an animated preview at Andy's current stance.
- `/andy conceptgrow(x,y,z,42)` records a reproducible proposal seed. The optional seed is a signed 32-bit integer.
- `/andy conceptgrowstop()` stops growth and retains the last preview.
- `/andy conceptgrowclear()` stops growth and clears only this preview's graph/HUD.

Coordinates are floored; this is not an ore/resource-block acquisition command.
The command acknowledges the preview start immediately. Search subsequently
publishes its own progress and final state. Andy is not moved by this system;
other tasks are not interrupted. Leaving the source stance stops this preview.

## Search and nodes

`ConceptGrowSearch` retains shared prefixes, samples goal-relative patterns and
continuous random bearings, and checks skill applicability. Templates cover direct
travel, surface approach with shaft descent, and excavation. Cardinal and radial
proposals seed coverage alongside continuous bearings.

`ConceptWorld` and `ConceptProbe` are reused for observations and SURFACE/CAVE
activations. A separate `GrowEdge`/`GrowEdgeGenerator` adds directional RUN and
ASCENDING without changing legacy skill enums or planners. Only excavation
applicability reuses `SkillEdgeGenerator.connect`. The voxel A* search is unchanged. Hypothetical removals and placements carry across a branch; later
floors cannot rely on removed support until it is placed again. Concept measurements describe the original
loaded geometry; V1 does not simulate new light/enclosure after hypothetical
excavation. No future fluid/gravity propagation or tool feasibility is promised.

`NodeBoundaryRule` creates a boundary when the requested motor or its intended
bearing changes. Graph compaction uses the same rule and retains the source and
goal. Perception samples feed concept evaluation throughout each segment.

`ConceptModel` registers each V1 concept evaluator and its optional motor
association once. GOINGUP -> ASCENDING -> W + sprint + jump. Motor selection uses
active motor-associated concepts, independently of which concept dominates cost.
ASCENDING is the motor label; GOINGUP is its concept. These are explicit V1
connections, not trained neural weights. Future concepts register an evaluator
and optional motor link here; they need no changes in node-generation code.

`ConceptTrace` preserves the ordered perception samples and activation vectors.
It splits a proposal into macro phases when the requested motor or bearing changes.
A valley can therefore produce RUN through descent, then ASCENDING from the low
point. A straight excavation proposal with the same motor and bearing stays
in one phase as concept activations change.

Travel and excavation share the existing body-corridor checks. There is no five-node/five-
edge route ceiling. A search has budgets of 2400 endpoint attempts, 240000
observation units (250000 hard sensor ceiling), and 600 BODY ticks (about 30 seconds
at 20 TPS). Each tick gets a 4-ms slice and at most three attempts. Interrupted
checks resume across ticks.

V1 covers 128 blocks along each horizontal axis and 64 vertically from the
source. RUN is a directional macro at variable height; ASCENDING selects sprint + W + jump.
The candidate uses one ordered terrain profile for concept activation and the body sweep. Intermediate
surface rises and local cave steps activate GOINGUP before the step even when both endpoints have the
same Y. These are observations, not per-block route nodes. The sweep reuses
`SkillEdgeGenerator.clearTravelBody`: blocked crossings enter existing excavation
applicability, and unbreakable/protected walls cannot remain RUN. Upward ledges beyond one block
need another motor. General arrival, floor/landing and descent policies remain separate.
Manual `conceptgrow` is still a preview; `ConceptApproachTrial` executes the same finalized
route through existing motors. `MotorAssociations` supplies one capability contract for preview,
standalone execution and live approaches; unwired skills and unsupported geometry are rejected
before route selection. Ordinary A* remains the live approach recovery when no usable route is found.
Search is incomplete and does not prove optimality or that no route exists.

## Directional motor contract

`run(target)` means face the horizontal target bearing and hold W.
`ascending(target)` means the same direction with W + sprint + jump held.
`TravelIntent` declares these controls and a tested future execution postcondition:
reach the horizontal waypoint region (radius 0.75), or pass its perpendicular
plane within 0.75 of the intended bearing. Y and intermediate block visits do not
determine travel completion. Stopping before arrival/passing is STALLED and requires
replanning, not success. Preview growth does not dispatch any of these controls.
GOINGUP activation requests ASCENDING through its registered association; measured upward-motion reinforcement
belongs to the later motor executor.

## Costs

`RouteConcepts` consists of ordinary functions returning activation, cost, and
reason. Costs are arbitrary V1 preference units, not calibrated execution time.
Physical work is 0.15 per distance unit plus hardness-based cost for unique edits and
one placement liability per uniquely removed required block. Restoration work is physical work;
it does not stack another concept penalty.
Every concept may co-activate. The dominant concept is the active concept proposing
the largest cost; stable declaration order resolves ties. Each edge charges only
that one concept cost: total = physical work + dominant concept cost. Costs from
other active concepts do not stack. JSON records all proposed costs/activations,
`dominant_concept`, and one nonzero `charged_cost`; the HUD sums charged costs.
Dominance is independent of raw activation magnitude, so SURFACE=1 cannot erase
an active excavation or OFFDIRECTION preference.
SURFACE/CAVE propose small nonnegative context penalties.
DOWNHILL and UPHILL activate from perceived descending/ascending travel; GOINGUP
activates from the ascent trend and requests ASCENDING through its motor association. Continuous episode length strengthens
activation as 1-exp(-length/12). Downhill proposes 0.01 per perceived downward Y,
uphill 0.02 per upward Y, and goingup 0.03 per upward Y. Pricing vertical trend
rather than the entire flat distance avoids an incentive to insert gratuitous
nodes around one height change. Concepts may co-activate, but distinct slope episodes are preserved as ordered
phases instead of being averaged across a whole hillside. DIGDOWN adds 0.1 per
vertical unit; its activation strengthens with descent and saturates at two Y levels.
DIGSIDE adds 2 per distance unit. TUNNELING adds 5 per unit for stair excavation or
an excavation episode that changes direction beyond one straight corridor; it
persists through the remainder of that digging episode. DIGSIDE and TUNNELING may co-activate; the dominant-cost policy prevents stacking.

OFFDIRECTION adds **24 per block of outward movement**, measured against 3D goal
distance along the segment, ignoring changes below 0.1 block. SWITCHMOTOR adds
1.5 for an actual skill-family change, independently of node creation. Concept
confidence contributes a small uncertainty penalty. Costs are nonnegative;
context cannot reward endless loops.

The scheduler orders eligible branch tips by virtual finish time. An expansion
advances that branch's time by its cost, with a minimum cost of 0.15 and extra
work charged for fresh observations. Coordinate branch cost is the prefix cost
plus 0.15 times remaining 3D distance. With equal observation work, a branch
costing ten times as much gets about one expansion per ten expansions of the
cheaper branch while both have proposals. New tips inherit their parent's
virtual time at creation. Expensive tips stay eligible within the shared
planning budget.
State dominance retains position, incoming heading/skill, excavation-episode
context and predicted removals. Routes cannot revisit an identical ancestral
position in this limited V1. Shared corridor checks/observations are cached within
one session; no persistent learned route-pattern database is introduced.

## Animation, verification and logs

About five graph snapshots per second show muted candidate branches, the green
current best, the cyan source and the gold target. The slow preview and search
journal show rejected proposals as they are assessed. Internal IDs persist as
branches grow. A separate
`conceptgrow` renderer channel preserves old/default overlays. The OPERATOR-only
HUD shows route concept activations/costs and the most recent decision. The revised
`nodes_and_edges` renderer is needed for channel isolation; an old renderer can
ignore channels. `/segment clear` clears its ordinary/default layer.

Every coordinate diffuser selects the first feasible route to its target and
starts terrain verification immediately. The journal records the selected
route and the last completed proposal. Earlier rejected proposals and explored
prefixes remain available in the journal. There is no route optimality claim.

When the target differs in height, the exact coordinate is still checked
first. Supported adjacent steps and a short same-column descent can then move
ahead of the flat proposals when they reduce 3D goal distance. Their corridor
and motor checks remain part of the normal edge assessment.

An upward final travel interval needs actual supporting terrain under its requested
endpoint. Endpoint Y alone cannot create ascent evidence; short/tall grass cannot
provide support. Solid grass-block steps still activate GOINGUP/ASCENDING. Coordinates
are not silently snapped to another goal. Intermediate surface sampling and downhill
travel retain their existing behavior.

The search then verifies
observed perception and cached body/excavation geometry against current world state in
small batches, including remeasuring concept evidence (up to 300 further ticks). Changed evidence produces `terrain_changed`, clears the graph,
and requires a fresh preview. This confirms observation consistency, not walkability or execution success.
World/disconnect changes cancel it. Budget exhaustion remains explicit. Final
progress retains the verified winner; stopping by command retains the last graph.

Each session writes timestamped `_conceptgrow_*.jsonl` under the configured path-
plan log directory. Frames include seed, session ID/revision, counters, costs,
selected steps with motor intents and perceived rise/descent, every concept's
activation/proposed cost/charged cost, the dominant concept, ordered
`concept_updates`, and node triggers with incoming/outgoing motor labels. Active
branches record their expansion cost and virtual finish time. Ordered-update assessments are diagnostic (`charged_to_route=false`);
route costs come from the macro-phase step assessments, not the sum of observations.
The log path is included in telemetry. GUI/HUD progress describes candidate routes,
not the BODY's live SURFACE/CAVE activations or motor state.

## Diffuser eye stream

Every native conceptgrow search uses the same `EyeRayPerception` 7×7 first-hit
sensor as live Andy. A diffuser tip has an eye position, continuous yaw/pitch,
fixed request projection, an independent observation clock and immutable temporal
concept state. Children inherit their own parent state; siblings cannot exchange
activations. Moving samples retain the macro bearing rather than alternating
between cardinal/diagonal directions as the voxel profile is rounded.

SURFACE/CAVE, LOG/LEAVES/WATER and registered spatial predicates consume these
sampled views. Goal distance, predicted motor changes and excavation remain
explicit non-visual concept inputs. Raw observations are cached by exact pose,
projection and predicted removals/placements, while temporal states are branch-local.
Perception advances at intermediate skill poses too; it is not limited to rendered
route endpoints. Coordinate observation intervals use a deterministic virtual clock (at least
500 ms); named-concept discovery estimates actual sample travel at 4.3 blocks/second. Renderer delay
does not change this clock or mix branches. This predicts observations; it does not
claim an exact physics replay or a real visit to the hypothetical position.

Only motor or significant concept changes create route boundaries. Slow preview
marks its moving cursor as `diffuser_tip`, distinct from `route_boundary` markers.
`diffuser_perception_sample` journal rows include source sample ID, owning prefix,
pose and virtual time; `diffuser_raw_view` stores each ray snapshot once by source ID.
Snapshots expose `perception_samples`, `diffuser` and the perception policy. Terrain
verification for coordinate previews rechecks cached views as well as geometry;
named-concept discovery has no post-search validation. Sampling spends the existing
cooperative slice/observation budget, retaining completed observations across retries.
Interrupted proposals do not consume endpoint-attempt credits.

Whenever goal-free concept navigation chooses a destination (including TREE,
LAVA_POOL and the `walktotree` alias), the journal worker exports the selected
observer's exact final sample beside that session's JSONL:
`<journal-stem>_selected_<CONCEPT>_view.png` and `.json`. The PNG is a labelled
7×7 material-colour diagram of the 49 recorded rays, not an RGB framebuffer
capture. It preserves ray order and distinguishes unknown rays from known misses.
Labels show block/fluid identities, hit coordinates/distance, eye pose, concept
activation/threshold and qualifying-candidate count. The JSON retains the full
sample, branch activation state, route ID, seed and selection policy. No new world
sampling occurs to create this evidence. These are selection-time hypothetical
observations, not actual-arrival screenshots.

`concept_destination_selected` and the final task status link both files through
`selected_view_artifact`. Rendering and disk I/O run on the bounded journal writer,
and an image-export failure does not cancel navigation or discard its JSONL.
Runs that never choose a destination have no selected-view image.

At concept destination selection the search also freezes its observation/decision
archive to `<journal-stem>_diffusers.json`. This includes sampled intermediate and
later rejected/pruned viewpoints, branch-local visual activations, available route
concept assessments/motor requests, prefixes and recorded candidate decisions.
Selection-time evidence is never overwritten by execution, recovery, terrain
changes or the next duty. `latest_frozen_diffusers.json` points to the default run;
older session archives remain alongside their journals.

`/andy diffuserimage(x,y,z)` queries the latest frozen run by feet-block coordinate.
The typo alias `diffsuerimage` is accepted. Every recorded viewpoint/history at that
coordinate is exported as a labelled PNG plus JSON, with paginated contact sheets
and a combined inspection report. Files use `<archive-stem>_inspect_<x>_<y>_<z>_...`.
The report distinguishes selected, qualified-but-not-drawn, superseded, insufficient
coverage, low activation and intermediate observations; recorded proposal decisions
provide route rejection/pruning context without inventing unobserved reasons.
Coordinates without observations return `not_sampled`; inspection never recasts rays.
The operator highlights the coordinate and associated frozen prefixes through the
separate `diffuser_inspection` renderer channel, leaving the route HUD/overlay alone.
Image generation runs off-thread; the command does not start/cancel a duty, trajectory,
search or motor. Inspection works after task completion and process restart using
the persisted latest-run pointer. Runs recorded before this archive feature need a
new discovery run; their selected-view export alone cannot reconstruct every branch.

Concept destinations retain the qualifying viewing pose, including a useful look
from an existing tip without an invented movement edge. On arrival, the native
adapter turns to the selected yaw/pitch and requires fresh real-eye evidence for
the concept before reporting success. Motors remain native and no voxel A* is added.

## Numeric getto feet navigation

Numeric `getto(x,y,z)` uses the same standalone concept search/executor and
publishes the route graph, with task name `getto` and a correlated request ID.
The goal is the supplied feet block for every target material, including ores
and gravel. No collector, resource stance or nearby-block acquisition is invoked.
The final settlement uses the horizontal block center, 0.2-block radius and the
existing feet-Y tolerance; success reports `feet_destination_reached`.
`gettownodes` remains a block-approach command and can stop at a nearby stance.
Named-concept getto and its frozen diffuser archives retain their separate lifecycle.

## Direct execution tests

`/andy conceptgrowto(x,y,z)` (template) grows a route using the same search as the
preview, then executes its selected macro phases. An optional fourth integer is
its seed: `/andy conceptgrowto(x,y,z,42)`. Coordinates identify the destination
feet block; arrival uses its horizontal center, without requiring an integer
block corner. No resource search, stance selection, or resource mining follows.

`/andy conceptgrowexecute()` transfers the current finalized `conceptgrow(...)`
preview itself to the executor. Wait for the preview to finish first. The source
block and world must still match; its previously observed terrain/concepts are
revalidated before any motor is called. A changed source is rejected, and changed
evidence fails explicitly. It does not choose a replacement initial route.

Both commands reuse the existing RUN/ASCENDING, planned DIG_DOWN, and cardinal
DIG_SIDE bridge. Unwired motor skills are reported explicitly. They have no voxel
fallback; ordinary resource-routing recovery policy is unchanged. Execution can
use up to two concept replans after displacement or a stalled segment, with failed
segments avoided. `/andy stop` cancels execution and releases its motor inputs;
`conceptgrowstop()` and `conceptgrowclear()` remain preview controls.

The existing graph/HUD displays execution through the concept_approach channel.
Correlated `conceptgrow_navigation` task status waits for real success/failure,
not preview acknowledgement. Movement trajectories use ordinary run recording.
Per-duty `<UTC>_conceptgrow_navigation_<id>.jsonl` journals in the configured
path-plan log directory contain planning frames, the finalized route, motor
requests/calls/completions, replans and outcomes. Real-world arrival still needs
live Minecraft testing; compilation and synthetic worlds do not prove that.

## Slow exploration display

`slowconcept` uses the same search and preview lifecycle, with a separate presentation
clock. `SlowConceptPlayback` consumes actual ordered `ConceptTrace` observations and
branch decisions. Each real search batch waits until its observations have been shown,
at 350 ms per frame. Search ticks, proposal selection, motor capability checks and cost
policy are unchanged. Normal preview and execution do not subscribe to the observer.

Each frame includes `display_mode=slowconcept`, the current `exploration` vector,
requested motor/controls, candidate prefix, boundary triggers, availability and decision
reason. The graph highlights only the explored prefix up to that observation; it does
not expose a newly found winner before its observations are presented. The HUD reads
this vector directly rather than aggregating strengths from the best route. Future
concept names and observed motor names are included automatically. Motors are not
dispatched. Final world validation runs at the ordinary cooperative rate.

The shared preview stop/clear lifecycle discards pending observations; stop freezes
the exact displayed frame. Leaving the source/world cancels the preview. Snapshot
logs use `_slowconcept_`; the search journal identifies `slowconcept_preview` and
records `exploration_presented` separately from source-time concept updates.


## Goal-free concept destinations

The retained named-goal diffuser uses the 7×7 eye sensor and branch-local
evidence to find an unedited, usable travel prefix. Current named navigation
commands use actual-body steering, as described in BOT_COMMANDS.md.

`ConceptField` computes CLOSE from related evidence in the current perception
field, not distance to one remembered block. It reuses `ViewEvidence` hit
classification and the shared `SpatialConcept` weights. Legacy LOG/LEAVES
presence flags and global TREE recognition are unchanged. For concepts whose
semantic provider already measures context (e.g. connected lava area/breadth),
that existing perceptual activation weights related source hits; no new scan is
introduced.

At most 49 unique visible hits contribute. Nearby hits are joined into rough
regions using the descriptor's `region_link_distance` (3 blocks). Each unique
hit contributes semantic weight, smooth distance locality and observed ray
coverage. The locality scale is 3 blocks, with falloff `1/(1+(distance/scale)^4)`.
Projected coverage weights each hit between 0.5 and 1.0. Within each region,
activation is `viewCoverage * (1-exp(-evidenceGain*sumContributions))`; gains are
2 for TREE and 3 for LAVA_POOL. All parameters live in the shared registry.
These are explicit V1 evidence functions, not trained weights. Region association
is approximate: touching canopies can merge; hidden tree identity is not inferred.
Only the strongest region supplies this front's CLOSE; unrelated regions do not
add together. Reobserving a view does not accumulate activation indefinitely.

CLOSE uses current evidence and must reach the shared completion threshold
(TREE 0.45, LAVA_POOL 0.60), with at least the configured coverage (0.60).
Remembered regions can guide exploration during occlusion but cannot complete a
goal. There is no additional raw-TREE recognition threshold, trunk-face/range
gate or lava interaction-stance gate for named navigation. Actual mining, bucket
use and placement retain their own action-specific readiness requirements.
Planning and physical arrival confirmation both call the same field evaluator.

`ConceptAttention` compares field activation along a branch to estimate OFF.
Increasing evidence remains progress even after passing an old leaf coordinate.
An occluded sample or a change of attended region is uncertain rather than OFF.
Confident deterioration and sustained nonprogress while moving propose bounded
suppression. Existing cost accounting charges `24 * OFF * intervalDistance` as
one nonnegative concept preference. Front priority is accumulated route cost
plus `24*(1-CLOSE) + 24*OFF`; no negative rewards permit cheap loops.

Named-goal branches use the same cost-weighted scheduler with the attention
penalty above. Visible regions warm-start proposal bearings. With no observed
lead, seeded radial proposals provide coverage. All corridors pass the body
and support checks.

Named search uses seeded visual refreshes roughly every 2-4 blocks or 500-1000
virtual milliseconds, plus endpoint, elevation, turn and motor-change samples.
It stops at the first sampled usable prefix reaching CLOSE's threshold. That
prefix becomes ready immediately: zero extra proposals, no post-search world
validation. `prepareForExecution` preserves its ready state. Coordinate previews
retain their existing verification policy. The executor confirms the same field
from its real arrived view, not a remembered hypothetical score.

## Cooperative proposal processing

`ProposalJob` retains one stable ID, parent, destination, endpoint, checked edges
and edge cursor across tick slices. Each `EdgeWork` retains spacing, perception,
source eligibility, concept intervals, branch allocation, logging and final
eligibility/commit stages. `DiffuserPerception.Cursor` preserves the last sampled
pose, virtual clock and branch state. `ConceptTrace.Cursor` preserves completed
intervals, node-boundary history and grouped phase scores. An unfinished corridor
stage reuses the existing per-cell observation cache. Completed stages are not
rerun; a yield neither rewinds the parent cursor nor refunds/recounts an attempt.
Proposal generation uses a deterministic per-parent seed on retries.

A pending job resumes before the scheduler selects another proposal. Status
exposes the job's stage, sample, interval and candidate cursors, and resume count.
`proposal_started` and `proposal_completed` pair stable IDs and record scheduler
cost, virtual finish, and observation work. Budget exhaustion reports the search
limit.

Raw views are written once as `diffuser_raw_view`; distinct branch history
samples refer to `source_sample_id`. Each actual observer state, interval update
and branch assessment is logged once. Named frozen archives store `raw_views`
and per-observation `view_ref`; inspection resolves these without querying the
world and still reads old inline-view archives. Selected-view exports remain
self-contained. Tests cover interruption during sampling, interval scoring and
eligibility, plus recorded far/near views from the failed run. These checks are
not live-world arrival proof.

## Frozen exploration and blue markers

During growth, muted blue paths are active candidate prefixes; cyan marks the
source. When a named concept destination or standalone coordinate route is chosen,
every recorded diffuser feet position is frozen on the separate
`diffuser_exploration` renderer channel. These blue observation markers are not
motor waypoints. Multiple headings/history states at the same coordinate share a
marker; `diffuserimage` exports all their recorded 7x7 views. The winning route
continues to use the existing route layer and motor sequence.

The archive stores this graph alongside its observations. It remains visible through
selection, execution and route-layer clearing; explicit concept-preview clear also
clears the frozen display. A later selected exploration replaces this layer.
Inspection restores the graph from disk, including for older archives that lack a
prebuilt graph. Unsampled proposal geometry is not presented as an inspectable
blue observation, and inspection never resamples the live world. Automatic
resource-stance feasibility queries do not replace the latest standalone archive.
