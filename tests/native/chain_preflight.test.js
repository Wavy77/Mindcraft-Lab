import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { inventoryItemCount, planNativeChain } from '../../src/native/chain_preflight.js';
import { nativeChainInternals } from '../../src/native/chain_runner.js';

const chains = JSON.parse(await readFile(new URL('../../bots/andy/native_chains.json', import.meta.url), 'utf8'));
const waterBucket = chains.entries.find((entry) => entry.target_item === 'water_bucket');
const stick = chains.entries.find((entry) => entry.target_item === 'stick');
const flintAndSteel = chains.entries.find((entry) => entry.target_item === 'flint_and_steel');
const constructNether = chains.entries.find((entry) => entry.id === 'native-construct-nether-prerequisites-v1');
const portalSupplies = chains.entries.find((entry) => entry.id === 'native-nether-preparation-after-starter-v1');
const constructNetherChildren = nativeChainInternals.composedChildren(
    constructNether,
    chains.entries,
);
const woodenDoor = chains.entries.find((entry) => entry.target_item === '#wooden_door');

test('native P scan completes without commands when the final target is anywhere in inventory', () => {
    const plan = planNativeChain(waterBucket, {
        inventory_counts: { 'minecraft:water_bucket': 1 },
        hotbar: Array.from({ length: 9 }, (_, slot) => ({ slot, item: 'air', count: 0 })),
    });
    assert.equal(plan.complete, true);
    assert.deepEqual(plan.planned, []);
});

test('water-bucket bootstrap gathers three logs and crafts their planks before workstation work', () => {
    const plan = planNativeChain(waterBucket, { inventory_counts: {} });

    assert.deepEqual(plan.planned.slice(0, 2).map(({ id, executions }) => [id, executions]), [
        ['collect_logs', 3],
        ['craft_planks', 3],
    ]);
    assert.equal(plan.planned.filter(({ id }) => id === 'collect_logs').length, 1);
    assert.equal(plan.planned.filter(({ id }) => id === 'craft_planks').length, 1);
    assert.ok(plan.planned.findIndex(({ id }) => id === 'craft_table') > 1);
});

test('native P scan selects only the unmet dependency suffix when a bucket already exists', () => {
    const plan = planNativeChain(waterBucket, {
        inventory_counts: { 'minecraft:bucket': 1 },
    });
    assert.deepEqual(plan.planned.map(({ id, executions }) => [id, executions]), [
        ['fill_water_bucket', 1],
    ]);
});

test('plank repair acquires one log when movement consumed part of the planned plank budget', () => {
    assert.equal(nativeChainInternals.acquisitionEntryFor(chains.entries, '#planks'), null);
    const repair = nativeChainInternals.synthesizedAcquisitionEntry(waterBucket, '#planks');
    assert.equal(repair.id, 'native-obtain-water-bucket-v1::repair::#planks');
    const targeted = nativeChainInternals.withTargetCount(repair, '#planks', 3);
    const plan = planNativeChain(targeted, {
        inventory_counts: { 'minecraft:acacia_planks': 2 },
    });
    assert.deepEqual(plan.planned.map(({ id, executions }) => [id, executions]), [
        ['collect_logs', 1],
        ['craft_planks', 1],
    ]);
    assert.equal(plan.bindings.selected_plank_type, 'acacia_planks');
});

test('native water-bucket P signal resumes at craft bucket when three ingots exist', () => {
    const plan = planNativeChain(waterBucket, {
        inventory_counts: { 'minecraft:iron_ingot': 3 },
    });
    assert.deepEqual(plan.planned.map(({ id, executions }) => [id, executions]), [
        ['craft_bucket', 1],
        ['fill_water_bucket', 1],
    ]);
    assert.equal(plan.resume.start, 'craft_bucket');
    assert.equal(plan.decisions.find(({ id }) => id === 'collect_logs').satisfied, true);
    assert.equal(plan.decisions.find(({ id }) => id === 'craft_bucket').satisfied, false);
});

test('native P scan computes deficit-aware quantities and infers successful outputs', () => {
    const plan = planNativeChain(waterBucket, {
        inventory_counts: {
            'minecraft:crafting_table': 1,
            'minecraft:stone_pickaxe': 1,
            'minecraft:furnace': 1,
            'minecraft:raw_iron': 1,
            'minecraft:iron_ingot': 1,
            'minecraft:oak_planks': 3,
        },
    });
    assert.deepEqual(plan.planned.map(({ id, executions }) => [id, executions]), [
        ['collect_raw_iron', 1],
        ['smelt_iron', 2],
        ['craft_bucket', 1],
        ['fill_water_bucket', 1],
    ]);
});

test('native P scan uses main-inventory counts to derive wood bindings', () => {
    const woodenSword = chains.entries.find((entry) => entry.target_item === 'wooden_sword');
    const plan = planNativeChain(woodenSword, {
        inventory_counts: {
            'minecraft:spruce_log': 2,
            'minecraft:crafting_table': 1,
            'minecraft:stick': 2,
        },
    });
    assert.equal(plan.bindings.selected_log_type, 'spruce_log');
    assert.equal(plan.bindings.selected_plank_type, 'spruce_planks');
    assert.deepEqual(plan.planned.map(({ id, executions }) => [id, executions]), [
        ['craft_planks', 1],
        ['craft_wooden_sword', 1],
    ]);
});

