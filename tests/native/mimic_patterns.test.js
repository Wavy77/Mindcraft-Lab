import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { readMimicSkills, selectMimicTarget, stepCandidates } from '../../src/native/mimic_patterns.js';
import { listDeletedLearning, moveLearningJournal, readLearningJournal } from '../../src/native/learning_archive.js';
import { createMimicRunner } from '../../src/native/mimic_runner.js';

const oak = 'minecraft:oak_log';
const air = 'minecraft:air';
const position = (x, y, z = 0) => ({ x, y, z });
const idFor = n => `11111111-1111-4111-8111-${String(n).padStart(12, '0')}`;
const levels = [65, 64, 66, 67];

function demo(n, { name = 'MineTree', x = n, yShift = 0, complete = true, variant = false, defaultName = false } = {}) {
    const id = idFor(n);
    const header = { session_id: id, type: 'session.started', sequence: 1, name: defaultName ? 'Teleop demonstration' : name,
        wall_time_ms: 3000 - n };
    const samples = variant ? [65, 66, 64, 67] : levels;
    const seen = y => [y, ...(y === 64 ? [] : [y + (y === 65 ? -1 : 1)])].map(level => position(x, level + yShift));
    const edits = samples.map((y, i) => {
        const cells = seen(y);
        return { session_id: id, type: 'action.outcome', sequence: i + 2,
            data: { action: 'break_block', changed_tick: 10 + i, confirmation: 'server_observed', association: 'matched',
                result_coord: position(x, y + yShift), clicked_block: position(x, y + yShift),
                clicked_face: 'east', previous_block: oak, result_block: air, item: 'minecraft:air',
                graph: { nodes: [{ id: 'component', blockId: oak, kind: cells.length === 1 ? 'block' : 'edge', worldCells: cells }] },
                feature: { id: 'component' } } };
    });
    const footer = { session_id: id, type: complete ? 'session.ended' : 'session.interrupted', sequence: 6 };
    return { id, rows: [header, ...edits, footer] };
}

async function fixture(t, examples) {
    const directory = await mkdtemp(path.join(tmpdir(), 'andy-mimic-'));
    t.after(() => rm(directory, { recursive: true, force: true }));
    for (const { id, rows } of examples) {
        await writeFile(path.join(directory, `learning_${id}.jsonl`), rows.map(row => JSON.stringify(row)).join('\n') + '\n');
    }
    return directory;
}

function scene({ selectedX = 20, distractor = false, inspect, removed = new Set(), ready = true, world = 'world-local', teleop = false } = {}) {
    const xs = distractor ? [20, 24] : [selectedX];
    const blocks = xs.flatMap(x => [64, 65, 66, 67, 68].filter(y => !removed.has(positionKey(position(x, y))))
        .map(y => ({ ...position(x, y), block: oak, distance: 3 })));
    const rays = blocks.map((p, index) => ({ type: 'block', block: p, view_cell_id: index }));
    const relevant = inspect && blocks.find(block => positionKey(block) === positionKey(inspect));
    return { ready, teleop, world_session_id: world, dimension: 'minecraft:overworld',
        crosshair: position(selectedX, 65), view: { valid: true, grid_width: 7, blocks, rays },
        inspected: inspect ? relevant?.block ?? air : undefined };
}

function positionKey({ x, y, z }) { return `${x},${y},${z}`; }

test('names group translated examples, while unnamed and interrupted recordings remain individually reviewable', async t => {
    const directory = await fixture(t, [demo(1), demo(2, { name: '  MINETREE ', x: 80, yShift: 12 }),
        demo(3, { complete: false }), demo(4, { defaultName: true })]);
    const [skill, unnamed] = await readMimicSkills(directory);
    assert.equal(skill.id, 'skill:minetree');
    assert.equal(skill.demos.length, 3);
    assert.equal(skill.examples.length, 2);
    assert.equal(unnamed.id, `demo:${idFor(4)}`);
    const binding = selectMimicTarget(skill, scene({ distractor: true }));
    assert.deepEqual(binding.anchor, position(20, 65));
    assert.equal(binding.variant.examples.length, 2);
    assert.deepEqual(levels.map((_, i) => stepCandidates(binding, i)[0].target), levels.map(y => position(20, y)));
});

test('conflicting orders stay in distinct variants and a gaze-free tie pauses selection', async t => {
    const directory = await fixture(t, [demo(1), demo(2, { variant: true })]);
    const [skill] = await readMimicSkills(directory);
    const binding = selectMimicTarget(skill, scene());
    assert.equal(binding.variant.examples.length, 1);
    assert.throws(() => selectMimicTarget(skill, { ...scene({ distractor: true }), crosshair: null }), /Several targets/);
});

