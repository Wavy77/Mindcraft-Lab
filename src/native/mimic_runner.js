import { randomUUID } from 'node:crypto';
import { learningJournalIds } from './learning_archive.js';
import { detectBlobs } from './blob_detector.js';
import { findMimicSkill, readMimicSkills, selectMimicTarget, stepCandidates } from './mimic_patterns.js';

const PREVIEW_MS = 120_000;
const key = ({ x, y, z }) => `${x},${y},${z}`;
const same = (a, b) => a != null && b != null && key(a) === key(b);
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

async function observeBody(body, options = {}) {
    const id = randomUUID();
    let timeout, listener;
    const response = new Promise((resolve, reject) => {
        listener = value => { if (value.request_id === id) resolve(value); };
        body.on('mimic.observation', listener);
        timeout = setTimeout(() => reject(new Error('Andy did not return a fresh view.')), 2500);
        timeout.unref?.();
    });
    try {
        const [observation] = await Promise.all([response, body.request('mimic.observe', { request_id: id, ...options })]);
        return observation;
    } catch (error) {
        if (error.code === 'UNKNOWN_COMMAND') throw new Error('Reload Andy BODY to use Mimic.');
        throw error;
    } finally {
        clearTimeout(timeout);
        body.off('mimic.observation', listener);
    }
}

function ensureObservation(observation, world, execute = false) {
    if (!observation.ready || !observation.view?.valid) throw new Error('Andy needs a clear game view in a loaded world.');
    if (world && observation.world_session_id !== world) throw new Error('Andy changed worlds. Preview the skill again.');
    if (execute && observation.teleop) throw new Error('Release Minecraft teleop before starting Mimic.');
}

function visibleTarget(observation, step) {
    return observation.view.blocks?.find(block => same(block, step.target) && block.block === step.material);
}

function gridPreview(view, cells, target) {
    const members = new Set(cells.map(key));
    return view.rays.map(ray => ({
        index: ray.view_cell_id ?? ray.row * view.grid_width + ray.column,
        selected: ray.block != null && members.has(key(ray.block)),
        target: same(target, ray.block),
        hit: ray.type === 'block',
    }));
}

