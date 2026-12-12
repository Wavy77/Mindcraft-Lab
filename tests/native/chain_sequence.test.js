import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { sequenceNodes, sequenceEntries } from '../../src/native/chain_sequence.js';
import { NativeChainRunner, nativeChainInternals } from '../../src/native/chain_runner.js';

test('array order generates missing targets, with null marking final completion', () => {
    const input = [{ id: 'a' }, { key: 'b' }, {}];
    const nodes = sequenceNodes(input);
    assert.deepEqual(nodes.map(n => [n.id, n.success_edge_target]), [
        ['a', 'b'], ['b', 'command_3'], ['command_3', null],
    ]);
    assert.equal(Object.hasOwn(input[0], 'success_edge_target'), false);
});

test('target-only edits and reorders with stale targets are rejected; explicit regeneration updates both', () => {
    const original = sequenceNodes([{ id: 'a' }, { id: 'b' }, { id: 'c' }]);
    assert.throws(() => sequenceNodes([{ ...original[0], success_edge_target: 'c' }, ...original.slice(1)], { chain: 'example' }),
        { code: 'INVALID_CHAIN_SEQUENCE', message: /Chain "example", node "a".*must be "b".*got "c"/ });
    const reordered = [original[0], original[2], original[1]];
    assert.throws(() => sequenceNodes(reordered), /INVALID|must be/);
    assert.deepEqual(sequenceNodes(reordered, { regenerate: true }).map(n => [n.id, n.success_edge_target]),
        [['a', 'c'], ['c', 'b'], ['b', null]]);
    assert.throws(() => sequenceNodes([{ id: 'a', success_edge_target: 'a' }]), /must be null/);
    assert.throws(() => sequenceNodes([{ id: 'a' }, { id: 'a' }]), /duplicate/);
});

test('preflight links only selected nodes without rewriting stored memory connections', async () => {
    const document = JSON.parse(await readFile(new URL('../../bots/andy/native_chains.json', import.meta.url)));
    const entry = sequenceEntries(document.entries).find(e => e.target_item === 'water_bucket');
    const original = JSON.stringify(entry);
    const all = nativeChainInternals.commandsForEntry(entry);
    const selected = nativeChainInternals.plannedExecutionNodes(entry, all, { inventory_counts: { iron_ingot: 3 } }).nodes;
    assert.deepEqual(selected.map(n => [n.id, n.success_edge_target]), [
        ['craft_bucket', 'fill_water_bucket'], ['fill_water_bucket', null],
    ]);
    assert.equal(JSON.stringify(entry), original);
});

test('invalid edits keep the last valid catalog and execution order, then recover after a valid reorder', async t => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'chain-sequence-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    await mkdir(path.join(root, 'bots/andy'), { recursive: true });
    const file = path.join(root, 'bots/andy/native_chains.json');
    const nodes = sequenceNodes([{ id: 'a', command: '!first' }, { id: 'b', command: '!second' }]);
    const save = ns => writeFile(file, JSON.stringify({ entries: [{ id: 'example', instruction: 'example', instruction_chain_nodes: ns }] }));
    await save(nodes);
    const warnings = [];
    const calls = [];
    const runner = new NativeChainRunner({ body: new EventEmitter(), execute: async command => { calls.push(command); return {}; } },
        { rootDir: root, onMemoryError: error => warnings.push(error.message) });
    await runner.loadEntries();
    await save([{ ...nodes[0], success_edge_target: null }, nodes[1]]);
    const retained = await runner.loadEntries();
    assert.equal(retained[0].instruction_chain_nodes[0].success_edge_target, 'b');
    assert.equal(runner.lastMemoryError.code, 'INVALID_CHAIN_SEQUENCE');
    assert.match(await runner.run('!runChain("example")'), /state=success/);
    assert.deepEqual(calls, ['!first', '!second']);
    assert.equal(warnings.length, 1, 'same invalid update reports once');
    const fresh = new NativeChainRunner(null, { rootDir: root });
    await assert.rejects(fresh.loadEntries(), { code: 'INVALID_CHAIN_SEQUENCE' });
    await save(sequenceNodes([nodes[1], nodes[0]], { regenerate: true }));
    calls.length = 0;
    assert.match(await runner.run('!runChain("example")'), /state=success/);
    assert.deepEqual(calls, ['!second', '!first']);
    assert.equal(runner.lastMemoryError, null);
});

test('stored procedure definitions are validated before expansion can overwrite their connections', async t => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'chain-sequence-generated-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    const file = path.join(root, 'chains.json');
    await writeFile(file, JSON.stringify({ entries: [{ id: 'starter', procedure: 'starter_kit',
        instruction_chain_nodes: [{ id: 'a', command: '!state', success_edge_target: 'missing' }] }] }));
    const runner = new NativeChainRunner(null, { rootDir: root, chainFiles: [file] });
    await assert.rejects(runner.loadEntries(), { code: 'INVALID_CHAIN_SEQUENCE' });
});
