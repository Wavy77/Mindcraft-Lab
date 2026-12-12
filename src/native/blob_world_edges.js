const AXES = ['x', 'y', 'z'];
const FACE = { west: ['x', 0], east: ['x', 1], down: ['y', 0], up: ['y', 1], north: ['z', 0], south: ['z', 1] };
const EDGE_TOLERANCE = .125;
const coordinate = ({ x, y, z }) => `${x},${y},${z}`;

function faceHit(ray, block) {
    const face = FACE[block?.face];
    if (!face || !ray?.hit) return null;
    if (!AXES.every(axis => ray.hit[axis] >= block[axis] - 1e-6 && ray.hit[axis] <= block[axis] + 1 + 1e-6)) return null;
    return Math.abs(ray.hit[face[0]] - block[face[0]] - face[1]) <= 1e-6 ? face : null;
}

function segment(kind, a, face, side, plane, b) {
    const [normal, offset] = face;
    const axis = AXES.find(name => name !== normal && name !== side);
    const start = { x: a.x, y: a.y, z: a.z, [normal]: a[normal] + offset, [side]: plane };
    const supports = [a, ...(b ? [b] : [])].map(block => ({ key: coordinate(block), block: block.block }));
    const materials = supports.map(block => block.block).sort();
    const strip = JSON.stringify([kind, materials, axis, AXES.filter(name => name !== axis).map(name => start[name])]);
    const outside = kind === 'silhouette'
        ? coordinate({ ...a, [side]: a[side] + (plane === a[side] ? -1 : 1) }) : null;
    return { key: `${strip}@${start[axis]}`, strip, kind, axis, start, supports, outside };
}

/** Convert only boundaries with a unique observed world-space segment. */
export function observedBoundarySegments(view, blobs) {
    if (!blobs.length) return new Map();
    const blocks = new Map(view.blocks.map(block => [coordinate(block), block]));
    const segments = new Map();
    for (const { from, to, kind } of blobs.flatMap(blob => blob.screenEdges)) {
        const first = view.rays[from], second = view.rays[to];
        const a = blocks.get(first?.block && coordinate(first.block));
        const b = blocks.get(second?.block && coordinate(second.block));
        let edge;
        if (kind === 'silhouette') {
            const hit = a ? first : second;
            const block = a ?? b;
            const face = faceHit(hit, block);
            if (!face) continue;
            const candidates = AXES.filter(axis => axis !== face[0]
                && Math.abs(hit.hit[axis] - Math.round(hit.hit[axis])) <= EDGE_TOLERANCE);
            if (candidates.length !== 1) continue;
            const [side] = candidates;
            edge = segment(kind, block, face, side, Math.round(hit.hit[side]));
        } else if (kind === 'material') {
            const face = faceHit(first, a);
            if (!face || face !== faceHit(second, b)) continue;
            const different = AXES.filter(axis => a[axis] !== b[axis]);
            const [side] = different;
            if (different.length !== 1 || side === face[0] || Math.abs(a[side] - b[side]) !== 1) continue;
            edge = segment(kind, a, face, side, Math.max(a[side], b[side]), b);
        } else continue;
        // A corner may supply two independent visible faces for the same unit segment.
        const identity = JSON.stringify([edge.key, edge.supports]);
        segments.set(identity, edge);
    }
    return segments;
}

export function boundaryTracks(segments) {
    const strips = new Map();
    for (const segment of segments) {
        if (!strips.has(segment.strip)) strips.set(segment.strip, []);
        strips.get(segment.strip).push(segment);
    }
    const tracks = [];
    for (const units of strips.values()) {
        units.sort((a, b) => a.start[a.axis] - b.start[b.axis]);
        let track, oldest;
        for (const unit of units) {
            const { axis, start, key, firstSeenAtMs, lastSeenAtMs, kind } = unit;
            const end = { ...start, [axis]: start[axis] + 1 };
            if (!track || start[axis] !== track.end[axis]) {
                track = { id: key, kind, axis, start, end, firstSeenAtMs, lastSeenAtMs, segmentCount: 1 };
                oldest = unit;
                tracks.push(track);
                continue;
            }
            if (unit.sequence < oldest.sequence) {
                track.id = key;
                oldest = unit;
            }
            track.end = end;
            track.firstSeenAtMs = Math.min(track.firstSeenAtMs, firstSeenAtMs);
            track.lastSeenAtMs = Math.max(track.lastSeenAtMs, lastSeenAtMs);
            track.segmentCount++;
        }
    }
    return tracks;
}
