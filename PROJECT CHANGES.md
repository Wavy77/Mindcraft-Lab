# Mindcraft Project Changes, Current Features, and Implementation Guide

Last updated: 2026-05-12

## Scope Note

This checkout does not include a `.git` directory, so this is not a commit-by-commit changelog. It is a source-based summary of the local `mindcraft-develop` project as it exists now, using current files, modification dates, tests, and the existing handoff document `ANDY_PORTAL_PROJECT_CONTEXT.txt`.

The project appears to have started from the upstream Mindcraft codebase on 2026-03-19, then gained Andy-specific observation, replay, task-memory, command, and memory-visualization features through April and May 2026.

## What The Project Started As

Mindcraft is a Mineflayer-based Minecraft agent framework driven by LLMs. The base project already included:

- Bot startup through `main.js`.
- Runtime settings in `settings.js`.
- Agent profiles such as `andy.json` and files in `profiles/`.
- Model adapters in `src/models/`.
- Core agent loop in `src/agent/agent.js`.
- Command system in `src/agent/commands/`.
- Skill library in `src/agent/library/`.
- Construction, crafting, cooking, and evaluation tasks in `tasks/`.
- Web UI and MindServer in `src/mindcraft/`.
- Docker support through `Dockerfile`, `Tasks.Dockerfile`, and `docker-compose.yml`.

## Major Changes Since The Start

### 1. Andy Runtime Configuration

Current settings are tuned for direct experimentation with Andy:

- `profiles` points at `./andy.json`.
- `default_gamemode` is set to `survival`.
- `enable_task_memory` is enabled.
- `allow_insecure_coding` is enabled for `!newAction`, replay code, and trusted code files.
- `allow_vision` is enabled.
- `render_bot_view` and `auto_open_ui` are enabled.
- `USE_MOD_ACTION_LOG_SOURCE` is enabled, making the Minecraft client log bridge the authoritative source for structured player ACTION lines.
- `USE_MINEFLAYER_ACTION_OBSERVER` is disabled, so inferred Mineflayer observer events are not written as structured replay ACTION lines when mod logs are active.

Primary files:

- `settings.js`
- `andy.json`
- `src/mindcraft/public/settings_spec.json`

### 2. Player Action Observation

A player-action observer was added so Andy can watch a nearby human player and summarize activity.

Current behavior:

- Selects a target player from `player_action_observer.target_player`, `only_chat_with[0]`, or nearest non-bot player.
- Tracks movement, block placements, block breaks, item uses, fluid interactions, nearby block changes, and environmental cascades.
- Produces concise Minecraft chat summaries every `summary_interval_ms`.
- Keeps fuller detail for logs.
- Distinguishes source liquids from flowing liquids.
- Uses swing, sound, raycast, protocol break progress, and block update context to attribute actions when possible.
- Avoids writing inferred structured ACTION lines when the mod/client log bridge is configured as authoritative.

Primary files:

- `src/agent/player_action_observer.js`
- `src/agent/player_action_log_format.js`
- `tests/player_action_observer.test.js`
- `tests/player_action_log_format.test.js`

### 3. Persistent Chat And Action Logs

Andy now writes runtime logs under `bots/andy/logs/`.

Current behavior:

- Incoming player chat and outgoing bot chat are captured.
- Observer summaries are tagged and logged.
- Full-detail observer output can be preserved even when chat output is condensed.
- Structured ACTION lines can be appended directly to the raw chat log for replay.

Primary files:

- `src/agent/history.js`
- `src/agent/player_action_observer.js`
- `src/agent/minecraft_client_log_bridge.js`
- `bots/andy/logs/`

### 4. Minecraft Client Log Bridge

The project added a bridge that tails the local Minecraft client log and copies structured ACTION chat messages into Andy's log stream.

Current behavior:

- Watches `~/Library/Application Support/minecraft1211/logs/latest.log`.
- Extracts chat payloads from lines containing `[CHAT]`.
- Accepts structured action messages like `ACTION place_block`, `ACTION place_fluid`, `ACTION use_bucket`, `ACTION break_block`, and `ACTION use_item_on_block`.
- Deduplicates repeated ACTION lines.
- Appends structured lines to Andy's raw chat log for later replay.

Primary files:

- `src/agent/minecraft_client_log_bridge.js`
- `src/agent/player_action_log_format.js`
- `tests/player_action_log_format.test.js`

### 5. Portal Observation And Relative Coordinate Replay

The Andy portal work taught the bot to observe Piderise's lava-water nether portal casting sequence and attempt to replay it.

