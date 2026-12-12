import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';
import { NativeCommandRouter } from '../../src/native/command_router.js';

test('getto routes terminal and Minecraft feet coordinates to BODY', async () => {
    const requests = [];
    const router = new NativeCommandRouter({
        async request(type, payload) {
            requests.push({ type, payload });
            return { status: 'accepted' };
        },
    });
    for (const command of [
        'getto(12, 64, -7)',
        'getto([12, 64, -7])',
        '!getto(12,64,-7)',
        '/andy getto(12, 64, -7)',
        '/nd getto([12,64,-7])',
        'GETTO ( +12, 6.4e1, -7.0 )',
    ]) {
        assert.deepEqual(await router.execute(command), { status: 'accepted' });
    }
    assert.equal(requests.length, 6);
    assert.ok(requests.every(({ type, payload }) => {
        assert.equal(type, 'planner.getto');
        assert.deepEqual(payload.goal, { x: 12, y: 64, z: -7 });
        assert.equal(payload.source,'AUTONOMOUS');assert.equal(typeof payload.request_id,'string');
        return true;
    }));
    await router.execute('getto(-.5, 63.25, 1.5)');
    assert.deepEqual(requests.at(-1).payload.goal, { x: -0.5, y: 63.25, z: 1.5 });
});

test('getto rejects malformed, nonfinite, and overflowing coordinates before sending a goal', async () => {
    const requests = [];
    const router = new NativeCommandRouter({
        async request(...args) { requests.push(args); },
    });
    for (const command of [
        'getto', 'getto()', 'getto(1,2)', 'getto(1,2,3,4)', 'getto(1,,3)',
        'getto([1,2,3)', 'getto(1,2,3])', 'getto(1,2,3) extra',
        'getto(NaN,64,0)', 'getto(Infinity,64,0)', 'getto(1e309,64,0)',
        'getto(2147483648,64,0)', 'getto(-2147483649,64,0)',
    ]) {
        await assert.rejects(router.execute(command), /usage: getto|finite numbers/);
    }
    assert.deepEqual(requests, []);
});

test('gettownodes uses the getto coordinate contract and requests the visual duty', async () => {
    const requests = [];
    const router = new NativeCommandRouter({ async request(type, payload) {
        requests.push({ type, payload }); return { status: 'accepted' };
    } });
    for (const command of ['gettownodes(12,64,-7)', '/andy gettownodes([12,64,-7])',
        '/nd !gettownodes(12,64,-7)', 'GETTOWNODES (+12,6.4e1,-7.0)']) {
        await router.execute(command);
        assert.deepEqual(requests.at(-1), { type: 'planner.gettownodes',
            payload: { goal: { x: 12, y: 64, z: -7 }, source: 'AUTONOMOUS' } });
    }
    await router.execute('gettownodes(-.5,63.25,1.5)');
    assert.deepEqual(requests.at(-1).payload.goal, { x: -0.5, y: 63.25, z: 1.5 });
    const count = requests.length;
    for (const command of ['gettownodes()', 'gettownodes(1,2)', 'gettownodes(NaN,64,0)',
        'gettownodes(2147483648,64,0)', 'gettownodes(1,2,3) extra']) {
        await assert.rejects(router.execute(command), /usage: gettownodes|finite numbers/);
    }
    assert.equal(requests.length, count);
});

test('gettownodeslegacy dispatches literal feet coordinates through the direct planner endpoint', async () => {
    const requests = [];
    const router = new NativeCommandRouter({ async request(type, payload) {
        requests.push({ type, payload }); return { status: 'accepted' };
    } });
    for (const command of ['gettownodeslegacy(12,64,-7)', '/andy gettownodeslegacy([12,64,-7])',
        '/nd !gettownodeslegacy(12,64,-7)', 'GETTOWNODESLEGACY (+12,6.4e1,-7.0)']) {
        await router.execute(command);
        assert.deepEqual(requests.at(-1), { type: 'planner.gettownodeslegacy',
            payload: { goal: { x: 12, y: 64, z: -7 }, source: 'AUTONOMOUS' } });
    }
    await router.execute('gettownodeslegacy(-.5,63.25,1.5)');
    assert.deepEqual(requests.at(-1).payload.goal, { x: -.5, y: 63.25, z: 1.5 });
    const count = requests.length;
    for (const input of ['gettownodeslegacy()', 'gettownodeslegacy(1,2)', 'gettownodeslegacy(NaN,64,0)'])
        await assert.rejects(router.execute(input), /usage: gettownodeslegacy|finite numbers/);
    assert.equal(requests.length, count);
});

