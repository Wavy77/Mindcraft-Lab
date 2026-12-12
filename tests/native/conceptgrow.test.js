import { EventEmitter } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import test from 'node:test';
import { NativeCommandRouter } from '../../src/native/command_router.js';
import { NativeInstructionRuntime } from '../../src/native/instruction_runtime.js';

function fixture() {
    const body = new EventEmitter(); body.requests = [];
    body.request = async (type, payload) => {
        body.requests.push({ type, payload });
        assert.ok(['planner.conceptgrow', 'planner.conceptgrow.stop', 'planner.conceptgrow.clear'].includes(type));
        body.emit('planner.conceptgrow', { request_id: 'old-session', revision: 6 });
        body.emit('planner.conceptgrow', { schema: 'andy_concept_grow_v1', request_id: payload.request_id,
            state: type.endsWith('.clear') ? 'cleared' : type.endsWith('.stop') ? 'cancelled' : 'growing',
            executed: false, voxel_search_used: false, chat_lines: ['[Conceptgrow] Preview started; Andy is not moved.'] });
        return { status: 'accepted' };
    }; return body;
}
test('conceptgrow starts an independent correlated preview and returns before search completion', async () => {
    const body = fixture(), router = new NativeCommandRouter(body);
    for (const command of ['/andy conceptgrow(12,57,5)', '/nd CONCEPTGROW([12,57,5])', '!conceptgrow(12,57,5,42)']) {
        const result = await router.execute(command, { waitForCompletion: true });
        assert.equal(result.state, 'growing'); assert.equal(result.executed, false);
        assert.deepEqual(body.requests.at(-1).payload.goal, { x: 12, y: 57, z: 5 });
    }
    assert.equal(body.requests.at(-1).payload.seed, 42);
    assert.equal(body.requests.length, 3); assert.equal(body.listenerCount('planner.conceptgrow'), 0);
});
test('preview stop and clear do not cancel tasks, controls, or legacy overlays', async () => {
    const body = fixture(), router = new NativeCommandRouter(body);
    assert.equal((await router.execute('/andy conceptgrowstop()', { waitForCompletion: true })).state, 'cancelled');
    assert.equal((await router.execute('/andy conceptgrowclear()', { waitForCompletion: true })).state, 'cleared');
    assert.deepEqual(body.requests.map(r => r.type), ['planner.conceptgrow.stop', 'planner.conceptgrow.clear']);
});
test('slowconcept requests the shared preview with slow presentation and no movement trajectory', async () => {
    const body = fixture(), router = new NativeCommandRouter(body);
    for (const command of ['/andy slowconcept(1058,83,975)', '/nd SLOWCONCEPT([1058,83,975])', '!slowconcept(1058,83,975,42)']) {
        const result = await router.execute(command, { waitForCompletion: true });
        assert.equal(result.executed, false);
        assert.equal(body.requests.at(-1).type, 'planner.conceptgrow');
        assert.equal(body.requests.at(-1).payload.slow, true);
        assert.deepEqual(body.requests.at(-1).payload.goal, { x: 1058, y: 83, z: 975 });
    }
    assert.equal(body.requests.at(-1).payload.seed, 42);
    await router.execute('/andy slowconceptstop()', { waitForCompletion: true });
    await router.execute('/andy slowconceptclear()', { waitForCompletion: true });
    assert.deepEqual(body.requests.map(r => r.type), ['planner.conceptgrow', 'planner.conceptgrow', 'planner.conceptgrow',
        'planner.conceptgrow.stop', 'planner.conceptgrow.clear']);
    assert.equal(body.listenerCount('planner.conceptgrow'), 0);
    for (const command of ['slowconcept()', 'slowconcept(1,2)', 'slowconcept(1,2,3,1.5)', 'slowconceptstop(1)', 'slowconceptclear'])
        await assert.rejects(router.execute(command), /usage:|seed/);
});
test('malformed goals/seeds and unavailable BODY clean up listeners', async () => {
    const body = fixture(), router = new NativeCommandRouter(body);
    for (const command of ['conceptgrow()', 'conceptgrow(1,2)', 'conceptgrow(NaN,2,3)',
        'conceptgrow(1,2,3,1.5)', 'conceptgrow(1,2,3,2147483648)', 'conceptgrowstop(1)', 'conceptgrowclear']) {
        await assert.rejects(router.execute(command), /usage:|seed|finite/);
    }
    assert.equal(body.requests.length, 0);
    body.request = async () => { throw new Error('BODY unavailable'); };
    await assert.rejects(router.execute('conceptgrow(1,2,3)'), /unavailable/);
    assert.equal(body.listenerCount('planner.conceptgrow'), 0);
});
test('animated preview has ordinary concise feedback without recording a motor trajectory', async () => {
    const root = await mkdtemp(join(tmpdir(), 'andy-conceptgrow-'));
    try {
        const lines = [], body = fixture();
        const runtime = new NativeInstructionRuntime(new NativeCommandRouter(body), { rootDir: root, onConcise: line => lines.push(line) });
        await runtime.execute('/andy conceptgrow(12,57,5)', { origin: 'OPERATOR' });
        assert.ok(lines.some(line => line.includes('Andy is not moved')));
        assert.equal(body.requests.length, 1);
    } finally { await rm(root, { recursive: true, force: true }); }
});

