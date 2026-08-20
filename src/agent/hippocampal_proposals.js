import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'fs';
import path from 'path';

function nowIso() {
    return new Date().toISOString();
}

function fileTimestamp(timestamp = nowIso()) {
    return String(timestamp).replace(/[:.]/g, '-');
}

function safeSlug(value = '') {
    return String(value || 'learned_episode')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '')
        || 'learned_episode';
}

function relativeToCwd(filePath) {
    const relative = path.relative(process.cwd(), filePath);
    return relative && !relative.startsWith('..') ? relative : filePath;
}

function absolutePath(filePath) {
    return path.resolve(process.cwd(), filePath);
}

const CODEX_CHAIN_PROPOSER_CONTRACT = absolutePath(
    'bots/andy/hippocampal-proposals/CODEX_CHAIN_PROPOSER_V1.md',
);

export function hippocampalProposalDir(agent, baseDir = './bots') {
    const agentDir = agent?.task_memory?.agentDir || path.join(baseDir, agent?.name || 'andy');
    return path.join(agentDir, 'hippocampal-proposals');
}

export function shortTermMemoryDir(agent, baseDir = './bots') {
    const agentDir = agent?.task_memory?.agentDir || path.join(baseDir, agent?.name || 'andy');
    return path.join(agentDir, 'short-term-memory');
}

export function latestLearnLogPath(agent, baseDir = './bots') {
    const dir = shortTermMemoryDir(agent, baseDir);
    if (!existsSync(dir)) {
        return null;
    }

    const candidates = readdirSync(dir)
        .filter(file => /^learn_log_.*\.txt$/.test(file))
        .map(file => {
            const fullPath = path.join(dir, file);
            try {
                return {
                    file: fullPath,
                    mtimeMs: statSync(fullPath).mtimeMs,
                };
            } catch {
                return null;
            }
        })
        .filter(Boolean)
        .sort((left, right) => right.mtimeMs - left.mtimeMs);

    return candidates[0]?.file || null;
}

function extractLearnLogField(learnLogText, fieldName) {
    const matcher = new RegExp(`^${fieldName}\\s+(.+)$`, 'm');
    return String(learnLogText || '').match(matcher)?.[1]?.trim() || '';
}

