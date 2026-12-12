# Primitive concept architecture

Saved: 2026-11-17, America/Los_Angeles. Revision 3: block/fluid-only primitives and stochastic attention.
Status: architecture and implementation boundary. The block/fluid primitive pool, feature requests, and Concept Monitor exploration slider are implemented; see docs/primitive-attention.md for protocol, stochastic scheduling, and validation. Broader file-layout/persistence proposals below remain design notes.

## Direction

Maintain a large catalog of addressable primitive concepts while allowing attention to select only a small number for evaluation. Use a shared primitive evaluator rather than writing a new evaluator file for every block type. Concepts default to muted with existence, closeness, and quantity weights all zero. An attention request (the proposed conceptual "request socket") supplies nonzero feature weights and requests an evaluation slot; it cannot exceed the scheduler budget.

Proposed default: eight simultaneous primitive processing slots, configurable within the discussed seven-to-eight range. Eight is a planning default, not an implemented or experimentally established limit. Showing four HUD rows is a separate presentation choice and does not define the processing budget.

Automatic recognition of a block registry identity does not assign a new abstract meaning. A newly observed block can be listed using its raw identity or mechanically generated name, without claiming that Andy understands its uses or relations.

## Confirmed revision: zero-default feature weights

The request socket is an input to the primitive's feature weights. It does not merely request an already running value. Every primitive starts with all three weights zero:

    existence = 0
    closeness = 0
    quantity = 0

A catalog entry or authored matcher alone does not enable any feature. In particular, existence is the common requested feature, but is not automatically enabled by default. The earlier illustrative mixed profile is an example of an explicit request, not a default.

A request with nonzero feature weights makes a binding eligible for an attention slot. Actual processing begins only after the scheduler grants that slot. The all-zero vector is muted and consumes no scoring slot. A muted evaluator is skipped, rather than running and multiplying the finished result by zero.

Use one weight vector per binding. New bindings initialize every unspecified component to zero. Updates target a particular binding, update its requested vector atomically, and carry a profile version. Release/expiry removes the binding's request; it cannot leave an orphaned nonzero weight or a fresh old activation behind. Reads and HUD visibility never enable weights.

Normalize a nonzero vector when it changes. If the raw request strengths are sE, sC, sQ and S=sE+sC+sQ, use wE=sE/S, wC=sC/S, wQ=sQ/S only when S>0. If S=0, remain muted; do not divide by zero, substitute equal weights, or use a softmax that would activate all three features. These signals choose relative feature emphasis. A lone positive strength normalizes to weight one; a separate amplitude/gain mechanism is deferred.

| Request strengths (existence, closeness, quantity) | Effective weights | Meaning |
|---|---|---|
| (0, 0, 0) | No active vector | Muted; evaluator not called |
| (1, 0, 0) | (1, 0, 0) | Existence only |
| (0, 1, 0) | (0, 1, 0) | Closeness only |
| (0, 0, 1) | (0, 0, 1) | Quantity only |
| (1, 1, 0) | (0.5, 0.5, 0) | Existence and closeness |
| (1, 3, 0) | (0.25, 0.75, 0) | More emphasis on closeness |

The scheduler should evaluate only enabled feature channels, reusing already available shared sensory statistics. An existence-only request needs no concept-level proximity or abundance calculation. Closeness-only or quantity-only still require identifying matching observed evidence: a zero existence weight does not permit closeness/quantity to activate without any match.

## Three separate quantities

| Quantity | Meaning | Proposed policy |
|---|---|---|
| Catalog size | Concepts Andy can name, display, remember, or request | May contain many block types and curated concepts |
| Processing slots | Distinct primitive outputs attention currently allows to be evaluated | At most eight by default |
| HUD rows | Concepts currently drawn on screen | Top four may remain the compact view; a catalog view can include muted entries |

One admitted concept/region/profile binding occupies one slot even if it enables all three feature channels; the features do not each consume a slot. Distinct bindings count separately unless their complete requested output can be shared.

Catalog admission consumes storage/metadata work, not an evaluation slot. Opening a catalog or displaying a row must not implicitly unmute a concept. A muted catalog entry does not need its own worker or continuously running scoring function.

