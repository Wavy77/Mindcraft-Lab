import { randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { access, appendFile, link, mkdir, readdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { findDotterMatches } from './concept-dotter.js';
import { bindGraphletOccurrence } from '../../src/native/blob_motifs.js';

const SESSION_FILE = /^graph_(?:once|live)_.*\.jsonl$/;
const FILE_NAME = 'similar-relations.jsonl';
const SCHEMA = 'andy_similar_graph_v1';
const OBSERVATION_SCHEMA = 'andy_graphlet_observations_v1';
const PAGE_SIZE = 12;
const identity = pattern => `${pattern.matchType}:${pattern.key}`;
const sameSample = (a, b) => a.sampleId === b.sampleId && a.observedAtMs === b.observedAtMs && a.dimension === b.dimension;

async function* records(file) {
  const input = createReadStream(file, { encoding: 'utf8' });
  const lines = createInterface({ input, crlfDelay: Infinity });
  try {
    for await (const line of lines) {
      if (!line) continue;
      let row;
      try { row = JSON.parse(line); } catch { continue; }
      yield row;
    }
  } catch (problem) {
    if (problem.code !== 'ENOENT') throw problem;
  } finally {
    lines.close();
    input.destroy();
  }
}

function exemplar(frame, blobs, { key, matchType, nodes, edges, support, exactSupport, occurrences = [] }) {
  const byMaterials = new Map();
  for (const { nodeIds, difference } of occurrences) {
    const blockIds = nodes.map((node, index) => blobs.get(nodeIds[index])?.blockId ?? node?.blockId ?? null);
    if (!blockIds.some(Boolean)) continue;
    // Prefer exact relations for each observed material tuple.
    const signature = JSON.stringify(blockIds);
    const existing = byMaterials.get(signature);
    if (existing && (!existing.difference || difference)) continue;
    const edge = difference && edges.find(({ from, to }) => nodeIds[from] === difference.from && nodeIds[to] === difference.to);
    byMaterials.set(signature, { blockIds, ...(edge ? { difference: {
      from: edge.from, to: edge.to, distance: difference.observedDistance
    } } : {}) });
  }
  const examples = [...byMaterials.values()].sort((a, b) => Number(Boolean(a.difference)) - Number(Boolean(b.difference)));
  return { schema: SCHEMA, key, matchType, nodes, edges, support, exactSupport, examples,
    sampleId: frame.sampleId, observedAtMs: frame.observedAtMs, dimension: frame.dimension };
}

const validPattern = value => ['relation', 'attributed'].includes(value.matchType)
  && typeof value.key === 'string' && Array.isArray(value.nodes) && value.nodes.length >= 2 && value.nodes.length <= 4
  && Array.isArray(value.edges) && value.edges.every(edge => Number.isInteger(edge.from) && Number.isInteger(edge.to)
    && edge.from >= 0 && edge.from < edge.to && edge.to < value.nodes.length);
const serialize = rows => rows.map(row => JSON.stringify(row) + '\n').join('');

function placementKey(dimension, nodeIds, blobs) {
  if (!dimension) return null;
  const anchors = nodeIds.map(id => blobs.get(id)?.anchor);
  if (anchors.some(point => !point || ![point.x, point.y, point.z].every(Number.isSafeInteger))) return null;
  // Blob IDs can change across sessions. World anchors are independent of the sample and role order.
  return JSON.stringify([dimension, ...anchors.map(({ x, y, z }) => `${x},${y},${z}`).sort()]);
}

function graphletVariants(patterns, blobs) {
  const variants = new Map();
  for (const pattern of patterns) {
    if (!validPattern(pattern)) continue;
    for (const occurrence of pattern.occurrences ?? []) {
      if (occurrence.nodeIds?.length !== pattern.nodes.length) continue;
      const labels = pattern.matchType === 'attributed' ? pattern.nodes
        : occurrence.nodeIds.map(id => ({ blockId: blobs.get(id)?.blockId }));
      if (labels.some(node => !node?.blockId)) continue;
      const { key, nodes, edges, nodeIds } = bindGraphletOccurrence(pattern, occurrence, labels);
      const id = identity({ matchType: pattern.matchType, key });
      const entry = variants.get(id) ?? { key, matchType: pattern.matchType, nodes, edges, occurrences: [] };
      entry.occurrences.push({ nodeIds });
      variants.set(id, entry);
    }
  }
  return variants.values();
}

export function createSimilarGraphLibrary(directory, { sessionDirectory = directory, splitNodeAttributes = false } = {}) {
  const fileName = splitNodeAttributes ? 'graphlet-variants.jsonl' : FILE_NAME;
  const target = path.join(directory, fileName);
  const catalogue = new Map();
  const appearances = new Map();
  let loading, revision = null, rankingRevision = null, error = '';
  let writing = Promise.resolve();

  function apply(row) {
    if (row?.schema === SCHEMA && validPattern(row)) {
      const key = identity(row);
      const original = catalogue.get(key);
      if (!original || row.observedAtMs < original.observedAtMs) catalogue.set(key, row);
      else if (!original.examples && row.examples?.length && sameSample(row, original)) {
        catalogue.set(key, { ...original, examples: row.examples });
      }
    } else if (row?.schema === OBSERVATION_SCHEMA) {
      for (const entry of row.entries) apply(entry);
      for (const [key, placements] of row.sightings) {
        if (!catalogue.has(key)) continue;
        let seen = appearances.get(key);
        if (!seen) appearances.set(key, seen = new Set());
        for (const placement of placements) seen.add(placement);
      }
    }
  }

  async function* sessionFrames() {
    let files;
    try { files = await readdir(sessionDirectory, { withFileTypes: true }); }
    catch (problem) {
      if (problem.code === 'ENOENT') return;
      throw problem;
    }
    for (const entry of files) {
      if (!entry.isFile() || !SESSION_FILE.test(entry.name)) continue;
      for await (const row of records(path.join(sessionDirectory, entry.name))) {
        if (row?.schema === 'andy_graph_analysis_v1' && row.type === 'graph.analyzed' && row.result) yield row.result;
      }
    }
  }

  function observations(frame) {
    const blobs = new Map((frame.blobs ?? []).map(blob => [blob.id, blob]));
    const entries = new Map(), sightings = new Map();
    const patterns = frame.patterns ?? [];
    for (const pattern of splitNodeAttributes ? graphletVariants(patterns, blobs) : patterns) {
      if (!validPattern(pattern)) continue;
      const key = identity(pattern);
      const original = catalogue.get(key);
      const first = !original || frame.observedAtMs < original.observedAtMs;
      if (first || (!original.examples && sameSample(original, frame))) {
        const entry = exemplar(frame, blobs, pattern);
        if (first || entry.examples.length) entries.set(key, entry);
      }
      const seen = appearances.get(key);
      for (const { nodeIds } of pattern.occurrences ?? []) {
        if (nodeIds?.length !== pattern.nodes.length) continue;
        const placement = placementKey(frame.dimension, nodeIds, blobs);
        if (!placement || seen?.has(placement)) continue;
        if (!sightings.has(key)) sightings.set(key, new Set());
        sightings.get(key).add(placement);
      }
    }
    return { schema: OBSERVATION_SCHEMA, entries: [...entries.values()],
      sightings: [...sightings].map(([key, placements]) => [key, [...placements]]) };
  }

  async function initialize() {
    catalogue.clear();
    appearances.clear();
    try {
      await access(target);
    } catch (problem) {
      if (problem.code !== 'ENOENT') throw problem;
      await mkdir(directory, { recursive: true });
      for await (const row of records(path.join(sessionDirectory, fileName))) apply(row);
      for await (const frame of sessionFrames()) apply(observations(frame));
      // Publish only after the legacy catalog and available sessions have both been imported.
      const temp = `${target}.${randomUUID()}.tmp`;
      try {
        const saved = [...catalogue].map(([key, entry]) => ({ schema: OBSERVATION_SCHEMA,
          entries: [entry], sightings: [[key, [...(appearances.get(key) ?? [])]]] }));
        await writeFile(temp, serialize(saved), { flag: 'wx', mode: 0o600 });
        await link(temp, target);
      } catch (problem) {
        if (problem.code !== 'EEXIST') throw problem;
        catalogue.clear();
        appearances.clear();
      } finally {
        await unlink(temp).catch(() => {});
      }
    }
    for await (const row of records(target)) apply(row);
    revision = catalogue.size;
    rankingRevision = [...appearances.values()].reduce((sum, placements) => sum + placements.size, 0);
  }

  function ready() {
    return loading ??= initialize().catch(problem => {
      loading = undefined;
      throw problem;
    });
  }

  async function remember(frame) {
    try {
      await ready();
      const batch = observations(frame);
      if (batch.entries.length || batch.sightings.length) {
        // Start on a fresh line even if the previous write was interrupted.
        await appendFile(target, '\n' + serialize([batch]));
        apply(batch);
        revision = catalogue.size;
        for (const [, placements] of batch.sightings) rankingRevision += placements.length;
      }
      error = '';
    } catch (problem) {
      error = 'Could not save graphlets to long-term memory.';
      console.warn(`[similar graphs] ${problem.message}`);
    }
  }

  return {
    get revision() { return revision; },
    get rankingRevision() { return rankingRevision; },
    get error() { return error; },
    remember(frame) {
      if (frame.patterns?.length) writing = writing.then(() => remember(frame));
      return writing;
    },
    async findMatches(query) {
      await ready();
      return { revision, matches: findDotterMatches(query, catalogue.values()) };
    },
    async page(matchType, offset, order = 'recent') {
      await ready();
      const ranked = order === 'frequency';
      const matches = [...catalogue.values()].filter(entry => entry.matchType === matchType)
        .map(entry => ({ ...entry, appearanceCount: appearances.get(identity(entry))?.size ?? 0 }));
      const ordered = ranked ? matches.filter(entry => entry.appearanceCount > 0)
        .sort((a, b) => b.appearanceCount - a.appearanceCount || a.key.localeCompare(b.key))
        : matches.sort((a, b) => b.observedAtMs - a.observedAtMs || a.key.localeCompare(b.key));
      const start = Math.min(offset, Math.max(0, Math.floor((ordered.length - 1) / PAGE_SIZE) * PAGE_SIZE));
      return { revision: ranked ? rankingRevision : revision, total: ordered.length, offset: start, pageSize: PAGE_SIZE,
        ...(ranked ? { maxCount: ordered[0]?.appearanceCount ?? 0 } : {}), entries: ordered.slice(start, start + PAGE_SIZE) };
    }
  };
}
