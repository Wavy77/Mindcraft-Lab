import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createLearnedArrivalEvaluator } from '../../src/native/learned_arrival.js';
import { describePair } from '../../tools/graphml-visualizer/concept-exemplars.js';
import { participant } from '../../tools/graphml-visualizer/concept-teaching-geometry.js';

test('task-bound Close uses the saved demonstrations and matched geometry without a monitor selection', t => {
    const directory = mkdtempSync(path.join(os.tmpdir(), 'andy-arrival-'));
    t.after(() => rmSync(directory, { recursive: true, force: true }));
    const file = path.join(directory, 'teaching.json');
    const anchor = { x: 0, y: 64, z: 0 };
    const cells = [anchor, { x: 0, y: 65, z: 0 }, { x: 0, y: 66, z: 0 }, { x: -1, y: 66, z: 0 }];
    const tree = participant(anchor, { nodes: [{ worldCells: cells }] });
    const features = z => {
        const body = { x: .5, y: 64, z };
        return describePair({ anchor: body, center: body, near: () => body }, tree, 0);
    };
    const time = 10_000;
    const state = (z, sample, target = { anchor, binding: 'tree-search', cells: cells.map(({ x, y, z }) => [x, y, z]) }) => ({
        x: .5, y: 64, z, yaw: 0, connected_to_world: true, player_uuid: 'andy', dimension: 'minecraft:overworld',
        environment_perception: { valid: true, sample_id: sample, context_id: 4, observed_at_ms: time },
        embodied_concepts: { learned_arrival_target: target }
    });
    const evaluate = createLearnedArrivalEvaluator(file);
    assert.equal(evaluate(state(-1, 1), time).activation, undefined);
    writeFileSync(file, JSON.stringify({ records: { REL_CLOSE: { trained: 2, examples: [
        { id: 'near', applies: true, features: features(-1) },
        { id: 'far', applies: false, features: features(-10) }
    ] } } }));
    const close = evaluate(state(-1, 2), time);
    assert.ok(close.activation > .9);
    assert.equal(close.binding, 'tree-search');
    assert.equal(close.geometry, 'matched_graph');
    assert.equal(evaluate(state(-1, 2), time + 1), close);
    assert.ok(evaluate(state(-10, 3), time).activation < .1);
    assert.equal(evaluate(state(-1, 4, { anchor, binding: 'point-only' }), time).geometry, 'block');
    assert.equal(evaluate(state(-1, 5, null), time), undefined);
    assert.equal(evaluate(state(-1, 6), time + 1600), undefined);
});
