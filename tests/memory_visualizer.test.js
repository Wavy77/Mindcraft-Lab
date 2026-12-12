import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
import path from 'path';
import { tmpdir } from 'os';

import { applyMemoryGraphEdit, buildStaticMemoryGraph, commandToMemoryUnit, serializeAgentGraphToGraphML } from '../src/mindcraft/memory_visualizer.js';

function makeTempDir(t) {
    const dir = mkdtempSync(path.join(tmpdir(), 'mindcraft-memory-graph-'));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    return dir;
}

function writeBotFiles(agentDir, {
    memory = {},
    taskMemories = { version: 1, entries: [] },
    nativeChains = null,
}) {
    writeFileSync(path.join(agentDir, 'memory.json'), JSON.stringify(memory, null, 2), 'utf8');
    writeFileSync(path.join(agentDir, 'task_memories.json'), JSON.stringify(taskMemories, null, 2), 'utf8');
    if (nativeChains) {
        writeFileSync(path.join(agentDir, 'native_chains.json'), JSON.stringify(nativeChains, null, 2), 'utf8');
    }
}

test('native portal display quotes the symbolic runtime branches instead of the legacy template chain', (t) => {
    const botsDir = makeTempDir(t);
    const agentDir = path.join(botsDir, 'andy');
    const functionalDir = path.join(agentDir, 'functional logs');
    mkdirSync(functionalDir, { recursive: true });
    writeFileSync(path.join(functionalDir, 'portal_rot0.txt'),
        readFileSync('bots/andy/functional logs/portal_rot0.txt', 'utf8'));
    writeBotFiles(agentDir, {
        nativeChains: { entries: [{
            id: 'native-build-nether-portal-action-line-v1',
            instruction: 'build nether portal from lava pool',
            instruction_chain_nodes: [{ key: 'execute', command: '!replayMotorProgram {{portal_symbolic_plan_path}}' }],
        }] },
        taskMemories: { entries: [{
            id: 'goal-portal-template-replay-v1',
            instruction: 'replay portal template action chain',
            instruction_chain_nodes: [{ key: 'obsolete', label: 'legacy template step' }],
        }] },
    });
    const agent = buildStaticMemoryGraph({ botsDir }).agents[0];
    const chain = agent.chains.find(({ id }) => id === 'goal-portal-template-replay-v1');
    const step = (key) => agent.nodes.find(({ id }) =>
        id === `agent:andy:chain-node:goal-portal-template-replay-v1:${key}`);
    const left = step('check_bottom_left_obsidian');
    const right = step('check_bottom_right_obsidian');
    assert.ok(left && right);
    assert.equal(left.blueEdgeTarget, right.id);
    assert.equal(left.redEdgeTarget, step('clear_bottom_left').id);
    assert.equal(right.blueEdgeTarget, step('recover_bottom_casting_water').id);
    assert.equal(right.redEdgeTarget, step('clear_bottom_right').id);
    assert.equal(step('clear_bottom_left').blueEdgeTarget, step('acquire_lava_bottom_left').id);
    assert.equal(step('cast_bottom_left').blueEdgeTarget, right.id);
    assert.ok(step('cast_bottom_left_failure_case_1'));
    assert.equal(step('recover_top_casting_water').portalReplaySource, 'native_symbolic_plan_projection');
    assert.doesNotMatch(step('recover_top_casting_water').actionLines[0], /clicked_face=/);
    assert.doesNotMatch(step('recover_top_casting_water').actionLines[0], /player_pos=|yaw=|pitch=/);
    assert.equal(step('place_temporary_dirt').executable, false);
    assert.equal(chain.steps.some(({ label }) => label === 'legacy template step'), false);
    const ids = new Set(agent.nodes.map(({ id }) => id));
    assert.ok(agent.edges.every(({ source, target }) => ids.has(source) && ids.has(target)));
    assert.ok(agent.edges.some(({ type, target }) => type === 'instruction-reference'
        && target === 'agent:andy:instruction:goal-portal-template-replay-v1'));
});

test('buildStaticMemoryGraph renders native chain overlays as executable command nodes', (t) => {
    const botsDir = makeTempDir(t);
    const agentDir = path.join(botsDir, 'andy');
    mkdirSync(agentDir, { recursive: true });
    writeBotFiles(agentDir, {
        nativeChains: {
            entries: [{
                id: 'native-craft-wooden-sword-v1',
                instruction: 'craft a wooden sword',
                replay_steps: [
                    '!collectBlocks("any_log", 3)',
                    '!craftRecipe("{{selected_plank_type}}", 2)',
                    '!craftRecipe("wooden_sword", 1)',
                ],
            }],
        },
    });

    const graph = buildStaticMemoryGraph({ botsDir });
    const agent = graph.agents[0];
    const chain = agent.chains.find(({ id }) => id === 'native-craft-wooden-sword-v1');
    assert.ok(chain);
    assert.equal(chain.stepCount, 3);
    assert.deepEqual(chain.steps.map(({ rawCommand }) => rawCommand), [
        '!collectBlocks("any_log", 3)',
        '!craftRecipe("{{selected_plank_type}}", 2)',
        '!craftRecipe("wooden_sword", 1)',
    ]);
    for (const step of chain.steps) {
        const node = agent.nodes.find(({ id }) => id === step.nodeId);
        assert.equal(node.executable, true);
        assert.deepEqual(node.executableCommands, [step.rawCommand]);
    }
});

test('startup-pack concepts and strict action failure edges appear in the visualizer', (t) => {
    const botsDir = makeTempDir(t);
    const agentDir = path.join(botsDir, 'andy');
    mkdirSync(agentDir, { recursive: true });
    const nativeChains = JSON.parse(readFileSync(
        path.resolve('bots/andy/native_chains.json'),
        'utf8',
    ));
    writeBotFiles(agentDir, { nativeChains });

    const graph = buildStaticMemoryGraph({ botsDir });
    const agent = graph.agents[0];
    const chain = agent.chains.find(({ id }) => id === 'native-startup-pack-v1');
    assert.ok(chain);
    assert.equal(chain.stepCount, 19);

    const concept = agent.nodes.find(({ id }) => id
        === 'agent:andy:chain-node:native-startup-pack-v1:dig_down_until_stoneish');
    const place = agent.nodes.find(({ id }) => id
        === 'agent:andy:chain-node:native-startup-pack-v1:place_crafting_table');
    const failureId = 'agent:andy:chain-node:native-startup-pack-v1:failure';
    assert.equal(concept.type, 'action');
    assert.deepEqual(concept.executableCommands, ['!digDownUntilStoneish()']);
    assert.equal(concept.blueEdgeTarget,
        'agent:andy:chain-node:native-startup-pack-v1:craft_initial_planks');
    assert.equal(concept.redEdgeTarget, failureId);
    assert.equal(place.category, 'PERFORM');
    assert.match(place.label, /right-click/i);
    assert.ok(agent.edges.some(({ source, target, type }) => (
        source === place.id && target === failureId && type === 'failure'
    )));
});

