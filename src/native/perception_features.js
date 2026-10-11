const clamp = value => Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
const name = value => String(value ?? '').replace(/^minecraft:/, '');
import { lavaPoolEvidence } from './lava_pool_concept.js';

// Adapter boundary: future vision can supply the same bounded features.
export function experienceFromTelemetry(state, timestamp = Date.now()) {
    if (!state.connected_to_world) return {};
    const ray = state.raycast?.type === 'block' ? state.raycast : {};
    const fluid = state.visual_fluid_raycast?.type === 'block' ? state.visual_fluid_raycast : {};
    const keys = state.client_keys ?? state.motor ?? {};
    const interacting = Boolean(keys.attack || keys.use);
    const block = name(ray.block);
    const placing = keys.use ? name(state.selected_item?.item) : '';
    const strength = predicate => Math.max(predicate(block) ? (interacting ? 1 : 0.65) : 0,
        predicate(placing) ? 0.8 : 0);
    const environment = state.environment_perception;
    const local = environment?.valid ? environment.features ?? {} : {};
    return {
        ...lavaPoolEvidence(state, timestamp).features,
        ...Object.fromEntries(Object.entries(local).filter(([, value]) => Number.isFinite(value))
            .map(([key, value]) => [key, clamp(value)])),
        ...Object.fromEntries(Object.entries(state.surface_perception ?? {}).map(([key, value]) => [`surface_${key}`, clamp(value)])),
        log: strength(id => /(?:_log|_wood|_stem|_hyphae)$/.test(id)),
        leaves: strength(id => /_leaves$/.test(id)),
        water: state.touching_water || state.submerged_in_water ? 1
            : name(fluid.fluid) === 'water' || name(fluid.block) === 'water' ? 0.8 : 0,
    };
}