Completed pieces:

- Player observation for portal casting.
- Full-detail action logging.
- Saved task memory for the portal attempt.
- Coordinate-bearing task memory replay that can shift saved absolute coordinates to a newly requested anchor.

Important saved memory:

- File: `bots/andy/task_memories.json`
- Memory id: `task-1775336396405`
- Instruction: `replicate Piderise lava-water nether portal casting sequence at this lava pool`

Known limitation:

- The saved portal memory still begins with a broad `!newAction(...)` prompt containing many coordinates. Relative coordinate shifting works, but the portal memory itself is not yet a deterministic low-level replay chain.

Primary files:

- `ANDY_PORTAL_PROJECT_CONTEXT.txt`
- `src/agent/task_memory.js`
- `tests/task_memory.test.js`
- `bots/andy/task_memories.json`

### 6. Structured Log Replay System

A structured replay pipeline was added for turning observed ACTION logs into executable bot actions.

Current capabilities:

- Parse structured ACTION log lines.
- Generate replay JavaScript into `bots/andy/action-code/`.
- Replay absolute ACTION logs.
- Convert absolute ACTION logs into relocatable ACTION PIN templates.
- Re-anchor relative templates to a new coordinate.
- Rotate relative templates by `rot=0`, `rot=90`, `rot=180`, or `rot=270`.
- Preview rotated logs before writing.
- Emit rotation debug lines.
- Support strict movement checks and fail-stop options.

Primary files:

- `src/agent/log_replayer.js`
- `src/agent/commands/actions.js`
- `tests/log_replayer.test.js`
- `tests/command_parser.test.js`

Runtime commands currently implemented in source:

- `!replayLog(log_name, options)`
- `!relatifyLog(absolute_log_file, output_template_file)`
- `!rotatifyLog(relative_template_file, pin_result, rotation, output_log_file)`
- `!previewRotatifyLog(relative_template_file, pin_result, rotation)`
- `!replayRelativeLog(relative_template_file, pin_result, rotation, debug, options)`
- `!runCodeFile(file_path)`

Documentation note:

- `BOT_COMMANDS.md` currently lists the task-memory commands, but it does not yet list the replay commands above. If that file is intended to be the complete user-facing command reference, add those entries there.

### 7. Task Memory System

Task memory was expanded into a reusable chain system.

Current behavior:

- Records successful command chains separately from summarized chat memory.
- Stores task memories in `bots/<agent>/task_memories.json`.
- Seeds a wooden-sword delivery memory.
- Stores replay steps, observed steps, source player, embeddings, semantic concepts, target item, item family, material tags, and graph connections.
- Uses embeddings when available.
- Falls back to word overlap when embeddings fail or are unavailable.
- Supports semantic/family reuse. For example, a wooden sword chain can help derive a stone sword chain.
- Supports coordinate anchor extraction and coordinate delta replay for coordinate-bearing memories.
- Rebuilds semantic neurons whenever task memory is saved.
- Refreshes static memory graph assets after save.

Primary files:

- `src/agent/task_memory.js`
- `src/utils/memory_semantics.js`
- `src/utils/chain_conditions.js`
- `tests/task_memory.test.js`

Runtime commands:

- `!startTaskMemory(instruction, source_player)`
- `!saveTaskMemory`
- `!inspectChain(instruction_name)`
- `!runChain(instruction_name, options)`
- `!deleteChain(instruction_name, confirm)`

### 8. Direct Chain Execution

The task-memory system now supports deterministic chain execution without asking the LLM to plan again.

Current behavior:

- Resolves a chain by id, instruction text, target item, or fuzzy normalized match.
- Runs replay steps in graph order.
- Substitutes `<current_sender>` into handoff commands.
- Stops on failing or non-executable nodes.
- Writes chain logs to `bots/<agent>/logs/chain_<instruction>_<timestamp>.txt`.
- Mirrors concise chain status to Minecraft chat when enabled.
- Supports `verbose=true` and `mirrorToChat=false` options.
- Deletes private chain nodes while preserving shared command nodes.

Collect/craft macro behavior:

- `!collectBlocks("<block>", N)` can be decomposed into repeated `collect x1` attempts.
- Collection verifies inventory gain, including block drop overrides such as `stone -> cobblestone` and `iron_ore -> raw_iron`.
- Recoverable collection failures trigger repair attempts such as re-searching or repositioning.
- Crafting nodes are verified by inventory changes rather than trusting command text alone.

Primary files:

