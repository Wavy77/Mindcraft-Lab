import { detectBlobs } from './blob_detector.js';
import { describeLearningEdits, isMissingLearningJournal, learningCategory, learningJournalIds, readLearningJournal, skillKey } from './learning_archive.js';

const axes = ['x', 'y', 'z'];
const MAX_STEPS = 24;
const MAX_OFFSET = 12;
const closeFaces = {
    up: { x: 0, y: 1, z: 0 }, down: { x: 0, y: -1, z: 0 }, east: { x: 1, y: 0, z: 0 },
    west: { x: -1, y: 0, z: 0 }, south: { x: 0, y: 0, z: 1 }, north: { x: 0, y: 0, z: -1 },
};
const key = p => axes.map(axis => p[axis]).join(',');
const point = p => p && axes.every(axis => Number.isInteger(p[axis]));
const subtract = (p, q) => ({ x: p.x - q.x, y: p.y - q.y, z: p.z - q.z });
const add = (p, q) => ({ x: p.x + q.x, y: p.y + q.y, z: p.z + q.z });
const gap = (p, q) => Math.abs(p.x - q.x) + Math.abs(p.y - q.y) + Math.abs(p.z - q.z);
const same = (p, q) => point(p) && point(q) && key(p) === key(q);
const blockId = value => typeof value === 'string' && /^minecraft:[a-z0-9_]+$/.test(value);
const isAir = block => ['minecraft:air', 'minecraft:cave_air', 'minecraft:void_air'].includes(block);
const spans = cells => axes.filter(axis => new Set(cells.map(cell => cell[axis])).size > 1).join('');
const layout = cells => spans(cells).replace(/[xz]/g, 'h').split('').sort().join('');

function rotate(p, turns) {
    switch (turns) {
        case 1: return { x: -p.z, y: p.y, z: p.x };
        case 2: return { x: -p.x, y: p.y, z: -p.z };
        case 3: return { x: p.z, y: p.y, z: -p.x };
        default: return p;
    }
}

function rotateFace(face, turns) {
    return closeFaces[face]
        ? Object.keys(closeFaces).find(name => same(closeFaces[name], rotate(closeFaces[face], turns)))
        : undefined;
}

function observedComponent(data, target) {
    const component = data.graph?.nodes.find(node => node.id === data.feature?.id);
    return component?.worldCells?.some(cell => same(cell, target)) ? component : null;
}

function asExample(rows, outcomes) {
    if (rows.at(-1)?.type !== 'session.ended' || rows.some((row, i) => row.sequence !== i + 1)
        || outcomes.length === 0 || outcomes.length > MAX_STEPS) return null;
    const first = outcomes[0].data;
    const anchor = first.action === 'place_block' ? first.clicked_block : first.result_coord;
    if (!point(anchor)) return null;
    const object = observedComponent(first, anchor);
    if (!object || !blockId(object.blockId)) return null;
    const steps = [];
    const structure = new Set(object.worldCells.map(key));
    for (const { data } of outcomes) {
        const placing = data.action === 'place_block';
        const target = placing ? data.clicked_block : data.result_coord;
        if ((!placing && data.action !== 'break_block') || !point(target) || !point(data.result_coord)
            || gap(target, anchor) > MAX_OFFSET || gap(data.result_coord, anchor) > MAX_OFFSET
            || data.association !== 'matched' || !['server_observed', 'client_observed'].includes(data.confirmation)) return null;
        const component = observedComponent(data, target);
        if (!component || !blockId(component.blockId)) return null;
        if (placing) {
            if (!closeFaces[data.clicked_face] || !same(data.result_coord, add(target, closeFaces[data.clicked_face]))
                || !isAir(data.previous_block) || !blockId(data.item) || !blockId(data.result_block) || isAir(data.result_block)) return null;
        } else if (!isAir(data.result_block) || component.blockId !== data.previous_block) return null;
        // Retain prior evidence even after an edit splits the object in the live frame.
        const columnContinuation = object.kind === 'edge' && spans(object.worldCells) === 'y'
            && component.blockId === object.blockId && target.x === anchor.x && target.z === anchor.z;
        if (!columnContinuation && !component.worldCells.some(cell => structure.has(key(cell)))) return null;
        for (const cell of component.worldCells) structure.add(key(cell));
        if (placing) structure.add(key(data.result_coord));
        steps.push({ action: data.action, target: subtract(target, anchor), dest: subtract(data.result_coord, anchor),
            material: component.blockId, result: data.result_block, item: data.item, face: data.clicked_face, kind: component.kind,
            distance: data.relative_hit?.distance });
    }
    const neighborCells = first.graph.nodes.filter(node => node.id !== object.id).flatMap(node =>
        node.worldCells.filter(cell => gap(cell, anchor) <= 5).map(cell => ({ ...subtract(cell, anchor), block: node.blockId })));
    return {
        header: rows[0], material: object.blockId, kind: object.kind, layout: layout(object.worldCells),
        rootCells: object.worldCells.map(cell => subtract(cell, anchor)), neighbors: neighborCells, steps,
    };
}