test('legacy waits for planner arrival while gettownodes waits for block acquisition', async () => {
    const body = new EventEmitter(), requests = [];
    body.request = async (type, payload) => {
        requests.push({ type, payload });
        body.emit('task.status', { task: 'gettownodes', state: 'succeeded', reason: 'ready_to_mine' });
        if (type === 'planner.status') queueMicrotask(() => body.emit(type, {
            state: 'succeeded', detail: 'arrived_and_settled', destination_filter: 'skipped',
        }));
        return { status: 'accepted' };
    };
    const result = await new NativeCommandRouter(body).execute('gettownodeslegacy(0.5,63,0.5)', {
        waitForCompletion: true, recordMotionTrajectory: false,
    });
    assert.equal(result.detail, 'arrived_and_settled');
    assert.deepEqual(requests.map(r => r.type), ['planner.gettownodeslegacy', 'planner.status']);
    assert.equal(body.listenerCount('task.status'), 0);
    assert.equal(body.listenerCount('planner.status'), 0);
});

test('legacy preserves direct planner failures rather than resource approach failures', async () => {
    const body = new EventEmitter();
    body.request = async type => {
        if (type === 'planner.status') queueMicrotask(() => body.emit(type, {
            state: 'failed', detail: 'route_search_limit:A*_expansion_limit_reached',
        }));
        return { status: 'accepted' };
    };
    await assert.rejects(new NativeCommandRouter(body).execute('gettownodeslegacy(0,63,0)', {
        waitForCompletion: true, recordMotionTrajectory: false,
    }), /A\*_expansion_limit_reached/);
});

for (const command of ['getto', 'gettownodes']) test(`${command} waits for its own terminal task rather than an intermediate planner status`, async () => {
    const body = new EventEmitter();
    const requests = [];
    body.request = async (type, payload) => {
        requests.push({ type, payload });
        body.emit('task.status', { task: 'collect_blocks', state: 'succeeded' });
        if(command==='getto')body.emit('task.status',{task:command,request_id:'previous-duty',state:'cancelled'});
        body.emit('task.status', { task: command, state: 'running', phase: 'approaching_mining_target' });
        body.emit('planner.status', { state: 'succeeded' }); // An intermediate access route is not command completion.
        queueMicrotask(() => body.emit('task.status', { task: command, request_id:payload.request_id, state: 'succeeded', reason: command === 'gettownodes' ? 'block_approach_acquired' : 'feet_destination_reached',
            approach_only: true, collected: 0, function_log: `/tmp/2026-10-03T19-30-00Z_${command}.txt` }));
        return { status: 'accepted' };
    };
    const router = new NativeCommandRouter(body);
    const result = await router.execute(`/andy ${command}(0,64,0)`, {
        waitForCompletion: true, recordMotionTrajectory: false,
    });
    assert.equal(result.state, 'succeeded');
    assert.equal(result.reason, command === 'gettownodes' ? 'block_approach_acquired' : 'feet_destination_reached');
    assert.equal(result.collected, 0);
    assert.ok(result.function_log.endsWith(`_${command}.txt`));
    assert.deepEqual(requests.map(({ type }) => type), [`planner.${command}`]);
    assert.equal(body.listenerCount('task.status'), 0);
});

for (const command of ['getto', 'gettownodes']) test(`${command} propagates its approach failure`, async () => {
    const body = new EventEmitter();
    body.request = async (type,payload) => {
        queueMicrotask(() => body.emit('task.status', {
            task: command, request_id:payload.request_id, state: 'failed', reason: command === 'gettownodes' ? 'BLOCK_APPROACH_NO_SAFE_STEP' : 'CONCEPT_PLAN_unavailable',
        }));
        return { status: 'accepted' };
    };
    const router = new NativeCommandRouter(body);
    await assert.rejects(router.execute(`${command}(0,63,0)`, {
        waitForCompletion: true, recordMotionTrajectory: false,
    }), command === 'gettownodes' ? /BLOCK_APPROACH_NO_SAFE_STEP/ : /CONCEPT_PLAN_unavailable/);
});
