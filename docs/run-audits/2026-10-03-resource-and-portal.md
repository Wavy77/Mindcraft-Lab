# Resource and portal audit — 2026-10-03

Times below are UTC. Evidence comes from the native checkout's `bots/andy/debug logs`, `ranking log`, `function log`, and corresponding BODY telemetry. No world edits or live construction tests were issued during this audit.

## Runs inspected

| Start | Progress | End |
| --- | --- | --- |
| 19:41:30 | Built starter tools, gathered iron, filled bucket, obtained flint, reached lava, began portal replay | `place_initial_water` failed with `INTERACTION_OBSTRUCTION_LIMIT` after eight inserted obstruction actions |
| 19:54:56 | Existing supplies passed preconditions; rescanned lava, returned to upper staging, descended, resumed replay | Operator cancellation while placing temporary dirt |
| 19:57:19 | Existing supplies passed; rescanned lava, returned to upper staging, descended, completed initial water checks and some scaffold checks | Operator cancellation at `place_scaffold_right_low`, after seven inserted obstruction actions |

## Gravel

- At 19:47:28 Andy began one persistent collect-until-flint session, limited to 40 completed mining attempts.
- The first search finished around 19:47:34. Ranking selected `(973,63,1267)`, patch `gravel_patch@968,59,1264`, score 0.7399, patch rank 1, roughly ten blocks away. It was classified as dry and exposed.
- A* did not acquire an interaction route; the collector used reactive resource travel. It reported 505 completed tactical steps before the first gravel break at 19:48:19. Many were false progress: from 19:47:34.845 to 19:47:55.849 its planner repeatedly returned `tactical_cell_and_continuation_ready` around the same cell.
- Four gravel blocks were then mined in quick succession through the existing `persistent_gravel_patch` path. That earlier optimization was active.
- At 19:48:28–32, water moved Andy between Y=61 and Y=62. Replay rejected three bindings with `MINING_APPROACH_DISPLACED`. This was water displacement of a discrete stance, not a slow flint verification.
- Subsequent selections visited patches near `(967,63,1251)`, `(956,62,1268)`, and `(967,64,1243)`. Travel and stance recovery accounted for the long gaps.
- He obtained one flint after 11 completed gravel mining attempts, then returned to the recorded service anchor and reported success at 19:52:36.

## Why Andy repeatedly climbed away from lava

The surface-first scan orders lava windows by geometry rather than retaining the previous partially built portal. It produced up to 100 ordered candidates.

`NativePortalSupportTask.start()` and `advanceCandidate()` enter `planning_staging_access` whenever the exact pin stance is not already satisfied. That phase runs before the existing local exact-stance branch. It can therefore choose an upper surface marker even when Andy is already near the lava at Y=59.

Examples:

- 19:55:02: Andy was `(1001.438,59,1296.700)`. The new first anchor was `(1003,58,1293)` with required support `(1004,58,1293)`. It sent him upward to staging around Y=63. That candidate was ultimately rejected; candidate 1 at `(998,58,1291)` was selected.
- 19:57:26: Andy was `(997.300,59,1291.300)`, beside the prior selected support. A new scan again chose `(1003,58,1293)` first. He climbed to Y=63, rejected that candidate, then climbed to another staging point at Y=64 before descending to the previous anchor.

These are explicit planner duties, not evidence that the water safety system arbitrarily overrode portal construction. Near an anchor, local stance acquisition should precede broad staging; resuming an unfinished portal should preserve a still-valid bound anchor.

## Why blocks were broken after the initial portal water stage

The latest attempt reached `place_scaffold_right_low`, whose outcome target was `(997,59,1293)` and recorded clicked support was `(997,58,1293)`.

Replay inserted seven generic `break_block` actions labelled `clear interaction obstruction`:

| Time | Observed stone under the mining ray |
| --- | --- |
| 19:58:23 | `(997,57,1294)` |
| 19:58:25 | `(997,56,1294)` |
| 19:58:35 | `(996,58,1294)` |
| 19:58:38 | `(996,58,1293)` |
| 19:58:39 | `(996,57,1294)` |
| 19:58:52 | `(996,57,1293)` |
| 19:58:53 | `(996,56,1293)` |

`NativeTargeting.currentSafeInteractionObstruction()` first accepts any natural block under the crosshair other than the target. It does not prove that this block actually intersects the finite eye-to-target segment. The vanilla crosshair extends beyond the intended target. A missing support or unsuitable face ray can thus cause a block behind/below it to be classified as a blocker, followed by another block behind that one.

The routine also lacks a portal structure preservation set. In the 19:41 run, one inserted action mined cobblestone at `(1000,59,1296)`. That run exhausted eight recovery actions and failed while trying to place initial water. There was no completed portal in any of these three runs.

Portal follow-up: validate the clicked support and expected face, acquire an alternate viable click when needed, restrict obstruction clearance to the finite target ray, and preserve portal scaffolding/source/support geometry. These portal control changes are proposals, not implemented in this audit.

## Resource code connections repaired

1. `NativeDigDownTask` now calls the original `DigDownUntilStoneish.canAttackDownHit()` plant rule. Its floor and landing support remain unchanged.
2. The original plant list, including vines, is shared by generic targeting through `isClearablePlant()`. No second vine/grass whitelist was added.
3. Shared local resource acquisition runs before resource ranking/travel. It tests actual current-eye visibility and mining capability, then uses the existing acquired-target/replay path. Cached targets are checked locally, including non-frontier members.
4. If only a listed plant blocks a local resource ray, the collector removes that plant through existing replay and resumes the resource target without counting the plant as collection or starting a full search.
5. Failed local stances are remembered until the resource context changes; a failed final ray no longer clears all patch attempt history.
6. Wood and gravel now participate in the same repeated-position protection as ore. A tactical destination that maps back to the starting cell does not count as excavation progress, and queued current-cell targets are excluded.

Mining pickup/inventory verification is retained. The separate replay defect that rejects water-bobbing stances remains a diagnosed follow-up.

## Verification

Full BODY build and 405 Java tests passed. Fifteen command/input Node regressions passed. Newly added coverage includes the observed fern dig, vine clearance eligibility, visible-resource priority, unavailable mining capability, and false tactical progress. No fresh in-game run has validated these changes; BODY must restart to load the new classes.
