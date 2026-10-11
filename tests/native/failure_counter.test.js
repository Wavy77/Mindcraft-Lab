import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { FAILURE_CSV_HEADER, FailureCounter, failureTime } from '../../src/native/failure_counter.js';
import { NativeInstructionRuntime } from '../../src/native/instruction_runtime.js';

function workspace(t) {
    const rootDir = mkdtempSync(path.join(os.tmpdir(), 'andy-failure-counter-'));
    t.after(() => rmSync(rootDir, { recursive: true, force: true }));
    return rootDir;
}

test('CSV resumes indices after restart and escapes brief automatic reasons', (t) => {
    const rootDir = workspace(t);
    const now = () => new Date('2026-10-03T18:24:59Z');
    const counter = new FailureCounter({ rootDir, now });
    counter.record('Timeout, "collect stone"\nBODY disconnected');
    const restarted = new FailureCounter({ rootDir, now });
    assert.equal(restarted.record(new Error('=untrusted message')).failure_index, 2);
    assert.equal(readFileSync(counter.csvPath, 'utf8'), FAILURE_CSV_HEADER
        + '1,"2026-10-03 11:24","Timeout, ""collect stone"" BODY disconnected"\n'
        + '2,"2026-10-03 11:24","\'=untrusted message"\n');
    const long = restarted.record('x'.repeat(400) + ' TARGET_NOT_FOUND');
    assert.equal(long.reason.length, 240);
    assert.ok(long.reason.endsWith('TARGET_NOT_FOUND'));
    assert.equal(failureTime(new Date('2026-12-03T08:00:59Z')), '2026-12-03 00:00');
});

test('invalid or incomplete CSV is preserved instead of resetting the counter', (t) => {
    const counter = new FailureCounter({ rootDir: workspace(t) });
    counter.ensureFile();
    const incomplete = FAILURE_CSV_HEADER + '1,"2026-10-03 11:24","partial';
    writeFileSync(counter.csvPath, incomplete);
    assert.throws(() => counter.record('another failure'), /incomplete row/);
    assert.equal(readFileSync(counter.csvPath, 'utf8'), incomplete);
});

test('commands, chain failures and pre-logger exceptions each count once; success does not', async (t) => {
    const rootDir = workspace(t);
    const router = {
        body: new EventEmitter(),
        async execute(command) {
            if (command === '!fail') throw new Error('REPLAY_ABORT: target remains stone');
            return { state: 'succeeded' };
        },
    };
    const runtime = new NativeInstructionRuntime(router, { rootDir });
    await runtime.execute('!success');
    await runtime.execute('!fail');
    await runtime.execute('!runChain("missing chain")');
    // Parsing fails before a chain logger can be constructed.
    await assert.rejects(runtime.execute('!runChain('), /usage/);
    const csv = readFileSync(runtime.failureCounter.csvPath, 'utf8');
    assert.equal(csv.trimEnd().split('\n').length, 4);
    assert.match(csv, /1,.*REPLAY_ABORT: target remains stone/);
    assert.match(csv, /2,.*No native chain matched/);
    assert.match(csv, /3,.*usage:/);
});

test('one failing multi-node chain produces one row', async (t) => {
    const rootDir = workspace(t);
    const router = {
        body: new EventEmitter(),
        async execute(command) {
            if (command === '!second') throw new Error('native command timed out waiting for task.status');
            return { state: 'succeeded' };
        },
    };
    const runtime = new NativeInstructionRuntime(router, { rootDir });
    writeFileSync(path.join(rootDir, 'bots/andy/native_chains.json'), JSON.stringify({ entries: [
        { id: 'test-chain', instruction: 'test chain', replay_steps: ['!first', '!second', '!third'] },
    ] }));
    assert.match(await runtime.execute('!runChain("test-chain")'), /state=failure/);
    const csv = readFileSync(runtime.failureCounter.csvPath, 'utf8');
    assert.equal(csv.trimEnd().split('\n').length, 2);
    assert.match(csv, /timed out waiting for task.status/);
});

test('operator stop suppresses active and queued failures', async (t) => {
    const rootDir = workspace(t);
    let started;
    let rejectActive;
    const ready = new Promise(resolve => { started = resolve; });
    const router = {
        body: new EventEmitter(),
        async execute(command) {
            if (command === '!active') {
                started();
                return new Promise((resolve, reject) => { rejectActive = reject; });
            }
            if (command === '!cancel') rejectActive(new Error('Stopped by operator'));
            return { state: 'succeeded' };
        },
    };
    const runtime = new NativeInstructionRuntime(router, { rootDir });
    const active = runtime.execute('!active');
    await ready;
    const queued = runtime.execute('!queued');
    await runtime.execute('stop');
    await active;
    await queued;
    assert.equal(readFileSync(runtime.failureCounter.csvPath, 'utf8'), FAILURE_CSV_HEADER);
});

test('a CSV write problem reports a warning without changing the run result', async (t) => {
    const warnings = [];
    const runtime = new NativeInstructionRuntime({
        body: new EventEmitter(),
        async execute() { throw new Error('BODY disconnected'); },
    }, {
        rootDir: workspace(t),
        failureCounter: {
            ensureFile() {},
            record() { throw new Error('disk full'); },
        },
        onFailureCounterError: error => warnings.push(error.message),
    });
    assert.match(await runtime.execute('!fail'), /reason=BODY disconnected/);
    assert.deepEqual(warnings, ['disk full']);
});
