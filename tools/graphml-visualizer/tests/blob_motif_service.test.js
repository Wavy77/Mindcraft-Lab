import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { setImmediate, setTimeout } from 'node:timers/promises';
import { PerceptionStream, sensorySnapshot } from '../../../src/native/perception_stream.js';
import { analyzeMotifFrame, createMotifWorker } from '../blob-motif-analysis.js';
import { createBlobMotifService } from '../blob-motif-service.js';
import { createSimilarGraphLibrary } from '../similar-graph-library.js';
import { validateDotterQuery } from '../concept-dotter.js';
import { compileGraphlet } from '../graphlet-matcher.js';
import { createGraphletWiring } from '../graphlet-wiring.js';

function telemetry(id, timestamp, { context = 1, valid = true, ground = true } = {}) {
  const rays = Array.from({ length: 49 }, () => ({ type: 'miss' }));
  const blocks = [];
  function hit(i, block, x, y, face = 'north') {
    const z = 3;
    rays[i] = { type: 'block', block: { x, y, z }, distance: 4 };
    blocks.push({ block, x, y, z, face, blocking: true, distance: 4 });
  }
  for (let x = 0; x < 7; x++) hit(42 + x, 'minecraft:grass_block', x, 0, 'up');
  for (const [x, column] of [[0, 1], [6, 5]]) {
    hit(28 + column, 'minecraft:oak_log', x, 1);
    hit(21 + column, 'minecraft:oak_log', x, 2);
    for (const dx of [-1, 0, 1]) hit(14 + column + dx, 'minecraft:oak_leaves', x + dx, 3);
  }
  return { connected_to_world: valid, player_uuid: 'andy', dimension: 'minecraft:overworld',
    x: .5, y: 1, z: 3.5, on_ground: ground,
    environment_perception: { context_id: context, sample_id: id, observed_at_ms: timestamp, valid, coverage: 1,
      view: { valid, grid_width: 7, observed_at_ms: timestamp, yaw: 22, pitch: -3, coverage: 1, blocks, rays } } };
}

class FakeBody extends EventEmitter {
  constructor(now, fails) {
    super();
    this.perception = new PerceptionStream({ now });
    this.fails = fails;
    this.closed = false;
  }
  async connect() { if (this.fails) throw new Error('Fixture offline'); }
  close() { this.closed = true; this.perception.clear(); }
}

function harness(t, options = {}) {
  let time = 5000;
  const now = () => time;
  const bodies = [], jobs = [];
  const service = createBlobMotifService({ now, retryMs: 5, waitMs: 5000, ...options,
    makeBody: () => {
      const body = new FakeBody(now, options.failFirst && bodies.length === 0);
      bodies.push(body);
      return body;
    },
    processor: { analyze: (sample, options) => new Promise(resolve => jobs.push({ sample, options, resolve })), close() {} }
  });
  t.after(() => service.close());
  return { service, bodies, jobs, now, advance: elapsed => { time += elapsed; },
    sample(id, extra) { bodies.at(-1).perception.capture(telemetry(id, time, extra)); },
    async finish(index, analysis = { patterns: [], blobCount: 1 }) { jobs[index].resolve(analysis); await setImmediate(); } };
}

