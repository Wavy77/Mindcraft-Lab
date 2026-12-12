import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { createLiveMotorControl, isLocalMotorRequest } from '../live-motors.js';

function setup({ cognition, onSignal, beforeConnect } = {}) {
  const signals = [];
  let ms = 0;
  const body = new EventEmitter();
  body.connect = async () => { await beforeConnect?.(); body.authenticated = true; };
  body.request = async (type, payload) => {
    if (type === 'state.request') {
      body.emit('state.telemetry', {
        connected_to_world: true, health: 20, current_screen: 'none', teleoperation: { active: false },
      });
    } else {
      assert.equal(type, 'held_motor.signal');
      signals.push(payload);
      await onSignal?.(payload);
    }
  };
  return {
    control: createLiveMotorControl({ makeBody: () => body, cognition, now: () => ms }),
    signals, body, advance: amount => { ms += amount; },
  };
}

test('seven held motors dispatch and release through existing BODY signals', async () => {
  const { control, signals } = setup();
  const actions = {
    digdown: 'dig_down', digside: 'dig_side', digup: 'dig_up',
    towerup: 'tower_up', adaptivetowerup: 'adaptive_tower_up', mineup: 'mine_up', run: 'run',
  };
  for (const [motor, action] of Object.entries(actions)) {
    const id = randomUUID();
    assert.deepEqual(await control({ op: 'press', motor, id }), { held: true });
    await control({ op: 'pulse', id });
    await control({ op: 'release', id });
    assert.deepEqual(signals.splice(0), [
      { action, active: true }, { action, active: true }, { action, active: false },
    ]);
    await assert.rejects(control({ op: 'pulse', id }), /expired/);
  }
});

test('release during initial connection prevents a delayed press', async () => {
  let resume;
  const connection = new Promise(resolve => { resume = resolve; });
  const { control, signals } = setup({ beforeConnect: () => connection });
  const id = randomUUID();
  const pending = assert.rejects(control({ op: 'press', motor: 'digside', id }), /expired/);
  await control({ op: 'release', id });
  resume();
  await pending;
  assert.deepEqual(signals, []);
});

test('a late pulse or a new teleoperation owner cannot refresh a hold', async () => {
  const { control, signals, body, advance } = setup();
  const id = randomUUID();
  await control({ op: 'press', motor: 'digside', id });
  advance(601);
  await assert.rejects(control({ op: 'pulse', id }), /expired/);
  await control({ op: 'stop' });
  body.emit('teleop.status', { active: true });
  await assert.rejects(control({ op: 'press', motor: 'towerup', id: randomUUID() }), /teleoperation/);
  assert.deepEqual(signals.map(signal => signal.active), [true, false]);
});

test('eight finite motors use router commands and Stop cancels the panel run', async () => {
  const sent = [];
  let runId, state;
  const { control } = setup({ cognition: async (method, params) => {
    if (method === 'submit') {
      sent.push(params.instruction);
      runId = params.run_id;
      state = 'running';
      return { run: { run_id: runId, state } };
    }
    assert.equal(params.run_id, runId);
    if (method === 'cancel') state = 'cancelled';
    else assert.equal(method, 'status');
    return { run_id: runId, state };
  } });
  const args = {
    digdown: [64, 63], digside: [1], digup: [63, 64], towerup: [63, 64],
    adaptivetowerup: [63, 64], mineup: [63, 64], align: [], bridge: [1, 63, 1],
  };
  for (const [motor, values] of Object.entries(args)) {
    const started = await control({ op: 'run', motor, args: values });
    assert.equal(started.run.state, 'running');
    assert.equal((await control({ op: 'stop' })).run.state, 'cancelled');
  }
  assert.deepEqual(sent, [
    '!digdown(64, 63)', '!digside(1)', '!digup(63, 64)', '!towerup(63, 64)',
    '!adaptivetowerup(63, 64)', '!mineup(63, 64)', '!align()', '!bridge(1, 63, 1)',
  ]);
  await assert.rejects(control({ op: 'run', motor: 'digside', args: ['1)'] }), /whole-number/);
  await assert.rejects(control({ op: 'run', motor: 'stop', args: [] }), /whole-number/);
});

test('the control API accepts only same-origin requests on a loopback bind', () => {
  const req = {
    headers: { host: '127.0.0.1:8766', origin: 'http://127.0.0.1:8766', 'content-type': 'application/json' },
    socket: { localPort: 8766, remoteAddress: '127.0.0.1' },
  };
  assert.equal(isLocalMotorRequest(req, '127.0.0.1'), true);
  assert.equal(isLocalMotorRequest(req, '0.0.0.0'), false);
  req.headers.origin = 'https://example.com';
  assert.equal(isLocalMotorRequest(req, '127.0.0.1'), false);
  req.headers.host = 'example.com:8766';
  req.headers.origin = 'http://example.com:8766';
  assert.equal(isLocalMotorRequest(req, '127.0.0.1'), false);
});
