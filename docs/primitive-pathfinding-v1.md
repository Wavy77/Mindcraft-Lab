# Primitive pathfinding V1

## Purpose

The primitive planner sits between task intent and the existing voxel route
executor. A task supplies complete endpoint candidates. The estimator keeps a
small deterministic shortlist. A shared A* search compares those endpoints
using the motor-skill costs below. The selected endpoint, route, support face,
aim point, and terminal interaction stay bound together through execution.

The estimator is deliberately rough. It orders and bounds work; it does not
declare a position reachable. V1 searches up to eight leading candidates and
uses stable coordinate ordering to break equal estimates. A geometrically
attractive but sealed endpoint therefore cannot prevent a slightly lower-ranked
reachable endpoint from winning.

The cost of a path is:

```text
sum(skill cost * explicit work units)
```

`run` units are micro-path edges, digging units are repetitions of the stated
digging pattern, and `place` units are blocks placed. Costs are stored as
integer tenths so equal inputs always sort the same way.

## Primitive motor skills

### `run(start, end)` — 0.1 per traversed cell

Move along an already open and supported micro-path without changing terrain.
`run` describes ordinary locomotion; its name does not require the sprint key.
Every body cell, landing, and support still passes the low-level safety checks.
A one-block safe descent is ordinary locomotion; a longer drop is outside V1.

### `digup(start, end)` — 2 per opened level

Break the safe natural block directly above Andy to expose vertical working
space. This action alone does not raise Andy. An upward movement also needs an
existing ledge, an ascending stair pattern, or a separate placed tower block.

### `digdown(start, end)` — 1 per descended level

Open the block directly beneath Andy and descend one level in a one-cell shaft.
The landing beneath the opened block must already be known solid and safe. The
world is observed again after each level before another descent is planned.

Voxel A* generates a same-column `DIG_DOWN` edge when the floor is safely
breakable and the next support is verified. The normal cost is `1 + breakCost`;
the primitive cost profile prices it at one downward work unit. Route execution
calls the existing `NativeDigDownTask`, which binds `DigDownFunction.digdown(y,
y - 1)`. This route-owned call permits attack only on the planned floor block,
waits for a grounded landing at the destination, and replans after the edit.
Cardinal stair descents retain their existing obstruction-by-obstruction motor.

### `digdown2x1(start, end)` — 2 per descended level

Descend through a two-cell-wide shaft. Andy keeps one safe standing column
while opening and probing the other, then changes columns. This is preferred
when a one-cell downward dig would remove Andy's only verified support.

### `digside(start, end)` — 2 per forward section

Excavate a cardinal one-wide, two-high tunnel and advance through it. Clear the
head cell before the feet cell, retain the floor, and stop after any terrain
change so falling blocks or fluids can be observed.

### `digstairup(start, end)` — 4 per ascending section

Create one cardinal ascending stair section. Retain the forward block as the
step, clear the full swept body volume, and require a safe landing support.

### `digstairdown(start, end)` — 4 per descending section

Create one cardinal descending stair section. Clear the upper lip, head, and
feet volume from top to bottom while retaining the destination floor.

### `dig45side(start, end)` — 4 per diagonal section

Create a diagonal horizontal tunnel as two verified cardinal cuts. Both
corner-adjacent body columns and the destination body column must be clear.
The planner must never model diagonal excavation as clipping through one solid
corner.

### `place(start, target)` — 0.5 per block

From a valid stance, aim at a visible retained support face and place one block
into its adjacent replaceable result cell. Reaching the stance is a separate
route. Placement never excavates the support it intends to click.

## Simplified endpoint estimator

Candidates have a categorical tier followed by a rough integer score and a
stable coordinate tie-break:

1. The terminal interaction works from Andy's current eye.
2. The endpoint already has an open stance and retained support.
3. A local result/head/ray obstruction can be safely excavated while retaining
   its support.
4. The endpoint needs an explicitly permitted scaffold support.

Inside one tier, the estimate uses horizontal distance at the `run` lower
bound, conservative vertical-pattern cost, declared prerequisite digs, and
declared placements. Actual A* route cost chooses the winner within the
shortlist.

## Task cases

### Travel from A to B

Generate acceptable feet cells around B, estimate and shortlist them, then run
one multi-goal A* search. Compile the resulting voxel route into primitive
segments and execute only through the first terrain edit before observing and
replanning.

### Break a block at B

First try the current eye. Otherwise generate complete candidates containing
feet, protected target, aim, and terminal break direction. Route edits must not
destroy B. Once the bound stance is reached, perform the terminal `digup`,
`digdown`, `digside`, or safe diagonal pattern and verify the authoritative
block result.

### Place a block at or near B

First use a support face visible from Andy's current eye. If no such local
placement exists and the task permits choosing a nearby result, retain the
nearest safe floor and use `digside` to clear a two-high alcove, then `place`
into its lower cell. If an exact target has no support, placement requires an
explicit scaffold prerequisite and available material; otherwise planning
fails with a no-support result.

## V1 boundary

Water travel, long drops, sprint jumps, and slow bridging remain with their
existing specialist controllers. A route containing one of those transitions
is marked unsupported by the primitive compiler and may use the legacy planner.
The primitive names alone do not make search cheaper: candidate shortlisting,
shared-frontier search, fixed costs, and stopping after terrain edits are the
parts that bound V1.

The first production activation is resource-patch travel. It ranks at most
eight dry patch markers, runs one multi-goal search with this cost profile, and
keeps the profile when an observed terrain edit forces replanning. If no V1
route exists, the existing profile handles water and sprint-jump topology.
Generic nearby work-block placement uses the same V1 idea directly: place from
the current verified eye ray, or clear one adjacent two-high alcove while
retaining its floor, then place on that floor.