function outputSchema(proposalId, learnLogPath, suggestedInstruction = '') {
    return {
        schema_version: 'hippocampal_chain_proposal_v3',
        proposal_id: proposalId,
        source_learn_log: absolutePath(learnLogPath),
        status: 'ready_for_wire | no_chain_needed',
        decision: 'create_chain | no_chain_needed',
        decision_reason: 'Short explanation of why this episode should or should not become a chain.',
        existing_memory_checked: [
            absolutePath('bots/andy/task_memories.json'),
            absolutePath('src/mindcraft/public/memory-exports/andy.graphml'),
            absolutePath('BOT_COMMANDS.md'),
        ],
        learned_concept: {
            name: suggestedInstruction || 'short human-readable learned skill name',
            explanation: 'What the player said the behavior means.',
            observed_pattern_summary: 'What happened physically in the ACTION lines.',
        },
        chain: {
            id: `learned_${safeSlug(suggestedInstruction)}_v1`,
            origin: 'codex',
            instruction: suggestedInstruction || 'natural-language instruction for this chain',
            name: suggestedInstruction || 'display name',
            label: suggestedInstruction || 'canonical visible label',
            executable: true,
            approval_required: true,
            replay_steps: [
                '!exampleCommand("replace_me") // command nodes only; action/pin/semantic nodes can omit replay_steps',
            ],
            instruction_chain_nodes: [
                {
                    key: 'find_tree_pin',
                    type: 'pin_finder',
                    name: 'find tree pin',
                    label: 'find tree pin',
                    pin_finder: {
                        kind: 'tree.lowest_log_in_leaf_cluster',
                        search_range: 32,
                        log_blocks: ['oak_log'],
                        leaf_blocks: ['oak_leaves']
                    },
                    pin_output: 'tree_base_log',
                    natural_language_algorithm: 'Find a nearby log inside or near a leaf cluster, then walk downward to the lowest connected log in that trunk.',
                    blue_edge_target: 'mine_trunk_motor_pattern',
                    red_edge_target: 'failure',
                    success_condition: 'A base log coordinate is stored as a pin.',
                    failure_condition: 'No plausible tree trunk pin is found.',
                    evidence: ['ACTION line(s) or explanation span supporting this node.'],
                },
                {
                    key: 'mine_trunk_motor_pattern',
                    type: 'action',
                    name: 'mine trunk motor pattern',
                    label: 'mine trunk motor pattern',
                    action_coordinate_mode: 'relative_to_pin',
                    pin_source: 'pin.tree_base_log',
                    action_lines: [
                        'ACTION PIN break_block item=unknown previous_block=oak_log result_block=air result_coord=[98,69,295] clicked_block=[98,69,295] clicked_face=north player_pos=[98.700000,67.940000,293.500000] yaw=7.912 pitch=13.378 sneaking=false standing_on=[98,66,293] standing_on_block=dirt hand=main_hand tick=48885 timestamp=unknown',
                        'ACTION break_block item=unknown previous_block=oak_log result_block=air result_coord=[+0,-1,+0] clicked_block=[+0,-1,+0] clicked_face=north player_pos=[+0.000000,+0.000000,+0.000000] yaw=6.999 pitch=20.763 sneaking=false standing_on=[+0,+0,+0] standing_on_block=dirt hand=main_hand tick=48901 timestamp=unknown'
                    ],
                    blue_edge_target: null,
                    red_edge_target: 'failure',
                    success_condition: 'The relative ACTION sequence replays against the runtime pin.',
                    failure_condition: 'Replay fails or the spatial pattern no longer matches.',
                    evidence: ['ACTION line(s) or explanation span supporting this node.'],
                },
                {
                    key: 'tree_logs_are_plank_material',
                    type: 'semantic',
                    name: 'tree logs are plank material',
                    label: 'logs useful for planks',
                    semantic_text: 'Logs are useful for planks, sticks, tools, and building.',
                    blue_edge_target: null,
                    red_edge_target: 'failure',
                    success_condition: 'Concept is recorded for graph context.',
                    failure_condition: 'n/a',
                    evidence: ['Player explanation text supporting this concept.'],
                },
            ],
        },
        raw_log_excerpt: 'Paste or summarize only the relevant raw learn log lines here.',
        notes_for_human_approval: [
            'Do not mutate task_memories.json in the proposal chat.',
            'Do not rewire existing graph edges in the proposal chat.',
        ],
    };
}