test('obtain-stick chain gathers one log and converts it through planks into sticks', () => {
    const plan = planNativeChain(stick, { inventory_counts: {} });
    assert.equal(stick.instruction, 'obtain stick');
    assert.deepEqual(plan.planned.map(({ id, executions }) => [id, executions]), [
        ['collect_logs', 1],
        ['craft_planks', 1],
        ['craft_sticks', 1],
    ]);
});

test('wooden-door family preflight accepts any wood species and derives the matching recipe', () => {
    assert.equal(inventoryItemCount({ inventory_counts: { 'minecraft:acacia_door': 1 } }, '#wooden_door'), 1);
    assert.equal(planNativeChain(woodenDoor, {
        inventory_counts: { 'minecraft:spruce_door': 1 },
    }).complete, true);
    const plan = planNativeChain(woodenDoor, { inventory_counts: {} });
    assert.deepEqual(plan.planned.map(({ id, executions }) => [id, executions]), [
        ['collect_logs', 1],
        ['craft_planks', 1],
        ['craft_table', 1],
        ['collect_logs', 2],
        ['craft_planks', 2],
        ['craft_door', 1],
    ]);
});

test('reported task material deficits drive the failure edge even when the node has no declared input', () => {
    const deficits = nativeChainInternals.missingNodeMaterials(
        { label: 'collect gravel' },
        { inventory_counts: {} },
        {
            status: {
                reason: 'MISSING_MATERIAL:WOODEN_DOOR',
                missing_materials: [{ item: '#wooden_door', required: 1, available: 0 }],
            },
        },
    );
    assert.deepEqual(deficits, [{ key: '#wooden_door', required: 1, available: 0, missing: 1 }]);
    assert.equal(nativeChainInternals.acquisitionEntryFor(chains.entries, '#wooden_door').id, woodenDoor.id);
});

test('native flint chain skips directly to gravel when its deterministic prerequisites exist', () => {
    const plan = planNativeChain(flintAndSteel, {
        inventory_counts: {
            'minecraft:crafting_table': 1,
            'minecraft:iron_ingot': 1,
            'minecraft:stone_shovel': 1,
        },
    });
    assert.deepEqual(plan.planned.map(({ id, executions }) => [id, executions]), [
        ['collect_flint', 1],
        ['craft_flint_and_steel', 1],
    ]);
});

test('native flint child resumes at shovel preparation when one ingot already exists', () => {
    const plan = planNativeChain(flintAndSteel, {
        inventory_counts: { 'minecraft:iron_ingot': 1 },
    });
    assert.deepEqual(plan.planned.map(({ id, executions }) => [id, executions]), [
        ['craft_stone_shovel', 1],
        ['collect_flint', 1],
        ['craft_flint_and_steel', 1],
    ]);
    assert.equal(plan.resume.start, 'craft_stone_shovel');
});

test('construct nether preserves ordered child-chain topology', () => {
    assert.deepEqual(constructNetherChildren.map(({ id }) => id), [
        'native-starter-kit-furnace-v1',
        'native-nether-preparation-after-starter-v1',
        'native-build-nether-portal-local-dirt-v1',
    ]);

    const completeState = {
        inventory_counts: {
            'minecraft:water_bucket': 1,
            'minecraft:flint_and_steel': 1,
        },
    };
    assert.equal(planNativeChain(waterBucket, completeState).complete, true);
    assert.equal(planNativeChain(flintAndSteel, completeState).complete, true);

    const needsIgnition = planNativeChain(flintAndSteel, {
        inventory_counts: {
            'minecraft:water_bucket': 1,
            'minecraft:crafting_table': 1,
            'minecraft:iron_ingot': 1,
            'minecraft:stone_shovel': 1,
        },
    });
    assert.deepEqual(needsIgnition.planned.map(({ id, executions }) => [id, executions]), [
        ['collect_flint', 1],
        ['craft_flint_and_steel', 1],
    ]);
});

test('portal supplies P scan descends to water after a bucket was already crafted', () => {
    const plan = planNativeChain(portalSupplies, {
        inventory_counts: {
            'minecraft:bucket': 1,
            'minecraft:iron_ingot': 1,
        },
    });
    assert.deepEqual(plan.decisions.map(({ id, satisfied }) => [id, satisfied]), [
        ['collect_iron', true], ['smelt_iron', true], ['craft_bucket', true],
        ['fill_water', false], ['collect_flint', false], ['craft_ignition', false],
    ]);
    assert.deepEqual(plan.planned.map(({ id, executions }) => [id, executions]), [
        ['fill_water', 1], ['collect_flint', 1], ['craft_ignition', 1],
    ]);
});

test('portal supplies P scan retains the full producer chain from an empty inventory', () => {
    const plan = planNativeChain(portalSupplies, { inventory_counts: {} });
    assert.deepEqual(plan.planned.map(({ id }) => id), [
        'collect_iron', 'smelt_iron', 'craft_bucket', 'fill_water',
        'collect_flint', 'craft_ignition',
    ]);
});
