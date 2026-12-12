import { upperBound } from './motor-replay.js';

const statuses = { route_concept_update: 'assessed', route_assessed: 'assessed', route_restored: 'restored', route_retained: 'active', route_pruned: 'pruned', route_rejected: 'rejected', route_discarded: 'discarded', route_reactivated: 'active', route_selected: 'selected', route_finalized: 'finalized' };
const terminal = /request_finished|approach_finished|search_finished/;
const finite = value => Number.isFinite(Number(value)) ? Number(value) : 0;
export const conceptValues = value => Object.fromEntries(Object.entries(value || {}).map(([name, data]) => {
  const assessment = typeof data === 'number' ? { activation: data } : data || {};
  return [name, { ...assessment, activation: Math.max(0, Math.min(1, finite(assessment.activation))) }];
}));

function parseJson(line, number) {
  try { return JSON.parse(line.replace(/("(?:monotonic_nanos|source_nanos)"\s*:\s*)(-?\d+)/g, '$1"$2"')); }
  catch { throw new Error(`Invalid JSON on line ${number}. Finish writing the log and try again.`); }
}

export function parseConceptLog(text, filename = 'Concept log') {
  const events = [], warnings = new Set();
  let nanoOrigin = null, epochOrigin = null, tickOrigin = null, clock = null, dropped = 0;
  let defaultSession = filename, context = {}, legacy = false;
  const legacySessions = new Map();
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim(); if (!line) continue;
    let row, forced = '';
    if (line.startsWith('{')) row = parseJson(line, i + 1);
    else if (line.startsWith('[CONCEPT_PATH] ')) row = parseJson(line.slice(15), i + 1);
    else if (line.startsWith('[CONCEPT_ACTIVATION] ')) { row = parseJson(line.slice(21), i + 1); forced = 'live_concepts'; }
    else if (line.startsWith('[STATUS] ') && /planner\.concept/.test(line)) {
      const match = line.match(/payload=(".*")$/);
      if (!match) continue;
      row = parseJson(JSON.parse(match[1]), i + 1);
    } else continue;

    const newEvent = row.schema === 'concept_search_event_v1';
    const payload = row.payload || row.detail || row;
    const supported = newEvent || forced || /^andy_concept_(grow|plan|activation)/.test(payload.schema || '') || row.trial || row.event === 'approach_query';
    if (!supported) continue;
    const timestamp = row.timestamp || row.received_at || payload.timestamp || payload.at || payload.utc;
    const nanos = row.monotonic_nanos ?? row.source_nanos ?? payload.monotonic_nanos;
    let ms;
    if (nanos !== undefined && nanos !== null && (newEvent || !timestamp || row.monotonic_nanos !== undefined)) {
      let value;
      try { value = BigInt(nanos); } catch { throw new Error(`Invalid source timestamp on line ${i + 1}.`); }
      if (nanoOrigin === null) nanoOrigin = value;
      ms = Number(value - nanoOrigin) / 1e6;
      if (clock && clock !== 'monotonic') throw new Error('Mixed timing formats in one file. Load its dedicated concept journal instead.');
      clock = 'monotonic';
      if (epochOrigin === null && timestamp) epochOrigin = Date.parse(timestamp) - ms;
    } else if (timestamp && Number.isFinite(Date.parse(timestamp))) {
      const epoch = Date.parse(timestamp);
      if (epochOrigin === null) epochOrigin = epoch;
      ms = epoch - epochOrigin;
      if (clock === 'monotonic') throw new Error('Missing monotonic timestamp in a timed journal.');
      clock = 'wall';
    } else if (Number.isFinite(payload.ticks)) {
      if (clock === 'wall') continue;
      if (tickOrigin === null) tickOrigin = payload.ticks;
      ms = (payload.ticks - tickOrigin) * 50;
      if (clock && clock !== 'ticks') throw new Error('A snapshot lacks timestamps. Load it separately.');
      clock = 'ticks'; warnings.add('Older preview: time reconstructed at 20 search ticks/s; stalls and events between snapshots are unavailable.');
    } else {
      // Untimed acknowledgements provide no activation timing. Do not invent pauses.
      continue;
    }
    if (!Number.isFinite(ms) || ms < 0 || (events.length && ms < events.at(-1).ms)) throw new Error('Time moves backwards. Load a single ordered recording per file.');
    dropped += finite(row.dropped_before);
    if (newEvent) {
      context = row.context || context; defaultSession = row.session_id || defaultSession;
      events.push({ ms, kind: row.event, session: defaultSession, data: row.data || {}, context, filename, seq: row.seq, searchTick: row.search_tick, precise: true });
    } else if (forced || payload.schema?.startsWith('andy_concept_activation')) {
      const groups = Object.fromEntries((payload.catalog || []).map(d=>[d.id,d.group || 'observed']));
      const concepts = conceptValues(Object.fromEntries(Object.entries(payload.values || {}).map(([name,value])=>[name,{
        ...(payload.assessments?.[name] || {}),activation:value,group:groups[name] || 'observed',
        available:payload.concept_observations?.[name]?.valid ?? true,
      }])));
      events.push({ ms, kind: 'live_concepts', session: `${filename}:live:${payload.context_id ?? ''}`,
        data:{concepts,reason:'Recorded observed and internal concepts'},
        context:{origin:'live_body_concepts',chain:row.chain_id,player_uuid:payload.player_uuid,dimension:payload.dimension},filename });
      warnings.add('Live BODY concepts are displayed separately from hypothetical route assessments.');
    } else {
      legacy = true;
      const duty = payload.request_id || row.duty_id || row.chain_id || 'preview';
      const session = payload.seed !== undefined ? `${filename}:${duty}:${payload.seed}` : legacySessions.get(duty) || `${filename}:${duty}`;
      legacySessions.set(duty, session);
      events.push({ ms, kind: row.event || 'snapshot', session, data: payload,
        context: { origin: row.trial || (payload.schema === 'andy_concept_plan_v1' ? 'conceptplan_preview' : 'conceptgrow_snapshot'), request_id: payload.request_id || row.duty_id, chain: row.chain_id, command: row.command, node: row.node, resource: row.resource }, filename });
    }
  }
  if (!events.length) throw new Error('No timed concept search or activation records found. Load a concept-search JSONL, conceptgrow preview/navigation journal, or chain debug log containing concept records.');
  if (legacy) warnings.add('Snapshot coverage: branches born and pruned between snapshots may be absent. Spatial route steps are not timed motor execution.');
  if (dropped) warnings.add(`${dropped} search events were dropped by the bounded recorder; this replay is incomplete.`);
  if (clock === 'wall') warnings.add('Uses recorded UTC timestamps; wall-clock adjustments cannot be corrected.');
  const complete = events.some(event => terminal.test(event.kind) || ['preview', 'succeeded', 'failed', 'cancelled', 'unavailable', 'search_limit', 'terrain_changed'].includes(event.data.state));
  if (!complete) warnings.add('No terminal state recorded; the replay stops at the last available event.');
  return { events, warnings: [...warnings], clock, epoch: epochOrigin, filename, legacy,
    quality: events.every(event => event.kind === 'live_concepts') ? 'Live concept observations' : clock === 'ticks' ? 'Reconstructed timing' : legacy ? 'Timed snapshots' : 'Timestamped search events', complete };
}

