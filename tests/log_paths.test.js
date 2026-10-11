import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import {
    agentLogDirectory,
    botLogDirectory,
    resolveBotLogPath,
} from '../src/utils/log_paths.js';

test('agent log categories are sibling folders outside instruction logs', () => {
    const agentDir = path.join('/tmp', 'mindcraft', 'bots', 'andy');

    assert.equal(agentLogDirectory(agentDir, 'instruction'), path.join(agentDir, 'logs'));
    assert.equal(agentLogDirectory(agentDir, 'other'), path.join(agentDir, 'Other Logs'));
    assert.equal(agentLogDirectory(agentDir, 'functional'), path.join(agentDir, 'functional logs'));
    assert.equal(agentLogDirectory(agentDir, 'spatial'), path.join(agentDir, 'spatial logs'));
    assert.equal(agentLogDirectory(agentDir, 'keystroke'), path.join(agentDir, 'keystroke log'));
    assert.equal(agentLogDirectory(agentDir, 'trajectory'), path.join(agentDir, 'motion trajectory log'));
    assert.equal(agentLogDirectory(agentDir, 'ranking'), path.join(agentDir, 'ranking log'));
    assert.equal(agentLogDirectory(agentDir, 'pathPlan'), path.join(agentDir, 'path-plan log'));
    assert.equal(agentLogDirectory(agentDir, 'routeFunction'), path.join(agentDir, 'function log'));
});

test('new replay outputs resolve to functional logs', (t) => {
    const rootDir = mkdtempSync(path.join(tmpdir(), 'mindcraft-log-paths-'));
    t.after(() => rmSync(rootDir, { recursive: true, force: true }));

    assert.equal(
        resolveBotLogPath('andy', 'tempreplay.txt', { rootDir, forWrite: true }),
        path.join(botLogDirectory('andy', 'functional', rootDir), 'tempreplay.txt'),
    );
});

test('replay readers prefer functional logs and fall back to legacy instruction logs', (t) => {
    const rootDir = mkdtempSync(path.join(tmpdir(), 'mindcraft-log-fallback-'));
    t.after(() => rmSync(rootDir, { recursive: true, force: true }));
    const legacyDir = botLogDirectory('andy', 'instruction', rootDir);
    mkdirSync(legacyDir, { recursive: true });
    const legacyPath = path.join(legacyDir, 'old-replay.txt');
    writeFileSync(legacyPath, 'ACTION old', 'utf8');

    assert.equal(resolveBotLogPath('andy', 'old-replay.txt', { rootDir }), legacyPath);

    const functionalDir = botLogDirectory('andy', 'functional', rootDir);
    mkdirSync(functionalDir, { recursive: true });
    const functionalPath = path.join(functionalDir, 'old-replay.txt');
    writeFileSync(functionalPath, 'ACTION current', 'utf8');
    assert.equal(resolveBotLogPath('andy', 'old-replay.txt', { rootDir }), functionalPath);
});
