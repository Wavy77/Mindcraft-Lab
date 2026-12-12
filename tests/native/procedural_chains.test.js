import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdtemp, rm, mkdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { expandNativeProcedures, projectNativeCompositions } from '../../src/native/procedural_chains.js';
import { projectSignalGraph } from '../../src/native/signal_graph.js';
import { NativeChainRunner } from '../../src/native/chain_runner.js';
import { nativeChainInternals } from '../../src/native/chain_runner.js';
import { NativeCommandRouter } from '../../src/native/command_router.js';
import { normalizeNativeInstruction } from '../../src/native/instruction_runtime.js';
import { buildStaticMemoryGraph } from '../../src/mindcraft/memory_visualizer.js';

const chainFile = path.resolve('bots/andy/native_chains.json');
const document = JSON.parse(await readFile(chainFile, 'utf8'));

test('construct portal binds one anchor before local dirt; standalone portal remains isolated', () => {
    const entries = expandNativeProcedures(document.entries);
    const local = entries.find(e => e.procedure === 'portal_with_local_dirt').instruction_chain_nodes;
    assert.deepEqual(local.map(n => n.id), ['find_portal_lava_anchor', 'prepare_original_pin_support',
        'generate_portal_symbolic_plan', 'collect_anchor_local_dirt', 'execute_portal_symbolic_plan']);
    for (const [i, node] of local.entries()) {
        assert.equal(node.success_edge_target, local[i + 1]?.id ?? null);
        assert.equal(node.failure_edge_target, 'failure');
    }
    const preparation = entries.find(e => e.id === 'native-nether-preparation-after-starter-v1');
    assert.equal(preparation.instruction_chain_nodes.at(-1).id, 'craft_ignition');
    assert.ok(!preparation.preflight.completion_evidence.inventory.some(item => item.key === 'dirt'));
    const standalone = entries.find(e => e.id === 'native-build-nether-portal-action-line-v1');
    assert.equal(standalone.instruction_chain_nodes.length, 4);
    assert.ok(!standalone.instruction_chain_nodes.some(n => n.command.includes('collectPortalDirt')));
    const anchor = standalone.instruction_chain_nodes.find(n => n.id === 'find_portal_lava_anchor');
    assert.match(anchor.label, /surface.*edge inward.*buried fallback/i);
    assert.doesNotMatch(anchor.failure_condition, /A\*/i);
    const support = standalone.instruction_chain_nodes.find(n => n.id === 'prepare_original_pin_support');
    assert.match(support.label, /surface stances.*broad staging.*local excavation.*exact stance/i);
    assert.match(support.command, /^!preparePortalAnchorSupport/);
});

test('local dirt command sends recorded supports and bound anchor to BODY', async t => {
    const rootDir = await mkdtemp(path.join(os.tmpdir(), 'portal-dirt-'));
    t.after(() => rm(rootDir, { recursive: true, force: true }));
    await writeFile(path.join(rootDir, 'plan.json'), JSON.stringify({ portal_anchor: { x: 10, y: 64, z: 20 },
        actions: [{ fields: { result_coord: { x: 11, y: 64, z: 20 },
            standing_on: { x: 12, y: 63, z: 20 }, player_pos: { x: 12.5, y: 64, z: 20.5 } } }] }));
    const calls = [];
    const router = new NativeCommandRouter({ request: async (type, payload) => { calls.push({ type, payload }); return {}; } }, { rootDir });
    await router.execute('!collectPortalDirt("plan.json")');
    assert.equal(calls[0].type, 'task.collect_portal_dirt');
    assert.deepEqual(calls[0].payload.anchor, { x: 10, y: 64, z: 20 });
    assert.ok(calls[0].payload.protected_blocks.some(p => p.x === 12 && p.y === 63 && p.z === 20));
    assert.equal(calls[0].payload.count, 1);
    await router.execute('!collectPortalDirt("plan.json", 4)');
    assert.deepEqual(calls[1].payload, { ...calls[0].payload, count: 4 });
});

