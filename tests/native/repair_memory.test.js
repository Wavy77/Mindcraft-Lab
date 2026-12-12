import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir, mkdtemp, rm, readdir } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { EventEmitter } from 'node:events';
import { NativeChainRunner } from '../../src/native/chain_runner.js';
import { RepairMemoryStore, makeRepairCircuit, validateRepairCircuit, executeRepairCircuit } from '../../src/native/repair_memory.js';
import { createNativeMemoryReader, decodeNativeMemory } from '../../tools/graphml-visualizer/native_memory.js';

const policy = JSON.parse(await readFile(new URL('../../bots/andy/memories/material-repair-policy.json', import.meta.url), 'utf8'));
const source = { chain_id: 'craft', node_id: 'consume', command: '!consume' };
const acquisition = { id: 'get-material', instruction: 'get material', replay_steps: ['!make'] };
const circuit = (max = 2) => makeRepairCircuit({ source, item: 'stick', acquisition,
    synthesized: true, policy: { ...policy, repeat_detector: { ...policy.repeat_detector, max_count: max } } });

async function workspace(t, max = 2) {
    const root = await mkdtemp(path.join(os.tmpdir(), 'repair-memory-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    await mkdir(path.join(root, 'bots/andy/memories'), { recursive: true });
    await writeFile(path.join(root, 'bots/andy/memories/material-repair-policy.json'), JSON.stringify({ ...policy,
        repeat_detector: { ...policy.repeat_detector, max_count: max } }));
    return root;
}

test('repeat limit is stored on a detector and suppresses the source before extra acquisition', async () => {
    const memory = circuit();
    const counters = new Map();
    const trace = [];
    let calls = 0;
    const options = { counters, required: 1, stateCount: state => state.count,
        acquire: async () => { calls++; return { ok: true }; }, verify: async () => ({ count: 1 }),
        onNode: node => trace.push(node.type) };
    assert.equal((await executeRepairCircuit(memory, options)).repaired, true);
    assert.equal((await executeRepairCircuit(memory, options)).repaired, true);
    const result = await executeRepairCircuit(memory, options);
    assert.equal(result.suppressed, true);
    assert.match(result.reason, /3 > 2/);
    assert.equal(calls, 2);
    assert.deepEqual(trace.slice(-2), ['repeat-detector', 'suppress-source']);
    assert.equal((await executeRepairCircuit(memory, { ...options, counters: new Map() })).repaired, true);
});

test('different material circuits share the original-node budget; verification is required before retry', async () => {
    const counters = new Map();
    const first = circuit(1);
    const second = makeRepairCircuit({ source, item: 'crafting_table', acquisition, synthesized: false,
        policy: { ...policy, repeat_detector: { ...policy.repeat_detector, max_count: 1 } } });
    const options = { counters, required: 1, stateCount: state => state.count,
        acquire: async () => ({ ok: true }), verify: async () => ({ count: 1 }) };
    assert.equal((await executeRepairCircuit(first, options)).repaired, true);
    assert.equal((await executeRepairCircuit(second, options)).suppressed, true);
    const noProgress = await executeRepairCircuit(first, { ...options, counters: new Map(), verify: async () => ({ count: 0 }) });
    assert.equal(noProgress.suppressed, true);
    assert.match(noProgress.reason, /observed=0/);
    const aborted = new AbortController(); aborted.abort();
    await assert.rejects(executeRepairCircuit(first, { ...options, signal: aborted.signal }));
});

test('invalid graph edits cannot bypass detection/verification or introduce internal infinite loops', () => {
    const direct = circuit(); direct.entry_node = 'acquire';
    assert.throws(() => validateRepairCircuit(direct), /repeat detector/);
    const bypass = circuit(); bypass.nodes[1].success_edge_target = 'return';
    assert.throws(() => validateRepairCircuit(bypass), /verification/);
    const loop = circuit(); loop.nodes[2].success_edge_target = 'acquire';
    assert.throws(() => validateRepairCircuit(loop), /Internal repair cycle/);
    const badCount = circuit(); badCount.nodes[0].max_count = 0;
    assert.throws(() => validateRepairCircuit(badCount), /repeat detector/);
});

test('synthesized memory is atomic, deduplicated, retained and reusable by a new runner', async t => {
    const root = await workspace(t);
    const store = new RepairMemoryStore(root);
    const candidate = circuit();
    await Promise.all([store.remember(candidate), store.remember(candidate)]);
    assert.equal((await readdir(store.circuitDirectory)).length, 1);
    const runner = new NativeChainRunner(null, { rootDir: root });
    const entries = await runner.loadEntries();
    assert.equal(entries.find(entry => entry.id === acquisition.id).replay_steps[0], '!make');
    assert.equal(runner.repairMemory.circuits[0].nodes[0].max_count, 2);
    assert.deepEqual((await new RepairMemoryStore(root).load()).circuits[0], candidate);
});

async function realFailureFixture(t, { alwaysFail = false, noProgress = false, max = 2 } = {}) {
    const root = await workspace(t, max);
    const entry = { id: 'craft', instruction: 'craft', preflight: { target: { key: 'tool', count: 1, producer: 'consume' } },
        instruction_chain_nodes: [
            { id: 'make', command: '!make', output: { key: 'stick', per_execution: 1 } },
            { id: 'consume', label: 'craft tool', command: '!consume',
                inputs: [{ key: 'stick', count: 1, producer: 'make' }], output: { key: 'tool', per_execution: 1 } },
        ] };
    await writeFile(path.join(root, 'bots/andy/native_chains.json'), JSON.stringify({ entries: [entry] }));
    let attempts = 0;
    let counts = { stick: 1 };
    const calls = [];
    const router = { body: new EventEmitter(), execute: async command => {
        if (command === '!state') return { inventory_counts: { ...counts } };
        calls.push(command);
        if (command === '!make') { if (!noProgress) counts.stick++; return {}; }
        if (command === '!consume') {
            counts.stick = 0;
            if (alwaysFail || attempts++ === 0) {
                const error = new Error('RECIPE_NOT_CRAFTABLE');
                error.status = { reason: 'RECIPE_NOT_CRAFTABLE', missing_materials: [{ item: 'stick', required: 1, available: 0 }] };
                throw error;
            }
            counts.tool = 1;
            return {};
        }
        throw new Error(`Unexpected command ${command}`);
    } };
    return { root, router, calls, reset: () => { counts = { stick: 1 }; attempts = 0; } };
}

test('real failure synthesizes a persistent subcycle, returns to failed action and reuses it after restart', async t => {
    const fixture = await realFailureFixture(t);
    const run = () => new NativeChainRunner(fixture.router, { rootDir: fixture.root }).run('!runChain("craft")');
    assert.match(await run(), /state=success/);
    assert.deepEqual(fixture.calls, ['!consume', '!make', '!consume']);
    const store = new RepairMemoryStore(fixture.root);
    const before = (await store.load()).circuits;
    assert.equal(before.length, 1);
    assert.equal(before[0].source.node_id, 'consume');
    fixture.reset(); fixture.calls.length = 0;
    assert.match(await run(), /state=success/);
    assert.deepEqual((await store.load()).circuits, before);
    assert.deepEqual(fixture.calls, ['!consume', '!make', '!consume']);
    const entries = await new NativeChainRunner(null, { rootDir: fixture.root }).loadEntries();
    const graph = decodeNativeMemory(entries, new Map(), await store.load());
    const detector = graph.nodes.find(node => node.type === 'repeat-detector');
    assert.equal(detector.max_count, 2);
    assert.ok(graph.edges.some(edge => edge.source === 'native:craft:consume' && edge.target === detector.id));
    assert.ok(graph.edges.some(edge => edge.type === 'suppression' && edge.target === 'native:craft:consume'));
    assert.ok(graph.edges.every(edge => !Object.hasOwn(edge, 'max_count')));
    const changed = structuredClone(entries);
    changed.find(entry => entry.id === 'craft').instruction_chain_nodes.find(node => node.id === 'consume').command = '!different';
    const stale = decodeNativeMemory(changed, new Map(), await store.load());
    const inactive = stale.nodes.find(node => node.type === 'repeat-detector');
    assert.equal(inactive.repair_active, false);
    assert.equal(inactive.chain_ids, before[0].id);
    assert.ok(!stale.edges.some(edge => edge.source === 'native:craft:consume' && edge.target === inactive.id));
});

test('persistent failures halt at the stored limit and log suppression; no-progress acquisition cannot retry caller', async t => {
    const fixture = await realFailureFixture(t, { alwaysFail: true, max: 2 });
    const output = await new NativeChainRunner(fixture.router, { rootDir: fixture.root }).run('!runChain("craft")');
    assert.match(output, /state=failure/);
    assert.match(output, /repeat limit exceeded: 3 > 2/);
    assert.equal(fixture.calls.filter(command => command === '!make').length, 2);
    const log = await readFile(output.match(/^\[RUN_CHAIN\] log=(.+)$/m)[1], 'utf8');
    assert.match(log, /\[SUPPRESSION\].*SUPPRESS/);
    const stalled = await realFailureFixture(t, { noProgress: true });
    assert.match(await new NativeChainRunner(stalled.router, { rootDir: stalled.root }).run('!runChain("craft")'), /observed=0/);
    assert.equal(stalled.calls.filter(command => command === '!consume').length, 1);
});

test('invalid edits to saved detector reject catalog updates and keep the previous valid repair', async t => {
    const root = await workspace(t);
    await writeFile(path.join(root, 'bots/andy/native_chains.json'), JSON.stringify({ entries: [] }));
    const store = new RepairMemoryStore(root);
    const saved = await store.remember(circuit());
    const runner = new NativeChainRunner(null, { rootDir: root, onMemoryError: () => {} });
    await runner.loadEntries();
    saved.nodes[0].max_count = -1;
    await writeFile(path.join(store.circuitDirectory, `${saved.id}.json`), JSON.stringify(saved));
    const retained = await runner.loadEntries();
    assert.equal(retained[0].id, acquisition.id);
    assert.match(runner.lastMemoryError.message, /repeat detector/);
    assert.equal(runner.repairMemory.circuits[0].nodes[0].max_count, 2);
});

test('infrastructure failures do not synthesize a repair or repeat the action', async t => {
    const fixture = await realFailureFixture(t);
    fixture.router.execute = async command => {
        if (command === '!state') return { inventory_counts: { stick: 1 } };
        fixture.calls.push(command);
        const error = new Error('native connection unavailable');
        error.code = 'NATIVE_COMMAND_TIMEOUT';
        throw error;
    };
    assert.match(await new NativeChainRunner(fixture.router, { rootDir: fixture.root }).run('!runChain("craft")'), /state=failure/);
    assert.deepEqual(fixture.calls, ['!consume']);
    assert.equal((await new RepairMemoryStore(fixture.root).load()).circuits.length, 0);
});

test('same-material recursive acquisition is stopped instead of synthesizing an unbounded repair stack', async t => {
    const fixture = await realFailureFixture(t);
    const original = fixture.router.execute;
    fixture.router.execute = async command => {
        if (command !== '!make') return original(command);
        fixture.calls.push(command);
        const error = new Error('RECIPE_NOT_CRAFTABLE');
        error.status = { reason: 'RECIPE_NOT_CRAFTABLE', missing_materials: [{ item: 'stick', required: 1, available: 0 }] };
        throw error;
    };
    assert.match(await new NativeChainRunner(fixture.router, { rootDir: fixture.root }).run('!runChain("craft")'), /state=failure/);
    assert.deepEqual(fixture.calls, ['!consume', '!make']);
    assert.equal((await new RepairMemoryStore(fixture.root).load()).circuits.length, 1);
});

test('graph reader notices repair files without any changes to main chain JSON', async t => {
    const fixture = await realFailureFixture(t);
    await mkdir(path.join(fixture.root, 'src/native'), { recursive: true });
    await mkdir(path.join(fixture.root, 'bots/andy/functional logs'), { recursive: true });
    for (const name of ['chain_runner.js', 'chain_sequence.js', 'repair_memory.js', 'procedural_chains.js', 'chain_preflight.js',
        'chain_needs.js', 'starter_needs.js', 'portal_symbolic_plan.js', 'autoporting.js']) {
        await writeFile(path.join(fixture.root, 'src/native', name), '// fixture');
    }
    await writeFile(path.join(fixture.root, 'bots/andy/functional logs/portal_rot0.txt'), '');
    const reader = createNativeMemoryReader(fixture.root);
    const before = await reader();
    assert.match(await new NativeChainRunner(fixture.router, { rootDir: fixture.root }).run('!runChain("craft")'), /state=success/);
    const after = await reader();
    assert.notEqual(before.revision, after.revision);
    assert.equal(after.repair_circuit_count, 1);
    assert.ok(after.nodes.some(node => node.type === 'repeat-detector'));
    assert.equal(await reader(), after);
});
