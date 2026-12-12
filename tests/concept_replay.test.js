import test from 'node:test';
import assert from 'node:assert/strict';
import { parseConceptLog, createConceptRecording, conceptStateAt, conceptStateAtIndex, advanceConceptState, routePath, demoConceptRecording, conceptRouteTrack, conceptBankAt } from '../tools/graphml-visualizer/public/concept-replay.js';
import { EventEmitter } from 'node:events';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { NativeRunLogger } from '../src/native/run_logger.js';

const row = (event, ms, data = {}, session = 'one', extra = {}) => JSON.stringify({ schema: 'concept_search_event_v1', session_id: session,
  monotonic_nanos: String(9007199254740993000n + BigInt(ms) * 1000000n), timestamp: new Date(1791910800000 + ms).toISOString(), event, data, context: { origin: 'fixture', request_id: 'request' }, ...extra });
const route = (id, parent, name, activation = 1) => ({ id, parent, skill: 'RUN', assessment: { concepts: { [name]: { activation, cost: 12, reason: 'fixture' } } } });
const recording = lines => createConceptRecording([parseConceptLog(lines.join('\n'))]);

test('source timestamps preserve short activations, pruning and reactivation with no timer spacing', () => {
  const r = recording([row('route_assessed', 0, route(1, 0, 'OFFDIRECTION')), row('route_pruned', 50, route(1, 0, 'OFFDIRECTION')), row('route_reactivated', 350, route(1, 0, 'OFFDIRECTION')), row('request_finished', 400)]);
  assert.equal(conceptStateAt(r, 49.999).routes.get('one:1').status, 'assessed');
  assert.equal(conceptStateAt(r, 50).routes.get('one:1').status, 'pruned');
  assert.equal(conceptStateAt(r, 349.999).routes.get('one:1').status, 'pruned');
  assert.equal(conceptStateAt(r, 350).routes.get('one:1').status, 'active');
  assert.deepEqual(r.events.map(e => e.ms), [0, 50, 350, 400]);
});

test('route ancestry preserves coactivation and cannot be confused with actual execution', () => {
  const r = demoConceptRecording(), s = conceptStateAt(r, 5400);
  const { path } = routePath(s, 'demo:9');
  assert.deepEqual(path.map(r => r.localId), [7, 8, 9]);
  assert.equal(path[1].concepts.CAVE.activation, 0.85);
  assert.equal(path[1].concepts.SURFACE.activation, 0.2);
  assert.equal(s.execution, null);
  assert.equal(conceptStateAt(r, 6700).execution.kind, 'execution_motor_called');
  assert.equal(conceptStateAt(r, 7800).execution.kind, 'execution_motor_completed');
});

test('individual event stepping separates simultaneous decisions and seeking restores prior states', () => {
  const r = recording([row('route_assessed', 0, route(1, 0, 'SURFACE')), row('route_pruned', 0, route(1, 0, 'SURFACE')), row('request_finished', 1)]);
  assert.equal(conceptStateAtIndex(r, 0).routes.get('one:1').status, 'assessed');
  assert.equal(conceptStateAtIndex(r, 1).routes.get('one:1').status, 'pruned');
  const state = conceptStateAtIndex(r, 0); advanceConceptState(r, state, 2);
  assert.equal(conceptStateAtIndex(r, 0).routes.get('one:1').status, 'assessed');
});

test('execution snapshots in a precise journal preserve the already recorded branch identity', () => {
  const r = recording([row('route_finalized', 0, route(7, 0, 'CAVE')),
    row('execution_route_finalized', 50, { steps: [{ skill: 'RUN', concepts: { SURFACE: { activation: 1 } } }] }),
    row('request_finished', 100)]);
  const state = conceptStateAt(r, 50);
  assert.equal(state.focus, 'one:7');
  assert.equal(state.routes.size, 1);
  assert.equal(state.routes.get('one:7').concepts.CAVE.activation, 1);
});

test('legacy previews disclose reconstructed timing and never infer pruning from disappearance', () => {
  const snapshot = (ticks, candidates) => JSON.stringify({ schema: 'andy_concept_grow_v1', request_id: 'old', seed: 42, ticks, candidate_states: candidates });
  const log = parseConceptLog([snapshot(0, [{ ...route(1, 0, 'OFFDIRECTION'), state: 'active' }]), snapshot(4, [])].join('\n'));
  const r = createConceptRecording([log]);
  assert.equal(r.events[1].ms, 200);
  assert.match(log.quality, /Reconstructed/);
  assert.equal(conceptStateAt(r, 200).routes.values().next().value.status, 'active');
  assert.throws(() => createConceptRecording([log, log]), /loaded alone/);
});

test('multiple files synchronize via UTC anchors while session IDs isolate branch IDs', () => {
  const a = parseConceptLog(row('route_assessed', 0, route(1, 0, 'SURFACE'), 'a'), 'a');
  const b = parseConceptLog(row('route_assessed', 500, route(1, 0, 'CAVE'), 'b'), 'b');
  const r = createConceptRecording([a, b]);
  assert.deepEqual(r.events.map(e => e.ms), [0, 500]);
  assert.equal(conceptStateAt(r, 499).routes.size, 1);
  assert.equal(conceptStateAt(r, 500).routes.size, 2);
});