The count cap bounds the number of active primitive outputs, not total CPU time. Shared sensing and any derived or internal concepts still need explicit accounting; they must not become an unbounded hidden evaluation path.

## Observation and registration

1. Sample the shared eye-ray field once per observation cycle. Keep raw block IDs, unique block positions, ray links, distances, validity, and timestamps separate from activations.
2. Build/reuse a cheap shared observation index. For example, an entry can retain the unique observed positions for each block ID and the nearest observed distance. Computing this shared sensory index does not publish concept activation for every indexed type.
3. When a previously unregistered block ID is observed, register a lightweight catalog entry. This should require no newly authored concept file and should not automatically grant a processing slot.
4. When attention selects a catalog entry, bind its identity/matcher and profile to an available generic evaluator slot. Only selected bindings produce fresh primitive activations.
5. Publish activation state and the contributing place cells. The bar and cell inspector consume these results; rendering does not select what is processed.

Use unique observed block positions when counting abundance. Several rays hitting one block count as one block. This measures visible block abundance, not the number of whole trees, and does not infer occluded blocks. Fewer ray hits can reflect visibility/sampling rather than fewer blocks in the world.

## Generic identity and semantic labels

Recommended catalog fields:

- `kind`: exact block type or curated primitive group.
- `block_id` or group key: canonical stable identity, such as `minecraft:oak_log`.
- `display_label`: optional curated semantic/display label.
- `fallback_label`: the full canonical registry ID; a humanized registry path may be used as a convenience, with the full ID still accessible.
- `profile_id`: shared feature definitions and scale configuration, with no implicit nonzero runtime weights.
- `first_seen`, `last_seen`: observation metadata, not proof of current presence.
- Runtime attention/evidence state is tracked separately from the persistent catalog definition.

For example, a new `some_mod:mottled_block` entry can appear under that exact name while muted. It does not need a new evaluator and does not automatically acquire a meaning such as "protective scaffold". Renaming a display label must not change its stable identity.

Curated groups such as LOG and LEAVES remain useful. Their matchers can aggregate exact block identities into a semantic family. An unfamiliar block can have an exact-ID primitive before any group association is assigned. Unknown blocks must not be automatically declared logs, ore, safe support, or another semantic category merely because they were discovered.

## Attention and the slot budget

An attention binding should specify:

- Concept identity or curated group matcher.
- Requested region/field of attention.
- Requested existence, closeness, and quantity strengths; zero for every component until requested.
- Distance scale and abundance saturation count.
- Priority, requester, and release/expiry conditions.

An implementation should enforce the budget at the authoritative evaluator owner. Gating only the HUD or only a cognition fallback would not mute native BODY evaluations that continue elsewhere. Avoid independent native and cognition schedulers granting additional hidden slots.

If several goals request the same concept with the same region/profile, share one binding. Different regions or profiles are different requested outputs unless an implementation explicitly shares their computation and budget accounting. A composite TREE request must explicitly request the necessary feature weights on its primitive dependencies, such as existence on LOG and LEAVES, and their unique bindings count toward the same limit. Dependency expansion cannot silently exceed eight slots.

When capacity is exhausted, defer or explicitly preempt a lower-priority binding. A preempted concept becomes muted; its old value must not remain a fresh current activation. Exact priority/preemption and minimum-hold rules are open implementation choices to test. Always-active concept exceptions, if desired, should be explicit and count toward the budget. Existing raw motor collision/fluid checks are a different layer and should not be disguised as additional concept evaluations.

The proposed attention socket enables/configures processing. A plain read of the last activation is a getter and must not itself trigger a fresh scan, evaluator, or implicit unmute. Transport details are separate from this conceptual gate.

## Activation formula

For one active primitive binding over its requested region, let:

- `n` be the number of unique observed matching blocks.
- `d_min` be their nearest observed distance, defined only when `n > 0`.
- `R > 0` be the proximity cutoff.
- `N > 0` be the abundance saturation count.

Use bounded components:

    E = 1 if n > 0, otherwise 0
    C = clamp(1 - d_min * inverse_R, 0, 1), or 0 if n = 0
    Q = clamp(n * inverse_N, 0, 1)
    A = w_existence * E + w_closeness * C + w_quantity * Q

