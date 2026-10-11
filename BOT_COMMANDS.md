# Bot Commands

This file lists the commands currently defined in:

- `src/agent/commands/queries.js`
- `src/agent/commands/actions.js`

Notes:

- Commands use the syntax `!commandName` or `!commandName("arg", 1, true)`.
- Strings should be wrapped in double quotes.
- Query commands return information.
- Action commands change world state, bot state, or long-running behavior.
- Runtime availability can still be affected by `settings.js` and task-specific `blocked_actions`.

## Query Commands

### `!stats`
Description: Get your bot's location, health, hunger, and time of day.
Syntax: `!stats`

### `!emotions`
Description: Get the bot's current emotional state and the surrounding triggers influencing it.
Syntax: `!emotions`

### `!inventory`
Description: Get your bot's inventory.
Syntax: `!inventory`

### `!nearbyBlocks`
Description: Get the blocks near the bot.
Syntax: `!nearbyBlocks`

### `!craftable`
Description: Get the craftable items with the bot's inventory.
Syntax: `!craftable`

### `!entities`
Description: Get the nearby players and entities.
Syntax: `!entities`

### `!modes`
Description: Get all available modes and their docs and see which are on/off.
Syntax: `!modes`

### `!savedPlaces`
Description: List all saved locations.
Syntax: `!savedPlaces`

### `!checkBlueprintLevel(levelNum)`
Description: Check if the level is complete and what blocks still need to be placed for the blueprint.
Params:
- `levelNum` (`int`): The level number to check.

### `!checkBlueprint`
Description: Check what blocks still need to be placed for the blueprint.
Syntax: `!checkBlueprint`

### `!getBlueprint`
Description: Get the blueprint for the building.
Syntax: `!getBlueprint`

### `!getBlueprintLevel(levelNum)`
Description: Get the blueprint for the building.
Params:
- `levelNum` (`int`): The level number to check.

### `!getCraftingPlan(targetItem, quantity)`
Description: Provides a comprehensive crafting plan for a specified item. This includes a breakdown of required ingredients, the exact quantities needed, and an analysis of missing ingredients or extra items needed based on the bot's current inventory.
Params:
- `targetItem` (`string`): The item that we are trying to craft.
- `quantity` (`int`, optional, default `1`): The quantity of the item that we are trying to craft.

### `!searchWiki(query)`
Description: Search the Minecraft Wiki for the given query.
Params:
- `query` (`string`): The query to search for.

### `!help`
Description: Lists all available commands and their descriptions.
Syntax: `!help`

### `!inspectChain(instruction_name)`
Description: Inspect an executable task-memory chain without running it.
Params:
- `instruction_name` (`string`): Instruction, goal, item, or chain id to inspect.

## Action Commands

### `!newAction(prompt)`
Description: Perform new and unknown custom behaviors that are not available as a command.
Params:
- `prompt` (`string`): A natural language prompt to guide code generation. Make a detailed step-by-step plan.

### `!stop`
Native usage: `/andy stop` (or `/nd stop`, `/andy !stop`, `/andy !cancel`). Immediately bypasses the instruction queue, cancels the current chain and BODY planner/replay/task, and discards pending instructions. Cognition, Minecraft, and the server remain running. A later instruction starts normally.

Description: Force stop all actions and commands that are currently executing.
Syntax: `!stop`

### `!stfu`
Description: Stop all chatting and self prompting, but continue current action.
Syntax: `!stfu`

### `!restart`
Description: Restart the agent process.
Syntax: `!restart`

### `!clearChat`
Description: Clear the chat history.
Syntax: `!clearChat`

### `!learn(action, explanation)`
Description: Start, stop, inspect, or prepare Codex handoff prompts for learning mode player demonstrations. V3 proposal prompts can produce mixed `command`, `action`, `semantic`, and `pin_finder` chain nodes. Also accepts chat-style syntax like `!learn start`, `!learn stop "This is mining a tree."`, and `!learn prompt`.
Params:
- `action` (`string`, optional): Learning action: start, stop, status, prompt, proposal, propose, or codex.
- `explanation` (`string`, optional): Natural-language explanation for the observed player action when stopping.

### `!saveTaskMemory`
Description: Save the current recorded task as a reusable task memory.
Syntax: `!saveTaskMemory`

### `!startTaskMemory(instruction, source_player)`
Description: Manually start recording a reusable task memory for a direct-command task.
Params:
- `instruction` (`string`): The natural-language task that this direct command chain is solving.
- `source_player` (`string`): The player who requested the task.

### `!runChain(instruction_name, options)`
Description: Execute a stored task-memory chain directly as an ordered macro without using the LLM planner. Writes a concise trace to `bots/<agent>/logs/chain_<safe_instruction_name>_<timestamp>.txt`, writes the matching complete diagnostic stream to `bots/<agent>/debug logs/`, and mirrors only concise trace lines to chat.

Logging behavior: one user-issued `!runChain(...)` command creates one matched concise/debug file pair. Nested chains share that pair rather than creating child files. The concise file contains the root `NODE`, aggregated `P` scans, `S_START`, successful/red `SIGNAL` edges, and failure bundles only; successful command/output/state details and subchain wrappers remain exclusively in the debug file. Historical `P_END` logs remain replayable, but new concise traces use `S_START` and never emit `P_END`.
Params:
- `instruction_name` (`string`): Instruction, goal, item, or chain id to run.
- `options` (`string`, optional): Optional flags such as `"verbose=true"` or `"mirrorToChat=false"`. `verbose=true` remains accepted for compatibility; debug files are always complete and concise files remain filtered.

