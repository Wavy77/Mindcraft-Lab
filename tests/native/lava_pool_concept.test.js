import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { evaluateLavaPool, lavaPoolEvidence } from '../../src/native/lava_pool_concept.js';
import { attachConceptObserver } from '../../src/native/concept_activation.js';

const sample = (count, x, z, time = 1000) => ({ connected_to_world: true, player_uuid: 'andy', dimension: 'minecraft:overworld',
    environment_perception: { valid: true, coverage: 1, sample_id: time, observed_at_ms: time,
        features: { sky: 1, neighbor_sky: 1, terrain: 1 },
        view: { valid: true, sample_id: time, lava_patch: { valid: true, observed_at_ms: time,
            source: 'privileged_world_probe', source_blocks: count, span_x: x, span_z: z } } } });

test('pool evidence distinguishes an isolated source, long strip and broad connected patch', () => {
    const score = (n, x, z) => evaluateLavaPool(lavaPoolEvidence(sample(n, x, z), 1000).features).raw;
    assert.ok(score(1, 1, 1) < score(16, 16, 1));
    assert.ok(score(16, 16, 1) < score(16, 4, 4));
    assert.equal(score(16, 4, 4), 1);
    assert.equal(score(0, 0, 0), 0);
});
test('stale, unloaded and malformed measurements remain unavailable', () => {
    assert.equal(lavaPoolEvidence(sample(16, 4, 4), 3000).observation.valid, false);
    const data = sample(16, 4, 4); data.environment_perception.view.lava_patch.valid = false;
    assert.equal(lavaPoolEvidence(data, 1000).observation.valid, false);
    data.environment_perception.view.lava_patch.valid = true;
    data.environment_perception.view.lava_patch.source_blocks = NaN;
    assert.equal(lavaPoolEvidence(data, 1000).observation.valid, false);
});
test('one environment stream powers lava activation and preserves independent availability', () => {
    const body = new EventEmitter(), sent = []; let time = 1000;
    body.notify = (type, payload) => sent.push(payload);
    const detach = attachConceptObserver(body, { now: () => time });
    body.emit('state.telemetry', sample(16, 4, 4, time));
    time = 1500; body.emit('state.telemetry', sample(16, 4, 4, time));
    assert.ok(sent.at(-1).values.LAVA_POOL > .6);
    assert.ok(sent.at(-1).values.SURFACE > .6);
    assert.equal(sent.at(-1).concept_observations.LAVA_POOL.source, 'privileged_world_probe');
    time = 3000; const data = sample(16, 4, 4, time); data.environment_perception.view.lava_patch.observed_at_ms = 1000;
    body.emit('state.telemetry', data);
    assert.equal(sent.at(-1).valid, true);
    assert.equal(sent.at(-1).concept_observations.LAVA_POOL.valid, false);
    body.emit('disconnected');
    assert.equal(sent.at(-1).values.LAVA_POOL, 0);
    assert.equal(sent.at(-1).concept_observations.LAVA_POOL.valid, false);
    detach();
});
