# Mindcraft GraphML Visualizer

## Native Memory View

Material repair circuits are also read from `bots/andy/memories/material-repairs/`.
The native runner saves a reusable circuit before attempting its acquisition;
the graph's revision includes these files so new repair subloops appear without
a new GraphML export. `Material repair loops` toggles their nodes/connections.
They are visible independently of placeholder failure leaves. A purple double
triangle is the repeat detector, whose selected-node details expose its limit;
the pink dashed tee connection sends suppression to the original action.
In chain layout, each circuit has reserved rows below its caller chain. Learned
acquisition chains retain their actual definitions and source paths. See
`bots/andy/memories/README.md` for persistence, counters, and portal boundaries.

The Graph tab now defaults to `/api/native-memory`, decoded directly from the native
runner's configured JSON source using its existing read-only `loadEntries()` method.
It does not need a GraphML export or combine legacy `task_memories.json` entries.
`native_memory.js` handles server-side decoding; `public/native-memory-parser.js`
adapts that JSON to the canvas. Portal details use the runtime symbolic topology
builder. Expanded procedure nodes retain their original definition and generator
provenance in raw attributes. Command-chain success connections now come from the
same validated sequence consumed by the runner. Array order defines success order;
contradictory stored targets reject the update. Preflight derives its selected
sequence without rewriting the saved definition. See `docs/native-memory-sequence.md`.
Failure connections indicate unresolved failure after eligible native material repair;
they are not an editable replacement for the runner's recovery policy.
Detailed portal-program nodes start collapsed; select a replay node and use
Expand program steps to inspect its function's symbolic actions and branches.

Visible pages check revisions every 1.5 seconds. Unchanged revisions return no graph
payload and do not rerun layout. Definition changes refresh the view; code changes
require restarting the visualizer to reload imported code. The revision describes
the source inspected by this reader, not proof of the revision in a running Andy.

Sleep, REM, and their Implement operation are temporarily disabled. Native mode is
read-only: graphical rename/delete/save/undo cannot modify executable memory through
the old task-memory or GraphML-overlay routes. Local GraphML remains an explicit
inspection option; Reload Native Memory returns to the native source.

The initial native view was visualizer-only; sequence validation is now shared with
the native runner. Higher-order definitions
still live at `bots/andy/native_chains.json`, with procedure builders and native motor
implementations at their existing paths. Moving definitions into a dedicated memory
folder, publishing actual run/node IDs, or enabling arbitrary branching through
graph edits remains separate work. No duplicate memory folder is
introduced here.

Standalone local viewer for Andy memory graph exports. It is intentionally separate from the Mindcraft `localhost:8080` UI so a `.graphml` snapshot can be inspected quickly without starting the bot or loading the heavier memory visualizer.

## Install

From this directory:

```bash
npm install
```

From the repository root, the convenience script uses this package:

```bash
npm run graph-viz -- --file /path/to/andy.graphml
```

## Run With A Specific File

```bash
npm start -- --file /Users/wavy/Desktop/andy.graphml
```

or from the repository root:

```bash
npm run graph-viz -- --file /Users/wavy/Desktop/andy.graphml
```

The server prints the local URL, normally:

```text
http://127.0.0.1:8766
```

## Run Against Andy's Export Directory

Mindcraft currently writes GraphML snapshots under:

```text
src/mindcraft/public/memory-exports/
```

To scan that directory and load the newest `.graphml` file:

```bash
npm run graph-viz -- --watch-dir ./src/mindcraft/public/memory-exports
```

The visualizer watches the directory with `fs.watch`. When a newer or updated `.graphml` file appears, the browser receives a small server-sent event and reloads the latest export. If you have manually opened a local file in the browser, automatic reload pauses so your manual inspection is not replaced unexpectedly; press `Refresh Latest Export` to switch back.

You can also copy `config.example.json` to `config.local.json` in this directory and edit `file`, `watchDir`, `host`, or `port`.

## Controls

