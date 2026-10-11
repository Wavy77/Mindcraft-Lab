import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMotorLog, frameAt, ReplayClock, demoRecording, tickAt, timeAtTick } from '../tools/graphml-visualizer/public/motor-replay.js';

const jsonl = rows => rows.map(row => JSON.stringify(row)).join('\n');
const frame = (ms, tick, motor) => ({ type: 'motor.applied', monotonic_nanos: String(9007199254740993000n + BigInt(ms) * 1000000n), client_tick: tick, motor });

test('preserves one-tick pulses and simultaneous keys with nanoseconds beyond safe integers', () => {
  const r = parseMotorLog(jsonl([frame(0, 20, {}), frame(50, 21, { jump: true, use: true }), frame(100, 22, {}), frame(150, 23, {})]));
  assert.equal(frameAt(r, 49.999).motor.jump, false);
  assert.equal(frameAt(r, 50).motor.jump, true);
  assert.equal(frameAt(r, 99.999).motor.use, true);
  assert.equal(frameAt(r, 100).motor.jump, false);
  assert.deepEqual(r.intervals.jump, [{ start: 50, end: 100 }]);
  assert.equal(tickAt(r, 50), 21);
  assert.equal(timeAtTick(r, 22), 100);
});

test('uses timestamp gaps for slow ticks and explicitly closes unfinished holds', () => {
  const r = parseMotorLog(jsonl([frame(0, 40, { jump: true }), frame(350, 41, { jump: true })]));
  assert.equal(frameAt(r, 300).motor.jump, true);
  assert.equal(frameAt(r, 350).motor.jump, false);
  assert.match(r.warnings.join(), /Unfinished/);
  assert.equal(timeAtTick(r, 41), 350);
});

test('tick stepping prioritizes applied-input timestamps over later pose samples in the same tick', () => {
  const pose = { ...frame(55, 21, {}), type: 'body.pose' };
  delete pose.motor;
  const r = parseMotorLog(jsonl([frame(0, 20, {}), frame(50, 21, { jump: true }), pose, frame(100, 22, {})]));
  assert.equal(timeAtTick(r, 21), 50);
  assert.equal(tickAt(r, 50), 21);
});

test('learning journal displays applied controls, never requested controls, and flags lost records', () => {
  const event = (type, ms, client_tick, data, extra = {}) => ({ schema: 'online_learning_event_v1', session_id: 'one', type, monotonic_nanos: String(ms * 1000000), client_tick, data, ...extra });
  const r = parseMotorLog(jsonl([
    event('session_started', 0, 0, { algorithm: 'adaptive_towerup' }),
    event('action_requested', 10, 100, { input: { jump: true } }),
    event('action_applied', 11, 100, { input: { use: true }, source: 'AUTONOMOUS', policy_revision: 2 }),
    event('action_applied', 61, 101, { input: {} }, { dropped_before: 3 }),
    event('session_finished', 70, 101, {}),
  ]));
  assert.equal(frameAt(r, 10).motor.jump, false);
  assert.equal(frameAt(r, 20).motor.jump, false);
  assert.equal(frameAt(r, 20).motor.use, true);
  assert.equal(frameAt(r, 20).context.policy_revision, 2);
  assert.equal(r.complete, true);
  assert.match(r.warnings.join(), /3 dropped/);
  assert.equal(r.command, 'adaptive_towerup');
});

test('old hold logs reconstruct start ticks, merge overlapping keys and state their timing limitation', () => {
  const r = parseMotorLog('[ticks] Keystroke duration held\n[104t] JUMP 0.2s\n[105t] RMB 0.1s\n');
  assert.equal(frameAt(r, 150).motor.jump, true);
  assert.equal(frameAt(r, 150).motor.use, true);
  assert.equal(frameAt(r, 200).motor.jump, false);
  assert.equal(frameAt(r, 200).motor.use, true);
  assert.equal(frameAt(r, 250).motor.use, false);
  assert.match(r.quality, /approximate/);
  assert.match(r.warnings.join(), /rounded/);
});

test('sampled BODY logs warn about missing transitions and use source timestamps', () => {
  const r = parseMotorLog('[BODY_STATE] ' + JSON.stringify({ state: { monotonic_nanos: '1000000000', client_tick: 4, motor: { use: true } } }) + '\n[BODY_STATE] ' + JSON.stringify({ state: { monotonic_nanos: '1300000000', client_tick: 6, motor: {} } }));
  assert.deepEqual(r.intervals.use, [{ start: 0, end: 300 }]);
  assert.match(r.quality, /Sampled/);
});

test('rejects malformed, non-motor and backwards-time recordings', () => {
  assert.throws(() => parseMotorLog('[command] tower\n[123t] x=1 y=2 z=3'), /No motor states/);
  assert.throws(() => parseMotorLog('{"type":'), /Malformed JSON/);
  assert.throws(() => parseMotorLog(jsonl([frame(50, 1, {}), frame(0, 2, {})])), /backwards/);
});

test('playback remains tied to elapsed time across delayed frames, pause, seek, and speed changes', () => {
  const c = new ReplayClock();
  c.play(100);
  assert.equal(c.now(1150), 1050);
  c.setSpeed(0.5, 1150);
  assert.equal(c.now(1350), 1150);
  c.pause(1350);
  assert.equal(c.now(2000), 1150);
  c.seek(50, 2100, 1000);
  c.play(2200);
  assert.equal(c.now(2300), 100);
  assert.equal(c.now(10000, 1000), 1000);
});

test('synthetic demo has clear provenance and exact non-overlapping phase boundaries', () => {
  const r = demoRecording();
  assert.equal(r.quality, 'Synthetic demo');
  assert.equal(frameAt(r, 499).motor.jump, true);
  assert.equal(frameAt(r, 500).motor.jump, false);
  assert.equal(frameAt(r, 649).motor.use, false);
  assert.equal(frameAt(r, 650).motor.use, true);
  assert.equal(frameAt(r, 950).motor.use, false);
  assert.equal(r.duration, 10400);
});
