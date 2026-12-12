import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtemp, appendFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { actionActivations, analyzeTimeline, phaseSignature, temporalMotifs } from '../../../src/native/action_concepts/temporal.js';
import { createActionConcepts } from '../action-concepts.js';
import { createActionPlayback } from '../action-playback.js';

const journalName = 'teleop_2026-11-28T00-00-00Z.jsonl';
const clockStart = Date.parse('2026-11-28T00:00:00Z');
const makePose = (tick, overrides = {}) => ({ tick, x: 0, y: 64, z: 0, yaw: 0, pitch: 0, on_ground: true, ...overrides });

test('egocentric movement is invariant to heading and motor input can fail to move the body', () => {
    const controls = [{ tick: 0, keys: ['forward'], dx: 0, dy: 0 }];
    const north = [makePose(0, { yaw: 180 }), makePose(10, { yaw: 180, z: -2 })];
    const west = [makePose(0, { yaw: 90 }), makePose(10, { yaw: 90, x: -2 })];
    for (const poses of [north, west]) {
        const result = analyzeTimeline(poses, controls, 0, 10);
        assert.equal(result.effect.forward, 2);
        assert.deepEqual(result.physical.forward, [{ from: 0, to: 10 }]);
    }
    const blocked = analyzeTimeline([makePose(0), makePose(10)], controls, 0, 10);
    assert.equal(blocked.effect.forward, 0);
    assert.deepEqual(blocked.physical, {});
    assert.deepEqual(blocked.motor.forward, [{ from: 0, to: 10 }]);
});

test('overlapping locomotion and jump form recurring motifs and expose peak rise through landing', () => {
    const poses = Array.from({ length: 25 }, (_, tick) => {
        const phase = tick % 12;
        return makePose(tick, { z: tick * .12, y: 64 + Math.min(phase, 12 - phase) / 6, on_ground: phase === 0 });
    });
    const timeline = analyzeTimeline(poses, [], 0, 24);
    assert.deepEqual(timeline.physical.rising, [{ from: 0, to: 6 }, { from: 12, to: 18 }]);
    assert.deepEqual(timeline.physical.landed, [{ from: 11, to: 12 }, { from: 23, to: 24 }]);
    assert.equal(timeline.effect.rise, 1);
    assert.equal(timeline.effect.elevation, 0);
    assert(temporalMotifs(timeline.physical).some(motif => motif.count === 2
        && motif.parts.some(part => part.feature === 'falling') && motif.parts.some(part => part.feature === 'airborne')));
    const model = { id: 'jump', excludes: [], samples: [{ label: 'positive', from: 0, to: 12,
        signature: phaseSignature(timeline.physical, 0, 12) }] };
    assert(actionActivations(timeline, [model]).jump.length);
    const conflicting = { ...model, id: 'conflict', excludes: ['jump'] };
    assert.deepEqual(actionActivations(timeline, [{ ...model, excludes: ['conflict'] }, conflicting]), {});
    const negative = { ...model.samples[0], label: 'negative' };
    assert.deepEqual(actionActivations(timeline, [{ ...model, samples: [...model.samples, negative] }]), {});
});

test('learned WALK marks its forward motion even when the saved clip ends with idle time', () => {
    const from = 0, to = 133;
    const physical = {
        forward: [{ from: 42, to: 94 }],
        accelerating: [{ from: 42, to: 45 }],
        decelerating: [{ from: 90, to: 93 }],
    };
    const sample = { from, to, physical, label: 'positive',
        signature: phaseSignature(physical, from, to) };
    const [activation] = actionActivations({ from, to, physical }, [
        { id: 'walk', excludes: [], samples: [sample] },
    ]).walk;
    assert.equal(activation.from, 42);
    assert.equal(activation.to, 94);
});

