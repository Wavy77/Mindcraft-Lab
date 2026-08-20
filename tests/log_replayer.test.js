import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { EventEmitter } from 'node:events';
import os from 'node:os';
import path from 'node:path';

import {
    absolutizeRelativeActionLog,
    buildReplayFromLog,
    buildReplayFromRelativeLog,
    buildRotatifiedLogFromRelativeTemplate,
    classifyBlockPlacementTrace,
    parseStructuredActionLine,
    parseLogLine,
    parseObservationLog,
    generateReplayCode,
    getReplayVerificationMode,
    relatifyActionLog,
    rotatifyRelativeActionLog,
    verifyReplayPostcondition,
} from '../src/agent/log_replayer.js';

const BREAK_LINE = 'ACTION break_block item=dirt previous_block=grass_block result_block=air result_coord=[2,-61,8] clicked_block=[2,-61,8] clicked_face=up player_pos=[0.757658,-60.000000,6.363541] yaw=223.594 pitch=-30.937 sneaking=false standing_on=[0,-61,6] standing_on_block=grass_block hand=main_hand tick=589594 timestamp=2026-04-29T03:30:15.629Z';
const PLACE_LINE = 'ACTION place_block item=dirt previous_block=air result_block=dirt result_coord=[8,-58,2] clicked_block=[8,-59,2] clicked_face=up player_pos=[7.420000,-60.000000,1.730000] yaw=123.500 pitch=41.200 sneaking=false standing_on=[7,-61,1] standing_on_block=stone hand=main_hand tick=123457 timestamp=2026-04-29T03:31:15.629Z';
const FLUID_LINE = 'ACTION place_fluid item=water_bucket previous_block=air result_block=water result_coord=[8,-58,2] clicked_block=[8,-59,2] clicked_face=up player_pos=[7.420000,-60.000000,1.730000] yaw=123.500 pitch=41.200 sneaking=true standing_on=[7,-61,1] standing_on_block=stone hand=main_hand tick=123458 timestamp=2026-04-29T03:32:15.629Z';
const BUCKET_LINE = 'ACTION use_bucket item=bucket previous_block=water result_block=air result_coord=[17,-61,-10] clicked_block=[17,-61,-10] clicked_face=up player_pos=[17.420000,-60.000000,-9.730000] yaw=123.500 pitch=41.200 sneaking=false standing_on=[17,-61,-9] standing_on_block=stone hand=main_hand tick=123459 timestamp=2026-04-29T03:33:15.629Z';
const LAVA_BUCKET_LINE = 'ACTION use_bucket target_fluid=lava item=bucket previous_block=unknown result_block=air result_coord=[17,-61,-10] clicked_block=[17,-61,-10] clicked_face=up player_pos=[17.420000,-60.000000,-9.730000] yaw=123.500 pitch=41.200 sneaking=false standing_on=[17,-61,-9] standing_on_block=stone hand=main_hand tick=123459 timestamp=2026-04-29T03:33:15.629Z';
const CONDITIONAL_BREAK_LINE = 'CONDITIONAL ACTION break_block condition=if_not_air item=unknown previous_block=unknown result_block=air result_coord=[2,-61,8] clicked_block=[2,-61,8] clicked_face=up player_pos=[0.757658,-60.000000,6.363541] yaw=223.594 pitch=-30.937 sneaking=false standing_on=[0,-61,6] standing_on_block=grass_block hand=main_hand tick=589594 timestamp=2026-04-29T03:30:15.629Z';
const PIN_SOURCE_LINE = 'ACTION place_block item=dirt previous_block=lava result_block=dirt result_coord=[4,-61,1] clicked_block=[4,-62,1] clicked_face=up player_pos=[3.472681,-60.000000,2.516543] yaw=-493.917 pitch=58.176 sneaking=false standing_on=[3,-61,2] standing_on_block=grass_block hand=main_hand tick=1011330 timestamp=2026-05-02T16:56:42.367925Z';
const SECOND_SOURCE_LINE = 'ACTION place_fluid item=water_bucket previous_block=air result_block=water result_coord=[4,-61,2] clicked_block=[4,-61,1] clicked_face=south player_pos=[3.472681,-60.000000,2.516543] yaw=-500.000 pitch=60.000 sneaking=false standing_on=[3,-61,2] standing_on_block=dirt hand=main_hand tick=1011331 timestamp=2026-05-02T16:56:43.367925Z';
const ROTATION_TEMPLATE = [
    'ACTION PIN place_block item=dirt result_coord=[4,-61,1] clicked_block=[5,-61,1] clicked_face=east player_pos=[5.000000,-60.000000,3.000000] yaw=10 pitch=20 sneaking=false standing_on=[5,-61,3] hand=main_hand',
    'ACTION place_block item=dirt result_coord=[+2,+0,+1] clicked_block=[+1,+0,+1] clicked_face=north player_pos=[+2.000000,+0.000000,+1.000000] yaw=10 pitch=20 sneaking=false standing_on=[+2,+0,+1] hand=main_hand',
].join('\n');

