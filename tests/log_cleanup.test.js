import test from 'node:test';
import assert from 'node:assert/strict';
import {
    existsSync,
    mkdirSync,
    mkdtempSync,
    readFileSync,
    rmSync,
    symlinkSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import {
    cleanupGeneratedLogs,
    formatLogCleanupSummary,
    generatedLogDay,
} from '../src/utils/log_cleanup.js';

function temporaryAgent(t) {
    const root = mkdtempSync(path.join(tmpdir(), 'andy-native-log-cleanup-'));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    return path.join(root, 'bots', 'andy');
}

function put(agentDir, folder, filename, contents = filename) {
    const directory = path.join(agentDir, folder);
    mkdirSync(directory, { recursive: true });
    const filePath = path.join(directory, filename);
    writeFileSync(filePath, contents, 'utf8');
    return filePath;
}

test('recognizes native cognition and BODY log naming conventions strictly', () => {
    assert.equal(generatedLogDay('instruction', 'chain_collectblocks_stone_2_2026-08-24T08-09-06-167Z.txt'), '2026-08-24');
    assert.equal(generatedLogDay('instruction', 'validation_controlled_stone_2026-08-24T08-09-06-167Z.txt'), '2026-08-24');
    assert.equal(generatedLogDay('debug', 'chain_state_2026-08-24T08-09-06-167Z.txt'), '2026-08-24');
    assert.equal(generatedLogDay('keystroke', 'keystrokes_2026-08-24T08-06-04.983925Z.txt'), '2026-08-24');
    assert.equal(generatedLogDay('ranking', 'rankings_2026-08-24T08-06-04.985689Z.txt'), '2026-08-24');
    assert.equal(generatedLogDay('pathPlan', 'path_plans_2026-08-24T08-06-04.985689Z.txt'), '2026-08-24');
    assert.equal(generatedLogDay('routeFunction', '2026-09-30T19-30-00.123456789Z_mining_approach.txt'), '2026-09-30');
    assert.equal(generatedLogDay('routeFunction', '2026-09-30T19-30-00Z_go_to.txt'), '2026-09-30');
    assert.equal(generatedLogDay('routeFunction', 'favorite-descent.txt'), null);
    assert.equal(generatedLogDay('routeFunction', '2026-02-30T19-30-00Z_go_to.txt'), null);
    assert.equal(
        generatedLogDay('trajectory', 'trajectory_collectblocks_stone_8_2026-08-24T08-10-30.876618Z_8102aafe_0a9.txt'),
        '2026-08-24',
    );

    assert.equal(generatedLogDay('ranking', 'favorite.txt'), null);
    assert.equal(generatedLogDay('ranking', 'rankings_2026-02-30T08-06-04.985689Z.txt'), null);
    assert.equal(generatedLogDay('keystroke', 'README.md'), null);
    assert.equal(generatedLogDay('trajectory', 'trajectory_collectblocks_stone.txt'), null);
    assert.equal(generatedLogDay('functional', 'portal_rot0.txt'), null);
});

test('keeps each native log directory newest represented day and removes only recognized older files', (t) => {
    const agentDir = temporaryAgent(t);
    const cases = [
        ['logs', 'chain_state_2026-08-23T01-02-03-004Z.txt', 'chain_state_2026-08-24T01-02-03-004Z.txt'],
        ['debug logs', 'chain_state_2026-08-23T01-02-03-004Z.txt', 'chain_state_2026-08-24T01-02-03-004Z.txt'],
        ['keystroke log', 'keystrokes_2026-08-23T01-02-03.004005Z.txt', 'keystrokes_2026-08-24T01-02-03.004005Z.txt'],
        ['ranking log', 'rankings_2026-08-23T01-02-03.004005Z.txt', 'rankings_2026-08-24T01-02-03.004005Z.txt'],
        ['path-plan log', 'path_plans_2026-08-23T01-02-03.004005Z.txt', 'path_plans_2026-08-24T01-02-03.004005Z.txt'],
        ['function log', '2026-08-23T01-02-03.004005Z_go_to.txt', '2026-08-24T01-02-03.004005Z_mining_approach.txt'],
        [
            'motion trajectory log',
            'trajectory_state_2026-08-23T01-02-03.004005Z_deadbeef_001.txt',
            'trajectory_state_2026-08-24T01-02-03.004005Z_deadbeef_002.txt',
        ],
    ];

    for (const [folder, oldName, newestName] of cases) {
        put(agentDir, folder, oldName);
        put(agentDir, folder, newestName);
        put(agentDir, folder, 'README.md');
    }
    const renamed = put(agentDir, 'ranking log', 'best-ranking.txt');
    const symlinkTarget = put(agentDir, 'keystroke log', 'manual-note.txt');
    const symlink = path.join(agentDir, 'keystroke log', 'keystrokes_2026-08-22T01-02-03.004005Z.txt');
    symlinkSync(symlinkTarget, symlink);

    const report = cleanupGeneratedLogs(agentDir);

    assert.equal(report.deleted, cases.length);
    assert.equal(report.kept, cases.length);
    for (const [folder, oldName, newestName] of cases) {
        assert.equal(existsSync(path.join(agentDir, folder, oldName)), false);
        assert.equal(existsSync(path.join(agentDir, folder, newestName)), true);
        assert.equal(existsSync(path.join(agentDir, folder, 'README.md')), true);
    }
    assert.equal(existsSync(renamed), true);
    assert.equal(existsSync(symlink), true);
    assert.match(formatLogCleanupSummary(report), new RegExp(`deleted=${cases.length}`));
});

test('nested directories retain their own latest day independently', (t) => {
    const agentDir = temporaryAgent(t);
    const oldPath = put(agentDir, path.join('Other Logs', 'sleep'), 'memory_sleep_2026-08-20T01-02-03-004Z.json');
    const latestPath = put(agentDir, path.join('Other Logs', 'sleep'), 'memory_sleep_2026-08-22T01-02-03-004Z.json');
    const rootLatest = put(agentDir, 'Other Logs', 'memory_sleep_2026-08-21T01-02-03-004Z.json');

    cleanupGeneratedLogs(agentDir);

    assert.equal(existsSync(oldPath), false);
    assert.equal(existsSync(latestPath), true);
    assert.equal(existsSync(rootLatest), true);
});

test('native cognition performs cleanup before constructing its BODY client', () => {
    const source = readFileSync(new URL('../native_main.js', import.meta.url), 'utf8');
    const cleanupIndex = source.indexOf('cleanupGeneratedLogs(');
    const bodyIndex = source.indexOf('new BodyClient(');

    assert.ok(cleanupIndex >= 0);
    assert.ok(bodyIndex > cleanupIndex);
});