For an admitted active binding, require nonnegative weights summing to one. All-zero weights represent a muted binding rather than an active formula. Therefore an evaluated activation remains within [0,1]. Weight normalization is within one concept binding; unrelated concepts such as LOG and LEAVES can both be strongly active. Activation values across the catalog do not have to sum to one.

Precompute `inverse_R`, `inverse_N`, and normalized weights when attention changes its configuration. The regular scoring path then uses multiplication, addition/subtraction, and min/max. No inverse-square function or exponential is required for normalization.

Optional alternatives, not required for the initial experiment:

- If starting from positions rather than an already measured distance, use `C = clamp(1 - d_min_squared * inverse_R_squared, 0, 1)` to avoid a square root. This chooses a different falloff curve and needs separate calibration.
- Smooth a bounded component `u` with `u*u*(3 - 2*u)` if rounded endpoints are useful. This needs only polynomial arithmetic.
- A separate amplitude/gain mechanism is deferred beyond this revision. Zero-weight muting must skip the evaluator rather than only scale an already computed output.

Existence-only now means E itself: a matching observation returns 1, and no observed match in an adequately observed region returns 0. The current fixed native LOG/LEAVES value 0.65 is not silently retained as a default gain in this proposal. Closeness-only returns C, and quantity-only returns Q. A mixed profile can still be requested, but nothing automatically enables its other components.

Profiles and scales must be tuned against concrete behavior rather than treated as biological constants.

An activation combining presence, proximity, and abundance is an evidence/relevance score, not a probability that a block belongs to a class. Preserve E, C, Q, enabled/evaluated flags, the weights, and contributor identities for inspection. Changing weights can change A without any world movement, so compare movement progress under a stable profile or use the underlying distance component. A profile change must not silently satisfy an arrival condition.

## Runtime and validity states

| State | Evaluator runs? | Current activation |
|---|---|---|
| Muted | No | No fresh numeric result; show a muted marker |
| Active with matching observed evidence | On new valid observations while its binding is scheduled | Computed A in [0,1] |
| Active with no matching hits in a sufficiently observed requested region | Yes | 0, meaning no match was observed there |
| Active but required evidence unavailable/stale | No valid current evaluation | Unavailable, not a confidently observed zero |

A catalog may retain the last value for history, but it must include its timestamp/state and must not present it as current after muting or preemption. Re-enabling requires appropriate fresh observation before a current value is exposed. World/player changes invalidate scoped evidence. The exact minimum coverage requirement belongs to the evidence policy and remains a calibration decision.

The generic evaluator is a pure function invoked by the scheduler. It is not one background thread per concept. A muted concept's function is skipped. An active concept updates independently of whether its HUD row happens to be visible.

## Spatial attention and bottom-up events

Keep the same concept computation addressable by observed place-cell region. Retain contributing cells/bearings so spatial policies can distinguish left and right. A single whole-view scalar loses that directional information. Requesting a region must use actual observed data, not covert candidate-pose/world scans.

The implemented bottom-up experiment is Random primitive attention in the Concept Monitor. A 0–1 intensity controls random existence-only requests into spare slots, behind task/explicit requests. A one-second lottery samples current observed block/fluid identities and known families, without evaluating all their activation features. Intensity zero releases only random requests. Intensity one fills spare slots up to the number of eligible distinct candidates. Intermediate intensity independently admits each spare slot with that probability, then selects candidates without replacement. There are no reserved extra slots or task preemptions by the random route.

## Files today: verified existing implementation

| Existing path | Responsibility |
|---|---|
| `src/native/observational_concepts/*.js` | Catalog descriptors: ID, label, color, evidence source, inputs, evaluator or native adapter. One module can export multiple descriptors. |
| `src/native/observational_concepts/builtin.js` | Metadata for built-in concepts; it does not contain every scoring rule. |
| `src/native/observational_concepts.js` | Loader/validator, approximately one-second descriptor reload watch, current 128-entry limit. |
| `src/native/concept_activation.js` | Cognition evaluation/publication, native-value adoption, discovery of new valid native concept IDs. Currently evaluates the registered set without the proposed attention-slot gate. |
| `fabric/andy-native-body/src/client/java/com/wavy/andynative/conceptgrow/` | Native isolated evaluators and observer, including LogConcept, LeavesConcept, and spatial/goal-related concepts. |
| `fabric/andy-native-body/src/client/java/com/wavy/andynative/perception/ViewEvidence.java` | Measurements/matching over actual eye-ray hits. Current native LOG/LEAVES presence features use the configured fixed strength. |
| `src/native/tree_concept.json`, `scene_concept.json`, `diffusion_concepts.json` | Existing shared rule/parameter data for their respective systems; not a generic per-block primitive catalog. |
| `fabric/andy-native-body/src/client/java/com/wavy/andynative/hud/` | Catalog-driven rendering and top-four ranking. Display filtering currently does not limit evaluator count. |
| `bots/andy/concept state/latest.json` | Generated current publication for inspection; not the authoritative definition source. |