test('parseStructuredActionLine parses break_block fields', () => {
    const action = parseStructuredActionLine(BREAK_LINE);

    assert.equal(action.type, 'break_block');
    assert.equal(action.item, 'dirt');
    assert.equal(action.previousBlock, 'grass_block');
    assert.equal(action.resultBlock, 'air');
    assert.deepEqual(action.resultCoord, { x: 2, y: -61, z: 8 });
    assert.deepEqual(action.clickedBlock, { x: 2, y: -61, z: 8 });
    assert.equal(action.clickedFace, 'up');
    assert.deepEqual(action.playerPos, { x: 0.757658, y: -60, z: 6.363541 });
    assert.equal(action.yaw, 223.594);
    assert.equal(action.pitch, -30.937);
    assert.equal(action.sneaking, false);
    assert.deepEqual(action.standingOn, { x: 0, y: -61, z: 6 });
    assert.equal(action.standingOnBlock, 'grass_block');
    assert.equal(action.hand, 'main_hand');
    assert.equal(action.tick, 589594);
    assert.equal(action.timestamp, '2026-04-29T03:30:15.629Z');
});

test('legacy result_block remains parseable as an observed historical result', () => {
    const action = parseStructuredActionLine('ACTION break_block item=shovel previous_block=dirt result_block=air result_coord=[1,2,3] clicked_block=[1,2,3] clicked_face=up');

    assert.equal(action.resultBlock, 'air');
    assert.equal(action.verificationMode, null);
    assert.equal(getReplayVerificationMode(action, 'dirt'), 'block_removed');
});

test('break_block semantic verification accepts dirt changing to air', () => {
    const action = parseStructuredActionLine('ACTION break_block item=shovel previous_block=dirt result_block=air result_coord=[1,2,3] clicked_block=[1,2,3] clicked_face=up');
    const result = verifyReplayPostcondition({ action, preActionBlock: 'dirt', observedBlock: 'air' });

    assert.equal(result.mode, 'block_removed');
    assert.equal(result.success, true);
    assert.equal(result.reason, 'target_block_removed');
});

test('break_block semantic verification accepts dirt changing to flowing water', () => {
    const action = parseStructuredActionLine('ACTION break_block item=bucket previous_block=dirt result_block=air result_coord=[1,2,3] clicked_block=[1,2,3] clicked_face=up');
    const result = verifyReplayPostcondition({ action, preActionBlock: 'dirt', observedBlock: 'water' });

    assert.equal(result.mode, 'block_removed');
    assert.equal(result.success, true);
    assert.equal(result.observed, 'water');
});

test('break_block semantic verification rejects a target block that remains', () => {
    const action = parseStructuredActionLine('ACTION break_block item=shovel previous_block=dirt result_block=air result_coord=[1,2,3] clicked_block=[1,2,3] clicked_face=up');
    const result = verifyReplayPostcondition({ action, preActionBlock: 'dirt', observedBlock: 'dirt' });

    assert.equal(result.success, false);
    assert.equal(result.reason, 'target_block_not_removed');
});

test('explicit exact_block verifier accepts an exact match and rejects a mismatch', () => {
    const action = parseStructuredActionLine('ACTION place_block verification_mode=exact_block item=dirt previous_block=air result_block=dirt result_coord=[1,2,3] clicked_block=[1,1,3] clicked_face=up player_pos=[1.5,2,4.5] yaw=0 pitch=0');

    assert.equal(action.verificationMode, 'exact_block');
    assert.equal(verifyReplayPostcondition({ action, preActionBlock: 'air', observedBlock: 'dirt' }).success, true);
    const mismatch = verifyReplayPostcondition({ action, preActionBlock: 'air', observedBlock: 'stone' });
    assert.equal(mismatch.success, false);
    assert.equal(mismatch.reason, 'exact_block_mismatch');
});

test('block placement trace distinguishes rollback, misplacement, and stable success', () => {
    const alreadySatisfied = classifyBlockPlacementTrace({
        expectedBlock: 'dirt',
        initialTarget: 'dirt',
        finalTarget: 'dirt',
    });
    assert.equal(alreadySatisfied.outcome, 'precondition_already_satisfied');

    const rollback = classifyBlockPlacementTrace({
        expectedBlock: 'dirt',
        initialTarget: 'lava',
        targetTransitions: ['dirt', 'lava'],
        finalTarget: 'lava',
    });
    assert.equal(rollback.outcome, 'server_rollback_or_overwrite');
    assert.equal(rollback.expectedWasObserved, true);

    const misplaced = classifyBlockPlacementTrace({
        expectedBlock: 'dirt',
        initialTarget: 'lava',
        finalTarget: 'lava',
        initialNearby: { '[1,2,3]': 'air' },
        finalNearby: { '[1,2,3]': 'dirt' },
    });
    assert.equal(misplaced.outcome, 'placed_at_different_coordinate');
    assert.deepEqual(misplaced.newlyExpectedNearby, ['[1,2,3]']);

    const stable = classifyBlockPlacementTrace({
        expectedBlock: 'dirt',
        initialTarget: 'lava',
        targetTransitions: ['dirt'],
        finalTarget: 'dirt',
    });
    assert.equal(stable.outcome, 'stable_success');
});

test('portal Action 3 does not abort when removed dirt is replaced by water', () => {
    const action = parseStructuredActionLine('ACTION break_block item=bucket previous_block=unknown result_block=air result_coord=[-413,63,223] clicked_block=[-413,63,223] clicked_face=up');
    const result = verifyReplayPostcondition({ action, preActionBlock: 'dirt', observedBlock: 'water' });

    assert.equal(result.success, true);
    assert.equal(result.reason, 'target_block_removed');
});

