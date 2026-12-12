import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { actionSkills } from '../../src/native/action_concepts/skill_dotter.js';
import { EFFECT_AXES } from '../../src/native/action_concepts/temporal.js';
import { NativeCommandRouter } from '../../src/native/command_router.js';
import { createAutoportingStore } from '../../tools/graphml-visualizer/autoporting_store.js';
import { createAutoportingParkour, dotParkourWanting, parkourMonitorPath } from '../../src/native/parkour/autoporting.js';
import { spatialChannels, spatialGrid, GRID_WIDTH } from '../../src/native/parkour/observation.js';
import { createParkourPlanner, rewardComponents } from '../../src/native/parkour/planner.js';

const read = file => readFile(file, 'utf8').then(JSON.parse);
const pose = { x: 0.5, y: 64, z: 0.5, yaw: 0, pitch: 0, health: 20, fall_distance: 0, on_ground: true };
const support = (dx, dz, hit_y = 64) => ({ type: 'block', dx, dz, hit_y });
const terrain = { center_x: 0, center_z: 0, reference_feet_y: 64,
    rays: [support(0, 0), { type: 'miss', dx: 0, dz: 1 }, support(0, 2), support(1, 0, 65),
        { type: 'unavailable', dx: 1, dz: 1 }] };
const channels = spatialChannels(['TREE', 'IS_GROUND']);
const pointValue = (grid, x, z, id) => {
    const radius = (GRID_WIDTH - 1) / 2;
    const cell = (z + radius) * GRID_WIDTH + x + radius;
    return new Map(grid.cells).get(cell * channels.length + channels.indexOf(id)) ?? 0;
};

test('spatial layers retain locations from terrain and observed concept support', () => {
    const grid = spatialGrid(pose, terrain, {}, [['TREE', 1, 2, .75], ['TREE', -2, 0, 1]], channels);
    assert.equal(pointValue(grid, 0, 0, 'EDGE'), 1);
    assert.equal(pointValue(grid, 0, 1, 'GAP'), .2);
    assert.equal(pointValue(grid, 0, 2, 'LANDING'), 1);
    assert.equal(pointValue(grid, 1, 0, 'ELEVATION'), .25);
    assert.equal(pointValue(grid, 1, 1, 'DROP'), 0);
    assert.equal(pointValue(grid, 1, 1, 'KNOWN'), 0);
    assert.equal(pointValue(grid, 1, 2, 'TREE'), .75);
    assert.equal(pointValue(grid, -2, 0, 'TREE'), 1);
    assert.equal(pointValue(grid, 0, 0, 'TREE'), 0);
});

test('coordinate policy outputs physical effects and updates from terminal and bootstrapped feedback', () => {
    let seed = 9342;
    const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
    const actionIds = ['walk'];
    const planner = createParkourPlanner({ channels, actionIds, random });
    const target = { x: 0, y: 64, z: 5 };
    planner.setGoal(target);
    const observation = { pose, spatial: spatialGrid(pose, terrain, {}, [], channels), timeline: null, actions: {} };
    const initial = structuredClone(planner.checkpoint().model);
    const wanting = planner.decide(observation);
    assert.deepEqual(Object.keys(wanting), EFFECT_AXES.map(({ id }) => id));
    assert.ok(wanting.rise >= 0 && wanting.fall >= 0);
    assert.equal(planner.dimensions.context, 49);
    assert.throws(() => planner.decide(observation), /prior outcome/);

    const reward = rewardComponents([pose, { ...pose, y: 60, health: 18, fall_distance: 4 }], [{ keys: ['forward'] }],
        { ticks: 20, reached: false, failed: false });
    assert.deepEqual(reward, { goal: 0, physical: -(1 + 2 / 3), efficiency: -.10250000000000001 });
    planner.observe({ valid: true, terminal: false, reward, ticks: 20 });
    assert.equal(planner.checkpoint().updates, 0);
    planner.decide(observation);
    assert.equal(planner.checkpoint().updates, 1);
    planner.observe({ valid: true, terminal: true, reward: { goal: 1, physical: 0, efficiency: -.05 }, ticks: 10 });
    const checkpoint = planner.checkpoint();
    assert.equal(checkpoint.updates, 2);
    assert.notDeepEqual(checkpoint.model.actor, initial.actor);
    assert.notDeepEqual(checkpoint.model.critic, initial.critic);
    const evaluation = createParkourPlanner({ channels, actionIds, checkpoint: structuredClone(checkpoint), training: false });
    evaluation.setGoal(target);
    const first = evaluation.decide(observation);
    evaluation.observe({ valid: false, terminal: true });
    assert.deepEqual(evaluation.decide(observation), first);
    assert.equal(evaluation.checkpoint().updates, 2);
});

