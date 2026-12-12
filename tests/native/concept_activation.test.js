import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ConceptActivationObserver, experienceFromTelemetry, attachConceptObserver } from '../../src/native/concept_activation.js';
import { NativeRunLogger } from '../../src/native/run_logger.js';

test('surface rises on outdoor evidence, decays underground and reports inhibitory evidence', () => {
    const observer = new ConceptActivationObserver();
    const outside = experienceFromTelemetry({ connected_to_world: true, surface_perception:
        { sky: 1, skylight: 1, terrain: 1, natural_support: 1, openness: 1 } });
    observer.update(outside, 0);
    const emerged = observer.update(outside, 1500);
    assert.ok(emerged.values.SURFACE > 0.6);
    assert.ok(emerged.activation_changes.some(c => c.id === 'SURFACE'));
    const underground = { surface_burial: 1, surface_terrain: 1, surface_openness: 1 };
    const descended = observer.update(underground, 4500);
    assert.ok(descended.values.SURFACE < emerged.values.SURFACE);
    assert.ok(descended.edge_changes.some(c => c.id === 'perception.surface_burial->SURFACE_INHIBITION'));
    assert.equal(descended.action_edges_changed, false);
    observer.update({}, 30000);
    assert.equal(observer.snapshot().values.SURFACE, 0);
});

test('direct interaction strengthens logs; water uses fluid ray and contact, not inventory', () => {
    const state = { connected_to_world: true, raycast: { type: 'block', block: 'minecraft:oak_log' } };
    assert.equal(experienceFromTelemetry(state).log, 0.65);
    assert.equal(experienceFromTelemetry({ ...state, client_keys: { attack: true } }).log, 1);
    assert.equal(experienceFromTelemetry({ ...state, selected_item: { item: 'minecraft:water_bucket' } }).water, 0);
    assert.equal(experienceFromTelemetry({ ...state, visual_fluid_raycast: { type: 'block', block: 'minecraft:water' } }).water, 0.8);
    assert.equal(experienceFromTelemetry({ ...state, touching_water: true }).water, 1);
    assert.deepEqual(experienceFromTelemetry({ ...state, connected_to_world: false }), {});
});

test('activations persist, decay, log cumulative changes and reach zero without claiming rivers', () => {
    const observer = new ConceptActivationObserver();
    const first = observer.update({ log: 1, leaves: 1, water: 1 }, 0);
    assert.equal(first.values.TREE, 0);
    assert.equal(first.values.RIVER, 0);
    assert.equal(observer.update({ log: 1, leaves: 1, water: 1 }, 100), null);
    const lostEvidence = observer.update({}, 110);
    assert.equal(lostEvidence.activation_changes.length, 0);
    assert.ok(lostEvidence.edge_changes.some(e => e.id === 'perception.log->LOG' && e.value === 0));
    assert.equal(observer.update({}, 120), null);
    const decayed = observer.update({}, 300);
    assert.ok(decayed.values.LOG > 0 && decayed.values.LOG < 1);
    assert.ok(decayed.activation_changes.some(e => e.id === 'LOG'));
    assert.equal(observer.update({}, 20000).values.LOG, 0);
    observer.update({}, 40000);
    assert.equal(observer.snapshot().values.TREE, 0);
});

test('shared observer logs changes in run debug, stays observational, and detaches cleanly', t => {
    const rootDir = mkdtempSync(path.join(os.tmpdir(), 'concept-v2-'));
    t.after(() => rmSync(rootDir, { recursive: true, force: true }));
    const body = new EventEmitter();
    body.request = () => assert.fail('concepts must not issue BODY commands');
    const detach = attachConceptObserver(body, { now: () => 1000 });
    const logger = new NativeRunLogger({ rootDir });
    logger.attachBodyTelemetry(body);
    const state = { connected_to_world: true, player_uuid: 'andy', dimension: 'minecraft:overworld',
        client_keys: { attack: true }, raycast: { type: 'block', block: 'minecraft:oak_log' } };
    const before = JSON.stringify(state);
    body.emit('state.telemetry', state);
    body.emit('state.telemetry', state);
    assert.equal(JSON.stringify(state), before);
    const records = readFileSync(logger.debugLogPath, 'utf8').split('\n').filter(line => line.startsWith('[CONCEPT_ACTIVATION]'));
    assert.equal(records.length, 1);
    const record = JSON.parse(records[0].slice('[CONCEPT_ACTIVATION] '.length));
    assert.equal(record.values.LOG, 1);
    assert.equal(record.action_edges_changed, false);
    assert.ok(record.edge_changes.some(edge => edge.id === 'perception.graphlet->TREE' && edge.value === 0));
    body.emit('state.telemetry', { connected_to_world: false });
    assert.equal(body.conceptActivationSnapshot.values.LOG, 0);
    logger.finish('success');
    detach();
    assert.equal(body.listenerCount('concept.activation'), 0);
    assert.equal(body.listenerCount('state.telemetry'), 0);
});

