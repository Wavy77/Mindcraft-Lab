// Geological material contributes only in the presence of local enclosure.
const clamp = value => Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
export function evaluateCave(features) {
    const enclosure = clamp(features.enclosure);
    const contributions = {
        burial: enclosure * 0.65 * clamp(features.burial),
        geology: enclosure * 0.35 * clamp(features.geology),
    };
    const support = contributions.burial + contributions.geology;
    const inhibition = { sky: support * 0.8 * clamp(features.sky) };
    return { raw: clamp(support - inhibition.sky), contributions, inhibition };
}