Current dynamic native-ID registration means a new activation already produced by BODY can join the bar. It does not mean every newly observed block ID already auto-registers a primitive concept. The proposed generic block catalog is new work.

The current uppercase concept-ID validator, 48-character label bound, and 128-entry transport/catalog limit need a deliberate extension or stable wire-ID adapter before a large namespaced block catalog fits. Store full canonical identities separately from display truncation. Large catalogs should use metadata deltas/paging and compact activation updates rather than resending all block definitions every frame.

## Existing concept inventory and revision scope

Verified against the current descriptor loader on 2026-11-17: 44 registered concepts. These migration categories are design classifications, not an existing formal primitive/derived type system in the code. All 44 are listed once below so the scope is explicit.

### Direct generic primitive migration: 3 existing concepts

| Existing concept | Current evidence/matcher | Proposed revision |
|---|---|---|
| LOG | First-hit block IDs matching log/wood/stem/hyphae suffixes; fixed native strength 0.65 | Keep a curated LOG group matcher over registry IDs; replace fixed-strength output with requested E/C/Q channels. All weights start zero. |
| LEAVES | First-hit block IDs ending in `_leaves`; fixed native strength 0.65 | Keep a curated leaf group matcher; requested E/C/Q over unique observed blocks, muted until requested. |
| WATER | Observed water fluid/block evidence; existing paths also incorporate bodily water contact | Declare the binding's evidence scope. Give observed water E/C/Q using declared block/fluid counting rules; do not silently mix visual quantity, submersion, and task state. Raw water/contact safety measurements remain separate from a requested concept score. |

Every automatically discovered exact block ID also becomes eligible for this generic path, without a new evaluator file. Exact-ID entries are new catalog data; they are not 44 existing prewritten concepts. This can include an exact lava block/fluid primitive, but that does not make the existing LAVA_POOL region concept equivalent to a single lava block.

### Spatial/contextual interpretations outside this primitive pool: 9 existing concepts

The user clarified that a primitive activates without spatial/combinatorial interpretation: it is a block/fluid identity or curated block/fluid family. These nine concepts are therefore not primitives and do not consume the eight primitive slots. Their native evidence rules and downstream interpretation remain concept-specific.

| Existing concept | Evidence to preserve |
|---|---|
| SURFACE | Observed surface/canopy and ground context; no implication that seeing one block proves surface. |
| CAVE | Local enclosure/cavity evidence, including observed natural roof/floor relationships. |
| EDGE | Observed support boundary/drop and its bearing/distance; unrelated to a block named edge. |
| GAP | Observed unsupported interval with support beyond it. |
| HEADROOM | Clearance above the body envelope. |
| LANDING | Observed support extent and body clearance. |
| SAFESTAND | Combined stance support, clearance, and observed hazards. |
| ELEVATION | Observed height/terrain variation, distinct from active ascent. |
| PERCEPTION_UNCERTAINTY | Sensory coverage and unknown geometry; distinct from route UNCERTAINTY. |

For these adapters, an existence request selects the appropriate bounded property/evidence response; it need not be a binary block-ID match. Closeness or quantity channels stay zero/unsupported until a meaningful measurement is explicitly specified. For example, counting "caves" requires a definition of distinct observed cave regions. Do not pretend that counting stone blocks provides cave quantity. A feature that already incorporates distance must not be counted twice without an explicit model.

### Other registered concepts: 32, retain their distinct semantics