test('commandToMemoryUnit produces readable labels for saved commands', () => {
    const craft = commandToMemoryUnit('!craftRecipe("crafting_table", 1)');
    assert.equal(craft.category, 'craft');
    assert.equal(craft.label, 'craft crafting table x1');
    assert.equal(craft.detail, 'Craft 1 crafting table.');

    const handoff = commandToMemoryUnit('!givePlayer("<current_sender>", "wooden_sword", 1)');
    assert.equal(handoff.category, 'handoff');
    assert.equal(handoff.label, 'give wooden sword x1');
    assert.equal(handoff.detail, 'Deliver 1 wooden sword to current requester.');

    const portalReplay = commandToMemoryUnit('!replayLog("tempreplay.txt")');
    assert.equal(portalReplay.label, 'replay portal log');

    const smelt = commandToMemoryUnit('!smeltItem("raw_iron", 3)');
    assert.equal(smelt.category, 'craft');
    assert.equal(smelt.label, 'smelt raw iron x3');

    const fillBucket = commandToMemoryUnit('!useOn("bucket", "water")');
    assert.equal(fillBucket.category, 'interact');
    assert.equal(fillBucket.label, 'use bucket on water');
});

test('buildStaticMemoryGraph turns replay memories into executable chains without semantic clutter', (t) => {
    const botsDir = makeTempDir(t);
    const agentDir = path.join(botsDir, 'andy');
    mkdirSync(agentDir, { recursive: true });

    writeBotFiles(agentDir, {
        memory: {
            memory: 'Need wooden_sword: collect oak_log, craft crafting_table, then hand off the sword.',
            turns: [{ role: 'user', content: 'get me a wooden sword' }],
            last_sender: 'Piderise',
        },
        taskMemories: {
            version: 1,
            entries: [
                {
                    id: 'seed-wooden-sword-v1',
                    instruction: 'craft a wooden sword and give it to me',
                    source_player: '<current_sender>',
                    replay_steps: [
                        '!searchForBlock("oak_log", 511)',
                        '!collectBlocks("oak_log", 3)',
                        '!craftRecipe("oak_planks", 2)',
                        '!craftRecipe("crafting_table", 1)',
                        '!craftRecipe("stick", 1)',
                        '!craftRecipe("wooden_sword", 1)',
                        '!givePlayer("<current_sender>", "wooden_sword", 1)',
                    ],
                    observed_steps: [
                        {
                            command: '!craftRecipe("wooden_sword", 1)',
                            feedback: 'Successfully crafted wooden_sword.',
                            ok: true,
                        },
                    ],
                    created_at: '2026-04-02T22:51:29.479Z',
                    updated_at: '2026-04-02T22:59:29.479Z',
                    replay_count: 2,
                    last_score: 0.8214470876984264,
                },
            ],
        },
    });

    const snapshot = buildStaticMemoryGraph({ botsDir });
    assert.equal(snapshot.totals.agents, 1);
    assert.equal(snapshot.totals.chains, 1);
    assert.equal(snapshot.totals.memoryUnits, 7);

    const agent = snapshot.agents[0];
    assert.equal(agent.name, 'andy');
    assert.equal(agent.chainCount, 1);
    assert.equal(agent.memoryUnitCount, 7);
    assert.equal(agent.lastSender, 'Piderise');
    assert.equal(agent.semanticConceptCount, 0);
    assert.deepEqual(agent.visualLinks, []);
    assert.equal(agent.nodes.some((node) => node.type === 'semantic-concept'), false);

    const [chain] = agent.chains;
    assert.equal(chain.instruction, 'craft a wooden sword and give it to me');
    assert.equal(chain.stepCount, 7);
    assert.deepEqual(chain.steps.map((step) => step.label), [
        'search oak log',
        'collect oak log x3',
        'craft oak planks x2',
        'craft crafting table x1',
        'craft stick x1',
        'craft wooden sword x1',
        'give wooden sword x1',
    ]);

    const instructionNode = agent.nodes.find((node) => node.id === chain.instructionNodeId);
    const woodenSwordNode = agent.nodes.find((node) => node.rawCommand === '!craftRecipe("wooden_sword", 1)');
    const failureNode = agent.nodes.find((node) => node.type === 'failure');
    assert.ok(instructionNode);
    assert.ok(woodenSwordNode);
    assert.ok(failureNode);
    assert.equal(instructionNode.canonicalInstructionStarter, true);
    assert.equal(instructionNode.originalInstructionNode, true);
    assert.ok(agent.edges.some((edge) => edge.type === 'success' && edge.source === instructionNode.id && edge.target === chain.steps[0].nodeId));
    assert.ok(agent.edges.some((edge) => edge.type === 'failure' && edge.target === failureNode.id));
});

test('buildStaticMemoryGraph preserves v3 mixed node payloads', (t) => {
    const tempDir = makeTempDir(t);
    const botsDir = path.join(tempDir, 'bots');
    const agentDir = path.join(botsDir, 'andy');
    mkdirSync(agentDir, { recursive: true });
    writeBotFiles(agentDir, {
        taskMemories: {
            version: 3,
            entries: [{
                id: 'learned-tree-v3',
                instruction: 'mine learned tree',
                origin: 'codex',
                instruction_embedding: null,
                source_player: 'hippocampal_proposal',
                observed_steps: [],
                replay_steps: [],
                instruction_chain_nodes: [
                    {
                        key: 'find_tree_base',
                        type: 'pin_finder',
                        label: 'find tree base',
                        pin_finder: { kind: 'tree.lowest_log_in_leaf_cluster', search_range: 32 },
                        pin_output: 'tree_base_log',
                        natural_language_algorithm: 'Find a nearby log near leaves, then descend to the lowest connected log.',
                        blue_edge_target: 'mine_base_log',
                        red_edge_target: 'failure',
                    },
                    {
                        key: 'mine_base_log',
                        type: 'action',
                        label: 'mine base log',
                        action_coordinate_mode: 'relative_to_pin',
                        pin_source: 'pin.tree_base_log',
                        action_lines: [
                            'ACTION break_block item=unknown previous_block=oak_log result_block=air result_coord=[0,0,0] clicked_block=[0,0,0] clicked_face=up player_pos=[0.500000,0.000000,1.500000] yaw=0 pitch=0 sneaking=false standing_on=[0,-1,1] standing_on_block=grass_block hand=main_hand tick=unknown timestamp=unknown',
                        ],
                        blue_edge_target: 'log_concept',
                        red_edge_target: 'failure',
                    },
                    {
                        key: 'log_concept',
                        type: 'semantic',
                        label: 'logs useful for planks',
                        semantic_text: 'Logs are useful for planks.',
                        blue_edge_target: null,
                        red_edge_target: 'failure',
                    },
                ],
                created_at: '2026-06-04T10:00:00.000Z',
                updated_at: '2026-06-04T10:00:00.000Z',
                replay_count: 0,
                last_score: null,
            }],
        },
    });

    const snapshot = buildStaticMemoryGraph({ botsDir });
    const agent = snapshot.agents.find(candidate => candidate.name === 'andy');
    const actionNode = agent.nodes.find(node => node.type === 'action');
    const pinNode = agent.nodes.find(node => node.type === 'pin_finder');
    const semanticNode = agent.nodes.find(node => node.type === 'semantic');

    assert.equal(pinNode.pinOutput, 'tree_base_log');
    assert.equal(pinNode.origin, 'codex');
    assert.equal(actionNode.origin, 'codex');
    assert.equal(pinNode.pinFinder.kind, 'tree.lowest_log_in_leaf_cluster');
    assert.equal(pinNode.naturalLanguageAlgorithm, 'Find a nearby log near leaves, then descend to the lowest connected log.');
    assert.equal(actionNode.pinSource, 'pin.tree_base_log');
    assert.equal(actionNode.actionCoordinateMode, 'relative_to_pin');
    assert.equal(actionNode.actionLines.length, 1);
    assert.equal(semanticNode.semanticText, 'Logs are useful for planks.');

    const graphml = serializeAgentGraphToGraphML(agent);
    assert.match(graphml, /<data key="node_pin_output">tree_base_log<\/data>/);
    assert.match(graphml, /<data key="node_natural_language_algorithm">Find a nearby log near leaves, then descend to the lowest connected log\.<\/data>/);
    assert.match(graphml, /<data key="node_origin">codex<\/data>/);
    assert.match(graphml, /<data key="node_action_coordinate_mode">relative_to_pin<\/data>/);
    assert.match(graphml, /<data key="node_semantic_text">Logs are useful for planks\.<\/data>/);
});

