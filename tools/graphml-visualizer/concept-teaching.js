import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { BlobMemory } from '../../src/native/blob_memory.js';
import { describePair, fitExemplars } from './concept-exemplars.js';
import { conceptNameKey } from './public/concept-name.js';
import { focusGraph, participant, V } from './concept-teaching-geometry.js';
import { anchorNode, applyLocalExclusions, edgeKey, evaluationGraph, fitObjectRefinement } from './concept-refinement.js';

const MAX_LABELS = 16;
const MAX_EXAMPLES = 40;
const MAX_VIEWS = 4;
const SHARED_OBJECTS = new Set(['TREE', 'CAVE', 'SURFACE', 'RIVER']);

const error = (message, status = 409) => Object.assign(new Error(message), { status });
const coords = ({ x, y, z }) => ({ x, y, z });
const referenceLabel = point => point && { ...coords(point), block: point.block };
const trainingExamples = entry => entry?.examples.slice(0, entry.trained) ?? [];
const NO_STRUCTURES = new Map();

function labelFor(mode, input) {
  if (!['is', 'to'].includes(mode) || typeof input !== 'string') throw error('Choose Is or To and enter a concept.', 400);
  const label = input.trim().replace(/\s+/g, ' ');
  if (!/^[a-z][a-z0-9 _-]{0,35}$/i.test(label)) throw error('Enter a concept name with up to 36 letters, digits or spaces.', 400);
  const name = conceptNameKey(label);
  const id = mode === 'to' ? `REL_${name}` : SHARED_OBJECTS.has(name) ? name : `IS_${name}`;
  return { id, mode, label };
}

