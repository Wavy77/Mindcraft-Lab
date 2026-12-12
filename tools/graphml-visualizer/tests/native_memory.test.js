import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { decodeNativeMemory, createNativeMemoryReader } from '../native_memory.js';
import { NativeChainRunner } from '../../../src/native/chain_runner.js';

const root = fileURLToPath(new URL('../../../', import.meta.url));

test('catalog contains exactly the runtime chain sources, without legacy memories or source writes', async () => {
  const file = path.join(root, 'bots/andy/native_chains.json');
  const original = await readFile(file, 'utf8');
  const entries = await new NativeChainRunner(null, { rootDir: root }).loadEntries();
  const reader = createNativeMemoryReader(root);
  const snapshot = await reader();
  assert.equal(snapshot.chain_count, entries.length);
  const roots = snapshot.nodes.filter(node => node.id.endsWith(':instruction'));
  assert.deepEqual(roots.map(node => node.chain_ids), entries.map(entry => entry.id));
  assert.ok(!snapshot.nodes.some(node => node.id.includes('task-find-lava-v1')));
  assert.equal(await reader(), snapshot);
  assert.equal(await readFile(file, 'utf8'), original);
  assert.ok(snapshot.nodes.some(node => node.category === 'native-symbolic-program'));
  const ids = new Set(snapshot.nodes.map(node => node.id));
  assert.ok(snapshot.edges.every(edge => ids.has(edge.source) && ids.has(edge.target)));
});

test('decoder rejects contradictory targets and consumes the runner-validated sequence', () => {
  const entries = [{ id: 'example', instruction: 'Example', instruction_chain_nodes: [
    { id: 'a', command: '!state', success_edge_target: 'unimplemented-branch' },
    { id: 'b', command: '!state' },
    { id: 'hidden', executable: false, command: '!state' },
  ] }];
  assert.throws(() => decodeNativeMemory(entries), /success_edge_target must be "b"/);
  entries[0].instruction_chain_nodes[0].success_edge_target = 'b';
  const result = decodeNativeMemory(entries);
  assert.ok(result.edges.some(edge => edge.source === 'native:example:a' && edge.target === 'native:example:b'));
  assert.ok(!result.nodes.some(node => node.id.endsWith(':hidden')));
  assert.equal(result.nodes.find(node => node.id.endsWith(':a')).declared_success_target, 'b');
  assert.equal(result.nodes.find(node => node.id.endsWith(':b')).declared_success_target, null);
});

test('need-based entries display producer dependencies instead of sequence edges', () => {
  const memory = decodeNativeMemory([{ id: 'need', need_execution: { goals: [{ key: 'board' }] },
    instruction_chain_nodes: [
      { id: 'craft', command: '!fixture()', need: { requirements: [{ key: '#logs' }], effects: [{ key: 'board' }] } },
      { id: 'gather', command: '!fixture()', need: { effects: [{ key: 'oak_log' }] } },
    ] }]);
  assert.ok(memory.edges.some(edge => edge.type === 'dependency' && edge.source === 'native:need:gather'
    && edge.target === 'native:need:craft'));
  assert.ok(!memory.edges.some(edge => edge.type === 'success'));
});

test('composition references exact child IDs and rejects missing children', () => {
  const parent = { id: 'parent', compose_entries: [{ entry_id: 'child' }] };
  assert.throws(() => decodeNativeMemory([parent]), /missing composed chain child/);
  const result = decodeNativeMemory([parent, { id: 'child', replay_steps: ['!state'] }]);
  assert.ok(result.edges.some(edge => edge.type === 'instruction-reference' && edge.target === 'native:child:instruction'));
});

test('memory edits change catalog revision; malformed JSON never becomes an empty success', async () => {
  const temp = await mkdtemp(path.join(os.tmpdir(), 'native-memory-reader-'));
  try {
    await mkdir(path.join(temp, 'src/native'), { recursive: true });
    await mkdir(path.join(temp, 'bots/andy/functional logs'), { recursive: true });
    for (const file of ['chain_runner.js', 'chain_sequence.js', 'repair_memory.js', 'chain_preflight.js',
      'chain_needs.js', 'starter_needs.js', 'procedural_chains.js', 'portal_symbolic_plan.js', 'autoporting.js']) {
      await writeFile(path.join(temp, 'src/native', file), '// fixture');
    }
    await writeFile(path.join(temp, 'bots/andy/functional logs/portal_rot0.txt'), '');
    const file = path.join(temp, 'bots/andy/native_chains.json');
    const entry = { id: 'test', instruction: 'first', replay_steps: ['!state'] };
    await writeFile(file, JSON.stringify({ entries: [entry] }));
    const reader = createNativeMemoryReader(temp);
    const first = await reader();
    await writeFile(file, JSON.stringify({ entries: [{ ...entry, instruction: 'second' }] }));
    const second = await reader();
    assert.notEqual(first.revision, second.revision);
    assert.equal(second.nodes[0].label, 'second');
    await writeFile(file, '{broken');
    await assert.rejects(reader());
  } finally { await rm(temp, { recursive: true, force: true }); }
});

test('browser parser reads native JSON directly without XML or label-based identity', async () => {
  const context = { window: {} };
  vm.runInNewContext(await readFile(new URL('../public/native-memory-parser.js', import.meta.url), 'utf8'), context);
  const snapshot = { schema: 'native_memory_view_v1', revision: 'abc', chain_count: 1,
    nodes: [{ id: 'a', label: 'same', depth: 0 }, { id: 'b', label: 'same', depth: 1 }],
    edges: [{ id: 'e', source: 'a', target: 'b', type: 'success' }] };
  const graph = context.window.NativeMemoryParser.parse(snapshot,
    (id, values) => ({ id, ...values, depthValue: values.depth }), edge => edge);
  assert.equal(graph.nodes[0].data.id, 'a');
  assert.equal(graph.nodes[1].data.id, 'b');
  assert.equal(graph.source, 'native-memory');
  assert.equal(graph.revision, 'abc');
});
