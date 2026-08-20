import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';

import {
    getFastMiningOptions,
    installFastMiningDigDiagnostics,
    installFastMiningDigTimeCap,
} from '../src/utils/mcdata.js';

function makeBot(vanillaDigTime = 1150, options = {}) {
    return {
        heldItem: options.heldItem ?? { type: 270 },
        game: { gameMode: options.gameMode || 'survival' },
        digTime() {
            return vanillaDigTime;
        },
    };
}

function makeBlock(canHarvest = true) {
    return {
        canHarvest() {
            return canHarvest;
        },
    };
}

test('fast mining options default to a 500ms cap when enabled', () => {
    const options = getFastMiningOptions({
        fast_mining: {
            enabled: true,
        },
    });

    assert.deepEqual(options, {
        mode: 'custom',
        enabled: true,
        maxDigTimeMs: 500,
        requireHarvest: true,
        debug: false,
    });
});

test('fast mining mode 300ms caps dig time at 300ms', () => {
    const settings = {
        fast_mining: {
            mode: '300ms',
            require_harvest: true,
        },
    };
    const bot = makeBot(1150);

    installFastMiningDigTimeCap(bot, settings);

    assert.equal(getFastMiningOptions(settings).maxDigTimeMs, 300);
    assert.equal(bot.digTime(makeBlock(true)), 300);
});

test('fast mining mode 500ms caps dig time at 500ms', () => {
    const settings = {
        fast_mining: {
            mode: '500ms',
            require_harvest: true,
        },
    };
    const bot = makeBot(1150);

    installFastMiningDigTimeCap(bot, settings);

    assert.equal(getFastMiningOptions(settings).maxDigTimeMs, 500);
    assert.equal(bot.digTime(makeBlock(true)), 500);
});

test('fast mining default mode preserves Mineflayer dig time', () => {
    const settings = {
        fast_mining: {
            mode: 'default',
            enabled: true,
            max_dig_time_ms: 300,
            require_harvest: true,
        },
    };
    const bot = makeBot(1150);

    installFastMiningDigTimeCap(bot, settings);

    assert.equal(getFastMiningOptions(settings).enabled, false);
    assert.equal(bot.digTime(makeBlock(true)), 1150);
});

test('fast mining wrapper caps harvestable survival dig time', () => {
    const settings = {
        fast_mining: {
            enabled: true,
            max_dig_time_ms: 500,
            require_harvest: true,
        },
    };
    const bot = makeBot(1150);

    assert.equal(installFastMiningDigTimeCap(bot, settings), true);
    assert.equal(bot.digTime(makeBlock(true)), 500);
    assert.equal(bot._mindcraftOriginalDigTime(makeBlock(true)), 1150);
});

test('fast mining wrapper can be toggled off through settings', () => {
    const settings = {
        fast_mining: {
            enabled: true,
            max_dig_time_ms: 500,
            require_harvest: true,
        },
    };
    const bot = makeBot(1150);
    installFastMiningDigTimeCap(bot, settings);

    settings.fast_mining.enabled = false;

    assert.equal(bot.digTime(makeBlock(true)), 1150);
});

test('fast mining wrapper preserves vanilla timing when the tool cannot harvest', () => {
    const settings = {
        fast_mining: {
            enabled: true,
            max_dig_time_ms: 500,
            require_harvest: true,
        },
    };
    const bot = makeBot(1150);
    installFastMiningDigTimeCap(bot, settings);

    assert.equal(bot.digTime(makeBlock(false)), 1150);
});

test('fast mining wrapper leaves already-fast digs unchanged', () => {
    const settings = {
        fast_mining: {
            enabled: true,
            max_dig_time_ms: 500,
            require_harvest: true,
        },
    };
    const bot = makeBot(400);
    installFastMiningDigTimeCap(bot, settings);

    assert.equal(bot.digTime(makeBlock(true)), 400);
});

