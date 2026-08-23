import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { NativeChainRunner } from '../../src/native/chain_runner.js';
import { NativeCommandRouter } from '../../src/native/command_router.js';
import { NativeInstructionRuntime } from '../../src/native/instruction_runtime.js';

class FakeBody extends EventEmitter {
    constructor() {
        super();
        this.requests = [];
    }

    async request(type, payload) {
        this.requests.push({ type, payload });
        if (type === 'task.collect_blocks') {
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
            queueMicrotask(() => this.emit('state.telemetry', { connected_to_world: true, client_tick: 42 }));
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

    const logPath = output.match(/^\[RUN_CHAIN\] log=(.+)$/m)[1];
    const debugPath = output.match(/^\[RUN_CHAIN\] debug_log=(.+)$/m)[1];
    const concise = await readFile(logPath, 'utf8');
    const debug = await readFile(debugPath, 'utf8');
    assert.match(concise, /^\[NODE\] "craft a wooden sword"/m);
    assert.match(concise, /^\[S_START\] "collect any usable logs x3"/m);
    assert.match(concise, /\[SIGNAL\] "craft wooden sword x1" → "complete" ✔/);
    assert.match(debug, /\[COMMAND\] "!craftRecipe\(\\"oak_planks\\", 2\)"/);
    assert.match(debug, /selected_plank_type/);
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
    assert.match(await readFile(logPath, 'utf8'), /\[S_START\] "!state"/);
    assert.match(await readFile(debugPath, 'utf8'), /\[STATUS\] event=state.telemetry/);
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
    assert.match(concise, /^\[S_START\] "smelt raw iron x3"/m);
    assert.match(concise, /\[SIGNAL\] "use bucket on water" → "complete" ✔/);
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
    assert.match(concise, /\[COMMAND\] "!unknownCommand\(\)"/);
    assert.match(concise, /\[STATE\] "FAIL unsupported native command/);
    assert.match(concise, /\[SIGNAL\].*✘/);
});
