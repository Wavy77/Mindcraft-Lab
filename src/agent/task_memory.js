import { createHash } from 'crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import path from 'path';
import settings from './settings.js';
import { cosineSimilarity } from '../utils/math.js';
import { wordOverlapScore } from '../utils/text.js';
import {
    getAllItems,
    getBlockTool,
    getItemBlockSources,
    getItemCraftingRecipes,
    itemRequiresCraftingTable,
} from '../utils/mcdata.js';
import {
    TOOL_FAMILIES,
    buildEntrySemanticConcepts,
    buildInstructionSemanticConcepts,
    extractSemanticTargetItem,
    getItemFamily,
    getMaterialTag,
    labelForSemanticConcept,
    parseCollectedBlock,
    parseCraftedItem,
    parseFilledBucket,
    parseGivenItem,
    parseSearchedBlock,
} from '../utils/memory_semantics.js';
import {
    CHAIN_NODE_STATES,
    chainThresholdsForTarget,
    isRecoverableCollectFeedback,
    parseChainCommand,
    parseCollectMacroNode,
    parseCraftMacroNode,
    parseMissingRequirements,
} from '../utils/chain_conditions.js';
import { getInventoryCounts } from './library/world.js';
import { commandExists, executeCommand } from './commands/index.js';
import { commandToMemoryUnit, refreshStaticMemoryGraphAsset } from '../mindcraft/memory_visualizer.js';
import {
    analyzeLavaPoolAnchor,
    findFourEdgeLavaLineCandidates,
    findLavaSurfaceBlock,
    findNearestSafeStandPosition,
    floodFillLavaPool,
    formatLavaPoolAnchorDebug,
    formatPin,
    identifyEdgeLava,
    verifyLavaPoolCandidate,
} from '../utils/portal_lava_anchor.js';

const CURRENT_SENDER_PLACEHOLDER = '<current_sender>';
const TASK_MEMORY_VERSION = 3;
const SEED_MEMORY_ID = 'seed-wooden-sword-v1';
const FIND_PORTAL_ANCHOR_MEMORY_ID = 'goal-find-portal-lava-anchor-v1';
const PORTAL_SEED_MEMORY_ID = 'goal-build-nether-portal-from-lava-pool';
const CONSTRUCT_NETHER_PORTAL_MEMORY_ID = 'goal-construct-nether-portal-v1';
const FLINT_AND_STEEL_MEMORY_ID = 'task-flint-and-steel-v1';
const STONE_SHOVEL_MEMORY_ID = 'task-stone-shovel-v1';
const CRAFTING_TABLE_MEMORY_ID = 'task-crafting-table-v1';
const BOT_COMMANDS_PATH = path.resolve(process.cwd(), 'BOT_COMMANDS.md');
const SOURCE_BLOCK_OVERRIDES = {
    cobblestone: 'stone',
    raw_iron: 'iron_ore',
};
const MOTIF_TEMPLATES = {
    'motif:gather_from_world': [
        '!searchForBlock("<source_block>", 511)',
        '!collectBlocks("<source_block>", <count>)',
    ],
    'motif:craft_recipe': [
        '!craftRecipe("<target_item>", <count>)',
    ],
    'motif:smelting': [
        '!smeltItem("<source_item>", <count>)',
    ],
    'motif:liquid_collection': [
        '!useOn("bucket", "<target_liquid>")',
    ],
    'motif:crafting_table': [
        '!craftRecipe("crafting_table", 1)',
    ],
    'motif:stick_support': [
        '!craftRecipe("stick", 1)',
    ],
    'motif:handoff_requester': [
        `!givePlayer("${CURRENT_SENDER_PLACEHOLDER}", "<target_item>", 1)`,
    ],
};

function nowIso() {
    return new Date().toISOString();
}

function fileTimestamp(timestamp = nowIso()) {
    return String(timestamp).replace(/[:.]/g, '-');
}

function safeLogFileName(text = '') {
    return String(text || 'chain')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '')
        || 'chain';
}

function cleanLogText(value) {
    return String(value ?? '')
        .replace(/\r?\n/g, ' | ')
        .trim();
}

