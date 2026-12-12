import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import net from 'node:net';
import { homedir } from 'node:os';
import path from 'node:path';
import { BodyClient } from '../../src/native/body_client.js';
import { createMotorCatalogReader, motorControls } from './primitive_motor_catalog.js';

const readCatalog = createMotorCatalogReader();
const readMotors = async () => motorControls(await readCatalog());

const leaseMs = 600;
const terminal = new Set(['succeeded', 'failed', 'cancelled']);
const ipcRoot = path.join(homedir(), 'Library', 'Application Support', 'AndyNative');
const holdId = /^[0-9a-f-]{36}$/i;

function fault(status, message) {
  return Object.assign(new Error(message), { status });
}

export async function cognitionRequest(method, params) {
  const token = (await readFile(process.env.ANDY_NATIVE_SECRET ?? path.join(ipcRoot, 'ipc-secret'), 'utf8')).trim();
  const socketPath = process.env.ANDY_COGNITION_CONTROL_SOCKET ?? path.join(ipcRoot, 'andy-cognition.sock');
  return new Promise((resolve, reject) => {
    const socket = net.createConnection(socketPath);
    const id = randomUUID();
    let buffer = '';
    const timer = setTimeout(() => finish(fault(503, 'Andy cognition timed out.')), 3000);
    function finish(error, result) {
      clearTimeout(timer);
      socket.destroy();
      if (error) reject(error);
      else resolve(result);
    }
    socket.setEncoding('utf8');
    socket.once('error', () => finish(fault(503, 'Andy cognition is unavailable.')));
    socket.once('end', () => finish(fault(503, 'Andy cognition closed the connection.')));
    socket.once('connect', () => {
      socket.write(JSON.stringify({ schema: 'andy_cognition_control_v1', id, token, method, params }) + '\n');
    });
    socket.on('data', chunk => {
      buffer += chunk;
      if (buffer.length > 128 * 1024) return finish(fault(502, 'Andy cognition response was too large.'));
      const newline = buffer.indexOf('\n');
      if (newline < 0) return;
      try {
        const response = JSON.parse(buffer.slice(0, newline));
        if (response.id !== id || response.schema !== 'andy_cognition_control_response_v1') {
          throw fault(502, 'Unexpected response from Andy cognition.');
        }
        if (!response.ok) {
          const error = fault(409, response.error?.message ?? 'Andy cognition rejected the request.');
          error.code = response.error?.code;
          throw error;
        }
        finish(null, response.result);
      } catch (error) { finish(error); }
    });
  });
}

export function isLocalMotorRequest(req, host) {
  const local = new Set(['127.0.0.1', '::1']);
  const addresses = ['127.0.0.1', 'localhost', '[::1]'];
  const expected = addresses.map(address => `${address}:${req.socket.localPort}`);
  return (local.has(host) || host === 'localhost') && local.has(req.socket.remoteAddress) && expected.includes(req.headers.host)
    && req.headers.origin === `http://${req.headers.host}`
    && req.headers['content-type']?.split(';')[0] === 'application/json';
}

