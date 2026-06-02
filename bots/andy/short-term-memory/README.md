# Andy Short-Term Memory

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

Player-demonstration actions are intentionally not written here. During
`!learn start` / `!learn stop`, player actions from the client log bridge or
Mineflayer observer are routed to `learn_log_<timestamp>.txt` by learning mode.
