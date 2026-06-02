import test from 'node:test';
import assert from 'node:assert/strict';

import {
    buildObservationLogLines,
    buildObservationMessages,
    classifyBlockUpdate,
    hasObservationActivity,
    isFlowingLiquid,
    PlayerActionObserver,
} from '../src/agent/player_action_observer.js';
import settings from '../src/agent/settings.js';

test('classifyBlockUpdate distinguishes place, break, and generic changes', () => {
    assert.deepEqual(
        classifyBlockUpdate({ name: 'air' }, { name: 'oak_planks' }),
        { changed: true, kind: 'place', oldName: 'air', newName: 'oak_planks' },
    );

    assert.deepEqual(
        classifyBlockUpdate({ name: 'stone' }, { name: 'air' }),
        { changed: true, kind: 'break', oldName: 'stone', newName: 'air' },
    );

    assert.deepEqual(
        classifyBlockUpdate({ name: 'dirt' }, { name: 'grass_block' }),
        { changed: true, kind: 'change', oldName: 'dirt', newName: 'grass_block' },
    );
});

test('buildObservationMessages creates one concise summary when it fits', () => {
    const snapshot = {
        movement: {
            start: { x: 1, y: 64, z: 2 },
            end: { x: 6, y: 64, z: 9 },
            distance: 8.6,
        },
        placements: {
            items: [{ block: 'oak_planks', position: { x: 5, y: 64, z: 8 } }],
            overflow: 0,
        },
        breaks: {
            items: [{ block: 'stone', tool: 'iron_pickaxe', position: { x: 4, y: 63, z: 8 } }],
            overflow: 0,
        },
        nearbyChanges: {
            items: [{ from: 'water', to: 'air', position: { x: 3, y: 63, z: 7 } }],
            overflow: 0,
        },
    };

    const messages = buildObservationMessages('Piderise', snapshot, { max_chat_length: 300 });
    assert.equal(messages.length, 1);
    assert.match(messages[0], /^Piderise:/);
    assert.match(messages[0], /moved \(1, 64, 2\) -> \(6, 64, 9\)/);
    assert.match(messages[0], /placed oak_planks @ \(5, 64, 8\)/);
    assert.match(messages[0], /broke stone with iron_pickaxe @ \(4, 63, 8\)/);
    assert.match(messages[0], /water vanished @ \(3, 63, 7\)/);
});

test('buildObservationMessages splits long summaries into multiple chat-safe lines', () => {
    const snapshot = {
        movement: {
            start: { x: 0, y: 64, z: 0 },
            end: { x: 12, y: 64, z: 12 },
            distance: 17.2,
        },
        placements: {
            items: [
                { block: 'oak_planks', position: { x: 1, y: 64, z: 1 } },
                { block: 'cobblestone', position: { x: 2, y: 64, z: 2 } },
            ],
            overflow: 2,
        },
        breaks: {
            items: [
                { block: 'stone', tool: 'iron_pickaxe', position: { x: 3, y: 63, z: 3 } },
            ],
            overflow: 1,
        },
        nearbyChanges: {
            items: [
                { from: 'sand', to: 'air', position: { x: 4, y: 63, z: 4 } },
            ],
            overflow: 0,
        },
    };

    const messages = buildObservationMessages('Steve', snapshot, { max_chat_length: 90 });
    assert.ok(messages.length >= 2);
    assert.ok(messages.every((message) => message.length <= 90));
    assert.ok(messages.every((message) => message.startsWith('Steve: ')));
});

test('buildObservationMessages condenses long buckets for chat but can expand fully for logs', () => {
    const snapshot = {
        movement: {
            start: { x: 0, y: 64, z: 0 },
            end: { x: 1, y: 64, z: 1 },
            distance: 1.5,
        },
        placements: {
            items: [
                { block: 'dirt', position: { x: 1, y: 64, z: 1 } },
                { block: 'stone', position: { x: 2, y: 64, z: 2 } },
                { block: 'oak_planks', position: { x: 3, y: 64, z: 3 } },
            ],
            overflow: 0,
        },
        breaks: { items: [], overflow: 0 },
        nearbyChanges: { items: [], overflow: 0 },
    };

    const chatMessages = buildObservationMessages('Piderise', snapshot, {
        max_entries_per_category: 2,
        max_chat_length: 300,
    });
    const logMessages = buildObservationMessages('Piderise', snapshot, {
        max_entries_per_category: Number.MAX_SAFE_INTEGER,
        max_chat_length: Number.MAX_SAFE_INTEGER,
    });

    assert.match(chatMessages[0], /\+1 more/);
    assert.doesNotMatch(logMessages[0], /\+\d+ more/);
    assert.match(logMessages[0], /dirt @ \(1, 64, 1\)/);
    assert.match(logMessages[0], /stone @ \(2, 64, 2\)/);
    assert.match(logMessages[0], /oak_planks @ \(3, 64, 3\)/);
});

