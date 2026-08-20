import test from 'node:test';
import assert from 'node:assert/strict';

import {
    findConstructableSourceLavaLineCandidates,
    findFourSourceLavaLineCandidates,
    findLavaPoolAnchor,
    findNetherPortalBlocksNear,
    isLavaSourceBlock,
} from '../src/utils/portal_lava_anchor.js';

function key(pos) {
    return `${pos.x},${pos.y},${pos.z}`;
}

function block(name, x, y, z, metadata = 0) {
    return {
        name,
        metadata,
        position: { x, y, z },
        boundingBox: name === 'air' ? 'empty' : 'block',
        getProperties: () => name === 'lava' ? { level: metadata } : {},
    };
}

function makeBot(blocks, origin = { x: 0, y: 64, z: 0 }) {
    const map = new Map(blocks.map(item => [key(item.position), item]));
    return {
        entity: { position: origin },
        blockAt(pos) {
            const normalized = {
                x: Math.floor(pos.x),
                y: Math.floor(pos.y),
                z: Math.floor(pos.z),
            };
            return map.get(key(normalized)) || block('air', normalized.x, normalized.y, normalized.z);
        },
        findBlocks({ matching, maxDistance, count }) {
            const found = [];
            for (const item of map.values()) {
                const dx = item.position.x - origin.x;
                const dy = item.position.y - origin.y;
                const dz = item.position.z - origin.z;
                if (Math.sqrt(dx * dx + dy * dy + dz * dz) > maxDistance) {
                    continue;
                }
                if (matching(item)) {
                    found.push(item.position);
                }
                if (found.length >= count) {
                    break;
                }
            }
            return found;
        },
    };
}

function addStandableStrip(blocks, y, start, axis, side) {
    for (let index = 0; index < 4; index++) {
        const x = axis === 'x' ? start.x + index : start.x + side.dx;
        const z = axis === 'z' ? start.z + index : start.z + side.dz;
        const standX = axis === 'x' ? start.x + index + side.dx : x;
        const standZ = axis === 'z' ? start.z + index + side.dz : z;
        blocks.push(block('stone', standX, y, standZ));
        blocks.push(block('air', standX, y + 1, standZ));
        blocks.push(block('air', standX, y + 2, standZ));
    }
}

test('findLavaPoolAnchor chooses the third edge block in an X-line and maps -Z to rot=90', () => {
    const blocks = [];
    for (let x = 0; x < 4; x++) {
        blocks.push(block('lava', x, 64, 0, 0));
        blocks.push(block('lava', x, 64, 1, 0));
    }
    addStandableStrip(blocks, 64, { x: 0, z: 0 }, 'x', { dx: 0, dz: -1 });

    const result = findLavaPoolAnchor(makeBot(blocks, { x: 1, y: 64, z: -4 }), { searchRange: 32 });

    assert.equal(result.found, true);
    assert.equal(result.chosen.axis, 'x');
    assert.deepEqual(result.chosen.pin, { x: 2, y: 64, z: 0 });
    assert.equal(result.chosen.anchorDirection, '-Z');
    assert.equal(result.chosen.helperDirection, '+X');
    assert.equal(result.chosen.rot, 90);
});

test('findLavaPoolAnchor chooses the third edge block in a Z-line and maps -X to rot=0', () => {
    const blocks = [];
    for (let z = 0; z < 4; z++) {
        blocks.push(block('lava', 10, 64, z, 0));
    }
    addStandableStrip(blocks, 64, { x: 10, z: 0 }, 'z', { dx: -1, dz: 0 });

    const result = findLavaPoolAnchor(makeBot(blocks, { x: 8, y: 64, z: 1 }), { searchRange: 32 });

    assert.equal(result.found, true);
    assert.equal(result.chosen.axis, 'z');
    assert.deepEqual(result.chosen.pin, { x: 10, y: 64, z: 1 });
    assert.equal(result.chosen.anchorDirection, '-X');
    assert.equal(result.chosen.helperDirection, '-Z');
    assert.equal(result.chosen.rot, 0);
});

test('findLavaPoolAnchor ignores flowing lava for the four-block line', () => {
    const blocks = [];
    for (let x = 0; x < 4; x++) {
        blocks.push(block('lava', x, 64, 0, 3));
    }

    const result = findLavaPoolAnchor(makeBot(blocks), { searchRange: 32 });

    assert.equal(result.foundLava, null);
    assert.equal(result.found, false);
});

test('findFourSourceLavaLineCandidates chooses support side with more solid blocks', () => {
    const blocks = [];
    for (let x = 0; x < 4; x++) {
        blocks.push(block('lava', x, 64, 0, 0));
    }
    blocks.push(block('stone', 0, 64, -1));
    blocks.push(block('stone', 1, 64, -1));

    const candidates = findFourSourceLavaLineCandidates(makeBot(blocks), [
        { x: 0, y: 64, z: 0 },
        { x: 1, y: 64, z: 0 },
        { x: 2, y: 64, z: 0 },
        { x: 3, y: 64, z: 0 },
    ]);

    assert.equal(candidates[0].method, 'source-strip-support-fill');
    assert.equal(candidates[0].anchorDirection, '-Z');
    assert.equal(candidates[0].existingSolidCount, 2);
    assert.deepEqual(candidates[0].supportFillCoords, [
        { x: 2, y: 64, z: -1 },
        { x: 3, y: 64, z: -1 },
    ]);
});

test('findConstructableSourceLavaLineCandidates fills the best partial lava strip from donor lava', () => {
    const blocks = [];
    for (let x = 0; x < 3; x++) {
        blocks.push(block('lava', x, 64, 0, 0));
    }
    blocks.push(block('lava', 0, 64, 2, 0));

    const candidates = findConstructableSourceLavaLineCandidates(makeBot(blocks), [
        { x: 0, y: 64, z: 0 },
        { x: 1, y: 64, z: 0 },
        { x: 2, y: 64, z: 0 },
        { x: 0, y: 64, z: 2 },
    ]);

    assert.equal(candidates[0].method, 'partial-source-strip-lava-fill');
    assert.equal(candidates[0].longestRunLength, 3);
    assert.equal(candidates[0].missingLavaCoords.length, 1);
    assert.deepEqual(candidates[0].donorLavaCoords, [{ x: 0, y: 64, z: 2 }]);
});

test('findNetherPortalBlocksNear verifies portal blocks around the selected anchor', () => {
    const blocks = [
        block('nether_portal', 2, 65, -1),
    ];
    const found = findNetherPortalBlocksNear(makeBot(blocks), { x: 2, y: 64, z: 0 }, 4);

    assert.deepEqual(found, [{ x: 2, y: 65, z: -1 }]);
});

test('isLavaSourceBlock accepts source metadata and rejects flowing metadata', () => {
    assert.equal(isLavaSourceBlock(block('lava', 0, 64, 0, 0)), true);
    assert.equal(isLavaSourceBlock(block('lava', 0, 64, 0, 4)), false);
    assert.equal(isLavaSourceBlock(block('water', 0, 64, 0, 0)), false);
});
