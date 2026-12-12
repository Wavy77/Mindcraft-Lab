import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { ConceptActivationObserver } from '../../../src/native/concept_activation.js';
import { createMotifWorker } from '../blob-motif-analysis.js';
import { createConceptTeaching } from '../concept-teaching.js';
import { validateDotterQuery } from '../concept-dotter.js';
import { edgeKey } from '../concept-refinement.js';
import { compileGraphlet } from '../graphlet-matcher.js';

const block = (block, x, y, z = 0) => ({ block: 'minecraft:' + block, x, y, z });
const tree = (height, radius, x = 0) => [
  ...Array.from({ length: height }, (_, y) => block('oak_log', x, y)),
  ...Array.from({ length: radius * 2 + 1 }, (_, i) => block('oak_leaves', x + i - radius, height))
];

test('Is and To teach from worker observations, persist examples, and publish learned concepts', async t => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'andy-teaching-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const file = path.join(directory, 'teaching.json');
  const worker = createMotifWorker();
  t.after(() => worker.close());
  let time = 4000, sampleId = 0;
  const now = () => time;
  let liveLeases = 0;
  const acquireLive = () => { liveLeases++; return () => { liveLeases--; }; };
  const teaching = createConceptTeaching({ file, now, acquireLive, occupiedNames: new Set(['CLOSE', 'TREE', 'CLOSENESS']) });

  async function view(blocks, { z = -4, yaw = 0, context = 1, x = .5 } = {}) {
    time += 500;
    const rays = Array.from({ length: 49 }, (_, i) => blocks[i] ? { type: 'block', block: blocks[i] } : { type: 'miss' });
    const snapshot = {
      valid: true, connected_to_world: true, sample_id: ++sampleId, context_id: context,
      x, y: 0, z, yaw, dimension: 'minecraft:overworld', player_uuid: 'andy',
      raycast: blocks[0] ? { type: 'block', ...blocks[0] } : null,
      environment_perception: { context_id: context, view: {
        valid: true, grid_width: 7, rays, blocks, observed_at_ms: time, coverage: 1, yaw
      } }
    };
    const { teachingBlobs } = await worker.analyze(snapshot, { captureTeaching: true });
    teaching.observe(snapshot, teachingBlobs);
    return snapshot;
  }

  const is = (action, extra) => teaching.change({ mode: 'is', label: 'tree', action, ...extra });
  const to = (action, extra) => teaching.change({ mode: 'to', label: 'close', action, ...extra });
  async function scan(blocks, applies) {
    await is('start', { applies });
    assert.equal(liveLeases, 1);
    await view(blocks.slice(0, 1));
    const displayed = teaching.status().frame.key;
    await view(blocks);
    await is('point', { slot: 'is', index: 0, frame: displayed });
    await is('pause');
    assert.equal(liveLeases, 0);
  }
  await scan(tree(4, 2), true);
  await scan(tree(6, 3), true);
  await scan(tree(1, 0), false);
  await scan(tree(7, 0).slice(0, -1), false);
  await is('finish');
  assert.equal(liveLeases, 0, 'A trained model does not retain the scan subscription');
  await view(tree(5, 2, 15), { x: 15.5 });
  const positive = teaching.currentScores().TREE;
  await view(tree(1, 0));
  const negative = teaching.currentScores().TREE;
  assert.ok(positive.activation > .70 && negative.activation < .35, JSON.stringify({ positive, negative }));
  const saved = JSON.parse(await readFile(file, 'utf8')).records.TREE;
  assert.equal(saved.trained, 4);
  assert.equal(saved.examples[0].views[0].nodes[0].voxelCount, 1);
  assert.equal(saved.examples[0].graph.nodes.find(node => node.blockId === 'minecraft:oak_log').voxelCount, 4);

  await view(tree(4, 2), { z: -1.5 });
  await to('point', { slot: 'second', index: 'crosshair' });
  await to('example', { applies: true, label: 'cLoSe' });
  await assert.rejects(is('start', { label: 'CLOSE', applies: true }), /already occupied/);
  await assert.rejects(to('example', { label: 'closeness', applies: true }), /already occupied/);
  await assert.rejects(to('finish'), /negative example/);
  await view(tree(4, 2), { z: -2.5, yaw: 180 });
  await to('example', { applies: true });
  await view([], { z: -11 });
  await to('example', { applies: false });
  await view([], { z: -14, yaw: 180 });
  await to('example', { applies: false });
  await to('finish');
  assert.ok(createConceptTeaching({ file, now, acquireLive }).definitions().REL_CLOSE);
  assert.equal(liveLeases, 0, 'Loading saved models does not start a background stream');
  await view([block('stone', 0, 0)], { z: -2 });
  await to('point', { slot: 'second', index: 0 });
  const close = teaching.currentScores().REL_CLOSE;
  const farFrame = await view([], { z: -13 });
  const far = teaching.currentScores().REL_CLOSE;
  assert.ok(close.activation > .65 && far.activation < .35, JSON.stringify({ close, far }));
  assert.equal(far.target.block, 'minecraft:stone');

  const observer = new ConceptActivationObserver();
  const publication = { available: true, live: true, observation_at_ms: time,
    context_id: 1, player_uuid: 'andy', dimension: 'minecraft:overworld',
    learned: teaching.definitions(), targets: Object.keys(teaching.definitions()), scores: teaching.currentScores() };
  observer.update({}, time, farFrame, null, [], publication);
  assert.equal(observer.snapshot().values.REL_CLOSE, undefined);
  assert.equal(observer.snapshot().catalog.filter(entry => entry.label.toUpperCase() === 'CLOSE').length, 1);
  assert.ok(teaching.definitions().REL_CLOSE, 'The learned CLOSE source remains available to teaching');
  await view([], { z: -2, context: 2 });
  assert.equal(teaching.status().targets.second, null);
  assert.equal(teaching.currentScores().REL_CLOSE, undefined);
});