- `src/agent/task_memory.js`
- `src/utils/chain_conditions.js`
- `tests/task_memory.test.js`

### 9. Memory Visualizer

The web UI now includes a task-memory graph visualizer.

Current behavior:

- Builds static graph snapshots from bot memory files.
- Serves live graph data at `/api/memory-graph`.
- Writes static assets:
  - `src/mindcraft/public/memory-graph.snapshot.json`
  - `src/mindcraft/public/memory-graph.snapshot.js`
  - `src/mindcraft/public/memory-exports/<agent>.graphml`
- Displays task chains, memory units, semantic concept nodes, shared command nodes, collect macros, and visual similarity links.
- Supports node inspection, command detail panels, graph export, zoom controls, and semantic concept toggles.

Primary files:

- `src/mindcraft/memory_visualizer.js`
- `src/mindcraft/mindserver.js`
- `src/mindcraft/public/index.html`
- `src/mindcraft/public/memory-visualizer.js`
- `src/mindcraft/public/memory-visualizer.css`
- `tests/memory_visualizer.test.js`

### 10. Command Parsing Improvements

The command parser supports optional command parameters and stricter typed validation.

Current behavior:

- Parses `!commandName` and `!commandName("arg", 1, true)` syntax.
- Supports strings, ints, floats, booleans, block names, item names, and block-or-item names.
- Enforces optional argument ranges.
- Validates Minecraft item and block names.
- Records command execution into task memory and chain-run feedback.

Primary files:

- `src/agent/commands/index.js`
- `src/agent/commands/actions.js`
- `src/agent/commands/queries.js`
- `tests/command_parser.test.js`

### 11. Bot Commands Reference

`BOT_COMMANDS.md` was added as a readable command reference.

It currently documents:

- Query commands such as `!stats`, `!inventory`, `!nearbyBlocks`, `!entities`, `!modes`, `!savedPlaces`, `!getCraftingPlan`, `!searchWiki`, and `!inspectChain`.
- Action commands such as `!newAction`, `!stop`, `!restart`, `!startTaskMemory`, `!saveTaskMemory`, `!runChain`, `!deleteChain`, movement commands, inventory commands, crafting commands, combat commands, villager commands, and utility commands.

Primary file:

- `BOT_COMMANDS.md`

### 12. Send-Agent Utility

A local CLI helper was added for sending messages to a running agent through MindServer.

Usage pattern:

```bash
node send_agent_message.js --agent andy --message '!goToPlayer("Piderise", 2)'
```

Primary file:

- `send_agent_message.js`

### 13. Emotions And Curiosity

The agent now has optional emotional-state and curiosity components.

Current behavior:

- `!stats` includes emotion display lines when available.
- `!emotions` shows current emotional state and triggers.
- Curiosity settings exist in `settings.js`, but `enable_curiosity` is currently false for quieter direct instruction experiments.

Primary files:

- `src/agent/emotion_state.js`
- `src/agent/curiosity.js`
- `src/agent/commands/queries.js`
- `settings.js`

### 14. Dumb Bot Support

A lightweight dumb-bot runner exists for extra named bots, configured in `settings.js`.

Current behavior:

- Can spawn named bots such as `GerogeNotFound`, `Sapnap`, `BadBoyHalo`, `AntFrost`, and `Awesamdude`.
- Supports target/ignore lists, follow range, view distance, attack range, retarget interval, gamemode, and Fabric Tailor skin URLs.

Primary files:

- `src/dumb_bots/start.js`
- `src/dumb_bots/zombie_bot.js`
- `settings.js`

## Current Feature Inventory

### Runtime And UI

- Start the whole project with `node main.js` or `npm start`.
- MindServer defaults to port `8080`.
- Bot viewers use `localhost:3000`, `localhost:3001`, and onward.
- The web UI is served from `src/mindcraft/public/`.
- Memory graph data is available at `/api/memory-graph`.

### LLM And Profile Support

- Profiles can choose chat, code, vision, embedding, and speech models.
- Model adapters include OpenAI, Anthropic, Google/Gemini, xAI/Grok, DeepSeek, Ollama, Qwen, Mistral, Replicate, Groq, HuggingFace, Novita, OpenRouter, GLHF, Hyperbolic, vLLM, Cerebras, Mercury, and Azure.
- API keys live in `keys.json`.

### Agent Commands

- Query commands inspect world, inventory, entities, blueprint state, craftability, emotions, and task chains.
- Action commands move, follow, collect, craft, smelt, place, attack, trade, converse, run code, replay logs, record memories, execute chains, and delete chains.
- Command docs come from command metadata in source and the manually maintained `BOT_COMMANDS.md`.

