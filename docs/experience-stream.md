# Embodied experience and internal concepts

BODY continuously emits factual events independently of manual motor recording. Cognition journals them and builds bounded activity spans, goal episodes, and breathing incidents. Internal concepts receive requested experience alongside projected perception. Neither input contains activation values or controller/world-query APIs.

## Evidence and persistence

`ExperienceEventBuffer` observes client tick boundaries and existing task/replay publications: context, planner progress, safety takeover/release, applied controls and owner, health loss, low air, breathing recovery, inventory/tool/screen changes, and changes to loaded targeted cells. Its eight-cell watch set includes attacked cells and adjacent placement cells. A cell change is an observation, not proof of causation.

`action.requested` is separate from application and outcome. Cognition also records goal requests, returned instructions, failures, and procedure signals. A returned instruction is not a confirmed Minecraft outcome. Concept output never feeds this journal.

BODY retains 2,048 events with stream ID, increasing sequence, tick, monotonic timestamp, observation time, context, source, and factual data. Read-only `experience.events.request` / `.response` requests correlate `request_id` and paginate at 256 events. New records are broadcast as `experience.events`. Overflow and missing sequences create explicit gaps.

Cognition writes readable summaries and structured records to `bots/andy/experience log/experience_*.jsonl`. Writes are asynchronous, capped at 4,096 pending records, and rotate at 8 MiB without deleting archives. Failures appear in coverage and the console. Persistence runs while cognition is running; BODY's bounded replay bridges short outages. Longer outages remain gaps.

## Request API

`BodyClient.experience` returns isolated copies:

- `request({ windowMs, goal_key, limit })`, `latest()`, and `history(options)` expose current body evidence, ongoing activity, recent events, completed episodes, spans, and coverage. Default window: two minutes; maximum: ten minutes, with bounded record counts.
- `requestLatest()` requests BODY replay, then returns the local projection.
- `recall({ world_id, player_uuid, dimension, goal_key, source, limit })` retrieves matching completed episodes, including retained earlier cognition sessions.

Hot memory retains 2,048 events, 128 episodes, and 256 spans. Startup reads the last four journal files, at most 2 MiB per file. This is bounded recent recall, not a whole-archive search index. Checkpoints close unfinished tasks, incidents, and spans as interrupted after restart. Recent evaluation does not cross a recording gap. World replacement, dimension changes, death, or disconnect cannot become success.

Applied input spans use BODY monotonic durations; interrupted spans report only the observed window. Movement distance is sampled displacement, not a dense trajectory. Breaking/placing attempts remain unconfirmed until matching cell changes are observed. Breathing incidents link interrupted tasks, safety transitions, and recovery. Safety release alone does not establish recovery.

## Concepts and display

The existing descriptor framework accepts `group: 'internal'`, `evidence: 'experience'`, and `inputs: ['sensory', 'experience']`. Evaluators receive a fourth, isolated experience-window argument. Missing, stale, dead-player, or mismatched-context input is unavailable. Internal state resets across experience contexts. Experience revisions can trigger publication without a new environmental sample.

| Concept | Evidence |
| --- | --- |
| FEAR | Current submerged low air, active emergency safety, or recent health loss. |
| FRUSTRATION | Repeated unresolved failures toward the same goal; unrelated failures do not combine, and matching success clears the sequence. |
| RELIEF | Recorded danger followed by observed breathing recovery and current breathable conditions. |
| SATISFACTION | An observed task attempt reports terminal success; planner/replay completion alone is insufficient. |

Assessments carry reasons and evidence IDs. They use the established activation smoothing and do not alter motor/control policy.

The Minecraft bar separates Internal from Observed columns with independently stale/unavailable rows. The route HUD stays separate. Concept Web adds an Internal column/scope, experience-input wires, live activation labels/lighting, and inspectable evidence. `/api/concept-live` reads the atomic `bots/andy/concept state/latest.json` publication; stale input cannot light a node.

Internal activations use existing `concept.activation` events, `[CONCEPT_ACTIVATION]` chain records, and continuous `debug logs/concept_v2_*.jsonl` records. Logs preserve groups, per-concept validity, reasons, evidence IDs, and changes. Concept Replay's recent picker includes activation logs and offers a separate observed/internal activation track and Internal column, independent of route tracks.

## Verification and runtime

Node tests cover evidence/result separation, same-goal failures, recovery, persistence/restart, context/gap isolation, replay deduplication/pagination, activation with unchanged environmental samples, chain logging, web freshness, and activation replay. Java tests cover BODY event capture, bounded replay, and independent HUD grouping/freshness.

The browser probe uses production Web/replay modules with a synthetic feed. The Minecraft probe renders the real HUD against a fake BODY, checks all four Internal rows and FEAR ignition, verifies U and saved visibility, and checks sensory/experience RPC against a separate real BODY. Probe mods are excluded from the release and gameplay profile. Fixtures do not establish a real survival drowning or mining episode.

Cognition and visualizer processes must restart to load new code; BODY and operator clients must restart to load new Minecraft classes.
