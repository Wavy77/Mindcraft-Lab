import { EventEmitter } from 'node:events';
import { readFileSync } from 'node:fs';

// Shared with BODY's SensorySnapshotBuffer; extensions require an explicit sensory field.
const schema = JSON.parse(readFileSync(new URL('./perception_schema.json', import.meta.url), 'utf8'));
function project(value, shape) {
    if (shape === true) return typeof value === 'boolean' || typeof value === 'string' && value.length <= 4096
        || typeof value === 'number' && Number.isFinite(value) ? value : undefined;
    if (shape.$numericMap) return value && typeof value === 'object' && !Array.isArray(value)
        ? Object.fromEntries(Object.entries(value).filter(([key,count]) => new RegExp(shape.$numericMap).test(key)
            && Number.isFinite(count) && count >= 0).slice(0,shape.$max)) : undefined;
    if (shape.$items) return Array.isArray(value)
        ? value.slice(0, shape.$max).map(v => project(v, shape.$items)).filter(v => v !== undefined) : undefined;
    if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
    return Object.fromEntries(Object.entries(shape).flatMap(([key, child]) => {
        const clean = project(value[key], child);
        return clean === undefined ? [] : [[key, clean]];
    }));
}
export function sensorySnapshot(state, timestamp = Date.now()) {
    const clean = project(state, schema) ?? {};
    const environment = clean.environment_perception;
    return { ...clean, schema: 'andy_sensory_snapshot_v1',
        sample_id: environment?.sample_id ?? null, context_id: environment?.context_id ?? null,
        observed_at_ms: environment?.observed_at_ms ?? timestamp,
        valid: Boolean(clean.connected_to_world && environment?.valid), coverage: environment?.coverage ?? 0,
        sources: { view: 'world_raycast', environment: 'privileged_world_measurement',
            lava_patch: environment?.view?.lava_patch?.source ?? 'unavailable', body: 'client_state' } };
}
const contextKey = s => JSON.stringify([s.connected_to_world, s.player_uuid, s.dimension, s.context_id]);

/** Read-only, bounded local access for concept systems. Requests never invoke scorers. */
export class PerceptionStream extends EventEmitter {
    #samples = [];
    constructor({ now = Date.now, retentionMs = 10000, maxSamples = 20, requestLatest, requestCategory } = {}) {
        super(); this.now = now; this.retentionMs = Math.max(1,Math.min(10000,Number.isFinite(retentionMs)?retentionMs:10000)); this.maxSamples = Math.max(1,Math.min(20,Number.isFinite(maxSamples)?maxSamples:20));
        this.requestLatest = requestLatest; this.#samples = []; this.lastReceived = -Infinity;
        if (requestCategory) {
            const scopedRequests = category => Object.freeze({
                requestLatest: ({ timeoutMs } = {}) => requestCategory({ category, timeoutMs }),
                requestHistory: ({ timeoutMs } = {}) => requestCategory({ category, history: true, timeoutMs }),
            });
            this.exteroception = scopedRequests('exteroception');
            this.proprioception = scopedRequests('proprioception');
            this.terrainRays = scopedRequests('terrain_rays');
        }
    }
    capture(state, timestamp = this.now()) {
        this.lastReceived = timestamp;
        const snapshot = sensorySnapshot(state, timestamp);
        const key = contextKey(snapshot);
        if (this.context !== key) { this.#samples = []; this.context = key; }
        const last = this.#samples.at(-1);
        // One immutable body/environment pairing per source sample, regardless of telemetry rate.
        if (snapshot.sample_id != null && last?.sample_id === snapshot.sample_id) return structuredClone(last);
        this.#samples.push(structuredClone(snapshot)); this.prune(timestamp);
        this.emit('sample', structuredClone(snapshot));
        return snapshot;
    }
    prune(timestamp = this.now()) {
        this.#samples = this.#samples.filter(s => timestamp - s.observed_at_ms <= this.retentionMs).slice(-this.maxSamples);
    }
    latest(timestamp = this.now()) {
        const snapshot = this.#samples.at(-1);
        const age_ms = snapshot ? timestamp - snapshot.observed_at_ms : null;
        return { schema: 'andy_sensory_latest_v1', available: Boolean(snapshot?.valid && age_ms >= -1000 && age_ms <= 1500),
            stale: age_ms == null || age_ms < -1000 || age_ms > 1500, age_ms,
            snapshot: snapshot ? structuredClone(snapshot) : null };
    }
    history(timestamp = this.now()) { this.prune(timestamp); return structuredClone(this.#samples); }
    subscribe(listener, { replayLatest = true } = {}) {
        const wrapped = sample => listener(structuredClone(sample));
        this.on('sample', wrapped);
        if (replayLatest && this.#samples.length) listener(structuredClone(this.#samples.at(-1)));
        return () => this.off('sample', wrapped);
    }
    clear() { this.#samples = []; this.context = undefined; this.lastReceived = -Infinity; }
}