Instruction chain note:
- `/nd starter pack` (also `/nd startup pack`) runs the shared deterministic native starter procedure: three logs, current-column `!digDownUntilStoneish()`, wooden and stone tools, table recovery, `!returnToDigStart()`, one nine-log collection pass, reserve planks, and final inventory verification. The return goal is the exact recorded pre-descent position, within 0.3 horizontal / 0.1 vertical blocks and grounded for three ticks, with up to three seconds to settle after planner success. No surface classifier is used. Digging retains FOUND_STONE / UNSAFE / BLOCKED / MAX_DEPTH and default depth 16. `/nd starter pack with furnace` uses the same template, collects 12 rather than 4 remaining cobblestone after the stone pickaxe, crafts a furnace, and verifies it. Every mandatory action and failure edge remains visible.
- Native Andy supports `!runChain("acquire flint and steel")` (`"obtain flint and steel"` remains an alias). It preflights existing tools/materials, obtains one iron ingot, crafts a stone shovel when needed, then breaks gravel one block at a time until flint is observed (maximum 40 gravel attempts) before crafting flint and steel.
- `/nd construct nether` now composes the furnace starter kit, portal supply preparation (four iron, smelting, bucket, water, flint and steel, one temporary-plug dirt, and six safe scaffold blocks), and the existing portal-construction procedure. Recipe budgets are centralized in `src/native/procedural_chains.js`. This replaces the old prerequisites-only completion boundary; the new boundary is verified portal ignition.
- `/andy make portal` executes only the native symbolic portal-construction chain, also available internally as `!runChain("build nether portal from lava pool")`. It finds the lava-pool pin, compiles `functional logs/portal_symbolic_plan.json`, and lets the central planner execute strict verified state nodes through the Fabric BODY. The 02:14 recording is the preferred anchor-relative motor mode and the 02:07 recording is a separate fallback mode; their paths are never averaged. Each recorded `standing_on` block is compiled into the exact A* feet/support goal while its recorded target remains valid. Structural nodes request one nonflammable, non-gravity solid scaffold profile; the shared material service chooses one inventory material before route expansion and both A* and replay keep that lease. An existing block that satisfies the same predicate completes an ensure-state node without a synthetic click. For lava pickup, that coordinate is only the preferred candidate: flowing/missing source observations return to the coordinator, which asks A* to choose another reachable, raycast-valid still source on the anchor layer and uses that candidate's own stance/support. Candidate exhaustion becomes terminal only after an eight-second retry window. Bucket-pickup nodes retain the `source_fluid` ray mode and cannot mine behind fluid. Pickup is confirmed by any positive combination of filled-bucket inventory gain, held-item transition, and removal of the source; remaining empty buckets do not invalidate success. The plan includes inventory preflight, eleven air clearances, tick-reactive stone/cobblestone convergence, eight cast-to-obsidian checks with repair loops, complete frame/interior validation, cautious no-sprint-jump construction routing, and six portal-block ignition confirmations. It remains callable independently without running the starter kit or prerequisites.
- Use `!runChain("find portal lava anchor")` to execute the reusable lava-pool anchor instruction chain. It stores `portal_anchor_pin` and `portal_anchor_rot` in chain context for later portal replay generation.
- Lava anchor selection enumerates every sliding four-block same-level source-lava window. It first keeps only surface windows whose four source blocks have no lava directly above them, orders those candidates from complete pool edge inward and upper layer downward, and uses buried windows only when no surface window exists. Route reachability is not part of strip recognition. `!preparePortalAnchorSupport(...)` reuses the iron travel hierarchy: broad A* to an upper staging marker, bounded adjacent excavation without incidental scaffold placement, then a local exact-stance A* that may excavate clearance and place the named final support while preserving the four sources. An invalid or exhausted exact stance advances to the next candidate in the active pass, and the successful candidate replaces the anchor and rotation bindings consumed by portal-plan generation. `NO_FOUR_SOURCE_LAVA_LINE` is emitted only when the pool has no geometric four-source window.

Automatic native log retention: native cognition startup scans `logs`, `debug logs`, `Other Logs`, `functional logs`, `spatial logs`, `keystroke log`, `motion trajectory log`, and `ranking log`, including nested directories. Each directory keeps every recognized generated file from its newest UTC filename date and deletes recognized files from older dates. The current date is irrelevant, so August 24 remains when it is the latest represented day even if startup happens on August 28. Renamed notes, README files, portal templates, malformed timestamps, symlinks, and other files outside the strict naming conventions are never deleted.

### `!sleepMemory(options)`
Description: Run a deterministic memory-only Sleep/REM pass over executable task-memory chains. The default command mode is a dry run that writes `bots/<agent>/Other Logs/memory_sleep_<timestamp>.json` and `bots/<agent>/Other Logs/signal_sleep_log_<timestamp>.txt` without mutating counters or chains. In the GraphML visualizer, Sleep v2 first reviews ready hippocampal `proposal_<timestamp>.json` files before P-signal scanning; approved proposals are wired into GraphML and marked `wired`, while rejected proposals are marked `rejected`. Use `"apply=true"` only when you intentionally want to run the older apply path that increments persistent memory signal counters, creates a timestamped `task_memories.json` backup, creates eligible auto-chunk instruction chains, and replaces matching parent circuit regions with `!runChain("<chunk name>")` instruction references.
Params:
- `options` (`string`, optional): Optional flags. Use `"apply=true"` to apply chunkization. Omit for dry-run preview.
Output:
- Reports the JSON log path, TXT signal log path, P storage cell count, duplicate command groups, D candidates, selected candidates, and applied chunks.

