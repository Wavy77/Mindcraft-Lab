import assert from 'node:assert/strict';
import test from 'node:test';
import { detectBlobs } from '../../src/native/blob_detector.js';
import { buildPatchGraph } from '../../src/native/blob_graph.js';
import { detectGridPatches } from '../../src/native/grid_patches.js';

const grass = 'minecraft:grass_block';
const log = 'minecraft:oak_log';

function analyze(hits) {
    const rays = Array.from({ length: 49 }, () => ({ type: 'miss' }));
    const blocks = new Map();
    for (const [i, x, y, z, block = grass, face = 'up'] of hits) {
        rays[i] = { type: 'block', block: { x, y, z }, distance: 4 };
        blocks.set(`${x},${y},${z}`, { x, y, z, block, face, distance: 4 });
    }
    const view = { valid: true, grid_width: 7, rays, blocks: [...blocks.values()] };
    const world = detectBlobs({ environment_perception: { view } });
    return { world, patches: detectGridPatches(view, world) };
}

test('adjacent grid cells with distant world hits create a screen edge', () => {
    const { world, patches } = analyze([[22, 0, 63, 0], [23, 3, 63, 0], [24, 7, 63, 0]]);
    assert.deepEqual(world.map(component => component.kind), ['block', 'block', 'block']);
    assert.equal(patches.length, 1);
    const [patch] = patches;
    assert.equal(patch.kind, 'edge');
    assert.equal(patch.axis, 'horizontal');
    assert.equal(patch.voxelCount, 3);
    assert.equal(patch.worldComponentIds.length, 3);
    assert.deepEqual(patch.preview, { shape: 'line', anchor: { x: .5, y: 63.5, z: .5 }, direction: { x: 1, y: 0, z: 0 }, size: 7 });
});

test('three distinct hits in an L give a ring in the observed ground plane', () => {
    const { world, patches } = analyze([[22, 0, 63, 0], [23, 3, 63, 0], [29, 0, 63, 3]]);
    assert.equal(world.length, 3);
    assert.equal(patches.length, 1);
    const [patch] = patches;
    assert.equal(patch.voxelCount, 3);
    assert.equal(patch.kind, 'blob');
    assert.equal(patch.preview.shape, 'ring');
    assert.equal(patch.preview.plane, 'xz');
    assert.equal(patch.preview.size, 3.5);
});

test('vertical runs start at two distinct hits and the world classifies by physical shape', () => {
    const trunk = [[22, 5, 63, 5, log], [15, 5, 64, 5, log]];
    const { world, patches } = analyze(trunk);
    assert.equal(world[0].kind, 'edge');
    assert.equal(patches[0].axis, 'vertical');
    const corner = analyze([...trunk, [16, 6, 64, 5, log]]);
    assert.equal(corner.world[0].kind, 'blob');
    assert.equal(corner.patches[0].kind, 'blob');
});

test('repeated rays, different materials, diagonals and row wraps do not create patches', () => {
    assert.deepEqual(analyze([[22, 0, 63, 0], [23, 0, 63, 0], [29, 0, 63, 0]]).patches, []);
    assert.deepEqual(analyze([[22, 0, 63, 0], [23, 1, 63, 0, log], [30, 2, 63, 0]]).patches, []);
    assert.deepEqual(analyze([[20, 0, 63, 0], [21, 1, 63, 0]]).patches, []);
});

test('patch links use observed world blocks across screen gaps and preserve independent groups', () => {
    const { world, patches } = analyze([
        [21, 0, 63, 0], [22, 2, 63, 0], [28, 0, 63, 2],
        [4, 2, 64, 0, log], [11, 2, 65, 0, log],
        [5, 6, 64, 0, log], [12, 6, 65, 0, log],
        [46, 30, 63, 0], [47, 31, 63, 0]
    ]);
    assert.equal(world.filter(component => component.kind === 'block').length, 3);
    const graph = buildPatchGraph(patches, 0);
    assert.deepEqual(graph.edges.find(link => link.distance === 'touching'), {
        from: 'grid:21', to: 'grid:4', direction: 'up', distance: 'touching', distanceBlocks: 1,
        cells: { from: { x: 2, y: 63, z: 0 }, to: { x: 2, y: 64, z: 0 } }
    });
    assert.equal(graph.edges.some(edge => edge.from === 'grid:46' || edge.to === 'grid:46'), false);
});

test('separate patches sharing observed blocks report overlap instead of a directional edge', () => {
    const { patches } = analyze([[0, 0, 63, 0], [1, 1, 63, 0], [21, 0, 63, 0], [22, -1, 63, 0]]);
    assert.equal(patches.length, 2);
    assert.deepEqual(buildPatchGraph(patches, 0), { edges: [], overlaps: [{ from: 'grid:0', to: 'grid:21', sharedBlocks: 1 }] });
});