const makeConcept = (id, forward) => ({
    id, name: id, excludes: [], samples: [{
        id: id + '-demo', label: 'positive', from: 0, to: 20, initial: { onGround: true },
        effect: Object.fromEntries(EFFECT_AXES.map(axis => [axis.id, axis.id === 'forward' ? forward : 0])),
        physical: { [id]: [{ from: 0, to: 20 }] },
        program: [{}, ...Array.from({ length: 20 }, () => ({ [id]: true }))],
    }],
});

test('flat two-skill fixture improves goal acquisition with experience', t => {
    const concepts = [makeConcept('forward', 3), makeConcept('backward', -3)];
    const skills = actionSkills(concepts);
    const random = seed => () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
    const actionIds = ['forward', 'backward'];
    const planner = createParkourPlanner({ channels, actionIds, random: random(16) });
    const initial = structuredClone(planner.checkpoint());
    const target = { x: .5, y: 64, z: 2.5 };
    const start = { pose, spatial: spatialGrid(pose, terrain, {}, [], channels), timeline: null, actions: {} };
    planner.setGoal(target);
    function trial(policy, valid) {
        const wanting = policy.decide(start);
        const { frames } = dotParkourWanting(concepts, skills, wanting, true);
        const result = frames[0].forward;
        const end = { ...pose, z: pose.z + (result ? 2 : -2) };
        const reward = rewardComponents([pose, end], frames.map(frame => ({ keys: Object.keys(frame) })),
            { ticks: frames.length, reached: end.z === target.z, failed: false });
        policy.observe({ valid, terminal: true, reward, ticks: frames.length });
        return reward.goal;
    }

    for (let i = 0; i < 240; i++) trial(planner, true);
    function evaluate(checkpoint) {
        const policy = createParkourPlanner({ channels, actionIds, random: random(33), checkpoint });
        policy.setGoal(target);
        return Array.from({ length: 200 }, () => trial(policy, false)).reduce((sum, hit) => sum + hit, 0);
    }
    const baseline = evaluate(initial), trained = evaluate(planner.checkpoint());
    t.diagnostic(`Untrained ${baseline}/200, trained ${trained}/200 fixture goals reached.`);
    assert.ok(trained >= 180 && trained > baseline + 30, `trained ${trained}/200, untrained ${baseline}/200`);
});

