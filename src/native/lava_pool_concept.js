const clamp = value => Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;

// Pure V1 evidence scoring. Connected source area and breadth, not portal-task success.
export function evaluateLavaPool(features) {
    const area = clamp(features.lava_pool_area);
    const breadth = clamp(features.lava_pool_breadth);
    const known = clamp(features.lava_pool_known);
    const contributions = { area: known * area * 0.25, breadth: known * area * breadth * 0.75 };
    return { raw: clamp(contributions.area + contributions.breadth), contributions, inhibition: {} };
}

export function lavaPoolEvidence(state, timestamp = Date.now()) {
    const view = state.environment_perception?.view;
    const patch = view?.lava_patch;
    const age = timestamp - patch?.observed_at_ms;
    const counts = [patch?.source_blocks, patch?.span_x, patch?.span_z];
    const valid = Boolean(state.connected_to_world && state.environment_perception?.valid && view?.valid && patch?.valid
        && Number.isFinite(age) && age >= -1000 && age <= 1500
        && counts.every(value => Number.isInteger(value) && value >= 0)
        && counts[0] <= 512 && (counts[0] === 0 || counts[1] > 0 && counts[2] > 0));
    return {
        observation: { valid, coverage: valid ? 1 : 0,
            observation_at_ms: valid ? patch.observed_at_ms : null,
            sample_id: view?.sample_id ?? null, source: patch?.source ?? 'unavailable',
            scope: patch?.scope ?? null, seed: patch?.seed ?? null, limited: Boolean(patch?.limited) },
        features: { lava_pool_known: valid ? 1 : 0,
            lava_pool_area: valid ? clamp(counts[0] / 16) : 0,
            lava_pool_breadth: valid ? clamp((Math.min(counts[1], counts[2]) - 1) / 3) : 0 },
    };
}