### `!replayLog(filename, options)`
Description: Replay structured `ACTION` lines from `bots/<agent>/functional logs/` using the existing deterministic replay executor. Used by portal-building chains after a rotated replay log is generated. Relative filenames fall back to the legacy `logs/` location so older replay files remain usable.
Params:
- `filename` (`string`): Log filename or full path, e.g. `"tempreplay.txt"`.
- `options` (`string`, optional): Optional replay flags, e.g. `"failStop=true"`.
Output:
- Success when the replay compiles, runs, and completes without failure markers.
- Failure when the log is missing, contains no replayable actions, cannot be compiled, or replay execution reports failure.
Notes:
- To deterministically trace one placement, use `!replayLog("tempreplay.txt", "debugIndex=11,activeDebug=true")`. Normal replay stops at the zero-based index, executes only that action, then records two seconds of target and nearby block transitions plus inventory slot changes in `bots/<agent>/functional logs/replay_block_trace_<timestamp>.txt`. The summary distinguishes an already-satisfied precondition, stable placement, server rollback/overwrite, placement at a different nearby coordinate, or no observed placement.
- Replay verification is event-driven: it continues immediately when the expected block or held-item update arrives. The two-second deadline and final 100 ms network-event drain apply only before declaring a failed action, so successful actions do not incur a fixed delay.
- Replay logs accept `IF coord=[x,y,z] is block=<name> ACTION ...`, `IF coord=[x,y,z] isn't block=<name> ACTION ...`, `IF player has item=<name> ACTION ...`, and `IF player doesn't have item=<name> ACTION ...`.
- Replay actions include the recorded place/break/use actions plus `ACTION move from_coord=... to_coord=...`, `ACTION jump_to line=<n>`, and allowlisted `ACTION run_command command=...` actions.
- A `jump_to` line jumps once. When traversal reaches the same jump line again, that line is disabled and replay continues forward.
- Portal lava pickup lines use an immediate conditional `!collectLava1()` fallback when the pickup did not leave a lava bucket in inventory.

### `!rotatifyPortalLogFromAnchor(relative_template_file, output_log_file)`
Description: Generate a rotated portal replay log from the stored lava-pool anchor. The current portal flow uses `portal_template_conditional.txt` and writes one shared `tempreplay.txt` file.
Params:
- `relative_template_file` (`string`, optional): Relative portal template filename. Default `portal_template_conditional.txt`.
- `output_log_file` (`string`, optional): Output ACTION log filename. Default `tempreplay.txt`.

Native note: the isolated native portal sub-chain uses `!findPortalLavaAnchor()`, the internal `!preparePortalAnchorSupport(x, y, z, supportRequired, clearanceRequired)` step, and `!generatePortalActionLog(...)`. Anchor discovery distinguishes geometric absence from A* exhaustion. The preparation step executes the exact selected stance and lets native A* dig and/or place its default local `(0,+1,0)` support before compiling the portal replay. Planner terrain rules keep all lava cells unbreakable and unplaceable, so the selected four sources remain intact. The generator accepts only filenames inside Andy's `functional logs` directory, selects `portal_rot0|90|180|270.txt`, translates it to the discovered pin, and writes a fail-stop compatible ACTION log. These are migration primitives, not public `/nd` aliases.

### `!verifyNetherPortalNearAnchor(search_range)`
Description: Verify that a `nether_portal` block exists near the stored lava-pool anchor.
Params:
- `search_range` (`int`, optional): Verification radius around the stored anchor. Default `12`.

### `!breakBlockAt(x, y, z)`
Description: Break the block at an exact coordinate. Used by portal replay air-clearance repair nodes when a rotated portal clearance verifier finds an obstruction.
Params:
- `x` (`int`): Block x coordinate.
- `y` (`int`): Block y coordinate.
- `z` (`int`): Block z coordinate.

### `!collectLava1(x, y, z, range)`
Description: Collect one lava bucket from nearby source lava around an optional coordinate, or around Andy when no coordinate is supplied.
Params:
- `x` (`int`, optional): Search-origin x coordinate.
- `y` (`int`, optional): Search-origin y coordinate.
- `z` (`int`, optional): Search-origin z coordinate.
- `range` (`int`, optional): Search radius around the failed pickup coordinate. Default `64`.

### `!buildNetherPortalFromLavaPool(relative_template_file, output_log_file, search_range)`
Description: Find a lava-pool anchor, generate a rotated portal replay log, replay it, and verify the Nether portal.
Params:
- `relative_template_file` (`string`, optional): Relative portal template filename. Default `portal_template_conditional.txt`.
- `output_log_file` (`string`, optional): Output ACTION log filename. Default `tempreplay.txt`.
- `search_range` (`int`, optional): How far to search for a lava pool. Default `511`.

### `!deleteChain(instruction_name, confirm)`
Description: Preview or confirm deletion of a stored task-memory chain while preserving shared nodes.
Params:
- `instruction_name` (`string`): Instruction, goal, item, or chain id to delete.
- `confirm` (`string`, optional): Use `"confirm=true"` to actually delete. Omit for dry-run preview.

### `!goToPlayer(player_name, closeness)`
Description: Go to the given player.
Params:
- `player_name` (`string`): The name of the player to go to.
- `closeness` (`float`): How close to get to the player.

### `!followPlayer(player_name, follow_dist)`
Description: Endlessly follow the given player.
Params:
- `player_name` (`string`): Name of the player to follow.
- `follow_dist` (`float`): The distance to follow from.

### `macroplan(x, y, z)` — native Andy macro-node preview