function buildCodexPrompt({
    proposalId,
    learnLogPath,
    learnLogText,
    proposalOutputPath,
    requestJsonPath,
    candidate = null,
}) {
    const explanation = extractLearnLogField(learnLogText, 'EXPLANATION');
    const candidateChain = extractLearnLogField(learnLogText, 'CANDIDATE_CHAIN');
    const suggestedInstruction = candidate?.candidate_chain?.instruction || candidateChain || '';
    const schema = outputSchema(proposalId, learnLogPath, suggestedInstruction);

    return `# Hippocampal Chain Proposal Request

You are Codex working inside the Mindcraft repo. Act as the v3 learning-mode chain proposer.

## Goal

Read the v1 learn log and decide whether Andy should get a new candidate chain. If the episode teaches a reusable behavioral muscle memory, write a chain proposal JSON. If an equivalent chain already exists, write a \`no_chain_needed\` proposal explaining why.

Read and obey the versioned chain-proposer contract. It is authoritative when an older example conflicts with it:

- \`${CODEX_CHAIN_PROPOSER_CONTRACT}\`

V3 scope:

- Generate a proposed chain only if needed.
- Set \`status: "ready_for_wire"\` when \`decision\` is \`"create_chain"\`.
- Set \`status: "no_chain_needed"\` when \`decision\` is \`"no_chain_needed"\`.
- Do not edit \`bots/andy/task_memories.json\`.
- Do not rewire existing graph edges.
- Do not approve or install the skill.
- Store only the proposal JSON in the hippocampal proposal folder.
- Chain nodes may be mixed: \`command\`, \`action\`, \`semantic\`, and \`pin_finder\`.

## Files To Read

- Learn log: \`${absolutePath(learnLogPath)}\`
- Command docs: \`${absolutePath('BOT_COMMANDS.md')}\`
- Existing task memories: \`${absolutePath('bots/andy/task_memories.json')}\`
- Existing graph export: \`${absolutePath('src/mindcraft/public/memory-exports/andy.graphml')}\`
- Proposal request metadata: \`${absolutePath(requestJsonPath)}\`
- Chain proposer contract: \`${CODEX_CHAIN_PROPOSER_CONTRACT}\`

## Output File

Write the proposal JSON here:

\`${absolutePath(proposalOutputPath)}\`

## Required JSON Shape

\`\`\`json
${JSON.stringify(schema, null, 2)}
\`\`\`

Use \`instruction_chain_nodes\` because that is the chain-node format already used by task memory. Each node should have at least:

- \`key\`: stable snake_case id within the chain.
- \`type\`: one of \`command\`, \`action\`, \`semantic\`, \`pin_finder\`, or an existing specific type such as \`search\`, \`craft\`, \`movement\`, or \`verifier\`.
- \`name\`: short internal name.
- \`label\`: user-visible graph label.
- \`blue_edge_target\`: next node key on success, or \`null\` for terminal success.
- \`red_edge_target\`: usually \`failure\`.
- \`success_condition\` and \`failure_condition\`.
- \`evidence\`: raw ACTION line(s) or explanation text that justify the node.

\`command\` nodes:

- Include \`command\`: one valid bot command from \`BOT_COMMANDS.md\`.
- Optional pin output: set \`stores_pin: true\` or \`pin_output: "name"\` when command feedback is expected to contain a useful coordinate.

\`action\` nodes:

- Include \`action_lines\`: complete structured \`ACTION ...\` lines. Evidence alone is not executable.
- For relative spatial patterns, set \`action_coordinate_mode: "relative_to_pin"\`.
- Set \`pin_source\` to \`"last_pin"\`, \`"pin.<node_key>"\`, or \`"pin.<pin_output>"\`.
- The first line must use \`ACTION PIN\` with absolute coordinates. Later coordinate fields must use signed offsets such as \`[+0,+1,+0]\`.

\`pin_finder\` nodes:

- Include \`pin_finder\` with a registered \`kind\`.
- Implemented kinds: \`"tree.lowest_log_in_leaf_cluster"\` and \`"block.nearest"\`.
- Include \`pin_output\` so later action nodes can reference it.
- Include \`natural_language_algorithm\`: concise natural-language description of the specific pin-finding algorithm.

\`semantic\` nodes:

- Include \`semantic_text\`: a symbolic phrase or short fact.
- Semantic nodes can be present as graph context, but they should not be the only executable substance in a chain.

For example, a tree-mining episode might propose nodes like:

\`\`\`json
[
  {
    "key": "find_tree_base",
    "type": "pin_finder",
    "name": "find tree base",
    "label": "find tree base",
    "pin_finder": {"kind": "tree.lowest_log_in_leaf_cluster", "search_range": 32, "log_blocks": ["oak_log"], "leaf_blocks": ["oak_leaves"]},
    "pin_output": "tree_base_log",
    "natural_language_algorithm": "Find a nearby oak log in or near oak leaves, then descend to the lowest connected oak_log in that trunk.",
    "blue_edge_target": "mine_vertical_logs",
    "red_edge_target": "failure"
  },
  {
    "key": "mine_vertical_logs",
    "type": "action",
    "name": "mine vertical logs",
    "label": "mine vertical logs",
    "action_coordinate_mode": "relative_to_pin",
    "pin_source": "pin.tree_base_log",
    "action_lines": [
      "ACTION PIN break_block item=unknown previous_block=oak_log result_block=air result_coord=[98,69,295] clicked_block=[98,69,295] clicked_face=north player_pos=[98.700000,67.940000,293.500000] yaw=7.912 pitch=13.378 sneaking=false standing_on=[98,66,293] standing_on_block=dirt hand=main_hand tick=48885 timestamp=unknown",
      "ACTION break_block item=unknown previous_block=oak_log result_block=air result_coord=[+0,-1,+0] clicked_block=[+0,-1,+0] clicked_face=north player_pos=[+0.000000,+0.000000,+0.000000] yaw=6.999 pitch=20.763 sneaking=false standing_on=[+0,+0,+0] standing_on_block=dirt hand=main_hand tick=48901 timestamp=unknown"
    ],
    "blue_edge_target": null,
    "red_edge_target": "failure"
  }
]
\`\`\`

## Decision Rules

- Use \`decision: "no_chain_needed"\` if the existing memory graph already has an equivalent reusable chain.
- Use \`decision: "create_chain"\` only for reusable behavior that can be expressed with existing commands, registered pin-finders, semantic strings, or replayable ACTION nodes.
- Use \`status: "ready_for_wire"\` only when the proposal is complete enough for the Sleep v2 approval gate to wire into GraphML.
- Use \`status: "no_chain_needed"\` for declined or duplicate proposals.
- Prefer simple command chains when they preserve the learned behavior. Use action nodes when the important behavior is a spatial motor pattern that commands flatten away.
- Do not invent arbitrary executable JavaScript. For pin finding, choose a registered \`pin_finder.kind\`; otherwise describe the missing pin finder in \`notes_for_human_approval\`.
- Keep quantities conservative and explain quantity assumptions.
- If the action messages are ambiguous or actor identity is uncertain, say so in \`decision_reason\` and either decline or mark the proposal as requiring human review.

## Raw V1 Learn Log

\`\`\`txt
${learnLogText.trim()}
\`\`\`

## Existing V1 Candidate Hint

\`\`\`json
${JSON.stringify(candidate || null, null, 2)}
\`\`\`
`;
}