test('action teaching captures append-only teleop, saves persistent positives and negatives, and ranks effects', async t => {
    const directory = await mkdtemp(path.join(os.tmpdir(), 'andy-action-'));
    t.after(() => rm(directory, { recursive: true, force: true }));
    const file = path.join(directory, 'actions.json');
    const journal = path.join(directory, journalName);
    const row = (type, tick, data) => JSON.stringify({ type, client_tick: tick,
        wall_time: new Date(clockStart + tick * 50).toISOString(), data });
    await writeFile(journal, row('session.started', 0, { schema: 'andy_teleoperation_memory_v1', dimension: 'overworld' }) + '\n');
    let now = clockStart + 100;
    const starts = [];
    const playback = { status: () => null, start: async input => { starts.push(input); } };
    const options = { file, shortTermDirectory: directory, now: () => now, playback };
    const service = createActionConcepts(options);
    const { token } = await service.change({ op: 'arm' });
    const walk = await service.change({ op: 'create', name: 'WALK' });
    const jump = await service.change({ op: 'create', name: 'JUMP' });
    await service.change({ op: 'structure', id: walk.id, keys: ['forward'] });
    await service.change({ op: 'constraint', id: walk.id, other: jump.id, enabled: true });
    const rows = Array.from({ length: 30 }, (_, tick) => row('body.proprioception', tick,
        makePose(tick, { z: tick * .15 })));
    await appendFile(journal, [row('motor.applied', 0, { forward: true }), ...rows.slice(0, 10)].join('\n') + '\n');
    assert.equal((await service.timeline({ recording: journalName })).limit, 9);
    await appendFile(journal, rows.slice(10).join('\n') + '\n');
    now += 1200;
    const clip = await service.change({ op: 'finish', token });
    assert.deepEqual(clip, { recording: journalName, from: 2, to: 26, trimmed: false });
    await service.change({ op: 'sample', id: walk.id, label: 'positive', ...clip });
    await service.change({ op: 'sample', id: jump.id, label: 'negative', ...clip });
    const view = await service.timeline({ recording: journalName });
    assert.deepEqual(view.attempts[walk.id], [{ from: 0, to: 29 }]);
    assert(view.activations[walk.id].length);
    assert(!view.activations[jump.id]);
    const wanting = await service.change({ op: 'wanting', effects: { forward: 3 }, context: 'Grounded' });
    const reopened = createActionConcepts(options);
    const catalog = await reopened.catalog();
    assert.deepEqual(catalog.concepts.map(concept => concept.excludes.length), [1, 1]);
    assert.equal(catalog.skills.length, 1);
    assert.equal(catalog.ranking[0].id, walk.id);
    assert(catalog.ranking[0].score > 1);
    const positive = catalog.concepts[0].samples[0];
    assert.deepEqual((await reopened.readSample(walk.id, positive.id)).physical.forward, [{ from: 2, to: 26 }]);
    await reopened.change({ op: 'run', id: walk.id, wanting: wanting.id });
    assert.equal(starts[0].program.length, 24);
    assert.deepEqual(starts[0].program[0], { forward: true });
    await assert.rejects(reopened.change({ op: 'run', id: walk.id, wanting: 'old' }), { status: 409 });
    const worldWant = await reopened.change({ op: 'wanting', recording: journalName, target: { x: -1, y: 66, z: 10 }, context: 'Airborne' });
    assert.equal(worldWant.effects.right, 1);
    assert.equal(worldWant.effects.elevation, 2);
    assert.equal((await reopened.catalog()).ranking[0].playable, false);
});

test('playback correlates BODY runs and returns expected versus observed effects', async () => {
    class FakeBody extends EventEmitter {
        async connect() {}
        close() {}
        async request(type, input) {
            if (type === 'action_motion.start') {
                this.run = input;
                this.emit('action_motion.status', { id: input.id, state: 'running' });
            } else {
                this.emit('action_motion.status', { id: input.id, state: 'stopped',
                    poses: [makePose(0), makePose(1, { z: .2 })] });
            }
        }
    }
    const body = new FakeBody();
    const playback = createActionPlayback({ makeBody: () => body });
    const started = await playback.start({ name: 'WALK', program: [{ forward: true }], onGround: true, expected: { forward: .3 } });
    assert.equal(started.state, 'running');
    body.emit('action_motion.status', { id: 'other', state: 'completed' });
    assert.equal(playback.status().state, 'running');
    assert.deepEqual(body.run.frames, [{ forward: true }]);
    await playback.stop();
    assert.equal(playback.status().state, 'stopped');
    assert.equal(playback.status().expected.forward, .3);
    assert.equal(playback.status().actual.forward, .2);
});
