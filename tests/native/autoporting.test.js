import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { NativeChainRunner } from '../../src/native/chain_runner.js';
import { planNativeChain } from '../../src/native/chain_preflight.js';
import { NativeCommandRouter } from '../../src/native/command_router.js';
import { normalizeNativeInstruction } from '../../src/native/instruction_runtime.js';
import { createGraphletWiring, graphletWiringPath } from '../../tools/graphml-visualizer/graphlet-wiring.js';
import { createAutoportingStore } from '../../tools/graphml-visualizer/autoporting_store.js';
import { loadTreeGraph, matchTreeGraph, prepareTreeGraph } from '../../src/native/autoporting_tree_graph.js';

async function setup(t) {
    const rootDir = await mkdtemp(path.join(os.tmpdir(), 'andy-autoporting-'));
    t.after(() => rm(rootDir, { recursive: true, force: true }));
    const agentDir = path.join(rootDir, 'bots', 'andy');
    await mkdir(agentDir, { recursive: true });
    await copyFile(new URL('../../bots/andy/native_chains.json', import.meta.url), path.join(agentDir, 'native_chains.json'));
    return rootDir;
}

function starterFixture(initial = {}) {
    const inventory = { ...initial };
    const position = { x: 0, y: 64, z: 0 };
    const starter = {};
    let placed = false;
    let screen = 'none';
    const table = { x: 1, y: 64, z: 0 };
    const add = (item, quantity) => {
        inventory[item] = (inventory[item] ?? 0) + quantity;
        assert.ok(inventory[item] >= 0, `Negative fixture inventory for ${item}`);
    };
    return {
        state: () => ({ ...position, on_ground: true, dimension: 'minecraft:overworld', current_screen: screen,
            inventory_counts: { ...inventory }, inventory: Object.entries(inventory)
                .map(([item, count]) => ({ item, count, damage: 0, max_damage: item.endsWith('_pickaxe') ? 131 : 0 })),
            task: { starter_pack: { ...starter } }, starter_need_evidence: {
                bound_table_present: placed, bound_table_nearby: placed,
                at_stone_worksite: position.y === 60, workspace_available: Boolean(starter.workspace_target) && !placed,
            } }),
        apply(command) {
            const succeeded = { state: 'succeeded' };
            const collect = command.match(/^!collectBlocks\("any_log", (\d+)\)$/);
            if (collect) add('oak_log', Number(collect[1]));
            const stone = command.match(/^!collectStarterStone\((\d+)\)$/)
                ?? command.match(/^!collectBlocks\("stone", (\d+)\)$/);
            if (stone) add('cobblestone', Number(stone[1]));
            const iron = command.match(/^!collectBlocks\("iron_ore", (\d+)\)$/);
            if (iron) add('raw_iron', Number(iron[1]));
            if (command === '!collectBlocks("diamond_ore", 1)') {
                assert.ok(inventory.iron_pickaxe || inventory.diamond_pickaxe || inventory.netherite_pickaxe);
                add('diamond', 1);
            }
            const flint = command.match(/^!collectBlocks\("gravel", (\d+)\)$/);
            if (flint) add('flint', Number(flint[1]));
            const smelt = command.match(/^!smeltItem\("raw_iron", (\d+)\)$/);
            if (smelt) {
                add('raw_iron', -Number(smelt[1]));
                add('iron_ingot', Number(smelt[1]));
                screen = 'none';
            }
            if (command === '!useOn("bucket", "water")') {
                add('bucket', -1);
                add('water_bucket', 1);
            }
            const craft = command.match(/^!craftRecipe\("(\w+)", (\d+)\)$/);
            if (craft) {
                const [, item, countText] = craft;
                const count = Number(countText);
                const recipes = {
                    oak_planks: [4, { oak_log: 1 }], stick: [4, { oak_planks: 2 }], crafting_table: [1, { oak_planks: 4 }],
                    wooden_pickaxe: [1, { oak_planks: 3, stick: 2 }], stone_pickaxe: [1, { cobblestone: 3, stick: 2 }],
                    iron_pickaxe: [1, { iron_ingot: 3, stick: 2 }],
                    stone_axe: [1, { cobblestone: 3, stick: 2 }], stone_shovel: [1, { cobblestone: 1, stick: 2 }],
                    furnace: [1, { cobblestone: 8 }],
                    bucket: [1, { iron_ingot: 3 }], flint_and_steel: [1, { iron_ingot: 1, flint: 1 }],
                };
                if (recipes[item]) {
                    const [output, inputs] = recipes[item];
                    for (const [input, quantity] of Object.entries(inputs)) add(input, -quantity * count);
                    add(item, output * count);
                    if (item.endsWith('_pickaxe') || ['stone_axe', 'stone_shovel', 'furnace', 'bucket'].includes(item)) {
                        assert.equal(screen, 'CraftingScreen');
                        screen = 'none';
                    }
                }
            }
            if (command === '!findDigWorksite()') return { ...succeeded, completed_worksite: { feet: { ...position } } };
            if (command === '!digDownUntilStoneish()') {
                const dig_start_position = { ...position };
                position.y = 60;
                Object.assign(starter, { reason: 'FOUND_STONE', stone_stance: { ...position }, dig_start_position });
            }
            if (command === '!ensureStarterCraftingWorkspace()') starter.workspace_target = table;
            if (command === '!placeStarterCraftingTable()') {
                add('crafting_table', -1);
                placed = true;
                starter.table_target = table;
            }
            if (command === '!openStarterCraftingTable()') {
                assert.ok(placed);
                screen = 'CraftingScreen';
            }
            if (command === '!recoverStarterCraftingTable()') {
                assert.ok(placed);
                placed = false;
                add('crafting_table', 1);
                delete starter.table_target;
                Object.assign(starter, { operation: 'recover_crafting_table', state: 'succeeded',
                    reason: 'crafting_table_recovered' });
            }
            if (command === '!returnToDigStart()') {
                Object.assign(position, starter.dig_start_position);
                Object.assign(starter, { operation: 'return_to_dig_start', state: 'succeeded' });
            }
            return { ...succeeded, ...starter, selected_log_type: 'oak_log', selected_plank_type: 'oak_planks' };
        },
    };
}