export async function readMimicSkills(directory) {
    const groups = new Map();
    const ids = await learningJournalIds(directory);
    for (const id of ids) {
        const rows = await readLearningJournal(directory, id).catch(error => {
            if (isMissingLearningJournal(error)) return [];
            throw error;
        });
        const header = rows[0];
        if (header?.type !== 'session.started' || header.session_id !== id) continue;
        const category = learningCategory(header);
        const groupId = category ? `skill:${skillKey(category)}` : `demo:${id}`;
        const outcomes = rows.filter(row => row.type === 'action.outcome').sort((a, b) =>
            a.data.changed_tick - b.data.changed_tick || a.sequence - b.sequence);
        const example = asExample(rows, outcomes);
        const group = groups.get(groupId) ?? { id: groupId, name: category ?? header.name, named: Boolean(category), demos: [], examples: [] };
        group.demos.push({ id, name: header.name, startedAt: header.wall_time_ms, actions: outcomes.length,
            usable: Boolean(example), complete: rows.at(-1)?.type === 'session.ended', edits: describeLearningEdits(rows) });
        if (example) group.examples.push(example);
        groups.set(groupId, group);
    }
    return [...groups.values()].map(group => {
        group.demos.sort((a, b) => b.startedAt - a.startedAt);
        group.examples.sort((a, b) => b.header.wall_time_ms - a.header.wall_time_ms);
        return group;
    }).sort((a, b) => b.demos[0].startedAt - a.demos[0].startedAt);
}

export const publicSkill = ({ examples, ...group }) => ({ ...group, usable: examples.length });
export const findMimicSkill = (groups, id) => groups.find(group => group.id === id || group.named && skillKey(group.name) === skillKey(id));

function variantKey(example) {
    const patterns = [0,1,2,3].map(turns => example.steps.map(step => {
        const p = rotate(step.target, turns);
        const q = rotate(subtract(step.dest, step.target), turns);
        return [step.action, step.material, step.result, Math.sign(p.x), Math.sign(p.y), Math.sign(p.z), key(q)].join(':');
    }).join('|'));
    return `${example.material}:${example.kind}:${example.layout}:${patterns.sort()[0]}`;
}

function alignedTurns(reference, other) {
    const loss = turns => reference.steps.reduce((score, step, i) =>
        score + gap(step.target, rotate(other.steps[i].target, turns))
        + gap(step.dest, rotate(other.steps[i].dest, turns)), 0)
        + reference.rootCells.filter(cell => !other.rootCells.some(otherCell => same(cell, rotate(otherCell, turns)))).length / 4;
    return [0,1,2,3].sort((a, b) => loss(a) - loss(b))[0];
}

export function mimicVariants(skill) {
    const groups = new Map();
    for (const example of skill.examples) {
        const k = variantKey(example);
        if (!groups.has(k)) groups.set(k, []);
        groups.get(k).push(example);
    }
    return [...groups.values()].map(examples => {
        const reference = examples[0];
        const aligned = examples.map(example => {
            const turns = alignedTurns(reference, example);
            return { ...example, rootCells: example.rootCells.map(p => rotate(p, turns)),
                neighbors: example.neighbors.map(p => ({ ...rotate(p, turns), block: p.block })),
                steps: example.steps.map(step => ({ ...step, target: rotate(step.target, turns),
                    dest: rotate(step.dest, turns), face: rotateFace(step.face, turns) })) };
        });
        return { reference, examples: aligned };
    });
}

const mean = values => values.reduce((sum, value) => sum + value, 0) / values.length;
const boundLoss = value => Math.min(3, value);

