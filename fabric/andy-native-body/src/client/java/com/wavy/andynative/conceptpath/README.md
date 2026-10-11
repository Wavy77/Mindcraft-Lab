# Concept pathfinding V1

An independent **preview-only** testing system. `/andy conceptplan(x,y,z)` prints
the selected coordinates, hypothetical SURFACE/CAVE values and skill commands,
and renders the plan using the optional operator `nodes_and_edges` mod. It never
submits controls, cancels a duty, mines a block or calls voxel A*. Coordinates
mean destination **feet blocks**, like `macroplan`; decimal coordinates are
floored. This is separate from the resource-block contract of `getto`.

The six planning pieces are `ConceptProbe`, `ConceptRegionBuilder`,
`ConceptNodeGenerator`, `SkillEdgeGenerator`, `MacroCostModel` and
`ConceptPathPlanner`. `ConceptWorld` is the replaceable observation boundary;
`MinecraftConceptWorld` is the V1 privileged, read-only loaded-world provider.
`ConceptPlan` owns result/chat/renderer serialization.

## Evidence and regions

SURFACE and CAVE are fields at hypothetical positions, not two hardcoded path
nodes. The adapter reuses `LocalEnvironmentPerception.measure` without changing
its live sampler or cache. `ConceptProbe` matches the pure JS SURFACE/CAVE scoring
coefficients, using raw values rather than the live observer's temporal smoothing.
The observer, HUD and normal collection/navigation behavior are unchanged.

Nearby samples with the same dominant concept and activation difference at most
0.18 become coarse evidence regions. A region does **not** promise connectivity:
skill edges independently inspect body clearance, known dry terrain and floors.
Confidence below 0.6 is not sufficient for a node/edge. Only the overworld is
supported because V1 uses its existing surface/cave evidence measurements.

## Sparse planning

Up to 40 endpoint probes come from start/goal projections, their heightmap
surfaces, radial stair exits including the actual target bearing, and seven
intermediate samples toward the goal. These are candidates; only the selected
plan is drawn. Small fluctuations do not create nodes along a stable run. A
substantial dominant-concept change (activation difference at least 0.3) limits a
RUN edge near that boundary; up to three additional probes refine it. Collision
and concept evidence samples never become one-block search nodes.

The bounded beam keeps up to six partial plans and up to eight successors per
state, retaining alternative concept strategies. Maximum depth is **five edges**
(six nodes, commonly three or four); maximum expansion is 64 states and 512 skill
edge checks. Coordinates are bounded to 96 blocks horizontally and 48 vertically
from start. A cached observation budget of 40,000 units (with conservative feature
measurement charges) and a 150-ms BODY wall-time limit bound world inspection.
Budget exhaustion does not prove there is no route. If a valid plan has already
been found, it is retained and the result/chat explicitly reports the search limit.
Beam search does not prove optimality or completeness.

All horizontal corridors use a continuous 0.62-block-wide sweep at **any bearing**;
there is no X-then-Z or 45-degree restriction. Stairs can likewise have unequal
X/Z components. This V1 models a stair as one Y level per dominant horizontal
cell; travel and a short rise/descent are separate skills rather than one giant
shallow excavation. Corridors require full dry support and may be unavailable
around obstacles that require candidates outside this sparse graph.

## Skill models and scope

RUN is allowed through clear surface or cave corridors. DIG_SIDE opens a
supported horizontal corridor. DIG_STAIR_UP/DOWN inspect the body arc, mineable
cells and each retained stair floor. DIG_DOWN inspects a whole same-column descent
to a stable landing: two cap blocks followed by up to three consecutive air cells
can be one edge, with no floating intermediate node. A prior edge's removals
cannot invalidate a later edge's required floors.

Prices use 0.1 per RUN distance unit, 2 per DIG_DOWN/DIG_SIDE unit, and 2.5 per
stair distance unit, plus observed excavation liability, concept suitability,
confidence and boundary penalties. They are estimates, not execution timings.
The Minecraft adapter excludes fluids, hazards, unbreakable blocks, block entities
and gravity-block excavation. Static preview checks do not promise tool availability
or the result of future block updates.

DIG_UP, SWIM and PLACE are reserved skill names but have no V1 applicability
adapter. All commands in returned edges are **planning labels**, with
`adapter=preview_only`. Execution, receding-horizon control, tool/inventory policy,
vision/memory probes and additional concepts are outside this pass. The existing
A*, `macroplan`, `getto` and collection pipelines are not redirected to this module.

## Useful fixtures

- Forty-block level travel at a shallow angle: two nodes and one RUN.
- An open underground corridor: two CAVE nodes and one RUN.
- A two-dirt cap above a safe shaft: RUN to entry, one DIG_DOWN to landing.
- A long buried destination: DIG_STAIR_UP, surface RUN, DIG_DOWN when cheaper
  than a long tunnel in the probed graph.
- A substantial surface/cave boundary: a node near the transition; small noise
  stays within one edge.

Tests also cover player-width corner obstruction, unsupported/unknown landings,
long falls, low concept coverage, budgets, no mutation and preview-only command
dispatch. Normal planner source checksums can be compared before/after this work.
