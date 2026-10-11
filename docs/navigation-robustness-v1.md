# Native navigation robustness V1

## Rollback checkpoint

Before this work, tracked changes and untracked source were saved in
`backup/pre-navigation-robustness-20260921-190020`, commit
`0a086849b0353c139b7bc57a6ceac0c3a8749ab5`. The working branch/index were not changed.
Ignored runtime files and logs are not part of that Git snapshot.

## Implemented flow

1. Scan loaded resource blocks, cheaply rank patches, and retain the existing
   ten-patch page. Plan only the selected patch. Exposure is a local-neighbor
   fact, not evidence that an underground expedition is free. Ranking includes
   estimated entry excavation, depth-dependent return liability, and tool-life
   shortfall. These are estimates, not A* costs, and expensive resources remain eligible.
2. Search observed movement geometry for up to 16 nearby frontier targets in
   that patch. This mining-region search does not project dig/place histories.
   When that bounded search cannot supply an approach, use the existing
   reactive excavation controller and its small tactical steps.
3. A* is resumable on the client thread. The BODY supplies a shared cooperative
   4 ms deadline per tick, with at most 512 expansions per advance. Limits are
   1,536 expansions for mining-region search, 2,048 for a single probe, 4,096
   for interchangeable goals, 768 for tactical execution (radius 4), and 8,192
   for general execution. A query has a five-second wall-time budget; a
   feasible incumbent may be returned without claiming optimality. The 4 ms
   deadline is checked between expansions, not a hard real-time guarantee.
4. Unfinished planning is explicitly `planning_pending`, not unreachable.
   Collectors, pickup, workstation search, water selection, replay source-fluid
   recovery, and safety resume it rather than discarding the target. Completed
   query results are cached briefly. Movement/terrain is revalidated on execution.
5. Execute a route only through its first terrain-changing transition, then
   observe and replan. Tactical steps may use bounded scaffold placement as
   well as digging. Existing keystroke motor followers perform all edits;
   this introduces no packet-based mining or placement channel.
6. Route excavation distinguishes collision obstruction from fluid. Water
   replacing a broken block is not another mining job; a waterlogged solid
   still obstructs. Choose a visible required obstruction, acquire an aim
   point, and require the actual crosshair to hit it before attack. Mining
   timeout accounts for the current breaking speed, with a bounded ceiling.
7. Remember failed directed transitions for ten seconds within the attempt.
   The signature includes nearby block states and inventory/tool capabilities.
   Changed geometry/capabilities or expiry permits retry; different edges can
   be explored immediately. Existing bounded replan escalation remains.
8. Safety gets the first planning allowance. It first tries a remembered
   supported breathing position, then scans incrementally at the current
   height and outward vertically. Roomy pockets are preferred in the shortlist;
   small supported two-high pockets and open water surfaces are allowed as
   emergency alternatives. At a surface goal, Jump raises the head into air
   without blindly swimming forward.
   Air escape is no-dig. During safety ownership, task/replay timers pause,
   GUI screens close through Escape, and normal navigation replans from the
   observed position on resume. Swim-entry input is aligned W+sprint, not
   W+sneak; movement is released once the required swim state is acquired.
9. Table recovery uses the same live item-position pickup-region calculation
   as mined resources, including safe clearance fallback and item-voxel
   preservation. Pickup can accept collision-free water positions; inventory
   gain remains the completion evidence. Existing inventory transaction
   ownership is retained.
10. After mining, adjacent air counts are read from the world rather than
    blindly incremented. Flooded neighbors therefore do not become fictitious
    dry exposure. Falling gravel still triggers its existing topology rescan.
    Reactive excavation uses the same supporting-block start convention as A*.

## Verification and rollout

Automated verification: Fabric `./gradlew test build --console=plain` and
native `npm run test:native-andy`. Added regressions cover sliced-search
equivalence, budgets, pending propagation, edit-prefix execution, flooded
corridors, transition invalidation/expiry, tiny emergency air pockets, and
observed rather than inferred air exposure.

This is not a claim of live-world verification. No active `andy-body.sock`
owner was found during the final check. No server reset, portal attempt, or
world alteration was performed. Java changes require launching/restarting
the Andy BODY from the rebuilt source/JAR; restarting cognition alone cannot
load them. Retain the existing server/world and avoid duplicate BODY clients.

For a controlled live acceptance run, verify: shallow versus deep iron
selection; flooded descent; an occluded head/feet corridor; scaffold return;
fallen log/table pickup; narrow swimming followed by stationary mining;
remembered-air retreat; and cancellation while planning is pending. Correlate
path-plan, ranking, debug, trajectory, and keystroke logs with inventory and
server-observed block outcomes. Keep harness fixtures/oracles outside native
planner code. Do not call V1 broadly terrain-verified until these pass.

## Remaining limitations

The environment changes during planning, so every route is provisional.
There is no complete world-edit search and no guarantee of a globally cheapest
route or universal reachability. Expansion/time limits are computational
outcomes, not proof that a destination is impossible. Local acquisition and
some candidate-generation work remain synchronous; the cooperative A* budget
does not bound every other BODY subsystem. Cache lifetime, retry limits,
mining timeout ceilings, and access-cost heuristics need live tuning.
