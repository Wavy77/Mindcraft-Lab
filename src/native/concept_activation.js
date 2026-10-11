import { experienceFromTelemetry } from './perception_features.js';
import { evaluateSurface } from './surface_concept.js';
import { evaluateCave } from './cave_concept.js';
import { evaluateLavaPool, lavaPoolEvidence } from './lava_pool_concept.js';
export { experienceFromTelemetry } from './perception_features.js';

// Observational only: this module has no planner, command, or world-query API.
export const CONCEPTS = ['LOG', 'LEAVES', 'WATER', 'TREE', 'CAVE', 'RIVER', 'SURFACE', 'LAVA_POOL'];
const clamp = value => Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
const round = value => Math.round(clamp(value) * 1000) / 1000;
export class ConceptActivationObserver {
    constructor({ threshold = 0.05, decayMs = 1500 } = {}) {
        this.threshold = threshold;
        this.decayMs = decayMs;
        this.values = Object.fromEntries(CONCEPTS.map(key => [key, 0]));
        this.edges = {};
        this.reported = null;
        this.lastMs = null;
        this.assessments = {};
    }

    update(features = {}, now = Date.now()) {
        const elapsed = this.lastMs === null ? 0 : Math.max(0, now - this.lastMs);
        this.lastMs = now;
        const decay = Math.exp(-elapsed / this.decayMs);
        const edges = {};
        const contribute = (source, target, value) => { edges[`${source}->${target}`] = round(value); };
        contribute('perception.log', 'LOG', clamp(features.log));
        contribute('perception.leaves', 'LEAVES', clamp(features.leaves));
        contribute('perception.water', 'WATER', clamp(features.water));
        const updateValue = (concept, raw) => {
            const value = Math.max(clamp(raw), this.values[concept] * decay);
            this.values[concept] = value < 0.005 ? 0 : value;
        };
        for (const concept of ['LOG', 'LEAVES', 'WATER']) {
            updateValue(concept, edges[`perception.${concept.toLowerCase()}->${concept}`]);
        }
        contribute('LOG', 'TREE', 0.35 * this.values.LOG);
        contribute('LEAVES', 'TREE', 0.4 * this.values.LEAVES);
        // Water alone is not evidence distinguishing a river from a bucket,
        // pool, or ocean. Reserved richer perception input defaults to zero.
        contribute('perception.river_context', 'RIVER', clamp(features.river_context));
        for (const concept of ['TREE', 'RIVER']) {
            updateValue(concept, Object.entries(edges).filter(([key]) => key.endsWith(`->${concept}`))
                .reduce((sum, [, value]) => sum + value, 0));
        }
        for (const [concept, evaluate] of [['SURFACE', evaluateSurface], ['CAVE', evaluateCave], ['LAVA_POOL', evaluateLavaPool]]) {
            const assessment = evaluate(features);
            for (const [key, value] of Object.entries(assessment.contributions)) {
                contribute(`perception.${concept.toLowerCase()}_${key}`, concept, value);
            }
            for (const [key, value] of Object.entries(assessment.inhibition)) {
                contribute(`perception.${concept.toLowerCase()}_${key}`, `${concept}_INHIBITION`, value);
            }
            const tau = assessment.raw > this.values[concept] ? 500 : 1500;
            this.values[concept] += (assessment.raw - this.values[concept]) * (1 - Math.exp(-elapsed / tau));
            if (this.values[concept] < 0.005) this.values[concept] = 0;
            this.assessments[concept] = { ...assessment, activation: round(this.values[concept]) };
        }
        this.edges = edges;
        const snapshot = this.snapshot();
        const changes = (current, previous) => Object.entries(current).flatMap(([key, value]) => {
            const before = previous?.[key] ?? 0;
            return !previous || Math.abs(value - before) >= this.threshold || (value === 0 && before !== 0)
                ? [{ id: key, previous: before, value }] : [];
        });
        const activation_changes = changes(snapshot.values, this.reported?.values);
        const edge_changes = changes(snapshot.edges, this.reported?.edges);
        if (!activation_changes.length && !edge_changes.length) return null;
        // Compare against the last reported value, so small changes accumulate.
        this.reported ??= { values: {}, edges: {} };
        for (const change of activation_changes) this.reported.values[change.id] = change.value;
        for (const change of edge_changes) this.reported.edges[change.id] = change.value;
        return { ...snapshot, at: new Date(now).toISOString(), activation_changes, edge_changes,
            features: Object.fromEntries(Object.entries(features).map(([key, value]) => [key, round(value)])),
            action_edges_changed: false };
    }

    snapshot() {
        return { schema: 'andy_concept_activation_v2', observational_only: true,
            values: Object.fromEntries(Object.entries(this.values).map(([key, value]) => [key, round(value)])),
            edges: { ...this.edges }, assessments: structuredClone(this.assessments) };
    }
}

export function attachConceptObserver(body, { onChange = () => {}, now = Date.now } = {}) {
    let observer = new ConceptActivationObserver();
    let context;
    let lastUpdate = -Infinity;
    let lastSample;
    let latestState;
    let lastReceived = -Infinity;
    const publish = (state, timestamp, force = false) => {
        const nextContext = state.connected_to_world
            ? `${state.player_uuid}:${state.dimension}:${state.environment_perception?.context_id ?? ''}` : 'disconnected';
        if (context !== nextContext) {
            observer = new ConceptActivationObserver();
            context = nextContext;
            lastUpdate = -Infinity;
            lastSample = undefined;
        }
        const environment = state.environment_perception;
        // Consume each bounded BODY sample once; ordinary state telemetry remains at 10 Hz.
        if (!force && environment && environment.sample_id === lastSample) return;
        if (!force && !environment && timestamp - lastUpdate < 500) return;
        lastUpdate = timestamp;
        lastSample = environment?.sample_id;
        const age = environment ? timestamp - environment.observed_at_ms : 0;
        const valid = Boolean(state.connected_to_world && environment?.valid
            && age >= -1000 && age <= 1500 && environment.coverage > 0);
        const features = experienceFromTelemetry(environment && !valid
            ? { ...state, environment_perception: { valid: false }, surface_perception: undefined } : state, timestamp);
        const change = observer.update(features, timestamp);
        const snapshot = { ...observer.snapshot(), valid,
            coverage: valid ? clamp(environment.coverage) : 0,
            observation_at_ms: valid ? environment.observed_at_ms : null,
            sample_id: environment?.sample_id ?? null,
            concept_observations: { LAVA_POOL: lavaPoolEvidence(state, timestamp).observation },
            player_uuid: state.player_uuid ?? null, dimension: state.dimension ?? null };
        body.conceptActivationSnapshot = snapshot;
        // Publish every new sample, even when change-only logging suppresses an entry.
        body.notify?.('concept.activation.publish', snapshot);
        if (change) {
            onChange({ ...change, valid: snapshot.valid, coverage: snapshot.coverage });
            body.emit('concept.activation', change);
        }
    };
    const listener = state => {
        latestState = state;
        lastReceived = now();
        publish(state, lastReceived);
    };
    const disconnect = () => {
        latestState = undefined;
        publish({ connected_to_world: false }, now(), true);
    };
    const staleTimer = setInterval(() => {
        const timestamp = now();
        if (latestState && timestamp - lastReceived > 1500) disconnect();
    }, 500);
    staleTimer.unref?.();
    body.on('state.telemetry', listener);
    body.on('disconnected', disconnect);
    return () => {
        clearInterval(staleTimer);
        body.off('state.telemetry', listener);
        body.off('disconnected', disconnect);
    };
}