### Observation And Replay

- Andy can observe human player behavior.
- Andy can receive structured ACTION lines from a Minecraft client mod through `latest.log`.
- ACTION logs can become executable replay code.
- Absolute logs can become relative templates.
- Relative templates can be moved and rotated.

### Task Memory

- Andy can record command chains during normal interaction.
- Andy can match future requests to saved memories.
- Andy can execute chains directly with `!runChain`.
- Andy can inspect and delete saved chains.
- Semantic connections support item family and material reuse.

### Visualization

- Saved task memories are visualized as linked chains and memory units.
- Shared commands and semantic concepts are displayed.
- GraphML exports are generated for external graph tools.

### Testing

The current local test files cover:

- Command parser behavior.
- Player action observer attribution and summaries.
- Structured ACTION log formatting.
- Minecraft client log bridge behavior.
- Log replay, relative replay, rotation, and generated code.
- Task memory save/load, semantic matching, chain execution, macros, deletion, and agent prompt bypass.
- Memory visualizer graph building and GraphML export.

Run all Node tests with:

```bash
node --test tests/*.test.js
```

Run a targeted suite with:

```bash
node --test tests/task_memory.test.js
node --test tests/log_replayer.test.js
node --test tests/player_action_observer.test.js
node --test tests/memory_visualizer.test.js
```

## How To Implement Or Extend Features

### Add A New Bot Command

1. Add the command metadata and `perform` function in:
   - `src/agent/commands/actions.js` for world-changing commands.
   - `src/agent/commands/queries.js` for read-only commands.
2. Give every parameter a type and description.
3. Use existing skill helpers from `src/agent/library/skills.js` when possible.
4. Add or update tests:
   - `tests/command_parser.test.js` for parsing.
   - `tests/task_memory.test.js` if the command should be executable inside chains.
5. Update `BOT_COMMANDS.md`.

### Add A New Setting

1. Add the runtime value to `settings.js`.
2. Add UI/default metadata to `src/mindcraft/public/settings_spec.json`.
3. Read the setting through the existing settings import near the feature that uses it.
4. Add tests if the setting changes behavior.

### Record A Human Action Sequence For Replay

1. Ensure Minecraft is writing structured ACTION chat lines to the client log expected by `MinecraftClientLogBridge`.
2. Keep these settings enabled:
   - `USE_MOD_ACTION_LOG_SOURCE: true`
   - `player_action_observer.enabled: true`
   - `allow_insecure_coding: true`
3. Start Andy with:

```bash
node main.js
```

4. Perform the action sequence in Minecraft.
5. Find the relevant `chat_<timestamp>.txt` under `bots/andy/logs/`.
6. Replay the absolute log with:

```text
!replayLog("chat_YYYY-MM-DDTHH-MM-SS-msZ.txt", "failStop=true")
```

### Convert An Absolute Log Into A Relocatable Template

1. Create a relative template:

```text
!relatifyLog("chat_YYYY-MM-DDTHH-MM-SS-msZ.txt", "my_template.txt")
```

2. Preview a new anchor and rotation:

```text
!previewRotatifyLog("my_template.txt", "[20,-61,-8]", "rot=90")
```

3. Write a rotated absolute log:

```text
!rotatifyLog("my_template.txt", "[20,-61,-8]", "rot=90", "my_rotated_log.txt")
```

4. Replay directly from the relative template:

```text
!replayRelativeLog("my_template.txt", "[20,-61,-8]", "rot=90", "", "failStop=true")
```

### Save A Reusable Task Memory

1. Start recording:

```text
!startTaskMemory("craft a stone axe and give it to me", "Piderise")
```

2. Execute the actual commands, for example:

```text
!searchForBlock("stone", 511)
!collectBlocks("stone", 3)
!craftRecipe("stone_axe", 1)
!givePlayer("Piderise", "stone_axe", 1)
```

3. Save the chain:

```text
!saveTaskMemory
```

4. Inspect it:

```text
!inspectChain("stone axe")
```

5. Run it later:

```text
!runChain("stone axe", "verbose=true")
```

### Improve The Portal Replay

The next best portal work is to replace the current fuzzy portal memory with a deterministic replay.

Recommended path:

