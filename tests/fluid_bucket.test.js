import test from 'node:test';
import assert from 'node:assert/strict';
import Vec3 from 'vec3';
import minecraftData from 'minecraft-data';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { tmpdir } from 'node:os';

import {
    findCollectableSurfaceWater,
    findCollectableWaterSource,
    findCollectableFluidRegions,
    findCollectableGravel,
    findFluidBucketClearancePlan,
    findFluidBucketExposurePlan,
    findFluidBucketStandCandidates,
    findSurfacePatch,
    floodFillFluidRegion,
    goToNearestBlock,
    isAtSurfacePatch,
    moveAway,
} from '../src/agent/library/skills.js';

const BLOCK_IDS = {
    air: 0,
    water: 9,
    lava: 11,
    dirt: 3,
};
const TEST_REGISTRY = minecraftData('1.20.4');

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

function makeBot(blocks, position = new Vec3(4.5, 64, 0.5), options = {}) {
    const byPosition = new Map(blocks.map(entry => [key(entry.position), entry]));
    return {
        output: '',
        entity: {
            position,
            eyeHeight: 1.62,
        },
        game: {
            minY: options.minY ?? 60,
            maxY: options.maxY ?? 72,
        },
        modes: {
            isOn(name) {
                return name === 'cheat' && Boolean(options.cheat);
            },
        },
        chat(message) {
            this.output += `${message}\n`;
        },
        findBlocks({ matching, maxDistance = 16, count = 1, point = position }) {
            const origin = point.floored ? point.floored() : new Vec3(Math.floor(point.x), Math.floor(point.y), Math.floor(point.z));
            return blocks
                .filter(entry => matching(entry) && entry.position.distanceTo(origin) <= maxDistance)
                .sort((left, right) => left.position.distanceTo(origin) - right.position.distanceTo(origin))
                .slice(0, count)
                .map(entry => entry.position);
        },
        blockAt(pos) {
            const floored = new Vec3(Math.floor(pos.x), Math.floor(pos.y), Math.floor(pos.z));
            return byPosition.get(key(floored)) || block('air', floored.x, floored.y, floored.z);
        },
    };
}

function addPond(blocks, originX, y, originZ, options = {}) {
    const size = options.size || 5;
    for (let dx = 0; dx < size; dx += 1) {
        for (let dz = 0; dz < size; dz += 1) {
            blocks.push(block('water', originX + dx, y, originZ + dz, { metadata: 0 }));
        }
    }
    if (options.covered) {
        blocks.push(block('dirt', originX + 2, y + 1, originZ + 2));
    }
    if (options.shore !== false) {
        for (let dz = 0; dz < size; dz += 1) {
            blocks.push(block('dirt', originX + size, y, originZ + dz));
        }
    }
}

function addWaterLine(blocks, originX, y, originZ, length, options = {}) {
    for (let index = 0; index < length; index += 1) {
        const x = originX + index;
        blocks.push(block('water', x, y, originZ, { metadata: 0 }));
        if (options.covered) {
            blocks.push(block('dirt', x, y + 1, originZ));
        }
    }
    if (options.shore !== false) {
        blocks.push(block('dirt', originX + length, y, originZ));
    }
}

function addSurfacePatch(blocks, centerX, centerY, centerZ, heightFor = () => 0) {
    for (let dx = -2; dx <= 2; dx += 1) {
        for (let dz = -2; dz <= 2; dz += 1) {
            const y = centerY + heightFor(dx, dz);
            blocks.push(block('dirt', centerX + dx, y, centerZ + dz));
        }
    }
}

