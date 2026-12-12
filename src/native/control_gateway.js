import { randomUUID, timingSafeEqual } from 'node:crypto';
import { mkdir, chmod, lstat, readFile, unlink } from 'node:fs/promises';
import net from 'node:net';
import { homedir } from 'node:os';
import path from 'node:path';

const CONTROL_SCHEMA = 'andy_cognition_control_v1';
const RESPONSE_SCHEMA = 'andy_cognition_control_response_v1';
const DEFAULT_ROOT = path.join(homedir(), 'Library', 'Application Support', 'AndyNative');
const TERMINAL_STATES = new Set(['succeeded', 'failed', 'cancelled']);

function iso(now) {
    return new Date(now()).toISOString();
}

function errorWithCode(code, message) {
    const error = new Error(message);
    error.code = code;
    return error;
}

function safeEqual(left, right) {
    const a = Buffer.from(String(left ?? ''), 'utf8');
    const b = Buffer.from(String(right ?? ''), 'utf8');
    return a.length === b.length && timingSafeEqual(a, b);
}

function resultSucceeded(result) {
    return /\b(?:RUN_CHAIN|NATIVE_COMMAND)\] state=success\b/.test(String(result));
}

function evidencePaths(result) {
    const text = String(result ?? '');
    return {
        log: text.match(/^\[(?:RUN_CHAIN|NATIVE_COMMAND)\] log=(.+)$/m)?.[1] ?? null,
        debug_log: text.match(/^\[(?:RUN_CHAIN|NATIVE_COMMAND)\] debug_log=(.+)$/m)?.[1] ?? null,
    };
}

function boundedInteger(value, fallback, minimum, maximum) {
    const parsed = Number(value);
    if (!Number.isInteger(parsed)) return fallback;
    return Math.max(minimum, Math.min(maximum, parsed));
}

function compactEvent(event, payload = {}) {
    if (event === 'state.telemetry') {
        const counts = payload.inventory_counts && typeof payload.inventory_counts === 'object'
            ? Object.fromEntries(Object.entries(payload.inventory_counts).sort(([a], [b]) => a.localeCompare(b)))
            : {};
        return {
            event,
            connected_to_world: Boolean(payload.connected_to_world),
            dimension: payload.dimension ?? null,
            position: payload.connected_to_world ? {
                x: Math.round(Number(payload.x ?? 0) * 4) / 4,
                y: Math.round(Number(payload.y ?? 0) * 4) / 4,
                z: Math.round(Number(payload.z ?? 0) * 4) / 4,
            } : null,
            health: payload.health ?? null,
            food: payload.food ?? null,
            air: payload.air ?? null,
            motor_source: payload.motor_source ?? null,
            inventory_counts: counts,
            replay: payload.replay ? {
                state: payload.replay.state,
                phase: payload.replay.phase,
                action_index: payload.replay.action_index,
                reason: payload.replay.reason,
            } : null,
            water_safety: payload.water_safety ? {
                active: payload.water_safety.active,
                detail: payload.water_safety.detail,
            } : null,
        };
    }
    const keys = [
        'task', 'state', 'phase', 'reason', 'action_index', 'detail', 'waypoint_index',
        'action', 'completed', 'total',
        'collected', 'crafted', 'smelted', 'requested', 'target', 'remaining',
    ];
    return Object.fromEntries([
        ['event', event],
        ...keys.filter((key) => payload[key] !== undefined).map((key) => [key, payload[key]]),
    ]);
}

function publicRun(run) {
    if (!run) return null;
    return {
        run_id: run.run_id,
        idempotency_key: run.idempotency_key,
        instruction: run.instruction,
        state: run.state,
        submitted_at: run.submitted_at,
        started_at: run.started_at,
        finished_at: run.finished_at,
        last_progress_at: run.last_progress_at,
        cancellation_requested: run.cancellation_requested,
        result: run.result,
        error: run.error,
        evidence: run.evidence,
        latest_event: run.latest_event,
        ...(run.mimic_progress && { mimic_progress: run.mimic_progress }),
    };
}

