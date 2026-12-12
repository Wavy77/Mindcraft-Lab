import assert from 'node:assert/strict';
import test from 'node:test';
import { detectBlobs } from '../../src/native/blob_detector.js';
import { PerceptionStream } from '../../src/native/perception_stream.js';

const LOG = 'minecraft:oak_log';
const LEAVES = 'minecraft:oak_leaves';
const STONE = 'minecraft:stone';
const positionKey = ({ x, y, z }) => `${x},${y},${z}`;
const block = (id, x, y, z, distance = z) => ({ block: id, x, y, z, distance });

function eyeView(width, cells, pose = { yaw: 0, pitch: 0 }) {
    const blocks = new Map();
    const rays = Array.from({ length: width * width }, (_, i) => {
        const hit = cells.get(i);
        if (!hit || hit === 'unavailable') return { type: hit ?? 'miss' };
        const { x, y, z, distance } = hit;
        blocks.set(positionKey(hit), { ...hit });
        return { type: 'block', block: { x, y, z }, distance, hit: hit.hit };
    });
    return {
        valid: true, grid_width: width, eye: { x: 0, y: 2, z: 0 }, ...pose,
        observed_at_ms: 1000, rays, blocks: [...blocks.values()]
    };
}

const edgeKey = ({ from, to, orientation, kind }) => `${from},${to}:${orientation}:${kind}`;
const blobKey = (id, cells) => `${id}/${cells.map(positionKey).sort().join('/')}`;

test('7×7 perception stream supplies IDs, projected ray order, and pose from the same view', () => {
    const tall = [block(LOG, 0, 0, 6), block(LOG, 0, 1, 6), block(LOG, 0, 2, 6)];
    const canopy = [block(LEAVES, -1, 3, 6), block(LEAVES, 0, 3, 6), block(LEAVES, 1, 3, 6)];
    const cells = new Map([[16, tall[2]], [23, tall[1]], [24, tall[1]], [30, tall[0]],
        [8, canopy[0]], [9, canopy[1]], [10, canopy[2]], [17, 'unavailable']]);
    const view = eyeView(7, cells, { yaw: -30, pitch: 15 });
    view.rays.forEach((ray, i) => { ray.view_cell_id = i; });
    const stream = new PerceptionStream({ now: () => 1000 });
    let result;
    stream.subscribe(snapshot => { result = detectBlobs(snapshot); });
    const snapshot = stream.capture({ connected_to_world: true, yaw: 42,
        environment_perception: { valid: true, sample_id: 83, context_id: 5, observed_at_ms: 1000, view } });
    const before = structuredClone(snapshot);
    assert.deepEqual(detectBlobs(snapshot), result);
    assert.deepEqual(snapshot, before);
    assert.deepEqual(result.map(b => [b.blockId, b.orientation, b.voxelCount]),
        [[LEAVES, 'horizontal', 3], [LOG, 'vertical', 3]]);
    const log = result[1];
    assert.deepEqual(log.anchor, { x: 0, y: 0, z: 6 });
    assert.deepEqual(log.sizeXYZ, { x: 1, y: 3, z: 1 });
    assert.deepEqual(log.rayCells, [16, 23, 24, 30]);
    assert.equal(log.sampleId, 83);
    assert.equal(log.contextId, 5);
    assert.equal(log.observedAtMs, 1000);
    assert.deepEqual(log.pose, { eye: { x: 0, y: 2, z: 0 }, yaw: -30, pitch: 15 });
    const edges = log.screenEdges.map(edgeKey);
    assert.ok(edges.includes('9,16:horizontal:material'));
    assert.ok(edges.includes('15,16:vertical:silhouette'));
    assert.ok(!edges.some(edge => /^(16,17|17,24|23,24):/.test(edge)));

    const shifted = eyeView(7, new Map([[15, tall[2]], [22, tall[1]], [29, tall[0]]]), { yaw: -35, pitch: 18 });
    const [nextLog] = detectBlobs(shifted);
    assert.equal(nextLog.id, log.id);
    assert.equal(nextLog.orientation, log.orientation);
    assert.deepEqual(nextLog.rayCells, [15, 22, 29]);
});

test('depth breaks survive identical materials, and unavailable rays do not fill gaps', () => {
    const front = block(STONE, 0, 0, 4);
    const back = block(STONE, 1, 0, 8);
    const isolated = block(STONE, 0, 2, 4);
    const view = eyeView(7, new Map([[0, front], [1, back], [7, 'unavailable'], [14, isolated]]));
    // A catalog position with no supporting ray must not bridge two visible voxels.
    view.blocks.push(block(STONE, 0, 1, 4));
    const blobs = detectBlobs(view);
    assert.deepEqual(blobs.map(b => b.voxelCount), [1, 1, 1]);
    assert.ok(blobs[0].screenEdges.map(edgeKey).includes('0,1:vertical:depth'));
    assert.ok(blobs[1].screenEdges.map(edgeKey).includes('0,1:vertical:depth'));
    assert.ok(!blobs[0].screenEdges.some(e => e.to === 7));
});

test('depth heuristic preserves a coplanar face and does not wrap around rows', () => {
    const front = { ...block(STONE, 0, 0, 4, 4), face: 'north', hit: { x: .5, y: .5, z: 4 } };
    const far = { ...block(STONE, 7, 0, 4, 8), face: 'north', hit: { x: 7.5, y: .5, z: 4 } };
    const view = eyeView(7, new Map([[5, front], [6, far], [7, block(LEAVES, 1, 1, 4)]]));
    const edges = detectBlobs(view).flatMap(b => b.screenEdges);
    assert.ok(!edges.some(e => e.from === 5 && e.to === 6));
    assert.ok(!edges.some(e => e.from === 6 && e.to === 7));
    assert.deepEqual(detectBlobs({ ...view, valid: false }), []);
    assert.deepEqual(detectBlobs(eyeView(7, new Map())), []);
});

