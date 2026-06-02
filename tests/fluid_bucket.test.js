import test from 'node:test';
import assert from 'node:assert/strict';
import Vec3 from 'vec3';

import {
    findFluidBucketClearancePlan,
    findFluidBucketExposurePlan,
    findFluidBucketStandCandidates,
} from '../src/agent/library/skills.js';

const BLOCK_IDS = {
    air: 0,
    water: 9,
    lava: 11,
    dirt: 3,
};

function key(pos) {
    return `${Math.floor(pos.x)},${Math.floor(pos.y)},${Math.floor(pos.z)}`;
}

function block(name, x, y, z, options = {}) {
    const passable = ['air', 'water', 'lava', 'grass', 'short_grass', 'tall_grass', 'snow', 'dead_bush', 'fern'].includes(name);
    return {
        name,
        position: new Vec3(x, y, z),
        boundingBox: options.boundingBox || (passable ? 'empty' : 'block'),
        metadata: options.metadata,
        type: BLOCK_IDS[name] ?? 999,
        shapes: [],
        diggable: options.diggable,
    };
}

function makeBot(blocks, position = new Vec3(4.5, 64, 0.5)) {
    const byPosition = new Map(blocks.map(entry => [key(entry.position), entry]));
    return {
        entity: {
            position,
            eyeHeight: 1.62,
        },
        blockAt(pos) {
            const floored = new Vec3(Math.floor(pos.x), Math.floor(pos.y), Math.floor(pos.z));
            return byPosition.get(key(floored)) || block('air', floored.x, floored.y, floored.z);
        },
    };
}

test('fluid bucket stand candidates prefer dry shore cells', () => {
    const source = block('water', 0, 63, 0, { metadata: 0 });
    const bot = makeBot([
        source,
        block('dirt', 1, 63, 0),
    ]);

    const candidates = findFluidBucketStandCandidates(bot, source, { maxRadius: 2 });

    assert.ok(candidates.length > 0);
    assert.deepEqual(candidates[0].position, new Vec3(1, 64, 0));
});

test('fluid bucket stand candidates reject liquid feet', () => {
    const source = block('water', 0, 63, 0, { metadata: 0 });
    const bot = makeBot([
        source,
        block('dirt', 1, 63, 0),
        block('water', 1, 64, 0, { metadata: 0 }),
    ]);

    const candidates = findFluidBucketStandCandidates(bot, source, { maxRadius: 2 });

    assert.equal(candidates.length, 0);
});

test('fluid bucket stand candidates reject blocked fluid sight lines', () => {
    const source = block('water', 0, 63, 0, { metadata: 0 });
    const bot = makeBot([
        source,
        block('dirt', 2, 63, 0),
        block('dirt', 1, 64, 0),
        block('water', 1, 65, 0, { metadata: 0 }),
    ], new Vec3(2.5, 64, 0.5));

    const candidates = findFluidBucketStandCandidates(bot, source, { maxRadius: 2 });

    assert.equal(candidates.length, 0);
});

test('fluid bucket exposure plan chooses a diggable blocker from a dry perch', () => {
    const source = block('water', 0, 63, 0, { metadata: 0 });
    const blocker = block('dirt', 1, 64, 0, { diggable: true });
    const bot = makeBot([
        source,
        block('dirt', 2, 63, 0),
        blocker,
    ], new Vec3(2.5, 64, 0.5));

    const plan = findFluidBucketExposurePlan(bot, source);

    assert.ok(plan);
    assert.deepEqual(plan.stand.position, new Vec3(2, 64, 0));
    assert.deepEqual(plan.block.position, blocker.position);
});

test('fluid bucket clearance plan chooses the top occluding block after a marginal visible click', () => {
    const source = block('water', 0, 63, 0, { metadata: 0 });
    const topBlocker = block('dirt', 0, 64, 0, { diggable: true });
    const bot = makeBot([
        source,
        block('dirt', 1, 63, 0),
        topBlocker,
    ], new Vec3(1.5, 64, 0.5));

    const visibleCandidates = findFluidBucketStandCandidates(bot, source, { maxRadius: 2 });
    const plan = findFluidBucketClearancePlan(bot, source, visibleCandidates);

    assert.ok(visibleCandidates.length > 0);
    assert.ok(plan);
    assert.deepEqual(plan.block.position, topBlocker.position);
});