test('buildStaticMemoryGraph links short-term memory usage into crafting-table failures', (t) => {
    const botsDir = makeTempDir(t);
    const agentDir = path.join(botsDir, 'andy');
    mkdirSync(path.join(agentDir, 'short-term-memory'), { recursive: true });

    writeBotFiles(agentDir, {
        memory: { memory: '', turns: [] },
        taskMemories: {
            version: 3,
            entries: [
                {
                    id: 'task-crafting-table-v1',
                    instruction: 'craft crafting table',
                    replay_steps: [
                        '!craftRecipe("crafting_table", 1)',
                    ],
                },
                {
                    id: 'task-water-bucket-v1',
                    instruction: 'craft a water bucket',
                    replay_steps: [
                        '!craftRecipe("bucket", 1)',
                        '!useOn("bucket", "water")',
                    ],
                },
            ],
        },
    });

    const snapshot = buildStaticMemoryGraph({ botsDir });
    const agent = snapshot.agents[0];
    const stmInstruction = agent.nodes.find((node) =>
        node.id === 'agent:andy:instruction:stm-retrieve-crafting-table-location-v1'
    );
    const usageNode = agent.nodes.find((node) =>
        node.rawCommand === 'short_term_memory_usage.find_placed_block_location("crafting_table")'
    );
    const goNode = agent.nodes.find((node) =>
        node.rawCommand === '!goToCoordinates($stm.crafting_table_coord.x, $stm.crafting_table_coord.y, $stm.crafting_table_coord.z, 1)'
    );
    const craftingFailure = agent.nodes.find((node) =>
        node.id === 'agent:andy:chain-node:crafting-node-failure-v1'
    );
    const craftTableInstruction = agent.nodes.find((node) =>
        node.id === 'agent:andy:instruction:task-crafting-table-v1'
    );
    const bucketCraft = agent.nodes.find((node) => node.rawCommand === '!craftRecipe("bucket", 1)');

    assert.ok(stmInstruction);
    assert.ok(usageNode);
    assert.ok(goNode);
    assert.ok(craftingFailure);
    assert.ok(craftTableInstruction);
    assert.ok(bucketCraft);
    assert.ok(agent.chains.some((chain) => chain.id === 'stm-retrieve-crafting-table-location-v1'));
    assert.ok(agent.edges.some((edge) =>
        edge.type === 'failure' &&
        edge.source === bucketCraft.id &&
        edge.target === craftingFailure.id
    ));
    assert.ok(agent.edges.some((edge) =>
        edge.type === 'success' &&
        edge.source === craftingFailure.id &&
        edge.target === craftTableInstruction.id
    ));
    assert.ok(agent.edges.some((edge) =>
        edge.type === 'failure' &&
        edge.source === usageNode.id &&
        edge.target === craftTableInstruction.id
    ));
    assert.ok(!agent.edges.some((edge) =>
        edge.source === craftingFailure.id &&
        edge.target === stmInstruction.id
    ));
    assert.ok(agent.edges.some((edge) =>
        edge.type === 'success' &&
        edge.source === usageNode.id &&
        edge.target === goNode.id
    ));
});

test('buildStaticMemoryGraph does not emit synthetic latest-session chains', (t) => {
    const botsDir = makeTempDir(t);
    const agentDir = path.join(botsDir, 'andy');
    mkdirSync(agentDir, { recursive: true });

    writeBotFiles(agentDir, {
        memory: {
            memory: 'Recent transient session should stay episodic.',
            turns: [
                { role: 'user', content: 'pick up water' },
                { role: 'assistant', content: '!collectBlocks("water", 1)' },
            ],
        },
        taskMemories: {
            version: 3,
            entries: [
                {
                    id: 'latest-session-deadbeef1234',
                    instruction: 'pick up water',
                    replay_steps: ['!collectBlocks("water", 1)'],
                },
                {
                    id: 'task-crafting-table-v1',
                    instruction: 'craft crafting table',
                    replay_steps: ['!craftRecipe("crafting_table", 1)'],
                },
            ],
        },
    });

    const snapshot = buildStaticMemoryGraph({ botsDir });
    const agent = snapshot.agents[0];
    const graphml = serializeAgentGraphToGraphML(agent);

    assert.ok(agent.chains.some((chain) => chain.id === 'task-crafting-table-v1'));
    assert.ok(!agent.chains.some((chain) => /^latest-session-/.test(chain.id)));
    assert.doesNotMatch(graphml, /latest-session-deadbeef1234/);
});