test('chain concept records remain separate from live observer values and use recorded UTC timing', () => {
  const activation = '[CONCEPT_ACTIVATION] ' + JSON.stringify({ schema: 'andy_concept_activation_v2', at: '2026-10-13T17:00:00.000Z', values: { SURFACE: 0.8 } });
  const planner = '[CONCEPT_PATH] ' + JSON.stringify({ received_at: '2026-10-13T17:00:00.050Z', source_nanos: '123456789', chain_id: 'portal', payload: { schema: 'andy_concept_grow_v1', ticks: 2, candidate_states: [{ ...route(1, 0, 'CAVE'), state: 'active' }] } });
  const log = parseConceptLog(activation + '\n' + planner); const r = createConceptRecording([log]);
  const state = conceptStateAt(r, 50);
  assert.equal(state.live.SURFACE.activation, 0.8);
  assert.equal([...state.routes.values()][0].concepts.CAVE.activation, 1);
  assert.equal(state.context.chain, 'portal');
  assert.equal(r.events[1].ms, 50);
});

test('dropped records, malformed JSON, and backwards clocks are explicit', () => {
  const r = recording([row('route_assessed', 0, route(1, 0, 'CAVE')), row('request_finished', 50, {}, 'one', { dropped_before: 7 })]);
  assert.match(r.warnings.join(), /7 search events/);
  assert.throws(() => parseConceptLog('{bad'), /Invalid JSON/);
  assert.throws(() => parseConceptLog([row('request_started', 50), row('request_finished', 0)].join('\n')), /backwards/);
  assert.throws(() => parseConceptLog('[ticks] no concept timing'), /No timed concept/);
});

test('checkpoint count stays bounded for larger journals and seeking is deterministic', () => {
  const rows = Array.from({ length: 5000 }, (_, i) => row('route_assessed', i, route(i + 1, i, 'SURFACE')));
  const r = recording(rows);
  assert.ok(r.checkpoints.length <= 16);
  assert.equal(conceptStateAt(r, 4000).routes.size, 4001);
  assert.equal(conceptStateAt(r, 1000).routes.size, 1001);
});

test('chain logger records planner context and removes both event listeners on detach', () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'concept-replay-logger-'));
  try {
    const logger = new NativeRunLogger({ rootDir: directory, label: 'fixture' }), body = new EventEmitter();
    logger.chainId = 'portal'; logger.beginNode('find water', '!collect'); logger.attachBodyTelemetry(body);
    body.emit('planner.conceptgrow', { schema: 'andy_concept_grow_v1', state: 'growing' }, { source_nanos: '123' });
    const text = readFileSync(logger.debugLogPath, 'utf8');
    assert.match(text, /\[CONCEPT_PATH\].*"chain_id":"portal".*"node":"find water"/);
    logger.detachBodyTelemetry();
    assert.equal(body.listenerCount('planner.conceptgrow'), 0); assert.equal(body.listenerCount('planner.conceptplan'), 0);
  } finally { rmSync(directory, { recursive: true, force: true }); }
});

test('default route uses finalization, never a later provisional winner or an unrelated assessment', () => {
  const r = recording([row('route_assessed', 0, route(7, 0, 'SURFACE')), row('route_finalized', 50, route(7, 0, 'SURFACE')),
    row('route_selected', 100, route(9, 0, 'CAVE')), row('route_assessed', 150, route(20, 0, 'OFFDIRECTION')), row('request_finished', 200)]);
  assert.equal(r.defaultRoute, 'one:7');
  assert.equal(r.routeOptions.find(r => r.id === 'one:7').finalSelected, true);
  assert.equal(r.routeOptions.find(r => r.id === 'one:9').finalSelected, false);
  const frame = conceptBankAt(conceptRouteTrack(r, r.defaultRoute), 150);
  assert.equal(frame.concepts.SURFACE.activation, 1); assert.equal(frame.concepts.OFFDIRECTION, undefined);
});

test('a log without finalization has no implicit default; alternatives can still be inspected', () => {
  const r = recording([row('route_assessed', 0, route(4, 0, 'CAVE')), row('route_selected', 50, route(4, 0, 'CAVE'))]);
  assert.equal(r.defaultRoute, null);
  assert.equal(conceptRouteTrack(r, 'one:4').frames.length, 1);
});

test('bank follows only the winning ancestry and coactivation, while other paths are selectable', () => {
  const r = demoConceptRecording(), track = conceptRouteTrack(r, r.defaultRoute);
  assert.equal(r.defaultRoute, 'demo:9');
  assert.equal(track.start, 2400);
  assert.equal(conceptBankAt(track, 3000).concepts.SURFACE.activation, 0.95);
  assert.equal(conceptBankAt(track, 3400).concepts.CAVE.activation, 0.85);
  assert.equal(conceptBankAt(track, 3400).concepts.SURFACE.activation, 0.2);
  assert.equal(conceptBankAt(track, 4400).skill, 'DIG_SIDE');
  assert.equal(track.frames.some(f => f.event.data.id === 1), false);
  const alternative = conceptRouteTrack(r, 'demo:1');
  assert.equal(conceptBankAt(alternative, 1399).active.OFFDIRECTION, true);
  assert.equal(conceptBankAt(alternative, 1400).inactive, true);
});

