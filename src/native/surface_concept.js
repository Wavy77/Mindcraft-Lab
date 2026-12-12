// Pure evidence scoring. No world access, scheduling, or commands.
const clamp = value => Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
export function evaluateSurface(features) {
    const sky = clamp(features.sky ?? features.surface_sky);
    const nearby = clamp(features.neighbor_sky ?? features.surface_sky);
    const canopy = Math.min(clamp(features.canopy), 1-Math.max(sky, nearby));
    const terrain = clamp(features.terrain ?? features.surface_terrain);
    const burial = clamp(features.burial ?? features.surface_burial);
    const submerged = clamp(features.submerged ?? features.surface_submerged);
    const contributions = { sky: 0.3 * sky, neighbor_sky: 0.4 * nearby, terrain: 0.3 * terrain, canopy: 0.7 * canopy };
    const support = Object.values(contributions).reduce((sum, value) => sum + value, 0);
    const inhibition = { burial: support * 0.85 * burial, submerged: 0.4 * submerged };
    return { raw: clamp(support - inhibition.burial - inhibition.submerged), contributions, inhibition };
}
