import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { NativeChainRunner } from '../../src/native/chain_runner.js';
import { NativeCommandRouter } from '../../src/native/command_router.js';
import { NativeInstructionRuntime, normalizeNativeInstruction } from '../../src/native/instruction_runtime.js';

test('public construct-nether instruction enters the prerequisite chain', () => {
    assert.equal(normalizeNativeInstruction('construct nether'), '!runChain("construct nether")');
    assert.equal(normalizeNativeInstruction('/andy construct   nether'), '!runChain("construct nether")');
    assert.equal(normalizeNativeInstruction('/nd startup   pack'), '!runChain("native-startup-pack-v1")');
    assert.equal(normalizeNativeInstruction('/andy starter pack'), '!runChain("native-startup-pack-v1")');
});

test('default native chain resolution does not load legacy task memories', async (t) => {
    const root = await tempWorkspace(t);
    await writeFile(path.join(root, 'bots', 'andy', 'native_chains.json'), JSON.stringify({
        entries: [{ id: 'native-only', instruction: 'native only', replay_steps: ['!state'] }],
    }), 'utf8');
    await writeFile(path.join(root, 'bots', 'andy', 'task_memories.json'), JSON.stringify({
        entries: [{
            id: 'legacy-only',
            instruction: 'legacy only',
            replay_steps: ['!searchForBlock("any_log", 48)'],
        }],
    }), 'utf8');
    const runner = new NativeChainRunner(new NativeCommandRouter(new FakeBody()), { rootDir: root });

    assert.equal(await runner.resolve('legacy only'), null);
    assert.equal((await runner.loadEntries()).some(({ id }) => id === 'legacy-only'), false);
});

class FakeBody extends EventEmitter {
    constructor(state = {}) {
        super();
        this.requests = [];
        this.state = state;
    }

    async request(type, payload) {
        this.requests.push({ type, payload });
        if (type === 'task.collect_blocks') {
            queueMicrotask(() => this.emit('state.telemetry', {
                schema: 'andy_body_state_v1',
                client_tick: 394,
                motor: { forward: true, attack: false },
                raycast: { type: 'block', x: -408, y: 49, z: 228, block: 'minecraft:stone' },
                client_interaction: { breaking_block: false, breaking_progress: 0.0 },
            }, {
                sequence: 77,
                correlation_id: 'telemetry-test',
                source_nanos: '123456789',
            }));
            queueMicrotask(() => this.emit('task.status', {
                task: 'collect_blocks',
                state: 'succeeded',
                reason: 'requested_blocks_collected',
                selected_log_type: 'oak_log',
                selected_plank_type: 'oak_planks',
                collected: payload.count,
                requested: payload.count,
            }));
        } else if (type === 'task.craft_recipe') {
            queueMicrotask(() => this.emit('task.status', {
                task: 'craft_recipe',
                state: 'succeeded',
                reason: 'requested_recipe_applications_crafted',
                item: payload.item,
                crafted: payload.applications,
                requested: payload.applications,
            }));
        } else if (type === 'task.smelt_item') {
            queueMicrotask(() => this.emit('task.status', {
                task: 'smelt_item',
                state: 'succeeded',
                reason: 'requested_items_smelted',
                item: payload.item,
                output_item: 'iron_ingot',
                smelted: payload.count,
                requested: payload.count,
            }));
        } else if (type === 'task.use_on') {
            queueMicrotask(() => this.emit('task.status', {
                task: 'use_on',
                state: 'succeeded',
                reason: 'bucket_filled_from_source',
                tool: payload.tool,
                target_type: payload.target,
                result_item: 'water_bucket',
                result_inventory_observed: 1,
            }));
        } else if (type === 'state.request') {
            queueMicrotask(() => this.emit('state.telemetry', {
                connected_to_world: true,
                client_tick: 42,
                ...this.state,
            }));
        }
        return { status: 'accepted' };
    }
}

class StarterPackBody extends FakeBody {
    async request(type, payload) {
        const ack = await super.request(type, payload);
        if(type==='task.find_dig_worksite') {
            queueMicrotask(()=>this.emit('task.status',{task:'dig_worksite',request_id:payload.request_id,state:'succeeded',reason:'DIG_WORKSITE_GOAL_REACHED'}));
        } else if ((type.startsWith('task.starter_') || type === 'task.dig_down_until_stoneish')) {
            queueMicrotask(() => this.emit('task.status', {
                task: 'starter_pack',
                state: 'succeeded',
                reason: `${type}_satisfied`,
            }));
        } else if (type === 'task.collect_worksite_stone') {
            queueMicrotask(() => this.emit('task.status', {
                task: 'collect_blocks',
                state: 'succeeded',
                reason: 'requested_worksite_stone_collected',
                collected: payload.count,
                requested: payload.count,
            }));
        }
        return ack;
    }
}

class FlintDropBody extends FakeBody {
    constructor() {
        super({ inventory_counts: {} });
        this.gravelAttempts = 0;
    }

    async request(type, payload) {
        if (type === 'task.collect_blocks' && payload.block === 'gravel') {
            this.requests.push({ type, payload });
            this.gravelAttempts = 3;
            this.state.inventory_counts = { 'minecraft:flint': 1 };
            queueMicrotask(() => this.emit('task.status', {
                task: 'collect_blocks',
                state: 'succeeded',
                reason: 'repeat_until_item_collected',
                repeat_until: payload.until_item,
                attempts: this.gravelAttempts,
                observed: 1,
            }));
            return { status: 'accepted' };
        }
        return super.request(type, payload);
    }
}

