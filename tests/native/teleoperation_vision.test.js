import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { readTeleoperationVision } from '../../src/native/teleoperation_vision.js';

test('streams packed vision across read boundaries and ignores an incomplete trailing frame', async (t) => {
    const directory = await mkdtemp(path.join(os.tmpdir(), 'andy-teleoperation-vision-'));
    t.after(() => rm(directory, { recursive: true, force: true }));
    const stem = 'teleop_2026-11-18T18-23-00Z';
    const timeline = path.join(directory, `${stem}.jsonl`);
    const file = `${stem}.vision.bin`;
    const material = { code: 2, block: 'minecraft:water', fluid: 'minecraft:water', source_fluid: true };
    const events = [
        { type: 'session.started', data: { vision: {
            schema: 'andy_teleoperation_vision_v1', file, cells: 49, frame_bytes: 644,
        } } },
        { type: 'vision.palette', data: { entries: [material] } },
    ];
    await writeFile(timeline, events.map(event => JSON.stringify(event)).join('\n') + '\n');

    const sample = Buffer.alloc(644);
    sample.writeBigInt64BE(125_000_000n, 8);
    sample.writeDoubleBE(-11.5, 16);
    sample.writeDoubleBE(-60, 24);
    sample.writeDoubleBE(16.75, 32);
    sample.writeFloatBE(90, 40);
    sample.writeFloatBE(-15, 44);
    sample.writeFloatBE(75, 48);
    sample.writeFloatBE(1.5, 52);
    sample.writeUInt16BE(2, 56);
    sample.writeUInt16BE(7001, 58);
    const packed = (-16n << 38n) | (BigInt.asUintN(26, -9n) << 12n) | BigInt.asUintN(12, -62n);
    sample.writeBigInt64BE(packed, 60);
    sample.writeUInt16BE(1, 68);
    const frames = Array.from({ length: 110 }, (_, index) => {
        const frame = Buffer.from(sample);
        frame.writeBigInt64BE(BigInt(index + 20), 0);
        return frame;
    });
    await writeFile(path.join(directory, file),
        Buffer.concat([Buffer.from('ANDYOBS1'), ...frames, sample.subarray(0, 10)]));

    const observed = [];
    for await (const frame of readTeleoperationVision(timeline)) observed.push(frame);
    assert.equal(observed.length, frames.length);
    assert.equal(observed.at(-1).client_tick, 129);
    const first = observed[0];
    assert.equal(first.elapsed_nanos, 125_000_000);
    assert.deepEqual(first.eye, { x: -11.5, y: -60, z: 16.75 });
    assert.deepEqual([first.yaw, first.pitch, first.vertical_fov, first.aspect], [90, -15, 75, 1.5]);
    assert.equal(first.cells.length, 49);
    assert.deepEqual(first.cells[0], {
        type: 'block', block: material.block, fluid: material.fluid, source_fluid: true,
        distance: 7.001, x: -16, y: -62, z: -9,
    });
    assert.deepEqual(first.cells[1], { type: 'unavailable' });
    assert.deepEqual(first.cells[2], { type: 'miss' });
});
