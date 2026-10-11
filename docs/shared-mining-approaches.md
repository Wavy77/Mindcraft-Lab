# Shared mining approaches

Generic block collection (including iron and gravel) now follows this sequence:

1. Incrementally scan loaded terrain and group matching blocks into patches.
2. Take a page of ten ranked patches from the retained scan reservoir. This page exists only for cheap ranking and iteration. Exactly one patch at a time is selected for routing.
3. For an exposed patch, run interaction-goal A* only across that selected patch's frontier. A goal is a supported position with body clearance, interaction reach and an unobstructed outline ray to a target.
4. For a buried patch, route without digging toward a reachable dry column near its representative target. Then enter reactive excavation: choose one adjacent descent/lateral action, execute it with a 768-expansion/four-block tactical bound, observe authoritative terrain, and choose the next action. The following geometric action is queued while the current action executes.
5. Reactive excavation rejects steps whose body volume intersects the selected resource patch or whose immediate volume contains lava. Exact aim/raycast work is deferred until the target becomes visible.
6. Submerged work remains eligible. Dry gravel receives a soft search prior instead of the former fluid-neighbor bonus.
7. Exposed-patch interaction search can still project removed/placed blocks, but buried-resource travel no longer carries a full hypothetical edit history. Each edit becomes real observed world state before the next tactical decision.
8. On arrival, validate the real eye-to-target ray again before attack. Retry the next ranked patch if local excavation has no safe adjacent action; advance to the next ten-patch ranking page only after its patches are attempted.
9. Before committing to a buried patch, discount its cheap search score by estimated excavation depth, horizontal digging, return distance, and relevant tool durability shortfall. This is a soft liability: the only available patch remains eligible.
10. A successful break reopens the active patch so newly exposed members of the same vein are consumed before another patch. After reactive excavation satisfies the requested count, return to the pre-excavation service anchor before reporting collection success; prefer a no-dig return and allow one ordinary recovery route if terrain changed.
11. After collection, infer static block-neighbor changes; rescan gravel because falling blocks invalidate that inference. Generic underwater approaches use the existing remembered-air retreat management; door escalation remains gravel-specific.

## Boundaries

- The specialized starter-pack local-worksite stone procedure remains intentionally local; it does not use global resource ranking.
- A* remains bounded by loaded terrain, radius, inventory, safety constraints and expansion budget. A budget-limited incumbent is labelled as such, not claimed globally optimal.
- Projected terrain models voxel removal/placement, not future fluid flow or falling-block physics. Actual geometry and targeting are rechecked during execution.
- This is not exhaustive free-form terrain editing: excavation and placement remain the planner's existing movement-edge actions. Unsupported floating mining stances are not terminal goals.
- The air reserve uses existing distance-based estimates, not a complete simulated return journey.
- BODY source changes require rebuilding and restarting the owning Andy Minecraft BODY. Restarting cognition alone does not load Java changes.

Regression coverage includes dry gravel ranking, ten-patch pages for iron/gravel, terminal-cost tradeoffs and high-cost fallback, excavation-created goals, scaffold-created goals, and branch-local terrain projection. Live terrain validation is separate from these tests.