test('worker returns a unified list of attributed and relational patterns from a BODY-shaped view', async t => {
  const snapshot = sensorySnapshot(telemetry(4, 5000));
  const processor = createMotifWorker();
  t.after(() => processor.close());
  const analysis = await processor.analyze(snapshot);
  assert.equal(analysis.blobCount, 0);
  assert.equal(analysis.edgeCount, 5);
  assert.equal(analysis.blobs.length, analysis.edgeCount);
  assert.deepEqual(analysis.blobs.find(blob => blob.id === 'minecraft:oak_log@0,1,3')?.anchor, { x: 0, y: 1, z: 3 });
  assert.deepEqual(analysis.contextBlobIds, ['minecraft:grass_block@0,0,3']);
  assert.equal(analysis.worldGraph.yaw, 22);
  assert.equal(analysis.worldGraph.basis, 'andy');
  const groundToLog = analysis.worldGraph.edges.find(edge => edge.from === analysis.contextBlobIds[0]
    && edge.to === 'minecraft:oak_log@6,1,3');
  assert.deepEqual(groundToLog, { from: 'minecraft:grass_block@0,0,3', to: 'minecraft:oak_log@6,1,3',
    direction: 'up', distance: 'touching', distanceBlocks: 1,
    cells: { from: { x: 6, y: 0, z: 3 }, to: { x: 6, y: 1, z: 3 } } });
  assert.equal(analysis.worldGraph.edges.filter(edge => [edge.from, edge.to].includes(groundToLog.from)
    && [edge.from, edge.to].includes(groundToLog.to)).length, 1);
  assert.equal(analysis.worldGraph.edges.filter(edge => edge.distance === 'far').length, 4);
  assert.equal(analysis.patchGraph.edges.filter(edge => edge.direction === 'up' && edge.distance === 'touching').length, 4);
  assert.deepEqual(analysis.patterns.map(p => [p.matchType, p.support]), [['attributed', 2], ['relation', 2]]);
  assert.ok(analysis.patterns.every(p => p.occurrences.length === 2));
  const airborne = sensorySnapshot(telemetry(4, 5000, { ground: false }));
  assert.deepEqual(analyzeMotifFrame(airborne).contextBlobIds, []);
  assert.equal((await processor.analyze(snapshot)).patterns.length, 2);
  const captured = await processor.analyze(snapshot, { captureEvidence: true });
  assert.deepEqual(new Set(captured.evidence.worldLinks), new Set(captured.worldGraph.edges));
  assert.equal(captured.evidence.worldComponents.find(node => node.id === groundToLog.from).worldCells.length, 7);
  assert.equal(captured.evidence.patchMembers.length, captured.gridPatches.length);
});

const treeGraph = { matchType: 'relation', nodes: ['A', 'B', 'C'], edges: [
  { from: 'A', to: 'B', direction: 'down', distance: 'touching' },
  { from: 'B', to: 'C', direction: 'down', distance: 'touching' }
], nodeAttributes: { A: { blockId: 'oak_leaves' }, B: { blockId: 'oak_log' }, C: { blockId: 'leaf_litter' } } };

test('the last function release detaches the combined body and view stream and discards queued frames', async t => {
  const h = harness(t);
  const releaseTree = h.service.acquireLive();
  const releaseScan = h.service.acquireLive({ record: false });
  h.sample(1);
  h.sample(2);
  releaseTree();
  assert.equal(h.service.status().live, true);
  releaseScan();
  assert.equal(h.service.status().live, false);
  assert.equal(h.bodies[0].closed, true);
  h.sample(3);
  await h.finish(0);
  assert.equal(h.jobs.length, 1);
  assert.equal(h.service.spatialFrame(), null);
});

test('the worker matches a single visible graph including single blocks, and scores only current evidence', async t => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'andy-dotter-wiring-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const file = path.join(directory, 'wiring.json');
  await createGraphletWiring(file).set('TREE', treeGraph);
  const graphRules = createGraphletWiring(file).compiled;
  assert.deepEqual(graphRules.get('TREE'), compileGraphlet(validateDotterQuery(treeGraph)));
  const full = telemetry(1, 1000);
  const view = full.environment_perception.view;
  view.blocks.find(block => block.x === 0 && block.y === 0).block = 'minecraft:leaf_litter';
  const processor = createMotifWorker();
  t.after(() => processor.close());
  const score = async state => (await processor.analyze(sensorySnapshot(state), { memoryScope: 1, graphRules })).graphScores.TREE;
  const matched = await score(full);
  assert.equal(matched.activation, 1);
  assert.ok(matched.evidenceIds.includes('minecraft:leaf_litter@0,0,3'));
  const partial = await score(telemetry(2, 2000));
  assert.equal(partial.activation, .6);
  assert.equal(partial.matchedEdges, 1);
  const source = validateDotterQuery({ matchType: 'relation', nodes: ['leaf'], edges: [],
    nodeAttributes: { leaf: { blockId: 'oak_leaves' } } });
  graphRules.set('OTHER_LEAF', compileGraphlet(source));
  const excluded = await processor.analyze(sensorySnapshot(full), { graphRules,
    graphExclusions: [{ source: 'OTHER_LEAF', target: 'TREE' }] });
  assert.ok(excluded.graphScores.TREE.activation < 1);
  assert.ok(excluded.graphScores.TREE.evidenceIds.every(id => !id.startsWith('minecraft:oak_leaves@')));
  assert.equal(excluded.graphScores.OTHER_LEAF.activation, 1);

});