function reduce(state, event, index) {
  const data = event.data, prefix = `${event.session}:`;
  state.last = event; state.index = index;
  state.context = event.context;
  if (event.kind === 'request_started') state.context = event.context;
  if (statuses[event.kind] && data.id !== undefined) {
    const id = prefix + data.id, previous = state.routes.get(id);
    state.routes.set(id, { ...previous, ...data, id, localId: data.id, parent: data.parent ? prefix + data.parent : null,
      session: event.session, concepts: conceptValues(data.assessment?.concepts), status: statuses[event.kind], changedAt: event.ms, eventKind: event.kind });
    state.focus = id;
    if (event.kind === 'route_selected' || event.kind === 'route_finalized') state.selected.set(event.session, id);
    if (event.kind === 'route_finalized') state.finalized.set(event.session, { id, index });
  } else if (event.kind === 'live_concepts') {
    state.live = data.concepts; state.context = event.context;
  } else if (!event.precise && (data.candidate_states || data.steps || data.nodes)) {
    state.context = event.context;
    for (const route of data.candidate_states || []) {
      const id = prefix + route.id;
      state.routes.set(id, { ...route, id, localId: route.id, parent: route.parent ? prefix + route.parent : null,
        session: event.session, concepts: conceptValues(route.assessment?.concepts), status: route.state || 'sampled', changedAt: event.ms });
    }
    // The snapshot's selected path has explicit spatial ordering but no time per step.
    if (data.steps?.length) {
      let parent = null;
      const ids = [];
      const coord = point => point ? [point.x, point.y, point.z] : null;
      const signature = prefix + JSON.stringify(data.steps.map((step, i) => [step.skill, step.command, coord(step.from || data.nodes?.[i]), coord(step.to || data.nodes?.[i + 1])]));
      if (!state.pathIdentities.has(signature)) state.pathIdentities.set(signature, state.pathIdentities.size + 1);
      const pathId = state.pathIdentities.get(signature);
      data.steps.forEach((step, i) => {
        const id = `${prefix}snapshot-${pathId}-step-${i}`; ids.push(id);
        const concepts = step.concepts || Object.fromEntries(['SURFACE', 'CAVE'].map(name => [name, { activation: data.nodes?.[i + 1]?.[name] ?? 0, reason: 'endpoint evidence' }]));
        state.routes.set(id, { ...step, id, localId: `step ${i + 1}`, parent, session: event.session, concepts: conceptValues(concepts),
          pathLabel: `Path ${pathId}`, from: step.from || data.nodes?.[i], to: step.to || data.nodes?.[i + 1],
          status: /route_finalized/.test(event.kind) || data.state === 'preview' ? 'finalized' : 'sampled', changedAt: event.ms,
          reason: 'Snapshot path; steps have spatial order, not execution timestamps', snapshot: true });
        parent = id;
      });
      state.focus = ids.at(-1); state.selected.set(event.session, state.focus);
      if (/route_finalized/.test(event.kind) || data.state === 'preview') state.finalized.set(event.session, { id: state.focus, index });
    } else if (data.candidate_states?.length) state.focus = prefix + data.candidate_states[0].id;
  }
  if (/motor_requested|motor_called|motor_completed|approach_finished|execution_fallback/.test(event.kind)) {
    state.execution = { ...data, kind: event.kind, session: event.session, ms: event.ms };
  }
  if (event.kind === 'search_finished' && data.route_id !== undefined) state.focus = prefix + data.route_id;
  return state;
}
const blank = () => ({ routes: new Map(), selected: new Map(), finalized: new Map(), pathIdentities: new Map(), focus: null, last: null, execution: null, live: null, index: -1, context: {} });
const clone = state => ({ ...state, routes: new Map(state.routes), selected: new Map(state.selected), finalized: new Map(state.finalized), pathIdentities: new Map(state.pathIdentities) });

