import test from 'node:test';
import assert from 'node:assert/strict';
import Vec3 from 'vec3';

import {
    checkCraftingTableWorkspace,
    findCraftingTableHoleRepairPlan,
} from '../src/agent/library/skills.js';

function fakeBlock(name, x, y, z, boundingBox = null) {
    return {
        name,
        position: new Vec3(x, y, z),
        boundingBox: boundingBox ?? (name === 'air' ? 'empty' : 'block'),
        canHarvest: () => true,
    };
}

function makeSafetyBot(blocks, position = new Vec3(0, 64, 0)) {
    const map = new Map(blocks.map(block => [
        `${block.position.x},${block.position.y},${block.position.z}`,
        block,
    ]));
    return {
        output: '',
        entity: { position },
        blockAt(pos) {
            const key = `${Math.floor(pos.x)},${Math.floor(pos.y)},${Math.floor(pos.z)}`;
            return map.get(key) || fakeBlock('air', Math.floor(pos.x), Math.floor(pos.y), Math.floor(pos.z), 'empty');
        },
    };
}

test('crafting table workspace check detects narrow one-by-one holes', () => {
    const bot = makeSafetyBot([
        fakeBlock('stone', 0, 63, 0),
        fakeBlock('stone', 1, 64, 0),
        fakeBlock('stone', -1, 64, 0),
        fakeBlock('stone', 0, 64, 1),
        fakeBlock('stone', 0, 64, -1),
    ]);

    const check = checkCraftingTableWorkspace(bot);

    assert.equal(check.ok, false);
    assert.equal(check.reason, 'narrow_hole');
});

test('crafting table hole repair chooses a side block and never the block below Andy', () => {
    const bot = makeSafetyBot([
        fakeBlock('stone', 0, 63, 0),
        fakeBlock('stone', 1, 64, 0),
        fakeBlock('stone', -1, 64, 0),
        fakeBlock('stone', 0, 64, 1),
        fakeBlock('stone', 0, 64, -1),
    ]);

    const plan = findCraftingTableHoleRepairPlan(bot);

    assert.equal(plan.direction, '+X');
    assert.deepEqual(plan.placePosition, new Vec3(1, 64, 0));
    assert.deepEqual(plan.blocksToDig.map(block => block.position), [new Vec3(1, 64, 0)]);
    assert.notDeepEqual(plan.blocksToDig.map(block => block.position), [new Vec3(0, 63, 0)]);
});

test('open crafting table workspace does not request hole repair', () => {
    const bot = makeSafetyBot([
        fakeBlock('stone', 0, 63, 0),
        fakeBlock('stone', 1, 63, 0),
    ]);

    const check = checkCraftingTableWorkspace(bot);

    assert.equal(check.ok, true);
    assert.equal(findCraftingTableHoleRepairPlan(bot).blocksToDig.length, 0);
});