Type `/andy macroplan(1026, 57, 1278)` to print a small plan in the operator's
Minecraft chat. `macroplan([x,y,z])`, `!macroplan(x,y,z)`, `/nd`, and terminal
calls are also accepted. Coordinates identify Andy's target **feet block**;
decimal coordinates select their containing block.

The preview contains at most **five nodes including start and target**, with
the coordinate, incoming skill command, and the reason for each intermediate
node. Nodes mark motor changes (run, drop, digdown, tunnel, upward staircase)
and material changes where the node allowance permits them. Optional material
boundaries are combined when necessary; motor and tunnel-heading boundaries
remain explicit. A six-layer dirt shaft is one `digdown(startY,endY)` segment,
not six macro search edges.

With the updated `nodes_and_edges` mod installed in the **operator client**, the
same generated nodes are automatically displayed as block outlines and directed
edges. Start is cyan, intermediate nodes green, target yellow; edges are colored
by skill. `/segment clear` removes the visualization. A new preview replaces it,
and an unavailable preview clears stale geometry. The operator and BODY must use
the updated native mod; missing renderer support leaves the chat preview available.

This is an independent bounded macro search: at most 64 expanded macro states,
16,000 cached terrain observations, and a target range of 96 blocks per horizontal
axis / 48 vertically. Goal-relative anchors include the target column, nearby
surface entries, and possible staircase exits. Geometry inspection checks loaded
terrain, body clearance, mining permissions, support and the health-based drop
limit. Macro anchors are generated independently. Each RUN connection first
checks a direct any-angle swept walking corridor. If blocked, the original voxel
A* evaluates a level, dry walking detour, without digging, swimming, scaffold or
jump transitions. Its verified length prices that macro edge, and its internal
waypoints are retained as `local_route`; they do not become extra macro nodes.
The renderer draws that detour as bends along the edge, without outlining each
internal waypoint. Local searches share a 2,048-expansion budget (512 per query)
and 30 ms of search time (at most 5 ms per query). Budget exhaustion means no
verified local connection was obtained, not proof that a route is impossible.

Example for a uniform six-layer shaft:

```text
[Macroplan] 0: (1024,63,1278) start
[Macroplan] 1: (1026,63,1278) via runLocalAStar(1026,63,1278) — motor RUN -> DIG_DOWN
[Macroplan] 2: (1026,57,1278) via digdown(63,57) — target
```

This pass **only displays estimates**. It leaves Andy's active task and motors
untouched. `runLocalAStar` describes the evaluated local navigation segment;
macro execution remains unconnected, and tunnel / upward-stair / open-drop adapters are explicitly marked
pending. Existing `digdown()` is available separately. The geometric forecast
does not guarantee execution or optimality, explore unloaded chunks, model
fluids/scaffolding, or promise unbounded walking detours around obstacles.
The structured result and printed nodes are retained in the normal command logs.

### `conceptplan(x, y, z)` — independent concept pathfinding V1 preview

Type `/andy conceptplan(1026, 58, 1278)` or `conceptplan([1026, 58, 1278])`.
Like `macroplan`, this prints node coordinates and skill transitions in chat and
visualizes them using the optional operator `nodes_and_edges` mod. It does not
move Andy, mine blocks, cancel tasks or invoke A*. Coordinates are destination
**feet blocks**; decimals are floored. This differs from `getto`, whose coordinate
identifies a resource block. Existing commands keep their current behavior.

The separate `conceptpath` package evaluates hypothetical SURFACE/CAVE fields
using loaded overworld geometry. It probes at most 40 candidate positions,
groups similar evidence into coarse regions, and searches a bounded beam of
RUN, DIG_DOWN, DIG_SIDE and stair transitions. Five edges are the maximum
(six nodes; simple travel needs two). Each node prints SURFACE, CAVE and confidence.
Only selected macro nodes are displayed; internal corridor probes are not nodes.

RUN and DIG_SIDE use player-width corridors at any horizontal angle. No X/Z-leg
or 45-degree constraint applies. A capped shaft can be one descent edge if its
complete landing and fall are valid, rather than one node per dirt block. Long
buried travel can compare an exit/surface-run/descent composition against a tunnel.

Bounds are 96 horizontal and 48 vertical blocks, 64 expanded macro states, eight
successors per state, six beam entries, 512 edge checks, 40,000 cached observation
units and 150 ms per BODY preview. Unavailable means the sparse bounded graph did
not establish a plan, not that no route exists. A plan found before a search limit
is retained with an explicit budget note. This beam does not prove optimality.

Start cyan, destination yellow, surface intermediate nodes green and cave
intermediate nodes purple. Edges use white for RUN, orange for descent, pink for
horizontal excavation and purple for ascent. Failed previews clear the overlay;
`/segmentclear` clears it manually. Solid terrain can occlude underground edges.

V1 is dry terrain only. SWIM/PLACE/DIG_UP adapters and actual execution are outside
this test module. Returned commands are preview labels, not dispatched functions.
The read-only observations and estimated concepts are separate from live concept
telemetry. See `fabric/andy-native-body/src/client/java/com/wavy/andynative/conceptpath/README.md`
for the module boundaries and test fixtures.

### `getto(x, y, z)` — approach a specified resource block

Type `/andy getto(12, 64, -7)` in Minecraft, or `getto(12, 64, -7)` in the
native cognition terminal. `getto([12, 64, -7])` and `!getto(12, 64, -7)` are
also accepted. Supply the coordinate of an actual loaded ore or gravel block.
Exactly three finite numbers are required; decimals select their containing
block by flooring each coordinate, including negative coordinates.