function buildNewChatMessage(promptPath, proposalOutputPath) {
    return `Please act as the Mindcraft v3 learning-mode chain proposer.

Read this prompt file:
\`${absolutePath(promptPath)}\`

Also read and obey the durable chain-proposer contract:
\`${CODEX_CHAIN_PROPOSER_CONTRACT}\`

Then write the requested proposal JSON to:
\`${absolutePath(proposalOutputPath)}\`

Do not edit \`bots/andy/task_memories.json\`, do not rewire the graph, and do not install the chain. Only create the hippocampal proposal file described in the prompt.`;
}

export function ensureHippocampalProposalReadme(agent, baseDir = './bots') {
    const dir = hippocampalProposalDir(agent, baseDir);
    mkdirSync(dir, { recursive: true });
    const readmePath = path.join(dir, 'README.md');
    if (existsSync(readmePath)) {
        return readmePath;
    }

    writeFileSync(readmePath, `# Andy Hippocampal Proposals

This directory stores v3 learning-mode proposal artifacts.

- \`codex_prompt_<timestamp>.md\`: prompt for a dedicated Codex chat.
- \`proposal_request_<timestamp>.json\`: machine-readable request metadata.
- \`proposal_<timestamp>.json\`: expected Codex output.
- \`latest_codex_prompt.md\`: pointer copy of the newest Codex prompt.
- \`latest_new_chat_message.md\`: short message to paste into a new Codex chat.
- \`CODEX_CHAIN_PROPOSER_V1.md\`: durable ACTION, pin, and origin contract every proposer chat must read.

Proposal JSON status values used by Sleep v2:

- \`ready_for_wire\`: show in the GraphML visualizer Sleep preflight queue.
- \`wired\`: approved, installed into task memory, and present in Andy's regenerated GraphML.
- \`rejected\`: rejected from the Sleep preflight queue.
- \`no_chain_needed\`: Codex decided the learn log does not need a new chain.

Learning v3 only proposes chains. Sleep v2 may approve/reject proposals.
Approval installs approved proposals into \`bots/andy/task_memories.json\`,
regenerates Andy's GraphML export, and then marks the proposal \`wired\`.

V3 proposal chains may contain mixed \`instruction_chain_nodes\`:

- \`command\`: runs a normal bot command from \`BOT_COMMANDS.md\`.
- \`action\`: replays stored \`ACTION\` lines, optionally relative to a pin.
- \`pin_finder\`: runs a registered pin-finding algorithm such as
  \`tree.lowest_log_in_leaf_cluster\` or \`block.nearest\` and stores a coordinate pin.
- \`semantic\`: stores a symbolic phrase or short fact for graph context.

Action-node evidence is not executable. Action nodes need complete \`action_lines\`;
relocatable sequences start with an absolute \`ACTION PIN\` line and use signed
relative coordinate offsets on every later line.
`, 'utf8');
    return readmePath;
}

