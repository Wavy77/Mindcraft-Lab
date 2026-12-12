import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { conceptApproachOptions, conceptApproachPayload, CONCEPT_APPROACH_TRIAL } from '../../src/native/concept_approach_trial.js';
import { NativeInstructionRuntime, normalizeNativeInstruction } from '../../src/native/instruction_runtime.js';
import { NativeCommandRouter } from '../../src/native/command_router.js';

test('concept alias uses original composition; resource approaches default to Concept', () => {
    const options = conceptApproachOptions('/andy construct nether concept');
    assert.deepEqual(options, { conceptApproachTrial: CONCEPT_APPROACH_TRIAL });
    assert.equal(normalizeNativeInstruction('/nd construct NETHER concept'), '!runChain("construct nether")');
    for (const block of ['iron_ore', 'minecraft:deepslate_iron_ore', 'gravel', 'water'])
        assert.deepEqual(conceptApproachPayload(block, options), { approach_trial: CONCEPT_APPROACH_TRIAL });
    for (const block of ['any_log', 'stone', 'dirt', 'sand', 'iron_block'])
        assert.deepEqual(conceptApproachPayload(block, options), { approach_trial: CONCEPT_APPROACH_TRIAL });
    assert.deepEqual(conceptApproachPayload('minecraft:oak_log', { conceptPathfindingBlacklist: ['oak_log'] }), { approach_trial: 'voxel' });
    assert.deepEqual(conceptApproachPayload('stone', { conceptPathfindingBlacklist: ['*'] }), { approach_trial: 'voxel' });
    assert.deepEqual(conceptApproachOptions('/andy construct nether'), {});
    assert.deepEqual(conceptApproachOptions('/andy make portal'), {});
    assert.deepEqual(conceptApproachPayload('iron_ore', {}), { approach_trial: CONCEPT_APPROACH_TRIAL });
    assert.deepEqual(conceptApproachPayload('iron_ore', { conceptApproachTrial: 'voxel' }), { approach_trial: 'voxel' });
});

test('Concept defaults survive nested chains, repeat-until and the ordinary construct command', async t => {
    const rootDir = await mkdtemp(path.join(os.tmpdir(), 'andy-concept-approach-'));
    t.after(() => rm(rootDir, { recursive: true, force: true }));
    await mkdir(path.join(rootDir, 'bots/andy'), { recursive: true });
    await writeFile(path.join(rootDir, 'bots/andy/native_chains.json'), JSON.stringify({ entries: [
        { id: 'root', instruction: 'construct nether', compose_entries: [{ entry_id: 'supplies' }] },
        { id: 'supplies', instruction: 'supplies', instruction_chain_nodes: [
            { type: 'P', label: 'iron', command: '!collectBlocks("iron_ore", 1)' },
            { type: 'P', label: 'flint', command: '!collectBlocks("gravel", 1)', repeat_until: { key: 'flint', count: 1, max_attempts: 2 } },
            { type: 'P', label: 'stone', command: '!collectBlocks("stone", 1)' },
        ] },
    ] }));
    class Body extends EventEmitter {
        requests = []; inventory = {};
        async request(type, payload) {
            this.requests.push({ type, payload });
            if (type === 'state.request') queueMicrotask(() => this.emit('state.telemetry', {
                connected_to_world: true, inventory_counts: this.inventory,
            }));
            if (type === 'task.collect_blocks') {
                if (payload.block === 'gravel') this.inventory['minecraft:flint'] = 1;
                queueMicrotask(() => this.emit('task.status', { task: 'collect_blocks', state: 'succeeded', reason: 'test', collected: 1 }));
            }
            return { status: 'accepted' };
        }
    }
    const body = new Body();
    const runtime = new NativeInstructionRuntime(new NativeCommandRouter(body), { rootDir });
    const trial = await runtime.execute('/andy construct nether concept', { timeoutMs: 2000 });
    assert.match(trial, /state=success/);
    const requests = body.requests.filter(r => r.type === 'task.collect_blocks');
    assert.deepEqual(requests.map(r => [r.payload.block, r.payload.approach_trial]), [
        ['iron_ore', CONCEPT_APPROACH_TRIAL], ['gravel', CONCEPT_APPROACH_TRIAL], ['stone', CONCEPT_APPROACH_TRIAL],
    ]);
    assert.equal(requests[1].payload.until_item, 'flint');
    body.inventory = {}; body.requests = [];
    const original = await runtime.execute('/andy construct nether', { timeoutMs: 2000 });
    assert.match(original, /state=success/);
    assert.deepEqual(body.requests.filter(r => r.type === 'task.collect_blocks').map(r => r.payload.approach_trial),
        [CONCEPT_APPROACH_TRIAL, CONCEPT_APPROACH_TRIAL, CONCEPT_APPROACH_TRIAL]);
});