The coordinate replaces resource discovery. The existing collector enriches
the pinned candidate and its connected resource patch, then uses its normal
resource-specific approach logic: exposed stances, upper entry or tunnel access
for buried resources, and gravel access where appropriate. It cannot switch to
another resource block. Normal collection commands retain their existing behavior.

Andy may excavate obstructing dirt or stone while approaching. The selected
resource and its identified patch are protected during navigation. The command
runs the existing mining program's stance, tool and raycast preparation, then
stops before submitting the first attack on the target. Success is
`ready_to_mine`; collection, drop pickup and the collection return trip do not
run. Air, dirt and other unsupported target blocks report
`GETTO_TARGET_NOT_RESOURCE`. A changed or unloaded target fails the duty.

Navigation uses the collector's existing A* requests, budgets, destination
checks and motor execution. These commands do not apply the separate direct
walking shortcut or route refiner. `/andy stop` cancels the active duty;
teleoperation ownership and water-safety control still apply.

Each command creates one `UTC-time_getto.txt` duty journal in
`bots/andy/function log/`, spanning navigation stages, actual movement dispatch
and replans. Task status exposes its path as `function_log`. The command waits
for the complete approach duty, including final target acquisition, before
reporting success.

### `gettownodes(x, y, z)` — approach with the selected route overlay

Type `/andy gettownodes(12, 64, -7)` with the coordinate of any loaded block or
empty location. It calls the shared block approach geometry directly, bypassing
resource-type selection and the requirement to mine the target. It finds a
supported stance within interaction reach with a clear ray to the target, verifies
that ray from Andy's actual eye, and reports `block_approach_acquired`. It never
attacks the target. Ordinary `getto` retains the resource collection eligibility checks.
The command displays its selected navigation routes. Terminal calls,
bracketed coordinates, `!gettownodes`, `/nd`, decimals and case-insensitive
spelling are also accepted. The operator client needs the updated native Andy
and optional `nodes_and_edges` mods.

Nodes represent route feet blocks, with directed edges colored by movement:
walking white, downward digging orange, horizontal digging pink, stepping/upward
digging purple, dropping blue, swimming cyan, scaffolding yellow, and sprint
jumping red. Start is cyan, intermediate nodes green, and route end yellow.
The yellow node is the navigation stance or staging destination; it need not
be the target block itself.

Nodes/edges beyond the executable prefix are translucent: Andy executes through
the first terrain edit, observes, and replans. Newly selected routes replace the
graph. Internal approach-stage transitions preserve the last graph until a new
route is available. Cancellation or failure clears it; a successful approach
leaves the final graph visible for inspection. `/segmentclear` clears the
current display manually. Underground geometry remains hidden behind solid
terrain, as with macroplan overlays.

The journal is named `UTC-time_gettownodes.txt`. The overlay observes the actual
block approach routes. Direct approach, surface staging, and bounded local
excavation reuse the shared route planner and resource travel geometry. Terrain
edits along the route still require suitable tools or scaffold material when needed;
the target's mining requirements do not affect its approach stance.

### `gettownodeslegacy(x, y, z)` — legacy direct A* navigation with nodes

Type `/andy gettownodeslegacy(1026.5, 58, 1278.5)` to use the direct navigation
entry that `gettownodes` used before its resource-approach conversion. Bracketed
coordinates, `!gettownodeslegacy`, `/nd`, decimals and case-insensitive spelling
are accepted. Coordinates are literal **player-feet positions**, preserving
fractions; they do not identify a resource block.

This invokes the retained direct navigator and its selected-route visualization.
It does not use Block Search, resource patch ranking, ore/gravel approach choices,
or mining-stance acquisition. It preserves the legacy destination-filter bypass,
normal bounded A* movement/excavation/scaffolding capabilities, and verified
any-angle walking shortcut/refinement. Search internals are unchanged.

Success means `arrived_and_settled`, rather than `ready_to_mine`. A requested feet
cell that is occupied may require excavation, including a resource block occupying
that cell; use `gettownodes` when the goal is to approach ore without attacking it.
Planner search/arrival failures retain their original diagnostics. `/andy stop`
cancels navigation. Each duty is logged as `UTC-time_gettownodeslegacy.txt`.

Both commands use the same optional route renderer and movement colors:

| Command | Coordinate means | Navigation pipeline | Success boundary |
| --- | --- | --- | --- |
| `gettownodeslegacy(x,y,z)` | Literal feet position | Retained direct navigator | Arrival and settlement |
| `gettownodes(x,y,z)` | Any loaded block or empty location | Shared block geometry, surface staging and local excavation | Live ray acquired within interaction reach |

### `!goToCoordinates(x, y, z, closeness)`
Description: Go to the given x, y, z location.
Params:
- `x` (`float`): The x coordinate.
- `y` (`float`): The y coordinate.
- `z` (`float`): The z coordinate.
- `closeness` (`float`): How close to get to the location.

### `!searchForBlock(type, search_range)`
Description: Find and go to the nearest block of a given type in a given range.
Special search behavior: block names are normalized to Minecraft lowercase identifiers before scanning. For `type="any_log"`, Andy resolves the concept through `minecraft:logs` when registry tags are available, falls back to known logs/stems/hyphae, scans all matching blocks in one bounded 48-block search, then binds `selected_log_type` and `selected_plank_type` for downstream upstream-bound command nodes. For `type="water"`, Andy scans loaded water blocks, separates source from flowing water, groups source water into regions, then selects a source that can be reached from an existing dry bucket stand without swimming or submerging. For `type="lava"`, selected lava must be source lava with air above it and a reachable dry inspection stand; fluid-path movement avoids liquids, sprinting, and parkour, and bucket interaction sneaks near lava. For `type="gravel"`, Andy scans raw gravel blocks first, groups connected gravel patches, and if a patch touches water it only accepts vertical gravel pillars whose top is not directly under water while treating the rest of that wet patch as bad. The flint-and-steel chain does not use a 511-block gravel scan: it goes to surface, searches mineable dry gravel within 48 blocks, moves 24 blocks and retries from surface when none is usable, then fails after 10 local search attempts. These searches emit `[SEARCH_AUDIT]` chain-log lines and write bounded-exploration keyframes to `bots/<agent>/spatial logs/explore_log_<timestamp>.txt`.
Params:
- `type` (`BlockName`): The block type to go to.
- `search_range` (`float`): The range to search for the block. Minimum 32.