test('saved wiring reaches the needed harvest, workspace, supply and portal actions', async t => {
    const rootDir = await setup(t);
    const store = createAutoportingStore(rootDir);
    const runner = new NativeChainRunner(null, { rootDir });
    const legacy = (await store.read()).profile;
    delete legacy.wiring.dig_down;
    delete legacy.close_source;
    delete legacy.objective;
    await writeFile(path.join(rootDir, 'bots/andy/autoporting.json'), JSON.stringify(legacy));
    const original = await runner.loadEntries();
    const { revision, profile, stages } = await store.read();
    assert.equal(profile.objective, 'portal');
    assert.equal(profile.wiring.dig_down, 'check_worksite');
    assert.deepEqual(stages.find(stage => stage.id === 'dig_down').after, ['worksite']);
    assert.deepEqual(stages.find(stage => stage.id === 'water').after, ['water_search']);
    assert.equal(stages.find(stage => stage.id === 'water_search').category, 'search');
    const stageIds = new Set();
    for (const stage of stages) {
        assert.ok(stage.after.every(parent => stageIds.has(parent)), `Missing dependency for ${stage.id}`);
        stageIds.add(stage.id);
        if (stage.traversalStage !== 'iron' && (stage.category === 'traversal' || stage.also === 'traversal')) {
            assert.ok(stage.algorithms.classical_local_astar, stage.id);
        }
    }
    const invalid = structuredClone(profile);
    invalid.wiring.tree_navigation = 'missing-planner';
    await assert.rejects(store.save({ revision, profile: invalid }), { status: 400 });
    profile.wiring.tree_search = 'eye';
    profile.wiring.tree_navigation = 'classical_local_astar';
    assert.equal(stages.find(stage => stage.id === 'tree_navigation').algorithms.classical_local_astar,
        'Classical Local Traverser (A*)');
    assert.equal(profile.wiring.tree_approach, 'clearance');
    assert.equal(profile.close_source, 'learned');
    await assert.rejects(store.save({ revision, profile: { ...profile, close_source: 'unknown' } }), { status: 400 });
    profile.close_source = 'regional';
    profile.wiring.tree_approach = 'clearance_geto';
    profile.wiring.tree_pickup = 'planner_first';
    profile.wiring.dig_down = 'direct';
    profile.wiring.iron = 'voxel';
    profile.wiring.water = 'classical_local_astar';
    profile.wiring.smelt_iron = 'classical_local_astar';
    profile.wiring.craft_bucket = 'classical_local_astar';
    profile.wiring.build = 'classical_local_astar';
    profile.wiring.flint = 'voxel';
    const saved = await store.save({ revision, profile });
    await assert.rejects(store.save({ revision, profile }), { status: 409 });
    assert.deepEqual(saved.profile, (await createAutoportingStore(rootDir).read()).profile);

    const calls = [];
    let fixture = starterFixture();
    let localPlannerSupported = false;
    let taskPlannerSupported = false;
    runner.router = { body: new EventEmitter(), execute: async (command, options) => {
        calls.push({ command, options });
        if (command === '!state') return {
            autoporting_version: 1,
            autoporting_close_sources: ['learned', 'regional'],
            ...(localPlannerSupported && { autoporting_local_planners: ['classical_local_astar'] }),
            ...(taskPlannerSupported && { autoporting_task_planners: ['classical_local_astar'] }),
            ...fixture.state(),
        };
        return { ...fixture.apply(command),
            portal_anchor_x: 1, portal_anchor_y: 64, portal_anchor_z: 2, portal_anchor_rot: 0,
            portal_anchor_support_x: 1, portal_anchor_support_y: 64, portal_anchor_support_z: 1,
            portal_anchor_support_required: false, portal_anchor_clearance_required: false,
            portal_symbolic_plan_path: 'test-plan.json' };
    } };
    const command = normalizeNativeInstruction('/andy autoporting');
    assert.match(await runner.run(command), /requires the updated Andy BODY/);
    assert.deepEqual(calls.map(call => call.command), ['!state']);
    calls.length = 0;
    localPlannerSupported = true;
    assert.match(await runner.run(command), /requires the updated Andy BODY/);
    assert.deepEqual(calls.map(call => call.command), ['!state']);
    calls.length = 0;
    taskPlannerSupported = true;
    assert.match(await runner.run(command), /state=success/);
    const harvests = calls.filter(({ options }) => options.autoportingTree);
    assert.ok(harvests.length >= 1);
    for (const { options } of harvests) {
        assert.deepEqual(options.autoportingTree, {
            version: 1, search: 'eye', navigation: 'classical_local_astar', approach: 'clearance_geto',
            pickup: 'planner_first', close_source: 'regional',
        });
    }
    assert.equal(calls.find(call => call.command === '!placeStarterCraftingTable()').options.requirePreparedWorkspace, true);
    assert.ok(calls.every(call => !/craftRecipe\("stone_(axe|shovel)"/.test(call.command)));
    const descent = calls.findIndex(call => call.command === '!digDownUntilStoneish()');
    assert.ok(descent > 0);
    assert.ok(calls.slice(0, descent).some(call => /^!collectBlocks\("any_log"/.test(call.command)));
    assert.ok(calls.every(call => call.command !== '!findDigWorksite()'));
    for (const command of ['!collectBlocks("iron_ore", 4)', '!collectBlocks("gravel", 1)']) {
        assert.equal(calls.find(call => call.command === command).options.conceptApproachTrial, 'voxel');
    }
    for (const command of ['!useOn("bucket", "water")', '!smeltItem("raw_iron", 4)', '!craftRecipe("bucket", 1)', '!replayMotorProgram test-plan.json']) {
        assert.equal(calls.find(call => call.command === command).options.autoportingTraversal, 'classical_local_astar');
    }
    const waterTrip = calls.findIndex(({ command }) => command === '!useOn("bucket", "water")');
    const bucketCraft = calls.findIndex(({ command }) => command === '!craftRecipe("bucket", 1)');
    assert.ok(calls.slice(bucketCraft + 1, waterTrip)
        .some(({ command }) => command === '!recoverStarterCraftingTable()'));
    assert.equal(calls.at(-1).command, '!replayMotorProgram test-plan.json');
    const updated = await runner.loadEntries();
    assert.deepEqual(updated.filter(entry => !entry.id.startsWith('native-autoporting')),
        original.filter(entry => !entry.id.startsWith('native-autoporting')));

    const checked = structuredClone(saved.profile);
    checked.wiring.dig_down = 'check_worksite';
    checked.wiring.worksite = 'classical_local_astar';
    await store.save({ revision: saved.revision, profile: checked });
    calls.length = 0;
    fixture = starterFixture();
    assert.match(await runner.run(command), /state=success/);
    const worksite = calls.findIndex(call => call.command === '!findDigWorksite()');
    assert.ok(worksite > 0);
    assert.equal(calls[worksite].options.autoportingTraversal, 'classical_local_astar');
    assert.ok(calls.slice(worksite + 1).find(call => call.command === '!digDownUntilStoneish()'));
});

test('Autoporting reuses the pickaxes and twelve cobblestone from the recorded restart', async t => {
    const rootDir = await setup(t);
    const store = createAutoportingStore(rootDir);
    const { profile, revision } = await store.read();
    profile.wiring.starter = 'skip';
    await store.save({ revision, profile });
    const fixture = starterFixture({ wooden_pickaxe: 1, stone_pickaxe: 1, cobblestone: 12, stick: 4, oak_planks: 1, dirt: 5 });
    const actions = [];
    const router = { body: new EventEmitter(), execute: async command => {
        if (command === '!state') return fixture.state();
        actions.push(command);
        return fixture.apply(command);
    } };
    const runner = new NativeChainRunner(router, { rootDir });
    const output = await runner.run('!runChain("native-autoporting-v1-starter")');
    assert.match(output, /state=success/);
    assert.equal(actions.filter(command => command.startsWith('!collectBlocks("any_log"')).length, 1);
    assert.ok(actions.includes('!collectBlocks("any_log", 1)'));
    assert.ok(actions.includes('!craftRecipe("stone_axe", 1)'));
    assert.ok(actions.includes('!craftRecipe("stone_shovel", 1)'));
    assert.ok(actions.includes('!craftRecipe("furnace", 1)'));
    assert.ok(actions.every(command => !/pickaxe|digDown|collectStarterStone/.test(command)));
});

test('portal supply planning uses the 6:56 run inventory without rebuilding the starter kit', async t => {
    const rootDir = await setup(t);
    const fixture = starterFixture({ bucket: 1, cobblestone: 8, dirt: 3, iron_ingot: 1, leaf_litter: 3,
        oak_planks: 25, oak_sapling: 1, stone_axe: 1, stone_pickaxe: 1, stone_shovel: 1, wooden_pickaxe: 1 });
    const actions = [];
    const runner = new NativeChainRunner({ body: new EventEmitter(), execute: async command => {
        if (command === '!state') return { ...fixture.state(), autoporting_version: 1 };
        actions.push(command);
        if (command === '!findPortalLavaAnchor()') throw new Error('fixture ends at the portal boundary');
        return fixture.apply(command);
    } }, { rootDir });
    const output = await runner.run(normalizeNativeInstruction('/andy autoporting'));
    assert.match(output, /fixture ends at the portal boundary/);
    assert.deepEqual(actions, [
        '!useOn("bucket", "water")', '!collectBlocks("gravel", 1)', '!craftRecipe("flint_and_steel", 1)',
        '!findPortalLavaAnchor()',
    ]);
    assert.equal(fixture.state().inventory_counts.oak_planks, 25);
});

test('an existing water bucket only pulls the one missing ingot and fuel for ignition', async t => {
    const rootDir = await setup(t);
    const fixture = starterFixture({ water_bucket: 1, furnace: 1, raw_iron: 1, coal: 1, flint: 1, stone_pickaxe: 1 });
    const actions = [];
    const runner = new NativeChainRunner({ body: new EventEmitter(), execute: async command => {
        if (command === '!state') return fixture.state();
        actions.push(command);
        return fixture.apply(command);
    } }, { rootDir });
    assert.match(await runner.run('!runChain("native-autoporting-v1-supplies")'), /state=success/);
    assert.deepEqual(actions, ['!smeltItem("raw_iron", 1)', '!craftRecipe("flint_and_steel", 1)']);
    actions.length = 0;
    assert.match(await runner.run('!runChain("native-autoporting-v1-supplies")'), /state=success/);
    assert.deepEqual(actions, []);
});

test('the saved Diamond objective crafts and uses an iron pickaxe with the iron approach', async t => {
    const rootDir = await setup(t);
    const store = createAutoportingStore(rootDir);
    const { profile, revision } = await store.read();
    await assert.rejects(store.save({ revision, profile: { ...profile, objective: 'unknown' } }), { status: 400 });
    profile.objective = 'diamond';
    profile.wiring.iron = 'physics-diffuser-reinforce';
    await store.save({ revision, profile });
    assert.equal((await store.read()).profile.objective, 'diamond');

    const fixture = starterFixture({ stone_pickaxe: 1, cobblestone: 4, oak_log: 8 });
    const actions = [];
    const runner = new NativeChainRunner({ body: new EventEmitter(), execute: async (command, options) => {
        if (command === '!state') return { ...fixture.state(), autoporting_version: 1 };
        actions.push(command);
        if (command === '!digDownUntilStoneish()') throw new Error('BLOCKED');
        if (/^!collectBlocks\("(iron|diamond)_ore"/.test(command)) {
            assert.equal(options.conceptApproachTrial, 'physics-diffuser-reinforce');
        }
        return fixture.apply(command);
    } }, { rootDir });
    const instruction = normalizeNativeInstruction('/andy autoporting');
    assert.match(await runner.run(instruction), /state=success/);
    assert.ok(actions.includes('!collectBlocks("stone", 4)'));
    const ore = actions.filter(command => /iron_ore|diamond_ore|smeltItem|iron_pickaxe|bucket|gravel|Portal/.test(command));
    assert.deepEqual(ore, [
        '!collectBlocks("iron_ore", 3)', '!smeltItem("raw_iron", 3)',
        '!craftRecipe("iron_pickaxe", 1)', '!collectBlocks("diamond_ore", 1)',
    ]);
    assert.equal(fixture.state().inventory_counts.diamond, 1);
    actions.length = 0;
    assert.match(await runner.run(instruction), /state=success/);
    assert.deepEqual(actions, []);
});

test('Autoporting can collect ordinary stone without descent and skip starter stages', async t => {
    const rootDir = await setup(t);
    const store = createAutoportingStore(rootDir);
    const runner = new NativeChainRunner(null, { rootDir });
    const starter = async id => (await runner.loadEntries()).find(entry => entry.id === id).instruction_chain_nodes;
    const autoportingStarter = 'native-autoporting-v1-starter';
    const nativeStarter = 'native-starter-kit-furnace-v1';
    const original = await starter(nativeStarter);
    const snapshot = await store.read();
    const profile = structuredClone(snapshot.profile);
    profile.wiring.starter_stone = 'ordinary_stone';
    profile.wiring.dig_down = 'skip';
    const saved = await store.save({ revision: snapshot.revision, profile });
    assert.deepEqual((await store.read()).profile, profile);
    const surface = await starter(autoportingStarter);
    assert.deepEqual(surface.map(node => node.id), original.map(node => node.id)
        .filter(id => !['find_dig_worksite', 'dig_down_until_stoneish', 'reach_surface'].includes(id)));
    assert.deepEqual(surface.slice(
        surface.findIndex(node => node.id === 'collect_first_stone'),
        surface.findIndex(node => node.id === 'craft_stone_axe'),
    ).map(node => node.command), [
        '!collectBlocks("stone", 3)', '!craftRecipe("stone_pickaxe", 1)', '!collectBlocks("stone", 12)',
    ]);

    Object.assign(profile.wiring, { dig_down: 'check_worksite', worksite: 'skip', starter_stone: 'skip', starter_return: 'skip' });
    await store.save({ revision: saved.revision, profile });
    const nodes = await starter(autoportingStarter);
    assert.deepEqual(nodes.map(node => node.id), original.map(node => node.id)
        .filter(id => !['find_dig_worksite', 'collect_first_stone', 'collect_remaining_stone', 'reach_surface'].includes(id)));
    nodes.forEach((node, index) => assert.equal(node.success_edge_target, nodes[index + 1]?.id ?? null));
    assert.deepEqual(await starter(nativeStarter), original);
});

test('Autoporting requires its BODY version before issuing motor commands', async t => {
    const rootDir = await setup(t);
    const calls = [];
    const router = { body: new EventEmitter(), execute: async command => { calls.push(command); return {}; } };
    const runner = new NativeChainRunner(router, { rootDir });
    assert.match(await runner.run(normalizeNativeInstruction('/andy autoporting')), /requires the updated Andy BODY/);
    assert.deepEqual(calls, ['!state']);
});

test('every Autoporting stage can be skipped and removes its native command', async t => {
    const rootDir = await setup(t);
    const store = createAutoportingStore(rootDir);
    const calls = [];
    const runner = new NativeChainRunner({ body: new EventEmitter(), execute: async command => {
        calls.push(command);
        return {};
    } }, { rootDir });
    const { stages, defaults } = await store.read();
    const commandNodes = {
        tree_search: 'collect_initial_logs', tree_navigation: 'collect_initial_logs', tree_approach: 'collect_initial_logs',
        tree_mine: 'collect_initial_logs', tree_pickup: 'collect_initial_logs', worksite: 'find_dig_worksite',
        dig_down: 'dig_down_until_stoneish', starter_workspace: 'ensure_crafting_workspace', starter_stone: 'collect_first_stone',
        starter_tools: 'craft_furnace', starter_table: 'recover_crafting_table', starter_return: 'reach_surface',
        starter: 'verify_starter_pack', iron_search: 'collect_iron', iron: 'collect_iron', iron_collect: 'collect_iron',
        smelt_iron: 'smelt_iron', craft_iron_pickaxe: 'craft_iron_pickaxe',
        diamond_search: 'collect_diamond', diamond: 'collect_diamond', diamond_collect: 'collect_diamond',
        craft_bucket: 'craft_bucket', water_search: 'fill_water', water: 'fill_water',
        water_fill: 'fill_water', flint_search: 'collect_flint', flint: 'collect_flint', flint_collect: 'collect_flint',
        craft_ignition: 'craft_ignition', lava_search: 'find_portal_lava_anchor', anchor: 'prepare_original_pin_support',
        dirt_search: 'collect_anchor_local_dirt', dirt_collect: 'collect_anchor_local_dirt', build: 'execute_portal_symbolic_plan',
    };
    assert.deepEqual(stages.map(({ id }) => id), Object.keys(commandNodes));
    for (const { id, algorithms, objective = 'portal' } of stages) {
        assert.equal(algorithms.skip, 'Skip this stage');
        const { revision } = await store.read();
        const profile = { ...defaults, objective, wiring: { ...defaults.wiring, [id]: 'skip' } };
        await store.save({ revision, profile });
        const expanded = (await runner.loadEntries()).filter(entry => entry.autoporting_source);
        assert(!expanded.some(entry => entry.instruction_chain_nodes.some(node => node.id === commandNodes[id])), id);
        if (id === 'water_search') {
            const supplies = expanded.find(entry => entry.id.endsWith('-supplies'));
            assert.deepEqual(supplies.preflight.targets.map(target => target.producer), ['craft_bucket', 'craft_ignition']);
        }
    }
    const { revision } = await store.read();
    const wiring = Object.fromEntries(stages.map(({ id }) => [id, 'skip']));
    await store.save({ revision, profile: { ...defaults, wiring } });
    assert.match(await runner.run(normalizeNativeInstruction('/andy autoporting')), /state=success/);
    assert.deepEqual(calls, []);
});

test('gathering quantities reach starter actions, supply inventory targets, and local dirt', async t => {
    const rootDir = await setup(t);
    const store = createAutoportingStore(rootDir);
    const runner = new NativeChainRunner(null, { rootDir });
    const { profile, revision } = await store.read();
    assert.equal(profile.quantities, undefined);
    for (const quantities of [{ build: 2 }, { iron_collect: 65 }, { starter_stone: 0 }, { tree_pickup: 2.5 }, { flint_collect: '3' }]) {
        await assert.rejects(store.save({ revision, profile: { ...profile, quantities } }), { status: 400 });
    }
    profile.quantities = { tree_pickup: 5, starter_stone: 6, starter: 7, iron_collect: 9, flint_collect: 2, dirt_collect: 4 };
    const saved = await store.save({ revision, profile });
    assert.deepEqual((await store.read()).profile, saved.profile);
    const entries = await runner.loadEntries();
    const starter = entries.find(entry => entry.id === 'native-autoporting-v1-starter');
    for (const [id, command, quantity] of [
        ['collect_initial_logs', '!collectBlocks("any_log", 5)', 5],
        ['collect_first_stone', '!collectStarterStone(6)', 6],
        ['collect_remaining_stone', '!collectStarterStone(6)', 6],
        ['collect_post_tool_logs', '!collectBlocks("any_log", 7)', 7],
    ]) {
        const node = starter.instruction_chain_nodes.find(item => item.id === id);
        assert.equal(node.command, command);
        assert.equal(node.need_command, undefined);
        assert.equal(node.need.effects[0].count, quantity);
    }
    const supplies = entries.find(entry => entry.id === 'native-autoporting-v1-supplies');
    const plan = planNativeChain(supplies, { inventory_counts: { raw_iron: 3 } });
    assert.equal(plan.planned.find(node => node.id === 'collect_iron').executions, 6);
    assert.equal(plan.planned.find(node => node.id === 'collect_flint').repeat_until.count, 2);
    assert.equal(plan.planned.find(node => node.id === 'collect_flint').repeat_until.finish_at_drop, true);
    const portal = entries.find(entry => entry.id === 'native-autoporting-v1-portal');
    assert.equal(portal.instruction_chain_nodes.find(node => node.id === 'collect_anchor_local_dirt').command,
        '!collectPortalDirt("{{portal_symbolic_plan_path}}", 4)');
    assert.equal(entries.find(entry => entry.id === 'native-autoporting-v1').autoporting_dirt_quantity, true);
    profile.wiring.dirt_collect = 'skip';
    profile.wiring.iron_search = 'skip';
    await store.save({ revision: saved.revision, profile });
    const skipped = await runner.loadEntries();
    assert.equal(skipped.find(entry => entry.id === 'native-autoporting-v1').autoporting_dirt_quantity, undefined);
    assert(!skipped.find(entry => entry.id === supplies.id).preflight.targets.some(target => target.key === 'raw_iron'));
});

test('the command router waits for BODY status with the Autoporting request ID', async () => {
    const body = new EventEmitter();
    const profile = { version: 1, search: 'eye', navigation: 'off_steps', approach: 'clearance', pickup: 'planner_first' };
    body.request = async (type, payload) => {
        assert.equal(type, 'task.autoporting_tree');
        assert.equal(payload.count, 3);
        assert.deepEqual(payload.profile, profile);
        body.emit('task.status', { task: 'collect_blocks', request_id: 'unrelated', state: 'succeeded' });
        body.emit('task.status', { task: 'collect_blocks', request_id: payload.request_id, state: 'succeeded',
            collected: 3, selected_plank_type: 'oak_planks' });
        return {};
    };
    const router = new NativeCommandRouter(body);
    const result = await router.execute('!collectBlocks("any_log", 3)', {
        autoportingTree: profile, waitForCompletion: true, recordMotionTrajectory: false,
    });
    assert.equal(result.collected, 3);
    assert.equal(result.selected_plank_type, 'oak_planks');
});

test('a verified state request ignores the background BODY stream', async () => {
    const body = new EventEmitter();
    body.request = async (type, payload) => {
        assert.equal(type, 'state.request');
        assert.ok(payload.state_request_id);
        body.emit('state.telemetry', { inventory_counts: { oak_log: 5 } });
        body.emit('state.telemetry', { state_request_id: payload.state_request_id, inventory_counts: { oak_log: 1 } });
        return {};
    };
    const router = new NativeCommandRouter(body);
    const state = await router.execute('!state', { freshState: true, waitForCompletion: true, recordMotionTrajectory: false });
    assert.equal(state.inventory_counts.oak_log, 1);
});

test('Autoporting searches for any logs after a TREE failure and only requests the missing logs', async () => {
    const body = new EventEmitter();
    const profile = { version: 1, search: 'eye', navigation: 'off_steps', approach: 'clearance', pickup: 'planner_first' };
    const calls = [];
    const phases = [];
    body.request = async (type, payload) => {
        calls.push({ type, payload });
        body.emit('task.status', { task: 'collect_blocks', request_id: payload.request_id,
            ...(type === 'task.autoporting_tree'
                ? { state: 'failed', reason: 'TREE_HARVEST_TIMEOUT', collected: 1 }
                : { state: 'succeeded', collected: 2, selected_plank_type: 'birch_planks' }) });
        return {};
    };
    const router = new NativeCommandRouter(body);
    const result = await router.execute('!collectBlocks("any_log", 3)', {
        autoportingTree: profile, waitForCompletion: true, recordMotionTrajectory: false,
        onStatus: (_, status) => phases.push(status.phase),
    });
    assert.deepEqual(calls.map(({ type, payload }) => [type, payload.count]),
        [['task.autoporting_tree', 3], ['task.collect_blocks', 2]]);
    assert.equal(calls[1].payload.block, 'any_log');
    assert.equal(calls[1].payload.wood_search, true);
    assert.notEqual(calls[1].payload.request_id, calls[0].payload.request_id);
    assert.ok(phases.includes('wood_search_fallback'));
    assert.equal(result.requested, 3);
    assert.equal(result.collected, 3);
    assert.equal(result.selected_plank_type, 'birch_planks');
});

test('an Autoporting interruption never starts fallback mining', async () => {
    const body = new EventEmitter();
    body.request = async (type, payload) => {
        assert.equal(type, 'task.autoporting_tree');
        body.emit('task.status', { task: 'collect_blocks', request_id: payload.request_id,
            state: 'interrupted', reason: 'cancelled' });
        return {};
    };
    const router = new NativeCommandRouter(body);
    await assert.rejects(router.execute('!collectBlocks("any_log", 3)', {
        autoportingTree: { version: 1, search: 'eye', navigation: 'off_steps', approach: 'clearance', pickup: 'planner_first' },
        waitForCompletion: true, recordMotionTrajectory: false,
    }), /cancelled/);
});

test('a missing saved TREE graph still starts wood search', async t => {
    const rootDir = await setup(t);
    const body = new EventEmitter();
    body.request = async (type, payload) => {
        assert.equal(type, 'task.collect_blocks');
        assert.equal(payload.count, 2);
        body.emit('task.status', { task: 'collect_blocks', request_id: payload.request_id,
            state: 'succeeded', collected: 2 });
        return {};
    };
    const router = new NativeCommandRouter(body, { rootDir });
    const result = await router.execute('!collectBlocks("any_log", 2)', {
        autoportingTree: { version: 1, search: 'graph_match', navigation: 'off_steps', approach: 'clearance', pickup: 'direct_first' },
        waitForCompletion: true, recordMotionTrajectory: false,
    });
    assert.equal(result.collected, 2);
    assert.match(result.wood_search_fallback, /Save a TREE graph/);
});

test('only need-based table placement requires the workspace prepared by BODY', async () => {
    const body = new EventEmitter();
    const requests = [];
    body.request = async (type, payload) => {
        requests.push({ type, payload });
        return {};
    };
    const router = new NativeCommandRouter(body);
    await router.execute('!placeStarterCraftingTable()', { requirePreparedWorkspace: true });
    await router.execute('!placeStarterCraftingTable()');
    assert.deepEqual(requests, [
        { type: 'task.starter_place_table', payload: { source: 'AUTONOMOUS', require_prepared_workspace: true } },
        { type: 'task.starter_place_table', payload: { source: 'AUTONOMOUS' } },
    ]);
});

test('portal scaffold recovery gathers bound-anchor dirt only before construction begins', async t => {
    const rootDir = await setup(t);
    const plan = path.join(rootDir, 'test-plan.json');
    await writeFile(plan, JSON.stringify({ symbolic_schema: 'portal_symbolic_plan_v1',
        portal_anchor: { x: 1, y: 64, z: 2 }, actions: [{ fields: { requirements: { dirt: 1 } } }] }));
    const body = new EventEmitter();
    const requests = [];
    let started = 0;
    let actionIndex = 0;
    body.request = async (type, payload) => {
        requests.push({ type, payload });
        if (type === 'replay.start') {
            body.emit('replay.status', ++started === 1 ? { state: 'failed',
                reason: 'PORTAL_PREFLIGHT_MISSING:portal_scaffold:2/6', action_index: actionIndex }
                : { state: 'succeeded' });
        }
        if (type === 'task.collect_portal_dirt') body.emit('task.status', { task: 'collect_blocks', state: 'succeeded' });
        return {};
    };
    const router = new NativeCommandRouter(body, { rootDir });
    const options = { waitForCompletion: true, recordMotionTrajectory: false, autoportingScaffoldDirt: { count: 1 } };
    await router.execute(`!replayMotorProgram ${plan}`, options);
    assert.equal(requests.find(({ type }) => type === 'task.collect_portal_dirt').payload.count, 7);
    assert.equal(started, 2);
    requests.length = 0;
    started = 0;
    actionIndex = 10;
    await assert.rejects(router.execute(`!replayMotorProgram ${plan}`, options), /PORTAL_PREFLIGHT_MISSING/);
    assert.ok(!requests.some(({ type }) => type === 'task.collect_portal_dirt'));
});

test('task dispatch carries the selected traverser', async () => {
    const body = new EventEmitter();
    const calls = [];
    body.request = async (type, payload) => { calls.push({ type, payload }); };
    const router = new NativeCommandRouter(body);
    const options = { autoportingTraversal: 'classical_local_astar', recordMotionTrajectory: false };
    await router.execute('!useOn("bucket", "water")', options);
    assert.equal(calls[0].type, 'task.use_on');
    assert.equal(calls[0].payload.traversal, 'classical_local_astar');
});

const treeDefinition = {
    matchType: 'relation',
    nodes: ['crown', 'trunk'],
    edges: [{ from: 'trunk', to: 'crown', distance: 'touching' }],
    nodeAttributes: {
        trunk: { blockId: 'oak_log' },
        crown: { blockId: 'oak_leaves' },
    },
};

const treeScan = {
    origin: { x: 0, y: 64, z: 0 },
    materials: [{ id: 'minecraft:oak_leaves', log: false }, { id: 'minecraft:oak_log', log: true }],
    cells: [
        [1, 64, 0, 1], [1, 65, 0, 1], // a closer partial match
        [8, 65, 0, 1], [8, 63, 0, 1], [8, 64, 0, 1], [8, 66, 0, 0],
        [16, 64, 0, 1], [16, 65, 0, 1], [16, 66, 0, 0],
    ],
};

test('graph search reads the latest structure and saved Is exclusion', async t => {
    const root = await setup(t);
    const file = graphletWiringPath(root, 'andy');
    const wiring = createGraphletWiring(file);
    await assert.rejects(loadTreeGraph(root, 'andy'), /Structure Dotting/);

    await wiring.set('TREE', treeDefinition);
    const previous = await loadTreeGraph(root, 'andy');
    assert.deepEqual(matchTreeGraph(previous, treeScan).root, { x: 8, y: 63, z: 0 });

    await wiring.set('TREE', { ...treeDefinition, edges: [{ from: 'trunk', to: 'crown', direction: 'down' }] });
    assert.equal(matchTreeGraph(await loadTreeGraph(root, 'andy'), treeScan), null);
    assert.ok(matchTreeGraph(previous, treeScan));

    await wiring.set('TREE', treeDefinition);
    await wiring.set('OTHER_LOG', { matchType: 'relation', nodes: ['log'], edges: [],
        nodeAttributes: { log: { blockId: 'oak_log' } } });
    await writeFile(path.join(path.dirname(file), 'concept-teaching.json'),
        JSON.stringify({ rules: [{ source: 'OTHER_LOG', target: 'TREE' }] }));
    assert.equal(matchTreeGraph(await loadTreeGraph(root, 'andy'), treeScan), null);
});

test('TREE graph search returns the nearest complete match and the lowest log of its trunk', () => {
    const rule = prepareTreeGraph(treeDefinition);
    const match = matchTreeGraph(rule, treeScan);
    assert.deepEqual(match.root, { x: 8, y: 63, z: 0 });
    assert.deepEqual(match.nodes.map(({ role, voxelCount }) => [role, voxelCount]), [['crown', 1], ['trunk', 3]]);
    assert.deepEqual(match.edges.map(({ from, to, distance }) => [from, to, distance]), [['trunk', 'crown', 'touching']]);
    assert.deepEqual(match.logs.map(log => log.y), [63, 64, 65]);
    assert.equal(matchTreeGraph(rule, { ...treeScan, cells: treeScan.cells.slice(0, 2) }), null);
    assert.equal(matchTreeGraph(prepareTreeGraph({
        ...treeDefinition, edges: [{ from: 'trunk', to: 'crown', direction: 'down' }],
    }), treeScan), null);
    const visibleRoot = { x: 16, y: 65, z: 0 };
    assert.deepEqual(matchTreeGraph(rule, { ...treeScan, visible_root: visibleRoot }).root, { ...visibleRoot, y: 64 });
    assert.equal(matchTreeGraph(rule, { ...treeScan, visible_root: { x: 1, y: 64, z: 0 } }), null);
});

test('TREE graph search skips a rejected branch even when a later scan gives its blob a different anchor', () => {
    const rule = prepareTreeGraph(treeDefinition);
    const rejectedBranch = { x: 8, y: 64, z: 0 };
    const sweep = { ...treeScan, rejected_roots: [rejectedBranch] };
    assert.deepEqual(matchTreeGraph(rule, sweep)?.root, { x: 16, y: 64, z: 0 });
    assert.equal(matchTreeGraph(rule, { ...sweep, visible_root: { x: 8, y: 65, z: 0 } }), null);
    assert.deepEqual(matchTreeGraph(rule, { ...sweep, visible_root: { x: 16, y: 65, z: 0 } })?.root,
        { x: 16, y: 64, z: 0 });
});

test('graph search acquires Live and refines a visible tree before releasing Live', async t => {
    const rootDir = await setup(t);
    const memory = path.join(rootDir, 'bots/andy/long-term-memory');
    await mkdir(memory);
    await writeFile(path.join(memory, 'graphlet-wiring.json'), JSON.stringify({ rules: { TREE: treeDefinition } }));
    const store = createAutoportingStore(rootDir);
    const { revision, profile } = await store.read();
    profile.wiring.tree_search = 'graph_match';
    await store.save({ revision, profile });
    const runner = new NativeChainRunner(null, { rootDir });
    const starter = (await runner.loadEntries()).find(entry => entry.id === 'native-autoporting-v1-starter');
    const treeProfile = starter.instruction_chain_nodes.find(node => node.id === 'collect_initial_logs').autoporting_tree;
    assert.equal(treeProfile.search, 'graph_match');
    assert.equal(treeProfile.navigation, profile.wiring.tree_navigation);

    const body = new EventEmitter();
    let requestId;
    let live = false;
    body.request = async (type, payload) => {
        assert.equal(live, true);
        if (type === 'task.autoporting_tree_sweep') {
            requestId = payload.request_id;
            assert.deepEqual(payload.materials, treeScan.materials.map(({ id }) => id));
            body.emit('autoporting.tree_scan', { request_id: 'other', scan_id: 0 });
            body.emit('autoporting.tree_scan', { ...treeScan, cells: treeScan.cells.slice(0, 2),
                sweep_complete: false, request_id: requestId, scan_id: 1 });
        } else {
            assert.equal(type, 'task.autoporting_tree_match');
            assert.equal(payload.request_id, requestId);
            if (payload.scan_id === 1) {
                assert.equal(payload.match, null);
                body.emit('autoporting.tree_scan', { ...treeScan, cells: treeScan.cells.slice(-2),
                    sweep_complete: false, request_id: requestId, scan_id: 2 });
            } else if (payload.scan_id === 2) {
                assert.deepEqual(payload.match.root, { x: 16, y: 65, z: 0 });
                body.emit('autoporting.tree_scan', { ...treeScan, visible_root: payload.match.root,
                    request_id: requestId, scan_id: 3 });
            } else {
                assert.equal(payload.scan_id, 3);
                assert.deepEqual(payload.match.root, { x: 16, y: 64, z: 0 });
                body.emit('task.status', { task: 'collect_blocks', request_id: requestId, state: 'succeeded',
                    selected_tree: payload.match });
            }
        }
        return {};
    };
    const router = new NativeCommandRouter(body, { rootDir, startTreeGraphLive: async () => {
        live = true;
        return () => { live = false; };
    } });
    const result = await router.execute('!collectBlocks("any_log", 3)', {
        autoportingTree: treeProfile, waitForCompletion: true, recordMotionTrajectory: false,
    });
    assert.equal(result.selected_tree.nodes.length, 2);
    assert.equal(live, false);
    assert.equal(body.listenerCount('autoporting.tree_scan'), 0);
});