test('sample marks, concept exclusions, and drawn structures filter the evaluated graph', async t => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'andy-refinement-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const file = path.join(directory, 'teaching.json');
  const { describeBlob } = await import('../../../src/native/blob_detector.js');
  const terrain = x => Array.from({ length: 9 }, (_, i) => block('grass_block', x + i % 3 - 1, -1, Math.floor(i / 3) - 1));
  let time = 10000, sampleId = 0;
  const now = () => time;
  let structures = new Map();
  const teaching = createConceptTeaching({ file, now, getStructures: () => structures });
  const edit = (action, label, fields = {}) => teaching.change({ action, mode: 'is', label, ...fields });

  function frame(groups) {
    time += 600;
    const blobs = groups.map(cells => ({ ...describeBlob(cells), rayCells: cells.map((_, index) => index) }));
    const cells = groups.flat();
    teaching.observe({ sample_id: ++sampleId, context_id: 1, dimension: 'minecraft:overworld', player_uuid: 'andy',
      environment_perception: { view: { valid: true, observed_at_ms: time, grid_width: 7,
        blocks: cells, rays: cells.map(cell => ({ type: 'block', block: cell })) } } }, blobs);
    return teaching.currentScores();
  }
  const treeParts = x => [
    Array.from({ length: 4 }, (_, i) => block('oak_log', x, i)),
    [block('oak_leaves', x - 1, 4), block('oak_leaves', x, 4), block('oak_leaves', x + 1, 4)],
    terrain(x)
  ];

  async function scan(label, groups, applies = true) {
    await edit('start', label, { applies });
    frame(groups);
    await edit('point', label, { slot: 'is', index: 0 });
    await edit('pause', label);
  }

  await scan('tree', treeParts(0));
  await scan('tree', treeParts(6));
  await scan('tree', [[block('oak_log', 0, 0)], [block('oak_leaves', 0, 1)], terrain(0)], false);
  await scan('ground', [terrain(0)]);
  await scan('ground', [terrain(6)]);
  await edit('finish', 'tree');
  await edit('finish', 'ground');

  const grassOnly = () => frame([terrain(22)]).TREE;
  assert.equal(grassOnly().parts[0].used, true);
  await edit('set-exclusion', '', { source: 'IS_GROUND', target: 'TREE', enabled: true });
  const rejectedGrass = grassOnly();
  assert.equal(rejectedGrass.activation, 0);
  assert.equal(rejectedGrass.target, null);
  assert.deepEqual(rejectedGrass.evidenceIds, []);
  assert.equal(rejectedGrass.parts[0].used, false);
  assert.match(rejectedGrass.parts[0].reason, /concept exclusion/);

  const { examples } = teaching.inspect('TREE');
  const original = teaching.inspect('TREE', examples[0].id).example;
  const { id: exampleId, anchor, graph } = original;
  const leaf = graph.nodes.find(node => node.blockId === 'minecraft:oak_leaves');
  const grass = graph.nodes.find(node => node.blockId === 'minecraft:grass_block');
  const settings = { id: 'TREE', exampleId, revision: 0, include: [leaf.id], exclude: [grass.id] };
  await assert.rejects(edit('refine', 'tree', { ...settings, exclude: [anchor] }), /anchor stays included/);
  await edit('refine', 'tree', settings);
  await assert.rejects(edit('refine', 'tree', settings), /scan changed/);
  const updated = teaching.inspect('TREE', exampleId).example;
  assert.deepEqual(updated.graph, original.graph);
  assert.equal(updated.parts.find(part => part.id === grass.id).used, false);
  assert.deepEqual(updated.refinement, { include: [leaf.id], exclude: [grass.id], includeEdges: [], excludeEdges: [], revision: 1 });
  assert.ok(updated.edges.filter(edge => [edge.from, edge.to].includes(grass.id)).every(edge => !edge.used));

  const scored = frame(treeParts(14));
  assert.ok(scored.IS_GROUND.activation > .55, JSON.stringify(scored.IS_GROUND));
  assert.ok(scored.TREE.activation > .75, JSON.stringify(scored.TREE));
  assert.ok(scored.TREE.parts.some(part => part.block === 'minecraft:oak_leaves' && part.used));
  assert.ok(scored.TREE.parts.some(part => part.block === 'minecraft:grass_block' && !part.used));
  assert.equal(scored.TREE.edges.filter(edge => edge.used).length, 1);
  assert.equal(grassOnly().activation, 0);

  const trunkLeaf = graph.edges.find(edge => [edge.from, edge.to].includes(anchor) && [edge.from, edge.to].includes(leaf.id));
  await edit('refine', 'tree', { ...settings, revision: 1, excludeEdges: [edgeKey(trunkLeaf)] });
  const disconnected = teaching.inspect('TREE', exampleId).example;
  assert.equal(disconnected.edges.find(edge => edge.id === edgeKey(trunkLeaf)).used, false);
  assert.equal(disconnected.parts.find(part => part.id === leaf.id).used, false);

  const reopened = createConceptTeaching({ file, now });
  assert.deepEqual(reopened.status().rules, [{ source: 'IS_GROUND', target: 'TREE' }]);
  assert.equal(reopened.status().models.find(model => model.id === 'TREE').trained, 3);
  assert.equal(reopened.inspect('TREE', exampleId).example.refinement.revision, 2);
  await reopened.change({ action: 'set-exclusion', source: 'IS_GROUND', target: 'TREE', enabled: false });
  assert.deepEqual(reopened.status().rules, []);

  await edit('set-exclusion', '', { source: 'IS_GROUND', target: 'TREE', enabled: false });
  const query = validateDotterQuery({ matchType: 'relation', nodes: ['A', 'B'],
    nodeAttributes: { A: { blockId: 'oak_log' }, B: { blockId: 'oak_leaves' } },
    edges: [{ from: 'A', to: 'B', direction: 'up', distance: 'touching' }] });
  structures = new Map([['TREE', compileGraphlet(query)]]);
  teaching.structureChanged();
  assert.equal(grassOnly().activation, 0);
  const wired = frame(treeParts(17)).TREE;
  assert.ok(wired.activation > .75, JSON.stringify(wired));
  assert.equal(wired.matchedEdges, 1);
  assert.ok(wired.parts.some(part => part.block === 'minecraft:grass_block' && !part.used));
  assert.ok(frame([[block('oak_log', 0, 0)], [block('oak_leaves', 0, 1)], terrain(0)]).TREE.activation < .35);
});