export function createConceptRecording(logs) {
  if (!logs.length) throw new Error('Choose at least one log.');
  if (logs.length > 1 && logs.some(log => log.epoch === null || log.clock === 'ticks')) throw new Error('An older untimestamped preview must be loaded alone; it cannot be synchronized to another file.');
  const epoch = Math.min(...logs.map(log => log.epoch ?? 0));
  const events = logs.flatMap(log => log.events.map(event => ({ ...event, ms: event.ms + (logs.length > 1 ? log.epoch - epoch : 0) }))).sort((a, b) => a.ms - b.ms);
  // Retain bounded checkpoints for seek: never rebuild every prior event per animation frame.
  const checkpoints = []; let state = blank();
  const checkpointStride = Math.max(256, Math.ceil(events.length / 16));
  events.forEach((event, i) => { reduce(state, event, i); if (i % checkpointStride === 0) checkpoints.push({ index: i, state: clone(state) }); });
  const names = new Set(); state.routes.forEach(route => Object.keys(route.concepts).forEach(name => names.add(name)));
  for(const event of events)if(event.kind==='live_concepts')Object.keys(event.data.concepts).forEach(name=>names.add(name));
  const conceptGroups=Object.fromEntries(events.flatMap(event=>Object.entries(event.data.concepts || {}).map(([name,value])=>[name,value.group || 'observed'])));
  const result = { conceptGroups, events, duration: Math.max(1, events.at(-1).ms), checkpoints, checkpointStride, conceptNames: [...names],
    warnings: [...new Set(logs.flatMap(log => log.warnings))], quality: logs.length > 1 ? 'Synchronized recordings' : logs[0].quality,
    filenames: logs.map(log => log.filename), routeCount: state.routes.size, finalState: state, trackCache: new Map() };
  result.routeOptions = buildRouteOptions(result);
  result.defaultRoute = result.routeOptions.find(route => route.finalSelected)?.id || result.routeOptions.find(route=>route.live)?.id || null;
  const finalChoice = result.routeOptions.find(route => route.id === result.defaultRoute);
  const latestPlanning = events.filter(event => event.kind.startsWith('route_') || event.kind === 'search_finished' || event.data.steps).at(-1);
  if (finalChoice && latestPlanning && latestPlanning.session !== finalChoice.session)
    result.warnings.push('The latest planning pass has no finalized route; the default is the last explicitly finalized route from an earlier pass.');
  return result;
}

