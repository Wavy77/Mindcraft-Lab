import { EventEmitter } from 'node:events';
import { readFile } from 'node:fs/promises';
import net from 'node:net';
import { homedir } from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { makeEnvelope, validateEnvelope } from './protocol.js';

const DEFAULT_ROOT = path.join(homedir(), 'Library', 'Application Support', 'AndyNative');

export class BodyClient extends EventEmitter {
    constructor(options = {}) {
        super();
        this.socketPath = options.socketPath ?? process.env.ANDY_NATIVE_SOCKET ?? path.join(DEFAULT_ROOT, 'andy-body.sock');
        this.secretPath = options.secretPath ?? process.env.ANDY_NATIVE_SECRET ?? path.join(DEFAULT_ROOT, 'ipc-secret');
        this.peerRole = options.peerRole ?? 'COGNITION';
        this.requestTimeoutMs = options.requestTimeoutMs ?? 3000;
        this.sessionId = randomUUID();
        this.sequence = 0;
        this.socket = null;
        this.buffer = '';
        this.pending = new Map();
        this.authenticated = false;
        this.closed = false;
    }

    async connect() {
        if (this.authenticated) return;
        if (this.socket) throw new Error('connection already in progress');
        const token = (await readFile(this.secretPath, 'utf8')).trim();
        await new Promise((resolve, reject) => {
            const socket = net.createConnection({ path: this.socketPath });
            this.socket = socket;
            const fail = (error) => {
                socket.off('connect', connected);
                this.socket = null;
                reject(error);
            };
            const connected = () => {
                socket.off('error', fail);
                this.#attach(socket);
                resolve();
            };
            socket.once('error', fail);
            socket.once('connect', connected);
        });
        await this.request('hello', { token, peer_role: this.peerRole });
        this.authenticated = true;
        this.emit('connected');
    }

    request(type, payload = {}, timeoutMs = this.requestTimeoutMs) {
        if (!this.socket || this.socket.destroyed) {
            return Promise.reject(new Error('body IPC is not connected'));
        }
        const envelope = makeEnvelope({
            sequence: ++this.sequence,
            type,
            payload,
            sessionId: this.sessionId,
        });
        return new Promise((resolve, reject) => {
            const timer = setTimeout(() => {
                this.pending.delete(envelope.sequence);
                reject(new Error(`body IPC request timed out: ${type}`));
            }, timeoutMs);
            timer.unref?.();
            this.pending.set(envelope.sequence, { resolve, reject, timer, type });
            this.socket.write(`${JSON.stringify(envelope)}\n`, (error) => {
                if (error) this.#rejectPending(envelope.sequence, error);
            });
        });
    }

    notify(type, payload = {}) {
        if (!this.socket || this.socket.destroyed) return false;
        const envelope = makeEnvelope({
            sequence: ++this.sequence,
            type,
            payload,
            sessionId: this.sessionId,
        });
        this.socket.write(`${JSON.stringify(envelope)}\n`);
        return true;
    }

    async estimateClockOffset(timeoutMs = this.requestTimeoutMs) {
        const sent = process.hrtime.bigint();
        const pongPromise = new Promise((resolve, reject) => {
            const timer = setTimeout(() => {
                this.off('pong', onPong);
                reject(new Error('clock estimation timed out'));
            }, timeoutMs);
            const onPong = (payload) => {
                clearTimeout(timer);
                resolve(payload);
            };
            this.once('pong', onPong);
        });
        await this.request('ping', { cognition_nanos: sent.toString() }, timeoutMs);
        const pong = await pongPromise;
        const received = process.hrtime.bigint();
        const midpoint = sent + (received - sent) / 2n;
        return {
            offsetNanos: BigInt(pong.body_nanos) - midpoint,
            roundTripNanos: received - sent,
        };
    }

    close() {
        this.closed = true;
        this.authenticated = false;
        this.socket?.destroy();
        this.socket = null;
        this.#rejectAll(new Error('body IPC client closed'));
    }

    #attach(socket) {
        socket.setEncoding('utf8');
        socket.on('data', (chunk) => this.#onData(chunk));
        socket.on('error', (error) => this.emit('ipc-error', error));
        socket.on('close', () => {
            this.authenticated = false;
            this.socket = null;
            this.#rejectAll(new Error('body IPC disconnected'));
            if (!this.closed) this.emit('disconnected');
        });
    }

    #onData(chunk) {
        this.buffer += chunk;
        if (this.buffer.length > 2_000_000) {
            this.emit('protocol-error', new Error('IPC receive buffer exceeded limit'));
            this.socket?.destroy();
            return;
        }
        let newline;
        while ((newline = this.buffer.indexOf('\n')) !== -1) {
            const line = this.buffer.slice(0, newline);
            this.buffer = this.buffer.slice(newline + 1);
            if (!line.trim()) continue;
            try {
                this.#onEnvelope(validateEnvelope(JSON.parse(line)));
            } catch (error) {
                this.emit('protocol-error', error);
            }
        }
    }

    #onEnvelope(envelope) {
        if (envelope.type === 'ack') {
            const ackSequence = envelope.payload.ack_sequence;
            const pending = this.pending.get(ackSequence);
            if (pending) {
                clearTimeout(pending.timer);
                this.pending.delete(ackSequence);
                if (envelope.payload.status === 'rejected') {
                    const error = new Error(envelope.payload.error_code ?? 'body rejected request');
                    error.code = envelope.payload.error_code;
                    error.requestType = pending.type;
                    pending.reject(error);
                } else {
                    pending.resolve(envelope.payload);
                }
            }
            return;
        }
        this.emit(envelope.type, envelope.payload, envelope);
        this.emit('message', envelope);
    }

    #rejectPending(sequence, error) {
        const pending = this.pending.get(sequence);
        if (!pending) return;
        clearTimeout(pending.timer);
        this.pending.delete(sequence);
        pending.reject(error);
    }

    #rejectAll(error) {
        for (const sequence of [...this.pending.keys()]) this.#rejectPending(sequence, error);
    }
}
