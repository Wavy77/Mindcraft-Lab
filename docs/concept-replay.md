# Concept replay recording contract

`Concept Replay` in the native GraphML visualizer reads dedicated search journals and existing conceptgrow/chain logs. It is a passive observer. It never executes the displayed skills.

New files are written in the configured `AndyConfig.pathPlanLogDirectory`, normally `bots/andy/path-plan log/`, as `<UTC>_concept_search_<session>.jsonl`. `concept_replay_log` in planner snapshots points to the dedicated file. Search recording needs the updated BODY build to be loaded. No running BODY is restarted by the visualizer.

Each `concept_search_event_v1` record contains:

- `session_id`, `seq`, `event`, `search_tick`.
- `monotonic_nanos` as a decimal string, stamped at emission or captured at evaluation for `route_concept_update`; `timestamp` as UTC mapped from the journal's monotonic clock anchor for cross-file alignment.
- `context`: planner, origin, request ID, source/goal and seed when applicable.
- `data`: event-specific evidence. Route events use local `id` and `parent`, proposed `skill`/`command`, spatial endpoints, assessments, and ordered spatial concept updates.
- Optional `dropped_before`: events lost since the previous successfully queued record. A terminal record reserves space outside the bounded event queue so pending loss is reported.

`ConceptGrowSearch` records assessments before their acceptance decision, then explicit retention, pruning, rejection, reactivation, discard, selection and finalization. `ConceptPathPlanner` records beam candidates and beam/successor pruning without changing its scoring or selection policy. Unsupported/empty proposals have no fabricated concept vector. Hypothetical route evidence never becomes a live BODY observation.

`ConceptTrace.Update.observedNanos` captures each within-phase evaluation. This value is intentionally absent from legacy snapshot JSON, preserving its deterministic scoring/serialization. Search assigns phase/parent IDs after phase grouping, then emits the captured updates in source order before its phase summaries. `route_concept_update.data` includes `assessment`, `id`, `parent`, `skill`, `update_index`, `node_boundary`, `node_triggers`, and spatial endpoints. The browser uses these vectors instead of later phase averages when present.

The preview, standalone navigation, and system approach-query owners attach the recorder. A finalized preview handed to execution opens an execution journal and restores the selected ancestry explicitly. Replans close their previous recording before opening another session. `ConceptApproachTrial` adds execution events to the attached journal while preserving its existing duty journal. Query resets/evictions and owner completion close their journals. A single daemon drains all bounded queues; disk writes do not run in the planner's tick slice. Logging I/O failures are reported and do not cancel gameplay tasks.

Existing preview snapshots now also carry UTC and monotonic timestamps. Existing navigation journals retain their UTC format and additionally carry monotonic timestamps. `NativeRunLogger` records planner broadcasts in `[CONCEPT_PATH]` lines during each active chain node. The context means an observation during that node, rather than verified causality for an unrelated manual preview.

The browser indexes finalization across the whole recording before playback and defaults to the latest explicit final route. Provisional winners do not override it. Replans stay separate; an earlier final route is qualified when a later pass has no finalization. Alternative routes are explicit choices. Route-specific tracks reuse a fixed concept bank, a decision-node strip and strength timeline. Only samples from the chosen ancestry change the bank. Old snapshot paths use stable geometry-based identities so later candidates cannot overwrite a finalized path. Simultaneous phases retain their common snapshot timestamp and remain individually inspectable through sample stepping. No travel timings are fabricated. Search-tick stepping uses recorded counters, rather than assuming each event is a Minecraft tick. Track caches and route-option rendering are bounded.

Validation includes logical route/cost equality with recording enabled, timestamp ordering, ancestry, sampling warnings, pruning/reactivation, cross-file synchronization, execution distinctions, chain listener cleanup, larger-log checkpoint limits, actual existing journal import, and browser interaction. Synthetic-world traces and synthetic demos do not demonstrate Minecraft travel success.
