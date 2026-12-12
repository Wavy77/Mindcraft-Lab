import { isMainThread, parentPort, Worker } from 'node:worker_threads';
import { detectBlobs } from '../../src/native/blob_detector.js';
import { buildBlobGraph, buildPatchGraph, isForwardRelation } from '../../src/native/blob_graph.js';
import { BlobMemory } from '../../src/native/blob_memory.js';
import { detectGridPatches } from '../../src/native/grid_patches.js';
import { mineBlobMotifs } from '../../src/native/blob_motifs.js';
import { evaluateGraphlets, structureExclusions } from './graphlet-matcher.js';

const MAX_RENDER_LINKS_PER_RANGE = 512;

function worldGraphForMonitor(graph, worldDirections) {
  const near = [], far = [];
  for (const edge of graph.edges) {
    if (!isForwardRelation(edge)) continue;
    (edge.distance === 'far' ? far : near).push(edge);
  }
  const closestFirst = (a, b) => a.distanceBlocks - b.distanceBlocks;
  return {
    yaw: graph.yaw, basis: worldDirections ? 'world' : 'andy',
    edges: [...near.sort(closestFirst).slice(0, MAX_RENDER_LINKS_PER_RANGE),
      ...far.sort(closestFirst).slice(0, MAX_RENDER_LINKS_PER_RANGE)],
    omittedNearLinks: Math.max(0, near.length - MAX_RENDER_LINKS_PER_RANGE),
    omittedFarLinks: Math.max(0, far.length - MAX_RENDER_LINKS_PER_RANGE)
  };
}

function groundContext(snapshot, blobs) {
  const { x, y, z, on_ground: grounded } = snapshot;
  if (!blobs.length || !grounded || ![x, y, z].every(Number.isFinite)) return [];
  const floor = Math.floor(y - .001);
  const topFaces = new Set((snapshot.environment_perception.view.blocks ?? [])
    .filter(block => block.y === floor && block.face === 'up' && block.blocking)
    .map(block => `${block.x},${block.z}`));

  // Tag one observed flat surface near Andy's current foot level, with actual top-face evidence.
  let ground = null, distance = 4 ** 2;
  for (const blob of blobs) {
    if (blob.bounds.min.y !== floor || blob.sizeXYZ.y !== 1 || blob.voxelCount < 3 || blob.orientation !== 'horizontal') continue;
    for (const cell of blob.worldCells) {
      if (!topFaces.has(`${cell.x},${cell.z}`)) continue;
      const squared = (cell.x + .5 - x) ** 2 + (cell.z + .5 - z) ** 2;
      if (squared <= distance && (squared < distance || !ground || blob.id < ground.id)) {
        ground = blob;
        distance = squared;
      }
    }
  }
  return ground ? [ground.id] : [];
}