test('buildObservationMessages can preserve event sequence and precise actor positions for logs', () => {
    const snapshot = {
        movement: {
            start: { x: 6.41, y: -60, z: -5.12 },
            end: { x: 6.08, y: -60, z: -2.37 },
            distance: 9.6,
        },
        placements: { items: [], overflow: 0 },
        breaks: { items: [], overflow: 0 },
        nearbyChanges: { items: [], overflow: 0 },
        timeline: [
            {
                kind: 'place',
                block: 'water',
                position: { x: 7, y: -61, z: -2 },
                actorPosition: { x: 6.34, y: -60, z: -3.18 },
            },
            {
                kind: 'nearby',
                from: 'lava',
                to: 'obsidian',
                position: { x: 7, y: -61, z: -4 },
                actorPosition: { x: 6.29, y: -60, z: -3.01 },
            },
            {
                kind: 'place',
                block: 'dirt',
                position: { x: 8, y: -60, z: -1 },
                actorPosition: { x: 6.92, y: -60, z: -2.84 },
            },
        ],
    };

    const messages = buildObservationMessages('Piderise', snapshot, {
        use_event_timeline: true,
        include_actor_position: true,
        actor_position_precision: 2,
        movement_precision: 2,
        max_chat_length: Number.MAX_SAFE_INTEGER,
    });

    assert.equal(messages.length, 1);
    assert.match(messages[0], /moved \(6\.41, -60\.00, -5\.12\) -> \(6\.08, -60\.00, -2\.37\)/);
    assert.match(messages[0], /placed water @ \(7, -61, -2\) from \(6\.34, -60\.00, -3\.18\)/);
    assert.match(messages[0], /lava -> obsidian @ \(7, -61, -4\) from \(6\.29, -60\.00, -3\.01\)/);
    assert.match(messages[0], /placed dirt @ \(8, -60, -1\) from \(6\.92, -60\.00, -2\.84\)/);
    assert.ok(messages[0].indexOf('placed water') < messages[0].indexOf('lava -> obsidian'));
    assert.ok(messages[0].indexOf('lava -> obsidian') < messages[0].indexOf('placed dirt'));
});

test('buildObservationLogLines writes one simplified action per line without timestamps', () => {
    const snapshot = {
        movement: {
            start: { x: 15.05, y: -60, z: -10.67 },
            end: { x: 16.06, y: -60, z: -10.75 },
            distance: 2.6,
        },
        placements: { items: [], overflow: 0 },
        breaks: { items: [], overflow: 0 },
        nearbyChanges: { items: [], overflow: 0 },
        timeline: [
            {
                kind: 'place',
                block: 'dirt',
                position: { x: 17, y: -61, z: -9 },
                actorPosition: { x: 16.06, y: -60, z: -10.75 },
            },
            {
                kind: 'break',
                block: 'water',
                tool: 'bucket',
                position: { x: 17, y: -61, z: -10 },
                actorPosition: { x: 16.06, y: -60, z: -10.75 },
            },
            {
                kind: 'nearby',
                from: 'water',
                to: 'air',
                position: { x: 17, y: -61, z: -11 },
                actorPosition: { x: 16.06, y: -60, z: -10.75 },
            },
        ],
    };

    const lines = buildObservationLogLines(snapshot, {
        use_event_timeline: true,
        movement_precision: 2,
        actor_position_precision: 2,
    });

    assert.deepEqual(lines, [
        'Moved from (15.05, -60.00, -10.67) to (16.06, -60.00, -10.75)',
        'Placed dirt @ (17,-61,-9)',
        'Broke water @ (17,-61,-10)',
        'water -> air @ (17, -61, -11) at (16.06, -60.00, -10.75)',
    ]);
});

test('hasObservationActivity ignores empty windows and recognizes movement', () => {
    const emptySnapshot = {
        movement: {
            start: { x: 5, y: 64, z: 5 },
            end: { x: 5, y: 64, z: 5 },
            distance: 0,
        },
        placements: { items: [], overflow: 0 },
        breaks: { items: [], overflow: 0 },
        nearbyChanges: { items: [], overflow: 0 },
    };

    const movementSnapshot = {
        ...emptySnapshot,
        movement: {
            start: { x: 5, y: 64, z: 5 },
            end: { x: 7, y: 64, z: 8 },
            distance: 3.7,
        },
    };

    assert.equal(hasObservationActivity(emptySnapshot), false);
    assert.equal(hasObservationActivity(movementSnapshot), true);
});

test('isFlowingLiquid identifies source vs flowing water via getProperties', () => {
    assert.equal(isFlowingLiquid({ name: 'water', getProperties: () => ({ level: 0 }) }), false);
    assert.equal(isFlowingLiquid({ name: 'water', getProperties: () => ({ level: 1 }) }), true);
    assert.equal(isFlowingLiquid({ name: 'water', getProperties: () => ({ level: 7 }) }), true);
    assert.equal(isFlowingLiquid({ name: 'lava', getProperties: () => ({ level: 0 }) }), false);
    assert.equal(isFlowingLiquid({ name: 'lava', getProperties: () => ({ level: 3 }) }), true);
});

test('isFlowingLiquid falls back to metadata when getProperties unavailable', () => {
    assert.equal(isFlowingLiquid({ name: 'water', metadata: 0 }), false);
    assert.equal(isFlowingLiquid({ name: 'water', metadata: 1 }), true);
    assert.equal(isFlowingLiquid({ name: 'water', metadata: 8 }), true); // falling water
    assert.equal(isFlowingLiquid({ name: 'lava', metadata: 0 }), false);
    assert.equal(isFlowingLiquid({ name: 'lava', metadata: 5 }), true);
});

