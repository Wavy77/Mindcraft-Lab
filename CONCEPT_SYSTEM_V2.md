# Concept System V2

V2 observes the shared native BODY telemetry stream in cognition. It returns
activation strengths, not calibrated probabilities, and does not alter planner
costs, selected actions, P/S checks, or symbolic success/failure edges.

`experienceFromTelemetry` separates Minecraft telemetry from bounded perception
features. `ConceptActivationObserver.update(features, time)` consumes those
features. A future vision adapter can provide richer features through this same
interface without calling Minecraft queries from individual concepts.

## Experimental evidence

| Concept | Current evidence | Limitation |
| --- | --- | --- |
| LOG | Crosshair log/wood/stem/hyphae; stronger with attack/use; held log while using | Intent/contact, not proof of successful mining or placement |
| LEAVES | Crosshair leaves; stronger with interaction | No canopy or object recognition |
| WATER | Existing fluid raycast or player water contact | Does not distinguish pool, ocean, or river |
| TREE | Weighted LOG and LEAVES activations | Lumber and placed leaves can activate it; no symbolic tree definition |
| SURFACE | Direct/neighboring sky exposure, local terrain proximity; burial and submersion inhibit | Dense canopies, rooftops, and overhangs remain ambiguous |
| CAVE | Local enclosure gates relative burial and geological material; sky inhibits | Tunnels and stone buildings can activate it; not a symbolic cave proof |
| RIVER | Reserved `river_context` perception feature | Zero with the current adapter; water alone cannot distinguish rivers |

## Local perception and concept boundaries

`LocalEnvironmentPerception.java` owns BODY world queries. It caches a sample for
500 ms, independent of the existing 10 Hz state telemetry. Each sample reads nine
columns in a 3x3 footprint and up to fifteen block probes: three positions in
each of four horizontal directions and above the head. Heightmap queries use
`MOTION_BLOCKING_NO_LEAVES`; this is privileged client-world knowledge, including
column heights beyond the immediate block probes, not visual perception.
Unloaded columns are skipped and reduce coverage; no chunks are loaded on demand.
Only the Overworld supports these initial environment measurements.

`perception_features.js` adapts telemetry. `surface_concept.js` and
`cave_concept.js` are separate pure scorers with no world-query API.
`concept_activation.js` consumes each new sample once and coordinates smoothing,
state resets and publication. SURFACE and CAVE rise with a 500 ms time constant
and fall with a 1500 ms time constant; their independent values need not sum to
one. Missing/stale environment data is marked unavailable rather than asserted
to be negative evidence. Other existing object cues retain their meanings.

Activations reset when the player/world context changes or IPC disconnects.
Values below 0.005 snap to zero. Logs report cumulative value/evidence changes
of at least 0.05 or reaching zero; unchanged samples still publish to the HUD.
Weights are explicit experimental associations, not learned parameters.

## Operator HUD

The existing Andy mod registers `ConceptActivationHud` only for OPERATOR.
Cognition sends `concept.activation.publish`; BODY accepts it only from a
COGNITION peer and relays `concept.activation.telemetry`, checking player and
dimension identity. Separate wire and local event names prevent duplicate debug
logging. The operator never samples its own world for these concepts.

Two labeled, read-only 0-1 meters sit above the vanilla health/action-bar area.
The renderer interpolates targets over 500 ms on each frame. `--` indicates
unavailable data (including missing cognition, disconnected BODY, unsupported
dimension or an observation older than 1500 ms); `*` marks partial coverage.
Hiding the vanilla HUD also hides these meters. The existing motor-HUD toggle
controls the motor display separately.

## Debug contract

Each cognition session writes change records to
`bots/andy/debug logs/concept_v2_<timestamp>.jsonl`, including idle observations.
Active instruction/chain debug files also receive `[CONCEPT_ACTIVATION]` records,
and capture `[CONCEPT_SNAPSHOT]` on attachment when a snapshot is available.
Records include time, all returned values, raw bounded features, previous/new
activation values, and previous/new evidence-edge contributions. For example,
`LOG->TREE` describes a conceptual contribution, not an executable chain edge.
`observational_only=true` and `action_edges_changed=false` explicitly preserve
that distinction. Repeated unchanged telemetry does not emit change records.

The existing deterministic starter concepts remain separate. No V2 activation
can satisfy a starter, portal, or collection node.
