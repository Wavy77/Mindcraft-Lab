# Andy Hippocampal Proposals

This directory stores v3 learning-mode proposal artifacts.

- `codex_prompt_<timestamp>.md`: prompt for a dedicated Codex chat.
- `proposal_request_<timestamp>.json`: machine-readable request metadata.
- `proposal_<timestamp>.json`: expected Codex output.
- `latest_codex_prompt.md`: pointer copy of the newest Codex prompt.
- `latest_new_chat_message.md`: short message to paste into a new Codex chat.
- `CODEX_CHAIN_PROPOSER_V1.md`: durable ACTION, pin, and origin contract every proposer chat must read.

Proposal JSON status values used by Sleep v2:

- `ready_for_wire`: show in the GraphML visualizer Sleep preflight queue.
- `wired`: approved and inserted into the active GraphML.
- `rejected`: rejected from the Sleep preflight queue.
- `no_chain_needed`: Codex decided the learn log does not need a new chain.

Learning v3 only proposes chains. Sleep v2 may approve/reject proposals.
Approval installs approved proposals into `bots/andy/task_memories.json`,
regenerates Andy's GraphML export, and then marks the proposal `wired`.

V3 proposal chains may contain mixed `instruction_chain_nodes`:

- `command`: runs a normal bot command from `BOT_COMMANDS.md`.
- `action`: replays stored `ACTION` lines, optionally relative to a pin.
- `pin_finder`: runs a registered pin-finding algorithm such as
  `tree.lowest_log_in_leaf_cluster` or `block.nearest` and stores a coordinate pin.
- `semantic`: stores a symbolic phrase or short fact for graph context.

Action-node evidence is not executable. Action nodes need complete `action_lines`;
relocatable sequences start with an absolute `ACTION PIN` line and use signed
relative coordinate offsets on every later line.