test('furnace variant shares phases, changes recipe budget and inserts only furnace craft', () => {
    const before = JSON.stringify(document);
    const entries = expandNativeProcedures(document.entries);
    const normal = entries.find(e => e.procedure === 'starter_kit').instruction_chain_nodes;
    const furnace = entries.find(e => e.procedure === 'starter_kit_with_furnace').instruction_chain_nodes;
    assert.equal(JSON.stringify(document), before);
    assert.deepEqual(furnace.filter(n => n.id !== 'craft_furnace').map(n => n.id), normal.map(n => n.id));
    assert.equal(normal.find(n => n.id === 'collect_remaining_stone').command, '!collectStarterStone(4)');
    assert.equal(furnace.find(n => n.id === 'collect_remaining_stone').command, '!collectStarterStone(12)');
    assert.equal(normal.find(n => n.id === 'collect_post_tool_logs').command, '!collectBlocks("any_log", 9)');
    for (const nodes of [normal, furnace]) nodes.forEach((n, i) => {
        assert.equal(n.success_edge_target, nodes[i + 1]?.id ?? null);
        assert.equal(n.failure_edge_target, 'failure');
    });
    const parent = projectNativeCompositions(entries).find(e => e.instruction === 'construct nether');
    assert.equal(parent.instruction_chain_nodes.length, 3);
    assert.match(parent.instruction_chain_nodes[0].command, /starter-kit-furnace/);
    assert.match(parent.instruction_chain_nodes[2].command, /portal-local-dirt/);
});

test('public furnace and return commands reach native BODY with explicit furnace verification', async () => {
    assert.equal(normalizeNativeInstruction('/nd starter pack with furnace'), '!runChain("native-starter-kit-furnace-v1")');
    const calls = [];
    const router = new NativeCommandRouter({ request: async (type, payload) => { calls.push({ type, payload }); return {}; } });
    await router.execute('!returnToDigStart()');
    await router.execute('!verifyStarterPackWithFurnace()');
    assert.equal(calls[0].type, 'task.starter_reach_surface');
    assert.equal(calls[1].payload.require_furnace, true);
});

test('P evidence skips an inventory-complete furnace starter across BODY reloads but rejects partial evidence', () => {
    const starter = expandNativeProcedures(document.entries)
        .find(e => e.procedure === 'starter_kit_with_furnace');
    const tools = { wooden_pickaxe: 1, stone_pickaxe: 1, stone_axe: 1, stone_shovel: 1 };
    const complete = { inventory_counts: tools };
    assert.equal(nativeChainInternals.entrySatisfiedByState(starter, complete), true);
    assert.equal(nativeChainInternals.entrySatisfiedByState(starter, {
        ...complete, inventory_counts: { ...tools, stone_shovel: 0 },
    }), false);
    assert.equal(nativeChainInternals.entrySatisfiedByState(starter, {
        inventory_counts: tools, task: { starter_pack: { state: 'idle' } },
    }), true);
    const projected = projectNativeCompositions(expandNativeProcedures(document.entries))
        .find(e => e.instruction === 'construct nether');
    assert.equal(projected.instruction_chain_nodes[0].category, 'P/S');
    assert.match(projected.instruction_chain_nodes[0].success_condition, /P checks.*S invokes/);
});

test('construct nether runs furnace starter once, then preparation, then portal; graph contains all signal endpoints', async t => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'native-procedure-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    await mkdir(path.join(root, 'bots', 'andy'), { recursive: true });
    await writeFile(path.join(root, 'bots', 'andy', 'native_chains.json'), JSON.stringify(document));
    const calls = [];
    const router = { body: new EventEmitter(), execute: async command => {
        calls.push(command);
        if (command === '!state') return { inventory_counts: { flint: 1 } };
        return { selected_log_type: 'oak_log', selected_plank_type: 'oak_planks',
            portal_anchor_x: 1, portal_anchor_y: 64, portal_anchor_z: 2, portal_anchor_rot: 0,
            portal_anchor_support_x: 1, portal_anchor_support_y: 64,
            portal_anchor_support_z: 1, portal_anchor_support_required: false,
            portal_anchor_clearance_required: false,
            portal_symbolic_plan_path: 'test-plan.json' };
    } };
    const runner = new NativeChainRunner(router, { rootDir: root });
    const result = await runner.run('!runChain("construct nether")');
    assert.match(result, /state=success/);
    assert.equal(calls.filter(c => c === '!digDownUntilStoneish()').length, 1);
    assert.equal(calls.filter(c => c === '!craftRecipe("furnace", 1)').length, 1);
    assert.ok(calls.indexOf('!verifyStarterPackWithFurnace()') < calls.indexOf('!collectBlocks("iron_ore", 4)'));
    assert.ok(calls.indexOf('!collectBlocks("dirt", 7)') < calls.indexOf('!findPortalLavaAnchor()'));
    assert.equal(calls.at(-1), '!replayMotorProgram test-plan.json');
    const graph = buildStaticMemoryGraph({ botsDir: path.join(root, 'bots') }).agents[0];
    const ids = new Set(graph.nodes.map(n => n.id));
    const signals = graph.edges.filter(e => e.observed);
    assert.ok(signals.length > 20);
    for (const edge of signals) assert.ok(ids.has(edge.source) && ids.has(edge.target));
    const parent = graph.chains.find(c => c.id === 'native-construct-nether-prerequisites-v1');
    assert.equal(parent.stepCount, 3);
    const portal = graph.chains.find(c => c.id === 'native-build-nether-portal-action-line-v1');
    const supportStep = portal.steps.find(step => step.rawCommand?.startsWith('!preparePortalAnchorSupport'));
    assert.ok(supportStep, 'visualizer projects the separate natural-strip support branch');
    assert.match(supportStep.label, /surface stances.*broad staging.*local excavation.*exact stance/i);
    calls.length = 0;
    await runner.run('!runChain("make portal")');
    assert.equal(calls.some(c => /collectStarterStone|craftRecipe|digDown/.test(c)), false);
});

