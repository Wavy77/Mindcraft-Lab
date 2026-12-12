import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { bindLearningAction } from '../learning-actions.js';
import { createLearningService } from '../learning-service.js';
import { createLearningTouchServer } from '../learning-touch-server.js';
import { parseMotorLog } from '../public/motor-replay.js';

const point = (x, y, z) => ({ x, y, z });
const oak = 'minecraft:oak_log';
const hitBlock = (x, y, z, block = oak) => ({ ...point(x, y, z), block, face: 'north' });

function observation(blocks) {
  return {
    valid: true, grid_width: 7, yaw: 0, pitch: 0, eye: point(0.5, 0.5, 0),
    blocks, rays: blocks.map(block => ({ type: 'block', block: point(block.x, block.y, block.z), distance: block.z })),
  };
}

function outcome({ placing = false, confirmation = 'client_observed', visible = true } = {}) {
  const support = point(0, 0, 3);
  const target = placing ? point(0, 0, 2) : support;
  const expected = [hitBlock(0, 0, 3), hitBlock(0, 1, 3)];
  const distractor = [hitBlock(1, 0, 2), hitBlock(1, 1, 2)];
  return {
    type: 'action.outcome', sequence: 5, session_id: 'demonstration', client_tick: 34,
    data: {
      action: placing ? 'place_block' : 'break_block', confirmation, clicked_block: support, clicked_face: 'north',
      result_coord: target, previous_block: placing ? 'minecraft:air' : oak, result_block: placing ? 'minecraft:dirt' : 'minecraft:air',
      before_view: observation(visible ? [...expected, ...distractor] : distractor),
      after_view: observation(placing ? [hitBlock(0, 0, 2, 'minecraft:dirt')] : []),
      hit_point: point(.5, .5, 3), motor_start_tick: 24, changed_tick: 28,
    },
  };
}

test('breaks link to the exact pre-action component and placements link to the support and visible result', () => {
  const broken = bindLearningAction(outcome()).data;
  assert.equal(broken.association, 'matched');
  assert.equal(broken.feature.role, 'target_removal');
  assert.deepEqual(broken.feature.signature, { kind: 'edge', blockId: oak, axes: 'y' });
  assert.deepEqual(broken.graph.nodes.find(node => node.id === broken.feature.id).worldCells,
    [point(0, 0, 3), point(0, 1, 3)]);
  assert.equal(broken.relative_hit.distance, 3);
  const placed = bindLearningAction(outcome({ placing: true })).data;
  assert.equal(placed.feature.role, 'support');
  assert.deepEqual(placed.relative_hit.support_offset, point(0, 0, -1));
  assert.equal(placed.result_graph.nodes.find(node => node.id === placed.result_feature_id).blockId, 'minecraft:dirt');
  assert.equal(bindLearningAction(outcome({ visible: false })).data.association, 'no_visible_member');
  assert.equal(bindLearningAction(outcome({ confirmation: 'rolled_back' })).data.feature, null);
});

class BodyFixture extends EventEmitter {
  authenticated = false;
  requests = [];
  sequence = 0;

  async connect() { this.authenticated = true; }
  close() { this.authenticated = false; }

  row(type, data) {
    const sequence = ++this.sequence;
    this.emit('learning.event', { type, session_id: this.id, sequence, client_tick: 25 + sequence,
      monotonic_nanos: String(sequence * 50_000_000), wall_time_ms: Date.now(), data });
  }

  async request(type, params) {
    this.requests.push([type, params]);
    if (type === 'learning.start') {
      this.id = params.session_id;
      this.row('session.started', { owner: 'LOCAL_BODY' });
    }
    if (type === 'learning.stop') this.row('session.ended', { reason: 'stopped' });
  }
}

test('journal saves and replays motor evidence, and finds a demonstration without a world coordinate', async t => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'andy-learning-test-'));
  const body = new BodyFixture();
  const edges = [];
  const service = createLearningService({ directory, makeBody: () => body, acquireLive() {
    edges.push('live start');
    return () => edges.push('live stop');
  } });
  t.after(async () => { await service.stop(); await rm(directory, { recursive: true, force: true }); });
  const started = await service.start('Break a log');
  const id = started.session.id;
  body.row('motor.applied', { attack: true, panel_motor: 'dig_side', mouse_dx: 2 });
  const holdId = randomUUID();
  assert.deepEqual(await service.panel({ op: 'press', id: holdId, motor: 'digdown' }), { held: true });
  await assert.rejects(service.panel({ op: 'pulse', id: holdId, motor: 'digside' }), /expired/);
  await service.panel({ op: 'release', id: holdId });
  assert.equal(body.requests.at(-1)[1].active, false);
  body.row('action.outcome', outcome().data);
  await service.stop();
  assert.deepEqual(edges, ['live start', 'live stop']);
  const rows = await service.read(id);
  assert.equal(rows.at(-1).type, 'session.ended');
  const replay = parseMotorLog(rows.map(row => JSON.stringify(row)).join('\n'));
  assert.equal(replay.complete, true);
  assert.ok(replay.frames.some(frame => frame.motor.attack && frame.source === 'dig_side'));
  const matches = await service.related({ kind: 'edge', blockId: oak, sizeXYZ: point(1, 3, 1), anchor: point(99, 10, 6) });
  assert.deepEqual(matches.map(match => match.id), [id]);
  await assert.rejects(service.panel({ op: 'press', id: holdId, motor: 'digdown' }), /Start Learning/);
});

test('touch endpoint requires session pairing and rejects unrelated routes', async t => {
  const calls = [];
  const touch = createLearningTouchServer({ sessionId: 'test-id', host: '127.0.0.1', addresses: ['127.0.0.1'],
    panel: async (input, session) => { calls.push([input, session]); return { held: true }; } });
  t.after(() => touch.close());
  const url = new URL((await touch.listen())[0]);
  assert.equal((await fetch(url.origin)).status, 200);
  assert.equal((await fetch(url.origin + '/api/learning')).status, 404);
  const request = (origin, token) => fetch(url.origin + '/hold', {
    method: 'POST', headers: { 'content-type': 'application/json', Origin: origin, Authorization: `Bearer ${token}` },
    body: JSON.stringify({ op: 'status' }),
  });
  assert.equal((await request(url.origin, 'wrong')).status, 403);
  assert.equal((await request('http://other.invalid', url.hash.slice(1))).status, 403);
  assert.equal((await request(url.origin, url.hash.slice(1))).status, 200);
  assert.deepEqual(calls, [[{ op: 'status' }, 'test-id']]);
});
