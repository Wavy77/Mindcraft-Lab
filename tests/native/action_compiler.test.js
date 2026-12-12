import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';
import { compileActionLines } from '../../src/native/action_compiler.js';
import { NativeCommandRouter } from '../../src/native/command_router.js';

test('bridge command dispatches the selected destination to the native adapter', async () => {
    const requests = [];
    const router = new NativeCommandRouter({ request: async (type,payload) => {
        requests.push({type,payload}); return {status:'accepted'};
    } });
    await router.execute('!bridge(1059, 73, 966)');
    assert.deepEqual(requests,[{type:'task.bridge',payload:{x:1059,y:73,z:966,source:'AUTONOMOUS'}}]);
    await assert.rejects(router.execute('!bridge(1.5, 73, 966)'), /usage/);
    await assert.rejects(router.execute('!bridge(2147483648, 73, 966)'), /32-bit/);
});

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

test('native command router exposes raw digdown through chat command syntax', async () => {
    const requests = [];
    const router = new NativeCommandRouter({
        request: async (type, payload) => {
            requests.push({ type, payload });
            return { status: 'accepted' };
        },
    });

    await router.execute('!digdown(64, -12)');

    assert.deepEqual(requests, [{
        type: 'task.digdown',
        payload: { start: 64, end: -12, source: 'AUTONOMOUS' },
    }]);
    await assert.rejects(router.execute('!digdown(10, 11)'), /requires start >= end/);
    await assert.rejects(router.execute('!digdown(64)'), /usage/);
});

test('native command router exposes bounded digup and towerup primitives', async () => {
    const calls = [];
    const router = new NativeCommandRouter({
        request: async (type, payload) => {
            calls.push({ type, payload });
            return { status: 'accepted' };
        },
    });

    await router.execute('!digup(64, 70)');
    await router.execute('!towerup(70, 74)');

    assert.equal(calls[0].type, 'task.digup');
    assert.deepEqual(calls[0].payload, { start: 64, end: 70, source: 'AUTONOMOUS' });
    assert.equal(calls[1].type, 'task.towerup');
    assert.deepEqual(calls[1].payload, { start: 70, end: 74, source: 'AUTONOMOUS' });
    await assert.rejects(router.execute('!digup(70, 64)'), /requires start <= end/);
    await assert.rejects(router.execute('!towerup(70)'), /usage/);
});

test('mineup routes both spellings and validates ascending integer bounds', async () => {
    const calls = [];
    const router = new NativeCommandRouter({ request: async (type, payload) => {
        calls.push({ type, payload }); return { status: 'accepted' };
    } });
    await router.execute('!mineup(64, 80)');
    await router.execute('!mineUp(-10, -10)');
    assert.deepEqual(calls, [
        { type: 'task.mineup', payload: { start: 64, end: 80, source: 'AUTONOMOUS' } },
        { type: 'task.mineup', payload: { start: -10, end: -10, source: 'AUTONOMOUS' } },
    ]);
    await assert.rejects(router.execute('!mineup(80, 64)'), /requires start <= end/);
    await assert.rejects(router.execute('!mineup(1.5, 2)'), /usage/);
    await assert.rejects(router.execute('!mineup(2147483648, 2147483648)'), /32-bit integers/);
    await assert.rejects(router.execute('!mineup(-2147483648, 2147483647)'), /vertical distance/);
});

test('adaptive tower routes a separate task with integer/same-height bound validation', async () => {
    const calls = [];
    const router = new NativeCommandRouter({ request: async (type, payload) => {
        calls.push({ type, payload }); return { status: 'accepted' };
    } });
    await router.execute('!adaptivetowerup(64, 70)');
    await router.execute('!adaptiveTowerUp(-10, -10)');
    assert.deepEqual(calls, [
        { type: 'task.adaptive_towerup', payload: { start: 64, end: 70, source: 'AUTONOMOUS' } },
        { type: 'task.adaptive_towerup', payload: { start: -10, end: -10, source: 'AUTONOMOUS' } },
    ]);
    await assert.rejects(router.execute('!adaptivetowerup(70, 64)'), /requires start <= end/);
    await assert.rejects(router.execute('!adaptivetowerup(1.5, 2)'), /usage/);
    await assert.rejects(router.execute('!adaptivetowerup(2147483648, 2147483648)'), /32-bit integers/);
    await assert.rejects(router.execute('!adaptivetowerup(-2147483648, 2147483647)'), /vertical distance/);
});

