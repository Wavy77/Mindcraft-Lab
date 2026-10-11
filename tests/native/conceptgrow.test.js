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
