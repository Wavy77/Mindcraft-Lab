# Andy Long-Term Memory

`graphlet-variants.jsonl` backs **Similar relation graphs** and **Graphlet
frequency**. Both views rank graphlets by frequency. **Relations + material**
uses each node’s block type and the actual direction and distance of each edge.
**Material and shape** also uses each node’s orientation and size bands.
`similar-relations.jsonl` continues to supply templates and material examples
for **Dotter** searches.

The frequency chart ranks graphlets by distinct recorded placements. A
placement is the dimension and the unordered set of member coordinates
(the world anchor of each blob or edge). Repeated samples at the same
placement count once, including across sessions and restarts. A change in an
observed component’s anchor can produce a new placement. Graphlets without
complete coordinates remain searchable in the catalog.

The first run seeds the variant file from available observations in
`../short-term-memory/graph-sessions/`. Older aggregate placement counts
cannot be assigned to individual variants without the corresponding
observations. Subsequent analyses append new templates and placements, and
the rankings load directly from long-term memory after a restart.

## Dotter wiring

`graphlet-wiring.json` stores one editable graph per assigned observed
concept. Dotter uses existing Concept Web concepts and the Minecraft block
registry for its dropdowns. Direction is relative to the source node in
world axes. Nodes can match blocks, boundaries, or blobs in Andy’s current
raycast, including the ground and individual visible blocks.

With **Live** enabled under **Geospatial graphs**, a complete match gives
100%. A connected partial match scores by the fraction of matched nodes and
edges, capped at 75%. A sighting can activate a concept on its first
occurrence. One-shot scans, retained blobs, and historical catalog entries
do not drive the activation. On Live stop, disconnect, or stale evidence,
the wired concept is muted. The live result expires after 1.5 seconds.

Observed TREE has no built-in activation and starts muted until assigned.
Explicit tree navigation retains its regional geometry and arrival rules.

## Teleoperation demonstrations

`learning/learning_<session-id>.jsonl` stores `andy_teleoperation_learning_v1`
demonstrations. A session starts with `session.started` and typically ends with
`session.ended`. Intermediate rows contain applied motor states, named panel
motor presses and releases, and block-edit outcomes. Rows share the BODY's
client tick, monotonic timestamp, and event sequence. An interrupted session
can still be opened in the replay panel.

Each outcome contains the affected block, clicked block and face when observed,
before and after states, held item, and the motor interval. It also records
the eye-to-hit distance and direction in Andy's frame. The pre-action feature
graph includes exact observed block membership and the action's feature link.
If the placement result was visible, its post-action feature is saved too.
Where server block updates were observed the journal marks the matching
outcome `server_observed`. Stable client-side observations are marked
`client_observed`. Unconfirmed or visually unmatched edits remain reviewable;
only linked edits can be retrieved as demonstrated actions.

The learning journal is self-contained and outside short-term log cleanup.

## Learned skills and Mimic

Learning V1 saves the optional skill name on each new demonstration.
**Learned Skills** groups matching names regardless of letter case and repeated
spaces. Earlier named recordings use their saved names. An unnamed recording
appears on its own. The list shows every saved session for a skill. Only
complete sessions with a contiguous journal and supported linked edits are
used for execution.

Mimic aligns examples around the first interaction target and preserves
different action orders as separate variants. It compares the local shape and
nearby observed blocks to locate a live target. Each later action resolves to
a block relative to the same anchor. The runner scores available positions
against the aligned examples, applies one edit, and checks the resulting block
state before advancing. The selected structure remains bound across edits.

Use **Preview mimic** to see the first target in Andy's live ray grid, then
release teleoperation and use **Start mimic**. The native command also accepts
a quoted skill name. Mimic uses the existing interaction executor for block
breaks and ordinary face-adjacent placements into air. Its stance routes use
existing terrain. A missing or ambiguous match, unavailable target, or failed
block verification ends the run at the affected step.

In **Learned Skills**, **Delete** moves an individual recording to
**Recently deleted**. **Restore** returns the original journal and its
demonstration name. A deleted recording is excluded from skill matching,
including a preview that depended on it. The replay picker also offers
**Delete demonstration** for the selected session.