test('Dotter activation replaces the live observer, mutes immediately and rejects old contexts', () => {
    const observer = new ConceptActivationObserver();
    const perception = { connected_to_world: true, player_uuid: 'andy', dimension: 'minecraft:overworld',
        environment_perception: { valid: true, context_id: 3 }, embodied_concepts: { owner: 'andy', valid: true,
            observation_at_ms: 5000, values: { TREE: .75, SURFACE: .9 } } };
    const publish = (now, frame) => {
        observer.update({ log: 1, leaves: 1 }, now, perception, null, [], frame);
        return observer.snapshot();
    };
    const activation = (value, matchedNodes = 3) => ({ activation: value, matchedNodes, matchedEdges: matchedNodes - 1 });
    const live = { available: true, live: true, observation_at_ms: 5000, player_uuid: 'andy', dimension: perception.dimension,
        context_id: 3, targets: ['TREE', 'SURFACE'], scores: { TREE: activation(1), SURFACE: activation(.6, 2) } };
    assert.equal(publish(5000, null).values.TREE, 0);
    const matched = publish(5000, live);
    assert.equal(matched.values.TREE, 1);
    assert.equal(matched.values.SURFACE, .6);
    assert.equal(matched.assessments.TREE.source, 'graphlet');
    assert.equal(publish(5010, { ...live, scores: { TREE: activation(.6, 2) } }).values.TREE, .6);
    assert.equal(publish(5020, { ...live, live: false }).assessments.TREE.observation.state, 'muted');
    assert.equal(publish(5030, { ...live, context_id: 2 }).values.TREE, 0);
    assert.equal(publish(6501, live).values.TREE, 0);
    assert.equal(publish(5040, { ...live, targets: [] }).values.SURFACE, .9);
});


test('local concepts distinguish outdoor stone, houses, underground caves and transitions', async () => {
    const { evaluateSurface } = await import('../../src/native/surface_concept.js');
    const { evaluateCave } = await import('../../src/native/cave_concept.js');
    const outside = { sky: 1, neighbor_sky: 1, terrain: 1, burial: 0, enclosure: 0, geology: 1 };
    assert.equal(evaluateSurface(outside).raw, 1);
    assert.equal(evaluateCave(outside).raw, 0);
    const tree = { ...outside, sky: 0, neighbor_sky: 8 / 9, enclosure: 0.2 };
    assert.ok(evaluateSurface(tree).raw > 0.65);
    const cave = { sky: 0, neighbor_sky: 0, terrain: 0, burial: 1, enclosure: 1, geology: 1 };
    assert.equal(evaluateCave(cave).raw, 1);
    assert.equal(evaluateSurface(cave).raw, 0);
    const house = { ...cave, burial: 0.1, geology: 0 };
    assert.ok(evaluateCave(house).raw < 0.1);
    assert.equal(evaluateCave({ geology: 1, burial: 1, enclosure: 0 }).raw, 0);
    const entrance = { sky: 0, neighbor_sky: 0.5, terrain: 0.7, burial: 0.3, enclosure: 0.6, geology: 1 };
    assert.ok(evaluateSurface(entrance).raw > 0);
    assert.ok(evaluateCave(entrance).raw > 0);
});

