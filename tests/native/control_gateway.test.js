import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtemp, writeFile } from 'node:fs/promises';
import net from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { NativeControlGateway, cognitionControlProtocol } from '../../src/native/control_gateway.js';

function request(socketPath, token, method, params = {}) {
    return new Promise((resolve, reject) => {
        const socket = net.createConnection({ path: socketPath });
        let buffer = '';
        socket.setEncoding('utf8');
        socket.once('error', reject);
        socket.once('connect', () => socket.write(`${JSON.stringify({
            schema: cognitionControlProtocol.requestSchema,
            id: 'test-request',
            token,
            method,
            params,
        })}\n`));
        socket.on('data', (chunk) => {
            buffer += chunk;
            const newline = buffer.indexOf('\n');
            if (newline < 0) return;
            socket.destroy();
            resolve(JSON.parse(buffer.slice(0, newline)));
        });
    });
}

async function fixture(options = {}) {
    const root = await mkdtemp(path.join(tmpdir(), 'andy-control-gateway-'));
    const socketPath = path.join(root, 'control.sock');
    const secretPath = path.join(root, 'secret');
    await writeFile(secretPath, 'test-secret\n');
    const body = new EventEmitter();
    body.authenticated = true;
    body.requests = [];
    body.request = async (type) => {
        body.requests.push(type);
        return { status: 'accepted' };
    };
    const router = {
        body,
        calls: [],
        async execute(command) {
            this.calls.push(command);
            if (command === '!state') return { connected_to_world: true, health: 20 };
            return { status: 'cancelled' };
        },
    };
    const instructions = options.instructions ?? {
        async execute() {
            return '[RUN_CHAIN] state=success\n[RUN_CHAIN] log=/tmp/run.txt\n[RUN_CHAIN] debug_log=/tmp/debug.txt';
        },
    };
    instructions.cancel ??= () => router.execute('!cancel', { waitForCompletion: false });
    const gateway = new NativeControlGateway({
        instructions,
        router,
        body,
        socketPath,
        secretPath,
        ...(options.gatewayOptions ?? {}),
    });
    await gateway.start();
    return { gateway, socketPath, router, body };
}

test('authenticates health and exposes BODY connectivity', async (t) => {
    const { gateway, socketPath } = await fixture();
    t.after(() => gateway.stop());
    const response = await request(socketPath, 'test-secret', 'health');
    assert.equal(response.ok, true);
    assert.equal(response.result.body_connected, true);
});

test('rejects invalid authentication', async (t) => {
    const { gateway, socketPath } = await fixture();
    t.after(() => gateway.stop());
    const response = await request(socketPath, 'wrong-secret', 'health');
    assert.equal(response.ok, false);
    assert.equal(response.error.code, 'AUTHENTICATION_FAILED');
});

test('submit is single-flight and idempotent', async (t) => {
    let release;
    const pending = new Promise((resolve) => { release = resolve; });
    const { gateway, socketPath } = await fixture({
        instructions: { async execute() { return pending; } },
    });
    t.after(() => gateway.stop());
    const first = await request(socketPath, 'test-secret', 'submit', {
        run_id: 'run-1', idempotency_key: 'same-request', instruction: 'construct nether',
    });
    assert.equal(first.result.accepted, true);
    const duplicate = await request(socketPath, 'test-secret', 'submit', {
        run_id: 'run-other', idempotency_key: 'same-request', instruction: 'construct nether',
    });
    assert.equal(duplicate.result.duplicate, true);
    assert.equal(duplicate.result.run.run_id, 'run-1');
    const competing = await request(socketPath, 'test-secret', 'submit', {
        run_id: 'run-2', idempotency_key: 'different-request', instruction: 'make portal',
    });
    assert.equal(competing.ok, false);
    assert.equal(competing.error.code, 'RUN_ALREADY_ACTIVE');
    release('[RUN_CHAIN] state=success');
    const completed = await request(socketPath, 'test-secret', 'wait', { run_id: 'run-1', timeout_ms: 1000 });
    assert.equal(completed.result.state, 'succeeded');
});

test('cancel bypasses the serialized instruction queue', async (t) => {
    let release;
    const pending = new Promise((resolve) => { release = resolve; });
    const { gateway, socketPath, router } = await fixture({
        instructions: { async execute() { return pending; } },
    });
    t.after(() => gateway.stop());
    await request(socketPath, 'test-secret', 'submit', {
        run_id: 'run-cancel', idempotency_key: 'cancel-request', instruction: 'make portal',
    });
    const response = await request(socketPath, 'test-secret', 'cancel', { run_id: 'run-cancel' });
    assert.equal(response.result.cancellation_requested, true);
    assert.deepEqual(router.calls, ['!cancel']);
    release('[RUN_CHAIN] state=failure');
});

test('records meaningful progress without using telemetry ticks as progress', async (t) => {
    let release;
    const pending = new Promise((resolve) => { release = resolve; });
    const { gateway, socketPath, body } = await fixture({
        instructions: { async execute() { return pending; } },
    });
    t.after(() => gateway.stop());
    await request(socketPath, 'test-secret', 'submit', {
        run_id: 'run-progress', idempotency_key: 'progress-request', instruction: 'make portal',
    });
    body.emit('task.status', { task: 'collect_blocks', state: 'running', phase: 'searching', collected: 0 });
    const status = await request(socketPath, 'test-secret', 'status', { run_id: 'run-progress' });
    assert.equal(status.result.latest_event.task, 'collect_blocks');
    assert.equal(status.result.latest_event.phase, 'searching');
    release('[RUN_CHAIN] state=success');
});

test('alternating unchanged event channels do not refresh progress', async (t) => {
    let now = Date.parse('2026-09-08T00:00:00.000Z');
    let release;
    const pending = new Promise((resolve) => { release = resolve; });
    const { gateway, socketPath, body } = await fixture({
        instructions: { async execute() { return pending; } },
        gatewayOptions: { now: () => now },
    });
    t.after(() => gateway.stop());
    await request(socketPath, 'test-secret', 'submit', {
        run_id: 'run-stale', idempotency_key: 'stale-request', instruction: 'construct nether',
    });

    now += 1000;
    body.emit('task.status', {
        task: 'collect_blocks', state: 'running', phase: 'searching', collected: 0,
    });
    now += 1000;
    body.emit('state.telemetry', {
        connected_to_world: true, x: 1, y: 64, z: 1, inventory_counts: {},
    });
    const afterDistinctEvents = await request(socketPath, 'test-secret', 'status', { run_id: 'run-stale' });

    now += 30_000;
    body.emit('task.status', {
        task: 'collect_blocks', state: 'running', phase: 'searching', collected: 0,
    });
    const afterRepeatedTask = await request(socketPath, 'test-secret', 'status', { run_id: 'run-stale' });
    assert.equal(afterRepeatedTask.result.last_progress_at, afterDistinctEvents.result.last_progress_at);
    assert.equal(afterRepeatedTask.result.latest_event.event, 'task.status');
    release('[RUN_CHAIN] state=success');
});

test('respawn is a generic BODY lifecycle request with authoritative state readback', async (t) => {
    const { gateway, socketPath, router, body } = await fixture();
    t.after(() => gateway.stop());
    router.execute = async (command) => {
        router.calls.push(command);
        return { connected_to_world: true, health: 20, current_screen: 'none' };
    };
    const response = await request(socketPath, 'test-secret', 'respawn', { timeout_ms: 1000 });
    assert.equal(response.ok, true);
    assert.equal(response.result.health, 20);
    assert.deepEqual(body.requests, ['player.respawn']);
});
