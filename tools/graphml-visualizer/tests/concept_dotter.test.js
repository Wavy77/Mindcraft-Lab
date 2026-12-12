import assert from 'node:assert/strict';
import test from 'node:test';
import { describeBlob } from '../../../src/native/blob_detector.js';
import { buildBlobGraph } from '../../../src/native/blob_graph.js';
import { findDotterMatches, validateDotterQuery } from '../concept-dotter.js';
import { fitObjectRefinement } from '../concept-refinement.js';
import { compileGraphlet } from '../graphlet-matcher.js';

const edge = (from, to, direction, distance) => ({ from, to, direction, distance });
const graph = (key, count, edges, matchType = 'relation') => ({
  key, matchType, nodes: Array(count).fill(null), edges
});
const query = (nodes, edges, matchType = 'relation', nodeAttributes) =>
  validateDotterQuery({ matchType, nodes, edges, nodeAttributes });

test('finds reversible labeled edges, respects distance, and ranks whole matches first', () => {
  const input = query(['A', 'B'], [edge('A', 'B', 'up', 'touching')]);
  const catalogue = [
    graph('path', 3, [edge(0, 1, 'left', 'close'), edge(1, 2, 'down', 'touching')]),
    graph('too far', 2, [edge(0, 1, 'down', 'close')]),
    graph('two nodes', 2, [edge(0, 1, 'down', 'touching')]),
    graph('other library', 2, [edge(0, 1, 'up', 'touching')], 'attributed')
  ];
  const matches = findDotterMatches(input, catalogue);
  assert.deepEqual(matches.map(({ id, kind, nodeMap, edgeMap }) => [id, kind, nodeMap, edgeMap]), [
    ['relation:two nodes', 'exact', { A: 1, B: 0 }, [0]],
    ['relation:path', 'contains', { A: 2, B: 1 }, [1]]
  ]);
  assert.equal(findDotterMatches(query(['A', 'B'], [edge('A', 'B')], 'attributed'), catalogue).length, 1);
});

test('requires one consistent distinct mapping and allows extra edges between matched nodes', () => {
  const nodes = ['A', 'B', 'C'];
  const input = query(nodes, [edge('A', 'B'), edge('B', 'C')]);
  const path = graph('path', 3, [edge(0, 1, 'right', 'close'), edge(1, 2, 'up', 'touching')]);
  const triangle = { ...path, key: 'triangle', edges: [...path.edges, edge(0, 2, 'up', 'close')] };
  const unrelated = graph('unrelated', 4, [edge(0, 1, 'right', 'close'), edge(2, 3, 'up', 'touching')]);
  assert.deepEqual(findDotterMatches(input, [triangle, path, unrelated]).map(({ kind, edgeMap }) => [kind, edgeMap]), [
    ['exact', [0, 1]], ['contains', [0, 1]]
  ]);
  const incompatible = query(nodes, [edge('A', 'B', 'right'), edge('B', 'C', 'down')]);
  assert.deepEqual(findDotterMatches(incompatible, [path]), []);
});

test('rejects disconnected, duplicate, and malformed query edges', () => {
  const nodes = ['A', 'B', 'C'];
  assert.throws(() => query(nodes, [edge('A', 'B')]), /Connect every node/);
  assert.throws(() => query(nodes, [edge('A', 'B'), edge('B', 'A')]), /one edge per pair/);
  assert.throws(() => query(nodes, [edge('A', 'Z')]), /two different nodes/);
  assert.throws(() => query(nodes, [edge('A', 'B', ['up'])]), /valid direction/);
});

