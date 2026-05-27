# GitHub Workflow

This workspace is connected to `Wavy77/Minecraft-AI-Agent-Lab` as a local-first lab repo.

- Codex edits files locally in `mindcraft-develop`.
- Wavy decides when a phase is stable enough to commit and push.
- Codex should not commit, push, reset, clean, or rewrite history unless Wavy explicitly asks.
- Before larger edits, check `git status --short` so local work is visible.

Public repo hygiene:

- Track source, tests, docs, package metadata, and curated Andy task-memory graph files.
- Keep credentials, `node_modules`, bot logs, screenshots, local runtime memory dumps, and server/world data out of Git.
- Curated Andy memory files are `bots/andy/task_memories.json` and `bots/andy/memory_graph_edits.json`.
- Portal replay templates are durable assets currently stored under `bots/andy/logs/` for runtime compatibility. Keep `portal_template.txt` and the four `portal_rot*.txt` files tracked there until replay commands are refactored to read from a dedicated asset folder such as `bots/andy/replay_templates/`.