export function writeHippocampalProposalRequest({
    agent,
    baseDir = './bots',
    learnLogPath,
    candidate = null,
    timestamp = nowIso(),
} = {}) {
    if (!learnLogPath || !existsSync(learnLogPath)) {
        return null;
    }

    const dir = hippocampalProposalDir(agent, baseDir);
    mkdirSync(dir, { recursive: true });
    ensureHippocampalProposalReadme(agent, baseDir);

    const stamp = fileTimestamp(timestamp);
    const proposalId = `hippocampal-${stamp}`;
    const learnLogText = readFileSync(learnLogPath, 'utf8');
    const proposalOutputPath = path.join(dir, `proposal_${stamp}.json`);
    const promptPath = path.join(dir, `codex_prompt_${stamp}.md`);
    const requestJsonPath = path.join(dir, `proposal_request_${stamp}.json`);
    const latestPromptPath = path.join(dir, 'latest_codex_prompt.md');
    const latestNewChatPath = path.join(dir, 'latest_new_chat_message.md');

    const request = {
        schema_version: 'hippocampal_proposal_request_v3',
        proposal_id: proposalId,
        created_at: timestamp,
        source_learn_log: absolutePath(learnLogPath),
        source_learn_log_relative: relativeToCwd(learnLogPath),
        output_proposal_path: absolutePath(proposalOutputPath),
        output_proposal_relative: relativeToCwd(proposalOutputPath),
        codex_prompt_path: absolutePath(promptPath),
        codex_prompt_relative: relativeToCwd(promptPath),
        command_docs_path: absolutePath('BOT_COMMANDS.md'),
        existing_task_memory_path: absolutePath('bots/andy/task_memories.json'),
        existing_graph_path: absolutePath('src/mindcraft/public/memory-exports/andy.graphml'),
        chain_proposer_contract_path: CODEX_CHAIN_PROPOSER_CONTRACT,
        chain_proposer_contract_version: 1,
        v3_scope: {
            generate_new_chain_if_needed: true,
            install_chain: false,
            mutate_task_memory: false,
            rewire_existing_graph: false,
        },
        candidate_hint: candidate,
    };

    const prompt = buildCodexPrompt({
        proposalId,
        learnLogPath,
        learnLogText,
        proposalOutputPath,
        requestJsonPath,
        candidate,
    });
    const newChatMessage = buildNewChatMessage(promptPath, proposalOutputPath);

    writeFileSync(requestJsonPath, JSON.stringify(request, null, 2), 'utf8');
    writeFileSync(promptPath, prompt, 'utf8');
    writeFileSync(latestPromptPath, prompt, 'utf8');
    writeFileSync(latestNewChatPath, `${newChatMessage}\n`, 'utf8');

    return {
        proposalId,
        proposalDir: dir,
        requestJsonPath,
        promptPath,
        latestPromptPath,
        latestNewChatPath,
        proposalOutputPath,
    };
}

export function writeLatestHippocampalProposalRequest(agent, baseDir = './bots') {
    const learnLogPath = latestLearnLogPath(agent, baseDir);
    if (!learnLogPath) {
        return null;
    }
    return writeHippocampalProposalRequest({
        agent,
        baseDir,
        learnLogPath,
    });
}
