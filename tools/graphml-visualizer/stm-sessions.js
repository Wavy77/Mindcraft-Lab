import { randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { lstat, open, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { readTeleoperationVision, readTeleoperationVisionAt } from '../../src/native/teleoperation_vision.js';
import { createActionJournals, journalName } from './action-journals.js';
import { createMotifWorker } from './blob-motif-analysis.js';
import { buildMovementTimeline, TIMELINE_SCHEMA } from './stm-timeline.js';

const MANIFEST_SCHEMA = 'andy_stm_session_v1';
const GRAPH_SCHEMA = 'andy_stm_space_graph_v1';
const GRAPH_STEP = 10;
const graphName = /^graph_(?:live|once)_\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d\.\d{3}Z_[0-9a-f-]{36}\.jsonl$/;
const fault = (status, message) => Object.assign(new Error(message), { status });
const missing = error => { if (error.code !== 'ENOENT') throw error; return null; };

async function regular(file) {
  const info = await lstat(file).catch(missing);
  return info?.isFile() ? info : null;
}

async function firstAndLast(file, size) {
  const handle = await open(file);
  try {
    async function read(position, length) {
      const buffer = Buffer.alloc(length);
      const { bytesRead } = await handle.read(buffer, 0, length, position);
      return buffer.toString('utf8', 0, bytesRead);
    }
    const first = (await read(0, Math.min(size, 8192))).split('\n')[0];
    const tail = (await read(Math.max(0, size - 8192), Math.min(size, 8192))).trimEnd();
    const parse = value => { try { return JSON.parse(value); } catch { return null; } };
    return [parse(first), tail.split('\n').reverse().map(parse).find(Boolean) ?? null];
  } finally {
    await handle.close();
  }
}

function teleopSummary(id, first, last) {
  const header = first?.data;
  if (first?.type !== 'session.started' || header?.schema !== 'andy_teleoperation_memory_v1') return null;
  return {
    id, kind: 'teleop', start: Date.parse(first.wall_time), base: first.client_tick,
    end: last?.type === 'session.ended' ? Date.parse(last.wall_time) : null,
    limit: last?.client_tick ?? first.client_tick, owner: header.owner, dimension: header.dimension,
    world: header.world_id, hasVision: Boolean(header.vision),
    hasBodyFile: header.proprioception?.schema === 'andy_stm_proprioception_v1',
    separateBody: header.session_id === id.replace(/\.jsonl$/, ''),
  };
}

function replaySnapshot(frame, journal, pose) {
  const blocks = new Map();
  const rays = frame.cells.map(cell => {
    if (cell.type !== 'block') return { type: cell.type };
    const { x, y, z, block, fluid, distance, source_fluid } = cell;
    blocks.set([x, y, z].join(','), { x, y, z, block, fluid, source_fluid });
    return { type: 'block', block: { x, y, z }, distance };
  });
  const observed_at_ms = journal.header.started + Math.round(frame.elapsed_nanos / 1e6);
  return { valid: true, sample_id: frame.client_tick, context_id: journal.header.world_session_id,
    observed_at_ms, x: pose?.x, y: pose?.y, z: pose?.z, on_ground: pose?.on_ground,
    environment_perception: { view: { valid: true, grid_width: 7, blocks: [...blocks.values()], rays,
      observed_at_ms, eye: frame.eye, pitch: frame.pitch, yaw: frame.yaw } } };
}

async function atomicWrite(file, data) {
  const temporary = file + '.' + randomUUID() + '.tmp';
  try {
    await writeFile(temporary, JSON.stringify(data) + '\n', { flag: 'wx', mode: 0o600 });
    await rename(temporary, file);
  } finally {
    await rm(temporary, { force: true });
  }
}

async function indexRecordedGraphs(file) {
  const index = [];
  let position = 0, startedAt;
  const lines = createInterface({ input: createReadStream(file), crlfDelay: Infinity });
  for await (const line of lines) {
    const length = Buffer.byteLength(line);
    try {
      const row = JSON.parse(line);
      if (row.type === 'session.started') startedAt = row.startedAtMs;
      if (row.type === 'graph.analyzed' && Number.isFinite(row.result?.observedAtMs)) {
        index.push({ time: row.result.observedAtMs, offset: position, length, dimension: row.result.dimension });
      }
    } catch (error) { if (!(error instanceof SyntaxError)) throw error; }
    position += length + 1;
  }
  return { startedAt, index: index.sort((a, b) => a.time - b.time) };
}

function atOrBefore(rows, value, key) {
  let left = 0, right = rows.length;
  while (left < right) {
    const middle = (left + right) >>> 1;
    if (rows[middle][key] <= value) left = middle + 1;
    else right = middle;
  }
  return rows[left - 1];
}

async function graphAt(file, entry) {
  if (!entry || !await regular(file)) return null;
  const handle = await open(file);
  try {
    const bytes = Buffer.alloc(entry.length);
    if ((await handle.read(bytes, 0, bytes.length, entry.offset)).bytesRead !== bytes.length) return null;
    const row = JSON.parse(bytes.toString('utf8'));
    return { result: row.result, tick: row.client_tick, observedAt: row.result?.observedAtMs };
  } finally { await handle.close(); }
}

export function createStmSessions(directory, { patternLabels = async () => ({}) } = {}) {
  const journals = createActionJournals(directory);
  const graphDirectory = path.join(directory, 'graph-sessions');
  const jobs = new Map(), failures = new Map(), graphIndices = new Map(), timelines = new Map(), manifests = new Map();
  const worker = createMotifWorker();
  let queue = Promise.resolve(), closed = false, timer, scanning = false;

  const stem = id => id.replace(/\.jsonl$/, '');
  const file = (id, suffix = '.jsonl') => path.join(directory, stem(id) + suffix);
  async function readSummary(id) {
    const metadata = await regular(file(id));
    if (!metadata) return null;
    const summary = teleopSummary(id, ...await firstAndLast(file(id), metadata.size));
    return summary && { ...summary, modifiedAt: metadata.mtimeMs };
  }

  async function list() {
    const names = await journals.list();
    const graphNames = (await readdir(graphDirectory, { withFileTypes: true }).catch(error => missing(error) ?? []))
      .filter(entry => entry.isFile() && graphName.test(entry.name)).map(entry => entry.name).sort().reverse().slice(0, 50);
    const graphSummaries = await Promise.all(graphNames.map(async name => {
      const target = path.join(graphDirectory, name);
      const metadata = await regular(target);
      if (!metadata) return null;
      const [first, last] = await firstAndLast(target, metadata.size);
      const start = first?.startedAtMs;
      if (!Number.isFinite(start)) return null;
      return { id: name, kind: 'graph', start, end: last?.endedAtMs ?? null, mode: first.mode };
    }));
    return [...await Promise.all(names.map(readSummary)), ...graphSummaries].filter(Boolean).sort((a, b) => b.start - a.start);
  }

  async function cachedManifest(id) {
    const target = file(id, '.manifest.json');
    const stat = await regular(target);
    if (!stat) { manifests.delete(id); return null; }
    const fingerprint = stat.ino + ':' + stat.mtimeMs + ':' + stat.size;
    if (manifests.get(id)?.fingerprint === fingerprint) return manifests.get(id).value;
    const value = await readFile(target, 'utf8').then(JSON.parse);
    if (value.schema !== MANIFEST_SCHEMA || value.timelineSchema !== TIMELINE_SCHEMA ||
      value.graphSchema !== GRAPH_SCHEMA || value.id !== id) return null;
    if (!await regular(file(id, '.timeline.json'))) return null;
    if (value.graphs?.length && !await regular(file(id, '.graph.jsonl'))) return null;
    manifests.set(id, { fingerprint, value });
    if (manifests.size > 8) manifests.delete(manifests.keys().next().value);
    return value;
  }

  async function buildGraphs(id, journal) {
    const vision = file(id, '.vision.bin');
    if (!journal.header.vision || !await regular(vision)) return [];
    const target = file(id, '.graph.jsonl');
    const temporary = target + '.' + randomUUID() + '.tmp';
    const index = [];
    let offset = 0, lastTick = -Infinity;
    const output = await open(temporary, 'wx', 0o600);
    try {
      try {
        for await (const frame of readTeleoperationVision(file(id))) {
          if (closed) throw new Error('STM service stopped');
          if (frame.client_tick < lastTick + GRAPH_STEP) continue;
          lastTick = frame.client_tick;
          const pose = atOrBefore(journal.poses, lastTick, 'tick');
          const snapshot = replaySnapshot(frame, journal, pose?.tick === lastTick ? pose : null);
          const { evidence, memory, ...graph } = await worker.analyze(snapshot, { memoryScope: id, captureEvidence: true });
          const result = { ...graph, observedAtMs: snapshot.observed_at_ms, dimension: journal.header.dimension,
            trackedBoundaries: evidence.trackedBoundaries, worldGraph: { ...graph.worldGraph, edges: evidence.worldLinks,
              omittedNearLinks: 0, omittedFarLinks: 0 } };
          const line = JSON.stringify({ schema: GRAPH_SCHEMA, client_tick: lastTick, result });
          const length = Buffer.byteLength(line);
          await output.writeFile(line + '\n');
          index.push({ tick: lastTick, offset, length });
          offset += length + 1;
        }
      } finally { await output.close(); }
      await rename(temporary, target);
    } finally { await rm(temporary, { force: true }); }
    return index;
  }

  function begin(id) {
    if (closed || jobs.has(id) || failures.has(id)) return;
    const job = queue.then(async () => {
      if (closed || await cachedManifest(id)) return;
      const journal = await journals.read(id);
      if (!journal.ended) return;
      const timeline = buildMovementTimeline(journal);
      let graphError;
      const graphs = await buildGraphs(id, journal).catch(error => {
        if (closed) throw error;
        console.warn('[STM graph]', id, error.message);
        graphError = 'Space graph generation failed. The movement timeline and raw streams are available.';
        return [];
      });
      if (!await regular(file(id))) return;
      const hasBody = journal.body.rows.length > 0;
      const companion = suffix => path.basename(file(id, suffix));
      const manifest = { schema: MANIFEST_SCHEMA, id, start: journal.header.started, end: journal.end.time,
        base: journal.header.tick, limit: journal.end.tick, owner: journal.header.owner, dimension: journal.header.dimension,
        world: journal.header.world_id, timelineSchema: TIMELINE_SCHEMA, graphSchema: GRAPH_SCHEMA, graphs, graphError,
        files: {
          actions: { file: id, schema: 'andy_teleoperation_memory_v1' },
          proprioception: { file: hasBody ? companion('.body.jsonl') : id,
            schema: hasBody ? 'andy_stm_proprioception_v1' : 'andy_teleoperation_memory_v1',
            ...(hasBody && journal.proprioception.length ? { fallback: id } : {}) },
          ...(await regular(file(id, '.vision.bin')) && { rays: { file: companion('.vision.bin'), schema: 'andy_teleoperation_vision_v1' } }),
          ...(graphs.length && { space: { file: companion('.graph.jsonl'), schema: GRAPH_SCHEMA } }),
          movement: { file: companion('.timeline.json'), schema: TIMELINE_SCHEMA },
        } };
      await atomicWrite(file(id, '.timeline.json'), timeline);
      await atomicWrite(file(id, '.manifest.json'), manifest);
    }).catch(error => {
      if (closed) return;
      failures.set(id, 'Could not finish the derived tracks. Raw recording is available.');
      console.warn('[STM]', id, error.message);
    }).finally(() => jobs.delete(id));
    jobs.set(id, job);
    queue = job;
  }

  async function scan() {
    if (scanning || closed) return;
    scanning = true;
    try {
      for (const id of await journals.list()) {
        const summary = await readSummary(id);
        if (summary?.end && summary.separateBody && !await regular(file(id, '.manifest.json'))) begin(id);
      }
    } catch (error) { console.warn('[STM] Could not check completed sessions:', error.message); }
    finally { scanning = false; }
  }

  async function recordedGraph(id) {
    const target = path.join(graphDirectory, id);
    const metadata = await regular(target);
    if (!metadata) throw fault(404, 'Graph recording is unavailable.');
    const fingerprint = metadata.size + ':' + metadata.mtimeMs;
    if (graphIndices.get(id)?.fingerprint !== fingerprint) {
      const promise = indexRecordedGraphs(target);
      graphIndices.set(id, { fingerprint, promise });
      if (graphIndices.size > 3) graphIndices.delete(graphIndices.keys().next().value);
      promise.catch(() => { if (graphIndices.get(id)?.promise === promise) graphIndices.delete(id); });
    }
    const { startedAt, index } = await graphIndices.get(id).promise;
    return { target, index, start: index[0]?.time ?? startedAt };
  }

  function validate(id) {
    if (!journalName.test(id ?? '') && !graphName.test(id ?? '')) throw fault(400, 'Choose an STM session.');
  }

  async function session(id) {
    validate(id);
    if (graphName.test(id)) {
      const { index, start } = await recordedGraph(id);
      return { id, kind: 'graph', start, base: 0, limit: Math.max(0, index.length - 1), graphCount: index.length,
        dimension: index[0]?.dimension, state: 'ready' };
    }
    const summary = await readSummary(id);
    if (!summary) throw fault(404, 'STM session is unavailable.');
    const manifest = await cachedManifest(id);
    if (summary.end && !manifest) begin(id);
    const kept = Boolean(await regular(file(id, '.manifest.json.keep')));
    return { ...summary, kept, graphCount: manifest?.graphs?.length ?? 0, files: manifest?.files,
      state: manifest ? 'ready' : jobs.has(id) ? 'processing' : failures.has(id) ? 'error'
        : Date.now() - summary.modifiedAt > 60_000 ? 'interrupted' : 'recording',
      error: manifest?.graphError ?? failures.get(id) };
  }

  async function window(id, center) {
    validate(id);
    if (!journalName.test(id)) return null;
    const manifest = await cachedManifest(id);
    if (!manifest) return null;
    let timeline = timelines.get(id);
    if (!timeline) {
      timeline = await readFile(file(id, '.timeline.json'), 'utf8').then(JSON.parse);
      timelines.set(id, timeline);
      if (timelines.size > 3) timelines.delete(timelines.keys().next().value);
    }
    const from = Math.min(Math.max(manifest.base, center - 100), Math.max(manifest.base, manifest.limit - 400));
    const to = Math.min(manifest.limit, from + 400);
    const overlaps = span => span.from < to && span.to > from;
    const lanes = value => Object.fromEntries(Object.entries(value).map(([key, spans]) => [key, spans.filter(overlaps)])
      .filter(([, spans]) => spans.length));
    const elements = timeline.elements.filter(overlaps);
    const labels = await patternLabels();
    const patterns = Object.fromEntries([...new Set(elements.flatMap(element => element.pattern ? [element.pattern] : []))]
      .map(key => [key, { ...timeline.patterns[key], label: labels[key]?.name, concept: labels[key]?.id }]));
    return { from, to, elements, patterns, physical: lanes(timeline.physical), motor: lanes(timeline.motor) };
  }

  async function frame(id, tick) {
    validate(id);
    if (!Number.isSafeInteger(tick)) throw fault(400, 'Choose a recorded tick.');
    if (graphName.test(id)) {
      const { target, index } = await recordedGraph(id);
      return { graph: await graphAt(target, index[tick]), vision: null, pose: null, motor: null };
    }
    const journal = await journals.read(id);
    const visionPath = file(id, '.vision.bin');
    const manifest = await cachedManifest(id);
    const entry = manifest?.graphs && atOrBefore(manifest.graphs, tick, 'tick');
    const pose = atOrBefore(journal.poses, tick, 'tick');
    const held = atOrBefore(journal.motors, tick, 'tick');
    const motor = held ? { ...held.data, mouse_dx: held.tick === tick ? held.dx : 0,
      mouse_dy: held.tick === tick ? held.dy : 0 } : null;
    let visionError;
    const vision = journal.header.vision && await regular(visionPath)
      ? await readTeleoperationVisionAt(visionPath, tick, journal.palette).catch(error => {
        visionError = error.message;
        return null;
      }) : null;
    const graph = entry && tick - entry.tick < GRAPH_STEP ? await graphAt(file(id, '.graph.jsonl'), entry) : null;
    return { graph, vision, visionError, pose, motor };
  }

  async function keep(id) {
    if (!journalName.test(id ?? '') || !await regular(file(id))) throw fault(404, 'Choose a tele-op session.');
    await writeFile(file(id, '.manifest.json.keep'), 'Kept from STM Inspector\n', { flag: 'wx', mode: 0o600 })
      .catch(error => { if (error.code !== 'EEXIST') throw error; });
    return { kept: true };
  }

  return { list, session, window, frame, keep, start() {
    void scan();
    timer = setInterval(scan, 10_000);
    timer.unref();
  }, close() {
    closed = true;
    clearInterval(timer);
    worker.close();
    return queue;
  } };
}