export function analyzeMotifFrame(snapshot, { memory, captureEvidence = false, graphRules, graphExclusions = [], captureTeaching = false } = {}) {
  const started = performance.now();
  const frameBlobs = detectBlobs(snapshot);
  const view = snapshot.environment_perception.view;
  const components = memory ? memory.observe({ view, blobs: frameBlobs, sampleId: snapshot.sample_id,
    contextId: snapshot.context_id, observedAtMs: view.observed_at_ms ?? snapshot.observed_at_ms }) : frameBlobs;
  const blobs = components.filter(component => component.kind !== 'block');
  const visibleGround = groundContext(snapshot, blobs);
  const contextBlobIds = memory ? memory.rememberContext(visibleGround) : visibleGround;
  const graph = buildBlobGraph(blobs, { contextBlobIds, worldDirections: Boolean(memory) });
  const patches = detectGridPatches(view, components);
  const { relationPatterns, attributedPatterns, candidatesExamined, truncated } = mineBlobMotifs(graph);
  const nearbyRelations = memory ? graph.edges.filter(e => e.distance !== 'far' && e.from.localeCompare(e.to) < 0) : [];
  const graphMemory = memory?.snapshot();
  let graphScores;
  if (graphRules?.size) {
    const visibleGraph = buildBlobGraph(frameBlobs, { worldDirections: true });
    const excludedNodes = structureExclusions(visibleGraph, graphRules, graphExclusions);
    graphScores = evaluateGraphlets(visibleGraph, graphRules, { excludedNodes });
  }
  return {
    ...(captureTeaching && { teachingBlobs: frameBlobs }),
    ...(graphScores && { graphScores }),
    patterns: [...attributedPatterns.map(pattern => ({ ...pattern, matchType: 'attributed' })),
      ...relationPatterns.map(pattern => ({ ...pattern, matchType: 'relation' }))],
    frameBlobCount: frameBlobs.filter(component => component.kind === 'blob').length,
    blobCount: blobs.filter(component => component.kind === 'blob').length,
    edgeCount: blobs.filter(component => component.kind === 'edge').length,
    singleBlockCount: components.length - blobs.length,
    gridPatches: patches.map(({ worldCells, bounds, ...patch }) => patch),
    patchGraph: buildPatchGraph(patches, graph.yaw),
    worldGraph: worldGraphForMonitor(graph, Boolean(memory)),
    blobs: blobs.map(({ id, blockId, anchor, voxelCount, kind, bounds, sizeXYZ, firstSeenAtMs, lastSeenAtMs, observedThisFrame }) => {
      const axis = ['x', 'y', 'z'].find(name => sizeXYZ[name] > 1);
      const preview = kind === 'edge' ? { shape: 'line',
        anchor: Object.fromEntries(['x', 'y', 'z'].map(name => [name, anchor[name] + (name === axis ? 0 : .5)])),
        direction: { x: 0, y: 0, z: 0, [axis]: 1 }, size: Math.min(sizeXYZ[axis], 64) } : undefined;
      return { id, blockId, anchor, voxelCount, kind, bounds, preview, firstSeenAtMs, lastSeenAtMs, observedThisFrame };
    }),
    ...(memory ? { memory: { ...graphMemory, worldEdges: graphMemory.worldEdges.filter(edge => edge.segmentCount >= 2),
      relationCount: nearbyRelations.length,
      relations: nearbyRelations.slice(0, 256).map(edge => ({ ...edge, id: `${edge.from}>${edge.to}`,
        lastSeenAtMs: memory.evidenceTime(edge.cells.from, edge.cells.to) })) } } : {}),
    contextBlobIds, candidatesExamined, truncated,
    ...(captureEvidence ? { evidence: {
      worldLinks: graph.edges.filter(isForwardRelation),
      trackedBoundaries: graphMemory?.worldEdges,
      worldComponents: components.map(({ id, blockId, worldCells }) => ({ id, blockId, worldCells })),
      patchMembers: patches.map(({ id, worldCells }) => ({ id, worldCells })),
      pose: { eye: view.eye, yaw: view.yaw, pitch: view.pitch }
    } } : {}),
    processingMs: Math.round(performance.now() - started)
  };
}

if (!isMainThread) {
  let memory, scope;
  parentPort.on('message', ({ snapshot, memoryScope, captureEvidence, graphRules, graphExclusions, captureTeaching }) => {
    if (memoryScope !== undefined && memoryScope !== scope) {
      scope = memoryScope;
      memory = new BlobMemory();
    }
    try { parentPort.postMessage({ result: analyzeMotifFrame(snapshot, {
      memory: memoryScope === undefined ? undefined : memory, captureEvidence, graphRules, graphExclusions, captureTeaching
    }) }); }
    catch { parentPort.postMessage({ error: 'Could not analyze this perception sample.' }); }
  });
}

/** Reuses a worker across jobs and lets it idle without keeping the process alive. */
export function createMotifWorker() {
  let worker, pending;
  function fail(instance, error) {
    if (instance !== worker) return;
    worker = null;
    pending?.reject(error);
    pending = null;
  }
  function analyze(snapshot, { memoryScope, captureEvidence, graphRules, graphExclusions, captureTeaching } = {}) {
    if (pending) throw new Error('Motif worker is already analyzing a sample.');
    if (!worker) {
      const instance = new Worker(new URL(import.meta.url));
      worker = instance;
      instance.on('message', ({ result, error }) => {
        if (instance !== worker || !pending) return;
        const job = pending;
        pending = null;
        instance.unref();
        if (error) job.reject(new Error(error));
        else job.resolve(result);
      });
      instance.on('error', error => fail(instance, error));
      instance.on('exit', () => fail(instance, new Error('Motif worker exited.')));
    }
    return new Promise((resolve, reject) => {
      pending = { resolve, reject };
      worker.ref();
      try { worker.postMessage({ snapshot, memoryScope, captureEvidence, graphRules, graphExclusions, captureTeaching }); }
      catch (error) {
        pending = null;
        worker.unref();
        reject(error);
      }
    });
  }
  return { analyze, close() {
    if (!worker) return;
    const instance = worker;
    fail(instance, new Error('Motif worker closed.'));
    return instance.terminate();
  } };
}