1. Capture a clean structured ACTION log for the full portal cast.
2. Convert that log to a relative ACTION PIN template with `!relatifyLog`.
3. Test multiple anchors with `!previewRotatifyLog` and `!replayRelativeLog`.
4. Store the finished sequence as a task memory whose replay steps call deterministic replay commands, not a large freeform `!newAction(...)` prompt.
5. Keep the first placed block or first fluid result as the explicit anchor.
6. Add tests in `tests/log_replayer.test.js` if new replay behavior is needed.
7. Add task-memory tests if the portal replay should be selected automatically from natural language.

### Add A New Semantic Memory Connection

1. Add or adjust concept metadata in `src/utils/memory_semantics.js`.
2. Update concept extraction so instructions and commands produce the new concept.
3. If the behavior affects chain execution, update `src/utils/chain_conditions.js`.
4. Add tests in `tests/task_memory.test.js` and, if visualized, `tests/memory_visualizer.test.js`.

### Add Or Change The Memory Visualizer

1. Change graph building in `src/mindcraft/memory_visualizer.js`.
2. Change UI rendering in:
   - `src/mindcraft/public/memory-visualizer.js`
   - `src/mindcraft/public/memory-visualizer.css`
   - `src/mindcraft/public/index.html`
3. Ensure generated snapshot/export behavior still works.
4. Run:

```bash
node --test tests/memory_visualizer.test.js
```

### Update Command Documentation

1. Use `src/agent/commands/actions.js` and `src/agent/commands/queries.js` as the source of truth.
2. Update `BOT_COMMANDS.md`.
3. Include:
   - command name
   - description
   - syntax
   - parameters
   - important safety/settings requirements
4. Add replay commands that currently exist in source but are missing from `BOT_COMMANDS.md`.

## Important Files By Area

### Startup And Configuration

- `main.js`
- `settings.js`
- `andy.json`
- `keys.json`
- `package.json`
- `src/process/agent_process.js`
- `src/process/init_agent.js`

### Agent Runtime

- `src/agent/agent.js`
- `src/agent/action_manager.js`
- `src/agent/history.js`
- `src/agent/conversation.js`
- `src/agent/coder.js`
- `src/agent/modes.js`
- `src/agent/self_prompter.js`
- `src/agent/emotion_state.js`
- `src/agent/curiosity.js`

### Commands And Skills

- `src/agent/commands/index.js`
- `src/agent/commands/actions.js`
- `src/agent/commands/queries.js`
- `src/agent/library/skills.js`
- `src/agent/library/world.js`
- `src/agent/library/full_state.js`

### Observation And Replay

- `src/agent/player_action_observer.js`
- `src/agent/player_action_log_format.js`
- `src/agent/minecraft_client_log_bridge.js`
- `src/agent/log_replayer.js`
- `bots/andy/logs/`
- `bots/andy/action-code/`

### Memory

- `src/agent/task_memory.js`
- `src/agent/memory_bank.js`
- `src/utils/memory_semantics.js`
- `src/utils/chain_conditions.js`
- `bots/andy/task_memories.json`
- `bots/andy/memory.json`

### Web UI And Memory Graph

- `src/mindcraft/mindserver.js`
- `src/mindcraft/mindcraft.js`
- `src/mindcraft/memory_visualizer.js`
- `src/mindcraft/public/index.html`
- `src/mindcraft/public/memory-visualizer.js`
- `src/mindcraft/public/memory-visualizer.css`
- `src/mindcraft/public/memory-graph.snapshot.json`
- `src/mindcraft/public/memory-exports/andy.graphml`

### Tasks

- `tasks/basic/single_agent.json`
- `tasks/crafting_tasks/`
- `tasks/construction_tasks/`
- `tasks/cooking_tasks/`
- `tasks/human_ai_tasks.py`
- `tasks/human_evaluation.js`
- `tasks/run_task_file.py`

### Tests

- `tests/command_parser.test.js`
- `tests/player_action_observer.test.js`
- `tests/player_action_log_format.test.js`
- `tests/log_replayer.test.js`
- `tests/task_memory.test.js`
- `tests/memory_visualizer.test.js`

## Known Gaps And Next Steps

- `BOT_COMMANDS.md` should be updated to include replay commands and `!runCodeFile`.
- The portal task memory should be replaced with a structured replay chain or ACTION template instead of a fuzzy `!newAction(...)` prompt.
- The Minecraft client log bridge currently points at a `minecraft1211` log path. Make this configurable if other local client folders are used.
- Because `allow_insecure_coding` is true, do not connect this setup to public or untrusted servers without sandboxing.
- The project should be placed back under git if precise future changelogs are needed.