async function socketIsLive(socketPath) {
    return new Promise((resolve) => {
        const socket = net.createConnection({ path: socketPath });
        const done = (live) => {
            socket.destroy();
            resolve(live);
        };
        socket.setTimeout(250, () => done(false));
        socket.once('connect', () => done(true));
        socket.once('error', () => done(false));
    });
}

export class NativeControlGateway {
    constructor(options = {}) {
        if (!options.instructions || !options.router) {
            throw new Error('NativeControlGateway requires instructions and router');
        }
        this.instructions = options.instructions;
        this.router = options.router;
        this.body = options.body ?? options.router.body;
        this.socketPath = options.socketPath
            ?? process.env.ANDY_COGNITION_CONTROL_SOCKET
            ?? path.join(DEFAULT_ROOT, 'andy-cognition.sock');
        this.secretPath = options.secretPath
            ?? process.env.ANDY_NATIVE_SECRET
            ?? path.join(DEFAULT_ROOT, 'ipc-secret');
        this.now = options.now ?? Date.now;
        this.maxRuns = options.maxRuns ?? 100;
        this.maxRequestBytes = options.maxRequestBytes ?? 128 * 1024;
        this.server = null;
        this.secret = null;
        this.runs = new Map();
        this.idempotency = new Map();
        this.activeRunId = null;
        this.bodyListeners = [];
    }

    async start() {
        if (this.server) return;
        this.secret = (await readFile(this.secretPath, 'utf8')).trim();
        if (!this.secret) throw errorWithCode('EMPTY_CONTROL_SECRET', 'cognition control secret is empty');
        await mkdir(path.dirname(this.socketPath), { recursive: true });
        await this.#prepareSocketPath();
        this.server = net.createServer((socket) => this.#accept(socket));
        await new Promise((resolve, reject) => {
            const onError = (error) => reject(error);
            this.server.once('error', onError);
            this.server.listen(this.socketPath, () => {
                this.server.off('error', onError);
                resolve();
            });
        });
        await chmod(this.socketPath, 0o600);
        this.#attachBodyEvents();
    }

    async stop() {
        this.#detachBodyEvents();
        const server = this.server;
        this.server = null;
        if (server) {
            await new Promise((resolve) => server.close(() => resolve()));
        }
        await unlink(this.socketPath).catch((error) => {
            if (error.code !== 'ENOENT') throw error;
        });
    }

    async #prepareSocketPath() {
        const exists = await lstat(this.socketPath).then(() => true, (error) => {
            if (error.code === 'ENOENT') return false;
            throw error;
        });
        if (!exists) return;
        if (await socketIsLive(this.socketPath)) {
            throw errorWithCode('CONTROL_SOCKET_IN_USE', `cognition control socket is already active: ${this.socketPath}`);
        }
        await unlink(this.socketPath);
    }