test('adaptive tower completion matches its own task status, not original towerup', async () => {
    const body = new EventEmitter();
    body.request = async (type) => {
        if (type === 'task.adaptive_towerup') queueMicrotask(() => {
            body.emit('task.status', { task: 'towerup', state: 'succeeded', cost: 99 });
            body.emit('task.status', { task: 'adaptive_towerup', state: 'succeeded', cost: 6 });
        });
        return { status: 'accepted' };
    };
    const router = new NativeCommandRouter(body);
    const result = await router.execute('!adaptivetowerup(64, 70)', {
        waitForCompletion: true, recordMotionTrajectory: false,
    });
    assert.equal(result.task, 'adaptive_towerup'); assert.equal(result.cost, 6);
});

test('digside routes distance and accepts zero without accepting malformed bounds', async () => {
    const calls = [];
    const router = new NativeCommandRouter({ request: async (type, payload) => {
        calls.push({ type, payload }); return { status: 'accepted' };
    } });
    await router.execute('!digside(5)');
    await router.execute('!digSide(0)');
    assert.deepEqual(calls, [
        { type: 'task.digside', payload: { distance: 5, source: 'AUTONOMOUS' } },
        { type: 'task.digside', payload: { distance: 0, source: 'AUTONOMOUS' } },
    ]);
    await assert.rejects(router.execute('!digside(-1)'), /usage/);
    await assert.rejects(router.execute('!digside(2.5)'), /usage/);
    await assert.rejects(router.execute('!digside(1073741824)'), /nonnegative integer/);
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
            payload: { block: 'stone', count: 3, source: 'AUTONOMOUS', approach_trial: 'construct-nether-concept-v1' },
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
            payload: { tool: 'bucket', target: 'water', source: 'AUTONOMOUS', approach_trial: 'construct-nether-concept-v1' },
        },
        {
            type: 'task.place_here',
            payload: { item: 'crafting_table', source: 'AUTONOMOUS' },
        },
    ]);
});

test('native command router attaches repeat-until to one persistent collection task', async () => {
    const requests = [];
    const router = new NativeCommandRouter({
        request: async (type, payload) => {
            requests.push({ type, payload });
            return { status: 'accepted' };
        },
    });

    await router.execute('!collectBlocks("gravel", 1)', {
        repeatUntil: { key: 'flint', count: 1, maxAttempts: 40 },
    });

    assert.deepEqual(requests, [{
        type: 'task.collect_blocks',
        payload: {
            block: 'gravel',
            approach_trial: 'construct-nether-concept-v1',
            count: 1,
            until_item: 'flint',
            until_count: 1,
            max_attempts: 40,
            source: 'AUTONOMOUS',
        },
    }]);
});

test('native command router passes support and clearance requirements to stance preparation', async () => {
    const requests = [];
    const router = new NativeCommandRouter({
        request: async (type, payload) => {
            requests.push({ type, payload });
            return { status: 'accepted' };
        },
    });

    await router.execute('!preparePortalAnchorSupport(12, 63, 19, true, false)');

    assert.deepEqual(requests, [{
        type: 'task.prepare_portal_support',
        payload: {
            support_x: 12,
            support_y: 63,
            support_z: 19,
            required: true,
            clearance_required: false,
            source: 'AUTONOMOUS',
        },
    }]);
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

test('native task timeout cancels the BODY task before returning failure', async (t) => {
    // The real IPC socket keeps Node alive; this socket-free fake needs a handle.
    const keepAlive = setInterval(() => {}, 1000);
    t.after(() => clearInterval(keepAlive));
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


test('alignment predicates and surface placeholder dispatch exact native task names', async () => {
    const calls = [];
    const router = new NativeCommandRouter({ request: async (type, payload) => {
        calls.push({ type, payload }); return { status: 'accepted' };
    }});
    for (const name of ['align', 'isaligned', 'returntosurface']) await router.execute(`/andy !${name}()`);
    assert.deepEqual(calls.map(c => c.type), ['task.align', 'task.isaligned', 'task.returntosurface']);
    await assert.rejects(router.execute('!align(12)'), /usage/);
});