test('buildStaticMemoryGraph shows every ordered node for find portal lava anchor and includes failure edges', (t) => {
    const botsDir = makeTempDir(t);
    const agentDir = path.join(botsDir, 'andy');
    mkdirSync(agentDir, { recursive: true });

    const chainNodes = [
        ['go_to_surface', 'go to surface', 'search_lava', 'failure'],
        ['search_lava', 'search lava', 'verify_lava_pool', 'move_search_again'],
        ['move_search_again', 'move across surface/search again', 'go_to_surface', 'failure'],
        ['verify_lava_pool', 'verify lava pool', 'go_to_nearest_safe_block', 'search_lava'],
        ['go_to_nearest_safe_block', 'go to nearest safe block', 'locate_the_anchor', 'failure'],
        ['locate_the_anchor', 'locate the anchor', 'find_lava_surface_block', 'search_lava'],
        ['find_lava_surface_block', 'find lava surface block', 'flood_fill_lava_pool_map', 'search_lava'],
        ['flood_fill_lava_pool_map', 'flood-fill lava pool map', 'identify_edge_lava', 'search_lava'],
        ['identify_edge_lava', 'identify edge lava', 'find_4_consecutive_edge_lava_blocks', 'search_lava'],
        ['find_4_consecutive_edge_lava_blocks', 'find 4 consecutive edge lava blocks', 'compute_anchor_direction', 'search_lava'],
        ['compute_anchor_direction', 'compute anchor direction', 'compute_helper_direction', 'failure'],
        ['compute_helper_direction', 'compute helper direction', 'choose_pin_lava', 'failure'],
        ['choose_pin_lava', 'choose pin lava', 'map_anchor_direction_to_rot', 'failure'],
        ['map_anchor_direction_to_rot', 'map anchor direction to rot', 'store_portal_anchor_output', 'failure'],
        ['store_portal_anchor_output', 'store portal anchor output', null, 'failure'],
    ].map(([key, label, blue, red]) => ({
        key,
        label,
        type: key === 'store_portal_anchor_output'
            ? 'information-output'
            : key === 'locate_the_anchor'
                ? 'instruction'
                : 'skill',
        category: key === 'store_portal_anchor_output'
            ? 'information'
            : key === 'go_to_nearest_safe_block'
                ? 'movement'
                : 'skill',
        command: key === 'search_lava' ? '!searchForBlock("lava", 48)' : null,
        internal_skill: key === 'search_lava' ? null : `lava_anchor.${key}`,
        success_condition: `${label} succeeds`,
        failure_condition: `${label} fails`,
        blue_edge_target: blue,
        red_edge_target: red,
    }));

    writeBotFiles(agentDir, {
        memory: { memory: '', turns: [] },
        taskMemories: {
            version: 3,
            entries: [{
                id: 'goal-find-portal-lava-anchor-v1',
                instruction: 'find portal lava anchor',
                instruction_chain_nodes: chainNodes,
            }],
        },
    });

    const snapshot = buildStaticMemoryGraph({ botsDir });
    const agent = snapshot.agents[0];
    const chain = agent.chains[0];
    const visibleLabels = chain.visibleNodeIds
        .map((nodeId) => agent.nodes.find((node) => node.id === nodeId))
        .filter(Boolean)
        .map((node) => node.label);

    assert.deepEqual(visibleLabels.filter((label) => label !== 'failure'), [
        'find portal lava anchor',
        'go to surface',
        'search lava',
        'move across surface/search again',
        'verify lava pool',
        'go to nearest safe block',
        'locate the anchor',
        'find lava surface block',
        'flood-fill lava pool map',
        'identify edge lava',
        'find 4 consecutive edge lava blocks',
        'compute anchor direction',
        'compute helper direction',
        'choose pin lava',
        'map anchor direction to rot',
        'store portal anchor output',
    ]);

    const searchNode = agent.nodes.find((node) => node.label === 'search lava');
    const repairNode = agent.nodes.find((node) => node.label === 'move across surface/search again');
    const surfaceNode = agent.nodes.find((node) => node.label === 'find lava surface block');
    const failureNode = agent.nodes.find((node) => node.label === 'failure');
    assert.ok(searchNode);
    assert.ok(repairNode);
    assert.equal(surfaceNode.internalSkill, 'lava_anchor.find_lava_surface_block');
    const storeNode = agent.nodes.find((node) => node.label === 'store portal anchor output');
    assert.equal(storeNode.type, 'information-output');
    assert.equal(storeNode.category, 'information');
    assert.ok(failureNode);
    assert.ok(agent.edges.some((edge) => edge.type === 'failure' && edge.source === searchNode.id && edge.target === repairNode.id));
    assert.ok(agent.edges.some((edge) => edge.type === 'failure' && edge.target === failureNode.id));

    const graphml = serializeAgentGraphToGraphML(agent);
    assert.match(graphml, /<data key="node_internal_skill">lava_anchor\.find_lava_surface_block<\/data>/);
    assert.match(graphml, /<data key="node_skills">\[\{&quot;command&quot;:&quot;lava_anchor\.find_lava_surface_block&quot;,&quot;args&quot;:\[\]\}\]<\/data>/);
});

