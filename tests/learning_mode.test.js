import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'fs';
import path from 'path';
import { tmpdir } from 'os';

import { executeCommand } from '../src/agent/commands/index.js';
import { LearningMode, parseLearnCommandArguments } from '../src/agent/learning_mode.js';

function makeTempDir(t) {
    const dir = mkdtempSync(path.join(tmpdir(), 'mindcraft-learn-'));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    return dir;
}

function makeLearningAgent(tempDir) {
    const agentDir = path.join(tempDir, 'andy');
    const stmDir = path.join(agentDir, 'short-term-memory');
    const sessionFile = path.join(stmDir, 'session_test.txt');
    mkdirSync(stmDir, { recursive: true });
    writeFileSync(sessionFile, '', 'utf8');

    const storedCandidates = [];
    const agent = {
        name: 'andy',
        last_sender: null,
        bot: {
            entity: { position: { x: 0, y: 64, z: 0 } },
            players: {
                Piderise: {
                    entity: { position: { x: 10.5, y: 64, z: 11.5 } },
                },
            },
        },
        history: {
            getShortTermMemoryFilePath() {
                return sessionFile;
            },
        },
        task_memory: {
            agentDir,
            storeLearnedCandidate(candidate) {
                storedCandidates.push(candidate);
                return candidate;
            },
            recordCommandExecution() {},
            isSuccessfulFeedback() {
                return true;
            },
        },
    };
    agent.learning_mode = new LearningMode(agent, { baseDir: tempDir });
    return { agent, sessionFile, stmDir, storedCandidates };
}

test('parseLearnCommandArguments accepts chat-style and function-style syntax', () => {
    assert.deepEqual(parseLearnCommandArguments('!learn start'), ['start']);
    assert.deepEqual(
        parseLearnCommandArguments('!learn stop "This is mining a tree. It gives logs."'),
        ['stop', 'This is mining a tree. It gives logs.'],
    );
    assert.deepEqual(
        parseLearnCommandArguments('!learn("stop","This is mining a tree.")'),
        ['stop', 'This is mining a tree.'],
    );
});

