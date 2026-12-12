import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { setTimeout as pause } from 'node:timers/promises';
import { createStmSessions } from '../stm-sessions.js';
import { createActionConcepts } from '../action-concepts.js';

test('collects companion files, persists synchronized tracks and resolves semantic names at read time', async t => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'andy-stm-test-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const stem = 'teleop_2026-12-02T18-00-00Z';
  const id = stem + '.jsonl';
  const start = Date.parse('2026-12-02T18:00:00Z');
  const row = (type, tick, data) => ({ type, client_tick: tick,
    wall_time: new Date(start + 50 * tick).toISOString(), elapsed_nanos: 50_000_000 * tick, data });
  const jsonl = rows => rows.map(value => JSON.stringify(value)).join('\n') + '\n';
  await writeFile(path.join(directory, id), jsonl([
    row('session.started', 0, { schema: 'andy_teleoperation_memory_v1', session_id: stem, dimension: 'minecraft:overworld',
      perception: {},
      proprioception: { schema: 'andy_stm_proprioception_v1', file: stem + '.body.jsonl' },
      vision: { schema: 'andy_teleoperation_vision_v1', file: stem + '.vision.bin', cells: 49, frame_bytes: 644 } }),
    row('motor.applied', 1, { attack: true, mouse_dx: 2 }),
    row('vision.palette', 1, { entries: [{ code: 2, block: 'minecraft:grass_block', fluid: 'empty', source_fluid: false }] }),
    row('motor.applied', 2, { jump: true }),
    row('session.ended', 29, { reason: 'body_hotkey' }),
  ]));
  const poses = Array.from({ length: 28 }, (_, index) => {
    const phase = index % 12;
    return row('body.proprioception', index + 1, { x: 0, y: 64 + Math.min(phase, 12 - phase) / 6, z: index * .15,
      yaw: 0, pitch: 0, on_ground: phase === 0, horizontal_speed: 3 });
  }).filter(row => row.client_tick !== 27);
  await writeFile(path.join(directory, stem + '.body.jsonl'), jsonl(poses));
  const frames = Array.from({ length: 29 }, (_, index) => {
    const buffer = Buffer.alloc(644);
    buffer.writeBigInt64BE(BigInt(index + 1), 0);
    buffer.writeBigInt64BE(BigInt(index + 1) * 50_000_000n, 8);
    buffer.writeDoubleBE(65.6, 24);
    buffer.writeFloatBE(1.5, 52);
    buffer.writeUInt16BE(2, 56 + 24 * 12);
    return buffer;
  });
  await writeFile(path.join(directory, stem + '.vision.bin'), Buffer.concat([Buffer.from('ANDYOBS1'), ...frames]));
  const actions = createActionConcepts({ file: path.join(directory, 'labels.json'), shortTermDirectory: directory });
  const service = createStmSessions(directory, { patternLabels: actions.patternLabels });
  t.after(() => service.close());

  assert.equal((await service.list())[0].id, id);
  assert.equal((await service.session(id)).state, 'processing');
  let session;
  for (let attempt = 0; attempt < 100; attempt++) {
    session = await service.session(id);
    if (session.state !== 'processing') break;
    await pause(20);
  }
  assert.equal(session.state, 'ready');
  assert.equal(session.graphCount, 3);
  assert.equal(session.files.proprioception.file, stem + '.body.jsonl');
  assert.equal((await actions.timeline({ recording: id })).dense, true);
  const before = await service.window(id, 12);
  const [pattern] = Object.keys(before.patterns);
  assert(pattern);
  assert(before.elements.some(element => element.kind === 'pattern' && element.pattern === pattern));
  assert(before.elements.some(element => element.kind === 'gap' && element.from <= 26 && element.to >= 28));
  const concept = await actions.change({ op: 'create', name: 'Jump cycle' });
  await actions.change({ op: 'pattern-label', id: concept.id, pattern, enabled: true });
  assert.equal((await service.window(id, 12)).patterns[pattern].label, 'Jump cycle');
  const saved = JSON.parse(await readFile(path.join(directory, stem + '.timeline.json'), 'utf8'));
  assert.equal(saved.patterns[pattern].label, undefined);

  const frame = await service.frame(id, 12);
  assert.equal(frame.vision.client_tick, 12);
  assert.equal(frame.vision.cells[24].block, 'minecraft:grass_block');
  assert.equal(frame.graph.tick, 11);
  assert.equal(frame.pose.tick, 12);
  assert.equal(frame.motor.jump, true);
  assert.equal(frame.motor.mouse_dx, 0);
  assert.equal((await service.frame(id, 1)).motor.mouse_dx, 2);
  await service.keep(id);
  assert.equal((await service.session(id)).kept, true);
  await assert.rejects(service.session('../outside'), { status: 400 });
});
