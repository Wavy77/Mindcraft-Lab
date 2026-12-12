# Native Memory Sequence

For native higher-order command chains, array order defines normal success order.
Each node's `success_edge_target` must equal the next node's ID; the final target
is JSON `null`, meaning completion. A target-only edit cannot redirect execution.

`src/native/chain_sequence.js` is the shared normalization and validation module.
`sequenceNodes(nodes)` fills missing IDs/targets without mutating its input and
rejects contradictory targets or duplicate/reserved IDs. An explicit reorder or
generated-chain operation uses `sequenceNodes(nodes, { regenerate: true })` to
regenerate all targets together before saving. Loading never uses this override
on user-supplied definitions. Manually reordering JSON with old targets therefore
requires updating those targets as part of the same edit.

The loader validates source definitions before procedure expansion, then validates
the expanded catalog. Generated starter/portal variants use the same sequence
helper after inserting or removing nodes. Compositions retain their existing
ordered child-chain behavior. Their visual connections use the same helper.

The runner pins one catalog per root run, including composed children and repairs.
It follows validated success targets. Preflight and non-executable-node filtering
derive a separate effective sequence; skipped nodes do not change the saved JSON.
Material repairs still retry the failed node, subject to the existing attempt and
recursion limits. Symbolic portal-program branches are a separate existing model
and are not converted into linear command-array connections by this change.

Chains with `need_execution` use verified goals and declared producers. A node's
`need` lists its requirements and effects. Mark inputs with `consume: true` for
resources the action spends. Inventory resources use item keys or existing families.
Keys beginning with `@` refer to observed conditions. The chain can declare BODY
snapshot paths and eligible durable tools as observations. A producer can declare
its cost, batch limit, and any conditions it invalidates. Producers outside the
chain must be explicitly represented before the runner can select them.

P plans against a temporary ledger. S uses a correlated BODY snapshot, dispatches
one ready producer, verifies its declared outputs against a fresh snapshot, and
then replans. The runner retries one timed-out snapshot request and rechecks
an effect once before treating it as missing. Producers can declare a `retry_on`
list of failure reasons for one redispatch after replanning. The debug log records
`NEED_PLAN`, `NEED_OUTCOME`, `NEED_RETRY`, and `NEED_UNSATISFIED`. Graph dependency edges show
possible producers, with the log recording each actual dispatch.

Autoporting plans portal supplies and their Starter prerequisites together.
Its inventory goals are the water bucket and flint and steel, subject to saved
stage skips and explicit gathering targets. Enabled portal construction also
requires a usable pickaxe. The independent Starter chain still has its full-kit
completion target. The saved stage wiring selects the algorithms for any work
that the supply planner needs.

The supply planner requests a furnace, fuel, a crafting station, and mining
tools when the selected producer requires them. Dirt and scaffold checks stay
at the bound portal. If the first replay assertion reports only a scaffold
shortage, Autoporting may gather a local dirt stack and retry that assertion
once, using the configured dirt stage. The replay still verifies materials and
lava before making construction changes.

If an edit is invalid, an existing runner retains its last valid in-memory catalog
and reports the rejection. A fresh runner with no valid catalog throws the error
before executing commands. Correcting the source clears the error on the next
load. The visualizer rejects an invalid new revision and retains its existing
canvas; it never labels the invalid source as the revision being displayed.

The native graph remains read-only and Sleep/REM remains disabled. This change
does not enable graph editing or alter motor/task implementations. Updating a
running cognition process to this code requires a gateway reload/restart; changing
the JSON alone does not hot-reload JavaScript code.