test('mimic reobserves each edit, preserves the selected column, and does not reuse a finished preview', async t => {
    const directory = await fixture(t, [demo(1), demo(2)]);
    const removed = new Set();
    const programs = [];
    const runner = createMimicRunner({ directory,
        observe: async ({ inspect } = {}) => scene({ inspect, removed, distractor: true }),
        executeProgram: async program => {
            programs.push(program);
            removed.add(positionKey(program.actions[0].fields.result_coord));
        },
    });
    const preview = await runner.preview('MineTree');
    assert.equal(preview.examples, 2);
    assert.deepEqual(preview.target, position(20, 65));
    const result = await runner.run(preview.id, preview.token);
    assert.equal(result.completed.length, 4);
    assert.deepEqual(programs.map(program => program.actions[0].fields.result_coord), levels.map(y => position(20, y)));
    assert.ok(programs.every(program => program.mimic_world_session === 'world-local'));
    assert.ok(programs.every(program => program.actions[0].fields.mimic_target_block === oak));
    await assert.rejects(runner.run(preview.id, preview.token), /Preview expired/);
});

test('mimic stops when the expected edit fails observation or teleop owns Andy', async t => {
    const directory = await fixture(t, [demo(1)]);
    let dispatched = 0, teleop = true;
    const runner = createMimicRunner({ directory,
        observe: async ({ inspect } = {}) => scene({ inspect, teleop }),
        executeProgram: async () => { dispatched++; },
    });
    const preview = await runner.preview('minetree');
    await assert.rejects(runner.run(preview.id, preview.token), /Release Minecraft teleop/);
    assert.equal(dispatched, 0);
    teleop = false;
    await assert.rejects(runner.run(preview.id, preview.token), /expected block change/);
    assert.equal(dispatched, 1);
});

test('placement preview chooses the pointed support among equivalent visible wall positions', async t => {
    const id = idFor(1);
    const support = position(100, 65, 100);
    const stone = 'minecraft:stone';
    const rows = [
        { type: 'session.started', sequence: 1, session_id: id, name: 'Place dirt', wall_time_ms: 1 },
        { type: 'action.outcome', sequence: 2, session_id: id, data: {
            action: 'place_block', previous_block: air, result_block: 'minecraft:dirt', item: 'minecraft:dirt',
            confirmation: 'server_observed', association: 'matched', changed_tick: 100,
            result_coord: position(100, 65, 99), clicked_block: support, clicked_face: 'north',
            feature: { id: 'wall' }, graph: { nodes: [{ id: 'wall', blockId: stone, kind: 'blob',
                worldCells: [support, position(101, 65, 100), position(100, 64, 100)] }] },
        } },
        { type: 'session.ended', sequence: 3, session_id: id },
    ];
    const directory = await fixture(t, [{ id, rows }]);
    const [skill] = await readMimicSkills(directory);
    const blocks = [0, 1, 2].flatMap(x => [64, 65, 66].map(y => ({ ...position(x, y, 10), block: stone, face: 'north' })));
    const view = { valid: true, grid_width: 7, blocks, rays: blocks.map(block => ({ type: 'block', block })) };
    const binding = selectMimicTarget(skill, { view, crosshair: position(1, 65, 10) });
    const [edit] = stepCandidates(binding, 0);
    assert.deepEqual(edit.target, position(1, 65, 10));
    assert.deepEqual(edit.dest, position(1, 65, 9));
    assert.equal(edit.face, 'north');
});

test('removing an example invalidates its already-issued preview and restoration preserves the journal', async t => {
    const one = demo(1), two = demo(2);
    const directory = await fixture(t, [one, two]);
    let dispatched = 0;
    const runner = createMimicRunner({ directory, observe: async () => scene(), executeProgram: async () => { dispatched++; } });
    const preview = await runner.preview('MineTree');
    assert.equal(preview.examples, 2);
    await moveLearningJournal(directory, one.id, true);
    const [skill] = await readMimicSkills(directory);
    assert.deepEqual(skill.demos.map(recording => recording.id), [two.id]);
    const deleted = await listDeletedLearning(directory);
    assert.deepEqual(deleted.map(recording => recording.id), [one.id]);
    assert.deepEqual(deleted[0].edits, [{ type: 'break', block: oak }]);
    await assert.rejects(readLearningJournal(directory, one.id), error => error.status === 404);
    await assert.rejects(runner.run(preview.id, preview.token), /demonstration used by this preview was deleted/);
    assert.equal(dispatched, 0);
    await moveLearningJournal(directory, one.id, false);
    assert.deepEqual(await readLearningJournal(directory, one.id), one.rows);
    assert.deepEqual(await listDeletedLearning(directory), []);
    assert.equal((await runner.preview('MineTree')).examples, 2);
    await assert.rejects(moveLearningJournal(directory, '../outside', true), error => error.status === 400);
});
