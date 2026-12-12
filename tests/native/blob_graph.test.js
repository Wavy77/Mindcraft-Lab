import assert from 'node:assert/strict';
import test from 'node:test';
import { buildBlobGraph } from '../../src/native/blob_graph.js';
import { grid } from './fixtures/blob_grid.js';

const GROUND = 'minecraft:grass_block';
const LOG = 'minecraft:oak_log';
const LEAVES = 'minecraft:oak_leaves';
const STONE = 'minecraft:stone';
const id = (material, x, y, z) => `${material}@${x},${y},${z}`;
const span = (start, end, cell) => Array.from({ length: end - start + 1 }, (_, i) => cell(start + i));

const edgeKey = (from, to, direction, distance) => `${from} → ${to} ${direction} ${distance}`;
const edgeKeys = graph => graph.edges.map(edge => edgeKey(edge.from, edge.to, edge.direction, edge.distance)).sort();
const components = groups => groups.map(group => [...group].sort().join(' | ')).sort();
function pair(edges, a, b, direction, reverse, distance) {
    edges.push(edgeKey(a, b, direction, distance), edgeKey(b, a, reverse, distance));
}

test('edges cover six directions, reverse correctly, and use yaw with world up', () => {
    const center = id(STONE, 0, 3, 5);
    const samples = [
        ['minecraft:gold_block', [0, 4, 5, 2, 2], 'up', 'up', 'touching', 1],
        ['minecraft:iron_block', [0, 1, 5, 6, 2], 'down', 'down', 'close', 2],
        ['minecraft:coal_block', [3, 3, 5, 4, 2], 'left', 'back', 'close', 3],
        ['minecraft:copper_block', [-4, 3, 5, 3, 2], 'right', 'front', 'far', 4],
        ['minecraft:emerald_block', [0, 3, 13, 5, 2], 'front', 'left', 'far', 8],
        ['minecraft:diamond_block', [0, 3, 1, 1, 2], 'back', 'right', 'far', 4]
    ];
    const outside = 'minecraft:redstone_block';
    const groups = [[STONE, [[0, 3, 5]]], ...samples.map(([type, point]) => [type, [point]]),
        [outside, [[0, 3, 14, 8, 2]]]];
    const graph = buildBlobGraph(grid(groups));
    const rotated = buildBlobGraph(grid(groups, 90, 60));
    const tilted = buildBlobGraph(grid(groups, 0, -60));
    assert.deepEqual(edgeKeys(tilted), edgeKeys(graph));
    const inverse = { up: 'down', down: 'up', left: 'right', right: 'left', front: 'back', back: 'front' };
    for (const [type, [x, y, z], direction, newDirection, distance, distanceBlocks] of samples) {
        const target = id(type, x, y, z);
        const edge = graph.edges.find(e => e.from === center && e.to === target);
        assert.equal(edge.direction, direction);
        assert.equal(edge.distance, distance);
        assert.equal(edge.distanceBlocks, distanceBlocks);
        assert.deepEqual(edge.cells, { from: { x: 0, y: 3, z: 5 }, to: { x, y, z } });
        const reverse = graph.edges.find(e => e.from === target && e.to === center);
        assert.equal(reverse.direction, inverse[direction]);
        assert.equal(reverse.distance, distance);
        assert.deepEqual(reverse.cells, { from: edge.cells.to, to: edge.cells.from });
        assert.equal(rotated.edges.find(e => e.from === center && e.to === target).direction, newDirection);
    }
    assert.ok(!graph.edges.some(e => e.from === center && e.to === id(outside, 0, 3, 14)));
    const diagonal = buildBlobGraph(grid([[STONE, [[0, 0, 5]]], [LEAVES, [[1, 1, 5]]]]));
    assert.ok(diagonal.edges.every(e => e.distance === 'close' && e.distanceBlocks === Math.SQRT2));
});

function plain(seed) {
    const separation = 6 + (seed % 4);
    const z = 4 + (seed % 3);
    const ground = id(GROUND, -2, 0, z);
    const rock = id(STONE, -1, 1, z);
    const grass = id('minecraft:short_grass', separation - 1, 1, z);
    const groups = [
        [GROUND, span(-2, separation, x => [x, 0, z])],
        [STONE, [[-1, 1, z]]],
        ['minecraft:short_grass', [[separation - 1, 1, z]]]
    ];
    const expected = [];
    pair(expected, ground, rock, 'up', 'down', 'touching');
    pair(expected, ground, grass, 'up', 'down', 'touching');
    if (separation <= 8) pair(expected, rock, grass, 'left', 'right', 'far');
    return { groups, ground, expected, components: [[rock], [grass]] };
}

