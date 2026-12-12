import assert from 'node:assert/strict';
import test from 'node:test';
import { detectBlobs } from '../../src/native/blob_detector.js';
import { buildBlobGraph } from '../../src/native/blob_graph.js';
import { BlobMemory } from '../../src/native/blob_memory.js';
import { mineBlobMotifs } from '../../src/native/blob_motifs.js';

const GRASS = 'minecraft:grass_block', LOG = 'minecraft:oak_log', LEAF = 'minecraft:oak_leaves';
const STONE = 'minecraft:stone';
const point = (x, y = 0, z = 0, block = GRASS) => ({ x, y, z, block, distance: 5 });

function observe(memory, sampleId, points, { yaw = 0, vertical = false } = {}) {
    const rays = Array.from({ length: 49 }, () => ({ type: 'miss' }));
    for (const [i, p] of points.entries()) rays[i * (vertical ? 7 : 1)] = {
        type: 'block', block: { x: p.x, y: p.y, z: p.z }, distance: p.distance, hit: p.hit
    };
    const view = { valid: true, grid_width: 7, yaw, blocks: points, rays };
    return memory.observe({ view, blobs: detectBlobs(view), sampleId, contextId: 1, observedAtMs: sampleId * 500 });
}

test('a later observed bridge merges both remembered grass blobs and keeps the older identity', () => {
    const memory = new BlobMemory();
    const [left] = observe(memory, 1, [point(0), point(1)]);
    const two = observe(memory, 2, [point(4), point(5)]);
    assert.equal(two.length, 2);
    assert.deepEqual(two.map(b => b.observedThisFrame), [false, true]);
    const again = observe(memory, 3, [point(4), point(5)]);
    assert.equal(again[1].lastSeenAtMs, 1500);
    assert.equal(again[1].voxelCount, 2);
    const [merged] = observe(memory, 4, [point(2), point(3)]);
    assert.equal(merged.id, left.id);
    assert.equal(merged.voxelCount, 6);
    assert.deepEqual(merged.sizeXYZ, { x: 6, y: 1, z: 1 });
    assert.equal(merged.orientation, 'horizontal');
    assert.equal(memory.snapshot().mergedCount, 1);
    assert.equal(memory.snapshot().observedBlocks, 6);
    const hidden = observe(memory, 5, []);
    assert.equal(hidden[0].lastSeenAtMs, 2000);
    assert.equal(hidden[0].observedThisFrame, false);
    assert.equal(observe(memory, 4, [point(2, 0, 0, STONE)])[0].voxelCount, 6);
});

test('solid replacement splits a remembered blob and a diagonal hit leaves it separate', () => {
    const memory = new BlobMemory();
    const [original] = observe(memory, 1, [point(0), point(1), point(2), point(3)]);
    memory.rememberContext([original.id]);
    const split = observe(memory, 2, [point(1, 0, 0, STONE), point(-1, 0, 1)]);
    const grass = split.filter(node => node.blockId === GRASS);
    assert.deepEqual(grass.map(b => b.voxelCount), [1, 1, 2]);
    assert.equal(grass.at(-1).id, original.id);
    assert.deepEqual(grass.at(-1).anchor, { x: 2, y: 0, z: 0 });
    assert.ok(memory.rememberContext([]).includes(original.id));
    assert.equal(split.find(node => node.blockId === STONE).firstSeenAtMs, 1000);
});

test('a re-observed world boundary deduplicates across yaw and extends along its known axis', () => {
    const memory = new BlobMemory();
    const log = y => ({ ...point(0, y, 0, LOG), face: 'north', hit: { x: .95, y: y + .5, z: 0 } });
    observe(memory, 1, [log(1)]);
    const [edge] = memory.snapshot().worldEdges;
    assert.equal(edge.axis, 'y');
    assert.deepEqual(edge.start, { x: 1, y: 1, z: 0 });
    observe(memory, 2, [log(1)], { yaw: 90, vertical: true });
    assert.equal(memory.snapshot().worldEdges.length, 1);
    assert.equal(memory.snapshot().worldEdges[0].lastSeenAtMs, 1000);
    observe(memory, 3, [log(0)]);
    const [extended] = memory.snapshot().worldEdges;
    assert.equal(extended.id, edge.id);
    assert.equal(extended.segmentCount, 2);
    assert.deepEqual(extended.start, { x: 1, y: 0, z: 0 });
    assert.deepEqual(extended.end, { x: 1, y: 2, z: 0 });
    observe(memory, 4, [point(1, 1, 0, LOG)]);
    assert.equal(memory.snapshot().worldEdges[0].segmentCount, 1);
    observe(memory, 5, [point(0, 0, 0, STONE)]);
    assert.deepEqual(memory.snapshot().worldEdges, []);
});

test('one revisited tree stays one occurrence and two distinct trees accumulate repeated motifs', () => {
    const memory = new BlobMemory();
    const tree = x => [point(x, 1, 0, LOG), point(x, 2, 0, LOG), point(x, 3, 0, LEAF), point(x + 1, 3, 0, LEAF)];
    const first = observe(memory, 1, tree(0));
    const revisited = observe(memory, 2, tree(0), { yaw: -55 });
    assert.deepEqual(revisited.map(b => b.id), first.map(b => b.id));
    assert.equal(mineBlobMotifs(buildBlobGraph(revisited)).attributedPatterns.length, 0);
    const second = observe(memory, 3, tree(14));
    const graph = buildBlobGraph(second, { worldDirections: true });
    assert.equal(graph.components.length, 2);
    const [pattern] = mineBlobMotifs(graph).attributedPatterns;
    assert.equal(pattern.support, 2);
    assert.equal(mineBlobMotifs(graph).attributedPatterns.length, 1);
    assert.equal(memory.evidenceTime(graph.edges[0].cells.from, graph.edges[0].cells.to), 1000);
});

test('the block memory budget evicts the least recently seen cells', () => {
    const memory = new BlobMemory({ maxCells: 3 });
    observe(memory, 1, [point(0), point(1), point(2)]);
    observe(memory, 2, [point(0)]);
    const nodes = observe(memory, 3, [point(3)]);
    assert.deepEqual(nodes.flatMap(n => n.worldCells.map(p => p.x)), [0, 2, 3]);
    assert.equal(memory.snapshot().evictedCells, 1);
});
