import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { actionActivations, analyzeTimeline, EFFECT_AXES, egocentric, FEATURE_GROUPS, MAX_WINDOW_TICKS, MOTOR_KEYS,
    phaseSignature, temporalMotifs } from '../../src/native/action_concepts/temporal.js';
import { actionSkills, motorProgram, rankSkills, representativeDemo } from '../../src/native/action_concepts/skill_dotter.js';
import { createActionJournals } from './action-journals.js';

const SCHEMA = 'andy_action_concepts_v1';
const fault = (status, message) => Object.assign(new Error(message), { status });
const publicSample = ({ program, physical, motor, signature, ...sample }) => ({
    ...sample, playable: Boolean(program),
});
const numberOr = (value, fallback) => typeof value === 'number' && Number.isFinite(value) ? value : fallback;
const physicalFeatures = new Set(Object.values(FEATURE_GROUPS).flatMap(Object.keys));

export function createActionConcepts({ file, shortTermDirectory, playback, now = Date.now }) {
    const journals = createActionJournals(shortTermDirectory);
    const captures = new Map();
    let loaded, writes = Promise.resolve();
    const load = () => loaded ??= readFile(file, 'utf8').then(text => {
        const saved = JSON.parse(text);
        if (saved.schema !== SCHEMA || !Array.isArray(saved.concepts)) throw new Error('Invalid Action Concepts library.');
        return saved;
    }).catch(error => {
        if (error.code === 'ENOENT') return { schema: SCHEMA, concepts: [], wanting: null };
        loaded = undefined;
        throw error;
    });

    function update(change) {
        const task = writes.then(async () => {
            const next = structuredClone(await load());
            const result = await change(next);
            const temporary = `${file}.${randomUUID()}.tmp`;
            await mkdir(path.dirname(file), { recursive: true });
            try {
                await writeFile(temporary, JSON.stringify(next) + '\n', { mode: 0o600 });
                await rename(temporary, file);
            } finally { await rm(temporary, { force: true }); }
            loaded = Promise.resolve(next);
            return result;
        });
        writes = task.catch(() => {});
        return task;
    }

    function conceptById(state, id) {
        const concept = state.concepts.find(item => item.id === id);
        if (!concept) throw fault(404, 'Choose an action concept.');
        return concept;
    }

    async function catalog() {
        const state = await load();
        const skills = actionSkills(state.concepts);
        return { concepts: state.concepts.map(concept => ({ ...concept, samples: concept.samples.map(publicSample) })),
            skills, wanting: state.wanting, ranking: rankSkills(skills, state.wanting?.effects ?? {}, state.wanting?.context),
            playback: playback?.status() };
    }

    async function patternLabels() {
        const { concepts } = await load();
        return Object.fromEntries(concepts.flatMap(({ id, name, patterns }) =>
            (patterns ?? []).map(pattern => [pattern, { id, name }])));
    }

    async function timeline(input) {
        const id = input.recording ?? (await journals.list())[0];
        if (!id) return { recording: null };
        const journal = await journals.read(id);
        const limit = journal.poses.at(-1)?.tick ?? journal.header.tick;
        const base = journal.header.tick;
        const lastInput = journal.ended && !input.live
            ? journal.motors.findLast(event => event.keys.length || event.dx || event.dy) : null;
        const defaultEnd = lastInput ? Math.min(limit, lastInput.tick + 60) : limit;
        const end = Math.min(limit, Math.max(base, Math.round(numberOr(input.to, defaultEnd))));
        const start = Math.min(end, Math.max(base, end - MAX_WINDOW_TICKS, Math.round(numberOr(input.from, end - 400))));
        const analysis = analyzeTimeline(journal.poses, journal.motors, start, end);
        const meta = { recording: id, base, limit, start, end, dense: journal.dense ?? false, ended: Boolean(journal.ended),
            dimension: journal.header.dimension };
        if (!analysis) return meta;
        const { motion, ...view } = analysis;
        const { concepts } = await load();
        const attempts = {};
        for (const concept of concepts) {
            if (!concept.keys.length) continue;
            const byTick = motion.map(frame => concept.keys.every(key => key === 'look'
                ? Boolean(frame.dx || frame.dy) : frame.keys.includes(key)));
            const spans = [];
            byTick.forEach((active, offset) => {
                if (!active) return;
                const from = analysis.from + offset;
                if (spans.at(-1)?.to === from) spans.at(-1).to++;
                else spans.push({ from, to: from + 1 });
            });
            if (spans.length) attempts[concept.id] = spans;
        }
        const motifs = temporalMotifs(analysis.physical).filter(motif => motif.count > 1)
            .sort((a, b) => b.count - a.count || b.parts.length - a.parts.length || a.key.localeCompare(b.key)).slice(0, 18);
        return { ...meta, ...view, attempts, motifs, patternLabels: await patternLabels(), activations: actionActivations(analysis, concepts) };
    }

    async function clip({ recording, from, to }) {
        const journal = await journals.read(recording);
        if (!Number.isSafeInteger(from) || !Number.isSafeInteger(to) || to - from < 4 || to - from > MAX_WINDOW_TICKS
            || from < journal.header.tick || to > (journal.poses.at(-1)?.tick ?? -1)) {
            throw fault(400, 'Select a recorded range from 0.2 to 30 seconds.');
        }
        const result = analyzeTimeline(journal.poses, journal.motors, from, to);
        if (!result || result.to - result.from < 4 || result.coverage < .9) throw fault(422, 'Choose a segment with continuous proprioception.');
        return { ...result, initial: { ...result.initial, dimension: journal.header.dimension } };
    }

    function arm() {
        const startedAt = now();
        for (const [id, started] of captures) if (startedAt - started > 120_000) captures.delete(id);
        if (captures.size >= 16) throw fault(409, 'Too many open sample captures.');
        const token = randomUUID();
        captures.set(token, startedAt);
        return { token };
    }

    async function stop(token) {
        const fromTime = captures.get(token);
        if (fromTime === undefined) throw fault(404, 'Start a sample capture first.');
        const endTime = now();
        if (endTime - fromTime > 120_000) {
            captures.delete(token);
            throw fault(409, 'This capture expired. Record a shorter sample.');
        }
        const matches = [];
        // The newest journals cover this short capture. A file that started
        // after the stop marker cannot contribute any body samples.
        for (const recording of (await journals.list()).slice(0, 16)) {
            const journal = await journals.read(recording);
            const first = journal.poses.find(pose => pose.time >= fromTime && pose.time <= endTime);
            const last = journal.poses.findLast(pose => pose.time >= fromTime && pose.time <= endTime);
            if (first && last.tick > first.tick) matches.push({ recording, from: first.tick, to: last.tick });
            if (journal.header.started < fromTime) break;
        }
        if (matches.length > 1) throw fault(422, 'The capture crossed teleop sessions. Select one recording and trim the sample.');
        if (!matches.length) throw fault(422, 'No movement timeline was captured. Enter teleop and perform the action.');
        const result = matches[0];
        result.trimmed = result.to - result.from > MAX_WINDOW_TICKS;
        result.from = Math.max(result.from, result.to - MAX_WINDOW_TICKS);
        captures.delete(token);
        return result;
    }

    async function change(input) {
        if (input.op === 'arm') return arm();
        if (input.op === 'finish') return stop(input.token);
        if (input.op === 'cancel-capture') return { cancelled: captures.delete(input.token) };
        if (input.op === 'run' || input.op === 'stop-run') {
            if (!playback) throw fault(503, 'Action playback is unavailable.');
            if (input.op === 'stop-run') return playback.stop();
            const state = await load();
            const ranked = rankSkills(actionSkills(state.concepts), state.wanting?.effects ?? {}, state.wanting?.context);
            const skill = ranked.find(item => item.id === input.id && item.score > 0 && item.playable);
            if (!skill || input.wanting !== state.wanting?.id) throw fault(409, 'Rank the current Wanting Stream before running a skill.');
            const demo = representativeDemo(conceptById(state, skill.id), skill.effect, skill.context);
            if (!demo) throw fault(409, 'This skill has no supported motor demonstration for that starting context.');
            return playback.start({ name: skill.name, program: demo.program, onGround: demo.initial.onGround, expected: demo.effect });
        }
        if (input.op === 'create') {
            return update(state => {
                const name = typeof input.name === 'string' ? input.name.trim() : '';
                if (!name || name.length > 48) throw fault(400, 'Enter a concept name up to 48 characters.');
                if (state.concepts.some(concept => concept.name.toLowerCase() === name.toLowerCase())) {
                    throw fault(409, 'An action concept already uses that name.');
                }
                if (state.concepts.length >= 64) throw fault(409, 'This library already has 64 action concepts.');
                const concept = { id: randomUUID(), name, keys: [], excludes: [], samples: [] };
                state.concepts.push(concept);
                return concept;
            });
        }
        if (input.op === 'wanting') {
            let effects = input.effects, source = 'manual';
            if (input.target) {
                const recording = input.recording ?? (await journals.list())[0];
                const journal = await journals.read(recording);
                const pose = input.tick === undefined ? journal.poses.at(-1) : journal.poses.findLast(pose => pose.tick <= input.tick);
                if (!pose || !['x', 'y', 'z'].every(key => Number.isFinite(input.target[key]))) {
                    throw fault(400, 'Choose a recorded pose and a finite world target.');
                }
                effects = { ...egocentric(input.target.x - pose.x, input.target.z - pose.z, pose.yaw),
                    elevation: input.target.y - pose.y };
                source = 'world_target';
            }
            if (!effects || typeof effects !== 'object' || Array.isArray(effects)
                || Object.entries(effects).some(([id, value]) => !EFFECT_AXES.some(axis => axis.id === id)
                    || !Number.isFinite(value) || Math.abs(value) > 1e7 || (['rise', 'fall'].includes(id) && value < 0))) {
                throw fault(400, 'Enter finite desired effects and nonnegative peak rise and drop.');
            }
            const { context } = input;
            if (!['Grounded', 'Airborne', 'All starts'].includes(context)) throw fault(400, 'Choose a starting context.');
            return update(state => {
                state.wanting = { id: randomUUID(), updatedAt: now(), source, effects, context };
                return state.wanting;
            });
        }
        const sample = input.op === 'sample' ? await clip(input) : null;
        return update(state => {
            const concept = conceptById(state, input.id);
            switch (input.op) {
                case 'structure':
                    if (!Array.isArray(input.keys) || input.keys.some(key => !Object.hasOwn(MOTOR_KEYS, key))) {
                        throw fault(400, 'Choose keys from the motor history.');
                    }
                    concept.keys = [...new Set(input.keys)];
                    break;
                case 'pattern-label': {
                    const pattern = input.pattern;
                    const parts = typeof pattern === 'string' ? pattern.split(/[=~>]/) : [];
                    if (parts.length < 2 || parts.length > 3 || !parts.every(part => physicalFeatures.has(part))
                        || typeof input.enabled !== 'boolean') throw fault(400, 'Choose a recurring motion pattern.');
                    if (!input.enabled && !concept.patterns?.includes(pattern)) break;
                    for (const entry of state.concepts) {
                        if (entry.patterns?.includes(pattern)) entry.patterns = entry.patterns.filter(key => key !== pattern);
                    }
                    if (input.enabled) concept.patterns = [...(concept.patterns ?? []), pattern];
                    break;
                }
                case 'constraint': {
                    const other = conceptById(state, input.other);
                    if (other === concept || typeof input.enabled !== 'boolean') throw fault(400, 'Choose two different concepts.');
                    for (const [a, b] of [[concept, other], [other, concept]]) {
                        a.excludes = a.excludes.filter(id => id !== b.id);
                        if (input.enabled) a.excludes.push(b.id);
                    }
                    break;
                }
                case 'sample': {
                    if (!['positive', 'negative'].includes(input.label)) throw fault(400, 'Choose positive or negative.');
                    const { motion, ...analysis } = sample;
                    const existing = concept.samples.find(item => item.recording === input.recording
                        && item.from === analysis.from && item.to === analysis.to);
                    if (input.label === 'positive' && !Object.keys(analysis.physical).length) {
                        throw fault(422, 'A positive sample needs a measured temporal feature.');
                    }
                    if (existing) { existing.label = input.label; break; }
                    if (concept.samples.length >= 64) throw fault(409, 'Remove an older sample before adding another.');
                    concept.samples.push({ ...analysis, id: randomUUID(), recording: input.recording, label: input.label,
                        signature: phaseSignature(analysis.physical, analysis.from, analysis.to), program: motorProgram(motion) });
                    break;
                }
                case 'remove-sample':
                    concept.samples = concept.samples.filter(item => item.id !== input.sample);
                    break;
                default: throw fault(400, 'Unknown Action Concepts operation.');
            }
            return { id: concept.id };
        });
    }

    async function readSample(conceptId, sampleId) {
        const { samples } = conceptById(await load(), conceptId);
        const sample = samples.find(item => item.id === sampleId);
        if (!sample) throw fault(404, 'This action sample is unavailable.');
        return { ...publicSample(sample), physical: sample.physical, motor: sample.motor };
    }

    return { catalog, change, timeline, readSample, patternLabels, recordings: journals.list };
}