test('isFlowingLiquid returns false for non-liquid blocks', () => {
    assert.equal(isFlowingLiquid({ name: 'dirt', metadata: 0 }), false);
    assert.equal(isFlowingLiquid({ name: 'stone', getProperties: () => ({ level: 3 }) }), false);
    assert.equal(isFlowingLiquid(null), false);
    assert.equal(isFlowingLiquid(undefined), false);
});

test('buildObservationLogLines formats emerged/vanished/transformed environmental events', () => {
    const snapshot = {
        movement: { start: null, end: null, distance: 0 },
        placements: { items: [], overflow: 0 },
        breaks: { items: [], overflow: 0 },
        nearbyChanges: { items: [], overflow: 0 },
        timeline: [
            {
                kind: 'emerged',
                from: 'air',
                to: 'water',
                position: { x: 21, y: -61, z: -6 },
                actorPosition: { x: 20, y: -60, z: -5 },
            },
            {
                kind: 'vanished',
                from: 'water',
                to: 'air',
                position: { x: 21, y: -61, z: -5 },
                actorPosition: { x: 20, y: -60, z: -5 },
            },
            {
                kind: 'transformed',
                from: 'lava',
                to: 'obsidian',
                position: { x: 7, y: -61, z: -4 },
                actorPosition: { x: 6, y: -60, z: -3 },
            },
        ],
    };

    const lines = buildObservationLogLines(snapshot, {
        use_event_timeline: true,
        movement_precision: 2,
        actor_position_precision: 2,
    });

    assert.deepEqual(lines, [
        'water emerged @ (21, -61, -6) at (20.00, -60.00, -5.00)',
        'water vanished @ (21, -61, -5) at (20.00, -60.00, -5.00)',
        'lava became obsidian @ (7, -61, -4) at (6.00, -60.00, -3.00)',
    ]);
});

// ── Helper: minimal mock agent/bot for PlayerActionObserver tests ───────────

function createMockAgent(overrides = {}) {
    const actionLogLines = [];
    const playerEntity = {
        username: 'Piderise',
        position: { x: 7, y: -60, z: -3, distanceTo: () => 3 },
        height: 1.62,
        pitch: 0,
        yaw: 0,
        heldItem: { name: 'water_bucket' },
    };
    const bot = {
        username: 'andy',
        entity: { position: { x: 0, y: -60, z: 0 } },
        players: {
            Piderise: { username: 'Piderise', entity: playerEntity },
        },
        _listeners: {},
        on(event, fn) { (this._listeners[event] ||= []).push(fn); },
        removeListener(event, fn) {
            this._listeners[event] = (this._listeners[event] || []).filter(f => f !== fn);
        },
        // Default: raycast returns null (looking at sky). Override per-test.
        blockAtEntityCursor: overrides.blockAtEntityCursor || (() => null),
        blockAt: overrides.blockAt || (() => ({ name: 'stone' })),
        time: overrides.time || { age: 123456 },
    };
    const agent = {
        name: 'andy',
        bot,
        task: null,
        history: {
            appendRawChatLogLine(line) {
                actionLogLines.push(line);
            },
        },
        learning_mode: {
            observePlayerActionLine(line) {
                actionLogLines.push(line);
                return true;
            },
        },
        openChat: async () => {},
    };
    return { agent, bot, playerEntity, actionLogLines };
}

function createMockBlock(name, position, metadata = 0) {
    return {
        name,
        position: { x: position.x, y: position.y, z: position.z },
        metadata,
        getProperties: () => ({ level: metadata }),
    };
}

// ── Raycast-based attribution tests ────────────────────────────────────────

test('onEntitySwingArm captures raycast target and adjacent positions', () => {
    const { agent, bot, playerEntity } = createMockAgent({
        blockAtEntityCursor: () => ({
            position: { x: 7, y: -61, z: -4 },
            face: 1, // top face → adjacent is +Y
            name: 'stone',
        }),
    });
    const obs = new PlayerActionObserver(agent);
    obs.started = true;
    obs.targetName = 'Piderise';

    obs.onEntitySwingArm(playerEntity);

    assert.ok(obs.lastSwing);
    assert.deepEqual(obs.lastSwing.targetPosition, { x: 7, y: -61, z: -4 });
    assert.deepEqual(obs.lastSwing.adjacentPosition, { x: 7, y: -60, z: -4 });
    assert.equal(obs.lastSwing.consumed, false);
    assert.equal(obs.lastSwing.tool, 'water_bucket');
});

test('consumeSwingForAction matches exact target position (break)', () => {
    const { agent, playerEntity } = createMockAgent({
        blockAtEntityCursor: () => ({
            position: { x: 5, y: 64, z: 5 },
            face: 1,
            name: 'dirt',
        }),
    });
    const obs = new PlayerActionObserver(agent);
    obs.started = true;
    obs.targetName = 'Piderise';

    obs.onEntitySwingArm(playerEntity);

    // Exact target matches
    assert.equal(obs.consumeSwingForAction({ x: 5, y: 64, z: 5 }), true);
    // Swing consumed — second call fails
    assert.equal(obs.consumeSwingForAction({ x: 5, y: 64, z: 5 }), false);
});

