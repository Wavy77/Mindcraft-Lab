import test from 'node:test';
import assert from 'node:assert/strict';

import {
    getDefaultMinecraftLatestLogPath,
    MinecraftClientLogBridge,
} from '../src/agent/minecraft_client_log_bridge.js';
import {
    extractMinecraftSystemChatMessage,
    extractMinecraftClientStructuredActionLine,
} from '../src/agent/player_action_log_format.js';

test('getDefaultMinecraftLatestLogPath points at the minecraft1211 client log', () => {
    assert.match(
        getDefaultMinecraftLatestLogPath(),
        /Library\/Application Support\/minecraft1211\/logs\/latest\.log$/,
    );
});

test('extractMinecraftSystemChatMessage returns the mod chat payload from latest.log lines', () => {
    const line = '[19:32:17] [Render thread/INFO]: [System] [CHAT] you placed Lava at [-664,63,9]!';
    assert.equal(
        extractMinecraftSystemChatMessage(line),
        'you placed Lava at [-664,63,9]!',
    );

    assert.equal(
        extractMinecraftSystemChatMessage('[19:32:17] [Render thread/INFO]: [CHAT] ACTION place_block item=dirt result_coord=[1,2,3]'),
        'ACTION place_block item=dirt result_coord=[1,2,3]',
    );
});

test('extractMinecraftClientStructuredActionLine returns only the structured ACTION payload', () => {
    const line = '[19:32:18] [Render thread/INFO]: [System] [CHAT] ACTION place_fluid item=water_bucket previous_block=air result_block=water result_coord=[4,-61,2] clicked_block=[4,-61,1] clicked_face=south player_pos=[3.659153,-60.000000,2.562021] yaw=303.750 pitch=-61.875 sneaking=false standing_on=[3,-61,2] standing_on_block=dirt hand=main_hand tick=788021 timestamp=2026-04-29T21:02:56.779Z';
    const bareLine = '[15:11:04] [Render thread/INFO]: ACTION break_block item=unknown previous_block=oak_log result_block=air result_coord=[108,69,287] clicked_block=[108,69,287] clicked_face=west player_pos=[107.22,68.00,287.15] yaw=-73.074 pitch=17.195 sneaking=false standing_on=[107,67,287] standing_on_block=grass_block hand=main_hand tick=28491 timestamp=2026-06-02T22:11:04.096419Z';

    assert.equal(
        extractMinecraftClientStructuredActionLine(line),
        'ACTION place_fluid item=water_bucket previous_block=air result_block=water result_coord=[4,-61,2] clicked_block=[4,-61,1] clicked_face=south player_pos=[3.659153,-60.000000,2.562021] yaw=303.750 pitch=-61.875 sneaking=false standing_on=[3,-61,2] standing_on_block=dirt hand=main_hand tick=788021 timestamp=2026-04-29T21:02:56.779Z',
    );
    assert.equal(
        extractMinecraftClientStructuredActionLine(bareLine),
        'ACTION break_block item=unknown previous_block=oak_log result_block=air result_coord=[108,69,287] clicked_block=[108,69,287] clicked_face=west player_pos=[107.22,68.00,287.15] yaw=-73.074 pitch=17.195 sneaking=false standing_on=[107,67,287] standing_on_block=grass_block hand=main_hand tick=28491 timestamp=2026-06-02T22:11:04.096419Z',
    );
});

test('MinecraftClientLogBridge routes structured ACTION messages to active learning only', () => {
    const learned = [];
    const historyWrites = [];
    const bridge = new MinecraftClientLogBridge({
        name: 'andy',
        learning_mode: {
            observePlayerActionLine(line, meta) {
                learned.push({ line, meta });
                return true;
            },
        },
        history: {
            appendRawChatLogLine(line) {
                historyWrites.push(line);
            },
        },
    });

    const actionLine = 'ACTION place_block item=dirt previous_block=air result_block=dirt result_coord=[6,-60,7] clicked_block=[6,-61,7] clicked_face=up player_pos=[8.648410,-60.000000,5.902487] yaw=133.594 pitch=-30.937 sneaking=false standing_on=[8,-61,5] standing_on_block=grass_block hand=main_hand tick=826371 timestamp=2026-04-30T03:26:24.841Z';
    bridge._consumeChunk([
        '[19:32:17] [Render thread/INFO]: [System] [CHAT] you placed Lava at [-664,63,9]!',
        `[19:32:18] [Render thread/INFO]: [CHAT] ${actionLine}`,
        `[19:32:18] [Render thread/INFO]: [CHAT] ${actionLine}`,
        '[19:32:19] [Render thread/INFO]: [CHAT] hello from a player',
        '[19:32:18] [Render thread/INFO]: [System] [CHAT] you used Flint and Steel at [7,-61,-3]!',
        '[19:32:21] [Render thread/INFO]: [System] [CHAT] you broke Water at [-662,62,12]!',
        '',
    ].join('\n'));

    assert.deepEqual(learned.map(entry => entry.line), [actionLine]);
    assert.equal(learned[0].meta.source, 'minecraft_latest_log');
    assert.deepEqual(historyWrites, []);
});