test('learning mode writes a learn_log episode and pending tree-mining candidate', async (t) => {
    const tempDir = makeTempDir(t);
    const { agent, sessionFile, stmDir, storedCandidates } = makeLearningAgent(tempDir);

    assert.match(agent.learning_mode.start('Piderise', '!learn start'), /Learning started/);

    const actionLines = [
        'ACTION break_block item=stone_axe previous_block=oak_log result_block=air result_coord=[10,64,10] clicked_block=[10,64,10] clicked_face=up player_pos=[10.5,64,11.5] yaw=0 pitch=0 sneaking=false standing_on=[10,63,11] standing_on_block=grass_block hand=main_hand tick=1 timestamp=unknown',
        'ACTION break_block item=stone_axe previous_block=oak_log result_block=air result_coord=[10,65,10] clicked_block=[10,65,10] clicked_face=up player_pos=[10.5,64,11.5] yaw=0 pitch=0 sneaking=false standing_on=[10,63,11] standing_on_block=grass_block hand=main_hand tick=2 timestamp=unknown',
        'ACTION break_block item=stone_axe previous_block=oak_log result_block=air result_coord=[10,66,10] clicked_block=[10,66,10] clicked_face=up player_pos=[10.5,64,11.5] yaw=0 pitch=0 sneaking=false standing_on=[10,63,11] standing_on_block=grass_block hand=main_hand tick=3 timestamp=unknown',
    ];
    for (const line of actionLines) {
        assert.equal(agent.learning_mode.observePlayerActionLine(line, { source: 'test' }), true);
    }

    const response = await agent.learning_mode.stop(
        'This is mining a tree. It gives logs. Logs are useful for planks, sticks, tools, and building.',
        'Piderise',
        '!learn stop "This is mining a tree. It gives logs. Logs are useful for planks, sticks, tools, and building."',
    );

    assert.match(response, /Saved learned episode learn_log_/);
    assert.match(response, /Candidate chain: mine tree -> collect logs/);
    assert.match(response, /Codex prompt: hippocampal-proposals\/latest_new_chat_message\.md/);

    const learnLogs = readdirSync(stmDir).filter(file => file.startsWith('learn_log_'));
    assert.equal(learnLogs.length, 1);

    const learnLog = readFileSync(path.join(stmDir, learnLogs[0]), 'utf8');
    assert.match(learnLog.split('\n')[0], /^USER_START_MESSAGE Piderise: !learn start$/);
    assert.match(learnLog, /EXPLANATION This is mining a tree/);
    assert.match(learnLog, /CANDIDATE_CHAIN mine tree -> collect logs/);
    assert.equal(learnLog.trim().endsWith(actionLines.at(-1)), true);

    assert.equal(storedCandidates.length, 1);
    assert.equal(storedCandidates[0].status, 'pending_approval');
    assert.equal(storedCandidates[0].candidate_chain.label, 'mine tree -> collect logs');
    assert.equal(storedCandidates[0].hippocampal_proposal_request.schema_version, 'hippocampal_proposal_request_v3');
    assert.match(storedCandidates[0].hippocampal_proposal_request.expected_proposal_file, /^hippocampal-proposals\/proposal_/);
    assert.deepEqual(storedCandidates[0].candidate_chain.replay_steps, [
        '!searchForBlock("oak_log", 64)',
        '!collectBlocks("oak_log", 3)',
    ]);

    const proposalDir = path.join(tempDir, 'andy', 'hippocampal-proposals');
    const proposalFiles = readdirSync(proposalDir);
    const promptFiles = proposalFiles.filter(file => /^codex_prompt_.*\.md$/.test(file));
    const requestFiles = proposalFiles.filter(file => /^proposal_request_.*\.json$/.test(file));
    assert.equal(promptFiles.length, 1);
    assert.equal(requestFiles.length, 1);
    assert.ok(proposalFiles.includes('README.md'));
    assert.ok(proposalFiles.includes('latest_codex_prompt.md'));
    assert.ok(proposalFiles.includes('latest_new_chat_message.md'));

    const prompt = readFileSync(path.join(proposalDir, 'latest_codex_prompt.md'), 'utf8');
    assert.match(prompt, /# Hippocampal Chain Proposal Request/);
    assert.match(prompt, /instruction_chain_nodes/);
    assert.match(prompt, /"status": "ready_for_wire \| no_chain_needed"/);
    assert.match(prompt, /Set `status: "ready_for_wire"`/);
    assert.match(prompt, /decision: "no_chain_needed"/);
    assert.match(prompt, /ACTION break_block item=stone_axe/);
    assert.match(prompt, /CODEX_CHAIN_PROPOSER_V1\.md/);
    assert.match(prompt, /ACTION PIN break_block/);
    assert.match(prompt, /block\.nearest/);
    assert.match(prompt, /proposal_.*\.json/);

    const request = JSON.parse(readFileSync(path.join(proposalDir, requestFiles[0]), 'utf8'));
    assert.equal(request.schema_version, 'hippocampal_proposal_request_v3');
    assert.equal(request.v3_scope.mutate_task_memory, false);
    assert.equal(request.v3_scope.rewire_existing_graph, false);
    assert.equal(request.chain_proposer_contract_version, 1);
    assert.match(request.chain_proposer_contract_path, /CODEX_CHAIN_PROPOSER_V1\.md$/);
    assert.equal(request.candidate_hint.candidate_chain.label, 'mine tree -> collect logs');
});

test('learning mode regenerates a Codex proposal prompt from the latest learn log', async (t) => {
    const tempDir = makeTempDir(t);
    const { agent, stmDir } = makeLearningAgent(tempDir);

    writeFileSync(path.join(stmDir, 'learn_log_manual.txt'), [
        'USER_START_MESSAGE Piderise: !learn start',
        'USER_STOP_MESSAGE Piderise: !learn stop "This is collecting dirt."',
        'LEARN_EVENT learn-manual',
        'STARTED_AT 2026-06-03T20:00:00.000Z',
        'STOPPED_AT 2026-06-03T20:00:05.000Z',
        'SOURCE_PLAYER Piderise',
        'EXPLANATION This is collecting dirt. Dirt is useful for filling holes.',
        'CANDIDATE_ID candidate-manual',
        'CANDIDATE_CHAIN collect dirt',
        'OBSERVED_ACTION_COUNT 1',
        'ACTION_MESSAGES',
        'ACTION break_block item=iron_shovel previous_block=dirt result_block=air result_coord=[4,64,4] clicked_block=[4,64,4] clicked_face=up player_pos=[4.5,64,5.5] yaw=0 pitch=0 sneaking=false standing_on=[4,63,5] standing_on_block=grass_block hand=main_hand tick=9 timestamp=unknown',
        '',
    ].join('\n'), 'utf8');

    const response = await agent.learning_mode.handleCommand('prompt');

    assert.match(response, /Wrote Codex hippocampal proposal prompt/);
    assert.match(response, /latest_codex_prompt\.md/);
    assert.match(response, /latest_new_chat_message\.md/);
    assert.match(response, /proposal_.*\.json/);

    const proposalDir = path.join(tempDir, 'andy', 'hippocampal-proposals');
    const latestPrompt = readFileSync(path.join(proposalDir, 'latest_codex_prompt.md'), 'utf8');
    const latestMessage = readFileSync(path.join(proposalDir, 'latest_new_chat_message.md'), 'utf8');

    assert.match(latestPrompt, /This is collecting dirt/);
    assert.match(latestPrompt, /ACTION break_block item=iron_shovel/);
    assert.match(latestPrompt, /BOT_COMMANDS\.md/);
    assert.match(latestMessage, /Please act as the Mindcraft v3 learning-mode chain proposer/);
    assert.match(latestMessage, /CODEX_CHAIN_PROPOSER_V1\.md/);
    assert.match(latestMessage, /Only create the hippocampal proposal file/);
});

test('learning mode rejects stale latest-log lines and actions near Andy', (t) => {
    const tempDir = makeTempDir(t);
    const { agent } = makeLearningAgent(tempDir);

    agent.learning_mode.start('Piderise', '!learn start');
    const oldTimestamp = new Date(Date.now() - 60000).toISOString();
    const stalePlayerLine = `ACTION break_block item=stone_axe previous_block=oak_log result_block=air result_coord=[10,64,10] clicked_block=[10,64,10] clicked_face=up player_pos=[10.5,64,11.5] yaw=0 pitch=0 sneaking=false standing_on=[10,63,11] standing_on_block=grass_block hand=main_hand tick=1 timestamp=${oldTimestamp}`;
    const andyPositionLine = 'ACTION place_block item=dirt previous_block=air result_block=dirt result_coord=[0,64,0] clicked_block=[0,63,0] clicked_face=up player_pos=[0,64,0] yaw=0 pitch=0 sneaking=false standing_on=[0,63,0] standing_on_block=grass_block hand=main_hand tick=2 timestamp=unknown';

    assert.equal(agent.learning_mode.observePlayerActionLine(stalePlayerLine, { source: 'minecraft_latest_log' }), false);
    assert.equal(agent.learning_mode.observePlayerActionLine(andyPositionLine, { source: 'minecraft_latest_log' }), false);
    assert.deepEqual(agent.learning_mode.readObservedActionLines(), []);
});

test('executeCommand routes chat-style !learn commands to learning mode', async () => {
    const calls = [];
    const agent = {
        current_command_sender: 'Piderise',
        current_command_message: '!learn stop "This is mining a tree."',
        last_sender: null,
        learning_mode: {
            async handleCommand(action, explanation, context) {
                calls.push({ action, explanation, context });
                return 'ok';
            },
        },
        task_memory: {
            recordCommandExecution() {},
            isSuccessfulFeedback() {
                return true;
            },
        },
    };

    const result = await executeCommand(agent, '!learn stop "This is mining a tree."');

    assert.equal(result, 'ok');
    assert.equal(calls.length, 1);
    assert.equal(calls[0].action, 'stop');
    assert.equal(calls[0].explanation, 'This is mining a tree.');
    assert.equal(calls[0].context.source_player, 'Piderise');
    assert.equal(calls[0].context.raw_message, '!learn stop "This is mining a tree."');
});