export function createLiveMotorControl({
  makeBody = () => new BodyClient({ peerRole: 'WEB_MOTORS', requestTimeoutMs: 1000 }),
  cognition = cognitionRequest, now = () => performance.now(), getMotors = readMotors,
} = {}) {
  let body, connecting, state, observedAt = -Infinity;
  let hold, run, submitting;

  async function connect() {
    if (connecting) return connecting;
    if (body?.authenticated) return;
    state = undefined;
    body = makeBody();
    body.on('state.telemetry', latest => { state = latest; observedAt = now(); });
    body.on('teleop.status', latest => { if (state) state.teleoperation = latest; });
    body.on('disconnected', () => { hold = undefined; state = undefined; });
    connecting = (async () => {
      try {
        await body.connect();
        await body.request('state.request');
      } catch {
        body.close();
        throw fault(503, 'Andy BODY is unavailable.');
      } finally { connecting = undefined; }
    })();
    return connecting;
  }

  function bodyProblem() {
    if (!body?.authenticated || now() - observedAt > 2000) return 'Waiting for Andy BODY telemetry.';
    if (!state?.connected_to_world || state.health <= 0) return 'Andy must be alive and in a world.';
    if (state.teleoperation?.active) return 'Release Minecraft teleoperation before using the motor panel.';
    if (state.current_screen !== 'none') return 'Close the open screen in Andy’s Minecraft window.';
    return '';
  }

  function checkBody() {
    const problem = bodyProblem();
    if (problem) throw fault(409, problem);
  }

  async function release(id) {
    if (!hold || (id && hold.id !== id)) return;
    const previous = hold;
    hold = undefined;
    if (previous.sent && body?.authenticated) {
      await body.request('held_motor.signal', { action: previous.action, active: false });
    }
  }

  async function keepHeld(current) {
    if (hold !== current || now() >= current.expires) throw fault(409, 'Hold expired. Press again.');
    try {
      checkBody();
      const motor = (await getMotors()).find(item => item.id === current.motor);
      checkBody();
      if (hold !== current || now() >= current.expires) throw fault(409, 'Hold expired. Press again.');
      if (!motor?.held || (current.action && current.action !== motor.held)) {
        throw fault(409, 'This motor is no longer available in the source catalog.');
      }
      const supported = state.teleoperation?.held_motor_actions;
      if (Array.isArray(supported) && !supported.includes(motor.held)) {
        throw fault(409, 'Reload Andy BODY to use this motor.');
      }
      current.action = motor.held;
      current.expires = now() + leaseMs;
      current.sent = true;
      await body.request('held_motor.signal', { action: current.action, active: true });
      return { held: hold === current };
    } catch (error) {
      await release(current.id).catch(() => {});
      throw error;
    }
  }

  async function readRun() {
    const previous = run;
    if (!previous || terminal.has(previous.state) || submitting) return previous;
    try {
      const latest = await cognition('status', { run_id: previous.run_id });
      if (run === previous) run = { ...latest, label: previous.label };
    } catch (error) {
      if (error.code !== 'RUN_NOT_FOUND') throw error;
      if (run === previous) run = undefined;
    }
    return run;
  }

  function snapshot() {
    const problem = bodyProblem();
    return {
      ready: !problem,
      problem,
      held: Boolean(hold && now() < hold.expires),
      run: run && { label: run.label, state: run.state,
        detail: run.error?.message ?? run.result?.match(/^\[(?:NATIVE_COMMAND|RUN_CHAIN)\] reason=(.+)$/m)?.[1] },
    };
  }

  return async function handle(input) {
    if (input.op === 'status') {
      await connect();
      await readRun();
      return snapshot();
    }
    if (input.op === 'stop') {
      await Promise.all([
        release(),
        (async () => {
          await submitting?.catch(() => {});
          const current = await readRun();
          if (current && !terminal.has(current.state)) {
            const latest = await cognition('cancel', { run_id: current.run_id });
            if (run?.run_id === current.run_id) run = { ...latest, label: current.label };
          }
        })(),
      ]);
      return snapshot();
    }
    if (['press', 'pulse', 'release'].includes(input.op)) {
      if (typeof input.id !== 'string' || !holdId.test(input.id)) throw fault(400, 'Invalid hold ID.');
      if (input.op === 'release') {
        await release(input.id);
        return { held: false };
      }
      if (input.op === 'pulse') {
        if (hold?.id !== input.id) throw fault(409, 'Hold expired. Press again.');
        return keepHeld(hold);
      }
      if (hold && now() < hold.expires) throw fault(409, 'Another motor button is held.');
      if (submitting || (run && !terminal.has(run.state))) throw fault(409, 'Stop the finite motor run first.');
      const current = { id: input.id, motor: input.motor, expires: now() + leaseMs, sent: false };
      hold = current;
      try {
        await connect();
        return await keepHeld(current);
      } catch (error) {
        await release(current.id).catch(() => {});
        throw error;
      }
    }
    if (input.op !== 'run') throw fault(400, 'Unknown motor control action.');
    const motor = (await getMotors()).find(item => item.id === input.motor);
    const args = input.args;
    if (!motor?.task || !Array.isArray(args) || args.length !== motor.fields.length
      || !args.every(value => Number.isInteger(value) && value >= -2147483648 && value <= 2147483647)) {
      throw fault(400, 'Enter whole-number arguments for the selected motor.');
    }
    if (submitting || (hold && now() < hold.expires) || (run && !terminal.has(run.state))) {
      throw fault(409, 'Stop the current motor before starting another.');
    }
    const runId = randomUUID();
    const start = (async () => {
      await release();
      await connect();
      checkBody();
      run = { run_id: runId, label: motor.label, state: 'running' };
      try {
        const result = await cognition('submit', {
          instruction: `!${motor.id}(${args.join(', ')})`,
          idempotency_key: runId, run_id: runId, timeout_ms: 120_000,
        });
        run = { ...result.run, label: motor.label };
      } catch (error) {
        if (error.status === 409) run = undefined;
        throw error;
      }
    })();
    submitting = start;
    try { await start; }
    finally { submitting = undefined; }
    return snapshot();
  };
}