export function conceptStateAt(recording, ms) {
  const end = upperBound(recording.events, ms) - 1;
  return conceptStateAtIndex(recording, end);
}

export function conceptStateAtIndex(recording, end) {
  end = Math.min(recording.events.length - 1, end);
  if (end < 0) return blank();
  const checkpoint = recording.checkpoints[Math.floor(end / recording.checkpointStride)];
  const state = clone(checkpoint.state);
  for (let i = checkpoint.index + 1; i <= end; i++) reduce(state, recording.events[i], i);
  return state;
}

export function advanceConceptState(recording, state, index) {
  if (!state || index < state.index) return conceptStateAtIndex(recording, index);
  for (let i = state.index + 1; i <= index; i++) reduce(state, recording.events[i], i);
  return state;
}

export function routePath(state, id) {
  const path = [], seen = new Set();
  while (id && !seen.has(id)) {
    seen.add(id); const route = state.routes.get(id); if (!route) break;
    path.unshift(route); id = route.parent;
  }
  return { path, missingPrefix: !!id };
}

function buildRouteOptions(recording) {
  const state = recording.finalState;
  const finals = new Map([...state.finalized.values()].map(value => [value.id, value.index]));
  const latestFinalIndex = [...finals.values()].reduce((latest, index) => Math.max(latest, index), -1);
  const parents = new Set([...state.routes.values()].map(route => route.parent).filter(Boolean));
  const options = [...state.routes.values()].filter(route => route.skill || finals.has(route.id)).map(route => ({
    ...route, finalSelected: finals.has(route.id), finalizedIndex: finals.get(route.id) ?? -1,
    defaultFinal: finals.get(route.id) === latestFinalIndex,
    label: `${route.snapshot ? route.pathLabel || 'Snapshot path' : `Route ${route.localId}`} — ${finals.has(route.id) ? 'Final selected' : route.status === 'selected' ? 'Provisional winner' : route.status === 'finalized' ? 'Superseded final' : route.status}`,
  }));
  options.sort((a, b) => Number(b.finalSelected) - Number(a.finalSelected) || b.finalizedIndex - a.finalizedIndex || b.changedAt - a.changedAt);
  const snapshots = new Set();
  const liveSessions = new Map();
  for(const event of recording.events)if(event.kind==='live_concepts')liveSessions.set(event.session,event);
  options.push(...[...liveSessions].reverse().map(([session,event])=>({id:`live:${session}`,session,live:true,concepts:event.data.concepts,
    status:'recorded',finalSelected:false,label:'Observed / internal activation stream'})));
  return options.filter(route => {
    if (!route.snapshot) return true;
    // A snapshot route is one choice, rather than one option for every phase.
    const stem = route.id.replace(/-step-\d+$/, '');
    if (snapshots.has(stem)) return false;
    if (parents.has(route.id)) return false;
    snapshots.add(stem); return true;
  });
}