test('within-phase timestamped values take precedence over later aggregate summaries', () => {
  const r = recording([row('route_concept_update', 0, route(7, 0, 'SURFACE', 0.3)), row('route_concept_update', 50, route(7, 0, 'SURFACE', 0.9)),
    row('route_assessed', 100, route(7, 0, 'SURFACE', 0.6)), row('route_finalized', 150, route(7, 0, 'SURFACE', 0.6)), row('request_finished', 200)]);
  const track = conceptRouteTrack(r, r.defaultRoute);
  assert.equal(conceptBankAt(track, 49).concepts.SURFACE.activation, 0.3);
  assert.equal(conceptBankAt(track, 50).concepts.SURFACE.activation, 0.9);
  assert.equal(conceptBankAt(track, 175).concepts.SURFACE.activation, 0.9);
});

test('bank latches onset/off thresholds without leaking activation from other phases', () => {
  const r = recording([row('route_concept_update', 0, route(7, 0, 'SURFACE', 0.19)), row('route_concept_update', 50, route(7, 0, 'SURFACE', 0.2)),
    row('route_concept_update', 100, route(7, 0, 'SURFACE', 0.15)), row('route_concept_update', 150, route(7, 0, 'SURFACE', 0.1)), row('route_finalized', 200, route(7, 0, 'SURFACE', 0.1))]);
  const track = conceptRouteTrack(r, r.defaultRoute);
  assert.equal(conceptBankAt(track, 0).active.SURFACE, false);
  assert.equal(conceptBankAt(track, 50).active.SURFACE, true);
  assert.equal(conceptBankAt(track, 100).active.SURFACE, true);
  assert.equal(conceptBankAt(track, 150).active.SURFACE, false);
});

test('snapshot paths keep distinct identities and simultaneous spatial phases retain their timestamp', () => {
  const step = (skill, from, to, name) => ({ skill, from: { x: from, y: 63, z: 0 }, to: { x: to, y: 63, z: 0 }, concepts: { [name]: { activation: 1 } } });
  const first = step('RUN', 0, 4, 'SURFACE'), second = step('DIG_SIDE', 4, 8, 'CAVE'), other = step('RUN', 0, -4, 'OFFDIRECTION');
  const snapshot = (ticks, steps, state = 'growing') => JSON.stringify({ schema: 'andy_concept_grow_v1', request_id: 'old', seed: 42, ticks, state, steps });
  const r = createConceptRecording([parseConceptLog([snapshot(0, [first]), snapshot(4, [first, second], 'preview'), snapshot(8, [other])].join('\n'))]);
  const track = conceptRouteTrack(r, r.defaultRoute);
  assert.deepEqual(track.frames.map(f => f.ms), [0, 200]);
  assert.equal(conceptBankAt(track, 400).concepts.OFFDIRECTION, undefined);
  assert.equal(track.path.length, 2);
  const simultaneous = createConceptRecording([parseConceptLog(snapshot(0, [first, second], 'preview'))]);
  const t = conceptRouteTrack(simultaneous, simultaneous.defaultRoute);
  assert.deepEqual(t.frames.map(f => f.ms), [0, 0]);
  assert.equal(conceptBankAt(t, 0, 0).skill, 'RUN'); assert.equal(conceptBankAt(t, 0, 1).skill, 'DIG_SIDE');
});

test('later failed replans keep the last finalized route explicitly qualified', () => {
  const r = recording([row('route_assessed', 0, route(7, 0, 'SURFACE'), 'pass1'), row('route_finalized', 50, route(7, 0, 'SURFACE'), 'pass1'),
    row('route_assessed', 100, route(1, 0, 'CAVE'), 'pass2'), row('search_finished', 150, { state: 'terrain_changed' }, 'pass2')]);
  assert.equal(r.defaultRoute, 'pass1:7');
  assert.match(r.warnings.join(), /earlier pass/);
});

test('legacy alternative candidates replay their own sampled vectors and explicit prune state', () => {
  const snapshot = (ticks, state) => JSON.stringify({ schema: 'andy_concept_grow_v1', request_id: 'old', seed: 42, ticks,
    candidate_states: [{ ...route(4, 0, 'OFFDIRECTION'), state }] });
  const r = createConceptRecording([parseConceptLog([snapshot(0, 'active'), snapshot(4, 'pruned')].join('\n'))]);
  const track = conceptRouteTrack(r, r.routeOptions[0].id);
  assert.equal(track.frames.length, 2);
  assert.equal(conceptBankAt(track, 100).concepts.OFFDIRECTION.activation, 1);
  assert.equal(conceptBankAt(track, 100).inactive, false);
  assert.equal(conceptBankAt(track, 200).inactive, true);
});
