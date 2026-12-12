import { inventoryItemCount } from './chain_preflight.js';
import { sequenceNodes } from './chain_sequence.js';

const ingredient = (key, count = 1) => ({ key, count, consume: true });
const effect = (key, count = 1) => ({ key, count });
const need = (requirements, effects, options = {}) => ({ requirements, effects, ...options });

const stone = '#crafting_stone';
const stoneTool = '@stone_tool';
const ironTool = '@iron_tool';
const diamondTool = '@diamond_tool';
const furnaceAccess = '@furnace_access';
const smeltFuel = '@smelt_fuel';
const station = '@crafting_access';
const nearby = '@nearby_crafting_table';
const boundTable = '@bound_table';
const workspace = '@workspace';
const worksite = '@worksite';
const localStone = '@local_stone';
const tableSetup = '@table_setup';
const returned = '@returned_to_dig_start';
const recovered = '@recovered_table';
const returnReady = '@starter_return_ready';
const weakPickaxes = ['wooden', 'golden'];
const ironPickaxes = ['stone', 'copper', 'iron', 'diamond', 'netherite'];
const diamondPickaxes = ['iron_pickaxe', 'diamond_pickaxe', 'netherite_pickaxe'];
const stonePickaxes = [...weakPickaxes, ...ironPickaxes].map(material => material + '_pickaxe');

const stationUse = effect(station);
const closesStation = { invalidates: [station] };
const woodReserveCosts = [effect('stone_pickaxe'), effect('stone_axe'), effect('stone_shovel'), effect('furnace')];
const definitions = {
    collect_initial_logs: need([], [effect('#logs')], { cost: 4 }),
    find_dig_worksite: need([], [effect(worksite)]),
    dig_down_until_stoneish: need([effect(worksite)], [effect(localStone), effect(tableSetup)]),
    craft_initial_planks: need([ingredient('#logs')], [effect('#planks', 4)], { max_batch: 1, cost: 2 }),
    craft_table: need([ingredient('#planks', 4)], [effect('crafting_table')], { cost: 3 }),
    craft_sticks: need([ingredient('#planks', 2)], [effect('stick', 4)]),
    ensure_crafting_workspace: need([effect('crafting_table'), effect(tableSetup)], [effect(workspace)], {
        retry_on: ['UNVERIFIED_EFFECT', 'NO_LOCAL_CRAFTING_WORKSPACE'],
    }),
    place_crafting_table: need([effect(workspace), ingredient('crafting_table')], [effect(boundTable), effect(nearby)], {
        retry_on: ['PREPARED_CRAFTING_WORKSPACE_CHANGED'],
    }),
    open_crafting_table: need([effect(nearby)], [stationUse]),
    craft_wooden_pickaxe: need([ingredient('#planks', 3), ingredient('stick', 2), stationUse],
        [effect('wooden_pickaxe'), effect(stoneTool)], closesStation),
    collect_first_stone: need([effect(stoneTool), effect(localStone)], [effect(stone)], { cost: 2 }),
    craft_stone_pickaxe: need([ingredient(stone, 3), ingredient('stick', 2), stationUse], [effect('stone_pickaxe'), effect(stoneTool)], closesStation),
    collect_remaining_stone: need([effect(stoneTool), effect(localStone)], [effect(stone)], { cost: 3 }),
    craft_stone_axe: need([ingredient(stone, 3), ingredient('stick', 2), stationUse], [effect('stone_axe')], closesStation),
    craft_stone_shovel: need([ingredient(stone), ingredient('stick', 2), stationUse], [effect('stone_shovel')], closesStation),
    craft_furnace: need([ingredient(stone, 8), stationUse], [effect('furnace')], closesStation),
    recover_crafting_table: need([effect(boundTable)], [effect('crafting_table'), effect(recovered)], {
        requires_existing: [boundTable], invalidates: [boundTable, nearby, station],
    }),
    reach_surface: need([], [effect(returned)], { invalidates: [workspace, localStone] }),
    collect_post_tool_logs: need([], [effect('#logs')], { cost: 3 }),
    craft_final_planks: need([ingredient('#logs')], [effect('#planks', 4)], { max_batch: 1 }),
};

const craftedGoals = {
    craft_wooden_pickaxe: 'wooden_pickaxe',
    craft_stone_pickaxe: 'stone_pickaxe',
    craft_stone_axe: 'stone_axe',
    craft_stone_shovel: 'stone_shovel',
    craft_furnace: 'furnace',
};

