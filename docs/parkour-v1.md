# PARKOUR V1

PARKOUR V1 is the experimental fourth algorithm in the Autoporting tree movement stage, labeled **Tree steering** in the current editor. Choose **PARKOUR V1** there and save the wiring to use it on subsequent Autoporting harvests. The current saved profile selects the Classical Local Traverser. Running PARKOUR V1 requires the current BODY build, cognition process, and visualizer.

The tree search supplies the goal coordinate. Structure Match supplies its matched trunk root. Eye and hybrid search supply a discovered log coordinate. BODY holds that target while the log is available and passes it to the planner. The tree adapter treats arrival as grounded, visible interaction reach, with the selected CLOSE check also required for GETO arrival. The mining and pickup stages retain their own controls.

## Inputs and outputs

| Signal | Shape and source |
| --- | --- |
| Spatial concepts | 15 × 15 world-aligned columns centered on Andy, with 29 built-in channels and a channel for each additional grounded Concept Lab identity. The inspected library supplies TREE and IS_GROUND, yielding 31 channels and 6,975 possible inputs. Sparse indices preserve location and share a layout between the encoder and monitor. |
| Body and goal | 23 scalars cover body-relative momentum, orientation, contacts, water, health, hunger, fall distance, timeline quality, and the direction and displacement to the coordinate. |
| Temporal and action concepts | 15 physical lane occupancies, 10 applied-control lane occupancies, and one activation per learned skill. Four skills were present when inspected, yielding 52 total context features. |
| Wanting | Seven physical effects in the existing Skill Dotter units and order. Forward, right, elevation, peak rise, and peak drop use blocks. Yaw and pitch use degrees. |
| Critic | Three expected discounted returns, one each for goal achievement, physical consequences, and efficiency. |

The Live eye graph supplies localized support for saved Is exemplars and wired graphlets. The current graphlet matcher contributes cells from its highest-scoring match, and the exemplar matcher contributes its per-blob readings. Terrain columns provide support, drop, elevation, edge, grade, and gap evidence. Eye rays and scene geometry supply openness, obstructions, headroom, landing, and visible materials. Attention-scoped observations attach to their observed target. Regional lava activations attach to the measured patch seed, and body-local cave, stance, and uncertainty readings attach to the body column. The projection uses horizontal columns with a separate elevation channel. Unknown terrain has a separate known-evidence channel.

The Concept Lab audit uses position-bearing observations for the spatial tensor. Pair-relative teachings such as REL_CLOSE and REL_UNDER need explicit participants. Route and task concepts such as DIGSIDE, TUNNELING, SWITCHMOTOR, and OFFDIRECTION describe a trajectory or an action. Internal affect and task-state concepts also lack spatial support. PARKOUR obtains the actual applied controls and pose samples every BODY tick and sends the recent window through the existing action-pattern detector before each policy decision.

## Policy and execution

The reusable planner is in `src/native/parkour/planner.js`. It accepts a coordinate, sparse spatial frame, proprioception, temporal features, and action activations. It produces only the Wanting values. Its diagnostics and checkpoints are available through separate methods.

A learned 16-unit spatial projection combines with the context vector in a 32-unit fusion layer. The actor samples seven bounded effects from a Gaussian policy. A three-head critic learns from observed outcomes using online actor-critic updates and a 0.97 discount per second of replay. The actor update uses the sampled action's log-probability and the weighted TD advantage. The policy receives goal attainment, health loss, substantial falling, physical failure, elapsed ticks, and applied input effort. Moving temporarily away from the goal carries no directional penalty.

The Autoporting adapter automatically ranks each Wanting vector with the existing Skill Dotter and picks its representative positive demonstration for the current ground-contact context. BODY plays up to 32 ticks from the first active frame, followed by neutral settling. A reachable target ends the window early. A Wanting vector with zero positive playable matches yields a neutral observation window. Actual motor ownership and physical coverage gate learning. Skill Dotter scoring and saved demonstrations are fixed for each harvest.

The optional local file `bots/andy/long-term-memory/parkour-v1.json` controls the weight of each reward component and whether the policy trains. The defaults are:

```json
{
  "training": true,
  "rewardWeights": {
    "goal": 5,
    "physical": 1,
    "efficiency": 1
  }
}
```

Evaluation mode uses the policy mean and freezes the weights. On a harvest's termination, training saves an atomic checkpoint in `bots/andy/long-term-memory/parkour-v1-<layout>.json`. The layout includes action and spatial concept identities, so a different input layout starts its own model.

## Observations and verification

Open **PARKOUR V1 monitor** in the Autoporting editor to inspect the spatial layers, Wanting, critic values, reward terms, recognized action concepts, selected skill, physical outcome, and applied controls. Per-harvest JSONL journals and the latest monitor reading are in `bots/andy/short-term-memory/parkour_v1/`.

The seeded flat fixture treats two learned skills as fixed forward and backward displacements toward a supplied coordinate. After 240 training trials, the policy reached 200 of 200 evaluation goals, compared with 45 of 200 before training using the same evaluation seed. The mocked integration exercised saved wiring, a tree search coordinate, Live perception, the learned action detector, Skill Dotter selection, applied-frame feedback, and checkpointing. The BODY build and Java tests also passed.

Minecraft learning remains unmeasured. The current library's WALK, JUMP, Sprint, and RUN examples are grounded starts with little useful turning. This limits approaches that require reorientation, airborne corrections, or detours. One-block obstacles, hills, three-block canyons, wider gaps, and mixed courses still need in-world evaluation. Prefix replay also means the Dotter's full-demonstration effect estimate can differ from the observed effect of a decision window.
