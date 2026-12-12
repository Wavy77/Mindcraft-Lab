import assert from 'node:assert/strict';
import test from 'node:test';
import { buildBlobGraph } from '../../src/native/blob_graph.js';
import { mineBlobMotifs } from '../../src/native/blob_motifs.js';
import { grid } from './fixtures/blob_grid.js';

const GROUND = 'minecraft:grass_block';
const LOG = 'minecraft:oak_log';
const LEAVES = 'minecraft:oak_leaves';
const STONE = 'minecraft:stone';
const CAP = 'minecraft:andesite';
const BASE = 'minecraft:terracotta';
const IRON = 'minecraft:iron_block';
const id = (material, x, y, z) => `${material}@${x},${y},${z}`;
const span = (start, end, cell) => Array.from({ length: end - start + 1 }, (_, i) => cell(start + i));
const members = ids => [...ids].sort().join(' | ');
const occurrenceSets = pattern => pattern.occurrences.map(o => members(o.nodeIds)).sort();
const verticalPair = pattern => pattern.nodes.length === 2 && ['up', 'down'].includes(pattern.edges[0].direction);

function patternsGrid(seed, yaw = 0, imitation = true) {
    const z = 4 + seed % 7;
    const treeHeight = 3 + seed % 2;
    const groups = [[GROUND, span(-1, 27, x => [x, 0, z, (x + 1) % 15, 13 + Math.floor((x + 1) / 15)])]];
    const upright = [];
    for (const [i, column] of [2, 5, 9].entries()) {
        const x = i * 8;
        const trunk = i === 2 && imitation ? STONE : LOG;
        const canopy = i === 2 && imitation ? CAP : LEAVES;
        const top = treeHeight + 1 + Number(i === 2 && !imitation);
        groups.push([trunk, span(1, treeHeight, y => [x, y, z, column])]);
        groups.push([canopy, span(-1, i === 1 ? 2 : 1, dx => [x + dx, top, z, column + dx])]);
        upright.push(members([id(trunk, x, 1, z), id(canopy, x - 1, top, z)]));
    }
    // Same shapes and materials as a tree, with the leaves touching its side.
    groups.push([LOG, span(1, treeHeight, y => [24, y, z, 11])]);
    groups.push([LEAVES, span(25, 27, x => [x, treeHeight, z, x - 13])]);
    const contextBlobIds = [id(GROUND, -1, 0, z)];
    return { graph: buildBlobGraph(grid(groups, yaw), { contextBlobIds }), upright };
}

test('generated 15×15 grids recover exact relation and attributed repeats while excluding distractors', t => {
    let matches = 0;
    let predictions = 0;
    let nearMatches = 0;
    const seeds = 64;
    for (let seed = 0; seed < seeds; seed++) {
        const { graph, upright } = patternsGrid(seed, seed * 31);
        const result = mineBlobMotifs(graph, { allowNearMatches: false });
        assert.equal(result.truncated, false);
        const expected = [upright, upright.slice(0, 2)];
        for (const [i, patterns] of [result.relationPatterns, result.attributedPatterns].entries()) {
            assert.equal(patterns.length, 1, `seed ${seed}, match level ${i}`);
            const [pattern] = patterns;
            const predicted = occurrenceSets(pattern);
            predictions += predicted.length;
            matches += predicted.filter(occurrence => expected[i].includes(occurrence)).length;
            assert.ok(verticalPair(pattern));
            assert.equal(pattern.support, expected[i].length);
            assert.equal(pattern.exactSupport, expected[i].length);
            assert.deepEqual(predicted, [...expected[i]].sort());
        }
        const varied = patternsGrid(seed, seed * 41, false);
        const [approximate] = mineBlobMotifs(varied.graph).attributedPatterns;
        assert.deepEqual(occurrenceSets(approximate), varied.upright.sort());
        assert.equal(approximate.exactSupport, 2);
        assert.equal(approximate.support, 3);
        const edits = approximate.occurrences.filter(o => o.difference);
        assert.equal(edits.length, 1);
        assert.equal(edits[0].difference.observedDistance, 'close');
        nearMatches++;
    }
    t.diagnostic(`${seeds} exact-match grids, ${matches}/${seeds * 5} occurrence assignments, ${predictions} predicted`);
    t.diagnostic(`${nearMatches}/${seeds} one-edge variants recovered on separate grids`);
});