test('parseStructuredActionLine parses place_fluid fields', () => {
    const action = parseStructuredActionLine(FLUID_LINE);

    assert.equal(action.type, 'place_fluid');
    assert.equal(action.item, 'water_bucket');
    assert.equal(action.resultBlock, 'water');
    assert.deepEqual(action.resultCoord, { x: 8, y: -58, z: 2 });
    assert.deepEqual(action.clickedBlock, { x: 8, y: -59, z: 2 });
    assert.equal(action.clickedFace, 'up');
    assert.equal(action.sneaking, true);
});

test('parseStructuredActionLine parses conditional clearance and target fluid fields', () => {
    const conditional = parseStructuredActionLine(CONDITIONAL_BREAK_LINE);
    assert.equal(conditional.conditional, true);
    assert.equal(conditional.condition, 'if_not_air');
    assert.equal(conditional.type, 'break_block');
    assert.equal(conditional.item, 'unknown');

    const lava = parseStructuredActionLine(LAVA_BUCKET_LINE);
    assert.equal(lava.type, 'use_bucket');
    assert.equal(lava.targetFluid, 'lava');
});

test('parseLogLine ignores legacy and normal chat formats', () => {
    assert.equal(parseLogLine('you placed Dirt at [8,-58,2]!'), null);
    assert.equal(parseLogLine('you broke Dirt at [8,-58,2]!'), null);
    assert.equal(parseLogLine('[IN] [player-chat] Piderise -> andy: hello'), null);
    assert.equal(parseLogLine('[OUT] [chat] andy -> public: hello'), null);
    assert.equal(parseLogLine('Placed dirt @ (8,-58,2)'), null);
    assert.equal(parseLogLine('Moved from (1, 2, 3) to (4, 5, 6)'), null);
});

test('parseStructuredActionLine fails gracefully when essential fields are missing', () => {
    assert.equal(parseStructuredActionLine('ACTION place_block item=dirt result_coord=[1,2,3]'), null);
    assert.equal(parseStructuredActionLine('ACTION unknown item=dirt result_coord=[1,2,3] clicked_block=[1,2,2] clicked_face=up player_pos=[0,0,0] yaw=0 pitch=0'), null);
});

test('parseObservationLog returns only structured ACTION lines', () => {
    const actions = parseObservationLog([
        '[IN] [player-chat] Piderise -> andy: hello',
        BREAK_LINE,
        'you placed Dirt at [8,-58,2]!',
        PLACE_LINE,
        FLUID_LINE,
        '',
    ].join('\n'));

    assert.deepEqual(actions.map((action) => action.type), [
        'break_block',
        'place_block',
        'place_fluid',
    ]);
});

test('relatifyActionLog turns first ACTION into PIN and offsets later coordinates field-to-field', () => {
    const template = relatifyActionLog([PIN_SOURCE_LINE, SECOND_SOURCE_LINE].join('\n'));
    const lines = template.split('\n');

    assert.equal(lines[0], 'ACTION PIN place_block item=dirt result_coord=[4,-61,1] clicked_block=[4,-62,1] clicked_face=up player_pos=[3.472681,-60.000000,2.516543] yaw=-493.917 pitch=58.176 sneaking=false standing_on=[3,-61,2] hand=main_hand');
    assert.equal(lines[1], 'ACTION place_fluid item=water_bucket result_coord=[+0,+0,+1] clicked_block=[+0,+1,+0] clicked_face=south player_pos=[+0.000000,+0.000000,+0.000000] yaw=-500.000 pitch=60.000 sneaking=false standing_on=[+0,+0,+0] hand=main_hand');
    assert.doesNotMatch(template, /previous_block|result_block|standing_on_block|tick=|timestamp=/);
});

test('absolutizeRelativeActionLog reconstructs template at a new pin result coordinate', () => {
    const template = relatifyActionLog([PIN_SOURCE_LINE, SECOND_SOURCE_LINE].join('\n'));
    const actions = absolutizeRelativeActionLog(template, { pinResult: '[20,-61,-8]' });

    assert.equal(actions.length, 2);
    assert.deepEqual(actions[0].resultCoord, { x: 20, y: -61, z: -8 });
    assert.deepEqual(actions[0].clickedBlock, { x: 20, y: -62, z: -8 });
    assert.deepEqual(actions[0].playerPos, { x: 19.472681, y: -60, z: -6.483457 });
    assert.deepEqual(actions[0].standingOn, { x: 19, y: -61, z: -7 });
    assert.equal(actions[0].resultBlock, 'dirt');

    assert.deepEqual(actions[1].resultCoord, { x: 20, y: -61, z: -7 });
    assert.deepEqual(actions[1].clickedBlock, { x: 20, y: -61, z: -8 });
    assert.deepEqual(actions[1].playerPos, { x: 19.472681, y: -60, z: -6.483457 });
    assert.deepEqual(actions[1].standingOn, { x: 19, y: -61, z: -7 });
    assert.equal(actions[1].resultBlock, 'water');
});

