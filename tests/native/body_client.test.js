import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import net from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { BodyClient } from '../../src/native/body_client.js';

function response(sequence, type, payload) {
    return JSON.stringify({
        protocol_version: 1,
        session_id: 'fake-body',
        sequence,
        correlation_id: `fake-${sequence}`,
        source_nanos: 1,
        type,
        payload,
    });
}

test('BodyClient authenticates, handles fragmented telemetry, and maps rejection codes', async (t) => {
    const root = await mkdtemp(path.join(tmpdir(), 'andy-native-ipc-'));
    const socketPath = path.join(root, 'body.sock');
    const secretPath = path.join(root, 'secret');
    await writeFile(secretPath, 'test-token\n', { mode: 0o600 });
    let outbound = 0;
    const server = net.createServer((socket) => {
        socket.setEncoding('utf8');
        let buffer = '';
        socket.on('data', (chunk) => {
            buffer += chunk;
            let newline;
            while ((newline = buffer.indexOf('\n')) !== -1) {
                const request = JSON.parse(buffer.slice(0, newline));
                buffer = buffer.slice(newline + 1);
                assert.equal(request.protocol_version, 1);
                if (request.type === 'hello') {
                    assert.equal(request.payload.token, 'test-token');
                    socket.write(`${response(++outbound, 'ack', { ack_sequence: request.sequence, status: 'accepted' })}\n`);
                    const telemetry = `${response(++outbound, 'state.telemetry', { client_tick: 42, in_world: true })}\n`;
                    socket.write(telemetry.slice(0, 17));
                    socket.write(telemetry.slice(17));
                } else if (request.type === 'ping') {
                    socket.write(`${response(++outbound, 'pong', { body_nanos: process.hrtime.bigint().toString() })}\n`);
                    socket.write(`${response(++outbound, 'ack', { ack_sequence: request.sequence, status: 'accepted' })}\n`);
                } else {
                    socket.write(`${response(++outbound, 'ack', {
                        ack_sequence: request.sequence,
                        status: 'rejected',
                        error_code: 'PLANNER_NOT_INSTALLED',
                    })}\n`);
                }
            }
        });
    });
    await new Promise((resolve) => server.listen(socketPath, resolve));
    const client = new BodyClient({ socketPath, secretPath, requestTimeoutMs: 1000 });
    t.after(async () => {
        client.close();
        await new Promise((resolve) => server.close(resolve));
        await rm(root, { recursive: true, force: true });
    });
    const telemetry = new Promise((resolve) => client.once('state.telemetry', resolve));
    await client.connect();
    assert.equal(client.authenticated, true);
    assert.deepEqual(await telemetry, { client_tick: 42, in_world: true });
    const clock = await client.estimateClockOffset();
    assert.equal(typeof clock.offsetNanos, 'bigint');
    assert.ok(clock.roundTripNanos >= 0n);
    await assert.rejects(
        client.request('planner.goto', { goal: { x: 1, y: 2, z: 3 } }),
        (error) => error.code === 'PLANNER_NOT_INSTALLED',
    );
});