test('uses one exact material example for all relation node constraints', () => {
  const nodes = ['A', 'B'];
  const input = query(nodes, [edge('A', 'B', 'down', 'touching')], 'relation', {
    A: { blockId: 'oak_leaves' }, B: { blockId: 'minecraft:oak_log' }
  });
  const expected = { blockIds: ['minecraft:oak_log', 'minecraft:oak_leaves'] };
  const splitEvidence = [
    { blockIds: ['minecraft:oak_log', 'minecraft:stone'] },
    { blockIds: ['minecraft:birch_log', 'minecraft:oak_leaves'] },
    { ...expected, difference: { from: 0, to: 1, distance: 'close' } }
  ];
  const saved = { ...graph('example', 2, [edge(0, 1, 'up', 'touching')]), examples: splitEvidence };
  assert.deepEqual(findDotterMatches(input, [saved]), []);
  const withExactEvidence = { ...saved, examples: [...splitEvidence, expected] };
  const [match] = findDotterMatches(input, [withExactEvidence]);
  assert.equal(match.example, expected);
  assert.deepEqual(match.nodeMap, { A: 1, B: 0 });
});

test('combines attributed material, orientation, and sizes with the edge constraints', () => {
  const log = { blockId: 'minecraft:oak_log', orientation: 'vertical', sizeBands: { height: '2–4', width: '1' } };
  const leaves = { blockId: 'minecraft:oak_leaves', orientation: 'horizontal', sizeBands: { height: '1', width: '2–4' } };
  const saved = { ...graph('example', 2, [edge(0, 1, 'up', 'touching')], 'attributed'), nodes: [log, leaves] };
  const nodes = ['A', 'B'];
  const edges = [edge('A', 'B', 'down', 'touching')];
  const filters = { A: { blockId: 'oak_leaves', orientation: 'horizontal', width: '2–4' }, B: { height: '2–4' } };
  assert.deepEqual(findDotterMatches(query(nodes, edges, 'attributed', filters), [saved])[0].nodeMap, { A: 1, B: 0 });
  assert.deepEqual(findDotterMatches(query(nodes, edges, 'attributed', { A: { width: '1' } }), [saved]), []);
  assert.throws(() => query(nodes, edges, 'relation', { A: { height: '1' } }), /Choose Material and shape/);
  assert.throws(() => query(nodes, edges, 'attributed', { A: { width: '2-4' } }), /valid orientation or size band/);
  assert.throws(() => query(nodes, edges, 'relation', { C: { blockId: 'oak_log' } }), /node in the graphlet/);
});

test('one horizontal grass node matches a patch and rejects a lone grass block', () => {
  const attributes = { A: { blockId: 'grass_block', orientation: 'horizontal' } };
  const input = query(['A'], [], 'attributed', attributes);
  assert.throws(() => query(['A'], [edge('A', 'A')], 'attributed', attributes), /zero edges/);
  const patch = { blockId: 'minecraft:grass_block', orientation: 'horizontal' };
  const lone = { ...patch, orientation: 'undetermined' };
  const catalogue = [
    { ...graph('patch', 2, [edge(0, 1, 'right', 'close')], 'attributed'), nodes: [lone, patch] },
    { ...graph('lone', 2, [edge(0, 1, 'right', 'close')], 'attributed'), nodes: [lone, lone] }
  ];
  assert.deepEqual(findDotterMatches(input, catalogue).map(({ nodeMap, edgeMap }) => ({ nodeMap, edgeMap })), [
    { nodeMap: { A: 1 }, edgeMap: [] }
  ]);

  const cells = block => [[0, 0], [0, 1], [1, 0], [1, 1]].map(([x, z]) => ({ x, y: 0, z, block }));
  const grass = cells('minecraft:grass_block');
  const patchBlob = describeBlob(grass);
  const loneBlob = describeBlob(grass.slice(0, 1));
  const stoneBlob = describeBlob(cells('minecraft:stone'));
  const model = fitObjectRefinement([], compileGraphlet(input));
  const score = node => model.score(buildBlobGraph([node]), node.id);
  assert.equal(score(patchBlob).activation, 1);
  assert.equal(score(patchBlob).matchedEdges, 0);
  assert.equal(score(loneBlob).activation, 0);
  assert.equal(score(stoneBlob).activation, 0);
});