test('consumeSwingForAction matches adjacent position (place)', () => {
    const { agent, playerEntity } = createMockAgent({
        blockAtEntityCursor: () => ({
            position: { x: 5, y: 64, z: 5 },
            face: 1, // top → adjacent = (5, 65, 5)
            name: 'dirt',
        }),
    });
    const obs = new PlayerActionObserver(agent);
    obs.started = true;
    obs.targetName = 'Piderise';

    obs.onEntitySwingArm(playerEntity);

    // Adjacent position matches (placement target)
    assert.equal(obs.consumeSwingForAction({ x: 5, y: 65, z: 5 }), true);
});

test('consumeSwingForAction rejects non-target positions with raycast', () => {
    const { agent, playerEntity } = createMockAgent({
        blockAtEntityCursor: () => ({
            position: { x: 5, y: 64, z: 5 },
            face: 1,
            name: 'dirt',
        }),
    });
    const obs = new PlayerActionObserver(agent);
    obs.started = true;
    obs.targetName = 'Piderise';

    obs.onEntitySwingArm(playerEntity);

    // Nearby but NOT the target or adjacent — environmental
    assert.equal(obs.consumeSwingForAction({ x: 6, y: 64, z: 5 }), false);
    assert.equal(obs.consumeSwingForAction({ x: 5, y: 63, z: 5 }), false);
    // Swing is still unconsumed (those were rejections, not consumptions)
    assert.equal(obs.lastSwing.consumed, false);
});

test('onBlockUpdate attributes break to player at raycast target', () => {
    const { agent, playerEntity } = createMockAgent({
        blockAtEntityCursor: () => ({
            position: { x: 7, y: -61, z: -3 },
            face: 1,
            name: 'water',
        }),
    });
    const obs = new PlayerActionObserver(agent);
    obs.started = true;
    obs.targetName = 'Piderise';

    obs.onEntitySwingArm(playerEntity);

    // Water removed at target position → break
    const oldBlock = createMockBlock('water', { x: 7, y: -61, z: -3 });
    const newBlock = createMockBlock('air', { x: 7, y: -61, z: -3 });
    obs.onBlockUpdate(oldBlock, newBlock);

    assert.equal(obs.window.breaks.items.length, 1);
    assert.equal(obs.window.breaks.items[0].block, 'water');
    assert.equal(obs.window.timeline.length, 1);
    assert.equal(obs.window.timeline[0].kind, 'break');
});

test('onBlockUpdate attributes placement at adjacent face, not environmental changes', () => {
    const { agent, playerEntity } = createMockAgent({
        blockAtEntityCursor: () => ({
            position: { x: 7, y: -62, z: -3 },  // looking at block below
            face: 1,                               // top face → place at Y+1
            name: 'stone',
        }),
    });
    const obs = new PlayerActionObserver(agent);
    obs.started = true;
    obs.targetName = 'Piderise';

    obs.onEntitySwingArm(playerEntity);

    // Obsidian appears at a DIFFERENT position (environmental reaction)
    const obsOld = createMockBlock('lava', { x: 6, y: -61, z: -3 });
    const obsNew = createMockBlock('obsidian', { x: 6, y: -61, z: -3 });
    obs.onBlockUpdate(obsOld, obsNew);

    // Water placed at the ADJACENT position (actual player action)
    const waterOld = createMockBlock('air', { x: 7, y: -61, z: -3 });
    const waterNew = createMockBlock('water', { x: 7, y: -61, z: -3 });
    obs.onBlockUpdate(waterOld, waterNew);

    // The obsidian should be environmental, water should be a placement
    assert.equal(obs.window.placements.items.length, 1);
    assert.equal(obs.window.placements.items[0].block, 'water');

    assert.equal(obs.window.nearbyChanges.items.length, 1);
    assert.equal(obs.window.nearbyChanges.items[0].from, 'lava');
    assert.equal(obs.window.nearbyChanges.items[0].to, 'obsidian');

    // Timeline should show: transformed first, then place
    assert.equal(obs.window.timeline.length, 2);
    assert.equal(obs.window.timeline[0].kind, 'transformed');
    assert.equal(obs.window.timeline[1].kind, 'place');
});

