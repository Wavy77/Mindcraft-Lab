import { readFile } from 'node:fs/promises';
import { verifyEpisode } from './episode_importer.js';

export async function proposeProcedure(episodePaths, options = {}) {
    if (!Array.isArray(episodePaths) || episodePaths.length < 2) {
        throw new Error('at least two compatible demonstrations are required');
    }
    const episodes = [];
    for (const episodePath of episodePaths) {
        const verification = await verifyEpisode(episodePath);
        const events = (await readFile(episodePath, 'utf8')).trim().split('\n').map(JSON.parse);
        episodes.push({ episodePath, verification, events });
    }
    const signatures = episodes.map(({ events }) => motorSignature(events));
    if (!signatures.every((signature) => signature === signatures[0])) {
        throw new Error('demonstrations do not have compatible motor transition signatures');
    }
    const durations = episodes.map(({ events }) => durationNanos(events));
    const mouseCurves = episodes.map(({ events }) => normalizedMouseCurve(events));
    return {
        schema: 'procedural_memory_candidate_v1',
        name: options.name ?? 'unapproved_native_motor_procedure',
        approval_state: 'pending_hippocampal_review',
        source_episodes: episodes.map(({ episodePath, verification }) => ({
            path: episodePath,
            sha256: verification.sha256,
        })),
        motor_transition_signature: signatures[0],
        timing_nanos: { min: Math.min(...durations), max: Math.max(...durations) },
        normalized_mouse_curves: mouseCurves,
        landmarks: options.landmarks ?? [],
        required_items: options.requiredItems ?? [],
        semantic_success_conditions: options.successConditions ?? [],
    };
}

function motorSignature(events) {
    return events
        .filter((event) => event.type === 'motor.applied')
        .map((event) => Object.entries(event.motor)
            .filter(([key, value]) => typeof value === 'boolean' && value)
            .map(([key]) => key).sort().join('+') || 'neutral')
        .join('>');
}

function durationNanos(events) {
    const header = events.find((event) => event.type === 'episode.header');
    const footer = events.find((event) => event.type === 'episode.footer');
    return Math.max(0, Number(footer?.monotonic_nanos ?? 0) - Number(header?.monotonic_nanos ?? 0));
}

function normalizedMouseCurve(events) {
    const samples = events.filter((event) => event.type === 'motor.applied'
        && (event.motor?.mouse_dx || event.motor?.mouse_dy));
    if (samples.length === 0) return [];
    const start = samples[0].monotonic_nanos;
    const span = Math.max(1, samples.at(-1).monotonic_nanos - start);
    return samples.map((event) => ({
        t: (event.monotonic_nanos - start) / span,
        dx: event.motor.mouse_dx,
        dy: event.motor.mouse_dy,
    }));
}