function randomInteger(seed) {
    return max => {
        seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
        return Math.floor(seed / 2 ** 32 * max);
    };
}

function labeledGrid(seed) {
    const width = 15;
    const random = randomInteger(seed);
    const types = [LOG, LEAVES, STONE, 'minecraft:white_wool'];
    const cells = new Map();
    // Each stamp is one labeled object, with intentionally different extents.
    const stamps = [
        { left: 1, top: 1, w: 1, h: 3 + random(3), orientation: 'vertical' },
        { left: 8, top: 1, w: 3 + random(3), h: 1, orientation: 'horizontal' },
        { left: 1, top: 8, w: 2, h: 2, orientation: 'mixed' },
        { left: 8, top: 8, w: 1, h: 1, orientation: 'undetermined' }
    ];
    for (const stamp of stamps) {
        stamp.left += random(3);
        stamp.top += random(3);
        stamp.blockId = types[random(types.length)];
        stamp.depth = 6 + random(10);
    }
    // Put two singleton shapes side by side in the view. Alternate material
    // contrast at the same depth with depth contrast at the same material.
    const depthPair = seed % 2 === 0;
    stamps.push(
        { left: 5, top: 14, w: 1, h: 1, orientation: 'undetermined', blockId: STONE, depth: 6 },
        { left: 6, top: 14, w: 1, h: 1, orientation: 'undetermined', blockId: depthPair ? STONE : LOG, depth: depthPair ? 11 : 6 }
    );
    for (const stamp of stamps) {
        const { w, h, blockId, depth } = stamp;
        const members = [];
        for (let row = stamp.top; row < stamp.top + h; row++) {
            for (let col = stamp.left; col < stamp.left + w; col++) {
                const hit = block(blockId, col - 7, 14 - row, depth);
                cells.set(row * width + col, hit);
                members.push(hit);
            }
        }
        stamp.identity = blobKey(blockId, members);
    }

    // Mask known background samples without changing the labeled objects.
    for (let i = 0; i < width * width; i++) {
        if (!cells.has(i) && random(10) === 0) cells.set(i, 'unavailable');
    }
    const expectedEdges = new Set();
    function boundary(from, to, orientation) {
        if (!cells.has(from) || !cells.has(to)) {
            expectedEdges.add(edgeKey({ from, to, orientation, kind: 'silhouette' }));
        }
    }
    for (const { left, top, w, h } of stamps) {
        for (let col = left; col < left + w; col++) {
            if (top > 0) boundary((top - 1) * width + col, top * width + col, 'horizontal');
            if (top + h < width) boundary((top + h - 1) * width + col, (top + h) * width + col, 'horizontal');
        }
        for (let row = top; row < top + h; row++) {
            if (left > 0) boundary(row * width + left - 1, row * width + left, 'vertical');
            if (left + w < width) boundary(row * width + left + w - 1, row * width + left + w, 'vertical');
        }
    }
    expectedEdges.add(edgeKey({ from: 14 * width + 5, to: 14 * width + 6, orientation: 'vertical',
        kind: depthPair ? 'depth' : 'material' }));
    return { view: eyeView(width, cells), stamps, expectedEdges };
}

function f1(matches, predicted, expected) {
    return 2 * matches / (predicted + expected);
}

test('128 seeded 15×15 labeled grids meet detector accuracy targets', t => {
    let expectedBlobs = 0, actualBlobs = 0, exactBlobs = 0, correctOrientations = 0;
    let expectedEdges = 0, actualEdges = 0, exactEdges = 0;
    for (let seed = 1; seed <= 128; seed++) {
        const fixture = labeledGrid(seed);
        const blobs = detectBlobs(fixture.view);
        const labels = new Map(fixture.stamps.map(s => [s.identity, s.orientation]));
        expectedBlobs += labels.size;
        actualBlobs += blobs.length;
        for (const blob of blobs) {
            const orientation = labels.get(blobKey(blob.blockId, blob.worldCells));
            if (!orientation) continue;
            exactBlobs++;
            if (blob.orientation === orientation) correctOrientations++;
        }
        const edges = new Set(blobs.flatMap(b => b.screenEdges.map(edgeKey)));
        expectedEdges += fixture.expectedEdges.size;
        actualEdges += edges.size;
        for (const edge of edges) if (fixture.expectedEdges.has(edge)) exactEdges++;
    }
    const blobF1 = f1(exactBlobs, actualBlobs, expectedBlobs);
    const edgeF1 = f1(exactEdges, actualEdges, expectedEdges);
    const orientationAccuracy = correctOrientations / expectedBlobs;
    t.diagnostic(`Exact blobs ${exactBlobs}/${expectedBlobs} (${actualBlobs} predicted), F1 ${blobF1.toFixed(3)}`);
    t.diagnostic(`Exact screen edges ${exactEdges}/${expectedEdges} (${actualEdges} predicted), F1 ${edgeF1.toFixed(3)}`);
    t.diagnostic(`Correct world orientations ${correctOrientations}/${expectedBlobs} (${(100 * orientationAccuracy).toFixed(1)}%)`);
    assert.ok(blobF1 >= .95);
    assert.ok(edgeF1 >= .95);
    assert.ok(orientationAccuracy >= .95);
});