test('graphlet publication ignores one-shot and late results, and clears when Live stops', async t => {
  const compiled = new Map([['TREE', compileGraphlet(validateDotterQuery(treeGraph))]]);
  const publications = [];
  const h = harness(t, { graphletWiring: { rules: new Map([['TREE', treeGraph]]), compiled },
    graphletPublication: { publish: data => publications.push(data) },
    getTeaching: () => ({
      definitions: () => ({ TREE: { label: 'Tree', mode: 'is' }, REL_CLOSE: { label: 'Close', mode: 'to' } }),
      observedConcepts: () => [{ id: 'TREE', label: 'Tree' }],
      invalidate() {},
      currentScores: () => ({ TREE: { activation: .8 }, REL_CLOSE: { activation: .7 } })
    }) });
  h.service.analyze();
  h.sample(1);
  assert.equal(h.jobs[0].options.graphRules, undefined);
  const result = { patterns: [], graphScores: { TREE: { activation: 1 } } };
  await h.finish(0, result);
  assert.deepEqual(publications.at(-1).scores, {});
  h.service.setLive(true);
  h.sample(2);
  assert.equal(h.jobs[1].options.graphRules, compiled);
  await h.finish(1, result);
  assert.equal(publications.at(-1).scores.TREE.activation, 1);
  assert.equal(publications.at(-1).scores.REL_CLOSE.activation, .7);
  assert.equal(publications.at(-1).learned.TREE, undefined);

  h.sample(3);
  await h.finish(2, { ...result, graphScores: { TREE: { activation: 0 } } });
  assert.equal(publications.at(-1).scores.TREE.activation, 0, 'examples cannot rescue a failed structure match');
  h.sample(4);
  h.service.setLive(false);
  await h.finish(3, result);
  assert.equal(publications.at(-1).live, false);
  assert.deepEqual(publications.at(-1).scores, {});
});

test('worker accumulates Live samples and starts fresh for a new scope or a one-shot', async t => {
  const processor = createMotifWorker();
  t.after(() => processor.close());
  function patch(id, xs) {
    const state = telemetry(id, id * 500, { ground: false });
    const view = state.environment_perception.view;
    view.blocks = xs.map(x => ({ x, y: 0, z: 3, block: 'minecraft:grass_block', distance: 4 }));
    view.rays = Array.from({ length: 49 }, (_, i) => i < xs.length
      ? { type: 'block', block: { x: xs[i], y: 0, z: 3 }, distance: 4 } : { type: 'miss' });
    return sensorySnapshot(state);
  }
  const options = { memoryScope: 1 };
  const first = await processor.analyze(patch(1, [0, 1]), options);
  assert.equal(first.memory.observedBlocks, 2);
  const second = await processor.analyze(patch(2, [4, 5]), options);
  assert.equal(second.frameBlobCount, 0);
  assert.equal(second.blobCount, 0);
  assert.equal(second.edgeCount, 2);
  assert.equal(second.worldGraph.yaw, 0);
  assert.equal(second.worldGraph.basis, 'world');
  assert.equal(second.blobs.filter(node => node.observedThisFrame === false).length, 1);
  assert.equal(second.memory.relationCount, 1);
  assert.equal(second.memory.relations[0].lastSeenAtMs, 500);
  const third = await processor.analyze(patch(3, [2, 3]), options);
  assert.equal(third.memory.mergedCount, 1);
  assert.equal(third.memory.relationCount, 0);
  assert.equal(third.blobs[0].id, first.blobs[0].id);
  assert.equal(third.blobs[0].voxelCount, 6);
  assert.equal((await processor.analyze(patch(4, [2]))).memory, undefined);
  const reset = await processor.analyze(patch(1, [2]), { memoryScope: 2 });
  assert.equal(reset.memory.observedBlocks, 1);
  assert.equal(reset.memory.mergedCount, 0);
  assert.equal(reset.singleBlockCount, 1);
  assert.deepEqual(reset.blobs, []);
  assert.deepEqual(reset.gridPatches, []);
  const extended = await processor.analyze(patch(2, [3]), { memoryScope: 2 });
  assert.equal(extended.singleBlockCount, 0);
  assert.equal(extended.edgeCount, 1);
  assert.equal(extended.blobs[0].voxelCount, 2);
  assert.deepEqual(extended.gridPatches, []);
});