test('absolutizeRelativeActionLog rotates relative coordinates, faces, and yaw', () => {
    const actions90 = absolutizeRelativeActionLog(ROTATION_TEMPLATE, { pinResult: '[20,-61,-8]', rot: 'rot=90' });
    assert.deepEqual(actions90[0].clickedBlock, { x: 20, y: -61, z: -7 });
    assert.deepEqual(actions90[0].playerPos, { x: 19, y: -60, z: -7 });
    assert.equal(actions90[0].clickedFace, 'south');
    assert.equal(actions90[0].yaw, -80);
    assert.deepEqual(actions90[1].resultCoord, { x: 19, y: -61, z: -6 });
    assert.deepEqual(actions90[1].clickedBlock, { x: 19, y: -61, z: -6 });
    assert.deepEqual(actions90[1].playerPos, { x: 18, y: -60, z: -5 });
    assert.equal(actions90[1].clickedFace, 'east');
    assert.equal(actions90[1].yaw, -80);

    const actions180 = absolutizeRelativeActionLog(ROTATION_TEMPLATE, { pinResult: '[20,-61,-8]', rot: '--rot=180' });
    assert.deepEqual(actions180[1].resultCoord, { x: 18, y: -61, z: -9 });
    assert.deepEqual(actions180[1].playerPos, { x: 18, y: -60, z: -10 });
    assert.equal(actions180[1].clickedFace, 'south');
    assert.equal(actions180[1].yaw, -170);

    const actions270 = absolutizeRelativeActionLog(ROTATION_TEMPLATE, { pinResult: '[20,-61,-8]', rot: 270 });
    assert.deepEqual(actions270[1].resultCoord, { x: 21, y: -61, z: -10 });
    assert.deepEqual(actions270[1].playerPos, { x: 23, y: -60, z: -10 });
    assert.equal(actions270[1].clickedFace, 'west');
    assert.equal(actions270[1].yaw, 100);
});

test('rotatifyRelativeActionLog writes a normal absolute ACTION log with rotation applied', () => {
    const template = relatifyActionLog([PIN_SOURCE_LINE, SECOND_SOURCE_LINE].join('\n'));
    const result = rotatifyRelativeActionLog(template, {
        pinResult: '[-1,-61,-16]',
        rot: 'rot=90',
    });
    const lines = result.log.split('\n');

    assert.equal(result.actionCount, 2);
    assert.equal(lines[0], 'ACTION place_block item=dirt previous_block=unknown result_block=dirt result_coord=[-1,-61,-16] clicked_block=[-1,-62,-16] clicked_face=up player_pos=[-1.516543,-60.000000,-16.527319] yaw=136.083 pitch=58.176 sneaking=false standing_on=[-2,-61,-17]');
    assert.equal(lines[1], 'ACTION place_fluid item=water_bucket previous_block=unknown result_block=water result_coord=[-2,-61,-16] clicked_block=[-1,-61,-16] clicked_face=west player_pos=[-1.516543,-60.000000,-16.527319] yaw=130.000 pitch=60.000 sneaking=false standing_on=[-2,-61,-17]');
    assert.doesNotMatch(result.log, /standing_on_block=|hand=|tick=|timestamp=/);
    assert.match(result.rotationDebugLines.join('\n'), /old corner-based rotated player_pos=\[-2\.516543,-60\.000000,-16\.527319\]/);
    assert.match(result.rotationDebugLines.join('\n'), /new center-based rotated player_pos=\[-1\.516543,-60\.000000,-16\.527319\]/);
    assert.match(result.rotationDebugLines.join('\n'), /player_pos center delta=\[1\.000000,0\.000000,0\.000000\]/);
    assert.equal(parseStructuredActionLine(lines[0]).type, 'place_block');
    assert.equal(parseStructuredActionLine(lines[1]).clickedFace, 'west');
    assert.doesNotMatch(result.log, /ACTION PIN/);
});

test('rotatifyRelativeActionLog preserves conditional actions and lava target hints', () => {
    const template = [
        'ACTION PIN place_block item=dirt result_coord=[4,-61,1] clicked_block=[4,-62,1] clicked_face=up player_pos=[3.472681,-60.000000,2.516543] yaw=-493.917 pitch=58.176 sneaking=false standing_on=[3,-61,2] hand=main_hand',
        'CONDITIONAL ACTION break_block condition=if_not_air item=unknown result_coord=[+1,+2,+0] clicked_block=[+1,+2,+0] clicked_face=up player_pos=[+0.000000,+0.000000,+0.000000] yaw=0 pitch=20 sneaking=false standing_on=[+0,+0,+0] hand=main_hand',
        'ACTION use_bucket target_fluid=lava item=bucket result_coord=[+2,+0,+0] clicked_block=[+2,+1,+0] clicked_face=up player_pos=[+0.000000,+0.000000,+0.000000] yaw=0 pitch=60 sneaking=false standing_on=[+0,+0,+0] hand=main_hand',
    ].join('\n');
    const result = rotatifyRelativeActionLog(template, {
        pinResult: '[20,-61,-8]',
        rot: 'rot=90',
    });
    const lines = result.log.split('\n');

    assert.equal(result.actionCount, 3);
    assert.match(lines[1], /^CONDITIONAL ACTION break_block condition=if_not_air item=unknown/);
    assert.match(lines[2], /^ACTION use_bucket target_fluid=lava item=bucket/);
    assert.equal(parseStructuredActionLine(lines[1]).conditional, true);
    assert.equal(parseStructuredActionLine(lines[2]).targetFluid, 'lava');
});

