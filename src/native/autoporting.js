import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { CONCEPT_APPROACH_TRIAL } from './concept_approach_trial.js';
import { sequenceNodes } from './chain_sequence.js';
import { PARKOUR_V1 } from './parkour/observation.js';
import { addResourceSupplyNeeds, addStarterNeeds } from './starter_needs.js';

const classicalTraversal = 'classical_local_astar';
const physicsDiffuserTraversal = 'physics-diffuser-reinforce';
const localTraverser = { [classicalTraversal]: 'Classical Local Traverser (A*)' };
const nativeTraversal = { native: 'Native task movement', ...localTraverser };
const conceptApproach = {
    [CONCEPT_APPROACH_TRIAL]: 'Concept approach with voxel recovery',
    [physicsDiffuserTraversal]: 'Physics Diffuser with reinforcement',
    voxel: 'Voxel A* approach',
    ...localTraverser,
};
const localDetails = {
    [classicalTraversal]: 'Uses the shared, bounded A* on loaded dry terrain. Travel can walk, climb one block and step down one block.',
    [physicsDiffuserTraversal]: 'Uses A* for stance selection and the physics diffuser for travel. Observed execution outcomes update the motor preferences. Falls back to the existing route planner when needed.',
};

const embodiedTreeSteering = {
    label: 'Embodied TREE steering',
    detail: 'Follows TREE evidence and uses local look-and-step exploration when evidence is weak. Uses the selected local tree movement algorithm.',
};

export const AUTOPORTING_ID = 'native-autoporting-v1';
export const AUTOPORTING_VERSION = 1;
export const autoportingObjectives = { portal: 'Light a Nether portal', diamond: 'Obtain a diamond' };
export const autoportingCloseSources = {
    learned: { label: 'Learned Close', detail: 'Uses the saved Close examples to score Andy’s position relative to the tree.' },
    regional: { label: 'Regional TREE evidence', detail: 'Uses CLOSE(TREE), the score from nearby logs and leaves in Andy’s current view.' },
};

// Options are ordered with the default first. The tree stages cooperate inside
// one BODY task and can revisit discovery and travel between individual logs.
const treeStages = ['tree_search', 'tree_navigation', 'tree_approach', 'tree_mine', 'tree_pickup'];
const sharedTaskStages = [
    treeStages,
    ['iron_search', 'iron', 'iron_collect'],
    ['diamond_search', 'diamond', 'diamond_collect'],
    ['water_search', 'water', 'water_fill'],
    ['flint_search', 'flint', 'flint_collect'],
    ['dirt_search', 'dirt_collect'],
];
const gatheringQuantities = {
    tree_pickup: { label: 'Logs per gathering action', help: 'Leave blank to gather the amount needed for starter crafting.' },
    starter_stone: { label: 'Cobblestone per gathering action', help: 'Applies to both starter stone collectors. Leave blank to gather what crafting needs.' },
    starter: { label: 'Logs per restocking action', help: 'Leave blank to gather what the wood reserves need.' },
    iron_collect: { label: 'Raw iron to stock', help: 'Counts raw iron already in inventory. Leave blank to gather what smelting needs.' },
    flint_collect: { label: 'Flint to stock', help: 'Counts flint already in inventory. An explicit target uses up to 64 gravel attempts.' },
    dirt_collect: { label: 'Dirt to stock', help: 'Counts dirt already in inventory. Leave blank to stock one block for the plug.' },
};

