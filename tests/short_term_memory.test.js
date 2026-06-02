import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'fs';
import path from 'path';
import { tmpdir } from 'os';
import Vec3 from 'vec3';

import {
    appendReplayActionLog,
    breakBlockAt,
    placeBlock,
} from '../src/agent/library/skills.js';

function makeTempDir(t) {
    const dir = mkdtempSync(path.join(tmpdir(), 'mindcraft-stm-'));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    return dir;
}

function makeCheatBot(actionLines, overrides = {}) {
    const chats = [];
    const bot = {
        username: 'andy',
        output: '',
        short_term_memory_fp: null,
        agent: {
            history: {
                appendShortTermMemoryLine(line) {
                    actionLines.push(line);
                },
            },
        },
        modes: {
            isOn(name) {
                return name === 'cheat';
            },
        },
        restrict_to_inventory: false,
        entity: {
            position: new Vec3(1.49, -60, -13.34),
            yaw: Math.PI / 4,
            pitch: Math.PI / 6,
        },
        controlState: { sneak: false },
        time: { age: 12345 },
        inventory: {
            findInventoryItem(name) {
                return { name };
            },
        },
        heldItem: { name: 'dirt' },
        chat(message) {
            chats.push(message);
        },
        blockAt(pos) {
            const key = `${Math.floor(pos.x)},${Math.floor(pos.y)},${Math.floor(pos.z)}`;
            if (overrides.blocks?.[key]) {
                return {
                    name: overrides.blocks[key],
                    position: new Vec3(Math.floor(pos.x), Math.floor(pos.y), Math.floor(pos.z)),
                    boundingBox: overrides.blocks[key] === 'air' ? 'empty' : 'block',
                };
            }
            const blockName = Math.floor(pos.y) === -61 ? 'stone' : 'air';
            return {
                name: blockName,
                position: new Vec3(Math.floor(pos.x), Math.floor(pos.y), Math.floor(pos.z)),
                boundingBox: blockName === 'air' ? 'empty' : 'block',
            };
        },
    };
    return { bot, chats };
}

test('appendReplayActionLog mirrors ACTION lines into short-term memory', (t) => {
    const tempDir = makeTempDir(t);
    const logPath = path.join(tempDir, 'replay.txt');
    const actionLines = [];
    const bot = {
        username: 'andy',
        agent: {
            history: {
                appendShortTermMemoryLine(line) {
                    actionLines.push(line);
                },
            },
        },
    };
    const line = 'ACTION place_block item=dirt previous_block=air result_block=dirt result_coord=[1,2,3] clicked_block=[1,1,3] clicked_face=up player_pos=[1,2,4] yaw=0 pitch=0 sneaking=false standing_on=[1,1,4] standing_on_block=stone hand=main_hand tick=1 timestamp=unknown';

    assert.equal(appendReplayActionLog(bot, logPath, line), true);
    assert.equal(readFileSync(logPath, 'utf8'), `${line}\n`);
    assert.deepEqual(actionLines, [line]);
});

test('placeBlock records Andy-side placements into short-term memory', async () => {
    const actionLines = [];
    const { bot, chats } = makeCheatBot(actionLines);

    const placed = await placeBlock(bot, 'dirt', 0, -60, -13);

    assert.equal(placed, true);
    assert.deepEqual(chats, ['/setblock 0 -60 -13 dirt']);
    assert.equal(actionLines.length, 1);
    assert.match(actionLines[0], /^ACTION place_block /);
    assert.match(actionLines[0], /item=dirt/);
    assert.match(actionLines[0], /previous_block=air/);
    assert.match(actionLines[0], /result_block=dirt/);
    assert.match(actionLines[0], /result_coord=\[0,-60,-13\]/);
});

test('breakBlockAt records Andy-side block removals into short-term memory', async () => {
    const actionLines = [];
    const { bot, chats } = makeCheatBot(actionLines, {
        blocks: {
            '0,-60,-13': 'crafting_table',
        },
    });

    const broken = await breakBlockAt(bot, 0, -60, -13);

    assert.equal(broken, true);
    assert.deepEqual(chats, ['/setblock 0 -60 -13 air']);
    assert.equal(actionLines.length, 1);
    assert.match(actionLines[0], /^ACTION break_block /);
    assert.match(actionLines[0], /previous_block=crafting_table/);
    assert.match(actionLines[0], /result_block=air/);
    assert.match(actionLines[0], /result_coord=\[0,-60,-13\]/);
});