- `Open GraphML File` loads any local `.graphml` file in the browser.
- `Load Log` replays `CHAIN_SIGNAL`/`CHAIN_SIGNAL_IN` activity without moving the camera. P is a purple glowing segment and S is blue; each segment follows the rendered edge curve, then crosses the upper half of the destination node's perimeter. Non-signal log lines update the replay summary without adding one-second pauses.
- `Refresh Latest Export` fetches the newest configured server-side export.
- `Export directory` plus `Watch` changes the watched folder without restarting the server.
- Layout modes include `Layered by depth`, `Chain-oriented`, `Force / Organic`, and `Breadthfirst`.
- The `Graph` and `Concept Web` tabs switch between the executable GraphML chain view and a passive placeholder concept web. The current seed concepts are `surface`, `tree`, `river`, `cave`, and `water`; they are shown for inspection only and are not linked into planning logic yet.
- `Fit`, `Relayout`, and `Reset` adjust the camera and layout.
- Failure edges and placeholder failure leaves are hidden by default on page load. Use `Failure edges` to inspect red routes, and `Placeholder failure leaves` to show plain final-failure nodes. Named functional failure nodes, such as crafting-table repair/lackage nodes, stay visible.
- `Sleep State` sends P across every visible chain, fills temporary storage cells with each node's exact `executable_commands` value and graph location, and highlights duplicate executable-command nodes in green.
- Sleep also highlights contentless non-instruction, non-chain-start nodes in pink-red. A node is contentless when it has neither an executable/raw command nor explicit ACTION code.
- Before `Sleep State` starts P-signal scanning, Sleep v2 checks `bots/andy/hippocampal-proposals/` for ready `proposal_<timestamp>.json` files. Approving a proposal installs it into `bots/andy/task_memories.json`, regenerates Andy's GraphML export, verifies the chain appears, and marks it `wired`; rejecting marks it `rejected`.
- Double-click a node to rename it. Mappable instruction and chain-node names are auto-saved to `bots/andy/task_memories.json`; visual-only nodes are saved to the persistent graph edit overlay.
- Select an instruction node and press `Delete` or `Backspace` to remove its full chain from `bots/andy/task_memories.json` and regenerate the GraphML export. A confirmation prompt appears before mutation.
- Select an ordinary node and press `Delete` or `Backspace` to remove it. Mappable chain nodes are removed from task memory and their incoming success/failure paths are rewired around the deleted node; visual-only nodes are hidden through the persistent graph edit overlay.
- `REM` uses the P counters to mark nodes with `p_signal_counter > 3` as prepare-for-chunkizing nodes, then sends G backward and forward only when that direction has more than one channel. G stops at another prepared node. Prepared nodes receiving more than 3 G arrivals emit D forward through G-touched nodes until the next prepared node.
- After REM completes, purple nodes are prepared nodes, green edges are G traces, and bright yellow sub-chains are D duplication proposals.
- `Implement` applies the current preview to the active server-side GraphML file. Sleep implementations preserve every duplicate node and connect nodes with the same exact `executable_commands` value using gray dotted `duplicate-reference` links. Each duplicate group uses a representative-to-peer star instead of an all-to-all web. REM implementations create an empty-name instructional template node on the left, duplicate the D-surviving circuit under it, and replace the original circuit region with a single call node connected back to the template by a yellow `instruction-reference` edge. It is available only when the graph was loaded through `--file`, `--watch-dir`, or `Refresh Latest Export`; browser-only manual file loads cannot be written back by the local server.
- `Undo` or `Ctrl+Z` restores the previous GraphML text for visualizer implementations. Core-memory renames and deletions are intentionally permanent and are backed up server-side before mutation.
- `Clear` removes signal pulses and temporary counters.
- Search highlights matching node labels, details, or full IDs; press Enter to center the first match.
- Edge toggles hide or show `success`, `failure`, reference/info, and gray dotted duplicate links independently. The separate placeholder-failure toggle hides only plain `failure` leaves and their incident edges.
- Type, category, and depth filters narrow visible nodes.
- Selecting a node or edge fades unrelated elements and fills the details panel with GraphML attributes.
- Node commands and ACTION payloads appear as numbered lines in the Selection panel's Code section.

## Primitive Motor replay

The tab defaults to **Keystroke connections**. Choose `digdown()`, `digside()`,
`digup()`, `towerup()`, `adaptiveTowerUp()`, `mineup()`, `align()` or `bridge()`.
Connected keyboard/mouse outputs are highlighted; selecting an output shows its
exact BODY adapter expression and source line. Hotbar selection and mouse deltas
are separate outputs. The adapter and motor source can be expanded below.

