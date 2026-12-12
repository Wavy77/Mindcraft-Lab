# Higher-order repair memory

`material-repair-policy.json` declares material-failure classification, station
requirements, and the repeat-detector template for newly synthesized circuits.
The initial detector limit preserves the previous behavior: four repair entries
are allowed; a fifth entry suppresses the original failed node before acquisition.

When a material failure first needs a repair, the cognition writer atomically
persists `material-repairs/material-repair-<id>.json` before executing it. These
are durable memories, not logs or disposable run outputs. Ordinary log cleanup
does not manage this directory. The graph reader never writes here.

Each file contains the failed chain/node/command, material family/item, acquisition
chain reference, and explicit control nodes:

```
failed action -> repeat detector -> acquire -> verify inventory -> retry source
                       |              |              |
                       +--------------+--------------+-> suppress source -> failure
```

Retry source returns to the exact failed action, not the instruction/root node.
The repeat detector stores `max_count` on the node. Its counter is ephemeral and
shared by all material circuits of that source node within one root run. Changing
materials, entering child chains, or returning from a successful repair does not
reset that budget. A new operator run starts a new counter. Cancellation stops
the circuit; absence of material progress cannot advance to retry source.

An acquisition reference can point to an existing native chain. If synthesis was
needed, `acquisition_entry` stores its reusable command-chain definition in the
same file. The runner includes it in later catalogs after restarts. Preflight
selects the necessary producer steps, and required quantities come from the new
failure context, not the original run. Recursively repairing the same missing
material on the active repair stack is refused.

The graph and runner read the same files. Circuits whose source command changed
are retained as inactive memories; they are not wired into the new action. The
original `native_chains.json` is not rewritten when learning a repair. There is
no automatic deletion of learned definitions. The graph remains read-only and
Sleep/REM processing remains disabled.

To adjust an existing repair limit, edit its repeat-detector node's `max_count`.
The policy template applies only to new circuits. Command arrays still follow
array-authoritative sequencing; repair control graphs instead use explicit
success/failure targets. Their verifier rejects internal cycles and paths that
bypass detection or inventory verification.

Portal symbolic programs already contain explicit conditional failure routes
(wrong stone/cobblestone -> clear -> reacquire/cast again). The graph exposes
these with the same node/operation/connection conventions, but their native
program builder and Java executor remain in their existing locations. This
directory does not yet replace those portal definitions, gravel's existing
repeat-until behavior, motor stance recovery, pickup recovery, or replanning.
