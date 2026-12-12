const AXES = ['x', 'y', 'z'];
const PLANES = { up: 'xz', down: 'xz', north: 'xy', south: 'xy', east: 'yz', west: 'yz' };
const key = ({ x, y, z }) => `${x},${y},${z}`;
const MAX_PREVIEW_SIZE = 64;

function patchShape(hits) {
    if (hits.length < 2) return null;
    if (hits.every(hit => hit.row === hits[0].row)) return { kind: 'edge', axis: 'horizontal', order: 'column' };
    if (hits.every(hit => hit.column === hits[0].column)) return { kind: 'edge', axis: 'vertical', order: 'row' };
    if (hits.length < 3) return null;
    const [a, b] = hits;
    const spansArea = hits.some(c => (b.row - a.row) * (c.column - a.column) !== (c.row - a.row) * (b.column - a.column));
    return spansArea ? { kind: 'blob' } : null;
}

function preview(shape, hits) {
    if (shape.kind === 'edge') {
        const ordered = [...hits].sort((a, b) => a[shape.order] - b[shape.order]);
        const start = ordered[0].point;
        const end = ordered.at(-1).point;
        const direction = Object.fromEntries(AXES.map(axis => [axis, end[axis] - start[axis]]));
        const length = Math.hypot(direction.x, direction.y, direction.z);
        if (length === 0) return null;
        for (const axis of AXES) direction[axis] /= length;
        return { shape: 'line', anchor: start, direction, size: Math.min(length, MAX_PREVIEW_SIZE) };
    }
    const counts = new Map();
    for (const hit of hits) if (PLANES[hit.face]) counts.set(PLANES[hit.face], (counts.get(PLANES[hit.face]) ?? 0) + 1);
    const spans = Object.fromEntries(AXES.map(axis => {
        const values = hits.map(hit => hit.point[axis]);
        return [axis, Math.max(...values) - Math.min(...values)];
    }));
    const plane = ['xz', 'xy', 'yz'].sort((a, b) => (counts.get(b) ?? 0) - (counts.get(a) ?? 0)
        || spans[b[0]] + spans[b[1]] - spans[a[0]] - spans[a[1]])[0];
    const [u, v] = plane;
    const midpoint = axis => hits.reduce((sum, hit) => sum + hit.point[axis], 0) / hits.length;
    const mu = midpoint(u), mv = midpoint(v);
    const delta = ({ point }) => Math.hypot(point[u] - mu, point[v] - mv);
    const anchor = hits.reduce((best, hit) => delta(hit) < delta(best) ? hit : best).point;
    const radius = Math.max(...hits.map(({ point }) => Math.hypot(point[u] - anchor[u], point[v] - anchor[v]))) + .5;
    return { shape: 'ring', anchor, plane, size: Math.min(radius, MAX_PREVIEW_SIZE) };
}

/** Current-view patch previews. Only grid neighbors determine membership. */
export function detectGridPatches(view, worldComponents) {
    const width = view?.grid_width;
    if (!view?.valid || !Number.isInteger(width) || width < 1 || !Array.isArray(view.blocks) || !Array.isArray(view.rays)) return [];
    const blocks = new Map(view.blocks.map(block => [key(block), block]));
    const owners = new Map();
    for (const component of worldComponents) for (const cell of component.worldCells) {
        const position = key(cell);
        if (blocks.has(position)) owners.set(position, component.id);
    }
    const cells = view.rays.map((ray, index) => {
        const id = ray?.type === 'block' && ray.block && key(ray.block);
        const block = blocks.get(id);
        if (typeof block?.block !== 'string' || !block.block) return null;
        const point = AXES.every(axis => Number.isFinite(ray.hit?.[axis])) ? ray.hit
            : { x: block.x + .5, y: block.y + .5, z: block.z + .5 };
        return { id, blockId: block.block, face: block.face, point, position: ray.block,
            index, row: Math.floor(index / width), column: index % width };
    });
    const visited = new Set();
    const patches = [];
    for (const hit of cells) {
        if (!hit || visited.has(hit.index)) continue;
        const component = [hit];
        visited.add(hit.index);
        for (const { index, column } of component) {
            const neighbors = [index - width, index + width];
            if (column > 0) neighbors.push(index - 1);
            if (column < width - 1) neighbors.push(index + 1);
            for (const id of neighbors) if (cells[id]?.blockId === hit.blockId && !visited.has(id)) {
                component.push(cells[id]);
                visited.add(id);
            }
        }
        // Use the ray closest to the screen patch center for each distinct block.
        const row = component.reduce((sum, cell) => sum + cell.row, 0) / component.length;
        const column = component.reduce((sum, cell) => sum + cell.column, 0) / component.length;
        const distance = cell => (cell.row - row) ** 2 + (cell.column - column) ** 2;
        const unique = new Map();
        for (const cell of component) if (!unique.has(cell.id) || distance(cell) < distance(unique.get(cell.id))) unique.set(cell.id, cell);
        const hits = [...unique.values()];
        const shape = patchShape(hits);
        if (!shape) continue;
        const marker = preview(shape, hits);
        if (!marker) continue;
        const worldCells = hits.map(({ position: { x, y, z } }) => ({ x, y, z }));
        const bounds = Object.fromEntries([['min', Math.min], ['max', Math.max]].map(([bound, reduce]) =>
            [bound, Object.fromEntries(AXES.map(axis => [axis, reduce(...worldCells.map(cell => cell[axis]))]))]));
        patches.push({ id: `grid:${hit.index}`, blockId: hit.blockId, kind: shape.kind, axis: shape.axis,
            voxelCount: hits.length, rayCount: component.length, preview: marker, worldCells, bounds,
            worldComponentIds: [...new Set(hits.map(cell => owners.get(cell.id)).filter(Boolean))] });
    }
    return patches;
}