class MissingStickRepairBody extends EventEmitter {
    constructor() {
        super();
        this.requests = [];
        this.state = { inventory_counts: { 'minecraft:cobblestone': 1 } };
    }

    count(item) {
        return Number(this.state.inventory_counts[`minecraft:${item}`] ?? 0);
    }

    add(item, amount) {
        const key = `minecraft:${item}`;
        this.state.inventory_counts[key] = this.count(item) + amount;
    }

    async request(type, payload) {
        this.requests.push({ type, payload });
        if (type === 'state.request') {
            queueMicrotask(() => this.emit('state.telemetry', {
                connected_to_world: true,
                client_tick: 42,
                ...this.state,
            }));
        } else if (type === 'task.collect_blocks') {
            this.add('oak_log', payload.count);
            queueMicrotask(() => this.emit('task.status', {
                task: 'collect_blocks',
                state: 'succeeded',
                reason: 'requested_blocks_collected',
                selected_log_type: 'oak_log',
                selected_plank_type: 'oak_planks',
                collected: payload.count,
                requested: payload.count,
            }));
        } else if (type === 'task.craft_recipe') {
            if (payload.item === 'stone_shovel' && this.count('stick') < 2) {
                queueMicrotask(() => this.emit('task.status', {
                    task: 'craft_recipe',
                    state: 'failed',
                    reason: 'RECIPE_NOT_CRAFTABLE',
                    item: payload.item,
                }));
            } else {
                if (payload.item === 'oak_planks') {
                    this.add('oak_log', -payload.applications);
                    this.add('oak_planks', 4 * payload.applications);
                } else if (payload.item === 'stick') {
                    this.add('oak_planks', -2 * payload.applications);
                    this.add('stick', 4 * payload.applications);
                } else if (payload.item === 'stone_shovel') {
                    this.add('cobblestone', -payload.applications);
                    this.add('stick', -2 * payload.applications);
                    this.add('stone_shovel', payload.applications);
                }
                queueMicrotask(() => this.emit('task.status', {
                    task: 'craft_recipe',
                    state: 'succeeded',
                    reason: 'requested_recipe_applications_crafted',
                    item: payload.item,
                    crafted: payload.applications,
                    requested: payload.applications,
                }));
            }
        }
        return { status: 'accepted' };
    }
}

class RuntimePlankDeficitBody extends EventEmitter {
    constructor() {
        super();
        this.requests = [];
        this.woodenPickaxeAttempts = 0;
        this.state = { inventory_counts: {
            'minecraft:crafting_table': 1,
            'minecraft:oak_planks': 3,
            'minecraft:stick': 2,
        } };
    }

    count(item) {
        return Number(this.state.inventory_counts[`minecraft:${item}`] ?? 0);
    }

    add(item, amount) {
        this.state.inventory_counts[`minecraft:${item}`] = this.count(item) + amount;
    }

    async request(type, payload) {
        this.requests.push({ type, payload });
        if (type === 'state.request') {
            queueMicrotask(() => this.emit('state.telemetry', {
                connected_to_world: true,
                client_tick: 42,
                ...this.state,
            }));
        } else if (type === 'task.collect_blocks') {
            this.add('oak_log', payload.count);
            queueMicrotask(() => this.emit('task.status', {
                task: 'collect_blocks', state: 'succeeded', reason: 'requested_blocks_collected',
                selected_log_type: 'oak_log', selected_plank_type: 'oak_planks',
                collected: payload.count, requested: payload.count,
            }));
        } else if (type === 'task.craft_recipe') {
            if (payload.item === 'wooden_pickaxe' && this.woodenPickaxeAttempts++ === 0) {
                this.state.inventory_counts['minecraft:oak_planks'] = 2;
                queueMicrotask(() => this.emit('task.status', {
                    task: 'craft_recipe', state: 'failed', reason: 'RECIPE_NOT_CRAFTABLE',
                    item: payload.item,
                }));
            } else {
                if (payload.item === 'oak_planks') {
                    this.add('oak_log', -payload.applications);
                    this.add('oak_planks', 4 * payload.applications);
                } else if (payload.item === 'wooden_pickaxe') {
                    this.add('oak_planks', -3 * payload.applications);
                    this.add('stick', -2 * payload.applications);
                    this.add('wooden_pickaxe', payload.applications);
                }
                queueMicrotask(() => this.emit('task.status', {
                    task: 'craft_recipe', state: 'succeeded', reason: 'requested_recipe_applications_crafted',
                    item: payload.item, crafted: payload.applications, requested: payload.applications,
                }));
            }
        }
        return { status: 'accepted' };
    }
}

class MissingCraftingTableRepairBody extends EventEmitter {
    constructor() {
        super();
        this.requests = [];
        this.pickaxeAttempts = 0;
        this.state = { inventory_counts: {
            'minecraft:cobblestone': 3,
            'minecraft:stick': 2,
        } };
    }

    count(item) {
        return Number(this.state.inventory_counts[`minecraft:${item}`] ?? 0);
    }

    add(item, amount) {
        this.state.inventory_counts[`minecraft:${item}`] = this.count(item) + amount;
    }