function readMoveAwayPlanPayload(logDir) {
    const file = readdirSync(logDir).find(name => /^explore_log_.*\.txt$/.test(name));
    assert.ok(file);
    const text = readFileSync(path.join(logDir, file), 'utf8');
    const planLine = text.split('\n').find(line => line.includes('"event":"move_away_plan"'));
    assert.ok(planLine);
    return JSON.parse(planLine.replace(/^\[EXPLORE_KEYFRAME\]\s*/, ''));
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

test('water region flood fill caps classification at 32 blocks', () => {
    const water = Array.from({ length: 40 }, (_, index) => block('water', index, 63, 0, { metadata: 0 }));
    const bot = makeBot(water);

    const region = floodFillFluidRegion(bot, water[0].position, 'water');

    assert.equal(region.blocks.length, 32);
    assert.equal(region.truncated, true);
});

test('surface patch search chooses the nearest connected 3x3 usable surface region', () => {
    const blocks = [];
    addSurfacePatch(blocks, 8, 64, 0, (dx, dz) => dx === 1 && dz === 0 ? 2 : 0);
    const bot = makeBot(blocks, new Vec3(0.5, 65, 0.5));

    const patch = findSurfacePatch(bot, { maxSearchRadius: 12 });

    assert.ok(patch);
    assert.equal(patch.size, 3);
    assert.ok(patch.usableCellCount >= 5);
    assert.deepEqual(patch.center, new Vec3(6, 65, 0));
    assert.deepEqual(patch.highestBlock.position, new Vec3(6, 64, 0));
    assert.deepEqual(patch.stand, new Vec3(6, 65, 0));
    assert.equal(patch.heightVariance, 0);
});

test('surface patch search rejects disconnected or too-steep 3x3 regions', () => {
    const blocks = [];
    addSurfacePatch(blocks, 4, 64, 0, (dx, dz) => dx === 0 && dz === 0 ? 5 : 0);
    addSurfacePatch(blocks, 12, 64, 0);
    const bot = makeBot(blocks, new Vec3(0.5, 65, 0.5));

    const patch = findSurfacePatch(bot, { maxSearchRadius: 16 });

    assert.ok(patch);
    assert.notDeepEqual(patch.highestBlock.position, new Vec3(4, 69, 0));
});

test('surface verifier requires standing on the patch highest block', () => {
    const blocks = [];
    addSurfacePatch(blocks, 0, 64, 0);
    const patch = findSurfacePatch(makeBot(blocks, new Vec3(0.5, 65, 0.5)), { maxSearchRadius: 4 });
    const atHighest = makeBot(blocks, patch.stand.offset(0.5, 0, 0.5));
    const shaft = makeBot([block('dirt', 0, 64, 0)], new Vec3(0.5, 65, 0.5));

    assert.equal(isAtSurfacePatch(atHighest, { maxSearchRadius: 4 }), true);
    assert.equal(isAtSurfacePatch(shaft, { maxSearchRadius: 4 }), false);
});

test('collectable water search skips nearer region without an existing dry stand', () => {
    const blocks = [];
    addPond(blocks, 0, 63, 0, { shore: false });
    addPond(blocks, 8, 63, 0);
    const bot = makeBot(blocks, new Vec3(0.5, 64, -4.5));

    const target = findCollectableSurfaceWater(bot, 16);

    assert.ok(target);
    assert.ok(target.block.position.x >= 8 && target.block.position.x <= 12);
    assert.ok(target.block.position.z === 0 || target.block.position.z === 4 || target.block.position.x === 12);
    assert.deepEqual(target.stand.position, new Vec3(13, 64, 0));
});

test('collectable water search accepts covered source water when a dry side stand can click it', () => {
    const blocks = [];
    addWaterLine(blocks, 0, 63, 0, 1, { covered: true });
    const bot = makeBot(blocks, new Vec3(2.5, 64, 0.5));

    const target = findCollectableWaterSource(bot, 24);

    assert.ok(target);
    assert.deepEqual(target.block.position, new Vec3(0, 63, 0));
    assert.deepEqual(target.stand.position, new Vec3(1, 64, 0));
});

test('collectable lava region search rejects source lava without air above', () => {
    const coveredLava = block('lava', 0, 63, 0, { metadata: 0 });
    const openLava = block('lava', 8, 63, 0, { metadata: 0 });
    const bot = makeBot([
        coveredLava,
        block('dirt', 0, 64, 0),
        block('dirt', 1, 63, 0),
        openLava,
        block('dirt', 9, 63, 0),
    ], new Vec3(0.5, 64, -4.5));

    const candidates = findCollectableFluidRegions(bot, 'lava', 16);

    assert.equal(candidates.length, 1);
    assert.deepEqual(candidates[0].block.position, openLava.position);
});

test('lava search command probes deep lava bands without expanding local radius', async () => {
    const deepLava = block('lava', 0, -54, 0, { metadata: 0 });
    const bot = makeBot([
        deepLava,
        block('dirt', 1, -54, 0),
    ], new Vec3(0.5, 64, 0.5), { cheat: true, minY: -64, maxY: 320 });

    const found = await goToNearestBlock(bot, 'lava', 2, 48);

    assert.equal(found, true);
    assert.deepEqual(bot._mindcraftFluidBucketTarget.position, new Vec3(0, -54, 0));
    assert.match(bot.output, /search_points=\[0,64,0\]\|\[0,24,0\]\|\[0,-54,0\]/);
    assert.match(bot.output, /Found lava at \[0,-54,0\]/);
});

test('gravel search rejects underwater gravel with audit reasons', async () => {
    const submergedGravel = block('gravel', 0, 63, 0);
    const bot = makeBot([
        submergedGravel,
        block('water', 0, 64, 0, { metadata: 0 }),
    ], new Vec3(0.5, 64, -4.5));

    const found = await goToNearestBlock(bot, 'gravel', 2, 16);

    assert.equal(found, false);
    assert.match(bot.output, /\[SEARCH_AUDIT\] target=gravel/);
    assert.match(bot.output, /raw_blocks=1/);
    assert.match(bot.output, /water_directly_on_gravel_pillar:1/);
    assert.match(bot.output, /Could not find reachable exposed gravel with a safe dry standing position/);
});

test('gravel search accepts side-exposed covered gravel with a dry stand', async () => {
    const coveredGravel = block('gravel', 0, 63, 0);
    const bot = makeBot([
        coveredGravel,
        block('dirt', 0, 64, 0),
        block('dirt', 1, 62, 0),
    ], new Vec3(2.5, 63, 0.5), { cheat: true });

    const target = findCollectableGravel(bot, 16);
    assert.ok(target);
    assert.deepEqual(target.block.position, coveredGravel.position);
    assert.deepEqual(target.stand.position, new Vec3(1, 63, 0));

    const found = await goToNearestBlock(bot, 'Gravel', 2, 16);
    assert.equal(found, true);
    assert.match(bot.output, /\[SEARCH_AUDIT\] target=gravel/);
    assert.match(bot.output, /above=dirt/);
    assert.match(bot.output, /Found gravel at \[0,63,0\]/);
});

test('gravel search in a water-adjacent patch accepts dry-topped gravel pillars', () => {
    const wetGravel = block('gravel', 0, 63, 0);
    const dryPillarGravel = block('gravel', 1, 63, 0);
    const bot = makeBot([
        wetGravel,
        dryPillarGravel,
        block('water', 0, 64, 0, { metadata: 0 }),
        block('dirt', 2, 62, 0),
    ], new Vec3(2.5, 63, 0.5), { cheat: true });

    const target = findCollectableGravel(bot, 16);

    assert.ok(target);
    assert.equal(target.waterAdjacentCluster, true);
    assert.deepEqual(target.block.position, dryPillarGravel.position);
});

test('collectable water search chooses lower path cost among feasible dry regions', () => {
    const blocks = [];
    addPond(blocks, 0, 63, 0);
    addPond(blocks, 8, 63, 0);
    const bot = makeBot(blocks, new Vec3(0.5, 64, -4.5));

    const target = findCollectableWaterSource(bot, 16, {
        pathCostForStand: (_, candidate) => candidate.block.position.x < 5 ? 100 : 5,
    });

    assert.ok(target);
    assert.ok(target.block.position.x >= 8);
    assert.equal(target.path.status, 'success');
});

test('water search command remembers selected water source for bucket use', async () => {
    const blocks = [];
    addPond(blocks, 0, 63, 0);
    const bot = makeBot(blocks, new Vec3(0.5, 64, -4.5), { cheat: true });

    const found = await goToNearestBlock(bot, 'water', 2, 16);

    assert.equal(found, true);
    assert.deepEqual(bot._mindcraftFluidBucketTarget.position, new Vec3(3, 63, 0));
    assert.match(bot.output, /Found water source at \[3,63,0\]/);
});

test('water search command caps oversized radius to bounded exploration range', async () => {
    const blocks = [];
    addPond(blocks, 0, 63, 0);
    const bot = makeBot(blocks, new Vec3(0.5, 64, -4.5), { cheat: true });

    const found = await goToNearestBlock(bot, 'water', 2, 511);

    assert.equal(found, true);
    assert.match(bot.output, /caps water search radius at 48 blocks/);
    assert.match(bot.output, /range=48/);
});

test('moveAway disables unstuck while relocation owns the pathfinder', async () => {
    const modeChanges = [];
    const modes = {
        state: { unstuck: true, cheat: false },
        isOn(name) {
            return Boolean(this.state[name]);
        },
        setOn(name, on) {
            this.state[name] = on;
            modeChanges.push([name, on]);
        },
    };
    const bot = {
        output: '',
        chatLines: [],
        entity: {
            position: new Vec3(0, 64, 0),
            isInLava: false,
        },
        registry: TEST_REGISTRY,
        modes,
        pathfinder: {
            setMovements() {},
            async getPathTo() {
                assert.equal(modes.isOn('unstuck'), false);
                return { status: 'success', path: [new Vec3(12, 64, 0)] };
            },
            async goto() {
                assert.equal(modes.isOn('unstuck'), false);
                bot.entity.position = new Vec3(12, 64, 0);
            },
        },
        chat(message) {
            this.chatLines.push(message);
        },
    };
    modes.state.cheat = true;

    await moveAway(bot, 8);

    assert.equal(modes.isOn('unstuck'), true);
    assert.deepEqual(modeChanges, [
        ['unstuck', false],
        ['unstuck', true],
    ]);
    assert.deepEqual(bot.chatLines, ['/tp @s 12 64 0']);
});

test('moveAway projects exploration with GoalNearXZ and accepts vertical route ends', async () => {
    let observedGoal = null;
    let observedMovements = null;
    const bot = {
        output: '',
        chatLines: [],
        entity: {
            position: new Vec3(0, 64, 0),
            isInLava: false,
        },
        registry: TEST_REGISTRY,
        modes: {
            isOn(name) {
                return name === 'cheat';
            },
            setOn() {},
        },
        pathfinder: {
            setMovements() {},
            async getPathTo(movements, goal) {
                observedMovements = movements;
                observedGoal = goal;
                return { status: 'success', path: [new Vec3(goal.x, 70, goal.z)] };
            },
        },
        blockAt(pos) {
            const floored = new Vec3(Math.floor(pos.x), Math.floor(pos.y), Math.floor(pos.z));
            return block(floored.y === 69 ? 'dirt' : 'air', floored.x, floored.y, floored.z);
        },
        chat(message) {
            this.chatLines.push(message);
        },
    };

    const moved = await moveAway(bot, 8);

    assert.equal(moved, true);
    assert.equal(observedGoal.constructor.name, 'GoalNearXZ');
    assert.equal(observedGoal.y, undefined);
    assert.equal(observedMovements.canDig, false);
    assert.equal(observedMovements.allow1by1towers, false);
    assert.equal(observedMovements.allowParkour, true);
    assert.equal(observedMovements.maxDropDown, 64);
    assert.equal(observedMovements.blocksToAvoid.has(TEST_REGISTRY.blocksByName.water.id), false);
    assert.equal(observedMovements.blocksToAvoid.has(TEST_REGISTRY.blocksByName.lava.id), false);
    assert.deepEqual(bot.chatLines, ['/tp @s 8 70 0']);
});

test('moveAway changes heading when projected route backtracks into recent trail', async () => {
    const bot = {
        output: '',
        chatLines: [],
        entity: {
            position: new Vec3(32, 64, 0),
            isInLava: false,
        },
        registry: TEST_REGISTRY,
        modes: {
            isOn(name) {
                return name === 'cheat';
            },
            setOn() {},
        },
        _mindcraftBoundedExploration: {
            lastHeading: 0,
            keyframes: [
                { position: { x: 0, y: 64, z: 0 }, heading: 0, timestamp: 1, searchRadius: 12, type: 'search' },
                { position: { x: 32, y: 64, z: 0 }, heading: 0, timestamp: 2, searchRadius: 12, type: 'move' },
            ],
            segments: [
                { from: { x: 0, y: 64, z: 0 }, to: { x: 32, y: 64, z: 0 }, heading: 0, timestamp: 2, searchRadius: 12, halfWidth: 12, length: 32 },
            ],
        },
        pathfinder: {
            setMovements() {},
            async getPathTo(_movement, goal) {
                if (goal.x > 50 && Math.abs(goal.z) < 2) {
                    return { status: 'success', path: [new Vec3(12, 64, 0)] };
                }
                return { status: 'success', path: [new Vec3(goal.x, 64, goal.z)] };
            },
        },
        blockAt(pos) {
            const floored = new Vec3(Math.floor(pos.x), Math.floor(pos.y), Math.floor(pos.z));
            return block('air', floored.x, floored.y, floored.z);
        },
        chat(message) {
            this.chatLines.push(message);
        },
    };

    const moved = await moveAway(bot, 32);

    assert.equal(moved, true);
    assert.notEqual(bot.chatLines[0], '/tp @s 12 64 0');
    assert.match(bot.output, /\[BOUNDED_EXPLORATION\]/);
    const last = bot._mindcraftBoundedExploration.keyframes.at(-1);
    assert.ok(Math.abs(last.position.z) > 1);
});

test('moveAway writes bounded exploration keyframe log with candidate diagnostics', async (t) => {
    const logDir = mkdtempSync(path.join(tmpdir(), 'mindcraft-explore-log-'));
    t.after(() => rmSync(logDir, { recursive: true, force: true }));
    const bot = {
        output: '',
        chatLines: [],
        _mindcraftLogDir: logDir,
        entity: {
            position: new Vec3(0, 64, 0),
            isInLava: false,
        },
        registry: TEST_REGISTRY,
        modes: {
            isOn(name) {
                return name === 'cheat';
            },
            setOn() {},
        },
        pathfinder: {
            setMovements() {},
            async getPathTo(_movement, goal) {
                return { status: 'success', path: [new Vec3(goal.x, 64, goal.z)] };
            },
        },
        blockAt(pos) {
            const floored = new Vec3(Math.floor(pos.x), Math.floor(pos.y), Math.floor(pos.z));
            if (floored.y === 63) {
                return block('dirt', floored.x, floored.y, floored.z);
            }
            if (floored.y === 64 && floored.x >= 3 && Math.abs(floored.z) <= 1) {
                if (floored.x >= 6 && floored.x <= 8) {
                    return block('lava', floored.x, floored.y, floored.z);
                }
                return block('water', floored.x, floored.y, floored.z);
            }
            return block('air', floored.x, floored.y, floored.z);
        },
        chat(message) {
            this.chatLines.push(message);
        },
    };

    const moved = await moveAway(bot, 12);

    assert.equal(moved, true);
    const payload = readMoveAwayPlanPayload(logDir);
    assert.deepEqual(Object.keys(payload).filter(key => [
        'position',
        'pitch',
        'candidate_headings',
        'target',
        'result',
        'water_lava_drop_intersections',
        'overlap',
        'forward_progress',
        'selected_direction',
        'reason',
    ].includes(key)).sort(), [
        'candidate_headings',
        'forward_progress',
        'overlap',
        'pitch',
        'position',
        'reason',
        'result',
        'selected_direction',
        'target',
        'water_lava_drop_intersections',
    ]);
    assert.ok(Array.isArray(payload.position));
    assert.equal(payload.position.length, 3);
    assert.equal(payload.timestamp, undefined);
    assert.equal(payload.replanning_reason, undefined);
    assert.equal(payload.pathfinder_result, undefined);
    assert.ok(payload.candidates.some(candidate =>
        (candidate.water_lava_drop_intersections || []).some(item => item.type === 'water')
    ));
    assert.ok(payload.candidates.some(candidate =>
        candidate.valid &&
        (candidate.water_lava_drop_intersections || []).some(item => item.type === 'lava')
    ));
    assert.ok(payload.candidates.every(candidate =>
        Object.hasOwn(candidate, 'target') &&
        Object.hasOwn(candidate, 'result') &&
        Object.hasOwn(candidate, 'overlap') &&
        Object.hasOwn(candidate, 'overlap_blocked') &&
        Object.hasOwn(candidate, 'liquid_penalty') &&
        Object.hasOwn(candidate, 'drop_penalty') &&
        Object.hasOwn(candidate, 'vertical_delta') &&
        Object.hasOwn(candidate, 'attemptable')
    ));
});

test('moveAway can select a high-drop route with finite drop penalty', async (t) => {
    const logDir = mkdtempSync(path.join(tmpdir(), 'mindcraft-explore-drop-'));
    t.after(() => rmSync(logDir, { recursive: true, force: true }));
    const bot = {
        output: '',
        chatLines: [],
        _mindcraftLogDir: logDir,
        entity: {
            position: new Vec3(0, 64, 0),
            isInLava: false,
        },
        registry: TEST_REGISTRY,
        modes: {
            isOn(name) {
                return name === 'cheat';
            },
            setOn() {},
        },
        pathfinder: {
            setMovements() {},
            async getPathTo(_movement, goal) {
                if (goal.x > 0 && Math.abs(goal.z) < 2) {
                    return { status: 'success', path: [new Vec3(goal.x, 64, goal.z)] };
                }
                return { status: 'noPath', path: [] };
            },
        },
        blockAt(pos) {
            const floored = new Vec3(Math.floor(pos.x), Math.floor(pos.y), Math.floor(pos.z));
            return block(floored.y === 52 ? 'dirt' : 'air', floored.x, floored.y, floored.z);
        },
        chat(message) {
            this.chatLines.push(message);
        },
    };

    const moved = await moveAway(bot, 12);

    assert.equal(moved, true);
    const payload = readMoveAwayPlanPayload(logDir);
    assert.equal(payload.selected_direction, 0);
    assert.ok(payload.water_lava_drop_intersections.some(item => item.type === 'drop' && item.depth > 1));
    const selected = payload.candidates.find(candidate => candidate.pitch === 0);
    assert.equal(selected.valid, true);
    assert.ok(selected.drop_penalty > 0);
});

test('moveAway only fails actual movement below one block', async () => {
    async function runWithActualPosition(position) {
        const bot = {
            output: '',
            entity: {
                position: new Vec3(0, 64, 0),
                isInLava: false,
            },
            registry: TEST_REGISTRY,
            modes: {
                isOn() {
                    return false;
                },
                setOn() {},
            },
            pathfinder: {
                setMovements() {},
                async getPathTo(_movement, goal) {
                    return { status: 'success', path: [new Vec3(goal.x, 64, goal.z)] };
                },
                async goto() {
                    bot.entity.position = position;
                },
            },
            blockAt(pos) {
                const floored = new Vec3(Math.floor(pos.x), Math.floor(pos.y), Math.floor(pos.z));
                return block(floored.y === 63 ? 'dirt' : 'air', floored.x, floored.y, floored.z);
            },
        };
        const moved = await moveAway(bot, 32);
        return { moved, output: bot.output };
    }

    const tiny = await runWithActualPosition(new Vec3(0.5, 64, 0));
    const smallButUseful = await runWithActualPosition(new Vec3(2, 64, 0));

    assert.equal(tiny.moved, false);
    assert.match(tiny.output, /made too little progress: 0\.50 blocks/);
    assert.equal(smallButUseful.moved, true);
});
