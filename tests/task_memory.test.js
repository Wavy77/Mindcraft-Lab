import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'fs';
import path from 'path';
import { tmpdir } from 'os';
import { Vec3 } from 'vec3';

import settings from '../src/agent/settings.js';
import { executeCommand } from '../src/agent/commands/index.js';
import { Agent } from '../src/agent/agent.js';
import {
    CONSTRUCT_NETHER_PORTAL_MEMORY_ID,
    CRAFTING_TABLE_MEMORY_ID,
    CURRENT_SENDER_PLACEHOLDER,
    FLINT_AND_STEEL_MEMORY_ID,
    FIND_LAVA_MEMORY_ID,
    FIND_PORTAL_ANCHOR_MEMORY_ID,
    PORTAL_REPLAY_MEMORY_ID,
    PORTAL_SEED_MEMORY_ID,
    SEED_MEMORY_ID,
    STONE_SHOVEL_MEMORY_ID,
    TaskMemory,
} from '../src/agent/task_memory.js';
import { parseCollectMacroNode, parseMissingRequirements } from '../src/utils/chain_conditions.js';
import { getInventoryCounts } from '../src/agent/library/world.js';

function applyTestSettings() {
    Object.assign(settings, {
        enable_task_memory: true,
        task_memory_embedding_timeout_ms: 8000,
        task_memory_similarity_threshold: 0.82,
        task_memory_word_overlap_threshold: 0.35,
        language: 'en',
        max_commands: -1,
        show_command_syntax: 'full',
        verbose_chain_logs: false,
        mirror_chain_logs_to_chat: true,
        chain_log_chat_max_length: 240,
    });
}

function embedForTaskMemory(text) {
    const lower = text.toLowerCase();
    return [
        lower.includes('wood') || lower.includes('oak') || lower.includes('wooden') ? 1 : 0,
        lower.includes('sword') ? 1 : 0,
        lower.includes('portal') || lower.includes('nether') ? 1 : 0,
        lower.includes('give') || lower.includes('bring') || lower.includes('get') ? 1 : 0,
        lower.includes('craft') || lower.includes('sword') ? 1 : 0,
    ];
}

const TEST_ITEMS = [
    'wooden_sword',
    'stone_sword',
    'wooden_pickaxe',
    'stone_pickaxe',
    'stone_shovel',
    'crafting_table',
    'stick',
    'oak_planks',
    'oak_log',
    'cobblestone',
    'stone',
    'stone_axe',
    'iron_ore',
    'deepslate_iron_ore',
    'raw_iron',
    'iron_ingot',
    'flint',
    'flint_and_steel',
    'acacia_log',
    'acacia_planks',
    'dirt',
    'grass_block',
].map(name => ({ name }));

const TEST_RECIPES = {
    wooden_sword: [[{ oak_planks: 2, stick: 1 }, { craftedCount: 1 }]],
    stone_sword: [[{ cobblestone: 2, stick: 1 }, { craftedCount: 1 }]],
    stone_axe: [[{ cobblestone: 3, stick: 2 }, { craftedCount: 1 }]],
    stone_shovel: [[{ cobblestone: 1, stick: 2 }, { craftedCount: 1 }]],
    stone_pickaxe: [[{ cobblestone: 3, stick: 2 }, { craftedCount: 1 }]],
    wooden_pickaxe: [[{ oak_planks: 3, stick: 2 }, { craftedCount: 1 }]],
    crafting_table: [[{ oak_planks: 4 }, { craftedCount: 1 }]],
    stick: [[{ oak_planks: 2 }, { craftedCount: 4 }]],
    oak_planks: [[{ oak_log: 1 }, { craftedCount: 4 }]],
};

const TEST_BLOCK_SOURCES = {
    oak_log: ['oak_log'],
    cobblestone: ['stone'],
    stone: ['stone'],
    raw_iron: ['iron_ore', 'deepslate_iron_ore'],
    dirt: ['dirt', 'grass_block'],
};

const TEST_BLOCK_TOOLS = {
    stone: 'wooden_pickaxe',
};

const TEST_TABLE_ITEMS = new Set(['wooden_sword', 'stone_sword', 'wooden_pickaxe', 'stone_pickaxe', 'stone_shovel']);

function makeTempDir(t) {
    const dir = mkdtempSync(path.join(tmpdir(), 'mindcraft-task-memory-'));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    return dir;
}

function makeHistory() {
    const entries = [];
    return {
        entries,
        async add(role, content) {
            entries.push({ role, content });
        },
        save() {},
        clear() {
            entries.length = 0;
        },
        getHistory() {
            return entries.slice();
        },
    };
}

test('inventory counts ignore crafting grid slots', () => {
    const slots = Array(46).fill(null);
    slots[1] = { name: 'oak_planks', count: 4 };
    slots[36] = { name: 'stick', count: 2 };

    assert.deepEqual(getInventoryCounts({
        inventory: {
            slots,
            items: () => [],
            inventoryStart: 9,
            inventoryEnd: 45,
        },
    }), {});

    assert.deepEqual(getInventoryCounts({
        inventory: {
            slots,
            inventoryStart: 9,
            inventoryEnd: 45,
        },
    }), { stick: 2 });
});

test('task memory init falls back when embedding generation hangs', async (t) => {
    const tempDir = makeTempDir(t);
    const agent = makeTaskMemoryAgent(tempDir);
    settings.task_memory_embedding_timeout_ms = 25;
    agent.prompter.embedding_model.embed = async () => new Promise(() => {});

    const started = Date.now();
    await agent.task_memory.init();

    assert.ok(Date.now() - started < 1000);
    assert.equal(agent.task_memory.embeddings_disabled, true);
    assert.ok(agent.task_memory.entries.length > 0);
});

test('task memory verification ignores crafting grid slots', (t) => {
    const tempDir = makeTempDir(t);
    const slots = Array(46).fill(null);
    slots[1] = { name: 'oak_planks', count: 4 };
    slots[36] = { name: 'stick', count: 2 };
    const agent = makeTaskMemoryAgent(tempDir, null, {
        bot: {
            inventory: {
                slots,
                items: () => [],
                inventoryStart: 9,
                inventoryEnd: 45,
            },
        },
    });

    assert.equal(agent.task_memory.getInventoryCount('oak_planks'), 0);
    assert.equal(agent.task_memory.getInventoryCount('stick'), 2);
});

function makeTaskMemoryAgent(baseDir, executor = null, overrides = {}) {
    applyTestSettings();
    const modes = {
        state: { unstuck: overrides.initialUnstuck ?? true },
        isOn(name) {
            return !!this.state[name];
        },
        setOn(name, on) {
            this.state[name] = on;
        },
    };
    const agent = {
        name: 'andy',
        chatLines: [],
        prompter: {
            embedding_model: {
                async embed(text) {
                    return embedForTaskMemory(text);
                },
            },
        },
        history: makeHistory(),
        bot: {
            modes,
            chat(message) {
                agent.chatLines.push(message);
            },
            ...(overrides.bot || {}),
        },
        openChat(message) {
            this.chatLines.push(message);
        },
    };
    agent.task_memory = new TaskMemory(agent, {
        baseDir,
        executor: executor || undefined,
        getAllItems: overrides.getAllItems || (() => TEST_ITEMS),
        getItemCraftingRecipes: overrides.getItemCraftingRecipes || ((item) => TEST_RECIPES[item] || null),
        getItemBlockSources: overrides.getItemBlockSources || ((item) => TEST_BLOCK_SOURCES[item] || []),
        getBlockTool: overrides.getBlockTool || ((block) => TEST_BLOCK_TOOLS[block] || null),
        itemRequiresCraftingTable: overrides.itemRequiresCraftingTable || ((item) => TEST_TABLE_ITEMS.has(item)),
        getInventoryCounts: overrides.getInventoryCounts || (() => ({ ...(overrides.inventoryCounts || {}) })),
        breakBlockAt: overrides.breakBlockAt,
        graphmlRuntimeImport: overrides.graphmlRuntimeImport,
        graphmlRuntimePath: overrides.graphmlRuntimePath,
    });
    return agent;
}

function addRunChainEntry(agent, id, instruction, replay_steps, source_player = 'Steve') {
    agent.task_memory.entries.push({
        id,
        instruction,
        instruction_embedding: null,
        source_player,
        observed_steps: [],
        replay_steps,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        replay_count: 0,
        last_score: null,
    });
    agent.task_memory.save();
}

function addStructuredChainEntry(agent, id, instruction, instruction_chain_nodes, source_player = 'Steve') {
    agent.task_memory.entries.push({
        id,
        instruction,
        instruction_embedding: null,
        source_player,
        observed_steps: [],
        replay_steps: instruction_chain_nodes
            .filter(node => node.command)
            .map(node => node.command),
        instruction_chain_nodes,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        replay_count: 0,
        last_score: null,
    });
    agent.task_memory.save();
}

function waterBucketReplaySteps() {
    return [
        '!searchForBlock("any_log", 48)',
        '!collectBlocks("{{selected_log_type}}", 4)',
        '!craftRecipe("{{selected_plank_type}}", 4)',
        '!craftRecipe("crafting_table", 1)',
        '!craftRecipe("stick", 1)',
        '!craftRecipe("wooden_pickaxe", 1)',
        '!searchForBlock("stone", 511)',
        '!collectBlocks("stone", 3)',
        '!craftRecipe("stone_pickaxe", 1)',
        '!collectBlocks("stone", 8)',
        '!craftRecipe("furnace", 1)',
        '!searchForBlock("iron_ore", 511)',
        '!collectBlocks("iron_ore", 3)',
        '!placeHere("furnace")',
        '!smeltItem("raw_iron", 3)',
        '!craftRecipe("bucket", 1)',
        '!goToSurface()',
        '!searchForBlock("water", 48)',
        '!useOn("bucket", "water")',
    ];
}

function makeSurfacePatchTestBot(position = new Vec3(0.5, 66, 0.5)) {
    const blocks = [];
    for (let dx = -2; dx <= 2; dx += 1) {
        for (let dz = -2; dz <= 2; dz += 1) {
            const y = Math.abs(dx) <= 1 && Math.abs(dz) <= 1 ? 65 : 64;
            blocks.push({
                name: 'dirt',
                position: new Vec3(dx, y, dz),
                boundingBox: 'block',
                metadata: 0,
                getProperties: () => ({}),
            });
        }
    }
    const byPosition = new Map(blocks.map(entry => [`${entry.position.x},${entry.position.y},${entry.position.z}`, entry]));
    return {
        output: '',
        entity: {
            position,
            eyeHeight: 1.62,
        },
        game: {
            minY: 60,
            maxY: 72,
        },
        blockAt(pos) {
            const x = Math.floor(pos.x);
            const y = Math.floor(pos.y);
            const z = Math.floor(pos.z);
            return byPosition.get(`${x},${y},${z}`) || {
                name: 'air',
                position: new Vec3(x, y, z),
                boundingBox: 'empty',
                metadata: 0,
                getProperties: () => ({}),
            };
        },
    };
}

function containsLabelSequence(labels, expected) {
    for (let start = 0; start <= labels.length - expected.length; start += 1) {
        if (expected.every((label, offset) => labels[start + offset] === label)) {
            return true;
        }
    }
    return false;
}

function readChainLogFromFolder(baseDir, folder, pattern) {
    const logDir = path.join(baseDir, 'andy', folder);
    const logFile = readdirSync(logDir).find((file) => pattern.test(file));
    assert.ok(logFile);
    return readFileSync(path.join(logDir, logFile), 'utf8');
}

function readChainLog(baseDir, pattern) {
    return readChainLogFromFolder(baseDir, 'debug logs', pattern);
}

function readConciseChainLog(baseDir, pattern) {
    return readChainLogFromFolder(baseDir, 'logs', pattern);
}

function readLatestSleepLog(baseDir) {
    const logDir = path.join(baseDir, 'andy', 'Other Logs');
    const logFile = readdirSync(logDir)
        .filter((file) => /^memory_sleep_.*\.json$/.test(file))
        .sort()
        .at(-1);
    assert.ok(logFile);
    return {
        file: logFile,
        path: path.join(logDir, logFile),
        data: JSON.parse(readFileSync(path.join(logDir, logFile), 'utf8')),
    };
}

function readLatestSleepSignalLog(baseDir) {
    const logDir = path.join(baseDir, 'andy', 'Other Logs');
    const logFile = readdirSync(logDir)
        .filter((file) => /^signal_sleep_log_.*\.txt$/.test(file))
        .sort()
        .at(-1);
    assert.ok(logFile);
    return {
        file: logFile,
        path: path.join(logDir, logFile),
        text: readFileSync(path.join(logDir, logFile), 'utf8'),
    };
}

function portalTemplateTestLines() {
    return readFileSync(path.resolve('bots/andy/functional logs/portal_template.txt'), 'utf8')
        .split(/\r?\n/)
        .map(line => line.trim())
        .filter(line => line.startsWith('ACTION '))
        .map(line => line.replace(/\+/g, ''));
}

function writeGeneratedPortalReplayLog(baseDir, transform = line => line) {
    const logsDir = path.join(baseDir, 'andy', 'functional logs');
    mkdirSync(logsDir, { recursive: true });
    const lines = portalTemplateTestLines().map(transform);
    writeFileSync(path.join(logsDir, 'tempreplay.txt'), `${lines.join('\n')}\n`, 'utf8');
    return lines;
}

function block(name, x, y, z, metadata = 0) {
    return {
        name,
        metadata,
        position: { x, y, z },
        boundingBox: name === 'air' ? 'empty' : 'block',
        getProperties: () => name === 'lava' ? { level: metadata } : {},
    };
}

function makeLavaAnchorBot(blocks, origin = { x: 1, y: 65, z: -4 }) {
    const key = (pos) => `${Math.floor(pos.x)},${Math.floor(pos.y)},${Math.floor(pos.z)}`;
    const map = new Map(blocks.map(item => [key(item.position), item]));
    return {
        entity: { position: { ...origin } },
        blockAt(pos) {
            const normalized = {
                x: Math.floor(pos.x),
                y: Math.floor(pos.y),
                z: Math.floor(pos.z),
            };
            return map.get(key(normalized)) || block('air', normalized.x, normalized.y, normalized.z);
        },
        findBlocks({ matching, maxDistance, count }) {
            const found = [];
            for (const item of map.values()) {
                const dx = item.position.x - origin.x;
                const dy = item.position.y - origin.y;
                const dz = item.position.z - origin.z;
                if (Math.sqrt(dx * dx + dy * dy + dz * dz) > maxDistance) {
                    continue;
                }
                if (matching(item)) {
                    found.push(item.position);
                }
                if (found.length >= count) {
                    break;
                }
            }
            return found;
        },
    };
}

function assertDefaultChainLogTags(logText) {
    const lines = logText.trim().split(/\n/).filter(Boolean);
    assert.ok(lines.length > 0);
    for (const line of lines) {
        const tag = line.trimStart().match(/^\[([^\]]+)\]/)?.[1];
        assert.ok(tag, `malformed chain log line: ${line}`);
        assert.doesNotMatch(tag, /^CHAIN_/);
    }
}

function flintLoopNodes(maxAttempts = 40) {
    return [
        {
            key: 'collect_gravel_once',
            label: 'collect gravel x1',
            type: 'collect',
            category: 'collect',
            command: '!collectBlocks("gravel", 1)',
            internal_skill: 'flint_loop.collect_gravel_once',
            block_to_break: 'gravel',
            verify_item: 'gravel',
            target_item: 'flint',
            required_quantity: 1,
            max_attempts: maxAttempts,
            signal_mode_supported: ['S'],
            success_condition: 'one gravel-breaking attempt completed',
            failure_condition: 'gravel attempt fails or max flint attempts is exceeded',
            blue_edge_target: 'flint_appeared',
            red_edge_target: 'failure',
        },
        {
            key: 'flint_appeared',
            label: 'flint appeared?',
            type: 'verifier',
            category: 'verifier',
            internal_skill: 'flint_loop.verify_flint',
            output_item: 'flint',
            target_item: 'flint',
            required_quantity: 1,
            max_attempts: maxAttempts,
            signal_mode_supported: ['P'],
            success_condition: 'inventory flint >= 1',
            failure_condition: `inventory flint < 1 and attempts < ${maxAttempts}`,
            blue_edge_target: 'craft_flint_and_steel',
            red_edge_target: 'collect_gravel_once',
        },
        {
            key: 'craft_flint_and_steel',
            label: 'craft flint and steel x1',
            type: 'craft',
            category: 'craft',
            command: '!craftRecipe("flint_and_steel", 1)',
            output_item: 'flint_and_steel',
            target_item: 'flint_and_steel',
            required_quantity: 1,
            signal_mode_supported: ['P', 'S'],
            success_condition: 'inventory flint_and_steel >= 1',
            failure_condition: 'craft failed',
            blue_edge_target: null,
            red_edge_target: 'failure',
        },
    ];
}

function makeHandleMessageAgent(taskMemoryResult, promptResponse = '') {
    applyTestSettings();
    const history = makeHistory();
    let promptCalled = false;
    let ensureCalled = false;
    const fakeAgent = {
        name: 'andy',
        last_sender: null,
        shut_up: false,
        actions: { currentActionLabel: 'idle' },
        bot: {
            modes: {
                flushBehaviorLog() {
                    return '';
                },
            },
        },
        history,
        self_prompter: {
            isActive() {
                return false;
            },
            shouldInterrupt() {
                return false;
            },
            handleUserPromptedCmd() {},
            isStopped() {
                return true;
            },
        },
        task_memory: {
            started: null,
            startTask(source, message) {
                this.started = { source, message };
            },
            async tryReplay() {
                return taskMemoryResult;
            },
        },
        prompter: {
            async promptConvo() {
                promptCalled = true;
                return promptResponse;
            },
        },
        routeResponse() {},
        openChat() {},
        async ensureDefaultGameMode() {
            ensureCalled = true;
        },
        async checkTaskDone() {},
    };
    return {
        fakeAgent,
        history,
        promptWasCalled: () => promptCalled,
        ensureWasCalled: () => ensureCalled,
    };
}

test('task memories save and load with replay steps preserved', async (t) => {
    const tempDir = makeTempDir(t);
    const agent = makeTaskMemoryAgent(tempDir);

    await agent.task_memory.init();
    agent.task_memory.startTask('Piderise', 'collect dirt and give it to me');
    agent.task_memory.recordCommandExecution('!collectBlocks("dirt", 4)', 'Collected 4 dirt.', true);
    agent.task_memory.recordCommandExecution('!givePlayer("Piderise", "dirt", 4)', 'Piderise received dirt.', true);

    const saveMessage = await agent.task_memory.saveActiveTaskMemory();
    assert.match(saveMessage, /Saved task memory/);

    const taskMemoryFile = path.join(tempDir, 'andy', 'task_memories.json');
    assert.equal(existsSync(taskMemoryFile), true);

    const data = JSON.parse(readFileSync(taskMemoryFile, 'utf8'));
    const savedEntry = data.entries.find(entry => entry.instruction === 'collect dirt and give it to me');
    assert.ok(savedEntry);
    assert.deepEqual(savedEntry.replay_steps, [
        '!collectBlocks("dirt", 4)',
        `!givePlayer("${CURRENT_SENDER_PLACEHOLDER}", "dirt", 4)`,
    ]);
    assert.ok(Array.isArray(data.neurons));

    const reloadedAgent = makeTaskMemoryAgent(tempDir);
    await reloadedAgent.task_memory.init();
    const reloaded = reloadedAgent.task_memory.entries.find(entry => entry.instruction === 'collect dirt and give it to me');
    assert.ok(reloaded);
    assert.equal(Array.isArray(reloaded.instruction_embedding), true);
    assert.equal(reloaded.observed_steps[1].command, '!givePlayer("Piderise", "dirt", 4)');
    assert.ok(reloaded.connections.includes('motif:handoff_requester'));
});