function quoteLogValue(value) {
    return `"${cleanLogText(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

function parseFirstCoordinateTriple(text = '') {
    const match = String(text || '').match(/\(?(-?\d+),\s*(-?\d+),\s*(-?\d+)\)?/);
    if (!match) {
        return null;
    }
    return {
        x: Number.parseInt(match[1], 10),
        y: Number.parseInt(match[2], 10),
        z: Number.parseInt(match[3], 10),
    };
}

function lavaCoordKey(pos) {
    if (!pos) {
        return null;
    }
    return `${Math.floor(pos.x)},${Math.floor(pos.y)},${Math.floor(pos.z)}`;
}

function formatLavaBlockList(coords = []) {
    return `[${coords.map(formatPin).join(',')}]`;
}

function truncateChainChatLine(line, maxLength = 240) {
    const text = String(line ?? '').replace(/\r?\n/g, ' ').trim();
    if (text.length <= maxLength) {
        return text;
    }
    if (maxLength <= 3) {
        return text.slice(0, maxLength);
    }
    return `${text.slice(0, maxLength - 3)}...`;
}

function escapeRegExp(text) {
    return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normalizeInstructionLookup(text = '') {
    return String(text || '')
        .toLowerCase()
        .replace(/^!/, '')
        .replace(/[^a-z0-9_ ]/g, ' ')
        .replaceAll('_', ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function commandHash(command) {
    return createHash('sha1')
        .update(String(command || ''))
        .digest('hex')
        .slice(0, 12);
}

function safeChainNodeKey(text = '') {
    return String(text || 'node')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '')
        || 'node';
}

function uniq(values = []) {
    return [...new Set(values.filter(value => value != null && value !== ''))];
}

let documentedCommandNames = null;

function getDocumentedCommandNames() {
    if (documentedCommandNames) {
        return documentedCommandNames;
    }

    documentedCommandNames = new Set();
    try {
        const docs = readFileSync(BOT_COMMANDS_PATH, 'utf8');
        const matcher = /^### `(![A-Za-z0-9_]+)(?:\(|`)/gm;
        let match = matcher.exec(docs);
        while (match) {
            documentedCommandNames.add(match[1]);
            match = matcher.exec(docs);
        }
    } catch (error) {
        console.warn(`Failed to read ${BOT_COMMANDS_PATH}; chain executability will be conservative:`, error.message);
    }

    return documentedCommandNames;
}

function parseExecutableCommand(command) {
    const raw = String(command || '').trim();
    const match = raw.match(/^!([A-Za-z0-9_]+)(?:\((.*)\))?$/);
    if (!match) {
        return null;
    }

    const command_name = `!${match[1]}`;
    if (!commandExists(command_name)) {
        return null;
    }

    const raw_args = match[2] || '';
    const args = [];
    const matcher = /"([^"]*)"|(-?\d+(?:\.\d+)?)|(true|false)/g;
    let arg_match = matcher.exec(raw_args);
    while (arg_match) {
        if (arg_match[1] != null) {
            args.push(arg_match[1]);
        }
        else if (arg_match[2] != null) {
            args.push(Number(arg_match[2]));
        }
        else if (arg_match[3] != null) {
            args.push(arg_match[3] === 'true');
        }
        arg_match = matcher.exec(raw_args);
    }

    return {
        command_name,
        skill: {
            command: match[1],
            args,
            source: getDocumentedCommandNames().has(command_name)
                ? 'BOT_COMMANDS.md'
                : 'command_registry',
        },
    };
}

function normalizeLabelTarget(text = '') {
    return String(text || '')
        .toLowerCase()
        .replace(/^minecraft:/, '')
        .replace(/[^a-z0-9_ ]/g, ' ')
        .trim()
        .replace(/\s+/g, '_');
}

function delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

function commandFromSemanticLabel(label = '') {
    const normalized = String(label || '')
        .toLowerCase()
        .replace(/\s+/g, ' ')
        .trim();

    let match = normalized.match(/^search(?: for)? ([a-z0-9_ ]+)$/);
    if (match) {
        const target = normalizeLabelTarget(match[1]);
        return target ? `!searchForBlock("${target}", 511)` : null;
    }

    match = normalized.match(/^collect ([a-z0-9_ ]+?)(?: x(\d+))?$/);
    if (match) {
        const target = normalizeLabelTarget(match[1]);
        const count = Number.parseInt(match[2] || '1', 10);
        return target ? `!collectBlocks("${target}", ${count})` : null;
    }

    match = normalized.match(/^craft ([a-z0-9_ ]+?)(?: x(\d+))?$/);
    if (match) {
        const target = normalizeLabelTarget(match[1]);
        const count = Number.parseInt(match[2] || '1', 10);
        return target ? `!craftRecipe("${target}", ${count})` : null;
    }

    return null;
}

function normalizeSignalModes(value) {
    if (Array.isArray(value)) {
        return value
            .map(mode => String(mode || '').toUpperCase())
            .filter(mode => mode === 'P' || mode === 'S');
    }
    if (typeof value === 'string') {
        return value
            .split(/[,\s]+/)
            .map(mode => mode.toUpperCase())
            .filter(mode => mode === 'P' || mode === 'S');
    }
    return [];
}

function smeltOutputItem(inputItem = '') {
    const normalized = normalizeLabelTarget(inputItem);
    if (!normalized) {
        return null;
    }
    const explicit = {
        raw_iron: 'iron_ingot',
        raw_copper: 'copper_ingot',
        raw_gold: 'gold_ingot',
        iron_ore: 'iron_ingot',
        deepslate_iron_ore: 'iron_ingot',
        copper_ore: 'copper_ingot',
        deepslate_copper_ore: 'copper_ingot',
        gold_ore: 'gold_ingot',
        deepslate_gold_ore: 'gold_ingot',
        sand: 'glass',
        cobblestone: 'stone',
        stone: 'smooth_stone',
    };
    return explicit[normalized] || null;
}

function parseSmeltMacroNode(input) {
    const command = typeof input === 'string'
        ? input
        : input?.raw_command || input?.rawCommand || input?.executable_commands?.[0] || input?.executableCommands?.[0] || '';
    const parsed = parseChainCommand(command);
    if (parsed?.commandName !== '!smeltItem') {
        return null;
    }
    const inputItem = normalizeLabelTarget(parsed.args[0]);
    const targetCount = Number.parseInt(parsed.args[1] || 1, 10);
    const outputItem = input?.output_item || input?.outputItem || smeltOutputItem(inputItem);
    if (!inputItem || !outputItem || !Number.isFinite(targetCount) || targetCount < 1) {
        return null;
    }
    return {
        type: 'smelt',
        inputItem,
        outputItem,
        targetCount,
        command: `!smeltItem("${inputItem}", ${targetCount})`,
        successCondition: `inventory ${outputItem} increased by ${targetCount} or contains at least ${targetCount}`,
        failCondition: 'smelt command completed without verified output item',
    };
}

function buildCoordinate(x, y, z) {
    if (![x, y, z].every(value => Number.isFinite(value))) {
        return null;
    }
    return { x, y, z };
}

function addCoordinateDelta(coord, delta) {
    return buildCoordinate(
        coord.x + delta.x,
        coord.y + delta.y,
        coord.z + delta.z,
    );
}

function subtractCoordinates(target, source) {
    return buildCoordinate(
        target.x - source.x,
        target.y - source.y,
        target.z - source.z,
    );
}

function isZeroCoordinate(coord) {
    return !!coord && coord.x === 0 && coord.y === 0 && coord.z === 0;
}

function findCoordinateTriples(text = '') {
    const matches = [];
    const regex = /(-?\d+)\s*,\s*(-?\d+)\s*,\s*(-?\d+)/g;
    let match = null;
    while ((match = regex.exec(text)) !== null) {
        matches.push({
            start: match.index,
            end: match.index + match[0].length,
            raw: match[0],
            coord: buildCoordinate(
                Number.parseInt(match[1], 10),
                Number.parseInt(match[2], 10),
                Number.parseInt(match[3], 10),
            ),
        });
    }
    return matches;
}

function translateCoordinateTriples(text, delta) {
    if (!text || !delta || isZeroCoordinate(delta)) {
        return text;
    }

    const triples = findCoordinateTriples(text);
    if (triples.length === 0) {
        return text;
    }

    let translated = '';
    let cursor = 0;
    for (const triple of triples) {
        const shifted = addCoordinateDelta(triple.coord, delta);
        translated += text.slice(cursor, triple.start);
        translated += `${shifted.x}, ${shifted.y}, ${shifted.z}`;
        cursor = triple.end;
    }
    translated += text.slice(cursor);
    return translated;
}

export class TaskMemory {
    constructor(agent, options = {}) {
        this.agent = agent;
        this.baseDir = options.baseDir || './bots';
        this.executor = options.executor || executeCommand;
        this.agentDir = path.join(this.baseDir, this.agent.name);
        this.memory_fp = path.join(this.agentDir, 'task_memories.json');
        this.entries = [];
        this.neurons = [];
        this.memory_chunk_state = { command_counters: {} };
        this.active_task = null;
        this.embeddings_disabled = false;
        this.item_names = null;
        this.helpers = {
            getAllItems: options.getAllItems || getAllItems,
            getBlockTool: options.getBlockTool || getBlockTool,
            getItemBlockSources: options.getItemBlockSources || getItemBlockSources,
            getItemCraftingRecipes: options.getItemCraftingRecipes || getItemCraftingRecipes,
            itemRequiresCraftingTable: options.itemRequiresCraftingTable || itemRequiresCraftingTable,
            getInventoryCounts: options.getInventoryCounts || getInventoryCounts,
        };

        mkdirSync(this.agentDir, { recursive: true });
    }

    async init() {
        const loaded = this.load();
        this.rebuildNeurons();
        const changed = await this.ensureEmbeddings();
        if (!loaded || changed) {
            this.save();
        }
    }

    buildSeedMemory() {
        const timestamp = nowIso();
        const replay_steps = [
            '!searchForBlock("oak_log", 511)',
            '!collectBlocks("oak_log", 3)',
            '!craftRecipe("oak_planks", 2)',
            '!craftRecipe("crafting_table", 1)',
            '!craftRecipe("stick", 1)',
            '!craftRecipe("wooden_sword", 1)',
            `!givePlayer("${CURRENT_SENDER_PLACEHOLDER}", "wooden_sword", 1)`,
        ];
        return {
            id: SEED_MEMORY_ID,
            instruction: 'craft a wooden sword and give it to me',
            instruction_embedding: null,
            source_player: CURRENT_SENDER_PLACEHOLDER,
            observed_steps: replay_steps.map((command) => ({
                command,
                feedback: 'Curated seed step from the wooden-sword task memory.',
                ok: true,
            })),
            replay_steps,
            created_at: timestamp,
            updated_at: timestamp,
            replay_count: 0,
            last_score: null,
        };
    }

    buildFindPortalAnchorSeedMemory() {
        const timestamp = nowIso();
        const chain_nodes = [
            {
                key: 'search_lava',
                label: 'search lava',
                type: 'search',
                category: 'search',
                command: '!searchForBlock("lava", 511)',
                internal_skill: 'lava_anchor.search_lava',
                success_condition: 'An unignored surface source lava coordinate with air above is found and stored as lava_pool_candidate.',
                failure_condition: 'No unignored surface source lava can be found within search range.',
                blue_edge_target: 'verify_lava_pool',
                red_edge_target: 'move_search_again',
            },
            {
                key: 'move_search_again',
                label: 'move/search again',
                type: 'movement',
                category: 'movement',
                command: '!moveAway(100)',
                internal_skill: 'lava_anchor.move_search_again',
                success_condition: 'Andy moves roughly 100 blocks away to search a new area.',
                failure_condition: 'Movement/search repair fails or retry limit is exceeded.',
                blue_edge_target: 'search_lava',
                red_edge_target: 'failure',
            },
            {
                key: 'verify_lava_pool',
                label: 'verify lava pool',
                type: 'verifier',
                category: 'verifier',
                internal_skill: 'lava_anchor.verify_lava_pool',
                success_condition: 'Connected same-Y lava flood fill has at least 4 blocks and yields a valid 4-edge-lava anchor line.',
                failure_condition: 'Connected lava pool is too small or has no valid 4-edge-lava line; scanned lava is ignored.',
                blue_edge_target: 'go_to_nearest_safe_block',
                red_edge_target: 'search_lava',
                stored_outputs: ['lava_pool_candidate', 'neighbor_lava_count', 'lava_pool_blocks', 'candidate_lava_line'],
            },
            {
                key: 'go_to_nearest_safe_block',
                label: 'go to nearest safe block',
                type: 'movement',
                category: 'movement',
                internal_skill: 'lava_anchor.go_to_nearest_safe_block',
                success_condition: 'A nearby solid support with air for feet/head is found and reached.',
                failure_condition: 'No safe reachable stand position is found near the pool.',
                blue_edge_target: 'locate_the_anchor',
                red_edge_target: 'failure',
                stored_outputs: ['portal_safe_stand', 'lava_pool_safe_position'],
            },
            {
                key: 'locate_the_anchor',
                label: 'locate the anchor',
                type: 'instruction',
                category: 'instruction',
                executable: false,
                success_condition: 'All anchor-location child nodes complete successfully.',
                failure_condition: 'Any child spatial-analysis node fails.',
                blue_edge_target: 'find_lava_surface_block',
                red_edge_target: 'search_lava',
                expands_to: ['find_lava_surface_block'],
            },
            {
                key: 'find_lava_surface_block',
                label: 'find lava surface block',
                type: 'spatial_analysis',
                category: 'spatial-analysis',
                internal_skill: 'lava_anchor.find_lava_surface_block',
                success_condition: 'A connected source lava block with air above is found.',
                failure_condition: 'No accessible surface lava is found in the candidate pool.',
                blue_edge_target: 'flood_fill_lava_pool_map',
                red_edge_target: 'search_lava',
                stored_outputs: ['lava_surface_block'],
            },
            {
                key: 'flood_fill_lava_pool_map',
                label: 'flood-fill lava pool map',
                type: 'spatial_analysis',
                category: 'spatial-analysis',
                internal_skill: 'lava_anchor.flood_fill_lava_pool_map',
                success_condition: 'Virus spread maps connected same-elevation source lava blocks.',
                failure_condition: 'Flood fill produces too few connected lava blocks.',
                blue_edge_target: 'identify_edge_lava',
                red_edge_target: 'search_lava',
                stored_outputs: ['lava_pool_blocks', 'flood_fill_count'],
            },
            {
                key: 'identify_edge_lava',
                label: 'identify edge lava',
                type: 'spatial_analysis',
                category: 'spatial-analysis',
                internal_skill: 'lava_anchor.identify_edge_lava',
                success_condition: 'At least one pool lava block has a horizontal non-lava neighbor.',
                failure_condition: 'No edge lava can be identified.',
                blue_edge_target: 'find_4_consecutive_edge_lava_blocks',
                red_edge_target: 'search_lava',
                stored_outputs: ['edge_lava_blocks', 'edge_lava_count'],
            },
            {
                key: 'find_4_consecutive_edge_lava_blocks',
                label: 'find 4 consecutive edge lava blocks',
                type: 'spatial_analysis',
                category: 'spatial-analysis',
                internal_skill: 'lava_anchor.find_4_consecutive_edge_lava_blocks',
                success_condition: 'Four consecutive edge lava blocks are found in a straight X/Z line.',
                failure_condition: 'No valid 4-edge-lava line is found.',
                blue_edge_target: 'compute_anchor_direction',
                red_edge_target: 'search_lava',
                stored_outputs: ['candidate_lava_line'],
            },
            {
                key: 'compute_anchor_direction',
                label: 'compute anchor direction',
                type: 'spatial_analysis',
                category: 'spatial-analysis',
                internal_skill: 'lava_anchor.compute_anchor_direction',
                success_condition: 'The outside solid/non-lava direction is computed from edge side.',
                failure_condition: 'No stable outside direction can be computed.',
                blue_edge_target: 'compute_helper_direction',
                red_edge_target: 'failure',
                stored_outputs: ['anchor_direction'],
            },
            {
                key: 'compute_helper_direction',
                label: 'compute helper direction',
                type: 'spatial_analysis',
                category: 'spatial-analysis',
                internal_skill: 'lava_anchor.compute_helper_direction',
                success_condition: 'anchor_direction is rotated +90 degrees horizontally.',
                failure_condition: 'anchor_direction is missing or invalid.',
                blue_edge_target: 'choose_pin_lava',
                red_edge_target: 'failure',
                stored_outputs: ['helper_direction'],
            },
            {
                key: 'choose_pin_lava',
                label: 'choose pin lava',
                type: 'coordinate_extract',
                category: 'coordinate-extract',
                internal_skill: 'lava_anchor.choose_pin_lava',
                success_condition: 'The third lava block along helper direction is selected as pin.',
                failure_condition: 'Candidate line cannot be sorted or has fewer than four blocks.',
                blue_edge_target: 'map_anchor_direction_to_rot',
                red_edge_target: 'failure',
                stored_outputs: ['portal_anchor_pin'],
            },
            {
                key: 'map_anchor_direction_to_rot',
                label: 'map anchor direction to rot',
                type: 'coordinate_extract',
                category: 'coordinate-extract',
                internal_skill: 'lava_anchor.map_anchor_direction_to_rot',
                success_condition: 'anchor_direction maps to rot 0|90|180|270.',
                failure_condition: 'anchor_direction has no rot mapping.',
                blue_edge_target: 'store_portal_anchor_output',
                red_edge_target: 'failure',
                stored_outputs: ['portal_anchor_rot'],
            },
            {
                key: 'store_portal_anchor_output',
                label: 'store portal anchor output',
                type: 'state_output',
                category: 'state-output',
                internal_skill: 'lava_anchor.store_portal_anchor_output',
                success_condition: 'portal_anchor_pin and portal_anchor_rot are stored in chain context.',
                failure_condition: 'pin or rot is missing.',
                blue_edge_target: null,
                red_edge_target: 'failure',
                stored_outputs: ['portal_anchor_pin', 'portal_anchor_rot'],
            },
        ];

        return {
            id: FIND_PORTAL_ANCHOR_MEMORY_ID,
            instruction: 'find portal lava anchor',
            goal: 'find_portal_lava_anchor',
            instruction_embedding: null,
            source_player: CURRENT_SENDER_PLACEHOLDER,
            requires: ['lava_pool'],
            subgoals: [
                'search_lava',
                'verify_lava_pool',
                'go_to_nearest_safe_block',
                'locate_the_anchor',
            ],
            observed_steps: chain_nodes.map((node) => ({
                command: node.command || node.internal_skill || node.label,
                feedback: 'Curated seed node from the lava-pool anchor instruction chain.',
                ok: true,
            })),
            replay_steps: chain_nodes
                .filter(node => node.command)
                .map(node => node.command),
            instruction_chain_nodes: chain_nodes,
            created_at: timestamp,
            updated_at: timestamp,
            replay_count: 0,
            last_score: null,
        };
    }

    buildPortalSeedMemory() {
        const timestamp = nowIso();
        const replay_steps = [
            '!runChain("find portal lava anchor")',
            '!rotatifyPortalLogFromAnchor("portal_template.txt", "tempreplay.txt")',
            '!replayLog("tempreplay.txt")',
            '!verifyNetherPortalNearAnchor()',
        ];
        return {
            id: PORTAL_SEED_MEMORY_ID,
            instruction: 'GOAL build_nether_portal_from_lava_pool',
            goal: 'build_nether_portal_from_lava_pool',
            instruction_embedding: null,
            source_player: CURRENT_SENDER_PLACEHOLDER,
            requires: [
                'water_bucket',
                'flint_and_steel',
                'lava_pool',
                'portal_template.txt',
            ],
            subgoals: [
                'locate_lava_pool',
                'find_four_adjacent_lava_line',
                'select_third_lava_pin',
                'determine_pool_orientation',
                'generate_rotated_portal_log',
                'replay_portal_log',
                'verify_nether_portal',
            ],
            observed_steps: replay_steps.map((command) => ({
                command,
                feedback: 'Curated seed step from the lava-pool Nether portal casting goal.',
                ok: true,
            })),
            replay_steps,
            created_at: timestamp,
            updated_at: timestamp,
            replay_count: 0,
            last_score: null,
        };
    }

    nodeKeyOrLabel(node) {
        return [node?.key, node?.id, node?.label].filter(Boolean);
    }

    nodeMatchesKeyOrLabel(node, keyOrLabel) {
        const target = String(keyOrLabel || '').trim();
        return this.nodeKeyOrLabel(node).some(value => String(value || '').trim() === target);
    }

    insertNodeBefore(chainNodes, existingKeyOrLabel, newNode) {
        if (!Array.isArray(chainNodes) || !newNode?.key) {
            return chainNodes;
        }
        if (chainNodes.some(node => node.key === newNode.key || node.label === newNode.label)) {
            return chainNodes;
        }

        const index = chainNodes.findIndex(node => this.nodeMatchesKeyOrLabel(node, existingKeyOrLabel));
        if (index < 0) {
            return chainNodes;
        }

        const existing = chainNodes[index];
        for (const node of chainNodes) {
            if (node.blue_edge_target === existing.key || node.success_edge_target === existing.key || node.next === existing.key) {
                node.blue_edge_target = newNode.key;
            }
        }
        if (!newNode.blue_edge_target && existing.key) {
            newNode.blue_edge_target = existing.key;
        }
        newNode.red_edge_target ||= 'failure';
        chainNodes.splice(index, 0, newNode);
        return chainNodes;
    }

    insertNodeAfter(chainNodes, existingKeyOrLabel, newNode) {
        if (!Array.isArray(chainNodes) || !newNode?.key) {
            return chainNodes;
        }
        if (chainNodes.some(node => node.key === newNode.key || node.label === newNode.label)) {
            return chainNodes;
        }

        const index = chainNodes.findIndex(node => this.nodeMatchesKeyOrLabel(node, existingKeyOrLabel));
        if (index < 0) {
            return chainNodes;
        }

        const existing = chainNodes[index];
        const previousNext = existing.blue_edge_target ?? existing.success_edge_target ?? existing.next ?? null;
        existing.blue_edge_target = newNode.key;
        if (!newNode.blue_edge_target) {
            newNode.blue_edge_target = previousNext;
        }
        newNode.red_edge_target ||= 'failure';
        chainNodes.splice(index + 1, 0, newNode);
        return chainNodes;
    }

    buildCraftingTableSeedMemory() {
        const timestamp = nowIso();
        const chain_nodes = [
            {
                key: 'collect_oak_log',
                label: 'collect oak log x1',
                type: 'collect',
                category: 'collect',
                command: '!collectBlocks("oak_log", 1)',
                block_to_break: 'oak_log',
                verify_item: 'oak_log',
                output_item: 'oak_log',
                target_item: 'log',
                target_count: 1,
                required_quantity: 1,
                signal_mode_supported: ['P', 'S'],
                success_condition: 'inventory oak_log gained >= 1 or inventory has a usable log',
                failure_condition: 'oak_log collection cannot verify a usable log after attempts/repairs.',
                blue_edge_target: 'craft_oak_planks',
                red_edge_target: 'failure',
                stored_outputs: ['oak_log'],
            },
            {
                key: 'craft_oak_planks',
                label: 'craft oak planks x4',
                type: 'craft',
                category: 'craft',
                command: '!craftRecipe("oak_planks", 4)',
                output_item: 'oak_planks',
                target_item: 'planks',
                target_count: 4,
                required_quantity: 4,
                signal_mode_supported: ['P', 'S'],
                success_condition: 'inventory oak_planks >= 4 or inventory increased by 4; any compatible planks satisfy the generic plank requirement.',
                failure_condition: 'oak_planks target is not verified after crafting or repair attempts fail.',
                blue_edge_target: 'craft_crafting_table',
                red_edge_target: 'failure',
                stored_outputs: ['oak_planks'],
            },
            {
                key: 'craft_crafting_table',
                label: 'craft crafting table x1',
                type: 'craft',
                category: 'craft',
                command: '!craftRecipe("crafting_table", 1)',
                output_item: 'crafting_table',
                target_item: 'crafting_table',
                target_count: 1,
                required_quantity: 1,
                signal_mode_supported: ['P', 'S'],
                success_condition: 'inventory crafting_table >= 1',
                failure_condition: 'crafting_table target is not verified after crafting or repair attempts fail.',
                blue_edge_target: null,
                red_edge_target: 'failure',
                stored_outputs: ['crafting_table'],
            },
        ];
        return {
            id: CRAFTING_TABLE_MEMORY_ID,
            instruction: 'craft crafting table',
            goal: 'craft_crafting_table',
            aliases: [
                'make crafting table',
                'acquire crafting table',
            ],
            instruction_embedding: null,
            source_player: CURRENT_SENDER_PLACEHOLDER,
            requires: ['log', 'planks'],
            subgoals: [
                'collect_oak_log',
                'craft_oak_planks',
                'craft_crafting_table',
            ],
            observed_steps: chain_nodes.map((node) => ({
                command: node.command,
                feedback: 'Curated seed node from the reusable crafting-table chain.',
                ok: true,
            })),
            replay_steps: chain_nodes.map(node => node.command),
            instruction_chain_nodes: chain_nodes,
            target_item: 'crafting_table',
            created_at: timestamp,
            updated_at: timestamp,
            replay_count: 0,
            last_score: null,
        };
    }

    buildStoneShovelSeedMemory() {
        const timestamp = nowIso();
        const craftNode = (key, label, item, count, next) => ({
            key,
            label,
            type: 'craft',
            category: 'craft',
            command: `!craftRecipe("${item}", ${count})`,
            output_item: item,
            target_item: item,
            required_quantity: count,
            signal_mode_supported: ['P', 'S'],
            success_condition: `inventory ${item} increased by ${count} or contains at least ${count}`,
            failure_condition: `inventory ${item} target is not verified after crafting or repair attempts fail.`,
            blue_edge_target: next,
            red_edge_target: 'failure',
            stored_outputs: [item],
        });
        const searchNode = (key, label, block, next) => ({
            key,
            label,
            type: 'search',
            category: 'search',
            command: `!searchForBlock("${block}", 511)`,
            success_condition: `A usable ${block} source block is found.`,
            failure_condition: `No reachable ${block} source is found.`,
            blue_edge_target: next,
            red_edge_target: 'failure',
        });
        const collectNode = (key, label, block, count, next) => ({
            key,
            label,
            type: 'collect',
            category: 'collect',
            command: `!collectBlocks("${block}", ${count})`,
            block_to_break: block,
            verify_item: block === 'stone' ? 'cobblestone' : block,
            target_count: count,
            required_quantity: count,
            signal_mode_supported: ['P', 'S'],
            success_condition: `inventory ${block === 'stone' ? 'cobblestone' : block} gained >= ${count}`,
            failure_condition: 'collect macro cannot verify required inventory gain after attempts/repairs.',
            blue_edge_target: next,
            red_edge_target: 'failure',
        });
        const chain_nodes = [
            searchNode('search_acacia_log', 'search acacia log', 'acacia_log', 'collect_acacia_log'),
            collectNode('collect_acacia_log', 'collect acacia log x3', 'acacia_log', 3, 'craft_acacia_planks'),
            craftNode('craft_acacia_planks', 'craft acacia planks x3', 'acacia_planks', 3, 'craft_crafting_table'),
            craftNode('craft_crafting_table', 'craft crafting table x1', 'crafting_table', 1, 'craft_stick'),
            craftNode('craft_stick', 'craft stick x1', 'stick', 1, 'craft_wooden_pickaxe'),
            craftNode('craft_wooden_pickaxe', 'craft wooden pickaxe x1', 'wooden_pickaxe', 1, 'search_stone'),
            searchNode('search_stone', 'search stone', 'stone', 'collect_stone_for_tools'),
            collectNode('collect_stone_for_tools', 'collect stone x1', 'stone', 1, 'craft_stone_shovel'),
            craftNode('craft_stone_shovel', 'craft stone shovel x1', 'stone_shovel', 1, null),
        ];
        const replay_steps = chain_nodes
            .filter(node => node.command)
            .map(node => node.command);
        return {
            id: STONE_SHOVEL_MEMORY_ID,
            instruction: 'craft a stone shovel',
            goal: 'craft_stone_shovel',
            aliases: [
                'craft stone shovel',
                'make stone shovel',
                'stone shovel',
            ],
            instruction_embedding: null,
            source_player: CURRENT_SENDER_PLACEHOLDER,
            requires: ['log', 'planks', 'stick', 'cobblestone'],
            subgoals: [
                'acquire_sticks',
                'acquire_cobblestone',
                'craft_stone_shovel',
            ],
            observed_steps: chain_nodes.map((node) => ({
                command: node.command || node.label,
                feedback: 'Curated seed node from the reusable stone-shovel chain.',
                ok: true,
            })),
            replay_steps,
            instruction_chain_nodes: chain_nodes,
            target_item: 'stone_shovel',
            created_at: timestamp,
            updated_at: timestamp,
            replay_count: 0,
            last_score: null,
        };
    }

    buildFlintAndSteelSeedMemory() {
        const timestamp = nowIso();
        const maxFlintAttempts = 40;
        const craftNode = (key, label, item, count, next) => ({
            key,
            label,
            type: 'craft',
            category: 'craft',
            command: `!craftRecipe("${item}", ${count})`,
            output_item: item,
            target_item: item,
            required_quantity: count,
            signal_mode_supported: ['P', 'S'],
            success_condition: `inventory ${item} increased by ${count} or contains at least ${count}`,
            failure_condition: `inventory ${item} target is not verified after crafting or repair attempts fail.`,
            blue_edge_target: next,
            red_edge_target: 'failure',
            stored_outputs: [item],
        });
        const searchNode = (key, label, block, next) => ({
            key,
            label,
            type: 'search',
            category: 'search',
            command: `!searchForBlock("${block}", 511)`,
            success_condition: `A usable ${block} source block is found.`,
            failure_condition: `No reachable ${block} source is found.`,
            blue_edge_target: next,
            red_edge_target: 'failure',
        });
        const collectNode = (key, label, block, count, next) => ({
            key,
            label,
            type: 'collect',
            category: 'collect',
            command: `!collectBlocks("${block}", ${count})`,
            block_to_break: block,
            verify_item: block === 'stone' ? 'cobblestone' : block === 'iron_ore' ? 'raw_iron' : block,
            target_count: count,
            required_quantity: count,
            signal_mode_supported: ['P', 'S'],
            success_condition: `inventory ${block === 'stone' ? 'cobblestone' : block === 'iron_ore' ? 'raw_iron' : block} gained >= ${count}`,
            failure_condition: 'collect macro cannot verify required inventory gain after attempts/repairs.',
            blue_edge_target: next,
            red_edge_target: 'failure',
        });
        const chain_nodes = [
            searchNode('search_acacia_log', 'search acacia log', 'acacia_log', 'collect_acacia_log'),
            collectNode('collect_acacia_log', 'collect acacia log x5', 'acacia_log', 5, 'craft_acacia_planks'),
            craftNode('craft_acacia_planks', 'craft acacia planks x3', 'acacia_planks', 3, 'craft_crafting_table'),
            craftNode('craft_crafting_table', 'craft crafting table x1', 'crafting_table', 1, 'craft_stick'),
            craftNode('craft_stick', 'craft stick x1', 'stick', 1, 'craft_wooden_pickaxe'),
            craftNode('craft_wooden_pickaxe', 'craft wooden pickaxe x1', 'wooden_pickaxe', 1, 'search_stone'),
            searchNode('search_stone', 'search stone', 'stone', 'collect_stone_for_tools'),
            collectNode('collect_stone_for_tools', 'collect stone x11', 'stone', 11, 'craft_stone_pickaxe'),
            craftNode('craft_stone_pickaxe', 'craft stone pickaxe x1', 'stone_pickaxe', 1, 'craft_furnace'),
            craftNode('craft_furnace', 'craft furnace x1', 'furnace', 1, 'search_iron_ore'),
            searchNode('search_iron_ore', 'search iron ore', 'iron_ore', 'collect_iron_ore'),
            collectNode('collect_iron_ore', 'collect iron ore x1', 'iron_ore', 1, 'smelt_raw_iron'),
            {
                key: 'smelt_raw_iron',
                label: 'smelt raw iron x1',
                type: 'smelt',
                category: 'smelt',
                command: '!smeltItem("raw_iron", 1)',
                output_item: 'iron_ingot',
                target_item: 'iron_ingot',
                required_quantity: 1,
                signal_mode_supported: ['P', 'S'],
                success_condition: 'inventory iron_ingot increased by 1 or contains at least 1',
                failure_condition: 'iron_ingot is not verified after smelting raw_iron.',
                blue_edge_target: 'search_gravel',
                red_edge_target: 'failure',
                stored_outputs: ['iron_ingot'],
            },
            searchNode('search_gravel', 'search gravel', 'gravel', 'collect_gravel_once'),
            {
                key: 'collect_gravel_once',
                label: 'collect gravel x1',
                type: 'collect',
                category: 'collect',
                command: '!collectBlocks("gravel", 1)',
                internal_skill: 'flint_loop.collect_gravel_once',
                block_to_break: 'gravel',
                verify_item: 'gravel',
                target_item: 'flint',
                required_quantity: 1,
                max_attempts: maxFlintAttempts,
                signal_mode_supported: ['S'],
                success_condition: 'one gravel-breaking attempt completed',
                failure_condition: `gravel attempt command fails or flintAttempts exceeds ${maxFlintAttempts}`,
                blue_edge_target: 'flint_appeared',
                red_edge_target: 'failure',
                stored_outputs: ['flintAttempts'],
            },
            {
                key: 'flint_appeared',
                label: 'flint appeared?',
                type: 'verifier',
                category: 'verifier',
                internal_skill: 'flint_loop.verify_flint',
                output_item: 'flint',
                target_item: 'flint',
                required_quantity: 1,
                max_attempts: maxFlintAttempts,
                signal_mode_supported: ['P'],
                success_condition: 'inventory flint >= 1',
                failure_condition: `inventory flint < 1 and flintAttempts < ${maxFlintAttempts}; after ${maxFlintAttempts} attempts fire red edge to failure`,
                blue_edge_target: 'craft_flint_and_steel',
                red_edge_target: 'collect_gravel_once',
                stored_outputs: ['flintAttempts', 'flint'],
            },
            craftNode('craft_flint_and_steel', 'craft flint and steel x1', 'flint_and_steel', 1, null),
        ];
        this.insertNodeBefore(chain_nodes, 'search_gravel', {
            key: 'craft_stone_shovel',
            label: 'craft a stone shovel',
            type: 'instruction',
            category: 'instruction',
            command: '!runChain("craft a stone shovel")',
            internal_skill: 'flint_loop.craft_stone_shovel',
            output_item: 'stone_shovel',
            target_item: 'stone_shovel',
            required_quantity: 1,
            signal_mode_supported: ['P', 'S'],
            success_condition: 'inventory contains stone_shovel; if missing, the craft a stone shovel chain succeeds and inventory is re-verified.',
            failure_condition: 'stone_shovel is still missing after the craft a stone shovel chain, or no shovel chain can execute.',
            blue_edge_target: 'search_gravel',
            red_edge_target: 'failure',
            stored_outputs: ['stone_shovel'],
        });
        const replay_steps = chain_nodes
            .filter(node => node.command)
            .map(node => node.command);
        return {
            id: FLINT_AND_STEEL_MEMORY_ID,
            instruction: 'acquire flint and steel',
            goal: 'acquire_flint_and_steel',
            aliases: [
                'craft flint and steel',
                'make flint and steel',
                'craft or acquire a flint and steel and give it to me',
            ],
            instruction_embedding: null,
            source_player: CURRENT_SENDER_PLACEHOLDER,
            requires: ['iron_ingot', 'flint'],
            subgoals: [
                'acquire_iron_ingot',
                'craft_stone_shovel',
                'repeat_gravel_until_flint',
                'craft_flint_and_steel',
            ],
            observed_steps: chain_nodes.map((node) => ({
                command: node.command || node.internal_skill || node.label,
                feedback: 'Curated seed node from the flint-and-steel acquisition chain.',
                ok: true,
            })),
            replay_steps,
            instruction_chain_nodes: chain_nodes,
            created_at: timestamp,
            updated_at: timestamp,
            replay_count: 0,
            last_score: null,
        };
    }

    buildConstructNetherPortalSeedMemory() {
        const timestamp = nowIso();
        const chain_nodes = [
            {
                key: 'craft_water_bucket',
                label: 'craft a water bucket',
                type: 'instruction',
                category: 'instruction',
                command: '!runChain("craft a water bucket")',
                output_item: 'water_bucket',
                target_item: 'water_bucket',
                required_quantity: 1,
                signal_mode_supported: ['P', 'S'],
                success_condition: 'the craft a water bucket instruction chain P-signal is satisfied, or that chain completes successfully.',
                failure_condition: 'the craft a water bucket instruction chain fails or still requires action after its own P-signal verification.',
                blue_edge_target: 'acquire_flint_and_steel',
                red_edge_target: 'failure',
                stored_outputs: ['water_bucket'],
            },
            {
                key: 'acquire_flint_and_steel',
                label: 'acquire flint and steel',
                type: 'verifier',
                category: 'verifier',
                command: '!runChain("acquire flint and steel")',
                internal_skill: 'construct_portal.acquire_flint_and_steel',
                output_item: 'flint_and_steel',
                target_item: 'flint_and_steel',
                required_quantity: 1,
                signal_mode_supported: ['P', 'S'],
                success_condition: 'inventory contains flint_and_steel; if missing, the acquire flint and steel chain succeeds and inventory is re-verified.',
                failure_condition: 'flint_and_steel is still missing after the acquire flint and steel chain, or no acquisition chain can execute.',
                blue_edge_target: 'build_nether_portal_from_lava_pool',
                red_edge_target: 'failure',
                stored_outputs: ['flint_and_steel'],
            },
            {
                key: 'build_nether_portal_from_lava_pool',
                label: 'build nether portal from lava pool',
                type: 'instruction',
                category: 'instruction',
                command: '!runChain("GOAL build_nether_portal_from_lava_pool")',
                success_condition: 'existing lava-pool Nether portal chain succeeds, including nether_portal verification near the final frame.',
                failure_condition: 'the lava-pool Nether portal chain fails or the portal verifier does not confirm a nether_portal block.',
                blue_edge_target: null,
                red_edge_target: 'failure',
                stored_outputs: ['portal_anchor_pin', 'portal_anchor_rot', 'nether_portal'],
            },
        ];
        this.insertNodeAfter(chain_nodes, 'acquire_flint_and_steel', {
            key: 'collect_dirt_scaffold',
            label: 'collect dirt x20',
            type: 'collect',
            category: 'collect',
            command: '!collectBlocks("dirt", 20)',
            internal_skill: 'construct_portal.collect_dirt_scaffold',
            block_to_break: 'dirt',
            verify_item: 'dirt',
            target_item: 'dirt',
            output_item: 'dirt',
            target_count: 20,
            required_quantity: 20,
            success_mode: 'total',
            signal_mode_supported: ['P', 'S'],
            success_condition: 'inventory dirt >= 20 for portal replay scaffold/support blocks.',
            failure_condition: 'dirt scaffold collection fails before inventory dirt reaches 20.',
            blue_edge_target: 'build_nether_portal_from_lava_pool',
            red_edge_target: 'failure',
            stored_outputs: ['dirt'],
        });

        const replay_steps = chain_nodes
            .filter(node => node.command)
            .map(node => node.command);

        return {
            id: CONSTRUCT_NETHER_PORTAL_MEMORY_ID,
            instruction: 'construct nether portal',
            goal: 'construct_nether_portal',
            aliases: [
                'GOAL construct_nether_portal',
                'build nether portal from scratch',
                'make nether portal',
            ],
            instruction_embedding: null,
            source_player: CURRENT_SENDER_PLACEHOLDER,
            requires: ['water_bucket', 'flint_and_steel', 'dirt'],
            subgoals: [
                'craft_water_bucket',
                'acquire_flint_and_steel',
                'collect_dirt_scaffold',
                'build_nether_portal_from_lava_pool',
            ],
            observed_steps: replay_steps.map((command) => ({
                command,
                feedback: 'Curated coordinator step from the construct Nether portal goal.',
                ok: true,
            })),
            replay_steps,
            instruction_chain_nodes: chain_nodes,
            created_at: timestamp,
            updated_at: timestamp,
            replay_count: 0,
            last_score: null,
        };
    }

    mergeSeedMemory() {
        let changed = false;
        for (const seed of [
            this.buildSeedMemory(),
            this.buildFindPortalAnchorSeedMemory(),
            this.buildPortalSeedMemory(),
            this.buildCraftingTableSeedMemory(),
            this.buildStoneShovelSeedMemory(),
            this.buildFlintAndSteelSeedMemory(),
            this.buildConstructNetherPortalSeedMemory(),
        ]) {
            const existingIndex = this.entries.findIndex((entry) => entry.id === seed.id);
            if (existingIndex === -1) {
                this.entries.push(seed);
                changed = true;
                continue;
            }

            const existing = this.entries[existingIndex];
            if (existing.sleep_structured || existing.sleep_chunkized) {
                continue;
            }
            this.entries[existingIndex] = {
                ...seed,
                instruction_embedding: existing.instruction === seed.instruction
                    ? existing.instruction_embedding ?? seed.instruction_embedding
                    : seed.instruction_embedding,
                replay_count: existing.replay_count || 0,
                last_score: existing.last_score ?? null,
                created_at: existing.created_at || seed.created_at,
                memory_chunk_state: existing.memory_chunk_state || seed.memory_chunk_state,
            };
            changed = changed || JSON.stringify(existing.replay_steps) !== JSON.stringify(seed.replay_steps);
        }
        return changed;
    }

    load() {
        let changed = false;
        if (existsSync(this.memory_fp)) {
            try {
                const data = JSON.parse(readFileSync(this.memory_fp, 'utf8'));
                if (Array.isArray(data)) {
                    this.entries = data;
                    this.neurons = [];
                    this.memory_chunk_state = { command_counters: {} };
                    changed = true;
                }
                else {
                    this.entries = Array.isArray(data?.entries) ? data.entries : [];
                    this.neurons = Array.isArray(data?.neurons) ? data.neurons : [];
                    this.memory_chunk_state = data?.memory_chunk_state && typeof data.memory_chunk_state === 'object'
                        ? {
                            ...data.memory_chunk_state,
                            command_counters: data.memory_chunk_state.command_counters || {},
                        }
                        : { command_counters: {} };
                }
            } catch (error) {
                console.warn(`Failed to load task memories from ${this.memory_fp}:`, error.message);
                this.entries = [];
                this.neurons = [];
                this.memory_chunk_state = { command_counters: {} };
                changed = true;
            }
        }
        else {
            this.entries = [];
            this.neurons = [];
            this.memory_chunk_state = { command_counters: {} };
            changed = true;
        }

        if (this.mergeSeedMemory()) {
            changed = true;
        }
        return !changed;
    }

    save() {
        this.rebuildNeurons();
        const data = {
            version: TASK_MEMORY_VERSION,
            entries: this.entries,
            neurons: this.neurons,
            memory_chunk_state: {
                ...(this.memory_chunk_state || {}),
                command_counters: this.memory_chunk_state?.command_counters || {},
            },
        };
        writeFileSync(this.memory_fp, JSON.stringify(data, null, 2), 'utf8');
        try {
            refreshStaticMemoryGraphAsset();
        } catch (snapshotError) {
            console.warn('Failed to refresh static memory graph asset:', snapshotError.message);
        }
    }

    startTask(source_player, instruction) {
        if (!settings.enable_task_memory) {
            return;
        }

        if (this.active_task && !this.active_task.saved) {
            console.log(`Discarding unsaved task memory for "${this.active_task.instruction}".`);
        }

        this.active_task = {
            instruction,
            source_player,
            observed_steps: [],
            started_at: nowIso(),
            saved: false,
        };
    }

    clearActiveTask() {
        this.active_task = null;
    }

    recordCommandExecution(command, feedback, ok = null) {
        if (!settings.enable_task_memory || !this.active_task || !command) {
            return;
        }

        if (command.startsWith('!saveTaskMemory') || command.startsWith('!startTaskMemory')) {
            return;
        }

        const feedback_text = typeof feedback === 'string'
            ? feedback
            : feedback == null
                ? ''
                : String(feedback);

        this.active_task.observed_steps.push({
            command,
            feedback: feedback_text,
            ok: ok ?? this.isSuccessfulFeedback(feedback_text),
        });
    }

    isSuccessfulFeedback(feedback) {
        if (!feedback || feedback.trim().length === 0) {
            return true;
        }

        const normalized = feedback.toLowerCase();
        const last_line = normalized
            .split('\n')
            .map(line => line.trim())
            .filter(Boolean)
            .pop() || normalized;

        const hard_failures = [
            'incorrectly formatted',
            'invalid ',
            ' does not exist',
            ' is not a command',
            'not allowed',
            'timed out',
            'timeout',
            'pathfinding stopped',
            'no chain matched',
            '[run_chain] aborted',
        ];
        if (hard_failures.some(pattern => normalized.includes(pattern))) {
            return false;
        }

        const failure_patterns = [
            'could not ',
            'failed to ',
            'do not have ',
            "don't have ",
            'not enough ',
            'unable to ',
            'no location named',
            'never received',
        ];
        if (failure_patterns.some(pattern => normalized.includes(pattern) || last_line.includes(pattern))) {
            return false;
        }

        const success_patterns = [
            'successfully ',
            'collected ',
            'received ',
            'you have reached',
            'equipped ',
            'used ',
            'location saved',
            'found non-destructive path',
            'going to the surface',
            'placed crafting_table',
        ];
        if (success_patterns.some(pattern => normalized.includes(pattern) || last_line.includes(pattern))) {
            return true;
        }

        return true;
    }

    normalizeReplayStep(command, source_player) {
        if (!source_player) {
            return command;
        }

        const give_pattern = new RegExp(`^!givePlayer\\("${escapeRegExp(source_player)}"`);
        if (give_pattern.test(command)) {
            return command.replace(`"${source_player}"`, `"${CURRENT_SENDER_PLACEHOLDER}"`);
        }
        return command;
    }

    extractCoordinateAnchorFromText(text = '') {
        if (!text) {
            return null;
        }

        const placement_match = text.match(/\bplace(?:d)?\b[\s\S]{0,160}?\bat\s*(-?\d+)\s*,\s*(-?\d+)\s*,\s*(-?\d+)/i);
        if (placement_match) {
            return buildCoordinate(
                Number.parseInt(placement_match[1], 10),
                Number.parseInt(placement_match[2], 10),
                Number.parseInt(placement_match[3], 10),
            );
        }

        const go_to_match = text.match(/!goToCoordinates\(\s*(-?\d+)(?:\.\d+)?\s*,\s*(-?\d+)(?:\.\d+)?\s*,\s*(-?\d+)(?:\.\d+)?/);
        if (go_to_match) {
            return buildCoordinate(
                Number.parseInt(go_to_match[1], 10),
                Number.parseInt(go_to_match[2], 10),
                Number.parseInt(go_to_match[3], 10),
            );
        }

        return findCoordinateTriples(text)[0]?.coord || null;
    }

    extractCoordinateAnchorFromReplaySteps(replay_steps = []) {
        for (const step of replay_steps) {
            const anchor = this.extractCoordinateAnchorFromText(step);
            if (anchor) {
                return anchor;
            }
        }
        return null;
    }

    extractRequestedCoordinateAnchor(instruction = '') {
        return findCoordinateTriples(instruction)[0]?.coord || null;
    }

    applyCoordinateDeltaToReplayStep(command, delta) {
        return translateCoordinateTriples(command, delta);
    }

    resolveEntryCoordinateAnchor(entry) {
        return entry?.coordinate_anchor || this.extractCoordinateAnchorFromReplaySteps(entry?.replay_steps || []);
    }

    applyInstructionCoordinateTransform(entry, replay_steps, instruction) {
        const requested_anchor = this.extractRequestedCoordinateAnchor(instruction);
        const source_anchor = this.resolveEntryCoordinateAnchor(entry);
        if (!requested_anchor || !source_anchor) {
            return {
                replay_steps,
                coordinate_anchor: source_anchor,
                requested_anchor: requested_anchor || null,
                coordinate_delta: null,
            };
        }

        const coordinate_delta = subtractCoordinates(requested_anchor, source_anchor);
        if (!coordinate_delta || isZeroCoordinate(coordinate_delta)) {
            return {
                replay_steps,
                coordinate_anchor: source_anchor,
                requested_anchor,
                coordinate_delta,
            };
        }

        return {
            replay_steps: replay_steps.map(step => this.applyCoordinateDeltaToReplayStep(step, coordinate_delta)),
            coordinate_anchor: source_anchor,
            requested_anchor,
            coordinate_delta,
        };
    }

    substituteReplayStep(command, current_sender) {
        if (!current_sender) {
            return command;
        }
        return command.replaceAll(`"${CURRENT_SENDER_PLACEHOLDER}"`, `"${current_sender}"`);
    }

    extractReplaySteps(observed_steps, source_player) {
        const replay_steps = [];
        for (let i = observed_steps.length - 1; i >= 0; i--) {
            const step = observed_steps[i];
            if (step.ok) {
                replay_steps.unshift(this.normalizeReplayStep(step.command, source_player));
                continue;
            }
            if (replay_steps.length > 0) {
                break;
            }
        }
        return replay_steps;
    }

    async embedText(text) {
        if (!text || this.embeddings_disabled) {
            return null;
        }

        const embedding_model = this.agent.prompter?.embedding_model;
        if (!embedding_model || typeof embedding_model.embed !== 'function') {
            return null;
        }

        try {
            return await embedding_model.embed(text);
        } catch (error) {
            console.warn('Task memory embedding failed, falling back to word overlap:', error.message);
            this.embeddings_disabled = true;
            return null;
        }
    }

    async ensureEmbeddings() {
        if (!settings.enable_task_memory) {
            return false;
        }

        let changed = false;
        for (const entry of this.entries) {
            if (Array.isArray(entry.instruction_embedding) && entry.instruction_embedding.length > 0) {
                continue;
            }
            const embedding = await this.embedText(entry.instruction);
            if (embedding) {
                entry.instruction_embedding = embedding;
                changed = true;
            }
        }
        return changed;
    }

    getKnownItemNames() {
        if (this.item_names) {
            return this.item_names;
        }

        try {
            const items = this.helpers.getAllItems?.() || [];
            this.item_names = items
                .map(item => typeof item === 'string' ? item : item?.name)
                .filter(Boolean)
                .sort((a, b) => b.length - a.length);
        } catch {
            this.item_names = [];
        }

        return this.item_names;
    }

    extractItemFromReplaySteps(replay_steps = []) {
        for (let i = replay_steps.length - 1; i >= 0; i--) {
            const given_item = parseGivenItem(replay_steps[i]);
            if (given_item) {
                return given_item;
            }
        }

        for (let i = replay_steps.length - 1; i >= 0; i--) {
            const filled_bucket = parseFilledBucket(replay_steps[i]);
            if (filled_bucket) {
                return filled_bucket;
            }
        }

        const skip_items = new Set(['crafting_table', 'stick', 'oak_planks']);
        for (let i = replay_steps.length - 1; i >= 0; i--) {
            const crafted_item = parseCraftedItem(replay_steps[i]);
            if (crafted_item && !skip_items.has(crafted_item)) {
                return crafted_item;
            }
        }

        return null;
    }

    extractTargetItem(text = '', replay_steps = []) {
        return extractSemanticTargetItem({
            instruction: text,
            replaySteps: replay_steps,
            knownItemNames: this.getKnownItemNames(),
        });
    }

    getItemFamily(item_name) {
        return getItemFamily(item_name);
    }

    getMaterialTag(item_name) {
        return getMaterialTag(item_name);
    }

    getFamilyReuseContext(entry, requested_item) {
        const requested_family = this.getItemFamily(requested_item);
        const family_match = !!requested_family && requested_family === entry.item_family;
        if (!family_match) {
            return {
                requested_item,
                requested_family,
                family_match: false,
                family_bonus: 0,
            };
        }

        const motif_ids = [
            'motif:gather_from_world',
            'motif:craft_recipe',
            'motif:smelting',
            'motif:liquid_collection',
            'motif:crafting_table',
            'motif:stick_support',
            'motif:handoff_requester',
        ];
        const entry_connections = new Set(entry.connections || []);
        const motif_hits = motif_ids.filter(motif_id => entry_connections.has(motif_id)).length;
        const family_bonus = Math.min(0.18, 0.05 + (motif_hits * 0.025));

        return {
            requested_item,
            requested_family,
            family_match,
            family_bonus,
        };
    }

    buildEntryConnections(entry) {
        const connections = new Set();
        const target_item = this.extractTargetItem(entry.instruction, entry.replay_steps);
        const item_family = this.getItemFamily(target_item);
        const material_tag = this.getMaterialTag(target_item);
        const replay_steps = entry.replay_steps || [];
        const semantic_concepts = buildEntrySemanticConcepts({
            instruction: entry.instruction,
            replaySteps: replay_steps,
            targetItem: target_item,
        });

        entry.target_item = target_item;
        entry.item_family = item_family;
        entry.material_tag = material_tag;
        entry.semantic_concepts = semantic_concepts;

        if (target_item) {
            connections.add(`item:${target_item}`);
        }
        if (item_family) {
            connections.add(`family:${item_family}`);
            connections.add('workflow:crafted_item_delivery');
        }
        if (material_tag) {
            connections.add(`material:${material_tag}`);
        }

        if (replay_steps.some(step => step.startsWith('!searchForBlock') || step.startsWith('!collectBlocks'))) {
            connections.add('motif:gather_from_world');
        }
        if (replay_steps.some(step => step.startsWith('!craftRecipe'))) {
            connections.add('motif:craft_recipe');
        }
        if (replay_steps.some(step => step.startsWith('!smeltItem'))) {
            connections.add('motif:smelting');
        }
        if (replay_steps.some(step => step.startsWith('!useOn("bucket"'))) {
            connections.add('motif:liquid_collection');
        }
        if (replay_steps.some(step => /Portal|NetherPortal|replayLog\("tempreplay|portal_template|find portal lava anchor/i.test(step))) {
            connections.add('workflow:nether_portal_casting');
            connections.add('concept:nether_portal');
            connections.add('concept:lava_pool');
        }
        if (replay_steps.some(step => step.includes('"crafting_table"')) || (target_item && this.itemNeedsCraftingTable(target_item))) {
            connections.add('motif:crafting_table');
        }
        if (replay_steps.some(step => step.includes('"stick"'))) {
            connections.add('motif:stick_support');
        }
        if (replay_steps.some(step => step.startsWith('!givePlayer'))) {
            connections.add('motif:handoff_requester');
        }

        semantic_concepts.forEach((concept_id) => connections.add(concept_id));

        entry.connections = Array.from(connections).sort();
    }

    createNeuron(id) {
        const [prefix] = id.split(':');
        const neuron = {
            id,
            type: prefix === 'motif' ? 'procedural' : 'semantic',
            label: id,
            strength: 0,
            connections: [],
        };

        if (MOTIF_TEMPLATES[id]) {
            neuron.template_steps = MOTIF_TEMPLATES[id];
        }

        if (prefix === 'family') {
            neuron.label = `${id.split(':')[1]} family`;
        }
        else if (prefix === 'material') {
            neuron.label = `${id.split(':')[1]} material`;
        }
        else if (prefix === 'item') {
            neuron.label = id.split(':')[1];
        }
        else if (prefix === 'workflow') {
            neuron.label = 'crafted item delivery';
        }
        else if (prefix === 'concept') {
            neuron.label = labelForSemanticConcept(id);
        }

        return neuron;
    }

    connectNeurons(neuron_map, left, right) {
        if (!left || !right || left === right) {
            return;
        }
        neuron_map[left].connections.add(right);
        neuron_map[right].connections.add(left);
    }

    rebuildNeurons() {
        const neuron_map = {};

        for (const entry of this.entries) {
            this.buildEntryConnections(entry);
            entry.chain_nodes = this.buildEntryChainNodes(entry);
            for (const connection_id of entry.connections || []) {
                if (!neuron_map[connection_id]) {
                    neuron_map[connection_id] = {
                        ...this.createNeuron(connection_id),
                        connections: new Set(),
                    };
                }
                neuron_map[connection_id].strength += 1;
            }

            const entry_connections = entry.connections || [];
            for (let i = 0; i < entry_connections.length; i++) {
                for (let j = i + 1; j < entry_connections.length; j++) {
                    this.connectNeurons(neuron_map, entry_connections[i], entry_connections[j]);
                }
            }
        }

        this.neurons = Object.values(neuron_map)
            .map(neuron => ({
                ...neuron,
                connections: Array.from(neuron.connections).sort(),
            }))
            .sort((a, b) => a.id.localeCompare(b.id));
    }

    getReplaySteps(entry) {
        return Array.isArray(entry?.replay_steps) ? entry.replay_steps : [];
    }

    getCommandSharing(command, current_entry_id) {
        const shared_with = [];
        for (const entry of this.entries) {
            if (!entry || entry.id === current_entry_id) {
                continue;
            }
            if (this.getReplaySteps(entry).includes(command)) {
                shared_with.push(entry.id || entry.instruction || 'unknown-chain');
            }
        }
        return shared_with.sort();
    }

    buildExecutablePayloadFromCommand(command, label = '') {
        let resolved_command = String(command || '').trim();
        if (!resolved_command && label) {
            resolved_command = commandFromSemanticLabel(label) || '';
        }

        const parsed = parseExecutableCommand(resolved_command);
        if (!parsed) {
            return {
                executable: false,
                executable_commands: [],
                skills: [],
                non_executable_reason: resolved_command
                    ? `No registered command mapping for ${resolved_command}.`
                    : 'No command payload recorded.',
            };
        }

        return {
            executable: true,
            executable_commands: [resolved_command],
            skills: [parsed.skill],
            non_executable_reason: null,
        };
    }

    chainNodeId(entry, key) {
        return `chain:${entry.id}:node:${safeChainNodeKey(key)}`;
    }

    buildFailureChainNode(entry, incoming_ids = []) {
        const failure_id = this.chainNodeId(entry, 'failure');
        return {
            id: failure_id,
            visual_node_id: `agent:${this.agent.name}:chain-node:${entry.id}:failure`,
            label: 'failure',
            name: 'failure',
            type: 'failure',
            category: 'failure',
            raw_command: null,
            detail: 'Default failure node. Outputs failed in chat/log.',
            incoming_edges: uniq(incoming_ids),
            outgoing_edges: [],
            success_edges: [],
            failure_edges: [],
            success_edge_target: null,
            failure_edge_target: null,
            blue_edge_target: null,
            red_edge_target: null,
            expands_to: [],
            executable: true,
            executable_commands: [],
            internal_skill: 'failure.output_failed',
            skills: [{ command: 'failure.output_failed', args: [] }],
            non_executable_reason: null,
            order: 9999,
            shared: false,
            shared_with: [],
            chain_id: entry.id,
            success_condition: 'The failure node outputs failed.',
            failure_condition: 'n/a',
            stored_outputs: [],
        };
    }

    buildStructuredChainNodes(entry) {
        const instruction_node_id = `chain:${entry.id}:instruction`;
        const specs = Array.isArray(entry.instruction_chain_nodes) ? entry.instruction_chain_nodes : [];
        const spec_ids = new Map(specs.map((spec, index) => [
            spec.key || spec.id || spec.label || `step_${index + 1}`,
            this.chainNodeId(entry, spec.key || spec.id || spec.label || `step_${index + 1}`),
        ]));
        const first_spec = specs[0] || null;
        const first_id = first_spec ? spec_ids.get(first_spec.key || first_spec.id || first_spec.label || 'step_1') : null;
        const failure_id = this.chainNodeId(entry, 'failure');
        const failure_incoming = [instruction_node_id];
        const nodes = [{
            id: instruction_node_id,
            visual_node_id: `agent:${this.agent.name}:instruction:${entry.id}`,
            label: entry.instruction,
            name: entry.instruction,
            type: 'instruction',
            category: 'goal',
            raw_command: null,
            detail: entry.instruction,
            incoming_edges: [],
            outgoing_edges: first_id ? [first_id] : [],
            success_edges: first_id ? [first_id] : [],
            failure_edges: [failure_id],
            success_edge_target: first_id,
            failure_edge_target: failure_id,
            blue_edge_target: first_id,
            red_edge_target: failure_id,
            expands_to: first_id ? [first_id] : [],
            executable: false,
            executable_commands: [],
            internal_skill: null,
            skills: [],
            non_executable_reason: first_id
                ? 'Semantic instruction node expands into ordered child action nodes.'
                : 'Semantic instruction node has no child action nodes.',
            order: 0,
            shared: false,
            shared_with: [],
            chain_id: entry.id,
            semantic_connections: entry.connections || [],
            success_condition: first_id
                ? 'All ordered executable child nodes complete successfully.'
                : 'No executable child nodes are recorded.',
            failure_condition: 'Any child node fails or no executable path exists.',
            stored_outputs: entry.stored_outputs || [],
        }];

        specs.forEach((spec, index) => {
            const key = spec.key || spec.id || spec.label || `step_${index + 1}`;
            const node_id = spec_ids.get(key);
            const raw_success_target = spec.blue_edge_target ?? spec.success_edge_target ?? spec.next ?? null;
            const raw_failure_target = spec.red_edge_target ?? spec.failure_edge_target ?? 'failure';
            const success_id = raw_success_target ? spec_ids.get(raw_success_target) || this.chainNodeId(entry, raw_success_target) : null;
            const failure_id_target = raw_failure_target ? spec_ids.get(raw_failure_target) || this.chainNodeId(entry, raw_failure_target) : null;
            const incoming = [];
            if (index === 0) {
                incoming.push(instruction_node_id);
            }
            specs.forEach((other) => {
                const other_key = other.key || other.id || other.label;
                if ((other.blue_edge_target ?? other.success_edge_target ?? other.next) === key ||
                    (other.red_edge_target ?? other.failure_edge_target) === key) {
                    incoming.push(spec_ids.get(other_key));
                }
            });
            if (failure_id_target === failure_id) {
                failure_incoming.push(node_id);
            }

            const command = spec.command || null;
            const payload = command
                ? this.buildExecutablePayloadFromCommand(command, spec.label)
                : {
                    executable: spec.executable !== false,
                    executable_commands: [],
                    skills: spec.internal_skill ? [{ command: spec.internal_skill, args: [] }] : [],
                    non_executable_reason: spec.executable === false
                        ? 'Instruction node expands into child nodes.'
                        : null,
                };

            nodes.push({
                id: node_id,
                visual_node_id: `agent:${this.agent.name}:chain-node:${entry.id}:${key}`,
                label: spec.label || key,
                name: spec.label || key,
                type: spec.type || spec.category || 'skill',
                category: spec.category || spec.type || 'skill',
                raw_command: command,
                detail: spec.detail || spec.success_condition || spec.label || key,
                incoming_edges: uniq(incoming.filter(Boolean)),
                outgoing_edges: success_id ? [success_id] : [],
                success_edges: success_id ? [success_id] : [],
                failure_edges: failure_id_target ? [failure_id_target] : [],
                success_edge_target: success_id,
                failure_edge_target: failure_id_target,
                blue_edge_target: success_id,
                red_edge_target: failure_id_target,
                expands_to: (spec.expands_to || []).map(target => spec_ids.get(target) || this.chainNodeId(entry, target)),
                executable: Boolean(payload.executable),
                executable_commands: payload.executable_commands,
                internal_skill: spec.internal_skill || null,
                skills: payload.skills,
                non_executable_reason: payload.non_executable_reason,
                order: index + 1,
                shared: false,
                shared_with: [],
                chain_id: entry.id,
                success_condition: spec.success_condition || 'Explicit success condition must be satisfied.',
                failure_condition: spec.failure_condition || 'If success condition is not satisfied, fire red dotted edge.',
                repeat_condition: spec.repeat_condition || null,
                repair_condition: spec.repair_condition || null,
                fail_condition: spec.fail_condition || spec.failure_condition || null,
                stored_outputs: spec.stored_outputs || [],
                output_item: spec.output_item || spec.outputItem || null,
                required_quantity: spec.required_quantity || spec.requiredQuantity || spec.target_count || spec.targetCount || null,
                target_item: spec.target_item || spec.targetItem || spec.output_item || spec.outputItem || null,
                block_to_break: spec.block_to_break || spec.blockToBreak || null,
                verify_item: spec.verify_item || spec.verifyItem || null,
                target_count: spec.target_count || spec.targetCount || null,
                pure_command: spec.pure_command || spec.pureCommand || null,
                success_mode: spec.success_mode || spec.successMode || null,
                max_attempts: spec.max_attempts || spec.maxAttempts || null,
                signal_mode_supported: normalizeSignalModes(spec.signal_mode_supported || spec.signalModeSupported),
            });
        });

        nodes.push(this.buildFailureChainNode(entry, failure_incoming.filter(Boolean)));
        return nodes;
    }

    buildEntryChainNodes(entry) {
        if (Array.isArray(entry.instruction_chain_nodes) && entry.instruction_chain_nodes.length > 0) {
            return this.buildStructuredChainNodes(entry);
        }

        const replay_steps = this.getReplaySteps(entry);
        const instruction_node_id = `chain:${entry.id}:instruction`;
        const nodes = [];
        const failure_id = this.chainNodeId(entry, 'failure');
        const action_nodes = replay_steps.map((command, index) => {
            const unit = commandToMemoryUnit(command);
            const node_id = `chain:${entry.id}:step:${String(index + 1).padStart(3, '0')}:${commandHash(command)}`;
            const previous_id = index === 0
                ? instruction_node_id
                : `chain:${entry.id}:step:${String(index).padStart(3, '0')}:${commandHash(replay_steps[index - 1])}`;
            const next_command = replay_steps[index + 1] || null;
            const next_id = next_command
                ? `chain:${entry.id}:step:${String(index + 2).padStart(3, '0')}:${commandHash(next_command)}`
                : null;
            const payload = this.buildExecutablePayloadFromCommand(command, unit.label);
            const shared_with = this.getCommandSharing(command, entry.id);
            const collect_macro = parseCollectMacroNode({
                raw_command: command,
                label: unit.label,
            });
            const craft_macro = parseCraftMacroNode({
                raw_command: command,
                label: unit.label,
            });
            const smelt_macro = parseSmeltMacroNode(command);

            return {
                id: node_id,
                visual_node_id: `agent:${this.agent.name}:unit:${unit.key}`,
                label: unit.label,
                name: unit.label,
                type: unit.category || 'skill',
                category: unit.category || 'skill',
                raw_command: command,
                detail: unit.detail,
                incoming_edges: [previous_id],
                outgoing_edges: next_id ? [next_id] : [],
                success_edges: next_id ? [next_id] : [],
                failure_edges: [failure_id],
                success_edge_target: next_id,
                failure_edge_target: failure_id,
                blue_edge_target: next_id,
                red_edge_target: failure_id,
                expands_to: [],
                executable: payload.executable,
                executable_commands: payload.executable_commands,
                skills: payload.skills,
                non_executable_reason: payload.non_executable_reason,
                order: index + 1,
                shared: shared_with.length > 0,
                shared_with,
                chain_id: entry.id,
                block_to_break: collect_macro?.blockToBreak || null,
                verify_item: collect_macro?.verifyItem || null,
                target_count: collect_macro?.targetCount || null,
                pure_command: collect_macro?.pureActionCommand || null,
                output_item: craft_macro?.item || smelt_macro?.outputItem || null,
                target_item: craft_macro?.item || smelt_macro?.outputItem || collect_macro?.verifyItem || null,
                required_quantity: craft_macro?.targetCount || smelt_macro?.targetCount || collect_macro?.targetCount || null,
                max_attempts: null,
                signal_mode_supported: (collect_macro || craft_macro || smelt_macro) ? ['P', 'S'] : [],
                success_condition: collect_macro?.successCondition || null,
                failure_condition: collect_macro?.failCondition || 'Node fails if its explicit success condition cannot be satisfied.',
            };
        });

        nodes.push({
            id: instruction_node_id,
            visual_node_id: `agent:${this.agent.name}:instruction:${entry.id}`,
            label: entry.instruction,
            name: entry.instruction,
            type: 'instruction',
            category: 'goal',
            raw_command: null,
            detail: entry.instruction,
            incoming_edges: [],
            outgoing_edges: action_nodes[0] ? [action_nodes[0].id] : [],
            success_edges: action_nodes[0] ? [action_nodes[0].id] : [],
            failure_edges: [failure_id],
            success_edge_target: action_nodes[0]?.id || null,
            failure_edge_target: failure_id,
            blue_edge_target: action_nodes[0]?.id || null,
            red_edge_target: failure_id,
            expands_to: action_nodes[0] ? [action_nodes[0].id] : [],
            executable: false,
            executable_commands: [],
            skills: [],
            non_executable_reason: action_nodes.length > 0
                ? 'Semantic instruction node expands into ordered child action nodes.'
                : 'Semantic instruction node has no child action nodes.',
            order: 0,
            shared: false,
            shared_with: [],
            chain_id: entry.id,
            semantic_connections: entry.connections || [],
            success_condition: action_nodes.length > 0
                ? 'All ordered executable child nodes complete successfully.'
                : 'No executable child nodes are recorded.',
            failure_condition: 'Any child node fails or no executable path exists.',
        });
        nodes.push(...action_nodes);
        nodes.push(this.buildFailureChainNode(entry, [instruction_node_id, ...action_nodes.map(node => node.id)]));
        return nodes;
    }

    resolveChainEntry(instruction_name) {
        const requested = String(instruction_name || '').trim();
        const normalized = normalizeInstructionLookup(requested);
        const candidates = this.entries
            .filter(entry => entry?.instruction)
            .map((entry, index) => {
                const id = String(entry.id || '');
                const instruction = String(entry.instruction || '');
                const goal = String(entry.goal || '');
                const target_item = String(entry.target_item || '');
                const aliases = Array.isArray(entry.aliases) ? entry.aliases.map(alias => String(alias || '')) : [];
                const fields = [id, instruction, goal, target_item, ...aliases].filter(Boolean);
                let score = 0;

                if (fields.some(field => field === requested)) {
                    score = 100;
                }
                else if (fields.some(field => normalizeInstructionLookup(field) === normalized)) {
                    score = 90;
                }
                else if (fields.some(field => normalizeInstructionLookup(field).includes(normalized) && normalized.length > 0)) {
                    score = 70;
                }
                else if (fields.some(field => normalized.includes(normalizeInstructionLookup(field)) && normalizeInstructionLookup(field).length > 0)) {
                    score = 60;
                }

                return { entry, index, score };
            })
            .filter(candidate => candidate.score > 0)
            .sort((left, right) => {
                if (right.score !== left.score) {
                    return right.score - left.score;
                }
                const left_time = Date.parse(left.entry.updated_at || left.entry.created_at || '') || 0;
                const right_time = Date.parse(right.entry.updated_at || right.entry.created_at || '') || 0;
                if (right_time !== left_time) {
                    return right_time - left_time;
                }
                return left.index - right.index;
            });

        if (candidates.length === 0) {
            return {
                entry: null,
                matches: [],
                message: `No chain matched "${requested}".`,
            };
        }

        return {
            entry: candidates[0].entry,
            matches: candidates.map(candidate => candidate.entry),
            message: null,
        };
    }

    formatNodeSummary(node, index = node.order) {
        const commands = node.executable_commands?.length
            ? node.executable_commands.join(' ; ')
            : 'none';
        const expands = node.expands_to?.length ? node.expands_to.join(',') : 'none';
        const outgoing = node.outgoing_edges?.length ? node.outgoing_edges.join(',') : 'none';
        const incoming = node.incoming_edges?.length ? node.incoming_edges.join(',') : 'none';
        const shared = node.shared ? `true shared_with=${node.shared_with.join(',')}` : 'false';
        const reason = !node.executable && node.non_executable_reason
            ? ` reason="${node.non_executable_reason}"`
            : '';

        return [
            `[CHAIN] ${index} ${node.label} type=${node.type} executable=${node.executable} shared=${shared}`,
            `[CHAIN]   id=${node.id}`,
            `[CHAIN]   incoming=${incoming} outgoing=${outgoing} expands_to=${expands}`,
            `[CHAIN]   commands=${commands}${reason}`,
            node.block_to_break
                ? `[CHAIN]   block_to_break=${node.block_to_break} verify_item=${node.verify_item} target_count=${node.target_count} pure_command=${node.pure_command} success_condition=${node.success_condition}`
                : '',
            node.output_item || node.target_item || node.max_attempts
                ? `[CHAIN]   output_item=${node.output_item || 'none'} target_item=${node.target_item || 'none'} required_quantity=${node.required_quantity || 'none'} max_attempts=${node.max_attempts || 'none'} signal_mode_supported=${(node.signal_mode_supported || []).join(',') || 'none'}`
                : '',
        ].filter(Boolean).join('\n');
    }

    normalizeSleepMemoryOptions(options = '') {
        if (typeof options === 'object' && options !== null) {
            return {
                apply: Boolean(options.apply),
            };
        }
        const normalized = String(options || '').toLowerCase();
        return {
            apply: /\bapply\s*=\s*true\b|\bapply\b/.test(normalized),
        };
    }

    cloneChainSpec(spec) {
        return JSON.parse(JSON.stringify(spec || {}));
    }

    canonicalSleepCommand(command = '') {
        const parsed = parseChainCommand(command);
        if (!parsed) {
            return null;
        }
        return {
            key: JSON.stringify({ command: parsed.commandName, args: parsed.args }),
            commandName: parsed.commandName,
            args: parsed.args,
        };
    }

    sleepSpecKey(spec, index) {
        return safeChainNodeKey(spec?.key || spec?.id || spec?.label || `step_${index + 1}`);
    }

    sleepSpecCommand(spec) {
        return String(spec?.command || spec?.raw_command || spec?.rawCommand || '').trim();
    }

    sleepSpecIdentity(spec, index) {
        const command = this.sleepSpecCommand(spec);
        const canonical = this.canonicalSleepCommand(command);
        if (canonical) {
            return canonical.key;
        }
        return JSON.stringify({
            type: spec?.type || spec?.category || 'skill',
            label: spec?.label || spec?.key || `step_${index + 1}`,
            internal_skill: spec?.internal_skill || spec?.internalSkill || null,
        });
    }

    replayStepToStructuredSpec(command, index, replaySteps) {
        const unit = commandToMemoryUnit(command);
        const key = `step_${String(index + 1).padStart(3, '0')}_${commandHash(command).slice(0, 8)}`;
        const nextCommand = replaySteps[index + 1] || null;
        const nextKey = nextCommand
            ? `step_${String(index + 2).padStart(3, '0')}_${commandHash(nextCommand).slice(0, 8)}`
            : null;
        const collect = parseCollectMacroNode({ raw_command: command, label: unit.label });
        const craft = parseCraftMacroNode({ raw_command: command, label: unit.label });
        const smelt = parseSmeltMacroNode(command);
        return {
            key,
            label: unit.label,
            type: unit.category || 'skill',
            category: unit.category || 'skill',
            command,
            block_to_break: collect?.blockToBreak || null,
            verify_item: collect?.verifyItem || null,
            target_count: collect?.targetCount || null,
            pure_command: collect?.pureActionCommand || null,
            output_item: craft?.item || smelt?.outputItem || null,
            target_item: craft?.item || smelt?.outputItem || collect?.verifyItem || null,
            required_quantity: craft?.targetCount || smelt?.targetCount || collect?.targetCount || null,
            success_condition: collect?.successCondition || null,
            failure_condition: collect?.failCondition || 'Node fails if its explicit success condition cannot be satisfied.',
            signal_mode_supported: (collect || craft || smelt) ? ['P', 'S'] : [],
            blue_edge_target: nextKey,
            red_edge_target: 'failure',
        };
    }

    ensureEntryStructuredForSleep(entry, mutate = false) {
        if (Array.isArray(entry?.instruction_chain_nodes) && entry.instruction_chain_nodes.length > 0) {
            return entry.instruction_chain_nodes;
        }
        const replaySteps = this.getReplaySteps(entry);
        const specs = replaySteps.map((command, index) => this.replayStepToStructuredSpec(command, index, replaySteps));
        if (mutate) {
            entry.instruction_chain_nodes = specs;
            entry.replay_steps = specs.filter(spec => spec.command).map(spec => spec.command);
            entry.sleep_structured = true;
        }
        return specs;
    }

    buildSleepModel({ apply = false } = {}) {
        const entries = this.entries.filter(entry => entry?.instruction);
        const chains = [];
        const storageCells = [];
        const duplicateGroups = new Map();
        const edgeChainIds = new Map();
        const now = nowIso();
        this.memory_chunk_state ||= {};
        this.memory_chunk_state.command_counters ||= {};

        for (const entry of entries) {
            const specs = this.ensureEntryStructuredForSleep(entry, apply);
            if (apply) {
                entry.sleep_structured = true;
            }
            const nodeRecords = specs.map((spec, index) => {
                const key = this.sleepSpecKey(spec, index);
                spec.key ||= key;
                const command = this.sleepSpecCommand(spec);
                const canonical = this.canonicalSleepCommand(command);
                const identity = this.sleepSpecIdentity(spec, index);
                const type = spec.type || spec.category || 'skill';
                const eligible = type !== 'failure' &&
                    spec.label !== 'failure' &&
                    type !== 'canonical_instruction' &&
                    Boolean(command || spec.internal_skill || spec.internalSkill || spec.label);
                spec.memory_signal ||= {};
                if (canonical) {
                    spec.memory_signal.canonical_command_key = canonical.key;
                }
                if (apply && eligible) {
                    spec.memory_signal.p_signal_counter = (Number.parseInt(spec.memory_signal.p_signal_counter || 0, 10) || 0) + 1;
                    spec.memory_signal.prepare_for_chunkizing = spec.memory_signal.p_signal_counter > 3;
                    if (canonical) {
                        spec.memory_signal.graph_canonicalize = true;
                        const counter = this.memory_chunk_state.command_counters[canonical.key] || {
                            canonical_command_key: canonical.key,
                            command_name: canonical.commandName,
                            args: canonical.args,
                            p_signal_counter: 0,
                            occurrence_count: 0,
                        };
                        counter.p_signal_counter += 1;
                        counter.occurrence_count += 1;
                        counter.last_seen_at = now;
                        this.memory_chunk_state.command_counters[canonical.key] = counter;
                    }
                }
                return {
                    entry,
                    specs,
                    spec,
                    index,
                    key,
                    id: `${entry.id}:${key}`,
                    label: spec.label || key,
                    command,
                    canonical,
                    canonicalKey: canonical?.key || null,
                    identity,
                    eligible,
                    incoming: [],
                    outgoing: [],
                };
            });
            const byKey = new Map(nodeRecords.map(record => [record.key, record]));
            const edgeRecords = [];
            const addEdge = (source, rawTarget, type) => {
                const targetKey = rawTarget ? safeChainNodeKey(rawTarget) : null;
                const target = targetKey ? byKey.get(targetKey) : null;
                if (!source?.eligible || !target?.eligible) {
                    return;
                }
                const edge = {
                    source,
                    target,
                    type,
                    identity: `${source.identity}->${type}->${target.identity}`,
                    chainId: entry.id,
                };
                source.outgoing.push(edge);
                target.incoming.push(edge);
                edgeRecords.push(edge);
                if (!edgeChainIds.has(edge.identity)) {
                    edgeChainIds.set(edge.identity, new Set());
                }
                edgeChainIds.get(edge.identity).add(entry.id);
            };

            nodeRecords.forEach((record, index) => {
                const successTarget = record.spec.blue_edge_target ?? record.spec.success_edge_target ?? record.spec.next ?? null;
                const failureTarget = record.spec.red_edge_target ?? record.spec.failure_edge_target ?? null;
                if (successTarget) {
                    addEdge(record, successTarget, 'success');
                }
                else if (index < nodeRecords.length - 1) {
                    addEdge(record, nodeRecords[index + 1].key, 'success');
                }
                if (failureTarget && failureTarget !== 'failure') {
                    addEdge(record, failureTarget, 'failure');
                }
            });

            for (const record of nodeRecords) {
                if (!record.eligible) {
                    continue;
                }
                const cell = {
                    chain_id: entry.id,
                    instruction: entry.instruction,
                    node_key: record.key,
                    node_label: record.label,
                    node_index: record.index,
                    command: record.command || null,
                    canonical_command_key: record.canonicalKey,
                    location: `${entry.id}:${record.key}`,
                    p_signal_counter: Number.parseInt(record.spec.memory_signal?.p_signal_counter || 0, 10) || 0,
                    g_signal_counter: Number.parseInt(record.spec.memory_signal?.g_signal_counter || 0, 10) || 0,
                    d_signal_counter: Number.parseInt(record.spec.memory_signal?.d_signal_counter || 0, 10) || 0,
                    prepare_for_chunkizing: Boolean(record.spec.memory_signal?.prepare_for_chunkizing),
                };
                storageCells.push(cell);
                if (record.canonicalKey) {
                    if (!duplicateGroups.has(record.canonicalKey)) {
                        duplicateGroups.set(record.canonicalKey, []);
                    }
                    duplicateGroups.get(record.canonicalKey).push(cell);
                }
            }

            chains.push({
                entry,
                specs,
                nodes: nodeRecords,
                edges: edgeRecords,
                byKey,
            });
        }

        return {
            entries,
            chains,
            storageCells,
            duplicateCommandGroups: [...duplicateGroups.entries()]
                .filter(([, cells]) => cells.length > 1)
                .map(([canonical_command_key, cells]) => ({
                    canonical_command_key,
                    occurrences: cells,
                })),
            edgeChainIds,
        };
    }

    runSleepGSignals(model, { apply = false } = {}) {
        const traces = [];
        const touchCounts = new Map();
        const touchNode = (record, traceId) => {
            const count = touchCounts.get(record.id) || 0;
            touchCounts.set(record.id, count + 1);
            if (apply) {
                record.spec.memory_signal ||= {};
                record.spec.memory_signal.g_signal_counter = (Number.parseInt(record.spec.memory_signal.g_signal_counter || 0, 10) || 0) + 1;
                record.spec.memory_signal.last_g_trace_id = traceId;
            }
        };
        const traverse = (sender, direction) => {
            const traceId = `${sender.id}:${direction}:${traces.length + 1}`;
            const touched = [];
            const queue = [sender];
            const visited = new Set();
            while (queue.length) {
                const current = queue.shift();
                if (!current || visited.has(current.id)) {
                    continue;
                }
                visited.add(current.id);
                touched.push(current.id);
                touchNode(current, traceId);
                const reachedPreparedBoundary = current.id !== sender.id &&
                    current.spec.memory_signal?.prepare_for_chunkizing &&
                    (direction === 'forward' ? current.incoming.length > 1 : current.outgoing.length > 1);
                if (reachedPreparedBoundary) {
                    continue;
                }
                const edges = direction === 'forward' ? current.outgoing : current.incoming;
                edges.forEach(edge => queue.push(direction === 'forward' ? edge.target : edge.source));
            }
            traces.push({
                trace_id: traceId,
                from: sender.id,
                direction,
                touched,
            });
        };

        for (const chain of model.chains) {
            for (const record of chain.nodes) {
                if (!record.eligible || !record.spec.memory_signal?.prepare_for_chunkizing) {
                    continue;
                }
                if (record.incoming.length > 1) {
                    traverse(record, 'backward');
                }
                if (record.outgoing.length > 1) {
                    traverse(record, 'forward');
                }
            }
        }
        return {
            traces,
            touchCounts: [...touchCounts.entries()].map(([node_id, count]) => ({ node_id, count })),
        };
    }

    buildSleepDCandidates(model, { apply = false } = {}) {
        const candidates = [];
        const candidateBySignature = new Map();
        const edgeStrength = (edge) => model.edgeChainIds.get(edge.identity)?.size || 1;
        const nodeG = (record) => Number.parseInt(record.spec.memory_signal?.g_signal_counter || 0, 10) || 0;
        for (const chain of model.chains) {
            for (const sender of chain.nodes) {
                if (!sender.eligible ||
                    !sender.spec.memory_signal?.prepare_for_chunkizing ||
                    nodeG(sender) <= 3) {
                    continue;
                }
                const region = new Map();
                const internalEdges = [];
                const stopNodes = new Set();
                const queue = [sender];
                const visited = new Set();
                while (queue.length) {
                    const current = queue.shift();
                    if (!current || visited.has(current.id) || nodeG(current) <= 0) {
                        continue;
                    }
                    visited.add(current.id);
                    region.set(current.key, current);
                    const reachedPreparedBoundary = current.id !== sender.id &&
                        current.spec.memory_signal?.prepare_for_chunkizing &&
                        current.incoming.length > 1;
                    if (reachedPreparedBoundary) {
                        stopNodes.add(current.key);
                        continue;
                    }
                    for (const edge of current.outgoing) {
                        if (nodeG(edge.target) <= 0) {
                            continue;
                        }
                        internalEdges.push(edge);
                        queue.push(edge.target);
                    }
                }
                if (region.size < 2 || stopNodes.size === 0) {
                    continue;
                }
                const ordered = [...region.values()].sort((left, right) => left.index - right.index);
                const firstIndex = ordered[0].index;
                const lastIndex = ordered.at(-1).index;
                const contiguous = ordered.every((record, offset) => record.index === firstIndex + offset);
                if (!contiguous) {
                    candidates.push({
                        id: `${sender.id}:noncontiguous`,
                        skipped: true,
                        reason: 'candidate region is not contiguous in instruction_chain_nodes',
                        chain_id: chain.entry.id,
                        node_ids: ordered.map(record => record.id),
                    });
                    continue;
                }
                const orderedIdentity = ordered.map(record => record.identity);
                const offsetByKey = new Map(ordered.map((record, offset) => [record.key, offset]));
                const edgePattern = internalEdges
                    .filter(edge => offsetByKey.has(edge.source.key) && offsetByKey.has(edge.target.key))
                    .map(edge => ({
                        source: offsetByKey.get(edge.source.key),
                        target: offsetByKey.get(edge.target.key),
                        type: edge.type,
                        strength: edgeStrength(edge),
                    }))
                    .sort((left, right) =>
                        left.source - right.source ||
                        left.target - right.target ||
                        left.type.localeCompare(right.type)
                    );
                if (!edgePattern.length) {
                    continue;
                }
                const signature = JSON.stringify({
                    nodes: orderedIdentity,
                    edges: edgePattern.map(edge => ({ source: edge.source, target: edge.target, type: edge.type })),
                });
                const strength = Math.min(...edgePattern.map(edge => edge.strength));
                const hash = createHash('sha1').update(signature).digest('hex').slice(0, 12);
                const candidate = {
                    id: `d-candidate-${hash}`,
                    auto_chunk_id: `auto-chunk-${hash}`,
                    instruction: `chunk ${ordered[0].label} to ${ordered.at(-1).label}`,
                    signature,
                    chain_id: chain.entry.id,
                    start_key: ordered[0].key,
                    end_key: ordered.at(-1).key,
                    start_index: firstIndex,
                    end_index: lastIndex,
                    node_identities: orderedIdentity,
                    edge_pattern: edgePattern,
                    circuit_strength: strength,
                    node_count: ordered.length,
                    node_ids: ordered.map(record => record.id),
                    source_node_keys: ordered.map(record => record.key),
                    source_specs: ordered.map(record => this.cloneChainSpec(record.spec)),
                };
                if (!candidateBySignature.has(signature)) {
                    candidateBySignature.set(signature, candidate);
                }
                else {
                    const existing = candidateBySignature.get(signature);
                    existing.source_node_keys = uniq([...existing.source_node_keys, ...candidate.source_node_keys]);
                    existing.node_ids = uniq([...existing.node_ids, ...candidate.node_ids]);
                }
                if (apply) {
                    ordered.forEach(record => {
                        record.spec.memory_signal ||= {};
                        record.spec.memory_signal.d_signal_counter = (Number.parseInt(record.spec.memory_signal.d_signal_counter || 0, 10) || 0) + 1;
                    });
                }
            }
        }
        return [
            ...candidates.filter(candidate => candidate.skipped),
            ...candidateBySignature.values(),
        ];
    }

    selectSleepChunkCandidates(candidates) {
        const selected = [];
        const skipped = candidates.filter(candidate => candidate.skipped).map(candidate => ({
            ...candidate,
            selected: false,
        }));
        const occupied = new Set();
        const eligible = candidates
            .filter(candidate => !candidate.skipped)
            .sort((left, right) =>
                right.circuit_strength - left.circuit_strength ||
                right.node_count - left.node_count ||
                left.id.localeCompare(right.id)
            );
        for (const candidate of eligible) {
            const overlap = candidate.node_ids.some(nodeId => occupied.has(nodeId));
            if (overlap) {
                skipped.push({
                    ...candidate,
                    selected: false,
                    reason: 'overlaps an already selected candidate',
                });
                continue;
            }
            candidate.node_ids.forEach(nodeId => occupied.add(nodeId));
            selected.push({
                ...candidate,
                selected: true,
            });
        }
        return { selected, skipped };
    }

    sleepWindowEdgePattern(specs, start, length) {
        const windowKeys = specs.slice(start, start + length).map((spec, offset) => [this.sleepSpecKey(spec, start + offset), offset]);
        const offsetByKey = new Map(windowKeys);
        const edges = [];
        for (let offset = 0; offset < length; offset += 1) {
            const spec = specs[start + offset];
            const targets = [
                ['success', spec.blue_edge_target ?? spec.success_edge_target ?? spec.next ?? null],
                ['failure', spec.red_edge_target ?? spec.failure_edge_target ?? null],
            ];
            for (const [type, rawTarget] of targets) {
                if (!rawTarget || rawTarget === 'failure') {
                    continue;
                }
                const targetOffset = offsetByKey.get(safeChainNodeKey(rawTarget));
                if (targetOffset != null) {
                    edges.push({ source: offset, target: targetOffset, type });
                }
            }
        }
        return edges.sort((left, right) =>
            left.source - right.source ||
            left.target - right.target ||
            left.type.localeCompare(right.type)
        );
    }

    sleepWindowMatches(specs, start, candidate) {
        const length = candidate.node_identities.length;
        if (start + length > specs.length) {
            return false;
        }
        const window = specs.slice(start, start + length);
        const identities = window.map((spec, offset) => this.sleepSpecIdentity(spec, start + offset));
        if (JSON.stringify(identities) !== JSON.stringify(candidate.node_identities)) {
            return false;
        }
        const pattern = this.sleepWindowEdgePattern(specs, start, length);
        const expected = candidate.edge_pattern.map(edge => ({ source: edge.source, target: edge.target, type: edge.type }));
        if (JSON.stringify(pattern) !== JSON.stringify(expected)) {
            return false;
        }
        const windowKeys = new Set(window.map((spec, offset) => this.sleepSpecKey(spec, start + offset)));
        const firstKey = this.sleepSpecKey(window[0], start);
        for (let index = 0; index < specs.length; index += 1) {
            if (index >= start && index < start + length) {
                continue;
            }
            const spec = specs[index];
            for (const rawTarget of [
                spec.blue_edge_target ?? spec.success_edge_target ?? spec.next ?? null,
                spec.red_edge_target ?? spec.failure_edge_target ?? null,
            ]) {
                const targetKey = rawTarget ? safeChainNodeKey(rawTarget) : null;
                if (targetKey && windowKeys.has(targetKey) && targetKey !== firstKey) {
                    return false;
                }
            }
        }
        for (let offset = 0; offset < length; offset += 1) {
            const spec = window[offset];
            const key = this.sleepSpecKey(spec, start + offset);
            for (const [type, rawTarget] of [
                ['success', spec.blue_edge_target ?? spec.success_edge_target ?? spec.next ?? null],
                ['failure', spec.red_edge_target ?? spec.failure_edge_target ?? null],
            ]) {
                if (!rawTarget || rawTarget === 'failure') {
                    continue;
                }
                const targetKey = safeChainNodeKey(rawTarget);
                if (!windowKeys.has(targetKey) && offset !== length - 1) {
                    return false;
                }
                if (type === 'failure' && !windowKeys.has(targetKey)) {
                    return false;
                }
                if (key === targetKey) {
                    return false;
                }
            }
        }
        return true;
    }

    rewriteParentChainForCandidate(entry, candidate) {
        const specs = this.ensureEntryStructuredForSleep(entry, true);
        const length = candidate.node_identities.length;
        const replacements = [];
        let index = 0;
        while (index <= specs.length - length) {
            if (!this.sleepWindowMatches(specs, index, candidate)) {
                index += 1;
                continue;
            }
            const window = specs.slice(index, index + length);
            const firstKey = this.sleepSpecKey(window[0], index);
            const last = window.at(-1);
            const lastSuccess = last.blue_edge_target ?? last.success_edge_target ?? last.next ?? null;
            const replacementKey = safeChainNodeKey(`${candidate.auto_chunk_id}_ref_${index + 1}`);
            const replacement = {
                key: replacementKey,
                label: candidate.instruction,
                type: 'instruction',
                category: 'instruction',
                command: `!runChain("${candidate.instruction}")`,
                output_item: null,
                target_item: null,
                required_quantity: null,
                success_condition: `Instruction chain ${candidate.instruction} completes successfully.`,
                failure_condition: `Instruction chain ${candidate.instruction} fails.`,
                blue_edge_target: lastSuccess && lastSuccess !== 'failure' ? safeChainNodeKey(lastSuccess) : null,
                red_edge_target: 'failure',
                memory_signal: {
                    auto_chunk_reference: candidate.auto_chunk_id,
                    source_signature: candidate.signature,
                },
            };
            for (const spec of specs) {
                for (const field of ['blue_edge_target', 'success_edge_target', 'next', 'red_edge_target', 'failure_edge_target']) {
                    if (spec[field] && safeChainNodeKey(spec[field]) === firstKey) {
                        spec[field] = replacementKey;
                    }
                }
            }
            specs.splice(index, length, replacement);
            replacements.push({
                entry_id: entry.id,
                instruction: entry.instruction,
                start_index: index,
                replaced_node_count: length,
                replacement_key: replacementKey,
            });
            index += 1;
        }
        if (replacements.length) {
            entry.sleep_chunkized = true;
            entry.updated_at = nowIso();
            entry.replay_steps = specs.filter(spec => spec.command).map(spec => spec.command);
        }
        return replacements;
    }

    buildAutoChunkEntry(candidate) {
        const existing = this.entries.find(entry => entry.id === candidate.auto_chunk_id);
        if (existing) {
            return existing;
        }
        const regionKeys = new Set(candidate.source_specs.map((spec, index) => this.sleepSpecKey(spec, index)));
        const chainNodes = candidate.source_specs.map((sourceSpec, index) => {
            const spec = this.cloneChainSpec(sourceSpec);
            const key = this.sleepSpecKey(spec, index);
            spec.key = key;
            for (const field of ['blue_edge_target', 'success_edge_target', 'next']) {
                if (spec[field] && !regionKeys.has(safeChainNodeKey(spec[field]))) {
                    spec[field] = null;
                }
            }
            for (const field of ['red_edge_target', 'failure_edge_target']) {
                if (spec[field] && spec[field] !== 'failure' && !regionKeys.has(safeChainNodeKey(spec[field]))) {
                    spec[field] = 'failure';
                }
            }
            spec.red_edge_target ||= 'failure';
            spec.memory_signal ||= {};
            spec.memory_signal.auto_chunk_member = candidate.auto_chunk_id;
            return spec;
        });
        const timestamp = nowIso();
        return {
            id: candidate.auto_chunk_id,
            instruction: candidate.instruction,
            chain_type: 'auto_chunk',
            aliases: [],
            instruction_embedding: null,
            source_player: CURRENT_SENDER_PLACEHOLDER,
            observed_steps: chainNodes
                .filter(node => node.command)
                .map(node => ({
                    command: node.command,
                    feedback: `Auto chunk member from ${candidate.id}.`,
                    ok: true,
                })),
            replay_steps: chainNodes.filter(node => node.command).map(node => node.command),
            instruction_chain_nodes: chainNodes,
            auto_chunk: {
                source_signature: candidate.signature,
                source_candidate_id: candidate.id,
                circuit_strength: candidate.circuit_strength,
                node_count: candidate.node_count,
                created_by: 'sleepMemory',
            },
            created_at: timestamp,
            updated_at: timestamp,
            replay_count: 0,
            last_score: null,
        };
    }

    applySleepChunkCandidates(selectedCandidates) {
        const applied = [];
        for (const candidate of selectedCandidates) {
            const chunkEntry = this.buildAutoChunkEntry(candidate);
            const parentRewrites = [];
            for (const entry of this.entries) {
                if (!entry?.instruction || entry.id === chunkEntry.id || entry.chain_type === 'auto_chunk') {
                    continue;
                }
                parentRewrites.push(...this.rewriteParentChainForCandidate(entry, candidate));
            }
            if (parentRewrites.length) {
                if (!this.entries.some(entry => entry.id === chunkEntry.id)) {
                    this.entries.push(chunkEntry);
                }
                applied.push({
                    auto_chunk_id: chunkEntry.id,
                    instruction: chunkEntry.instruction,
                    circuit_strength: candidate.circuit_strength,
                    parent_rewrites: parentRewrites,
                });
            }
            else if (this.entries.some(entry => entry.id === chunkEntry.id)) {
                applied.push({
                    auto_chunk_id: chunkEntry.id,
                    instruction: chunkEntry.instruction,
                    circuit_strength: candidate.circuit_strength,
                    parent_rewrites: [],
                    reason: 'chunk entry exists but no parent occurrence was rewritten',
                });
            }
        }
        return applied;
    }

    writeSleepMemoryLog(payload) {
        const logDir = path.join(this.agentDir, 'logs');
        mkdirSync(logDir, { recursive: true });
        const logPath = path.join(logDir, `memory_sleep_${fileTimestamp(payload.started_at)}.json`);
        writeFileSync(logPath, JSON.stringify(payload, null, 2), 'utf8');
        return logPath;
    }

    backupTaskMemoryFile(timestamp) {
        if (!existsSync(this.memory_fp)) {
            return null;
        }
        const backupPath = path.join(this.agentDir, `task_memories.backup.${fileTimestamp(timestamp)}.json`);
        writeFileSync(backupPath, readFileSync(this.memory_fp, 'utf8'), 'utf8');
        return backupPath;
    }

    sleepMemory(options = '') {
        const startedAt = nowIso();
        const sleepOptions = this.normalizeSleepMemoryOptions(options);
        const model = this.buildSleepModel({ apply: sleepOptions.apply });
        const g = this.runSleepGSignals(model, { apply: sleepOptions.apply });
        const candidates = this.buildSleepDCandidates(model, { apply: sleepOptions.apply });
        const selection = this.selectSleepChunkCandidates(candidates);
        let backupPath = null;
        let applied = [];

        if (sleepOptions.apply) {
            backupPath = this.backupTaskMemoryFile(startedAt);
            applied = this.applySleepChunkCandidates(selection.selected);
            this.memory_chunk_state ||= {};
            this.memory_chunk_state.last_sleep_at = startedAt;
            this.memory_chunk_state.last_sleep_apply = true;
            this.memory_chunk_state.last_applied_chunks = applied.map(item => item.auto_chunk_id);
            this.save();
        }

        const logPayload = {
            started_at: startedAt,
            mode: sleepOptions.apply ? 'apply' : 'dry-run',
            apply: sleepOptions.apply,
            backup_path: backupPath,
            p_storage_cells: model.storageCells,
            duplicate_command_groups: model.duplicateCommandGroups,
            g_traversal_traces: g.traces,
            g_touch_counts: g.touchCounts,
            d_candidates: candidates,
            selected_candidates: selection.selected,
            skipped_candidates: selection.skipped,
            applied_chunks: applied,
            command_counters: this.memory_chunk_state?.command_counters || {},
        };
        const logPath = this.writeSleepMemoryLog(logPayload);
        return [
            `[SLEEP_MEMORY] mode=${logPayload.mode}`,
            `[SLEEP_MEMORY] log=${logPath}`,
            `[SLEEP_MEMORY] p_storage_cells=${model.storageCells.length}`,
            `[SLEEP_MEMORY] duplicate_command_groups=${model.duplicateCommandGroups.length}`,
            `[SLEEP_MEMORY] candidates=${candidates.filter(candidate => !candidate.skipped).length}`,
            `[SLEEP_MEMORY] selected=${selection.selected.length}`,
            `[SLEEP_MEMORY] applied_chunks=${applied.length}`,
        ].join('\n');
    }

    inspectChain(instruction_name) {
        const resolved = this.resolveChainEntry(instruction_name);
        if (!resolved.entry) {
            return `[CHAIN] ${resolved.message}`;
        }

        const entry = resolved.entry;
        const nodes = this.buildEntryChainNodes(entry);
        const ambiguous_note = resolved.matches.length > 1
            ? `\n[CHAIN] matched ${resolved.matches.length} chains; using ${entry.id}.`
            : '';
        const lines = [
            `[CHAIN] instruction: ${entry.instruction}`,
            `[CHAIN] id=${entry.id} target=${entry.target_item || 'unknown'} nodes=${nodes.length} traversal=replay_steps_order`,
            ambiguous_note.trim(),
            ...nodes.map((node, index) => this.formatNodeSummary(node, index)),
        ].filter(Boolean);
        return lines.join('\n');
    }

    getRemainingNodeLabels(nodes, start_index) {
        return nodes
            .slice(start_index)
            .map(node => node.label)
            .join(' -> ') || 'none';
    }

    mirrorChainLogToChat(line, maxLength = 240) {
        const chat_line = truncateChainChatLine(line, maxLength);
        try {
            if (typeof this.agent.bot?.chat === 'function') {
                this.agent.bot.chat(chat_line);
                return;
            }
            if (typeof this.agent.openChat === 'function') {
                Promise.resolve(this.agent.openChat(chat_line)).catch(error => {
                    console.warn('Failed to mirror chain log to chat:', error.message);
                });
            }
        } catch (error) {
            console.warn('Failed to mirror chain log to chat:', error.message);
        }
    }

    createChainRunLogger(entry, nodes, requester, options = {}) {
        const log_dir = path.join(this.agentDir, 'logs');
        mkdirSync(log_dir, { recursive: true });

        const started_at = nowIso();
        const safe_instruction = safeLogFileName(entry.instruction || entry.id || 'chain');
        const log_path = path.join(log_dir, `chain_${safe_instruction}_${fileTimestamp(started_at)}.txt`);
        writeFileSync(log_path, '', 'utf8');

        const seen_feedback = new Set();
        const verbose = Boolean(options.verbose ?? settings.verbose_chain_logs);
        const mirror_to_chat = options.mirrorToChat ?? settings.mirror_chain_logs_to_chat !== false;
        const chat_max_length = Number.parseInt(settings.chain_log_chat_max_length || 240, 10);
        const append = (line = '', append_options = {}) => {
            if (append_options.verbose && !verbose) {
                return;
            }
            appendFileSync(log_path, `${line}\n`, 'utf8');
            if (mirror_to_chat && append_options.mirror !== false && !append_options.verbose) {
                this.mirrorChainLogToChat(line, Number.isFinite(chat_max_length) ? chat_max_length : 240);
            }
        };
        const appendVerbose = (line = '') => {
            append(line, { verbose: true, mirror: false });
        };
        const logger = {
            logPath: log_path,
            startedAt: started_at,
            verbose,
            append,
            appendVerbose,
            appendCommandFeedback(command, feedback, success = null) {
                const cleaned_feedback = cleanLogText(feedback);
                const dedupe_key = `${this.currentCommandKey || command}\n${cleaned_feedback}`;
                if (seen_feedback.has(dedupe_key)) {
                    return;
                }
                seen_feedback.add(dedupe_key);
                append(`[CHAIN_OUTPUT] ${quoteLogValue(cleaned_feedback || 'no output')}`);
                appendVerbose(`[CHAIN_OUTPUT_DEBUG] command=${quoteLogValue(command)} success=${success == null ? 'unknown' : success} feedback=${quoteLogValue(cleaned_feedback || 'no output')}`);
            },
        };

        appendVerbose(`[CHAIN_RUN_START] chain=${entry.instruction} agent=${this.agent.name} requester=${requester || 'unknown'} timestamp=${started_at}`);
        appendVerbose(`[CHAIN_INSTRUCTION] id=${entry.id} node_id=chain:${entry.id}:instruction target=${entry.target_item || 'unknown'} source_player=${entry.source_player || 'unknown'}`);
        appendVerbose(`[CHAIN_ORDERED_LIST] count=${nodes.length} traversal=replay_steps_order`);
        nodes.forEach((node, index) => {
            const commands = node.executable_commands?.length
                ? node.executable_commands.join(' ; ')
                : 'none';
            appendVerbose([
                `[CHAIN_ORDERED_NODE] index=${index}`,
                `id=${node.id}`,
                `label=${quoteLogValue(node.label)}`,
                `type=${node.type}`,
                `executable=${Boolean(node.executable)}`,
                `commands=${quoteLogValue(commands)}`,
                `incoming=${quoteLogValue((node.incoming_edges || []).join(','))}`,
                `outgoing=${quoteLogValue((node.outgoing_edges || []).join(','))}`,
                `expands_to=${quoteLogValue((node.expands_to || []).join(','))}`,
                `shared=${Boolean(node.shared)}`,
                `shared_with=${quoteLogValue((node.shared_with || []).join(','))}`,
            ].join(' '));
        });

        return logger;
    }

    finishChainRunLog(logger, result, started_at_ms, details = {}) {
        if (!logger || logger.finished) {
            return;
        }
        logger.finished = true;
        const duration_ms = Date.now() - started_at_ms;
        const success = result === 'success';
        const detail_parts = [
            `[CHAIN_RUN_END] result=${result}`,
            `success=${success}`,
            `duration_ms=${duration_ms}`,
        ];
        if (details.failed_node) {
            detail_parts.push(`failed_node=${quoteLogValue(details.failed_node)}`);
        }
        if (details.failed_command) {
            detail_parts.push(`failed_command=${quoteLogValue(details.failed_command)}`);
        }
        if (details.reason) {
            detail_parts.push(`reason=${quoteLogValue(details.reason)}`);
        }
        if (details.remaining) {
            detail_parts.push(`remaining=${quoteLogValue(details.remaining)}`);
        }
        logger.appendVerbose(detail_parts.join(' '));
    }

    getInventoryCount(item_name) {
        return this.getInventoryVerification(item_name).count;
    }

    getInventorySnapshotCount(item_name, snapshot = this.getInventorySnapshot()) {
        const target = normalizeLabelTarget(item_name);
        if (!target) {
            return 0;
        }
        return Object.entries(snapshot || {})
            .filter(([name]) => normalizeLabelTarget(name) === target)
            .reduce((sum, [, count]) => sum + Number(count || 0), 0);
    }

    getInventoryItemName(item) {
        return normalizeLabelTarget(item?.name || item?.displayName || item?.type || '');
    }

    getInventoryItemCount(item) {
        const count = Number.parseInt(item?.count ?? item?.stackSize ?? 1, 10);
        return Number.isFinite(count) && count > 0 ? count : 1;
    }

    sumMatchingInventoryItems(items, item_name) {
        const target = normalizeLabelTarget(item_name);
        if (!target || !Array.isArray(items)) {
            return 0;
        }
        return items
            .filter(item => this.getInventoryItemName(item) === target)
            .reduce((sum, item) => sum + this.getInventoryItemCount(item), 0);
    }

    getLiveInventoryItems() {
        try {
            return this.agent.bot?.inventory?.items?.() || [];
        } catch {
            return [];
        }
    }

    getLiveInventorySlots() {
        try {
            return (this.agent.bot?.inventory?.slots || []).filter(Boolean);
        } catch {
            return [];
        }
    }

    getHeldInventoryItem() {
        return this.agent.bot?.heldItem || this.agent.bot?.entity?.heldItem || null;
    }

    getInventoryVerification(item_name) {
        const snapshot = this.getInventorySnapshot();
        const snapshot_count = this.getInventorySnapshotCount(item_name, snapshot);
        const items_count = this.sumMatchingInventoryItems(this.getLiveInventoryItems(), item_name);
        const slots_count = this.sumMatchingInventoryItems(this.getLiveInventorySlots(), item_name);
        const held_item = this.getHeldInventoryItem();
        const held_name = this.getInventoryItemName(held_item);
        const held_count = held_name && held_name === normalizeLabelTarget(item_name)
            ? this.getInventoryItemCount(held_item)
            : 0;
        return {
            count: Math.max(snapshot_count, items_count, slots_count, held_count),
            held: held_name || 'none',
            snapshot_count,
            items_count,
            slots_count,
            held_count,
        };
    }

    getObservedInventoryItemNames() {
        const names = new Set();
        for (const name of Object.keys(this.getInventorySnapshot())) {
            const normalized = normalizeLabelTarget(name);
            if (normalized) {
                names.add(normalized);
            }
        }
        for (const item of this.getLiveInventoryItems()) {
            const normalized = this.getInventoryItemName(item);
            if (normalized) {
                names.add(normalized);
            }
        }
        for (const item of this.getLiveInventorySlots()) {
            const normalized = this.getInventoryItemName(item);
            if (normalized) {
                names.add(normalized);
            }
        }
        const held_name = this.getInventoryItemName(this.getHeldInventoryItem());
        if (held_name) {
            names.add(held_name);
        }
        return Array.from(names);
    }

    async verifyCraftInventoryAfterCommand(item_name, before_count, initial_count, target_count, logger, feedback_success) {
        const max_reads = feedback_success ? 3 : 1;
        let latest = null;
        for (let read = 0; read < max_reads; read++) {
            if (feedback_success) {
                await delay(read === 0 ? 25 : 75);
            }
            latest = this.getInventoryVerification(item_name);
            logger.append(`[CRAFT_VERIFY] target=${normalizeLabelTarget(item_name)} before=${before_count} after=${latest.count} held=${latest.held}`);
            const gained = Math.max(0, latest.count - initial_count);
            if (gained >= target_count || latest.count >= target_count || !feedback_success) {
                break;
            }
        }
        return latest || this.getInventoryVerification(item_name);
    }

    getEquivalentInventoryCount(item_name) {
        const normalized = normalizeLabelTarget(item_name);
        if (!normalized) {
            return 0;
        }
        if (normalized === 'log' || normalized.endsWith('_log')) {
            return this.getObservedInventoryItemNames()
                .filter(item => item.endsWith('_log'))
                .reduce((sum, item) => sum + this.getInventoryCount(item), 0);
        }
        if (normalized === 'planks' || normalized.endsWith('_planks')) {
            return this.getObservedInventoryItemNames()
                .filter(item => item.endsWith('_planks'))
                .reduce((sum, item) => sum + this.getInventoryCount(item), 0);
        }
        if (normalized === 'stone') {
            return this.getInventoryCount('stone') + this.getInventoryCount('cobblestone');
        }
        return this.getInventoryCount(normalized);
    }

    hasEquivalentInventory(item_name, count = 1) {
        return this.getEquivalentInventoryCount(item_name) >= Math.max(1, Number.parseInt(count || 1, 10));
    }

    appendNodeState(logger, state, reason, extra = {}) {
        const parts = [state];
        for (const [key, value] of Object.entries(extra)) {
            if (value == null) {
                continue;
            }
            parts.push(`${key}=${cleanLogText(value)}`);
        }
        if (reason) {
            parts.push(cleanLogText(reason));
        }
        logger.append(`[CHAIN_NODE_STATE] ${quoteLogValue(parts.join(' '))}`);
    }

    appendChainSignal(logger, node, next_node) {
        if (!next_node) {
            return;
        }
        logger.append(`[CHAIN_SIGNAL] fired_blue_dotted_edge from=${quoteLogValue(node.label)} to=${quoteLogValue(next_node.label)}`);
    }

    appendFailureSignal(logger, node, failure_node) {
        if (!failure_node) {
            return;
        }
        logger.append(`[CHAIN_SIGNAL] fired_red_dotted_edge from=${quoteLogValue(node.label)} to=${quoteLogValue(failure_node.label)}`);
    }

    appendSignalIn(logger, node, signal) {
        logger.append(`[CHAIN_SIGNAL_IN] node=${quoteLogValue(node.label)} signal=${signal}`);
    }

    nodeSignalModes(node) {
        const explicit = normalizeSignalModes(node?.signal_mode_supported || node?.signalModeSupported);
        if (explicit.length) {
            return explicit;
        }
        if (!node?.executable) {
            return [];
        }
        if (node.internal_skill === 'flint_loop.verify_flint') {
            return ['P'];
        }
        if (node.internal_skill === 'flint_loop.collect_gravel_once') {
            return ['S'];
        }
        if (node.output_item || node.target_item) {
            return ['P', 'S'];
        }
        if (parseCraftMacroNode(node) || parseSmeltMacroNode(node) || parseCollectMacroNode(node)) {
            return ['P', 'S'];
        }
        return [];
    }

    getNodeRequiredQuantity(node, fallback = 1) {
        const value = node?.required_quantity ?? node?.requiredQuantity ?? node?.target_count ?? node?.targetCount ?? fallback;
        const parsed = Number.parseInt(value, 10);
        return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
    }

    getNodeMaxAttempts(node, fallback = 40) {
        const value = node?.max_attempts ?? node?.maxAttempts ?? fallback;
        const parsed = Number.parseInt(value, 10);
        return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
    }

    parseRunChainTarget(command = '') {
        const parsed = parseChainCommand(command);
        if (parsed?.commandName !== '!runChain') {
            return null;
        }
        return typeof parsed.args?.[0] === 'string' && parsed.args[0].trim()
            ? parsed.args[0].trim()
            : null;
    }

    inventoryPrecheckTarget(node) {
        if (!node) {
            return null;
        }
        if (node.internal_skill === 'flint_loop.verify_flint') {
            return {
                item: 'flint',
                count: this.getNodeRequiredQuantity(node, 1),
                mode: 'total',
            };
        }
        if (node.internal_skill === 'construct_portal.collect_dirt_scaffold') {
            return {
                item: 'dirt',
                count: this.getNodeRequiredQuantity(node, 20),
                mode: 'total',
            };
        }
        const craftMacro = parseCraftMacroNode(node);
        if (craftMacro) {
            return {
                item: craftMacro.item,
                count: craftMacro.targetCount,
                mode: 'total',
            };
        }
        const smeltMacro = parseSmeltMacroNode(node);
        if (smeltMacro) {
            return {
                item: smeltMacro.outputItem,
                count: smeltMacro.targetCount,
                mode: 'total',
            };
        }
        const collectMacro = parseCollectMacroNode(node);
        if (collectMacro?.successMode === 'total') {
            return {
                item: collectMacro.verifyItem,
                count: collectMacro.targetCount,
                mode: 'total',
            };
        }
        if (collectMacro) {
            return null;
        }
        const item = node.output_item || node.outputItem || node.target_item || node.targetItem;
        if (item) {
            return {
                item,
                count: this.getNodeRequiredQuantity(node, 1),
                mode: 'total',
            };
        }
        return null;
    }

    evaluateFlintVerifierPSignal(node, logger) {
        const context = this.getChainContext();
        const maxAttempts = this.getNodeMaxAttempts(node, context.maxFlintAttempts || 40);
        const attempts = Number.parseInt(context.flintAttempts || 0, 10) || 0;
        const flintCount = this.getInventoryCount('flint');
        if (flintCount >= this.getNodeRequiredQuantity(node, 1)) {
            this.appendNodeState(logger, CHAIN_NODE_STATES.SUCCESS, 'p_signal inventory contains flint');
            return {
                state: CHAIN_NODE_STATES.SUCCESS,
                reason: 'p_signal inventory contains flint',
            };
        }
        if (attempts >= maxAttempts) {
            const reason = `flint did not appear after ${maxAttempts} gravel attempts`;
            this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, reason);
            return {
                state: CHAIN_NODE_STATES.FAIL,
                reason,
                failureTarget: this.chainNodeId({ id: node.chain_id }, 'failure'),
            };
        }
        const reason = `flint not in inventory attempt=${attempts}/${maxAttempts}`;
        this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, reason);
        return {
            state: CHAIN_NODE_STATES.FAIL,
            reason,
            failureTarget: node.red_edge_target || node.failure_edge_target,
        };
    }

    evaluateNodePSignal(node, logger) {
        const modes = this.nodeSignalModes(node);
        if (!modes.includes('P')) {
            return {
                state: 'UNSUPPORTED',
                modes,
            };
        }

        this.appendSignalIn(logger, node, 'P');
        if (node.internal_skill === 'flint_loop.verify_flint') {
            return this.evaluateFlintVerifierPSignal(node, logger);
        }

        const calledChain = this.parseRunChainTarget(node.raw_command || node.executable_commands?.[0] || '');
        if (calledChain) {
            const verification = this.verifyChainSatisfiedByPSignal(calledChain, logger);
            if (verification.satisfied) {
                this.appendNodeState(logger, CHAIN_NODE_STATES.SUCCESS, `p_signal verifier says ${calledChain} satisfied`);
                return {
                    state: CHAIN_NODE_STATES.SUCCESS,
                    reason: `p_signal verifier says ${calledChain} satisfied`,
                    chain: calledChain,
                };
            }
            this.appendNodeState(logger, CHAIN_NODE_STATES.REQUIRES_ACTION, 'p_signal verifier still requires action');
            return {
                state: CHAIN_NODE_STATES.REQUIRES_ACTION,
                reason: 'p_signal verifier still requires action',
                chain: calledChain,
                modes,
            };
        }

        const target = this.inventoryPrecheckTarget(node);
        if (!target) {
            this.appendNodeState(logger, CHAIN_NODE_STATES.REQUIRES_ACTION, 'p_signal condition not satisfied');
            return {
                state: CHAIN_NODE_STATES.REQUIRES_ACTION,
                reason: 'p_signal condition not satisfied',
                modes,
            };
        }

        const count = this.getEquivalentInventoryCount(target.item);
        if (count >= target.count) {
            this.appendNodeState(logger, CHAIN_NODE_STATES.SUCCESS, `p_signal inventory already contains ${target.item}`);
            return {
                state: CHAIN_NODE_STATES.SUCCESS,
                reason: `p_signal inventory already contains ${target.item}`,
                item: target.item,
                count,
                target: target.count,
            };
        }

        this.appendNodeState(logger, CHAIN_NODE_STATES.REQUIRES_ACTION, 'p_signal condition not satisfied');
        return {
            state: CHAIN_NODE_STATES.REQUIRES_ACTION,
            reason: 'p_signal condition not satisfied',
            modes,
        };
    }

    getChainPScanTarget(node) {
        const instructionHasInventoryTarget = Boolean(node?.output_item || node?.outputItem || node?.target_item || node?.targetItem);
        if (!node || node.type === 'failure' || node.label === 'failure' || (node.type === 'instruction' && !instructionHasInventoryTarget)) {
            return null;
        }
        if (node.internal_skill === 'flint_loop.collect_gravel_once') {
            return null;
        }

        const filledBucket = parseFilledBucket(node.raw_command || node.executable_commands?.[0] || '');
        if (filledBucket) {
            return {
                item: filledBucket,
                output: filledBucket,
                count: 1,
                type: 'interact',
            };
        }

        if (node.internal_skill === 'flint_loop.verify_flint') {
            return {
                item: 'flint',
                output: 'flint',
                count: this.getNodeRequiredQuantity(node, 1),
                type: 'verifier',
            };
        }

        const craftMacro = parseCraftMacroNode(node);
        if (craftMacro) {
            return {
                item: craftMacro.item,
                output: craftMacro.item,
                count: craftMacro.targetCount,
                type: 'craft',
            };
        }

        const smeltMacro = parseSmeltMacroNode(node);
        if (smeltMacro) {
            return {
                item: smeltMacro.outputItem,
                output: smeltMacro.outputItem,
                count: smeltMacro.targetCount,
                type: 'smelt',
                partialItem: smeltMacro.inputItem,
            };
        }

        const collectMacro = parseCollectMacroNode(node);
        if (collectMacro) {
            return {
                item: collectMacro.verifyItem,
                output: collectMacro.verifyItem,
                count: collectMacro.targetCount,
                type: 'collect',
            };
        }

        const item = node.output_item || node.outputItem || node.target_item || node.targetItem;
        if (item) {
            return {
                item,
                output: item,
                count: this.getNodeRequiredQuantity(node, 1),
                type: node.type || 'resource',
            };
        }

        return null;
    }

    inferChainPScanTarget(entry, nodes) {
        const entryTarget = normalizeLabelTarget(entry?.target_item || '');
        if (entryTarget) {
            return entryTarget;
        }
        return null;
    }

    findChainNodeByKeyOrLabel(nodes, candidates = []) {
        const normalizedCandidates = candidates
            .map(candidate => String(candidate || '').trim())
            .filter(Boolean);
        for (const candidate of normalizedCandidates) {
            const byKey = this.chainNodeByKey(nodes, candidate);
            if (byKey) {
                return byKey;
            }
        }
        const normalizedLabels = normalizedCandidates.map(normalizeInstructionLookup);
        return nodes.find(node =>
            normalizedLabels.includes(normalizeInstructionLookup(node.label)) ||
            normalizedCandidates.includes(node.raw_command)
        ) || null;
    }

    chainNodeAfter(nodes, node) {
        if (!node) {
            return null;
        }
        const index = nodes.findIndex(candidate => candidate.id === node.id);
        return index >= 0 ? this.nextChainNode(nodes, index) : null;
    }

    evaluateChainPScanNode(node) {
        const target = this.getChainPScanTarget(node);
        if (!target) {
            return null;
        }

        const inventory = this.getEquivalentInventoryCount(target.item);
        const verification = this.getInventoryVerification(target.item);
        let satisfied = inventory >= target.count;
        let satisfiedText = satisfied ? 'true' : 'false';
        if (!satisfied && target.partialItem && this.hasEquivalentInventory(target.partialItem, target.count)) {
            satisfiedText = 'partial';
        }

        return {
            node,
            type: target.type || node.type || 'resource',
            output: target.output || target.item,
            item: target.item,
            target: target.count,
            inventory,
            held: verification.held_count > 0,
            satisfied,
            satisfiedText,
        };
    }

    logChainPScanRecord(logger, record) {
        const parts = [
            '[CHAIN_P_SCAN]',
            `node=${quoteLogValue(record.node.label)}`,
            `type=${record.type}`,
            `output=${record.output}`,
            `target=${record.target}`,
            `inventory=${record.inventory}`,
        ];
        if (record.held) {
            parts.push('held=true');
        }
        parts.push(`satisfied=${record.satisfiedText}`);
        logger.append(parts.join(' '));
    }

    applyChainPScanStartOverride(entry, nodes, scan) {
        const target = normalizeLabelTarget(scan.target || '');
        if (entry.id === CONSTRUCT_NETHER_PORTAL_MEMORY_ID || normalizeInstructionLookup(entry.instruction) === 'construct nether portal') {
            if (!this.hasEquivalentInventory('water_bucket', 1)) {
                return this.findChainNodeByKeyOrLabel(nodes, ['craft_water_bucket', 'craft a water bucket']);
            }
            if (!this.hasEquivalentInventory('flint_and_steel', 1)) {
                return this.findChainNodeByKeyOrLabel(nodes, ['acquire_flint_and_steel', 'acquire flint and steel']);
            }
            if (!this.hasEquivalentInventory('dirt', 20)) {
                return this.findChainNodeByKeyOrLabel(nodes, ['collect_dirt_scaffold', 'collect dirt x20']);
            }
            return this.findChainNodeByKeyOrLabel(nodes, ['build_nether_portal_from_lava_pool', 'build nether portal from lava pool']);
        }

        if (entry.id === CRAFTING_TABLE_MEMORY_ID || target === 'crafting_table' || normalizeInstructionLookup(entry.instruction) === 'craft crafting table') {
            if (this.hasEquivalentInventory('planks', 4)) {
                return this.findChainNodeByKeyOrLabel(nodes, ['craft_crafting_table', 'craft crafting table x1']);
            }
            if (this.hasEquivalentInventory('log', 1)) {
                return this.findChainNodeByKeyOrLabel(nodes, ['craft_oak_planks', 'craft oak planks x4']);
            }
            return this.findChainNodeByKeyOrLabel(nodes, ['collect_oak_log', 'collect oak log x1']);
        }

        if (target === 'water_bucket' || /\bwater bucket\b/.test(normalizeInstructionLookup(entry.instruction))) {
            if (this.hasEquivalentInventory('bucket', 1)) {
                return this.findChainNodeByKeyOrLabel(nodes, ['search_water', 'search water', 'use on bucket water']);
            }
            if (this.hasEquivalentInventory('iron_ingot', 3)) {
                return this.findChainNodeByKeyOrLabel(nodes, ['craft_bucket', 'craft bucket x1']);
            }
            if (this.hasEquivalentInventory('stone_pickaxe', 1)) {
                return this.findChainNodeByKeyOrLabel(nodes, ['search_iron_ore', 'search iron ore']);
            }
            if (this.hasEquivalentInventory('wooden_pickaxe', 1)) {
                return this.findChainNodeByKeyOrLabel(nodes, ['search_stone', 'search stone']);
            }
        }

        if (entry.id === FLINT_AND_STEEL_MEMORY_ID || target === 'flint_and_steel') {
            const hasIronIngot = this.hasEquivalentInventory('iron_ingot', 1);
            const hasFlint = this.hasEquivalentInventory('flint', 1);
            if (hasIronIngot && hasFlint) {
                return this.findChainNodeByKeyOrLabel(nodes, ['craft_flint_and_steel', 'craft flint and steel x1']);
            }
            if (hasIronIngot && !hasFlint) {
                return this.hasEquivalentInventory('stone_shovel', 1)
                    ? this.findChainNodeByKeyOrLabel(nodes, ['search_gravel', 'search gravel', 'collect_gravel_once', 'collect gravel x1'])
                    : this.findChainNodeByKeyOrLabel(nodes, ['craft_stone_shovel', 'craft a stone shovel']);
            }
            if (!hasIronIngot) {
                return this.firstIronIngotStartNode(nodes);
            }
        }

        if (entry.id === STONE_SHOVEL_MEMORY_ID || target === 'stone_shovel') {
            if (this.hasEquivalentInventory('stick', 2) && this.hasEquivalentInventory('cobblestone', 1)) {
                return this.findChainNodeByKeyOrLabel(nodes, ['craft_stone_shovel', 'craft stone shovel x1']);
            }
            if (!this.hasEquivalentInventory('stick', 2)) {
                return this.firstWoodInfrastructureStartNode(nodes);
            }
            if (!this.hasEquivalentInventory('cobblestone', 1)) {
                return this.firstStoneInfrastructureStartNode(nodes, 1);
            }
        }

        return null;
    }

    evaluateChainPSignal(entry, nodes, logger, instructionNode, defaultStartNode, options = {}) {
        const target = this.inferChainPScanTarget(entry, nodes);
        const scanNodes = nodes.filter(node => this.getChainPScanTarget(node));
        if (!target && scanNodes.length === 0) {
            return null;
        }

        const verification = Boolean(options.verification);
        if (options.emitSignalIn !== false) {
            this.appendSignalIn(logger, instructionNode, 'P');
        }
        logger.append(`[CHAIN_P_SCAN_START] chain=${quoteLogValue(entry.instruction)} target=${quoteLogValue(target || 'unknown')}`);

        let lastSuccessNode = null;
        const records = [];
        for (const node of nodes) {
            const record = this.evaluateChainPScanNode(node);
            if (!record) {
                continue;
            }
            records.push(record);
            this.logChainPScanRecord(logger, record);
            if (record.satisfied) {
                lastSuccessNode = node;
            }
        }

        const finalRecord = target ? [...records].reverse().find(record => record.item === target) : null;
        const finalTargetRequired = finalRecord?.target || 1;
        const finalTargetSatisfied = target ? this.hasEquivalentInventory(target, finalTargetRequired) : false;
        if (finalTargetSatisfied) {
            const satisfiedFinalRecord = finalRecord?.satisfied ? finalRecord : null;
            const finalNode = satisfiedFinalRecord?.node || lastSuccessNode || null;
            const endPrefix = verification
                ? '[CHAIN_P_SCAN_END] result=satisfied generated_s_signal=false'
                : '[CHAIN_P_SCAN_END]';
            logger.append(`${endPrefix} last_success_node=${quoteLogValue(finalNode?.label || 'target satisfied')} start_s_signal_at="none"`);
            return {
                complete: true,
                reason: `p_scan inventory already satisfies ${target}`,
                lastSuccessNode: finalNode,
                startNode: null,
                records,
                target,
            };
        }

        const genericStartNode = lastSuccessNode
            ? this.chainNodeAfter(nodes, lastSuccessNode)
            : defaultStartNode || nodes.find(node => node.executable && node.type !== 'failure') || null;
        const overrideStartNode = this.applyChainPScanStartOverride(entry, nodes, {
            target,
            records,
            lastSuccessNode,
        });
        const startNode = overrideStartNode || genericStartNode;

        const endPrefix = verification
            ? `[CHAIN_P_SCAN_END] result=unsatisfied generated_s_signal=${startNode ? 'true' : 'false'}`
            : '[CHAIN_P_SCAN_END]';
        logger.append(`${endPrefix} last_success_node=${quoteLogValue(lastSuccessNode?.label || 'none')} start_s_signal_at=${quoteLogValue(startNode?.label || 'none')}`);
        if (startNode && !verification) {
            this.appendSignalIn(logger, startNode, 'S');
        }
        return {
            complete: false,
            reason: 'p_scan selected first unmet dependency',
            lastSuccessNode,
            startNode,
            records,
            target,
        };
    }

    chainNodeByKey(nodes, key) {
        const suffix = `:node:${safeChainNodeKey(key)}`;
        return nodes.find(candidate => candidate.id?.endsWith(suffix)) || null;
    }

    firstWoodInfrastructureStartNode(nodes) {
        if (!this.hasEquivalentInventory('planks', 4) && !this.hasEquivalentInventory('log', 1)) {
            return this.chainNodeByKey(nodes, 'collect_acacia_log');
        }
        if (!this.hasEquivalentInventory('planks', 4)) {
            return this.chainNodeByKey(nodes, 'craft_acacia_planks');
        }
        if (!this.hasEquivalentInventory('crafting_table', 1)) {
            return this.chainNodeByKey(nodes, 'craft_crafting_table');
        }
        if (!this.hasEquivalentInventory('stick', 2)) {
            if (this.hasEquivalentInventory('planks', 2)) {
                return this.chainNodeByKey(nodes, 'craft_stick');
            }
            return this.hasEquivalentInventory('log', 1)
                ? this.chainNodeByKey(nodes, 'craft_acacia_planks')
                : this.chainNodeByKey(nodes, 'collect_acacia_log');
        }
        if (!this.hasEquivalentInventory('wooden_pickaxe', 1)) {
            if (this.hasEquivalentInventory('planks', 3)) {
                return this.chainNodeByKey(nodes, 'craft_wooden_pickaxe');
            }
            return this.hasEquivalentInventory('log', 1)
                ? this.chainNodeByKey(nodes, 'craft_acacia_planks')
                : this.chainNodeByKey(nodes, 'collect_acacia_log');
        }
        return null;
    }

    firstStoneInfrastructureStartNode(nodes, requiredCobblestone = 3) {
        if (this.hasEquivalentInventory('cobblestone', requiredCobblestone)) {
            return null;
        }
        const woodStart = this.firstWoodInfrastructureStartNode(nodes);
        if (woodStart) {
            return woodStart;
        }
        return this.chainNodeByKey(nodes, 'collect_stone_for_tools');
    }

    firstIronIngotStartNode(nodes) {
        if (this.hasEquivalentInventory('iron_ingot', 1)) {
            return null;
        }
        if (this.hasEquivalentInventory('raw_iron', 1) && this.hasEquivalentInventory('furnace', 1)) {
            return this.chainNodeByKey(nodes, 'smelt_raw_iron');
        }

        if (!this.hasEquivalentInventory('stone_pickaxe', 1)) {
            const stoneStart = this.firstStoneInfrastructureStartNode(nodes, 3);
            if (stoneStart) {
                return stoneStart;
            }
            if (!this.hasEquivalentInventory('stick', 2) || !this.hasEquivalentInventory('crafting_table', 1)) {
                return this.firstWoodInfrastructureStartNode(nodes);
            }
            return this.chainNodeByKey(nodes, 'craft_stone_pickaxe');
        }

        if (!this.hasEquivalentInventory('furnace', 1)) {
            const furnaceStoneStart = this.firstStoneInfrastructureStartNode(nodes, 8);
            if (furnaceStoneStart) {
                return furnaceStoneStart;
            }
            return this.chainNodeByKey(nodes, 'craft_furnace');
        }

        if (!this.hasEquivalentInventory('raw_iron', 1)) {
            return this.chainNodeByKey(nodes, 'collect_iron_ore');
        }

        return this.chainNodeByKey(nodes, 'smelt_raw_iron');
    }

    formatBackwardPItems(items = []) {
        return items.length ? items.join(',') : 'none';
    }

    evaluateStoneShovelBackwardPSignal(nodes, logger) {
        const target = 'stone_shovel';
        logger.append(`[CHAIN_BACKWARD_P] target=${target}`);

        if (this.hasEquivalentInventory(target, 1)) {
            logger.append(`[CHAIN_BACKWARD_P] satisfied=${target}`);
            logger.append('[CHAIN_BACKWARD_P] unmet=none');
            logger.append('[CHAIN_BACKWARD_P] start_node="none"');
            return {
                complete: true,
                reason: `backward_p inventory already contains ${target}`,
            };
        }

        const satisfied = [];
        const unmet = [];
        const hasSticks = this.hasEquivalentInventory('stick', 2);
        const hasCobblestone = this.hasEquivalentInventory('cobblestone', 1);
        if (hasSticks) {
            satisfied.push('stick');
        } else {
            unmet.push('stick');
        }
        if (hasCobblestone) {
            satisfied.push('cobblestone');
        } else {
            unmet.push('cobblestone');
        }

        let startNode = null;
        if (hasSticks && hasCobblestone) {
            startNode = this.chainNodeByKey(nodes, 'craft_stone_shovel');
        }
        else if (!hasSticks) {
            startNode = this.firstWoodInfrastructureStartNode(nodes);
        }
        else if (!hasCobblestone) {
            startNode = this.firstStoneInfrastructureStartNode(nodes, 1);
        }
        startNode ||= nodes[1] || null;

        logger.append(`[CHAIN_BACKWARD_P] satisfied=${this.formatBackwardPItems(satisfied)}`);
        logger.append(`[CHAIN_BACKWARD_P] unmet=${this.formatBackwardPItems(unmet)}`);
        logger.append(`[CHAIN_BACKWARD_P] start_node=${quoteLogValue(startNode?.label || 'none')}`);
        return {
            complete: false,
            startNode,
            satisfied,
            unmet,
        };
    }

    evaluateBackwardPSignal(entry, nodes, logger) {
        if (entry.id === STONE_SHOVEL_MEMORY_ID) {
            return this.evaluateStoneShovelBackwardPSignal(nodes, logger);
        }
        if (entry.id !== FLINT_AND_STEEL_MEMORY_ID) {
            return null;
        }

        const target = 'flint_and_steel';
        logger.append(`[CHAIN_BACKWARD_P] target=${target}`);

        const satisfied = [];
        const unmet = [];
        if (this.hasEquivalentInventory(target, 1)) {
            satisfied.push(target);
            logger.append(`[CHAIN_BACKWARD_P] satisfied=${this.formatBackwardPItems(satisfied)}`);
            logger.append('[CHAIN_BACKWARD_P] unmet=none');
            logger.append('[CHAIN_BACKWARD_P] start_node="none"');
            return {
                complete: true,
                reason: `backward_p inventory already contains ${target}`,
            };
        }

        const hasIronIngot = this.hasEquivalentInventory('iron_ingot', 1);
        const hasFlint = this.hasEquivalentInventory('flint', 1);
        if (hasIronIngot) {
            satisfied.push('iron_ingot');
        } else {
            unmet.push('iron_ingot');
        }
        if (hasFlint) {
            satisfied.push('flint');
        } else {
            unmet.push('flint');
        }

        let startNode = null;
        if (hasIronIngot && hasFlint) {
            startNode = this.chainNodeByKey(nodes, 'craft_flint_and_steel');
        }
        else if (hasIronIngot && !hasFlint) {
            startNode = this.hasEquivalentInventory('stone_shovel', 1)
                ? this.chainNodeByKey(nodes, 'collect_gravel_once')
                : this.chainNodeByKey(nodes, 'craft_stone_shovel');
        }
        else {
            startNode = this.firstIronIngotStartNode(nodes);
        }
        startNode ||= nodes[1] || null;

        logger.append(`[CHAIN_BACKWARD_P] satisfied=${this.formatBackwardPItems(satisfied)}`);
        logger.append(`[CHAIN_BACKWARD_P] unmet=${this.formatBackwardPItems(unmet)}`);
        logger.append(`[CHAIN_BACKWARD_P] start_node=${quoteLogValue(startNode?.label || 'none')}`);
        return {
            complete: false,
            startNode,
            satisfied,
            unmet,
        };
    }

    nextChainNode(nodes, index) {
        const node = nodes[index];
        const next_id = node?.success_edge_target || node?.outgoing_edges?.[0] || null;
        if ('success_edge_target' in (node || {}) || 'success_edges' in (node || {})) {
            return next_id ? nodes.find(candidate => candidate.id === next_id) || null : null;
        }
        return next_id
            ? nodes.find(candidate => candidate.id === next_id) || null
            : nodes[index + 1] || null;
    }

    failureChainNode(nodes, node, result = {}) {
        const target_id = result.failureTarget || node?.failure_edge_target || node?.failure_edges?.[0] || null;
        return target_id
            ? nodes.find(candidate => candidate.id === target_id) || null
            : nodes.find(candidate => candidate.label === 'failure') || null;
    }

    async executeChainCommand(index, command, logger, lines, options = {}) {
        const command_started_at = nowIso();
        lines.push(`[RUN_CHAIN] executing command=${command}`);
        logger.append(`[CHAIN_COMMAND] ${quoteLogValue(command)}`);
        logger.appendVerbose(`[CHAIN_COMMAND_DEBUG] index=${index} command=${quoteLogValue(command)} start=${command_started_at}`);
        logger.currentCommandKey = `${index}:${command}:${command_started_at}`;

        let feedback = '';
        try {
            feedback = await this.executor(this.agent, command);
        } catch (error) {
            feedback = `Error executing ${command}: ${error.message}`;
        }

        const feedback_success = this.isSuccessfulFeedback(feedback);
        logger.appendCommandFeedback(command, feedback, feedback_success);
        logger.currentCommandKey = null;
        if (!options.suppressResultLog) {
            logger.appendVerbose(`[CHAIN_RESULT] index=${index} command=${quoteLogValue(command)} feedback_success=${feedback_success} end=${nowIso()}`);
        }
        lines.push(`[RUN_CHAIN] command_feedback=${feedback_success ? 'success' : 'failure'}`);
        return {
            command,
            feedback,
            feedbackSuccess: feedback_success,
        };
    }

    async repairCollectNode(index, macro, reason, logger, lines, repairAttempt) {
        const search_command = `!searchForBlock("${macro.blockToBreak}", 511)`;
        logger.appendVerbose(`[CHAIN_REPAIR] reason=${quoteLogValue(reason)} action=${quoteLogValue(search_command)} repair_attempt=${repairAttempt}`);
        this.appendNodeState(logger, CHAIN_NODE_STATES.REPAIR, `${reason}; searching again`, {
            repair_attempt: repairAttempt,
        });
        const search_result = await this.executeChainCommand(index, search_command, logger, lines);
        if (!search_result.feedbackSuccess) {
            const move_command = '!moveAway(4)';
            logger.appendVerbose(`[CHAIN_REPAIR] reason=${quoteLogValue('search repair did not verify cleanly')} action=${quoteLogValue(move_command)} repair_attempt=${repairAttempt}`);
            await this.executeChainCommand(index, move_command, logger, lines);
        }
    }

    collectProgressForMode(macro, initial_count, current_count) {
        if (macro.successMode === 'total') {
            return current_count;
        }
        return Math.max(0, current_count - initial_count);
    }

    collectTargetForMode(macro, initial_count) {
        if (macro.successMode === 'total') {
            return macro.targetCount;
        }
        return initial_count + macro.targetCount;
    }

    hasCraftingRecipe(item_name) {
        try {
            return Boolean(this.helpers.getItemCraftingRecipes?.(item_name)?.length);
        } catch {
            return false;
        }
    }

    resolveAcquireChainForItem(item_name) {
        const readable = String(item_name || '').replaceAll('_', ' ');
        const queries = [
            `acquire ${readable}`,
            `collect ${readable}`,
            `get ${readable}`,
        ];
        for (const query of queries) {
            const resolved = this.resolveChainEntry(query);
            if (resolved.entry) {
                return resolved.entry;
            }
        }
        return null;
    }

    async getCraftRequirementRepairCommand(item_name, needed_count) {
        if (this.hasCraftingRecipe(item_name)) {
            return `!craftRecipe("${item_name}", ${Math.max(1, needed_count)})`;
        }

        const acquire_chain = this.resolveAcquireChainForItem(item_name);
        if (acquire_chain) {
            return `!runChain("${acquire_chain.instruction}")`;
        }

        return null;
    }

    async executeCollectMacroNode(node, index, nodes, requester, logger, lines) {
        const macro = parseCollectMacroNode(node);
        const thresholds = chainThresholdsForTarget(macro.targetCount);
        const initial_count = this.getInventoryCount(macro.verifyItem);
        const required_inventory_count = this.collectTargetForMode(macro, initial_count);
        let current_count = initial_count;
        let progress = this.collectProgressForMode(macro, initial_count, current_count);
        let last_progress = progress;
        let no_progress_attempts = 0;
        let repair_attempts = 0;

        logger.appendVerbose([
            `[CHAIN_COLLECT_START]`,
            `block_to_break=${macro.blockToBreak}`,
            `verify_item=${macro.verifyItem}`,
            `target=${macro.targetCount}`,
            `initial=${initial_count}`,
            `required_inventory=${required_inventory_count}`,
            `mode=${macro.successMode}`,
            `maxAttempts=${thresholds.maxAttempts}`,
            `maxNoProgressAttempts=${thresholds.maxNoProgressAttempts}`,
            `maxRepairAttempts=${thresholds.maxRepairAttempts}`,
        ].join(' '));

        if (macro.successMode === 'total' && current_count >= macro.targetCount) {
            logger.appendVerbose(`[CHAIN_COLLECT_SUCCESS] verify_item=${macro.verifyItem} progress=${progress}/${macro.targetCount} state=${CHAIN_NODE_STATES.SUCCESS}`);
            this.appendNodeState(logger, CHAIN_NODE_STATES.SUCCESS, 'inventory already satisfies total target', {
                progress: `${progress}/${macro.targetCount}`,
            });
            return {
                state: CHAIN_NODE_STATES.SUCCESS,
                reason: 'inventory already satisfies total target',
                progress,
                target: macro.targetCount,
            };
        }

        for (let attempt = 1; attempt <= thresholds.maxAttempts; attempt++) {
            const before_count = this.getInventoryCount(macro.verifyItem);
            const command = this.substituteReplayStep(macro.pureActionCommand, requester);
            logger.appendVerbose(`[CHAIN_COLLECT_ATTEMPT] attempt=${attempt} command=${quoteLogValue(command)}`);
            const result = await this.executeChainCommand(index, command, logger, lines);
            const after_count = this.getInventoryCount(macro.verifyItem);
            current_count = after_count;
            progress = this.collectProgressForMode(macro, initial_count, current_count);
            logger.appendVerbose(`[CHAIN_COLLECT_INVENTORY] verify_item=${macro.verifyItem} before=${before_count} after=${after_count} progress=${progress}/${macro.targetCount}`);

            if (current_count >= required_inventory_count || progress >= macro.targetCount) {
                logger.appendVerbose(`[CHAIN_COLLECT_SUCCESS] verify_item=${macro.verifyItem} progress=${progress}/${macro.targetCount} state=${CHAIN_NODE_STATES.SUCCESS}`);
                this.appendNodeState(logger, CHAIN_NODE_STATES.SUCCESS, 'inventory gain target verified', {
                    progress: `${progress}/${macro.targetCount}`,
                });
                return {
                    state: CHAIN_NODE_STATES.SUCCESS,
                    reason: 'inventory gain target verified',
                    progress,
                    target: macro.targetCount,
                };
            }

            if (progress > last_progress) {
                last_progress = progress;
                no_progress_attempts = 0;
                this.appendNodeState(logger, CHAIN_NODE_STATES.REPEAT, 'progress made but target not reached', {
                    progress: `${progress}/${macro.targetCount}`,
                });
                continue;
            }

            no_progress_attempts += 1;
            if (no_progress_attempts > thresholds.maxNoProgressAttempts) {
                const reason = 'maxNoProgressAttempts exceeded';
                this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, reason, {
                    progress: `${progress}/${macro.targetCount}`,
                });
                return {
                    state: CHAIN_NODE_STATES.FAIL,
                    reason,
                    failedCommand: command,
                    progress,
                    target: macro.targetCount,
                };
            }

            if (repair_attempts >= thresholds.maxRepairAttempts) {
                const reason = 'maxRepairAttempts exceeded';
                this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, reason, {
                    progress: `${progress}/${macro.targetCount}`,
                });
                return {
                    state: CHAIN_NODE_STATES.FAIL,
                    reason,
                    failedCommand: command,
                    progress,
                    target: macro.targetCount,
                };
            }

            const reason = result.feedbackSuccess
                ? 'no verified inventory progress'
                : cleanLogText(result.feedback || 'collect command reported failure');
            if (!result.feedbackSuccess || isRecoverableCollectFeedback(result.feedback) || no_progress_attempts > 0) {
                repair_attempts += 1;
                await this.repairCollectNode(index, macro, reason, logger, lines, repair_attempts);
            }
            else {
                this.appendNodeState(logger, CHAIN_NODE_STATES.REPEAT, reason, {
                    progress: `${progress}/${macro.targetCount}`,
                });
            }
        }

        const reason = 'maxAttempts exceeded';
        this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, reason, {
            progress: `${progress}/${macro.targetCount}`,
        });
        return {
            state: CHAIN_NODE_STATES.FAIL,
            reason,
            failedCommand: macro.pureActionCommand,
            progress,
            target: macro.targetCount,
        };
    }

    async repairCraftNode(index, macro, feedback, logger, lines, repairAttempt) {
        const requirements = parseMissingRequirements(feedback);
        if (!requirements.length) {
            logger.append('[CHAIN_CRAFT_REPAIR] no structured requirements found after "It requires:"');
            return {
                repaired: false,
                reason: 'no structured requirements found after "It requires:"',
            };
        }

        const missing_summary = requirements
            .map(requirement => `${requirement.item}:${requirement.count}`)
            .join(', ');
        logger.append(`[CHAIN_CRAFT_REPAIR] target=${macro.item} missing=[${missing_summary}]`);
        this.appendNodeState(logger, CHAIN_NODE_STATES.REPAIR, `craft missing requirements for ${macro.item}`, {
            repair_attempt: repairAttempt,
        });

        let repaired_any = false;
        for (const requirement of requirements) {
            if (requirement.item === macro.item) {
                const reason = `missing ingredient ${requirement.item} has no repair path`;
                logger.append(`[CHAIN_CRAFT_REPAIR] ${reason}`);
                this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, reason);
                return {
                    repaired: false,
                    failed: true,
                    reason,
                    failedCommand: macro.command,
                };
            }

            const current_count = this.getInventoryCount(requirement.item);
            const needed = Math.max(0, requirement.count - current_count);
            if (needed <= 0) {
                continue;
            }

            const repair_command = await this.getCraftRequirementRepairCommand(requirement.item, needed);
            if (!repair_command) {
                const reason = `missing ingredient ${requirement.item} has no repair path`;
                logger.append(`[CHAIN_CRAFT_REPAIR] ${reason}`);
                this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, reason);
                return {
                    repaired: false,
                    failed: true,
                    reason,
                    failedCommand: macro.command,
                };
            }

            const action = repair_command.startsWith('!craftRecipe')
                ? 'crafting missing item'
                : 'acquiring missing item';
            logger.append(`[CHAIN_CRAFT_REPAIR] ${action} ${requirement.item} needed=${needed}`);
            logger.appendVerbose(`[CHAIN_REPAIR] reason=${quoteLogValue(feedback || 'missing craft ingredient')} action=${quoteLogValue(repair_command)} repair_attempt=${repairAttempt}`);
            await this.executeChainCommand(index, repair_command, logger, lines);
            repaired_any = true;
        }

        logger.append(`[CHAIN_CRAFT_REPAIR] retrying original craft ${macro.item}`);
        return {
            repaired: repaired_any,
            reason: `repaired missing requirements for ${macro.item}`,
        };
    }

    async executeCraftMacroNode(node, index, nodes, requester, logger, lines) {
        const macro = parseCraftMacroNode(node);
        const thresholds = chainThresholdsForTarget(macro.targetCount);
        const initial_count = this.getInventoryCount(macro.item);
        let repair_attempts = 0;
        let last_feedback = '';
        const command = this.substituteReplayStep(macro.command, requester);

        logger.appendVerbose(`[CHAIN_CRAFT_START] item=${macro.item} target=${macro.targetCount} initial=${initial_count}`);

        for (let attempt = 1; attempt <= thresholds.maxAttempts; attempt++) {
            const before_count = this.getInventoryCount(macro.item);
            const result = await this.executeChainCommand(index, command, logger, lines);
            last_feedback = result.feedback;
            const verification = await this.verifyCraftInventoryAfterCommand(
                macro.item,
                before_count,
                initial_count,
                macro.targetCount,
                logger,
                result.feedbackSuccess,
            );
            const after_count = verification.count;
            const gained = Math.max(0, after_count - initial_count);
            logger.appendVerbose(`[CHAIN_CRAFT_INVENTORY] before=${before_count} after=${after_count} gained=${gained}/${macro.targetCount}`);

            if (gained >= macro.targetCount) {
                this.appendNodeState(logger, CHAIN_NODE_STATES.SUCCESS, 'inventory increased by required quantity', {
                    condition: 'inventory_increase',
                });
                return {
                    state: CHAIN_NODE_STATES.SUCCESS,
                    reason: 'inventory increased by required quantity',
                    condition: 'inventory_increase',
                };
            }

            if (after_count >= macro.targetCount) {
                this.appendNodeState(logger, CHAIN_NODE_STATES.SUCCESS, 'inventory contains required total quantity', {
                    condition: 'inventory_total',
                });
                return {
                    state: CHAIN_NODE_STATES.SUCCESS,
                    reason: 'inventory contains required total quantity',
                    condition: 'inventory_total',
                };
            }

            if (repair_attempts < thresholds.maxRepairAttempts && !result.feedbackSuccess) {
                repair_attempts += 1;
                const repair_result = await this.repairCraftNode(index, macro, result.feedback, logger, lines, repair_attempts);
                if (repair_result.repaired) {
                    continue;
                }
                if (repair_result.failed) {
                    return {
                        state: CHAIN_NODE_STATES.FAIL,
                        reason: repair_result.reason,
                        failedCommand: repair_result.failedCommand || command,
                    };
                }
            }

            const reason = result.feedbackSuccess
                ? 'craft command completed but inventory target was not verified'
                : cleanLogText(result.feedback || 'craft command reported failure');
            this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, reason, {
                condition: 'inventory_verification',
            });
            return {
                state: CHAIN_NODE_STATES.FAIL,
                reason,
                failedCommand: command,
            };
        }

        const reason = 'maxAttempts exceeded';
        this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, reason);
        return {
            state: CHAIN_NODE_STATES.FAIL,
            reason,
            failedCommand: command,
            feedback: last_feedback,
        };
    }

    async executeSmeltMacroNode(node, index, requester, logger, lines) {
        const macro = parseSmeltMacroNode(node);
        const initial_count = this.getInventoryCount(macro.outputItem);
        const command = this.substituteReplayStep(macro.command, requester);
        logger.appendVerbose(`[CHAIN_SMELT_START] input=${macro.inputItem} output=${macro.outputItem} target=${macro.targetCount} initial=${initial_count}`);

        const result = await this.executeChainCommand(index, command, logger, lines);
        const after_count = this.getInventoryCount(macro.outputItem);
        const gained = Math.max(0, after_count - initial_count);
        logger.appendVerbose(`[CHAIN_SMELT_INVENTORY] output=${macro.outputItem} before=${initial_count} after=${after_count} gained=${gained}/${macro.targetCount}`);

        if (gained >= macro.targetCount) {
            this.appendNodeState(logger, CHAIN_NODE_STATES.SUCCESS, 'inventory increased by required quantity', {
                condition: 'inventory_increase',
            });
            return {
                state: CHAIN_NODE_STATES.SUCCESS,
                reason: 'inventory increased by required quantity',
            };
        }

        if (after_count >= macro.targetCount) {
            this.appendNodeState(logger, CHAIN_NODE_STATES.SUCCESS, 'inventory contains required total quantity', {
                condition: 'inventory_total',
            });
            return {
                state: CHAIN_NODE_STATES.SUCCESS,
                reason: 'inventory contains required total quantity',
            };
        }

        const reason = result.feedbackSuccess
            ? `smelt command completed but inventory ${macro.outputItem} target was not verified`
            : cleanLogText(result.feedback || 'smelt command reported failure');
        this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, reason, {
            condition: 'inventory_verification',
        });
        return {
            state: CHAIN_NODE_STATES.FAIL,
            reason,
            failedCommand: command,
        };
    }

    async executeStandardNodeCommand(node, index, nodes, requester, logger, lines, raw_command) {
        const command = this.substituteReplayStep(raw_command, requester);
        const result = await this.executeChainCommand(index, command, logger, lines);
        if (result.feedbackSuccess) {
            this.appendNodeState(logger, CHAIN_NODE_STATES.SUCCESS, 'command feedback completed without failure markers');
            return {
                state: CHAIN_NODE_STATES.SUCCESS,
                reason: 'command feedback completed without failure markers',
            };
        }

        const reason = result.feedback || 'command reported failure';
        this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, reason);
        return {
            state: CHAIN_NODE_STATES.FAIL,
            reason,
            failedCommand: command,
        };
    }

    getChainContext() {
        if (!this.agent.chainContext) {
            this.agent.chainContext = {};
        }
        if (!Array.isArray(this.agent.chainContext.portal_anchor_ignored_lava)) {
            this.agent.chainContext.portal_anchor_ignored_lava = [];
        }
        return this.agent.chainContext;
    }

    resetLavaAnchorContext(logger = null) {
        const context = this.getChainContext();
        context.portal_anchor_search_attempts = 0;
        context.portal_anchor_ignored_lava = [];
        context.portal_anchor_scanned_pool_coords = [];
        context.portal_anchor_candidates = [];
        context.portal_anchor_candidate = null;
        context.portal_anchor_pin = null;
        context.portal_anchor_rot = null;
        context.portal_anchor_direction = null;
        context.portal_anchor_helper_direction = null;
        context.portal_safe_stand = null;
        context.portal_anchor_pending_unignored_lava = null;
        context.lava_pool_candidate = null;
        context.lava_pool_verification = null;
        context.lava_pool_blocks = [];
        context.lava_surface_block = null;
        context.lava_pool_safe_position = null;
        context.edge_lava_blocks = [];
        this.agent.portal_lava_anchor = null;
        if (logger) {
            logger.append('[CHAIN_CONTEXT_RESET] lavaSearchAttempts=0 ignoredLavaCoords=0');
        }
        return context;
    }

    resetFlintLoopContext(logger = null, maxAttempts = 40) {
        const context = this.getChainContext();
        context.flintAttempts = 0;
        context.maxFlintAttempts = maxAttempts;
        if (logger) {
            logger.append(`[CHAIN_CONTEXT_RESET] flintAttempts=0 maxFlintAttempts=${maxAttempts}`);
        }
        return context;
    }

    async preparePreferredToolForBlock(index, blockName, preferredTool, logger, lines) {
        logger.append(`[CHAIN_TOOL] preferred_tool=${preferredTool} for block=${blockName}`);
        if (this.getInventoryCount(preferredTool) < 1) {
            logger.append(`[CHAIN_TOOL] collectBlocks auto tool selection handles ${blockName}; no explicit equip needed`);
            return {
                attempted: false,
                equipped: false,
                reason: `${preferredTool} unavailable`,
            };
        }

        const command = `!equip("${preferredTool}")`;
        const result = await this.executeChainCommand(index, command, logger, lines);
        if (result.feedbackSuccess) {
            logger.append(`[CHAIN_TOOL] equipped=${preferredTool}`);
            return {
                attempted: true,
                equipped: true,
                feedback: result.feedback,
            };
        }

        logger.append(`[CHAIN_TOOL] equip_failed=${preferredTool} reason=${quoteLogValue(cleanLogText(result.feedback || 'equip failed'))}`);
        return {
            attempted: true,
            equipped: false,
            feedback: result.feedback,
        };
    }

    async executeFlintCollectNode(node, index, logger, lines) {
        const context = this.getChainContext();
        const maxAttempts = this.getNodeMaxAttempts(node, context.maxFlintAttempts || 40);
        context.maxFlintAttempts = maxAttempts;
        const attempts = Number.parseInt(context.flintAttempts || 0, 10) || 0;
        if (attempts >= maxAttempts) {
            const reason = `flint did not appear after ${maxAttempts} gravel attempts`;
            this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, reason);
            return {
                state: CHAIN_NODE_STATES.FAIL,
                reason,
                failureTarget: this.chainNodeId({ id: node.chain_id }, 'failure'),
            };
        }

        context.flintAttempts = attempts + 1;
        const command = node.raw_command || '!collectBlocks("gravel", 1)';
        await this.preparePreferredToolForBlock(index, 'gravel', 'stone_shovel', logger, lines);
        const result = await this.executeChainCommand(index, command, logger, lines);
        if (!result.feedbackSuccess) {
            const reason = cleanLogText(result.feedback || 'gravel attempt command failed');
            this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, reason, {
                attempt: `${context.flintAttempts}/${maxAttempts}`,
            });
            return {
                state: CHAIN_NODE_STATES.FAIL,
                reason,
                failedCommand: command,
            };
        }

        this.appendNodeState(logger, CHAIN_NODE_STATES.SUCCESS, 'gravel attempt complete', {
            attempt: `${context.flintAttempts}/${maxAttempts}`,
        });
        return {
            state: CHAIN_NODE_STATES.SUCCESS,
            reason: 'gravel attempt complete',
        };
    }

    async executeDirtScaffoldNode(node, index, logger, lines) {
        const target = this.getNodeRequiredQuantity(node, 20);
        const initial = this.getInventoryCount('dirt');
        if (initial >= target) {
            this.appendNodeState(logger, CHAIN_NODE_STATES.SUCCESS, 'inventory already contains required dirt scaffold', {
                progress: `${initial}/${target}`,
            });
            return this.lavaAnchorSuccess('inventory already contains required dirt scaffold', {
                progress: initial,
                target,
            });
        }

        logger.append('[CHAIN_TOOL] preferred_tool=stone_shovel for block=grass_block');
        await this.preparePreferredToolForBlock(index, 'dirt', 'stone_shovel', logger, lines);

        const thresholds = chainThresholdsForTarget(Math.max(1, target - initial));
        let current = initial;
        let noProgressAttempts = 0;
        let repairAttempts = 0;
        for (let attempt = 1; attempt <= thresholds.maxAttempts; attempt++) {
            const before = this.getInventoryCount('dirt');
            const result = await this.executeChainCommand(index, '!collectBlocks("dirt", 1)', logger, lines);
            const after = this.getInventoryCount('dirt');
            current = after;
            const progress = `${current}/${target}`;

            if (current >= target) {
                this.appendNodeState(logger, CHAIN_NODE_STATES.SUCCESS, 'inventory dirt scaffold target verified', {
                    progress,
                });
                return this.lavaAnchorSuccess('inventory dirt scaffold target verified', {
                    progress: current,
                    target,
                });
            }

            if (after > before) {
                noProgressAttempts = 0;
                this.appendNodeState(logger, CHAIN_NODE_STATES.REPEAT, 'dirt progress made but target not reached', {
                    progress,
                });
                continue;
            }

            noProgressAttempts += 1;
            if (noProgressAttempts > thresholds.maxNoProgressAttempts) {
                const reason = 'maxNoProgressAttempts exceeded while collecting dirt scaffold';
                this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, reason, {
                    progress,
                });
                return this.lavaAnchorFail(reason, '!collectBlocks("dirt", 1)');
            }

            if (repairAttempts >= thresholds.maxRepairAttempts) {
                const reason = 'maxRepairAttempts exceeded while collecting dirt scaffold';
                this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, reason, {
                    progress,
                });
                return this.lavaAnchorFail(reason, '!collectBlocks("dirt", 1)');
            }

            repairAttempts += 1;
            const reason = result.feedbackSuccess
                ? 'no verified dirt inventory progress'
                : cleanLogText(result.feedback || 'dirt collect command reported failure');
            this.appendNodeState(logger, CHAIN_NODE_STATES.REPAIR, `${reason}; searching dirt/grass again`, {
                progress,
                repair_attempt: repairAttempts,
            });
            await this.executeChainCommand(index, '!searchForBlock("dirt", 511)', logger, lines);
        }

        const reason = 'maxAttempts exceeded while collecting dirt scaffold';
        this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, reason, {
            progress: `${current}/${target}`,
        });
        return this.lavaAnchorFail(reason, '!collectBlocks("dirt", 1)');
    }

    isIgnoredLavaCoord(context, pos) {
        const key = lavaCoordKey(pos);
        return Boolean(key && context.portal_anchor_ignored_lava?.includes(key));
    }

    addIgnoredLavaCoords(context, coords = []) {
        if (!Array.isArray(context.portal_anchor_ignored_lava)) {
            context.portal_anchor_ignored_lava = [];
        }
        const ignored = new Set(context.portal_anchor_ignored_lava);
        for (const coord of coords) {
            const key = lavaCoordKey(coord);
            if (key) {
                ignored.add(key);
            }
        }
        context.portal_anchor_ignored_lava = [...ignored];
        return context.portal_anchor_ignored_lava.length;
    }

    appendLavaCandidateDebug(logger, candidates = [], chosen = null) {
        for (const candidate of candidates.slice(0, 12)) {
            this.appendLavaDebug(logger, [
                `[LAVA_POOL] candidate_line=${candidate.lineText}`,
                `anchor_direction=${candidate.anchorDirection}`,
                `helper_direction=${candidate.helperDirection}`,
                `pin=${candidate.pinText}`,
                candidate.safeStandText ? `safe_stand=${candidate.safeStandText}` : null,
                `rot=${candidate.rot}`,
                `valid=${candidate.valid}`,
                `score=${candidate.score}`,
                `reason=${quoteLogValue(candidate.reason)}`,
            ].filter(Boolean).join(' '));
        }
        if (chosen) {
            this.appendLavaDebug(logger, `[LAVA_POOL] anchor_direction=${chosen.anchorDirection}`);
            this.appendLavaDebug(logger, `[LAVA_POOL] helper_direction=${chosen.helperDirection}`);
            this.appendLavaDebug(logger, `[LAVA_POOL] pin=${chosen.pinText}`);
            if (chosen.safeStandText) {
                this.appendLavaDebug(logger, `[LAVA_POOL] safe_stand=${chosen.safeStandText}`);
            }
            this.appendLavaDebug(logger, `[LAVA_POOL] rot=${chosen.rot}`);
        }
    }

    appendLavaDebug(logger, text) {
        for (const line of String(text || '').split(/\r?\n/).filter(Boolean)) {
            logger.append(line);
        }
    }

    lavaAnchorFail(reason, failedCommand = null, failureTarget = null) {
        return {
            state: CHAIN_NODE_STATES.FAIL,
            reason,
            failedCommand,
            failureTarget,
        };
    }

    lavaAnchorSuccess(reason, extra = {}) {
        return {
            state: CHAIN_NODE_STATES.SUCCESS,
            reason,
            ...extra,
        };
    }

    buildFailureContext(entry, nodes, node, result = {}, index = -1) {
        const position = this.agent.bot?.entity?.position || this.agent.bot?.position || null;
        const command = result.failedCommand || node.raw_command || node.executable_commands?.[0] || null;
        return {
            failed_node: node.label,
            failed_command: command,
            raw_reason: result.reason || result.feedback || 'node did not reach SUCCESS',
            chain_name: entry.instruction,
            chain_id: entry.id,
            source_node_id: node.id,
            source_node_index: index,
            inventory_snapshot: this.getInventorySnapshot(),
            bot_position: position ? {
                x: Math.floor(position.x),
                y: Math.floor(position.y),
                z: Math.floor(position.z),
            } : null,
            recent_outputs: [result.feedback, result.reason].filter(Boolean).map(cleanLogText),
            entry,
            nodes,
            instructionNode: nodes[0] || null,
            defaultStartNode: nodes[1] || null,
            sourceNode: node,
        };
    }

    decodeFailureContext(context = {}) {
        const text = [
            context.raw_reason,
            context.failed_command,
            ...(context.recent_outputs || []),
        ].filter(Boolean).join(' | ');
        const normalized = text.toLowerCase();
        const requirements = parseMissingRequirements(text);

        if (
            /\brequires\s*craftingtable\b/.test(normalized) ||
            /\brequires a crafting table\b/.test(normalized) ||
            normalized.includes('failed to place crafting_table') ||
            normalized.includes('crafting_table')
        ) {
            return {
                reasonType: 'missing_or_unusable_crafting_table',
                repairCommands: ['!craftRecipe("crafting_table", 1)'],
                requirements,
            };
        }

        if (requirements.length) {
            return {
                reasonType: 'missing_craft_requirements',
                requirements,
            };
        }

        if (normalized.includes('water_bucket') || /\bmissing bucket\b/.test(normalized) || /\bbucket missing\b/.test(normalized)) {
            return {
                reasonType: 'missing_water_bucket',
                repairCommands: ['!runChain("craft a water bucket")'],
                requirements,
            };
        }

        if (
            normalized.includes('maxrepairattempts exceeded') ||
            normalized.includes('max repair attempts') ||
            normalized.includes('path not found') ||
            normalized.includes('pathfinding') ||
            normalized.includes('took too long') ||
            normalized.includes('timeout') ||
            normalized.includes('timed out') ||
            normalized.includes('no output')
        ) {
            return {
                reasonType: 'pathfinding_or_runtime_failure',
                retryOnce: true,
                requirements,
            };
        }

        return {
            reasonType: 'unknown_failure',
            requirements,
        };
    }

    recordFailureContextForVisualizer(context = {}, decoded = {}) {
        try {
            const file = path.join(this.agentDir, 'failure_contexts.json');
            const current = existsSync(file)
                ? JSON.parse(readFileSync(file, 'utf8'))
                : { version: 1, contexts: [] };
            const contexts = Array.isArray(current.contexts) ? current.contexts : [];
            const record = {
                timestamp: nowIso(),
                chain_id: context.chain_id,
                chain_name: context.chain_name,
                failed_node: context.failed_node,
                failed_command: context.failed_command,
                raw_reason: cleanLogText(context.raw_reason),
                reason_type: decoded.reasonType || 'unknown_failure',
                source_node_id: context.source_node_id,
                inventory_snapshot: context.inventory_snapshot || {},
                bot_position: context.bot_position || null,
                recent_outputs: context.recent_outputs || [],
            };
            writeFileSync(file, JSON.stringify({
                version: 1,
                contexts: [record, ...contexts].slice(0, 25),
            }, null, 2), 'utf8');
        } catch (error) {
            console.warn(`Failed to record failure context for visualizer: ${error.message}`);
        }
    }

    async runFailureRepairCommands(decoded, logger, lines = []) {
        const commands = [...(decoded.repairCommands || [])];
        if (decoded.reasonType === 'missing_craft_requirements') {
            for (const requirement of decoded.requirements || []) {
                const current_count = this.getInventoryCount(requirement.item);
                const needed = Math.max(0, requirement.count - current_count);
                if (needed <= 0) {
                    continue;
                }
                const command = await this.getCraftRequirementRepairCommand(requirement.item, needed);
                if (!command) {
                    return {
                        repaired: false,
                        reason: `missing ingredient ${requirement.item} has no repair path`,
                    };
                }
                commands.push(command);
            }
        }

        if (!commands.length) {
            return {
                repaired: false,
                reason: `no deterministic repair command for ${decoded.reasonType}`,
            };
        }

        for (const command of commands) {
            const targetLabel = command.startsWith('!runChain(')
                ? command.replace(/^!runChain\("?|"?\)$/g, '')
                : command.replace(/^!/, '').replace(/\(.*/, '');
            logger.append(`[CHAIN_SIGNAL] fired_blue_dotted_edge from="failure" to=${quoteLogValue(targetLabel)}`);
            const result = await this.executeChainCommand(-1, command, logger, lines);
            if (!result.feedbackSuccess) {
                return {
                    repaired: false,
                    reason: cleanLogText(result.feedback || `repair command failed: ${command}`),
                    failedCommand: command,
                };
            }
        }

        return {
            repaired: true,
            commands,
        };
    }

    returnPSignalAfterFailureRepair(context, logger) {
        if (!context?.entry || !context?.nodes?.length) {
            return null;
        }
        logger.append(`[FAILURE_NODE] repair complete, returning P-signal to chain=${quoteLogValue(context.chain_name)} source_node=${quoteLogValue(context.failed_node)}`);
        const scan = this.evaluateChainPSignal(
            context.entry,
            context.nodes,
            logger,
            context.instructionNode || context.nodes[0],
            context.defaultStartNode || context.nodes[1] || null,
        );
        return scan || {
            complete: false,
            startNode: context.sourceNode,
            reason: 'no p_signal scan available after repair',
        };
    }

    async executeFailureNode(logger, context = null, options = {}) {
        if (!context) {
            logger.append('[CHAIN_OUTPUT] "failed"');
            this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, 'failed');
            return {
                state: CHAIN_NODE_STATES.FAIL,
                reason: 'failed',
            };
        }

        const decoded = this.decodeFailureContext(context);
        this.recordFailureContextForVisualizer(context, decoded);
        logger.append(`[FAILURE_NODE] received failure from=${quoteLogValue(context.failed_node)} chain=${quoteLogValue(context.chain_name)}`);
        logger.append(`[FAILURE_NODE] reason_type=${quoteLogValue(decoded.reasonType)}`);
        if (decoded.requirements?.length) {
            logger.append(`[FAILURE_NODE] missing_requirements=${quoteLogValue(decoded.requirements.map(req => `${req.item}:${req.count}`).join(', '))}`);
        }

        if (decoded.reasonType === 'pathfinding_or_runtime_failure') {
            logger.append(`[FAILURE_NODE] feedback_packet=${quoteLogValue(JSON.stringify({
                failed_node: context.failed_node,
                failed_command: context.failed_command,
                reason: context.raw_reason,
                bot_position: context.bot_position,
            }))}`);
            this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, 'pathfinding_or_runtime_failure has no deterministic repair in v1');
            return {
                state: CHAIN_NODE_STATES.FAIL,
                reason: 'pathfinding_or_runtime_failure has no deterministic repair in v1',
                decoded,
            };
        }

        if (decoded.reasonType === 'unknown_failure') {
            logger.append('[CHAIN_OUTPUT] "failed"');
            this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, 'unknown failure reason');
            return {
                state: CHAIN_NODE_STATES.FAIL,
                reason: 'unknown failure reason',
                decoded,
            };
        }

        const repair = await this.runFailureRepairCommands(decoded, logger, options.lines || []);
        if (!repair.repaired) {
            this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, repair.reason || 'deterministic repair failed');
            return {
                state: CHAIN_NODE_STATES.FAIL,
                reason: repair.reason || 'deterministic repair failed',
                failedCommand: repair.failedCommand,
                decoded,
            };
        }

        const scan = this.returnPSignalAfterFailureRepair(context, logger);
        if (scan?.complete || !scan?.startNode) {
            this.appendNodeState(logger, CHAIN_NODE_STATES.SUCCESS, 'failure repair satisfied source chain');
            return {
                state: 'REPAIRED',
                complete: true,
                reason: 'failure repair satisfied source chain',
                decoded,
                scan,
            };
        }
        this.appendNodeState(logger, CHAIN_NODE_STATES.REPAIR, `failure repair complete; resume at ${scan.startNode.label}`);
        return {
            state: 'REPAIRED',
            startNode: scan.startNode,
            reason: `failure repair complete; resume at ${scan.startNode.label}`,
            decoded,
            scan,
        };
    }

    verifyChainSatisfiedByPSignal(chainName, logger) {
        const resolved = this.resolveChainEntry(chainName);
        if (!resolved.entry) {
            logger.append(`[CHAIN_VERIFY_BY_P_SIGNAL] chain=${quoteLogValue(chainName)}`);
            return {
                satisfied: false,
                reason: resolved.message || `No chain matched "${chainName}".`,
            };
        }

        const entry = resolved.entry;
        const nodes = this.buildEntryChainNodes(entry);
        const instructionNode = nodes[0] || {
            label: entry.instruction,
            type: 'instruction',
            order: 0,
        };
        const defaultStartNode = this.nextChainNode(nodes, 0);
        logger.append(`[CHAIN_VERIFY_BY_P_SIGNAL] chain=${quoteLogValue(entry.instruction)}`);
        const scan = this.evaluateChainPSignal(entry, nodes, logger, instructionNode, defaultStartNode, {
            verification: true,
            emitSignalIn: false,
        });
        if (!scan) {
            return {
                satisfied: false,
                reason: `p_signal verifier could not scan ${entry.instruction}`,
            };
        }
        return {
            satisfied: scan.complete || !scan.startNode,
            reason: scan.complete || !scan.startNode
                ? `p_signal verifier says ${entry.instruction} satisfied`
                : 'p_signal verifier still requires action',
            startNode: scan.startNode,
            scan,
        };
    }

    async executeInventoryPrerequisiteNode(node, index, logger, lines, itemName, chainName) {
        const command = node.raw_command || `!runChain("${chainName}")`;
        const result = await this.executeChainCommand(index, command, logger, lines);
        const verification = this.verifyChainSatisfiedByPSignal(chainName, logger);
        if (verification.satisfied) {
            this.appendNodeState(logger, CHAIN_NODE_STATES.SUCCESS, `p_signal verifier says ${chainName} satisfied`);
            return this.lavaAnchorSuccess(`p_signal verifier says ${chainName} satisfied`);
        }

        const reason = result.feedbackSuccess
            ? 'p_signal verifier still requires action'
            : cleanLogText(result.feedback || `failed to acquire ${itemName}`);
        this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, reason);
        return this.lavaAnchorFail(reason, command);
    }

    async executeLavaAnchorInternalNode(node, index, logger, lines) {
        const context = this.getChainContext();
        const ignored = context.portal_anchor_ignored_lava;
        const bot = this.agent.bot;
        const skill = node.internal_skill;

        if (skill === 'failure.output_failed') {
            return this.executeFailureNode(logger);
        }

        if (skill === 'construct_portal.acquire_water_bucket') {
            return this.executeInventoryPrerequisiteNode(node, index, logger, lines, 'water_bucket', 'acquire water bucket');
        }

        if (skill === 'construct_portal.acquire_flint_and_steel') {
            return this.executeInventoryPrerequisiteNode(node, index, logger, lines, 'flint_and_steel', 'acquire flint and steel');
        }

        if (skill === 'construct_portal.collect_dirt_scaffold') {
            return this.executeDirtScaffoldNode(node, index, logger, lines);
        }

        if (skill === 'flint_loop.craft_stone_shovel') {
            return this.executeInventoryPrerequisiteNode(node, index, logger, lines, 'stone_shovel', 'craft a stone shovel');
        }

        if (skill === 'flint_loop.collect_gravel_once') {
            return this.executeFlintCollectNode(node, index, logger, lines);
        }

        if (skill === 'flint_loop.verify_flint') {
            return this.evaluateFlintVerifierPSignal(node, logger);
        }

        if (skill === 'lava_anchor.search_lava') {
            context.portal_anchor_search_attempts = (context.portal_anchor_search_attempts || 0) + 1;
            if (context.portal_anchor_search_attempts > 4) {
                this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, 'max lava search attempts exceeded');
                return this.lavaAnchorFail('max lava search attempts exceeded', null, this.chainNodeId({ id: node.chain_id }, 'failure'));
            }

            const command = node.raw_command || '!searchForBlock("lava", 511)';
            const result = await this.executeChainCommand(index, command, logger, lines);
            const parsedCoord = parseFirstCoordinateTriple(result.feedback);
            const parsedIgnored = parsedCoord && this.isIgnoredLavaCoord(context, parsedCoord);
            let found = null;
            if (parsedCoord && parsedIgnored) {
                this.appendNodeState(logger, CHAIN_NODE_STATES.REPEAT, 'found ignored lava; searching/moving again');
            } else if (parsedCoord) {
                found = findLavaSurfaceBlock(bot, parsedCoord, { searchRange: 48, ignored });
                if (found && lavaCoordKey(found) !== lavaCoordKey(parsedCoord)) {
                    this.appendLavaDebug(logger, `[LAVA_POOL] search_result_surface_redirect from=${formatPin(parsedCoord)} to=${formatPin(found)}`);
                }
                if (!found) {
                    this.addIgnoredLavaCoords(context, [parsedCoord]);
                    this.appendNodeState(logger, CHAIN_NODE_STATES.REPEAT, 'found non-surface lava; searching/moving again');
                }
            }
            found ||= findLavaSurfaceBlock(bot, null, { searchRange: 48, ignored: context.portal_anchor_ignored_lava });
            if (!found) {
                const reason = parsedCoord
                    ? (parsedIgnored ? 'found ignored lava; searching/moving again' : 'found non-surface lava; searching/moving again')
                    : 'no surface source lava coordinate found';
                if (!parsedCoord) {
                    this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, reason);
                    return this.lavaAnchorFail(reason, command);
                }
                return {
                    state: CHAIN_NODE_STATES.REPEAT,
                    reason,
                    failedCommand: command,
                };
            }
            context.lava_pool_candidate = found;
            this.appendLavaDebug(logger, `[LAVA_POOL] found lava at=${formatPin(found)}`);
            this.appendNodeState(logger, CHAIN_NODE_STATES.SUCCESS, `found lava at=${formatPin(found)}`);
            return this.lavaAnchorSuccess(`found lava at=${formatPin(found)}`);
        }

        if (skill === 'lava_anchor.move_search_again') {
            const command = node.raw_command || '!moveAway(100)';
            const result = await this.executeChainCommand(index, command, logger, lines);
            if (!result.feedbackSuccess) {
                this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, cleanLogText(result.feedback || 'move/search repair failed'));
                return this.lavaAnchorFail(cleanLogText(result.feedback || 'move/search repair failed'), command);
            }
            context.lava_pool_candidate = null;
            this.appendNodeState(logger, CHAIN_NODE_STATES.SUCCESS, 'moved to search a new lava area');
            return this.lavaAnchorSuccess('moved to search a new lava area');
        }

        if (skill === 'lava_anchor.verify_lava_pool') {
            const candidate = context.lava_pool_candidate;
            const verification = verifyLavaPoolCandidate(bot, candidate);
            context.lava_pool_verification = verification;
            this.appendLavaDebug(logger, `[LAVA_POOL] neighbor_lava_count=${verification.neighborLavaCount}`);
            if (!verification.success) {
                if (candidate) {
                    this.addIgnoredLavaCoords(context, [candidate]);
                }
                this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, verification.reason);
                return this.lavaAnchorFail(verification.reason);
            }

            const lavaPool = floodFillLavaPool(bot, candidate, { maxBlocks: 512 });
            context.lava_pool_blocks = lavaPool;
            context.portal_anchor_scanned_pool_coords = lavaPool.map(lavaCoordKey).filter(Boolean);
            this.appendLavaDebug(logger, `[LAVA_POOL] flood_fill_start=${formatPin(candidate)}`);
            this.appendLavaDebug(logger, `[LAVA_POOL] flood_fill_count=${lavaPool.length}`);
            this.appendLavaDebug(logger, `[LAVA_POOL] lava_blocks=${formatLavaBlockList(lavaPool)}`);
            if (lavaPool.length < 4) {
                const ignoredCount = this.addIgnoredLavaCoords(context, lavaPool.length ? lavaPool : [candidate]);
                this.appendLavaDebug(logger, `[LAVA_POOL] ignored_lava_count=${ignoredCount}`);
                const reason = `flood_fill_count=${lavaPool.length} too small`;
                this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, reason);
                return this.lavaAnchorFail(reason);
            }

            const edgeLava = identifyEdgeLava(bot, lavaPool);
            context.edge_lava_blocks = edgeLava;
            this.appendLavaDebug(logger, `[LAVA_POOL] edge_lava_count=${edgeLava.length}`);
            const candidates = findFourEdgeLavaLineCandidates(bot, edgeLava);
            context.portal_anchor_candidates = candidates;
            const chosen = candidates.find(candidateLine => candidateLine.valid) || null;
            this.appendLavaCandidateDebug(logger, candidates, chosen);
            if (!chosen) {
                const ignoredCount = this.addIgnoredLavaCoords(context, lavaPool);
                this.appendLavaDebug(logger, `[LAVA_POOL] ignored_lava_count=${ignoredCount}`);
                const reason = 'no valid 4-edge-lava line in scanned pool';
                this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, reason);
                return this.lavaAnchorFail(reason);
            }

            context.portal_anchor_candidate = chosen;
            context.portal_anchor_direction = chosen.anchorDirection;
            context.portal_anchor_helper_direction = chosen.helperDirection;
            context.portal_anchor_pin = chosen.pin;
            context.portal_anchor_rot = chosen.rot;
            context.portal_safe_stand = chosen.safeStand || null;
            if (chosen.safeStand) {
                context.lava_pool_safe_position = chosen.safeStand;
            }
            this.appendNodeState(logger, CHAIN_NODE_STATES.SUCCESS, `valid lava pool anchor candidate pin=${chosen.pinText} rot=${chosen.rot}`);
            return this.lavaAnchorSuccess(`valid lava pool anchor candidate pin=${chosen.pinText} rot=${chosen.rot}`);
        }

        if (skill === 'lava_anchor.go_to_nearest_safe_block') {
            const safeStand = context.portal_safe_stand || context.lava_pool_safe_position || null;
            const safe = safeStand
                ? { feet: safeStand }
                : findNearestSafeStandPosition(bot, context.lava_pool_candidate, { range: 10 });
            if (!safe?.feet) {
                this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, 'no safe stand position near lava pool');
                return this.lavaAnchorFail('no safe stand position near lava pool');
            }
            context.lava_pool_safe_position = safe.feet;
            context.portal_safe_stand = safe.feet;
            this.appendLavaDebug(logger, `[LAVA_POOL] safe_stand=${formatPin(safe.feet)}`);
            const command = `!goToCoordinates(${safe.feet.x}, ${safe.feet.y}, ${safe.feet.z}, 1)`;
            const result = await this.executeChainCommand(index, command, logger, lines);
            if (!result.feedbackSuccess) {
                this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, cleanLogText(result.feedback || 'could not reach safe block'));
                return this.lavaAnchorFail(cleanLogText(result.feedback || 'could not reach safe block'), command);
            }
            this.appendNodeState(logger, CHAIN_NODE_STATES.SUCCESS, `reached safe stand coord ${formatPin(safe.feet)}`);
            return this.lavaAnchorSuccess(`reached safe stand coord ${formatPin(safe.feet)}`);
        }

        if (skill === 'lava_anchor.find_lava_surface_block') {
            const surface = findLavaSurfaceBlock(bot, context.lava_pool_candidate, {
                searchRange: 48,
                ignored,
            });
            if (!surface) {
                this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, 'no source lava surface block with air above');
                return this.lavaAnchorFail('no source lava surface block with air above');
            }
            context.lava_surface_block = surface;
            this.appendNodeState(logger, CHAIN_NODE_STATES.SUCCESS, `surface_lava=${formatPin(surface)}`);
            return this.lavaAnchorSuccess(`surface_lava=${formatPin(surface)}`);
        }

        if (skill === 'lava_anchor.flood_fill_lava_pool_map') {
            const lavaPool = floodFillLavaPool(bot, context.lava_surface_block, { maxBlocks: 512 });
            context.lava_pool_blocks = lavaPool;
            context.portal_anchor_scanned_pool_coords = lavaPool.map(lavaCoordKey).filter(Boolean);
            this.appendLavaDebug(logger, `[LAVA_POOL] flood_fill_start=${formatPin(context.lava_surface_block)}`);
            this.appendLavaDebug(logger, `[LAVA_POOL] flood_fill_count=${lavaPool.length}`);
            this.appendLavaDebug(logger, `[LAVA_POOL] lava_blocks=${formatLavaBlockList(lavaPool)}`);
            if (lavaPool.length < 4) {
                const ignoredCount = this.addIgnoredLavaCoords(context, lavaPool.length ? lavaPool : [context.lava_surface_block].filter(Boolean));
                this.appendLavaDebug(logger, `[LAVA_POOL] ignored_lava_count=${ignoredCount}`);
                this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, `flood_fill_count=${lavaPool.length} too small`);
                return this.lavaAnchorFail(`flood_fill_count=${lavaPool.length} too small`);
            }
            this.appendNodeState(logger, CHAIN_NODE_STATES.SUCCESS, `flood_fill_count=${lavaPool.length}`);
            return this.lavaAnchorSuccess(`flood_fill_count=${lavaPool.length}`);
        }

        if (skill === 'lava_anchor.identify_edge_lava') {
            const edgeLava = identifyEdgeLava(bot, context.lava_pool_blocks || []);
            context.edge_lava_blocks = edgeLava;
            this.appendLavaDebug(logger, `[LAVA_POOL] edge_lava_count=${edgeLava.length}`);
            if (edgeLava.length < 4) {
                this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, `edge_lava_count=${edgeLava.length} too small`);
                return this.lavaAnchorFail(`edge_lava_count=${edgeLava.length} too small`);
            }
            this.appendNodeState(logger, CHAIN_NODE_STATES.SUCCESS, `edge_lava_count=${edgeLava.length}`);
            return this.lavaAnchorSuccess(`edge_lava_count=${edgeLava.length}`);
        }

        if (skill === 'lava_anchor.find_4_consecutive_edge_lava_blocks') {
            const candidates = findFourEdgeLavaLineCandidates(bot, context.edge_lava_blocks || []);
            context.portal_anchor_candidates = candidates;
            const debug = formatLavaPoolAnchorDebug({
                foundLava: context.lava_pool_candidate,
                verification: context.lava_pool_verification,
                floodFillCount: context.lava_pool_blocks?.length || 0,
                edgeLavaCount: context.edge_lava_blocks?.length || 0,
                candidates,
                chosen: candidates.find(candidate => candidate.valid) || null,
            });
            this.appendLavaDebug(logger, debug);
            const chosen = candidates.find(candidate => candidate.valid);
            if (!chosen) {
                const ignoredCount = this.addIgnoredLavaCoords(context, context.lava_pool_blocks?.length ? context.lava_pool_blocks : [context.lava_pool_candidate].filter(Boolean));
                this.appendLavaDebug(logger, `[LAVA_POOL] ignored_lava_count=${ignoredCount}`);
                this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, 'no valid 4-edge-lava line in scanned pool');
                return this.lavaAnchorFail('no valid 4-edge-lava line in scanned pool');
            }
            context.portal_anchor_candidate = chosen;
            context.portal_anchor_direction = chosen.anchorDirection;
            context.portal_anchor_helper_direction = chosen.helperDirection;
            context.portal_anchor_pin = chosen.pin;
            context.portal_anchor_rot = chosen.rot;
            context.portal_safe_stand = chosen.safeStand || context.portal_safe_stand || null;
            if (context.portal_safe_stand) {
                context.lava_pool_safe_position = context.portal_safe_stand;
            }
            this.appendNodeState(logger, CHAIN_NODE_STATES.SUCCESS, `candidate_line=${chosen.lineText}`);
            return this.lavaAnchorSuccess(`candidate_line=${chosen.lineText}`);
        }

        if (skill === 'lava_anchor.compute_anchor_direction') {
            const direction = context.portal_anchor_candidate?.anchorDirection || null;
            if (!direction) {
                this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, 'missing anchor_direction');
                return this.lavaAnchorFail('missing anchor_direction');
            }
            context.portal_anchor_direction = direction;
            this.appendLavaDebug(logger, `[LAVA_POOL] anchor_direction=${direction}`);
            this.appendNodeState(logger, CHAIN_NODE_STATES.SUCCESS, `anchor_direction=${direction}`);
            return this.lavaAnchorSuccess(`anchor_direction=${direction}`);
        }

        if (skill === 'lava_anchor.compute_helper_direction') {
            const helper = context.portal_anchor_candidate?.helperDirection || null;
            if (!helper) {
                this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, 'missing helper_direction');
                return this.lavaAnchorFail('missing helper_direction');
            }
            context.portal_anchor_helper_direction = helper;
            this.appendLavaDebug(logger, `[LAVA_POOL] helper_direction=${helper}`);
            this.appendNodeState(logger, CHAIN_NODE_STATES.SUCCESS, `helper_direction=${helper}`);
            return this.lavaAnchorSuccess(`helper_direction=${helper}`);
        }

        if (skill === 'lava_anchor.choose_pin_lava') {
            const pin = context.portal_anchor_candidate?.pin || null;
            if (!pin) {
                this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, 'missing portal anchor pin');
                return this.lavaAnchorFail('missing portal anchor pin');
            }
            context.portal_anchor_pin = pin;
            this.appendLavaDebug(logger, `[LAVA_POOL] pin=${formatPin(pin)}`);
            this.appendNodeState(logger, CHAIN_NODE_STATES.SUCCESS, `pin=${formatPin(pin)}`);
            return this.lavaAnchorSuccess(`pin=${formatPin(pin)}`);
        }

        if (skill === 'lava_anchor.map_anchor_direction_to_rot') {
            const rot = context.portal_anchor_candidate?.rot;
            if (![0, 90, 180, 270].includes(rot)) {
                this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, 'missing portal anchor rot');
                return this.lavaAnchorFail('missing portal anchor rot');
            }
            context.portal_anchor_rot = rot;
            this.appendLavaDebug(logger, `[LAVA_POOL] rot=${rot}`);
            this.appendNodeState(logger, CHAIN_NODE_STATES.SUCCESS, `rot=${rot}`);
            return this.lavaAnchorSuccess(`rot=${rot}`);
        }

        if (skill === 'lava_anchor.store_portal_anchor_output') {
            const pin = context.portal_anchor_pin;
            const rot = context.portal_anchor_rot;
            if (!pin || ![0, 90, 180, 270].includes(rot)) {
                this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, 'portal_anchor_pin or portal_anchor_rot missing');
                return this.lavaAnchorFail('portal_anchor_pin or portal_anchor_rot missing');
            }
            this.agent.portal_lava_anchor = {
                pin,
                rot,
                anchorDirection: context.portal_anchor_direction,
                helperDirection: context.portal_anchor_helper_direction,
                safeStand: context.portal_safe_stand,
                line: context.portal_anchor_candidate?.line || [],
            };
            this.appendNodeState(logger, CHAIN_NODE_STATES.SUCCESS, `found portal lava anchor pin=${formatPin(pin)} rot=${rot} direction=${context.portal_anchor_direction}`);
            return this.lavaAnchorSuccess(`found portal lava anchor pin=${formatPin(pin)} rot=${rot}`);
        }

        const analysis = analyzeLavaPoolAnchor(bot, { start: context.lava_pool_candidate, searchRange: 48, ignored });
        this.appendLavaDebug(logger, formatLavaPoolAnchorDebug({
            foundLava: context.lava_pool_candidate,
            verification: context.lava_pool_verification,
            ...analysis,
        }));
        this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, `unknown internal lava-anchor skill ${skill}`);
        return this.lavaAnchorFail(`unknown internal lava-anchor skill ${skill}`);
    }

    async executeChainNode(node, index, nodes, requester, logger, lines) {
        if (node.internal_skill) {
            return this.executeLavaAnchorInternalNode(node, index, logger, lines);
        }

        const collect_macro = parseCollectMacroNode(node);
        if (collect_macro) {
            return this.executeCollectMacroNode(node, index, nodes, requester, logger, lines);
        }

        const craft_macro = parseCraftMacroNode(node);
        if (craft_macro) {
            return this.executeCraftMacroNode(node, index, nodes, requester, logger, lines);
        }

        const smelt_macro = parseSmeltMacroNode(node);
        if (smelt_macro) {
            return this.executeSmeltMacroNode(node, index, requester, logger, lines);
        }

        for (const raw_command of node.executable_commands) {
            const result = await this.executeStandardNodeCommand(node, index, nodes, requester, logger, lines, raw_command);
            if (result.state !== CHAIN_NODE_STATES.SUCCESS) {
                return result;
            }
        }

        return {
            state: CHAIN_NODE_STATES.SUCCESS,
            reason: 'all executable commands completed',
        };
    }

    normalizeRunChainOptions(options = {}) {
        if (typeof options === 'string') {
            const normalized = options.toLowerCase();
            return {
                verbose: /\bverbose\s*=\s*true\b|\bverbose\b/.test(normalized),
                mirrorToChat: !/\bmirror(?:_?to_?chat)?\s*=\s*false\b/.test(normalized),
            };
        }
        return {
            verbose: Boolean(options.verbose ?? settings.verbose_chain_logs),
            mirrorToChat: options.mirrorToChat ?? settings.mirror_chain_logs_to_chat !== false,
        };
    }

    async runChain(instruction_name, source_player = null, options = {}) {
        const resolved = this.resolveChainEntry(instruction_name);
        if (!resolved.entry) {
            return `[RUN_CHAIN] ${resolved.message}`;
        }

        const entry = resolved.entry;
        const nodes = this.buildEntryChainNodes(entry);
        const run_options = this.normalizeRunChainOptions(options);
        const requester = source_player || entry.source_player || CURRENT_SENDER_PLACEHOLDER;
        const previous_running_chain = this.agent.running_chain;
        const previous_chain_run = this.agent.activeChainRun;
        const previous_bot_chain_run_mode = Boolean(this.agent.bot?.chainRunMode);
        const previous_unstuck_on = this.agent.bot?.modes?.isOn?.('unstuck') ?? null;
        const logger = this.createChainRunLogger(entry, nodes, requester, run_options);
        const started_at_ms = Date.now();
        this.agent.running_chain = true;
        this.agent.activeChainRun = logger;
        if (this.agent.bot) {
            this.agent.bot.chainRunMode = true;
            if (!this.agent.bot.replayMode && this.agent.bot.modes?.setOn) {
                this.agent.bot.modes.setOn('unstuck', true);
            }
        }
        logger.appendVerbose(`[CHAIN_MODE] chainRunMode=true replayMode=${Boolean(this.agent.bot?.replayMode)} stuck_recovery=${this.agent.bot?.replayMode ? 'suppressed_by_replayMode' : 'allowed'}`);

        const lines = [
            `[RUN_CHAIN] chain=${entry.instruction}`,
            `[RUN_CHAIN] chain_id=${entry.id} traversal=replay_steps_order`,
            `[RUN_CHAIN] log=${logger.logPath}`,
        ];

        try {
            const max_transitions = Math.max(24, nodes.length * 8);
            let transition_count = 0;
            let node = nodes[0] || null;
            let p_scan_s_signal_node_id = null;
            let lava_anchor_context_reset = false;
            let flint_loop_context_reset = false;
            let failure_repair_count = 0;
            const uses_flint_loop = entry.id === FLINT_AND_STEEL_MEMORY_ID ||
                nodes.some(candidate => String(candidate.internal_skill || '').startsWith('flint_loop.'));
            while (node) {
                if (transition_count++ > max_transitions) {
                    const reason = 'max chain transitions exceeded';
                    lines.push(`[RUN_CHAIN] aborted at exception=${reason}`);
                    this.finishChainRunLog(logger, 'failure', started_at_ms, {
                        reason,
                        remaining: 'unknown',
                    });
                    return lines.join('\n');
                }

                const index = nodes.findIndex(candidate => candidate.id === node.id);
                const node_started_at = nowIso();
                lines.push(`[RUN_CHAIN] node=${node.label} type=${node.type}`);
                logger.append(`[CHAIN_NODE] ${quoteLogValue(node.label)}`);
                if (!lava_anchor_context_reset && entry.id === FIND_PORTAL_ANCHOR_MEMORY_ID) {
                    this.resetLavaAnchorContext(logger);
                    lava_anchor_context_reset = true;
                }
                if (!flint_loop_context_reset && uses_flint_loop) {
                    const maxAttempts = Math.max(
                        1,
                        ...nodes
                            .filter(candidate => String(candidate.internal_skill || '').startsWith('flint_loop.'))
                            .map(candidate => this.getNodeMaxAttempts(candidate, 40)),
                    );
                    this.resetFlintLoopContext(logger, maxAttempts);
                    flint_loop_context_reset = true;
                }
                logger.appendVerbose([
                    `[CHAIN_NODE] index=${index}`,
                    `id=${node.id}`,
                    `label=${quoteLogValue(node.label)}`,
                    `type=${node.type}`,
                    `executable=${Boolean(node.executable)}`,
                    `commands=${quoteLogValue((node.executable_commands || []).join(' ; ') || 'none')}`,
                    `start=${node_started_at}`,
                ].join(' '));

                if (!node.executable) {
                    if (node.expands_to?.length) {
                        lines.push(`[RUN_CHAIN] semantic node expands_to=${node.expands_to.join(',')}`);
                        this.appendNodeState(logger, CHAIN_NODE_STATES.SUCCESS, 'semantic node expands to executable children');
                        const default_next_node = this.nextChainNode(nodes, index);
                        let next_node = default_next_node;
                        this.appendChainSignal(logger, node, next_node);
                        if (node.order === 0) {
                            const p_scan_plan = this.evaluateChainPSignal(entry, nodes, logger, node, default_next_node);
                            if (p_scan_plan?.complete) {
                                this.appendNodeState(logger, CHAIN_NODE_STATES.SUCCESS, p_scan_plan.reason);
                                logger.appendVerbose(`[CHAIN_RESULT] index=${index} success=true result=p_scan_complete target=${quoteLogValue(p_scan_plan.target || 'unknown')} end=${nowIso()}`);
                                node = null;
                                continue;
                            }
                            if (p_scan_plan?.startNode) {
                                next_node = p_scan_plan.startNode;
                                p_scan_s_signal_node_id = next_node.id;
                            }
                        }
                        logger.appendVerbose(`[CHAIN_RESULT] index=${index} success=true result=semantic_expand expands_to=${quoteLogValue(node.expands_to.join(','))} end=${nowIso()}`);
                        node = next_node;
                        continue;
                    }
                    const remaining = this.getRemainingNodeLabels(nodes, index + 1);
                    const reason = node.non_executable_reason || 'non-executable leaf node';
                    lines.push(`[RUN_CHAIN] aborted at node=${node.label}`);
                    lines.push(`[RUN_CHAIN] reason=${reason}`);
                    lines.push(`[RUN_CHAIN] remaining=${remaining}`);
                    this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, reason);
                    const failure_node = this.failureChainNode(nodes, node);
                    this.appendFailureSignal(logger, node, failure_node);
                    if (failure_node) {
                        logger.append(`[CHAIN_NODE] ${quoteLogValue(failure_node.label)}`);
                        const failure_context = this.buildFailureContext(entry, nodes, node, { reason }, index);
                        const failure_result = failure_repair_count < 2
                            ? await this.executeFailureNode(logger, failure_context, { lines })
                            : await this.executeFailureNode(logger);
                        if (failure_result.state === 'REPAIRED') {
                            failure_repair_count += 1;
                            if (failure_result.complete) {
                                node = null;
                                continue;
                            }
                            if (failure_result.startNode) {
                                node = failure_result.startNode;
                                p_scan_s_signal_node_id = node.id;
                                continue;
                            }
                        }
                    }
                    logger.appendVerbose(`[CHAIN_RESULT] index=${index} success=false result=aborted reason=${quoteLogValue(reason)} end=${nowIso()}`);
                    this.finishChainRunLog(logger, 'failure', started_at_ms, {
                        failed_node: node.label,
                        reason,
                        remaining,
                    });
                    return lines.join('\n');
                }

                const p_signal_result = this.evaluateNodePSignal(node, logger);
                let node_result = null;
                if (p_signal_result.state === CHAIN_NODE_STATES.SUCCESS || p_signal_result.state === CHAIN_NODE_STATES.FAIL) {
                    node_result = p_signal_result;
                }
                else {
                    const modes = this.nodeSignalModes(node);
                    if (modes.includes('S') || p_signal_result.state === CHAIN_NODE_STATES.REQUIRES_ACTION) {
                        if (p_scan_s_signal_node_id === node.id) {
                            p_scan_s_signal_node_id = null;
                        } else {
                            this.appendSignalIn(logger, node, 'S');
                        }
                    }
                    node_result = await this.executeChainNode(node, index, nodes, requester, logger, lines);
                }
                lines.push(`[RUN_CHAIN] node_state=${node_result.state}`);

                if (node.type === 'failure' || node.label === 'failure') {
                    this.finishChainRunLog(logger, 'failure', started_at_ms, {
                        failed_node: node.label,
                        reason: node_result.reason || 'failed',
                    });
                    return lines.join('\n');
                }

                if (node_result.state !== CHAIN_NODE_STATES.SUCCESS) {
                    const failure_node = this.failureChainNode(nodes, node, node_result);
                    this.appendFailureSignal(logger, node, failure_node);
                    if (failure_node && failure_node.label !== 'failure') {
                        logger.appendVerbose(`[CHAIN_RESULT] index=${index} success=false result=red_edge_follow target=${quoteLogValue(failure_node.label)} reason=${quoteLogValue(node_result.reason || 'node did not reach SUCCESS')} end=${nowIso()}`);
                        node = failure_node;
                        continue;
                    }

                    const remaining = this.getRemainingNodeLabels(nodes, index + 1);
                    lines.push(`[RUN_CHAIN] aborted at node=${node.label}`);
                    if (node_result.failedCommand) {
                        lines.push(`[RUN_CHAIN] failed_command=${node_result.failedCommand}`);
                    }
                    lines.push(`[RUN_CHAIN] reason=${node_result.reason || 'node did not reach SUCCESS'}`);
                    lines.push(`[RUN_CHAIN] remaining=${remaining}`);
                    if (failure_node) {
                        logger.append(`[CHAIN_NODE] ${quoteLogValue(failure_node.label)}`);
                        const failure_context = this.buildFailureContext(entry, nodes, node, node_result, index);
                        const failure_result = failure_repair_count < 2
                            ? await this.executeFailureNode(logger, failure_context, { lines })
                            : await this.executeFailureNode(logger);
                        if (failure_result.state === 'REPAIRED') {
                            failure_repair_count += 1;
                            if (failure_result.complete) {
                                node = null;
                                continue;
                            }
                            if (failure_result.startNode) {
                                node = failure_result.startNode;
                                p_scan_s_signal_node_id = node.id;
                                continue;
                            }
                        }
                    }
                    entry.last_score = null;
                    entry.updated_at = nowIso();
                    this.save();
                    this.finishChainRunLog(logger, 'failure', started_at_ms, {
                        failed_node: node.label,
                        failed_command: node_result.failedCommand,
                        reason: node_result.reason || 'node did not reach SUCCESS',
                        remaining,
                    });
                    return lines.join('\n');
                }

                const next_node = this.nextChainNode(nodes, index);
                this.appendChainSignal(logger, node, next_node);
                logger.appendVerbose(`[CHAIN_RESULT] index=${index} success=true result=node_complete end=${nowIso()}`);
                node = next_node;
            }
        } catch (error) {
            const reason = error?.message || String(error);
            lines.push(`[RUN_CHAIN] aborted at exception=${reason}`);
            this.finishChainRunLog(logger, 'failure', started_at_ms, {
                reason,
                remaining: 'unknown',
            });
            return lines.join('\n');
        } finally {
            this.agent.running_chain = previous_running_chain;
            this.agent.activeChainRun = previous_chain_run;
            if (this.agent.bot) {
                this.agent.bot.chainRunMode = previous_bot_chain_run_mode;
                if (previous_unstuck_on != null && !this.agent.bot.replayMode && this.agent.bot.modes?.setOn) {
                    this.agent.bot.modes.setOn('unstuck', previous_unstuck_on);
                }
            }
        }

        entry.replay_count = (entry.replay_count || 0) + 1;
        entry.updated_at = nowIso();
        this.save();
        this.finishChainRunLog(logger, 'success', started_at_ms, {
            remaining: 'none',
        });
        lines.push(`[RUN_CHAIN] complete chain=${entry.instruction}`);
        return lines.join('\n');
    }

    deleteChain(instruction_name, confirm_option = '') {
        const resolved = this.resolveChainEntry(instruction_name);
        if (!resolved.entry) {
            return `[DELETE_CHAIN] ${resolved.message}`;
        }

        const entry = resolved.entry;
        const confirmed = String(confirm_option || '')
            .toLowerCase()
            .trim()
            .replace(/^--/, '') === 'confirm=true'
            || String(confirm_option || '').toLowerCase().trim() === 'true'
            || String(confirm_option || '').toLowerCase().trim() === 'confirm';
        const nodes = this.buildEntryChainNodes(entry);
        const lines = [
            `[DELETE_CHAIN] ${confirmed ? 'deleting' : 'preview'} instruction ${entry.instruction}`,
            `[DELETE_CHAIN] chain_id=${entry.id}`,
        ];

        for (const node of nodes) {
            if (node.type === 'instruction') {
                lines.push(`[DELETE_CHAIN] ${confirmed ? 'removed' : 'would remove'} instruction node ${node.id}`);
                continue;
            }
            if (node.shared) {
                lines.push(`[DELETE_CHAIN] preserved shared node ${node.label} because also used by ${node.shared_with.join(',')}`);
                lines.push(`[DELETE_CHAIN] ${confirmed ? 'removed' : 'would remove'} edge ${entry.id} -> ${node.visual_node_id}`);
            }
            else {
                lines.push(`[DELETE_CHAIN] ${confirmed ? 'removed' : 'would remove'} private node ${node.label}`);
            }
        }

        for (const connection_id of entry.connections || []) {
            const shared_with = this.entries
                .filter(other => other.id !== entry.id && (other.connections || []).includes(connection_id))
                .map(other => other.id || other.instruction)
                .sort();
            if (shared_with.length) {
                lines.push(`[DELETE_CHAIN] preserved shared node ${connection_id} because also used by ${shared_with.join(',')}`);
                lines.push(`[DELETE_CHAIN] ${confirmed ? 'removed' : 'would remove'} edge ${entry.id} -> ${connection_id}`);
            }
            else {
                lines.push(`[DELETE_CHAIN] ${confirmed ? 'removed' : 'would remove'} private semantic node ${connection_id}`);
            }
        }

        if (!confirmed) {
            lines.push('[DELETE_CHAIN] dry-run only; rerun with "confirm=true" to mutate memory.');
            return lines.join('\n');
        }

        this.entries = this.entries.filter(candidate => candidate.id !== entry.id);
        this.save();
        lines.push(`[DELETE_CHAIN] complete deleted=${entry.id}`);
        return lines.join('\n');
    }

    getNeuron(neuron_id) {
        return this.neurons.find(neuron => neuron.id === neuron_id) || null;
    }

    itemNeedsCraftingTable(item_name) {
        try {
            return !!this.helpers.itemRequiresCraftingTable?.(item_name);
        } catch {
            return false;
        }
    }

    getInventorySnapshot() {
        try {
            return { ...(this.helpers.getInventoryCounts?.(this.agent.bot) || {}) };
        } catch {
            return {};
        }
    }

    getPreferredLogType(source_entry) {
        for (const step of source_entry?.replay_steps || []) {
            const searched_block = parseSearchedBlock(step);
            const collected_block = parseCollectedBlock(step);
            const block_name = searched_block || collected_block;
            if (block_name?.endsWith('_log')) {
                return block_name;
            }
        }
        return 'oak_log';
    }

    selectSourceBlock(item_name, source_entry) {
        let sources = [];
        try {
            sources = this.helpers.getItemBlockSources?.(item_name) || [];
        } catch {
            sources = [];
        }

        if (SOURCE_BLOCK_OVERRIDES[item_name] && sources.includes(SOURCE_BLOCK_OVERRIDES[item_name])) {
            return SOURCE_BLOCK_OVERRIDES[item_name];
        }

        if (item_name.endsWith('_log')) {
            const preferred_log = this.getPreferredLogType(source_entry);
            if (sources.includes(preferred_log)) {
                return preferred_log;
            }
        }

        if (sources.includes(item_name)) {
            return item_name;
        }

        return sources[0] || null;
    }

    computeGatherCount(item_name, source_block, missing_count, source_entry, target_item) {
        let gather_count = missing_count;
        const target_family = this.getItemFamily(target_item);
        const entry_connections = new Set(source_entry?.connections || []);

        if (
            source_block?.endsWith('_log') &&
            TOOL_FAMILIES.has(target_family) &&
            entry_connections.has('motif:crafting_table') &&
            entry_connections.has('motif:stick_support')
        ) {
            gather_count += 1;
        }

        return gather_count;
    }

    addSearchAndCollect(source_block, count, commands) {
        commands.push(`!searchForBlock("${source_block}", 511)`);
        commands.push(`!collectBlocks("${source_block}", ${count})`);
    }

    planProduction(item_name, needed_count, context) {
        if (needed_count <= 0) {
            return true;
        }

        const available = context.inventory[item_name] || 0;
        if (available >= needed_count) {
            return true;
        }

        const missing_count = needed_count - available;
        if (context.visiting.has(item_name)) {
            return false;
        }
        context.visiting.add(item_name);

        try {
            const recipes = this.helpers.getItemCraftingRecipes?.(item_name) || null;
            if (recipes?.length) {
                const [ingredients, result] = recipes[0];
                const crafted_per_recipe = result?.craftedCount || 1;
                const craft_times = Math.ceil(missing_count / crafted_per_recipe);

                if (item_name !== 'crafting_table' && this.itemNeedsCraftingTable(item_name) && (context.inventory.crafting_table || 0) < 1) {
                    if (!this.planProduction('crafting_table', 1, context)) {
                        return false;
                    }
                }

                for (const [ingredient_name, ingredient_count] of Object.entries(ingredients)) {
                    if (!this.planConsumption(ingredient_name, ingredient_count * craft_times, context)) {
                        return false;
                    }
                }

                context.commands.push(`!craftRecipe("${item_name}", ${craft_times})`);
                context.inventory[item_name] = (context.inventory[item_name] || 0) + (crafted_per_recipe * craft_times);
                return true;
            }

            const source_block = this.selectSourceBlock(item_name, context.source_entry);
            if (!source_block) {
                return false;
            }

            const required_tool = this.helpers.getBlockTool?.(source_block);
            if (required_tool && (context.inventory[required_tool] || 0) < 1 && required_tool !== item_name) {
                if (!this.planProduction(required_tool, 1, context)) {
                    return false;
                }
            }

            const gather_count = this.computeGatherCount(
                item_name,
                source_block,
                missing_count,
                context.source_entry,
                context.target_item,
            );
            this.addSearchAndCollect(source_block, gather_count, context.commands);
            context.inventory[item_name] = (context.inventory[item_name] || 0) + gather_count;
            return true;
        } finally {
            context.visiting.delete(item_name);
        }
    }

    planConsumption(item_name, needed_count, context) {
        if (needed_count <= 0) {
            return true;
        }

        const available = context.inventory[item_name] || 0;
        if (available < needed_count) {
            context.inventory[item_name] = 0;
            if (!this.planProduction(item_name, needed_count - available, context)) {
                return false;
            }
        }

        context.inventory[item_name] = (context.inventory[item_name] || 0) - needed_count;
        return true;
    }

    buildConnectedReplay(match_entry, target_item) {
        const source_item = match_entry.target_item;
        const source_family = this.getItemFamily(source_item);
        const target_family = this.getItemFamily(target_item);
        if (!source_item || !target_item || source_item === target_item || source_family !== target_family || !source_family) {
            return null;
        }

        const family_neuron_id = `family:${target_family}`;
        if (!(match_entry.connections || []).includes(family_neuron_id)) {
            return null;
        }

        const context = {
            inventory: this.getInventorySnapshot(),
            commands: [],
            visiting: new Set(),
            source_entry: match_entry,
            target_item,
        };

        if (!this.planProduction(target_item, 1, context)) {
            return null;
        }

        if ((match_entry.connections || []).includes('motif:handoff_requester')) {
            context.commands.push(`!givePlayer("${CURRENT_SENDER_PLACEHOLDER}", "${target_item}", 1)`);
        }

        return {
            id: `connected:${match_entry.id}:${target_item}`,
            kind: 'connected',
            neuron_id: family_neuron_id,
            replay_steps: context.commands,
            target_item,
        };
    }

    getSemanticAnchorWeight(connection_id) {
        if (!connection_id) {
            return 0;
        }
        if (connection_id.startsWith('item:')) {
            return 1.65;
        }
        if (connection_id.startsWith('family:')) {
            return 1.34;
        }
        if (connection_id.startsWith('material:')) {
            return 1.18;
        }
        if (connection_id === 'concept:get_weapon' || connection_id === 'concept:get_tool') {
            return 1.16;
        }
        if (connection_id === 'concept:get_item') {
            return 1.06;
        }
        if (connection_id === 'concept:handoff_item') {
            return 0.98;
        }
        if (connection_id.startsWith('concept:gather_')) {
            return 0.88;
        }
        if (connection_id === 'concept:craft_item') {
            return 0.92;
        }
        if (connection_id.startsWith('concept:')) {
            return 1.08;
        }
        return 0.74;
    }

    getSemanticSpreadDecay(source_id, connection_id) {
        if (!source_id || !connection_id) {
            return 0;
        }
        if (source_id.startsWith('concept:') && connection_id.startsWith('concept:')) {
            return 0.56;
        }
        if (connection_id.startsWith('family:') || connection_id.startsWith('material:')) {
            return 0.48;
        }
        if (connection_id.startsWith('item:')) {
            return 0.38;
        }
        if (connection_id.startsWith('motif:') || connection_id.startsWith('workflow:')) {
            return 0.34;
        }
        return 0.28;
    }

    buildInstructionSemanticActivation(instruction, requested_item) {
        const direct_map = new Map();
        const direct_concepts = buildInstructionSemanticConcepts({
            instruction,
            targetItem: requested_item,
        });
        const add_direct = (connection_id, weight = null) => {
            if (!connection_id) {
                return;
            }
            const normalized_weight = weight ?? this.getSemanticAnchorWeight(connection_id);
            if (normalized_weight <= 0) {
                return;
            }
            const existing = direct_map.get(connection_id) || 0;
            if (normalized_weight > existing) {
                direct_map.set(connection_id, normalized_weight);
            }
        };

        direct_concepts.forEach((concept_id) => add_direct(concept_id));
        direct_concepts.forEach((concept_id) => {
            const raw_value = concept_id.replace(/^concept:/, '');
            if (TOOL_FAMILIES.has(raw_value)) {
                add_direct(`family:${raw_value}`, 1.12);
            }
            if (['wood', 'stone', 'iron'].includes(raw_value)) {
                add_direct(`material:${raw_value}`, 1.04);
            }
        });
        if (requested_item) {
            add_direct(`item:${requested_item}`);
        }

        const family = this.getItemFamily(requested_item);
        if (family) {
            add_direct(`family:${family}`);
        }

        const material = this.getMaterialTag(requested_item);
        if (material) {
            add_direct(`material:${material}`);
        }

        const activation_map = new Map(direct_map);
        const neuron_map = new Map(this.neurons.map((neuron) => [neuron.id, neuron]));
        for (const [connection_id, weight] of direct_map.entries()) {
            const neuron = neuron_map.get(connection_id);
            if (!neuron) {
                continue;
            }

            for (const neighbor_id of neuron.connections || []) {
                const propagated = Number((weight * this.getSemanticSpreadDecay(connection_id, neighbor_id)).toFixed(4));
                if (propagated < 0.16) {
                    continue;
                }
                const existing = activation_map.get(neighbor_id) || 0;
                if (propagated > existing) {
                    activation_map.set(neighbor_id, propagated);
                }
            }
        }

        return {
            direct_map,
            activation_map,
            direct_concepts,
        };
    }

    scoreSemanticActivation(entry, activation_state) {
        const entry_connections = new Set(entry.connections || []);
        if (!entry_connections.size || !activation_state?.direct_map?.size) {
            return {
                semantic_score: 0,
                direct_semantic_score: 0,
                spread_semantic_score: 0,
                semantic_direct_hits: [],
                semantic_hits: [],
            };
        }

        let direct_total = 0;
        let direct_hits_total = 0;
        const semantic_direct_hits = [];
        for (const [connection_id, weight] of activation_state.direct_map.entries()) {
            direct_total += weight;
            if (!entry_connections.has(connection_id)) {
                continue;
            }
            direct_hits_total += weight;
            semantic_direct_hits.push(connection_id);
        }

        let spread_total = 0;
        let spread_hits_total = 0;
        const semantic_hits = new Set(semantic_direct_hits);
        for (const [connection_id, weight] of activation_state.activation_map.entries()) {
            if (activation_state.direct_map.has(connection_id)) {
                continue;
            }
            spread_total += weight;
            if (!entry_connections.has(connection_id)) {
                continue;
            }
            spread_hits_total += weight;
            semantic_hits.add(connection_id);
        }

        const direct_semantic_score = direct_total > 0 ? direct_hits_total / direct_total : 0;
        const spread_semantic_score = spread_total > 0 ? spread_hits_total / spread_total : 0;
        const semantic_score = Math.min(1, (direct_semantic_score * 0.78) + (spread_semantic_score * 0.22));

        return {
            semantic_score: Number(semantic_score.toFixed(4)),
            direct_semantic_score: Number(direct_semantic_score.toFixed(4)),
            spread_semantic_score: Number(spread_semantic_score.toFixed(4)),
            semantic_direct_hits: semantic_direct_hits.sort(),
            semantic_hits: Array.from(semantic_hits).sort(),
        };
    }

    async getBestMatch(instruction) {
        if (!settings.enable_task_memory || this.entries.length === 0) {
            return null;
        }

        const requested_item = this.extractTargetItem(instruction);
        const semantic_activation = this.buildInstructionSemanticActivation(instruction, requested_item);
        const query_embedding = await this.embedText(instruction);
        const build_candidate = (entry, embedding_score = null) => {
            const lexical_targets = [
                entry.instruction,
                String(entry.goal || '').replaceAll('_', ' '),
                String(entry.id || '').replace(/[-_]+/g, ' '),
                ...(Array.isArray(entry.aliases) ? entry.aliases : []),
            ].filter(Boolean);
            const exact_lexical_match = lexical_targets.some(target =>
                normalizeInstructionLookup(target) === normalizeInstructionLookup(instruction)
            );
            const word_overlap_score = Math.max(
                0,
                ...lexical_targets.map(target => wordOverlapScore(instruction, target)),
            );
            const reuse = this.getFamilyReuseContext(entry, requested_item);
            const semantic = this.scoreSemanticActivation(entry, semantic_activation);
            const base_score = Number.isFinite(embedding_score)
                ? Math.max(embedding_score, word_overlap_score)
                : word_overlap_score;
            const semantic_weighted_score = semantic.semantic_score > 0
                ? semantic.semantic_score + (semantic.direct_semantic_score * 0.14)
                : 0;
            const dominant_score = Math.max(base_score, semantic_weighted_score);
            const method = semantic.semantic_score >= (base_score + 0.04)
                ? 'semantic_activation'
                : Number.isFinite(embedding_score)
                    ? 'embedding'
                    : 'word_overlap';
            return {
                entry,
                score: dominant_score + reuse.family_bonus + (exact_lexical_match ? 2 : 0),
                method: exact_lexical_match ? 'exact_lexical' : method,
                embedding_score,
                word_overlap_score,
                exact_lexical_match,
                base_lexical_score: base_score,
                semantic_query_concepts: semantic_activation.direct_concepts,
                ...semantic,
                ...reuse,
            };
        };
        const compare_candidates = (left, right) => {
            if (right.score !== left.score) {
                return right.score - left.score;
            }
            if (right.word_overlap_score !== left.word_overlap_score) {
                return right.word_overlap_score - left.word_overlap_score;
            }
            if (right.base_lexical_score !== left.base_lexical_score) {
                return right.base_lexical_score - left.base_lexical_score;
            }
            const left_time = Date.parse(left.entry.updated_at || left.entry.created_at || '') || 0;
            const right_time = Date.parse(right.entry.updated_at || right.entry.created_at || '') || 0;
            return right_time - left_time;
        };

        if (query_embedding) {
            const changed = await this.ensureEmbeddings();
            if (changed) {
                this.save();
            }

            const embedding_candidates = this.entries
                .filter(entry => Array.isArray(entry.instruction_embedding) && entry.instruction_embedding.length > 0)
                .map(entry => build_candidate(entry, cosineSimilarity(query_embedding, entry.instruction_embedding)))
                .sort(compare_candidates);

            if (embedding_candidates.length > 0) {
                return embedding_candidates[0];
            }
        }

        const overlap_candidates = this.entries
            .map(entry => build_candidate(entry))
            .sort(compare_candidates);

        return overlap_candidates[0] || null;
    }

    isStrongEnoughMatch(match) {
        if (!match) {
            return false;
        }

        const embedding_score = Number.isFinite(match.embedding_score) ? match.embedding_score : null;
        const overlap_score = Number.isFinite(match.word_overlap_score) ? match.word_overlap_score : null;
        const semantic_score = Number.isFinite(match.semantic_score) ? match.semantic_score : 0;

        if (embedding_score != null && embedding_score >= settings.task_memory_similarity_threshold) {
            return true;
        }
        if (overlap_score != null && overlap_score >= settings.task_memory_word_overlap_threshold) {
            return true;
        }
        if (semantic_score >= 0.62 && (match.semantic_direct_hits || []).length >= 2) {
            return true;
        }

        if (match.family_match) {
            if (
                embedding_score != null &&
                (embedding_score + (match.family_bonus || 0)) >= settings.task_memory_similarity_threshold
            ) {
                return true;
            }
            if (
                overlap_score != null &&
                (overlap_score + (match.family_bonus || 0)) >= settings.task_memory_word_overlap_threshold
            ) {
                return true;
            }
            if (semantic_score >= 0.5 && (match.semantic_hits || []).length >= 3) {
                return true;
            }
        }

        return false;
    }

    buildReplayPlan(match, instruction) {
        const requested_item = this.extractTargetItem(instruction);
        let replay_plan = null;
        if (requested_item) {
            const connected = this.buildConnectedReplay(match.entry, requested_item);
            if (connected) {
                replay_plan = connected;
            }
        }
        if (!replay_plan) {
            replay_plan = {
                id: match.entry.id,
                kind: 'episodic',
                replay_steps: match.entry.replay_steps,
                target_item: match.entry.target_item,
            };
        }

        const coordinate_transform = this.applyInstructionCoordinateTransform(
            match.entry,
            replay_plan.replay_steps,
            instruction,
        );
        return {
            ...replay_plan,
            replay_steps: coordinate_transform.replay_steps,
            coordinate_anchor: coordinate_transform.coordinate_anchor,
            requested_anchor: coordinate_transform.requested_anchor,
            coordinate_delta: coordinate_transform.coordinate_delta,
        };
    }

    async tryReplay(source_player, instruction) {
        if (!settings.enable_task_memory) {
            return { matched: false, used_command: false, completed: false };
        }

        const match = await this.getBestMatch(instruction);
        if (!this.isStrongEnoughMatch(match)) {
            return { matched: false, used_command: false, completed: false };
        }

        const replay_plan = this.buildReplayPlan(match, instruction);
        const score_display = Number.isFinite(match.score) ? match.score.toFixed(3) : 'n/a';
        const score_note = match.family_match && match.family_bonus
            ? ` (family bonus ${match.family_bonus.toFixed(3)})`
            : '';
        const semantic_note = match.semantic_score
            ? `, semantic ${match.semantic_score.toFixed(3)}`
            : '';
        const replay_label = replay_plan.kind === 'connected'
            ? `[TaskMemory] Replaying connected memory from ${match.entry.id} through ${replay_plan.neuron_id} using ${match.method} with score ${score_display}${score_note}${semantic_note}.`
            : `[TaskMemory] Replaying ${match.entry.id} using ${match.method} with score ${score_display}${score_note}${semantic_note}.`;
        const coordinate_note = replay_plan.coordinate_delta && !isZeroCoordinate(replay_plan.coordinate_delta)
            ? ` Applying coordinate offset (${replay_plan.coordinate_delta.x}, ${replay_plan.coordinate_delta.y}, ${replay_plan.coordinate_delta.z}) from (${replay_plan.coordinate_anchor.x}, ${replay_plan.coordinate_anchor.y}, ${replay_plan.coordinate_anchor.z}) to (${replay_plan.requested_anchor.x}, ${replay_plan.requested_anchor.y}, ${replay_plan.requested_anchor.z}).`
            : '';
        await this.agent.history.add('system', replay_label + coordinate_note);

        const unstuck_was_on = this.agent.bot?.modes?.isOn?.('unstuck') ?? null;
        if (unstuck_was_on) {
            this.agent.bot.modes.setOn('unstuck', false);
        }

        try {
            for (const replay_step of replay_plan.replay_steps) {
                const command = this.substituteReplayStep(replay_step, source_player);
                await this.agent.history.add(this.agent.name, command);

                let feedback = '';
                try {
                    feedback = await this.executor(this.agent, command);
                } catch (error) {
                    feedback = `Error executing replay step ${command}: ${error.message}`;
                }
                if (feedback) {
                    await this.agent.history.add('system', feedback);
                }

                if (!this.isSuccessfulFeedback(feedback)) {
                    match.entry.last_score = match.score;
                    match.entry.updated_at = nowIso();
                    this.save();
                    await this.agent.history.add(
                        'system',
                        `[TaskMemory] Replay failed at ${command}. Falling back to normal reasoning.`,
                    );
                    return { matched: true, used_command: true, completed: false, entry: match.entry };
                }
            }
        } finally {
            if (unstuck_was_on) {
                this.agent.bot.modes.setOn('unstuck', true);
            }
        }

        match.entry.replay_count += 1;
        match.entry.last_score = match.score;
        match.entry.updated_at = nowIso();
        this.save();
        await this.agent.history.add(
            'system',
            replay_plan.kind === 'connected'
                ? `[TaskMemory] Connected replay of ${replay_plan.id} completed successfully.`
                : `[TaskMemory] Replay of ${match.entry.id} completed successfully.`,
        );
        return { matched: true, used_command: true, completed: true, entry: match.entry };
    }

    async saveActiveTaskMemory() {
        if (!settings.enable_task_memory) {
            return 'Task memory is disabled in settings.';
        }

        if (!this.active_task) {
            return 'No active task memory to save.';
        }

        if (this.active_task.observed_steps.length === 0) {
            return 'Current task has no recorded command steps to save.';
        }

        const replay_steps = this.extractReplaySteps(
            this.active_task.observed_steps,
            this.active_task.source_player,
        );
        if (replay_steps.length === 0) {
            return 'Current task has no successful trailing command chain to save.';
        }

        const timestamp = nowIso();
        const instruction_embedding = await this.embedText(this.active_task.instruction);
        const existing = this.entries.find((entry) =>
            entry.instruction === this.active_task.instruction &&
            JSON.stringify(entry.replay_steps) === JSON.stringify(replay_steps),
        );

        const entry = existing || {
            id: `task-${Date.now()}`,
            created_at: this.active_task.started_at,
            replay_count: 0,
            last_score: null,
        };

        entry.instruction = this.active_task.instruction;
        entry.instruction_embedding = instruction_embedding;
        entry.source_player = this.active_task.source_player;
        entry.observed_steps = JSON.parse(JSON.stringify(this.active_task.observed_steps));
        entry.replay_steps = replay_steps;
        entry.coordinate_anchor = this.extractCoordinateAnchorFromReplaySteps(replay_steps);
        entry.updated_at = timestamp;

        if (!existing) {
            this.entries.push(entry);
        }

        this.save();
        this.active_task.saved = true;
        this.clearActiveTask();
        return `Saved task memory "${entry.id}" with ${entry.replay_steps.length} replay steps.`;
    }
}

export {
    CONSTRUCT_NETHER_PORTAL_MEMORY_ID,
    CRAFTING_TABLE_MEMORY_ID,
    CURRENT_SENDER_PLACEHOLDER,
    FLINT_AND_STEEL_MEMORY_ID,
    FIND_PORTAL_ANCHOR_MEMORY_ID,
    PORTAL_SEED_MEMORY_ID,
    SEED_MEMORY_ID,
    STONE_SHOVEL_MEMORY_ID,
};