test('structured action log records exact clicked block state for normal placement', () => {
    const { agent, playerEntity, actionLogLines } = createMockAgent({
        blockAtEntityCursor: () => ({
            position: { x: 8, y: -59, z: 2 },
            face: 1,
            name: 'stone',
        }),
        blockAt: () => ({ name: 'stone' }),
        time: { age: 123457 },
    });
    playerEntity.position = { x: 7.42, y: -60, z: 1.73 };
    playerEntity.heldItem = { name: 'dirt' };
    playerEntity.yaw = 123.5 * Math.PI / 180;
    playerEntity.pitch = 41.2 * Math.PI / 180;
    playerEntity.crouching = false;

    const obs = new PlayerActionObserver(agent);
    obs.started = true;
    obs.targetName = 'Piderise';

    obs.onEntitySwingArm(playerEntity);
    obs.onBlockUpdate(
        createMockBlock('air', { x: 8, y: -58, z: 2 }),
        createMockBlock('dirt', { x: 8, y: -58, z: 2 }),
    );

    const line = actionLogLines.find((entry) => entry.startsWith('ACTION place_block'));
    assert.ok(line);
    assert.match(line, /item=dirt/);
    assert.match(line, /previous_block=air/);
    assert.match(line, /result_block=dirt/);
    assert.match(line, /result_coord=\[8,-58,2\]/);
    assert.match(line, /clicked_block=\[8,-59,2\]/);
    assert.match(line, /clicked_face=up/);
    assert.match(line, /player_pos=\[7\.420000,-60\.000000,1\.730000\]/);
    assert.match(line, /yaw=123\.500/);
    assert.match(line, /pitch=41\.200/);
    assert.match(line, /sneaking=false/);
    assert.match(line, /standing_on=\[7,-61,1\]/);
    assert.match(line, /standing_on_block=stone/);
    assert.match(line, /hand=main_hand/);
    assert.match(line, /tick=123457/);
});

test('structured observer ACTION writes are disabled when mod log source is authoritative', () => {
    const previousUseModSource = settings.USE_MOD_ACTION_LOG_SOURCE;
    try {
        settings.USE_MOD_ACTION_LOG_SOURCE = true;
        const { agent, playerEntity, actionLogLines } = createMockAgent({
            blockAtEntityCursor: () => ({
                position: { x: 8, y: -59, z: 2 },
                face: 1,
                name: 'stone',
            }),
            time: { age: 123457 },
        });
        playerEntity.position = { x: 7.42, y: -60, z: 1.73 };
        playerEntity.heldItem = { name: 'dirt' };

        const obs = new PlayerActionObserver(agent);
        obs.started = true;
        obs.targetName = 'Piderise';

        obs.onEntitySwingArm(playerEntity);
        obs.onBlockUpdate(
            createMockBlock('air', { x: 8, y: -58, z: 2 }),
            createMockBlock('dirt', { x: 8, y: -58, z: 2 }),
        );

        assert.deepEqual(actionLogLines, []);
    } finally {
        if (previousUseModSource === undefined) {
            delete settings.USE_MOD_ACTION_LOG_SOURCE;
        } else {
            settings.USE_MOD_ACTION_LOG_SOURCE = previousUseModSource;
        }
    }
});

test('structured action log records clicked block state for water bucket placement', () => {
    const { agent, playerEntity, actionLogLines } = createMockAgent({
        blockAtEntityCursor: () => ({
            position: { x: 8, y: -59, z: 2 },
            face: 1,
            name: 'stone',
        }),
        blockAt: () => ({ name: 'stone' }),
        time: { age: 123458 },
    });
    playerEntity.position = { x: 7.42, y: -60, z: 1.73 };
    playerEntity.heldItem = { name: 'water_bucket' };
    playerEntity.yaw = 123.5 * Math.PI / 180;
    playerEntity.pitch = 41.2 * Math.PI / 180;
    playerEntity.crouching = true;

    const obs = new PlayerActionObserver(agent);
    obs.started = true;
    obs.targetName = 'Piderise';

    obs.onEntitySwingArm(playerEntity);
    obs.onSoundEffect('minecraft:item.bucket.empty', { x: 8.5, y: -57.5, z: 2.5 });
    obs.onBlockUpdate(
        createMockBlock('air', { x: 8, y: -58, z: 2 }),
        createMockBlock('water', { x: 8, y: -58, z: 2 }),
    );

    const line = actionLogLines.find((entry) => entry.startsWith('ACTION place_fluid'));
    assert.ok(line);
    assert.match(line, /item=water_bucket/);
    assert.match(line, /previous_block=air/);
    assert.match(line, /result_block=water/);
    assert.match(line, /result_coord=\[8,-58,2\]/);
    assert.match(line, /clicked_block=\[8,-59,2\]/);
    assert.match(line, /clicked_face=up/);
    assert.match(line, /sneaking=true/);
    assert.match(line, /tick=123458/);
});

test('structured action log records bucket fill as use_bucket', () => {
    const { agent, playerEntity, actionLogLines } = createMockAgent({
        blockAtEntityCursor: () => ({
            position: { x: 8, y: -58, z: 2 },
            face: 1,
            name: 'water',
        }),
        time: { age: 123459 },
    });
    playerEntity.position = { x: 7.42, y: -60, z: 1.73 };
    playerEntity.heldItem = { name: 'bucket' };

    const obs = new PlayerActionObserver(agent);
    obs.started = true;
    obs.targetName = 'Piderise';

    obs.onEntitySwingArm(playerEntity);
    obs.onSoundEffect('minecraft:item.bucket.fill', { x: 8.5, y: -57.5, z: 2.5 });
    obs.onBlockUpdate(
        createMockBlock('water', { x: 8, y: -58, z: 2 }),
        createMockBlock('air', { x: 8, y: -58, z: 2 }),
    );

    const line = actionLogLines.find((entry) => entry.startsWith('ACTION use_bucket'));
    assert.ok(line);
    assert.match(line, /item=bucket/);
    assert.match(line, /previous_block=water/);
    assert.match(line, /result_block=air/);
    assert.match(line, /result_coord=\[8,-58,2\]/);
    assert.match(line, /clicked_block=\[8,-58,2\]/);
    assert.match(line, /clicked_face=up/);
    assert.match(line, /tick=123459/);
});