    #attachBodyEvents() {
        if (!this.body?.on) return;
        for (const event of ['state.telemetry', 'task.status', 'replay.status', 'planner.status', 'mimic.status']) {
            const listener = (payload) => this.#recordProgress(event, payload);
            this.body.on(event, listener);
            this.bodyListeners.push([event, listener]);
        }
    }

    #detachBodyEvents() {
        if (this.body?.off) {
            for (const [event, listener] of this.bodyListeners) this.body.off(event, listener);
        }
        this.bodyListeners = [];
    }

    #recordProgress(event, payload) {
        const run = this.runs.get(this.activeRunId);
        if (!run || run.state !== 'running') return;
        const latest = compactEvent(event, payload);
        const signature = JSON.stringify(latest);
        if (signature !== run.progress_signatures[event]) {
            run.progress_signatures[event] = signature;
            run.last_progress_at = iso(this.now);
        }
        run.latest_event = latest;
        if (event === 'mimic.status' && /^!?mimic\s*\(/i.test(run.instruction)) run.mimic_progress = latest;
    }

    #accept(socket) {
        socket.setEncoding('utf8');
        let buffer = '';
        socket.on('data', (chunk) => {
            buffer += chunk;
            if (Buffer.byteLength(buffer, 'utf8') > this.maxRequestBytes) {
                this.#writeError(socket, null, 'REQUEST_TOO_LARGE', 'control request exceeded size limit');
                socket.destroy();
                return;
            }
            let newline;
            while ((newline = buffer.indexOf('\n')) !== -1) {
                const line = buffer.slice(0, newline);
                buffer = buffer.slice(newline + 1);
                if (!line.trim()) continue;
                this.#handleLine(socket, line);
            }
        });
    }

    async #handleLine(socket, line) {
        let request;
        try {
            request = JSON.parse(line);
            if (request.schema !== CONTROL_SCHEMA) {
                throw errorWithCode('INVALID_SCHEMA', `expected ${CONTROL_SCHEMA}`);
            }
            if (!safeEqual(request.token, this.secret)) {
                throw errorWithCode('AUTHENTICATION_FAILED', 'invalid cognition control token');
            }
            const result = await this.#dispatch(request.method, request.params ?? {});
            socket.write(`${JSON.stringify({ schema: RESPONSE_SCHEMA, id: request.id ?? null, ok: true, result })}\n`);
        } catch (error) {
            this.#writeError(socket, request?.id ?? null, error.code ?? 'CONTROL_REQUEST_FAILED', error.message);
        }
    }

    #writeError(socket, id, code, message) {
        socket.write(`${JSON.stringify({
            schema: RESPONSE_SCHEMA,
            id,
            ok: false,
            error: { code, message },
        })}\n`);
    }

    async #dispatch(method, params) {
        switch (method) {
            case 'health':
                return {
                    service: 'andy-cognition',
                    state: 'ready',
                    body_connected: Boolean(this.body?.authenticated),
                    active_run_id: this.activeRunId,
                };
            case 'submit':
                return this.#submit(params);
            case 'status':
                return this.#status(params.run_id);
            case 'mimic.preview':
                return this.router.previewMimic(params.skill);
            case 'wait':
                return this.#wait(params);
            case 'cancel':
                return this.#cancel(params.run_id);
            case 'state':
                return this.router.execute('!state', {
                    waitForCompletion: true,
                    timeoutMs: boundedInteger(params.timeout_ms, 5000, 250, 30_000),
                });
            case 'respawn':
                return this.#respawn(params);
            case 'latest_evidence':
                return this.#latestEvidence();
            default:
                throw errorWithCode('UNKNOWN_CONTROL_METHOD', `unsupported cognition control method: ${method}`);
        }
    }

    #submit(params) {
        const instruction = String(params.instruction ?? '').trim();
        if (!instruction) throw errorWithCode('INVALID_INSTRUCTION', 'submit requires a non-empty instruction');
        const idempotencyKey = String(params.idempotency_key ?? '').trim();
        if (!idempotencyKey) throw errorWithCode('IDEMPOTENCY_KEY_REQUIRED', 'submit requires idempotency_key');
        const priorRunId = this.idempotency.get(idempotencyKey);
        if (priorRunId) return { accepted: false, duplicate: true, run: this.#status(priorRunId) };
        if (this.activeRunId) {
            throw errorWithCode('RUN_ALREADY_ACTIVE', `run ${this.activeRunId} is already active`);
        }
        const runId = String(params.run_id ?? randomUUID());
        if (this.runs.has(runId)) throw errorWithCode('RUN_ID_EXISTS', `run id already exists: ${runId}`);
        const submittedAt = iso(this.now);
        const run = {
            run_id: runId,
            idempotency_key: idempotencyKey,
            instruction,
            state: 'running',
            submitted_at: submittedAt,
            started_at: submittedAt,
            finished_at: null,
            last_progress_at: submittedAt,
            cancellation_requested: false,
            result: null,
            error: null,
            evidence: { log: null, debug_log: null },
            latest_event: null,
            progress_signatures: {},
            done: null,
        };
        run.done = new Promise((resolve) => { run.resolveDone = resolve; });
        this.runs.set(runId, run);
        this.idempotency.set(idempotencyKey, runId);
        this.activeRunId = runId;
        this.#trimRuns();
        void this.#executeRun(run, boundedInteger(params.timeout_ms, 30 * 60_000, 1000, 6 * 60 * 60_000));
        return { accepted: true, duplicate: false, run: publicRun(run) };
    }

    async #executeRun(run, timeoutMs) {
        try {
            const result = await this.instructions.execute(run.instruction, {
                origin: 'CONTROL_GATEWAY',
                timeoutMs,
            });
            run.result = String(result);
            run.evidence = evidencePaths(result);
            run.state = run.cancellation_requested && !resultSucceeded(result) ? 'cancelled'
                : resultSucceeded(result) ? 'succeeded' : 'failed';
        } catch (error) {
            run.state = run.cancellation_requested ? 'cancelled' : 'failed';
            run.error = { code: error.code ?? 'RUN_EXECUTION_FAILED', message: error.message };
        } finally {
            run.finished_at = iso(this.now);
            if (this.activeRunId === run.run_id) this.activeRunId = null;
            run.resolveDone(publicRun(run));
            delete run.resolveDone;
        }
    }

    #status(runId) {
        const run = this.runs.get(String(runId ?? ''));
        if (!run) throw errorWithCode('RUN_NOT_FOUND', `unknown run id: ${runId}`);
        return publicRun(run);
    }

    async #wait(params) {
        const run = this.runs.get(String(params.run_id ?? ''));
        if (!run) throw errorWithCode('RUN_NOT_FOUND', `unknown run id: ${params.run_id}`);
        if (TERMINAL_STATES.has(run.state)) return publicRun(run);
        const timeoutMs = boundedInteger(params.timeout_ms, 30_000, 1, 60_000);
        return Promise.race([
            run.done,
            new Promise((resolve) => setTimeout(() => resolve(publicRun(run)), timeoutMs)),
        ]);
    }

    async #cancel(runId) {
        const run = this.runs.get(String(runId ?? this.activeRunId ?? ''));
        if (!run) throw errorWithCode('RUN_NOT_FOUND', `unknown run id: ${runId}`);
        if (TERMINAL_STATES.has(run.state)) return publicRun(run);
        run.cancellation_requested = true;
        await this.instructions.cancel();
        return publicRun(run);
    }

    #latestEvidence() {
        const runs = [...this.runs.values()];
        const run = runs.reverse().find((candidate) => TERMINAL_STATES.has(candidate.state));
        return run ? publicRun(run) : null;
    }

    async #respawn(params) {
        await this.body.request('player.respawn', {});
        const timeoutMs = boundedInteger(params.timeout_ms, 10_000, 500, 30_000);
        const deadline = Date.now() + timeoutMs;
        let state = null;
        while (Date.now() < deadline) {
            state = await this.router.execute('!state', {
                waitForCompletion: true,
                timeoutMs: Math.min(3000, Math.max(250, deadline - Date.now())),
            });
            if (state.connected_to_world && Number(state.health) > 0 && state.current_screen !== 'DeathScreen') {
                return state;
            }
            await new Promise((resolve) => setTimeout(resolve, 100));
        }
        const error = errorWithCode('RESPAWN_TIMEOUT', 'Andy did not reach a living in-world state after respawn request');
        error.state = state;
        throw error;
    }

    #trimRuns() {
        while (this.runs.size > this.maxRuns) {
            const oldest = this.runs.keys().next().value;
            if (oldest === this.activeRunId) break;
            const run = this.runs.get(oldest);
            this.runs.delete(oldest);
            if (this.idempotency.get(run.idempotency_key) === oldest) {
                this.idempotency.delete(run.idempotency_key);
            }
        }
    }
}

export const cognitionControlProtocol = Object.freeze({
    requestSchema: CONTROL_SCHEMA,
    responseSchema: RESPONSE_SCHEMA,
});
