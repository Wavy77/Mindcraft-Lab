import { BodyClient } from '../../src/native/body_client.js';
import { createMotifWorker } from './blob-motif-analysis.js';
import { createBlobMotifJournal } from './blob-motif-journal.js';

const MAX_OBSERVATION_AGE_MS = 1500;
const contextOf = sample => JSON.stringify([sample.player_uuid, sample.dimension, sample.context_id]);
const observationAt = sample => sample.environment_perception?.view?.observed_at_ms ?? sample.observed_at_ms;

export function createBlobMotifService({ makeBody = () => new BodyClient({ peerRole: 'CONCEPT_MONITOR', requestTimeoutMs: 2000 }),
  processor = createMotifWorker(), recordingDirectory, similarGraphs, graphletVariants,
  graphletWiring, graphletPublication, getTeaching, now = Date.now, waitMs = 2500, retryMs = 1500 } = {}) {
  let mode = 'off', connection, retryTimer, active, pending, result, context, lastSample;
  let error = '', generation = 0, skippedSamples = 0;
  let memoryScope = 0;
  let recording, lastRecording, activeTask, closed = false;
  const finalizing = new Set();
  const liveUsers = new Set();
  const liveRecorders = new Set();
  let manualLive = false;

  let publishedJob, dotterScores, spatialFrame;
  function publishGraphlets(job, scores) {
    publishedJob = job;
    dotterScores = scores;
    const teaching = getTeaching?.();
    const structures = graphletWiring?.rules;
    const usesStructure = id => id === 'TREE' || structures?.has(id);
    const learned = Object.fromEntries(Object.entries(teaching?.definitions() ?? {}).filter(([id]) => !usesStructure(id)));
    const structured = Object.fromEntries((teaching?.observedConcepts() ?? [])
      .filter(({ id }) => structures?.has(id)).map(({ id, label }) => [id, { label }]));
    const exampleScores = Object.fromEntries(Object.entries(job ? teaching?.currentScores() ?? {} : {})
      .filter(([id]) => Object.hasOwn(learned, id)));
    graphletPublication?.publish({
      live: mode === 'live', targets: [...(structures?.keys() ?? []), ...Object.keys(learned)],
      learned, structured, scores: { ...exampleScores, ...scores },
      player_uuid: job?.snapshot.player_uuid, dimension: job?.snapshot.dimension, context_id: job?.snapshot.context_id,
      sample_id: job?.snapshot.sample_id, observation_at_ms: job?.observedAtMs,
      coverage: job?.snapshot.environment_perception.view.coverage
    }, now());
  }

  function isFresh(timestamp) {
    const age = now() - timestamp;
    return Number.isFinite(timestamp) && age >= -1000 && age <= MAX_OBSERVATION_AGE_MS;
  }

  function status() {
    const stale = mode === 'live' && result && !isFresh(result.observedAtMs);
    const processing = active?.generation === generation || Boolean(pending);
    const state = error ? 'unavailable' : processing ? 'processing' : stale ? 'stale'
      : result ? 'ready' : mode === 'off' ? 'idle' : 'waiting';
    return { live: mode === 'live', manualLive, state, skippedSamples, error, result: stale ? null : result ?? null,
      libraryRevision: similarGraphs?.revision ?? null, rankingRevision: similarGraphs?.rankingRevision ?? null,
      graphletRevision: graphletVariants?.rankingRevision ?? null,
      libraryError: graphletVariants?.error || similarGraphs?.error || '',
      recording: lastRecording?.status(active?.recording === lastRecording) ?? null };
  }

  function endRecording(reason) {
    if (!recording) return;
    const ending = recording;
    recording = null;
    ending.end(reason, now());
    if (active?.recording === ending) return;
    const task = ending.finish();
    finalizing.add(task);
    void task.then(() => finalizing.delete(task));
  }

  function updateRecording(reason = 'stopped') {
    const requested = mode === 'once' || mode === 'live' && (manualLive || liveRecorders.size > 0);
    if (requested && !recording && recordingDirectory) {
      recording = createBlobMotifJournal(recordingDirectory, mode, now());
      lastRecording = recording;
    }
    if (!requested) endRecording(reason);
  }

  function invalidate() {
    generation++;
    pending = null;
    result = null;
    spatialFrame = null;
    lastSample = null;
    getTeaching?.()?.invalidate();
    publishGraphlets();
  }

  function disconnect() {
    if (!connection) return;
    const { body, unsubscribe, onDisconnect, timeout } = connection;
    connection = null;
    clearTimeout(timeout);
    unsubscribe();
    body.off('disconnected', onDisconnect);
    body.close();
  }

  function unavailable(message) {
    disconnect();
    invalidate();
    context = null;
    memoryScope++;
    error = message;
    if (mode === 'live') retryTimer = setTimeout(connect, retryMs);
    else {
      mode = 'off';
      endRecording('unavailable');
    }
  }

  function processNext() {
    if (active || !pending) return;
    const job = pending;
    pending = null;
    if (!isFresh(job.observedAtMs)) {
      if (mode === 'once') {
        error = 'The observation expired before analysis could start.';
        mode = 'off';
        endRecording('expired');
      } else skippedSamples++;
      return;
    }
    active = job;
    activeTask = analyzeJob(job);
  }

  async function analyzeJob(job) {
    let endReason = 'analysis_failed';
    try {
      const rules = mode === 'live' ? graphletWiring?.compiled : undefined;
      const teaching = mode === 'live' ? getTeaching?.() : null;
      const graphExclusions = teaching?.exclusions?.();
      const { evidence, graphScores, teachingBlobs, ...analysis } = await processor.analyze(job.snapshot, {
        memoryScope: job.memoryScope, captureEvidence: Boolean(job.recording), graphRules: rules, graphExclusions, captureTeaching: Boolean(teaching)
      });
      const analyzedAtMs = now();
      const frame = { ...analysis, sampleId: job.snapshot.sample_id, contextId: job.snapshot.context_id,
        observedAtMs: job.observedAtMs, dimension: job.snapshot.dimension };
      const published = job.generation === generation && isFresh(job.observedAtMs);
      if (job.generation === generation) {
        if (published) {
          error = '';
          result = frame;
          if (teachingBlobs) teaching?.observe(job.snapshot, teachingBlobs);
          if (mode === 'live' && rules === graphletWiring?.compiled && graphExclusions === teaching?.exclusions?.()) {
            publishGraphlets(job, graphScores);
            const learned = Object.entries(teaching?.definitions() ?? {}).filter(([, value]) => value.mode === 'is');
            const channels = [...new Set([...(rules?.keys() ?? []), ...learned.map(([id]) => id)])];
            const byId = new Map((teachingBlobs ?? []).map(blob => [blob.id, blob.worldCells]));
            const scores = Object.entries(graphScores ?? {}).map(([concept, score]) =>
              ({ concept, activation: score.activation, ids: score.evidenceIds, target: score.target }));
            scores.push(...(teaching?.spatialScores?.() ?? []).filter(score => !rules?.has(score.concept)));
            const cells = new Map();
            for (const { concept, activation, ids, target } of scores) {
              const support = (ids ?? []).flatMap(id => byId.get(id) ?? []);
              for (const { x, z } of support.length ? support : target ? [target] : []) {
                const key = JSON.stringify([concept, x, z]);
                if ((cells.get(key)?.[3] ?? 0) < activation) cells.set(key, [concept, x, z, activation]);
              }
            }
            spatialFrame = { channels, cells: [...cells.values()], observed_at_ms: job.observedAtMs,
              player_uuid: job.snapshot.player_uuid, dimension: job.snapshot.dimension, context_id: job.snapshot.context_id };
          }
        } else if (mode === 'once') error = 'The observation expired before analysis finished.';
        else if (mode === 'live') skippedSamples++;
      }
      endReason = published ? 'completed' : 'not_published';
      if (job.catalog) await Promise.all([similarGraphs?.remember(frame), graphletVariants?.remember(frame)]);
      if (job.recording) {
        const { worldLinks, ...observations } = evidence ?? {};
        const archived = worldLinks ? { ...frame, worldGraph: { ...frame.worldGraph, edges: worldLinks,
          omittedNearLinks: 0, omittedFarLinks: 0 } } : frame;
        await job.recording.append({ analyzedAtMs, published, memoryScope: job.memoryScope, skippedSamples: job.skippedSamples,
          result: archived, evidence: observations });
      }
    } catch {
      if (job.generation === generation) error = 'Could not analyze this perception sample.';
    } finally {
      if (job.generation === generation && mode === 'once') {
        mode = 'off';
        endRecording(endReason);
      }
      if (job.recording?.ending) await job.recording.finish();
      active = null;
      activeTask = null;
      processNext();
    }
  }

  function receive(sample) {
    const nextContext = contextOf(sample);
    if (nextContext !== context) {
      invalidate();
      context = nextContext;
      memoryScope++;
    }
    const observedAtMs = observationAt(sample);
    if (!sample.valid || !sample.environment_perception?.view?.valid) {
      invalidate();
      error = 'Waiting for a valid Andy view.';
      return;
    }
    if (sample.sample_id == null || sample.sample_id === lastSample || !isFresh(observedAtMs)) return;
    error = '';
    lastSample = sample.sample_id;
    clearTimeout(connection?.timeout);
    if (pending) skippedSamples++;
    pending = { snapshot: sample, generation, observedAtMs, memoryScope: mode === 'live' ? memoryScope : undefined,
      recording, catalog: mode === 'once' || manualLive || liveRecorders.size > 0, skippedSamples };
    if (mode === 'once') disconnect();
    void processNext();
  }

  function connect() {
    retryTimer = null;
    const body = makeBody();
    const current = { body, unsubscribe: () => {}, onDisconnect: () => {
      if (connection === current) unavailable('Andy’s perception stream disconnected.');
    } };
    connection = current;
    current.unsubscribe = body.perception.subscribe(sample => {
      if (connection === current) receive(sample);
    }, { replayLatest: false });
    body.on('disconnected', current.onDisconnect);
    current.timeout = setTimeout(() => {
      if (connection === current) unavailable('No fresh Andy view received.');
    }, waitMs);
    void body.connect().then(() => {
      // Connection setup can finish after Live is switched off.
      if (connection !== current) body.close();
    }).catch(() => {
      if (connection === current) unavailable('Andy’s BODY is unavailable.');
      else body.close();
    });
  }

  function setMode(next, reason = 'stopped') {
    clearTimeout(retryTimer);
    disconnect();
    endRecording(reason);
    mode = next;
    const previousResult = result;
    invalidate();
    error = '';
    context = null;
    if (next === 'off') result = previousResult;
    else {
      updateRecording();
      skippedSamples = 0;
      connect();
    }
  }

  return {
    status,
    spatialFrame: () => mode === 'live' && isFresh(spatialFrame?.observed_at_ms) ? spatialFrame : null,
    graphRulesChanged() { publishGraphlets(); },
    teachingChanged() { publishGraphlets(publishedJob, dotterScores); },
    analyze() { if (!closed && mode === 'off') setMode('once'); return status(); },
    setLive(enabled) {
      if (closed) return status();
      manualLive = Boolean(enabled);
      if (manualLive && mode !== 'live') setMode('live');
      else if (!manualLive && liveUsers.size === 0 && mode !== 'off') setMode('off');
      else if (mode === 'live') updateRecording();
      return status();
    },
    acquireLive({ record = true } = {}) {
      if (closed) return () => {};
      const user = Symbol();
      liveUsers.add(user);
      if (record) liveRecorders.add(user);
      if (mode !== 'live') setMode('live');
      else updateRecording();
      return () => {
        if (!liveUsers.delete(user) || closed) return;
        liveRecorders.delete(user);
        if (liveUsers.size === 0 && !manualLive) setMode('off');
        else updateRecording();
      };
    },
    async close() {
      closed = true;
      setMode('off', 'service_closed');
      if (active?.recording) await activeTask;
      await Promise.all(finalizing);
      return processor.close();
    }
  };
}