test('seed memories include wooden sword, stone shovel, lava-pool portal, and construct Nether portal goals', async (t) => {
    const tempDir = makeTempDir(t);
    const agent = makeTaskMemoryAgent(tempDir);

    await agent.task_memory.init();

    const woodMatch = await agent.task_memory.getBestMatch('bring me a wood sword');
    assert.ok(woodMatch);
    assert.equal(woodMatch.entry.id, SEED_MEMORY_ID);
    assert.equal(agent.task_memory.isStrongEnoughMatch(woodMatch), true);
    assert.equal(woodMatch.entry.replay_steps[0], '!searchForBlock("any_log", 48)');
    assert.equal(woodMatch.entry.replay_steps[1], '!collectBlocks("{{selected_log_type}}", 3)');

    const anchorMatch = await agent.task_memory.getBestMatch('find portal lava anchor');
    assert.ok(anchorMatch);
    assert.equal(anchorMatch.entry.id, FIND_PORTAL_ANCHOR_MEMORY_ID);
    assert.equal(anchorMatch.entry.instruction_chain_nodes[0].label, 'go to surface');
    assert.ok(anchorMatch.entry.instruction_chain_nodes.some(node => node.label === 'search lava'));
    assert.ok(anchorMatch.entry.instruction_chain_nodes.some(node => node.label === 'locate the anchor'));
    assert.ok(anchorMatch.entry.replay_steps.includes('!goToSurface()'));
    assert.ok(anchorMatch.entry.replay_steps.includes('!searchForBlock("lava", 48)'));
    assert.ok(anchorMatch.entry.replay_steps.includes('!moveAway(32)'));
    assert.equal(anchorMatch.entry.replay_steps.includes('!searchForBlock("lava", 511)'), false);
    const lavaSearchNode = anchorMatch.entry.instruction_chain_nodes.find(node => node.label === 'search lava');
    const lavaRetryNode = anchorMatch.entry.instruction_chain_nodes.find(node => node.label === 'move across surface/search again');
    assert.equal(lavaSearchNode.max_attempts, null);
    assert.equal(lavaSearchNode.red_edge_target, 'move_search_again');
    assert.equal(lavaRetryNode.blue_edge_target, 'go_to_surface');
    const anchorOutputNode = anchorMatch.entry.instruction_chain_nodes.find(node => node.key === 'store_portal_anchor_output');
    assert.equal(anchorOutputNode.type, 'information-output');
    assert.equal(anchorOutputNode.category, 'information');
    assert.deepEqual(anchorMatch.entry.information_edges, [{
        source_chain_id: FIND_PORTAL_ANCHOR_MEMORY_ID,
        source_node_key: 'store_portal_anchor_output',
        target_chain_id: PORTAL_REPLAY_MEMORY_ID,
        target_node_key: 'line_001',
        type: 'information-reference',
        label: 'portal anchor information',
        information_keys: ['portal_anchor_pin', 'portal_anchor_rot'],
    }]);

    const findLavaMatch = await agent.task_memory.getBestMatch('FindLava');
    assert.ok(findLavaMatch);
    assert.equal(findLavaMatch.entry.id, FIND_LAVA_MEMORY_ID);
    assert.deepEqual(
        findLavaMatch.entry.instruction_chain_nodes.map(node => node.key),
        ['search_lava', 'move_search_again'],
    );
    assert.equal(findLavaMatch.entry.instruction_chain_nodes[0].internal_skill, 'lava_anchor.search_lava');
    assert.equal(findLavaMatch.entry.instruction_chain_nodes[0].max_attempts, null);
    assert.equal(findLavaMatch.entry.instruction_chain_nodes[0].blue_edge_target, null);
    assert.equal(findLavaMatch.entry.instruction_chain_nodes[0].red_edge_target, 'move_search_again');
    assert.equal(findLavaMatch.entry.instruction_chain_nodes[1].blue_edge_target, 'search_lava');

    const portalMatch = await agent.task_memory.getBestMatch('build nether portal from lava pool');
    assert.ok(portalMatch);
    assert.equal(portalMatch.entry.id, PORTAL_SEED_MEMORY_ID);
    assert.equal(agent.task_memory.isStrongEnoughMatch(portalMatch), true);
    assert.deepEqual(portalMatch.entry.replay_steps, [
        '!runChain("find portal lava anchor")',
        '!rotatifyPortalLogFromAnchor("portal_template_conditional.txt", "tempreplay.txt")',
        '!replayLog("tempreplay.txt", "failStop=true,endLine=14")',
        '!replayLog("tempreplay.txt", "failStop=true,startLine=15")',
        '!verifyNetherPortalNearAnchor()',
    ]);
    const portalNodes = agent.task_memory.buildEntryChainNodes(portalMatch.entry);
    const replayNode = portalNodes.find(node => node.label === 'replay portal Actions 1-3');
    assert.ok(replayNode);
    assert.equal(replayNode.executable, true);
    assert.deepEqual(replayNode.executable_commands, ['!replayLog("tempreplay.txt", "failStop=true,endLine=14")']);
    assert.equal(replayNode.display_chain_reference, PORTAL_REPLAY_MEMORY_ID);
    const waterVerifier = portalNodes.find(node => node.label === 'verify water flowed after portal Action 3');
    assert.equal(waterVerifier.internal_skill, 'portal_replay.verify_water_flow');
    assert.equal(waterVerifier.failure_edge_target.endsWith(':break_action_003_cobblestone'), true);
    assert.ok(portalMatch.entry.connections.includes('workflow:nether_portal_casting'));
    assert.ok(portalMatch.entry.connections.includes('concept:nether_portal'));

    const replayChainMatch = agent.task_memory.resolveChainEntry('replay portal template action chain');
    assert.ok(replayChainMatch.entry);
    assert.equal(replayChainMatch.entry.id, PORTAL_REPLAY_MEMORY_ID);
    assert.equal(replayChainMatch.entry.display_only, true);
    assert.equal(replayChainMatch.entry.instruction_chain_nodes.length, 53);
    assert.equal(replayChainMatch.entry.instruction_chain_nodes.filter(node => node.type === 'action-condition').length, 20);
    assert.equal(replayChainMatch.entry.instruction_chain_nodes.filter(node => node.type === 'action').length, 33);
    assert.equal(replayChainMatch.entry.instruction_chain_nodes.filter(node => /command=!collectLava1\(\)/.test(node.action_lines[0])).length, 8);
    assert.equal(replayChainMatch.entry.instruction_chain_nodes[0].visual_role, 'action-line');
    assert.equal(replayChainMatch.entry.instruction_chain_nodes[0].visual_shape, 'backward-triangle');
    assert.equal(replayChainMatch.entry.instruction_chain_nodes.find(node => /block=cobblestone/.test(node.action_lines[0])).type, 'action-condition');

    const shovelMatch = agent.task_memory.resolveChainEntry('craft a stone shovel');
    assert.ok(shovelMatch.entry);
    assert.equal(shovelMatch.entry.id, STONE_SHOVEL_MEMORY_ID);
    assert.ok(shovelMatch.entry.instruction_chain_nodes.some(node => node.label === 'craft stone shovel x1'));
    assert.ok(shovelMatch.entry.replay_steps.includes('!craftRecipe("stone_shovel", 1)'));

    const craftingTableMatch = agent.task_memory.resolveChainEntry('craft crafting table');
    assert.ok(craftingTableMatch.entry);
    assert.equal(craftingTableMatch.entry.id, CRAFTING_TABLE_MEMORY_ID);
    assert.deepEqual(craftingTableMatch.entry.instruction_chain_nodes.map(node => node.label), [
        'search any usable log',
        'collect logs x1',
        'craft planks x4',
        'craft crafting table x1',
    ]);
    assert.deepEqual(craftingTableMatch.entry.replay_steps, [
        '!searchForBlock("any_log", 48)',
        '!collectBlocks("{{selected_log_type}}", 1)',
        '!craftRecipe("{{selected_plank_type}}", 4)',
        '!craftRecipe("crafting_table", 1)',
    ]);
    assert.equal(agent.task_memory.resolveChainEntry('make crafting table').entry.id, CRAFTING_TABLE_MEMORY_ID);
    assert.equal(agent.task_memory.resolveChainEntry('acquire crafting table').entry.id, CRAFTING_TABLE_MEMORY_ID);

    const constructMatch = await agent.task_memory.getBestMatch('build nether portal from scratch');
    assert.ok(constructMatch);
    assert.equal(constructMatch.entry.id, CONSTRUCT_NETHER_PORTAL_MEMORY_ID);
    assert.equal(agent.task_memory.isStrongEnoughMatch(constructMatch), true);
    assert.deepEqual(constructMatch.entry.replay_steps, [
        '!runChain("craft a water bucket")',
        '!runChain("acquire flint and steel")',
        '!collectBlocks("dirt", 20)',
        '!runChain("GOAL build_nether_portal_from_lava_pool")',
    ]);
    assert.equal(agent.task_memory.resolveChainEntry('make nether portal').entry.id, CONSTRUCT_NETHER_PORTAL_MEMORY_ID);
    assert.equal(agent.task_memory.resolveChainEntry('GOAL construct_nether_portal').entry.id, CONSTRUCT_NETHER_PORTAL_MEMORY_ID);

    const flintMatch = agent.task_memory.resolveChainEntry('acquire flint and steel');
    assert.ok(flintMatch.entry);
    assert.equal(flintMatch.entry.id, FLINT_AND_STEEL_MEMORY_ID);
    assert.equal(flintMatch.entry.replay_steps.includes('!collectBlocks("gravel", 40)'), false);
    assert.ok(flintMatch.entry.replay_steps.includes('!runChain("craft a stone shovel")'));
    assert.ok(flintMatch.entry.replay_steps.includes('!goToSurface()'));
    assert.ok(flintMatch.entry.replay_steps.includes('!searchForBlock("gravel", 48)'));
    assert.ok(flintMatch.entry.replay_steps.includes('!moveAway(24)'));
    assert.equal(flintMatch.entry.replay_steps.includes('!searchForBlock("gravel", 511)'), false);
    const shovelNode = flintMatch.entry.instruction_chain_nodes.find(node => node.label === 'craft a stone shovel');
    const surfaceNode = flintMatch.entry.instruction_chain_nodes.find(node => node.label === 'go to surface for gravel');
    const searchGravelNode = flintMatch.entry.instruction_chain_nodes.find(node => node.label === 'search gravel');
    assert.ok(shovelNode);
    assert.ok(surfaceNode);
    assert.ok(searchGravelNode);
    assert.ok(flintMatch.entry.instruction_chain_nodes.indexOf(shovelNode) < flintMatch.entry.instruction_chain_nodes.indexOf(surfaceNode));
    assert.ok(flintMatch.entry.instruction_chain_nodes.indexOf(surfaceNode) < flintMatch.entry.instruction_chain_nodes.indexOf(searchGravelNode));
    assert.equal(searchGravelNode.command, '!searchForBlock("gravel", 48)');
    assert.equal(searchGravelNode.max_attempts, 10);
    assert.equal(searchGravelNode.red_edge_target, 'move_search_gravel_again');
    const retryNode = flintMatch.entry.instruction_chain_nodes.find(node => node.label === 'move/search gravel again');
    assert.equal(retryNode.command, '!moveAway(24)');
    assert.equal(retryNode.blue_edge_target, 'go_to_surface_for_gravel');
    assert.ok(flintMatch.entry.instruction_chain_nodes.some(node => node.label === 'collect gravel x1'));
    const verifier = flintMatch.entry.instruction_chain_nodes.find(node => node.label === 'flint appeared?');
    assert.ok(verifier);
    assert.equal(verifier.blue_edge_target, 'craft_flint_and_steel');
    assert.equal(verifier.red_edge_target, 'collect_gravel_once');
    assert.equal(verifier.max_attempts, 40);
});

test('semantic activation prefers a stone-tool chain even when wording is broad', async (t) => {
    const tempDir = makeTempDir(t);
    const agent = makeTaskMemoryAgent(tempDir);

    await agent.task_memory.init();
    agent.task_memory.entries.push({
        id: 'stone-axe-memory',
        instruction: 'get me a stone axe',
        instruction_embedding: null,
        source_player: CURRENT_SENDER_PLACEHOLDER,
        observed_steps: [],
        replay_steps: [
            '!collectBlocks("stone", 3)',
            '!craftRecipe("stone_axe", 1)',
            `!givePlayer("${CURRENT_SENDER_PLACEHOLDER}", "stone_axe", 1)`,
        ],
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        replay_count: 0,
        last_score: null,
    });
    agent.task_memory.save();

    const match = await agent.task_memory.getBestMatch('fetch me a stone tool');
    assert.ok(match);
    assert.equal(match.entry.id, 'stone-axe-memory');
    assert.ok((match.semantic_score || 0) > (match.word_overlap_score || 0));
    assert.ok((match.semantic_direct_hits || []).includes('concept:get_tool'));
    assert.ok((match.semantic_hits || []).includes('material:stone'));
    assert.equal(agent.task_memory.isStrongEnoughMatch(match), true);
});

test('neurons connect the wooden-sword memory to shared sword crafting motifs', async (t) => {
    const tempDir = makeTempDir(t);
    const agent = makeTaskMemoryAgent(tempDir);

    await agent.task_memory.init();

    const swordNeuron = agent.task_memory.neurons.find(neuron => neuron.id === 'family:sword');
    assert.ok(swordNeuron);
    assert.ok(swordNeuron.connections.includes('motif:crafting_table'));
    assert.ok(swordNeuron.connections.includes('motif:stick_support'));
    assert.ok(swordNeuron.connections.includes('motif:handoff_requester'));
});

test('iron sword memories contribute a smelting motif without requiring delivery logistics', async (t) => {
    const tempDir = makeTempDir(t);
    const agent = makeTaskMemoryAgent(tempDir);

    await agent.task_memory.init();
    agent.task_memory.entries.push({
        id: 'iron-sword-test',
        instruction: 'get me an iron sword',
        instruction_embedding: null,
        source_player: CURRENT_SENDER_PLACEHOLDER,
        observed_steps: [],
        replay_steps: [
            '!searchForBlock("any_log", 48)',
            '!collectBlocks("{{selected_log_type}}", 5)',
            '!craftRecipe("{{selected_plank_type}}", 3)',
            '!craftRecipe("crafting_table", 1)',
            '!craftRecipe("stick", 2)',
            '!craftRecipe("wooden_pickaxe", 1)',
            '!searchForBlock("stone", 511)',
            '!collectBlocks("stone", 3)',
            '!craftRecipe("stone_pickaxe", 1)',
            '!collectBlocks("stone", 8)',
            '!craftRecipe("furnace", 1)',
            '!searchForBlock("iron_ore", 511)',
            '!collectBlocks("iron_ore", 2)',
            '!placeHere("furnace")',
            '!smeltItem("raw_iron", 2)',
            '!craftRecipe("iron_sword", 1)',
        ],
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        replay_count: 0,
        last_score: null,
    });
    agent.task_memory.save();

    const ironSwordEntry = agent.task_memory.entries.find(entry => entry.id === 'iron-sword-test');
    assert.ok(ironSwordEntry.connections.includes('motif:smelting'));
    assert.equal(ironSwordEntry.connections.includes('motif:handoff_requester'), false);

    const swordNeuron = agent.task_memory.neurons.find(neuron => neuron.id === 'family:sword');
    assert.ok(swordNeuron);
    assert.ok(swordNeuron.connections.includes('motif:smelting'));
});

test('source selection treats raw_iron as the iron ore collection product', async (t) => {
    const tempDir = makeTempDir(t);
    const agent = makeTaskMemoryAgent(tempDir);

    await agent.task_memory.init();

    assert.equal(agent.task_memory.selectSourceBlock('raw_iron', null), 'iron_ore');
});

test('water bucket memories resolve the filled bucket item and connect liquid collection motifs', async (t) => {
    const tempDir = makeTempDir(t);
    const agent = makeTaskMemoryAgent(tempDir);

    await agent.task_memory.init();
    agent.task_memory.entries.push({
        id: 'water-bucket-test',
        instruction: 'craft a water bucket',
        instruction_embedding: null,
        source_player: CURRENT_SENDER_PLACEHOLDER,
        observed_steps: [],
        replay_steps: [
            '!searchForBlock("any_log", 48)',
            '!collectBlocks("{{selected_log_type}}", 4)',
            '!craftRecipe("{{selected_plank_type}}", 4)',
            '!craftRecipe("crafting_table", 1)',
            '!craftRecipe("stick", 1)',
            '!craftRecipe("wooden_pickaxe", 1)',
            '!searchForBlock("stone", 511)',
            '!collectBlocks("stone", 3)',
            '!craftRecipe("stone_pickaxe", 1)',
            '!collectBlocks("stone", 8)',
            '!craftRecipe("furnace", 1)',
            '!searchForBlock("iron_ore", 511)',
            '!collectBlocks("iron_ore", 3)',
            '!placeHere("furnace")',
            '!smeltItem("raw_iron", 3)',
            '!craftRecipe("bucket", 1)',
            '!goToSurface()',
            '!searchForBlock("water", 48)',
            '!useOn("bucket", "water")',
        ],
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        replay_count: 0,
        last_score: null,
    });
    agent.task_memory.ensureWaterBucketSurfaceStep();
    agent.task_memory.save();

    const waterEntry = agent.task_memory.entries.find(entry => entry.id === 'water-bucket-test');
    assert.equal(waterEntry.target_item, 'water_bucket');
    assert.ok(waterEntry.replay_steps.includes('!searchForBlock("water", 48)'));
    assert.equal(waterEntry.replay_steps.includes('!searchForBlock("water", 511)'), false);
    assert.ok(waterEntry.replay_steps.includes('!moveAway(32)'));
    const waterSearchNode = waterEntry.instruction_chain_nodes.find(node => node.label === 'search water');
    const waterRetryNode = waterEntry.instruction_chain_nodes.find(node => node.label === 'move across surface/search water again');
    assert.ok(waterSearchNode);
    assert.equal(waterSearchNode.command, '!searchForBlock("water", 48)');
    assert.equal(waterSearchNode.max_attempts, 10);
    assert.equal(waterSearchNode.red_edge_target, 'move_search_water_again');
    assert.ok(waterRetryNode);
    assert.equal(waterRetryNode.command, '!moveAway(32)');
    assert.equal(waterRetryNode.blue_edge_target, 'go_to_surface');
    assert.ok(waterEntry.connections.includes('motif:smelting'));
    assert.ok(waterEntry.connections.includes('motif:liquid_collection'));
    assert.equal(waterEntry.connections.includes('motif:handoff_requester'), false);

    const waterNeuron = agent.task_memory.neurons.find(neuron => neuron.id === 'item:water_bucket');
    assert.ok(waterNeuron);
    assert.ok(waterNeuron.connections.includes('motif:liquid_collection'));
});

test('replay executes the stored chain in order and substitutes the current sender', async (t) => {
    const tempDir = makeTempDir(t);
    const executed = [];
    const agent = makeTaskMemoryAgent(tempDir, async (_, command) => {
        executed.push(command);
        if (command.includes('wooden_sword')) {
            return 'Successfully crafted wooden_sword, you now have 1 wooden_sword.';
        }
        if (command.includes('givePlayer')) {
            return 'Steve received wooden_sword.';
        }
        if (command === '!searchForBlock("any_log", 48)') {
            return 'Selected log type oak_log at [1,2,3] from minecraft:logs; binding selected_log_type=oak_log selected_plank_type=oak_planks selected_cluster_id=oak_log@[1,2,3]. Found non-destructive path.';
        }
        return 'Found non-destructive path. You have reached at 1, 2, 3.';
    });

    await agent.task_memory.init();
    agent.task_memory.startTask('Steve', 'get me a wooden sword');

    const result = await agent.task_memory.tryReplay('Steve', 'get me a wooden sword');
    assert.equal(result.completed, true);
    assert.equal(agent.bot.modes.isOn('unstuck'), true);
    assert.deepEqual(executed, [
        '!searchForBlock("any_log", 48)',
        '!collectBlocks("oak_log", 3)',
        '!craftRecipe("oak_planks", 2)',
        '!craftRecipe("crafting_table", 1)',
        '!craftRecipe("stick", 1)',
        '!craftRecipe("wooden_sword", 1)',
        '!givePlayer("Steve", "wooden_sword", 1)',
    ]);
});

test('connected replay derives a stone sword from the wooden-sword family instead of replaying wood literally', async (t) => {
    const tempDir = makeTempDir(t);
    const executed = [];
    const agent = makeTaskMemoryAgent(tempDir, async (_, command) => {
        executed.push(command);
        if (command === '!searchForBlock("any_log", 48)') {
            return 'Selected log type oak_log at [1,2,3] from minecraft:logs; binding selected_log_type=oak_log selected_plank_type=oak_planks selected_cluster_id=oak_log@[1,2,3]. Found non-destructive path.';
        }
        if (command.startsWith('!searchForBlock')) {
            return 'Found non-destructive path. You have reached at 1, 2, 3.';
        }
        if (command.startsWith('!collectBlocks')) {
            return `Collected ${command.includes('"oak_log"') ? 3 : 2} ${command.includes('"oak_log"') ? 'oak_log' : 'stone'}.`;
        }
        if (command.includes('"stone_sword"')) {
            return 'Successfully crafted stone_sword, you now have 1 stone_sword.';
        }
        if (command.includes('givePlayer')) {
            return 'Steve received stone_sword.';
        }
        return 'Successfully crafted an intermediate item.';
    });

    await agent.task_memory.init();
    agent.task_memory.startTask('Steve', 'get me a stone sword');

    const result = await agent.task_memory.tryReplay('Steve', 'get me a stone sword');
    assert.equal(result.completed, true);
    assert.equal(agent.bot.modes.isOn('unstuck'), true);
    assert.ok(executed.includes('!craftRecipe("stone_sword", 1)'));
    assert.ok(executed.includes('!givePlayer("Steve", "stone_sword", 1)'));
    assert.ok(executed.includes('!craftRecipe("crafting_table", 1)'));
    assert.ok(executed.includes('!craftRecipe("stick", 1)'));
    assert.ok(executed.some(command => command.startsWith('!collectBlocks("oak_log"')));
    assert.ok(executed.some(command => command.startsWith('!collectBlocks("stone"')));
    assert.equal(executed.some(command => command.includes('"wooden_sword"')), false);
});

test('family-linked neurons can unlock connected replay even when embedding similarity is below the base threshold', async (t) => {
    const tempDir = makeTempDir(t);
    const executed = [];
    const agent = makeTaskMemoryAgent(tempDir, async (_, command) => {
        executed.push(command);
        if (command === '!searchForBlock("any_log", 48)') {
            return 'Selected log type oak_log at [1,2,3] from minecraft:logs; binding selected_log_type=oak_log selected_plank_type=oak_planks selected_cluster_id=oak_log@[1,2,3]. Found non-destructive path.';
        }
        if (command.startsWith('!searchForBlock')) {
            return 'Found non-destructive path. You have reached at 1, 2, 3.';
        }
        if (command.startsWith('!collectBlocks')) {
            return `Collected ${command.includes('"oak_log"') ? 3 : 2} ${command.includes('"oak_log"') ? 'oak_log' : 'stone'}.`;
        }
        if (command.includes('"stone_sword"')) {
            return 'Successfully crafted stone_sword, you now have 1 stone_sword.';
        }
        if (command.includes('givePlayer')) {
            return 'Steve received stone_sword.';
        }
        return 'Successfully crafted an intermediate item.';
    });
    agent.prompter.embedding_model.embed = async (text) => {
        const lower = text.toLowerCase();
        return [
            lower.includes('wood') || lower.includes('oak') || lower.includes('wooden') ? 1 : 0,
            lower.includes('sword') ? 1 : 0,
            0,
        ];
    };

    await agent.task_memory.init();

    const match = await agent.task_memory.getBestMatch('get me a stone sword');
    assert.ok(match);
    assert.equal(match.family_match, true);
    assert.ok(match.embedding_score < settings.task_memory_similarity_threshold);
    assert.equal(agent.task_memory.isStrongEnoughMatch(match), true);

    const result = await agent.task_memory.tryReplay('Steve', 'get me a stone sword');
    assert.equal(result.completed, true);
    assert.ok(executed.includes('!craftRecipe("stone_sword", 1)'));
    assert.ok(executed.includes('!givePlayer("Steve", "stone_sword", 1)'));
});

test('handoff feedback with an eventual delivery failure is treated as a failed replay step', async (t) => {
    const tempDir = makeTempDir(t);
    const agent = makeTaskMemoryAgent(tempDir);

    await agent.task_memory.init();

    const failedHandoff = [
        'Found non-destructive path.',
        'You have reached Piderise.',
        'Discarded 1 stone_sword.',
        'Failed to give stone_sword to Piderise, it was never received.',
    ].join('\n');

    assert.equal(agent.task_memory.isSuccessfulFeedback(failedHandoff), false);
});

test('replay aborts on the first failing step', async (t) => {
    const tempDir = makeTempDir(t);
    const executed = [];
    const agent = makeTaskMemoryAgent(tempDir, async (_, command) => {
        executed.push(command);
        if (command === '!searchForBlock("any_log", 48)') {
            return 'Selected log type oak_log at [1,2,3] from minecraft:logs; binding selected_log_type=oak_log selected_plank_type=oak_planks selected_cluster_id=oak_log@[1,2,3]. Found non-destructive path.';
        }
        if (command === '!collectBlocks("oak_log", 3)') {
            return 'Could not collect oak_log.';
        }
        return 'Found non-destructive path. You have reached at 1, 2, 3.';
    });

    await agent.task_memory.init();
    agent.task_memory.startTask('Steve', 'get me a wooden sword');

    const result = await agent.task_memory.tryReplay('Steve', 'get me a wooden sword');
    assert.equal(result.completed, false);
    assert.equal(agent.bot.modes.isOn('unstuck'), true);
    assert.deepEqual(executed, [
        '!searchForBlock("any_log", 48)',
        '!collectBlocks("oak_log", 3)',
    ]);
});

test('saveActiveTaskMemory requires an active task with recorded steps', async (t) => {
    const tempDir = makeTempDir(t);
    const agent = makeTaskMemoryAgent(tempDir);

    await agent.task_memory.init();
    assert.equal(await agent.task_memory.saveActiveTaskMemory(), 'No active task memory to save.');

    agent.task_memory.startTask('Piderise', 'say hello');
    assert.equal(
        await agent.task_memory.saveActiveTaskMemory(),
        'Current task has no recorded command steps to save.',
    );
});

test('execution-layer recording captures direct forced commands during an active task', async (t) => {
    const tempDir = makeTempDir(t);
    const agent = makeTaskMemoryAgent(tempDir);
    let cleared = false;

    agent.history.clear = () => {
        cleared = true;
    };

    await agent.task_memory.init();
    agent.task_memory.startTask('Piderise', 'reset your chat');

    const response = await executeCommand(agent, '!clearChat');
    assert.equal(cleared, true);
    assert.match(response, /chat history was cleared/);
    assert.equal(agent.task_memory.active_task.observed_steps.length, 1);
    assert.equal(agent.task_memory.active_task.observed_steps[0].command, '!clearChat');
});

test('manual start command opens a direct-command task recorder without polluting replay steps', async (t) => {
    const tempDir = makeTempDir(t);
    const agent = makeTaskMemoryAgent(tempDir);

    await agent.task_memory.init();

    const startResponse = await executeCommand(agent, '!startTaskMemory("get me a stone axe", "Piderise")');
    assert.match(startResponse, /Started task memory recording/);
    assert.equal(agent.task_memory.active_task.instruction, 'get me a stone axe');
    assert.equal(agent.task_memory.active_task.source_player, 'Piderise');
    assert.equal(agent.task_memory.active_task.observed_steps.length, 0);

    await executeCommand(agent, '!clearChat');
    const saveResponse = await agent.task_memory.saveActiveTaskMemory();
    assert.match(saveResponse, /Saved task memory/);

    const saved = agent.task_memory.entries.find(entry => entry.instruction === 'get me a stone axe');
    assert.ok(saved);
    assert.equal(saved.replay_steps.some(step => step.startsWith('!startTaskMemory')), false);
});

test('saveActiveTaskMemory captures a coordinate anchor from placement-oriented replay steps', async (t) => {
    const tempDir = makeTempDir(t);
    const agent = makeTaskMemoryAgent(tempDir);

    await agent.task_memory.init();
    agent.task_memory.startTask('ADMIN', 'replicate portal casting');
    agent.task_memory.recordCommandExecution(
        '!newAction("move through 8,-60,-3 then place dirt supports at 11,-60,-4 and 11,-59,-4 and place water at 10,-61,-3")',
        'Action output:\nSequence attempted.',
        true,
    );

    const saveResponse = await agent.task_memory.saveActiveTaskMemory();
    assert.match(saveResponse, /Saved task memory/);

    const saved = agent.task_memory.entries.find(entry => entry.instruction === 'replicate portal casting');
    assert.deepEqual(saved.coordinate_anchor, { x: 11, y: -60, z: -4 });
});