function trees(seed) {
    const separation = 7 + seed % 2;
    const z = 4 + seed % 3;
    const trunkHeight = 3 + seed % 3;
    const leafRadius = 1 + Math.floor(seed / 2) % 2;
    const leafY = trunkHeight + 1;
    const ground = id(GROUND, -2, 0, z);
    const trunk = x => id(LOG, x, 1, z);
    const crown = x => id(LEAVES, x - leafRadius, leafY, z);
    const groups = [[GROUND, span(-2, separation + leafRadius, x => [x, 0, z])]];
    const expected = [];
    for (const x of [0, separation]) {
        groups.push([LOG, span(1, trunkHeight, y => [x, y, z])]);
        groups.push([LEAVES, span(x - leafRadius, x + leafRadius, col => [col, leafY, z])]);
        pair(expected, ground, trunk(x), 'up', 'down', 'touching');
        pair(expected, ground, crown(x), 'up', 'down', 'far');
        pair(expected, trunk(x), crown(x), 'up', 'down', 'touching');
    }
    for (const a of [trunk(0), crown(0)]) {
        for (const b of [trunk(separation), crown(separation)]) {
            const distance = a === crown(0) && b === crown(separation) && separation - 2 * leafRadius <= 3
                ? 'close' : 'far';
            pair(expected, a, b, 'left', 'right', distance);
        }
    }
    const treeComponents = [[trunk(0), crown(0)], [trunk(separation), crown(separation)]];
    // If foliage grows within the close radius, it intentionally links the two foreground groups.
    const connected = separation - 2 * leafRadius <= 3;
    return { groups, ground, expected, components: connected ? [treeComponents.flat()] : treeComponents };
}

test('generated 15×15 plains and tree layouts match labeled edges and components', t => {
    let fixtureCount = 0;
    let expectedCount = 0;
    let predictedCount = 0;
    let matchedCount = 0;
    for (let seed = 0; seed < 48; seed++) {
        for (const create of [plain, trees]) {
            const fixture = create(seed);
            const blobs = grid(fixture.groups);
            const graph = buildBlobGraph(blobs, { contextBlobIds: [fixture.ground] });
            assert.equal(graph.nodes.find(n => n.id === fixture.ground).context, true);
            assert.deepEqual(components(graph.components), components(fixture.components));
            const expected = new Set(fixture.expected);
            const predicted = edgeKeys(graph);
            fixtureCount++;
            expectedCount += expected.size;
            predictedCount += predicted.length;
            matchedCount += predicted.filter(edge => expected.has(edge)).length;
            assert.deepEqual(predicted, [...expected].sort(), `${create.name} seed ${seed}`);
        }
    }
    const f1 = 2 * matchedCount / (expectedCount + predictedCount);
    t.diagnostic(`${fixtureCount} grids, ${matchedCount}/${expectedCount} exact directed edges, ${predictedCount} predicted, F1 ${f1.toFixed(3)}`);
});

test('marking shared ground as context preserves edges and separates foreground components', () => {
    const fixture = trees(0);
    const blobs = grid(fixture.groups);
    const full = buildBlobGraph(blobs);
    const foreground = buildBlobGraph(blobs, { contextBlobIds: [fixture.ground] });
    assert.equal(full.components.length, 1);
    assert.equal(foreground.components.length, 2);
    assert.deepEqual(foreground.edges, full.edges);
});

test('empty and singleton inputs remain valid, and separate observations are rejected', () => {
    assert.deepEqual(buildBlobGraph([]), { nodes: [], edges: [], components: [], yaw: 0 });
    const blobs = grid([[STONE, [[0, 0, 5]]]]);
    assert.deepEqual(buildBlobGraph(blobs).components, [[blobs[0].id]]);
    assert.deepEqual(buildBlobGraph(blobs, { contextBlobIds: [blobs[0].id] }).components, []);
    assert.throws(() => buildBlobGraph([...blobs, { ...blobs[0], observedAtMs: 2 }]), /single observation/);
});
