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
continuous random bearings, inspects skill applicability, prunes disliked
suffixes, and reopens a reserve of costly alternatives. Templates include direct
travel, surface approach then shaft descent, horizontal excavation and compound
stair/turn excavation. Some cardinal/radial proposals provide coverage; they do
not restrict headings. Templates are handwritten priors, not trained memory.

`ConceptWorld` and `ConceptProbe` are reused for observations and SURFACE/CAVE
activations. A separate `GrowEdge`/`GrowEdgeGenerator` adds directional RUN and
ASCENDING without changing legacy skill enums or planners. Only excavation
applicability reuses `SkillEdgeGenerator.connect`. No existing planner source is
edited. Hypothetical removals carry across a branch; later
floors cannot rely on removed support. Concept measurements describe the original
loaded geometry; V1 does not simulate new light/enclosure after hypothetical
excavation. No future fluid/gravity propagation or tool feasibility is promised.

The universal node rule is: a requested motor intent changes, OR any registered
concept has a significant activation update. `NodeBoundaryRule` iterates the full
activation vector; no concept whitelist, cost dominance filter, or SURFACE/CAVE
exception is permitted. The rule is also used during graph compaction, so a
boundary cannot disappear just because the heading stayed the same.

`ConceptModel` registers each V1 concept evaluator and its optional motor
association once. GOINGUP -> ASCENDING -> W + sprint + jump. Motor selection uses
active motor-associated concepts, independently of which concept dominates cost.
ASCENDING is the motor label; GOINGUP is its concept. These are explicit V1
connections, not trained neural weights. Future concepts register an evaluator
and optional motor link here; they need no changes in node-generation code.

`ConceptTrace` preserves the ordered perception samples and activation vectors.
It splits a proposal into macro phases when the same shared rule emits a boundary.
A valley can therefore produce RUN through descent, then ASCENDING from the low
point instead of one averaged ASCENDING connection. This applies to excavation
concept updates too. Same-motor concept checkpoints do not count as motor switches.
Pure flat travel with stable activations still has only source and target nodes.

Significant strength change is 0.30 relative to the last decision; onset is 0.20
and off is 0.10, with hysteresis. Small changes can accumulate to a significant
update. Motor function/bearing changes always create a boundary. Source and goal
are retained. Dense body-width checks apply only to excavation. There is no five-node/five-
edge route ceiling. Each branch still has bounded compute and memory: 96 active
prefixes, 192 reserved prefixes, 2400 attempts, 250000 observation units, and 600
BODY ticks (about 30 seconds at 20 TPS). Each tick gets a 4-ms slice and at most
three attempts. Interrupted checks are retried, not cached as unreachable.

V1 covers 128 blocks along each horizontal axis and 64 vertically from the
source. RUN is a directional waypoint hypothesis at variable height; ASCENDING
selects sprint + W + jump. Ordinary travel does not inspect clearance, floor,
body sweep, hazards, safe rises/descent, or whether every block can be traversed.
At most eight coarse perception samples describe surface-height trends and
concept boundaries. Raw loaded heightmap endpoints have no safety filter.
Recognized surface/cave travel and same-height concept transitions can propose
travel without a terrain feasibility certificate. Excavation retains its existing
applicability checks. These are preview labels; there is no motor executor in this
package. Search is
incomplete and does not prove optimality or that no route exists.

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
Physical work is 0.15 per distance unit plus hardness-based cost for unique edits.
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

The initial acceptance envelope is `8 + 0.75 * (traveled + remaining distance)`.
Reserve reopening expands the envelope, leaving all preference weights unchanged.
Very expensive but necessary away detours remain searchable. Complete valid goal
candidates are preserved and compared by their total cost even above that envelope.
State dominance retains position, incoming heading/skill, excavation-episode
context and predicted removals. Routes cannot revisit an identical ancestral
position in this limited V1. Shared corridor checks/observations are cached within
one session; no persistent learned route-pattern database is introduced.

## Animation, verification and logs

About five graph snapshots per second show muted candidate branches, green current
best, brief red rejected suffixes, cyan source and gold target. A goal is not
connected by an invented edge. Internal IDs persist as branches grow. A separate
`conceptgrow` renderer channel preserves old/default overlays. The OPERATOR-only
HUD shows route concept activations/costs and the most recent decision. The revised
`nodes_and_edges` renderer is needed for channel isolation; an old renderer can
ignore channels. `/segment clear` clears its ordinary/default layer.

After finding a goal, the search spends further ticks refining it, then verifies
observed perception and any cached excavation geometry against current world state in
small batches, including remeasuring concept evidence (up to 300 further ticks). Changed evidence produces `terrain_changed`, clears the graph,
and requires a fresh preview. This confirms observation consistency, not walkability or execution success.
World/disconnect changes cancel it. Budget exhaustion remains explicit. Final
progress retains the verified winner; stopping by command retains the last graph.

Each session writes timestamped `_conceptgrow_*.jsonl` under the configured path-
plan log directory. Frames include seed, session ID/revision, counters, costs,
selected steps with motor intents and perceived rise/descent, every concept's
activation/proposed cost/charged cost, the dominant concept, ordered
`concept_updates`, and node triggers with incoming/outgoing motor labels, sampled
active/reserve/pruned states and pruning explanations. Existing run logs are
preserved; older files used additive concept costs or averaged entire hillside
profiles. Ordered-update assessments are diagnostic (`charged_to_route=false`);
route costs come from the macro-phase step assessments, not the sum of observations.
The log path is included in telemetry. GUI/HUD progress describes candidate routes,
not the BODY's live SURFACE/CAVE activations or motor state.