    async request(type, payload) {
        this.requests.push({ type, payload });
        if (type === 'state.request') {
            queueMicrotask(() => this.emit('state.telemetry', {
                connected_to_world: true,
                client_tick: 42,
                ...this.state,
            }));
        } else if (type === 'task.collect_blocks') {
            this.add('oak_log', payload.count);
            queueMicrotask(() => this.emit('task.status', {
                task: 'collect_blocks', state: 'succeeded', reason: 'requested_blocks_collected',
                selected_log_type: 'oak_log', selected_plank_type: 'oak_planks',
                collected: payload.count, requested: payload.count,
            }));
        } else if (type === 'task.craft_recipe') {
            if (payload.item === 'stone_pickaxe' && this.pickaxeAttempts++ === 0) {
                queueMicrotask(() => this.emit('task.status', {
                    task: 'craft_recipe', state: 'failed', reason: 'CRAFTING_TABLE_REQUIRED',
                    item: payload.item,
                }));
            } else {
                if (payload.item === 'oak_planks') {
                    this.add('oak_log', -payload.applications);
                    this.add('oak_planks', 4 * payload.applications);
                } else if (payload.item === 'crafting_table') {
                    this.add('oak_planks', -4 * payload.applications);
                    this.add('crafting_table', payload.applications);
                } else if (payload.item === 'stone_pickaxe') {
                    this.add('crafting_table', -1);
                    this.add('cobblestone', -3 * payload.applications);
                    this.add('stick', -2 * payload.applications);
                    this.add('stone_pickaxe', payload.applications);
                }
                queueMicrotask(() => this.emit('task.status', {
                    task: 'craft_recipe', state: 'succeeded', reason: 'requested_recipe_applications_crafted',
                    item: payload.item, crafted: payload.applications, requested: payload.applications,
                }));
            }
        }
        return { status: 'accepted' };
    }
}

