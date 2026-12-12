const FACE_NEIGHBORS = [[-1, 0, 0], [1, 0, 0], [0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1]];
const DEPTH_JUMP = 2; // Blocks along the sampled rays.
const ASPECT_RATIO = 1.5;

const key = ({ x, y, z }) => `${x},${y},${z}`;
const xyz = ({ x, y, z }) => ({ x, y, z });
const isPosition = p => p && Number.isInteger(p.x) && Number.isInteger(p.y) && Number.isInteger(p.z);

function faceAdjacent(a, b) {
    return Math.abs(a.x - b.x) + Math.abs(a.y - b.y) + Math.abs(a.z - b.z) === 1;
}

function coplanarHits(a, b) {
    if (!a.hit || !b.hit || a.face !== b.face) return false;
    const axis = { east: 'x', west: 'x', up: 'y', down: 'y', north: 'z', south: 'z' }[a.face];
    return axis !== undefined && Math.abs(a.hit[axis] - b.hit[axis]) < 1e-6;
}

function edgeKind(a, b) {
    if (!a || !b || (!a.voxel && !b.voxel)) return null;
    if (!a.voxel || !b.voxel) return 'silhouette';
    if (a.voxel === b.voxel) return null;
    if (a.voxel.block !== b.voxel.block) return 'material';
    if (Math.abs(a.distance - b.distance) >= DEPTH_JUMP && !faceAdjacent(a.voxel, b.voxel)
        && !coplanarHits(a, b)) return 'depth';
    return null;
}

export function describeBlob(members, metadata = {}) {
    const worldCells = members.map(xyz).sort((a, b) => a.y - b.y || a.x - b.x || a.z - b.z);
    const anchor = worldCells[0];
    const min = xyz(anchor);
    const max = xyz(anchor);
    for (const cell of worldCells) {
        for (const axis of ['x', 'y', 'z']) {
            min[axis] = Math.min(min[axis], cell[axis]);
            max[axis] = Math.max(max[axis], cell[axis]);
        }
    }
    const sizeXYZ = { x: max.x - min.x + 1, y: max.y - min.y + 1, z: max.z - min.z + 1 };
    const spans = Object.values(sizeXYZ).filter(size => size > 1).length;
    const kind = spans === 0 ? 'block' : spans === 1 ? 'edge' : 'blob';
    const lateral = Math.max(sizeXYZ.x, sizeXYZ.z);
    let orientation = 'mixed';
    if (worldCells.length === 1) orientation = 'undetermined';
    else if (sizeXYZ.y >= ASPECT_RATIO * lateral) orientation = 'vertical';
    else if (lateral >= ASPECT_RATIO * sizeXYZ.y) orientation = 'horizontal';

    const blockId = members[0].block;
    return {
        id: `${blockId}@${key(anchor)}`, ...metadata, blockId, anchor, bounds: { min, max }, sizeXYZ,
        voxelCount: worldCells.length, kind, orientation, worldCells, rayCells: [], screenEdges: []
    };
}

export function connectedBlobMembers(visible) {
    const visited = new Set();
    const components = [];
    for (const [position, voxel] of visible) {
        if (visited.has(position)) continue;
        const members = [voxel];
        visited.add(position);
        for (const cell of members) {
            for (const [dx, dy, dz] of FACE_NEIGHBORS) {
                const neighbor = `${cell.x + dx},${cell.y + dy},${cell.z + dz}`;
                const next = visible.get(neighbor);
                if (next?.block === voxel.block && !visited.has(neighbor)) {
                    visited.add(neighbor);
                    members.push(next);
                }
            }
        }
        components.push(members);
    }
    return components;
}

/** Detects visible blobs in a perception snapshot or a bare eye view. IDs describe one frame. */
export function detectBlobs(frame) {
    const environment = frame?.environment_perception;
    const view = environment?.view ?? frame;
    if (frame?.valid === false || view?.valid !== true || !Array.isArray(view.blocks)
        || !Array.isArray(view.rays) || !Number.isInteger(view.grid_width) || view.grid_width < 1) return [];

    const width = view.grid_width;
    // The sensory projection preserves ray order, even when it omits explicit cell IDs.
    const blocks = new Map(view.blocks.filter(b => isPosition(b) && typeof b.block === 'string' && b.block.length)
        .map(b => [key(b), b]));
    const visible = new Map();
    const rays = view.rays.map(ray => {
        if (ray?.type === 'miss') return { voxel: null };
        if (ray?.type !== 'block' || !isPosition(ray.block)) return null;
        const position = key(ray.block);
        const voxel = blocks.get(position);
        if (!voxel) return null;
        visible.set(position, voxel);
        return { voxel, distance: ray.distance ?? voxel.distance, face: voxel.face, hit: ray.hit ?? voxel.hit };
    });

    const metadata = {
        sampleId: view.sample_id ?? environment?.sample_id ?? frame.sample_id ?? null,
        contextId: environment?.context_id ?? frame.context_id ?? null,
        observedAtMs: view.observed_at_ms ?? environment?.observed_at_ms ?? frame.observed_at_ms ?? null,
        pose: { eye: view.eye ? xyz(view.eye) : null, yaw: view.yaw ?? null, pitch: view.pitch ?? null }
    };
    const blobs = connectedBlobMembers(visible).map(members => describeBlob(members, metadata));
    const membership = new Map();
    blobs.forEach((blob, i) => blob.worldCells.forEach(cell => membership.set(key(cell), i)));

    const rayBlobs = rays.map(ray => ray?.voxel ? blobs[membership.get(key(ray.voxel))] : null);
    function attachEdge(from, to, orientation) {
        const kind = edgeKind(rays[from], rays[to]);
        if (kind === null) return;
        const edge = { from, to, orientation, kind };
        const first = rayBlobs[from];
        const second = rayBlobs[to];
        if (first) first.screenEdges.push(edge);
        if (second && second !== first) second.screenEdges.push({ ...edge });
    }

    for (let i = 0; i < rays.length; i++) {
        rayBlobs[i]?.rayCells.push(i);
        if (i % width < width - 1) attachEdge(i, i + 1, 'vertical');
        attachEdge(i, i + width, 'horizontal');
    }
    return blobs;
}