// A fixed bank replays the chosen route's assessments; other branches cannot change its lights.
export function conceptRouteTrack(recording, id) {
  if (recording.trackCache.has(id)) return recording.trackCache.get(id);
  const selected = recording.routeOptions.find(route => route.id === id);
  if (!selected) return null;
  if(selected.live) {
    let active={};
    const frames=recording.events.flatMap((event,index)=>{
      if(event.kind!=='live_concepts'||event.session!==selected.session)return [];
      active=Object.fromEntries(recording.conceptNames.map(name=>{const v=event.data.concepts[name];return [name,v?.available!==false && (v?.activation>=.2 || v?.activation>.1 && active[name]) || false];}));
      return [{ms:event.ms,index,event,concepts:event.data.concepts,active:{...active},phaseId:null,skill:'',searchTick:null,inactive:false}];
    });
    const track={id,selected,path:[],frames,phaseTimes:new Map(),execution:[],missingPrefix:false,start:frames[0]?.ms ?? 0,end:recording.duration,warnings:[]};
    recording.trackCache.set(id,track);return track;
  }
  const { path, missingPrefix } = routePath(recording.finalState, id), ids = new Set(path.map(route => route.id));
  const frames = [], phaseTimes = new Map();
  const timedBranches = new Set(recording.events.filter(event => event.kind === 'route_concept_update').map(event => `${event.session}:${event.data.id}`));
  const coord = point => point ? [point.x, point.y, point.z] : null;
  const edgeKey = (step, nodes, i) => JSON.stringify([step.skill, step.command, coord(step.from || nodes?.[i]), coord(step.to || nodes?.[i + 1])]);
  const snapshotValues = new Map();
  let concepts = {}, active = {}, phaseId = null, skill = '', searchTick = null;
  const latch = vector => Object.fromEntries(recording.conceptNames.map(name => {
    const value = vector[name]?.activation || 0;
    return [name, value >= 0.2 ? true : value <= 0.1 ? false : active[name] || false];
  }));
  const push = (event, index, patch = {}) => {
    frames.push({ ms: event.ms, index, event, concepts, active: { ...active }, phaseId, skill, searchTick: event.searchTick ?? searchTick, inactive: false, ...patch });
  };
  recording.events.forEach((event, index) => {
    const branch = `${event.session}:${event.data.id}`;
    if (!selected.snapshot && !event.precise && event.session === selected.session && event.data.candidate_states) {
      const candidates = new Map(event.data.candidate_states.map(candidate => [`${event.session}:${candidate.id}`, candidate]));
      for (const phase of path) {
        const candidate = candidates.get(phase.id);
        if (!candidate?.assessment?.concepts) continue;
        const vector = conceptValues(candidate.assessment.concepts), signature = JSON.stringify([vector, candidate.state]);
        if (snapshotValues.get(phase.id) === signature) continue;
        snapshotValues.set(phase.id, signature);
        concepts = vector; phaseId = phase.id; skill = candidate.skill || ''; searchTick = event.data.ticks ?? null;
        active = latch(concepts);
        if (!phaseTimes.has(phaseId)) phaseTimes.set(phaseId, { ms: event.ms, frame: frames.length });
        const inactive = ['pruned', 'rejected', 'discarded', 'reserve'].includes(candidate.state);
        push(event, index, { inactive, active: inactive ? {} : { ...active } });
      }
    }
    if (!selected.snapshot && ids.has(branch)) {
      const assessment = event.data.assessment?.concepts;
      const sample = event.kind === 'route_concept_update' || (!timedBranches.has(branch) && ['route_assessed', 'route_restored'].includes(event.kind));
      if (sample && assessment) {
        concepts = conceptValues(assessment); phaseId = branch; skill = event.data.skill || ''; searchTick = event.searchTick ?? null;
        active = latch(concepts);
        if (!phaseTimes.has(branch)) phaseTimes.set(branch, { ms: event.ms, frame: frames.length });
        push(event, index);
      } else if (['route_pruned', 'route_rejected', 'route_discarded'].includes(event.kind) && phaseId === branch) {
        push(event, index, { inactive: true, active: {} });
      } else if (event.kind === 'route_reactivated' && phaseId === branch) push(event, index);
      else if (event.kind === 'route_finalized' && frames.length) push(event, index);
    }
    if (selected.snapshot && event.session === selected.session && event.data.steps?.length && !event.precise) {
      for (let i = 0; i < Math.min(path.length, event.data.steps.length); i++) {
        const step = event.data.steps[i];
        if (edgeKey(step, event.data.nodes, i) !== edgeKey(path[i])) break;
        const vector = conceptValues(step.concepts || path[i].concepts), signature = JSON.stringify(vector);
        if (snapshotValues.get(path[i].id) === signature) continue;
        snapshotValues.set(path[i].id, signature);
        concepts = vector; phaseId = path[i].id; skill = step.skill || ''; searchTick = event.data.ticks ?? null;
        active = latch(concepts);
        if (!phaseTimes.has(phaseId)) phaseTimes.set(phaseId, { ms: event.ms, frame: frames.length });
        // Spatial phases from the same snapshot share its time. Event stepping can
        // inspect them individually, but playback never invents intervals between them.
        push(event, index, { spatialOnly: true });
      }
    }
  });
  const execution = recording.events.filter(event => event.session === selected.session && /motor_requested|motor_called|motor_completed|approach_finished|execution_fallback/.test(event.kind));
  const track = { id, selected, path, frames, phaseTimes, execution, missingPrefix,
    start: frames[0]?.ms ?? 0, end: recording.duration,
    warnings: selected.snapshot ? ['Spatial phases share their snapshot timestamp when first recorded. No within-snapshot timing is available; step samples to inspect simultaneous phases.']
      : path.some(route => route.skill && !timedBranches.has(route.id)) ? ['Some phases have only timed aggregate assessments; individual within-phase updates were not recorded.'] : [] };
  if (recording.trackCache.size >= 8) recording.trackCache.delete(recording.trackCache.keys().next().value);
  recording.trackCache.set(id, track); return track;
}