test('fast mining diagnostics logs block_dig packets and matching block updates', () => {
    const settings = {
        fast_mining: {
            enabled: true,
            max_dig_time_ms: 500,
            require_harvest: true,
            debug: true,
        },
    };
    const writes = [];
    const bot = new EventEmitter();
    bot.output = '';
    bot.heldItem = { type: 271, name: 'wooden_axe' };
    bot.game = { gameMode: 'survival' };
    bot._client = {
        write(name, data) {
            writes.push({ name, data });
        },
    };
    bot.digTime = () => 1150;
    bot.blockAt = (position) => ({
        name: 'oak_log',
        position,
        canHarvest() {
            return true;
        },
    });

    installFastMiningDigTimeCap(bot, settings);
    assert.equal(installFastMiningDigDiagnostics(bot, settings), true);
    bot._client.write('block_dig', { status: 0, location: { x: 1, y: 2, z: 3 } });
    bot._client.write('block_dig', { status: 2, location: { x: 1, y: 2, z: 3 } });
    bot.emit(
        'blockUpdate',
        { name: 'oak_log', position: { x: 1, y: 2, z: 3 } },
        { name: 'air', type: 0, position: { x: 1, y: 2, z: 3 } },
    );

    assert.deepEqual(writes.map(write => write.data.status), [0, 2]);
    assert.match(bot.output, /\[DIG_TIMING\] packet=start coord=\[1,2,3\]/);
    assert.match(bot.output, /vanilla_ms=1150/);
    assert.match(bot.output, /capped_ms=500/);
    assert.match(bot.output, /cap_installed=true/);
    assert.match(bot.output, /\[DIG_TIMING\] packet=finish coord=\[1,2,3\]/);
    assert.match(bot.output, /\[DIG_TIMING\] block_update coord=\[1,2,3\].*old=oak_log.*new=air/);
});

test('fast mining diagnostics reads the original packet position when looking up blocks', () => {
    const settings = {
        fast_mining: {
            enabled: true,
            max_dig_time_ms: 500,
            require_harvest: true,
            debug: true,
        },
    };
    const originalPacketPosition = { x: 7, y: 8, z: 9, packetVec: true };
    const bot = new EventEmitter();
    bot.output = '';
    bot.heldItem = { type: 271, name: 'wooden_axe' };
    bot.game = { gameMode: 'survival' };
    bot._client = {
        write() {},
    };
    bot.digTime = () => 1150;
    bot.blockAt = (position) => {
        if (!position?.packetVec) {
            return null;
        }
        return {
            name: 'oak_log',
            position,
            canHarvest() {
                return true;
            },
        };
    };

    installFastMiningDigTimeCap(bot, settings);
    installFastMiningDigDiagnostics(bot, settings);
    bot._client.write('block_dig', { status: 0, location: originalPacketPosition });

    assert.match(bot.output, /packet=start coord=\[7,8,9\] block=oak_log/);
    assert.match(bot.output, /vanilla_ms=1150/);
    assert.match(bot.output, /capped_ms=500/);
});

test('fast mining diagnostics stays quiet when debug is disabled', () => {
    const settings = {
        fast_mining: {
            enabled: true,
            max_dig_time_ms: 500,
            require_harvest: true,
            debug: false,
        },
    };
    const bot = new EventEmitter();
    bot.output = '';
    bot._client = {
        write() {},
    };
    bot.digTime = () => 1150;
    bot.blockAt = () => makeBlock(true);

    assert.equal(installFastMiningDigDiagnostics(bot, settings), true);
    bot._client.write('block_dig', { status: 0, location: { x: 1, y: 2, z: 3 } });
    assert.equal(bot.output, '');
});

test('fast mining diagnostics does not crash when packet block lookup is null', () => {
    const settings = {
        fast_mining: {
            enabled: true,
            max_dig_time_ms: 500,
            require_harvest: true,
            debug: true,
        },
    };
    const writes = [];
    const bot = new EventEmitter();
    bot.output = '';
    bot.heldItem = { type: 271, name: 'wooden_axe' };
    bot._client = {
        write(name, data) {
            writes.push({ name, data });
        },
    };
    bot.digTime = () => {
        throw new Error('digTime should not be called with a null diagnostic block');
    };
    bot._mindcraftOriginalDigTime = bot.digTime;
    bot.blockAt = () => null;

    assert.equal(installFastMiningDigDiagnostics(bot, settings), true);
    assert.doesNotThrow(() => {
        bot._client.write('block_dig', { status: 0, location: { x: 4, y: 5, z: 6 } });
    });

    assert.deepEqual(writes.map(write => write.data.status), [0]);
    assert.match(bot.output, /\[DIG_TIMING\] packet=start coord=\[4,5,6\]/);
    assert.match(bot.output, /block=unknown/);
    assert.match(bot.output, /vanilla_ms=unknown/);
    assert.match(bot.output, /capped_ms=unknown/);
});