### `!searchForEntity(type, search_range)`
Description: Find and go to the nearest entity of a given type in a given range.
Params:
- `type` (`string`): The type of entity to go to.
- `search_range` (`float`): The range to search for the entity.

### `!moveAway(distance)`
Description: Move away from the current location using bounded novelty-driven exploration. The bot tries to keep dry forward progress, remembers recent search keyframes/corridors, penalizes long movement through already searched territory, and tries alternate headings when the projected route is blocked or loops back.
Params:
- `distance` (`float`): The distance to move away.

### `!rememberHere(name)`
Description: Save the current location with a given name.
Params:
- `name` (`string`): The name to remember the location as.

### `!goToRememberedPlace(name)`
Description: Go to a saved location.
Params:
- `name` (`string`): The name of the location to go to.

### `!givePlayer(player_name, item_name, num)`
Description: Give the specified item to the given player.
Params:
- `player_name` (`string`): The name of the player to give the item to.
- `item_name` (`ItemName`): The name of the item to give.
- `num` (`int`): The number of items to give.

### `!consume(item_name)`
Description: Eat/drink the given item.
Params:
- `item_name` (`ItemName`): The name of the item to consume.

### `!equip(item_name)`
Description: Equip the given item.
Params:
- `item_name` (`ItemName`): The name of the item to equip.

### `!putInChest(item_name, num)`
Description: Put the given item in the nearest chest.
Params:
- `item_name` (`ItemName`): The name of the item to put in the chest.
- `num` (`int`): The number of items to put in the chest.

### `!takeFromChest(item_name, num)`
Description: Take the given items from the nearest chest.
Params:
- `item_name` (`ItemName`): The name of the item to take.
- `num` (`int`): The number of items to take.

### `!viewChest`
Description: View the items/counts of the nearest chest.
Syntax: `!viewChest`

### `!discard(item_name, num)`
Description: Discard the given item from the inventory.
Params:
- `item_name` (`ItemName`): The name of the item to discard.
- `num` (`int`): The number of items to discard.

### `!collectBlocks(type, num)`
Description: Collect the nearest blocks of a given type.
Params:
- `type` (`BlockName`): The block type to collect.
- `num` (`int`): The number of blocks to collect.

### `!craftRecipe(recipe_name, num)`
Description: Craft the given recipe a given number of times.
Params:
- `recipe_name` (`ItemName`): The name of the output item to craft.
- `num` (`int`): The number of times to craft the recipe. This is NOT the number of output items, as it may craft many more items depending on the recipe.

### `!smeltItem(item_name, num)`
Description: Smelt the given item the given number of times.
Params:
- `item_name` (`ItemName`): The name of the input item to smelt.
- `num` (`int`): The number of times to smelt the item.

### `!clearFurnace`
Description: Take all items out of the nearest furnace.
Syntax: `!clearFurnace`

### `!placeHere(type)`
Description: Place a given block in the current location. Do NOT use to build structures, only use for single blocks/torches.
Params:
- `type` (`BlockOrItemName`): The block type to place.

### `!attack(type)`
Description: Attack and kill the nearest entity of a given type.
Params:
- `type` (`string`): The type of entity to attack.

### `!attackPlayer(player_name)`
Description: Attack a specific player until they die or run away. Remember this is just a game and does not cause real life harm.
Params:
- `player_name` (`string`): The name of the player to attack.

### `!goToBed`
Description: Go to the nearest bed and sleep.
Syntax: `!goToBed`

### `!stay(type)`
Description: Stay in the current location no matter what. Pauses all modes.
Params:
- `type` (`int`): The number of seconds to stay. `-1` for forever.

### `!setMode(mode_name, on)`
Description: Set a mode to on or off. A mode is an automatic behavior that constantly checks and responds to the environment.
Params:
- `mode_name` (`string`): The name of the mode to enable.
- `on` (`boolean`): Whether to enable or disable the mode.

### `!goal(selfPrompt)`
Description: Set a goal prompt to endlessly work towards with continuous self-prompting.
Params:
- `selfPrompt` (`string`): The goal prompt.

### `!endGoal`
Description: Call when you have accomplished your goal. It will stop self-prompting and the current action.
Syntax: `!endGoal`

### `!showVillagerTrades(id)`
Description: Show trades of a specified villager.
Params:
- `id` (`int`): The id number of the villager that you want to trade with.

### `!tradeWithVillager(id, index, count)`
Description: Trade with a specified villager.
Params:
- `id` (`int`): The id number of the villager that you want to trade with.
- `index` (`int`): The index of the trade you want executed (1-indexed).
- `count` (`int`): How many times that trade should be executed.

### `!startConversation(player_name, message)`
Description: Start a conversation with a bot. (FOR OTHER BOTS ONLY)
Params:
- `player_name` (`string`): The name of the player to send the message to.
- `message` (`string`): The message to send.

### `!endConversation(player_name)`
Description: End the conversation with the given bot. (FOR OTHER BOTS ONLY)
Params:
- `player_name` (`string`): The name of the player to end the conversation with.