test('buildStaticMemoryGraph renders runChain calls as local instruction references with canonical yellow links', (t) => {
    const botsDir = makeTempDir(t);
    const agentDir = path.join(botsDir, 'andy');
    mkdirSync(agentDir, { recursive: true });

    writeBotFiles(agentDir, {
        memory: { memory: '', turns: [] },
        taskMemories: {
            version: 3,
            entries: [
                {
                    id: 'goal-find-portal-lava-anchor-v1',
                    instruction: 'find portal lava anchor',
                    instruction_chain_nodes: [
                        {
                            key: 'store_portal_anchor_output',
                            label: 'store portal anchor output',
                            type: 'information-output',
                            category: 'information',
                            internal_skill: 'lava_anchor.store_portal_anchor_output',
                            stored_outputs: ['portal_anchor_pin', 'portal_anchor_rot'],
                            blue_edge_target: null,
                            red_edge_target: 'failure',
                        },
                    ],
                    information_edges: [
                        {
                            source_chain_id: 'goal-find-portal-lava-anchor-v1',
                            source_node_key: 'store_portal_anchor_output',
                            target_chain_id: 'goal-portal-template-replay-v1',
                            target_node_key: 'verify_air_001',
                            type: 'information-reference',
                            label: 'portal anchor information',
                            information_keys: ['portal_anchor_pin', 'portal_anchor_rot'],
                        },
                    ],
                },
                {
                    id: 'goal-build-nether-portal-from-lava-pool',
                    instruction: 'GOAL build_nether_portal_from_lava_pool',
                    goal: 'build_nether_portal_from_lava_pool',
                    aliases: ['GOAL build_nether_portal_from_lava_pool'],
                    replay_steps: [
                        '!runChain("find portal lava anchor")',
                        '!runChain("replay portal template action chain")',
                    ],
                },
                {
                    id: 'goal-portal-template-replay-v1',
                    instruction: 'replay portal template action chain',
                    instruction_chain_nodes: [
                        {
                            key: 'verify_air_001',
                            label: 'verify air [-1,1,0]',
                            type: 'information-input',
                            category: 'portal-clearance',
                            internal_skill: 'portal_replay.verify_air',
                            binding_key: 'portal_anchor_pin',
                            relative_coord: [-1, 1, 0],
                            blue_edge_target: 'action_001',
                            red_edge_target: 'failure',
                        },
                        {
                            key: 'action_001',
                            label: 'portal action 01 place block',
                            type: 'action',
                            category: 'portal-replay',
                            action_coordinate_mode: 'portal_generated_line',
                            portal_replay_line_index: 1,
                            portal_replay_template_file: 'portal_template.txt',
                            portal_replay_output_file: 'tempreplay.txt',
                            portal_replay_source: 'generated_rotated_log',
                            target_fluid: 'lava',
                            action_lines: [
                                'ACTION PIN place_block item=dirt result_coord=[-4,-61,-15] clicked_block=[-4,-62,-15] clicked_face=up player_pos=[-4.490000,-60.000000,-13.660000] yaw=-134.445 pitch=58.385 sneaking=false standing_on=[-5,-61,-14] hand=main_hand',
                            ],
                            blue_edge_target: null,
                            red_edge_target: 'failure',
                        },
                    ],
                },
                {
                    id: 'craft-water-bucket-v1',
                    instruction: 'craft a water bucket',
                    aliases: ['acquire water bucket'],
                    target_item: 'water_bucket',
                    replay_steps: ['!useOn("bucket", "water")'],
                },
                {
                    id: 'goal-construct-nether-portal-v1',
                    instruction: 'construct nether portal',
                    goal: 'construct_nether_portal',
                    instruction_chain_nodes: [
                        {
                            key: 'craft_water_bucket',
                            label: 'craft a water bucket',
                            type: 'instruction',
                            command: '!runChain("craft a water bucket")',
                            success_condition: 'craft a water bucket chain succeeds',
                            failure_condition: 'water bucket chain fails',
                            blue_edge_target: 'build_nether_portal_from_lava_pool',
                            red_edge_target: 'failure',
                        },
                        {
                            key: 'build_nether_portal_from_lava_pool',
                            label: 'build nether portal from lava pool',
                            type: 'instruction',
                            command: '!runChain("GOAL build_nether_portal_from_lava_pool")',
                            success_condition: 'portal chain succeeds',
                            failure_condition: 'portal chain fails',
                            blue_edge_target: null,
                            red_edge_target: 'failure',
                        },
                    ],
                },
            ],
        },
    });

    const snapshot = buildStaticMemoryGraph({ botsDir });
    const agent = snapshot.agents[0];
    const anchorInstruction = agent.nodes.find((node) => node.id === 'agent:andy:instruction:goal-find-portal-lava-anchor-v1');
    const portalInstruction = agent.nodes.find((node) => node.id === 'agent:andy:instruction:goal-build-nether-portal-from-lava-pool');
    const replayInstruction = agent.nodes.find((node) => node.id === 'agent:andy:instruction:goal-portal-template-replay-v1');
    const craftWaterInstruction = agent.nodes.find((node) => node.id === 'agent:andy:instruction:craft-water-bucket-v1');
    const constructInstruction = agent.nodes.find((node) => node.id === 'agent:andy:instruction:goal-construct-nether-portal-v1');

    assert.ok(anchorInstruction);
    assert.ok(portalInstruction);
    assert.ok(replayInstruction);
    assert.ok(craftWaterInstruction);
    assert.ok(constructInstruction);
    assert.equal(anchorInstruction.canonicalInstructionStarter, true);
    assert.equal(portalInstruction.canonicalInstructionStarter, true);
    assert.equal(replayInstruction.canonicalInstructionStarter, true);
    assert.equal(craftWaterInstruction.canonicalInstructionStarter, true);
    assert.equal(constructInstruction.canonicalInstructionStarter, true);
    const anchorReference = agent.nodes.find((node) =>
        node.rawCommand === '!runChain("find portal lava anchor")' &&
        node.subchainReference === true,
    );
    const portalReference = agent.nodes.find((node) =>
        node.rawCommand === '!runChain("GOAL build_nether_portal_from_lava_pool")' &&
        node.subchainReference === true,
    );
    const craftWaterReference = agent.nodes.find((node) =>
        node.rawCommand === '!runChain("craft a water bucket")' &&
        node.subchainReference === true,
    );
    const replayReference = agent.nodes.find((node) =>
        node.rawCommand === '!runChain("replay portal template action chain")' &&
        node.subchainReference === true,
    );
    assert.ok(anchorReference);
    assert.ok(portalReference);
    assert.ok(craftWaterReference);
    assert.ok(replayReference);

    const portalToAnchor = agent.edges.find((edge) =>
        edge.type === 'success' &&
        edge.source === portalInstruction.id &&
        edge.target === anchorReference.id,
    );
    assert.ok(portalToAnchor);
    const anchorReferenceLine = agent.edges.find((edge) =>
        edge.type === 'instruction-reference' &&
        edge.source === anchorReference.id &&
        edge.target === anchorInstruction.id,
    );
    assert.ok(anchorReferenceLine);
    assert.equal(anchorReferenceLine.command, '!runChain("find portal lava anchor")');
    assert.equal(anchorReferenceLine.callsChain, 'find portal lava anchor');
    assert.equal(anchorReferenceLine.targetInstructionNodeId, anchorInstruction.id);

    const replayReferenceLine = agent.edges.find((edge) =>
        edge.type === 'instruction-reference' &&
        edge.source === replayReference.id &&
        edge.target === replayInstruction.id,
    );
    assert.ok(replayReferenceLine);
    assert.equal(replayReferenceLine.command, '!runChain("replay portal template action chain")');
    assert.equal(replayReferenceLine.callsChain, 'replay portal template action chain');
    const anchorOutput = agent.nodes.find((node) =>
        node.id === 'agent:andy:chain-node:goal-find-portal-lava-anchor-v1:store_portal_anchor_output'
    );
    const replayAirVerifier = agent.nodes.find((node) =>
        node.id === 'agent:andy:chain-node:goal-portal-template-replay-v1:verify_air_001'
    );
    assert.ok(anchorOutput);
    assert.ok(replayAirVerifier);
    assert.equal(anchorOutput.type, 'information-output');
    assert.equal(replayAirVerifier.type, 'information-input');
    const informationReferenceLine = agent.edges.find((edge) =>
        edge.type === 'information-reference' &&
        edge.source === anchorOutput.id &&
        edge.target === replayAirVerifier.id
    );
    assert.ok(informationReferenceLine);
    assert.equal(informationReferenceLine.edgeKind, 'information_reference');
    const replayActionNode = agent.nodes.find((node) =>
        node.label === 'portal action 01 place block' &&
        node.actionLines?.includes('ACTION PIN place_block item=dirt result_coord=[-4,-61,-15] clicked_block=[-4,-62,-15] clicked_face=up player_pos=[-4.490000,-60.000000,-13.660000] yaw=-134.445 pitch=58.385 sneaking=false standing_on=[-5,-61,-14] hand=main_hand')
    );
    assert.ok(replayActionNode);
    assert.equal(replayActionNode.portalReplayLineIndex, 1);
    assert.equal(replayActionNode.portalReplaySource, 'generated_rotated_log');
    assert.equal(replayActionNode.targetFluid, 'lava');
    const graphml = serializeAgentGraphToGraphML(agent);
    assert.match(graphml, /<data key="node_portal_replay_line_index">1<\/data>/);
    assert.match(graphml, /<data key="node_portal_replay_source">generated_rotated_log<\/data>/);
    assert.match(graphml, /<data key="node_target_fluid">lava<\/data>/);
    assert.match(graphml, /<data key="node_type">information-output<\/data>/);
    assert.match(graphml, /<data key="node_type">information-input<\/data>/);
    assert.match(graphml, /<data key="edge_type">information-reference<\/data>/);

    const constructToWater = agent.edges.find((edge) =>
        edge.type === 'success' &&
        edge.source === constructInstruction.id &&
        edge.target === craftWaterReference.id,
    );
    assert.ok(constructToWater);
    const waterReferenceLine = agent.edges.find((edge) =>
        edge.type === 'instruction-reference' &&
        edge.source === craftWaterReference.id &&
        edge.target === craftWaterInstruction.id,
    );
    assert.ok(waterReferenceLine);
    assert.equal(waterReferenceLine.command, '!runChain("craft a water bucket")');
    assert.equal(waterReferenceLine.callsChain, 'craft a water bucket');

    const waterToPortal = agent.edges.find((edge) =>
        edge.type === 'success' &&
        edge.source === craftWaterReference.id &&
        edge.target === portalReference.id,
    );
    assert.ok(waterToPortal);
    const portalReferenceLine = agent.edges.find((edge) =>
        edge.type === 'instruction-reference' &&
        edge.source === portalReference.id &&
        edge.target === portalInstruction.id,
    );
    assert.ok(portalReferenceLine);
    assert.equal(portalReferenceLine.command, '!runChain("GOAL build_nether_portal_from_lava_pool")');
    assert.equal(portalReferenceLine.callsChain, 'GOAL build_nether_portal_from_lava_pool');
});