| Category | Existing IDs | Migration boundary |
|---|---|---|
| Composite resource/terrain interpretations (9) | TREE, RIVER, LAVA_POOL, SURFACEPOOL, BURIEDPOOL, OPEN, WALL, FLOWDANGER, ISOLATED | Read requested primitive/specialized evidence; preserve their own composition/context rules. RIVER currently has a reserved context input rather than a functioning rich river recognizer. OPEN/WALL here are lava-scenario concepts. |
| Target relations and temporal/body observations (5) | CLOSENESS, OCCLUDED, APPROACHING, STUCK, REPETITION | Retain attention-target, visibility, motion-window, or repeated-action semantics. Do not replace them with counts of matching blocks. |
| Goal and policy signals (4) | CLOSE, OFF, DIGSITE, GOAL | Consume requested, fresh evidence with explicit goal scope. Keep completion and direction policies separate from primitive recognition. CLOSE differs from the scene concept CLOSENESS. |
| Motor/route state and cost signals (10) | DOWNHILL, UPHILL, GOINGUP, DIGDOWN, DIGSIDE, BRIDGE, TUNNELING, OFFDIRECTION, SWITCHMOTOR, UNCERTAINTY | Preserve motor/route evidence and cost meanings. GOINGUP is motor-related, ELEVATION is observational. Their scheduling integration is a separate decision, not an automatic generic E/C/Q conversion. |
| Internal experience interpretations (4) | FEAR, FRUSTRATION, RELIEF, SATISFACTION | Retain factual experience and time-window inputs; not block-identity primitives. |

The concrete scorer revision targets LOG, LEAVES, WATER, and the new exact-ID entries. The nine spatial/contextual signals above are excluded by the clarified primitive definition. The other 32 require dependency/scheduling audits wherever they consume primitive data, but their scoring formulas are not automatically replaced. This distinction avoids claiming that an eight-primitive-slot limit already caps all concept-system work.

No consumer may read an unrequested primitive from a hidden always-running fallback and call it fresh. Disabled primitive feature channels must not reappear as fresh outputs through another concept-side calculation; consumers needing those primitive features request them explicitly. Raw physical geometry used by motor collision checks remains a separate layer. Native ViewEvidence/ConceptObservation, cognition built-ins, native-value adoption, and composite dependencies all need an explicit migration audit. During staged migration, report precisely which concepts use the new gate rather than presenting a partially migrated system as fully attention-limited.

## Suggested future file responsibilities

These are proposed files/responsibilities, not files created or runtime APIs implemented by this planning pass:

- Shared primitive activation profiles: declarative weights and scales.
- Semantic aliases/group matchers: only curated associations, separate from observed exact-ID entries.
- Generated per-agent block catalog: persistent exact identities and optional labels; data, not one source file per block.
- One generic primitive evaluator: shared E/C/Q computation at the authoritative BODY owner.
- Attention-slot scheduler: enforce eight active bindings, dependency accounting, request/release/preemption, and states.
- Catalog/HUD adapter: automatically expose identities and fallback names without waking their evaluator.

Keep evaluator formulas, sensing, attention scheduling, semantic naming, and presentation separate. Shared read-only observation inputs and bounded asynchronous publication from the existing lag fix should be retained.

## First implementation/validation pass

1. Add the generic scorer with every feature weight initially zero. Explicitly request existence-only, closeness-only, quantity-only, and mixed profiles; test zero-vector muting, bounds, and duplicate-ray deduplication.
2. Add attention scheduling; verify no more than eight unique primitive bindings are evaluated, including dependencies, muted evaluators are not called, and zero-weight feature channels are skipped.
3. Add automatic exact-block registration and fallback labels. Observe an unfamiliar block and verify it appears while remaining muted until selected.
4. Keep all catalog identities inspectable while the HUD displays only the chosen rows. Test that hiding or showing a row does not alter the slot allocation.
5. Test feature updates, release/expiry, muting, preemption, stale evidence, world changes, and profile-version changes without invented movement progress. Confirm that new sockets do not inherit old feature weights.
6. Compare fixed-strength activation, dynamic activation, and gated dynamic activation separately. Measure perception, evaluation, copying, publication, and rendering costs separately. GPU offload is a later batching decision, not a requirement for this small bounded scorer.

Neuroscience is inspiration here: selective processing, gain, and competition are useful analogies, but the exact slot count and three-term formula are engineering hypotheses, not claims about literal human-brain architecture.
