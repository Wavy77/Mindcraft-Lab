# Primitive attention and the monitor slider

Implemented scope: LOG, LEAVES, WATER, and automatically observed exact block/fluid identities. A primitive here does not require spatial/combinatorial interpretation. SURFACE, CAVE, EDGE, and other contextual, temporal, internal, goal, or motor concepts remain outside this pool. See [architecture](primitive-concept-architecture.md).

## Runtime

`conceptgrow/PrimitiveConceptAttention.java` owns eight native evaluation slots. Catalog entries are not continuously running workers. All primitive feature weights start at zero. Admitted requests select existence, closeness, and quantity; only nonzero feature channels contribute. Existence is 0/1; closeness is `max(0, 1 - nearest/range)`; quantity is `min(1, unique_matching_blocks/saturation)`. Nonnegative request weights normalize to sum one. An all-zero request releases that owner's binding. No distance exponential or inverse-square is introduced.

One first-hit block observed by several rays counts once, by position. Raw sensor identities and measurements stay available even while their primitive activation is muted. Muted values are invalid/unavailable current activations, not fresh zero observations. An admitted evaluator with an adequately observed field and no matches returns a fresh zero. A partially observed field cannot confidently report absence. Full sensory unavailability cannot produce a fresh primitive output.

TREE attention/harvest automatically requests existence on LOG and LEAVES, including when random intensity is zero. Active water collection similarly requests WATER. These task requests release on task/goal completion. Other concept-only clients can request feature weights explicitly through the native interface below. No task, planner, teleop, or motor API is invoked by slider changes.

Task dependencies have priority, then explicit requests, then random requests. Requests for the same primitive share its slot; the highest-priority request wins rather than blending conflicting profiles. Equal-priority requests resolve deterministically by owner. Excess explicit requests remain deferred/muted. Feature-profile changes invalidate a previous value until a new native observation evaluates it. Native world/player context changes clear primitive evidence and bindings; intensity is retained for the BODY process lifetime. It defaults to zero after a BODY restart and is not persisted to disk.

The bounded session catalog holds the three groups and up to 64 discovered exact block/fluid types. It retires the least recently observed unrequested exact type when full. Canonical registry IDs are retained; short stable hashed wire IDs fit the existing HUD protocol. Fallback display names are registry IDs, truncated only for the current HUD label bound. No semantic meaning is inferred for a newly encountered block. This is a bounded observed catalog, not a persistent unlimited vocabulary.

## Random exploration hyperparameter

The Concept Monitor provides Random primitive attention from 0 to 1.

- Zero adds no random requests and releases existing random bindings. Task/explicit requests remain.
- One fills all free primitive slots, provided enough eligible distinct currently observed concepts exist. It cannot invent unseen types to fill missing candidates.
- Every second, each free slot is admitted independently with probability equal to the slider value. At 0.5 with eight free slots, expected occupancy is four, rather than always exactly four.
- Candidates are sampled uniformly without replacement from currently observed exact block/fluid identities and matching known families. The same semantic family and one of its exact block types are distinct concepts, so both can be selected. Repeated rays do not increase a type's draw probability.
- Random requests enable existence only: weights `[1,0,0]`. They do not randomize closeness/quantity weights or change goal thresholds.
- Admitted outputs update on native eye observations. The random draw is held between one-second rounds, while actual evidence and values continue updating.

The monitor shows the setting, occupancy, request owners, feature weights, active outputs, and muted rows. Exact-ID rows join automatically. The existing Minecraft top-four HUD ranks fresh admitted outputs from the same publication; no extra registered HUD rows or layout rebuild is needed. Complete cell evidence stays in the inspection publication; the compact HUD publication carries activations/catalog/validity.

## Native concept-only request interface

`concept.attention.request` with a `request_id` responds as `concept.attention.response`, preserving that ID. Operations:

- `status` reads the current pool.
- `set_exploration` takes numeric `intensity` in [0,1].
- `request` takes `owner`, known `concept_id`, `weights` with existence/closeness/quantity (omitted components zero), optional `range` (default 8), `saturation` (default 8), and `ttl_ms` (100–60000, default 5000).
- `release` removes that owner's requests.

These are IPC operation descriptions, not Minecraft chat commands. The web endpoint exposes only status and exploration intensity; it does not expose arbitrary request operations or native commands.

`GET /api/concept-attention` reads status. Same-origin loopback JSON `POST /api/concept-attention` accepts only `{intensity: number}`. The server's concept bridge authenticates through the existing local BODY protocol without exposing its secret to the browser. A failed connection/ack/response is shown as an error; the slider is not a decorative local-only preference.

## Composition and downstream boundary

Native BODY primitive outputs replace the old fixed 0.65 LOG/LEAVES live activation. Cognition adopts those values and per-concept muted/valid state, avoiding a raw-feature/decay fallback that would revive a muted primitive. Native TREE composition consumes admitted LOG/LEAVES features. Its weights, CLOSE/OFF logic, goal thresholds, motor associations, planner paths, and task dispatch remain in their existing consumers. Their numerical inputs can change because the primitive formula changed, as requested.

Archived/hypothetical diffuser evaluators retain their existing isolated simulation semantics; the slider controls Andy's actual native primitive owner. It does not start a diffuser, raycast hypothetical poses, issue a search, or dispatch a movement command. Random admitted inputs can affect an already active consumer through the existing concept wiring; no new downstream application is added.

## Verification

Native tests cover no evaluation at zero, eight-slot bounds, task priority/retention at zero, water dependency release, stochastic occupancy and held draws, unique-block counting, normalized mixed weights, feature laziness, expiry, unknown evidence, bounded raw naming, and native observer publication. Node tests cover the restricted correlated bridge, invalid input, timeout cleanup, dynamic rows, muted states, and native-over-raw publication. The production monitor browser fixture checks zero/one controls, eight slots, unknown labels, feature inspection, return to muted, error rendering, and mobile width. Test counts, screenshots, and deployment/live status are in `verification/primitive-attention/`.