test('replayLog display reference renders a red square instruction and orange IF triangle', (t) => {
    const botsDir = makeTempDir(t);
    const agentDir = path.join(botsDir, 'andy');
    mkdirSync(agentDir, { recursive: true });
    writeBotFiles(agentDir, {
        memory: { memory: '', turns: [] },
        taskMemories: {
            version: 3,
            entries: [
                {
                    id: 'portal-runtime',
                    instruction: 'build portal runtime',
                    instruction_chain_nodes: [{
                        key: 'replay_portal_log',
                        label: 'replay portal log',
                        type: 'system',
                        command: '!replayLog("tempreplay.txt", "failStop=true")',
                        display_chain_reference: 'portal-display',
                        blue_edge_target: null,
                        red_edge_target: 'failure',
                    }],
                },
                {
                    id: 'portal-display',
                    instruction: 'portal replay display',
                    display_only: true,
                    instruction_chain_nodes: [{
                        key: 'line_001',
                        label: 'portal condition 01 break block',
                        type: 'action-condition',
                        category: 'portal-replay-condition',
                        action_lines: ["IF coord=[-1,1,0] isn't block=air ACTION break_block with_tool=pickaxe item=pickaxe result_coord=[-1,1,0]"],
                        visual_role: 'action-line',
                        visual_shape: 'backward-triangle',
                        executable: false,
                        blue_edge_target: null,
                        red_edge_target: 'failure',
                    }],
                },
            ],
        },
    });

    const agent = buildStaticMemoryGraph({ botsDir }).agents[0];
    const replayReference = agent.nodes.find(node => node.rawCommand === '!replayLog("tempreplay.txt", "failStop=true")');
    const displayInstruction = agent.nodes.find(node => node.id === 'agent:andy:instruction:portal-display');
    const condition = agent.nodes.find(node => node.id === 'agent:andy:chain-node:portal-display:line_001');
    assert.ok(replayReference);
    assert.equal(replayReference.displayOnlyReference, true);
    assert.equal(replayReference.visualRole, 'instruction');
    assert.equal(replayReference.visualShape, 'square');
    assert.equal(displayInstruction.visualRole, 'instruction');
    assert.equal(displayInstruction.visualShape, 'square');
    assert.equal(condition.visualRole, 'action-line');
    assert.equal(condition.visualShape, 'backward-triangle');
    assert.ok(agent.edges.some(edge =>
        edge.type === 'instruction-reference' &&
        edge.source === replayReference.id &&
        edge.target === displayInstruction.id
    ));

    const graphml = serializeAgentGraphToGraphML(agent);
    assert.match(graphml, /<data key="node_visual_role">action-line<\/data>/);
    assert.match(graphml, /<data key="node_visual_shape">backward-triangle<\/data>/);
});

test('buildStaticMemoryGraph shows flint verifier red loop and node metadata', (t) => {
    const botsDir = makeTempDir(t);
    const agentDir = path.join(botsDir, 'andy');
    mkdirSync(agentDir, { recursive: true });

    writeBotFiles(agentDir, {
        memory: { memory: '', turns: [] },
        taskMemories: {
            version: 3,
            entries: [{
                id: 'task-flint-and-steel-v1',
                instruction: 'acquire flint and steel',
                instruction_chain_nodes: [
                    {
                        key: 'collect_gravel_once',
                        label: 'collect gravel x1',
                        type: 'collect',
                        command: '!collectBlocks("gravel", 1)',
                        internal_skill: 'flint_loop.collect_gravel_once',
                        block_to_break: 'gravel',
                        verify_item: 'gravel',
                        target_item: 'flint',
                        required_quantity: 1,
                        max_attempts: 40,
                        signal_mode_supported: ['S'],
                        success_condition: 'one gravel-breaking attempt completed',
                        failure_condition: 'gravel attempt fails',
                        blue_edge_target: 'flint_appeared',
                        red_edge_target: 'failure',
                    },
                    {
                        key: 'flint_appeared',
                        label: 'flint appeared?',
                        type: 'verifier',
                        internal_skill: 'flint_loop.verify_flint',
                        output_item: 'flint',
                        target_item: 'flint',
                        required_quantity: 1,
                        max_attempts: 40,
                        signal_mode_supported: ['P'],
                        success_condition: 'inventory flint >= 1',
                        failure_condition: 'inventory flint < 1 and attempts < 40',
                        blue_edge_target: 'craft_flint_and_steel',
                        red_edge_target: 'collect_gravel_once',
                    },
                    {
                        key: 'craft_flint_and_steel',
                        label: 'craft flint and steel x1',
                        type: 'craft',
                        command: '!craftRecipe("flint_and_steel", 1)',
                        output_item: 'flint_and_steel',
                        required_quantity: 1,
                        signal_mode_supported: ['P', 'S'],
                        success_condition: 'inventory flint_and_steel >= 1',
                        failure_condition: 'craft fails',
                        blue_edge_target: null,
                        red_edge_target: 'failure',
                    },
                ],
            }],
        },
    });

    const snapshot = buildStaticMemoryGraph({ botsDir });
    const agent = snapshot.agents[0];
    const collect = agent.nodes.find((node) => node.label === 'collect gravel x1');
    const verifier = agent.nodes.find((node) => node.label === 'flint appeared?');
    const craft = agent.nodes.find((node) => node.label === 'craft flint and steel x1');

    assert.ok(collect);
    assert.ok(verifier);
    assert.ok(craft);
    assert.equal(verifier.type, 'verifier');
    assert.equal(verifier.successCondition, 'inventory flint >= 1');
    assert.equal(verifier.failureCondition, 'inventory flint < 1 and attempts < 40');
    assert.equal(verifier.outputItem, 'flint');
    assert.equal(verifier.targetItem, 'flint');
    assert.equal(verifier.requiredQuantity, 1);
    assert.equal(verifier.maxAttempts, 40);
    assert.deepEqual(verifier.signalModeSupported, ['P']);
    assert.ok(agent.edges.some((edge) =>
        edge.type === 'success' &&
        edge.source === verifier.id &&
        edge.target === craft.id,
    ));
    assert.ok(agent.edges.some((edge) =>
        edge.type === 'failure' &&
        edge.source === verifier.id &&
        edge.target === collect.id,
    ));
});

