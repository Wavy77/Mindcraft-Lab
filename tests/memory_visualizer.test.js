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

function writeBotFiles(agentDir, { memory = {}, taskMemories = { version: 1, entries: [] } }) {
    writeFileSync(path.join(agentDir, 'memory.json'), JSON.stringify(memory, null, 2), 'utf8');
    writeFileSync(path.join(agentDir, 'task_memories.json'), JSON.stringify(taskMemories, null, 2), 'utf8');
}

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

test('buildStaticMemoryGraph links short-term memory usage into crafting-table failures', (t) => {
    const botsDir = makeTempDir(t);
    const agentDir = path.join(botsDir, 'andy');
    mkdirSync(path.join(agentDir, 'short-term-memory'), { recursive: true });

    writeBotFiles(agentDir, {
        memory: { memory: '', turns: [] },
        taskMemories: {
            version: 3,
            entries: [{
                id: 'task-water-bucket-v1',
                instruction: 'craft a water bucket',
                replay_steps: [
                    '!craftRecipe("bucket", 1)',
                    '!useOn("bucket", "water")',
                ],
            }],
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
    const bucketCraft = agent.nodes.find((node) => node.rawCommand === '!craftRecipe("bucket", 1)');

    assert.ok(stmInstruction);
    assert.ok(usageNode);
    assert.ok(goNode);
    assert.ok(craftingFailure);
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
        edge.target === stmInstruction.id
    ));
    assert.ok(agent.edges.some((edge) =>
        edge.type === 'success' &&
        edge.source === usageNode.id &&
        edge.target === goNode.id
    ));
});

test('buildStaticMemoryGraph shows every ordered node for find portal lava anchor and includes failure edges', (t) => {
    const botsDir = makeTempDir(t);
    const agentDir = path.join(botsDir, 'andy');
    mkdirSync(agentDir, { recursive: true });

    const chainNodes = [
        ['search_lava', 'search lava', 'verify_lava_pool', 'move_search_again'],
        ['move_search_again', 'move/search again', 'search_lava', 'failure'],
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
        type: key === 'locate_the_anchor' ? 'instruction' : 'skill',
        category: key === 'go_to_nearest_safe_block' ? 'movement' : 'skill',
        command: key === 'search_lava' ? '!searchForBlock("lava", 511)' : null,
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
        'search lava',
        'move/search again',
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
    const repairNode = agent.nodes.find((node) => node.label === 'move/search again');
    const failureNode = agent.nodes.find((node) => node.label === 'failure');
    assert.ok(searchNode);
    assert.ok(repairNode);
    assert.ok(failureNode);
    assert.ok(agent.edges.some((edge) => edge.type === 'failure' && edge.source === searchNode.id && edge.target === repairNode.id));
    assert.ok(agent.edges.some((edge) => edge.type === 'failure' && edge.target === failureNode.id));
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
                    replay_steps: ['!searchForBlock("lava", 511)'],
                },
                {
                    id: 'goal-build-nether-portal-from-lava-pool',
                    instruction: 'GOAL build_nether_portal_from_lava_pool',
                    goal: 'build_nether_portal_from_lava_pool',
                    aliases: ['GOAL build_nether_portal_from_lava_pool'],
                    replay_steps: [
                        '!runChain("find portal lava anchor")',
                        '!replayLog("tempreplay.txt")',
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
    const craftWaterInstruction = agent.nodes.find((node) => node.id === 'agent:andy:instruction:craft-water-bucket-v1');
    const constructInstruction = agent.nodes.find((node) => node.id === 'agent:andy:instruction:goal-construct-nether-portal-v1');

    assert.ok(anchorInstruction);
    assert.ok(portalInstruction);
    assert.ok(craftWaterInstruction);
    assert.ok(constructInstruction);
    assert.equal(anchorInstruction.canonicalInstructionStarter, true);
    assert.equal(portalInstruction.canonicalInstructionStarter, true);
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
    assert.ok(anchorReference);
    assert.ok(portalReference);
    assert.ok(craftWaterReference);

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
    assert.match(script, /edge\.type === 'success' \|\| edge\.type === 'failure' \|\| edge\.type === 'instruction-reference'/);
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
    assert.match(css, /\.memory-edge\s*\{[^}]*animation:\s*none;/s);
    assert.match(css, /\.memory-edge\.is-success\s*\{[^}]*stroke-dasharray:\s*7 9;[^}]*animation:\s*none;/s);
    assert.match(css, /\.memory-edge\.is-failure\s*\{[^}]*stroke-dasharray:\s*4 8;[^}]*animation:\s*none;/s);
    assert.match(css, /\.memory-edge\.is-instruction-reference\s*\{[^}]*stroke-dasharray:\s*3 12;[^}]*animation:\s*none;/s);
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
    assert.doesNotMatch(graphml, /semantic/);
});
