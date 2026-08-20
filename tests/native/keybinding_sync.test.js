import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import test from 'node:test';

const script = path.resolve('scripts', 'sync-andy-keybindings.mjs');

function runSync(operator, body) {
    return new Promise((resolve, reject) => {
        const child = spawn(process.execPath, [script, operator, body], {
            cwd: process.cwd(),
            stdio: ['ignore', 'pipe', 'pipe'],
        });
        let stdout = '';
        let stderr = '';
        child.stdout.on('data', (chunk) => { stdout += chunk; });
        child.stderr.on('data', (chunk) => { stderr += chunk; });
        child.once('error', reject);
        child.once('exit', (code) => {
            if (code === 0) resolve(stdout);
            else reject(new Error(`sync exited ${code}: ${stderr}`));
        });
    });
}

test('synchronizes shared bindings, preserves target-only bindings, and backs up both files', async () => {
    const directory = await mkdtemp(path.join(tmpdir(), 'andy-keybind-sync-'));
    const operator = path.join(directory, 'operator-options.txt');
    const body = path.join(directory, 'body-options.txt');
    const operatorText = [
        'version:500',
        'key_key.forward:key.keyboard.up',
        'key_key.sprint:key.keyboard.r',
        'key_operator.only:key.keyboard.o',
        '',
    ].join('\n');
    const bodyText = [
        'version:500',
        'key_key.forward:key.keyboard.w',
        'key_key.sprint:key.keyboard.left.control',
        'key_body.only:key.keyboard.b',
        '',
    ].join('\n');
    await Promise.all([
        writeFile(operator, operatorText),
        writeFile(body, bodyText),
    ]);

    try {
        const output = await runSync(operator, body);
        assert.match(output, /changed key_key\.sprint/);
        assert.equal(await readFile(operator, 'utf8'), operatorText);
        assert.equal(await readFile(body, 'utf8'), [
            'version:500',
            'key_key.forward:key.keyboard.up',
            'key_key.sprint:key.keyboard.r',
            'key_body.only:key.keyboard.b',
            '',
        ].join('\n'));

        const backupRoot = path.join(directory, 'andy-native', 'backups');
        const backups = await readdir(backupRoot);
        assert.equal(backups.length, 1);
        const backup = path.join(backupRoot, backups[0]);
        assert.equal(await readFile(path.join(backup, 'operator-options.txt'), 'utf8'), operatorText);
        assert.equal(await readFile(path.join(backup, 'body-options.txt'), 'utf8'), bodyText);
    } finally {
        await rm(directory, { recursive: true, force: true });
    }
});
