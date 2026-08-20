import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { proposeProcedure } from '../../src/native/procedural_consolidator.js';

async function episode(root, name, duration, mouseDx) {
    const records = [
        { type: 'episode.header', schema: 'raw_motor_episode_v1', monotonic_nanos: 100 },
        { type: 'motor.applied', monotonic_nanos: 110, motor: { forward: true, mouse_dx: mouseDx, mouse_dy: 0 } },
        { type: 'motor.applied', monotonic_nanos: 120, motor: { forward: false, mouse_dx: 0, mouse_dy: 0 } },
    ];
    const content = `${records.map(JSON.stringify).join('\n')}\n`;
    const checksum = createHash('sha256').update(content).digest('hex');
    const footer = JSON.stringify({ type: 'episode.footer', monotonic_nanos: 100 + duration, content_sha256: checksum });
    const episodePath = path.join(root, name);
    await writeFile(episodePath, `${content}${footer}\n`);
    return episodePath;
}

test('procedural consolidation requires compatible repeated evidence and stays pending', async (t) => {
    const root = await mkdtemp(path.join(tmpdir(), 'andy-procedure-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    const first = await episode(root, 'first.jsonl', 50, 2);
    const second = await episode(root, 'second.jsonl', 80, 3);
    const candidate = await proposeProcedure([first, second], {
        name: 'walk_forward_demo',
        successConditions: ['arrived_at_landmark'],
    });
    assert.equal(candidate.schema, 'procedural_memory_candidate_v1');
    assert.equal(candidate.approval_state, 'pending_hippocampal_review');
    assert.deepEqual(candidate.timing_nanos, { min: 50, max: 80 });
    assert.equal(candidate.source_episodes.length, 2);
});
