# Andy Short-Term Memory

## STM Inspector

Open **Concept Monitor → STM** and choose a recording from the session picker.
The local visualizer discovers recordings in this folder. The timeline, raw
frame, and space graph follow the selected tick. Existing geospatial recordings
also appear as graph-only sessions. **Open interval in Action** carries a
selection into Action Concepts. Select the action concept and use **Name selected
pattern** to apply its name to occurrences of that pattern in STM.

Each tele-op session has a stable timestamped stem. Each file can evolve under
its own schema.

| Suffix | Role |
|---|---|
| `.jsonl` | Raw applied controls, sparse body context, and interaction events |
| `.body.jsonl` | Per-tick body pose and velocity from updated BODY clients |
| `.vision.bin` | Packed 49-ray frames, with the palette in the raw action journal |
| `.graph.jsonl` | Space graph frames reconstructed from the saved rays |
| `.timeline.json` | Recurring pattern occurrences, unmatched control and body intervals, and coverage gaps |
| `.manifest.json` | Session identity, file roles, schemas, timing, and the graph frame index |

The visualizer generates the derived files after a new session closes, or when
you first open an older tele-op recording. It samples the saved rays every ten
ticks for graph reconstruction. The archived binary rays provide hit identity,
distance, and position. Live graph analysis also has extra evidence such as hit
faces, so a reconstructed graph can differ from the live graph. The two retain
their own histories.

The timeline keeps motif IDs and tick spans. Naming a motif applies the current
name when reading an episode. The raw controls and body measurements remain
available under the same tick range. **Keep session** exempts all associated
tele-op files from normal cleanup.

## Geospatial graph sessions

The **Geospatial graphs** tab's **Analyze Current View** and **Live** actions save JSONL
recordings to `graph-sessions/`. Each action starts a separate session file as
soon as it produces a result. Analyze Current View saves one analysis. Live
appends completed analyses until switched off. A request that produces no
analysis creates no file.

The `andy_graph_analysis_v1` format starts with `session.started`, followed by
`graph.analyzed` rows and a `session.ended` row for a normal stop. Each frame
has a sample ID, observation time, dimension, and a Live memory scope when
applicable. Match graph IDs within the same session and memory scope. Frames
contain the world and grid patch graphs, recurring patterns, block membership,
tracked boundaries, merge totals, and available view pose. The saved world
links include every geometric relation found, including those beyond the
display limit. A frame can be marked `published: false` if it finished after
its view became stale or was superseded. Skipped inputs that never reached
analysis have no frame row.

Each completed frame is appended during the run. An interrupted service can
leave the file without a session end row. Graph sessions are kept on disk
across restarts and are outside the teleoperation log cleanup rule.

**Similar relation graphs**, **Dotter**, and the **Graphlet frequency** chart
use [Andy’s long-term graph catalog](../long-term-memory/README.md).

## Native teleoperation

Entering teleoperation in a world automatically opens a
`teleop_<UTC timestamp>.jsonl` timeline. Both the focused BODY and the remote
OPERATOR use this folder. The timeline ends on release, remote input timeout,
world change, or BODY shutdown. Ownership or world changes start a new timeline
when teleoperation continues.

Each row contains an event type, client tick, UTC time, elapsed nanoseconds,
and an event payload. Motor rows record the initial controls, held-state
changes, and mouse deltas. Block-break rows come from successful local client
block removals and include the coordinate, original block, and resulting block
or fluid. The server can still roll back a client break. Periodic samples
include position, view, health, equipped item, and raycast. Screen changes,
inventory clicks, recipes, crafting outputs, and drops are also recorded.

Action Concepts uses per-tick `body.proprioception` rows for feet position,
view angles, ground contact, and velocity. Updated BODY clients put these rows
in the body companion. Earlier sessions may contain the per-tick rows in the
raw action journal. The oldest sessions use their 10-tick `body.sample` rows.

The matching `teleop_<UTC timestamp>.vision.bin` file stores Andy's live
7×7 first-hit view each client tick while teleoperation is active in a world.
Each frame contains 49 cells in row-major order, eye position, yaw, pitch, FOV,
and aspect ratio. A cell can be a clear miss, an unavailable ray, or a hit with
block and fluid IDs, distance, and a world coordinate. Join frames with motor
and block events by `client_tick` within the same session. Both streams carry
elapsed time from the session start.

The stream uses 644 bytes per frame, about 46 MB per hour at 20 Hz. The JSONL
`session.started` event identifies the companion file, and `vision.palette`
events map its numeric material codes to block and fluid IDs. The
`readTeleoperationVision(timelinePath)` async iterator in
[`src/native/teleoperation_vision.js`](../../../src/native/teleoperation_vision.js)
decodes completed sessions.

The file begins with the eight ASCII bytes `ANDYOBS1`. Each big-endian frame
contains two signed 64-bit integers for tick and elapsed nanoseconds, three
float64 eye coordinates, and four float32 values for yaw, pitch, vertical FOV,
and aspect. Each cell stores a uint16 palette code, a uint16 distance in
milliblocks, and Minecraft's packed 64-bit block coordinate. Code 0 marks a
clear miss and code 1 marks an unavailable ray. Hit codes start at 2.

Native cognition applies the standard log cleanup at startup. It retains
teleoperation files from the newest UTC day represented in this folder.
A `.keep` sidecar on any companion preserves the session's files. With
`ANDY_PRESERVE_LOGS=1`, startup skips cleanup.

## Legacy action logs

Per-session short-term memory files should live in this directory as plain `.txt`
files. Each bot action should be appended as one structured `ACTION` line using
the same shape as the existing action logs.

Example:

```txt
ACTION place_block item=dirt previous_block=unknown result_block=dirt result_coord=[0,-61,-13] clicked_block=[0,-62,-13] clicked_face=up player_pos=[1.490000,-60.000000,-13.340000] yaw=45.555 pitch=58.385 sneaking=false standing_on=[1,-61,-14] standing_on_block=unknown hand=main_hand tick=unknown timestamp=unknown
```

V1 STM usage scans the latest session file for the newest placed block matching
the failure context, starting with `crafting_table`, and returns its `result_coord`
unless a later `ACTION break_block` removed that coordinate.

The current writers are:

- `skills.appendReplayActionLog(...)` for replay-generated `ACTION` lines.
- Andy-side skill calls such as `placeBlock`, `breakBlockAt`, `collectBlock`, and
  `useToolOnBlock`, which append structured lines directly through
  `agent.history.appendShortTermMemoryLine(...)`.

Legacy player-demonstration actions use a separate format. During
`!learn start` / `!learn stop`, player actions from the client log bridge or
Mineflayer observer are routed to `learn_log_<timestamp>.txt` by learning mode.