async function tempWorkspace(t) {
    const root = await mkdtemp(path.join(os.tmpdir(), 'native-chain-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    await mkdir(path.join(root, 'bots', 'andy'), { recursive: true });
    return root;
}

test('/nd startup pack executes the strict native symbolic chain in order', async (t) => {
    const root = await tempWorkspace(t);
    const body = new StarterPackBody();
    const runtime = new NativeInstructionRuntime(new NativeCommandRouter(body), {
        rootDir: root,
        chainFiles: [path.resolve('bots/andy/native_chains.json')],
    });

    const output = await runtime.execute('/nd startup pack', { timeoutMs: 1000 });

    assert.match(output, /state=success/);
    const tasks = body.requests.filter(({ type }) => type.startsWith('task.'));
    assert.deepEqual(tasks.map(({ type }) => type), [
        'task.collect_blocks',
        'task.find_dig_worksite',
        'task.dig_down_until_stoneish',
        'task.craft_recipe',
        'task.craft_recipe',
        'task.craft_recipe',
        'task.starter_crafting_workspace',
        'task.starter_place_table',
        'task.starter_open_table',
        'task.craft_recipe',
        'task.collect_worksite_stone',
        'task.craft_recipe',
        'task.collect_worksite_stone',
        'task.craft_recipe',
        'task.craft_recipe',
        'task.starter_recover_table',
        'task.starter_reach_surface',
        'task.collect_blocks',
        'task.craft_recipe',
        'task.starter_verify',
    ]);
    assert.deepEqual(
        tasks.filter(({ type }) => type === 'task.collect_worksite_stone').map(({ payload }) => payload.count),
        [3, 4],
    );
    assert.equal(tasks.find(({ type }) => type === 'task.starter_open_table')?.payload?.source, 'AUTONOMOUS');
});

test('native runChain executes every command node and carries collect bindings into crafting', async (t) => {
    const root = await tempWorkspace(t);
    const chainFile = path.join(root, 'bots', 'andy', 'native_chains.json');
    await writeFile(chainFile, JSON.stringify({
        entries: [{
            id: 'wooden-sword',
            instruction: 'craft a wooden sword',
            replay_steps: [
                '!collectBlocks("any_log", 3)',
                '!craftRecipe("{{selected_plank_type}}", 2)',
                '!craftRecipe("wooden_sword", 1)',
            ],
        }],
    }), 'utf8');
    const body = new FakeBody();
    const router = new NativeCommandRouter(body);
    const runner = new NativeChainRunner(router, { rootDir: root, chainFiles: [chainFile] });

    const output = await runner.run('!runChain("craft a wooden sword")', { timeoutMs: 1000 });
    assert.match(output, /state=success/);
    const taskRequests = body.requests.filter(({ type }) => type.startsWith('task.'));
    assert.deepEqual(taskRequests.map(({ type, payload }) => [type, payload.block || payload.item]), [
        ['task.collect_blocks', 'any_log'],
        ['task.craft_recipe', 'oak_planks'],
        ['task.craft_recipe', 'wooden_sword'],
    ]);
    const trajectoryRequests = body.requests.filter(({ type }) => type.startsWith('trajectory.'));
    assert.deepEqual(trajectoryRequests.map(({ type }) => type), [
        'trajectory.start', 'trajectory.stop',
        'trajectory.start', 'trajectory.stop',
        'trajectory.start', 'trajectory.stop',
    ]);
    assert.deepEqual(
        trajectoryRequests.filter(({ type }) => type === 'trajectory.start').map(({ payload }) => payload.command),
        ['!collectBlocks("any_log", 3)', '!craftRecipe("oak_planks", 2)', '!craftRecipe("wooden_sword", 1)'],
    );

    const logPath = output.match(/^\[RUN_CHAIN\] log=(.+)$/m)[1];
    const debugPath = output.match(/^\[RUN_CHAIN\] debug_log=(.+)$/m)[1];
    const concise = await readFile(logPath, 'utf8');
    const debug = await readFile(debugPath, 'utf8');
    assert.doesNotMatch(concise, /^\s*\[(?:NODE|S_START)\]/m);
    assert.match(concise, /\[SIGNAL\] "craft wooden sword x1" → "complete" ✔/);
    assert.match(debug, /^\[NODE\] "craft a wooden sword"/m);
    assert.match(debug, /^\[S_START\] "collect any usable logs x3"/m);
    assert.match(debug, /\[COMMAND\] "!craftRecipe\(\\"oak_planks\\", 2\)"/);
    assert.match(debug, /selected_plank_type/);
    assert.match(debug, /\[DEBUG_SCHEMA\].*andy_native_debug_log_v2/);
    assert.match(debug, /\[BODY_STATE\].*"client_tick":394/);
    assert.match(debug, /\[BODY_STATE\].*"block":"minecraft:stone"/);
    assert.match(debug, /\[BODY_STATE\].*"breaking_progress":0/);
    assert.equal(body.listenerCount('state.telemetry'), 0);
});

test('every direct native instruction produces paired logs, including state requests', async (t) => {
    const root = await tempWorkspace(t);
    const body = new FakeBody();
    const runtime = new NativeInstructionRuntime(new NativeCommandRouter(body), {
        rootDir: root,
        chainFiles: [],
    });
    const output = await runtime.execute('/andy !state', { origin: 'OPERATOR', timeoutMs: 1000 });
    assert.match(output, /\[NATIVE_COMMAND\] state=success/);
    const logPath = output.match(/^\[NATIVE_COMMAND\] log=(.+)$/m)[1];
    const debugPath = output.match(/^\[NATIVE_COMMAND\] debug_log=(.+)$/m)[1];
    const concise = await readFile(logPath, 'utf8');
    const debug = await readFile(debugPath, 'utf8');
    assert.doesNotMatch(concise, /^\s*\[(?:NODE|S_START)\]/m);
    assert.match(concise, /\[SIGNAL\] "!state" → "complete" ✔/);
    assert.match(debug, /\[S_START\] "!state"/);
    assert.match(debug, /\[STATUS\] event=state.telemetry/);
});

test('native water-bucket chain executes smelting and source-water right-click command nodes', async (t) => {
    const root = await tempWorkspace(t);
    const chainFile = path.join(root, 'bots', 'andy', 'native_chains.json');
    await writeFile(chainFile, JSON.stringify({
        entries: [{
            id: 'water-bucket',
            instruction: 'obtain a water bucket',
            replay_steps: [
                '!smeltItem("raw_iron", 3)',
                '!craftRecipe("bucket", 1)',
                '!useOn("bucket", "water")',
            ],
        }],
    }), 'utf8');
    const body = new FakeBody();
    const runner = new NativeChainRunner(new NativeCommandRouter(body), {
        rootDir: root,
        chainFiles: [chainFile],
    });

    const output = await runner.run('!runChain("obtain a water bucket")', { timeoutMs: 1000 });
    assert.match(output, /state=success/);
    assert.deepEqual(
        body.requests.filter(({ type }) => type.startsWith('task.')).map(({ type }) => type),
        ['task.smelt_item', 'task.craft_recipe', 'task.use_on'],
    );
    const concise = await readFile(output.match(/^\[RUN_CHAIN\] log=(.+)$/m)[1], 'utf8');
    assert.doesNotMatch(concise, /^\s*\[(?:NODE|S_START)\]/m);
    assert.match(concise, /\[SIGNAL\] "use bucket on water" → "complete" ✔/);
});

test('native repeat-until node breaks gravel only until flint is observed', async (t) => {
    const root = await tempWorkspace(t);
    const chainFile = path.join(root, 'bots', 'andy', 'native_chains.json');
    await writeFile(chainFile, JSON.stringify({
        entries: [{
            id: 'flint-loop',
            instruction: 'obtain flint',
            preflight: { target: { key: 'flint', count: 1, producer: 'collect_flint' } },
            instruction_chain_nodes: [{
                id: 'collect_flint',
                label: 'break gravel until flint',
                command: '!collectBlocks("gravel", 1)',
                repeat_until: { key: 'flint', count: 1, max_attempts: 40 },
                output: { key: 'flint', per_execution: 1 },
            }],
        }],
    }), 'utf8');
    const body = new FlintDropBody();
    const runner = new NativeChainRunner(new NativeCommandRouter(body), {
        rootDir: root,
        chainFiles: [chainFile],
    });

    const output = await runner.run('!runChain("obtain flint")', { timeoutMs: 1000 });

    assert.match(output, /state=success/);
    assert.equal(body.gravelAttempts, 3);
    assert.equal(
        body.requests.filter(({ type, payload }) => type === 'task.collect_blocks' && payload.block === 'gravel').length,
        1,
    );
    assert.deepEqual(
        body.requests.find(({ type }) => type === 'task.collect_blocks').payload,
        {
            block: 'gravel',
            approach_trial: 'construct-nether-concept-v1',
            count: 1,
            until_item: 'flint',
            until_count: 1,
            max_attempts: 40,
            source: 'AUTONOMOUS',
        },
    );
    const debug = await readFile(output.match(/^\[RUN_CHAIN\] debug_log=(.+)$/m)[1], 'utf8');
    assert.match(debug, /repeat_until.*flint.*attempts.*3.*observed.*1/);
});

test('lacking-material failure runs the matching acquisition chain and S-retries the failed node', async (t) => {
    const root = await tempWorkspace(t);
    const chainFile = path.join(root, 'bots', 'andy', 'native_chains.json');
    await writeFile(chainFile, JSON.stringify({
        entries: [
            {
                id: 'craft-test-shovel',
                instruction: 'craft test shovel',
                target_item: 'stone_shovel',
                preflight: {
                    target: { key: 'stone_shovel', count: 1, producer: 'craft_shovel' },
                    resume_rules: [{ when: { key: 'cobblestone', count: 1 }, start: 'craft_shovel' }],
                },
                instruction_chain_nodes: [
                    {
                        id: 'collect_logs', label: 'collect logs', command: '!collectBlocks("any_log", {{count}})',
                        output: { key: '#logs', per_execution: 1 },
                    },
                    {
                        id: 'craft_planks', label: 'craft planks', command: '!craftRecipe("{{selected_plank_type}}", {{count}})',
                        inputs: [{ key: '#logs', count: 1, producer: 'collect_logs' }],
                        output: { key: '#planks', per_execution: 4 },
                    },
                    {
                        id: 'craft_sticks', label: 'craft sticks', command: '!craftRecipe("stick", {{count}})',
                        inputs: [{ key: '#planks', count: 2, producer: 'craft_planks' }],
                        output: { key: 'stick', per_execution: 4 },
                    },
                    {
                        id: 'craft_table', label: 'craft table', command: '!craftRecipe("crafting_table", {{count}})',
                        inputs: [{ key: '#planks', count: 4, producer: 'craft_planks' }],
                        output: { key: 'crafting_table', per_execution: 1 },
                    },
                    {
                        id: 'craft_shovel', label: 'craft stone shovel x{{count}}', command: '!craftRecipe("stone_shovel", {{count}})',
                        inputs: [
                            { key: 'crafting_table', count: 1, producer: 'craft_table', consume: false },
                            { key: 'cobblestone', count: 1, producer: 'collect_stone' },
                            { key: 'stick', count: 2, producer: 'craft_sticks' },
                        ],
                        output: { key: 'stone_shovel', per_execution: 1 },
                    },
                ],
            },
            {
                id: 'obtain-stick',
                instruction: 'obtain stick',
                target_item: 'stick',
                preflight: { target: { key: 'stick', count: 1, producer: 'craft_sticks' } },
                instruction_chain_nodes: [
                    {
                        id: 'collect_logs', label: 'collect logs x{{count}}', command: '!collectBlocks("any_log", {{count}})',
                        output: { key: '#logs', per_execution: 1 },
                    },
                    {
                        id: 'craft_planks', label: 'craft planks x{{count}}', command: '!craftRecipe("{{selected_plank_type}}", {{count}})',
                        inputs: [{ key: '#logs', count: 1, producer: 'collect_logs' }],
                        output: { key: '#planks', per_execution: 4 },
                    },
                    {
                        id: 'craft_sticks', label: 'craft sticks x{{count}}', command: '!craftRecipe("stick", {{count}})',
                        inputs: [{ key: '#planks', count: 2, producer: 'craft_planks' }],
                        output: { key: 'stick', per_execution: 4 },
                    },
                ],
            },
        ],
    }), 'utf8');
    const body = new MissingStickRepairBody();
    const runner = new NativeChainRunner(new NativeCommandRouter(body), {
        rootDir: root,
        chainFiles: [chainFile],
    });

    const output = await runner.run('!runChain("craft test shovel")', { timeoutMs: 1000 });

    assert.match(output, /state=success/);
    assert.equal(body.count('stone_shovel'), 1);
    assert.deepEqual(
        body.requests.filter(({ type }) => type.startsWith('task.')).map(({ type, payload }) => (
            payload.block || payload.item || type
        )),
        ['stone_shovel', 'any_log', 'oak_planks', 'stick', 'stone_shovel'],
    );
    const concise = await readFile(output.match(/^\[RUN_CHAIN\] log=(.+)$/m)[1], 'utf8');
    const debug = await readFile(output.match(/^\[RUN_CHAIN\] debug_log=(.+)$/m)[1], 'utf8');
    assert.match(concise, /^\[MISSING_MATERIAL\] node="craft stone shovel x1" item="stick" required=2 available=0 missing=2$/m);
    assert.doesNotMatch(concise, /\[MISSING_MATERIAL\].*item="crafting_table"/);
    assert.match(concise, /^\[SIGNAL\] "craft stone shovel x1" → "obtain stick" ✘ reason="missing stick x2/m);
    assert.match(concise, /^\[SIGNAL\] "craft sticks x1" → "craft stone shovel x1" ✔$/m);
    assert.match(debug, /^\[FAILURE_EDGE\] repaired="stick" required=2 observed=4 retry="craft stone shovel x1"$/m);
});

test('lacking-material failure synthesizes a producer-backed repair when no named acquisition chain exists', async (t) => {
    const root = await tempWorkspace(t);
    const chainFile = path.join(root, 'bots', 'andy', 'native_chains.json');
    await writeFile(chainFile, JSON.stringify({ entries: [{
        id: 'craft-runtime-pickaxe',
        instruction: 'craft runtime pickaxe',
        target_item: 'wooden_pickaxe',
        preflight: { target: { key: 'wooden_pickaxe', count: 1, producer: 'craft_pickaxe' } },
        instruction_chain_nodes: [
            {
                id: 'collect_logs', label: 'collect logs x{{count}}', command: '!collectBlocks("any_log", {{count}})',
                output: { key: '#logs', per_execution: 1 },
            },
            {
                id: 'craft_planks', label: 'craft planks x{{count}}', command: '!craftRecipe("{{selected_plank_type}}", {{count}})',
                inputs: [{ key: '#logs', count: 1, producer: 'collect_logs' }],
                output: { key: '#planks', per_execution: 4 },
            },
            {
                id: 'craft_pickaxe', label: 'craft wooden pickaxe', command: '!craftRecipe("wooden_pickaxe", 1)',
                inputs: [
                    { key: 'crafting_table', count: 1, consume: false },
                    { key: '#planks', count: 3, producer: 'craft_planks' },
                    { key: 'stick', count: 2 },
                ],
                output: { key: 'wooden_pickaxe', per_execution: 1 },
            },
        ],
    }] }), 'utf8');
    const body = new RuntimePlankDeficitBody();
    const runner = new NativeChainRunner(new NativeCommandRouter(body), {
        rootDir: root,
        chainFiles: [chainFile],
    });

    const output = await runner.run('!runChain("craft runtime pickaxe")', { timeoutMs: 1000 });

    assert.match(output, /state=success/);
    assert.equal(body.count('wooden_pickaxe'), 1);
    assert.deepEqual(
        body.requests.filter(({ type }) => type.startsWith('task.')).map(({ payload }) => payload.block || payload.item),
        ['wooden_pickaxe', 'any_log', 'oak_planks', 'wooden_pickaxe'],
    );
    const debug = await readFile(output.match(/^\[RUN_CHAIN\] debug_log=(.+)$/m)[1], 'utf8');
    assert.match(debug, /^\[FAILURE_EDGE\] repaired="#planks" required=3 observed=6 retry="craft wooden pickaxe"$/m);
});

test('missing crafting station failure synthesizes and runs its producer-backed repair', async (t) => {
    const root = await tempWorkspace(t);
    const chainFile = path.join(root, 'bots', 'andy', 'native_chains.json');
    await writeFile(chainFile, JSON.stringify({ entries: [{
        id: 'craft-pickaxe-with-station-repair',
        instruction: 'craft pickaxe with station repair',
        target_item: 'stone_pickaxe',
        preflight: {
            target: { key: 'stone_pickaxe', count: 1, producer: 'craft_pickaxe' },
            resume_rules: [{ when: { key: 'cobblestone', count: 3 }, start: 'craft_pickaxe' }],
        },
        instruction_chain_nodes: [
            {
                id: 'collect_logs', label: 'collect logs x{{count}}', command: '!collectBlocks("any_log", {{count}})',
                output: { key: '#logs', per_execution: 1 },
            },
            {
                id: 'craft_planks', label: 'craft planks x{{count}}', command: '!craftRecipe("{{selected_plank_type}}", {{count}})',
                inputs: [{ key: '#logs', count: 1, producer: 'collect_logs' }],
                output: { key: '#planks', per_execution: 4 },
            },
            {
                id: 'craft_table', label: 'craft table x{{count}}', command: '!craftRecipe("crafting_table", {{count}})',
                inputs: [{ key: '#planks', count: 4, producer: 'craft_planks' }],
                output: { key: 'crafting_table', per_execution: 1 },
            },
            {
                id: 'craft_pickaxe', label: 'craft stone pickaxe', command: '!craftRecipe("stone_pickaxe", 1)',
                inputs: [
                    { key: 'crafting_table', count: 1, producer: 'craft_table', consume: false },
                    { key: 'cobblestone', count: 3 },
                    { key: 'stick', count: 2 },
                ],
                output: { key: 'stone_pickaxe', per_execution: 1 },
            },
        ],
    }] }), 'utf8');
    const body = new MissingCraftingTableRepairBody();
    const runner = new NativeChainRunner(new NativeCommandRouter(body), {
        rootDir: root,
        chainFiles: [chainFile],
    });

    const output = await runner.run('!runChain("craft pickaxe with station repair")', { timeoutMs: 1000 });

    assert.match(output, /state=success/);
    assert.equal(body.count('stone_pickaxe'), 1);
    assert.deepEqual(
        body.requests.filter(({ type }) => type.startsWith('task.')).map(({ payload }) => payload.block || payload.item),
        ['stone_pickaxe', 'any_log', 'oak_planks', 'crafting_table', 'stone_pickaxe'],
    );
    const concise = await readFile(output.match(/^\[RUN_CHAIN\] log=(.+)$/m)[1], 'utf8');
    assert.match(concise, /^\[MISSING_MATERIAL\] node="craft stone pickaxe" item="crafting_table" required=1 available=0 missing=1$/m);
    assert.match(concise, /^\[SIGNAL\] "craft stone pickaxe" → "repair crafting_table" ✘/m);
});

async function prerequisiteCompositionFixture(root) {
    const document = JSON.parse(await readFile(path.resolve('bots/andy/native_chains.json'), 'utf8'));
    document.entries.find(e => e.instruction === 'construct nether').compose_entries = [
        { entry_id: 'native-obtain-water-bucket-v1' }, { entry_id: 'native-obtain-flint-and-steel-v1' },
    ];
    const file = path.join(root, 'fixture.json');
    await writeFile(file, JSON.stringify(document));
    return file;
}

test('generic prerequisite composition completes at its declared two-item boundary', async (t) => {
    const root = await tempWorkspace(t);
    const body = new FakeBody({
        inventory_counts: {
            'minecraft:water_bucket': 1,
            'minecraft:flint_and_steel': 1,
        },
    });
    const runner = new NativeChainRunner(new NativeCommandRouter(body), {
        rootDir: root,
        chainFiles: [await prerequisiteCompositionFixture(root)],
    });

    const output = await runner.run('!runChain("construct nether")', { timeoutMs: 1000 });

    assert.match(output, /state=success/);
    assert.equal(body.requests.some(({ type }) => type.startsWith('task.')), false);
    const debug = await readFile(output.match(/^\[RUN_CHAIN\] debug_log=(.+)$/m)[1], 'utf8');
    assert.match(debug, /^\[NODE\] "construct nether"$/m);
    assert.match(debug, /^\[P_END\] complete ✔$/m);
    assert.doesNotMatch(debug, /build nether portal|find lava|ignite portal/i);
});

test('generic prerequisite composition descends into water child and resumes at craft bucket', async (t) => {
    const root = await tempWorkspace(t);
    const body = new FakeBody({
        inventory_counts: {
            'minecraft:iron_ingot': 3,
            'minecraft:flint_and_steel': 1,
        },
    });
    const runner = new NativeChainRunner(new NativeCommandRouter(body), {
        rootDir: root,
        chainFiles: [await prerequisiteCompositionFixture(root)],
    });

    const output = await runner.run('!runChain("construct nether")', { timeoutMs: 1000 });

    assert.match(output, /state=success/);
    assert.deepEqual(
        body.requests.filter(({ type }) => type.startsWith('task.')).map(({ type, payload }) => [
            type,
            payload.item || payload.tool,
        ]),
        [
            ['task.craft_recipe', 'bucket'],
            ['task.use_on', 'bucket'],
        ],
    );
    const concise = await readFile(output.match(/^\[RUN_CHAIN\] log=(.+)$/m)[1], 'utf8');
    const debug = await readFile(output.match(/^\[RUN_CHAIN\] debug_log=(.+)$/m)[1], 'utf8');
    assert.match(concise, /^\[P\] "craft a water bucket" ✘$/m);
    assert.match(concise, /^\[P\] "acquire flint and steel" ✔$/m);
    assert.match(concise, /^\[P\] "craft bucket x1" ✘$/m);
    assert.match(concise, /^\[SIGNAL\] "construct nether" → "craft a water bucket" ✔$/m);
    assert.match(concise, /^\[SIGNAL\] "craft a water bucket" → "craft bucket x1" ✔$/m);
    assert.doesNotMatch(concise, /^\[P\] "break gravel until flint/m);
    assert.match(debug, /^\[P_END\] start="craft bucket x1"$/m);
});

test('portal supplies chain logs child P decisions and resumes after the crafted bucket', async (t) => {
    const root = await tempWorkspace(t);
    const document = JSON.parse(await readFile(path.resolve('bots/andy/native_chains.json'), 'utf8'));
    const supply = document.entries.find(entry => entry.id === 'native-nether-preparation-after-starter-v1');
    const chainFile = path.join(root, 'supplies.json');
    await writeFile(chainFile, JSON.stringify({ entries: [supply] }));
    const body = new FakeBody({ inventory_counts: {
        'minecraft:bucket': 1,
        'minecraft:iron_ingot': 1,
        'minecraft:flint': 1,
    } });
    const runner = new NativeChainRunner(new NativeCommandRouter(body), {
        rootDir: root, chainFiles: [chainFile],
    });

    const output = await runner.run('!runChain("prepare portal supplies after starter kit")', { timeoutMs: 1000 });

    assert.match(output, /state=success/);
    assert.deepEqual(body.requests.filter(({ type }) => type.startsWith('task.'))
        .map(({ type }) => type), ['task.use_on', 'task.craft_recipe']);
    const concise = await readFile(output.match(/^\[RUN_CHAIN\] log=(.+)$/m)[1], 'utf8');
    assert.match(concise, /^\[P\] "collect raw iron x4" ✔$/m);
    assert.match(concise, /^\[P\] "smelt iron x4 using the starter furnace" ✔$/m);
    assert.match(concise, /^\[P\] "craft one bucket" ✔$/m);
    assert.match(concise, /^\[P\] "fill bucket from source water" ✘$/m);
    assert.match(concise, /^\[SIGNAL\] "prepare portal supplies after starter kit" → "fill bucket from source water" ✔$/m);
});

test('composed P signal descends from portal supplies to its first unmet command', async (t) => {
    const root = await tempWorkspace(t);
    const document = JSON.parse(await readFile(path.resolve('bots/andy/native_chains.json'), 'utf8'));
    const supply = document.entries.find(entry => entry.id === 'native-nether-preparation-after-starter-v1');
    const chainFile = path.join(root, 'composed-supplies.json');
    await writeFile(chainFile, JSON.stringify({ entries: [
        { id: 'parent', instruction: 'parent', compose_entries: [{ entry_id: supply.id }] },
        supply,
    ] }));
    const body = new FakeBody({ inventory_counts: {
        'minecraft:bucket': 1,
        'minecraft:iron_ingot': 1,
        'minecraft:flint': 1,
    } });
    const runner = new NativeChainRunner(new NativeCommandRouter(body), {
        rootDir: root, chainFiles: [chainFile],
    });

    const output = await runner.run('!runChain("parent")', { timeoutMs: 1000 });

    assert.match(output, /state=success/);
    assert.deepEqual(body.requests.filter(({ type }) => type.startsWith('task.'))
        .map(({ type }) => type), ['task.use_on', 'task.craft_recipe']);
    const concise = await readFile(output.match(/^\[RUN_CHAIN\] log=(.+)$/m)[1], 'utf8');
    assert.match(concise, /^\[SIGNAL\] "parent" → "prepare portal supplies after starter kit" ✔$/m);
    assert.match(concise, /^\[SIGNAL\] "prepare portal supplies after starter kit" → "fill bucket from source water" ✔$/m);
});

test('native P scan selects the first unmet dependency and S_START executes only that slice', async (t) => {
    const root = await tempWorkspace(t);
    const chainFile = path.join(root, 'bots', 'andy', 'native_chains.json');
    await writeFile(chainFile, JSON.stringify({
        entries: [{
            id: 'water-bucket-preflight',
            instruction: 'obtain a water bucket',
            preflight: { target: { key: 'water_bucket', count: 1, producer: 'fill' } },
            instruction_chain_nodes: [
                {
                    id: 'bucket', label: 'craft bucket x{{count}}', command: '!craftRecipe("bucket", {{count}})',
                    inputs: [{ key: 'iron_ingot', count: 3, producer: 'iron' }],
                    output: { key: 'bucket', per_execution: 1 },
                },
                {
                    id: 'fill', label: 'fill water bucket x{{count}}', command: '!useOn("bucket", "water")',
                    inputs: [{ key: 'bucket', count: 1, producer: 'bucket' }],
                    output: { key: 'water_bucket', per_execution: 1 },
                },
            ],
        }],
    }), 'utf8');
    const body = new FakeBody({ inventory_counts: { 'minecraft:bucket': 1 } });
    const runner = new NativeChainRunner(new NativeCommandRouter(body), {
        rootDir: root,
        chainFiles: [chainFile],
    });

    const output = await runner.run('!runChain("obtain a water bucket")', { timeoutMs: 1000 });
    assert.match(output, /state=success/);
    assert.deepEqual(
        body.requests.filter(({ type }) => type.startsWith('task.')).map(({ type }) => type),
        ['task.use_on'],
    );
    const concise = await readFile(output.match(/^\[RUN_CHAIN\] log=(.+)$/m)[1], 'utf8');
    const debug = await readFile(output.match(/^\[RUN_CHAIN\] debug_log=(.+)$/m)[1], 'utf8');
    assert.match(concise, /^\[P\] "craft bucket x1" ✔$/m);
    assert.match(concise, /^\[P\] "fill water bucket x1" ✘$/m);
    assert.doesNotMatch(concise, /\[S_START\]/);
    assert.match(debug, /^\[P_END\] start="fill water bucket x1"$/m);
    assert.match(debug, /^\[S_START\] "fill water bucket x1"$/m);
});

test('native P scan completes a satisfied chain without starting any BODY task', async (t) => {
    const root = await tempWorkspace(t);
    const chainFile = path.join(root, 'bots', 'andy', 'native_chains.json');
    await writeFile(chainFile, JSON.stringify({
        entries: [{
            instruction: 'obtain a water bucket',
            preflight: { target: { key: 'water_bucket', count: 1, producer: 'fill' } },
            instruction_chain_nodes: [{
                id: 'fill', label: 'fill water bucket', command: '!useOn("bucket", "water")',
                output: { key: 'water_bucket', per_execution: 1 },
            }],
        }],
    }), 'utf8');
    const body = new FakeBody({ inventory_counts: { 'minecraft:water_bucket': 1 } });
    const runner = new NativeChainRunner(new NativeCommandRouter(body), {
        rootDir: root,
        chainFiles: [chainFile],
    });

    const output = await runner.run('!runChain("obtain a water bucket")', { timeoutMs: 1000 });
    assert.match(output, /state=success/);
    assert.equal(body.requests.some(({ type }) => type.startsWith('task.')), false);
    assert.equal(body.requests.some(({ type }) => type.startsWith('trajectory.')), false);
    const debug = await readFile(output.match(/^\[RUN_CHAIN\] debug_log=(.+)$/m)[1], 'utf8');
    assert.match(debug, /^\[P_END\] complete ✔$/m);
});

test('native command failures write the concise failure bundle', async (t) => {
    const root = await tempWorkspace(t);
    const runtime = new NativeInstructionRuntime(new NativeCommandRouter(new FakeBody()), {
        rootDir: root,
        chainFiles: [],
    });
    const output = await runtime.execute('/andy !unknownCommand()', { origin: 'OPERATOR', timeoutMs: 1000 });
    assert.match(output, /\[NATIVE_COMMAND\] state=failure/);
    const concise = await readFile(output.match(/^\[NATIVE_COMMAND\] log=(.+)$/m)[1], 'utf8');
    assert.doesNotMatch(concise, /^\s*\[(?:NODE|S_START)\]/m);
    assert.match(concise, /\[COMMAND\] "!unknownCommand\(\)"/);
    assert.match(concise, /\[STATE\] "FAIL unsupported native command/);
    assert.match(concise, /\[SIGNAL\].*✘/);
});