export const autoportingStages = [
    { id: 'tree_search', label: 'Search for trees', category: 'search', traversalStage: 'tree_navigation', stationaryAlgorithm: 'graph_match', after: [], output: 'Candidate logs or a matched TREE graph with its root coordinate',
        algorithms: { hybrid: 'Eye observations, hint scan, and palette fallback', eye: 'Eye observations only',
            graph_match: 'Match the saved TREE graph' },
        steering: {
            hybrid: embodiedTreeSteering,
            eye: embodiedTreeSteering,
            graph_match: { label: 'Look around once',
                detail: 'Turns up to 360° in place while Live analyzes 7×7 eye samples. A visible match seeds the loaded-block scan. If graph search fails, Andy searches for any logs to finish the harvest.' },
        } },
    { id: 'tree_navigation', label: 'Tree steering', category: 'traversal', after: ['tree_search'], output: 'Local headings and foot targets',
        outputs: { [PARKOUR_V1]: 'Motor movement via Skill Dotter' },
        detailLabel: 'Path planning',
        algorithms: {
            cell_alignment: 'TREE cell alignment with exploration',
            off_steps: 'OFF scan and local step exploration',
            ...localTraverser,
            [PARKOUR_V1]: 'PARKOUR V1',
        },
        details: {
            [PARKOUR_V1]: 'Takes the tree coordinate and produces a Wanting vector. Skill Dotter replays a matching learned motor demonstration while Live scans the spatial graph.',
            [classicalTraversal]: 'Once a log is located, plans a bounded route over loaded, dry terrain using walking, one-block climbs and short descents.',
        } },
    { id: 'tree_approach', label: 'Approach the tree', category: 'interaction', traversalStage: 'tree_navigation', after: ['tree_navigation'], output: 'Arrival for log mining',
        algorithms: { clearance: 'Steer with obstruction clearance', steer_only: 'Steer without tree tunneling',
            clearance_geto: 'Steer with obstruction clearance and GETO arrival' },
        steering: {
            clearance_geto: { label: 'GETO arrival',
                detail: 'Hands off when the selected CLOSE source confirms arrival. Mining still checks reach and line of sight.' },
        } },
    { id: 'tree_mine', label: 'Break reachable logs', category: 'collection', after: ['tree_approach'], output: 'Log drops',
        algorithms: { current_eye: 'Current-eye targeting and motor replay' } },
    { id: 'tree_pickup', label: 'Pick up the logs', category: 'traversal', after: ['tree_mine'], output: 'Inventory gain and wood species',
        algorithms: { direct_first: 'Direct item run with voxel recovery', planner_first: 'Voxel pickup stance first', ...localTraverser },
        details: localDetails },
    { id: 'worksite', label: 'Find a dig worksite', category: 'search', also: 'traversal', skipWhen: { dig_down: ['direct', 'skip'] }, after: ['tree_pickup'], output: 'Safe worksite confirmed at Andy’s feet',
        algorithms: { native: 'Live OFF scan and local exploration', ...localTraverser },
        details: { [classicalTraversal]: 'Routes to a worksite once Andy sees an eligible foothold. Before that, the worksite search still explores with live OFF.' } },
    { id: 'dig_down', label: 'Dig down to stone', category: 'collection', after: ['worksite'], output: 'Exposed stone-like support and recorded dig start',
        detailLabel: 'Dig-down behavior',
        algorithms: { check_worksite: 'Find a suitable worksite, then dig down', direct: 'Dig down from the current position' },
        details: {
            check_worksite: 'Checks for low-edge surface ground before descent when worksite search is enabled.',
            direct: 'Skips the worksite search. The original dig-down action still aligns, stops at stone-like material, and enforces its own hazard and depth limits.',
            skip: 'Continue to crafting-table setup at the current location. Worksite search and the return to dig start are bypassed.',
        } },
    { id: 'starter_workspace', label: 'Set up the crafting table', category: 'traversal', after: ['dig_down'], output: 'Crafting table ready to use',
        algorithms: nativeTraversal, details: { ...localDetails, skip: 'Skips wood preparation, table setup, and the wooden pickaxe. The table recovery stage is also bypassed.' } },
    { id: 'starter_stone', label: 'Collect starter stone', category: 'collection', also: 'traversal', after: ['starter_workspace'], output: 'Cobblestone for tools and the furnace',
        algorithms: { native: 'Collect exposed worksite stone', ...localTraverser, ordinary_stone: 'Collect ordinary stone' },
        details: {
            native: 'Mines exposed stone close to Andy from a safe interaction position and verifies the cobblestone drops.',
            [classicalTraversal]: 'Collects exposed worksite stone and uses the shared local A* for travel.',
            ordinary_stone: 'Uses the general block collector to find and mine Minecraft stone, then verifies cobblestone pickup. Does not require a dig worksite.',
            skip: 'Skip both stone collection steps. Have crafting stone for the pickaxe, axe, shovel and furnace in inventory.',
        } },
    { id: 'starter_tools', label: 'Craft tools and furnace', category: 'crafting', also: 'traversal', after: ['starter_stone'], output: 'Starter tools and furnace',
        algorithms: { native: 'Native crafting and crafting-table approach', ...localTraverser }, details: localDetails },
    { id: 'starter_table', label: 'Recover the crafting table', category: 'traversal', skipWhen: { starter_workspace: ['skip'] }, after: ['starter_tools'], output: 'Crafting table back in inventory',
        algorithms: nativeTraversal, details: localDetails },
    { id: 'starter_return', label: 'Return to dig start', category: 'traversal', skipWhen: { dig_down: ['skip'] }, after: ['starter_table'], output: 'Andy reaches the recorded dig-start position',
        algorithms: nativeTraversal, details: localDetails },
    { id: 'starter', label: 'Stock wood for the standalone starter kit', category: 'collection', traversalStage: 'tree_navigation', after: ['starter_return'], output: 'Starter tools, furnace and wood reserves',
        algorithms: { native: 'Uses the same tree-search, steering and pickup selections for the second harvest' },
        details: { native: 'Autoporting gathers wood only for recipes in its portal supply plan.' } },
    { id: 'iron_search', label: 'Search for iron ore', category: 'search', after: ['starter'], output: 'Reachable ore or ranked iron ore patches',
        algorithms: { native: 'Current-eye acquisition, then a loaded-chunk block scan within 48 blocks for iron ore and deepslate iron ore' } },
    { id: 'iron', label: 'Approach iron ore', category: 'traversal', after: ['iron_search'], output: 'Mining position with reach and line of sight',
        algorithms: conceptApproach, details: localDetails },
    { id: 'iron_collect', label: 'Collect raw iron', category: 'collection', traversalStage: 'iron', after: ['iron'], output: '4 raw iron in inventory',
        algorithms: { native: 'Native mining and inventory-verified pickup. Uses Local A* for drop travel when selected.' } },
    { id: 'smelt_iron', label: 'Smelt iron', category: 'crafting', also: 'traversal', after: ['iron_collect'], output: '4 iron ingots',
        algorithms: nativeTraversal,
        details: { native: 'Places a carried furnace or finds and approaches a nearby furnace, then loads fuel and raw iron and verifies the ingots.', ...localDetails } },
    { id: 'craft_iron_pickaxe', objective: 'diamond', label: 'Craft an iron pickaxe', category: 'crafting', after: ['smelt_iron'], output: 'Iron pickaxe',
        algorithms: { native: 'Craft from three iron ingots and two sticks' } },
    { id: 'diamond_search', objective: 'diamond', label: 'Search for diamond ore', category: 'search', after: ['craft_iron_pickaxe'], output: 'Reachable diamond ore or ranked ore patches',
        algorithms: { native: 'Current-eye acquisition and loaded-chunk scan for diamond and deepslate diamond ore' } },
    { id: 'diamond', objective: 'diamond', label: 'Approach diamond ore', category: 'traversal', after: ['diamond_search'], output: 'Mining position near diamond ore',
        traversalStage: 'iron',
        algorithms: { inherit_iron: 'Use the iron ore approach selection' },
        details: { inherit_iron: 'Uses the concept approach with voxel recovery if the iron ore stage is skipped.' } },
    { id: 'diamond_collect', objective: 'diamond', label: 'Collect a diamond', category: 'collection', after: ['diamond'], output: 'Diamond in inventory',
        algorithms: { native: 'Mine reachable ore with a suitable pickaxe and verify pickup' } },
    ...[
        { id: 'craft_bucket', label: 'Craft a bucket', category: 'crafting', also: 'traversal', after: ['smelt_iron'], output: 'Empty bucket',
            algorithms: { native: 'Native crafting and crafting-table approach', ...localTraverser }, details: localDetails },
        { id: 'water_search', label: 'Search for water', category: 'search', traversalStage: 'water', after: ['craft_bucket'], output: 'Source-water candidates',
            algorithms: { native: 'Checks visible water and traces flow upstream. If needed, scans loaded chunks within 48 blocks for water sources and fails if none are found.' },
            details: { native: 'Walking to an upstream observation position uses the water approach selection.' } },
        { id: 'water', label: 'Approach water', category: 'traversal', after: ['water_search'], output: 'Position for scooping source water',
            algorithms: conceptApproach, details: localDetails },
        { id: 'water_fill', label: 'Fill the bucket', category: 'interaction', after: ['water'], output: 'Water bucket in inventory',
            algorithms: { native: 'Verify the source from the current eye, use the bucket, and confirm the filled bucket' } },
        { id: 'flint_search', label: 'Search for gravel', category: 'search', after: ['water_fill'], output: 'Reachable gravel or ranked gravel patches',
            algorithms: { native: 'Current-eye acquisition, then a loaded-chunk block scan for gravel' } },
        { id: 'flint', label: 'Approach gravel', category: 'traversal', after: ['flint_search'], output: 'Mining position near gravel',
            algorithms: conceptApproach, details: localDetails },
        { id: 'flint_collect', label: 'Collect flint', category: 'collection', traversalStage: 'flint', after: ['flint'], output: 'Flint in inventory',
            algorithms: { native: 'Break gravel and pick up drops until flint is confirmed. Uses Local A* for drop travel when selected.' } },
        { id: 'craft_ignition', label: 'Craft flint and steel', category: 'crafting', after: ['flint_collect'], output: 'Flint and steel',
            algorithms: { native: 'Native inventory crafting and verification' } },
        { id: 'lava_search', label: 'Search for a lava anchor', category: 'search', after: ['water_fill', 'craft_ignition'], output: 'Ranked lava anchors and support positions',
            algorithms: { native: 'Surface-first search for source lava and valid portal geometry in loaded terrain' },
            details: { skip: 'Skips the lava anchor search and the portal stages that require its coordinates.' } },
        { id: 'anchor', label: 'Approach and prepare the anchor', category: 'traversal', skipWhen: { lava_search: ['skip'] }, after: ['lava_search'], output: 'Reachable portal anchor and rotation',
            algorithms: nativeTraversal, details: localDetails },
        { id: 'dirt_search', label: 'Search for local dirt', category: 'search', skipWhen: { lava_search: ['skip'] }, after: ['anchor'], output: 'Dirt candidates within four blocks of the anchor',
            algorithms: { native: 'Anchor-local dirt search when an extra plug block is needed' } },
        { id: 'dirt_collect', label: 'Gather local dirt', category: 'collection', also: 'traversal', skipWhen: { lava_search: ['skip'] }, after: ['dirt_search'], output: 'Temporary plug dirt',
            algorithms: nativeTraversal, details: localDetails },
        { id: 'build', label: 'Cast and ignite the portal', category: 'building', also: 'traversal', skipWhen: { lava_search: ['skip'] }, after: ['dirt_collect'], output: 'Verified portal ignition',
            algorithms: { native: 'Native symbolic portal plan with anchor-local dirt', ...localTraverser }, details: localDetails },
    ].map(stage => ({ ...stage, objective: 'portal' })),
].map(stage => {
    const peers = sharedTaskStages.find(group => group.includes(stage.id))?.filter(id => id !== stage.id) ?? [];
    return {
        ...stage,
        algorithms: { ...stage.algorithms, skip: 'Skip this stage' },
        skipWhen: { ...Object.fromEntries(peers.map(id => [id, ['skip']])), ...stage.skipWhen },
        ...(peers.length && { sharedTaskStages: peers }),
        ...(treeStages.includes(stage.id) && { skipNote: 'This also bypasses the later log harvest and plank crafting. Starter kit verification can still run.' }),
        ...(Object.hasOwn(gatheringQuantities, stage.id) && { quantity: gatheringQuantities[stage.id] }),
    };
});