test('water bucket scenario: only water source is attributed, obsidian and flow are environmental', () => {
    // Player looks at stone block, right-clicks with water bucket.
    // Water appears on top face. Nearby lava→obsidian and water flows are environmental.
    const { agent, playerEntity } = createMockAgent({
        blockAtEntityCursor: () => ({
            position: { x: 7, y: -62, z: -2 },
            face: 1,  // top → adjacent = (7, -61, -2)
            name: 'stone',
        }),
    });
    const obs = new PlayerActionObserver(agent);
    obs.started = true;
    obs.targetName = 'Piderise';

    obs.onEntitySwingArm(playerEntity);

    // Obsidian forms at (7, -61, -4) — NOT the target
    obs.onBlockUpdate(
        createMockBlock('lava', { x: 7, y: -61, z: -4 }),
        createMockBlock('obsidian', { x: 7, y: -61, z: -4 }),
    );
    // Lava becomes water at (7, -61, -3) — NOT the target
    obs.onBlockUpdate(
        createMockBlock('lava', { x: 7, y: -61, z: -3 }),
        createMockBlock('water', { x: 7, y: -61, z: -3 }),
    );
    // Water placed at (7, -61, -2) — the adjacent position (the REAL action)
    obs.onBlockUpdate(
        createMockBlock('air', { x: 7, y: -61, z: -2 }),
        createMockBlock('water', { x: 7, y: -61, z: -2 }),
    );
    // Water flows to (7, -61, -1) — flowing liquid, environmental
    obs.onBlockUpdate(
        createMockBlock('air', { x: 7, y: -61, z: -1 }),
        { name: 'water', position: { x: 7, y: -61, z: -1 }, metadata: 1, getProperties: () => ({ level: 1 }) },
    );

    // Only the water at adjacent position should be a placement
    assert.equal(obs.window.placements.items.length, 1);
    assert.equal(obs.window.placements.items[0].block, 'water');
    assert.deepEqual(obs.window.placements.items[0].position, { x: 7, y: -61, z: -2 });

    // The rest are environmental (obsidian, lava→water, flowing water)
    assert.equal(obs.window.nearbyChanges.items.length, 3);
    const kinds = obs.window.timeline.map(e => e.kind);
    assert.ok(kinds.includes('transformed'));
    assert.ok(kinds.includes('emerged'));
    assert.ok(kinds.includes('place'));
});

test('flint-and-steel: only one nether_portal attributed, rest are environmental', () => {
    const { agent, playerEntity } = createMockAgent({
        blockAtEntityCursor: () => ({
            position: { x: 7, y: -62, z: -2 },
            face: 1,  // top → adjacent = (7, -61, -2)
            name: 'obsidian',
        }),
    });
    playerEntity.heldItem = { name: 'flint_and_steel' };
    const obs = new PlayerActionObserver(agent);
    obs.started = true;
    obs.targetName = 'Piderise';

    obs.onEntitySwingArm(playerEntity);

    // Portal block at adjacent (actual action)
    obs.onBlockUpdate(
        createMockBlock('air', { x: 7, y: -61, z: -2 }),
        createMockBlock('nether_portal', { x: 7, y: -61, z: -2 }),
    );
    // More portal blocks (cascade — environmental)
    obs.onBlockUpdate(
        createMockBlock('air', { x: 7, y: -60, z: -2 }),
        createMockBlock('nether_portal', { x: 7, y: -60, z: -2 }),
    );
    obs.onBlockUpdate(
        createMockBlock('air', { x: 7, y: -59, z: -2 }),
        createMockBlock('nether_portal', { x: 7, y: -59, z: -2 }),
    );

    // Only one use event (the adjacent position)
    assert.equal(obs.window.placements.items.length, 0);
    assert.equal(obs.window.uses.items.length, 1);
    assert.equal(obs.window.uses.items[0].item, 'flint_and_steel');
    assert.deepEqual(obs.window.uses.items[0].position, { x: 7, y: -61, z: -2 });

    // The other two are "emerged"
    const emerged = obs.window.timeline.filter(e => e.kind === 'emerged');
    assert.equal(emerged.length, 2);
    assert.equal(obs.window.timeline[0].kind, 'use');
});

test('fallback: distance-based check when raycast unavailable', () => {
    const { agent, playerEntity } = createMockAgent({
        blockAtEntityCursor: () => null,  // no raycast data
    });
    const obs = new PlayerActionObserver(agent);
    obs.started = true;
    obs.targetName = 'Piderise';

    obs.onEntitySwingArm(playerEntity);

    // Should fall back to distance-based check
    assert.equal(obs.lastSwing.targetPosition, null);
    assert.equal(obs.lastSwing.adjacentPosition, null);

    // Block within range — should consume
    assert.equal(obs.consumeSwingForAction({ x: 7, y: -60, z: -3 }), true);
});

// ── Protocol-based attribution tests ───────────────────────────────────────