export function createConceptTeaching({ file, now = Date.now, acquireLive = () => () => {}, getStructures = () => NO_STRUCTURES, occupiedNames = new Set() }) {
  let records = {}, rules = [];
  try { ({ records, rules = [] } = JSON.parse(readFileSync(file, 'utf8'))); }
  catch (err) { if (err.code !== 'ENOENT') throw err; }

  let models, sources, structures;

  let frame, scan, context, lease, pending = Promise.resolve(), reading = {};
  let firstIsAndy = true;
  const recent = new Map();
  const focus = { is: null, first: null, second: null };

  function refit() {
    structures = getStructures();
    sources = new Map();
    models = new Map();
    for (const id of new Set([...structures.keys(), ...Object.keys(records)])) {
      const entry = records[id];
      if (entry?.mode === 'to') {
        if (entry.trained) models.set(id, fitExemplars('to', trainingExamples(entry)));
      } else if (structures.has(id) || entry?.trained) {
        sources.set(id, fitObjectRefinement(trainingExamples(entry), structures.get(id)));
      }
    }
    const graphExclusions = new Map();
    for (const [id, source] of sources) {
      const incoming = rules.filter(rule => rule.target === id);
      if (!incoming.length) {
        models.set(id, source);
        continue;
      }
      models.set(id, fitObjectRefinement(trainingExamples(records[id]), structures.get(id), graph => {
        if (!graphExclusions.has(graph)) {
          const candidates = graph.nodes.map(node => ({ graph, root: node.id }));
          graphExclusions.set(graph, applyLocalExclusions(rules, candidates, sources));
        }
        return graphExclusions.get(graph).get(id);
      }));
    }
  }

  refit();

  function syncScanLease() {
    if (scan && !lease) lease = acquireLive();
    if (!scan && lease) { lease(); lease = undefined; }
  }

  async function persist(next, nextRules = rules) {
    const temporary = `${file}.${randomUUID()}.tmp`;
    await mkdir(path.dirname(file), { recursive: true });
    try {
      await writeFile(temporary, JSON.stringify({ schema: 'andy_teaching_v1', records: next, rules: nextRules }), { flag: 'wx', mode: 0o600 });
      await rename(temporary, file);
      records = next;
      rules = nextRules;
    } finally { await rm(temporary, { force: true }); }
  }

  const save = entry => persist({ ...records, [entry.id]: entry });

  function refreshReferences(blobs) {
    for (const [slot, point] of Object.entries(focus)) {
      if (!point) continue;
      const part = blobs.find(node => node.worldCells.some(cell => V.key(cell) === V.key(point)));
      if (part && part.blockId !== point.block) {
        focus[slot] = null;
        continue;
      }
      if (!part || slot === 'is') continue;
      const graph = focusGraph(blobs, point);
      const extent = graph.nodes.reduce((total, node) => total + node.voxelCount, 0);
      if (extent >= (point.extent ?? 0)) Object.assign(point, { graph, extent });
    }
  }

  function collect(observation = frame) {
    if (!scan || !focus.is || !observation || scan.context !== observation.context) return;
    const { sample, blobs, key, at } = observation;
    const view = sample.environment_perception.view;
    if (scan.lastKey === key) return;
    scan.lastKey = key;
    scan.memory.observe({ view, blobs, sampleId: sample.sample_id, contextId: sample.context_id, observedAtMs: at });
    const graph = focusGraph(blobs, focus.is);
    if (!graph) return;
    if (scan.views.length < MAX_VIEWS && (scan.views.length === 0 || at - scan.lastViewAt >= 1000)) {
      scan.views.push(graph);
      scan.lastViewAt = at;
    }
  }

  function pairFeatures() {
    if (!focus.second || !firstIsAndy && !focus.first || !frame
      || !V.valid(frame.sample) || !Number.isFinite(frame.sample.yaw)) return null;
    const body = coords(frame.sample);
    const first = focus.first ? participant(focus.first, focus.first.graph)
      : { anchor: body, center: body, near: () => body };
    return describePair(first, participant(focus.second, focus.second.graph), frame.sample.yaw);
  }

  let localScores = [];
  function scores() {
    localScores = [];
    if (structures !== getStructures()) refit();
    const result = {};
    if (!frame || models.size === 0) return result;
    const pair = pairFeatures();
    const objects = sources.size ? [...frame.blobs].sort((a, b) => b.rayCells.length - a.rayCells.length).map(node => {
      const graph = focusGraph(frame.blobs, node.anchor);
      return { graph, root: node.id, target: { ...node.anchor, block: node.blockId } };
    }) : [];
    const exclusions = applyLocalExclusions(rules, objects, sources);
    const localizers = new Set(rules.map(rule => rule.source));
    for (const [id, infer] of models) {
      if (records[id]?.mode === 'to') {
        if (pair) result[id] = { ...infer(pair), target: referenceLabel(focus.second), subject: referenceLabel(focus.first) ?? 'Andy' };
        continue;
      }
      let best = null, scoreCoverage = 0, bestRank = -1;
      const localize = localizers.has(id);
      for (const object of objects) {
        const current = localize ? infer.localize(object.graph, object.root, exclusions.get(id)) : infer.score(object.graph, object.root, exclusions.get(id));
        if (current.activation > 0 && current.matchedNodes) {
          localScores.push({ concept: id, activation: current.activation, ids: current.evidenceIds ?? [],
            target: object.target });
        }
        const rank = localize ? current.activation * (1 - current.uncertainty) : current.activation;
        if (rank > bestRank || rank === bestRank && object.graph.nodes.length > scoreCoverage) {
          best = { ...current, target: current.matchedNodes ? object.target : null };
          scoreCoverage = object.graph.nodes.length;
          bestRank = rank;
        }
      }
      const reading = best ?? { activation: 0, uncertainty: 1, examples: [], matchedNodes: 0, matchedEdges: 0, evidenceIds: [], parts: [], edges: [] };
      if (!records[id]?.trained) delete reading.examples;
      result[id] = reading;
    }
    return result;
  }

  function observe(sample, blobs) {
    const scope = JSON.stringify([sample.player_uuid, sample.dimension, sample.context_id]);
    if (scope !== context) {
      context = scope;
      recent.clear();
      focus.is = focus.first = focus.second = null;
      firstIsAndy = true;
    }
    const at = sample.environment_perception.view.observed_at_ms ?? sample.observed_at_ms;
    frame = { sample, blobs, at, context, key: `${scope}:${sample.sample_id}` };
    recent.set(frame.key, frame);
    while (recent.size > 5) recent.delete(recent.keys().next().value);
    refreshReferences(blobs);
    collect();
    reading = scores();
    return reading;
  }

  function invalidate() {
    frame = undefined;
    context = undefined;
    recent.clear();
    focus.is = focus.first = focus.second = null;
    firstIsAndy = true;
    reading = {};
    localScores = [];
  }

  function currentFrame(key) {
    if (!frame || Math.abs(now() - frame.at) > 1500) throw error('Waiting for a fresh BODY view.');
    const displayed = key ? recent.get(key) : frame;
    if (!displayed || Math.abs(now() - displayed.at) > 1500) throw error('The view advanced. Pick the block again.');
    return displayed;
  }

  function status() {
    const live = frame && Math.abs(now() - frame.at) <= 1500 ? frame : null;
    const view = live?.sample.environment_perception.view;
    const targets = Object.fromEntries(Object.entries(focus).map(([slot, ref]) => [slot, referenceLabel(ref)]));
    const cells = new Map(live?.blobs.flatMap(blob => blob.worldCells.map(cell => [V.key(cell), blob])));
    return {
      frame: live ? { key: live.key, width: view.grid_width, rays: view.rays.map(ray => {
        if (ray?.type !== 'block' || !ray.block) return null;
        const blob = cells.get(V.key(ray.block));
        return { ...coords(ray.block), block: blob?.blockId, blobId: blob?.id };
      }) } : null,
      targets, firstIsAndy,
      rules, occupiedNames: [...occupiedNames],
      scan: scan ? { concept: scan.entry.label, applies: scan.applies, views: scan.views.length,
        ready: scan.views.length > 0 && scan.context === live?.context,
        interrupted: Boolean(live && scan.context !== live.context) } : null,
      models: [...new Set([...Object.keys(records), ...structures.keys()])].map(id => {
        const { mode = 'is', label = id, trained = 0, examples = [] } = records[id] ?? {};
        const model = models.get(id);
        return { id, mode, label, trained, refined: Boolean(model?.refined), structured: structures.has(id),
          eligibleSamples: model?.samples, positive: examples.filter(example => example.applies).length,
          negative: examples.filter(example => !example.applies).length, score: live ? reading[id] : null };
      })
    };
  }

  function inspect(id, exampleId) {
    const entry = records[id];
    if (entry?.mode !== 'is') throw error('Choose a saved object concept.', 404);
    const rows = entry.examples.map(({ id, applies, point, at, refinement }, index) =>
      ({ id, applies, point, at, index: index + 1, refined: Boolean(refinement?.include.length || refinement?.exclude.length
        || refinement?.includeEdges?.length || refinement?.excludeEdges?.length) }));
    const example = entry.examples.find(example => example.id === exampleId) ?? entry.examples.at(-1);
    const root = example && anchorNode(example.graph, example.point);
    const candidates = example?.graph.nodes.map(node => ({ graph: example.graph, root: node.id })) ?? [];
    const excluded = applyLocalExclusions(rules.filter(rule => rule.target === id), candidates, sources).get(id);
    const prediction = root && evaluationGraph(example.graph, root.id, { example, excluded, structure: structures.get(id) });
    return {
      examples: rows,
      example: example && { id: example.id, anchor: root?.id, point: example.point, graph: example.graph,
        refinement: { include: [], exclude: [], includeEdges: [], excludeEdges: [], revision: 0, ...example.refinement },
        parts: prediction?.parts ?? [], edges: prediction?.edges ?? [] }
    };
  }

  async function change(input) {
    if (!input || typeof input !== 'object') throw error('Choose a teaching action.', 400);
    const { action, mode, label, applies } = input;
    if (action === 'set-exclusion') {
      const { source, target, enabled } = input;
      if (typeof enabled !== 'boolean' || source === target || ![source, target].every(id => sources.has(id))) {
        throw error('Choose two different Is concepts with samples or an assigned structure.', 400);
      }
      const next = rules.filter(rule => rule.source !== source || rule.target !== target);
      if (enabled) next.push({ source, target });
      await persist(records, next);
      refit();
    } else if (action === 'refine') {
      const { id, exampleId, revision, include, exclude, includeEdges = [], excludeEdges = [] } = input;
      const entry = records[id];
      const example = entry?.mode === 'is' && entry.examples.find(item => item.id === exampleId);
      if (!example) throw error('Choose a saved Is example.', 404);
      if ((example.refinement?.revision ?? 0) !== revision) throw error('This scan changed. Open it again to see the latest marks.');
      const ids = new Set(example.graph.nodes.map(node => node.id));
      const links = new Map(example.graph.edges.map(edge => [edgeKey(edge), edge]));
      if (![include, exclude].every(list => Array.isArray(list) && list.length <= ids.size && list.every(id => ids.has(id)))
        || include.some(id => exclude.includes(id)) || exclude.includes(anchorNode(example.graph, example.point)?.id)) {
        throw error('Choose distinct saved blobs. The original anchor stays included.', 400);
      }
      if (![includeEdges, excludeEdges].every(list => Array.isArray(list) && list.length <= links.size && list.every(id => links.has(id)))
        || includeEdges.some(id => excludeEdges.includes(id) || [links.get(id).from, links.get(id).to].some(node => exclude.includes(node)))) {
        throw error('Choose distinct saved edges. An included edge needs both endpoints.', 400);
      }
      const refinement = { include: [...new Set(include)], exclude: [...new Set(exclude)], includeEdges: [...new Set(includeEdges)],
        excludeEdges: [...new Set(excludeEdges)], revision: revision + 1 };
      const next = { ...entry, examples: entry.examples.map(item => item === example ? { ...item, refinement } : item) };
      await save(next);
      refit();
    } else if (action === 'point') {
      if (!['is', 'first', 'second'].includes(input.slot)) throw error('Choose a participant.', 400);
      const observation = currentFrame(input.frame);
      const { sample, blobs } = observation;
      const ray = input.index === 'crosshair' ? sample.raycast
        : Number.isSafeInteger(input.index) && sample.environment_perception.view.rays[input.index];
      const hit = ray?.type === 'block' ? ray.block : null;
      const point = typeof hit === 'object' ? hit : V.valid(ray) && hit ? ray : null;
      if (!point) throw error('Point at an observed block.');
      const node = blobs.find(blob => blob.worldCells.some(cell => V.key(cell) === V.key(point)));
      if (!node && input.index !== 'crosshair') throw error('That ray has no observed block.');
      if (input.slot === 'is' && scan && scan.context !== context) throw error('The world changed. Cancel this scan and start another.');
      if (input.slot === 'is' && scan && focus.is) throw error('Pause the current scan before changing its focus.');
      focus[input.slot] = { ...coords(point), block: node?.blockId ?? hit };
      if (input.slot === 'first') firstIsAndy = false;
      refreshReferences(blobs);
      collect(observation);
      collect();
    } else if (action === 'andy') {
      focus.first = null;
      firstIsAndy = true;
    } else {
      const metadata = labelFor(mode, label);
      const name = conceptNameKey(metadata.label);
      const owner = Object.values(records).find(record => conceptNameKey(record.label) === name && record.id !== metadata.id);
      const sharedSource = mode === 'is' && SHARED_OBJECTS.has(name) || mode === 'to' && name === 'CLOSE';
      if (!records[metadata.id] && (owner || (occupiedNames.has(name) && !sharedSource))) {
        throw error(`The name "${owner?.label ?? name}" is already occupied. Choose a different name.`);
      }
      const entry = records[metadata.id] ?? { ...metadata, examples: [], trained: 0 };
      if (!records[entry.id] && Object.keys(records).length >= MAX_LABELS) throw error('The teaching catalog is full.');
      if (['start', 'example'].includes(action) && typeof applies !== 'boolean') throw error('Choose applies or reject.', 400);
      if (['start', 'example'].includes(action) && entry.examples.length >= MAX_EXAMPLES) throw error('This concept has reached its example limit.');
      if (action === 'start' && mode === 'is') {
        if (scan) throw error('Pause the current scan first.');
        if (focus.is && frame) currentFrame();
        scan = { entry, applies, memory: new BlobMemory({ maxCells: 384 }), views: [], context, startedAt: now() };
        if (!frame) scan.context = undefined;
        syncScanLease();
        collect();
      } else if (action === 'cancel' && mode === 'is') {
        scan = undefined;
        focus.is = null;
        syncScanLease();
      } else if (action === 'pause' && mode === 'is') {
        if (!scan || scan.entry.id !== entry.id) throw error('No matching scan is recording.');
        const { sample, blobs, at } = currentFrame();
        if (!focus.is || scan.context !== context) throw error('Point to a block in this scan first.');
        const nodes = scan.memory.observe({ view: sample.environment_perception.view, blobs,
          sampleId: sample.sample_id, contextId: sample.context_id, observedAtMs: at });
        const graph = focusGraph(nodes, focus.is);
        if (!graph) throw error('Walk Andy around the pointed object until it appears in the scan.');
        await save({ ...entry, examples: [...entry.examples, { id: randomUUID(), applies: scan.applies,
          graph, views: [...scan.views], point: referenceLabel(focus.is), at: scan.startedAt, endedAt: at }] });
        scan = undefined;
        focus.is = null;
        syncScanLease();
      } else if (action === 'example' && mode === 'to') {
        const { at, key } = currentFrame();
        const features = pairFeatures();
        if (!features) throw error('Select both participants and wait for a fresh body pose.');
        if (focus.first && V.key(focus.first) === V.key(focus.second)) throw error('Select two distinct participants.');
        if (entry.examples.some(example => example.frame === key && example.applies === applies
          && V.key(example.second) === V.key(focus.second) && JSON.stringify(example.first) === JSON.stringify(referenceLabel(focus.first)))) {
          throw error('This moment was already labeled.');
        }
        await save({ ...entry, examples: [...entry.examples, { id: randomUUID(), applies, features,
          frame: key, at, first: referenceLabel(focus.first), second: referenceLabel(focus.second),
          body: { ...coords(frame.sample), yaw: frame.sample.yaw },
          geometry: { first: focus.first?.graph, second: focus.second.graph } }] });
      } else if (action === 'finish') {
        if (mode === 'is' && scan) throw error('Pause the scan before finishing.');
        if (!entry.examples.some(example => example.applies)) throw error('Record a positive example first.');
        if (mode === 'to' && entry.examples.every(example => example.applies)) throw error('Record a negative example too.');
        const next = { ...entry, trained: entry.examples.length };
        await save(next);
        refit();
      } else throw error('Unknown teaching action.', 400);
    }
    reading = scores();
    return status();
  }

  return {
    observe(sample, blobs) {
      if (scan && scan.context === undefined) scan.context = JSON.stringify([sample.player_uuid, sample.dimension, sample.context_id]);
      return observe(sample, blobs);
    },
    invalidate, status, inspect,
    structureChanged() { refit(); reading = scores(); },
    observedConcepts: () => Object.values(records).filter(record => record.mode === 'is').map(({ id, label }) => ({ id, label })),
    exclusions: () => rules,
    definitions: () => Object.fromEntries(Object.values(records).filter(record => record.trained)
      .map(({ id, label, mode }) => [id, { label, mode }])),
    currentScores: () => reading,
    spatialScores: () => localScores,
    change(input) {
      const work = pending.then(() => change(input));
      pending = work.catch(() => {});
      return work;
    }
  };
}
