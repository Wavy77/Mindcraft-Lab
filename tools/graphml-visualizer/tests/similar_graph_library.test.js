import assert from 'node:assert/strict';
import { appendFile, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import test from 'node:test';
import { createSimilarGraphLibrary } from '../similar-graph-library.js';

const relation = key => ({ key, matchType: 'relation', nodes: [null, null],
  edges: [{ from: 0, to: 1, direction: 'up', distance: 'touching' }], support: 2, exactSupport: 2 });
const frame = (sampleId, patterns) => ({ sampleId, observedAtMs: sampleId * 1000, dimension: 'minecraft:overworld', patterns });

async function fixture(t) {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'andy-similar-graphs-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  return directory;
}

test('seeds a persistent unique library from prior sessions and keeps the first occurrence', async t => {
  const directory = await fixture(t);
  await writeFile(path.join(directory, 'graph_live_old.jsonl'), [
    { type: 'session.started' },
    { type: 'graph.analyzed', result: frame(2, [relation('a')]) },
    { type: 'graph.analyzed', result: frame(1, [relation('a')]) }
  ].map(row => JSON.stringify({ schema: 'andy_graph_analysis_v1', ...row })).join('\n') + '\n{partial');
  const library = createSimilarGraphLibrary(directory);
  assert.equal((await library.page('relation', 0)).entries[0].sampleId, 1);
  await Promise.all([library.remember(frame(3, [relation('a'), relation('b')])),
    library.remember(frame(4, [relation('b')]))]);
  const replay = createSimilarGraphLibrary(directory);
  const page = await replay.page('relation', 0);
  assert.deepEqual(page.entries.map(entry => [entry.key, entry.sampleId]), [['b', 3], ['a', 1]]);
  assert.equal(page.revision, 2);
  const journal = await readFile(path.join(directory, 'similar-relations.jsonl'), 'utf8');
  assert.equal(journal.trim().split('\n').filter(Boolean).length, 2);
});

test('pages saved patterns by type and can append after an interrupted line', async t => {
  const directory = await fixture(t);
  const library = createSimilarGraphLibrary(directory);
  await library.remember(frame(1, Array.from({ length: 13 }, (_, i) => relation(String(i)))));
  await appendFile(path.join(directory, 'similar-relations.jsonl'), '{"partial');
  const restored = createSimilarGraphLibrary(directory);
  const attributed = { ...relation('new'), matchType: 'attributed' };
  await restored.remember(frame(2, [relation('new'), attributed]));
  const reopened = createSimilarGraphLibrary(directory);
  const [first, second, material] = await Promise.all([
    reopened.page('relation', 0), reopened.page('relation', 12), reopened.page('attributed', 0)
  ]);
  assert.equal(first.total, 14);
  assert.equal(first.entries[0].key, 'new');
  assert.equal(first.entries.length, 12);
  assert.equal(second.entries.length, 2);
  assert.equal(material.total, 1);
  assert.equal(first.revision, 15);
});

test('backfills whole observed material tuples for existing topology cards', async t => {
  const directory = await fixture(t);
  const pattern = { ...relation('a'), occurrences: [{ nodeIds: ['1', '2'] }, { nodeIds: ['3', '4'] }] };
  const blobs = [
    { id: '1', blockId: 'minecraft:oak_log' }, { id: '2', blockId: 'minecraft:oak_leaves' },
    { id: '3', blockId: 'minecraft:grass_block' }, { id: '4', blockId: 'minecraft:oak_leaves' }
  ];
  const source = { ...frame(3, [pattern]), blobs };
  const { occurrences, ...template } = pattern;
  await writeFile(path.join(directory, 'similar-relations.jsonl'), JSON.stringify({
    ...template, schema: 'andy_similar_graph_v1', sampleId: 3, observedAtMs: 3000, dimension: source.dimension,
    nodeMaterials: [['minecraft:grass_block', 'minecraft:oak_log'], ['minecraft:oak_leaves']]
  }) + '\n');
  await writeFile(path.join(directory, 'graph_live_old.jsonl'), JSON.stringify({
    type: 'graph.analyzed', schema: 'andy_graph_analysis_v1', result: source
  }) + '\n');
  const longTermDirectory = path.join(directory, 'long-term-memory');
  const library = createSimilarGraphLibrary(longTermDirectory, { sessionDirectory: directory });
  const page = await library.page('relation', 0);
  assert.equal(page.total, 1);
  assert.deepEqual(page.entries[0].nodes, [null, null]);
  assert.deepEqual(page.entries[0].examples, [
    { blockIds: ['minecraft:oak_log', 'minecraft:oak_leaves'] },
    { blockIds: ['minecraft:grass_block', 'minecraft:oak_leaves'] }
  ]);
  const reopened = createSimilarGraphLibrary(longTermDirectory, { sessionDirectory: directory });
  assert.deepEqual((await reopened.page('relation', 0)).entries[0], page.entries[0]);
});

test('ranks distinct placements across sessions and restart with independent relation and material counts', async t => {
  const root = await fixture(t);
  const longTerm = path.join(root, 'long-term-memory');
  const observed = (number, type, key, placements, dimension) => {
    const blobs = placements.flatMap((pair, i) => pair.map((x, j) => ({ id: `${number}:${i}:${j}`, anchor: { x, y: 64, z: 0 } })));
    return { ...frame(number, [{ ...relation(key), matchType: type,
      occurrences: placements.map((_, i) => ({ nodeIds: blobs.slice(i * 2, i * 2 + 2).map(blob => blob.id) })) }]),
      ...(dimension && { dimension }), blobs };
  };
  const history = path.join(root, 'graph_live_history.jsonl');
  const a = observed(1, 'relation', 'a', [[0, 1], [5, 6]]);
  const repeat = observed(2, 'relation', 'a', [[1, 0], [5, 6]]);
  const journal = [a, repeat].map(result => JSON.stringify({ schema: 'andy_graph_analysis_v1', type: 'graph.analyzed', result })).join('\n');
  await writeFile(history, journal);
  const library = createSimilarGraphLibrary(longTerm, { sessionDirectory: root });
  assert.equal((await library.page('relation', 0, 'frequency')).entries[0].appearanceCount, 2);
  await Promise.all([
    library.remember(observed(3, 'relation', 'b', [[0, 1], [5, 6], [9, 10], [20, 21]])),
    library.remember(observed(4, 'relation', 'a', [[1, 0]], 'minecraft:the_nether')),
    library.remember(observed(5, 'attributed', 'a', [[0, 1], [0, 1]])),
    library.remember(frame(6, [relation('no-position-evidence')]))
  ]);
  assert.equal(library.rankingRevision, 8);
  await rm(history);
  const reopened = createSimilarGraphLibrary(longTerm, { sessionDirectory: root });
  await reopened.remember(repeat);
  const ranking = await reopened.page('relation', 0, 'frequency');
  assert.equal(ranking.revision, 8);
  assert.equal(ranking.maxCount, 4);
  assert.deepEqual(ranking.entries.map(entry => [entry.key, entry.appearanceCount]), [['b', 4], ['a', 3]]);
  assert.equal((await reopened.page('attributed', 0, 'frequency')).entries[0].appearanceCount, 1);
  assert.equal((await reopened.page('relation', 0)).total, 3);
});

test('examples prefer an exact match for each material tuple and retain a near-only relation', async t => {
  const directory = await fixture(t);
  const library = createSimilarGraphLibrary(directory);
  const near = (from, to) => ({ nodeIds: [from, to], difference: { from, to, observedDistance: 'close' } });
  const pattern = { ...relation('a'), occurrences: [
    near('1', '2'), { nodeIds: ['1', '2'] }, near('3', '4')
  ] };
  const blobs = [
    { id: '1', blockId: 'minecraft:oak_log' }, { id: '2', blockId: 'minecraft:oak_leaves' },
    { id: '3', blockId: 'minecraft:grass_block' }, { id: '4', blockId: 'minecraft:stone' }
  ];
  await library.remember({ ...frame(5, [pattern]), blobs });
  assert.deepEqual((await library.page('relation', 0)).entries[0].examples, [
    { blockIds: ['minecraft:oak_log', 'minecraft:oak_leaves'] },
    { blockIds: ['minecraft:grass_block', 'minecraft:stone'], difference: { from: 0, to: 1, distance: 'close' } }
  ]);
});

test('variant pages rank each material combination and observed relation independently across restarts', async t => {
  const directory = await fixture(t);
  const longTerm = path.join(directory, 'long-term-memory');
  const options = { sessionDirectory: directory, splitNodeAttributes: true };
  const relationFrame = (sampleId, pairs, reverse = false) => {
    const blobs = [], occurrences = [];
    for (const [index, [from, to, x, near]] of pairs.entries()) {
      const low = { id: `${sampleId}:${index}:low`, blockId: to, anchor: { x, y: 63, z: 0 } };
      const high = { id: `${sampleId}:${index}:high`, blockId: from, anchor: { x, y: 64, z: 0 } };
      blobs.push(low, high);
      const nodeIds = reverse ? [low.id, high.id] : [high.id, low.id];
      occurrences.push({ nodeIds, difference: near ? { from: nodeIds[0], to: nodeIds[1], observedDistance: 'touching' } : null });
    }
    const edges = [{ from: 0, to: 1, direction: reverse ? 'up' : 'down', distance: 'close' }];
    return { ...frame(sampleId, [{ ...relation('shared'), edges, occurrences }]), blobs };
  };
  const first = relationFrame(1, [['oak_leaves', 'oak_log', 0], ['oak_log', 'grass_block', 10]]);
  const history = path.join(directory, 'graph_live_old.jsonl');
  await writeFile(history, JSON.stringify({ schema: 'andy_graph_analysis_v1', type: 'graph.analyzed', result: first }) + '\n');
  const library = createSimilarGraphLibrary(longTerm, options);
  await library.remember(relationFrame(2, [['oak_leaves', 'oak_log', 0], ['oak_leaves', 'oak_log', 5],
    ['oak_log', 'grass_block', 11, true]], true));
  await rm(history);
  const restored = createSimilarGraphLibrary(longTerm, options);
  const { entries, maxCount } = await restored.page('relation', 0, 'frequency');
  assert.equal(maxCount, 2);
  assert.deepEqual(entries.map(entry => [entry.nodes.map(node => node.blockId), entry.edges[0].distance, entry.appearanceCount]), [
    [['oak_leaves', 'oak_log'], 'close', 2],
    [['oak_log', 'grass_block'], 'close', 1],
    [['oak_log', 'grass_block'], 'touching', 1]
  ]);
  assert.equal(entries[0].sampleId, 1);
  assert.equal(entries[0].edges[0].direction, 'down');
});

test('variants retain different shape attributes on graphlets of the same materials', async t => {
  const directory = await fixture(t);
  const library = createSimilarGraphLibrary(directory, { splitNodeAttributes: true });
  const blobs = [{ id: 'a', blockId: 'oak_log', anchor: { x: 0, y: 0, z: 0 } },
    { id: 'b', blockId: 'grass_block', anchor: { x: 0, y: -1, z: 0 } }];
  const patterns = ['1', '2–4'].map(height => ({ ...relation(height), matchType: 'attributed',
    nodes: [{ blockId: 'oak_log', orientation: 'vertical', sizeBands: { height, width: '1', length: '1' } },
      { blockId: 'grass_block', orientation: 'horizontal', sizeBands: { height: '1', width: '1', length: '2–4' } }],
    occurrences: [{ nodeIds: ['a', 'b'] }] }));
  await library.remember({ ...frame(1, patterns), blobs });
  const { entries } = await library.page('attributed', 0, 'frequency');
  assert.deepEqual(entries.map(entry => [entry.nodes.find(node => node.blockId === 'oak_log').sizeBands.height, entry.appearanceCount]),
    [['1', 1], ['2–4', 1]]);
});
