const CLOSE_LIMIT = 3;
const FAR_LIMIT = 8;
export const OPPOSITE = Object.freeze({ up: 'down', down: 'up', left: 'right', right: 'left', front: 'back', back: 'front' });
const cellKey = ({ x, y, z }) => `${x},${y},${z}`;

function withinRange(a, b) {
    let squared = 0;
    for (const axis of ['x', 'y', 'z']) {
        const gap = Math.max(0, a.min[axis] - b.max[axis], b.min[axis] - a.max[axis]);
        squared += gap * gap;
    }
    return squared <= FAR_LIMIT ** 2;
}

function closestCells(fromCells, toCells) {
    let closest = null;
    let squared = FAR_LIMIT ** 2 + 1;
    for (const from of fromCells) {
        for (const to of toCells) {
            const dx = to.x - from.x;
            const dy = to.y - from.y;
            const dz = to.z - from.z;
            const candidate = dx * dx + dy * dy + dz * dz;
            if (candidate < squared) {
                closest = { from, to, dx, dy, dz };
                squared = candidate;
                if (squared === 1) return { ...closest, squared };
            }
        }
    }
    return squared <= FAR_LIMIT ** 2 && closest ? { ...closest, squared } : null;
}

export function blobDirection({ dx, dy, dz }, sin = 0, cos = 1) {
    // Match ViewRayGrid's horizontal axes. Keep up/down tied to world Y.
    const right = -dx * cos - dz * sin;
    const front = -dx * sin + dz * cos;
    const epsilon = 1e-9;
    if (Math.abs(dy) + epsilon >= Math.max(Math.abs(right), Math.abs(front))) return dy > 0 ? 'up' : 'down';
    if (Math.abs(right) + epsilon >= Math.abs(front)) return right > 0 ? 'right' : 'left';
    return front > 0 ? 'front' : 'back';
}

function relationBetween(from, to, sin, cos) {
    if (!withinRange(from.bounds, to.bounds)) return null;
    const pair = closestCells(from.worldCells, to.worldCells);
    if (!pair) return null;
    const { squared } = pair;
    return {
        from: from.id, to: to.id, direction: blobDirection(pair, sin, cos),
        distance: squared === 1 ? 'touching' : squared <= CLOSE_LIMIT ** 2 ? 'close' : 'far',
        distanceBlocks: Math.sqrt(squared), cells: { from: pair.from, to: pair.to }
    };
}

function reverse(edge) {
    return { ...edge, from: edge.to, to: edge.from, direction: OPPOSITE[edge.direction],
        cells: { from: edge.cells.to, to: edge.cells.from } };
}

export function isForwardRelation(edge) {
    return edge.direction === 'up' || edge.direction === 'right' || edge.direction === 'front';
}

/** Relate frame-local grid patches using the world blocks their rays observed. */
export function buildPatchGraph(patches, yaw) {
    const radians = yaw * Math.PI / 180;
    const sin = Math.sin(radians);
    const cos = Math.cos(radians);
    const footprints = patches.map(patch => new Set(patch.worldCells.map(cellKey)));
    const edges = [];
    const overlaps = [];
    for (let i = 0; i < patches.length; i++) {
        const from = patches[i];
        for (let j = i + 1; j < patches.length; j++) {
            const to = patches[j];
            const sharedBlocks = to.worldCells.filter(cell => footprints[i].has(cellKey(cell))).length;
            if (sharedBlocks) {
                overlaps.push({ from: from.id, to: to.id, sharedBlocks });
                continue;
            }
            const edge = relationBetween(from, to, sin, cos);
            if (edge) edges.push(isForwardRelation(edge) ? edge : reverse(edge));
        }
    }
    return { edges, overlaps };
}

function foregroundComponents(neighbors) {
    const remaining = new Set(neighbors.keys());
    const components = [];
    for (const id of remaining) {
        remaining.delete(id);
        const component = [id];
        for (const member of component) {
            for (const next of neighbors.get(member)) {
                if (remaining.delete(next)) component.push(next);
            }
        }
        components.push(component.sort());
    }
    return components;
}

/** Build a single-observation graph from detectBlobs. Each edge describes its target relative to its source. */
export function buildBlobGraph(blobs, { contextBlobIds = [], worldDirections = false } = {}) {
    const context = new Set(contextBlobIds);
    const first = blobs[0];
    if (blobs.some(blob => blob.sampleId !== first.sampleId || blob.contextId !== first.contextId
        || blob.observedAtMs !== first.observedAtMs || blob.pose?.yaw !== first.pose?.yaw)) {
        throw new RangeError('Blob graph requires blobs from a single observation');
    }
    const yaw = !worldDirections && Number.isFinite(first?.pose?.yaw) ? first.pose.yaw : 0;
    const radians = yaw * Math.PI / 180;
    const sin = Math.sin(radians);
    const cos = Math.cos(radians);
    const nodes = blobs.map(blob => ({ ...blob, context: context.has(blob.id) }))
        .sort((a, b) => a.id.localeCompare(b.id));
    const neighbors = new Map(nodes.filter(node => !node.context).map(node => [node.id, []]));
    const edges = [];
    for (let i = 0; i < nodes.length; i++) {
        const from = nodes[i];
        for (let j = i + 1; j < nodes.length; j++) {
            const to = nodes[j];
            const edge = relationBetween(from, to, sin, cos);
            if (!edge) continue;
            edges.push(edge, reverse(edge));
            if (edge.distance !== 'far' && !from.context && !to.context) {
                neighbors.get(from.id).push(to.id);
                neighbors.get(to.id).push(from.id);
            }
        }
    }
    return { nodes, edges, components: foregroundComponents(neighbors), yaw };
}
