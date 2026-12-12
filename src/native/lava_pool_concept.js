import { lavaScenarioFeatures } from './lava_pool_scenarios.js';
import { spatialConcept, spatialContributions, spatialActivation } from './spatial_concepts.js';
const clamp = value => Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
const RULE = spatialConcept('LAVA_POOL').rule;

// Pure V1 evidence scoring. Connected source area and breadth, not portal-task success.
export function evaluateLavaPool(features) {
    const contributions = spatialContributions('LAVA_POOL',features);
    return { raw: spatialActivation('LAVA_POOL',features), contributions, inhibition: {} };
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
        features: { ...lavaScenarioFeatures(view, valid, timestamp), lava_pool_known: valid ? 1 : 0,
            lava_pool_area: valid ? clamp(counts[0] / RULE.area_full_sources) : 0,
            lava_pool_breadth: valid ? clamp((Math.min(counts[1], counts[2]) - RULE.breadth_min_span) / RULE.breadth_full_additional) : 0 },
    };
}