test('saved PARKOUR wire runs the Live coordinate → Wanting → Dotter → BODY feedback loop', async t => {
    const rootDir = await mkdtemp(path.join(os.tmpdir(), 'andy-parkour-test-'));
    t.after(() => rm(rootDir, { recursive: true, force: true }));
    const agent = path.join(rootDir, 'bots/andy');
    const longTerm = path.join(agent, 'long-term-memory');
    await mkdir(longTerm, { recursive: true });
    const library = { schema: 'andy_action_concepts_v1', concepts: [makeConcept('forward', 3), makeConcept('backward', -3)] };
    const libraryFile = path.join(longTerm, 'action-concepts.json');
    await writeFile(libraryFile, JSON.stringify(library));
    const store = createAutoportingStore(rootDir);
    const { profile, stages, revision } = await store.read();
    assert.equal(stages.find(stage => stage.id === 'tree_navigation').algorithms.parkour_v1, 'PARKOUR V1');
    assert.equal(profile.wiring.tree_navigation, 'cell_alignment');
    profile.wiring.tree_navigation = 'parkour_v1';
    profile.wiring.tree_search = 'eye';
    const saved = await store.save({ profile, revision });

    const timestamp = Date.now();
    const scope = { player_uuid: 'andy', dimension: 'minecraft:overworld', context_id: 1, observed_at_ms: timestamp };
    const view = { valid: true, observed_at_ms: timestamp, coverage: 1, blocks: [] };
    const body = new EventEmitter();
    body.perception = {
        latest: () => ({ available: true, snapshot: { connected_to_world: true, ...pose, ...scope,
            environment_perception: { valid: true, view } } }),
        history: () => [],
        terrainRays: { requestLatest: async () => ({ available: true, snapshot: { ...terrain, ...scope } }) },
    };
    let live = false, target, applied;
    const router = new NativeCommandRouter(body, {
        rootDir,
        startTreeGraphLive: async () => {
            live = true;
            return () => { live = false; };
        },
        createAutoportingParkour: options => createAutoportingParkour({ ...options, readSpatial: async () => {
            assert.equal(live, true);
            return { ...scope, channels: ['TREE'], cells: [['TREE', 0, 2, 1]] };
        } }),
    });
    body.request = async (kind, data) => {
        assert.equal(live, true);
        const event = { request_id: data.request_id, step: 1 };
        if (kind === 'task.autoporting_tree') {
            assert.equal(data.profile.navigation, 'parkour_v1');
            target = { x: 0, y: 64, z: 2 };
            for (let tick = 1; tick <= 25; tick++) body.emit('parkour.timeline', {
                ...event, ...pose, z: tick / 5, client_tick: tick, motor: { forward: true },
            });
            body.emit('parkour.decision', { ...event, target, requested_at_ms: Date.now() });
        } else if (kind === 'task.autoporting_parkour_step') {
            applied = data.frames;
            assert.ok(applied[0].forward || applied[0].backward);
            assert.equal(data.on_ground, true);
            assert.equal(Object.hasOwn(data, 'wanting'), false);
            const poses = Array.from({ length: 11 }, (_, tick) => ({ ...pose, tick, z: .5 + tick * .15 }));
            const motors = Array.from({ length: 10 }, (_, i) => ({ ...applied[i], tick: i + 1, owner: 'REPLAY' }));
            body.emit('parkour.outcome', { ...event, state: 'completed', reason: 'target_reached', ticks: 10, poses, motors });
            body.emit('task.status', { ...event, task: 'collect_blocks', state: 'succeeded', reason: 'requested_blocks_collected' });
        } else assert.fail(kind);
        return {};
    };
    const result = await router.execute('!collectBlocks("any_log", 1)', {
        autoportingTree: { version: 1, search: saved.profile.wiring.tree_search, navigation: saved.profile.wiring.tree_navigation },
        waitForCompletion: true, recordMotionTrajectory: false, timeoutMs: 5000,
    });
    assert.equal(result.state, 'succeeded');
    assert.equal(live, false);
    assert.equal(body.listenerCount('parkour.timeline'), 0);
    const latest = await read(parkourMonitorPath(rootDir));
    assert.deepEqual(latest.current.target, target);
    assert.deepEqual(Object.keys(latest.current.wanting), EFFECT_AXES.map(({ id }) => id));
    assert.ok(latest.current.selected.demoId.endsWith('-demo'));
    assert.ok(latest.current.actions.forward > .5);
    assert.equal(latest.current.outcome.valid, true);
    assert.equal(latest.current.reward.goal, 1);
    assert.equal(latest.updates, 1);
    assert.deepEqual(await read(libraryFile), library);
    const checkpoints = (await readdir(longTerm)).filter(file => file.startsWith('parkour-v1-'));
    assert.equal(checkpoints.length, 1);
    assert.equal((await read(path.join(longTerm, checkpoints[0]))).updates, 1);
    const log = (await readFile(path.join(path.dirname(parkourMonitorPath(rootDir)), latest.journal), 'utf8'))
        .trim().split('\n').map(JSON.parse);
    assert.deepEqual(log.map(row => row.event), ['searching', 'wanting', 'outcome', 'finished']);
    assert.ok(log[1].reading.spatial.cells.length);
    assert.equal(log[2].reading.outcome.applied.length, 10);
});