export function addStarterNeeds(entry, ordinaryStone) {
    const ids = new Set(entry.instruction_chain_nodes.map(node => node.id));
    const woodReserves = ids.has('verify_starter_pack');
    const goals = Object.entries(craftedGoals).filter(([id]) => woodReserves || ids.has(id)).map(([, key]) => effect(key));
    if (woodReserves || (ids.has('craft_table') && ids.has('recover_crafting_table'))) goals.push(effect('crafting_table'));
    return {
        ...entry,
        preflight: { completion_evidence: { inventory: woodReserves
            ? [...goals, effect('#planks', 24), effect('#logs', 3)] : goals } },
        need_execution: { goals, starter: true, wood_reserves: woodReserves, observations: {
            [stoneTool]: { items: stonePickaxes, min_durability: 1 },
        } },
        instruction_chain_nodes: entry.instruction_chain_nodes.map(node => {
            const model = definitions[node.id];
            if (!model) return node;
            const requirements = model.requirements.filter(input => {
                if (input.key === worksite) return ids.has('find_dig_worksite');
                if (input.key === localStone || input.key === tableSetup) return !ordinaryStone && ids.has('dig_down_until_stoneish')
                    && ids.has('collect_first_stone');
                return true;
            });
            const afterTools = node.id === 'collect_post_tool_logs' || node.id === 'craft_final_planks';
            const countable = ['collect_initial_logs', 'collect_post_tool_logs', 'craft_initial_planks',
                'craft_final_planks', 'collect_first_stone', 'collect_remaining_stone', 'craft_sticks'].includes(node.id);
            return {
                ...node,
                // The saved command is still readable in the sequence view.
                ...(countable && !node.autoporting_quantity && {
                    need_command: node.command.replace(/\b\d+\)$/, '{{count}})'),
                    need_label: node.label.replace(/\bx\d+\b/, 'x{{count}}'),
                }),
                need: {
                    ...model, requirements,
                    ...(node.autoporting_quantity && { effects: model.effects.map(output => ({ ...output, count: node.autoporting_quantity })) }),
                    ...(afterTools && { requires_existing: woodReserveCosts.map(({ key }) => key)
                        .filter(key => goals.some(goal => goal.key === key)) }),
                },
            };
        }),
    };
}

export function addResourceSupplyNeeds(starter, supplies, requirePickaxe, objective) {
    const targets = supplies.preflight.targets;
    const goals = targets.map(({ key, count }) => effect(key, count));
    if (requirePickaxe) goals.push(effect(stoneTool));
    const setup = starter.instruction_chain_nodes.filter(node => node.need
        && !['craft_stone_axe', 'craft_stone_shovel', 'collect_post_tool_logs', 'craft_final_planks'].includes(node.id));
    const canReturn = setup.some(node => node.id === 'reach_surface');
    const recoverBeforeReturn = canReturn && setup.some(node => node.id === 'recover_crafting_table');
    const outdoor = canReturn ? [effect(returned)] : [];
    const recoverBeforeTravel = recoverBeforeReturn ? [effect(returnReady)] : [];
    // Harvest wood for fuel before reserving the cobblestone it can spend on travel.
    const furnaceSupplies = objective === 'diamond' ? [effect(smeltFuel), effect(furnaceAccess)]
        : [effect(furnaceAccess), effect(smeltFuel)];
    const models = {
        collect_iron: need([effect(ironTool), ...outdoor], [effect('raw_iron')]),
        smelt_iron: need([ingredient('raw_iron'), ...furnaceSupplies], [effect('iron_ingot')], {
            invalidates: [smeltFuel, station],
        }),
        craft_bucket: need([ingredient('iron_ingot', 3), stationUse], [effect('bucket')], closesStation),
        craft_iron_pickaxe: need([ingredient('stick', 2), ingredient('iron_ingot', 3), stationUse],
            [effect('iron_pickaxe'), effect(diamondTool)], closesStation),
        collect_diamond: need([effect(diamondTool), ...outdoor, ...recoverBeforeTravel], [effect('diamond')]),
        fill_water: need([ingredient('bucket'), ...outdoor, ...recoverBeforeTravel], [effect('water_bucket')]),
        collect_flint: need(outdoor, [effect('flint')], { repeat_from_inventory: true }),
        craft_ignition: need([ingredient('iron_ingot'), ingredient('flint')], [effect('flint_and_steel')]),
    };
    const planks = setup.find(node => node.id === 'craft_initial_planks');
    const firstStone = setup.find(node => node.id === 'collect_first_stone');
    const allowOrdinaryStoneFallback = objective === 'diamond'
        && firstStone?.need.requirements.some(({ key }) => key === localStone);
    const starterNodes = setup.map(node => {
        if (node.id === 'craft_stone_pickaxe') return { ...node, need: {
            ...node.need, effects: [...node.need.effects, effect(ironTool)],
        } };
        if (node.id === 'craft_furnace') return { ...node, need: {
            ...node.need, effects: [...node.need.effects, effect(furnaceAccess)],
        } };
        if (node.id === 'dig_down_until_stoneish') return { ...node, need: {
            ...node.need, invalidates: [returned],
        } };
        if (allowOrdinaryStoneFallback && node.id === 'ensure_crafting_workspace') return { ...node, need: {
            ...node.need, requirements: node.need.requirements.filter(({ key }) => key !== tableSetup),
        } };
        if (recoverBeforeReturn && node.id === 'place_crafting_table') return { ...node, need: {
            ...node.need, invalidates: [returnReady],
        } };
        if (recoverBeforeReturn && node.id === 'reach_surface') return { ...node, need: {
            ...node.need, requirements: [effect(returnReady)],
        } };
        if (recoverBeforeReturn && node.id === 'recover_crafting_table') return { ...node, need: {
            ...node.need, effects: [...node.need.effects, effect(returnReady)],
        } };
        return node;
    });
    if (allowOrdinaryStoneFallback) {
        starterNodes.push({
            id: 'collect_stone_after_blocked_worksite',
            label: 'collect ordinary stone x{{count}}',
            command: '!collectBlocks("stone", 1)',
            need_command: '!collectBlocks("stone", {{count}})',
            need: need([effect(stoneTool)], [effect(stone)], { cost: 6 }),
        });
    }
    if (planks && supplies.instruction_chain_nodes.some(node => node.id === 'smelt_iron')) {
        starterNodes.push({ ...planks, id: 'craft_smelting_fuel', label: 'craft planks for smelting fuel',
            need_label: undefined, need_command: undefined,
            command: '!craftRecipe("{{selected_plank_type}}", 1)',
            need: need([ingredient('#logs')], [effect('#planks', 4), effect(smeltFuel)]),
        });
    }
    const supplyNodes = supplies.instruction_chain_nodes.map(node => {
        const batchable = ['collect_iron', 'smelt_iron', 'collect_flint'].includes(node.id);
        return { ...node, need: models[node.id],
            ...(batchable && {
                need_command: node.command.replace(/(?:\d+|\{\{count\}\})\)$/, '{{count}})'),
                need_label: node.id === 'collect_flint' ? 'collect flint from gravel x{{count}}'
                    : node.label.replace(/\bx\d+\b/, 'x{{count}}'),
            }),
        };
    });
    return { ...supplies,
        instruction_chain_nodes: sequenceNodes([...starterNodes, ...supplyNodes], { regenerate: true }),
        need_execution: {
            goals, starter: true, resource_supplies: true,
            observations: { ...starter.need_execution.observations,
                [ironTool]: { items: ironPickaxes.map(material => material + '_pickaxe'), min_durability: 1 },
                [diamondTool]: { items: diamondPickaxes, min_durability: 1 },
            },
        },
    };
}

