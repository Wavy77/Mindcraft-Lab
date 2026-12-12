# Plan: attributed view cells, spatial evidence, and goal alignment

Status: implemented and automatically verified on November 12, 2026
(America/Los_Angeles), after Git backup `750f901`. The original planning scope
below is retained. Implementation and validation limits are recorded in
`verification/place-cell-alignment/REPORT.md`; a new in-world comparison remains
unperformed.

## Agreed interpretation

When the crosshair is misaligned with currently visible evidence supporting the
active goal, increase goal-relative OFF. Keep TREE and other recognition
activations evidence-based. Misalignment does not increase every concept.
Safety and an applicable motor instruction can temporarily own gaze/movement;
a forced task look should not count as voluntary goal misalignment.

## What exists now

- `EyeRayPerception` retains 49 ray directions, hit points, first-hit block
  coordinates, and a deduplicated block table. Array index determines row and
  column. The odd 7×7 grid includes a central ray.
- `ViewEvidence` collapses raw LOG/LEAVES recognition into whole-view presence
  flags. A visible log yields LOG=0.65; visible leaves yield LEAVES=0.65. TREE's
  fixed rule combines 0.35×LOG and 0.40×LEAVES, rounded per contribution.
  Current raw outputs are therefore about 0, 0.227, 0.260, or 0.487 before any
  owner-specific temporal processing. There is no trained visual neural network.
- `ConceptField` already computes per-block weighted evidence, groups nearby
  related blocks into regions, and publishes the strongest region's blocks and
  center. CLOSE also depends on range, coverage and bounded aggregation.
- Current steering does not consume a per-cell contribution map. The current
  working copy uses actual head-turn scans, OFF improvement and exploration;
  following still rounds heading to adjacent grid offsets and aims at block
  centers. This code has changed since the earlier audited eight-heading run.
- `ConceptGoalPolicy` and `ExplorationPolicy` are shared with the standalone
  concept grid. That grid has a 1×15 Gaussian ray vector, not Minecraft's 7×7
  block recognizer, and must retain that distinction.

## Representation

Keep two linked identities:

1. A **view cell** is a row/column slot for this observation. A different world
   block can enter that slot as Andy turns.
2. A **spatial evidence cell** identifies a world block observed by one or more
   view cells. Scope its identity to world session, dimension and block position.
   Its location comes from the observed hit, not an unseen target lookup.

Each observation should expose view cell ID, ray direction, actual hit point,
world cell ID, observed features, confidence/validity, timestamp, and signed
concept support. A world block can support several concepts. Many rays may hit
the same block; merging them must not manufacture independent evidence copies.
Repeated observations must not indefinitely inflate recognition or CLOSE.

For TREE, preserve the trace `view cell → observed LOG/LEAVES support → TREE`.
For aggregate/context concepts, keep support sets or context links as well as
single-cell links. A cave, for example, need not be localized to one special block.
Goal alignment is only meaningful for concepts with a localized spatial target.

## Proposed data flow

49 observed view cells → features per observed world cell → shared concept
associations → per-concept contribution map and recognition → one attended goal
region → supported aim point / bearing → gaze and local walking.

The same attended evidence continues to produce CLOSE. Bearing error contributes
to OFF separately from recognition. The neural-style connection pattern can be
represented with a shared per-cell feature-to-concept layer plus a bounded
pooling/relationship layer. Initially its weights should be explicit existing
rules; learning is a later experiment using this same interface.

Contribution terminology must be honest. The existing presence detector and
bounded nonlinear pooling do not have a unique additive causal attribution.
Publish actual support weights and the pooling operation. If scalar activation
is allocated back to cells for a heatmap, label it as an allocation convention.
An optional remove-one-world-cell replay can measure marginal effects without
extra world queries; duplicate or redundant support may have zero marginal
change while still being useful steering evidence.

## Stage A: attribution with unchanged behavior

Expose support/attribution from the current sensor and concept field without
changing TREE, CLOSE, OFF or navigation. Keep exact raw recognition and current
completion thresholds. Start with TREE, LOG and LEAVES end to end, with a generic
contract other spatial concepts can implement.

Display a 7×7 map showing observed type and contribution to the selected concept.
Clicking a cell should show its hit, linked world cell, contributing features,
positive/inhibitory associations and attended-region membership. Selecting TREE
should illuminate all supporting cells together.

This stage establishes whether the attribution is faithful before using it for
control. Do not simultaneously replace the recognizer with a trained network or
sum every cell into a new score: either change would confound the steering test.

## Stage B: goal region and continuous alignment

Choose one observed goal region before computing its bearing. Never average
separate trees into a point between them. Preserve region identity across frames
by overlapping spatial support. Retain it while usable; switch only after loss
of confidence or a persistent, materially better alternative. The margin and
persistence duration are experimental parameters, not established constants.