test('collect nodes normalize visually by item while preserving target quantity', (t) => {
    const botsDir = makeTempDir(t);
    const agentDir = path.join(botsDir, 'andy');
    mkdirSync(agentDir, { recursive: true });

    writeBotFiles(agentDir, {
        memory: { memory: 'Collect oak logs.', turns: [] },
        taskMemories: {
            version: 1,
            entries: [
                {
                    id: 'collect-oak-3',
                    instruction: 'collect oak logs x3',
                    replay_steps: ['!collectBlocks("oak_log", 3)'],
                },
                {
                    id: 'collect-oak-4',
                    instruction: 'collect oak logs x4',
                    replay_steps: ['!collectBlocks("oak_log", 4)'],
                },
            ],
        },
    });

    const snapshot = buildStaticMemoryGraph({ botsDir });
    const agent = snapshot.agents[0];
    const collect3 = agent.nodes.find((node) => node.rawCommand === '!collectBlocks("oak_log", 3)');
    const collect4 = agent.nodes.find((node) => node.rawCommand === '!collectBlocks("oak_log", 4)');

    assert.ok(collect3);
    assert.ok(collect4);
    assert.equal(collect3.normalizedVisualLabel, 'collect oak log');
    assert.equal(collect4.normalizedVisualLabel, 'collect oak log');
    assert.equal(collect3.visualFamilyKey, 'collect:oak_log');
    assert.equal(collect4.visualFamilyKey, 'collect:oak_log');
    assert.equal(collect3.displayQuantity, 'x3');
    assert.equal(collect4.displayQuantity, 'x4');
    assert.equal(collect3.targetCount, 3);
    assert.equal(collect4.targetCount, 4);
    assert.equal(collect3.verifyItem, 'oak_log');
    assert.equal(collect4.blockToBreak, 'oak_log');
    assert.equal(collect3.pureActionCommand, '!collectBlocks("oak_log", 1)');
    assert.equal(agent.nodes.some((node) => node.type === 'macro-helper'), false);
});

test('memory graph edit overlay persists visual positions and custom edges', (t) => {
    const botsDir = makeTempDir(t);
    const agentDir = path.join(botsDir, 'andy');
    mkdirSync(agentDir, { recursive: true });

    writeBotFiles(agentDir, {
        memory: { memory: '', turns: [] },
        taskMemories: {
            version: 3,
            entries: [{
                id: 'simple-chain',
                instruction: 'simple chain',
                replay_steps: ['!craftRecipe("stick", 1)'],
            }],
        },
    });

    applyMemoryGraphEdit({
        botsDir,
        agentName: 'andy',
        operation: {
            type: 'move_node',
            nodeId: 'agent:andy:instruction:simple-chain',
            x: 444,
            y: 222,
        },
    });
    applyMemoryGraphEdit({
        botsDir,
        agentName: 'andy',
        operation: {
            type: 'upsert_node',
            node: {
                id: 'custom:andy:test-node',
                label: 'editor node',
                type: 'verifier',
                description: 'Created by the visual editor.',
                chainIds: ['simple-chain'],
            },
        },
    });
    applyMemoryGraphEdit({
        botsDir,
        agentName: 'andy',
        operation: {
            type: 'upsert_edge',
            edge: {
                source: 'agent:andy:instruction:simple-chain',
                target: 'custom:andy:test-node',
                type: 'failure',
                chainIds: ['simple-chain'],
            },
        },
    });

    const snapshot = buildStaticMemoryGraph({ botsDir });
    const agent = snapshot.agents[0];
    const instruction = agent.nodes.find((node) => node.id === 'agent:andy:instruction:simple-chain');
    const customNode = agent.nodes.find((node) => node.id === 'custom:andy:test-node');
    const customEdge = agent.edges.find((edge) =>
        edge.source === instruction.id &&
        edge.target === customNode.id &&
        edge.type === 'failure'
    );

    assert.deepEqual(instruction.visualPosition, { x: 444, y: 222 });
    assert.equal(customNode.label, 'editor node');
    assert.equal(customNode.detail, 'Created by the visual editor.');
    assert.ok(customEdge);
    assert.equal(agent.editMetadata.nodeEditCount, 2);
    assert.equal(agent.editMetadata.edgeEditCount, 1);
});

test('auto chunk instruction rename updates runtime task memory lookup', (t) => {
    const botsDir = makeTempDir(t);
    const agentDir = path.join(botsDir, 'andy');
    mkdirSync(agentDir, { recursive: true });

    writeBotFiles(agentDir, {
        memory: { memory: '', turns: [] },
        taskMemories: {
            version: 3,
            entries: [
                {
                    id: 'auto-chunk-abcdef123456',
                    instruction: 'chunk collect oak log x1 to craft crafting table x1',
                    chain_type: 'auto_chunk',
                    aliases: [],
                    instruction_chain_nodes: [{
                        key: 'craft_table',
                        label: 'craft crafting table x1',
                        type: 'craft',
                        command: '!craftRecipe("crafting_table", 1)',
                    }],
                },
                {
                    id: 'parent-chain',
                    instruction: 'parent chain',
                    instruction_chain_nodes: [{
                        key: 'chunk_ref',
                        label: 'chunk collect oak log x1 to craft crafting table x1',
                        type: 'instruction',
                        command: '!runChain("chunk collect oak log x1 to craft crafting table x1")',
                    }],
                },
            ],
        },
    });

    applyMemoryGraphEdit({
        botsDir,
        agentName: 'andy',
        operation: {
            type: 'upsert_node',
            node: {
                id: 'agent:andy:instruction:auto-chunk-abcdef123456',
                label: 'chunk wood infrastructure to table',
                type: 'instruction',
            },
        },
    });

    const data = JSON.parse(readFileSync(path.join(agentDir, 'task_memories.json'), 'utf8'));
    const chunk = data.entries.find(entry => entry.id === 'auto-chunk-abcdef123456');
    assert.equal(chunk.instruction, 'chunk wood infrastructure to table');
    assert.deepEqual(chunk.aliases, ['chunk collect oak log x1 to craft crafting table x1']);

    const snapshot = buildStaticMemoryGraph({ botsDir });
    const agent = snapshot.agents[0];
    const chunkInstruction = agent.nodes.find(node => node.id === 'agent:andy:instruction:auto-chunk-abcdef123456');
    const parentReference = agent.nodes.find(node =>
        node.rawCommand === '!runChain("chunk collect oak log x1 to craft crafting table x1")' &&
        node.subchainReference === true
    );
    assert.ok(chunkInstruction);
    assert.equal(chunkInstruction.label, 'chunk wood infrastructure to table');
    assert.ok(parentReference);
    assert.ok(agent.edges.some(edge =>
        edge.type === 'instruction-reference' &&
        edge.source === parentReference.id &&
        edge.target === chunkInstruction.id
    ));
});