test('one-shot waits for a fresh sample, unsubscribes after admission and retains the result', async t => {
  const h = harness(t);
  assert.equal(h.service.status().state, 'idle');
  assert.equal(h.bodies.length, 0);
  assert.equal(h.service.analyze().state, 'waiting');
  assert.equal(h.service.analyze().state, 'waiting');
  assert.equal(h.bodies.length, 1);
  h.bodies[0].perception.capture(telemetry(1, 2000));
  assert.equal(h.jobs.length, 0);
  h.sample(2);
  assert.equal(h.jobs.length, 1);
  assert.equal(h.jobs[0].options.memoryScope, undefined);
  assert.equal(h.bodies[0].closed, true);
  assert.equal(h.service.status().state, 'processing');
  await h.finish(0);
  h.advance(2000);
  assert.equal(h.service.status().result.sampleId, 2);
  assert.equal(h.service.status().state, 'ready');
});

test('Live deduplicates telemetry and replaces its pending frame without adding a second job', async t => {
  const h = harness(t);
  assert.equal(h.service.setLive(true).live, true);
  h.sample(1);
  h.sample(1);
  h.sample(2);
  h.sample(3);
  assert.deepEqual(h.jobs.map(job => job.sample.sample_id), [1]);
  assert.equal(h.service.status().skippedSamples, 1);
  await h.finish(0);
  assert.deepEqual(h.jobs.map(job => job.sample.sample_id), [1, 3]);
  assert.equal(h.jobs[0].options.memoryScope, h.jobs[1].options.memoryScope);
  await h.finish(1);
  assert.equal(h.service.status().result.sampleId, 3);
  h.advance(1600);
  assert.equal(h.service.status().state, 'stale');
  assert.equal(h.service.status().result, null);
  h.sample(4);
  h.service.setLive(false);
  await h.finish(2);
  assert.equal(h.service.status().result?.sampleId, 3);
  assert.equal(h.bodies[0].closed, true);
});

test('context changes and invalid views discard earlier work', async t => {
  const h = harness(t);
  h.service.setLive(true);
  h.sample(1);
  h.sample(2);
  h.sample(1, { context: 9 });
  await h.finish(0);
  assert.equal(h.service.status().result, null);
  assert.equal(h.jobs[1].sample.context_id, 9);
  assert.notEqual(h.jobs[0].options.memoryScope, h.jobs[1].options.memoryScope);
  h.sample(2, { context: 9, valid: false });
  await h.finish(1);
  assert.equal(h.service.status().result, null);
  assert.equal(h.service.status().state, 'unavailable');
  h.sample(3, { context: 9 });
  assert.equal(h.jobs[1].options.memoryScope, h.jobs[2].options.memoryScope);
  await h.finish(2);
  assert.equal(h.service.status().result.contextId, 9);
});

test('Live retries an unavailable BODY and waits again after a disconnect', async t => {
  const h = harness(t, { failFirst: true });
  h.service.setLive(true);
  await setImmediate();
  assert.equal(h.service.status().state, 'unavailable');
  for (let attempt = 0; h.bodies.length < 2 && attempt < 20; attempt++) await setTimeout(5);
  assert.equal(h.bodies.length, 2);
  h.sample(1);
  await h.finish(0);
  assert.equal(h.service.status().state, 'ready');
  h.bodies[1].emit('disconnected');
  assert.equal(h.service.status().result, null);
  assert.equal(h.service.status().state, 'unavailable');
});

async function logFixture(t) {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'andy-graph-sessions-'));
  const library = createSimilarGraphLibrary(directory);
  const graphletVariants = createSimilarGraphLibrary(directory, { splitNodeAttributes: true });
  const h = harness(t, { recordingDirectory: directory, similarGraphs: library, graphletVariants });
  t.after(() => rm(directory, { recursive: true, force: true }));
  return { ...h, directory, library, async records(fileName) {
    const text = await readFile(path.join(directory, fileName), 'utf8');
    return text.trimEnd().split('\n').map(JSON.parse);
  }, async saved(count) {
    for (let attempt = 0; attempt < 100; attempt++) {
      const { recording } = h.service.status();
      if (recording?.savedFrames === count && !recording.pending) return recording.fileName;
      await setTimeout(5);
    }
    assert.fail(`Expected ${count} saved frames`);
  } };
}