test('blockBreakProgressObserved → onBlockUpdate attributes break via protocol', () => {
    const { agent, playerEntity } = createMockAgent();
    const obs = new PlayerActionObserver(agent);
    obs.started = true;
    obs.targetName = 'Piderise';

    // Server tells us: Piderise is breaking stone at (5, 64, 5)
    const block = createMockBlock('stone', { x: 5, y: 64, z: 5 });
    obs.onBlockBreakProgress(block, 9, playerEntity);

    // Block update arrives: stone → air
    obs.onBlockUpdate(
        createMockBlock('stone', { x: 5, y: 64, z: 5 }),
        createMockBlock('air', { x: 5, y: 64, z: 5 }),
    );

    assert.equal(obs.window.breaks.items.length, 1);
    assert.equal(obs.window.breaks.items[0].block, 'stone');
    assert.equal(obs.window.breaks.items[0].tool, 'water_bucket');
    assert.equal(obs.window.timeline[0].kind, 'break');
});

test('blockBreakProgressEnd cancels pending break', () => {
    const { agent, playerEntity } = createMockAgent();
    const obs = new PlayerActionObserver(agent);
    obs.started = true;
    obs.targetName = 'Piderise';

    const block = createMockBlock('stone', { x: 5, y: 64, z: 5 });
    obs.onBlockBreakProgress(block, 5, playerEntity);
    assert.equal(obs.pendingBreaks.size, 1);

    // Player cancelled breaking
    obs.onBlockBreakEnd(block, playerEntity);
    assert.equal(obs.pendingBreaks.size, 0);
});

test('blockBreakProgressObserved ignores non-target players', () => {
    const { agent } = createMockAgent();
    const obs = new PlayerActionObserver(agent);
    obs.started = true;
    obs.targetName = 'Piderise';

    const otherEntity = { username: 'SomeoneElse', position: { x: 10, y: 64, z: 10 }, heldItem: { name: 'pickaxe' } };
    const block = createMockBlock('stone', { x: 5, y: 64, z: 5 });
    obs.onBlockBreakProgress(block, 9, otherEntity);

    assert.equal(obs.pendingBreaks.size, 0);
});

test('soundEffectHeard placement sound → onBlockUpdate attributes placement', () => {
    const { agent, playerEntity } = createMockAgent();
    const obs = new PlayerActionObserver(agent);
    obs.started = true;
    obs.targetName = 'Piderise';

    // Server sends placement sound near the player (player is at 7, -60, -3)
    obs.onSoundEffect('minecraft:block.stone.place', { x: 7.5, y: -60.5, z: -3.5 });

    // Block update: air → stone at that position
    obs.onBlockUpdate(
        createMockBlock('air', { x: 7, y: -61, z: -4 }),
        createMockBlock('stone', { x: 7, y: -61, z: -4 }),
    );

    assert.equal(obs.window.placements.items.length, 1);
    assert.equal(obs.window.placements.items[0].block, 'stone');
    assert.equal(obs.window.timeline[0].kind, 'place');
});

test('soundEffectHeard bucket_empty → water placement attributed correctly', () => {
    const { agent } = createMockAgent();
    const obs = new PlayerActionObserver(agent);
    obs.started = true;
    obs.targetName = 'Piderise';

    // Player empties water bucket — sound at (7.5, -60.5, -2.5) → block (7, -61, -3)
    obs.onSoundEffect('minecraft:item.bucket.empty', { x: 7.5, y: -60.5, z: -2.5 });

    // Water source appears at that position
    obs.onBlockUpdate(
        createMockBlock('air', { x: 7, y: -61, z: -3 }),
        createMockBlock('water', { x: 7, y: -61, z: -3 }),
    );

    assert.equal(obs.window.placements.items.length, 1);
    assert.equal(obs.window.placements.items[0].block, 'water');
});

test('soundEffectHeard bucket_fill → liquid collection attributed as break', () => {
    const { agent } = createMockAgent();
    const obs = new PlayerActionObserver(agent);
    obs.started = true;
    obs.targetName = 'Piderise';

    // Player collects water with bucket
    obs.onSoundEffect('minecraft:item.bucket.fill', { x: 7.5, y: -60.5, z: -2.5 });

    // Water removed at that position
    obs.onBlockUpdate(
        createMockBlock('water', { x: 7, y: -61, z: -3 }),
        createMockBlock('air', { x: 7, y: -61, z: -3 }),
    );

    assert.equal(obs.window.breaks.items.length, 1);
    assert.equal(obs.window.breaks.items[0].block, 'water');
    assert.equal(obs.window.breaks.items[0].tool, 'bucket');
});

