import { createHash, randomUUID } from 'node:crypto';
import { appendFile, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { actionSkills, rankSkills, representativeDemo } from '../action_concepts/skill_dotter.js';
import { actionActivations, analyzeTimeline, MAX_WINDOW_TICKS, motorState } from '../action_concepts/temporal.js';
import { evaluateSceneConcept } from '../scene_concepts.js';
import { evaluateCave } from '../cave_concept.js';
import { evaluateLavaPool, lavaPoolEvidence } from '../lava_pool_concept.js';
import { evaluateLavaScenarios } from '../lava_pool_scenarios.js';
import { createParkourPlanner, rewardComponents } from './planner.js';
import { GRID_WIDTH, PARKOUR_V1, spatialChannels, spatialGrid } from './observation.js';

const origin = 'http://127.0.0.1:8766';
const REPLAY_TICKS = 32;
const SETTLE_TICKS = 12;
const timelineLimit = MAX_WINDOW_TICKS + 1;
const validState = pose => pose && ['x', 'y', 'z', 'yaw', 'pitch'].every(axis => Number.isFinite(pose[axis]));
const readJson = file => readFile(file, 'utf8').then(JSON.parse).catch(error => {
    if (error.code !== 'ENOENT') throw error;
    return null;
});

async function replaceJson(file, data) {
    const temp = `${file}.${randomUUID()}.tmp`;
    try {
        await writeFile(temp, JSON.stringify(data) + '\n', { mode: 0o600, flag: 'wx' });
        await rename(temp, file);
    } finally {
        await rm(temp, { force: true });
    }
}

function localizedConcepts(pose, history) {
    const view = pose.environment_perception.view;
    const self = { x: Math.floor(pose.x), z: Math.floor(pose.z) };
    const at = view.observed_at_ms;
    const readings = ['OCCLUDED', 'CLOSENESS', 'APPROACHING', 'SAFESTAND', 'PERCEPTION_UNCERTAINTY'].map(id => {
        const evidence = evaluateSceneConcept(id, pose, history, at);
        const target = ['SAFESTAND', 'PERCEPTION_UNCERTAINTY'].includes(id) ? self : evidence.target;
        return [id, { target, activation: evidence.raw }];
    });
    readings.push(['CAVE', { target: self, activation: evaluateCave(pose.environment_perception.features ?? {}).raw }]);
    const lava = lavaPoolEvidence(pose, at);
    if (lava.observation.valid && lava.observation.seed) {
        const regional = { LAVA_POOL: evaluateLavaPool(lava.features), ...evaluateLavaScenarios(lava.features) };
        for (const id of ['LAVA_POOL', 'SURFACEPOOL', 'BURIEDPOOL', 'ISOLATED', 'FLOWDANGER']) {
            readings.push([id, { target: lava.observation.seed, activation: regional[id].raw }]);
        }
    }
    return Object.fromEntries(readings);
}

export const parkourMonitorPath = (root, name = 'andy') =>
    path.join(root, 'bots', name, 'short-term-memory', PARKOUR_V1, 'latest.json');

async function readSpatialLive(signal) {
    const response = await fetch(origin + '/api/autoporting/parkour-spatial', {
        signal: AbortSignal.any([signal, AbortSignal.timeout(1200)]),
    });
    if (!response.ok) throw new Error('Reload the Andy visualizer to provide the PARKOUR Live graph.');
    return response.json();
}

/** Rank the Wanting vector and select a playable demonstration with the existing Skill Dotter. */
export function dotParkourWanting(concepts, skills, wanting, onGround) {
    const context = onGround ? 'Grounded' : 'Airborne';
    const ranked = rankSkills(skills, wanting, context);
    for (const skill of ranked) {
        if (!skill.playable || skill.score <= 0) continue;
        const demo = representativeDemo(concepts.find(concept => concept.id === skill.id), skill.effect, context);
        const onset = demo?.program.findIndex(frame => Object.keys(frame).length);
        if (!(onset >= 0)) continue;
        return { skill, demo, frames: [...demo.program.slice(onset, onset + REPLAY_TICKS),
            ...Array.from({ length: SETTLE_TICKS }, () => ({}))] };
    }
    return { skill: null, demo: null, frames: Array.from({ length: SETTLE_TICKS }, () => ({})) };
}

export async function createAutoportingParkour({ body, rootDir, agentName, requestId, onFailure, signal,
    readSpatial = readSpatialLive }) {
    const monitorFile = parkourMonitorPath(rootDir, agentName);
    const logDirectory = path.dirname(monitorFile);
    const agent = path.join(rootDir, 'bots', agentName);
    const longTerm = path.join(agent, 'long-term-memory');
    const config = (await readJson(path.join(longTerm, 'parkour-v1.json'))) ?? {};
    const library = await readJson(path.join(longTerm, 'action-concepts.json'));
    if (library?.schema !== 'andy_action_concepts_v1') throw new Error('PARKOUR requires the Action Concepts library.');
    const concepts = library.concepts;
    const skills = actionSkills(concepts);
    if (!skills.some(skill => skill.evidence.some(row => row.context === 'Grounded' && row.playable))) {
        throw new Error('PARKOUR requires a playable grounded demonstration in Skill Dotter.');
    }
    const actionIds = skills.map(skill => skill.id).sort();
    const names = Object.fromEntries(skills.map(({ id, name }) => [id, name]));
    const journal = path.join(logDirectory, `parkour_${requestId}.jsonl`);
    const local = new AbortController();
    const runSignal = signal ? AbortSignal.any([signal, local.signal]) : local.signal;
    // Let the analyzer warm up while search runs, but catch an outdated route before BODY moves.
    await readSpatial(runSignal);
    runSignal.throwIfAborted();
    await mkdir(logDirectory, { recursive: true });
    let planner, modelFile, restoredUpdates = 0, channels, decision;
    const poses = [], motors = [];
    let queue = Promise.resolve(), failed = false, closed = false, current = null, completed = null;
    async function log(event, { reading, ...data }) {
        const time = Date.now();
        await appendFile(journal, JSON.stringify({ time, event, ...data, reading }) + '\n', { mode: 0o600 });
        await replaceJson(monitorFile, { schema: PARKOUR_V1, requestId, journal: path.basename(journal),
            state: event, time, current, completed, ...data });
    }
    await log('searching', { actionNames: names });

    function capture(sample) {
        if (sample.request_id !== requestId || failed || closed || !validState(sample)
            || !Number.isSafeInteger(sample.client_tick)) return;
        const tick = sample.client_tick;
        if (tick <= (poses.at(-1)?.tick ?? -1)) return;
        const { x, y, z, yaw, pitch, on_ground, motor } = sample;
        poses.push({ tick, x, y, z, yaw, pitch, on_ground });
        motors.push({ tick, ...motorState(motor ?? {}) });
        if (poses.length > timelineLimit) { poses.shift(); motors.shift(); }
    }

    async function observeSensors(request) {
        const until = request.requested_at_ms + 3400;
        do {
            runSignal.throwIfAborted();
            const [terrain, graph] = await Promise.all([
                body.perception.terrainRays.requestLatest({ timeoutMs: 950 }), readSpatial(runSignal),
            ]);
            const live = body.perception.latest();
            const pose = live.snapshot;
            const view = pose?.environment_perception?.view;
            const same = source => source && source.player_uuid === pose.player_uuid && source.dimension === pose.dimension;
            if (live.available && terrain.available && validState(pose) && pose.on_ground && view?.valid
                && same(terrain.snapshot) && same(graph) && graph.context_id === pose.context_id
                && Math.abs(graph.observed_at_ms - view.observed_at_ms) <= 750
                && Math.abs(terrain.snapshot.observed_at_ms - view.observed_at_ms) <= 750) {
                return { pose, view, terrain: terrain.snapshot, graph };
            }
            await delay(100, undefined, { signal: runSignal });
        } while (Date.now() < until);
        throw new Error('PARKOUR needs fresh Live graph, eye, and terrain samples from the current BODY.');
    }

    async function decide(request) {
        if (Date.now() >= request.requested_at_ms + 3400) throw new Error('PARKOUR decision expired.');
        const { pose, view, terrain, graph } = await observeSensors(request);
        if (!planner) {
            channels = spatialChannels(graph.channels);
            const key = createHash('sha256').update(JSON.stringify([channels, actionIds])).digest('hex').slice(0, 16);
            modelFile = path.join(longTerm, `parkour-v1-${key}.json`);
            const checkpoint = await readJson(modelFile);
            restoredUpdates = checkpoint?.updates ?? 0;
            planner = createParkourPlanner({ channels, actionIds, checkpoint,
                rewardWeights: config.rewardWeights, training: config.training !== false });
        }
        const last = poses.at(-1)?.tick;
        const temporal = last == null ? null : analyzeTimeline(poses, motors, last - MAX_WINDOW_TICKS, last);
        const timeline = temporal?.coverage >= .8 ? temporal : null;
        const activations = timeline ? actionActivations(timeline, concepts) : {};
        const actions = Object.fromEntries(actionIds.map(id => [id,
            Math.max(0, ...(activations[id] ?? []).filter(span => span.to >= last - 8).map(span => span.score))]));
        const attention = localizedConcepts(pose, body.perception.history());
        const spatial = spatialGrid(pose, terrain, view, graph.cells, channels, attention);
        planner.setGoal(request.target);
        const wanting = planner.decide({ pose, spatial, timeline, actions });
        const { skill, demo, frames } = dotParkourWanting(concepts, skills, wanting, pose.on_ground);
        const { motion, ...lanes } = timeline ?? {};
        current = {
            step: request.step, target: request.target,
            spatial: { ...spatial, width: GRID_WIDTH, channels }, actionNames: names, actions,
            timeline: timeline ? lanes : null, actionLanes: activations,
            wanting, critic: planner.diagnostics(), dimensions: planner.dimensions,
            selected: skill && { ...skill, demoId: demo.id, demoEffect: demo.effect, replayTicks: frames.length },
            start: { x: pose.x, y: pose.y, z: pose.z, yaw: pose.yaw, pitch: pose.pitch,
                onGround: pose.on_ground, health: pose.health, fallDistance: pose.fall_distance,
                velocity: [pose.velocity_x, pose.velocity_y, pose.velocity_z],
                horizontalCollision: pose.horizontal_collision, verticalCollision: pose.vertical_collision,
                touchingWater: pose.touching_water, submerged: pose.submerged_in_water },
        };
        decision = current;
        await log('wanting', { reading: current });
        runSignal.throwIfAborted();
        await body.request('task.autoporting_parkour_step', { request_id: requestId, step: request.step,
            id: randomUUID(), on_ground: pose.on_ground, frames });
    }

    async function outcome(result) {
        if (decision?.step !== result.step) return;
        const played = (result.motors ?? []).map(row => ({ tick: row.tick, owner: row.owner, ...motorState(row) }));
        const actualPoses = result.poses ?? [];
        const actual = analyzeTimeline(actualPoses, played, 0, result.ticks);
        const reached = result.reason === 'target_reached' && result.state === 'completed';
        const valid = actual?.coverage >= .9 && played.length === result.ticks && played.every(row => row.owner === 'REPLAY')
            && ['completed', 'safety', 'physical_failure'].includes(result.state);
        const failed = result.state !== 'completed' || !decision.selected;
        const reward = valid ? rewardComponents(actualPoses, played, { reached, failed, ticks: result.ticks }) : null;
        planner.observe({ valid, terminal: reached || failed && result.state !== 'completed', reward, ticks: result.ticks });
        current = { ...decision, outcome: { state: result.state, reason: result.reason, reached, valid,
            ticks: result.ticks, actual: actual?.effect ?? null, poses: actualPoses, applied: played,
            physicalLanes: actual?.physical, keyLanes: actual?.motor }, reward };
        decision = null;
        completed = current;
        await log('outcome', { reading: current });
    }

    function enqueue(handler) {
        return payload => {
            if (closed || failed || payload.request_id !== requestId) return;
            queue = queue.then(async () => {
                if (runSignal.aborted || failed) return;
                await handler(payload);
            }).catch(error => {
                if (!runSignal.aborted) {
                    failed = true;
                    onFailure(Object.assign(new Error(error.message, { cause: error }), { code: 'PARKOUR_RUNTIME_FAILED' }));
                }
            });
        };
    }
    const onDecision = enqueue(decide), onOutcome = enqueue(outcome);
    body.on('parkour.decision', onDecision);
    body.on('parkour.outcome', onOutcome);
    body.on('parkour.timeline', capture);
    return async reason => {
        closed = true;
        body.off('parkour.decision', onDecision);
        body.off('parkour.outcome', onOutcome);
        body.off('parkour.timeline', capture);
        // BODY emits its final outcome before task.status. Drain it before checkpointing.
        try {
            await queue;
            planner?.end();
            const checkpoint = planner?.checkpoint();
            if (checkpoint?.updates > restoredUpdates) await replaceJson(modelFile, checkpoint);
            await log('finished', { reason, updates: checkpoint?.updates ?? 0 });
        } finally {
            local.abort();
        }
    };
}