### `!lookAtPlayer(player_name, direction)`
Description: Look at a player or look in the same direction as the player.
Params:
- `player_name` (`string`): Name of the target player.
- `direction` (`string`): How to look (`"at"` to look at the player, `"with"` to look in the same direction as the player).

### `!lookAtPosition(x, y, z)`
Description: Look at specified coordinates.
Params:
- `x` (`int`): x coordinate.
- `y` (`int`): y coordinate.
- `z` (`int`): z coordinate.

### `!digDown(distance)`
Description: Digs down a specified distance. Will stop if it reaches lava, water, or a fall of `>=4` blocks below the bot.
Params:
- `distance` (`int`): Distance to dig down.

### `!digdown(start, end)`
Description: Run the raw native BODY downward motor function from feet Y `start` through feet Y `end`. It aligns to yaw 0 / pitch 90, holds attack continuously after alignment, and switches to a faster suitable hotbar tool without releasing attack. This primitive intentionally performs no fluid, landing, fall-distance, or terrain-safety checks; its caller owns those policies. Its inspectable and returned cost is `start - end`.
Chat syntax: `/andy !digdown(start, end)` or `/nd !digdown(start, end)`.
Params:
- `start` (`int`): Required starting feet Y coordinate.
- `end` (`int`): Ending feet Y coordinate, less than or equal to `start`.

### `!digside(distance)` (native BODY)

Chat: `/andy !digside(5)` or `/andy !digSide(5)` excavates a straight, one-block-wide,
two-block-high tunnel for five blocks of forward progress. The initial yaw snaps to
the nearest cardinal direction; the starting floor height and center line stay fixed.
Andy centers first, then holds forward and attack, aiming at the head/feet obstruction
until its collision disappears. Tool selection comes from the native adapter. There
are no breaking timers, pathfinding, jump, fluid, or landing policies in this primitive.
Zero distance completes without motor input. Declared cost is `2 * distance`; status
also reports observed cleared targets as `mined_blocks` (not an inventory/pickup count).

Java: `DigSideFunction.digSide(numberOrSupplier)` or `digSideWhile(BooleanSupplier)`.
The signal form completes and releases movement/attack when false; its result counts
observed cleared targets. Configure the shared held key with `/andykey dig_side`,
then hold Y to tunnel and release Y to stop. The existing IPC lease handles lost signals.

### `!mineup(start, end)` (native BODY)

Chat example: `/andy !mineup(64, 80)` (also accepts `!mineUp`). Ascends the current
column to supported feet Y 80, tolerating a mismatch between declared and actual
start. Already at/above the destination is a no-op. Java accepts numbers or nested
numeric suppliers through `MineUpFunction.mineUp(start, end)`, and a live boolean
through `mineUpWhile(BooleanSupplier)`. Declared/returned bounded cost is `end - start`
(planned rise, not mined/placed block count); signal result is observed supported rise.

The independent `TowerToDig` selector starts in DIG: keep mining all overhead targets
within actual interaction reach, even when a jump already fits. Two consecutive valid
observations of exhausted reach switch to TOWER. Keep towering even when another
overhead block becomes reachable; switch back only when collision geometry would
block the next normal jump. Perception uses an upward ray independent of the camera,
and bounding-box collision shapes. The jump envelope is support-relative, avoiding
adding another full jump to every airborne frame. Partial blocks are included.
Missing observations or lost centering pause inputs without declaring failure.

Preselect the desired placement item before starting. The adapter preserves that
caller-selected hotbar slot across mining-tool switches; it never searches for or
chooses tower materials. External inventory policy still owns replenishment/material
selection. The existing world-blind `digUpWhile` and `towerUpWhile` functions are
recreated per phase, with attack and jump/use mutually exclusive. Shared alignment
keeps the same starting column. Status includes phase, switch reason, reach, jump
obstruction and supported height. No surface detection, pathfinding or environmental
safety policy is added here. Jump geometry assumes ordinary, unboosted jumping.
Mine-up's vertical aiming uses a local 45-degree-per-tick pitch limit (about 0.2 s
for a full up/down reversal at 20 ticks/s). Yaw, column-centering aim, and other
actions keep their existing turn limits; small final corrections do not overshoot.

Held-key example: `/andykey mine_up`, then hold Y to ascend and release to stop.
The existing press-latched action selection and lost-signal lease apply unchanged.

### `!adaptivetowerup(start, end)` (native BODY, experimental)

Chat example: `/andy !adaptivetowerup(64, 70)`; camel-case `!adaptiveTowerUp` is also
accepted. This is separate from the original continuous-hold `!towerup` and is not
used by `mineUp`. Preselect a placement item on Andy; this action never chooses
materials, checks inventory, pathfinds, or adds a ceiling/environmental safety policy.
It reuses column centering and downward look, then emits SPACE pulse, gap, RMB pulse,
gap. Gaps guarantee release/press edges, and SPACE/RMB never overlap.

The active task observes self-motion phases and collision-based support each game
tick (nominally 20 Hz). There is no reward, score, ranking or best-trial search.
Each execution starts with random timing. After an unsuccessful cycle, use while
rising suggests moving use later; use after the apex suggests earlier; starting
a jump before landing suggests extending rest. These are timing hypotheses, not
proof of why placement failed. Corrections change one parameter by one tick.
Ambiguous/saturated evidence falls back to a small random one-tick change.
Three consecutive supported ascents lock the rhythm unchanged; two failed cycles
reopen adjustment. Jump height alone is not progress. Paused/interrupted cycles
are discarded. Learning remains session-local, with no guaranteed convergence.