**Execution order** shows selectable numbered phases and their conditions. Blue
outputs are held together in that phase; amber outputs (marked `?` in the phase
list) depend on feedback and may occur alongside them. Release phases and repeat
loops are explicit. **All connections** returns to the complete wiring view.
`primitive_motor_sequences.js` contains read-only phase explanations with checked
Java source excerpts and line references; it is not a general Java interpreter.
Missing or changed excerpts disable that motor's phase preview. It shows logical
order, not measured durations or proof that inputs reached the running client;
use Recording replay for actual recorded timing.

`primitive_motor_catalog.js` discovers input-producing Java classes in the
BODY motor package and their native task adapters. It reads direct
`MotorSnapshot` constructions from the adapter or motor. Planner followers
appear with their source when they lack a direct snapshot constructor. The
catalog also reads BODY's held signal registrations and cognition's finite
commands to populate the Live controls and Learning panels.
The open tab checks source revisions automatically, including source additions
and deletions. **Reload sources** checks immediately. Changes to the running
motor implementations take effect when Andy BODY reloads.

**Recording replay** retains the existing log loader, synthetic demo, timeline,
seek and playback controls independently of the wiring selection.

Open **View → Primitive Motor**. Its module loads on first use; it needs no GraphML file and uses fixed SVG nodes and a canvas timeline rather than another graph layout. **Synthetic demo** shows an explicitly generated tower rhythm. It does not represent gameplay or learning success.

**Load Motor Log** accepts:

- Adaptive tower-up `online_learning_event_v1` learning journals from `bots/andy/learning log/<session-id>.jsonl`. Only `action_applied` input states animate keys; `action_requested` records do not. The source, motor phase, and policy revision appear beside the playback time. Dropped events are reported. Journal recording is owned by the native adaptive task; source changes require the updated BODY runtime before new journals appear.
- `raw_motor_episode_v1` JSONL recordings with `motor.applied` events. The existing raw recorder requires teleoperation; use the adaptive learning journal for autonomous tower-up.
- Existing `bots/andy/keystroke log/keystrokes_*.txt` files. These are explicitly approximate: release ticks are known, durations were rounded to 0.1 seconds, starts are reconstructed, and playback assumes 20 ticks/s. Session logs do not establish which task caused each input.
- Debug logs containing `[BODY_STATE]` snapshots. These are explicitly approximate because telemetry can miss presses between samples.

Pose-only motion trajectories and chain-signal logs cannot recover input timing and are rejected with an explanation. Load a single session at a time. Files are read locally in the browser, with a 64 MiB limit, and are not uploaded or written back.

At 1×, timestamped sources preserve monotonic elapsed intervals, including slow ticks. Nodes stay lit throughout holds and release immediately on their recorded boundary, without decorative fades. The transport supports pause, restart, speed, scrubbing, and tick stepping; missing tick timestamps are interpolated between known samples. The timeline supports click/drag seeking, hover duration inspection, and whole-recording or 10/30-second windows. A single playback clock drives nodes and cursor, avoiding drift from chained timers. Hidden views/tabs pause playback. Rendering is limited to browser frame precision. An unfinished recording closes holds at the last observed timestamp and displays a warning.

The optional URL hash `#primitive-motor` opens this tab directly.

### Live controls

Select **Live controls** in the Primitive Motor tab while Andy is alive and in a
world. Hold a motor button with a mouse, touch, or Space/Enter. Releasing it,
leaving the view, or losing browser focus releases the signal. The native BODY
lease also expires after a lost connection. The hold buttons use the same BODY
signals as the Minecraft held-motor key and can interrupt ongoing movement.

**Run** on a finite motor card starts that motor through the existing cognition
gateway. The **Run** motor itself is held and applies forward, sprint, and jump. Enter coordinates or distance where requested. **Stop motors** releases
the browser hold and cancels the finite run submitted by the panel. Finite runs
can continue when the tab is closed. Live controls are available through the
loopback visualizer while Minecraft teleoperation is released.

## Concept Monitor

Open **View → Concept Monitor** or `/#concept-monitor` for the live board.

**Is** teaches an object concept. Enter its name, choose **Applies** or **Reject**,
and click **Start**. Pick a block from the live view or use Andy’s crosshair.
Move around the object in tele-op, then **Pause and save**. Each scan stores one
accumulated attributed graph and several sampled views. Click **Finish Learning**
to evaluate future views against the saved examples.