test('replay shifts coordinate-bearing task memories relative to a requested anchor', async (t) => {
    const tempDir = makeTempDir(t);
    const executed = [];
    const agent = makeTaskMemoryAgent(tempDir, async (_, command) => {
        executed.push(command);
        return 'Action output:\nSequence attempted.';
    });

    await agent.task_memory.init();
    agent.task_memory.entries.push({
        id: 'portal-relative-test',
        instruction: 'replicate Piderise lava-water nether portal casting sequence at this lava pool',
        instruction_embedding: null,
        source_player: 'ADMIN',
        observed_steps: [],
        replay_steps: [
            '!newAction("Learn Piderise recent portal casting sequence at this exact lava pool in survival mode with cheat off. Start near the current position around 8,-60,-3 and recreate these observed actions: place dirt supports at 11,-60,-4 and 11,-59,-4 and place water at 10,-61,-3 and place lava at 8,-61,-2 and 10,-61,0.")',
            '!moveAway(6)',
            '!stop',
        ],
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        replay_count: 0,
        last_score: null,
    });
    agent.task_memory.save();

    const result = await agent.task_memory.tryReplay(
        'ADMIN',
        'have andy try it again at the nether portal, but instead the first dirt block should be placed at 7,-61,-1',
    );

    assert.equal(result.completed, true);
    assert.equal(executed.length, 3);
    assert.match(executed[0], /around 4, -61, 0/);
    assert.match(executed[0], /place dirt supports at 7, -61, -1 and 7, -60, -1/);
    assert.match(executed[0], /place water at 6, -62, 0/);
    assert.match(executed[0], /place lava at 4, -62, 1 and 6, -62, 3/);
    assert.equal(executed[1], '!moveAway(6)');
    assert.equal(executed[2], '!stop');
});

test('inspectChain prints ordered nodes and executable payloads', async (t) => {
    const tempDir = makeTempDir(t);
    const agent = makeTaskMemoryAgent(tempDir);

    await agent.task_memory.init();
    agent.task_memory.entries.push({
        id: 'inspect-chain-test',
        instruction: 'inspect stone macro',
        instruction_embedding: null,
        source_player: 'Piderise',
        observed_steps: [],
        replay_steps: [
            '!collectBlocks("stone", 2)',
            '!craftRecipe("stone_sword", 1)',
        ],
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        replay_count: 0,
        last_score: null,
    });
    agent.task_memory.save();

    const output = await executeCommand(agent, '!inspectChain("inspect stone macro")');
    assert.match(output, /\[CHAIN\] instruction: inspect stone macro/);
    assert.match(output, /collect stone x2/);
    assert.match(output, /commands=!collectBlocks\("stone", 2\)/);
    assert.match(output, /block_to_break=stone verify_item=cobblestone target_count=2 pure_command=!collectBlocks\("stone", 1\) success_condition=inventory cobblestone gained >= 2/);
    assert.match(output, /craft stone sword x1/);
    assert.match(output, /commands=!craftRecipe\("stone_sword", 1\)/);
});

test('inspectChain shows construct nether portal coordinator order', async (t) => {
    const tempDir = makeTempDir(t);
    const agent = makeTaskMemoryAgent(tempDir);

    await agent.task_memory.init();

    const output = await executeCommand(agent, '!inspectChain("construct nether portal")');

    assert.match(output, /\[CHAIN\] instruction: construct nether portal/);
    assert.match(output, /construct nether portal type=instruction/);
    assert.match(output, /craft a water bucket type=instruction/);
    assert.match(output, /commands=!runChain\("craft a water bucket"\)/);
    assert.doesNotMatch(output, /acquire water bucket type=verifier/);
    assert.match(output, /acquire flint and steel type=verifier/);
    assert.match(output, /commands=!runChain\("acquire flint and steel"\)/);
    assert.match(output, /collect dirt x20 type=collect/);
    assert.match(output, /commands=!collectBlocks\("dirt", 20\)/);
    assert.match(output, /success_condition=inventory dirt >= 20/);
    assert.match(output, /build nether portal from lava pool type=instruction/);
    assert.match(output, /commands=!runChain\("GOAL build_nether_portal_from_lava_pool"\)/);
});

test('inspectChain shows flint-and-steel verifier loop instead of collect gravel x40', async (t) => {
    const tempDir = makeTempDir(t);
    const agent = makeTaskMemoryAgent(tempDir);

    await agent.task_memory.init();

    const output = await executeCommand(agent, '!inspectChain("acquire flint and steel")');

    assert.match(output, /\[CHAIN\] instruction: acquire flint and steel/);
    assert.match(output, /craft a stone shovel type=instruction/);
    assert.ok(output.indexOf('craft a stone shovel type=instruction') < output.indexOf('search gravel type=search'));
    assert.match(output, /collect gravel x1 type=collect/);
    assert.match(output, /flint appeared\? type=verifier/);
    assert.match(output, /craft flint and steel x1 type=craft/);
    assert.match(output, /max_attempts=40/);
    assert.doesNotMatch(output, /collect gravel x40/);
    assert.equal(agent.task_memory.entries.find(entry => entry.id === FLINT_AND_STEEL_MEMORY_ID).replay_steps.includes('!collectBlocks("gravel", 40)'), false);
});

test('inspectChain shows reusable craft crafting table chain order', async (t) => {
    const tempDir = makeTempDir(t);
    const agent = makeTaskMemoryAgent(tempDir);

    await agent.task_memory.init();

    const output = await executeCommand(agent, '!inspectChain("craft crafting table")');

    assert.match(output, /\[CHAIN\] instruction: craft crafting table/);
    assert.match(output, /craft crafting table type=instruction/);
    assert.match(output, /search any usable log type=search/);
    assert.match(output, /commands=!searchForBlock\("any_log", 48\)/);
    assert.match(output, /collect logs x1 type=upstream-bound-command/);
    assert.match(output, /commands=!collectBlocks\("\{\{selected_log_type\}\}", 1\)/);
    assert.match(output, /block_to_break=log verify_item=log target_count=1/);
    assert.match(output, /craft planks x4 type=upstream-bound-command/);
    assert.match(output, /commands=!craftRecipe\("\{\{selected_plank_type\}\}", 4\)/);
    assert.match(output, /craft crafting table x1 type=craft/);
    assert.match(output, /commands=!craftRecipe\("crafting_table", 1\)/);
    assert.ok(output.indexOf('search any usable log type=search') < output.indexOf('collect logs x1 type=upstream-bound-command'));
    assert.ok(output.indexOf('collect logs x1 type=upstream-bound-command') < output.indexOf('craft planks x4 type=upstream-bound-command'));
    assert.ok(output.indexOf('craft planks x4 type=upstream-bound-command') < output.indexOf('craft crafting table x1 type=craft'));
});

test('craft crafting table chain P-signal skips when table already exists', async (t) => {
    const tempDir = makeTempDir(t);
    const executed = [];
    const agent = makeTaskMemoryAgent(tempDir, async (_, command) => {
        executed.push(command);
        return 'Should not run.';
    }, {
        inventoryCounts: { crafting_table: 1 },
    });

    await agent.task_memory.init();

    const output = await executeCommand(agent, '!runChain("craft crafting table")');

    assert.match(output, /\[RUN_CHAIN\] complete chain=craft crafting table/);
    assert.deepEqual(executed, []);
    const logText = readChainLog(tempDir, /^chain_craft_crafting_table_.*\.txt$/);
    const conciseText = readConciseChainLog(tempDir, /^chain_craft_crafting_table_.*\.txt$/);
    assert.match(logText, /\[P\].*"craft crafting table x1" ✔/);
    assert.match(logText, /\[P_END\] complete ✔/);
    assert.doesNotMatch(conciseText, /\[(?:P_END|S_START)\]/);
    assert.doesNotMatch(logText, /\[SIGNAL\] "craft crafting table"/);
    assert.match(logText, /\[STATE\] "SUCCESS p_scan inventory already satisfies crafting_table"/);
});

test('craft crafting table chain P-signal starts at table craft when planks already exist', async (t) => {
    const tempDir = makeTempDir(t);
    const inventory = { oak_log: 0, oak_planks: 4, crafting_table: 0 };
    const executed = [];
    const agent = makeTaskMemoryAgent(tempDir, async (_, command) => {
        executed.push(command);
        if (command === '!craftRecipe("crafting_table", 1)') {
            inventory.crafting_table += 1;
            return 'Successfully crafted crafting_table.';
        }
        return 'ok';
    }, { getInventoryCounts: () => ({ ...inventory }) });

    await agent.task_memory.init();

    const output = await executeCommand(agent, '!runChain("craft crafting table")');

    assert.match(output, /\[RUN_CHAIN\] complete chain=craft crafting table/);
    assert.deepEqual(executed, ['!craftRecipe("crafting_table", 1)']);
    const logText = readChainLog(tempDir, /^chain_craft_crafting_table_.*\.txt$/);
    assert.match(logText, /\[P\].*"craft planks x4" ✔.*"craft crafting table x1" ✘/);
    assert.match(logText, /\[P_END\] start="craft crafting table x1"/);
    assert.match(logText, /\[SIGNAL\] "craft crafting table" → "craft crafting table x1" ✔/);
    assert.doesNotMatch(logText, /\[NODE\] "collect logs x1"/);
});

test('craft crafting table chain runs from an empty inventory path', async (t) => {
    const tempDir = makeTempDir(t);
    const inventory = { oak_log: 0, oak_planks: 0, crafting_table: 0 };
    const executed = [];
    const agent = makeTaskMemoryAgent(tempDir, async (_, command) => {
        executed.push(command);
        if (command === '!searchForBlock("any_log", 48)') {
            return 'Selected log type oak_log at [1,2,3] from minecraft:logs; binding selected_log_type=oak_log selected_plank_type=oak_planks selected_cluster_id=oak_log@[1,2,3]. Found non-destructive path.';
        }
        if (command === '!collectBlocks("oak_log", 1)') {
            inventory.oak_log += 1;
            return 'Collected 1 oak_log.';
        }
        if (command === '!craftRecipe("oak_planks", 4)') {
            inventory.oak_planks += 4;
            return 'Successfully crafted oak_planks.';
        }
        if (command === '!craftRecipe("crafting_table", 1)') {
            inventory.crafting_table += 1;
            return 'Successfully crafted crafting_table.';
        }
        return 'ok';
    }, { getInventoryCounts: () => ({ ...inventory }) });

    await agent.task_memory.init();

    const output = await executeCommand(agent, '!runChain("craft crafting table")');

    assert.match(output, /\[RUN_CHAIN\] complete chain=craft crafting table/);
    assert.deepEqual(executed, [
        '!searchForBlock("any_log", 48)',
        '!collectBlocks("oak_log", 1)',
        '!craftRecipe("oak_planks", 4)',
        '!craftRecipe("crafting_table", 1)',
    ]);
    const logText = readChainLog(tempDir, /^chain_craft_crafting_table_.*\.txt$/);
    assert.match(logText, /\[BINDING\] source="!searchForBlock\(\\"any_log\\", 48\)" selected_log_type="oak_log" selected_plank_type="oak_planks"/);
    assert.match(logText, /\[SIGNAL_IN\] "collect logs x1" ← S/);
    assert.match(logText, /\[SIGNAL\] "collect logs x1" → "craft planks x4" ✔/);
    assert.match(logText, /\[SIGNAL\] "craft planks x4" → "craft crafting table x1" ✔/);
    assert.match(logText, /\[STATE\] "SUCCESS condition=inventory_increase inventory increased by required quantity"/);
});

test('sleepMemory dry-run writes JSON log without mutating task memories', async (t) => {
    const tempDir = makeTempDir(t);
    const agent = makeTaskMemoryAgent(tempDir);

    await agent.task_memory.init();
    addRunChainEntry(agent, 'sleep-dry-replay', 'sleep dry replay', [
        '!craftRecipe("oak_planks", 4)',
        '!craftRecipe("crafting_table", 1)',
    ]);
    const before = readFileSync(path.join(tempDir, 'andy', 'task_memories.json'), 'utf8');

    const output = await executeCommand(agent, '!sleepMemory()');

    assert.match(output, /\[SLEEP_MEMORY\] mode=dry-run/);
    assert.match(output, /\[SLEEP_MEMORY\] log=/);
    const after = readFileSync(path.join(tempDir, 'andy', 'task_memories.json'), 'utf8');
    assert.equal(after, before);
    const sleepLog = readLatestSleepLog(tempDir).data;
    assert.equal(sleepLog.mode, 'dry-run');
    assert.equal(sleepLog.apply, false);
    assert.equal(sleepLog.runtime_memory_mutated, false);
    assert.ok(sleepLog.p_storage_cells.length > 0);
    assert.ok(sleepLog.p_storage_cells.some(cell => cell.sleep_analysis?.p_visited === true));
    assert.equal(sleepLog.temporary_analysis.p_traversal_completed, true);
    assert.ok(sleepLog.temporary_analysis.canonical_node_counts.length > 0);
    assert.ok(sleepLog.temporary_analysis.canonical_edge_strengths.length > 0);
    assert.ok(sleepLog.duplicate_command_groups.some(group => group.canonical_command_key.includes('!craftRecipe')));
    assert.ok(existsSync(sleepLog.output_files.signal_txt));
    const signalLog = readLatestSleepSignalLog(tempDir).text;
    assert.match(signalLog, /\[P_SIGNAL_PATHS\]/);
    assert.match(signalLog, /\[IMPORTANT_STRONG_PATHS\]/);
    assert.match(signalLog, /\[G_SIGNAL_PATHS\]/);
    assert.match(signalLog, /\[D_SIGNAL_PATHS \/ CHUNK_PROPOSALS\]/);
    assert.match(signalLog, /\[SUMMARY\]/);
    assert.match(signalLog, /runtime_memory_mutated=false/);
});

test('sleepMemory dry-run computes temporary strong paths, G traces, and D proposals', async (t) => {
    const tempDir = makeTempDir(t);
    let executed = 0;
    const agent = makeTaskMemoryAgent(tempDir, async () => {
        executed += 1;
        throw new Error('sleepMemory must not execute Minecraft commands');
    });

    await agent.task_memory.init();
    addRunChainEntry(agent, 'task-water-bucket-v1', 'craft a water bucket', waterBucketReplaySteps());
    addRunChainEntry(agent, 'task-stone-axe-v1', 'get me a stone axe', [
        '!searchForBlock("oak_log", 511)',
        '!collectBlocks("oak_log", 4)',
        '!craftRecipe("oak_planks", 4)',
        '!craftRecipe("crafting_table", 1)',
        '!craftRecipe("stick", 1)',
        '!craftRecipe("wooden_pickaxe", 1)',
        '!searchForBlock("stone", 511)',
        '!collectBlocks("stone", 3)',
        '!craftRecipe("stone_axe", 1)',
    ]);
    addRunChainEntry(agent, 'task-iron-sword-v1', 'craft an iron sword', [
        '!searchForBlock("oak_log", 511)',
        '!collectBlocks("oak_log", 4)',
        '!craftRecipe("oak_planks", 4)',
        '!craftRecipe("crafting_table", 1)',
        '!craftRecipe("stick", 1)',
        '!craftRecipe("wooden_pickaxe", 1)',
        '!searchForBlock("stone", 511)',
        '!collectBlocks("stone", 11)',
        '!craftRecipe("stone_pickaxe", 1)',
        '!craftRecipe("furnace", 1)',
        '!searchForBlock("iron_ore", 511)',
        '!collectBlocks("iron_ore", 2)',
        '!smeltItem("raw_iron", 2)',
        '!craftRecipe("iron_sword", 1)',
    ]);
    addRunChainEntry(agent, 'loop-repeat-v1', 'repeat stick pickaxe edge in one chain', [
        '!craftRecipe("stick", 1)',
        '!craftRecipe("wooden_pickaxe", 1)',
        '!craftRecipe("stick", 1)',
        '!craftRecipe("wooden_pickaxe", 1)',
    ]);
    const before = readFileSync(path.join(tempDir, 'andy', 'task_memories.json'), 'utf8');

    await executeCommand(agent, '!sleepMemory()');

    assert.equal(executed, 0);
    const after = readFileSync(path.join(tempDir, 'andy', 'task_memories.json'), 'utf8');
    assert.equal(after, before);
    const sleepLog = readLatestSleepLog(tempDir).data;
    const analysis = sleepLog.temporary_analysis;
    assert.equal(sleepLog.runtime_memory_mutated, false);
    assert.equal(sleepLog.applied_chunks.length, 0);
    assert.ok(analysis.canonical_node_counts.some(node =>
        node.canonical_command_key === JSON.stringify({ command: '!craftRecipe', args: ['crafting_table', 1] }) &&
        node.distinct_chain_count >= 3
    ));

    const important = analysis.important_strong_paths || [];
    const labelsFor = (pathRecord) => (pathRecord.nodes || []).map(node => node.representative_label);
    const candidateA = important.find(pathRecord =>
        pathRecord.status === 'eligible_for_chunk_proposal' &&
        containsLabelSequence(labelsFor(pathRecord), [
            'craft crafting table x1',
            'craft stick x1',
            'craft wooden pickaxe x1',
            'search stone',
        ])
    );
    assert.ok(candidateA);
    assert.ok(candidateA.strength >= 3);
    assert.ok(important.some(pathRecord =>
        containsLabelSequence(labelsFor(pathRecord), [
            'craft wooden pickaxe x1',
            'search stone',
        ])
    ));
    assert.ok(important.some(pathRecord =>
        containsLabelSequence(labelsFor(pathRecord), [
            'craft furnace x1',
            'search iron ore',
        ])
    ));
    assert.ok(analysis.g_traversal_traces.length > 0);
    assert.ok(analysis.d_candidates.length > 0);
    assert.ok(analysis.d_candidates.some(candidate =>
        containsLabelSequence(candidate.nodes_in_order || [], [
            'craft crafting table x1',
            'craft stick x1',
            'craft wooden pickaxe x1',
            'search stone',
        ])
    ));

    const stickToPickaxe = analysis.canonical_edge_strengths.find(edge =>
        edge.from === 'craft stick x1' &&
        edge.to === 'craft wooden pickaxe x1'
    );
    assert.ok(stickToPickaxe);
    assert.equal(
        stickToPickaxe.used_by.filter(item => item.chain_id === 'loop-repeat-v1').length,
        1
    );
    assert.ok(analysis.rejected_candidates.some(candidate =>
        /single duplicate node only/.test(candidate.reason)
    ));

    const signalLog = readLatestSleepSignalLog(tempDir).text;
    assert.match(signalLog, /craft crafting table x1\(\d+\) -\[\d+\]-> craft stick x1\(\d+\)/);
    assert.match(signalLog, /chunks_applied=0/);
});

test('sleepMemory apply converts replay steps and persists p/g command counters', async (t) => {
    const tempDir = makeTempDir(t);
    const agent = makeTaskMemoryAgent(tempDir);

    await agent.task_memory.init();
    addRunChainEntry(agent, 'sleep-apply-replay', 'sleep apply replay', [
        '!craftRecipe("oak_planks", 4)',
        '!craftRecipe("crafting_table", 1)',
    ]);

    const output = await executeCommand(agent, '!sleepMemory("apply=true")');

    assert.match(output, /\[SLEEP_MEMORY\] mode=apply/);
    const agentDir = path.join(tempDir, 'andy');
    const backups = readdirSync(agentDir).filter(file => /^task_memories\.backup\..*\.json$/.test(file));
    assert.equal(backups.length, 1);
    const data = JSON.parse(readFileSync(path.join(agentDir, 'task_memories.json'), 'utf8'));
    const entry = data.entries.find(candidate => candidate.id === 'sleep-apply-replay');
    assert.ok(entry);
    assert.equal(entry.sleep_structured, true);
    assert.deepEqual(entry.instruction_chain_nodes.map(node => node.command), [
        '!craftRecipe("oak_planks", 4)',
        '!craftRecipe("crafting_table", 1)',
    ]);
    assert.equal(entry.instruction_chain_nodes[0].memory_signal.p_signal_counter, 1);
    assert.equal(entry.instruction_chain_nodes[0].memory_signal.canonical_command_key, JSON.stringify({ command: '!craftRecipe', args: ['oak_planks', 4] }));
    assert.ok(data.memory_chunk_state.command_counters[JSON.stringify({ command: '!craftRecipe', args: ['oak_planks', 4] })]);
});

test('sleepMemory apply creates auto chunk and rewrites matching parent circuits', async (t) => {
    const tempDir = makeTempDir(t);
    const agent = makeTaskMemoryAgent(tempDir);

    await agent.task_memory.init();
    const branchCircuit = () => ([
        {
            key: 'start',
            label: 'collect oak log x1',
            type: 'collect',
            command: '!collectBlocks("oak_log", 1)',
            blue_edge_target: 'left',
            red_edge_target: 'right',
            memory_signal: { p_signal_counter: 3, g_signal_counter: 3 },
        },
        {
            key: 'left',
            label: 'craft oak planks x4',
            type: 'craft',
            command: '!craftRecipe("oak_planks", 4)',
            blue_edge_target: 'end',
            red_edge_target: 'failure',
            memory_signal: { p_signal_counter: 3, g_signal_counter: 3 },
        },
        {
            key: 'right',
            label: 'craft stick x1',
            type: 'craft',
            command: '!craftRecipe("stick", 1)',
            blue_edge_target: 'end',
            red_edge_target: 'failure',
            memory_signal: { p_signal_counter: 3, g_signal_counter: 3 },
        },
        {
            key: 'end',
            label: 'craft crafting table x1',
            type: 'craft',
            command: '!craftRecipe("crafting_table", 1)',
            blue_edge_target: 'after',
            red_edge_target: 'failure',
            memory_signal: { p_signal_counter: 3, g_signal_counter: 3 },
        },
        {
            key: 'after',
            label: 'craft wooden pickaxe x1',
            type: 'craft',
            command: '!craftRecipe("wooden_pickaxe", 1)',
            blue_edge_target: null,
            red_edge_target: 'failure',
        },
    ]);
    addStructuredChainEntry(agent, 'sleep-parent-a', 'sleep parent a', branchCircuit());
    addStructuredChainEntry(agent, 'sleep-parent-b', 'sleep parent b', branchCircuit());

    const output = await executeCommand(agent, '!sleepMemory("apply=true")');

    assert.match(output, /\[SLEEP_MEMORY\] applied_chunks=1/);
    const data = JSON.parse(readFileSync(path.join(tempDir, 'andy', 'task_memories.json'), 'utf8'));
    const chunk = data.entries.find(entry => entry.chain_type === 'auto_chunk' && entry.instruction === 'chunk collect oak log x1 to craft crafting table x1');
    assert.ok(chunk);
    assert.match(chunk.id, /^auto-chunk-/);
    assert.equal(chunk.auto_chunk.circuit_strength, 2);
    assert.deepEqual(chunk.instruction_chain_nodes.map(node => node.label), [
        'collect oak log x1',
        'craft oak planks x4',
        'craft stick x1',
        'craft crafting table x1',
    ]);
    assert.equal(chunk.instruction_chain_nodes[0].red_edge_target, 'right');
    const parentA = data.entries.find(entry => entry.id === 'sleep-parent-a');
    const parentB = data.entries.find(entry => entry.id === 'sleep-parent-b');
    for (const parent of [parentA, parentB]) {
        assert.equal(parent.sleep_chunkized, true);
        assert.equal(parent.instruction_chain_nodes[0].type, 'instruction');
        assert.equal(parent.instruction_chain_nodes[0].command, `!runChain("${chunk.instruction}")`);
        assert.equal(parent.instruction_chain_nodes[0].blue_edge_target, 'after');
        assert.equal(parent.instruction_chain_nodes[1].key, 'after');
    }
    const sleepLog = readLatestSleepLog(tempDir).data;
    assert.equal(sleepLog.selected_candidates.length, 1);
    assert.equal(sleepLog.applied_chunks[0].parent_rewrites.length, 2);
    assert.ok(sleepLog.g_traversal_traces.some(trace => trace.direction === 'forward'));
});

