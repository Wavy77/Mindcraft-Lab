import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';
import { compileActionLines } from '../../src/native/action_compiler.js';
import { NativeCommandRouter } from '../../src/native/command_router.js';

test('ACTION compiler preserves pins, conditions, source lines, and fail-stop', () => {
    const program = compileActionLines([
        'PIN player_pos=[1,64,2] yaw=90',
        'ACTION move result_coord=[2,64,2] yaw=90',
        "IF coord=[3,64,2] is block=stone ACTION break_block result_coord=[3,64,2] with_tool=pickaxe",
    ].join('\n'));

    assert.equal(program.schema, 'motor_program_v1');
    assert.equal(program.fail_stop, true);
    assert.equal(program.actions.length, 2);
    assert.deepEqual(program.actions[0].pin.player_pos, { x: 1, y: 64, z: 2 });
    assert.equal(program.actions[0].source_line, 2);
    assert.deepEqual(program.actions[1].condition, {
        type: 'block',
        coord: { x: 3, y: 64, z: 2 },
        negated: false,
        value: 'stone',
        raw: 'coord=[3,64,2] is block=stone',
    });
    assert.equal(program.actions[1].fields.with_tool, 'pickaxe');
});

test('ACTION compiler rejects unsupported direct command actions', () => {
    assert.throws(
        () => compileActionLines('ACTION run_command command=/tp'),
        /unsupported ACTION/,
    );
});

test('native command router accepts existing parenthesized Mindcraft syntax', async () => {
    const requests = [];
    const router = new NativeCommandRouter({
        async request(type, payload) {
            requests.push({ type, payload });
            return { status: 'accepted' };
        },
    });
    await router.execute('!goToCoordinates(12, 64, -7, 1)');
    await router.execute('!breakBlockAt(3, 65, 9)');
    assert.deepEqual(requests[0], {
        type: 'planner.goto',
        payload: { goal: { x: 12, y: 64, z: -7 }, source: 'AUTONOMOUS' },
    });
    assert.equal(requests[1].type, 'replay.load');
    assert.deepEqual(requests[1].payload.program.actions[0].fields.result_coord, { x: 3, y: 65, z: 9 });
    assert.equal(requests[2].type, 'replay.start');
});

test('native command router maps collect wood to the native body task', async () => {
    const requests = [];
    const router = new NativeCommandRouter({
        request: async (type, payload) => {
            requests.push({ type, payload });
            return { status: 'accepted' };
        },
    });

    await router.execute('collect wood');
    await router.execute('!collectWood(3)');

    assert.deepEqual(requests, [
        { type: 'task.collect_wood', payload: { count: 1, source: 'AUTONOMOUS' } },
        { type: 'task.collect_wood', payload: { count: 3, source: 'AUTONOMOUS' } },
    ]);
});

test('native command router maps legacy collect, craft, smelt, use-on, and place signatures without Mineflayer', async () => {
    const requests = [];
    const router = new NativeCommandRouter({
        request: async (type, payload) => {
            requests.push({ type, payload });
            return { status: 'accepted' };
        },
    });

    await router.execute('!collectBlocks("stone", 3)');
    await router.execute("!craftRecipe('stone_pickaxe', 1)");
    await router.execute('!smeltItem("raw_iron", 3)');
    await router.execute('!useOn("bucket", "water")');
    await router.execute('!placeHere("crafting_table")');

    assert.deepEqual(requests, [
        {
            type: 'task.collect_blocks',
            payload: { block: 'stone', count: 3, source: 'AUTONOMOUS' },
        },
        {
            type: 'task.craft_recipe',
            payload: { item: 'stone_pickaxe', applications: 1, source: 'AUTONOMOUS' },
        },
        {
            type: 'task.smelt_item',
            payload: { item: 'raw_iron', count: 3, source: 'AUTONOMOUS' },
        },
        {
            type: 'task.use_on',
            payload: { tool: 'bucket', target: 'water', source: 'AUTONOMOUS' },
        },
        {
            type: 'task.place_here',
            payload: { item: 'crafting_table', source: 'AUTONOMOUS' },
        },
    ]);
});

test('native compatibility commands reject malformed or unsafe counts before IPC', async () => {
    const requests = [];
    const router = new NativeCommandRouter({
        request: async (...args) => {
            requests.push(args);
            return { status: 'accepted' };
        },
    });

    await assert.rejects(router.execute('!collectBlocks("dirt", 0)'), /between 1 and 64/);
    await assert.rejects(router.execute('!craftRecipe("stick", 65)'), /between 1 and 64/);
    await assert.rejects(router.execute('!smeltItem("raw_iron", 0)'), /between 1 and 64/);
    await assert.rejects(router.execute('!useOn("bucket", water)'), /usage/);
    await assert.rejects(router.execute('!placeHere(crafting_table)'), /usage/);
    assert.deepEqual(requests, []);
});

test('native command router fails closed for unsupported free-form instructions', async () => {
    const requests = [];
    const router = new NativeCommandRouter({
        async request(type, payload) {
            requests.push({ type, payload });
            return { status: 'accepted' };
        },
    });

    await assert.rejects(
        router.execute('walk over to the tree'),
        (error) => error.code === 'UNSUPPORTED_NATIVE_COMMAND',
    );
    assert.deepEqual(requests, []);
});

test('native planner failures preserve Fabric route diagnostics', async () => {
    const body = new EventEmitter();
    body.request = async (type) => {
        if (type === 'planner.status') {
            queueMicrotask(() => body.emit('planner.status', {
                state: 'failed',
                detail: 'route_no_route:no route through loaded terrain',
            }));
        }
        return { status: 'accepted' };
    };
    const router = new NativeCommandRouter(body);

    await assert.rejects(
        router.execute('!goToCoordinates(1, 64, 1)', { waitForCompletion: true }),
        /route_no_route:no route through loaded terrain/,
    );
});

test('native task timeout cancels the BODY task before returning failure', async () => {
    const body = new EventEmitter();
    const requests = [];
    body.request = async (type, payload) => {
        requests.push({ type, payload });
        return { status: 'accepted' };
    };
    const router = new NativeCommandRouter(body);

    await assert.rejects(
        router.execute('!collectBlocks("iron_ore", 3)', {
            waitForCompletion: true,
            recordMotionTrajectory: false,
            timeoutMs: 5,
        }),
        (error) => error.code === 'NATIVE_COMMAND_TIMEOUT',
    );
    assert.deepEqual(requests.map(({ type }) => type), [
        'task.collect_blocks',
        'task.cancel',
    ]);
});