**To** teaches a relation. The first participant defaults to Andy. Select the
second participant in the live view and label moments with **Applies** or
**Doesn’t apply**. You can point to a block for the first participant as well.
**Finish Learning** uses both positive and negative examples. Its activation
follows the selected pair in Andy’s body-relative frame. Retarget to apply the
relation to a new object.

Examples and the last finished model persist in
`bots/andy/long-term-memory/concept-teaching.json`. Reopen a saved concept to add
examples. The teaching tabs show live activation and uncertainty. Finished
concepts also publish to the live board and Minecraft HUD.

**Is** offers three ways to teach a concept.

- **Structure Dotting** includes the graph editor and saved-graph search.
  Saving a structure makes it the source of live graph activation. Autoporting
  graph search loads the latest saved TREE structure when tree harvesting starts.
  A one-node structure
  has zero edges. For Ground, use **Material and shape**, **grass block**,
  and **horizontal**. A contiguous grass patch matches. One isolated grass
  block has undetermined orientation and is a negative example.
- **Sample dotting** saves positive and negative graph examples under a fixed
  feature distance. Open **Inspect and refine** to edit a scan’s nodes and
  edges. An **Include** mark limits the graph to the selected elements and
  the anchor. **Exclude** removes the marked elements. **Save refinement**
  updates trained examples and preserves the original scan.
- **Concept dotting** applies a directed rule such as **Ground is not Tree**.
  For saved structures, complete Ground matches remove shared graph nodes
  and their links from TREE’s evaluation graph. The teaching preview still uses
  the saved sample refinements. Both concepts can activate in the same frame.

The live ray grid marks retained evidence in green and removed evidence in red.
Use **Live edges** to inspect which links were evaluated. An empty evaluation
graph gives zero activation, and an unavailable live frame leaves the score unavailable.
Observed, internal and route/derived concepts stay in separate groups. Rows remain
in catalog order by default; highest-activation ordering is optional within each
group. Search, group and fresh-only filters, pause/resume and refresh are available.
Select a concept for its evidence IDs, target, definition, source references and
declared motor associations. Associations are not motor-execution telemetry.

The board reuses `/api/concept-web` and `/api/concept-live`, which reads Andy's
`bots/andy/concept state/latest.json`; it does not read GraphML for live values,
compute new concept activation, write memory or send game controls. Polling runs
every 500 ms only while this tab and the browser page are visible and unpaused.
Both publication and per-concept observations must be fresh (1.5 seconds).
Unavailable/stale values display a dash, not zero. Route previews are explicitly
unmeasured, rather than borrowing similarly named observed-concept values.

Sparklines keep up to 64 distinct observations over 30 seconds in browser memory.
Repeated snapshots add no samples; missing data breaks the trace. Histories reset
when player/dimension/context changes or publication time moves backward. They
are not persisted and begin when the monitor opens. Pausing freezes the displayed
snapshot; resume rechecks freshness before fetching. Actual gameplay publication
still requires Andy's cognition service to be running.

The recurring-graphs panel analyzes Andy's 7×7 raycast on demand or in **Live**
mode. **World blobs and edges** uses same-material face contact in world
coordinates and can join observations across frames in Live mode. A single
distinct block is retained as evidence, a straight run starts at two blocks,
and a blob starts at three blocks spanning at least two axes.

**Grid patches** groups same-material, four-neighbor ray cells in the current
view. Multiple rays hitting the same world block count once. Copy a patch
highlight to draw its approximate world-space line or ring in Minecraft.

After an analysis, **Geospatial graphs** shows either feature set in the same
world-space projection. World blobs use their observed bounds and straight
runs render as lines. Grid patches use their Minecraft highlight geometry.
Links connect the nearest observed blocks and show direction and distance.
Select a link for its two coordinates, or a shape for its size and copyable
highlight. Far links are hidden by default. The axes are aligned with Andy's
sampled yaw for a snapshot and with the world for Live.

## Concept Replay

Open **View → Concept Replay** or use the URL hash `#concept-replay`. This view matches Primitive Motor: one persistent SVG node for each recorded concept, with activation strength controlling brightness, a shared playback clock, a concept-strength timeline, and a separate decision-node progress strip. Nodes are reused as the route grows; a concept is not duplicated for each phase. The view loads on first use, pauses when hidden, and sends no planner requests or controls.