test('soundEffectHeard flint_steel → fire/portal attributed, cascade is environmental', () => {
    const { agent } = createMockAgent();
    const obs = new PlayerActionObserver(agent);
    obs.started = true;
    obs.targetName = 'Piderise';

    // Only ONE sound for flint & steel at the ignition point
    obs.onSoundEffect('minecraft:item.flintandsteel.use', { x: 7.5, y: -60.5, z: -2.5 });

    // Portal block appears at ignition point
    obs.onBlockUpdate(
        createMockBlock('air', { x: 7, y: -61, z: -3 }),
        createMockBlock('nether_portal', { x: 7, y: -61, z: -3 }),
    );
    // Cascade portal blocks — no sounds for these
    obs.onBlockUpdate(
        createMockBlock('air', { x: 7, y: -60, z: -3 }),
        createMockBlock('nether_portal', { x: 7, y: -60, z: -3 }),
    );
    obs.onBlockUpdate(
        createMockBlock('air', { x: 7, y: -59, z: -3 }),
        createMockBlock('nether_portal', { x: 7, y: -59, z: -3 }),
    );

    assert.equal(obs.window.placements.items.length, 0);
    assert.equal(obs.window.uses.items.length, 1);
    assert.equal(obs.window.uses.items[0].item, 'flint_and_steel');
    assert.deepEqual(obs.window.uses.items[0].position, { x: 7, y: -61, z: -3 });

    const emerged = obs.window.timeline.filter(e => e.kind === 'emerged');
    assert.equal(emerged.length, 2);
    assert.equal(obs.window.timeline[0].kind, 'use');
});

test('water+lava: sound at water source, obsidian has no sound → correct attribution', () => {
    const { agent } = createMockAgent();
    const obs = new PlayerActionObserver(agent);
    obs.started = true;
    obs.targetName = 'Piderise';

    // Player empties bucket at (7, -61, -2) — server sends ONE sound here
    obs.onSoundEffect('minecraft:item.bucket.empty', { x: 7.5, y: -60.5, z: -1.5 });

    // Obsidian forms elsewhere (NO sound for this — it's environmental)
    obs.onBlockUpdate(
        createMockBlock('lava', { x: 7, y: -61, z: -4 }),
        createMockBlock('obsidian', { x: 7, y: -61, z: -4 }),
    );
    // Lava→water at another position (also no placement sound)
    obs.onBlockUpdate(
        createMockBlock('lava', { x: 7, y: -61, z: -3 }),
        createMockBlock('water', { x: 7, y: -61, z: -3 }),
    );
    // Water appears at the sound position (the actual action)
    obs.onBlockUpdate(
        createMockBlock('air', { x: 7, y: -61, z: -2 }),
        createMockBlock('water', { x: 7, y: -61, z: -2 }),
    );

    // Only the water at the sound position is a placement
    assert.equal(obs.window.placements.items.length, 1);
    assert.equal(obs.window.placements.items[0].block, 'water');
    assert.deepEqual(obs.window.placements.items[0].position, { x: 7, y: -61, z: -2 });

    // Obsidian and lava→water are environmental
    assert.equal(obs.window.nearbyChanges.items.length, 2);
});

test('sounds far from target player are ignored', () => {
    const { agent } = createMockAgent();
    const obs = new PlayerActionObserver(agent);
    obs.started = true;
    obs.targetName = 'Piderise';

    // Sound 50 blocks away from the target player
    obs.onSoundEffect('minecraft:block.stone.place', { x: 57, y: 64, z: 50 });
    assert.equal(obs.recentSounds.length, 0);
});

test('protocol break takes priority over swing+raycast fallback', () => {
    const { agent, playerEntity } = createMockAgent({
        blockAtEntityCursor: () => ({
            position: { x: 5, y: 64, z: 5 },
            face: 1,
            name: 'stone',
        }),
    });
    const obs = new PlayerActionObserver(agent);
    obs.started = true;
    obs.targetName = 'Piderise';

    // Both protocol signal AND swing registered
    const block = createMockBlock('stone', { x: 5, y: 64, z: 5 });
    obs.onBlockBreakProgress(block, 9, playerEntity);
    obs.onEntitySwingArm(playerEntity);

    // Block broken
    obs.onBlockUpdate(
        createMockBlock('stone', { x: 5, y: 64, z: 5 }),
        createMockBlock('air', { x: 5, y: 64, z: 5 }),
    );

    // Should be attributed as break (via protocol), swing also consumed
    // so priority 3 can't reuse it on environmental cascades.
    assert.equal(obs.window.breaks.items.length, 1);
    assert.equal(obs.lastSwing.consumed, true);
});

test('buildObservationMessages formats nearbyChanges bucket with emerged/vanished/became verbs', () => {
    const snapshot = {
        movement: { start: null, end: null, distance: 0 },
        placements: { items: [], overflow: 0 },
        breaks: { items: [], overflow: 0 },
        nearbyChanges: {
            items: [
                { from: 'air', to: 'water', position: { x: 1, y: 64, z: 1 } },
                { from: 'dirt', to: 'air', position: { x: 2, y: 64, z: 2 } },
                { from: 'lava', to: 'obsidian', position: { x: 3, y: 63, z: 3 } },
            ],
            overflow: 0,
        },
    };

    const messages = buildObservationMessages('Steve', snapshot, { max_chat_length: 500 });
    assert.equal(messages.length, 1);
    assert.match(messages[0], /water emerged @ \(1, 64, 1\)/);
    assert.match(messages[0], /dirt vanished @ \(2, 64, 2\)/);
    assert.match(messages[0], /lava became obsidian @ \(3, 63, 3\)/);
    assert.doesNotMatch(messages[0], /nearby changes/);
});
