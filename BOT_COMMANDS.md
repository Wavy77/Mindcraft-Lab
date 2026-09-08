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
- Native Andy supports `!runChain("acquire flint and steel")` (`"obtain flint and steel"` remains an alias). It preflights existing tools/materials, obtains one iron ingot, crafts a stone shovel when needed, then breaks gravel one block at a time until flint is observed (maximum 40 gravel attempts) before crafting flint and steel.
- Native Andy supports `!runChain("construct nether")`. Its current explicit completion boundary is possession of both one water bucket and one flint and steel. It preserves the original ordered instruction-reference topology—first the independent `craft a water bucket` child chain, then the independent `acquire flint and steel` child chain—and runs a fresh P/S preflight inside each child instead of flattening both dependency graphs. It does not collect portal scaffold, search for lava, or construct/ignite a portal yet.
- `/andy make portal` executes only the native symbolic portal-construction chain, also available internally as `!runChain("build nether portal from lava pool")`. It finds the lava-pool pin, compiles `functional logs/portal_symbolic_plan.json`, and lets the central planner execute strict verified state nodes through the Fabric BODY. The 02:14 recording is the preferred anchor-relative motor mode and the 02:07 recording is a separate fallback mode; their paths are never averaged. Each recorded `standing_on` block is compiled into the exact A* feet/support goal while its recorded target remains valid. For lava pickup, that coordinate is only the preferred candidate: flowing/missing source observations return to the coordinator, which asks A* to choose another reachable, raycast-valid still source on the anchor layer and uses that candidate's own stance/support. Candidate exhaustion becomes terminal only after an eight-second retry window. Bucket-pickup nodes retain the `source_fluid` ray mode and cannot mine behind fluid. Pickup is confirmed by any positive combination of filled-bucket inventory gain, held-item transition, and removal of the source; remaining empty buckets do not invalidate success. The plan includes inventory preflight, eleven air clearances, tick-reactive stone/cobblestone convergence, eight cast-to-obsidian checks with repair loops, complete frame/interior validation, cautious no-sprint-jump construction routing, and six portal-block ignition confirmations. It remains deliberately separate from `construct nether`.
- Use `!runChain("find portal lava anchor")` to execute the reusable lava-pool anchor instruction chain. It stores `portal_anchor_pin` and `portal_anchor_rot` in chain context for later portal replay generation.
- Lava anchor selection first tries the normal four-block edge-lava strip. If that fails, Andy tries any four-source-lava strip, chooses the long side with the most existing solid support, fills missing support coordinates with available solid inventory blocks, and reruns anchor selection. If no four-source strip exists, Andy chooses the best 3/2/1 lava run, clears the missing extension coordinates, fills them with donor lava from outside the projected strip, then reruns anchor selection.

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

Native note: the isolated native portal sub-chain uses the narrower internal pair `!findPortalLavaAnchor()` and `!generatePortalActionLog(...)`. The generator accepts only filenames inside Andy's `functional logs` directory, selects `portal_rot0|90|180|270.txt`, translates it to the discovered pin, and writes a fail-stop compatible ACTION log. These are migration primitives, not public `/nd` aliases.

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

### `!goToSurface`
Description: Moves the bot to the highest block in the nearest connected 3x3 clear-sky surface region. Several cells in the 3x3 neighborhood must have solid support, two dry passable blocks above, sky visibility, and traversable neighboring height differences.
Syntax: `!goToSurface`

### `!useOn(tool_name, target)`
Description: Use (right click) the given tool on the nearest target of the given type.
Params:
- `tool_name` (`string`): Name of the tool to use, or `"hand"` for no tool.
- `target` (`string`): The target as an entity type, block type, or `"nothing"` for no target.