test('world-space signatures are invariant to yaw and input order, even for sideways edges', () => {
    const sequence = [LOG, STONE, LEAVES, IRON, LOG, STONE, LEAVES, IRON];
    const groups = sequence.map((material, x) => [material, [[x, 1, 5]]]);
    const ids = sequence.map((material, x) => id(material, x, 1, 5));
    const graph = buildBlobGraph(grid(groups));
    assert.equal(graph.components.length, 1);
    const original = mineBlobMotifs(graph, { allowNearMatches: false });
    const rotated = buildBlobGraph(grid(groups, 135, -40));
    assert.notDeepEqual(rotated.edges.map(e => e.direction), graph.edges.map(e => e.direction));
    rotated.nodes.reverse();
    rotated.edges.reverse();
    assert.deepEqual(mineBlobMotifs(rotated, { allowNearMatches: false }), original);
    const expected = [members(ids.slice(0, 4)), members(ids.slice(4))].sort();
    assert.ok(original.attributedPatterns.some(p => p.nodes.length === 4 && p.support === 2
        && expected.every(set => occurrenceSets(p).includes(set))));
});

test('one distance change returns aligned evidence, while two changes stay outside the exact motif', () => {
    const z = 6;
    const groups = [];
    const instances = [];
    for (const [i, column] of [1, 4, 7, 10].entries()) {
        const x = i * 8;
        const bottom = i === 3 ? 1 : 2;
        const top = i >= 2 ? 8 : 7;
        groups.push([BASE, [[x, bottom, z, column]]]);
        groups.push([LOG, span(3, 6, y => [x, y, z, column])]);
        groups.push([LEAVES, [[x, top, z, column]]]);
        instances.push([id(BASE, x, bottom, z), id(LOG, x, 3, z), id(LEAVES, x, top, z)]);
    }
    const graph = buildBlobGraph(grid(groups));
    const result = mineBlobMotifs(graph);
    const pattern = result.attributedPatterns.find(p => p.nodes.length === 3 && p.exactSupport === 2);
    assert.ok(pattern);
    assert.equal(pattern.support, 3);
    assert.deepEqual(occurrenceSets(pattern), instances.slice(0, 3).map(members).sort());
    const near = pattern.occurrences.find(o => o.difference);
    assert.equal(near.difference.expectedDistance, 'touching');
    assert.equal(near.difference.observedDistance, 'close');
    assert.ok([near.difference.from, near.difference.to].includes(instances[2][2]));
    for (const [i, nodeId] of near.nodeIds.entries()) assert.ok(nodeId.startsWith(`${pattern.nodes[i].blockId}@`));
    const strict = mineBlobMotifs(graph, { allowNearMatches: false });
    assert.equal(strict.attributedPatterns.find(p => p.key === pattern.key).support, 2);
});

test('overlap does not count as repetition and a dense grid reports candidate truncation', () => {
    const shared = buildBlobGraph(grid([LOG, STONE, LOG].map((material, x) => [material, [[x, 1, 4]]])));
    assert.deepEqual(mineBlobMotifs(shared).relationPatterns, []);
    assert.deepEqual(mineBlobMotifs(shared).attributedPatterns, []);

    const points = Array.from({ length: 225 }, (_, i) => {
        const x = i % 15;
        const y = Math.floor(i / 15);
        return [(x + y) % 2 === 0 ? STONE : LOG, [[x, y, 6, x, y]]];
    });
    const long = buildBlobGraph(grid(points));
    const result = mineBlobMotifs(long, { maxCandidates: 100 });
    assert.equal(result.candidatesExamined, 100);
    assert.equal(result.truncated, true);
    assert.ok(result.relationPatterns.some(p => p.nodes.length === 4));
    assert.deepEqual(mineBlobMotifs({ nodes: [], edges: [] }), {
        relationPatterns: [], attributedPatterns: [], candidatesExamined: 0, truncated: false
    });
});