export const defaultAutoporting = {
    version: AUTOPORTING_VERSION,
    objective: 'portal',
    close_source: 'learned',
    wiring: Object.fromEntries(autoportingStages.map(({ id, algorithms }) => [id, Object.keys(algorithms)[0]])),
};

const legacyStageIds = new Set([
    'tree_search', 'tree_navigation', 'tree_approach', 'tree_mine', 'tree_pickup',
    'starter', 'iron', 'water', 'flint', 'anchor', 'build',
]);

export function validateAutoporting(profile) {
    const { version, objective = defaultAutoporting.objective, wiring, quantities = {},
        close_source: closeSource = defaultAutoporting.close_source } = profile ?? {};
    if (typeof objective !== 'string' || !Object.hasOwn(autoportingObjectives, objective)) throw new Error('Choose an Autoporting objective.');
    if (typeof closeSource !== 'string' || !Object.hasOwn(autoportingCloseSources, closeSource)) throw new Error('Choose a CLOSE activation source.');
    if (version !== AUTOPORTING_VERSION || !wiring || typeof wiring !== 'object' || Array.isArray(wiring)
        || Object.keys(wiring).some(id => !Object.hasOwn(defaultAutoporting.wiring, id))) {
        throw new Error('Invalid Autoporting profile. Every stage needs one algorithm.');
    }
    const pairs = autoportingStages.map(({ id, algorithms }) => {
        const selected = !Object.hasOwn(wiring, id) && !legacyStageIds.has(id)
            ? defaultAutoporting.wiring[id] : wiring[id];
        if (typeof selected !== 'string' || !Object.hasOwn(algorithms, selected)) {
            throw new Error(`Unknown Autoporting algorithm for ${id}: ${selected}`);
        }
        return [id, selected];
    });
    if (!quantities || typeof quantities !== 'object' || Array.isArray(quantities)
        || Object.entries(quantities).some(([id, count]) => !Object.hasOwn(gatheringQuantities, id)
            || !Number.isInteger(count) || count < 1 || count > 64)) {
        throw new Error('Gathering quantities must be whole numbers from 1 to 64 on supported stages.');
    }
    const configured = autoportingStages.filter(({ id }) => Object.hasOwn(quantities, id)).map(({ id }) => [id, quantities[id]]);
    return { version, objective, close_source: closeSource, wiring: Object.fromEntries(pairs),
        ...(configured.length && { quantities: Object.fromEntries(configured) }) };
}

