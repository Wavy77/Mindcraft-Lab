import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { NativeChainRunner } from '../../src/native/chain_runner.js';
import { projectNativeCompositions } from '../../src/native/procedural_chains.js';

const definition = await readFile(new URL('../../bots/andy/native_chains.json', import.meta.url), 'utf8');

async function setup(t, failTree = false,failWorksite=false) {
    const rootDir = await mkdtemp(path.join(os.tmpdir(), 'tree-starter-chain-'));
    t.after(() => rm(rootDir, { recursive: true, force: true }));
    await mkdir(path.join(rootDir, 'bots/andy'), { recursive: true });
    await writeFile(path.join(rootDir, 'bots/andy/native_chains.json'), definition);
    const calls = [];
    const runner = new NativeChainRunner({ body: new EventEmitter(), execute: async command => {
        calls.push(command);
        if (failTree && command === '!gettotree()') throw new Error('TREE arrival failed');
        if (failWorksite && command === '!findDigWorksite()') throw new Error('No observed low-edge surface worksite');
        return { inventory_counts: {}, selected_log_type: 'oak_log', selected_plank_type: 'oak_planks' };
    } }, { rootDir });
    return { runner, calls };
}

test('tree starter chain navigates before running the shared starter procedure', async t => {
    const { runner, calls } = await setup(t);
    const entries = await runner.loadEntries();
    const parent = await runner.resolve('gettotree - starterkit', entries);
    const projected = projectNativeCompositions(entries).find(entry => entry.id === parent.id);
    assert.equal(projected.instruction_chain_nodes.length, 2);
    assert.deepEqual(projected.instruction_chain_nodes.map(node => node.command), [
        '!runChain("native-gettotree-v1")', '!runChain("native-startup-pack-v1")',
    ]);
    const result = await runner.run('!runChain("gettotree - starterkit")');
    assert.match(result, /state=success/);
    const actions = calls.filter(command => command !== '!state');
    assert.equal(actions[0], '!gettotree()');
    assert.equal(actions[1], '!collectBlocks("any_log", 3)');
    assert.equal(actions.filter(command => command === '!digDownUntilStoneish()').length, 1);
    assert.equal(actions[actions.indexOf('!digDownUntilStoneish()')-1],'!findDigWorksite()');
    assert.equal(actions.at(-1), '!verifyStarterPack()');
});

test('worksite rejection prevents descent and all following starter actions',async t=>{
    const {runner,calls}=await setup(t,false,true);
    const result=await runner.run('!runChain("gettotree - starterkit")');
    assert.match(result,/state=failure/);assert.match(result,/low-edge surface worksite/);
    assert.equal(calls.filter(c=>c!=='!state').at(-1),'!findDigWorksite()');
    assert.ok(!calls.includes('!digDownUntilStoneish()'));
});

test('tree navigation failure prevents every starter-kit action', async t => {
    const { runner, calls } = await setup(t, true);
    const result = await runner.run('!runChain("gettotree - starterkit")');
    assert.match(result, /state=failure/);
    assert.match(result, /TREE arrival failed/);
    assert.deepEqual(calls.filter(command => command !== '!state'), ['!gettotree()']);
});