test('conceptgrowto parses goals and seeds and waits for its own terminal task, recording actual movement', async () => {
    const body = new EventEmitter(); const requests = []; let complete;
    body.request = async (type, payload) => {
        requests.push({ type, payload });
        if (type === 'task.conceptgrow_to') {
            body.emit('task.status', { task: 'conceptgrow_navigation', request_id: 'previous', state: 'succeeded' });
            body.emit('task.status', { task: 'conceptgrow_navigation', request_id: payload.request_id, state: 'running' });
            complete = () => body.emit('task.status', { task: 'conceptgrow_navigation', request_id: payload.request_id,
                state: 'succeeded', executed: true, legacy_execution_fallback: false });
        }
        return { status: 'accepted' };
    };
    const router = new NativeCommandRouter(body); let resolved = false;
    const pending = router.execute('/andy conceptgrowto(12,57,5,42)', { waitForCompletion: true })
        .then(result => { resolved = true; return result; });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(resolved, false);
    const request = requests.find(r => r.type === 'task.conceptgrow_to');
    assert.deepEqual(request.payload.goal, { x: 12, y: 57, z: 5 }); assert.equal(request.payload.seed, 42);
    complete();
    const result = await pending;
    assert.equal(result.executed, true); assert.equal(result.legacy_execution_fallback, false);
    assert.deepEqual(requests.map(r => r.type), ['trajectory.start', 'task.conceptgrow_to', 'trajectory.stop']);
    assert.equal(body.listenerCount('task.status'), 0);
    for (const command of ['/nd CONCEPTGROWTO([12,57,5])', '!conceptgrowto(12,57,5)'])
        await router.execute(command);
    assert.ok(requests.filter(r => r.type === 'task.conceptgrow_to').every(r => r.payload.goal.x === 12));
});

test('conceptgrowexecute hands off existing preview without a new target or preview request', async () => {
    const body = new EventEmitter(); const requests = [];
    body.request = async (type, payload) => {
        requests.push({ type, payload });
        if (type === 'task.conceptgrow_execute') body.emit('task.status', { task: 'conceptgrow_navigation',
            request_id: payload.request_id, state: 'succeeded' });
        return { status: 'accepted' };
    };
    const result = await new NativeCommandRouter(body).execute('/andy conceptgrowexecute()', { waitForCompletion: true });
    assert.equal(result.state, 'succeeded');
    const command = requests.find(r => r.type === 'task.conceptgrow_execute');
    assert.deepEqual(Object.keys(command.payload), ['request_id']);
    assert.ok(!requests.some(r => r.type === 'planner.conceptgrow' || r.type === 'planner.goto'));
});

test('direct concept failures, cancellation, malformed inputs and BODY errors do not report success', async () => {
    const body = new EventEmitter(); const requests = [];
    let outcome = 'failed';
    body.request = async (type, payload) => {
        requests.push({ type, payload });
        if (type.startsWith('task.conceptgrow_')) body.emit('task.status', { task: 'conceptgrow_navigation',
            request_id: payload.request_id, state: outcome, reason: 'CONCEPT_MOTOR_NOT_WIRED:DIG_UP' });
        return { status: 'accepted' };
    };
    const router = new NativeCommandRouter(body);
    for (const state of ['failed', 'cancelled']) {
        outcome = state;
        await assert.rejects(router.execute('conceptgrowto(1,2,3)', { waitForCompletion: true }), /CONCEPT_MOTOR_NOT_WIRED/);
    }
    requests.length = 0;
    for (const command of ['conceptgrowto()', 'conceptgrowto(1,2)', 'conceptgrowto(NaN,2,3)',
        'conceptgrowto(1,2,3,1.2)', 'conceptgrowto(1,2,3,2147483648)', 'conceptgrowexecute(1)', 'conceptgrowexecute'])
        await assert.rejects(router.execute(command), /usage:|seed|finite/);
    assert.equal(requests.length, 0);
    body.request = async () => { throw new Error('BODY unavailable'); };
    await assert.rejects(router.execute('conceptgrowexecute()', { waitForCompletion: true, recordMotionTrajectory: false }), /unavailable/);
    assert.equal(body.listenerCount('task.status'), 0);
});

test('timed out concept execution cancels BODY task and removes its listener', async () => {
    const body = new EventEmitter(); const requests = [];
    body.request = async (type, payload) => { requests.push({ type, payload }); return { status: 'accepted' }; };
    const keepAlive = setTimeout(() => {}, 100);
    try {
        await assert.rejects(new NativeCommandRouter(body).execute('conceptgrowto(1,2,3)',
            { waitForCompletion: true, recordMotionTrajectory: false, timeoutMs: 10 }), /timed out/);
        assert.equal(requests.at(-1).type, 'task.cancel');
        assert.equal(body.listenerCount('task.status'), 0);
    } finally { clearTimeout(keepAlive); }
});