export function createMimicRunner({ directory, body, executeProgram,
    observe = options => observeBody(body, options), now = Date.now } = {}) {
    const previews = new Map();

    async function prepare(skillId) {
        if (typeof skillId !== 'string' || !skillId.trim() || skillId.length > 120) throw new Error('Choose a learned skill.');
        const skill = findMimicSkill(await readMimicSkills(directory), skillId);
        if (!skill?.examples.length) throw new Error('This skill needs a completed demonstration with linked block actions.');
        const observation = await observe({});
        ensureObservation(observation);
        const binding = selectMimicTarget(skill, observation);
        const [step] = stepCandidates(binding, 0);
        const session = { skill, binding, observation, step, world: observation.world_session_id, at: now() };
        return session;
    }

    async function preview(skillId) {
        const session = await prepare(skillId);
        const { skill, binding, observation, step } = session;
        for (const [id, value] of previews) if (now() - value.at > PREVIEW_MS) previews.delete(id);
        if (previews.size >= 16) previews.delete(previews.keys().next().value);
        const token = randomUUID();
        previews.set(token, session);
        return {
            token, id: skill.id, name: skill.name, teleop: observation.teleop,
            dimension: observation.dimension, examples: binding.variant.examples.length,
            total: binding.variant.reference.steps.length,
            target: step.target, destination: step.dest, action: step.action,
            material: step.material, feature: binding.node.kind,
            gridWidth: observation.view.grid_width, grid: gridPreview(observation.view, binding.node.worldCells, step.target),
        };
    }

    async function selectStep(session, index, changed, signal) {
        const options = stepCandidates(session.binding, index);
        const eligible = [];
        for (const step of options) {
            signal?.throwIfAborted();
            if (index === 0 && (!same(step.target, session.step.target) || !same(step.dest, session.step.dest))) continue;
            const edited = changed.get(key(step.target));
            if (edited && edited !== step.material) continue;
            const observation = await observe({ focus: step.target, inspect: step.dest });
            ensureObservation(observation, session.world, true);
            const hit = visibleTarget(observation, step);
            if (!hit) continue;
            if (step.action === 'place_block' && observation.inspected !== 'minecraft:air') continue;
            if (step.action === 'break_block' && observation.inspected !== step.material) continue;
            const distanceLoss = Number.isFinite(step.distance) && Number.isFinite(hit.distance)
                ? Math.min(0.1, Math.abs(step.distance - hit.distance) * .025) : 0;
            eligible.push({ step, score: step.loss + distanceLoss });
        }
        eligible.sort((a, b) => a.score - b.score);
        if (!eligible.length) throw new Error(`Step ${index + 1} paused. The expected block or placement spot is unavailable on this structure.`);
        if (eligible.length > 1 && eligible[1].score - eligible[0].score < 0.15) {
            throw new Error(`Step ${index + 1} paused. Several positions fit the demonstrations equally well.`);
        }
        return eligible[0].step;
    }

    async function requireDemonstrations(session) {
        const saved = new Set(await learningJournalIds(directory));
        if (session.binding.variant.examples.some(example => !saved.has(example.header.session_id))) {
            throw new Error('A demonstration used by this preview was deleted. Preview the skill again.');
        }
    }

    async function run(skillId, token, { signal, onStatus } = {}) {
        let session;
        if (token !== undefined) {
            session = previews.get(token);
            if (!session || session.skill.id !== skillId || now() - session.at > PREVIEW_MS) {
                throw new Error('Preview expired. Preview the skill again.');
            }
        } else session = await prepare(skillId);
        signal?.throwIfAborted();
        await requireDemonstrations(session);
        const initial = await observe({});
        ensureObservation(initial, session.world, true);
        if (!visibleTarget(initial, session.step)) throw new Error('The previewed target moved out of view. Preview the skill again.');
        if (token) previews.delete(token);
        const total = session.binding.variant.reference.steps.length;
        const changed = new Map();
        const completed = [];
        for (let index = 0; index < total; index++) {
            const step = await selectStep(session, index, changed, signal);
            await requireDemonstrations(session);
            signal?.throwIfAborted();
            onStatus?.('mimic.status', { state: 'running', phase: 'interacting', action_index: index + 1,
                action: step.action, target: step.dest, completed: index, total });
            const fields = {
                mimic: true, mimic_target_block: step.material, result_coord: step.dest, result_block: step.result,
                clicked_block: step.target, sprint_forbidden: true,
                ...(step.action === 'break_block'
                    ? { verification: 'exact_air' }
                    : { clicked_face: step.face, item: step.item }),
            };
            const program = { schema: 'motor_program_v1', fail_stop: true, mimic_world_session: session.world,
                actions: [{ index: 0, source_line: 1, source_text: `Mimic step ${index + 1}`, type: step.action, fields }],
                semantic_markers: [] };
            try { await executeProgram(program, { signal, timeoutMs: 18_000 }); }
            catch (error) { throw new Error(`Step ${index + 1} paused. ${error.message}`, { cause: error }); }
            // Give the next server updates a chance to correct a predicted client edit.
            await delay(200);
            signal?.throwIfAborted();
            const result = await observe({ focus: step.target, inspect: step.dest });
            ensureObservation(result, session.world, true);
            const expected = step.action === 'break_block' ? 'minecraft:air' : step.result;
            if (result.inspected !== expected) throw new Error(`Step ${index + 1} paused. The expected block change was not observed.`);
            changed.set(key(step.dest), expected);
            completed.push({ action: step.action, target: step.dest, result: expected });
            onStatus?.('mimic.status', { state: 'running', phase: 'verified', action_index: index + 1,
                action: step.action, target: step.dest, completed: index + 1, total });
        }
        onStatus?.('mimic.status', { state: 'succeeded', phase: 'finished', completed: total, total });
        return { skill: session.skill.name, examples: session.binding.variant.examples.map(example => example.header.session_id),
            anchor: session.binding.anchor, completed };
    }

    return { preview, run };
}
