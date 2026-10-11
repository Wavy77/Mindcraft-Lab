# Mindcraft GraphML Visualizer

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
http://127.0.0.1:8765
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

Open **View → Primitive Motor**. Its module loads on first use; it needs no GraphML file and uses fixed SVG nodes and a canvas timeline rather than another graph layout. **Synthetic demo** shows an explicitly generated tower rhythm. It does not represent gameplay or learning success.

**Load Motor Log** accepts:

- Adaptive tower-up `online_learning_event_v1` learning journals from `bots/andy/learning log/<session-id>.jsonl`. Only `action_applied` input states animate keys; `action_requested` records do not. The source, motor phase, and policy revision appear beside the playback time. Dropped events are reported. Journal recording is owned by the native adaptive task; source changes require the updated BODY runtime before new journals appear.
- `raw_motor_episode_v1` JSONL recordings with `motor.applied` events. The existing raw recorder requires teleoperation; use the adaptive learning journal for autonomous tower-up.
- Existing `bots/andy/keystroke log/keystrokes_*.txt` files. These are explicitly approximate: release ticks are known, durations were rounded to 0.1 seconds, starts are reconstructed, and playback assumes 20 ticks/s. Session logs do not establish which task caused each input.
- Debug logs containing `[BODY_STATE]` snapshots. These are explicitly approximate because telemetry can miss presses between samples.

Pose-only motion trajectories and chain-signal logs cannot recover input timing and are rejected with an explanation. Load a single session at a time. Files are read locally in the browser, with a 64 MiB limit, and are not uploaded or written back.

At 1×, timestamped sources preserve monotonic elapsed intervals, including slow ticks. Nodes stay lit throughout holds and release immediately on their recorded boundary, without decorative fades. The transport supports pause, restart, speed, scrubbing, and tick stepping; missing tick timestamps are interpolated between known samples. The timeline supports click/drag seeking, hover duration inspection, and whole-recording or 10/30-second windows. A single playback clock drives nodes and cursor, avoiding drift from chained timers. Hidden views/tabs pause playback. Rendering is limited to browser frame precision. An unfinished recording closes holds at the last observed timestamp and displays a warning.

The optional URL hash `#primitive-motor` opens this tab directly. This is replay only; it sends no game inputs and has no live-stream connection.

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
