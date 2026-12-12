# Physical Diffuser

The simulator runs headlessly in Node. The local viewer runs at
[127.0.0.1:8774](http://127.0.0.1:8774) and is linked from Concept Grid and
the graph visualizer. Start it with `npm run physical-grid` from the
native checkout and run its regressions with `npm run test:physical-grid`.

## Try a run

1. Pick **Flat** and run the default forward input. Andy finishes once his
   full footprint is inside the right region and grounded on its floor.
2. Pick **Isolated** and choose a shape. **New seed** samples a new layout
   and skips repeats in the current viewer session. **Run replay** reuses
   the displayed seed. Use **Manual cells** to add or replace blocks by
   coordinates. For example, `[[22,8,"stone"],[28,7,"air"]]` raises one
   column and removes its neighbor's surface further ahead.
3. Scrub to an interesting moment and choose **Fork at current tick**.
   Supply different raw inputs for the second branch, run, and compare
   the two recorded trajectories. **Export replay** saves the block map,
   settings, seed, engine version, inputs, and both traces.

## Manual motor buttons

The **Run motor** row calls WALK, RUN, JUMP, TUNNEL, or TOWER from the
current tick of the selected body. The viewer replaces the remaining
timeline with the new continuation and plays it. Let playback finish
and click again to chain another skill, or scrub back to try another
continuation. Motor calls use the simulated body's saved velocity,
inventory, and block edits. TUNNEL and TOWER follow the same targeting
and placement rules as the diffuser.

## Embodied diffuser and perception

Select **Embodied diffuser**, choose the allowed motor episodes, and run. The
diffuser forks the continuous body and motor state, tests finite motor
windows in physics, and schedules retained branches by accumulated cost
and remaining distance. Children inherit their parent's charged virtual
time. The first branch that actually lands in the endpoint wins. The
bounded search reports budget exhaustion separately. Geometry comes from
physics and each branch's sensors. The generator never chooses an action.

**Inspect branch** selects an ancestor-to-tip replay for any evaluated branch.
**Show explored trajectories** adds the other recorded paths, and orange cell
contours mark the inspected branch's edits. Open **Perception stream** to
inspect rays, hit validity, material, contact/velocity data, and motor state
at the current tick. A manual replay can also select its manual fork's body.
The **Graph processor** checkbox computes the graph only while the inspector
is open. Select feature vectors or nodes and relationships in the readout.

The seven eye rays use the center column projection from Andy's 7×7 eye
sensor at a fixed 90° vertical FOV and 32-block range. Pitch rotates that
column. The terrain sensor uses 15 gravity-aligned samples at 0.5-block
spacing from −1 to +6, starting 3 blocks above the feet and reaching 12
blocks down. This is a finer 2D centerline than the native terrain sensor's
block-spaced downward grid. The raw samples retain exact materials and
coordinates. The default encoders group materials into rock, soil, wood,
and ice and leave out absolute body position.

The optional processor groups nearby observed coplanar faces in ray order,
retains isolated hits, and separates observed, inferred, and unknown
connectivity. It reads only the seven eye-ray samples. Its padded encoding
uses seven 12-value nodes and 21 three-value pairs. With the default five
motor IDs, raw = 49 eye + 105 terrain + 27 proprioception = **181** and
graphed = 147 graph + the identical 132-value tail = **279**.

## Terrain associations

Select **Terrain associations** in Run mode. **Independent** scores motor
windows using learned associations between similar ray observations and body
states. It can set aside a window that just stalled and try the next ranked
window. Longer movement windows check nearby terrain rays during execution and
end early when the observed surface changes, giving the policy another decision.

**Use diffuser if stuck** first simulates the independent policy. If it cannot
finish, a bounded physics search can replace part or all of the simulated route.
The grid then replays that route from the original body. **Motor decision**
identifies learned and planned choices and jumps to their decision ticks.

The bundled model learns from physics-verified routes and from alternative
continuations when its own choices stall during training. Policy scoring uses
only local observations. The diffuser can inspect its cloned world for search
and the objective. The trained model and the browser's Hebbian checkpoints are
stored separately.

## Terrain-triggered motor learning

Choose **Terrain-triggered motor learning** to start a decision at launch,
when the ground profile changes, on a terrain landing, on motor completion,
or after a stall. The terrain comparison uses relative support height with
two observations to confirm an edge and three clear observations to rearm.
Ordinary RUN hops on the same flat surface leave the motor running. A branch
can cross several 40-tick accounting chunks with its motor state intact.

The search forks the complete decision state for each proposal. It can
continue the active motor, switch motors, or try a short WALK lead-in before
RUN or JUMP. A timed switch inside a proposal uses the same branch. Branch
preference credits the first motor using the cheapest evaluated outcome at
the common goal or terminal limit. Unresolved branches do not supply targets.
The policy uses normalized local eye-ray, terrain-ray, and body inputs.

Use **Load trained Raw policy** to evaluate the separately trained checkpoint,
or **Train episode** to learn in the browser. The decision inspector shows
each trigger, the tested proposals, their downstream costs, the best
evaluated proposal, and the branch used in the replay. **Hebbian motor
learning · tick windows** is the fixed-window baseline. Terrain Associations
continues to use its own model and controls.

## Headless interface

`simulation.js` exports `buildEpisode`, `createEpisode`, `replay`, and
`runDiffuser`. The builder accepts a layout and either manual cells or
generation settings. The default layout is 64 × 24 with 12 columns of flat
ground at each end. The world has an open bottom and solid side and ceiling
boundaries.

`createEpisode(world, { record: true })` retains an immutable per-tick
perception stream with `latest()` and `history()`. Use `step(inputs)` for
raw forward/backward, jump, sprint, sneak, attack, use, or pitch inputs.
Use `begin(skill, options)` followed by `step()` for a motor episode.
`snapshot()`, `restore(snapshot)`, and `fork()` carry body state, motor
state, mining/placement counters, inventory and edits. Forks share an
immutable observation prefix and copy the block edit overlay. Public
restore resets the observation history to the restored tick. With recording
off, `step(inputs, { sense: false })` skips sensing.

`runDiffuser({ generation, diffuser: { budget, skills, processor } })`
returns the selected tick trace and an explored branch list. Set
`processor: true` to include both encodings for the returned trace.
`encodePerception(frame, { graph, materials, skills })` can also run
independently from an episode or an exported observation.

## Hebbian motor learning

Choose **Hebbian motor learning** in Run mode. **Train episode** updates the selected
Raw or Graphed model and stores that model in this browser. Use **New seed** with
stochastic terrain to train on a new layout. The Raw model has 181 inputs, the
Graphed model has 279, and each has one softmax output per primitive skill.

The training search keeps exploring within its expansion budget after finding an
endpoint so it can compare alternatives. Skill preference changes expansion order
for additional duration windows and changes virtual scheduling, with a 75%
uniform share reserved for exploration. Each enabled skill gets an initial turn
in the baseline order at each expanded state. The viewer defaults to 1,200
physics ticks per path (60 seconds), adjustable up to 2,400. The expansion budget
counts motor attempts across the search separately. Each
evaluated continuation costs its simulated ticks from the decision plus a failure
penalty above the episode tick limit. Physical failure and timeout have separate
labels. Branches left unresolved by the search are masked. Each skill's target
uses its best evaluated continuation from the same decision. The default rule
fits a softmax over relative costs. Outcome-modulated learning averages
competitive one-hot updates weighted by each skill's relative cost.

Use the same seed, settings and enabled motor episodes for the uniform baseline,
guided evaluation and each model's independent evaluation. Guided and uniform
evaluation stop at the first successful path. Independent evaluation chooses one
skill at each decision and executes its default motor window without expanding
alternatives. Evaluation leaves the learned weights unchanged. Compare endpoint
status, selected physics ticks, branch expansions and computation time. Use held-out
seeds to check generalization.

The **Hebbian policy trace** shows decision-time activations, continuation costs,
weights and weight changes. **Inspect branch** and **Perception stream → Motor
attempt** show what was called and which controls were applied at each tick.
Exported diffuser replays include decision vectors, target preferences, the
resulting checkpoint, branch attempts, physics ticks and search computation time.
Headless runs accept `diffuser.learning` with `encoding` (`raw` or `graphed`),
`mode` (`train`, `unguided`, `guided`, `independent`), optional `regime`, and a
previous `result.learning.model` checkpoint.

The RUN adapter preserves native `RunMotor`'s held forward, sprint, and
jump inputs. TUNNEL ports `SideMiningMotor`'s readiness/attack latch and
`DigSideFunction`'s bounded travel. TOWER ports `TowerUpMotor`'s
align-then-hold-jump-and-use sequence. WALK and JUMP are experimental
raw-input baselines. The Java classes remain the production definitions.
The JavaScript adapter uses crosshair targeting, finite hold windows,
simplified hardness timing, and a six-block starting inventory. It
requires a supported tower landing and protects the flat regions from
edits. These experimental timings and the lightweight geometry grouping
need separate comparison with native Minecraft. Positions are blocks,
velocities are blocks per tick, and one tick is 50 ms.

## Physics and terrain

`physics.js` uses the pinned Prismarine player simulation with Java
Edition 1.21.11 block data and a fixed horizontal lane. It adds dry-land
fall distance and landing damage accounting for the supported full-cube
materials. A neutral input releases controls and permits momentum to
decay through the physics engine. The simulated tick traces still need
comparison against identical inputs on real Andy before claiming parity.

`challenge-terrain.js` produces cell edits for bumps, hills, walls,
gaps, and overhangs. The episode builder enforces the challenge boundaries
for generated and manual layouts. Difficulty changes the default feature
size and spacing and the count limit in mixed mode. High difficulty mixed
terrain can combine a raised lip with an overhang. Density controls the
feature budget and the generator skips features that do not fit.
Material weights select among the solid block types.

Ordinary generated terrain is labeled potentially traversable. A
successful run supplies a raw-input witness. Running out of inputs does
not classify the terrain. The impossible fixture uses a bedrock barrier
from the bottom to the ceiling. The experimental motor adapters execute
inputs and physical block edits.
