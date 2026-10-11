import { EventEmitter } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import test from 'node:test';
import { NativeCommandRouter } from '../../src/native/command_router.js';
import { NativeInstructionRuntime } from '../../src/native/instruction_runtime.js';

function bodyFixture() {
    const body = new EventEmitter();
    body.requests = [];
    body.request = async (type, payload) => {
        body.requests.push({ type, payload });
        assert.equal(type, 'planner.macroplan');
        // Ignore other outstanding previews, and catch synchronous broadcasts before ACK.
        body.emit(type, { request_id: 'other-preview' });
        body.emit(type, { schema: 'andy_macro_plan_v1', state: 'preview', request_id: payload.request_id,
            executed: false, nodes: [{ x: 2, y: 57, z: 0 }], chat_lines: ['[Macroplan] 1: (2,57,0) via digdown(63,57)'] });
        return { status: 'accepted' };
    };
    return body;
}

test('macroplan previews coordinates without movement, polling or trajectory requests', async () => {
    const body = bodyFixture();
    const router = new NativeCommandRouter(body);
    for (const command of ['/andy macroplan(2,57,0)', '!macroplan([2,57,0])', 'MACROPLAN (2, 57, 0)']) {
        const plan = await router.execute(command, { waitForCompletion: true });
        assert.equal(plan.executed, false);
        assert.deepEqual(body.requests.at(-1).payload.goal, { x: 2, y: 57, z: 0 });
    }
    assert.equal(body.requests.length, 3);
    assert.equal(body.listenerCount('planner.macroplan'), 0);
});

test('macroplan rejects malformed coordinates and cleans up rejected IPC requests', async () => {
    const body = bodyFixture();
    const router = new NativeCommandRouter(body);
    for (const command of ['macroplan()', 'macroplan(1,2)', 'macroplan(NaN,3,4)', 'macroplan(2147483648,0,0)']) {
        await assert.rejects(router.execute(command), /usage: macroplan|finite numbers/);
    }
    assert.equal(body.requests.length, 0);
    body.request = async () => { throw new Error('body disconnected'); };
    await assert.rejects(router.execute('macroplan(2,57,0)'), /disconnected/);
    assert.equal(body.listenerCount('planner.macroplan'), 0);
});

test('macro nodes reach the existing operator chat feedback channel', async () => {
    const root = await mkdtemp(join(tmpdir(), 'andy-macroplan-'));
    try {
        const lines = [];
        const body = bodyFixture();
        const runtime = new NativeInstructionRuntime(new NativeCommandRouter(body), {
            rootDir: root, onConcise: line => lines.push(line),
        });
        await runtime.execute('/andy macroplan(2,57,0)', { origin: 'OPERATOR' });
        assert.ok(lines.includes('[Macroplan] 1: (2,57,0) via digdown(63,57)'));
        assert.equal(body.requests.length, 1);
    } finally { await rm(root, { recursive: true, force: true }); }
});