The loader parses the complete file before choosing the last explicitly finalized route. It marks **Final selected**, reconstructs that route's ancestry, and plays only its growth samples by default. `route_selected` is a provisional winner and cannot override finalization. Older files use finalized preview snapshots or execution handoffs. If the newest replan did not finalize, the last finalized route is qualified as belonging to an earlier pass. Logs without a final route require an explicit alternative selection. **Play after loading** is checked by default; uncheck it for paused inspection. **Route** and its filter let you inspect alternatives later, while **Final selected route** restores the default.

**Synthetic demo** defaults to the finalized SURFACE → CAVE → DIG_SIDE route; select Route 1 to inspect its OFFDIRECTION activation and pruning. **Recent recordings** lists native journals from `bots/andy/path-plan log/`; **Load Concept Logs** reads local JSONL/text files totaling up to 64 MiB. Multiple timestamped files align using recorded UTC anchors, with monotonic intervals retained inside each journal. Untimestamped previews must be loaded alone.

New `<UTC>_concept_search_<id>.jsonl` journals use `concept_search_event_v1`. They record branch/prefix IDs and parents, full concept vectors, ordered spatial concept evidence, prune/reactivation/selection decisions, and explicit motor requests/calls/completions. Recording covers manual `conceptgrow`, `conceptgrowto`, finalized-preview handoff, system concept approach queries used by collection/chains, and `conceptplan`. A shared asynchronous writer uses bounded queues and reports dropped records. The recorder is passive and does not change concept weights, motor selection, or route policy. New recording requires the BODY runtime to load the updated build; building a JAR does not update an already-running JVM.

Older journals remain supported. UTC navigation journals are marked **Timed snapshots**; previews without timestamps are marked **Reconstructed timing** and use their search-tick counters at an assumed 20 Hz. Only snapshots of matching ancestry/prefix geometry contribute to the chosen route. Several spatial phases captured in one snapshot keep its same timestamp; sample stepping can inspect them individually. No artificial delays are inserted. Missing candidates do not imply pruning. Route/prefix IDs preserve ancestry; missing prefixes are labeled. The concept bank includes every channel found in the recorded vectors, with onset at 0.20 and off at 0.10 using the existing boundary hysteresis. The inspector retains costs, reasons, and original values even when a dismissed route is visually inactive.

Purple concept lights describe hypothetical route assessments, rather than live BODY concepts. The decision strip shows proposed motors and motor/concept boundaries. Explicit motor-call records appear separately; a call does not prove completion. Pruning switches the chosen alternative's bank off at the recorded boundary without decorative timing. Use sample stepping to inspect fast or simultaneous updates, or tick stepping to jump between recorded search ticks. New `route_concept_update` events record the actual within-phase evaluation time, full vector, parent/phase ID, update index and node-boundary reasons. Their values take precedence over later averaged phase summaries.

Chain debug logs now include `[CONCEPT_PATH]` records with request, chain, node, and command context. Their relation is **observed during the chain node**, not proof that the node caused an independently started preview. Dedicated system-approach journals identify their origin directly. `[CONCEPT_ACTIVATION]` live BODY observations remain separate from hypothetical route concepts. Old chain logs containing only live concept observations cannot recover missing planner history.

## Visual Encoding

- Nodes use a blue base for command-style nodes, with v3 type colors for instruction red, action orange, semantic purple, and pin-finder green.
- Node size scales mildly with `activation_count` and `shared_across_chains`, capped so shared nodes do not dominate the canvas.
- Directed edges always use arrowheads.
- `failure` edges are red.
- `success` edges are cool blue-white.
- `instruction-reference` edges are orange and dashed.
- Unknown edge types are gray.
- Edge width scales mildly with GraphML `weight`.
- Sleep/REM overlays use purple for prepared nodes, green for G traces/duplicate nodes, and yellow for D chunk proposals or instruction-reference replacement links.
- Signal traces use purple for P chain scans, blue for S execution/resume, green for G chunk preparation, and amber for D duplication. A single device-pixel-aware canvas redraws all active traces from Cytoscape's rendered coordinates every animation frame, so pan and zoom remain usable without signal drift.

## Notes

GraphML parsing happens in the browser with `DOMParser`. Key declarations are used to map GraphML key IDs like `node_label` and `edge_chain_ids` to semantic names like `label` and `chain_ids`, and unknown future attributes remain visible in the raw attributes panel.