export function conceptBankAt(track, ms, frameIndex = null) {
  const index = frameIndex ?? upperBound(track.frames, ms) - 1;
  return index < 0 ? { concepts: {}, active: {}, phaseId: null, skill: '', inactive: true, index: -1 }
    : { ...track.frames[index], frameIndex: index };
}

export function demoConceptRecording() {
  const context = { origin: 'Synthetic concept search', request_id: 'demo', planner: 'conceptgrow' };
  const route = (id, parent, skill, concepts, reason = '') => ({ id, parent, skill, reason, assessment: { concepts: Object.fromEntries(Object.entries(concepts).map(([name, activation]) => [name, { activation, reason: 'Synthetic example', cost: name === 'OFFDIRECTION' ? 24 : 0 }])) } });
  const rows = [
    [0, 'request_started', {}], [400, 'route_assessed', route(1, 0, 'RUN', { OFFDIRECTION: 1, SURFACE: 0.7 })],
    [1400, 'route_pruned', route(1, 0, 'RUN', { OFFDIRECTION: 1, SURFACE: 0.7 }, 'Off-direction cost; reserve retained')],
    [2400, 'route_assessed', route(7, 0, 'RUN', { SURFACE: 0.95 })],
    [3400, 'route_assessed', route(8, 7, 'RUN', { SURFACE: 0.2, CAVE: 0.85 })],
    [4400, 'route_assessed', route(9, 8, 'DIG_SIDE', { CAVE: 0.9, DIGSIDE: 1 })],
    [5400, 'route_selected', route(9, 8, 'DIG_SIDE', { CAVE: 0.9, DIGSIDE: 1 }, 'Best goal candidate')],
    [6100, 'route_finalized', route(9, 8, 'DIG_SIDE', { CAVE: 0.9, DIGSIDE: 1 }, 'Finalized hypothetical route')],
    [6700, 'execution_motor_called', { waypoint: 2, skill: 'DIG_SIDE', command: 'Synthetic motor call' }],
    [7800, 'execution_motor_completed', { waypoint: 2 }], [8200, 'request_finished', {}],
  ].map(([ms, event, data], seq) => JSON.stringify({ schema: 'concept_search_event_v1', session_id: 'demo', seq, monotonic_nanos: String(ms * 1000000), timestamp: new Date(1791910800000 + ms).toISOString(), event, context, data }));
  const log = parseConceptLog(rows.join('\n'), 'Synthetic route pruning and selection');
  log.quality = 'Synthetic demo'; log.warnings = ['Generated route 1 pruning and route 7 → SURFACE → CAVE → DIG_SIDE sequence. No gameplay or planner success is implied.'];
  return createConceptRecording([log]);
}