Compute a confidence-weighted bearing from supported hit directions, and choose
an actual supported aim point near that bearing. A short angular deadband and
bounded temporal stabilization should prevent ray-boundary flicker. Stabilize
target selection and steering, not the factual recognition signal. Do not store
a screen row/column as a persistent target.

Use actual ray geometry/camera projection, rather than treating all grid steps
as equal angular increments. Track both yaw and pitch errors for gaze. Walking
uses the horizontal component, so looking at elevated foliage does not turn a
TREE approach into an attempt to walk upward into the canopy.

An initial bounded alignment term can be expressed as:

    alignment_OFF = confidence × bounded_angular_error
    OFF = 1 - (1 - existing_OFF) × (1 - alignment_gain × alignment_OFF)

Confidence and alignment gain lie in [0,1]. The angular deadband, saturation
angle and gain are tunable hypotheses. This guarantees alignment adds a bounded
penalty without changing recognition. When supporting evidence is missing or
stale, alignment is unavailable; existing absence/stall/exploration behavior
handles the situation instead of inventing a direction.

While evidence is usable, aim toward its continuous bearing and apply forward
movement only when sufficiently aligned and the next short body corridor is
safe. Flat-ground following must not snap back to cardinal/diagonal block-center
waypoints. Keep collision, headroom, support, step-height and water checks.
Obstacles can still require turns; a straight visual bearing is not a route
through a wall. On evidence loss or an unusable corridor, use the current actual
scan/exploration machinery rather than adding hypothetical diffusers.

An active safety maneuver or applicable motor owns controls first. If it needs
a different view, suspend this alignment penalty and resume with fresh evidence
when it yields. Do not override the motor or weaken its safety signal.

CLOSE remains a fresh regional threshold with the existing coverage contract.
Alignment must neither fabricate proximity nor become an unrequested additional
completion condition. A remembered target may guide reacquisition briefly, but
cannot satisfy completion.

## Stage C: controlled tests

First replay captured observations and use synthetic ray fixtures without moving
Minecraft. Then test the shared alignment mathematics in the reduced concept
grid with an explicit sensor adapter. A 1×15 grid pass is evidence for that
adapter and policy, not proof of 7×7 Minecraft behavior.

Required fixtures:

- Identical visible TREE evidence left, centered and right: recognition stays
  the same; yaw correction changes sign; misalignment OFF increases with error.
- Rotate in place around the same visible blocks: screen slots change while
  spatial identities remain coherent. Turning alone cannot manufacture CLOSE.
- Several rays hitting one block: deduplication and attribution remain honest.
- A target crossing a ray boundary: no large heading reversal from a tiny score
  perturbation; recognition is not artificially smoothed to hide it.
- Two trees: select one region, maintain commitment, and avoid steering into the
  empty gap between trees.
- A leaf-heavy canopy and elevated logs: correct gaze plus horizontal travel;
  no requirement to find an independent mining-ready trunk.
- Occluded, disappeared, unknown and low-coverage targets: no invented support,
  wall penetration, stale completion or forced attribution to an unseen tree.
- Safety/active motor interruption: control ownership wins and fresh goal
  alignment resumes afterward.
- Fresh CLOSE crossing: same completion threshold and no recognition overwrite.

For in-world A/B tests, repeat the same world snapshots, starting positions,
initial camera directions and seeds. Use at least the open straight approach,
previous dogleg layout, two-tree layout and obstacle detour. Log actual rays,
world-cell IDs, contribution maps, attended-region changes, aim point, angular
errors, existing versus alignment OFF, interruption owner, applied controls,
trajectory and terminal evidence.

Compare success rate and completion evidence, path length, excess distance,
large-turn/reversal count, time without forward input, target switches,
collisions, and sensor/decision compute. Record game/client tick cadence and
wall time separately. A useful first success is fewer unnecessary reversals and
less excess distance on open approaches without reduced completion reliability
or weakened safety. Straight-line travel is not the correct target metric for
an obstructed scene.

## Implementation boundaries

- Sensor/view-cell adapter: extend `EyeRayPerception` output, preserving existing
  bounded observation fields and compatibility.
- Isolated concept evaluators: publish localized support through a shared
  association interface; do not move TREE logic into the motor controller.
- Region attribution: extend `ConceptField` to retain per-world-cell support and
  ray links alongside its existing aggregation.
- Shared alignment mathematics: a small environment-independent component in
  `conceptcore`, used by the native and grid adapters. The world adapters supply
  bearings derived from observations, never hidden object centers.
- Goal owner: `EmbodiedConceptObserver` owns current evidence, region identity
  and attribution. Diffuser histories remain separate.
- Motor adapter: `EmbodiedConceptNavigation` consumes the attended bearing and
  existing control/safety contracts. Explicit A* drop pickup remains separate.

No new runtime command is proposed for this planning pass. Implement Stage A
first, inspect its heatmaps and invariants, then enable Stage B as a comparable
experimental policy. Save implementation/build/live-test status independently.
