import { spatialConcept, spatialContributions } from './spatial_concepts.js';

// Shared with the BODY's hypothetical TREE probe; temporal latches remain in the observer.
export const TREE_CONCEPT = spatialConcept('TREE').rule;
export function treeContributions(log, leaves) {
    return spatialContributions('TREE', {log,leaves});
}