test('memory graph canonicalizes exact command nodes marked by sleep memory', (t) => {
    const botsDir = makeTempDir(t);
    const agentDir = path.join(botsDir, 'andy');
    mkdirSync(agentDir, { recursive: true });

    const repeatedNode = (key) => ({
        key,
        label: 'craft oak planks x4',
        type: 'craft',
        command: '!craftRecipe("oak_planks", 4)',
        memory_signal: {
            canonical_command_key: JSON.stringify({ command: '!craftRecipe', args: ['oak_planks', 4] }),
            graph_canonicalize: true,
        },
    });

    writeBotFiles(agentDir, {
        memory: { memory: '', turns: [] },
        taskMemories: {
            version: 3,
            entries: [
                {
                    id: 'canonical-a',
                    instruction: 'canonical a',
                    instruction_chain_nodes: [repeatedNode('planks_a')],
                },
                {
                    id: 'canonical-b',
                    instruction: 'canonical b',
                    instruction_chain_nodes: [repeatedNode('planks_b')],
                },
            ],
        },
    });

    const snapshot = buildStaticMemoryGraph({ botsDir });
    const agent = snapshot.agents[0];
    const canonicalNodes = agent.nodes.filter(node => node.id.startsWith('agent:andy:canonical-command:'));
    assert.equal(canonicalNodes.length, 1);
    assert.equal(canonicalNodes[0].label, 'craft oak planks x4');
    assert.deepEqual(canonicalNodes[0].chainIds.sort(), ['canonical-a', 'canonical-b']);
});

test('memory visualizer UI removes semantic and proximity overlays and keeps blue/red edges static', () => {
    const script = readFileSync(path.resolve('src/mindcraft/public/memory-visualizer.js'), 'utf8');
    const css = readFileSync(path.resolve('src/mindcraft/public/memory-visualizer.css'), 'utf8');
    const html = readFileSync(path.resolve('src/mindcraft/public/index.html'), 'utf8');

    assert.doesNotMatch(script, /showSemanticNet/);
    assert.doesNotMatch(script, /agent\.visualLinks/);
    assert.doesNotMatch(script, /toggleSemanticNetBtn/);
    assert.doesNotMatch(html, /toggleSemanticNetBtn/);
    assert.match(script, /function buildAllChainViews/);
    assert.match(script, /showFailureTerminalEdges:\s*true/);
    assert.match(script, /isFailureTerminalEdge/);
    assert.match(script, /function isFailureRelatedEdge/);
    assert.match(script, /edge\?\.edgeKind === 'failure_repair_route'/);
    assert.match(script, /edge\?\.edgeKind === 'subchain_failure'/);
    assert.match(script, /isFailureTerminalNode\(node\)/);
    assert.match(script, /memoryFailureEdgeToggleBtn/);
    assert.match(script, /Output Item/);
    assert.match(script, /Max Attempts/);
    assert.match(script, /Signal Modes/);
    assert.match(html, /id="memoryFailureEdgeToggleBtn"/);
    assert.match(html, />Hide Fail<\/button>/);
    assert.match(script, /edge\.type === 'success' \|\| edge\.type === 'failure' \|\| edge\.type === 'instruction-reference' \|\| edge\.type === 'information-reference'/);
    assert.match(script, /memoryGraph\/edit|memory-graph\/edit/);
    assert.match(script, /Create instruction chunk from selection/);
    assert.match(script, /canonicalInstructionIds/);
    assert.match(script, /chain\.instructionNodeId/);
    assert.match(script, /node\.visualPositionLocked/);
    assert.match(script, /const y = rowStart \+ \(chainIndex \* rowGap\)/);
    assert.match(html, /id="memorySuggestChunksBtn"/);
    assert.match(script, /marker-end', 'url\(#memory-arrow-success\)'/);
    assert.match(script, /marker-end', 'url\(#memory-arrow-failure\)'/);
    assert.match(script, /marker-end', 'url\(#memory-arrow-context\)'/);
    assert.match(script, /marker-end', 'url\(#memory-arrow-info\)'/);
    assert.match(css, /\.memory-edge\s*\{[^}]*animation:\s*none;/s);
    assert.match(css, /\.memory-edge\.is-success\s*\{[^}]*stroke-dasharray:\s*7 9;[^}]*animation:\s*none;/s);
    assert.match(css, /\.memory-edge\.is-failure\s*\{[^}]*stroke-dasharray:\s*4 8;[^}]*animation:\s*none;/s);
    assert.match(css, /\.memory-edge\.is-instruction-reference\s*\{[^}]*stroke-dasharray:\s*3 12;[^}]*animation:\s*none;/s);
    assert.match(css, /\.memory-edge\.is-information-reference\s*\{[^}]*stroke-dasharray:\s*2 9;[^}]*animation:\s*none;/s);
});

test('serializeAgentGraphToGraphML exports only the executable chain network', () => {
    const agent = {
        name: 'andy',
        summary: 'Stone sword delivery memory.',
        turnCount: 4,
        chainCount: 1,
        nodes: [
            {
                id: 'instruction-1',
                label: 'get me a stone sword',
                type: 'instruction',
                category: 'instruction',
                detail: 'get me a stone sword',
                rawCommand: '',
                activationCount: 1,
                depth: 0,
                sharedAcrossChains: 1,
                chainIds: ['latest-session-1'],
            },
            {
                id: 'unit-1',
                label: 'craft stone sword x1',
                type: 'memory-unit',
                category: 'craft',
                detail: 'Craft 1 stone sword.',
                rawCommand: '!craftRecipe("stone_sword", 1)',
                activationCount: 1,
                depth: 1,
                sharedAcrossChains: 1,
                chainIds: ['latest-session-1'],
            },
            {
                id: 'failure-1',
                label: 'failure',
                type: 'failure',
                category: 'failure',
                detail: 'Default failure node.',
                rawCommand: '',
                activationCount: 1,
                depth: 2,
                sharedAcrossChains: 1,
                chainIds: ['latest-session-1'],
            },
        ],
        edges: [
            {
                source: 'instruction-1',
                target: 'unit-1',
                type: 'success',
                weight: 1,
                chainIds: ['latest-session-1'],
            },
            {
                source: 'unit-1',
                target: 'failure-1',
                type: 'failure',
                weight: 0.45,
                chainIds: ['latest-session-1'],
            },
        ],
        visualLinks: [],
    };

    const graphml = serializeAgentGraphToGraphML(agent, {
        graphId: 'mindcraft-andy',
        graphLabel: 'andy memory activation graph',
        generatedAt: '2026-04-03T10:10:00.000Z',
    });

    assert.match(graphml, /<graph id="mindcraft-andy" edgedefault="directed">/);
    assert.match(graphml, /<node id="instruction-1">/);
    assert.match(graphml, /<data key="node_label">craft stone sword x1<\/data>/);
    assert.match(graphml, /<edge id="e0" source="instruction-1" target="unit-1">/);
    assert.match(graphml, /<data key="edge_chain_ids">latest-session-1<\/data>/);
    assert.match(graphml, /<data key="edge_type">success<\/data>/);
    assert.match(graphml, /<data key="edge_type">failure<\/data>/);
    assert.doesNotMatch(graphml, /visual-similarity/);
    assert.doesNotMatch(graphml, /<data key="node_type">semantic-concept<\/data>/);
});
