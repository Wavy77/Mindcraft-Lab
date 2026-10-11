import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { NativeInstructionRuntime, normalizeNativeInstruction } from '../../src/native/instruction_runtime.js';

test('native stop aliases normalize to cancellation', () => {
    for (const command of ['/andy stop', '/nd stop', '/andy !stop', '!stop()', '!cancel', '/andy cancel']) {
        assert.equal(normalizeNativeInstruction(command), '!cancel');
    }
});

test('stop bypasses active chain, suppresses continuation and queued work, permits next instruction', async (t) => {
    const rootDir = await mkdtemp(path.join(os.tmpdir(), 'andy-stop-'));
    t.after(() => rm(rootDir, { recursive: true, force: true }));
    await mkdir(path.join(rootDir, 'bots/andy'), { recursive: true });
    await writeFile(path.join(rootDir, 'bots/andy/native_chains.json'), JSON.stringify({ entries: [
        { id: 'test', instruction: 'test', replay_steps: ['!first', '!second'] },
    ] }));
    const calls = [];
    let release;
    let started;
    const ready = new Promise(resolve => { started = resolve; });
    const router = {
        body: new EventEmitter(),
        async execute(command) {
            calls.push(command);
            if (command === '!first') {
                started();
                await new Promise(resolve => { release = resolve; });
                // Even a successful completion racing stop must not advance.
                return { state: 'succeeded' };
            }
            if (command === '!cancel') release?.();
            return { status: 'ok' };
        },
    };
    const runtime = new NativeInstructionRuntime(router, { rootDir });
    const active = runtime.execute('!runChain("test")');
    await ready;
    const queued = runtime.execute('!queued');
    assert.match(await runtime.execute('/andy stop'), /cognition remains running/);
    assert.match(await active, /Stopped by operator/);
    assert.match(await queued, /cancelled/);
    assert.deepEqual(calls, ['!first', '!cancel']);
    await runtime.execute('!fresh');
    assert.equal(calls.at(-1), '!fresh');
});
