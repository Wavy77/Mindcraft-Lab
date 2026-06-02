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
- `Refresh Latest Export` fetches the newest configured server-side export.
- `Export directory` plus `Watch` changes the watched folder without restarting the server.
- Layout modes include `Layered by depth`, `Chain-oriented`, `Force / Organic`, and `Breadthfirst`.
- `Fit`, `Relayout`, and `Reset` adjust the camera and layout.
- `Sleep State` sends P across every visible chain, fills temporary storage cells with each node's exact `executable_commands` value and graph location, and highlights duplicate executable-command nodes in green.
- `REM` uses the P counters to mark nodes with `p_signal_counter > 3` as prepare-for-chunkizing nodes, then sends G backward and forward only when that direction has more than one channel. G stops at another prepared node. Prepared nodes receiving more than 3 G arrivals emit D forward through G-touched nodes until the next prepared node.
- After REM completes, purple nodes are prepared nodes, green edges are G traces, and bright yellow sub-chains are D duplication proposals.
- `Implement` applies the current preview to the active server-side GraphML file. Sleep implementations merge duplicate nodes with the same exact `executable_commands` value. REM implementations create an empty-name instructional template node on the left, duplicate the D-surviving circuit under it, and replace the original circuit region with a single call node connected back to the template by a yellow `instruction-reference` edge. It is available only when the graph was loaded through `--file`, `--watch-dir`, or `Refresh Latest Export`; browser-only manual file loads cannot be written back by the local server.
- `Undo` or `Ctrl+Z` restores the previous GraphML text for the last visualizer implementation. Each save also writes a timestamped backup beside the active export in `.graphml-visualizer-backups/`.
- `Clear` removes signal pulses and temporary counters.
- Search highlights matching node labels, details, or full IDs; press Enter to center the first match.
- Edge toggles hide or show `success`, `failure`, and `instruction-reference` edges. The failure toggle also hides failure nodes and every edge connected to them.
- Type, category, and depth filters narrow visible nodes.
- Selecting a node or edge fades unrelated elements and fills the details panel with GraphML attributes.

## Visual Encoding

- Nodes use a blue base to match the Graphia-style Andy reference, with subtle border accents by type/category.
- Node size scales mildly with `activation_count` and `shared_across_chains`, capped so shared nodes do not dominate the canvas.
- Directed edges always use arrowheads.
- `failure` edges are red.
- `success` edges are cool blue-white.
- `instruction-reference` edges are orange and dashed.
- Unknown edge types are gray.
- Edge width scales mildly with GraphML `weight`.
- Sleep/REM overlays use purple for prepared nodes, green for G traces/duplicate nodes, and yellow for D chunk proposals or instruction-reference replacement links.

## Notes

GraphML parsing happens in the browser with `DOMParser`. Key declarations are used to map GraphML key IDs like `node_label` and `edge_chain_ids` to semantic names like `label` and `chain_ids`, and unknown future attributes remain visible in the raw attributes panel.

The default layout is `Chain-oriented` because Andy's memory graph exports include useful `depth` and `chain_ids` fields. For a stricter column view, switch to `Layered by depth`; for a more organic cluster view, switch to `Force / Organic`. Layout runs only when a graph is loaded or when `Relayout` is pressed.