test('new local observation governs cave evidence independently of crosshair and absolute elevation', () => {
    const state = { connected_to_world: true, dimension: 'minecraft:overworld', y: -50,
        raycast: { type: 'block', block: 'minecraft:stone' },
        environment_perception: { valid: true, features: { sky: 1, enclosure: 0, burial: 0, geology: 1 } } };
    const features = experienceFromTelemetry(state);
    assert.equal(features.enclosure, 0);
    assert.equal(features.stone, undefined);
    assert.equal(features.depth, undefined);
    const observer = new ConceptActivationObserver();
    observer.update(features, 0);
    observer.update(features, 1000);
    assert.equal(observer.snapshot().values.CAVE, 0);
});

test('publishes each fresh 500 ms observation, ignores cached samples, and resets on world changes', () => {
    const body = new EventEmitter();
    const sent = [];
    body.notify = (type, snapshot) => sent.push({ type, snapshot });
    let time = 1000;
    const detach = attachConceptObserver(body, { now: () => time });
    const sample = id => ({ connected_to_world: true, player_uuid: 'andy', dimension: 'minecraft:overworld',
        environment_perception: { sample_id: id, observed_at_ms: time, valid: true, coverage: 1,
            features: { sky: 1, neighbor_sky: 1, terrain: 1 } } });
    const first = sample(1);
    body.emit('state.telemetry', first);
    time = 1100;
    body.emit('state.telemetry', first);
    assert.equal(sent.length, 1);
    time = 1500;
    body.emit('state.telemetry', sample(2));
    assert.equal(sent.length, 2);
    assert.equal(sent[1].type, 'concept.activation.publish');
    assert.ok(sent[1].snapshot.values.SURFACE > 0.6);
    assert.equal(sent[1].snapshot.valid, true);
    time = 1600;
    body.emit('state.telemetry', { ...sample(2), dimension: 'minecraft:the_nether',
        environment_perception: { ...sample(2).environment_perception, valid: false } });
    assert.equal(body.conceptActivationSnapshot.valid, false);
    assert.equal(body.conceptActivationSnapshot.values.SURFACE, 0);
    body.emit('disconnected');
    assert.equal(body.conceptActivationSnapshot.valid, false);
    detach();
});

test('stable scores keep the HUD feed fresh even when change logging stays quiet', () => {
    const body = new EventEmitter();
    let published = 0, logged = 0, time = 1000;
    body.notify = () => published++;
    const detach = attachConceptObserver(body, { now: () => time, onChange: () => logged++ });
    for (let id = 1; id <= 3; id++) {
        body.emit('state.telemetry', { connected_to_world: true, player_uuid: 'andy', dimension: 'minecraft:overworld',
            environment_perception: { valid: true, coverage: 1, sample_id: id, observed_at_ms: time, features: {} } });
        time += 500;
    }
    assert.equal(published, 3);
    assert.equal(logged, 1);
    detach();
});

test('old and missing observations are unavailable, not fresh negative evidence', () => {
    const body = new EventEmitter();
    const detach = attachConceptObserver(body, { now: () => 10000 });
    body.emit('state.telemetry', { connected_to_world: true, environment_perception:
        { valid: true, coverage: 1, sample_id: 1, observed_at_ms: 1000, features: { sky: 1 } } });
    assert.equal(body.conceptActivationSnapshot.valid, false);
    assert.equal(body.conceptActivationSnapshot.coverage, 0);
    detach();
});

// Canopy is measured from upward leaf hits, not from LEAVES activation anywhere in view.
test('overhead canopy preserves surface evidence while generic leaves do not stand in for sky',async()=>{
    const {evaluateSurface}=await import('../../src/native/surface_concept.js');
    const ground={sky:0,neighbor_sky:0,terrain:1,burial:0,submerged:0};
    assert.equal(evaluateSurface({...ground,canopy:1}).raw,1);
    assert.equal(evaluateSurface({...ground,leaves:1}).raw,.3);
    assert.ok(evaluateSurface({...ground,canopy:0,burial:1}).raw<.1);
    const state={connected_to_world:true,environment_perception:{valid:true,coverage:1,observed_at_ms:1000,
        view:{valid:true,coverage:1,observed_at_ms:1000,features_source:'eye_ray_grid_v1',features:{...ground,canopy:1}}}};
    assert.equal(experienceFromTelemetry(state,1000).canopy,1);
});