The default layout is `Chain-oriented` because Andy's memory graph exports include useful `depth` and `chain_ids` fields. For a stricter column view, switch to `Layered by depth`; for a more organic cluster view, switch to `Force / Organic`. Layout runs only when a graph is loaded or when `Relayout` is pressed.


### Implemented Concept Web

Open `#concept-web` for the native source map. Its catalog reads the current
`ConceptModel` and observation registries, and documents motor functions and
possible primitive inputs with source paths. Select a node or wire to inspect
its reason, or use **Focus connections** to isolate an association. Scope filters
show routing, passive observation, or all motor functions. Observed SURFACE/CAVE
and route SURFACE/CAVE are separate nodes because their values have different
provenance. Unwired planner skills, read-only checks, and empty extensions are
explicitly marked. This map does not replay or dispatch input; use Concept Replay
for recorded timing.

The stack launcher starts/reuses port 8766 without opening a browser tab. Refresh your existing `http://127.0.0.1:8766/?memory=20261103#graph` tab once the launcher reports it ready.


## Visual concept cells

Concept Web now includes a clickable 7×7 view-cell support panel and a link to
`/place-cells.html` on the same local server. Current body publications contain
cell identities, observed features, feature-to-concept connections, deduplicated
world-cell links and attended-region/alignment data. The viewer labels stale
or recorded evidence and accepts saved body/concept frames as local JSON files.
The displayed weights are support connections rather than additive causal shares
of activation. Snapshot replay and UI evidence are under
`verification/place-cell-alignment/`; browser fixtures never overwrite the live
concept publication. Refresh the page and restart cognition after updating.

### Primitive attention control

The Concept Monitor includes **Random primitive attention** (0–1), backed by the native eight-slot block/fluid evaluator pool. Zero disables only random requests; task/explicit requests retain priority. One fills spare slots with distinct currently observed candidates when available. Exact block/fluid registry names appear without an authored per-type evaluator. Muted is distinct from fresh zero. See [primitive attention](../../docs/primitive-attention.md) and [verification](../../verification/primitive-attention/README.md).

## Action Concepts and Skill Dotter

In **Concept Monitor → Action**, choose a teleop recording or turn on **Follow live**.
The timeline aligns proprioceptive feature intervals with recorded motor state
changes on the client's tick clock. Recurring patterns show overlapping or
closely spaced pairs and triples of physical features. Select a pattern to
highlight an occurrence as a possible sample.

1. Add an action concept and optionally assign a motor chord under **Structure
   Dotting**. The chord drives the attempted-action lane.
2. Under **Sample Dotting**, select a recording interval or click **Start sample**,
   perform the action in Minecraft teleop, and click **Finish sample**. Set the
   clip boundaries in seconds and save it as positive or negative. Include
   takeoff and landing when demonstrating a jump.
3. Under **Concept Dotting**, use mutual exclusions for concepts that should
   compete for the same time window. The stronger positive match after negative
   evidence wins and ties suppress both. Learn multiple durations and headings
   to compare repeatability.

**Skill Dotter** accepts a typed desired effect, a preset, or a world target
relative to the latest pose of the selected recording. It ranks mean observed
effects using a scaled dot product and shows each axis contribution. The
wanting vector is normalized, so its component sizes are relative weights for
ranking. Starting context selects grounded or airborne evidence. **Replay
selected demonstration** plays one representative movement and look sequence
from that context through BODY, with observed effects shown afterward. The
playback starts only on an explicit request and requires released teleop.
This V1 retrieves individual demonstrations, including combinations performed
together in one example.

Long-term memory stores samples, structure bindings, exclusions, and the last
Wanting Stream value in `action-concepts.json`. Saved samples retain their own
feature intervals and supported motor frames. Fresh BODY recordings provide
per-tick proprioception, while older recordings retain their 10-tick
resolution. Use the updated BODY build for per-tick capture and playback.

The temporal encoder uses velocity and rotation thresholds, interval
relations, and eight relative-time bands for sample similarity. Matching
uses the active portion of each demonstration, with the original clip saved
for inspection and replay. The timeline aligns learned activations with the
physical intervals that supported each match. With Follow live enabled, a
match can fill in earlier ticks as the motion unfolds. Starting context in the ranker is ground contact. Environment and terrain conditions,
a learned encoder, and skill composition remain research questions.