test('craft a stone shovel chain P-signal skips when shovel already exists', async (t) => {
    const tempDir = makeTempDir(t);
    const executed = [];
    const agent = makeTaskMemoryAgent(tempDir, async (_, command) => {
        executed.push(command);
        return 'Should not run.';
    }, {
        inventoryCounts: { stone_shovel: 1 },
    });

    await agent.task_memory.init();

    const output = await executeCommand(agent, '!runChain("craft a stone shovel")');

    assert.match(output, /\[RUN_CHAIN\] complete chain=craft a stone shovel/);
    assert.deepEqual(executed, []);
    const logText = readChainLog(tempDir, /^chain_craft_a_stone_shovel_.*\.txt$/);
    assert.match(logText, /\[P\].*"craft stone shovel x1" ✔/);
    assert.match(logText, /\[P_END\] complete ✔/);
    assert.doesNotMatch(logText, /\[SIGNAL\] "craft a stone shovel"/);
    assert.match(logText, /\[STATE\] "SUCCESS p_scan inventory already satisfies stone_shovel"/);
});

test('craft a stone shovel chain S-signal crafts shovel when ingredients already exist', async (t) => {
    const tempDir = makeTempDir(t);
    const inventory = { cobblestone: 1, stick: 2, stone_shovel: 0 };
    const executed = [];
    const agent = makeTaskMemoryAgent(tempDir, async (_, command) => {
        executed.push(command);
        if (command === '!craftRecipe("stone_shovel", 1)') {
            inventory.stone_shovel += 1;
            return 'Successfully crafted stone_shovel.';
        }
        return 'ok';
    }, { getInventoryCounts: () => ({ ...inventory }) });

    await agent.task_memory.init();

    const output = await executeCommand(agent, '!runChain("craft a stone shovel")');

    assert.match(output, /\[RUN_CHAIN\] complete chain=craft a stone shovel/);
    assert.deepEqual(executed, ['!craftRecipe("stone_shovel", 1)']);
    const logText = readChainLog(tempDir, /^chain_craft_a_stone_shovel_.*\.txt$/);
    assert.match(logText, /\[P_END\] start="craft stone shovel x1"/);
    assert.match(logText, /\[SIGNAL\] "craft a stone shovel" → "craft stone shovel x1" ✔/);
    assert.match(logText, /\[STATE\] "SUCCESS condition=inventory_increase inventory increased by required quantity"/);
});

test('flint appeared verifier blue edge fires when inventory contains flint', async (t) => {
    const tempDir = makeTempDir(t);
    const inventory = { flint: 1, flint_and_steel: 0 };
    const executed = [];
    const agent = makeTaskMemoryAgent(tempDir, async (_, command) => {
        executed.push(command);
        if (command === '!craftRecipe("flint_and_steel", 1)') {
            inventory.flint_and_steel += 1;
            return 'Successfully crafted flint_and_steel.';
        }
        return 'ok';
    }, { getInventoryCounts: () => ({ ...inventory }) });

    await agent.task_memory.init();
    addStructuredChainEntry(agent, 'flint-blue-test', 'flint loop blue test', flintLoopNodes().slice(1));

    const output = await executeCommand(agent, '!runChain("flint loop blue test")');

    assert.match(output, /\[RUN_CHAIN\] complete chain=flint loop blue test/);
    assert.deepEqual(executed, ['!craftRecipe("flint_and_steel", 1)']);
    const logText = readChainLog(tempDir, /^chain_flint_loop_blue_test_.*\.txt$/);
    assert.match(logText, /\[P\].*"flint appeared\?" ✔.*"craft flint and steel x1" ✘/);
    assert.match(logText, /\[P_END\] start="craft flint and steel x1"/);
    assert.match(logText, /\[SIGNAL\] "flint loop blue test" → "craft flint and steel x1" ✔/);
});

test('flint appeared verifier red edge loops back until flint appears', async (t) => {
    const tempDir = makeTempDir(t);
    const inventory = { flint: 0, flint_and_steel: 0 };
    const executed = [];
    const agent = makeTaskMemoryAgent(tempDir, async (_, command) => {
        executed.push(command);
        if (command === '!collectBlocks("gravel", 1)') {
            if (executed.filter(item => item === command).length === 3) {
                inventory.flint += 1;
            }
            return 'Collected 1 gravel.';
        }
        if (command === '!craftRecipe("flint_and_steel", 1)') {
            inventory.flint_and_steel += 1;
            return 'Successfully crafted flint_and_steel.';
        }
        return 'ok';
    }, { getInventoryCounts: () => ({ ...inventory }) });

    await agent.task_memory.init();
    addStructuredChainEntry(agent, 'flint-red-loop-test', 'flint loop red test', flintLoopNodes(40));

    const output = await executeCommand(agent, '!runChain("flint loop red test")');

    assert.match(output, /\[RUN_CHAIN\] complete chain=flint loop red test/);
    assert.equal(executed.filter(command => command === '!collectBlocks("gravel", 1)').length, 3);
    assert.ok(executed.includes('!craftRecipe("flint_and_steel", 1)'));
    const logText = readChainLog(tempDir, /^chain_flint_loop_red_test_.*\.txt$/);
    assert.match(logText, /\[STATE\] "FAIL flint not in inventory attempt=1\/40"/);
    assert.match(logText, /\[SIGNAL\] "flint appeared\?" → "collect gravel x1" ✘/);
    assert.match(logText, /\[STATE\] "SUCCESS p_signal inventory contains flint"/);
    assert.match(logText, /\[SIGNAL\] "flint appeared\?" → "craft flint and steel x1" ✔/);
});

test('flint loop fails after maxFlintAttempts', async (t) => {
    const tempDir = makeTempDir(t);
    const inventory = { flint: 0 };
    const executed = [];
    const agent = makeTaskMemoryAgent(tempDir, async (_, command) => {
        executed.push(command);
        if (command === '!collectBlocks("gravel", 1)') {
            return 'Collected 1 gravel.';
        }
        return 'ok';
    }, { getInventoryCounts: () => ({ ...inventory }) });

    await agent.task_memory.init();
    addStructuredChainEntry(agent, 'flint-max-test', 'flint loop max test', flintLoopNodes(2));

    const output = await executeCommand(agent, '!runChain("flint loop max test")');

    assert.match(output, /\[RUN_CHAIN\] aborted at node=flint appeared\?/);
    assert.match(output, /flint did not appear after 2 gravel attempts/);
    assert.equal(executed.filter(command => command === '!collectBlocks("gravel", 1)').length, 2);
    assert.equal(executed.includes('!craftRecipe("flint_and_steel", 1)'), false);
    const logText = readChainLog(tempDir, /^chain_flint_loop_max_test_.*\.txt$/);
    assert.match(logText, /\[STATE\] "FAIL flint did not appear after 2 gravel attempts"/);
    assert.match(logText, /\[SIGNAL\] "flint appeared\?" → "failure" ✘/);
});

