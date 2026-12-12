// Resource approach defaults. The historical concept alias remains compatible.
export const CONCEPT_APPROACH_TRIAL = 'construct-nether-concept-v1';

export function conceptApproachOptions(input) {
    const command = String(input).trim().replace(/^\/(?:andy|nd)\s+/i, '')
        .toLowerCase().replace(/\s+/g, ' ');
    return command === 'construct nether concept'
        ? { conceptApproachTrial: CONCEPT_APPROACH_TRIAL } : {};
}

export function conceptApproachPayload(block, options = {}) {
    const name = String(block).replace(/^minecraft:/, '').toLowerCase();
    const blacklist = options.conceptPathfindingBlacklist ?? [];
    return blacklist.includes('*') || blacklist.includes(name)
        ? { approach_trial: 'voxel' }
        : { approach_trial: options.conceptApproachTrial ?? CONCEPT_APPROACH_TRIAL };
}