test('conditional portal template parses IF actions and new replay action types', () => {
    const blockCondition = parseStructuredActionLine(
        "IF coord=[1,2,3] isn't block=air ACTION break_block with_tool=pickaxe item=pickaxe result_coord=[1,2,3] clicked_block=[1,2,3] clicked_face=up",
    );
    const itemCondition = parseStructuredActionLine(
        "IF player doesn't have item=lava_bucket ACTION run_command command=!collectLava1()",
    );
    const move = parseStructuredActionLine('ACTION move from_coord=[1,2,3] to_coord=[4,5,6]');
    const jump = parseStructuredActionLine('ACTION jump_to line=12');

    assert.equal(blockCondition.conditionType, 'block');
    assert.equal(blockCondition.conditionNegated, true);
    assert.deepEqual(blockCondition.conditionCoord, { x: 1, y: 2, z: 3 });
    assert.equal(blockCondition.withTool, 'pickaxe');
    assert.equal(itemCondition.conditionType, 'item');
    assert.equal(itemCondition.conditionValue, 'lava_bucket');
    assert.equal(itemCondition.command, '!collectLava1()');
    assert.deepEqual(move.toCoord, { x: 4, y: 5, z: 6 });
    assert.equal(jump.jumpLine, 12);
});

test('conditional portal template rotates to one 53-action replay log', () => {
    const template = readFileSync(path.resolve('bots/andy/functional logs/portal_template_conditional.txt'), 'utf8');
    const result = rotatifyRelativeActionLog(template, {
        pinResult: '[100,64,200]',
        rot: 90,
    });

    assert.equal(result.actionCount, 53);
    assert.equal(parseObservationLog(result.log).length, 53);
    assert.equal(result.previewLines.filter(line => line.startsWith('IF ')).length, 20);
    assert.equal(result.previewLines.filter(line => /command=!collectLava1\(\)/.test(line)).length, 8);
    assert.match(result.previewLines[0], /^IF coord=\[100,65,199\] isn't block=air ACTION break_block/);
    assert.doesNotMatch(result.log, /standing_on_block=|hand=|tick=|timestamp=/);
});

test('buildRotatifiedLogFromRelativeTemplate writes an executable absolute log file', () => {
    const tempDir = mkdtempSync(path.join(os.tmpdir(), 'mindcraft-rotatify-'));
    try {
        const templatePath = path.join(tempDir, 'portal_template.txt');
        const outputPath = path.join(tempDir, 'portal_rot90.txt');
        const template = relatifyActionLog([PIN_SOURCE_LINE, SECOND_SOURCE_LINE].join('\n'));
        writeFileSync(templatePath, template, 'utf8');

        const result = buildRotatifiedLogFromRelativeTemplate(templatePath, outputPath, {
            pinResult: '[-1,-61,-16]',
            rot: 'rot=90',
        });
        const written = readFileSync(outputPath, 'utf8').trim();

        assert.equal(result.outputPath, outputPath);
        assert.equal(result.actionCount, 2);
        assert.deepEqual(parseObservationLog(written).map((action) => action.type), ['place_block', 'place_fluid']);
    } finally {
        rmSync(tempDir, { recursive: true, force: true });
    }
});

test('buildReplayFromRelativeLog emits rotation debug logs into generated replay code', () => {
    const tempDir = mkdtempSync(path.join(os.tmpdir(), 'mindcraft-rot-'));
    try {
        const templatePath = path.join(tempDir, 'portal_template.txt');
        const outputDir = path.join(tempDir, 'action-code');
        writeFileSync(templatePath, ROTATION_TEMPLATE, 'utf8');

        const result = buildReplayFromRelativeLog(templatePath, outputDir, {
            pinResult: '[20,-61,-8]',
            rot: 'rot=90',
            debugIndex: 'debugIndex=1',
        });
        const generated = readFileSync(result.outputPath, 'utf8');

        assert.match(generated, /"relativeReplay": true/);
        assert.match(generated, /"strictUtilityMovement": false/);
        assert.match(generated, /"utilityMovementAbortThreshold": 0.45/);
        assert.match(generated, /"utilityMovementWarningThreshold": 0.45/);
        assert.match(generated, /"debugIndex": 1/);
        assert.match(generated, /"activeDebug": false/);
        assert.match(generated, /"failStop": false/);
        assert.match(generated, /\[ROT\] index=1 type=place_block/);
        assert.match(generated, /\[ROT\] rot=90/);
        assert.match(generated, /\[ROT\] original result_coord=\[\+2,\+0,\+1\] transformed result_coord=\[19,-61,-6\]/);
        assert.match(generated, /\[ROT\] original clicked_block=\[\+1,\+0,\+1\] transformed clicked_block=\[19,-61,-6\]/);
        assert.match(generated, /\[ROT\] original clicked_face=north transformed clicked_face=east/);
        assert.match(generated, /\[ROT\] original yaw=10 transformed yaw normalized=-80/);
        assert.match(generated, /\[ROT\] pitch unchanged=20/);
        assert.match(generated, /debugReplayIndex\(ACTIONS\[index\], index\)/);
        assert.match(generated, /createReplayActionLog\(bot, "replay_block_trace"\)/);
        assert.match(generated, /server_rollback_or_overwrite/);
        assert.match(generated, /for \(let sample = 1; sample <= 40; sample\+\+\)/);
    } finally {
        rmSync(tempDir, { recursive: true, force: true });
    }
});

test('buildReplayFromRelativeLog can opt into strict utility abort and active debug', () => {
    const tempDir = mkdtempSync(path.join(os.tmpdir(), 'mindcraft-strict-'));
    try {
        const templatePath = path.join(tempDir, 'portal_template.txt');
        const outputDir = path.join(tempDir, 'action-code');
        writeFileSync(templatePath, ROTATION_TEMPLATE, 'utf8');

        const result = buildReplayFromRelativeLog(templatePath, outputDir, {
            pinResult: '[20,-61,-8]',
            strictUtilityMovement: 'true',
            maxUtilityPosError: '0.6',
            utilityWarningThreshold: '0.4',
            activeDebug: 'true',
        });
        const generated = readFileSync(result.outputPath, 'utf8');

        assert.match(generated, /"strictUtilityMovement": true/);
        assert.match(generated, /"utilityMovementAbortThreshold": 0.6/);
        assert.match(generated, /"utilityMovementWarningThreshold": 0.4/);
        assert.match(generated, /"activeDebug": true/);
    } finally {
        rmSync(tempDir, { recursive: true, force: true });
    }
});

test('buildReplayFromLog carries fail-stop and active single-index debug options', () => {
    const tempDir = mkdtempSync(path.join(os.tmpdir(), 'mindcraft-failstop-'));
    try {
        const logPath = path.join(tempDir, 'actions.txt');
        const outputDir = path.join(tempDir, 'action-code');
        writeFileSync(logPath, `${PLACE_LINE}\n${BREAK_LINE}\n`, 'utf8');

        const result = buildReplayFromLog(logPath, outputDir, {
            failStop: 'true',
            debugIndex: 'debugIndex=1',
            activeDebug: 'true',
            startLine: '2',
            endLine: '2',
        });
        const generated = readFileSync(result.outputPath, 'utf8');

        assert.equal(result.actionCount, 1);
        assert.match(generated, /"failStop": true/);
        assert.match(generated, /"debugIndex": 1/);
        assert.match(generated, /"activeDebug": true/);
        assert.match(generated, /"startIndex": 1/);
        assert.match(generated, /"endIndex": 1/);
        assert.match(generated, /const replayStartIndex = Math\.min/);
        assert.match(generated, /for \(let index = replayStartIndex; index < replayEndExclusive; index\+\+\)/);
        assert.match(generated, /\[REPLAY_ABORT\] index=\$\{index\} line=\$\{index \+ 1\}/);
        assert.match(generated, /throw new ReplayAbortError\(replayAbortReason/);
    } finally {
        rmSync(tempDir, { recursive: true, force: true });
    }
});

test('generateReplayCode moves to player_pos and sets look/sneak/item', () => {
    const actions = parseObservationLog([BREAK_LINE].join('\n'));
    const code = generateReplayCode(actions, 'structured-log');

    assert.match(code, /Parsed ACTION line/);
    assert.match(code, /Moving to recorded player_pos/);
    assert.match(code, /Setting yaw\/pitch/);
    assert.match(code, /Sneaking:/);
    assert.match(code, /Equipping item:/);
    assert.match(code, /await skills\.goToPosition\(bot, pos\.x, pos\.y, pos\.z, tolerance\)/);
    assert.match(code, /\[REPLAY\] position error distance/);
    assert.match(code, /await bot\.look\(degToRad\(action\.yaw\), degToRad\(action\.pitch\), true\)/);
    assert.match(code, /bot\.setControlState\("sneak", action\.sneaking\)/);
});

test('generateReplayCode uses clicked_block and clicked_face for placement interactions', () => {
    const actions = parseObservationLog([PLACE_LINE, FLUID_LINE].join('\n'));
    const code = generateReplayCode(actions);

    assert.match(code, /Clicked block:/);
    assert.match(code, /Clicked face:/);
    assert.match(code, /FACE_VECTORS\[action\.clickedFace\]/);
    assert.match(code, /bot\._genericPlace\(block, faceVector/);
    assert.doesNotMatch(code, /placeBlockAt/);
});

test('generateReplayCode uses a dedicated utility item right-click path', () => {
    const actions = parseObservationLog([FLUID_LINE].join('\n'));
    const code = generateReplayCode(actions);

    assert.match(code, /async function useUtilityItemRecorded\(action, index\)/);
    assert.match(code, /await useUtilityItemRecorded\(action, index\)/);
    assert.match(code, /\[UTILITY\] action type/);
    assert.match(code, /action\.type === "place_fluid" \|\| action\.type === "use_item_on_block"/);
    assert.match(code, /\[UTILITY\] playerPos target/);
    assert.match(code, /\[UTILITY\] actual bot position after movement/);
    assert.match(code, /\[UTILITY\] recorded yaw\/pitch/);
    assert.match(code, /\[UTILITY\] actual yaw\/pitch after look/);
    assert.match(code, /\[UTILITY\] held item before equip/);
    assert.match(code, /\[UTILITY\] held item after equip/);
    assert.match(code, /\[UTILITY\] blockAtCursor before activateItem/);
    assert.match(code, /utilityMovementOptions\(\)/);
    assert.match(code, /handleUtilityMovementDivergence\(action, index, movement, "UTILITY"\)/);
    assert.match(code, /movement divergence warning/);
    assert.match(code, /throw new ReplayAbortError\(reason\)/);
    assert.match(code, /pos_error/);
    assert.match(code, /standing_on matches expected/);
    assert.match(code, /alignCursorToClickedBlock\(action, clickPoint\)/);
    assert.match(code, /\[REPLAY\] nudge attempt/);
    assert.match(code, /log\(bot, `\[UTILITY\] index=\$\{index\} trying \$\{method\.name\}`\)/);
    assert.match(code, /\[UTILITY\] \$\{method\.name\} result failure reason/);
    assert.match(code, /\[UTILITY\] final action result success reason/);
    assert.match(code, /\[UTILITY\] final action result failure reason/);
    assert.match(code, /all options failed/);
    assert.match(code, /mode === 'fluid_effect'/);
    assert.match(code, /intended_fluid_effect_observed/);
    assert.match(code, /name: "Option A activateItem"/);
    assert.match(code, /await bot\.activateItem\(action\.hand === "off_hand"\)/);
    assert.match(code, /name: "Option B activateBlock"/);
    assert.match(code, /await bot\.activateBlock\(refBlock\)/);
    assert.match(code, /name: "Option C _genericPlace fallback"/);
    assert.match(code, /await bot\._genericPlace\(refBlock, faceVector, \{ \.\.\.handOptions, forceLook: true \}\)/);
    assert.match(code, /bot\.blockAtCursor\(5\)/);
    assert.doesNotMatch(code, /placeFluidRecorded/);
});

test('generateReplayCode uses a dedicated bucket pickup path', () => {
    const actions = parseObservationLog([BUCKET_LINE].join('\n'));
    const code = generateReplayCode(actions);

    assert.match(code, /async function useBucketRecorded\(action, index\)/);
    assert.match(code, /action\.type === "use_bucket"/);
    assert.match(code, /await useBucketRecorded\(action, index\)/);
    assert.match(code, /\[BUCKET\] result_coord/);
    assert.match(code, /\[BUCKET\] previous block at result_coord/);
    assert.match(code, /const fluidCenter = new Vec3/);
    assert.match(code, /await bot\.lookAt\(fluidCenter, true\)/);
    assert.match(code, /\[BUCKET\] blockAtCursor before activateItem, diagnostic only/);
    assert.match(code, /handleUtilityMovementDivergence\(action, index, movement, "BUCKET"\)/);
    assert.match(code, /\[BUCKET\] index=\$\{index\} trying Option A activateItem/);
    assert.match(code, /\[BUCKET\] Option A result/);
    assert.match(code, /\[BUCKET\] final action result/);
    assert.match(code, /await bot\.activateItem\(action\.hand === "off_hand"\)/);
    assert.match(code, /mode === 'bucket_pickup'/);
    assert.match(code, /filled_bucket_observed/);
    assert.match(code, /waitForReplayVerification/);
});

test('generateReplayCode skips satisfied conditional clearance and includes Lava 1 fallback', () => {
    const actions = parseObservationLog([CONDITIONAL_BREAK_LINE, LAVA_BUCKET_LINE].join('\n'));
    const code = generateReplayCode(actions);

    assert.match(code, /function evaluateConditionalAction\(action, index\)/);
    assert.match(code, /conditional skip/);
    assert.match(code, /bot\.tool\.equipForBlock\(block\)/);
    assert.match(code, /function useLavaOneBucketFallback\(action, index, observedBlockName\)/);
    assert.match(code, /\[BUCKET\]\[Lava 1\]/);
    assert.match(code, /requestedFluid === "lava"/);
    assert.match(code, /skills\.useToolOnBlock\(bot, "bucket", fallbackBlock, \{ recordAction: false \}\)/);
    assert.match(code, /immediateLavaFallback/);
    assert.match(code, /continuing to conditional collectLava1 fallback/);
});

test('generateReplayCode compiles IF, move, jump, and run_command actions', () => {
    const actions = [
        parseStructuredActionLine("IF player doesn't have item=lava_bucket ACTION run_command command=!collectLava1()"),
        parseStructuredActionLine('ACTION move from_coord=[1,2,3] to_coord=[4,5,6]'),
        parseStructuredActionLine('ACTION jump_to line=2'),
    ];
    const code = generateReplayCode(actions, 'new-actions', { failStop: true });

    assert.doesNotThrow(() => new Function(`return async function replay(bot, skills, world, Vec3, log) {\n${code}\n}`));
    assert.match(code, /skills\.collectLava1\(bot\)/);
    assert.match(code, /consumedJumpLines/);
    assert.match(code, /executeMoveAction/);
});

test('generateReplayCode creates Andy action and compare logs', () => {
    const actions = parseObservationLog([PLACE_LINE].join('\n'));
    const code = generateReplayCode(actions);

    assert.match(code, /skills\.createReplayActionLog\(bot, "andy_log"\)/);
    assert.match(code, /skills\.createReplayActionLog\(bot, "andy_replay_compare"\)/);
    assert.match(code, /function replayResult\(action, index, success, reason\)/);
    assert.match(code, /\[REPLAY_ABORT\] index=/);
    assert.match(code, /\[REPLAY_ABORT\] line=/);
    assert.match(code, /REPLAY_ABORT index=.*line=/);
    assert.match(code, /final action failed after all attempts; stopping before next action/);
    assert.match(code, /let replayAborted = false/);
    assert.match(code, /if \(REPLAY_OPTIONS\.failStop\)/);
    assert.match(code, /continuing because failStop=false/);
    assert.match(code, /function circularDegreesError/);
    assert.match(code, /const yawError = circularDegreesError\(action\.yaw, record\.yaw\)/);
    assert.match(code, /function formatAndyActionLine/);
    assert.match(code, /function appendPlayerIntentLine/);
    assert.match(code, /appendAndyActionRecord\(record\)/);
    assert.match(code, /appendCompareLine\(action, record, index/);
    assert.match(code, /appendPlayerIntentLine\(action, index\)/);
});

test('generateReplayCode verifies expected result block at result_coord', () => {
    const actions = parseObservationLog([FLUID_LINE].join('\n'));
    const code = generateReplayCode(actions);

    assert.match(code, /Expected result:/);
    assert.match(code, /blockAtCoord\(action\.resultCoord\)/);
    assert.match(code, /Replay success\/failure:/);
    assert.match(code, /Promise\.race/);
    assert.match(code, /skills\.wait\(bot, timeoutMs\)/);
    assert.match(code, /timeoutMs = 2000/);
    assert.match(code, /const inventoryEvent = "heldItemChanged"/);
    assert.match(code, /skills\.wait\(bot, 100\)\.then\(\(\) => resolved\(snapshot\(\), "deadline_final"\)\)/);
    assert.match(code, /deadline reached; yielding 100ms for queued network events/);
    assert.match(code, /resolveIfVerified\("blockUpdate"\)/);
    assert.match(code, /resolveIfVerified\("heldItemChanged"\)/);
    assert.match(code, /resolution_source=/);
    assert.match(code, /latency_ms=/);
    assert.doesNotMatch(code, /\bsetTimeout\s*\(/);
    assert.doesNotMatch(code, /\bclearTimeout\s*\(/);
});

test('generated verifier completes from blockUpdate without waiting for its failure deadline', { timeout: 1000 }, async () => {
    class TestVec3 {
        constructor(x, y, z) {
            this.x = x;
            this.y = y;
            this.z = z;
        }

        offset(x, y, z) {
            return new TestVec3(this.x + x, this.y + y, this.z + z);
        }
    }

    const resultCoord = new TestVec3(8, -58, 2);
    const clickedCoord = new TestVec3(8, -59, 2);
    let targetName = 'air';
    const bot = new EventEmitter();
    bot.entity = { position: new TestVec3(7.42, -60, 1.73), yaw: 0, pitch: 0, height: 1.62 };
    bot.inventory = { id: 0, items: () => [{ name: 'dirt', count: 64 }] };
    bot.heldItem = { name: 'dirt', count: 64 };
    bot.time = { age: 1 };
    bot.pathfinder = { goal: null };
    bot.blockAt = (coord) => {
        if (coord.x === resultCoord.x && coord.y === resultCoord.y && coord.z === resultCoord.z) {
            return { name: targetName, boundingBox: targetName === 'air' ? 'empty' : 'block', position: resultCoord };
        }
        if (coord.x === clickedCoord.x && coord.y === clickedCoord.y && coord.z === clickedCoord.z) {
            return { name: 'stone', boundingBox: 'block', position: clickedCoord };
        }
        return { name: 'stone', boundingBox: 'block', position: new TestVec3(coord.x, coord.y, coord.z) };
    };
    bot.blockAtCursor = () => bot.blockAt(clickedCoord);
    bot.look = async () => {};
    bot.setControlState = () => {};
    bot.getControlState = () => false;
    bot._genericPlace = async () => {};

    const logLines = [];
    const waitCalls = [];
    const skills = {
        createReplayActionLog: (_bot, name) => name,
        appendReplayActionLog: () => {},
        goToPosition: async () => true,
        equip: async () => true,
        wait: (_bot, milliseconds) => {
            waitCalls.push(milliseconds);
            if (milliseconds === 2000) {
                queueMicrotask(() => {
                    const oldBlock = { name: 'air', position: resultCoord };
                    targetName = 'dirt';
                    bot.emit('blockUpdate', oldBlock, { name: 'dirt', position: resultCoord });
                });
                return new Promise(() => {});
            }
            return Promise.resolve();
        },
    };
    const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
    const replay = new AsyncFunction('bot', 'skills', 'world', 'Vec3', 'log', generateReplayCode([parseStructuredActionLine(PLACE_LINE)]));

    await replay(bot, skills, {}, TestVec3, (_bot, line) => logLines.push(line));

    assert.deepEqual(waitCalls, [2000]);
    assert.match(logLines.join('\n'), /resolution_source=blockUpdate/);
    assert.match(logLines.join('\n'), /result=success/);
    assert.equal(bot.listenerCount('blockUpdate'), 0);
    assert.equal(bot.listenerCount('heldItemChanged'), 0);
});