export const autoportingPath = (rootDir, agentName = 'andy') => path.join(rootDir, 'bots', agentName, 'autoporting.json');

export async function loadAutoporting(rootDir, agentName) {
    try {
        return validateAutoporting(JSON.parse(await readFile(autoportingPath(rootDir, agentName), 'utf8')));
    } catch (error) {
        if (error.code !== 'ENOENT') throw error;
        return structuredClone(defaultAutoporting);
    }
}

export function expandAutoporting(entries, profile) {
    const entry = entries.find(candidate => candidate.id === AUTOPORTING_ID);
    if (!entry) return entries;

    const { version, objective = defaultAutoporting.objective, wiring, quantities = {}, close_source: closeSource } = profile;
    const activeStages = autoportingStages.filter(stage => !stage.objective || stage.objective === objective);
    const usesGetoArrival = wiring.tree_approach === 'clearance_geto';
    const explicitlySkipped = activeStages.some(({ id }) => wiring[id] === 'skip');
    const binding = {
        version,
        search: wiring.tree_search,
        navigation: wiring.tree_navigation,
        approach: wiring.tree_approach,
        pickup: wiring.tree_pickup,
        ...(usesGetoArrival && { close_source: closeSource }),
    };
    const cloneChild = (sourceId, name, apply) => {
        const source = entries.find(candidate => candidate.id === sourceId);
        if (!source?.instruction_chain_nodes?.length) throw new Error(`Autoporting requires native chain ${sourceId}`);
        return {
            ...source,
            id: `${AUTOPORTING_ID}-${name}`,
            instruction: `Autoporting ${name}`,
            aliases: [],
            procedure: undefined,
            autoporting_source: sourceId,
            autoporting_no_repair: explicitlySkipped,
            instruction_chain_nodes: sequenceNodes(source.instruction_chain_nodes.flatMap(node => apply(node) ?? []),
                { regenerate: true }),
        };
    };
    const traverse = (node, stage) => wiring[stage] === classicalTraversal
        ? { ...node, autoporting_traversal: classicalTraversal } : node;
    const skippedStages = new Set(activeStages.filter(({ id, skipWhen }) =>
        wiring[id] === 'skip' || Object.entries(skipWhen).some(([stage, choices]) => choices.includes(wiring[stage])),
    ).map(({ id }) => id));
    const starterStage = {
        collect_initial_logs: 'tree_search',
        find_dig_worksite: 'worksite', dig_down_until_stoneish: 'dig_down',
        craft_initial_planks: 'starter_workspace', craft_table: 'starter_workspace', craft_sticks: 'starter_workspace',
        ensure_crafting_workspace: 'starter_workspace', place_crafting_table: 'starter_workspace',
        open_crafting_table: 'starter_workspace', craft_wooden_pickaxe: 'starter_workspace',
        collect_first_stone: 'starter_stone', collect_remaining_stone: 'starter_stone',
        craft_stone_pickaxe: 'starter_tools', craft_stone_axe: 'starter_tools',
        craft_stone_shovel: 'starter_tools', craft_furnace: 'starter_tools',
        recover_crafting_table: 'starter_table', reach_surface: 'starter_return',
        collect_post_tool_logs: 'starter', craft_final_planks: 'starter', verify_starter_pack: 'starter',
    };
    const skipsTreeHarvest = skippedStages.has('tree_search');
    const requiresHarvest = new Set(['craft_initial_planks', 'collect_post_tool_logs', 'craft_final_planks']);
    const starterQuantities = {
        collect_initial_logs: quantities.tree_pickup, collect_post_tool_logs: quantities.starter,
        collect_first_stone: quantities.starter_stone, collect_remaining_stone: quantities.starter_stone,
    };
    const starter = addStarterNeeds(cloneChild('native-starter-kit-furnace-v1', 'starter', node => {
        const stage = starterStage[node.id];
        if (skippedStages.has(stage) || (skipsTreeHarvest && requiresHarvest.has(node.id))) return null;
        const quantity = starterQuantities[node.id];
        if (quantity) node = { ...node, command: node.command.replace(/\d+\)$/, `${quantity})`), autoporting_quantity: quantity };
        if (stage === 'starter_stone' && wiring[stage] === 'ordinary_stone') {
            const count = node.command.match(/^!collectStarterStone\((\d+)\)$/)?.[1];
            if (!count) throw new Error(`Autoporting expected a fixed starter stone count at ${node.id}`);
            return { ...node, label: `collect ordinary stone x${count}`, command: `!collectBlocks("stone", ${count})` };
        }
        if (!['collect_initial_logs', 'collect_post_tool_logs'].includes(node.id)) return traverse(node, stage);
        if (!/^!collectBlocks\("any_log", \d+\)$/.test(node.command)) {
            throw new Error(`Autoporting expected an any_log command at ${node.id}`);
        }
        return { ...node, autoporting_tree: binding };
    }), wiring.starter_stone === 'ordinary_stone');
    const approachStage = { collect_iron: 'iron', fill_water: 'water', collect_flint: 'flint' };
    let suppliesSkipped = false;
    const supplies = cloneChild('native-nether-preparation-after-starter-v1', 'supplies', node => {
        if (objective === 'diamond' && !['collect_iron', 'smelt_iron'].includes(node.id)) return null;
        const stage = approachStage[node.id];
        if (skippedStages.has(stage ?? node.id)) {
            suppliesSkipped = true;
            return null;
        }
        if (node.id === 'collect_iron' && quantities.iron_collect) {
            node = { ...node, label: 'collect raw iron x{{count}}', command: '!collectBlocks("iron_ore", {{count}})',
                output: { ...node.output, per_execution: 1 } };
        }
        if (node.id === 'collect_flint') {
            const count = quantities.flint_collect;
            node = { ...node, repeat_until: { ...node.repeat_until, finish_at_drop: true } };
            if (count) node = { ...node, output: { ...node.output, per_execution: count },
                repeat_until: { ...node.repeat_until, count, max_attempts: 64 } };
        }
        if (stage) {
            return wiring[stage] === classicalTraversal
                ? traverse(node, stage) : { ...node, autoporting_approach: wiring[stage] };
        }
        return traverse(node, node.id);
    });
    if (objective === 'diamond') {
        const nodes = supplies.instruction_chain_nodes;
        if (!skippedStages.has('craft_iron_pickaxe')) {
            nodes.push({
                id: 'craft_iron_pickaxe', label: 'craft one iron pickaxe',
                command: '!craftRecipe("iron_pickaxe", 1)', output: { key: 'iron_pickaxe', per_execution: 1 },
                inputs: [{ key: 'iron_ingot', count: 3, producer: 'smelt_iron' }],
            });
        }
        if (!skippedStages.has('diamond')) {
            const node = {
                id: 'collect_diamond', label: 'collect one diamond',
                command: '!collectBlocks("diamond_ore", 1)', output: { key: 'diamond', per_execution: 1 },
                inputs: [{ key: 'iron_pickaxe', count: 1, producer: 'craft_iron_pickaxe' }],
                repeat_until: { key: 'diamond', count: 1, max_attempts: 1, finish_at_drop: true },
            };
            nodes.push(wiring.iron === classicalTraversal
                ? traverse(node, 'iron')
                : { ...node, autoporting_approach: wiring.iron === 'skip' ? defaultAutoporting.wiring.iron : wiring.iron });
        }
    }
    const remaining = supplies.instruction_chain_nodes;
    const gatheringTargets = [['collect_iron', 'raw_iron', quantities.iron_collect], ['collect_flint', 'flint', quantities.flint_collect]]
        .filter(([producer, , count]) => count && remaining.some(node => node.id === producer))
        .map(([producer, key, count]) => ({ producer, key, count }));
    if (objective === 'diamond' || suppliesSkipped || gatheringTargets.length) {
        const consumedProducers = new Set(remaining.flatMap(node => (node.inputs ?? []).map(input => input.producer)));
        const configured = new Set(gatheringTargets.map(target => target.producer));
        const targets = [...gatheringTargets, ...remaining
            .filter(node => !consumedProducers.has(node.id) && !configured.has(node.id))
            .map(node => ({ key: node.output.key, count: node.output.per_execution, producer: node.id }))];
        supplies.preflight = { ...supplies.preflight, targets, completion_evidence: {
            inventory: targets.map(({ key, count }) => ({ key, count })),
        } };
    }
    const portalStage = {
        find_portal_lava_anchor: 'lava_search', prepare_original_pin_support: 'anchor',
        collect_anchor_local_dirt: 'dirt_collect', execute_portal_symbolic_plan: 'build',
    };
    const portal = cloneChild('native-build-nether-portal-local-dirt-v1', 'portal', node => {
        if (objective === 'diamond') return null;
        if (skippedStages.has(portalStage[node.id])
            || node.id === 'generate_portal_symbolic_plan' && skippedStages.has('build') && skippedStages.has('dirt_collect')) return null;
        if (node.id === 'collect_anchor_local_dirt' && quantities.dirt_collect > 1) {
            node = { ...node, command: `!collectPortalDirt("{{portal_symbolic_plan_path}}", ${quantities.dirt_collect})` };
        }
        if (node.id === 'execute_portal_symbolic_plan' && !skippedStages.has('dirt_collect')) {
            node = { ...node, autoporting_scaffold_dirt: {
                count: quantities.dirt_collect ?? 1,
                ...(wiring.dirt_collect === classicalTraversal && { traversal: classicalTraversal }),
            } };
        }
        return traverse(node, portalStage[node.id]);
    });
    const buildPortal = portal.instruction_chain_nodes.some(node => node.id === 'execute_portal_symbolic_plan');
    const suppliesNeeded = supplies.instruction_chain_nodes.length > 0 || buildPortal;
    const preparation = addResourceSupplyNeeds(starter, supplies, buildPortal, objective);
    const children = [...(suppliesNeeded ? [preparation] : []), portal].filter(child => child.instruction_chain_nodes.length);
    const hasHarvest = suppliesNeeded && starter.instruction_chain_nodes.some(node => node.autoporting_tree);
    const hasLocalTaskTravel = hasHarvest && binding.pickup === classicalTraversal
        || children.some(child => child.instruction_chain_nodes.some(node => node.autoporting_traversal));
    return [...entries.map(candidate => candidate === entry ? {
        ...entry,
        ...(objective === 'diamond' && { completion_boundary: 'Obtain a diamond using the saved Autoporting stage wiring.' }),
        autoporting_version: version,
        ...(hasHarvest && [classicalTraversal, PARKOUR_V1].includes(binding.navigation) && { autoporting_navigation: binding.navigation }),
        ...(hasHarvest && usesGetoArrival && { autoporting_close_source: closeSource }),
        ...(hasLocalTaskTravel && { autoporting_task_traversal: classicalTraversal }),
        ...(objective === 'portal' && quantities.dirt_collect > 1 && !skippedStages.has('dirt_collect') && { autoporting_dirt_quantity: true }),
        autoporting_all_skipped: !children.length,
        compose_entries: children.map(child => ({ entry_id: child.id })),
    } : candidate), ...(starter.instruction_chain_nodes.length ? [starter] : []), ...children];
}