function smeltingFuelAvailable(state, requested) {
    return (state.inventory ?? []).some(stack => {
        if (stack.slot >= 36) return false;
        const item = String(stack.item).replace(/^minecraft:/, '');
        // Older BODY snapshots omit registry fuel values.
        const fallback = item === 'coal' || item === 'charcoal' ? 1600 : item === 'coal_block' ? 16000
            : item === 'stick' ? 100
                : /^(?!(?:crimson|warped)_).+_(?:planks|log)$/.test(item) ? 300 : 0;
        return item !== 'lava_bucket' && (stack.fuel_ticks ?? fallback) * stack.count >= requested * 200;
    });
}

function samePosition(left, right) {
    return left && right && ['x', 'y', 'z'].every(key => left[key] === right[key]);
}

function closeTo(state, coordinate, horizontal, vertical) {
    return coordinate && state.on_ground === true && Math.abs(state.y - coordinate.y) <= vertical
        && Math.hypot(state.x - coordinate.x, state.z - coordinate.z) <= horizontal;
}

export function createStarterNeeds(entry) {
    const base = entry.need_execution;
    const ids = new Set(entry.instruction_chain_nodes.map(node => node.id));
    let digStart;
    let stoneStance;
    let placement;
    let tableRecovered = false;
    let workspaceTarget;
    let surfaceWorksite;
    let dimension;
    let returnedToSurface = false;

    return {
        record(node, result, before) {
            if (result?.state !== 'succeeded') return;
            dimension ??= before.dimension;
            if (node.id === 'find_dig_worksite') surfaceWorksite = result.completed_worksite?.feet;
            if (node.id === 'dig_down_until_stoneish' && result.reason === 'FOUND_STONE') {
                digStart = result.dig_start_position;
                returnedToSurface = false;
                stoneStance = result.stone_stance;
                workspaceTarget = null;
                placement = null;
                tableRecovered = false;
            }
            if (node.id === 'ensure_crafting_workspace') workspaceTarget = result.workspace_target;
            if (node.id === 'place_crafting_table') {
                placement = result.table_target;
                tableRecovered = false;
            }
            if (node.id === 'recover_crafting_table' && result.reason === 'crafting_table_recovered') {
                // BODY clears its active target when pickup succeeds. Bind recovery to the pre-action target.
                tableRecovered = Boolean(samePosition(placement, before.task?.starter_pack?.table_target)
                    && before.starter_need_evidence?.bound_table_present === true);
            }
        },

        definition(state) {
            const fresh = state.starter_need_evidence;
            if (!fresh) throw new Error('Autoporting need execution requires updated Andy BODY starter evidence');
            if (dimension != null && state.dimension !== dimension) throw new Error('Autoporting left the starter dimension');
            const starter = state.task?.starter_pack;
            const boundMatches = samePosition(placement, starter?.table_target);
            const nearbyTable = fresh.bound_table_nearby === true || (state.raycast?.block === 'minecraft:crafting_table'
                && Number.isFinite(state.raycast.distance) && state.raycast.distance <= 4);
            const atStone = samePosition(stoneStance, starter?.stone_stance) && fresh.at_stone_worksite === true;
            const count = key => inventoryItemCount(state, key);
            const needsBucket = base.goals.some(goal => goal.key === 'bucket' || goal.key === 'water_bucket' && !count('water_bucket'))
                && !count('bucket');
            const needsIgnition = base.goals.some(goal => goal.key === 'flint_and_steel') && !count('flint_and_steel');
            const ingotsNeeded = base.goals.find(goal => goal.key === 'iron_ingot')?.count ?? 0;
            const hasTool = key => (state.inventory ?? []).some(stack => base.observations[key]?.items.includes(
                String(stack.item).replace(/^minecraft:/, '')) && stack.count > 0 && stack.max_damage > stack.damage);
            const needsIronPickaxe = ids.has('craft_iron_pickaxe') && base.goals.some(goal =>
                goal.key === 'iron_pickaxe' && !count('iron_pickaxe')
                || goal.key === 'diamond' && !count('diamond') && !hasTool(diamondTool));
            const smeltCount = Math.max(0, 3 * (Number(needsBucket) + Number(needsIronPickaxe))
                + Number(needsIgnition) + ingotsNeeded - count('iron_ingot'));
            const nearbyFurnace = state.current_screen === 'FurnaceScreen' || state.raycast?.block === 'minecraft:furnace'
                && Number.isFinite(state.raycast.distance) && state.raycast.distance <= 4;
            const hasFurnace = count('furnace') > 0 || nearbyFurnace;
            const stoneDemand = [['stone_pickaxe', 3], ['stone_axe', 3], ['stone_shovel', 1], ['furnace', 8]]
                .filter(([key]) => base.goals.some(goal => goal.key === key) && inventoryItemCount(state, key) === 0)
                .reduce((total, [, count]) => total + count, 0);
            const supplyStone = base.resource_supplies && smeltCount && ids.has('smelt_iron')
                ? (hasFurnace ? 0 : 8) + (!hasTool(ironTool) && smeltCount > count('raw_iron') && ids.has('collect_iron') ? 3 : 0)
                : 0;
            if (closeTo(state, digStart, 0.3, 0.1) && starter?.operation === 'return_to_dig_start'
                && starter?.state === 'succeeded') returnedToSurface = true;
            const goals = [...base.goals];
            if (placement && ids.has('recover_crafting_table')) goals.push(effect(recovered));
            if (digStart && ids.has('reach_surface')) goals.push(effect(returned));
            if (base.wood_reserves) goals.push(effect('#planks', 24), effect('#logs', 3));
            return { ...base, goals, minimum_batches: base.resource_supplies && smeltCount ? { smelt_iron: smeltCount } : {}, facts: {
                [worksite]: closeTo(state, surfaceWorksite, 0.75, 0.5),
                [localStone]: atStone,
                [tableSetup]: atStone || count(stone) >= stoneDemand + supplyStone,
                [workspace]: samePosition(workspaceTarget, starter?.workspace_target) && fresh.workspace_available === true,
                [nearby]: nearbyTable,
                [station]: state.current_screen === 'CraftingScreen'
                    || Boolean(base.resource_supplies && !ids.has('open_crafting_table') && (nearbyTable || count('crafting_table'))),
                [boundTable]: Boolean(boundMatches && fresh.bound_table_present === true),
                [returned]: returnedToSurface || Boolean(base.resource_supplies && !digStart),
                [returnReady]: !placement || tableRecovered,
                [furnaceAccess]: hasFurnace,
                [smeltFuel]: smeltingFuelAvailable(state, Math.max(1, smeltCount)),
                [recovered]: tableRecovered && fresh.bound_table_present === false
                    && inventoryItemCount(state, 'crafting_table') >= 1,
            } };
        },
    };
}
