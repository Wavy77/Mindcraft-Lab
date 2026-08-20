import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { importEpisode, verifyEpisode } from '../../src/native/episode_importer.js';

test('episode import verifies Java-compatible checksum and refuses overwrite', async (t) => {
    const root = await mkdtemp(path.join(tmpdir(), 'andy-episode-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    const source = path.join(root, 'episode.jsonl');
    const header = `${JSON.stringify({ type: 'episode.header', schema: 'raw_motor_episode_v1' })}\n`;
    const event = `${JSON.stringify({ type: 'motor.applied', client_tick: 2 })}\n`;
    const checksum = createHash('sha256').update(header + event).digest('hex');
    const footer = `${JSON.stringify({ type: 'episode.footer', content_sha256: checksum })}\n`;
    await writeFile(source, header + event + footer);

    assert.equal((await verifyEpisode(source)).sha256, checksum);
    const imported = await importEpisode(source, path.join(root, 'imported'));
    assert.equal(await readFile(imported.destination, 'utf8'), header + event + footer);
    await assert.rejects(importEpisode(source, path.join(root, 'imported')), /EEXIST/);

    await writeFile(source, header + `${JSON.stringify({ type: 'tampered' })}\n` + footer);
    await assert.rejects(verifyEpisode(source), /checksum mismatch/);
});
