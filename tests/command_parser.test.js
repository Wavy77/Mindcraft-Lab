import test from 'node:test';
import assert from 'node:assert/strict';

import { parseCommandMessage } from '../src/agent/commands/index.js';

test('replayRelativeLog accepts optional rotation argument', () => {
    const replayLogWithOptions = parseCommandMessage('!replayLog("portal_rot90.txt","failStop=true")');
    assert.equal(typeof replayLogWithOptions, 'object');
    assert.equal(replayLogWithOptions.commandName, '!replayLog');
    assert.deepEqual(replayLogWithOptions.args, ['portal_rot90.txt', 'failStop=true']);

    const replayLogWithLineRange = parseCommandMessage('!replayLog("tempreplay.txt","failStop=true,startLine=4,endLine=12")');
    assert.equal(typeof replayLogWithLineRange, 'object');
    assert.equal(replayLogWithLineRange.commandName, '!replayLog');
    assert.deepEqual(replayLogWithLineRange.args, ['tempreplay.txt', 'failStop=true,startLine=4,endLine=12']);

    const withoutRotation = parseCommandMessage('!replayRelativeLog("portal_template.txt","[12,-61,1]")');
    assert.equal(typeof withoutRotation, 'object');
    assert.equal(withoutRotation.commandName, '!replayRelativeLog');
    assert.deepEqual(withoutRotation.args, ['portal_template.txt', '[12,-61,1]']);

    const withRotation = parseCommandMessage('!replayRelativeLog("portal_template.txt","[12,-61,1]","--rot=90")');
    assert.equal(typeof withRotation, 'object');
    assert.equal(withRotation.commandName, '!replayRelativeLog');
    assert.deepEqual(withRotation.args, ['portal_template.txt', '[12,-61,1]', '--rot=90']);

    const withRotationAndDebug = parseCommandMessage('!replayRelativeLog("portal_template.txt","[12,-61,1]","rot=90","debugIndex=11")');
    assert.equal(typeof withRotationAndDebug, 'object');
    assert.equal(withRotationAndDebug.commandName, '!replayRelativeLog');
    assert.deepEqual(withRotationAndDebug.args, ['portal_template.txt', '[12,-61,1]', 'rot=90', 'debugIndex=11']);

    const withReplayOptions = parseCommandMessage('!replayRelativeLog("portal_template.txt","[12,-61,1]","rot=90","debugIndex=11","activeDebug=true")');
    assert.equal(typeof withReplayOptions, 'object');
    assert.equal(withReplayOptions.commandName, '!replayRelativeLog');
    assert.deepEqual(withReplayOptions.args, ['portal_template.txt', '[12,-61,1]', 'rot=90', 'debugIndex=11', 'activeDebug=true']);
});

test('rotatifyLog and previewRotatifyLog parse expected arguments', () => {
    const rotatify = parseCommandMessage('!rotatifyLog("portal_template.txt","[-1,-61,-16]","rot=90","portal_rot90.txt")');
    assert.equal(typeof rotatify, 'object');
    assert.equal(rotatify.commandName, '!rotatifyLog');
    assert.deepEqual(rotatify.args, ['portal_template.txt', '[-1,-61,-16]', 'rot=90', 'portal_rot90.txt']);

    const preview = parseCommandMessage('!previewRotatifyLog("portal_template.txt","[-1,-61,-16]","rot=90")');
    assert.equal(typeof preview, 'object');
    assert.equal(preview.commandName, '!previewRotatifyLog');
    assert.deepEqual(preview.args, ['portal_template.txt', '[-1,-61,-16]', 'rot=90']);
});

test('portal lava pool commands parse expected arguments', () => {
    const findAnchorChain = parseCommandMessage('!runChain("find portal lava anchor")');
    assert.equal(typeof findAnchorChain, 'object');
    assert.equal(findAnchorChain.commandName, '!runChain');
    assert.deepEqual(findAnchorChain.args, ['find portal lava anchor']);

    const rotatifyFromAnchor = parseCommandMessage('!rotatifyPortalLogFromAnchor("portal_template.txt","tempreplay.txt")');
    assert.equal(typeof rotatifyFromAnchor, 'object');
    assert.equal(rotatifyFromAnchor.commandName, '!rotatifyPortalLogFromAnchor');
    assert.deepEqual(rotatifyFromAnchor.args, ['portal_template.txt', 'tempreplay.txt']);

    const build = parseCommandMessage('!buildNetherPortalFromLavaPool()');
    assert.equal(typeof build, 'object');
    assert.equal(build.commandName, '!buildNetherPortalFromLavaPool');
    assert.deepEqual(build.args, []);
});