test('full-chain P-signal starts flint acquisition at gravel when iron_ingot already exists', async (t) => {
    const tempDir = makeTempDir(t);
    const inventory = { iron_ingot: 1, flint: 0, flint_and_steel: 0, stone_shovel: 1 };
    const executed = [];
    const agent = makeTaskMemoryAgent(tempDir, async (_, command) => {
        executed.push(command);
        if (command === '!equip("stone_shovel")') {
            return 'Equipped stone_shovel.';
        }
        if (command === '!collectBlocks("gravel", 1)') {
            inventory.flint += 1;
            return 'Collected 1 gravel.';
        }
        if (command === '!craftRecipe("flint_and_steel", 1)') {
            inventory.flint_and_steel += 1;
            return 'Successfully crafted flint_and_steel.';
        }
        return 'ok';
    }, { getInventoryCounts: () => ({ ...inventory }) });

    await agent.task_memory.init();

    const output = await executeCommand(agent, '!runChain("acquire flint and steel")');

    assert.match(output, /\[RUN_CHAIN\] complete chain=acquire flint and steel/);
    assert.deepEqual(executed, [
        '!goToSurface()',
        '!searchForBlock("gravel", 48)',
        '!equip("stone_shovel")',
        '!collectBlocks("gravel", 1)',
        '!craftRecipe("flint_and_steel", 1)',
    ]);
    const logText = readChainLog(tempDir, /^chain_acquire_flint_and_steel_.*\.txt$/);
    assert.match(logText, /\[(?:P|P\+)\].*"smelt raw iron x1" ✔/);
    assert.match(logText, /\[(?:P|P\+)\].*"craft a stone shovel" ✔/);
    assert.match(logText, /\[(?:P|P\+)\].*"flint appeared\?" ✘/);
    assert.match(logText, /\[P_END\] start="go to surface for gravel"/);
    assert.match(logText, /\[SEARCH\] target=gravel range=48 attempt=1\/10/);
    assert.match(logText, /\[TOOL\] preferred_tool=stone_shovel for block=gravel/);
    assert.match(logText, /\[TOOL\] equipped=stone_shovel/);
    assert.doesNotMatch(logText, /\[NODE\] "search acacia log"/);
    assert.doesNotMatch(logText, /\[COMMAND\] "!searchForBlock\(\\"acacia_log\\"/);
});

test('full-chain P-signal runs stone shovel subchain before gravel when shovel is missing', async (t) => {
    const tempDir = makeTempDir(t);
    const inventory = { iron_ingot: 1, flint: 0, flint_and_steel: 0, stone_shovel: 0 };
    const executed = [];
    const agent = makeTaskMemoryAgent(tempDir, async (_, command) => {
        executed.push(command);
        if (command === '!runChain("craft a stone shovel")') {
            inventory.stone_shovel = 1;
            return '[RUN_CHAIN] complete chain=craft a stone shovel';
        }
        if (command === '!equip("stone_shovel")') {
            return 'Equipped stone_shovel.';
        }
        if (command === '!collectBlocks("gravel", 1)') {
            inventory.flint += 1;
            return 'Collected 1 gravel.';
        }
        if (command === '!craftRecipe("flint_and_steel", 1)') {
            inventory.flint_and_steel += 1;
            return 'Successfully crafted flint_and_steel.';
        }
        return 'ok';
    }, { getInventoryCounts: () => ({ ...inventory }) });

    await agent.task_memory.init();

    const output = await executeCommand(agent, '!runChain("acquire flint and steel")');

    assert.match(output, /\[RUN_CHAIN\] complete chain=acquire flint and steel/);
    assert.deepEqual(executed, [
        '!runChain("craft a stone shovel")',
        '!goToSurface()',
        '!searchForBlock("gravel", 48)',
        '!equip("stone_shovel")',
        '!collectBlocks("gravel", 1)',
        '!craftRecipe("flint_and_steel", 1)',
    ]);
    const logText = readChainLog(tempDir, /^chain_acquire_flint_and_steel_.*\.txt$/);
    assert.match(logText, /\[P_END\] start="craft a stone shovel"/);
    assert.match(logText, /\[SIGNAL\] "craft a stone shovel" → "go to surface for gravel" ✔/);
});

test('gravel search retries locally from surface before final failure', async (t) => {
    const tempDir = makeTempDir(t);
    const inventory = { iron_ingot: 1, flint: 0, flint_and_steel: 0, stone_shovel: 1 };
    const executed = [];
    const agent = makeTaskMemoryAgent(tempDir, async (_, command) => {
        executed.push(command);
        if (command === '!searchForBlock("gravel", 48)') {
            return 'Could not find reachable exposed gravel with a safe dry standing position in 48 blocks.';
        }
        if (command === '!goToSurface()') {
            return 'Going to the surface.';
        }
        if (command === '!moveAway(24)') {
            return 'Moved away.';
        }
        return 'ok';
    }, { getInventoryCounts: () => ({ ...inventory }) });

    await agent.task_memory.init();

    const output = await executeCommand(agent, '!runChain("acquire flint and steel")');

    assert.match(output, /\[RUN_CHAIN\] aborted at node=search gravel/);
    assert.match(output, /usable gravel not found after 10 local surface search attempts/);
    assert.equal(executed.filter(command => command === '!goToSurface()').length, 10);
    assert.equal(executed.filter(command => command === '!searchForBlock("gravel", 48)').length, 10);
    assert.equal(executed.filter(command => command === '!moveAway(24)').length, 9);
    assert.equal(executed.includes('!searchForBlock("gravel", 511)'), false);

    const logText = readChainLog(tempDir, /^chain_acquire_flint_and_steel_.*\.txt$/);
    assert.match(logText, /\[SEARCH\] target=gravel range=48 attempt=10\/10/);
    assert.match(logText, /\[SIGNAL\] "search gravel" → "move\/search gravel again" ✘/);
    assert.match(logText, /\[SIGNAL\] "search gravel" → "failure" ✘/);
});

test('full-chain P-signal starts at flint_and_steel craft when flint and iron_ingot exist', async (t) => {
    const tempDir = makeTempDir(t);
    const inventory = { iron_ingot: 1, flint: 1, flint_and_steel: 0 };
    const executed = [];
    const agent = makeTaskMemoryAgent(tempDir, async (_, command) => {
        executed.push(command);
        if (command === '!craftRecipe("flint_and_steel", 1)') {
            inventory.flint_and_steel += 1;
            return 'Successfully crafted flint_and_steel.';
        }
        return 'ok';
    }, { getInventoryCounts: () => ({ ...inventory }) });

    await agent.task_memory.init();

    const output = await executeCommand(agent, '!runChain("acquire flint and steel")');

    assert.match(output, /\[RUN_CHAIN\] complete chain=acquire flint and steel/);
    assert.deepEqual(executed, ['!craftRecipe("flint_and_steel", 1)']);
    const logText = readChainLog(tempDir, /^chain_acquire_flint_and_steel_.*\.txt$/);
    assert.match(logText, /\[(?:P|P\+)\].*"smelt raw iron x1" ✔/);
    assert.match(logText, /\[(?:P|P\+)\].*"flint appeared\?" ✔/);
    assert.match(logText, /\[(?:P|P\+)\].*"craft flint and steel x1" ✘/);
    assert.match(logText, /\[P_END\] start="craft flint and steel x1"/);
});

test('full-chain P-signal completes flint chain immediately when flint_and_steel exists', async (t) => {
    const tempDir = makeTempDir(t);
    const executed = [];
    const agent = makeTaskMemoryAgent(tempDir, async (_, command) => {
        executed.push(command);
        return 'Should not run.';
    }, {
        inventoryCounts: { flint_and_steel: 1 },
    });

    await agent.task_memory.init();

    const output = await executeCommand(agent, '!runChain("acquire flint and steel")');

    assert.match(output, /\[RUN_CHAIN\] complete chain=acquire flint and steel/);
    assert.deepEqual(executed, []);
    const logText = readChainLog(tempDir, /^chain_acquire_flint_and_steel_.*\.txt$/);
    assert.match(logText, /\[(?:P|P\+)\].*"craft flint and steel x1" ✔/);
    assert.match(logText, /\[P_END\] complete ✔/);
    assert.match(logText, /\[STATE\] "SUCCESS p_scan inventory already satisfies flint_and_steel"/);
});

test('full-chain P-signal completes water bucket chain immediately when water_bucket exists', async (t) => {
    const tempDir = makeTempDir(t);
    const executed = [];
    const agent = makeTaskMemoryAgent(tempDir, async (_, command) => {
        executed.push(command);
        return 'Should not run.';
    }, {
        inventoryCounts: { water_bucket: 1 },
    });

    await agent.task_memory.init();
    addRunChainEntry(agent, 'water-bucket-complete-test', 'acquire water bucket', waterBucketReplaySteps());

    const output = await executeCommand(agent, '!runChain("acquire water bucket")');

    assert.match(output, /\[RUN_CHAIN\] complete chain=acquire water bucket/);
    assert.deepEqual(executed, []);
    const logText = readChainLog(tempDir, /^chain_acquire_water_bucket_.*\.txt$/);
    assert.match(logText, /\[(?:P|P\+)\].*"use on bucket water" ✔/);
    assert.match(logText, /\[P_END\] complete ✔/);
    assert.doesNotMatch(logText, /\[SIGNAL\] "acquire water bucket"/);
});

test('full-chain P-signal starts water bucket chain at surface step when bucket exists', async (t) => {
    const tempDir = makeTempDir(t);
    const inventory = { bucket: 1, water_bucket: 0 };
    const executed = [];
    const agent = makeTaskMemoryAgent(tempDir, async (_, command) => {
        executed.push(command);
        if (command === '!useOn("bucket", "water")') {
            inventory.bucket = 0;
            inventory.water_bucket = 1;
            return 'Filled bucket with water.';
        }
        return 'ok';
    }, { getInventoryCounts: () => ({ ...inventory }) });

    await agent.task_memory.init();
    addRunChainEntry(agent, 'water-bucket-from-bucket-test', 'acquire water bucket', waterBucketReplaySteps());

    const output = await executeCommand(agent, '!runChain("acquire water bucket")');

    assert.match(output, /\[RUN_CHAIN\] complete chain=acquire water bucket/);
    assert.deepEqual(executed, [
        '!goToSurface()',
        '!searchForBlock("water", 48)',
        '!useOn("bucket", "water")',
    ]);
    const logText = readChainLog(tempDir, /^chain_acquire_water_bucket_.*\.txt$/);
    assert.match(logText, /\[(?:P|P\+)\].*"craft bucket x1" ✔/);
    assert.match(logText, /\[P_END\] start="go to surface"/);
    assert.doesNotMatch(logText, /\[NODE\] "search oak log"/);
});

test('full-chain P-signal skips surface step when already on a valid surface patch', async (t) => {
    const tempDir = makeTempDir(t);
    const inventory = { bucket: 1, water_bucket: 0 };
    const executed = [];
    const agent = makeTaskMemoryAgent(tempDir, async (_, command) => {
        executed.push(command);
        if (command === '!useOn("bucket", "water")') {
            inventory.bucket = 0;
            inventory.water_bucket = 1;
            return 'Filled bucket with water.';
        }
        return 'ok';
    }, {
        bot: makeSurfacePatchTestBot(),
        getInventoryCounts: () => ({ ...inventory }),
    });

    await agent.task_memory.init();
    addRunChainEntry(agent, 'water-bucket-already-surface-test', 'acquire water bucket', waterBucketReplaySteps());

    const output = await executeCommand(agent, '!runChain("acquire water bucket")');

    assert.match(output, /\[RUN_CHAIN\] complete chain=acquire water bucket/);
    assert.deepEqual(executed, [
        '!searchForBlock("water", 48)',
        '!useOn("bucket", "water")',
    ]);
    const logText = readChainLog(tempDir, /^chain_acquire_water_bucket_.*\.txt$/);
    assert.match(logText, /\[STATE\] "SUCCESS p_signal already at valid connected 3x3 surface region"/);
    assert.doesNotMatch(logText, /\[COMMAND\].*!goToSurface\(\)/);
});

test('full-chain P-signal treats held stone_pickaxe as satisfying water-bucket iron path', async (t) => {
    const tempDir = makeTempDir(t);
    const inventory = { raw_iron: 0, iron_ingot: 0, bucket: 0, water_bucket: 0 };
    const executed = [];
    const agent = makeTaskMemoryAgent(tempDir, async (_, command) => {
        executed.push(command);
        if (command === '!collectBlocks("iron_ore", 1)') {
            inventory.raw_iron += 1;
            return 'Collected 1 iron_ore.';
        }
        if (command === '!smeltItem("raw_iron", 3)') {
            inventory.iron_ingot += 3;
            return 'Smelted raw_iron into iron_ingot.';
        }
        if (command === '!craftRecipe("bucket", 1)') {
            inventory.bucket = 1;
            return 'Successfully crafted bucket.';
        }
        if (command === '!useOn("bucket", "water")') {
            inventory.water_bucket = 1;
            return 'Filled bucket with water.';
        }
        return 'ok';
    }, {
        getInventoryCounts: () => ({ ...inventory }),
        bot: {
            heldItem: { name: 'stone_pickaxe', count: 1 },
        },
    });

    await agent.task_memory.init();
    addRunChainEntry(agent, 'water-bucket-held-pickaxe-test', 'acquire water bucket', waterBucketReplaySteps());

    const output = await executeCommand(agent, '!runChain("acquire water bucket")');

    assert.match(output, /\[RUN_CHAIN\] complete chain=acquire water bucket/);
    assert.equal(executed[0], '!searchForBlock("iron_ore", 511)');
    assert.equal(executed.includes('!searchForBlock("oak_log", 511)'), false);
    assert.equal(executed.includes('!craftRecipe("wooden_pickaxe", 1)'), false);
    const logText = readChainLog(tempDir, /^chain_acquire_water_bucket_.*\.txt$/);
    assert.match(logText, /\[(?:P|P\+)\].*"craft stone pickaxe x1" ✔/);
    assert.match(logText, /\[P_END\] start="search iron ore"/);
});

test('runChain construct nether portal verifies prerequisites and delegates to lava-pool portal chain', async (t) => {
    const tempDir = makeTempDir(t);
    const executed = [];
    const agent = makeTaskMemoryAgent(tempDir, async (_agent, command) => {
        executed.push(command);
        if (command === '!runChain("GOAL build_nether_portal_from_lava_pool")') {
            return [
                '[RUN_CHAIN] chain=GOAL build_nether_portal_from_lava_pool',
                '[RUN_CHAIN] complete chain=GOAL build_nether_portal_from_lava_pool',
            ].join('\n');
        }
        return `[RUN_CHAIN] No chain matched "${command}".`;
    }, {
        inventoryCounts: {
            water_bucket: 1,
            flint_and_steel: 1,
            dirt: 20,
        },
    });

    await agent.task_memory.init();

    const output = await executeCommand(agent, '!runChain("construct nether portal")');

    assert.match(output, /\[RUN_CHAIN\] complete chain=construct nether portal/);
    assert.deepEqual(executed, ['!runChain("GOAL build_nether_portal_from_lava_pool")']);

    const logText = readChainLog(tempDir, /chain_construct_nether_portal_/);
    const conciseText = readConciseChainLog(tempDir, /chain_construct_nether_portal_/);
    assert.match(logText, /\[NODE\] "construct nether portal"/);
    assert.doesNotMatch(logText, /semantic node expands to executable children/);
    assert.match(logText, /\[P\].*"craft a water bucket" ✔.*"acquire flint and steel" ✔.*"collect dirt x20" ✔/);
    assert.match(logText, /\[P_END\] start="build nether portal from lava pool"/);
    assert.doesNotMatch(logText, /\[NODE\] "acquire water bucket"/);
    assert.match(logText, /\[NODE\] "build nether portal from lava pool"/);
    assert.match(logText, /\[COMMAND\] "!runChain\(\\"GOAL build_nether_portal_from_lava_pool\\"\)"/);
    assert.match(logText, /\[STATE\] "SUCCESS command feedback completed without failure markers"/);
    assert.match(conciseText, /^\[NODE\] "construct nether portal"/m);
    assert.match(conciseText, /^  \[P\].*"craft a water bucket" ✔.*"acquire flint and steel" ✔.*"collect dirt x20" ✔/m);
    assert.match(conciseText, /^  \[S_START\] "build nether portal from lava pool"/m);
    assert.match(conciseText, /^\[SIGNAL\] "construct nether portal" → "build nether portal from lava pool" ✔/m);
    assert.doesNotMatch(conciseText, /\[P_END\]|\[NODE\] "build nether portal from lava pool"|\[(?:COMMAND|OUTPUT|STATE|SIGNAL_IN|SUBCHAIN_START|SUBCHAIN_END|CONTEXT_RESET)\]/);
});

test('runChain construct nether portal collects dirt scaffold before building portal', async (t) => {
    const tempDir = makeTempDir(t);
    const inventory = {
        water_bucket: 1,
        flint_and_steel: 1,
        stone_shovel: 1,
        dirt: 18,
    };
    const executed = [];
    const agent = makeTaskMemoryAgent(tempDir, async (_agent, command) => {
        executed.push(command);
        if (command === '!equip("stone_shovel")') {
            return 'Equipped stone_shovel.';
        }
        if (command === '!collectBlocks("dirt", 1)') {
            inventory.dirt += 1;
            return 'Collected 1 dirt.';
        }
        if (command === '!runChain("GOAL build_nether_portal_from_lava_pool")') {
            return '[RUN_CHAIN] complete chain=GOAL build_nether_portal_from_lava_pool';
        }
        return 'ok';
    }, { getInventoryCounts: () => ({ ...inventory }) });

    await agent.task_memory.init();

    const output = await executeCommand(agent, '!runChain("construct nether portal")');

    assert.match(output, /\[RUN_CHAIN\] complete chain=construct nether portal/);
    assert.deepEqual(executed, [
        '!equip("stone_shovel")',
        '!collectBlocks("dirt", 1)',
        '!collectBlocks("dirt", 1)',
        '!runChain("GOAL build_nether_portal_from_lava_pool")',
    ]);
    const buildIndex = executed.indexOf('!runChain("GOAL build_nether_portal_from_lava_pool")');
    assert.ok(buildIndex > executed.lastIndexOf('!collectBlocks("dirt", 1)'));
    const logText = readChainLog(tempDir, /chain_construct_nether_portal_/);
    assert.match(logText, /\[TOOL\] preferred_tool=stone_shovel for block=grass_block/);
    assert.match(logText, /\[TOOL\] preferred_tool=stone_shovel for block=dirt/);
    assert.match(logText, /\[TOOL\] equipped=stone_shovel/);
    assert.match(logText, /\[STATE\] "SUCCESS progress=20\/20 inventory dirt scaffold target verified"/);
    assert.match(logText, /\[SIGNAL\] "collect dirt x20" → "build nether portal from lava pool" ✔/);
});

test('construct nether portal calls craft water bucket directly without acquire-water verifier wrapper', async (t) => {
    const tempDir = makeTempDir(t);
    const inventory = {
        bucket: 1,
        water_bucket: 0,
        flint_and_steel: 1,
        dirt: 20,
    };
    const slots = Array(45).fill(null);
    const executed = [];
    const agent = makeTaskMemoryAgent(tempDir, async (activeAgent, command) => {
        executed.push(command);
        if (command === '!runChain("craft a water bucket")') {
            return executeCommand(activeAgent, command);
        }
        if (command === '!useOn("bucket", "water")') {
            inventory.bucket = 0;
            activeAgent.bot.inventory.slots[36] = { name: 'water_bucket', count: 1 };
            return 'Filled bucket with water.';
        }
        if (command === '!runChain("GOAL build_nether_portal_from_lava_pool")') {
            return '[RUN_CHAIN] complete chain=GOAL build_nether_portal_from_lava_pool';
        }
        return 'ok';
    }, {
        getInventoryCounts: () => ({ ...inventory }),
        bot: {
            inventory: {
                slots,
                items: () => [],
            },
        },
    });

    await agent.task_memory.init();
    addRunChainEntry(agent, 'craft-water-p-signal-direct-test', 'craft a water bucket', [
        '!useOn("bucket", "water")',
    ]);

    const output = await executeCommand(agent, '!runChain("construct nether portal")');

    assert.match(output, /\[RUN_CHAIN\] complete chain=construct nether portal/);
    assert.ok(executed.includes('!runChain("craft a water bucket")'));
    assert.ok(executed.includes('!useOn("bucket", "water")'));
    const logText = readChainLog(tempDir, /^chain_construct_nether_portal_.*\.txt$/);
    assert.match(logText, /\[NODE\] "craft a water bucket"/);
    assert.match(logText, /\[COMMAND\] "!runChain\(\\"craft a water bucket\\"\)"/);
    assert.match(logText, /\[VERIFY_BY_P_SIGNAL\] chain="craft a water bucket"/);
    assert.match(logText, /\[SIGNAL\] "craft a water bucket" → "acquire flint and steel" ✔/);
    assert.doesNotMatch(logText, /\[NODE\] "acquire water bucket"/);
    assert.doesNotMatch(logText, /inventory missing water_bucket after acquire water bucket/);
});

test('runChain construct nether portal repairs water bucket pickaxe requirements without crafting invalid words', async (t) => {
    const tempDir = makeTempDir(t);
    const executed = [];
    const inventory = {
        oak_planks: 0,
        stick: 0,
        wooden_pickaxe: 0,
        water_bucket: 0,
        flint_and_steel: 1,
        dirt: 20,
    };
    const agent = makeTaskMemoryAgent(tempDir, async (activeAgent, command) => {
        executed.push(command);
        if (command === '!runChain("craft a water bucket")') {
            return executeCommand(activeAgent, command);
        }
        if (command === '!runChain("GOAL build_nether_portal_from_lava_pool")') {
            return [
                '[RUN_CHAIN] chain=GOAL build_nether_portal_from_lava_pool',
                '[RUN_CHAIN] complete chain=GOAL build_nether_portal_from_lava_pool',
            ].join('\n');
        }
        const match = command.match(/^!craftRecipe\("([^"]+)",\s*(\d+)\)$/);
        const item = match?.[1];
        const count = Number.parseInt(match?.[2] || '1', 10);
        if (item === 'wooden_pickaxe') {
            if (inventory.oak_planks >= 3 && inventory.stick >= 2) {
                inventory.oak_planks -= 3;
                inventory.stick -= 2;
                inventory.wooden_pickaxe += 1;
                return 'Successfully crafted wooden_pickaxe.';
            }
            return 'Action output: | You do not have the resources to craft a wooden_pickaxe. It requires: oak_planks: 3, stick: 2. |';
        }
        if (item === 'oak_planks') {
            inventory.oak_planks += count;
            return `Successfully crafted oak_planks, you now have ${inventory.oak_planks}.`;
        }
        if (item === 'stick') {
            inventory.stick += count;
            return `Successfully crafted stick, you now have ${inventory.stick}.`;
        }
        if (item === 'water_bucket') {
            inventory.water_bucket += 1;
            return 'Successfully crafted water_bucket.';
        }
        return 'ok';
    }, { getInventoryCounts: () => ({ ...inventory }) });

    await agent.task_memory.init();
    addRunChainEntry(agent, 'craft-water-repair-test', 'craft a water bucket', [
        '!craftRecipe("wooden_pickaxe", 1)',
        '!craftRecipe("water_bucket", 1)',
    ]);

    const output = await executeCommand(agent, '!runChain("construct nether portal")');

    assert.match(output, /\[RUN_CHAIN\] complete chain=construct nether portal/);
    assert.equal(executed.includes('!craftRecipe("the", 1)'), false);
    assert.ok(executed.includes('!craftRecipe("oak_planks", 3)'));
    assert.ok(executed.includes('!craftRecipe("stick", 2)'));
    assert.equal(inventory.water_bucket, 1);

    const rootLogText = readChainLog(tempDir, /^chain_construct_nether_portal_.*\.txt$/);
    assert.match(rootLogText, /\[SUBCHAIN_START\] chain="craft a water bucket"/);
    assert.match(rootLogText, /\[CRAFT_REPAIR\] target=wooden_pickaxe missing=\[oak_planks:3, stick:2\]/);
    assert.doesNotMatch(rootLogText, /craftRecipe\(\\"the\\", 1\)/);
    assert.match(rootLogText, /\[SIGNAL\] "craft wooden pickaxe x1" → "craft water bucket x1" ✔/);
    assert.match(rootLogText, /\[SUBCHAIN_END\] chain="craft a water bucket"/);
    const chainLogs = readdirSync(path.join(tempDir, 'andy', 'logs'))
        .filter(file => /^chain_.*\.txt$/.test(file));
    assert.equal(chainLogs.some(file => /^chain_craft_a_water_bucket_/.test(file)), false);
});

test('runChain executes mocked command sequence in graph order', async (t) => {
    const tempDir = makeTempDir(t);
    const executed = [];
    const inventory = { cobblestone: 0, stone_sword: 0 };
    const agent = makeTaskMemoryAgent(tempDir, async (_, command) => {
        executed.push(command);
        if (command === '!collectBlocks("stone", 1)') {
            inventory.cobblestone += 1;
            return `Collected 1 stone.`;
        }
        if (command === '!craftRecipe("stone_sword", 1)') {
            inventory.stone_sword += 1;
            return 'Successfully crafted stone_sword, you now have 1 stone_sword.';
        }
        if (command.startsWith('!givePlayer')) {
            return 'Steve received stone_sword.';
        }
        return 'Successfully completed mocked chain step.';
    }, { getInventoryCounts: () => ({ ...inventory }) });

    await agent.task_memory.init();
    agent.task_memory.entries.push({
        id: 'run-chain-test',
        instruction: 'run stone sword macro',
        instruction_embedding: null,
        source_player: 'Steve',
        observed_steps: [],
        replay_steps: [
            '!collectBlocks("stone", 2)',
            '!craftRecipe("stone_sword", 1)',
            `!givePlayer("${CURRENT_SENDER_PLACEHOLDER}", "stone_sword", 1)`,
        ],
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        replay_count: 0,
        last_score: null,
    });
    agent.task_memory.save();

    const output = await executeCommand(agent, '!runChain("run stone sword macro")');
    assert.match(output, /\[RUN_CHAIN\] complete chain=run stone sword macro/);
    assert.deepEqual(executed, [
        '!collectBlocks("stone", 1)',
        '!collectBlocks("stone", 1)',
        '!craftRecipe("stone_sword", 1)',
        '!givePlayer("Steve", "stone_sword", 1)',
    ]);
});

test('runChain imports GraphML STM chain and resolves crafting table location from short-term memory', async (t) => {
    const tempDir = makeTempDir(t);
    const graphPath = path.join(tempDir, 'andy.graphml');
    writeFileSync(graphPath, `<?xml version="1.0" encoding="UTF-8"?>
<graphml xmlns="http://graphml.graphdrawing.org/xmlns">
  <graph id="mindcraft-andy" edgedefault="directed">
    <node id="agent:andy:instruction:stm-retrieve-crafting-table-location-v1">
      <data key="node_label">retrieve crafting table location</data>
      <data key="node_type">instruction</data>
      <data key="node_chain_ids">stm-retrieve-crafting-table-location-v1</data>
    </node>
    <node id="agent:andy:system:short-term-memory-usage-v1">
      <data key="node_label">short term memory usage</data>
      <data key="node_type">system</data>
      <data key="node_category">short-term-memory-usage</data>
      <data key="node_executable">0</data>
      <data key="node_chain_ids">stm-retrieve-crafting-table-location-v1</data>
    </node>
    <node id="agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:remember_location">
      <data key="node_label">remember location</data>
      <data key="node_type">short-term-memory-usage-function</data>
      <data key="node_category">short-term-memory-usage</data>
      <data key="node_detail">Find the newest unbroken crafting_table placement.</data>
      <data key="node_raw_command">short_term_memory_usage.find_placed_block_location("crafting_table")</data>
      <data key="node_executable">1</data>
      <data key="node_executable_commands">short_term_memory_usage.find_placed_block_location("crafting_table")</data>
      <data key="node_chain_ids">stm-retrieve-crafting-table-location-v1</data>
    </node>
    <node id="agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:go_to_that_location">
      <data key="node_label">go to that location</data>
      <data key="node_type">movement</data>
      <data key="node_category">movement</data>
      <data key="node_raw_command">!goToCoordinates($stm.crafting_table_coord.x, $stm.crafting_table_coord.y, $stm.crafting_table_coord.z, 1)</data>
      <data key="node_executable">1</data>
      <data key="node_executable_commands">!goToCoordinates($stm.crafting_table_coord.x, $stm.crafting_table_coord.y, $stm.crafting_table_coord.z, 1)</data>
      <data key="node_chain_ids">stm-retrieve-crafting-table-location-v1</data>
    </node>
    <edge id="stm-e9" source="agent:andy:instruction:stm-retrieve-crafting-table-location-v1" target="agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:remember_location">
      <data key="edge_type">success</data>
      <data key="edge_chain_ids">stm-retrieve-crafting-table-location-v1</data>
    </edge>
    <edge id="stm-e10" source="agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:remember_location" target="agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:go_to_that_location">
      <data key="edge_type">success</data>
      <data key="edge_chain_ids">stm-retrieve-crafting-table-location-v1</data>
    </edge>
  </graph>
</graphml>
`, 'utf8');

    const executed = [];
    const agent = makeTaskMemoryAgent(tempDir, async (_, command) => {
        executed.push(command);
        return 'You have reached the recalled crafting table.';
    }, {
        graphmlRuntimeImport: true,
        graphmlRuntimePath: graphPath,
    });
    const stmDir = path.join(tempDir, 'andy', 'short-term-memory');
    mkdirSync(stmDir, { recursive: true });
    writeFileSync(path.join(stmDir, 'session.txt'), [
        'ACTION place_block item=crafting_table previous_block=air result_block=crafting_table result_coord=[1,65,1] clicked_block=[1,64,1] clicked_face=up player_pos=[1,65,2] yaw=0 pitch=0 sneaking=false standing_on=[1,64,2] standing_on_block=dirt hand=main_hand tick=1 timestamp=unknown',
        'ACTION break_block item=axe previous_block=crafting_table result_block=air result_coord=[1,65,1] clicked_block=[1,65,1] clicked_face=up player_pos=[1,65,2] yaw=0 pitch=0 sneaking=false standing_on=[1,64,2] standing_on_block=dirt hand=main_hand tick=2 timestamp=unknown',
        'ACTION place_block item=crafting_table previous_block=air result_block=crafting_table result_coord=[4,66,-7] clicked_block=[4,65,-7] clicked_face=up player_pos=[4,66,-6] yaw=0 pitch=0 sneaking=false standing_on=[4,65,-6] standing_on_block=dirt hand=main_hand tick=3 timestamp=unknown',
    ].join('\n'), 'utf8');

    await agent.task_memory.init();
    const imported = agent.task_memory.resolveChainEntry('retrieve crafting table location').entry;
    assert.equal(imported?.graphml_imported, true);

    const output = await executeCommand(agent, '!runChain("retrieve crafting table location")');
    assert.match(output, /\[RUN_CHAIN\] complete chain=retrieve crafting table location/);
    assert.deepEqual(agent.chainContext.stm.crafting_table_coord, { x: 4, y: 66, z: -7 });
    assert.deepEqual(executed, ['!goToCoordinates(4, 66, -7, 1)']);
});

test('TaskMemory ignores and prunes synthetic latest-session chains', async (t) => {
    const tempDir = makeTempDir(t);
    const graphPath = path.join(tempDir, 'andy.graphml');
    writeFileSync(graphPath, `<?xml version="1.0" encoding="UTF-8"?>
<graphml xmlns="http://graphml.graphdrawing.org/xmlns">
  <graph id="mindcraft-andy" edgedefault="directed">
    <node id="agent:andy:instruction:latest-session-deadbeef1234">
      <data key="node_label">pick up water</data>
      <data key="node_type">instruction</data>
      <data key="node_chain_ids">latest-session-deadbeef1234</data>
    </node>
    <node id="agent:andy:chain-node:latest-session-deadbeef1234:collect_water">
      <data key="node_label">collect water x1</data>
      <data key="node_type">memory-unit</data>
      <data key="node_category">collect</data>
      <data key="node_raw_command">!collectBlocks(&quot;water&quot;, 1)</data>
      <data key="node_executable">1</data>
      <data key="node_executable_commands">!collectBlocks(&quot;water&quot;, 1)</data>
      <data key="node_chain_ids">latest-session-deadbeef1234</data>
    </node>
    <edge id="latest-e0" source="agent:andy:instruction:latest-session-deadbeef1234" target="agent:andy:chain-node:latest-session-deadbeef1234:collect_water">
      <data key="edge_type">success</data>
      <data key="edge_chain_ids">latest-session-deadbeef1234</data>
    </edge>
  </graph>
</graphml>
`, 'utf8');

    const agent = makeTaskMemoryAgent(tempDir, null, {
        graphmlRuntimeImport: true,
        graphmlRuntimePath: graphPath,
    });
    const agentDir = path.join(tempDir, 'andy');
    writeFileSync(path.join(agentDir, 'task_memories.json'), JSON.stringify({
        version: 3,
        entries: [{
            id: 'latest-session-deadbeef1234',
            instruction: 'pick up water',
            chain_type: 'latest-session',
            replay_steps: ['!collectBlocks("water", 1)'],
        }],
    }, null, 2), 'utf8');

    await agent.task_memory.init();

    assert.ok(!agent.task_memory.entries.some((entry) => entry.id === 'latest-session-deadbeef1234'));
    const saved = JSON.parse(readFileSync(path.join(agentDir, 'task_memories.json'), 'utf8'));
    assert.ok(!saved.entries.some((entry) => entry.id === 'latest-session-deadbeef1234'));
});

test('runChain executes pin_finder and relative ACTION nodes with runtime pin', async (t) => {
    const tempDir = makeTempDir(t);
    const executed = [];
    const bot = {
        entity: { position: { x: 8, y: 64, z: 8 } },
        modes: {
            isOn: () => true,
            setOn: () => {},
        },
        chat(message) {
            agent.chatLines.push(message);
        },
        findBlocks() {
            return [{ x: 10, y: 66, z: 10 }];
        },
        blockAt(pos) {
            const x = Math.floor(pos.x);
            const y = Math.floor(pos.y);
            const z = Math.floor(pos.z);
            if (x === 10 && z === 10 && y >= 64 && y <= 66) {
                return { name: 'oak_log', position: { x, y, z } };
            }
            if (Math.abs(x - 10) <= 2 && Math.abs(z - 10) <= 2 && y >= 67 && y <= 69) {
                return { name: 'oak_leaves', position: { x, y, z } };
            }
            return { name: 'air', position: { x, y, z }, boundingBox: 'empty' };
        },
    };
    const agent = makeTaskMemoryAgent(tempDir, async (_, command) => {
        executed.push(command);
        return command.startsWith('!replayLog')
            ? 'Replay completed successfully.'
            : 'ok';
    }, { bot });
    bot.chat = (message) => agent.chatLines.push(message);

    await agent.task_memory.init();
    addStructuredChainEntry(agent, 'v3-tree-action-test', 'mine learned tree trunk', [
        {
            key: 'find_tree_base',
            type: 'pin_finder',
            label: 'find tree base',
            pin_finder: {
                kind: 'tree.lowest_log_in_leaf_cluster',
                search_range: 32,
                log_blocks: ['oak_log'],
                leaf_blocks: ['oak_leaves'],
            },
            pin_output: 'tree_base_log',
            natural_language_algorithm: 'Find a nearby oak log near leaves, then descend to the lowest connected log.',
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
            blue_edge_target: null,
            red_edge_target: 'failure',
        },
    ]);

    const output = await executeCommand(agent, '!runChain("mine learned tree trunk")');
    assert.match(output, /\[RUN_CHAIN\] complete chain=mine learned tree trunk/);
    assert.deepEqual(agent.chainContext.pins.tree_base_log, { x: 10, y: 64, z: 10 });
    assert.equal(executed.length, 1);
    assert.match(executed[0], /^!replayLog\("chain_action_v3_tree_action_test_mine_base_log_.*\.txt", "failStop=true"\)$/);

    const logsDir = path.join(tempDir, 'andy', 'functional logs');
    const chainText = readChainLog(tempDir, /^chain_mine_learned_tree_trunk_.*\.txt$/);
    assert.match(chainText, /\[NODE_DETAIL\] node="find tree base" kind="algorithm" line=01 text="pin_finder kind: tree\.lowest_log_in_leaf_cluster"/);
    assert.match(chainText, /\[NODE_DETAIL\] node="mine base log" kind="action" line=01 text="ACTION break_block item=unknown previous_block=oak_log/);
    const actionLog = readdirSync(logsDir).find(file => /^chain_action_v3_tree_action_test_mine_base_log_.*\.txt$/.test(file));
    assert.ok(actionLog);
    const actionText = readFileSync(path.join(logsDir, actionLog), 'utf8');
    assert.match(actionText, /result_coord=\[10,64,10\]/);
    assert.match(actionText, /clicked_block=\[10,64,10\]/);
    assert.match(actionText, /player_pos=\[10\.500000,64\.000000,11\.500000\]/);
    assert.match(actionText, /standing_on=\[10,63,11\]/);
});

test('nearest-block pin finder anchors ACTION PIN templates at runtime', (t) => {
    const tempDir = makeTempDir(t);
    const bot = {
        entity: { position: { x: 8.2, y: 64, z: 8.2 } },
        findBlocks({ matching }) {
            const blocks = [
                { name: 'oak_log', position: { x: 12, y: 64, z: 12 } },
                { name: 'oak_log', position: { x: 9, y: 65, z: 9 } },
            ];
            return blocks.filter(matching).map(block => block.position);
        },
    };
    const agent = makeTaskMemoryAgent(tempDir, null, { bot });
    const logger = { append() {}, appendVerbose() {} };
    const result = agent.task_memory.executePinFinderNode({
        key: 'oak_pin',
        label: 'find oak pin',
        pin_output: 'oak_pin',
        pin_finder: {
            kind: 'block.nearest',
            block_names: ['oak_log'],
            search_range: 32,
        },
    }, logger);

    assert.equal(result.state, 'SUCCESS');
    assert.deepEqual(agent.chainContext.pins.oak_pin, { x: 9, y: 65, z: 9 });

    const built = agent.task_memory.buildActionNodeLogLines({
        action_coordinate_mode: 'relative_to_pin',
        pin_source: 'pin.oak_pin',
        action_lines: [
            'ACTION PIN break_block item=unknown result_coord=[98,69,295] clicked_block=[98,69,295] clicked_face=north player_pos=[98.700000,67.940000,293.500000] yaw=7.912 pitch=13.378 sneaking=false standing_on=[98,66,293] hand=main_hand',
            'ACTION break_block item=unknown result_coord=[+0,+1,+0] clicked_block=[+0,+1,+0] clicked_face=north player_pos=[+0.000000,+0.000000,+0.000000] yaw=0 pitch=-20 sneaking=false standing_on=[+0,+0,+0] hand=main_hand',
        ],
    });

    assert.equal(built.ok, true);
    assert.match(built.lines[0], /result_coord=\[9,65,9\]/);
    assert.match(built.lines[1], /result_coord=\[9,66,9\]/);
    assert.match(built.lines[0], /player_pos=\[9\.700000,63\.940000,7\.500000\]/);
});

test('vertical log stack pin finder anchors second-from-bottom oak log', (t) => {
    const tempDir = makeTempDir(t);
    const logs = new Set([
        '1,64,1',
        '1,65,1',
        '1,66,1',
        '5,64,0',
        '5,65,0',
        '5,66,0',
        '5,67,0',
        '2,64,2',
        '2,65,2',
    ]);
    const bot = {
        entity: { position: { x: 0, y: 64, z: 0 } },
        findBlocks({ matching }) {
            return [...logs].map((key) => {
                const [x, y, z] = key.split(',').map(Number);
                return { name: 'oak_log', position: { x, y, z } };
            }).filter(matching).map(block => block.position);
        },
        blockAt(pos) {
            const x = Math.floor(pos.x);
            const y = Math.floor(pos.y);
            const z = Math.floor(pos.z);
            return logs.has(`${x},${y},${z}`)
                ? { name: 'oak_log', position: { x, y, z } }
                : { name: 'air', position: { x, y, z }, boundingBox: 'empty' };
        },
    };
    const agent = makeTaskMemoryAgent(tempDir, null, { bot });
    const logLines = [];
    const logger = {
        append(line) {
            logLines.push(line);
        },
        appendVerbose() {},
    };
    const result = agent.task_memory.executePinFinderNode({
        key: 'oak_stack_pin',
        label: 'find local oak-log action pin',
        pin_output: 'oak_stack_pin',
        pin_finder: {
            kind: 'tree.vertical_log_stack_second_from_bottom',
            block_names: ['oak_log'],
            search_range: 32,
            min_stack_height: 3,
            ideal_stack_height: 4,
            pin_y_offset: 1,
        },
    }, logger);

    assert.equal(result.state, 'SUCCESS');
    assert.deepEqual(agent.chainContext.pins.oak_stack_pin, { x: 5, y: 65, z: 0 });
    assert.match(logLines.join('\n'), /\[NODE_DETAIL\] node="find local oak-log action pin" kind="algorithm" line=01 text="pin_finder kind: tree\.vertical_log_stack_second_from_bottom"/);
    assert.match(logLines.join('\n'), /\[PIN_SCAN\] node="find local oak-log action pin".*found_blocks=9.*valid_stacks=2/);
    assert.match(logLines.join('\n'), /\[PIN_CANDIDATE\] node="find local oak-log action pin" bottom=\[5,64,0\] height=4 pin=\[5,65,0\].*status=valid/);
});

test('vertical log stack pin finder uses Vec3-compatible blockAt coordinates', (t) => {
    const tempDir = makeTempDir(t);
    const logs = new Set([
        '3,64,3',
        '3,65,3',
        '3,66,3',
    ]);
    const bot = {
        entity: { position: new Vec3(0, 64, 0) },
        findBlocks({ matching }) {
            return [...logs].map((key) => {
                const [x, y, z] = key.split(',').map(Number);
                return { name: 'oak_log', position: new Vec3(x, y, z) };
            }).filter(matching).map(block => block.position);
        },
        blockAt(pos) {
            if (typeof pos?.floored !== 'function') {
                throw new Error('blockAt requires Vec3-compatible position');
            }
            const { x, y, z } = pos.floored();
            return logs.has(`${x},${y},${z}`)
                ? { name: 'oak_log', position: new Vec3(x, y, z) }
                : { name: 'air', position: new Vec3(x, y, z), boundingBox: 'empty' };
        },
    };
    const agent = makeTaskMemoryAgent(tempDir, null, { bot });
    const logger = { append() {}, appendVerbose() {} };
    const result = agent.task_memory.executePinFinderNode({
        key: 'oak_stack_pin',
        label: 'find local oak-log action pin',
        pin_output: 'oak_stack_pin',
        pin_finder: {
            kind: 'tree.vertical_log_stack_second_from_bottom',
            block_names: ['oak_log'],
            search_range: 32,
            min_stack_height: 3,
            ideal_stack_height: 4,
            pin_y_offset: 1,
        },
    }, logger);

    assert.equal(result.state, 'SUCCESS');
    assert.deepEqual(agent.chainContext.pins.oak_stack_pin, { x: 3, y: 65, z: 3 });
});

test('vertical log stack pin finder logs rejected candidates when no stack qualifies', (t) => {
    const tempDir = makeTempDir(t);
    const logs = new Set(['115,67,279']);
    const bot = {
        entity: { position: { x: 115, y: 67, z: 279 } },
        findBlocks({ matching }) {
            return [...logs].map((key) => {
                const [x, y, z] = key.split(',').map(Number);
                return { name: 'oak_log', position: { x, y, z } };
            }).filter(matching).map(block => block.position);
        },
        blockAt(pos) {
            const x = Math.floor(pos.x);
            const y = Math.floor(pos.y);
            const z = Math.floor(pos.z);
            return logs.has(`${x},${y},${z}`)
                ? { name: 'oak_log', position: { x, y, z } }
                : { name: 'air', position: { x, y, z }, boundingBox: 'empty' };
        },
    };
    const agent = makeTaskMemoryAgent(tempDir, null, { bot });
    const logLines = [];
    const logger = {
        append(line) {
            logLines.push(line);
        },
        appendVerbose() {},
    };
    const result = agent.task_memory.executePinFinderNode({
        key: 'oak_stack_pin',
        label: 'find local oak-log action pin',
        pin_output: 'collect_local_oak_logs_pin',
        pin_finder: {
            kind: 'tree.vertical_log_stack_second_from_bottom',
            block_names: ['oak_log'],
            search_range: 32,
            min_stack_height: 3,
            ideal_stack_height: 4,
            pin_y_offset: 1,
        },
    }, logger);

    const text = logLines.join('\n');
    assert.equal(result.state, 'FAIL');
    assert.match(result.reason, /found no pin/);
    assert.match(text, /\[NODE_DETAIL\] node="find local oak-log action pin" kind="algorithm" line=02 text="Search for oak_log within 32 blocks\."/);
    assert.match(text, /\[PIN_SCAN\] node="find local oak-log action pin".*found_blocks=1.*candidate_stacks=1.*valid_stacks=0.*reason="no stack with height >=3 and pin offset 1"/);
    assert.match(text, /\[PIN_CANDIDATE\] node="find local oak-log action pin" bottom=\[115,67,279\] height=1 pin=\[115,68,279\].*status=rejected.*reason="height 1 below required 3"/);
    assert.match(text, /\[STATE\] "FAIL pin_finder tree\.vertical_log_stack_second_from_bottom found no pin"/);
});

test('runChain build portal verifies Action 3 water flow before replaying Action 4 onward', async (t) => {
    const tempDir = makeTempDir(t);
    const executed = [];
    const portalCoord = { x: -90, y: 62, z: -179 };
    const agent = makeTaskMemoryAgent(tempDir, async (activeAgent, command) => {
        executed.push(command);
        if (command === '!runChain("find portal lava anchor")') {
            activeAgent.portal_lava_anchor = {
                pin: { x: -90, y: 62, z: -179 },
                rot: 90,
            };
            return '[RUN_CHAIN] complete chain=find portal lava anchor';
        }
        if (command === '!rotatifyPortalLogFromAnchor("portal_template_conditional.txt", "tempreplay.txt")') {
            return 'Generated rotated portal replay log.\nOutput file: bots/andy/logs/tempreplay.txt\nActions written: 53';
        }
        if (command === '!replayLog("tempreplay.txt", "failStop=true,endLine=14")') {
            return 'Replay Actions 1-3 completed successfully.';
        }
        if (command === '!replayLog("tempreplay.txt", "failStop=true,startLine=15")') {
            return 'Replay completed successfully.';
        }
        if (command === '!verifyNetherPortalNearAnchor()') {
            return 'Verified nether_portal block near stored lava-pool anchor.';
        }
        return 'ok';
    }, {
        bot: {
            blockAt(pos) {
                const same = Math.floor(pos.x) === portalCoord.x && Math.floor(pos.y) === portalCoord.y && Math.floor(pos.z) === portalCoord.z;
                return { name: same ? 'water' : 'air', position: { x: Math.floor(pos.x), y: Math.floor(pos.y), z: Math.floor(pos.z) } };
            },
        },
    });

    await agent.task_memory.init();

    const output = await executeCommand(agent, '!runChain("GOAL build_nether_portal_from_lava_pool")');

    assert.match(output, /\[RUN_CHAIN\] complete chain=GOAL build_nether_portal_from_lava_pool/);
    assert.deepEqual(executed, [
        '!runChain("find portal lava anchor")',
        '!rotatifyPortalLogFromAnchor("portal_template_conditional.txt", "tempreplay.txt")',
        '!replayLog("tempreplay.txt", "failStop=true,endLine=14")',
        '!replayLog("tempreplay.txt", "failStop=true,startLine=15")',
        '!verifyNetherPortalNearAnchor()',
    ]);
    const logText = readChainLog(tempDir, /^chain_goal_build_nether_portal_from_lava_pool_.*\.txt$/);
    assert.match(logText, /\[NODE\] "replay portal Actions 1-3"/);
    assert.match(logText, /\[COMMAND\] "!replayLog\(\\"tempreplay\.txt\\", \\"failStop=true,endLine=14\\"\)"/);
    assert.doesNotMatch(logText, /!runChain\(\\"replay portal template action chain\\"\)/);
    assert.match(logText, /\[PORTAL_WATER_CHECK\].*coord=\[-90,62,-179\].*observed=water/);
    assert.match(logText, /\[SIGNAL\] "verify water flowed after portal Action 3" → "replay portal Actions 4-end" ✔/);
});

test('portal post-Action-3 verifier breaks cobblestone and rechecks water', async (t) => {
    const tempDir = makeTempDir(t);
    const portalCoord = { x: 20, y: 64, z: 30 };
    let portalBlock = 'cobblestone';
    let breaks = 0;
    const agent = makeTaskMemoryAgent(tempDir, async (activeAgent, command) => {
        if (command === '!runChain("find portal lava anchor")') {
            activeAgent.portal_lava_anchor = { pin: { ...portalCoord }, rot: 0 };
            return '[RUN_CHAIN] complete chain=find portal lava anchor';
        }
        if (command.startsWith('!rotatifyPortalLogFromAnchor')) return 'Generated rotated portal replay log.';
        if (command.startsWith('!replayLog')) return 'Replay completed successfully.';
        if (command === '!verifyNetherPortalNearAnchor()') return 'Verified nether_portal block near stored lava-pool anchor.';
        return 'ok';
    }, {
        bot: {
            blockAt(pos) {
                const same = Math.floor(pos.x) === portalCoord.x && Math.floor(pos.y) === portalCoord.y && Math.floor(pos.z) === portalCoord.z;
                return { name: same ? portalBlock : 'air', position: { x: Math.floor(pos.x), y: Math.floor(pos.y), z: Math.floor(pos.z) } };
            },
        },
        async breakBlockAt(_, x, y, z) {
            assert.deepEqual({ x, y, z }, portalCoord);
            breaks += 1;
            portalBlock = 'water';
            return true;
        },
    });

    await agent.task_memory.init();
    const output = await executeCommand(agent, '!runChain("GOAL build_nether_portal_from_lava_pool")');

    assert.match(output, /\[RUN_CHAIN\] complete chain=GOAL build_nether_portal_from_lava_pool/);
    assert.equal(breaks, 1);
    const logText = readChainLog(tempDir, /^chain_goal_build_nether_portal_from_lava_pool_.*\.txt$/);
    assert.match(logText, /"verify water flowed after portal Action 3" → "break Action 3 cobblestone" ✘/);
    assert.match(logText, /\[PORTAL_COBBLESTONE_REPAIR\].*broken=true.*observed=water/);
    assert.match(logText, /"break Action 3 cobblestone" → "verify water flowed after portal Action 3" ✔/);
});

test('portal post-Action-3 verifier fails when water never appears', async (t) => {
    const tempDir = makeTempDir(t);
    const agent = makeTaskMemoryAgent(tempDir, null, {
        bot: {
            blockAt(pos) {
                return { name: 'lava', position: { x: Math.floor(pos.x), y: Math.floor(pos.y), z: Math.floor(pos.z) } };
            },
        },
    });
    await agent.task_memory.init();
    agent.portal_lava_anchor = { pin: { x: 1, y: 2, z: 3 }, rot: 0 };
    const lines = [];
    const logger = { append: line => lines.push(line) };
    const result = await agent.task_memory.executePortalReplayVerifyWaterFlowNode({
        chain_id: PORTAL_SEED_MEMORY_ID,
        relative_coord: [0, 0, 0],
        timeout_ms: 0,
        red_edge_target: 'break_action_003_cobblestone',
    }, logger);

    assert.equal(result.state, 'FAIL');
    assert.match(result.reason, /water did not flow/);
    assert.match(lines.join('\n'), /observed=lava/);
});

test('portal replay projection is display-only and does not execute detached ACTION nodes', async (t) => {
    const tempDir = makeTempDir(t);
    const executed = [];
    const agent = makeTaskMemoryAgent(tempDir, async (_, command) => {
        executed.push(command);
        return 'Done.';
    });
    await agent.task_memory.init();

    const output = await executeCommand(agent, '!runChain("replay portal template action chain")');

    assert.match(output, /Display-only replay-log projection; replayLog owns execution/);
    assert.deepEqual(executed, []);
});

test('runChain creates a concise default chain log, mirrors it to chat, and cleans up logging context', async (t) => {
    const tempDir = makeTempDir(t);
    const inventory = { cobblestone: 0, stone_sword: 0 };
    const agent = makeTaskMemoryAgent(tempDir, async (_, command) => {
        if (command === '!collectBlocks("stone", 1)') {
            inventory.cobblestone += 1;
            return `mock feedback for ${command}`;
        }
        if (command === '!craftRecipe("stone_sword", 1)') {
            inventory.stone_sword += 1;
            return `mock feedback for ${command}`;
        }
        if (command.startsWith('!givePlayer')) {
            return 'Steve received stone_sword.';
        }
        return `mock feedback for ${command}`;
    }, { getInventoryCounts: () => ({ ...inventory }) });

    await agent.task_memory.init();
    agent.task_memory.entries.push({
        id: 'log-chain-test',
        instruction: 'log stone sword macro',
        instruction_embedding: null,
        source_player: 'Steve',
        observed_steps: [],
        replay_steps: [
            '!collectBlocks("stone", 2)',
            '!craftRecipe("stone_sword", 1)',
            `!givePlayer("${CURRENT_SENDER_PLACEHOLDER}", "stone_sword", 1)`,
        ],
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        replay_count: 0,
        last_score: null,
    });
    agent.task_memory.save();

    const output = await executeCommand(agent, '!runChain("log stone sword macro")');
    assert.match(output, /\[RUN_CHAIN\] log=.*chain_log_stone_sword_macro_/);
    assert.match(output, /\[RUN_CHAIN\] debug_log=.*debug logs.*chain_log_stone_sword_macro_/);
    assert.equal(agent.activeChainRun, undefined);

    const logText = readConciseChainLog(tempDir, /^chain_log_stone_sword_macro_.*\.txt$/);
    const debugText = readChainLog(tempDir, /^chain_log_stone_sword_macro_.*\.txt$/);
    assert.match(logText, /^\[NODE\] "log stone sword macro"/m);
    assert.doesNotMatch(logText, /\[(?:COMMAND|OUTPUT|STATE|SIGNAL_IN|SUBCHAIN_START|SUBCHAIN_END|CONTEXT_RESET)\]/);
    assert.match(debugText, /\[COMMAND\] "!collectBlocks\(\\"stone\\", 1\)"/);
    assert.match(debugText, /\[OUTPUT\] "mock feedback for !collectBlocks\(\\"stone\\", 1\)"/);
    assert.match(debugText, /\[STATE\] "SUCCESS progress=2\/2 inventory gain target verified"/);
    assert.match(debugText, /\[RUN_START\] chain=log stone sword macro/);
    assert.doesNotMatch(logText, /\[CHAIN_|\[LOG\]\s+schema=/);

    const collectSignal = '[SIGNAL] "collect stone x2" → "craft stone sword x1" ✔';
    assert.match(logText, new RegExp(collectSignal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    assert.ok(agent.chatLines.includes(collectSignal));
    for (const chatLine of agent.chatLines) {
        assert.match(chatLine.trimStart(), /^\[(NODE|SIGNAL|P|P\+|S_START)\]/);
        assert.doesNotMatch(chatLine, /\[RESULT\]/);
    }
});

test('nested runChain instructions append into the root chain log without creating subchain files', async (t) => {
    const tempDir = makeTempDir(t);
    const inventory = { wooden_sword: 0 };
    let agent;
    agent = makeTaskMemoryAgent(tempDir, async (_, command) => {
        if (command.startsWith('!runChain(')) {
            return executeCommand(agent, command);
        }
        if (command === '!craftRecipe("wooden_sword", 1)') {
            inventory.wooden_sword += 1;
            return 'Successfully crafted wooden_sword.';
        }
        return `mock feedback for ${command}`;
    }, { getInventoryCounts: () => ({ ...inventory }) });

    await agent.task_memory.init();
    addRunChainEntry(agent, 'nested-log-child', 'nested log child', [
        '!craftRecipe("wooden_sword", 1)',
    ]);
    addRunChainEntry(agent, 'nested-log-root', 'nested log root', [
        '!runChain("nested log child")',
    ]);

    const output = await executeCommand(agent, '!runChain("nested log root")');

    assert.match(output, /\[RUN_CHAIN\] complete chain=nested log root/);
    const logDir = path.join(tempDir, 'andy', 'logs');
    const debugLogDir = path.join(tempDir, 'andy', 'debug logs');
    const chainLogs = readdirSync(logDir).filter(file => /^chain_.*\.txt$/.test(file));
    const debugChainLogs = readdirSync(debugLogDir).filter(file => /^chain_.*\.txt$/.test(file));
    assert.equal(chainLogs.length, 1);
    assert.deepEqual(debugChainLogs, chainLogs);
    assert.match(chainLogs[0], /^chain_nested_log_root_/);
    assert.equal(chainLogs.some(file => file.startsWith('chain_nested_log_child_')), false);

    const logText = readFileSync(path.join(logDir, chainLogs[0]), 'utf8');
    const debugText = readFileSync(path.join(debugLogDir, chainLogs[0]), 'utf8');
    assert.match(logText, /^\[NODE\] "nested log root"/m);
    assert.doesNotMatch(logText, /\[(?:SUBCHAIN_START|SUBCHAIN_END|COMMAND|OUTPUT|STATE|SIGNAL_IN)\]/);
    assert.match(logText, /^    \[S_START\] "craft wooden sword x1"/m);
    assert.match(logText, /^  \[SIGNAL\] "nested log child" → "craft wooden sword x1" ✔/m);
    assert.match(debugText, /^  \[SUBCHAIN_START\] chain="nested log child" chain_id="nested-log-child"/m);
    assert.match(debugText, /^  \[NODE\] "nested log child"/m);
    assert.match(debugText, /^    \[COMMAND\] "!craftRecipe\(\\"wooden_sword\\", 1\)"/m);
    assert.match(debugText, /^  \[SUBCHAIN_END\] chain="nested log child" chain_id="nested-log-child" result=success/m);
    assert.match(debugText, /\[RUN_END\] result=success success=true/);
    assert.equal(agent.activeChainRun, undefined);
});

test('runChain keeps long debug output out of concise logs and mirrored chat', async (t) => {
    const tempDir = makeTempDir(t);
    const longFeedback = `crafted wooden_sword with diagnostic payload ${'x'.repeat(160)}`;
    const inventory = { wooden_sword: 0 };
    const agent = makeTaskMemoryAgent(tempDir, async (_, command) => {
        if (command === '!craftRecipe("wooden_sword", 1)') {
            inventory.wooden_sword += 1;
            return longFeedback;
        }
        return 'ok';
    }, { getInventoryCounts: () => ({ ...inventory }) });
    settings.chain_log_chat_max_length = 80;

    await agent.task_memory.init();
    addRunChainEntry(agent, 'long-chat-log-test', 'long chat log chain', [
        '!craftRecipe("wooden_sword", 1)',
    ]);

    const output = await executeCommand(agent, '!runChain("long chat log chain")');
    assert.match(output, /\[RUN_CHAIN\] complete chain=long chat log chain/);

    const logText = readChainLog(tempDir, /^chain_long_chat_log_chain_.*\.txt$/);
    assertDefaultChainLogTags(logText);
    assert.match(logText, new RegExp(longFeedback));
    const conciseText = readConciseChainLog(tempDir, /^chain_long_chat_log_chain_.*\.txt$/);
    assert.doesNotMatch(conciseText, new RegExp(longFeedback));
    assert.equal(agent.chatLines.some(line => line.includes(longFeedback)), false);
    assert.equal(agent.chatLines.some(line => line.trimStart().startsWith('[OUTPUT]')), false);
});

test('runChain verbose option keeps detailed debug lines in the file but not chat', async (t) => {
    const tempDir = makeTempDir(t);
    const inventory = { wooden_sword: 0 };
    const agent = makeTaskMemoryAgent(tempDir, async (_, command) => {
        if (command === '!craftRecipe("wooden_sword", 1)') {
            inventory.wooden_sword += 1;
            return 'Successfully crafted wooden_sword.';
        }
        return 'ok';
    }, { getInventoryCounts: () => ({ ...inventory }) });

    await agent.task_memory.init();
    addRunChainEntry(agent, 'verbose-log-test', 'verbose log chain', [
        '!craftRecipe("wooden_sword", 1)',
    ]);

    const output = await executeCommand(agent, '!runChain("verbose log chain", "verbose=true")');
    assert.match(output, /\[RUN_CHAIN\] complete chain=verbose log chain/);

    const logText = readChainLog(tempDir, /^chain_verbose_log_chain_.*\.txt$/);
    const conciseText = readConciseChainLog(tempDir, /^chain_verbose_log_chain_.*\.txt$/);
    assert.match(logText, /\[RUN_START\] chain=verbose log chain/);
    assert.match(logText, /\[RESULT\]/);
    assert.match(logText, /\[RUN_END\] result=success success=true/);
    assert.doesNotMatch(conciseText, /\[(?:RUN_START|RESULT|RUN_END|COMMAND|OUTPUT|STATE)\]/);
    assert.equal(agent.chatLines.some(line => line.startsWith('[RESULT]')), false);
    assert.equal(agent.chatLines.some(line => line.startsWith('[RUN_START]')), false);
});

test('collect macro parser extracts item and target from labels and commands', () => {
    const fromLabel = parseCollectMacroNode({ label: 'collect oak log x3' });
    assert.equal(fromLabel.item, 'oak_log');
    assert.equal(fromLabel.blockToBreak, 'oak_log');
    assert.equal(fromLabel.verifyItem, 'oak_log');
    assert.equal(fromLabel.targetCount, 3);
    assert.equal(fromLabel.pureActionCommand, '!collectBlocks("oak_log", 1)');

    const fromCommand = parseCollectMacroNode('!collectBlocks("oak_log", 3)');
    assert.equal(fromCommand.item, 'oak_log');
    assert.equal(fromCommand.targetCount, 3);
    assert.equal(fromCommand.successMode, 'gain');

    const genericLogs = parseCollectMacroNode({
        label: 'collect logs x3',
        raw_command: '!collectBlocks("{{selected_log_type}}", 3)',
        command_template: '!collectBlocks("{{selected_log_type}}", 3)',
        binding_key: 'selected_log_type',
        block_to_break: 'log',
        verify_item: 'log',
        output_family: 'logs',
    });
    assert.equal(genericLogs.blockToBreak, 'log');
    assert.equal(genericLogs.verifyItem, 'log');
    assert.equal(genericLogs.outputFamily, 'logs');
    assert.equal(genericLogs.bindingKey, 'selected_log_type');
    assert.equal(genericLogs.pureActionCommand, '!collectBlocks("{{selected_log_type}}", 1)');

    const stone = parseCollectMacroNode({ label: 'collect stone x3' });
    assert.equal(stone.blockToBreak, 'stone');
    assert.equal(stone.verifyItem, 'cobblestone');
    assert.equal(stone.targetCount, 3);
    assert.equal(stone.pureActionCommand, '!collectBlocks("stone", 1)');
    assert.equal(stone.successCondition, 'inventory cobblestone gained >= 3');

    const iron = parseCollectMacroNode('!collectBlocks("iron_ore", 2)');
    assert.equal(iron.blockToBreak, 'iron_ore');
    assert.equal(iron.verifyItem, 'raw_iron');
    assert.equal(iron.successCondition, 'inventory raw_iron gained >= 2');

    const deepslateIron = parseCollectMacroNode('!collectBlocks("deepslate_iron_ore", 1)');
    assert.equal(deepslateIron.blockToBreak, 'deepslate_iron_ore');
    assert.equal(deepslateIron.verifyItem, 'raw_iron');
});

test('craft missing requirements parser only reads structured It requires pairs', () => {
    const woodenPickaxe = parseMissingRequirements(
        'You do not have the resources to craft a wooden_pickaxe. It requires: oak_planks: 3, stick: 2.',
    );
    assert.deepEqual(woodenPickaxe, [
        { item: 'oak_planks', count: 3 },
        { item: 'stick', count: 2 },
    ]);
    assert.equal(woodenPickaxe.some(requirement => requirement.item === 'the'), false);

    assert.deepEqual(
        parseMissingRequirements('Action output: | It requires: iron_ingot: 2, stick: 1. |'),
        [
            { item: 'iron_ingot', count: 2 },
            { item: 'stick', count: 1 },
        ],
    );
    assert.deepEqual(parseMissingRequirements('You do not have the resources.'), []);
});

test('failure node decoder classifies deterministic v1 repair cases', (t) => {
    const baseDir = makeTempDir(t);
    const agent = makeTaskMemoryAgent(baseDir);
    const memory = agent.task_memory;

    const missingRequirements = memory.decodeFailureContext({
        raw_reason: 'You do not have the resources to craft a wooden_pickaxe. It requires: oak_planks: 3, stick: 2.',
        recent_outputs: [],
    });
    assert.equal(missingRequirements.reasonType, 'missing_craft_requirements');
    assert.deepEqual(missingRequirements.requirements, [
        { item: 'oak_planks', count: 3 },
        { item: 'stick', count: 2 },
    ]);

    const craftingTable = memory.decodeFailureContext({
        raw_reason: 'Recipe requires craftingTable, but one was not supplied',
        recent_outputs: [],
    });
    assert.equal(craftingTable.reasonType, 'missing_or_unusable_crafting_table');
    assert.deepEqual(craftingTable.repairCommands, ['!craftRecipe("crafting_table", 1)']);
    assert.equal(craftingTable.preferredGraphChain, 'craft crafting table');

    const runtime = memory.decodeFailureContext({
        raw_reason: 'path not found and command timed out',
        recent_outputs: [],
    });
    assert.equal(runtime.reasonType, 'pathfinding_or_runtime_failure');
});

test('missing crafting table failure repairs through craft-table chain and resumes source chain', async (t) => {
    const tempDir = makeTempDir(t);
    const inventory = { crafting_table: 0, wooden_sword: 0 };
    const executed = [];
    const agent = makeTaskMemoryAgent(tempDir, async (_, command) => {
        executed.push(command);
        if (command === '!craftRecipe("wooden_sword", 1)') {
            if (inventory.crafting_table <= 0) {
                return 'Failed to craft wooden_sword: Recipe requires craftingTable, but one was not supplied';
            }
            inventory.wooden_sword += 1;
            return 'Successfully crafted wooden_sword.';
        }
        if (command === '!runChain("craft crafting table")') {
            inventory.crafting_table = 1;
            return '[RUN_CHAIN] complete chain=craft crafting table';
        }
        if (command === '!craftRecipe("crafting_table", 1)') {
            inventory.crafting_table = 1;
            return 'Successfully crafted crafting_table.';
        }
        return 'ok';
    }, { getInventoryCounts: () => ({ ...inventory }) });

    await agent.task_memory.init();
    addRunChainEntry(agent, 'missing-crafting-table-repair-test', 'craft sword missing table repair', [
        '!craftRecipe("wooden_sword", 1)',
    ]);

    const output = await executeCommand(agent, '!runChain("craft sword missing table repair")');

    assert.match(output, /\[RUN_CHAIN\] complete chain=craft sword missing table repair/);
    assert.deepEqual(executed, [
        '!craftRecipe("wooden_sword", 1)',
        '!runChain("craft crafting table")',
        '!craftRecipe("wooden_sword", 1)',
    ]);
    assert.equal(executed.includes('!runChain("retrieve crafting table location")'), false);
    assert.equal(inventory.wooden_sword, 1);

    const logText = readChainLog(tempDir, /^chain_craft_sword_missing_table_repair_.*\.txt$/);
    assert.match(logText, /\[FAILURE_NODE\] reason_type="missing_or_unusable_crafting_table"/);
    assert.match(logText, /\[SIGNAL\] "Lackage" → "craft crafting table" ✔/);
    assert.match(logText, /\[FAILURE_NODE\] repair complete, returning S-signal to chain="craft sword missing table repair" source_node="craft wooden sword x1"/);
    assert.match(logText, /\[STATE\] "REPAIR failure repair complete; resume at craft wooden sword x1"/);
    assert.match(logText, /\[SIGNAL_IN\] "craft wooden sword x1" ← P/);
    assert.doesNotMatch(logText, /retrieve crafting table location/);
});

test('failure lackage routes to final failure after more than three signals from the same source', async (t) => {
    const tempDir = makeTempDir(t);
    const executed = [];
    const agent = makeTaskMemoryAgent(tempDir, async (_, command) => {
        executed.push(command);
        if (command === '!craftRecipe("wooden_sword", 1)') {
            return 'Failed to craft wooden_sword: Recipe requires craftingTable, but one was not supplied';
        }
        if (command === '!runChain("craft crafting table")') {
            return '[RUN_CHAIN] complete chain=craft crafting table';
        }
        return 'ok';
    }, { getInventoryCounts: () => ({ crafting_table: 1, wooden_sword: 0 }) });

    await agent.task_memory.init();
    addRunChainEntry(agent, 'lackage-source-limit-test', 'craft sword stuck lackage repair', [
        '!craftRecipe("wooden_sword", 1)',
    ]);

    const output = await executeCommand(agent, '!runChain("craft sword stuck lackage repair")');

    assert.match(output, /\[RUN_CHAIN\] aborted at node=craft wooden sword x1/);
    assert.equal(executed.filter(command => command === '!craftRecipe("wooden_sword", 1)').length, 4);
    assert.equal(executed.filter(command => command === '!runChain("craft crafting table")').length, 3);

    const logText = readChainLog(tempDir, /^chain_craft_sword_stuck_lackage_repair_.*\.txt$/);
    assert.match(logText, /\[FAILURE_NODE\] source_signal_count=4 limit=3 chain="craft sword stuck lackage repair" source_node="craft wooden sword x1"/);
    assert.match(logText, /\[FAILURE_NODE\] final_failure_route reason="failure repair signal limit exceeded for craft wooden sword x1"/);
    assert.match(logText, /\[STATE\] "FAIL failure repair signal limit exceeded for craft wooden sword x1"/);
});

test('missing crafting table repair skips self-referential graph repair chain', async (t) => {
    const tempDir = makeTempDir(t);
    const executed = [];
    const agent = makeTaskMemoryAgent(tempDir, async (_, command) => {
        executed.push(command);
        if (command === '!craftRecipe("crafting_table", 1)') {
            return 'Successfully crafted crafting_table.';
        }
        return '[RUN_CHAIN] should not run self-referential repair chain';
    });
    const logLines = [];
    const logger = {
        append(line) {
            logLines.push(line);
        },
        appendVerbose(line) {
            logLines.push(line);
        },
        appendCommandFeedback(command, feedback, success) {
            logLines.push(`[COMMAND_FEEDBACK] command=${command} success=${success} feedback=${feedback}`);
        },
    };

    await agent.task_memory.init();
    const repair = await agent.task_memory.runMissingCraftingTableRepair({
        reasonType: 'missing_or_unusable_crafting_table',
        repairCommands: ['!craftRecipe("crafting_table", 1)'],
        preferredGraphChain: 'craft crafting table',
        requirements: [],
    }, logger, [], {
        chain_name: 'craft crafting table',
        chain_id: CRAFTING_TABLE_MEMORY_ID,
    });

    assert.equal(repair.repaired, true);
    assert.deepEqual(executed, ['!craftRecipe("crafting_table", 1)']);
    assert.match(logLines.join('\n'), /\[FAILURE_NODE\] skipped_self_referential_repair_chain="craft crafting table"/);
});

test('runChain collect macro repeats collect x1 and counts only verified inventory gains', async (t) => {
    const tempDir = makeTempDir(t);
    const executed = [];
    const inventory = { oak_log: 0, stick: 0 };
    const agent = makeTaskMemoryAgent(tempDir, async (_, command) => {
        executed.push(command);
        if (command === '!collectBlocks("oak_log", 1)') {
            if (executed.filter(item => item === command).length !== 2) {
                inventory.oak_log += 1;
            }
            return 'Collected maybe oak_log.';
        }
        if (command === '!searchForBlock("oak_log", 511)') {
            return 'Found non-destructive path. You have reached at 1, 2, 3.';
        }
        if (command === '!craftRecipe("stick", 1)') {
            inventory.stick += 1;
            return 'Successfully crafted stick.';
        }
        return 'ok';
    }, { getInventoryCounts: () => ({ ...inventory }) });

    await agent.task_memory.init();
    addRunChainEntry(agent, 'collect-repeat-test', 'collect oak logs verified', [
        '!collectBlocks("oak_log", 3)',
        '!craftRecipe("stick", 1)',
    ]);

    const output = await executeCommand(agent, '!runChain("collect oak logs verified")');
    assert.match(output, /\[RUN_CHAIN\] complete chain=collect oak logs verified/);
    assert.deepEqual(executed.filter(command => command === '!collectBlocks("oak_log", 1)'), [
        '!collectBlocks("oak_log", 1)',
        '!collectBlocks("oak_log", 1)',
        '!collectBlocks("oak_log", 1)',
        '!collectBlocks("oak_log", 1)',
    ]);

    const logText = readChainLog(tempDir, /^chain_collect_oak_logs_verified_.*\.txt$/);
    assertDefaultChainLogTags(logText);
    assert.match(logText, /\[STATE\] "REPAIR repair_attempt=1 no verified inventory progress; searching again"/);
    assert.match(logText, /\[STATE\] "REPEAT progress=1\/3 progress made but target not reached"/);
    assert.match(logText, /\[STATE\] "SUCCESS progress=3\/3 inventory gain target verified"/);
    assert.match(logText, /\[SIGNAL\] "collect oak log x3" → "craft stick x1" ✔/);
});

test('runChain collect path timeout triggers repair before retrying same node', async (t) => {
    const tempDir = makeTempDir(t);
    const executed = [];
    const inventory = { oak_log: 0 };
    const agent = makeTaskMemoryAgent(tempDir, async (_, command) => {
        executed.push(command);
        if (command === '!collectBlocks("oak_log", 1)') {
            if (executed.filter(item => item === command).length === 1) {
                return 'path timeout while digging oak_log';
            }
            inventory.oak_log += 1;
            return 'Collected 1 oak_log.';
        }
        if (command === '!searchForBlock("oak_log", 511)') {
            return 'Found non-destructive path. You have reached at 1, 2, 3.';
        }
        return 'ok';
    }, { getInventoryCounts: () => ({ ...inventory }) });

    await agent.task_memory.init();
    addRunChainEntry(agent, 'collect-repair-test', 'repair oak collection', [
        '!collectBlocks("oak_log", 1)',
    ]);

    const output = await executeCommand(agent, '!runChain("repair oak collection")');
    assert.match(output, /\[RUN_CHAIN\] complete chain=repair oak collection/);
    assert.deepEqual(executed, [
        '!collectBlocks("oak_log", 1)',
        '!searchForBlock("oak_log", 511)',
        '!collectBlocks("oak_log", 1)',
    ]);
});

test('runChain collect stone verifies cobblestone progress for a stone axe chain', async (t) => {
    const tempDir = makeTempDir(t);
    const executed = [];
    const inventory = { cobblestone: 0, stone_axe: 0 };
    const agent = makeTaskMemoryAgent(tempDir, async (_, command) => {
        executed.push(command);
        if (command === '!collectBlocks("stone", 1)') {
            inventory.cobblestone += 1;
            return 'Collected 1 stone.';
        }
        if (command === '!craftRecipe("stone_axe", 1)') {
            inventory.stone_axe += 1;
            return 'Successfully crafted stone_axe.';
        }
        return 'ok';
    }, { getInventoryCounts: () => ({ ...inventory }) });

    await agent.task_memory.init();
    addRunChainEntry(agent, 'stone-axe-chain-test', 'stone axe verified drops', [
        '!collectBlocks("stone", 3)',
        '!craftRecipe("stone_axe", 1)',
    ]);

    const output = await executeCommand(agent, '!runChain("stone axe verified drops")');
    assert.match(output, /\[RUN_CHAIN\] complete chain=stone axe verified drops/);
    assert.deepEqual(executed.filter(command => command === '!collectBlocks("stone", 1)'), [
        '!collectBlocks("stone", 1)',
        '!collectBlocks("stone", 1)',
        '!collectBlocks("stone", 1)',
    ]);

    const logText = readChainLog(tempDir, /^chain_stone_axe_verified_drops_.*\.txt$/);
    assertDefaultChainLogTags(logText);
    assert.match(logText, /\[STATE\] "SUCCESS progress=3\/3 inventory gain target verified"/);
    assert.match(logText, /\[SIGNAL\] "collect stone x3" → "craft stone axe x1" ✔/);
});

test('runChain collect iron_ore verifies raw_iron progress', async (t) => {
    const tempDir = makeTempDir(t);
    const executed = [];
    const inventory = { raw_iron: 0 };
    const agent = makeTaskMemoryAgent(tempDir, async (_, command) => {
        executed.push(command);
        if (command === '!collectBlocks("iron_ore", 1)') {
            inventory.raw_iron += 1;
            return 'Collected 1 iron_ore.';
        }
        return 'ok';
    }, { getInventoryCounts: () => ({ ...inventory }) });

    await agent.task_memory.init();
    addRunChainEntry(agent, 'iron-ore-drop-test', 'iron ore verified drops', [
        '!collectBlocks("iron_ore", 2)',
    ]);

    const output = await executeCommand(agent, '!runChain("iron ore verified drops")');
    assert.match(output, /\[RUN_CHAIN\] complete chain=iron ore verified drops/);
    assert.deepEqual(executed, [
        '!collectBlocks("iron_ore", 1)',
        '!collectBlocks("iron_ore", 1)',
    ]);

    const logText = readChainLog(tempDir, /^chain_iron_ore_verified_drops_.*\.txt$/);
    assertDefaultChainLogTags(logText);
    assert.match(logText, /\[STATE\] "SUCCESS progress=2\/2 inventory gain target verified"/);
});

test('runChain collect no-progress attempts eventually fail without firing next node', async (t) => {
    const tempDir = makeTempDir(t);
    const executed = [];
    const inventory = { oak_log: 0, stick: 0 };
    const agent = makeTaskMemoryAgent(tempDir, async (_, command) => {
        executed.push(command);
        if (command === '!collectBlocks("oak_log", 1)') {
            return 'Could not collect oak_log: no reachable oak_log found.';
        }
        if (command === '!searchForBlock("oak_log", 511)') {
            return 'No oak_log found nearby.';
        }
        if (command === '!moveAway(4)') {
            return 'Moved away.';
        }
        if (command === '!craftRecipe("stick", 1)') {
            inventory.stick += 1;
            return 'Successfully crafted stick.';
        }
        return 'ok';
    }, { getInventoryCounts: () => ({ ...inventory }) });

    await agent.task_memory.init();
    addRunChainEntry(agent, 'collect-fail-test', 'fail oak collection', [
        '!collectBlocks("oak_log", 1)',
        '!craftRecipe("stick", 1)',
    ]);

    const output = await executeCommand(agent, '!runChain("fail oak collection")');
    assert.match(output, /\[RUN_CHAIN\] aborted at node=collect oak log x1/);
    assert.match(output, /maxNoProgressAttempts exceeded/);
    assert.equal(executed.includes('!craftRecipe("stick", 1)'), false);
});

test('runChain craft node success is verified by inventory', async (t) => {
    const tempDir = makeTempDir(t);
    const inventory = { wooden_sword: 0 };
    const executed = [];
    const agent = makeTaskMemoryAgent(tempDir, async (_, command) => {
        executed.push(command);
        if (command === '!craftRecipe("wooden_sword", 1)') {
            inventory.wooden_sword += 1;
            return 'Successfully crafted wooden_sword.';
        }
        return 'ok';
    }, { getInventoryCounts: () => ({ ...inventory }) });

    await agent.task_memory.init();
    addRunChainEntry(agent, 'craft-verify-test', 'craft verified sword', [
        '!craftRecipe("wooden_sword", 1)',
    ]);

    const output = await executeCommand(agent, '!runChain("craft verified sword")');
    assert.match(output, /\[RUN_CHAIN\] complete chain=craft verified sword/);
    assert.deepEqual(executed, ['!craftRecipe("wooden_sword", 1)']);
});

test('runChain craft verifier accepts crafted tools in held item', async (t) => {
    const tempDir = makeTempDir(t);
    const inventory = { wooden_pickaxe: 0 };
    const executed = [];
    const agent = makeTaskMemoryAgent(tempDir, async (activeAgent, command) => {
        executed.push(command);
        if (command === '!craftRecipe("wooden_pickaxe", 1)') {
            activeAgent.bot.heldItem = { name: 'wooden_pickaxe', count: 1 };
            return 'Successfully crafted wooden_pickaxe.';
        }
        if (command === '!searchForBlock("stone", 511)') {
            return 'Found stone at (1, 62, 1).';
        }
        return 'ok';
    }, { getInventoryCounts: () => ({ ...inventory }) });

    await agent.task_memory.init();
    addRunChainEntry(agent, 'craft-held-tool-test', 'craft held pickaxe then search stone', [
        '!craftRecipe("wooden_pickaxe", 1)',
        '!searchForBlock("stone", 511)',
    ]);

    const output = await executeCommand(agent, '!runChain("craft held pickaxe then search stone")');
    assert.match(output, /\[RUN_CHAIN\] complete chain=craft held pickaxe then search stone/);
    assert.deepEqual(executed, [
        '!craftRecipe("wooden_pickaxe", 1)',
        '!searchForBlock("stone", 511)',
    ]);

    const logText = readChainLog(tempDir, /^chain_craft_held_pickaxe_then_search_stone_.*\.txt$/);
    assertDefaultChainLogTags(logText);
    assert.match(logText, /\[CRAFT_VERIFY\] target=wooden_pickaxe before=0 after=1 held=wooden_pickaxe/);
    assert.match(logText, /\[SIGNAL\] "craft wooden pickaxe x1" → "search stone" ✔/);
});

test('runChain craft verifier accepts crafted tools in hotbar slots', async (t) => {
    const tempDir = makeTempDir(t);
    const inventory = { wooden_pickaxe: 0 };
    const executed = [];
    const hotbar = Array(45).fill(null);
    const agent = makeTaskMemoryAgent(tempDir, async (activeAgent, command) => {
        executed.push(command);
        if (command === '!craftRecipe("wooden_pickaxe", 1)') {
            activeAgent.bot.inventory.slots[36] = { name: 'wooden_pickaxe', count: 1 };
            return 'Successfully crafted wooden_pickaxe.';
        }
        return 'ok';
    }, {
        getInventoryCounts: () => ({ ...inventory }),
        bot: {
            inventory: {
                slots: hotbar,
                items: () => [],
            },
        },
    });

    await agent.task_memory.init();
    addRunChainEntry(agent, 'craft-hotbar-tool-test', 'craft hotbar pickaxe', [
        '!craftRecipe("wooden_pickaxe", 1)',
    ]);

    const output = await executeCommand(agent, '!runChain("craft hotbar pickaxe")');
    assert.match(output, /\[RUN_CHAIN\] complete chain=craft hotbar pickaxe/);
    assert.deepEqual(executed, ['!craftRecipe("wooden_pickaxe", 1)']);

    const logText = readChainLog(tempDir, /^chain_craft_hotbar_pickaxe_.*\.txt$/);
    assertDefaultChainLogTags(logText);
    assert.match(logText, /\[CRAFT_VERIFY\] target=wooden_pickaxe before=0 after=1 held=none/);
});

test('runChain craft verifier retries after successful feedback until inventory refreshes', async (t) => {
    const tempDir = makeTempDir(t);
    let crafted = false;
    let readsAfterCraft = 0;
    const executed = [];
    const agent = makeTaskMemoryAgent(tempDir, async (_, command) => {
        executed.push(command);
        if (command === '!craftRecipe("wooden_pickaxe", 1)') {
            crafted = true;
            return 'Successfully crafted wooden_pickaxe.';
        }
        return 'ok';
    }, {
        getInventoryCounts: () => {
            if (!crafted) {
                return { wooden_pickaxe: 0 };
            }
            readsAfterCraft += 1;
            return { wooden_pickaxe: readsAfterCraft >= 2 ? 1 : 0 };
        },
    });

    await agent.task_memory.init();
    addRunChainEntry(agent, 'craft-delayed-inventory-test', 'craft delayed pickaxe', [
        '!craftRecipe("wooden_pickaxe", 1)',
    ]);

    const output = await executeCommand(agent, '!runChain("craft delayed pickaxe")');
    assert.match(output, /\[RUN_CHAIN\] complete chain=craft delayed pickaxe/);
    assert.deepEqual(executed, ['!craftRecipe("wooden_pickaxe", 1)']);

    const logText = readChainLog(tempDir, /^chain_craft_delayed_pickaxe_.*\.txt$/);
    assertDefaultChainLogTags(logText);
    const verifyLines = logText.split('\n').filter(line => line.trimStart().startsWith('[CRAFT_VERIFY] target=wooden_pickaxe'));
    assert.ok(verifyLines.length >= 2);
    assert.match(verifyLines[0], /after=0/);
    assert.match(verifyLines.at(-1), /after=1/);
});

test('P-signal skips craft node when inventory already has output item', async (t) => {
    const tempDir = makeTempDir(t);
    const inventory = { crafting_table: 1 };
    const executed = [];
    const agent = makeTaskMemoryAgent(tempDir, async (_, command) => {
        executed.push(command);
        return 'Should not craft.';
    }, { getInventoryCounts: () => ({ ...inventory }) });

    await agent.task_memory.init();
    addRunChainEntry(agent, 'p-signal-skip-craft-test', 'p signal skip craft', [
        '!craftRecipe("crafting_table", 1)',
    ]);

    const output = await executeCommand(agent, '!runChain("p signal skip craft")');

    assert.match(output, /\[RUN_CHAIN\] complete chain=p signal skip craft/);
    assert.deepEqual(executed, []);
    const logText = readChainLog(tempDir, /^chain_p_signal_skip_craft_.*\.txt$/);
    assert.match(logText, /\[SIGNAL_IN\] "craft crafting table x1" ← P/);
    assert.match(logText, /\[STATE\] "SUCCESS p_signal inventory already contains crafting_table"/);
    assert.doesNotMatch(logText, /\[SIGNAL_IN\] "craft crafting table x1" ← S/);
});

test('P-signal treats planks and logs as item-family equivalents', async (t) => {
    const tempDir = makeTempDir(t);
    const executed = [];
    const agent = makeTaskMemoryAgent(tempDir, async (_, command) => {
        executed.push(command);
        return 'Should not craft.';
    }, {
        inventoryCounts: {
            oak_planks: 3,
            birch_log: 5,
        },
    });

    await agent.task_memory.init();
    addRunChainEntry(agent, 'family-equivalence-test', 'family equivalent inventory', [
        '!craftRecipe("acacia_planks", 3)',
    ]);

    const output = await executeCommand(agent, '!runChain("family equivalent inventory")');

    assert.match(output, /\[RUN_CHAIN\] complete chain=family equivalent inventory/);
    assert.deepEqual(executed, []);
    const logText = readChainLog(tempDir, /^chain_family_equivalent_inventory_.*\.txt$/);
    assert.match(logText, /\[P\].*"craft acacia planks x3" ✔/);
    assert.match(logText, /\[STATE\] "SUCCESS p_scan inventory already satisfies acacia_planks"/);
});

test('P-signal triggers S-signal when craft inventory condition is not satisfied', async (t) => {
    const tempDir = makeTempDir(t);
    const inventory = { crafting_table: 0 };
    const executed = [];
    const agent = makeTaskMemoryAgent(tempDir, async (_, command) => {
        executed.push(command);
        if (command === '!craftRecipe("crafting_table", 1)') {
            inventory.crafting_table += 1;
            return 'Successfully crafted crafting_table.';
        }
        return 'ok';
    }, { getInventoryCounts: () => ({ ...inventory }) });

    await agent.task_memory.init();
    addRunChainEntry(agent, 'p-signal-runs-craft-test', 'p signal runs craft', [
        '!craftRecipe("crafting_table", 1)',
    ]);

    const output = await executeCommand(agent, '!runChain("p signal runs craft")');

    assert.match(output, /\[RUN_CHAIN\] complete chain=p signal runs craft/);
    assert.deepEqual(executed, ['!craftRecipe("crafting_table", 1)']);
    const logText = readChainLog(tempDir, /^chain_p_signal_runs_craft_.*\.txt$/);
    assert.match(logText, /\[SIGNAL_IN\] "craft crafting table x1" ← P/);
    assert.match(logText, /\[STATE\] "REQUIRES_ACTION p_signal condition not satisfied"/);
    assert.match(logText, /\[SIGNAL\] "p signal runs craft" → "craft crafting table x1" ✔/);
    assert.match(logText, /\[STATE\] "SUCCESS condition=inventory_increase inventory increased by required quantity"/);
});

test('runChain craft command success without inventory target is not SUCCESS', async (t) => {
    const tempDir = makeTempDir(t);
    const inventory = { wooden_sword: 0 };
    const executed = [];
    const agent = makeTaskMemoryAgent(tempDir, async (_, command) => {
        executed.push(command);
        if (command === '!craftRecipe("wooden_sword", 1)') {
            return 'Successfully crafted wooden_sword.';
        }
        if (command.startsWith('!givePlayer')) {
            return 'Steve received wooden_sword.';
        }
        return 'ok';
    }, { getInventoryCounts: () => ({ ...inventory }) });

    await agent.task_memory.init();
    addRunChainEntry(agent, 'craft-fail-test', 'craft unverified sword', [
        '!craftRecipe("wooden_sword", 1)',
        '!givePlayer("Steve", "wooden_sword", 1)',
    ]);

    const output = await executeCommand(agent, '!runChain("craft unverified sword")');
    assert.match(output, /\[RUN_CHAIN\] aborted at node=craft wooden sword x1/);
    assert.match(output, /inventory target was not verified/);
    assert.equal(executed.includes('!givePlayer("Steve", "wooden_sword", 1)'), false);
});

test('runChain craft repair uses structured requirements and retries original craft', async (t) => {
    const tempDir = makeTempDir(t);
    const inventory = { oak_planks: 0, stick: 0, wooden_pickaxe: 0 };
    const executed = [];
    const agent = makeTaskMemoryAgent(tempDir, async (_, command) => {
        executed.push(command);
        const match = command.match(/^!craftRecipe\("([^"]+)",\s*(\d+)\)$/);
        const item = match?.[1];
        const count = Number.parseInt(match?.[2] || '1', 10);
        if (item === 'wooden_pickaxe') {
            if (inventory.oak_planks >= 3 && inventory.stick >= 2) {
                inventory.oak_planks -= 3;
                inventory.stick -= 2;
                inventory.wooden_pickaxe += 1;
                return 'Successfully crafted wooden_pickaxe.';
            }
            return 'Action output: | You do not have the resources to craft a wooden_pickaxe. It requires: oak_planks: 3, stick: 2. |';
        }
        if (item === 'oak_planks') {
            inventory.oak_planks += count;
            return `Successfully crafted oak_planks, you now have ${inventory.oak_planks}.`;
        }
        if (item === 'stick') {
            inventory.stick += count;
            return `Successfully crafted stick, you now have ${inventory.stick}.`;
        }
        return 'ok';
    }, { getInventoryCounts: () => ({ ...inventory }) });

    await agent.task_memory.init();
    addRunChainEntry(agent, 'craft-pickaxe-repair-test', 'craft pickaxe repair test', [
        '!craftRecipe("wooden_pickaxe", 1)',
    ]);

    const output = await executeCommand(agent, '!runChain("craft pickaxe repair test")');

    assert.match(output, /\[RUN_CHAIN\] complete chain=craft pickaxe repair test/);
    assert.deepEqual(executed, [
        '!craftRecipe("wooden_pickaxe", 1)',
        '!craftRecipe("oak_planks", 3)',
        '!craftRecipe("stick", 2)',
        '!craftRecipe("wooden_pickaxe", 1)',
    ]);
    assert.equal(executed.includes('!craftRecipe("the", 1)'), false);

    const logText = readChainLog(tempDir, /^chain_craft_pickaxe_repair_test_.*\.txt$/);
    assertDefaultChainLogTags(logText);
    assert.match(logText, /\[CRAFT_REPAIR\] target=wooden_pickaxe missing=\[oak_planks:3, stick:2\]/);
    assert.match(logText, /\[CRAFT_REPAIR\] crafting missing item oak_planks needed=3/);
    assert.match(logText, /\[CRAFT_REPAIR\] crafting missing item stick needed=2/);
    assert.match(logText, /\[CRAFT_REPAIR\] retrying original craft wooden_pickaxe/);
    assert.doesNotMatch(logText, /craftRecipe\(\\"the\\", 1\)/);
});

test('runChain craft repair fails cleanly when a parsed requirement has no repair path', async (t) => {
    const tempDir = makeTempDir(t);
    const inventory = { mystery_tool: 0, mystery_dust: 0 };
    const executed = [];
    const agent = makeTaskMemoryAgent(tempDir, async (_, command) => {
        executed.push(command);
        if (command === '!craftRecipe("mystery_tool", 1)') {
            return 'Action output: | You do not have the resources to craft a mystery_tool. It requires: mystery_dust: 2. |';
        }
        return 'ok';
    }, { getInventoryCounts: () => ({ ...inventory }) });

    await agent.task_memory.init();
    addRunChainEntry(agent, 'craft-no-repair-test', 'craft no repair path test', [
        '!craftRecipe("mystery_tool", 1)',
    ]);

    const output = await executeCommand(agent, '!runChain("craft no repair path test")');

    assert.match(output, /\[RUN_CHAIN\] aborted at node=craft mystery tool x1/);
    assert.match(output, /missing ingredient mystery_dust has no repair path/);
    assert.deepEqual(executed, ['!craftRecipe("mystery_tool", 1)']);

    const logText = readChainLog(tempDir, /^chain_craft_no_repair_path_test_.*\.txt$/);
    assert.match(logText, /\[CRAFT_REPAIR\] target=mystery_tool missing=\[mystery_dust:2\]/);
    assert.match(logText, /\[STATE\] "FAIL missing ingredient mystery_dust has no repair path"/);
});

test('runChain enables chain mode without overriding disabled stuck recovery', async (t) => {
    const tempDir = makeTempDir(t);
    const inventory = { wooden_sword: 0 };
    let sawChainRunMode = false;
    let sawUnstuckOn = false;
    const agent = makeTaskMemoryAgent(tempDir, async (activeAgent, command) => {
        sawChainRunMode = sawChainRunMode || activeAgent.bot.chainRunMode === true;
        sawUnstuckOn = sawUnstuckOn || activeAgent.bot.modes.isOn('unstuck') === true;
        if (command === '!craftRecipe("wooden_sword", 1)') {
            inventory.wooden_sword += 1;
            return 'Successfully crafted wooden_sword.';
        }
        return 'ok';
    }, {
        initialUnstuck: false,
        getInventoryCounts: () => ({ ...inventory }),
    });

    await agent.task_memory.init();
    addRunChainEntry(agent, 'stuck-recovery-test', 'run chain stuck recovery', [
        '!craftRecipe("wooden_sword", 1)',
    ]);

    const output = await executeCommand(agent, '!runChain("run chain stuck recovery")');
    assert.match(output, /\[RUN_CHAIN\] complete chain=run chain stuck recovery/);
    assert.equal(sawChainRunMode, true);
    assert.equal(sawUnstuckOn, false);
    assert.equal(agent.bot.chainRunMode, false);
    assert.equal(agent.bot.modes.isOn('unstuck'), false);
});

test('runChain FindLava stops after finding lava without verifying lava pool', async (t) => {
    const tempDir = makeTempDir(t);
    const blocks = [
        block('lava', 0, 64, 0, 0),
        block('air', 0, 65, 0),
        block('air', 0, 66, 0),
        block('stone', 0, 63, -1),
        block('air', 0, 64, -1),
        block('air', 0, 65, -1),
    ];
    const executed = [];
    const agent = makeTaskMemoryAgent(tempDir, async (_agent, command) => {
        executed.push(command);
        if (command.startsWith('!searchForBlock("lava"')) {
            return 'Found lava at (0, 64, 0). Navigating...\nYou have reached at 0, 64, 0.';
        }
        return 'Done.';
    }, {
        bot: makeLavaAnchorBot(blocks),
    });
    await agent.task_memory.init();

    const output = await executeCommand(agent, '!runChain("FindLava")');

    assert.match(output, /\[RUN_CHAIN\] complete chain=FindLava/);
    assert.deepEqual(executed, ['!searchForBlock("lava", 48)']);
    assert.deepEqual(agent.chainContext.lava_pool_candidate, { x: 0, y: 64, z: 0 });
    const logText = readChainLog(tempDir, /chain_FindLava_/i);
    assert.match(logText, /\[NODE\] "search lava"/);
    assert.match(logText, /\[STATE\] "SUCCESS found lava at=\[0,64,0\]"/);
    assert.doesNotMatch(logText, /\[NODE\] "verify lava pool"/);
});

test('runChain find portal lava anchor stores pin and rot through instruction nodes', async (t) => {
    const tempDir = makeTempDir(t);
    const blocks = [];
    for (let x = 0; x < 4; x++) {
        blocks.push(block('lava', x, 64, 0, 0));
        blocks.push(block('lava', x, 64, 1, 0));
        blocks.push(block('stone', x, 64, -1));
        blocks.push(block('air', x, 65, -1));
        blocks.push(block('air', x, 66, -1));
    }
    const executed = [];
    const agent = makeTaskMemoryAgent(tempDir, async (_agent, command) => {
        executed.push(command);
        if (command.startsWith('!searchForBlock("lava"')) {
            return 'Found lava at (0, 64, 0). Navigating...\nYou have reached at 0, 64, 0.';
        }
        if (command.startsWith('!goToCoordinates')) {
            return 'You have reached the safe stand block.';
        }
        return 'Done.';
    }, {
        bot: makeLavaAnchorBot(blocks),
    });
    await agent.task_memory.init();

    const output = await executeCommand(agent, '!runChain("find portal lava anchor")');

    assert.match(output, /\[RUN_CHAIN\] complete chain=find portal lava anchor/);
    assert.deepEqual(agent.chainContext.portal_anchor_pin, { x: 2, y: 64, z: 0 });
    assert.equal(agent.chainContext.portal_anchor_rot, 90);
    assert.deepEqual(agent.chainContext.portal_safe_stand, { x: 2, y: 65, z: -1 });
    assert.deepEqual(agent.portal_lava_anchor.pin, { x: 2, y: 64, z: 0 });
    assert.equal(agent.portal_lava_anchor.rot, 90);
    assert.deepEqual(agent.portal_lava_anchor.safeStand, { x: 2, y: 65, z: -1 });
    assert.ok(executed.some(command => command.startsWith('!searchForBlock("lava"')));
    assert.ok(executed.includes('!goToCoordinates(2, 65, -1, 1)'));

    const logText = readChainLog(tempDir, /chain_find_portal_lava_anchor_/);
    assert.match(logText, /\[LAVA_POOL\] neighbor_lava_count=3/);
    assert.match(logText, /\[LAVA_POOL\] flood_fill_count=8/);
    assert.match(logText, /\[LAVA_POOL\] edge_lava_count=8/);
    assert.match(logText, /\[LAVA_POOL\] anchor_direction=-Z/);
    assert.match(logText, /\[LAVA_POOL\] helper_direction=\+X/);
    assert.match(logText, /\[LAVA_POOL\] pin=\[2,64,0\]/);
    assert.match(logText, /\[LAVA_POOL\] safe_stand=\[2,65,-1\]/);
    assert.match(logText, /\[LAVA_POOL\] rot=90/);
    assert.match(logText, /\[COMMAND\] "!goToCoordinates\(2, 65, -1, 1\)"/);
    assert.match(logText, /\[STATE\] "SUCCESS reached safe stand coord \[2,65,-1\]"/);
    assert.match(logText, /\[STATE\] "SUCCESS found portal lava anchor pin=\[2,64,0\] rot=90 direction=-Z"/);
    assert.match(logText, /\[SIGNAL\] "search lava" → "verify lava pool" ✔/);
});

test('runChain find portal lava anchor flood-fills from edge lava with one neighbor and resets stale counters', async (t) => {
    const tempDir = makeTempDir(t);
    const blocks = [];
    for (let x = 0; x < 4; x++) {
        blocks.push(block('lava', x, 64, 0, 0));
        blocks.push(block('stone', x, 64, -1));
        blocks.push(block('air', x, 65, -1));
        blocks.push(block('air', x, 66, -1));
    }
    const agent = makeTaskMemoryAgent(tempDir, async (_agent, command) => {
        if (command.startsWith('!searchForBlock("lava"')) {
            return 'Found lava at (0, 64, 0). Navigating...\nYou have reached at 0, 64, 0.';
        }
        if (command.startsWith('!goToCoordinates')) {
            return 'You have reached the safe stand block.';
        }
        return 'Done.';
    }, {
        bot: makeLavaAnchorBot(blocks),
    });
    await agent.task_memory.init();
    agent.chainContext = {
        portal_anchor_search_attempts: 99,
        portal_anchor_ignored_lava: ['0,64,0'],
        portal_anchor_pin: { x: 999, y: 1, z: 999 },
        portal_anchor_rot: 180,
    };

    const output = await executeCommand(agent, '!runChain("find portal lava anchor")');

    assert.match(output, /\[RUN_CHAIN\] complete chain=find portal lava anchor/);
    assert.deepEqual(agent.chainContext.portal_anchor_pin, { x: 2, y: 64, z: 0 });
    assert.equal(agent.chainContext.portal_anchor_rot, 90);
    const logText = readChainLog(tempDir, /chain_find_portal_lava_anchor_/);
    assert.match(logText, /\[CONTEXT_RESET\] lavaSearchAttempts=0 maxLavaSearchAttempts=infinite ignoredLavaCoords=0/);
    assert.match(logText, /\[LAVA_POOL\] neighbor_lava_count=1/);
    assert.match(logText, /\[LAVA_POOL\] flood_fill_start=\[0,64,0\]/);
    assert.match(logText, /\[LAVA_POOL\] flood_fill_count=4/);
    assert.match(logText, /\[LAVA_POOL\] lava_blocks=\[\[0,64,0\],\[1,64,0\],\[2,64,0\],\[3,64,0\]\]/);
    assert.doesNotMatch(logText, /max lava search attempts exceeded/);
});

test('runChain find portal lava anchor ignores rejected scanned pools instead of rediscovering the same lava', async (t) => {
    const tempDir = makeTempDir(t);
    const blocks = [
        block('lava', -10, 64, 0, 0),
        block('lava', -9, 64, 0, 0),
    ];
    for (let x = 0; x < 4; x++) {
        blocks.push(block('lava', x, 64, 0, 0));
        blocks.push(block('stone', x, 64, -1));
        blocks.push(block('air', x, 65, -1));
        blocks.push(block('air', x, 66, -1));
    }
    const agent = makeTaskMemoryAgent(tempDir, async (_agent, command) => {
        if (command.startsWith('!searchForBlock("lava"')) {
            return 'Found lava at (-10, 64, 0). Navigating...\nYou have reached at -10, 64, 0.';
        }
        if (command.startsWith('!goToCoordinates')) {
            return 'You have reached the safe stand block.';
        }
        return 'Done.';
    }, {
        bot: makeLavaAnchorBot(blocks, { x: -10, y: 65, z: -4 }),
    });
    await agent.task_memory.init();

    const output = await executeCommand(agent, '!runChain("find portal lava anchor")');

    assert.match(output, /\[RUN_CHAIN\] complete chain=find portal lava anchor/);
    assert.deepEqual(agent.chainContext.portal_anchor_pin, { x: 2, y: 64, z: 0 });
    assert.deepEqual(agent.chainContext.portal_anchor_ignored_lava.sort(), ['-10,64,0', '-9,64,0']);
    const logText = readChainLog(tempDir, /chain_find_portal_lava_anchor_/);
    assert.match(logText, /\[STATE\] "FAIL flood_fill_count=2 too small"/);
    assert.match(logText, /\[LAVA_POOL\] ignored_lava_count=2/);
    assert.match(logText, /\[STATE\] "REPEAT found ignored lava; searching\/moving again"/);
    assert.match(logText, /\[LAVA_POOL\] found lava at=\[0,64,0\]/);
});

test('runChain find portal lava anchor retries local lava search without a fixed attempt cap', async (t) => {
    const tempDir = makeTempDir(t);
    const executed = [];
    let moveAttempts = 0;
    const agent = makeTaskMemoryAgent(tempDir, async (_, command) => {
        executed.push(command);
        if (command === '!goToSurface()') {
            return 'Reached a connected clear-sky surface patch.';
        }
        if (command === '!searchForBlock("lava", 48)') {
            return 'Could not find usable source lava with air above and a reachable dry stand in 48 blocks.';
        }
        if (command === '!moveAway(32)') {
            moveAttempts += 1;
            if (moveAttempts >= 3) {
                return 'Bounded novelty-driven exploration could not find a non-overlapping go-able exploration route for 32 blocks.';
            }
            return 'Moved across the surface.';
        }
        return 'Done.';
    }, {
        bot: makeLavaAnchorBot([]),
    });
    await agent.task_memory.init();

    const output = await executeCommand(agent, '!runChain("find portal lava anchor")');

    assert.match(output, /\[RUN_CHAIN\] aborted at node=move across surface\/search again/);
    assert.doesNotMatch(output, /safe lava patch not found after 10 local surface search attempts/);
    assert.equal(executed.filter(command => command === '!goToSurface()').length, 3);
    assert.equal(executed.filter(command => command === '!searchForBlock("lava", 48)').length, 3);
    assert.equal(executed.filter(command => command === '!moveAway(32)').length, 3);
    assert.equal(executed.includes('!searchForBlock("lava", 511)'), false);

    const logText = readChainLog(tempDir, /chain_find_portal_lava_anchor_/);
    assert.match(logText, /\[SEARCH\] target=lava range=48 attempt=3\/infinite probes=surface,y-40,y=-54/);
    assert.match(logText, /\[SIGNAL\] "search lava" → "move across surface\/search again" ✘/);
    assert.doesNotMatch(logText, /\[SIGNAL\] "search lava" → "failure" ✘/);
});

test('task memory replay still suppresses unstuck recovery while replaying', async (t) => {
    const tempDir = makeTempDir(t);
    const seenUnstuckStates = [];
    const agent = makeTaskMemoryAgent(tempDir, async (activeAgent, command) => {
        seenUnstuckStates.push(activeAgent.bot.modes.isOn('unstuck'));
        if (command.startsWith('!givePlayer')) {
            return 'Steve received wooden_sword.';
        }
        return 'Successfully completed mocked replay step.';
    });

    await agent.task_memory.init();
    agent.task_memory.startTask('Steve', 'get me a wooden sword');

    const result = await agent.task_memory.tryReplay('Steve', 'get me a wooden sword');
    assert.equal(result.completed, true);
    assert.ok(seenUnstuckStates.length > 0);
    assert.ok(seenUnstuckStates.every(value => value === false));
    assert.equal(agent.bot.modes.isOn('unstuck'), true);
});

test('runChain logs failed node, reason, and remaining nodes', async (t) => {
    const tempDir = makeTempDir(t);
    const agent = makeTaskMemoryAgent(tempDir, async (_, command) => {
        if (command.startsWith('!collectBlocks')) {
            return 'Could not collect stone: no stone nearby.';
        }
        return 'Should not execute.';
    });

    await agent.task_memory.init();
    agent.task_memory.entries.push({
        id: 'failed-log-chain-test',
        instruction: 'failed log macro',
        instruction_embedding: null,
        source_player: 'Steve',
        observed_steps: [],
        replay_steps: [
            '!collectBlocks("stone", 2)',
            '!craftRecipe("stone_sword", 1)',
        ],
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        replay_count: 0,
        last_score: null,
    });
    agent.task_memory.save();

    const output = await executeCommand(agent, '!runChain("failed log macro")');
    assert.match(output, /\[RUN_CHAIN\] aborted at node=collect stone x2/);
    assert.equal(agent.activeChainRun, undefined);

    const logText = readConciseChainLog(tempDir, /^chain_failed_log_macro_.*\.txt$/);
    const debugText = readChainLog(tempDir, /^chain_failed_log_macro_.*\.txt$/);
    assertDefaultChainLogTags(logText);
    assert.match(logText, /\[NODE\] "collect stone x2"/);
    assert.match(logText, /\[COMMAND\] "!collectBlocks\(\\"stone\\", 1\)"/);
    assert.match(logText, /\[OUTPUT\] "(?:Could not collect stone[^"]*|Should not execute\.)"/);
    assert.match(logText, /\[STATE\] "FAIL progress=0\/2 maxNoProgressAttempts exceeded"/);
    assert.match(debugText, /\[COLLECT_ATTEMPT\]/);
    assert.match(debugText, /\[OUTPUT\].*Could not collect stone/);
    assert.match(debugText, /\[RUN_END\] result=failure success=false/);
    assert.doesNotMatch(logText, /\[SIGNAL\] "collect stone x2" → "craft stone sword x1" ✔/);
    assert.equal(agent.chatLines.some(line => line.includes('from="collect stone x2" to="craft stone sword x1"')), false);
});

test('runChain stops on a non-executable leaf node', async (t) => {
    const tempDir = makeTempDir(t);
    const executed = [];
    const agent = makeTaskMemoryAgent(tempDir, async (_, command) => {
        executed.push(command);
        return 'Should not run.';
    });

    await agent.task_memory.init();
    agent.task_memory.entries.push({
        id: 'bad-chain-test',
        instruction: 'bad semantic-only macro',
        instruction_embedding: null,
        source_player: 'Steve',
        observed_steps: [],
        replay_steps: ['search acacia log'],
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        replay_count: 0,
        last_score: null,
    });
    agent.task_memory.save();

    const output = await executeCommand(agent, '!runChain("bad semantic-only macro")');
    assert.match(output, /\[RUN_CHAIN\] aborted at node=search acacia log/);
    assert.match(output, /No registered command mapping/);
    assert.deepEqual(executed, []);
});

test('deleteChain dry-run preserves memory and reports shared nodes', async (t) => {
    const tempDir = makeTempDir(t);
    const agent = makeTaskMemoryAgent(tempDir);

    await agent.task_memory.init();
    agent.task_memory.entries.push(
        {
            id: 'delete-chain-a',
            instruction: 'delete chain a',
            instruction_embedding: null,
            source_player: 'Steve',
            observed_steps: [],
            replay_steps: [
                '!collectBlocks("stone", 1)',
                '!craftRecipe("stick", 1)',
                '!craftRecipe("stone_sword", 1)',
            ],
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
            replay_count: 0,
            last_score: null,
        },
        {
            id: 'delete-chain-b',
            instruction: 'delete chain b',
            instruction_embedding: null,
            source_player: 'Steve',
            observed_steps: [],
            replay_steps: [
                '!collectBlocks("oak_log", 1)',
                '!craftRecipe("stick", 1)',
                '!craftRecipe("wooden_sword", 1)',
            ],
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
            replay_count: 0,
            last_score: null,
        },
    );
    agent.task_memory.save();

    const beforeCount = agent.task_memory.entries.length;
    const output = await executeCommand(agent, '!deleteChain("delete chain a")');
    assert.match(output, /\[DELETE_CHAIN\] preview instruction delete chain a/);
    assert.match(output, /preserved shared node craft stick x1/);
    assert.match(output, /would remove private node craft stone sword x1/);
    assert.equal(agent.task_memory.entries.length, beforeCount);
    assert.ok(agent.task_memory.entries.find(entry => entry.id === 'delete-chain-a'));
});

test('deleteChain confirm removes private chain and preserves shared command nodes', async (t) => {
    const tempDir = makeTempDir(t);
    const agent = makeTaskMemoryAgent(tempDir);

    await agent.task_memory.init();
    agent.task_memory.entries.push(
        {
            id: 'delete-confirm-a',
            instruction: 'delete confirm a',
            instruction_embedding: null,
            source_player: 'Steve',
            observed_steps: [],
            replay_steps: [
                '!collectBlocks("stone", 1)',
                '!craftRecipe("stick", 1)',
                '!craftRecipe("stone_sword", 1)',
            ],
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
            replay_count: 0,
            last_score: null,
        },
        {
            id: 'delete-confirm-b',
            instruction: 'delete confirm b',
            instruction_embedding: null,
            source_player: 'Steve',
            observed_steps: [],
            replay_steps: [
                '!collectBlocks("oak_log", 1)',
                '!craftRecipe("stick", 1)',
                '!craftRecipe("wooden_sword", 1)',
            ],
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
            replay_count: 0,
            last_score: null,
        },
    );
    agent.task_memory.save();

    const output = await executeCommand(agent, '!deleteChain("delete confirm a", "confirm=true")');
    assert.match(output, /\[DELETE_CHAIN\] deleting instruction delete confirm a/);
    assert.match(output, /preserved shared node craft stick x1/);
    assert.match(output, /removed private node craft stone sword x1/);
    assert.match(output, /\[DELETE_CHAIN\] complete deleted=delete-confirm-a/);
    assert.equal(agent.task_memory.entries.some(entry => entry.id === 'delete-confirm-a'), false);
    assert.equal(agent.task_memory.entries.some(entry => entry.id === 'delete-confirm-b'), true);
    assert.ok(agent.task_memory.neurons.find(neuron => neuron.id === 'item:wooden_sword'));
    assert.equal(agent.task_memory.neurons.some(neuron => neuron.id === 'item:stone_sword'), false);
});

test('handleMessage bypasses promptConvo when task-memory replay completes', async () => {
    const { fakeAgent, promptWasCalled, ensureWasCalled } = makeHandleMessageAgent({ completed: true, used_command: true }, '');

    const usedCommand = await Agent.prototype.handleMessage.call(fakeAgent, 'Piderise', 'get me a wooden sword', 1);
    assert.equal(usedCommand, true);
    assert.equal(promptWasCalled(), false);
    assert.equal(ensureWasCalled(), true);
    assert.deepEqual(fakeAgent.task_memory.started, {
        source: 'Piderise',
        message: 'get me a wooden sword',
    });
});

test('handleMessage falls back to promptConvo when replay does not complete', async () => {
    const { fakeAgent, promptWasCalled } = makeHandleMessageAgent({ completed: false, used_command: true }, 'hello there');

    const usedCommand = await Agent.prototype.handleMessage.call(fakeAgent, 'Piderise', 'get me a wooden sword', 1);
    assert.equal(usedCommand, true);
    assert.equal(promptWasCalled(), true);
});

test('ensureDefaultGameMode forces the configured spawn gamemode when needed', async () => {
    applyTestSettings();
    settings.default_gamemode = 'survival';

    const chats = [];
    const fakeAgent = {
        bot: {
            game: { gameMode: 'creative' },
            chat(message) {
                chats.push(message);
            },
        },
    };

    await Agent.prototype.ensureDefaultGameMode.call(fakeAgent);
    assert.deepEqual(chats, ['/gamemode survival']);
});