test('analyze creates one STM session with full graph evidence and leaves the monitor payload compact', async t => {
  const h = await logFixture(t);
  h.service.analyze();
  assert.deepEqual(await readdir(h.directory), []);
  h.sample(3);
  assert.equal(h.jobs[0].options.captureEvidence, true);
  const analysis = analyzeMotifFrame(h.jobs[0].sample, { captureEvidence: true });
  // Simulate links omitted by the monitor transport. The journal must still save them.
  analysis.worldGraph.edges = analysis.worldGraph.edges.slice(0, 1);
  analysis.worldGraph.omittedNearLinks = analysis.evidence.worldLinks.length - 1;
  await h.finish(0, analysis);
  const fileName = await h.saved(1);
  assert.match(fileName, /^graph_once_/);
  const [header, frame, end] = await h.records(fileName);
  assert.equal(header.schema, 'andy_graph_analysis_v1');
  assert.equal(header.mode, 'once');
  assert.equal(frame.result.sampleId, 3);
  assert.equal(frame.published, true);
  assert.equal(frame.result.worldGraph.edges.length, analysis.evidence.worldLinks.length);
  assert.equal(frame.result.worldGraph.omittedNearLinks, 0);
  assert.ok(frame.evidence.worldComponents.length && frame.result.patchGraph.edges.length && frame.result.patterns.length);
  assert.equal(h.service.status().result.worldGraph.edges.length, 1);
  assert.equal(h.service.status().result.evidence, undefined);
  assert.equal(h.service.status().libraryRevision, 2);
  const variantRanking = await createSimilarGraphLibrary(h.directory, { splitNodeAttributes: true }).page('relation', 0, 'frequency');
  assert.ok(variantRanking.entries.length && variantRanking.entries[0].nodes.every(node => node.blockId));
  assert.equal(h.service.status().graphletRevision, variantRanking.revision);
  const restarted = createSimilarGraphLibrary(h.directory);
  const saved = await restarted.page('relation', 0);
  assert.equal(saved.total, 1);
  assert.deepEqual(saved.entries[0].edges, analysis.patterns.find(pattern => pattern.matchType === 'relation').edges);
  assert.equal(saved.entries[0].sampleId, 3);
  h.service.analyze();
  h.sample(4);
  await h.finish(1, { ...analysis, patterns: [] });
  await h.saved(1);
  assert.equal(h.service.status().libraryRevision, 2);
  assert.equal((await h.library.page('relation', 0)).total, 1);
  assert.equal(end.reason, 'completed');
  assert.equal(end.savedFrames, 1);
});

test('Live records the analyses that finish across a stop and leaves a session with no analysis unwritten', async t => {
  const h = await logFixture(t);
  h.service.setLive(true);
  h.service.setLive(false);
  assert.deepEqual(await readdir(h.directory), []);
  h.service.setLive(true);
  h.sample(1);
  h.sample(2);
  h.sample(3);
  await h.finish(0);
  for (let attempt = 0; h.jobs.length < 2 && attempt < 50; attempt++) await setTimeout(5);
  assert.deepEqual(h.jobs.map(job => job.sample.sample_id), [1, 3]);
  h.service.setLive(false);
  await h.finish(1);
  const fileName = await h.saved(2);
  const [header, first, second, end] = await h.records(fileName);
  assert.equal(header.mode, 'live');
  assert.deepEqual([first.result.sampleId, second.result.sampleId], [1, 3]);
  assert.deepEqual([first.published, second.published], [true, false]);
  assert.equal(first.memoryScope, second.memoryScope);
  assert.equal(second.skippedSamples, 1);
  assert.equal(end.reason, 'stopped');
  assert.equal(end.savedFrames, 2);
  assert.equal(h.service.status().result.sampleId, 1);
  assert.deepEqual(await readdir(h.directory), [fileName]);
});