test('a reachable alternate portal stance replaces the rejected anchor binding', async t => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'portal-candidate-binding-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    await mkdir(path.join(root, 'bots', 'andy'), { recursive: true });
    await writeFile(path.join(root, 'bots', 'andy', 'native_chains.json'), JSON.stringify(document));
    const calls = [];
    const router = { body: new EventEmitter(), execute: async command => {
        calls.push(command);
        if (command === '!findPortalLavaAnchor()') return {
            portal_anchor_x: 10, portal_anchor_y: 63, portal_anchor_z: 20, portal_anchor_rot: 0,
            portal_anchor_support_x: 10, portal_anchor_support_y: 63,
            portal_anchor_support_z: 19, portal_anchor_support_required: false,
            portal_anchor_clearance_required: false,
        };
        if (command.startsWith('!preparePortalAnchorSupport')) return {
            portal_anchor_x: 40, portal_anchor_y: 65, portal_anchor_z: 30, portal_anchor_rot: 90,
            portal_anchor_support_x: 40, portal_anchor_support_y: 65,
            portal_anchor_support_z: 29, portal_anchor_support_required: true,
            portal_anchor_clearance_required: false, portal_anchor_surface: true,
        };
        if (command.startsWith('!generatePortalSymbolicPlan')) {
            return { portal_symbolic_plan_path: 'alternate-plan.json' };
        }
        return {};
    } };

    const runner = new NativeChainRunner(router, { rootDir: root });
    const result = await runner.run('!runChain("make portal")');

    assert.match(result, /state=success/);
    assert.ok(calls.includes('!generatePortalSymbolicPlan("portal_rot", 40, 65, 30, 90)'));
    assert.equal(calls.at(-1), '!replayMotorProgram alternate-plan.json');
});

test('signal projection deduplicates observations and never conflates same labels across chains', () => {
    const nodes = new Map([['a', { id: 'a', label: 'mine', chainIds: ['one'] }],
        ['b', { id: 'b', label: 'mine', chainIds: ['two'] }]]);
    const edges = new Map();
    const signal = { chain_id: 'two', source: 'mine', target: 'new endpoint', ok: false };
    projectSignalGraph('andy', [signal, signal], nodes, edges);
    assert.equal(edges.size, 1);
    assert.equal([...edges.values()][0].source, 'b');
    assert.equal(nodes.get([...edges.values()][0].target).executable, false);
});

test('starter failure prevents all later preparation and portal commands', async t => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'native-procedure-fail-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    const calls = [];
    const router = { body: new EventEmitter(), execute: async command => {
        calls.push(command);
        if (command === '!digDownUntilStoneish()') throw new Error('MAX_DEPTH');
        return { selected_log_type: 'oak_log', selected_plank_type: 'oak_planks' };
    } };
    const runner = new NativeChainRunner(router, { rootDir: root, chainFiles: [chainFile] });
    assert.match(await runner.run('!runChain("construct nether")'), /state=failure/);
    assert.equal(calls.some(c => /iron_ore|findPortal|collectStarterStone/.test(c)), false);
});
