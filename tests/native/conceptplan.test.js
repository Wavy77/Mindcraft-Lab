import { EventEmitter } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import test from 'node:test';
import { NativeCommandRouter } from '../../src/native/command_router.js';
import { NativeInstructionRuntime } from '../../src/native/instruction_runtime.js';

function bodyFixture() {
    const body = new EventEmitter(); body.requests = [];
    body.request = async (type, payload) => {
        body.requests.push({ type, payload }); assert.equal(type, 'planner.conceptplan');
        body.emit(type, { request_id: 'unrelated-preview' });
        body.emit(type, { schema: 'andy_concept_plan_v1', state: 'preview', request_id: payload.request_id,
            executed: false, voxel_search_used: false, nodes: [{ x: 12, y: 57, z: 5 }],
            chat_lines: ['[Conceptplan] 1: (12,57,5) SURFACE=0.10 CAVE=0.90 via digdown(63,57)'] });
        return { status: 'accepted' };
    }; return body;
}

test('conceptplan uses its independent correlated preview endpoint without movement or trajectories', async () => {
    const body = bodyFixture(), router = new NativeCommandRouter(body);
    for (const command of ['/andy conceptplan(12,57,5)', '/nd CONCEPTPLAN([12,57,5])', '!conceptplan(12, 57, 5)']) {
        const plan = await router.execute(command, { waitForCompletion: true });
        assert.equal(plan.executed, false); assert.equal(plan.voxel_search_used, false);
        assert.deepEqual(body.requests.at(-1).payload.goal, { x: 12, y: 57, z: 5 });
    }
    assert.equal(body.requests.length, 3); assert.equal(body.listenerCount('planner.conceptplan'), 0);
});

test('conceptplan rejects malformed coordinates and cleans up rejected requests', async () => {
    const body = bodyFixture(), router = new NativeCommandRouter(body);
    for (const input of ['conceptplan()', 'conceptplan(1,2)', 'conceptplan(NaN,3,4)', 'conceptplan(2147483648,0,0)'])
        await assert.rejects(router.execute(input), /usage: conceptplan|finite numbers/);
    assert.equal(body.requests.length, 0);
    body.request = async () => { throw new Error('body disconnected'); };
    await assert.rejects(router.execute('conceptplan(12,57,5)'), /disconnected/);
    assert.equal(body.listenerCount('planner.conceptplan'), 0);
});

test('concept coordinates and activations are sent to the existing concise chat feedback', async () => {
    const root = await mkdtemp(join(tmpdir(), 'andy-conceptplan-'));
    try {
        const lines = [], body = bodyFixture();
        const runtime = new NativeInstructionRuntime(new NativeCommandRouter(body), { rootDir: root,
            onConcise: line => lines.push(line) });
        await runtime.execute('/andy conceptplan(12,57,5)', { origin: 'OPERATOR' });
        assert.ok(lines.some(line => line.includes('SURFACE=0.10 CAVE=0.90')));
        assert.equal(body.requests.length, 1);
    } finally { await rm(root, { recursive: true, force: true }); }
});