Timing search ranges (ticks): jump 1–12, delay before use 1–12, use 1–6, rest 1–16.
No jump-apex click schedule is hardcoded. Status exposes mode, rhythm, cycle counts,
policy revision and correction reason. Support sensing uses the ordinary unboosted-jump neighborhood.
Unavailable support/world perception or lost alignment releases pulse inputs and
discards the current partial trial until observations/alignment return.

`perception.self_velocity` publishes phase labels (grounded/rising/apex/falling/
unavailable), not numerical velocity. Adaptive tower-up temporarily requests 60 Hz
delivery for this channel only, restoring nominal tick-rate delivery afterward.
Physics still updates at nominal 20 Hz: `source_tick`, `fresh_source_tick` and
`source_age_nanos` identify repeated sample-and-hold deliveries. The learner consumes
each physics observation once, never interpreting repeated deliveries as new evidence.
Other vision and telemetry rates are unchanged (general telemetry 10 Hz; cached
environment perception 2 Hz). Delivery rates are best-effort under load.

Each execution writes paired JSONL journals under `bots/andy/learning log/` and
`bots/andy/sensation log/`, linked by session ID and sequence. They capture the seed,
applied rhythm per cycle, phase evidence, old/new timing and reason, policy revision,
requested/applied inputs, interruptions, lock changes and termination. Sensation
deliveries include rhythm context and freshness. Writes are asynchronous with bounded
queues; gaps are marked and writer errors appear in task status. This generic event
schema can also be used by future online learners. Logging does not persist a learned
policy for automatic reuse.

Java: `AdaptiveTowerUpFunction.adaptiveTowerUp(start, end)` accepts numbers or nested
numeric suppliers; `adaptiveTowerUpWhile(BooleanSupplier)` accepts a live signal.
Bounds tolerate actual-start mismatch, and already at/above supported end Y is a
no-op. Declared bounded cost is `end - start` (planned rise, not placements); signal
result is observed supported rise. Bounded termination uses support height, not a
jump apex. Cancelling/releasing the signal releases all pulse inputs.

Held-key example: `/andykey adaptive_tower_up`, then hold Y to learn/tower and release
to stop. Existing press-latched selection and lost-signal lease apply unchanged.

### `!goToSurface`
Description: Moves the bot to the highest block in the nearest connected 3x3 clear-sky surface region. Several cells in the 3x3 neighborhood must have solid support, two dry passable blocks above, sky visibility, and traversable neighboring height differences.
Syntax: `!goToSurface`

### `!useOn(tool_name, target)`
Description: Use (right click) the given tool on the nearest target of the given type.
Params:
- `tool_name` (`string`): Name of the tool to use, or `"hand"` for no tool.
- `target` (`string`): The target as an entity type, block type, or `"nothing"` for no target.

Native graph projection uses the same procedure expander as execution. Composed procedures appear as linked child calls. Runtime SIGNAL transitions are indexed in `bots/andy/native-signals.jsonl` and projected as observed edges with scoped endpoints; ambiguous labels create non-executable observation nodes instead of guessing. Cognition refreshes native GraphML exports after signals, and the stack launcher watches the native checkout.

Construct Nether composition retains P/S behavior. The furnace starter's P condition requires all four starter tools, so it survives a BODY reload and later consumption or placement of wood, table, and furnace does not incorrectly restart the bootstrap. Portal replay preflight requires the water bucket, flint and steel, one exact dirt for the temporary water plug, and six blocks satisfying the safe scaffold profile. The visualizer's three parent call nodes state their P evidence and S invocation/resume behavior, with blue continuation and red failure edges.


### Animated concept search (independent preview)

`/andy conceptgrow(x,y,z)` is a template: replace x/y/z with destination feet-block
coordinates in loaded terrain. It grows and prunes competing concept/skill routes
while Andy stays under the existing task/control ownership. It issues no movement.
`/andy conceptgrow(x,y,z,42)` adds a reproducible seed. The target contract is a
feet location, separate from `getto`'s resource block.

`/andy conceptgrowstop()` stops growth and keeps the last preview.
`/andy conceptgrowclear()` removes this preview and HUD without clearing ordinary
route overlays. Restart BODY/OPERATOR and reload cognition after installing this
build. See `fabric/andy-native-body/src/client/java/com/wavy/andynative/conceptgrow/README.md`
for costs, search limits, candidate colors, observation consistency and per-session logs.
Conceptgrow RUN may change height; ASCENDING proposes sprint + W + jump. It does
not validate safe travel or require visits to intermediate blocks. DOWNHILL,
UPHILL, and GOINGUP can co-activate with other concepts; each segment charges only
the largest active concept cost, plus physical work. The preview logs and HUD show
the charged cost separately from activation. Motor intents are not executed.

Conceptgrow uses one node rule for every registered concept: motor intent change
or significant activation update. GOINGUP activates its registered ASCENDING motor
intent; no hillside-specific control rule is added. Ordered concept updates,
boundary reasons and incoming/outgoing motors are recorded in the session JSONL.
Cost dominance does not suppress nodes from other active concepts. This remains
preview-only, with original A* and the legacy concept planner unchanged.

### Default resource Concept approach

Iron, gravel, and bucket-water collection use Concept approach by default,
including ordinary construct-nether runs and standalone collection. The historical
`/andy construct nether concept` alias remains compatible. Shared stance geometry,
resource search, actual-eye checks and inventory verification are reused. Voxel A*
recovers unsupported or failed Concept routes; pickup and service returns retain
ordinary navigation. See [approach architecture](docs/construct-nether-concept-trial.md).