export function mimicCandidates(skill, observation) {
    const cells = detectBlobs(observation.view);
    const indexed = new Map(cells.flatMap(node => node.worldCells.map(cell => [key(cell), node.blockId])));
    const observed = new Map((observation.view.blocks ?? []).map(block => [key(block), block]));
    const hasContext = point(observation.crosshair);
    const picked = hasContext && cells.find(node => node.worldCells.some(cell => same(cell, observation.crosshair)));
    const candidates = [];
    for (const [variantIndex, variant] of mimicVariants(skill).entries()) {
        const matches = cells.filter(node => node.blockId === variant.reference.material
            && (variant.reference.kind === 'block' || node.kind !== 'block'));
        for (const node of matches) for (const anchor of node.worldCells) for (const turns of [0,1,2,3]) {
            if (observation.lockedTarget && !same(anchor, observation.lockedTarget)) continue;
            const oriented = variant.reference.rootCells.map(cell => rotate(cell, turns));
            if (spans(oriented).includes('y') && node.sizeXYZ.y < 2) continue;
            const first = variant.reference.steps[0];
            let attachmentLoss = 0;
            if (first.action === 'place_block') {
                if (indexed.has(key(add(anchor, rotate(first.dest, turns))))) continue;
                const face = observed.get(key(anchor))?.face;
                if (face && rotateFace(first.face, turns) !== face) attachmentLoss = 0.25;
            }
            const score = mean(variant.examples.map(example => {
                const expected = example.rootCells.map(cell => rotate(cell, turns));
                const missing = expected.filter(offset => indexed.get(key(add(anchor, offset))) !== example.material).length / expected.length;
                const neighbors = example.neighbors.map(cell => ({ ...rotate(cell, turns), block: cell.block }));
                const context = neighbors.length ? neighbors.filter(offset => indexed.get(key(add(anchor, offset))) === offset.block).length / neighbors.length : 0;
                const originHeight = node.worldCells.length === 1 ? 0 : anchor.y - Math.min(...node.worldCells.map(c => c.y));
                const exampleHeight = -Math.min(...expected.map(c => c.y));
                return 2 * missing + 0.35 * boundLoss(Math.abs(originHeight - exampleHeight)) - 0.3 * context;
            })) + attachmentLoss + (picked?.id === node.id
                ? -0.9 + Math.min(0.6, gap(anchor, observation.crosshair) * 0.2) : 0)
                + (point(observation.eyeBlock) ? Math.min(0.2, gap(anchor, observation.eyeBlock) * .02) : 0);
            candidates.push({ variant, variantIndex, turns, anchor, node, score });
        }
    }
    candidates.sort((a, b) => a.score - b.score || b.variant.examples.length - a.variant.examples.length);
    // Equivalent rotations of a vertical target should not make the target appear ambiguous.
    const distinct = new Map();
    for (const candidate of candidates) {
        const k = key(candidate.anchor) + '|' + candidate.variantIndex;
        if (!distinct.has(k)) distinct.set(k, candidate);
    }
    return [...distinct.values()];
}

export function selectMimicTarget(skill, observation) {
    const [first, second] = mimicCandidates(skill, observation);
    if (!first || first.score > 1.4) throw new Error('No similar visible structure. Look toward a matching object.');
    if (second && second.score - first.score < 0.16 && !same(first.anchor, second.anchor)) {
        throw new Error('Several targets fit this skill. Aim at the intended structure and preview again.');
    }
    return first;
}

export function stepCandidates(binding, index) {
    const patterns = binding.variant.examples.map(example => example.steps[index]);
    const byCoordinate = new Map();
    for (const pattern of patterns) {
        const target = add(binding.anchor, rotate(pattern.target, binding.turns));
        const dest = add(binding.anchor, rotate(pattern.dest, binding.turns));
        const loss = mean(patterns.map(other => boundLoss(gap(other.target, pattern.target)) + boundLoss(gap(other.dest, pattern.dest))));
        const k = key(target) + '|' + key(dest);
        if (byCoordinate.has(k)) continue;
        byCoordinate.set(k, { ...pattern, target, dest, face: rotateFace(pattern.face, binding.turns), loss });
    }
    return [...byCoordinate.values()].sort((a, b) => a.loss - b.loss);
}
