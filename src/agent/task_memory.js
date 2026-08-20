import { createHash } from 'crypto';
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, watchFile, writeFileSync } from 'fs';
import path from 'path';
import { Vec3 } from 'vec3';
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
    BASE_CONCEPT_WEB_IDS,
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
    LOG_FAMILY_NAMES,
    PLANK_FAMILY_NAMES,
    chainThresholdsForTarget,
    isRecoverableCollectFeedback,
    isLogFamilyName,
    isPlankFamilyName,
    parseChainCommand,
    parseCollectMacroNode,
    parseCraftMacroNode,
    parseMissingRequirements,
} from '../utils/chain_conditions.js';
import { getInventoryCounts } from './library/world.js';
import { breakBlockAt, isAtSurfacePatch, placeBlock, useToolOnBlock } from './library/skills.js';
import { commandExists, executeCommand } from './commands/index.js';
import { rotatifyRelativeActionLog } from './log_replayer.js';
import { agentLogDirectory } from '../utils/log_paths.js';
import { commandToMemoryUnit, refreshStaticMemoryGraphAsset } from '../mindcraft/memory_visualizer.js';
import {
    analyzeLavaPoolAnchor,
    findConstructableSourceLavaLineCandidates,
    findFourEdgeLavaLineCandidates,
    findFourSourceLavaLineCandidates,
    findLavaSurfaceBlock,
    findNearestSafeStandPosition,
    floodFillLavaPool,
    formatLavaPoolAnchorDebug,
    formatPin,
    identifyEdgeLava,
    isLavaSourceBlock,
    verifyLavaPoolCandidate,
} from '../utils/portal_lava_anchor.js';

const CURRENT_SENDER_PLACEHOLDER = '<current_sender>';
const TASK_MEMORY_VERSION = 3;
const SEED_MEMORY_ID = 'seed-wooden-sword-v1';
const FIND_PORTAL_ANCHOR_MEMORY_ID = 'goal-find-portal-lava-anchor-v1';
const PORTAL_SEED_MEMORY_ID = 'goal-build-nether-portal-from-lava-pool';
const PORTAL_REPLAY_MEMORY_ID = 'goal-portal-template-replay-v1';
const PORTAL_REPLAY_CHAIN_NAME = 'replay portal template action chain';
const PORTAL_REPLAY_TEMPLATE_FILE = 'portal_template_conditional.txt';
const PORTAL_REPLAY_OUTPUT_FILE = 'tempreplay.txt';
const CONSTRUCT_NETHER_PORTAL_MEMORY_ID = 'goal-construct-nether-portal-v1';
const FLINT_AND_STEEL_MEMORY_ID = 'task-flint-and-steel-v1';
const STONE_SHOVEL_MEMORY_ID = 'task-stone-shovel-v1';
const CRAFTING_TABLE_MEMORY_ID = 'task-crafting-table-v1';
const WATER_BUCKET_MEMORY_ID = 'task-water-bucket-v1';
const FIND_LAVA_MEMORY_ID = 'task-find-lava-v1';
const WATER_BUCKET_SURFACE_COMMAND = '!goToSurface()';
const ANY_LOG_SEARCH_RANGE = 48;
const ANY_LOG_SEARCH_COMMAND = `!searchForBlock("any_log", ${ANY_LOG_SEARCH_RANGE})`;
const SELECTED_LOG_TYPE_PLACEHOLDER = '{{selected_log_type}}';
const SELECTED_PLANK_TYPE_PLACEHOLDER = '{{selected_plank_type}}';
const WATER_SEARCH_RANGE = 48;
const WATER_SEARCH_RETRY_COMMAND = '!moveAway(32)';
const WATER_SEARCH_MAX_ATTEMPTS = 10;
const GRAVEL_SEARCH_RANGE = 48;
const GRAVEL_SEARCH_RETRY_COMMAND = '!moveAway(24)';
const GRAVEL_SEARCH_MAX_ATTEMPTS = 10;
const LAVA_SEARCH_RANGE = 48;
const LAVA_SEARCH_RETRY_COMMAND = '!moveAway(32)';
const LAVA_SEARCH_MAX_ATTEMPTS = Number.POSITIVE_INFINITY;
const formatAttemptLimit = (limit) => Number.isFinite(limit) ? String(limit) : 'infinite';
const FAILURE_SOURCE_SIGNAL_LIMIT = 3;
const PORTAL_AIR_CLEARANCE_COORDS = Object.freeze([
    [-1, 1, 0],
    [-1, 2, 1],
    [-1, 2, 0],
    [-1, 3, 1],
    [-1, 3, 0],
    [0, 3, 1],
    [0, 3, 0],
    [0, 1, -1],
    [0, 2, -1],
    [0, 2, 2],
    [0, 1, 2],
]);
const PORTAL_ACTION_003_RESULT_COORD = Object.freeze([0, 0, 0]);
const PORTAL_ACTION_003_REPLAY_LINE = PORTAL_AIR_CLEARANCE_COORDS.length + 3;
const PORTAL_ACTION_004_REPLAY_LINE = PORTAL_ACTION_003_REPLAY_LINE + 1;
const PORTAL_WATER_FLOW_TIMEOUT_MS = 450;
const PORTAL_TEMPLATE_ACTION_LINES = Object.freeze([
    'ACTION PIN place_block item=dirt result_coord=[-4,-61,-15] clicked_block=[-4,-62,-15] clicked_face=up player_pos=[-4.490000,-60.000000,-13.660000] yaw=-134.445 pitch=58.385 sneaking=false standing_on=[-5,-61,-14] hand=main_hand',
    'ACTION place_fluid item=water_bucket result_coord=[+0,+0,+1] clicked_block=[+0,+1,+0] clicked_face=south player_pos=[+0.220000,+0.000000,+0.370000] yaw=-128.470 pitch=62.783 sneaking=false standing_on=[+0,+0,+0] hand=main_hand',
    'ACTION break_block item=bucket result_coord=[+0,+0,+0] clicked_block=[+0,+1,+0] clicked_face=up player_pos=[+0.220000,+0.000000,+0.370000] yaw=-152.534 pitch=56.560 sneaking=false standing_on=[+0,+0,+0] hand=main_hand',
    'ACTION place_block item=dirt result_coord=[-1,+1,-1] clicked_block=[-1,+1,-1] clicked_face=up player_pos=[+1.750000,+0.000000,-0.520000] yaw=122.497 pitch=36.811 sneaking=false standing_on=[+2,+0,-1] hand=main_hand',
    'ACTION place_block item=dirt result_coord=[-1,+2,-1] clicked_block=[-1,+2,-1] clicked_face=up player_pos=[+1.750000,+0.000000,-0.520000] yaw=123.575 pitch=15.486 sneaking=false standing_on=[+2,+0,-1] hand=main_hand',
    'ACTION place_block item=dirt result_coord=[-1,+3,-1] clicked_block=[-1,+3,-1] clicked_face=up player_pos=[+1.750000,+1.250000,-0.520000] yaw=126.729 pitch=19.634 sneaking=false standing_on=[+2,+1,-1] hand=main_hand',
    'ACTION place_block item=dirt result_coord=[+0,+3,-1] clicked_block=[-1,+4,-1] clicked_face=east player_pos=[+1.750000,+0.000000,-0.520000] yaw=133.782 pitch=-21.440 sneaking=false standing_on=[+2,+0,-1] hand=main_hand',
    'ACTION place_block item=dirt result_coord=[-1,+1,+2] clicked_block=[-1,+1,+2] clicked_face=up player_pos=[+1.910000,+0.000000,-0.130000] yaw=59.350 pitch=35.566 sneaking=false standing_on=[+2,+0,+0] hand=main_hand',
    'ACTION place_block item=dirt result_coord=[-1,+1,+1] clicked_block=[-1,+1,+1] clicked_face=up player_pos=[+1.910000,+0.000000,-0.130000] yaw=81.339 pitch=39.881 sneaking=false standing_on=[+2,+0,+0] hand=main_hand',
    'ACTION use_bucket item=bucket result_coord=[+0,+0,+1] clicked_block=[+0,+1,+1] clicked_face=up player_pos=[+1.910000,+0.000000,-0.130000] yaw=77.108 pitch=65.355 sneaking=false standing_on=[+2,+0,+0] hand=main_hand',
    'ACTION place_fluid item=water_bucket result_coord=[-1,+3,+0] clicked_block=[-1,+4,-1] clicked_face=south player_pos=[+1.910000,+0.000000,-0.130000] yaw=123.990 pitch=-19.531 sneaking=false standing_on=[+2,+0,+0] hand=main_hand',
    'ACTION use_bucket target_fluid=lava item=bucket result_coord=[+1,+0,-1] clicked_block=[+1,+1,-1] clicked_face=up player_pos=[+1.920000,+0.000000,-0.980000] yaw=-178.008 pitch=64.111 sneaking=false standing_on=[+2,+0,-1] hand=main_hand',
    'ACTION place_fluid item=lava_bucket result_coord=[+0,+1,-1] clicked_block=[+0,+1,-1] clicked_face=up player_pos=[+1.920000,+0.000000,-0.980000] yaw=136.935 pitch=50.917 sneaking=false standing_on=[+2,+0,-1] hand=main_hand',
    'ACTION use_bucket target_fluid=lava item=bucket result_coord=[+2,+0,-1] clicked_block=[+2,+1,-1] clicked_face=up player_pos=[+1.920000,+0.000000,-0.980000] yaw=-133.698 pitch=52.909 sneaking=false standing_on=[+2,+0,-1] hand=main_hand',
    'ACTION place_fluid item=lava_bucket result_coord=[+0,+2,-1] clicked_block=[+0,+2,-1] clicked_face=up player_pos=[+1.920000,+0.000000,-0.980000] yaw=133.865 pitch=26.107 sneaking=false standing_on=[+2,+0,-1] hand=main_hand',
    'ACTION use_bucket target_fluid=lava item=bucket result_coord=[+1,+0,+2] clicked_block=[+1,+1,+2] clicked_face=up player_pos=[+2.140000,+0.000000,+0.290000] yaw=13.048 pitch=63.779 sneaking=false standing_on=[+2,+0,+0] hand=main_hand',
    'ACTION place_fluid item=lava_bucket result_coord=[+0,+1,+2] clicked_block=[+0,+1,+2] clicked_face=up player_pos=[+2.140000,+0.000000,+0.290000] yaw=52.214 pitch=48.843 sneaking=false standing_on=[+2,+0,+0] hand=main_hand',
    'ACTION use_bucket target_fluid=lava item=bucket result_coord=[+2,+0,+2] clicked_block=[+2,+1,+2] clicked_face=up player_pos=[+2.140000,+0.000000,+0.290000] yaw=-45.783 pitch=55.315 sneaking=false standing_on=[+2,+0,+0] hand=main_hand',
    'ACTION place_fluid item=lava_bucket result_coord=[+0,+2,+2] clicked_block=[+0,+2,+2] clicked_face=up player_pos=[+2.140000,+0.000000,+0.290000] yaw=55.035 pitch=24.447 sneaking=false standing_on=[+2,+0,+0] hand=main_hand',
    'ACTION use_bucket target_fluid=lava item=bucket result_coord=[+2,+0,+0] clicked_block=[+2,+1,+0] clicked_face=up player_pos=[+2.140000,+0.000000,+0.290000] yaw=-142.494 pitch=57.389 sneaking=false standing_on=[+2,+0,+0] hand=main_hand',
    'ACTION place_fluid item=lava_bucket result_coord=[+0,+3,+0] clicked_block=[+0,+4,-1] clicked_face=south player_pos=[+2.140000,+0.000000,+0.290000] yaw=146.975 pitch=-22.270 sneaking=false standing_on=[+2,+0,+0] hand=main_hand',
    'ACTION use_bucket target_fluid=lava item=bucket result_coord=[+2,+0,+1] clicked_block=[+2,+1,+1] clicked_face=up player_pos=[+2.140000,+0.000000,+0.290000] yaw=-89.802 pitch=67.015 sneaking=false standing_on=[+2,+0,+0] hand=main_hand',
    'ACTION place_fluid item=lava_bucket result_coord=[+0,+3,+1] clicked_block=[+0,+4,+0] clicked_face=south player_pos=[+2.140000,+0.000000,+0.290000] yaw=120.754 pitch=-32.642 sneaking=false standing_on=[+2,+0,+0] hand=main_hand',
    'ACTION use_bucket item=bucket result_coord=[-1,+3,+0] clicked_block=[-1,+4,+0] clicked_face=west player_pos=[-2.470000,+0.000000,-1.160000] yaw=-85.364 pitch=-14.304 sneaking=false standing_on=[-2,+0,-1] hand=main_hand',
    'ACTION place_fluid item=water_bucket result_coord=[+0,+0,+0] clicked_block=[+0,+1,-1] clicked_face=south player_pos=[+2.020000,+0.000000,+0.400000] yaw=139.756 pitch=47.266 sneaking=false standing_on=[+2,+0,+0] hand=main_hand',
    'ACTION break_block item=bucket result_coord=[+0,-1,+0] clicked_block=[+0,+0,+0] clicked_face=up player_pos=[+1.730000,+0.000000,+0.090000] yaw=135.192 pitch=66.932 sneaking=false standing_on=[+2,+0,+0] hand=main_hand',
    'ACTION break_block item=bucket result_coord=[+0,-1,+1] clicked_block=[+0,+0,+1] clicked_face=up player_pos=[+1.730000,+0.000000,+0.090000] yaw=83.165 pitch=68.923 sneaking=false standing_on=[+2,+0,+0] hand=main_hand',
    'ACTION use_bucket target_fluid=lava item=bucket result_coord=[+3,+0,-1] clicked_block=[+3,+1,-1] clicked_face=up player_pos=[+1.730000,+0.000000,+0.090000] yaw=-129.632 pitch=34.819 sneaking=false standing_on=[+2,+0,+0] hand=main_hand',
    'ACTION place_fluid item=lava_bucket result_coord=[+0,-1,+0] clicked_block=[-1,+0,+0] clicked_face=east player_pos=[+1.730000,+0.000000,+0.090000] yaw=127.309 pitch=63.032 sneaking=false standing_on=[+2,+0,+0] hand=main_hand',
    'ACTION use_bucket target_fluid=lava item=bucket result_coord=[+3,+0,+0] clicked_block=[+3,+1,+0] clicked_face=up player_pos=[+1.730000,+0.000000,+0.090000] yaw=-104.241 pitch=35.815 sneaking=false standing_on=[+2,+0,+0] hand=main_hand',
    'ACTION place_fluid item=lava_bucket result_coord=[+0,-1,+1] clicked_block=[-1,+0,+1] clicked_face=east player_pos=[+1.730000,+0.000000,+0.090000] yaw=85.239 pitch=67.928 sneaking=false standing_on=[+2,+0,+0] hand=main_hand',
    'ACTION use_bucket item=bucket result_coord=[+0,+0,+0] clicked_block=[+0,+1,+0] clicked_face=up player_pos=[+1.730000,+0.000000,+0.090000] yaw=140.005 pitch=54.734 sneaking=false standing_on=[+2,+0,+0] hand=main_hand',
    'ACTION use_item_on_block item=flint_and_steel result_coord=[+0,+1,+0] clicked_block=[+0,+2,-1] clicked_face=south player_pos=[+1.730000,+0.000000,+0.090000] yaw=155.190 pitch=30.836 sneaking=false standing_on=[+2,+0,+0] hand=main_hand',
]);
const GRAVEL_SEARCH_ALGORITHM = [
    'Start each gravel search attempt by going to a connected 3x3 clear-sky surface region.',
    'Search only for mineable dry gravel within 48 blocks; do not use the generic 511-block search radius for gravel.',
    'Normalize the requested block name to the Minecraft lowercase identifier gravel before scanning.',
    'Scan all currently loaded gravel blocks inside the requested range and keep raw coordinates before rejection.',
    'For each gravel block, inspect the block above, four horizontal neighbors, and support below; track passable air-like blocks, water, lava, same-cluster gravel, and solid cover separately.',
    'If a gravel patch touches water, classify the patch as wet and only accept vertical gravel pillars whose top does not have water directly above it; temporarily treat the rest of that wet patch as bad candidates.',
    'Generate dry standing positions beside, above, and slightly below the gravel; require solid support, dry feet and head clearance, digging reach, and line of sight.',
    'Estimate path reachability with dry movement settings, then score by path cost, distance, vertical movement, obstruction, underwater or dangerous exposure, and connected gravel cluster size.',
    'Choose the lowest-cost reachable exposed gravel cluster and navigate to its best dry mining spot.',
    'If no usable gravel is found, move 24 blocks across the surface, then retry from go-to-surface before searching again.',
    `Stop after ${GRAVEL_SEARCH_MAX_ATTEMPTS} gravel search attempts and route to final failure instead of expanding the radius.`,
].join('\n');
const WATER_SEARCH_ALGORITHM = [
    'Use bounded novelty-driven exploration: search locally, move in one dry direction only when needed, remember the searched corridor, and penalize looping through already searched territory.',
    'Start each water search attempt from a connected 3x3 clear-sky surface region, then search only within 48 blocks.',
    'Normalize the requested target to Minecraft identifier water, scan loaded chunks for nearby water, and do not stop at the nearest coordinate.',
    'Separate source water from flowing water, then group connected source water into regions so a pond, stream, waterfall, or reservoir is evaluated as one feature.',
    'Do not require surface water or a three-block run; ask whether collecting this source would require swimming or being submerged.',
    'Inspect exposed source blocks near the region boundary and generate existing dry standing positions around them, including slightly above or below water level.',
    'A standing position must have solid support, dry feet and head clearance, bucket reach, and a visible or reliably clickable source face without entering water or lava.',
    'Score candidates by path cost, vertical climbing, obstruction, drowning/fall risk, visibility, reach, source stability, and dry-stand quality; enclosed water without a dry clickable stand is rejected.',
    'If no usable water source is found, move 32 blocks using bounded novelty-driven exploration, then retry from go-to-surface.',
    `Stop after ${WATER_SEARCH_MAX_ATTEMPTS} water search attempts and route to final failure instead of expanding the radius.`,
    'Choose the lowest-cost reachable water source and remember that water block for the next bucket use; if none works, log raw water blocks, source/flowing counts, regions, and rejection categories.',
].join('\n');
const LAVA_SEARCH_ALGORITHM = [
    'Start each lava search attempt by going to a connected 3x3 clear-sky surface region, then search only for safe lava within 48 blocks.',
    'Probe loaded chunks near the current surface level, around 40 blocks underground, and around y=-54 so surface searches can still notice common deep lava layers without expanding to a 511-block radius.',
    'Normalize the requested target to Minecraft identifier lava and scan loaded chunks for source lava rather than choosing the nearest raw coordinate immediately.',
    'Reject flowing lava and source lava without open air above, then group connected source lava into regions for pool-level evaluation.',
    'Inspect exposed boundary lava, generate dry standing positions around it, and require solid support, dry clearance, reach, visibility, and a path that avoids entering liquid.',
    'For portal anchors, first try a four-block edge-lava strip backed by solid/non-lava blocks; if that exact edge cannot be found, try any four-block source-lava strip and fill the better long side with inventory solid blocks before reselecting the anchor.',
    'If no four-block strip exists, choose the best 3/2/1 source-lava run, clear its missing extension coordinates, collect donor lava outside the projected line, place lava into those gaps, then rerun anchor selection.',
    'Score candidates by path cost, distance, vertical access, obstruction, lava proximity risk, and pool/edge usability.',
    'If no usable lava patch is found, move 32 blocks across the surface, return to go-to-surface, then retry the local search.',
    'Do not stop because a fixed lava-search attempt cap was reached; keep retrying while bounded novelty-driven relocation can make progress.',
    'Choose the lowest-cost reachable source lava and preserve its coordinate for the lava-pool verifier; if none works, log raw lava blocks, regions, and rejection categories such as flowing, covered, no dry stand, or unreachable path.',
].join('\n');
const BOT_COMMANDS_PATH = path.resolve(process.cwd(), 'BOT_COMMANDS.md');
const SOURCE_BLOCK_OVERRIDES = {
    cobblestone: 'stone',
    raw_iron: 'iron_ore',
};
const DEFAULT_TASK_MEMORY_EMBEDDING_TIMEOUT_MS = 8000;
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

function taskMemoryEmbeddingTimeoutMs() {
    const configured = Number(settings.task_memory_embedding_timeout_ms);
    if (Number.isFinite(configured) && configured > 0) {
        return configured;
    }
    return DEFAULT_TASK_MEMORY_EMBEDDING_TIMEOUT_MS;
}

async function withTaskMemoryTimeout(promise, timeout_ms, message) {
    let timer = null;
    const timeout = new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(message)), timeout_ms);
    });
    try {
        return await Promise.race([promise, timeout]);
    } finally {
        if (timer) {
            clearTimeout(timer);
        }
    }
}

function isSyntheticLatestSessionChainId(id = '') {
    return /^(?:latest|lastest)-session-[a-z0-9_-]+$/i.test(String(id || '').trim());
}

function isSyntheticLatestSessionEntry(entry) {
    return entry?.chain_type === 'latest-session' || isSyntheticLatestSessionChainId(entry?.id);
}

function cleanLogText(value) {
    return String(value ?? '')
        .replace(/\r?\n/g, ' | ')
        .trim();
}

function quoteLogValue(value) {
    return `"${cleanLogText(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

const CHAIN_LOG_INDENT = '  ';
const CHAIN_LOG_CHAT_SAFE_LENGTH = 220;

function compactLegacyChainSignal(line = '') {
    const match = String(line).match(
        /^\[CHAIN_SIGNAL\]\s+fired_(blue|red)_dotted_edge\s+from=("(?:\\.|[^"\\])*")\s+to=("(?:\\.|[^"\\])*")\s*$/
    );
    if (!match) {
        return null;
    }
    return `[SIGNAL] ${match[2]} → ${match[3]} ${match[1] === 'red' ? '✘' : '✔'}`;
}

function compactLegacySignalIn(line = '') {
    const match = String(line).match(
        /^\[CHAIN_SIGNAL_IN\]\s+node=("(?:\\.|[^"\\])*")\s+signal=([A-Z])\s*$/
    );
    return match ? `[SIGNAL_IN] ${match[1]} ← ${match[2]}` : null;
}

function normalizeChainLogLine(line = '') {
    const text = String(line ?? '');
    const compactSignal = compactLegacyChainSignal(text);
    if (compactSignal) {
        return compactSignal;
    }
    const compactSignalIn = compactLegacySignalIn(text);
    if (compactSignalIn) {
        return compactSignalIn;
    }
    if (/^\[CHAIN_NODE\]\s+index=/.test(text)) {
        return text.replace(/^\[CHAIN_NODE\]/, '[NODE_DEBUG]');
    }
    if (/^\[CHAIN_NODE_STATE\]/.test(text)) {
        return text.replace(/^\[CHAIN_NODE_STATE\]/, '[STATE]');
    }
    return text.replace(/^\[CHAIN_([A-Z0-9_]+)\]/, '[$1]');
}

function chainLogTag(line = '') {
    return String(line).match(/^\[([^\]]+)\]/)?.[1] || '';
}

function chainLogIndentDepth(line = '', chainDepth = 0) {
    const tag = chainLogTag(line);
    if (tag === 'NODE' || tag === 'SIGNAL' || tag === 'RUN_START' || tag === 'RUN_END') {
        return chainDepth;
    }
    return chainDepth + 1;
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

function parseInlineCoordinate(value = '', { floats = false, relative = false } = {}) {
    const sign = relative ? '[+-]?' : '-?';
    const number = `${sign}\\d+(?:\\.\\d+)?`;
    const match = String(value || '').trim().match(new RegExp(`^\\[\\s*(${number})\\s*,\\s*(${number})\\s*,\\s*(${number})\\s*\\]$`));
    if (!match) {
        return null;
    }
    const parse = floats ? Number.parseFloat : (raw) => Number.parseInt(raw, 10);
    return {
        x: parse(match[1]),
        y: parse(match[2]),
        z: parse(match[3]),
    };
}

function addCoordinates(left, right) {
    if (!left || !right) {
        return null;
    }
    return {
        x: left.x + right.x,
        y: left.y + right.y,
        z: left.z + right.z,
    };
}

function formatInlineCoordinate(coord, { floats = false } = {}) {
    if (!coord) {
        return 'unknown';
    }
    if (floats) {
        return `[${Number(coord.x).toFixed(6)},${Number(coord.y).toFixed(6)},${Number(coord.z).toFixed(6)}]`;
    }
    return `[${Math.round(coord.x)},${Math.round(coord.y)},${Math.round(coord.z)}]`;
}

function normalizeActionNodeLines(value = []) {
    const raw = Array.isArray(value)
        ? value
        : String(value || '').split(/\r?\n/);
    return raw
        .map(line => String(line || '').trim())
        .filter(line => line.startsWith('ACTION ') || /^IF\s+.+\s+ACTION\s+/.test(line));
}

function actionLineWithoutPinMarker(line = '') {
    return String(line || '').replace(/^ACTION\s+PIN\s+/, 'ACTION ');
}

function actionLineHasRelativeCoordinate(line = '') {
    return /\[[+\-]\d/.test(line);
}

function translateActionLineRelativeToPin(line = '', pin) {
    const coordFields = new Set(['result_coord', 'clicked_block', 'standing_on', 'player_pos']);
    return actionLineWithoutPinMarker(line).replace(/([A-Za-z_][A-Za-z0-9_]*)=(\[[^\]]+\])/g, (full, key, rawCoord) => {
        if (!coordFields.has(key)) {
            return full;
        }
        const floats = key === 'player_pos';
        const offset = parseInlineCoordinate(rawCoord, { floats, relative: true });
        if (!offset) {
            return full;
        }
        const translated = addCoordinates(pin, offset);
        return `${key}=${formatInlineCoordinate(translated, { floats })}`;
    });
}

function actionNodeCoordinateMode(node = {}) {
    return String(
        node.action_coordinate_mode ||
        node.coordinate_mode ||
        node.actionCoordinateMode ||
        '',
    ).trim().toLowerCase();
}

function nodeActionLines(node = {}) {
    return normalizeActionNodeLines(
        node.action_lines ||
        node.action_log_lines ||
        node.action_log ||
        node.actions ||
        [],
    );
}

function nodeHasActionPayload(node = {}) {
    return nodeActionLines(node).length > 0;
}

function nodeTypeName(node = {}) {
    return String(node.type || node.category || '').trim().toLowerCase();
}

function isSemanticNodeType(node = {}) {
    return nodeTypeName(node) === 'semantic';
}

function isActionNodeType(node = {}) {
    return nodeTypeName(node) === 'action' || nodeHasActionPayload(node);
}

function isPinFinderNodeType(node = {}) {
    return ['pin_finder', 'pin-finder', 'pin finder'].includes(nodeTypeName(node));
}

function coordinateText(coord) {
    return coord ? `[${Math.floor(coord.x)},${Math.floor(coord.y)},${Math.floor(coord.z)}]` : '[unknown]';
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

function normalizeBindingItemName(text = '') {
    return String(text || '')
        .toLowerCase()
        .replace(/^#/, '')
        .replace(/^minecraft:/, '')
        .replace(/[^a-z0-9_ ]/g, ' ')
        .trim()
        .replace(/\s+/g, '_');
}

function isLogFamilyInventoryName(itemName = '') {
    const normalized = normalizeBindingItemName(itemName);
    return normalized === 'log' || normalized === 'logs' || LOG_FAMILY_NAMES.includes(normalized);
}

function isPlankFamilyInventoryName(itemName = '') {
    const normalized = normalizeBindingItemName(itemName);
    return normalized === 'planks' || PLANK_FAMILY_NAMES.includes(normalized);
}

function familyDisplayName(itemName = '') {
    if (isLogFamilyInventoryName(itemName)) return 'logs';
    if (isPlankFamilyInventoryName(itemName)) return 'planks';
    return '';
}

function familyCanonicalItem(itemName = '') {
    if (isLogFamilyInventoryName(itemName)) return 'log';
    if (isPlankFamilyInventoryName(itemName)) return 'planks';
    return normalizeBindingItemName(itemName);
}

function logTypeToPlankType(logType = '') {
    const normalized = normalizeBindingItemName(logType).replace(/^stripped_/, '');
    const species = [
        'dark_oak',
        'mangrove',
        'cherry',
        'acacia',
        'jungle',
        'spruce',
        'birch',
        'crimson',
        'warped',
        'oak',
    ];
    for (const kind of species) {
        if (
            normalized === `${kind}_log` ||
            normalized === `${kind}_wood` ||
            normalized === `${kind}_stem` ||
            normalized === `${kind}_hyphae`
        ) {
            return `${kind}_planks`;
        }
    }
    return '';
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

function decodeXmlText(value = '') {
    return String(value || '')
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&amp;/g, '&');
}

function splitGraphList(value = '') {
    return String(value || '')
        .split('|')
        .map(item => item.trim())
        .filter(Boolean);
}

function splitGraphActionLines(value = '') {
    const text = String(value || '').trim();
    if (text.startsWith('[')) {
        try {
            const parsed = JSON.parse(text);
            if (Array.isArray(parsed)) {
                return parsed.map(line => String(line || '').trim()).filter(line => line.startsWith('ACTION '));
            }
        } catch {
            // Fall through for legacy pipe-delimited GraphML exports.
        }
    }
    return splitGraphList(text).filter(line => line.startsWith('ACTION '));
}

function parseGraphJsonOrString(value = '') {
    const text = String(value || '').trim();
    if (!text) {
        return null;
    }
    try {
        return JSON.parse(text);
    } catch {
        return { kind: text };
    }
}

function parseGraphMLDataBlock(block = '') {
    const data = {};
    const matcher = /<data\s+key="([^"]+)">([\s\S]*?)<\/data>/g;
    let match = matcher.exec(block);
    while (match) {
        data[match[1]] = decodeXmlText(match[2]);
        match = matcher.exec(block);
    }
    return data;
}

function parseRuntimeGraphML(text = '') {
    const nodes = new Map();
    const edges = [];
    let match = null;
    const nodeMatcher = /<node\s+id="([^"]+)">([\s\S]*?)<\/node>/g;
    while ((match = nodeMatcher.exec(text)) !== null) {
        const data = parseGraphMLDataBlock(match[2]);
        nodes.set(decodeXmlText(match[1]), {
            id: decodeXmlText(match[1]),
            label: data.node_label || '',
            name: data.node_name || data.node_label || '',
            type: data.node_type || '',
            category: data.node_category || '',
            detail: data.node_detail || '',
            rawCommand: data.node_raw_command || '',
            internalSkill: data.node_internal_skill || '',
            executable: data.node_executable === '1' || data.node_executable === 'true',
            executableCommands: splitGraphList(data.node_executable_commands || ''),
            actionLines: splitGraphActionLines(data.node_action_lines || ''),
            actionCoordinateMode: data.node_action_coordinate_mode || '',
            pinSource: data.node_pin_source || '',
            pinOutput: data.node_pin_output || '',
            pinFinder: parseGraphJsonOrString(data.node_pin_finder || ''),
            naturalLanguageAlgorithm: data.node_natural_language_algorithm || '',
            semanticText: data.node_semantic_text || '',
            chainIds: splitGraphList(data.node_chain_ids || ''),
            depth: Number.parseFloat(data.node_depth || '0') || 0,
        });
    }

    const edgeMatcher = /<edge\s+id="([^"]+)"\s+source="([^"]+)"\s+target="([^"]+)">([\s\S]*?)<\/edge>/g;
    while ((match = edgeMatcher.exec(text)) !== null) {
        const data = parseGraphMLDataBlock(match[4]);
        edges.push({
            id: decodeXmlText(match[1]),
            source: decodeXmlText(match[2]),
            target: decodeXmlText(match[3]),
            type: data.edge_type || '',
            weight: Number.parseFloat(data.edge_weight || '1') || 1,
            chainIds: splitGraphList(data.edge_chain_ids || ''),
        });
    }

    return { nodes, edges };
}

function graphNodeKeyForChain(node, chainId) {
    const chainPrefix = `:chain-node:${chainId}:`;
    if (node?.id?.includes(chainPrefix)) {
        return safeChainNodeKey(node.id.slice(node.id.indexOf(chainPrefix) + chainPrefix.length));
    }
    return safeChainNodeKey(node?.label || node?.id || 'node');
}

function parseActionCoordinate(value = '') {
    const match = String(value || '').match(/^\[?(-?\d+),\s*(-?\d+),\s*(-?\d+)\]?$/);
    if (!match) {
        return null;
    }
    return {
        x: Number.parseInt(match[1], 10),
        y: Number.parseInt(match[2], 10),
        z: Number.parseInt(match[3], 10),
    };
}

function coordinateKey(coord) {
    return coord ? `${coord.x},${coord.y},${coord.z}` : null;
}

function blockPosition(blockOrPos) {
    const pos = blockOrPos?.position || blockOrPos;
    if (!pos) {
        return null;
    }
    return {
        x: Math.floor(pos.x),
        y: Math.floor(pos.y),
        z: Math.floor(pos.z),
    };
}

function offsetCoord(coord, dx = 0, dy = 0, dz = 0) {
    return coord
        ? { x: coord.x + dx, y: coord.y + dy, z: coord.z + dz }
        : null;
}

function blockLookupPosition(coord) {
    return coord
        ? new Vec3(Math.floor(coord.x), Math.floor(coord.y), Math.floor(coord.z))
        : null;
}

function distanceSquared(left, right) {
    if (!left || !right) {
        return Number.POSITIVE_INFINITY;
    }
    const dx = left.x - right.x;
    const dy = left.y - right.y;
    const dz = left.z - right.z;
    return dx * dx + dy * dy + dz * dz;
}

function defaultTreeLogNames() {
    return [
        'oak_log',
        'birch_log',
        'spruce_log',
        'jungle_log',
        'acacia_log',
        'dark_oak_log',
        'mangrove_log',
        'cherry_log',
    ];
}

function defaultTreeLeafNames() {
    return [
        'oak_leaves',
        'birch_leaves',
        'spruce_leaves',
        'jungle_leaves',
        'acacia_leaves',
        'dark_oak_leaves',
        'mangrove_leaves',
        'cherry_leaves',
    ];
}

function normalizeNameList(value, fallback = []) {
    if (Array.isArray(value)) {
        return value.map(normalizeLabelTarget).filter(Boolean);
    }
    if (typeof value === 'string' && value.trim()) {
        return value.split(/[,\s|]+/).map(normalizeLabelTarget).filter(Boolean);
    }
    return fallback;
}

function findLowestTreeLogPin(bot, options = {}) {
    const logNames = new Set(normalizeNameList(options.log_blocks || options.logBlocks, defaultTreeLogNames()));
    const leafNames = new Set(normalizeNameList(options.leaf_blocks || options.leafBlocks, defaultTreeLeafNames()));
    const searchRange = Number.parseInt(options.search_range || options.searchRange || 32, 10) || 32;
    const count = Number.parseInt(options.count || 256, 10) || 256;
    const origin = blockPosition(bot?.entity?.position) || { x: 0, y: 0, z: 0 };
    const getBlockNameAt = (coord) => {
        try {
            return normalizeLabelTarget(bot?.blockAt?.(blockLookupPosition(coord))?.name || '');
        } catch {
            return '';
        }
    };
    const nearbyLeafCount = (coord) => {
        let leaves = 0;
        for (let dx = -2; dx <= 2; dx += 1) {
            for (let dy = -2; dy <= 3; dy += 1) {
                for (let dz = -2; dz <= 2; dz += 1) {
                    if (dx === 0 && dy === 0 && dz === 0) {
                        continue;
                    }
                    if (leafNames.has(getBlockNameAt(offsetCoord(coord, dx, dy, dz)))) {
                        leaves += 1;
                    }
                }
            }
        }
        return leaves;
    };
    const descendToLowestSameLog = (coord) => {
        let current = coord;
        let guard = 0;
        while (guard < 16) {
            const below = offsetCoord(current, 0, -1, 0);
            if (!logNames.has(getBlockNameAt(below))) {
                break;
            }
            current = below;
            guard += 1;
        }
        return current;
    };

    const positions = bot?.findBlocks?.({
        matching: block => logNames.has(normalizeLabelTarget(block?.name || '')),
        maxDistance: searchRange,
        count,
    }) || [];
    const candidates = positions
        .map(position => blockPosition(position))
        .filter(Boolean)
        .map(coord => {
            const lowest = descendToLowestSameLog(coord);
            return {
                coord: lowest,
                leafCount: nearbyLeafCount(coord),
                distance: distanceSquared(coord, origin),
            };
        })
        .filter(candidate => candidate.leafCount > 0 || options.require_leaves === false || options.requireLeaves === false)
        .sort((left, right) =>
            right.leafCount - left.leafCount ||
            left.coord.y - right.coord.y ||
            left.distance - right.distance
        );

    return candidates[0]?.coord || null;
}

function findNearestBlockPin(bot, options = {}) {
    const blockNames = new Set(normalizeNameList(
        options.block_names || options.blockNames || options.block_name || options.blockName || options.blocks,
    ));
    if (!blockNames.size) {
        return null;
    }

    const searchRange = Number.parseInt(options.search_range || options.searchRange || 32, 10) || 32;
    const count = Number.parseInt(options.count || 256, 10) || 256;
    const origin = blockPosition(bot?.entity?.position) || { x: 0, y: 0, z: 0 };
    const positions = bot?.findBlocks?.({
        matching: block => blockNames.has(normalizeLabelTarget(block?.name || '')),
        maxDistance: searchRange,
        count,
    }) || [];

    return positions
        .map(position => blockPosition(position))
        .filter(Boolean)
        .sort((left, right) => distanceSquared(left, origin) - distanceSquared(right, origin))[0] || null;
}

function findVerticalLogStackPin(bot, options = {}) {
    return analyzeVerticalLogStackPin(bot, options).pin;
}

function analyzeVerticalLogStackPin(bot, options = {}) {
    const blockNames = new Set(normalizeNameList(
        options.block_names ||
        options.blockNames ||
        options.log_blocks ||
        options.logBlocks ||
        options.block_name ||
        options.blockName ||
        options.blocks,
    ));
    if (!blockNames.size) {
        return {
            pin: null,
            blockNames: [],
            searchRange: 0,
            minStackHeight: 0,
            idealStackHeight: 0,
            pinYOffset: 0,
            foundCount: 0,
            candidates: [],
            validCandidates: [],
            reason: 'no target block names configured',
        };
    }

    const searchRange = Number.parseInt(options.search_range || options.searchRange || 32, 10) || 32;
    const count = Number.parseInt(options.count || 256, 10) || 256;
    const minStackHeight = Number.parseInt(options.min_stack_height || options.minStackHeight || 3, 10) || 3;
    const idealStackHeight = Number.parseInt(options.ideal_stack_height || options.idealStackHeight || 4, 10) || 4;
    const maxStackHeight = Number.parseInt(options.max_stack_height || options.maxStackHeight || 32, 10) || 32;
    const pinYOffset = Number.parseInt(options.pin_y_offset || options.pinYOffset || 1, 10) || 1;
    const origin = blockPosition(bot?.entity?.position) || { x: 0, y: 0, z: 0 };
    const getBlockNameAt = (coord) => {
        try {
            return normalizeLabelTarget(bot?.blockAt?.(blockLookupPosition(coord))?.name || '');
        } catch {
            return '';
        }
    };
    const isTargetLog = (coord) => blockNames.has(getBlockNameAt(coord));
    const descendToStackBottom = (coord) => {
        let current = coord;
        let guard = 0;
        while (guard < maxStackHeight) {
            const below = offsetCoord(current, 0, -1, 0);
            if (!isTargetLog(below)) {
                break;
            }
            current = below;
            guard += 1;
        }
        return current;
    };
    const measureStackHeight = (bottom) => {
        let height = 0;
        while (height < maxStackHeight && isTargetLog(offsetCoord(bottom, 0, height, 0))) {
            height += 1;
        }
        return height;
    };

    const positions = bot?.findBlocks?.({
        matching: block => blockNames.has(normalizeLabelTarget(block?.name || '')),
        maxDistance: searchRange,
        count,
    }) || [];
    const stackByBottom = new Map();
    const seenStackBottoms = new Set();
    const candidates = [];
    for (const position of positions) {
        const coord = blockPosition(position);
        if (!coord) {
            continue;
        }
        const bottom = descendToStackBottom(coord);
        const key = coordinateKey(bottom);
        if (!key || seenStackBottoms.has(key)) {
            continue;
        }
        seenStackBottoms.add(key);
        const height = measureStackHeight(bottom);
        const pin = offsetCoord(bottom, 0, pinYOffset, 0);
        const candidate = {
            bottom,
            pin,
            height,
            ideal: height >= idealStackHeight,
            distance: distanceSquared(pin, origin),
            valid: height >= minStackHeight && height > pinYOffset,
            reason: height < minStackHeight
                ? `height ${height} below required ${minStackHeight}`
                : height <= pinYOffset
                    ? `height ${height} does not reach pin offset ${pinYOffset}`
                    : 'valid stack',
        };
        candidates.push(candidate);
        if (!candidate.valid) {
            continue;
        }
        stackByBottom.set(key, candidate);
    }

    const validCandidates = [...stackByBottom.values()]
        .sort((left, right) =>
            Number(right.ideal) - Number(left.ideal) ||
            right.height - left.height ||
            left.distance - right.distance ||
            left.bottom.y - right.bottom.y
        );
    return {
        pin: validCandidates[0]?.pin || null,
        blockNames: [...blockNames],
        searchRange,
        minStackHeight,
        idealStackHeight,
        pinYOffset,
        foundCount: positions.length,
        candidates,
        validCandidates,
        reason: validCandidates.length
            ? 'valid vertical stack found'
            : positions.length
                ? `no stack with height >=${minStackHeight} and pin offset ${pinYOffset}`
                : `no ${[...blockNames].join(', ')} found within ${searchRange} blocks`,
    };
}

function parseStructuredActionMemoryLine(line = '') {
    const parts = String(line || '').trim().split(/\s+/).filter(Boolean);
    const actionIndex = parts.indexOf('ACTION');
    if (actionIndex < 0) {
        return null;
    }
    let cursor = actionIndex + 1;
    if (parts[cursor] === 'PIN') {
        cursor += 1;
    }
    const type = parts[cursor] || '';
    cursor += 1;
    const fields = {};
    for (let index = cursor; index < parts.length; index++) {
        const eq = parts[index].indexOf('=');
        if (eq <= 0) {
            continue;
        }
        fields[parts[index].slice(0, eq)] = parts[index].slice(eq + 1);
    }
    return {
        type,
        fields,
        conditional: actionIndex > 0 && parts[0] === 'IF',
        condition_text: actionIndex > 0 ? parts.slice(1, actionIndex).join(' ') : null,
    };
}

function isLavaPickupTemplateAction(lines = [], index = 0) {
    const action = parseStructuredActionMemoryLine(lines[index]);
    if (!action || action.type !== 'use_bucket') {
        return false;
    }
    if (String(action.fields.target_fluid || '').toLowerCase() === 'lava') {
        return true;
    }
    const next = parseStructuredActionMemoryLine(lines[index + 1]);
    return next?.type === 'place_fluid' && next.fields.item === 'lava_bucket';
}

function portalActionLabel(line = '', index = 0) {
    const action = parseStructuredActionMemoryLine(line);
    const type = action?.type ? action.type.replace(/_/g, ' ') : 'action';
    const kind = action?.conditional ? 'condition' : 'action';
    return `portal ${kind} ${String(index + 1).padStart(2, '0')} ${type}`;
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
        this.graphml_runtime_import = options.graphmlRuntimeImport ?? (
            path.resolve(this.baseDir) === path.resolve(process.cwd(), 'bots')
        );
        this.graphml_runtime_path = options.graphmlRuntimePath || path.resolve(
            process.cwd(),
            'src/mindcraft/public/memory-exports',
            `${safeLogFileName(this.agent.name)}.graphml`,
        );
        this.entries = [];
        this.neurons = [];
        this.memory_chunk_state = { command_counters: {} };
        this.memory_file_mtime_ms = 0;
        this.memory_file_reload_in_progress = false;
        this.memory_file_watcher_started = false;
        this.watch_external_changes = options.watchExternalChanges ?? (
            path.resolve(this.baseDir) === path.resolve(process.cwd(), 'bots')
        );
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
            breakBlockAt: options.breakBlockAt || breakBlockAt,
        };

        mkdirSync(this.agentDir, { recursive: true });
    }

    async init() {
        const loaded = this.load();
        const graphmlChanged = this.importRuntimeGraphMLOverlay();
        this.rebuildNeurons();
        const changed = await this.ensureEmbeddings();
        if (!loaded || graphmlChanged || changed) {
            this.save();
        }
        this.startExternalMemoryWatcher();
    }

    buildSeedMemory() {
        const timestamp = nowIso();
        const replay_steps = [
            ANY_LOG_SEARCH_COMMAND,
            `!collectBlocks("${SELECTED_LOG_TYPE_PLACEHOLDER}", 3)`,
            `!craftRecipe("${SELECTED_PLANK_TYPE_PLACEHOLDER}", 2)`,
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
                key: 'go_to_surface',
                label: 'go to surface',
                type: 'movement',
                category: 'movement',
                command: WATER_BUCKET_SURFACE_COMMAND,
                success_condition: 'Andy reaches the highest block in a connected 3x3 clear-sky surface region before searching for lava.',
                failure_condition: 'No reachable connected 3x3 clear-sky surface region can be reached before lava search.',
                blue_edge_target: 'search_lava',
                red_edge_target: 'failure',
            },
            {
                key: 'search_lava',
                label: 'search lava',
                type: 'search',
                category: 'search',
                command: `!searchForBlock("lava", ${LAVA_SEARCH_RANGE})`,
                internal_skill: 'lava_anchor.search_lava',
                natural_language_algorithm: LAVA_SEARCH_ALGORITHM,
                max_attempts: null,
                success_condition: `An unignored reachable source lava coordinate with air above and a dry inspection stand is found within ${LAVA_SEARCH_RANGE} blocks and stored as lava_pool_candidate.`,
                failure_condition: 'No unignored source lava with air above, dry stand, and reachable path can be found; retry from surface indefinitely while relocation keeps making progress.',
                blue_edge_target: 'verify_lava_pool',
                red_edge_target: 'move_search_again',
            },
            {
                key: 'move_search_again',
                label: 'move across surface/search again',
                type: 'movement',
                category: 'movement',
                command: LAVA_SEARCH_RETRY_COMMAND,
                internal_skill: 'lava_anchor.move_search_again',
                success_condition: 'Andy moves roughly 32 blocks away across the surface to search a new local lava area.',
                failure_condition: 'Movement/search repair fails or retry limit is exceeded.',
                blue_edge_target: 'go_to_surface',
                red_edge_target: 'failure',
            },
            {
                key: 'verify_lava_pool',
                label: 'verify lava pool',
                type: 'verifier',
                category: 'verifier',
                internal_skill: 'lava_anchor.verify_lava_pool',
                success_condition: 'Connected same-Y lava flood fill has at least 4 blocks and yields a valid 4-edge-lava anchor line, a constructable 4-source-lava fallback strip, or a partial strip that can be completed with donor lava.',
                failure_condition: 'Connected lava pool is too small or has no valid/constructable four-lava anchor line; scanned lava is ignored.',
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
                success_condition: 'Four consecutive edge lava blocks are found, a four-source-lava strip is selected with support fill, or a best 3/2/1 lava run is completed with donor lava before anchor reselection.',
                failure_condition: 'No valid or constructable four-lava line is found.',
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
                type: 'information-output',
                category: 'information',
                internal_skill: 'lava_anchor.store_portal_anchor_output',
                success_condition: 'portal_anchor_pin and portal_anchor_rot are stored in chain context and emitted forward as portal placement information.',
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
                'go_to_surface',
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
            information_edges: [
                {
                    source_chain_id: FIND_PORTAL_ANCHOR_MEMORY_ID,
                    source_node_key: 'store_portal_anchor_output',
                    target_chain_id: PORTAL_REPLAY_MEMORY_ID,
                    target_node_key: 'line_001',
                    type: 'information-reference',
                    label: 'portal anchor information',
                    information_keys: ['portal_anchor_pin', 'portal_anchor_rot'],
                },
            ],
            created_at: timestamp,
            updated_at: timestamp,
            replay_count: 0,
            last_score: null,
        };
    }

    buildFindLavaSeedMemory() {
        const timestamp = nowIso();
        const chain_nodes = [
            {
                key: 'search_lava',
                label: 'search lava',
                type: 'search',
                category: 'search',
                command: `!searchForBlock("lava", ${LAVA_SEARCH_RANGE})`,
                internal_skill: 'lava_anchor.search_lava',
                natural_language_algorithm: LAVA_SEARCH_ALGORITHM,
                max_attempts: null,
                success_condition: `An unignored reachable source lava coordinate with air above and a dry inspection stand is found within ${LAVA_SEARCH_RANGE} blocks and stored as lava_pool_candidate. This test chain stops here; it does not verify the lava pool.`,
                failure_condition: 'No unignored source lava with air above, dry stand, and reachable path can be found; move through bounded unexplored terrain and retry indefinitely while relocation keeps making progress.',
                blue_edge_target: null,
                red_edge_target: 'move_search_again',
                stored_outputs: ['lava_pool_candidate'],
            },
            {
                key: 'move_search_again',
                label: 'move across surface/search lava again',
                type: 'movement',
                category: 'movement',
                command: LAVA_SEARCH_RETRY_COMMAND,
                internal_skill: 'lava_anchor.move_search_again',
                success_condition: 'Andy moves roughly 32 blocks using bounded novelty-driven exploration before retrying local lava search.',
                failure_condition: 'Movement/search repair fails or retry limit is exceeded.',
                blue_edge_target: 'search_lava',
                red_edge_target: 'failure',
            },
        ];

        return {
            id: FIND_LAVA_MEMORY_ID,
            instruction: 'FindLava',
            goal: 'find_lava',
            aliases: [
                'find lava',
                'search lava',
                'find lava test',
            ],
            instruction_embedding: null,
            source_player: CURRENT_SENDER_PLACEHOLDER,
            requires: ['lava'],
            subgoals: [
                'search_lava',
            ],
            observed_steps: chain_nodes.map((node) => ({
                command: node.command || node.internal_skill || node.label,
                feedback: 'Curated seed node from the standalone lava-search exploration test chain.',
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
        const chain_nodes = [
            {
                key: 'find_portal_lava_anchor',
                label: 'find portal lava anchor',
                type: 'instruction',
                category: 'instruction',
                command: '!runChain("find portal lava anchor")',
                blue_edge_target: 'generate_rotated_portal_log',
                red_edge_target: 'failure',
            },
            {
                key: 'generate_rotated_portal_log',
                label: 'generate rotated portal log',
                type: 'system',
                category: 'portal-replay',
                command: `!rotatifyPortalLogFromAnchor("${PORTAL_REPLAY_TEMPLATE_FILE}", "${PORTAL_REPLAY_OUTPUT_FILE}")`,
                blue_edge_target: 'replay_portal_actions_001_to_003',
                red_edge_target: 'failure',
            },
            {
                key: 'replay_portal_actions_001_to_003',
                label: 'replay portal Actions 1-3',
                type: 'system',
                category: 'portal-replay',
                command: `!replayLog("${PORTAL_REPLAY_OUTPUT_FILE}", "failStop=true,endLine=${PORTAL_ACTION_003_REPLAY_LINE}")`,
                display_chain_reference: PORTAL_REPLAY_MEMORY_ID,
                blue_edge_target: 'verify_action_003_water_flow',
                red_edge_target: 'failure',
            },
            {
                key: 'verify_action_003_water_flow',
                label: 'verify water flowed after portal Action 3',
                type: 'verifier',
                category: 'portal-replay-verifier',
                internal_skill: 'portal_replay.verify_water_flow',
                relative_coord: PORTAL_ACTION_003_RESULT_COORD,
                timeout_ms: PORTAL_WATER_FLOW_TIMEOUT_MS,
                success_condition: 'Water occupies the transformed runtime result coordinate of portal Action 3.',
                failure_condition: 'Cobblestone routes to the targeted break repair; any other state that remains after the short block-update wait routes to failure.',
                blue_edge_target: 'replay_portal_actions_004_to_end',
                red_edge_target: 'break_action_003_cobblestone',
            },
            {
                key: 'break_action_003_cobblestone',
                label: 'break Action 3 cobblestone',
                type: 'system',
                category: 'portal-replay-repair',
                internal_skill: 'portal_replay.break_action_003_cobblestone',
                relative_coord: PORTAL_ACTION_003_RESULT_COORD,
                success_condition: 'Cobblestone at the transformed Action 3 coordinate is removed.',
                failure_condition: 'The transformed coordinate is neither water nor breakable cobblestone, or cobblestone cannot be removed.',
                blue_edge_target: 'verify_action_003_water_flow',
                red_edge_target: 'failure',
            },
            {
                key: 'replay_portal_actions_004_to_end',
                label: 'replay portal Actions 4-end',
                type: 'system',
                category: 'portal-replay',
                command: `!replayLog("${PORTAL_REPLAY_OUTPUT_FILE}", "failStop=true,startLine=${PORTAL_ACTION_004_REPLAY_LINE}")`,
                display_chain_reference: PORTAL_REPLAY_MEMORY_ID,
                blue_edge_target: 'verify_nether_portal',
                red_edge_target: 'failure',
            },
            {
                key: 'verify_nether_portal',
                label: 'verify nether portal',
                type: 'verifier',
                category: 'verifier',
                command: '!verifyNetherPortalNearAnchor()',
                blue_edge_target: null,
                red_edge_target: 'failure',
            },
        ];
        const replay_steps = chain_nodes.filter(node => node.command).map(node => node.command);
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
                PORTAL_REPLAY_TEMPLATE_FILE,
            ],
            subgoals: [
                'locate_lava_pool',
                'find_four_adjacent_lava_line',
                'select_third_lava_pin',
                'determine_pool_orientation',
                'generate_rotated_portal_log',
                'replay_portal_actions_001_to_003',
                'verify_action_003_water_flow',
                'replay_portal_actions_004_to_end',
                'verify_nether_portal',
            ],
            observed_steps: replay_steps.map((command) => ({
                command,
                feedback: 'Curated seed step from the lava-pool Nether portal casting goal.',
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

    portalTemplateActionLines() {
        const templatePaths = uniq([
            path.join(agentLogDirectory(this.agentDir, 'functional'), PORTAL_REPLAY_TEMPLATE_FILE),
            path.join(this.agentDir, 'logs', PORTAL_REPLAY_TEMPLATE_FILE),
            path.resolve('bots', 'andy', 'functional logs', PORTAL_REPLAY_TEMPLATE_FILE),
            path.resolve('bots', 'andy', 'logs', PORTAL_REPLAY_TEMPLATE_FILE),
        ]);
        for (const templatePath of templatePaths) {
            if (!existsSync(templatePath)) {
                continue;
            }
            try {
                const lines = readFileSync(templatePath, 'utf8')
                    .split(/\r?\n/)
                    .map(line => line.trim())
                    .filter(line => line.startsWith('ACTION ') || /^IF\s+.+\s+ACTION\s+/.test(line));
                if (lines.length > 0) {
                    return lines;
                }
            } catch {
                // Fall back to the curated template below; the runtime replay still reads tempreplay.txt.
            }
        }
        return [...PORTAL_TEMPLATE_ACTION_LINES];
    }

    buildPortalReplaySeedMemory() {
        const timestamp = nowIso();
        const templateLines = this.portalTemplateActionLines();
        const chain_nodes = templateLines.map((line, index) => {
            const parsed = parseStructuredActionMemoryLine(line);
            const conditional = Boolean(parsed?.conditional);
            const nextKey = index + 1 < templateLines.length
                ? `line_${String(index + 2).padStart(3, '0')}`
                : null;
            return {
                key: `line_${String(index + 1).padStart(3, '0')}`,
                label: portalActionLabel(line, index),
                type: conditional ? 'action-condition' : 'action',
                category: conditional ? 'portal-replay-condition' : 'portal-replay',
                action_lines: [line],
                action_coordinate_mode: 'portal_template_display',
                portal_replay_line_index: index + 1,
                portal_replay_template_file: PORTAL_REPLAY_TEMPLATE_FILE,
                portal_replay_output_file: PORTAL_REPLAY_OUTPUT_FILE,
                portal_replay_source: 'display_only_template_projection',
                visual_role: 'action-line',
                visual_shape: conditional ? 'backward-triangle' : 'circle',
                executable: false,
                detail: line,
                success_condition: conditional
                    ? 'The IF condition is evaluated by replayLog; the ACTION executes only when the condition is met.'
                    : 'The ACTION line is executed in sequence by the single replayLog runtime.',
                failure_condition: 'Runtime failure is reported by the enclosing replayLog command.',
                blue_edge_target: nextKey,
                red_edge_target: 'failure',
            };
        });

        return {
            id: PORTAL_REPLAY_MEMORY_ID,
            instruction: PORTAL_REPLAY_CHAIN_NAME,
            goal: 'replay_portal_template_action_chain',
            aliases: [
                'replay portal log',
                'portal template action chain',
                'portal replay action chain',
            ],
            instruction_embedding: null,
            source_player: CURRENT_SENDER_PLACEHOLDER,
            requires: [
                'portal_anchor_pin',
                PORTAL_REPLAY_OUTPUT_FILE,
            ],
            subgoals: [
                'display_conditional_portal_replay',
            ],
            observed_steps: chain_nodes.map((node) => ({
                command: node.command || node.internal_skill || node.action_lines?.[0] || node.label,
                feedback: 'Display-only node generated from the conditional portal replay template.',
                ok: true,
            })),
            replay_steps: [],
            instruction_chain_nodes: chain_nodes,
            display_only: true,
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

    isWaterBucketMemoryEntry(entry) {
        return entry?.id === WATER_BUCKET_MEMORY_ID ||
            normalizeInstructionLookup(entry?.instruction).includes('water bucket') ||
            entry?.target_item === 'water_bucket';
    }

    placeWaterBucketSurfaceCommand(commands, { ensureRetry = true } = {}) {
        if (!Array.isArray(commands)) {
            return false;
        }
        let changed = false;
        const bucketCommand = '!craftRecipe("bucket", 1)';
        const legacyWaterSearchCommand = '!searchForBlock("water", 511)';
        const waterSearchCommand = `!searchForBlock("water", ${WATER_SEARCH_RANGE})`;
        const legacyIndex = commands.indexOf(legacyWaterSearchCommand);
        if (legacyIndex >= 0 && !commands.includes(waterSearchCommand)) {
            commands[legacyIndex] = waterSearchCommand;
            changed = true;
        }
        let bucketIndex = commands.indexOf(bucketCommand);
        let waterSearchIndex = commands.indexOf(waterSearchCommand);
        if (bucketIndex < 0 || waterSearchIndex < 0 || bucketIndex > waterSearchIndex) {
            return changed;
        }

        let currentIndex = commands.indexOf(WATER_BUCKET_SURFACE_COMMAND);
        bucketIndex = commands.indexOf(bucketCommand);
        waterSearchIndex = commands.indexOf(waterSearchCommand);
        let surfaceAlreadyPlaced = currentIndex > bucketIndex && currentIndex < waterSearchIndex;
        if (currentIndex >= 0 && !surfaceAlreadyPlaced) {
            commands.splice(currentIndex, 1);
            changed = true;
            currentIndex = -1;
            bucketIndex = commands.indexOf(bucketCommand);
            waterSearchIndex = commands.indexOf(waterSearchCommand);
            surfaceAlreadyPlaced = false;
        }

        bucketIndex = commands.indexOf(bucketCommand);
        waterSearchIndex = commands.indexOf(waterSearchCommand);
        if (bucketIndex < 0 || waterSearchIndex < 0 || bucketIndex > waterSearchIndex) {
            return changed;
        }
        if (!surfaceAlreadyPlaced) {
            commands.splice(waterSearchIndex, 0, WATER_BUCKET_SURFACE_COMMAND);
            changed = true;
            waterSearchIndex += 1;
        }
        if (ensureRetry) {
            let retryIndex = commands.indexOf(WATER_SEARCH_RETRY_COMMAND);
            if (retryIndex >= 0 && retryIndex !== waterSearchIndex + 1) {
                commands.splice(retryIndex, 1);
                changed = true;
                if (retryIndex < waterSearchIndex) {
                    waterSearchIndex -= 1;
                }
                retryIndex = -1;
            }
            if (retryIndex < 0) {
                commands.splice(waterSearchIndex + 1, 0, WATER_SEARCH_RETRY_COMMAND);
                changed = true;
            }
        }
        return changed;
    }

    ensureWaterBucketObservedSurfaceStep(entry) {
        if (!Array.isArray(entry?.observed_steps)) {
            return false;
        }
        const observedCommands = entry.observed_steps.map(step => step?.command);
        if (!this.placeWaterBucketSurfaceCommand(observedCommands, { ensureRetry: false })) {
            return false;
        }

        const surfaceStep = {
            command: WATER_BUCKET_SURFACE_COMMAND,
            feedback: 'Curated water-bucket task memory step; move to surface before searching for water with a dry bucket stand.',
            ok: true,
        };
        const existingIndex = entry.observed_steps.findIndex(step => step?.command === WATER_BUCKET_SURFACE_COMMAND);
        if (existingIndex >= 0) {
            entry.observed_steps.splice(existingIndex, 1);
        }
        const waterSearchIndex = entry.observed_steps.findIndex(step => {
            const command = step?.command;
            if (command === '!searchForBlock("water", 511)') {
                step.command = `!searchForBlock("water", ${WATER_SEARCH_RANGE})`;
            }
            return step?.command === `!searchForBlock("water", ${WATER_SEARCH_RANGE})`;
        });
        const insertAt = waterSearchIndex >= 0 ? waterSearchIndex : entry.observed_steps.length;
        entry.observed_steps.splice(insertAt, 0, surfaceStep);
        return true;
    }

    waterBucketSpecKey(command = '', index = 0) {
        if (command === WATER_BUCKET_SURFACE_COMMAND) return 'go_to_surface';
        if (command === WATER_SEARCH_RETRY_COMMAND) return 'move_search_water_again';
        if (command === `!searchForBlock("water", ${WATER_SEARCH_RANGE})`) return 'search_surface_water';
        if (command === '!useOn("bucket", "water")') return 'use_on_bucket_water';
        const unit = commandToMemoryUnit(command);
        return safeChainNodeKey(unit.label || `step_${index + 1}`);
    }

    buildWaterBucketStructuredSpecs(entry) {
        const replaySteps = Array.isArray(entry.replay_steps) ? entry.replay_steps : [];
        if (!replaySteps.includes(WATER_BUCKET_SURFACE_COMMAND)) {
            return [];
        }
        const happyPathCommands = replaySteps.filter(command => command !== WATER_SEARCH_RETRY_COMMAND);
        const specs = happyPathCommands.map((command, index) => {
            const spec = this.replayStepToStructuredSpec(command, index, happyPathCommands);
            spec.key = this.waterBucketSpecKey(command, index);
            spec.memory_signal = {
                ...(spec.memory_signal || {}),
                graph_canonicalize: true,
            };
            return spec;
        });

        for (let index = 0; index < specs.length; index += 1) {
            specs[index].blue_edge_target = specs[index + 1]?.key || null;
            specs[index].red_edge_target = 'failure';
        }

        const searchIndex = specs.findIndex(spec => spec.command === `!searchForBlock("water", ${WATER_SEARCH_RANGE})`);
        if (searchIndex >= 0) {
            const searchSpec = specs[searchIndex];
            const retrySpec = this.replayStepToStructuredSpec(WATER_SEARCH_RETRY_COMMAND, searchIndex + 1, happyPathCommands);
            retrySpec.key = 'move_search_water_again';
            retrySpec.label = 'move across surface/search water again';
            retrySpec.type = 'movement';
            retrySpec.category = 'movement';
            retrySpec.success_condition = 'Andy moves 32 blocks using bounded novelty-driven exploration before returning to surface and retrying water search.';
            retrySpec.failure_condition = 'Movement/search repair fails or retry limit is exceeded.';
            retrySpec.blue_edge_target = 'go_to_surface';
            retrySpec.red_edge_target = 'failure';
            retrySpec.memory_signal = {
                ...(retrySpec.memory_signal || {}),
                graph_canonicalize: true,
            };
            searchSpec.label = 'search water';
            searchSpec.type = 'search';
            searchSpec.category = 'search';
            searchSpec.detail = 'Find source water that can be collected from an existing dry stand without swimming or being submerged.';
            searchSpec.natural_language_algorithm = WATER_SEARCH_ALGORITHM;
            searchSpec.max_attempts = WATER_SEARCH_MAX_ATTEMPTS;
            searchSpec.success_condition = 'A source-water block with reachable dry bucket stand, visibility/click reach, and a dry path is selected.';
            searchSpec.failure_condition = `No source-water block can be collected from an existing dry reachable stand within ${WATER_SEARCH_RANGE} blocks; retry from surface until waterSearchAttempts reaches ${WATER_SEARCH_MAX_ATTEMPTS}.`;
            searchSpec.red_edge_target = retrySpec.key;
            specs.splice(searchIndex + 1, 0, retrySpec);
        }
        return specs;
    }

    ensureWaterBucketStructuredSurfaceStep(entry) {
        const specs = this.buildWaterBucketStructuredSpecs(entry);
        if (!specs.length) {
            return false;
        }
        const existingCommands = entry.instruction_chain_nodes
            && Array.isArray(entry.instruction_chain_nodes)
            ? entry.instruction_chain_nodes
            .map(spec => this.sleepSpecCommand(spec))
            .filter(Boolean)
            : [];
        if (
            existingCommands.length === specs.length &&
            existingCommands.every((command, index) => command === this.sleepSpecCommand(specs[index])) &&
            JSON.stringify(entry.instruction_chain_nodes) === JSON.stringify(specs)
        ) {
            return false;
        }
        entry.instruction_chain_nodes = specs;
        entry.sleep_structured = true;
        return true;
    }

    ensureWaterBucketSurfaceStep() {
        let changed = false;
        for (const entry of this.entries) {
            if (!this.isWaterBucketMemoryEntry(entry)) {
                continue;
            }
            let entryChanged = false;
            if (this.placeWaterBucketSurfaceCommand(entry.replay_steps)) {
                entryChanged = true;
            }
            if (this.ensureWaterBucketObservedSurfaceStep(entry)) {
                entryChanged = true;
            }
            if (this.ensureWaterBucketStructuredSurfaceStep(entry)) {
                entryChanged = true;
            }
            if (entryChanged) {
                entry.updated_at = nowIso();
                changed = true;
            }
        }
        return changed;
    }

    buildCraftingTableSeedMemory() {
        const timestamp = nowIso();
        const chain_nodes = [
            {
                key: 'search_any_log',
                label: 'search any usable log',
                type: 'search',
                category: 'search',
                command: ANY_LOG_SEARCH_COMMAND,
                success_condition: 'Resolve any_log through minecraft:logs, bind selected_log_type and selected_plank_type, and navigate near the selected log cluster.',
                failure_condition: `No usable log from minecraft:logs can be found within ${ANY_LOG_SEARCH_RANGE} blocks.`,
                blue_edge_target: 'collect_logs',
                red_edge_target: 'failure',
                stored_outputs: ['selected_log_type', 'selected_plank_type', 'selected_log_coord', 'selected_cluster_id'],
            },
            {
                key: 'collect_logs',
                label: 'collect logs x1',
                type: 'upstream-bound-command',
                category: 'collect',
                command: `!collectBlocks("${SELECTED_LOG_TYPE_PLACEHOLDER}", 1)`,
                command_template: `!collectBlocks("${SELECTED_LOG_TYPE_PLACEHOLDER}", 1)`,
                binding_key: 'selected_log_type',
                block_to_break: 'log',
                verify_item: 'log',
                output_item: 'log',
                output_family: 'logs',
                target_item: 'log',
                target_count: 1,
                required_quantity: 1,
                signal_mode_supported: ['P', 'S'],
                success_condition: 'inventory logs gained >= 1 or inventory has a usable log family member',
                failure_condition: 'selected_log_type is missing/stale or log collection cannot verify a usable log after attempts/repairs.',
                blue_edge_target: 'craft_planks',
                red_edge_target: 'search_any_log',
                stored_outputs: ['log'],
            },
            {
                key: 'craft_planks',
                label: 'craft planks x4',
                type: 'upstream-bound-command',
                category: 'craft',
                command: `!craftRecipe("${SELECTED_PLANK_TYPE_PLACEHOLDER}", 4)`,
                command_template: `!craftRecipe("${SELECTED_PLANK_TYPE_PLACEHOLDER}", 4)`,
                binding_key: 'selected_plank_type',
                output_item: 'planks',
                output_family: 'planks',
                target_item: 'planks',
                target_count: 4,
                required_quantity: 4,
                signal_mode_supported: ['P', 'S'],
                success_condition: 'inventory planks >= 4 or plank-family inventory increased by 4.',
                failure_condition: 'selected_plank_type is missing or plank-family target is not verified after crafting/repair attempts.',
                blue_edge_target: 'craft_crafting_table',
                red_edge_target: 'search_any_log',
                stored_outputs: ['planks'],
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
                'search_any_log',
                'collect_logs',
                'craft_planks',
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
            type: item === 'planks' ? 'upstream-bound-command' : 'craft',
            category: 'craft',
            command: item === 'planks'
                ? `!craftRecipe("${SELECTED_PLANK_TYPE_PLACEHOLDER}", ${count})`
                : `!craftRecipe("${item}", ${count})`,
            command_template: item === 'planks'
                ? `!craftRecipe("${SELECTED_PLANK_TYPE_PLACEHOLDER}", ${count})`
                : null,
            binding_key: item === 'planks' ? 'selected_plank_type' : null,
            output_item: item,
            output_family: item === 'planks' ? 'planks' : null,
            target_item: item,
            required_quantity: count,
            signal_mode_supported: ['P', 'S'],
            success_condition: item === 'planks'
                ? `inventory planks increased by ${count} or contains at least ${count}`
                : `inventory ${item} increased by ${count} or contains at least ${count}`,
            failure_condition: item === 'planks'
                ? 'selected_plank_type is missing or plank-family target is not verified after crafting or repair attempts fail.'
                : `inventory ${item} target is not verified after crafting or repair attempts fail.`,
            blue_edge_target: next,
            red_edge_target: item === 'planks' ? 'search_any_log' : 'failure',
            stored_outputs: [item],
        });
        const searchNode = (key, label, block, next) => ({
            key,
            label,
            type: 'search',
            category: 'search',
            command: block === 'any_log' ? ANY_LOG_SEARCH_COMMAND : `!searchForBlock("${block}", 511)`,
            success_condition: block === 'any_log'
                ? 'Resolve any_log through minecraft:logs, bind selected_log_type and selected_plank_type, and navigate near the selected log cluster.'
                : `A usable ${block} source block is found.`,
            failure_condition: block === 'any_log'
                ? `No usable log from minecraft:logs can be found within ${ANY_LOG_SEARCH_RANGE} blocks.`
                : `No reachable ${block} source is found.`,
            blue_edge_target: next,
            red_edge_target: 'failure',
            stored_outputs: block === 'any_log' ? ['selected_log_type', 'selected_plank_type', 'selected_log_coord', 'selected_cluster_id'] : [],
        });
        const collectNode = (key, label, block, count, next) => ({
            key,
            label,
            type: block === 'log' ? 'upstream-bound-command' : 'collect',
            category: 'collect',
            command: block === 'log'
                ? `!collectBlocks("${SELECTED_LOG_TYPE_PLACEHOLDER}", ${count})`
                : `!collectBlocks("${block}", ${count})`,
            command_template: block === 'log'
                ? `!collectBlocks("${SELECTED_LOG_TYPE_PLACEHOLDER}", ${count})`
                : null,
            binding_key: block === 'log' ? 'selected_log_type' : null,
            block_to_break: block,
            verify_item: block === 'stone' ? 'cobblestone' : block,
            output_family: block === 'log' ? 'logs' : null,
            target_count: count,
            required_quantity: count,
            signal_mode_supported: ['P', 'S'],
            success_condition: block === 'log'
                ? `inventory logs gained >= ${count}`
                : `inventory ${block === 'stone' ? 'cobblestone' : block} gained >= ${count}`,
            failure_condition: block === 'log'
                ? 'selected_log_type is missing/stale or log collection cannot verify required family inventory gain.'
                : 'collect macro cannot verify required inventory gain after attempts/repairs.',
            blue_edge_target: next,
            red_edge_target: block === 'log' ? 'search_any_log' : 'failure',
        });
        const chain_nodes = [
            searchNode('search_any_log', 'search any usable log', 'any_log', 'collect_logs'),
            collectNode('collect_logs', 'collect logs x3', 'log', 3, 'craft_planks'),
            craftNode('craft_planks', 'craft planks x3', 'planks', 3, 'craft_crafting_table'),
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
            type: item === 'planks' ? 'upstream-bound-command' : 'craft',
            category: 'craft',
            command: item === 'planks'
                ? `!craftRecipe("${SELECTED_PLANK_TYPE_PLACEHOLDER}", ${count})`
                : `!craftRecipe("${item}", ${count})`,
            command_template: item === 'planks'
                ? `!craftRecipe("${SELECTED_PLANK_TYPE_PLACEHOLDER}", ${count})`
                : null,
            binding_key: item === 'planks' ? 'selected_plank_type' : null,
            output_item: item,
            output_family: item === 'planks' ? 'planks' : null,
            target_item: item,
            required_quantity: count,
            signal_mode_supported: ['P', 'S'],
            success_condition: item === 'planks'
                ? `inventory planks increased by ${count} or contains at least ${count}`
                : `inventory ${item} increased by ${count} or contains at least ${count}`,
            failure_condition: item === 'planks'
                ? 'selected_plank_type is missing or plank-family target is not verified after crafting or repair attempts fail.'
                : `inventory ${item} target is not verified after crafting or repair attempts fail.`,
            blue_edge_target: next,
            red_edge_target: item === 'planks' ? 'search_any_log' : 'failure',
            stored_outputs: [item],
        });
        const searchNode = (key, label, block, next) => ({
            key,
            label,
            type: 'search',
            category: 'search',
            command: block === 'any_log' ? ANY_LOG_SEARCH_COMMAND : `!searchForBlock("${block}", 511)`,
            success_condition: block === 'any_log'
                ? 'Resolve any_log through minecraft:logs, bind selected_log_type and selected_plank_type, and navigate near the selected log cluster.'
                : `A usable ${block} source block is found.`,
            failure_condition: block === 'any_log'
                ? `No usable log from minecraft:logs can be found within ${ANY_LOG_SEARCH_RANGE} blocks.`
                : `No reachable ${block} source is found.`,
            blue_edge_target: next,
            red_edge_target: 'failure',
            stored_outputs: block === 'any_log' ? ['selected_log_type', 'selected_plank_type', 'selected_log_coord', 'selected_cluster_id'] : [],
        });
        const collectNode = (key, label, block, count, next) => ({
            key,
            label,
            type: block === 'log' ? 'upstream-bound-command' : 'collect',
            category: 'collect',
            command: block === 'log'
                ? `!collectBlocks("${SELECTED_LOG_TYPE_PLACEHOLDER}", ${count})`
                : `!collectBlocks("${block}", ${count})`,
            command_template: block === 'log'
                ? `!collectBlocks("${SELECTED_LOG_TYPE_PLACEHOLDER}", ${count})`
                : null,
            binding_key: block === 'log' ? 'selected_log_type' : null,
            block_to_break: block,
            verify_item: block === 'stone' ? 'cobblestone' : block === 'iron_ore' ? 'raw_iron' : block,
            output_family: block === 'log' ? 'logs' : null,
            target_count: count,
            required_quantity: count,
            signal_mode_supported: ['P', 'S'],
            success_condition: block === 'log'
                ? `inventory logs gained >= ${count}`
                : `inventory ${block === 'stone' ? 'cobblestone' : block === 'iron_ore' ? 'raw_iron' : block} gained >= ${count}`,
            failure_condition: block === 'log'
                ? 'selected_log_type is missing/stale or log collection cannot verify required family inventory gain.'
                : 'collect macro cannot verify required inventory gain after attempts/repairs.',
            blue_edge_target: next,
            red_edge_target: block === 'log' ? 'search_any_log' : 'failure',
        });
        const chain_nodes = [
            searchNode('search_any_log', 'search any usable log', 'any_log', 'collect_logs'),
            collectNode('collect_logs', 'collect logs x5', 'log', 5, 'craft_planks'),
            craftNode('craft_planks', 'craft planks x3', 'planks', 3, 'craft_crafting_table'),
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
            {
                ...searchNode('search_gravel', 'search gravel', 'gravel', 'collect_gravel_once'),
                command: `!searchForBlock("gravel", ${GRAVEL_SEARCH_RANGE})`,
                internal_skill: 'flint_loop.search_gravel',
                natural_language_algorithm: GRAVEL_SEARCH_ALGORITHM,
                max_attempts: GRAVEL_SEARCH_MAX_ATTEMPTS,
                success_condition: `A reachable exposed gravel cluster is found within ${GRAVEL_SEARCH_RANGE} blocks with a safe dry mining spot and path.`,
                failure_condition: `No loaded gravel candidate has an accessible face, safe dry stand, line of sight, and reachable path; retry from surface until gravelSearchAttempts reaches ${GRAVEL_SEARCH_MAX_ATTEMPTS}.`,
                red_edge_target: 'move_search_gravel_again',
                stored_outputs: ['gravelSearchAttempts'],
            },
            {
                key: 'move_search_gravel_again',
                label: 'move/search gravel again',
                type: 'movement',
                category: 'movement',
                command: GRAVEL_SEARCH_RETRY_COMMAND,
                success_condition: 'Andy moves 24 blocks across the surface before retrying gravel candidate evaluation.',
                failure_condition: 'Movement/search repair fails or retry limit is exceeded.',
                blue_edge_target: 'go_to_surface_for_gravel',
                red_edge_target: 'failure',
            },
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
            blue_edge_target: 'go_to_surface_for_gravel',
            red_edge_target: 'failure',
            stored_outputs: ['stone_shovel'],
        });
        this.insertNodeBefore(chain_nodes, 'search_gravel', {
            key: 'go_to_surface_for_gravel',
            label: 'go to surface for gravel',
            type: 'movement',
            category: 'movement',
            command: '!goToSurface()',
            signal_mode_supported: ['P', 'S'],
            success_condition: 'Andy reaches a connected 3x3 clear-sky surface region before searching for gravel.',
            failure_condition: 'No reachable connected 3x3 clear-sky surface region can be reached before gravel search.',
            blue_edge_target: 'search_gravel',
            red_edge_target: 'failure',
        });
        const gravelRetryNode = chain_nodes.find(node => node.key === 'move_search_gravel_again');
        if (gravelRetryNode) {
            gravelRetryNode.blue_edge_target = 'go_to_surface_for_gravel';
            gravelRetryNode.success_edge_target = 'go_to_surface_for_gravel';
        }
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
        const comparableSeedEntry = (entry) => {
            const comparable = { ...entry };
            delete comparable.created_at;
            delete comparable.updated_at;
            delete comparable.instruction_embedding;
            delete comparable.replay_count;
            delete comparable.last_score;
            return comparable;
        };
        for (const seed of [
            this.buildSeedMemory(),
            this.buildFindPortalAnchorSeedMemory(),
            this.buildFindLavaSeedMemory(),
            this.buildPortalSeedMemory(),
            this.buildPortalReplaySeedMemory(),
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
            const nextEntry = {
                ...seed,
                instruction_embedding: existing.instruction === seed.instruction
                    ? existing.instruction_embedding ?? seed.instruction_embedding
                    : seed.instruction_embedding,
                replay_count: existing.replay_count || 0,
                last_score: existing.last_score ?? null,
                created_at: existing.created_at || seed.created_at,
                memory_chunk_state: existing.memory_chunk_state || seed.memory_chunk_state,
            };
            changed = changed ||
                JSON.stringify(comparableSeedEntry(existing)) !== JSON.stringify(comparableSeedEntry(nextEntry));
            this.entries[existingIndex] = nextEntry;
        }
        return changed;
    }

    importRuntimeGraphMLOverlay() {
        if (!this.graphml_runtime_import || !existsSync(this.graphml_runtime_path)) {
            return false;
        }

        let graph = null;
        try {
            graph = parseRuntimeGraphML(readFileSync(this.graphml_runtime_path, 'utf8'));
        } catch (error) {
            console.warn(`Failed to import runtime GraphML overlay from ${this.graphml_runtime_path}:`, error.message);
            return false;
        }

        let changed = false;
        const chainIds = new Set();
        for (const node of graph.nodes.values()) {
            for (const chainId of node.chainIds || []) {
                chainIds.add(chainId);
            }
        }

        for (const chainId of chainIds) {
            if (isSyntheticLatestSessionChainId(chainId)) {
                continue;
            }
            const existingIndex = this.entries.findIndex(entry => entry?.id === chainId);
            if (existingIndex >= 0 && !this.entries[existingIndex]?.graphml_imported) {
                continue;
            }
            const imported = this.buildRuntimeEntryFromGraphML(graph, chainId);
            if (!imported) {
                continue;
            }
            if (existingIndex === -1) {
                this.entries.push(imported);
                changed = true;
                continue;
            }

            const existing = this.entries[existingIndex];
            const comparableExisting = {
                instruction: existing.instruction,
                instruction_chain_nodes: existing.instruction_chain_nodes,
                replay_steps: existing.replay_steps,
                graphml_source_path: existing.graphml_source_path,
            };
            const comparableImported = {
                instruction: imported.instruction,
                instruction_chain_nodes: imported.instruction_chain_nodes,
                replay_steps: imported.replay_steps,
                graphml_source_path: imported.graphml_source_path,
            };
            if (JSON.stringify(comparableExisting) !== JSON.stringify(comparableImported)) {
                this.entries[existingIndex] = {
                    ...existing,
                    ...imported,
                    instruction_embedding: existing.instruction === imported.instruction
                        ? existing.instruction_embedding ?? imported.instruction_embedding
                        : imported.instruction_embedding,
                    created_at: existing.created_at || imported.created_at,
                    replay_count: existing.replay_count || 0,
                    last_score: existing.last_score ?? null,
                };
                changed = true;
            }
        }

        return changed;
    }

    buildRuntimeEntryFromGraphML(graph, chainId) {
        if (isSyntheticLatestSessionChainId(chainId)) {
            return null;
        }
        const instructionNodeId = `agent:${this.agent.name}:instruction:${chainId}`;
        const instructionNode = graph.nodes.get(instructionNodeId);
        if (!instructionNode || instructionNode.type !== 'instruction') {
            return null;
        }

        const chainNodeIds = new Set(
            [...graph.nodes.values()]
                .filter(node => node.id !== instructionNodeId && (node.chainIds || []).includes(chainId))
                .map(node => node.id),
        );
        if (!chainNodeIds.size) {
            return null;
        }

        const successEdges = graph.edges.filter(edge =>
            edge.type === 'success' &&
            (edge.chainIds || []).includes(chainId) &&
            (edge.source === instructionNodeId || chainNodeIds.has(edge.source)) &&
            chainNodeIds.has(edge.target)
        );
        const failureEdges = graph.edges.filter(edge =>
            edge.type === 'failure' &&
            (edge.chainIds || []).includes(chainId) &&
            chainNodeIds.has(edge.source)
        );
        const edgeOrder = new Map(graph.edges.map((edge, index) => [edge.id, index]));
        const firstTarget = successEdges
            .filter(edge => edge.source === instructionNodeId)
            .sort((left, right) => (edgeOrder.get(left.id) || 0) - (edgeOrder.get(right.id) || 0))[0]?.target;
        if (!firstTarget) {
            return null;
        }

        const activeIds = [];
        const visited = new Set();
        let currentId = firstTarget;
        while (currentId && chainNodeIds.has(currentId) && !visited.has(currentId)) {
            const current = graph.nodes.get(currentId);
            if (!current || current.type === 'failure') {
                break;
            }
            activeIds.push(currentId);
            visited.add(currentId);
            const nextEdge = successEdges
                .filter(edge => edge.source === currentId)
                .sort((left, right) => (edgeOrder.get(left.id) || 0) - (edgeOrder.get(right.id) || 0))[0];
            currentId = nextEdge?.target || null;
        }

        const disconnectedIds = [...chainNodeIds]
            .filter(id => !visited.has(id))
            .filter(id => graph.nodes.get(id)?.type !== 'failure')
            .sort((left, right) => {
                const leftNode = graph.nodes.get(left);
                const rightNode = graph.nodes.get(right);
                if ((leftNode?.depth || 0) !== (rightNode?.depth || 0)) {
                    return (leftNode?.depth || 0) - (rightNode?.depth || 0);
                }
                return left.localeCompare(right);
            });
        const orderedIds = [...activeIds, ...disconnectedIds];
        if (!orderedIds.length) {
            return null;
        }

        const keyByNodeId = new Map(orderedIds.map(id => [
            id,
            graphNodeKeyForChain(graph.nodes.get(id), chainId),
        ]));
        const specs = orderedIds.map((nodeId) => {
            const node = graph.nodes.get(nodeId);
            const key = keyByNodeId.get(nodeId);
            const nextEdge = successEdges
                .filter(edge => edge.source === nodeId && keyByNodeId.has(edge.target))
                .sort((left, right) => (edgeOrder.get(left.id) || 0) - (edgeOrder.get(right.id) || 0))[0];
            const failureEdge = failureEdges
                .filter(edge => edge.source === nodeId)
                .sort((left, right) => (edgeOrder.get(left.id) || 0) - (edgeOrder.get(right.id) || 0))[0];
            const rawCommand = String(node.rawCommand || node.executableCommands?.[0] || '').trim();
            const isCommand = rawCommand.startsWith('!');
            return {
                key,
                label: node.label || key,
                name: node.name || node.label || key,
                type: node.type || node.category || 'skill',
                category: node.category || node.type || 'skill',
                command: isCommand ? rawCommand : undefined,
                internal_skill: node.internalSkill || (rawCommand && !isCommand ? rawCommand : undefined),
                action_lines: node.actionLines || [],
                action_coordinate_mode: node.actionCoordinateMode || undefined,
                pin_source: node.pinSource || undefined,
                pin_output: node.pinOutput || undefined,
                pin_finder: node.pinFinder || undefined,
                natural_language_algorithm: node.naturalLanguageAlgorithm || undefined,
                semantic_text: node.semanticText || undefined,
                executable: node.executable || Boolean(rawCommand),
                success_condition: node.detail || 'GraphML runtime node completed.',
                failure_condition: 'GraphML runtime node failed or did not satisfy its success condition.',
                blue_edge_target: nextEdge ? keyByNodeId.get(nextEdge.target) : null,
                red_edge_target: failureEdge && keyByNodeId.has(failureEdge.target)
                    ? keyByNodeId.get(failureEdge.target)
                    : 'failure',
                stored_outputs: node.category === 'short-term-memory-usage'
                    ? ['stm.crafting_table_coord']
                    : [],
            };
        });

        const timestamp = nowIso();
        return {
            id: chainId,
            instruction: instructionNode.label || chainId,
            aliases: [chainId],
            instruction_embedding: null,
            source_player: CURRENT_SENDER_PLACEHOLDER,
            observed_steps: specs.map(spec => ({
                command: spec.command || spec.internal_skill || spec.label,
                feedback: `Imported from GraphML runtime overlay ${path.basename(this.graphml_runtime_path)}.`,
                ok: true,
            })),
            replay_steps: specs.filter(spec => spec.command).map(spec => spec.command),
            instruction_chain_nodes: specs,
            graphml_imported: true,
            graphml_source_path: this.graphml_runtime_path,
            created_at: timestamp,
            updated_at: timestamp,
            replay_count: 0,
            last_score: null,
        };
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

        const filteredEntries = this.entries.filter((entry) => !isSyntheticLatestSessionEntry(entry));
        if (filteredEntries.length !== this.entries.length) {
            this.entries = filteredEntries;
            changed = true;
        }

        if (this.ensureWaterBucketSurfaceStep()) {
            changed = true;
        }

        if (this.mergeSeedMemory()) {
            changed = true;
        }
        for (const entry of this.entries) {
            const explicitOrigin = String(entry?.origin || '').trim().toLowerCase();
            const origin = ['human', 'codex'].includes(explicitOrigin)
                ? explicitOrigin
                : (entry?.chain_type === 'hippocampal_proposal' || entry?.hippocampal_proposal ? 'codex' : 'human');
            if (entry.origin !== origin) {
                entry.origin = origin;
                changed = true;
            }
        }
        this.memory_file_mtime_ms = this.getMemoryFileMtime();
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
        this.memory_file_mtime_ms = this.getMemoryFileMtime();
        try {
            refreshStaticMemoryGraphAsset();
        } catch (snapshotError) {
            console.warn('Failed to refresh static memory graph asset:', snapshotError.message);
        }
    }

    getMemoryFileMtime() {
        try {
            return statSync(this.memory_fp).mtimeMs;
        } catch {
            return 0;
        }
    }

    reloadExternalMemoryIfChanged() {
        if (this.memory_file_reload_in_progress) {
            return false;
        }

        const current_mtime = this.getMemoryFileMtime();
        if (!current_mtime || current_mtime <= this.memory_file_mtime_ms) {
            return false;
        }

        this.memory_file_reload_in_progress = true;
        try {
            this.load();
            this.rebuildNeurons();
            console.log(`[TaskMemory] Reloaded external memory update from ${this.memory_fp}`);
            return true;
        } finally {
            this.memory_file_reload_in_progress = false;
        }
    }

    startExternalMemoryWatcher() {
        if (!this.watch_external_changes || this.memory_file_watcher_started) {
            return;
        }

        this.memory_file_watcher_started = true;
        watchFile(this.memory_fp, { interval: 500, persistent: false }, () => {
            this.reloadExternalMemoryIfChanged();
        });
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

        if (command.startsWith('!saveTaskMemory') || command.startsWith('!startTaskMemory') || command.startsWith('!learn')) {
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
            '[replay_abort]',
            'replayaborterror',
            'replay aborted',
            'trusted code execution failed',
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

    storeLearnedCandidate(candidate) {
        if (!candidate?.id) {
            return null;
        }

        this.memory_chunk_state ||= {};
        this.memory_chunk_state.learned_candidates ||= [];

        const timestamp = nowIso();
        const stored = {
            ...candidate,
            status: candidate.status || 'pending_approval',
            updated_at: timestamp,
        };

        const existingIndex = this.memory_chunk_state.learned_candidates.findIndex(entry => entry.id === stored.id);
        if (existingIndex >= 0) {
            this.memory_chunk_state.learned_candidates[existingIndex] = {
                ...this.memory_chunk_state.learned_candidates[existingIndex],
                ...stored,
            };
        } else {
            this.memory_chunk_state.learned_candidates.unshift(stored);
        }

        this.memory_chunk_state.learned_candidates = this.memory_chunk_state.learned_candidates.slice(0, 50);
        this.save();
        return stored;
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
            const timeout_ms = taskMemoryEmbeddingTimeoutMs();
            return await withTaskMemoryTimeout(
                embedding_model.embed(text),
                timeout_ms,
                `Task memory embedding timed out after ${timeout_ms}ms`,
            );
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
        const explicitTarget = normalizeLabelTarget(entry?.target_item || '');
        const target_item = explicitTarget && !explicitTarget.includes('{{')
            ? explicitTarget
            : this.extractTargetItem(entry.instruction, entry.replay_steps);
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

        for (const concept_id of BASE_CONCEPT_WEB_IDS) {
            if (!neuron_map[concept_id]) {
                neuron_map[concept_id] = {
                    ...this.createNeuron(concept_id),
                    connections: new Set(),
                };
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
            detail: 'Default failure node. Decodes known failure reasons, runs deterministic repair chains, and returns S-signal to the failed source node when repair succeeds.',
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
            success_condition: 'Known failure reason is repaired and the source node is retried by S-signal.',
            failure_condition: 'Unknown reason, repair failure, or more than 3 signals from the same source routes to final failure.',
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
            const type = spec.type || spec.category || 'skill';
            const actionLines = nodeActionLines(spec);
            const isActionNode = isActionNodeType({ ...spec, type });
            const isPinFinderNode = isPinFinderNodeType({ ...spec, type });
            const isSemanticNode = isSemanticNodeType({ ...spec, type });
            const payload = command
                ? this.buildExecutablePayloadFromCommand(command, spec.label)
                : isActionNode
                    ? {
                        executable: spec.executable !== false && actionLines.length > 0,
                        executable_commands: [],
                        skills: spec.executable === false ? [] : [{ command: 'action_node.replay_actions', args: [] }],
                        non_executable_reason: spec.executable === false
                            ? 'Display-only replay-log projection; replayLog owns execution.'
                            : actionLines.length
                                ? null
                            : 'Action node has no ACTION lines.',
                    }
                : isPinFinderNode
                    ? {
                        executable: true,
                        executable_commands: [],
                        skills: [{ command: 'pin_finder.execute', args: [] }],
                        non_executable_reason: null,
                    }
                : isSemanticNode
                    ? {
                        executable: true,
                        executable_commands: [],
                        skills: [{ command: 'semantic.observe', args: [] }],
                        non_executable_reason: null,
                    }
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
                name: spec.name || spec.label || key,
                key,
                type,
                category: spec.category || type,
                raw_command: command,
                command_template: spec.command_template || spec.commandTemplate || (String(command || '').includes('{{') ? command : null),
                last_resolved_command: spec.last_resolved_command || spec.lastResolvedCommand || null,
                binding_key: spec.binding_key || spec.bindingKey || null,
                detail: spec.detail || spec.success_condition || spec.label || key,
                semantic_text: spec.semantic_text || spec.semanticText || null,
                action_lines: actionLines,
                action_coordinate_mode: spec.action_coordinate_mode || spec.coordinate_mode || spec.actionCoordinateMode || null,
                portal_replay_line_index: spec.portal_replay_line_index || spec.portalReplayLineIndex || null,
                portal_replay_segment_end_line: spec.portal_replay_segment_end_line || spec.portalReplaySegmentEndLine || null,
                portal_replay_template_file: spec.portal_replay_template_file || spec.portalReplayTemplateFile || null,
                portal_replay_output_file: spec.portal_replay_output_file || spec.portalReplayOutputFile || null,
                portal_replay_source: spec.portal_replay_source || spec.portalReplaySource || null,
                display_chain_reference: spec.display_chain_reference || spec.displayChainReference || null,
                visual_role: spec.visual_role || spec.visualRole || null,
                visual_shape: spec.visual_shape || spec.visualShape || null,
                target_fluid: spec.target_fluid || spec.targetFluid || null,
                relative_coord: spec.relative_coord || spec.relativeCoord || null,
                pin_source: spec.pin_source || spec.pinSource || null,
                pin_output: spec.pin_output || spec.pinOutput ||
                    (typeof spec.stores_pin === 'string' ? spec.stores_pin : null) ||
                    (typeof spec.storesPin === 'string' ? spec.storesPin : null),
                stores_pin: Boolean(spec.stores_pin || spec.storesPin || spec.pin_output || spec.pinOutput),
                pin_finder: spec.pin_finder || spec.pinFinder || null,
                natural_language_algorithm: spec.natural_language_algorithm || spec.algorithm_description || spec.algorithm || null,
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
                output_family: spec.output_family || spec.outputFamily || null,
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
                command_template: String(command || '').includes('{{') ? command : null,
                last_resolved_command: null,
                binding_key: collect_macro?.bindingKey || craft_macro?.bindingKey || null,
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
                output_family: collect_macro?.outputFamily || craft_macro?.outputFamily || null,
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
        this.reloadExternalMemoryIfChanged();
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

    sleepSpecSemanticKey(spec, index) {
        return JSON.stringify({
            type: spec?.type || spec?.category || 'skill',
            label: normalizeInstructionLookup(spec?.label || spec?.key || `step_${index + 1}`),
            internal_skill: spec?.internal_skill || spec?.internalSkill || null,
            output_item: spec?.output_item || spec?.target_item || null,
            verify_item: spec?.verify_item || null,
        });
    }

    sleepRecordAnalysisKey(record) {
        return record?.canonicalKey || `semantic:${record?.normalizedSemanticKey || record?.identity || record?.id || 'unknown'}`;
    }

    sleepRecordIsSpatialOrContextSpecific(record) {
        const spec = record?.spec || {};
        const text = [
            record?.label,
            record?.command,
            spec.type,
            spec.category,
            spec.internal_skill,
            spec.internalSkill,
        ].filter(Boolean).join(' ').toLowerCase();
        return /\bportal\b|\blava_anchor\b|\breplaylog\b|\brotatify\b|\bcoordinate\b|\bspatial\b|\blava[_ -]?pool\b/.test(text);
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
        const surfaceStep = command === WATER_BUCKET_SURFACE_COMMAND;
        return {
            key,
            label: unit.label,
            type: surfaceStep ? 'movement' : unit.category || 'skill',
            category: surfaceStep ? 'movement' : unit.category || 'skill',
            detail: surfaceStep ? unit.detail : null,
            command,
            block_to_break: collect?.blockToBreak || null,
            verify_item: collect?.verifyItem || null,
            target_count: collect?.targetCount || null,
            pure_command: collect?.pureActionCommand || null,
            output_item: craft?.item || smelt?.outputItem || null,
            target_item: craft?.item || smelt?.outputItem || collect?.verifyItem || null,
            required_quantity: craft?.targetCount || smelt?.targetCount || collect?.targetCount || null,
            success_condition: surfaceStep
                ? 'Andy is standing on the highest block in a valid connected 3x3 clear-sky surface region.'
                : collect?.successCondition || null,
            failure_condition: surfaceStep
                ? 'No reachable connected 3x3 clear-sky surface region can be reached.'
                : collect?.failCondition || 'Node fails if its explicit success condition cannot be satisfied.',
            signal_mode_supported: (surfaceStep || collect || craft || smelt) ? ['P', 'S'] : [],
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
                const normalizedSemanticKey = this.sleepSpecSemanticKey(spec, index);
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
                    normalizedSemanticKey,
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
                    node_type: record.spec.type || record.spec.category || 'skill',
                    command: record.command || null,
                    canonical_command_key: record.canonicalKey,
                    normalized_semantic_key: record.normalizedSemanticKey,
                    success_condition: record.spec.success_condition || record.spec.successCondition || null,
                    failure_condition: record.spec.failure_condition || record.spec.failureCondition || record.spec.fail_condition || null,
                    output_item: record.spec.output_item || record.spec.target_item || null,
                    verify_item: record.spec.verify_item || null,
                    required_quantity: record.spec.required_quantity ?? record.spec.target_count ?? null,
                    description: record.spec.description || record.spec.detail || null,
                    blue_success_target: record.spec.blue_edge_target ?? record.spec.success_edge_target ?? record.spec.next ?? null,
                    red_failure_target: record.spec.red_edge_target ?? record.spec.failure_edge_target ?? null,
                    is_spatial_or_context_specific: this.sleepRecordIsSpatialOrContextSpecific(record),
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

    sleepChainName(chainOrEntry) {
        const entry = chainOrEntry?.entry || chainOrEntry;
        return entry?.instruction || entry?.id || 'unknown chain';
    }

    sleepUsedByList(usedBy) {
        if (usedBy instanceof Map) {
            return [...usedBy.entries()]
                .sort((left, right) => String(left[1]).localeCompare(String(right[1])) || String(left[0]).localeCompare(String(right[0])))
                .map(([chain_id, instruction]) => ({ chain_id, instruction }));
        }
        return [];
    }

    sleepUsedByNames(usedBy) {
        return this.sleepUsedByList(usedBy).map(item => item.instruction || item.chain_id);
    }

    sleepEdgeKey(fromKey, toKey) {
        return JSON.stringify({ from: fromKey, to: toKey, type: 'success' });
    }

    sleepPathStrength(edges = []) {
        if (!edges.length) {
            return 0;
        }
        return Math.min(...edges.map(edge => edge.distinct_chain_count || edge.chainIds?.size || 0));
    }

    sleepPathUsedBy(edges = []) {
        if (!edges.length) {
            return [];
        }
        const [first, ...rest] = edges;
        let ids = new Set(first.chainIds || []);
        for (const edge of rest) {
            const next = new Set(edge.chainIds || []);
            ids = new Set([...ids].filter(id => next.has(id)));
        }
        const usedBy = new Map();
        for (const id of ids) {
            const instruction = first.usedBy?.get(id) || id;
            usedBy.set(id, instruction);
        }
        return this.sleepUsedByNames(usedBy);
    }

    sleepPathContains(longKeys = [], shortKeys = []) {
        if (!shortKeys.length || shortKeys.length > longKeys.length) {
            return false;
        }
        for (let start = 0; start <= longKeys.length - shortKeys.length; start += 1) {
            const matches = shortKeys.every((key, offset) => key === longKeys[start + offset]);
            if (matches) {
                return true;
            }
        }
        return false;
    }

    renderSleepSignalPath(nodes = [], edges = []) {
        if (!nodes.length) {
            return '(empty)';
        }
        const parts = [];
        nodes.forEach((node, index) => {
            const label = node.label || node.representative_label || node.canonical_node_key || 'unknown';
            const count = node.count ?? node.distinct_chain_count ?? node.canonical_distinct_chain_count ?? 1;
            parts.push(`${label}(${count})`);
            if (index < edges.length) {
                const strength = edges[index]?.strength ?? edges[index]?.distinct_chain_count ?? 1;
                parts.push(`-[${strength}]->`);
            }
        });
        return parts.join(' ');
    }

    findSleepParentSegmentsForPath(model, nodeKeys = []) {
        if (!nodeKeys.length) {
            return [];
        }
        const segments = [];
        for (const chain of model.chains) {
            const ordered = chain.nodes.filter(record => record.eligible).sort((left, right) => left.index - right.index);
            const keys = ordered.map(record => this.sleepRecordAnalysisKey(record));
            for (let start = 0; start <= keys.length - nodeKeys.length; start += 1) {
                const matches = nodeKeys.every((key, offset) => key === keys[start + offset]);
                if (!matches) {
                    continue;
                }
                const first = ordered[start];
                const last = ordered[start + nodeKeys.length - 1];
                segments.push({
                    chain_id: chain.entry.id,
                    chain: this.sleepChainName(chain),
                    start_index: first.index,
                    end_index: last.index,
                    start_node_key: first.key,
                    end_node_key: last.key,
                    range: `${first.label} ... ${last.label}`,
                    node_locations: ordered.slice(start, start + nodeKeys.length).map(record => `${chain.entry.id}:${record.key}`),
                });
            }
        }
        return segments;
    }

    buildSleepStrongPathAnalysis({ canonicalNodes, canonicalEdges, model, threshold = 3 }) {
        const strongEdges = [...canonicalEdges.values()]
            .filter(edge => edge.distinct_chain_count >= threshold);
        const outgoing = new Map();
        const incoming = new Map();
        for (const edge of strongEdges) {
            if (!outgoing.has(edge.from_key)) {
                outgoing.set(edge.from_key, []);
            }
            if (!incoming.has(edge.to_key)) {
                incoming.set(edge.to_key, []);
            }
            outgoing.get(edge.from_key).push(edge);
            incoming.get(edge.to_key).push(edge);
        }
        for (const edges of [...outgoing.values(), ...incoming.values()]) {
            edges.sort((left, right) =>
                right.distinct_chain_count - left.distinct_chain_count ||
                left.to.localeCompare(right.to)
            );
        }

        const compatibleUsedBySize = (edges) => this.sleepPathUsedBy(edges).length;
        const buildPathFromEdge = (seed) => {
            const edges = [seed];
            const nodes = [seed.from_key, seed.to_key];
            const seen = new Set(nodes);
            let extended = true;
            while (extended) {
                extended = false;
                const first = nodes[0];
                const inEdges = incoming.get(first) || [];
                if (inEdges.length === 1 && !seen.has(inEdges[0].from_key) && compatibleUsedBySize([inEdges[0], ...edges]) >= threshold) {
                    edges.unshift(inEdges[0]);
                    nodes.unshift(inEdges[0].from_key);
                    seen.add(inEdges[0].from_key);
                    extended = true;
                }
                const last = nodes.at(-1);
                const outEdges = outgoing.get(last) || [];
                if (outEdges.length === 1 && !seen.has(outEdges[0].to_key) && compatibleUsedBySize([...edges, outEdges[0]]) >= threshold) {
                    edges.push(outEdges[0]);
                    nodes.push(outEdges[0].to_key);
                    seen.add(outEdges[0].to_key);
                    extended = true;
                }
            }
            return { nodeKeys: nodes, edges };
        };

        const pathBySignature = new Map();
        for (const edge of strongEdges) {
            const path = buildPathFromEdge(edge);
            const signature = JSON.stringify(path.nodeKeys);
            if (!pathBySignature.has(signature)) {
                pathBySignature.set(signature, path);
            }
        }
        for (const path of [...pathBySignature.values()]) {
            for (let start = 0; start < path.nodeKeys.length - 1; start += 1) {
                for (let end = start + 1; end < path.nodeKeys.length; end += 1) {
                    if (start === 0 && end === path.nodeKeys.length - 1) {
                        continue;
                    }
                    const nodeKeys = path.nodeKeys.slice(start, end + 1);
                    const edges = path.edges.slice(start, end);
                    if (edges.length < 1) {
                        continue;
                    }
                    const signature = JSON.stringify(nodeKeys);
                    if (!pathBySignature.has(signature)) {
                        pathBySignature.set(signature, { nodeKeys, edges });
                    }
                }
            }
        }

        const rejected = [];
        const candidates = [...pathBySignature.values()]
            .map(path => {
                const nodes = path.nodeKeys.map(key => canonicalNodes.get(key)).filter(Boolean);
                const spatial = nodes.some(node => node.is_spatial_or_context_specific);
                const strength = this.sleepPathStrength(path.edges);
                const usedBy = this.sleepPathUsedBy(path.edges);
                return {
                    nodeKeys: path.nodeKeys,
                    edges: path.edges,
                    nodes,
                    strength,
                    used_by: usedBy,
                    spatial,
                    signature: JSON.stringify(path.nodeKeys),
                };
            })
            .filter(path => path.nodes.length >= 2)
            .sort((left, right) =>
                right.nodeKeys.length - left.nodeKeys.length ||
                right.strength - left.strength ||
                left.nodes[0].representative_label.localeCompare(right.nodes[0].representative_label)
            );

        const eligible = [];
        for (const path of candidates) {
            if (path.spatial) {
                rejected.push({
                    candidate: path.nodes.map(node => node.representative_label).join(' -> '),
                    reason: 'spatial/context-specific nodes excluded from automatic chunking',
                    strength: path.strength,
                });
                continue;
            }
            const containing = eligible.find(existing => this.sleepPathContains(existing.nodeKeys, path.nodeKeys));
            const keepStrongerLongSubpath = path.nodeKeys.length >= 4 && path.strength > (containing?.strength || 0);
            if (containing && containing.nodeKeys.length > path.nodeKeys.length && !keepStrongerLongSubpath) {
                continue;
            }
            eligible.push(path);
        }

        const important = eligible.map((path, index) => {
            const importantPathId = `important_path${index + 1}`;
            return {
                path_id: importantPathId,
                strength: path.strength,
                status: 'eligible_for_chunk_proposal',
                used_by: path.used_by,
                node_keys: path.nodeKeys,
                nodes: path.nodes.map(node => ({
                    canonical_node_key: node.canonical_node_key,
                    representative_label: node.representative_label,
                    distinct_chain_count: node.distinct_chain_count,
                })),
                edges: path.edges.map(edge => ({
                    edge_key: edge.edge_key,
                    from: edge.from,
                    to: edge.to,
                    distinct_chain_count: edge.distinct_chain_count,
                    used_by: this.sleepUsedByNames(edge.usedBy),
                })),
                rendered: this.renderSleepSignalPath(
                    path.nodes.map(node => ({ label: node.representative_label, count: node.distinct_chain_count })),
                    path.edges.map(edge => ({ strength: edge.distinct_chain_count }))
                ),
            };
        });

        const singleEdgeSubsumed = [];
        for (const edge of strongEdges) {
            const shortKeys = [edge.from_key, edge.to_key];
            const containingIndex = important.findIndex(path =>
                path.node_keys.length > shortKeys.length &&
                this.sleepPathContains(path.node_keys, shortKeys)
            );
            if (containingIndex < 0) {
                continue;
            }
            const fromNode = canonicalNodes.get(edge.from_key);
            const toNode = canonicalNodes.get(edge.to_key);
            if (!fromNode || !toNode) {
                continue;
            }
            singleEdgeSubsumed.push({
                path_id: `subsumed_path${singleEdgeSubsumed.length + 1}`,
                strength: edge.distinct_chain_count,
                status: `subsumed_by_${important[containingIndex].path_id}`,
                used_by: this.sleepUsedByNames(edge.usedBy),
                node_keys: shortKeys,
                nodes: [fromNode, toNode].map(node => ({
                    canonical_node_key: node.canonical_node_key,
                    representative_label: node.representative_label,
                    distinct_chain_count: node.distinct_chain_count,
                })),
                edges: [{
                    edge_key: edge.edge_key,
                    from: edge.from,
                    to: edge.to,
                    distinct_chain_count: edge.distinct_chain_count,
                    used_by: this.sleepUsedByNames(edge.usedBy),
                }],
                rendered: this.renderSleepSignalPath(
                    [
                        { label: fromNode.representative_label, count: fromNode.distinct_chain_count },
                        { label: toNode.representative_label, count: toNode.distinct_chain_count },
                    ],
                    [{ strength: edge.distinct_chain_count }]
                ),
            });
        }

        const duplicateNodeRejections = [...canonicalNodes.values()]
            .filter(node => node.distinct_chain_count >= threshold)
            .map(node => ({
                candidate: node.representative_label,
                reason: 'single duplicate node only; unsafe to merge directly because outgoing contexts differ',
                distinct_chain_count: node.distinct_chain_count,
            }));

        return {
            strongEdges,
            importantStrongPaths: [...important, ...singleEdgeSubsumed],
            eligibleImportantPaths: important,
            rejectedCandidates: [...rejected, ...duplicateNodeRejections],
        };
    }

    buildSleepTemporaryAnalysis(model, { threshold = 3 } = {}) {
        const canonicalNodes = new Map();
        const canonicalEdges = new Map();
        const cellByLocation = new Map(model.storageCells.map(cell => [cell.location, cell]));
        const ensureNode = (record, chain) => {
            const key = this.sleepRecordAnalysisKey(record);
            if (!canonicalNodes.has(key)) {
                canonicalNodes.set(key, {
                    canonical_node_key: key,
                    canonical_command_key: record.canonicalKey,
                    normalized_semantic_key: record.normalizedSemanticKey,
                    representative_label: record.label,
                    representative_command: record.command || null,
                    command_name: record.canonical?.commandName || null,
                    args: record.canonical?.args || null,
                    chainIds: new Set(),
                    usedBy: new Map(),
                    occurrences: [],
                    is_spatial_or_context_specific: this.sleepRecordIsSpatialOrContextSpecific(record),
                });
            }
            const node = canonicalNodes.get(key);
            node.chainIds.add(chain.entry.id);
            node.usedBy.set(chain.entry.id, this.sleepChainName(chain));
            node.occurrences.push({
                chain_id: chain.entry.id,
                instruction: this.sleepChainName(chain),
                node_key: record.key,
                node_label: record.label,
                node_index: record.index,
                location: `${chain.entry.id}:${record.key}`,
            });
            return node;
        };

        for (const chain of model.chains) {
            for (const record of chain.nodes) {
                if (!record.eligible) {
                    continue;
                }
                ensureNode(record, chain);
            }
            for (const edge of chain.edges) {
                if (edge.type !== 'success' || !edge.source?.eligible || !edge.target?.eligible) {
                    continue;
                }
                const fromKey = this.sleepRecordAnalysisKey(edge.source);
                const toKey = this.sleepRecordAnalysisKey(edge.target);
                const edgeKey = this.sleepEdgeKey(fromKey, toKey);
                if (!canonicalEdges.has(edgeKey)) {
                    canonicalEdges.set(edgeKey, {
                        edge_key: edgeKey,
                        from_key: fromKey,
                        to_key: toKey,
                        from: edge.source.label,
                        to: edge.target.label,
                        chainIds: new Set(),
                        usedBy: new Map(),
                        occurrences: [],
                    });
                }
                const canonicalEdge = canonicalEdges.get(edgeKey);
                canonicalEdge.chainIds.add(chain.entry.id);
                canonicalEdge.usedBy.set(chain.entry.id, this.sleepChainName(chain));
                canonicalEdge.occurrences.push({
                    chain_id: chain.entry.id,
                    instruction: this.sleepChainName(chain),
                    from_location: `${chain.entry.id}:${edge.source.key}`,
                    to_location: `${chain.entry.id}:${edge.target.key}`,
                    from_node_key: edge.source.key,
                    to_node_key: edge.target.key,
                });
            }
        }

        for (const node of canonicalNodes.values()) {
            node.distinct_chain_count = node.chainIds.size;
            node.used_by = this.sleepUsedByList(node.usedBy);
        }
        for (const edge of canonicalEdges.values()) {
            edge.distinct_chain_count = edge.chainIds.size;
            edge.used_by = this.sleepUsedByList(edge.usedBy);
        }

        for (const chain of model.chains) {
            for (const record of chain.nodes) {
                if (!record.eligible) {
                    continue;
                }
                const key = this.sleepRecordAnalysisKey(record);
                const canonicalNode = canonicalNodes.get(key);
                const cell = cellByLocation.get(`${chain.entry.id}:${record.key}`);
                if (!cell || !canonicalNode) {
                    continue;
                }
                const outgoingStrengths = record.outgoing
                    .filter(edge => edge.type === 'success')
                    .map(edge => canonicalEdges.get(this.sleepEdgeKey(key, this.sleepRecordAnalysisKey(edge.target))))
                    .filter(Boolean)
                    .map(edge => ({
                        to: edge.to,
                        to_key: edge.to_key,
                        distinct_chain_count: edge.distinct_chain_count,
                    }));
                cell.sleep_analysis = {
                    p_visited: true,
                    canonical_node_key: key,
                    canonical_distinct_chain_count: canonicalNode.distinct_chain_count,
                    outgoing_blue_edge_strengths: outgoingStrengths,
                    counter_persistence: false,
                };
            }
        }

        const canonicalNodeCounts = [...canonicalNodes.values()]
            .sort((left, right) =>
                right.distinct_chain_count - left.distinct_chain_count ||
                left.representative_label.localeCompare(right.representative_label)
            )
            .map(node => ({
                canonical_node_key: node.canonical_node_key,
                canonical_command_key: node.canonical_command_key,
                normalized_semantic_key: node.normalized_semantic_key,
                representative_label: node.representative_label,
                representative_command: node.representative_command,
                command_name: node.command_name,
                args: node.args,
                distinct_chain_count: node.distinct_chain_count,
                used_by: node.used_by,
                occurrences: node.occurrences,
                is_spatial_or_context_specific: node.is_spatial_or_context_specific,
            }));

        const canonicalEdgeStrengths = [...canonicalEdges.values()]
            .sort((left, right) =>
                right.distinct_chain_count - left.distinct_chain_count ||
                left.from.localeCompare(right.from) ||
                left.to.localeCompare(right.to)
            )
            .map(edge => ({
                edge_key: edge.edge_key,
                from_key: edge.from_key,
                to_key: edge.to_key,
                from: edge.from,
                to: edge.to,
                distinct_chain_count: edge.distinct_chain_count,
                used_by: edge.used_by,
                occurrences: edge.occurrences,
            }));

        const pPaths = model.chains.map((chain, index) => {
            const ordered = chain.nodes.filter(record => record.eligible).sort((left, right) => left.index - right.index);
            const nodes = ordered.map(record => {
                const key = this.sleepRecordAnalysisKey(record);
                const canonicalNode = canonicalNodes.get(key);
                return {
                    canonical_node_key: key,
                    label: record.label,
                    location: `${chain.entry.id}:${record.key}`,
                    count: canonicalNode?.distinct_chain_count || 1,
                };
            });
            const edges = [];
            for (let nodeIndex = 0; nodeIndex < ordered.length - 1; nodeIndex += 1) {
                const from = ordered[nodeIndex];
                const to = ordered[nodeIndex + 1];
                const canonicalEdge = canonicalEdges.get(this.sleepEdgeKey(this.sleepRecordAnalysisKey(from), this.sleepRecordAnalysisKey(to)));
                edges.push({
                    from: from.label,
                    to: to.label,
                    strength: canonicalEdge?.distinct_chain_count || 1,
                });
            }
            return {
                p_path_id: `p_path${index + 1}`,
                chain_id: chain.entry.id,
                chain: this.sleepChainName(chain),
                nodes,
                edges,
                rendered: this.renderSleepSignalPath(nodes, edges),
            };
        });

        const strongPathAnalysis = this.buildSleepStrongPathAnalysis({
            canonicalNodes,
            canonicalEdges,
            model,
            threshold,
        });

        const gTouch = new Map();
        const gTraversalTraces = strongPathAnalysis.eligibleImportantPaths.map((path, index) => {
            const gPathId = `g_path${index + 1}`;
            for (const key of path.node_keys) {
                gTouch.set(key, (gTouch.get(key) || 0) + 1);
            }
            return {
                g_path_id: gPathId,
                origin: path.nodes[0]?.representative_label || 'unknown',
                threshold,
                nodes: path.nodes.map(node => ({
                    canonical_node_key: node.canonical_node_key,
                    label: node.representative_label,
                    temporary_g_touch_count: gTouch.get(node.canonical_node_key) || 1,
                })),
                edges: path.edges.map(edge => ({
                    edge_key: edge.edge_key,
                    from: edge.from,
                    to: edge.to,
                    distinct_chain_count: edge.distinct_chain_count,
                })),
                strength: path.strength,
                used_by: path.used_by,
                stop_reason: 'next edge strength below threshold or branch boundary',
                rendered: this.renderSleepSignalPath(
                    path.nodes.map(node => ({ label: node.representative_label, count: node.distinct_chain_count })),
                    path.edges.map(edge => ({ strength: edge.distinct_chain_count }))
                ),
            };
        });

        const gTouchCounts = [...gTouch.entries()]
            .map(([canonical_node_key, count]) => ({
                canonical_node_key,
                representative_label: canonicalNodes.get(canonical_node_key)?.representative_label || canonical_node_key,
                count,
            }))
            .sort((left, right) => right.count - left.count || left.representative_label.localeCompare(right.representative_label));

        const dCandidates = gTraversalTraces.map((trace, index) => {
            const nodeKeys = trace.nodes.map(node => node.canonical_node_key);
            const first = trace.nodes[0]?.label || 'unknown';
            const last = trace.nodes.at(-1)?.label || 'unknown';
            const signature = JSON.stringify(nodeKeys);
            const hash = createHash('sha1').update(signature).digest('hex').slice(0, 12);
            return {
                proposal_id: `d_path${index + 1}`,
                proposed_visible_name: `chunk ${first} to ${last}`,
                internal_stable_id: `sleep-chunk-${hash}`,
                nodes_in_order: trace.nodes.map(node => node.label),
                node_keys_in_order: nodeKeys,
                blue_edges_in_order: trace.edges,
                relevant_red_edges_if_preserved: [],
                strength: trace.strength,
                used_by_chains: trace.used_by,
                parent_segments_that_would_be_replaced: this.findSleepParentSegmentsForPath(model, nodeKeys),
                exact_match_or_family_generalization: 'exact_command_match',
                safety_warnings: [
                    'proposal only; executable memory was not rewritten',
                    'review incoming/outgoing parent context before approving chunk creation',
                ],
                apply: false,
                status: 'proposal only; awaiting user approval',
            };
        });

        const commandCounters = {};
        for (const node of canonicalNodeCounts) {
            if (!node.canonical_command_key) {
                continue;
            }
            commandCounters[node.canonical_command_key] = {
                canonical_command_key: node.canonical_command_key,
                command_name: node.command_name,
                args: node.args,
                temporary_distinct_chain_count: node.distinct_chain_count,
                occurrence_count: node.occurrences.length,
                counter_persistence: false,
            };
        }

        return {
            p_traversal_completed: true,
            source: 'task_memories_only',
            threshold,
            chains_scanned: model.chains.length,
            node_occurrences_visited: model.storageCells.length,
            canonical_node_counts: canonicalNodeCounts,
            canonical_edge_strengths: canonicalEdgeStrengths,
            p_signal_paths: pPaths,
            important_strong_paths: strongPathAnalysis.importantStrongPaths,
            g_regions: gTraversalTraces,
            g_traversal_traces: gTraversalTraces,
            g_touch_counts: gTouchCounts,
            d_candidates: dCandidates,
            rejected_candidates: strongPathAnalysis.rejectedCandidates,
            command_counters: commandCounters,
            strong_edges: canonicalEdgeStrengths.filter(edge => edge.distinct_chain_count >= threshold),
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

    sleepMemoryLogPaths(timestamp) {
        const logDir = agentLogDirectory(this.agentDir, 'other');
        mkdirSync(logDir, { recursive: true });
        const stamp = fileTimestamp(timestamp);
        return {
            json: path.join(logDir, `memory_sleep_${stamp}.json`),
            signal_txt: path.join(logDir, `signal_sleep_log_${stamp}.txt`),
        };
    }

    writeSleepMemoryLog(payload, logPath = null) {
        const paths = logPath ? { json: logPath } : this.sleepMemoryLogPaths(payload.started_at);
        const outputPath = paths.json;
        mkdirSync(path.dirname(outputPath), { recursive: true });
        writeFileSync(outputPath, JSON.stringify(payload, null, 2), 'utf8');
        return outputPath;
    }

    formatSleepSignalLog(payload) {
        const analysis = payload.temporary_analysis || {};
        const lines = [];
        const importantPaths = analysis.important_strong_paths || [];
        const eligibleImportantPaths = importantPaths.filter(path => path.status === 'eligible_for_chunk_proposal');
        const gTraces = analysis.g_traversal_traces || [];
        const dCandidates = analysis.d_candidates || [];
        const rejected = analysis.rejected_candidates || [];
        const strongEdges = analysis.strong_edges || [];
        const duplicateCanonicalNodes = (analysis.canonical_node_counts || [])
            .filter(node => (node.distinct_chain_count || 0) > 1).length;

        lines.push('[SLEEP_SIGNAL_LOG]');
        lines.push(`timestamp=${payload.started_at}`);
        lines.push(`mode=${payload.mode}`);
        lines.push(`apply=${payload.apply}`);
        lines.push('source=task_memories_only');
        lines.push(`chains_scanned=${analysis.chains_scanned || 0}`);
        lines.push(`nodes_visited=${analysis.node_occurrences_visited || 0}`);
        lines.push('counter_persistence=false');
        lines.push('meaning=node/edge counters below are temporary distinct-chain analysis counts only');
        lines.push('');
        lines.push('==================================================');
        lines.push('[P_SIGNAL_PATHS]');
        lines.push('==================================================');
        for (const pathRecord of analysis.p_signal_paths || []) {
            lines.push('');
            lines.push(`${pathRecord.p_path_id} chain=${quoteLogValue(pathRecord.chain)} chain_id=${quoteLogValue(pathRecord.chain_id)}`);
            lines.push(pathRecord.rendered || '(empty)');
        }
        if (!(analysis.p_signal_paths || []).length) {
            lines.push('none');
        }

        lines.push('');
        lines.push('==================================================');
        lines.push('[IMPORTANT_STRONG_PATHS]');
        lines.push('==================================================');
        if (importantPaths.length) {
            for (const pathRecord of importantPaths) {
                lines.push('');
                lines.push(`${pathRecord.path_id} strength=${pathRecord.strength} status=${quoteLogValue(pathRecord.status)}`);
                lines.push(`used_by=${JSON.stringify(pathRecord.used_by || [])}`);
                lines.push(pathRecord.rendered || '(empty)');
            }
        }
        else {
            lines.push('none');
        }

        lines.push('');
        lines.push('==================================================');
        lines.push('[G_SIGNAL_PATHS]');
        lines.push('==================================================');
        if (gTraces.length) {
            for (const trace of gTraces) {
                lines.push('');
                lines.push(`${trace.g_path_id} origin=${quoteLogValue(trace.origin)} threshold=${trace.threshold} strength=${trace.strength}`);
                const rendered = (trace.nodes || []).map((node, index) => {
                    const edge = trace.edges?.[index];
                    const nodeText = `${node.label}{g=${node.temporary_g_touch_count || 1}}`;
                    if (edge) {
                        return `${nodeText} -[${edge.distinct_chain_count}]->`;
                    }
                    return nodeText;
                }).join(' ');
                lines.push(rendered || '(empty)');
                lines.push(`used_by=${JSON.stringify(trace.used_by || [])}`);
                lines.push(`stop_reason=${quoteLogValue(trace.stop_reason || 'unknown')}`);
            }
        }
        else if (eligibleImportantPaths.length || strongEdges.length) {
            lines.push('ERROR: strong path exists but g_signal produced no region');
        }
        else {
            lines.push('none');
        }

        lines.push('');
        lines.push('==================================================');
        lines.push('[D_SIGNAL_PATHS / CHUNK_PROPOSALS]');
        lines.push('==================================================');
        if (dCandidates.length) {
            for (const candidate of dCandidates) {
                lines.push('');
                lines.push(`${candidate.proposal_id} proposal_id=${quoteLogValue(candidate.proposal_id)} strength=${candidate.strength} apply=false`);
                lines.push(`proposed_name=${quoteLogValue(candidate.proposed_visible_name)}`);
                lines.push(`internal_id=${quoteLogValue(candidate.internal_stable_id)}`);
                lines.push('nodes:');
                (candidate.nodes_in_order || []).forEach((node, index) => {
                    lines.push(`  ${index === 0 ? '' : '-> '}${node}`.trimEnd());
                });
                lines.push('used_by:');
                (candidate.used_by_chains || []).forEach(chain => lines.push(`  - ${chain}`));
                lines.push('would_replace:');
                (candidate.parent_segments_that_would_be_replaced || []).forEach(segment => {
                    lines.push(`  - chain=${quoteLogValue(segment.chain)} range=${quoteLogValue(segment.range)}`);
                });
                lines.push(`status=${quoteLogValue(candidate.status || 'proposal only; awaiting user approval')}`);
                lines.push('warnings:');
                (candidate.safety_warnings || []).forEach(warning => lines.push(`  - ${warning}`));
            }
        }
        else if (gTraces.length) {
            lines.push('ERROR: g_signal region exists but d_signal produced no proposal');
        }
        else {
            lines.push('none');
        }

        lines.push('');
        lines.push('==================================================');
        lines.push('[REJECTED_OR_SKIPPED_CANDIDATES]');
        lines.push('==================================================');
        if (rejected.length) {
            for (const candidate of rejected) {
                lines.push('');
                lines.push(`candidate=${quoteLogValue(candidate.candidate || 'unknown')}`);
                lines.push(`reason=${quoteLogValue(candidate.reason || 'unknown')}`);
            }
        }
        else {
            lines.push('none');
        }

        lines.push('');
        lines.push('==================================================');
        lines.push('[SUMMARY]');
        lines.push('==================================================');
        lines.push(`chains_scanned=${analysis.chains_scanned || 0}`);
        lines.push(`node_occurrences=${analysis.node_occurrences_visited || 0}`);
        lines.push(`duplicate_canonical_nodes=${duplicateCanonicalNodes}`);
        lines.push(`strong_edges=${strongEdges.length}`);
        lines.push(`g_regions=${gTraces.length}`);
        lines.push(`chunks_proposed=${dCandidates.length}`);
        lines.push(`chunks_applied=${payload.applied_chunks?.length || 0}`);
        lines.push(`runtime_memory_mutated=${payload.runtime_memory_mutated ? 'true' : 'false'}`);
        lines.push('next_action="review chunk proposals before applying"');
        lines.push('');
        return lines.join('\n');
    }

    writeSleepSignalLog(payload, logPath = null) {
        const paths = logPath ? { signal_txt: logPath } : this.sleepMemoryLogPaths(payload.started_at);
        const outputPath = paths.signal_txt;
        mkdirSync(path.dirname(outputPath), { recursive: true });
        writeFileSync(outputPath, this.formatSleepSignalLog(payload), 'utf8');
        return outputPath;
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
        const temporaryAnalysis = this.buildSleepTemporaryAnalysis(model);
        const g = sleepOptions.apply
            ? this.runSleepGSignals(model, { apply: true })
            : { traces: temporaryAnalysis.g_traversal_traces, touchCounts: temporaryAnalysis.g_touch_counts };
        const candidates = sleepOptions.apply
            ? this.buildSleepDCandidates(model, { apply: true })
            : temporaryAnalysis.d_candidates;
        const selection = sleepOptions.apply
            ? this.selectSleepChunkCandidates(candidates)
            : { selected: [], skipped: temporaryAnalysis.rejected_candidates };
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
            runtime_memory_mutated: Boolean(sleepOptions.apply),
            counter_persistence: Boolean(sleepOptions.apply),
            p_storage_cells: model.storageCells,
            duplicate_command_groups: model.duplicateCommandGroups,
            g_traversal_traces: g.traces,
            g_touch_counts: g.touchCounts,
            d_candidates: candidates,
            important_strong_paths: temporaryAnalysis.important_strong_paths,
            selected_candidates: selection.selected,
            skipped_candidates: selection.skipped,
            applied_chunks: applied,
            command_counters: sleepOptions.apply
                ? (this.memory_chunk_state?.command_counters || {})
                : temporaryAnalysis.command_counters,
            temporary_analysis: temporaryAnalysis,
        };
        const outputFiles = this.sleepMemoryLogPaths(startedAt);
        logPayload.output_files = outputFiles;
        const signalLogPath = this.writeSleepSignalLog(logPayload, outputFiles.signal_txt);
        const logPath = this.writeSleepMemoryLog(logPayload, outputFiles.json);
        return [
            `[SLEEP_MEMORY] mode=${logPayload.mode}`,
            `[SLEEP_MEMORY] log=${logPath}`,
            `[SLEEP_MEMORY] signal_log=${signalLogPath}`,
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
        const log_dir = agentLogDirectory(this.agentDir, 'instruction');
        const debug_log_dir = agentLogDirectory(this.agentDir, 'debug');
        mkdirSync(log_dir, { recursive: true });
        mkdirSync(debug_log_dir, { recursive: true });

        const started_at = nowIso();
        const safe_instruction = safeLogFileName(entry.instruction || entry.id || 'chain');
        const log_name = `chain_${safe_instruction}_${fileTimestamp(started_at)}.txt`;
        const log_path = path.join(log_dir, log_name);
        const debug_log_path = path.join(debug_log_dir, log_name);
        writeFileSync(log_path, '', 'utf8');
        writeFileSync(debug_log_path, '', 'utf8');

        const seen_feedback = new Set();
        const verbose = Boolean(options.verbose ?? settings.verbose_chain_logs);
        const mirror_to_chat = options.mirrorToChat ?? settings.mirror_chain_logs_to_chat !== false;
        const chat_max_length = Number.parseInt(settings.chain_log_chat_max_length || 240, 10);
        let chain_depth = 0;
        let root_header_written = false;
        let root_header_label = '';
        const writeConcise = (formatted_line, append_options = {}) => {
            appendFileSync(log_path, `${formatted_line}\n`, 'utf8');
            if (mirror_to_chat && append_options.mirror !== false) {
                this.mirrorChainLogToChat(formatted_line, Number.isFinite(chat_max_length) ? chat_max_length : 240);
            }
        };
        const appendForScope = (scope, line = '', append_options = {}) => {
            const normalized_line = normalizeChainLogLine(line);
            const indent_depth = Number.isFinite(append_options.indentDepth)
                ? Math.max(0, append_options.indentDepth)
                : chainLogIndentDepth(normalized_line, chain_depth);
            const formatted_line = `${CHAIN_LOG_INDENT.repeat(indent_depth)}${normalized_line}`;
            const tag = chainLogTag(normalized_line);
            appendFileSync(debug_log_path, `${formatted_line}\n`, 'utf8');

            if (!append_options.verbose && scope?.currentNode) {
                scope.nodeEvents.push({ normalizedLine: normalized_line, formattedLine: formatted_line, tag });
            }

            const is_root_header = tag === 'NODE' && chain_depth === 0 && !root_header_written;
            const is_trace_event = tag === 'P' || tag === 'P+' || tag === 'S_START' || tag === 'SIGNAL';
            if (append_options.concise || is_root_header || is_trace_event) {
                if (is_root_header) {
                    root_header_written = true;
                    root_header_label = scope?.currentNode?.label || '';
                }
                writeConcise(formatted_line, append_options);
            }
        };
        const appendFailureBundleForScope = (scope, node, reason = '') => {
            if (!scope || scope.failureBundleWritten) {
                return;
            }
            scope.failureBundleWritten = true;
            const events = scope.nodeEvents || [];
            const lastEvent = tag => [...events].reverse().find(event => event.tag === tag);
            const failedState = [...events].reverse().find(event =>
                event.tag === 'STATE' && /^\[STATE\]\s+"FAIL\b/.test(event.normalizedLine)
            );
            const node_depth = chain_depth;
            const detail_depth = chain_depth + 1;
            const failed_node_label = node?.label || scope.currentNode?.label || 'unknown';
            if (node_depth !== 0 || failed_node_label !== root_header_label) {
                writeConcise(`${CHAIN_LOG_INDENT.repeat(node_depth)}[NODE] ${quoteLogValue(failed_node_label)}`);
            }
            for (const tag of ['COMMAND', 'OUTPUT']) {
                const event = lastEvent(tag);
                if (event) {
                    writeConcise(`${CHAIN_LOG_INDENT.repeat(detail_depth)}${event.normalizedLine}`);
                }
            }
            const state_line = failedState?.normalizedLine || `[STATE] ${quoteLogValue(`FAIL ${cleanLogText(reason || 'node did not reach SUCCESS')}`)}`;
            writeConcise(`${CHAIN_LOG_INDENT.repeat(detail_depth)}${state_line}`);
        };
        const createScope = () => ({
            currentNode: null,
            nodeEvents: [],
            failureBundleWritten: false,
        });
        const root_scope = createScope();
        const append = (line = '', append_options = {}) => {
            appendForScope(root_scope, line, append_options);
        };
        const appendVerbose = (line = '') => {
            appendForScope(root_scope, line, { verbose: true, mirror: false });
        };
        const logger = {
            logPath: log_path,
            debugLogPath: debug_log_path,
            startedAt: started_at,
            verbose,
            _scope: root_scope,
            _seenFeedback: seen_feedback,
            _appendForScope: appendForScope,
            _appendFailureBundleForScope: appendFailureBundleForScope,
            append,
            appendVerbose,
            beginNode(node) {
                root_scope.currentNode = node;
                root_scope.nodeEvents = [];
                root_scope.failureBundleWritten = false;
            },
            flushFailureBundle(node, reason = '') {
                appendFailureBundleForScope(root_scope, node, reason);
            },
            appendSubchainStart(line) {
                append(line, { mirror: false });
                chain_depth += 1;
            },
            appendSubchainEnd(line) {
                chain_depth = Math.max(0, chain_depth - 1);
                append(line, { mirror: false });
            },
            appendCommandFeedback(command, feedback, success = null) {
                const cleaned_feedback = cleanLogText(feedback);
                const dedupe_key = `${this.currentCommandKey || command}\n${cleaned_feedback}`;
                if (seen_feedback.has(dedupe_key)) {
                    return;
                }
                seen_feedback.add(dedupe_key);
                appendForScope(root_scope, `[CHAIN_OUTPUT] ${quoteLogValue(cleaned_feedback || 'no output')}`);
                appendForScope(root_scope, `[CHAIN_OUTPUT_DEBUG] command=${quoteLogValue(command)} success=${success == null ? 'unknown' : success} feedback=${quoteLogValue(cleaned_feedback || 'no output')}`, { verbose: true, mirror: false });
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

    createNestedChainRunLogger(parent_logger, entry, nodes, requester) {
        const root_logger = parent_logger.rootLogger || parent_logger;
        const started_at = nowIso();
        const scope = {
            currentNode: null,
            nodeEvents: [],
            failureBundleWritten: false,
        };
        const logger = {
            logPath: root_logger.logPath,
            debugLogPath: root_logger.debugLogPath,
            startedAt: started_at,
            verbose: root_logger.verbose,
            rootLogger: root_logger,
            parentLogger: parent_logger,
            isNestedChainRun: true,
            chainId: entry.id,
            chainInstruction: entry.instruction,
            _scope: scope,
            append(line = '', append_options = {}) {
                root_logger._appendForScope(scope, line, append_options);
            },
            appendVerbose(line = '') {
                root_logger._appendForScope(scope, line, { verbose: true, mirror: false });
            },
            beginNode(node) {
                scope.currentNode = node;
                scope.nodeEvents = [];
                scope.failureBundleWritten = false;
            },
            flushFailureBundle(node, reason = '') {
                root_logger._appendFailureBundleForScope(scope, node, reason);
            },
            appendCommandFeedback(command, feedback, success = null) {
                const cleaned_feedback = cleanLogText(feedback);
                const dedupe_key = `${this.currentCommandKey || command}\n${cleaned_feedback}`;
                if (root_logger._seenFeedback?.has(dedupe_key)) {
                    return;
                }
                root_logger._seenFeedback?.add(dedupe_key);
                root_logger._appendForScope(scope, `[CHAIN_OUTPUT] ${quoteLogValue(cleaned_feedback || 'no output')}`);
                root_logger._appendForScope(scope, `[CHAIN_OUTPUT_DEBUG] command=${quoteLogValue(command)} success=${success == null ? 'unknown' : success} feedback=${quoteLogValue(cleaned_feedback || 'no output')}`, { verbose: true, mirror: false });
            },
        };

        root_logger.appendSubchainStart([
            '[CHAIN_SUBCHAIN_START]',
            `chain=${quoteLogValue(entry.instruction)}`,
            `chain_id=${quoteLogValue(entry.id)}`,
            `requester=${quoteLogValue(requester || 'unknown')}`,
            `node_count=${nodes.length}`,
        ].join(' '));
        return logger;
    }

    finishChainRunLog(logger, result, started_at_ms, details = {}) {
        if (!logger || logger.finished) {
            return;
        }
        logger.finished = true;
        const duration_ms = Date.now() - started_at_ms;
        const success = result === 'success';
        if (logger.isNestedChainRun) {
            const parts = [
                '[CHAIN_SUBCHAIN_END]',
                `chain=${quoteLogValue(logger.chainInstruction || logger.chainId || 'unknown')}`,
                `chain_id=${quoteLogValue(logger.chainId || 'unknown')}`,
                `result=${result}`,
                `success=${success}`,
                `duration_ms=${duration_ms}`,
            ];
            if (details.failed_node) {
                parts.push(`failed_node=${quoteLogValue(details.failed_node)}`);
            }
            if (details.reason) {
                parts.push(`reason=${quoteLogValue(details.reason)}`);
            }
            logger.rootLogger.appendSubchainEnd(parts.join(' '));
            return;
        }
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
            const inventory = this.agent.bot?.inventory;
            const slots = Array.isArray(inventory?.slots) ? inventory.slots : [];
            const start = Number.isInteger(inventory?.inventoryStart) ? inventory.inventoryStart : 9;
            const end = Number.isInteger(inventory?.inventoryEnd) ? inventory.inventoryEnd : slots.length;
            return slots.slice(start, end).filter(Boolean);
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

    getEquivalentInventoryVerification(item_name) {
        const normalized = normalizeBindingItemName(item_name);
        const family = familyDisplayName(normalized);
        if (!family) {
            return this.getInventoryVerification(normalized);
        }
        const exact = this.getInventoryVerification(normalized);
        const count = this.getEquivalentInventoryCount(normalized);
        const held_name = exact.held === 'none' ? this.getInventoryItemName(this.getHeldInventoryItem()) : exact.held;
        const held_count = family && (
            (family === 'logs' && isLogFamilyInventoryName(held_name)) ||
            (family === 'planks' && isPlankFamilyInventoryName(held_name))
        )
            ? this.getInventoryItemCount(this.getHeldInventoryItem())
            : exact.held_count;
        return {
            ...exact,
            count,
            held_count,
            held: held_name || 'none',
            family,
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
            latest = this.getEquivalentInventoryVerification(item_name);
            logger.append(`[CRAFT_VERIFY] target=${normalizeBindingItemName(item_name)} before=${before_count} after=${latest.count} held=${latest.held}`);
            const gained = Math.max(0, latest.count - initial_count);
            if (gained >= target_count || latest.count >= target_count || !feedback_success) {
                break;
            }
        }
        return latest || this.getEquivalentInventoryVerification(item_name);
    }

    getEquivalentInventoryCount(item_name) {
        const normalized = familyCanonicalItem(item_name);
        if (!normalized) {
            return 0;
        }
        if (isLogFamilyInventoryName(normalized)) {
            return this.getObservedInventoryItemNames()
                .filter(item => isLogFamilyInventoryName(item))
                .reduce((sum, item) => sum + this.getInventoryCount(item), 0);
        }
        if (isPlankFamilyInventoryName(normalized)) {
            return this.getObservedInventoryItemNames()
                .filter(item => isPlankFamilyInventoryName(item))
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
        logger.append(`[STATE] ${quoteLogValue(parts.join(' '))}`);
    }

    appendNodeDetailLines(logger, node, kind, detailLines = []) {
        const lines = (detailLines || [])
            .map(line => cleanLogText(line).trim())
            .filter(Boolean);
        if (!lines.length) {
            return;
        }
        lines.forEach((line, index) => {
            logger.append(
                `[NODE_DETAIL] node=${quoteLogValue(node.label)} kind=${quoteLogValue(kind)} line=${String(index + 1).padStart(2, '0')} text=${quoteLogValue(line)}`,
                { mirror: false },
            );
        });
    }

    splitNodeAlgorithmText(value = '') {
        return String(value || '')
            .split(/\n+|(?<=\.)\s+/)
            .map(line => line.replace(/\.$/, '').trim())
            .filter(Boolean);
    }

    pinFinderAlgorithmLogLines(node, finder = {}, kind = '') {
        const blockNames = normalizeNameList(
            finder.block_names ||
            finder.blockNames ||
            finder.log_blocks ||
            finder.logBlocks ||
            finder.block_name ||
            finder.blockName ||
            finder.blocks,
            ['target block'],
        );
        const searchRange = finder.search_range || finder.searchRange || 32;
        const output = String(node.pin_output || 'last_pin').trim();

        if ([
            'tree.vertical_log_stack_second_from_bottom',
            'tree.vertical_log_stack_pin',
            'block.vertical_stack_second_from_bottom',
            'vertical_log_stack_second_from_bottom',
        ].includes(kind)) {
            const minHeight = finder.min_stack_height || finder.minStackHeight || 3;
            const idealHeight = finder.ideal_stack_height || finder.idealStackHeight || 4;
            const pinYOffset = finder.pin_y_offset || finder.pinYOffset || 1;
            return [
                `pin_finder kind: ${kind}`,
                `Search for ${blockNames.join(', ')} within ${searchRange} blocks.`,
                'Group matching logs by x/z and measure consecutive vertical y+1 stacks.',
                `Prefer stacks with at least ${idealHeight} logs; require at least ${minHeight}.`,
                'Choose the best stack by ideal height, taller height, then nearest pin.',
                `Store the coordinate bottom+${pinYOffset}Y as ${output}.`,
            ];
        }

        if (['block.nearest', 'nearest_block', 'block_nearest'].includes(kind)) {
            return [
                `pin_finder kind: ${kind}`,
                `Search for ${blockNames.join(', ')} within ${searchRange} blocks.`,
                'Sort matching blocks by distance from Andy.',
                `Store the nearest coordinate as ${output}.`,
            ];
        }

        if ([
            'tree.lowest_log_in_leaf_cluster',
            'tree.lowest_log_near_leaf_cluster',
            'lowest_log_in_leaf_cluster',
        ].includes(kind)) {
            return [
                `pin_finder kind: ${kind}`,
                `Search nearby logs within ${searchRange} blocks.`,
                'Score candidate logs by nearby leaf count.',
                'Descend each selected log column to the lowest connected log.',
                `Store the best lowest log as ${output}.`,
            ];
        }

        return [
            `pin_finder kind: ${kind || 'unknown'}`,
            ...this.splitNodeAlgorithmText(node.natural_language_algorithm || node.detail || ''),
            `Store result as ${output}.`,
        ].filter(Boolean);
    }

    appendVerticalLogStackDiagnostics(logger, node, kind, analysis) {
        if (!analysis) {
            return;
        }
        logger.append([
            `[PIN_SCAN] node=${quoteLogValue(node.label)}`,
            `kind=${quoteLogValue(kind)}`,
            `found_blocks=${analysis.foundCount}`,
            `candidate_stacks=${analysis.candidates.length}`,
            `valid_stacks=${analysis.validCandidates.length}`,
            `search_range=${analysis.searchRange}`,
            `min_stack_height=${analysis.minStackHeight}`,
            `ideal_stack_height=${analysis.idealStackHeight}`,
            `pin_y_offset=${analysis.pinYOffset}`,
            `reason=${quoteLogValue(analysis.reason)}`,
        ].join(' '), { mirror: false });

        const candidates = [...analysis.candidates]
            .sort((left, right) =>
                Number(right.valid) - Number(left.valid) ||
                right.height - left.height ||
                left.distance - right.distance ||
                left.bottom.y - right.bottom.y
            );
        const maxLogged = 12;
        candidates.slice(0, maxLogged).forEach((candidate) => {
            logger.append([
                `[PIN_CANDIDATE] node=${quoteLogValue(node.label)}`,
                `bottom=${coordinateText(candidate.bottom)}`,
                `height=${candidate.height}`,
                `pin=${coordinateText(candidate.pin)}`,
                `ideal=${Boolean(candidate.ideal)}`,
                `status=${candidate.valid ? 'valid' : 'rejected'}`,
                `distance_sq=${Number.isFinite(candidate.distance) ? Math.round(candidate.distance * 1000) / 1000 : 'unknown'}`,
                `reason=${quoteLogValue(candidate.reason)}`,
            ].join(' '), { mirror: false });
        });
        if (candidates.length > maxLogged) {
            logger.append(
                `[PIN_CANDIDATE] node=${quoteLogValue(node.label)} omitted=${candidates.length - maxLogged} reason=${quoteLogValue('candidate log limit')}`,
                { mirror: false },
            );
        }
    }

    appendChainSignal(logger, node, next_node) {
        if (!next_node) {
            return;
        }
        logger.append(`[SIGNAL] ${quoteLogValue(node.label)} → ${quoteLogValue(next_node.label)} ✔`);
    }

    appendFailureSignal(logger, node, failure_node, reason = '') {
        logger.flushFailureBundle?.(node, reason);
        if (!failure_node) {
            return;
        }
        logger.append(`[SIGNAL] ${quoteLogValue(node.label)} → ${quoteLogValue(failure_node.label)} ✘`);
    }

    appendSignalIn(logger, node, signal) {
        logger.append(`[SIGNAL_IN] ${quoteLogValue(node.label)} ← ${signal}`);
    }

    nodeCommand(node) {
        return String(
            node?.raw_command ||
            node?.rawCommand ||
            node?.command ||
            node?.executable_commands?.[0] ||
            node?.executableCommands?.[0] ||
            ''
        ).trim();
    }

    isGoToSurfaceNode(node) {
        const parsed = parseChainCommand(this.nodeCommand(node));
        return parsed?.commandName === '!goToSurface';
    }

    nodeSignalModes(node) {
        const explicit = normalizeSignalModes(node?.signal_mode_supported || node?.signalModeSupported);
        if (explicit.length) {
            return explicit;
        }
        if (this.isGoToSurfaceNode(node)) {
            return ['P', 'S'];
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

    evaluateGoToSurfacePSignal(logger) {
        let atSurface = false;
        try {
            atSurface = isAtSurfacePatch(this.agent?.bot);
        } catch {
            atSurface = false;
        }
        if (atSurface) {
            this.appendNodeState(logger, CHAIN_NODE_STATES.SUCCESS, 'p_signal already at valid connected 3x3 surface region');
            return {
                state: CHAIN_NODE_STATES.SUCCESS,
                reason: 'p_signal already at valid connected 3x3 surface region',
            };
        }
        this.appendNodeState(logger, CHAIN_NODE_STATES.REQUIRES_ACTION, 'p_signal needs connected 3x3 clear-sky surface region');
        return {
            state: CHAIN_NODE_STATES.REQUIRES_ACTION,
            reason: 'p_signal needs connected 3x3 clear-sky surface region',
        };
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
        if (this.isGoToSurfaceNode(node)) {
            return this.evaluateGoToSurfacePSignal(logger);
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
                outputFamily: craftMacro.outputFamily || '',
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
                outputFamily: collectMacro.outputFamily || '',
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
        const verification = this.getEquivalentInventoryVerification(target.item);
        let satisfied = inventory >= target.count;
        let satisfiedText = satisfied ? 'true' : 'false';
        if (!satisfied && target.partialItem && this.hasEquivalentInventory(target.partialItem, target.count)) {
            satisfiedText = 'partial';
        }
        const outputFamily = target.outputFamily || '';
        const context = this.getChainContext();
        const boundType = outputFamily === 'logs'
            ? context.selected_log_type || ''
            : outputFamily === 'planks'
                ? context.selected_plank_type || ''
                : '';

        return {
            node,
            type: target.type || node.type || 'resource',
            output: target.output || target.item,
            outputFamily,
            boundType,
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
            '[P_DEBUG]',
            `node=${quoteLogValue(record.node.label)}`,
            `type=${record.type}`,
        ];
        if (record.outputFamily) {
            parts.push(`output_family=${record.outputFamily}`);
            if (record.boundType) {
                parts.push(`bound_type=${record.boundType}`);
            }
            parts.push(`family_inventory=${record.inventory}`);
        } else {
            parts.push(`output=${record.output}`);
            parts.push(`target=${record.target}`);
            parts.push(`inventory=${record.inventory}`);
        }
        if (record.outputFamily) {
            parts.push(`target=${record.target}`);
        }
        if (record.held) {
            parts.push('held=true');
        }
        parts.push(`satisfied=${record.satisfiedText}`);
        logger.appendVerbose(parts.join(' '));
    }

    formatChainPScanToken(record) {
        const parts = [quoteLogValue(record.node.label)];
        if (!record.satisfied && (record.inventory > 0 || record.satisfiedText === 'partial')) {
            parts.push(`${record.inventory}/${record.target}`);
        }
        parts.push(record.satisfied ? '✔' : '✘');
        return parts.join(' ');
    }

    appendCompactChainPScan(logger, records = []) {
        const tokens = records.map(record => this.formatChainPScanToken(record));
        if (!tokens.length) {
            logger.append('[P] none');
            return;
        }

        let tag = '[P]';
        let current = `${tag} ${tokens[0]}`;
        for (const token of tokens.slice(1)) {
            const candidate = `${current} · ${token}`;
            if (candidate.length <= CHAIN_LOG_CHAT_SAFE_LENGTH) {
                current = candidate;
                continue;
            }
            logger.append(current);
            tag = '[P+]';
            current = `${tag} ${token}`;
        }
        logger.append(current);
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
                return this.findChainNodeByKeyOrLabel(nodes, ['craft_planks', 'craft planks x4', 'craft_oak_planks', 'craft oak planks x4']);
            }
            return this.findChainNodeByKeyOrLabel(nodes, ['search_any_log', 'search any usable log', 'collect_logs', 'collect logs x1', 'collect_oak_log', 'collect oak log x1']);
        }

        if (target === 'water_bucket' || /\bwater bucket\b/.test(normalizeInstructionLookup(entry.instruction))) {
            if (this.hasEquivalentInventory('bucket', 1)) {
                return this.findChainNodeByKeyOrLabel(nodes, ['go_to_surface', 'go to surface']) ||
                    this.findChainNodeByKeyOrLabel(nodes, ['search_surface_water', 'search surface water', 'search_pond', 'search pond', 'search_water', 'search water', 'use on bucket water']);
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
                    ? this.findChainNodeByKeyOrLabel(nodes, ['go_to_surface_for_gravel', 'go to surface for gravel', 'search_gravel', 'search gravel'])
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
        logger.appendVerbose(`[P_START_DEBUG] chain=${quoteLogValue(entry.instruction)} target=${quoteLogValue(target || 'unknown')} verification=${verification}`);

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
        this.appendCompactChainPScan(logger, records);

        const finalRecord = target ? [...records].reverse().find(record => record.item === target) : null;
        const finalTargetRequired = finalRecord?.target || 1;
        const finalTargetSatisfied = target ? this.hasEquivalentInventory(target, finalTargetRequired) : false;
        if (finalTargetSatisfied) {
            const satisfiedFinalRecord = finalRecord?.satisfied ? finalRecord : null;
            const finalNode = satisfiedFinalRecord?.node || lastSuccessNode || null;
            logger.appendVerbose('[P_END] complete ✔');
            logger.appendVerbose(`[P_END_DEBUG] result=satisfied generated_s_signal=false last_success_node=${quoteLogValue(finalNode?.label || 'target satisfied')} start_s_signal_at="none"`);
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

        if (!verification && startNode) {
            logger.append(`[S_START] ${quoteLogValue(startNode.label)}`);
        }
        logger.appendVerbose(`[P_END] start=${quoteLogValue(startNode?.label || 'none')}`);
        logger.appendVerbose(`[P_END_DEBUG] result=unsatisfied generated_s_signal=${!verification && startNode ? 'true' : 'false'} last_success_node=${quoteLogValue(lastSuccessNode?.label || 'none')} start_s_signal_at=${quoteLogValue(startNode?.label || 'none')}`);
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
            return this.chainNodeByKey(nodes, 'search_any_log') || this.chainNodeByKey(nodes, 'collect_logs') || this.chainNodeByKey(nodes, 'collect_acacia_log');
        }
        if (!this.hasEquivalentInventory('planks', 4)) {
            return this.chainNodeByKey(nodes, 'craft_planks') || this.chainNodeByKey(nodes, 'craft_acacia_planks');
        }
        if (!this.hasEquivalentInventory('crafting_table', 1)) {
            return this.chainNodeByKey(nodes, 'craft_crafting_table');
        }
        if (!this.hasEquivalentInventory('stick', 2)) {
            if (this.hasEquivalentInventory('planks', 2)) {
                return this.chainNodeByKey(nodes, 'craft_stick');
            }
            return this.hasEquivalentInventory('log', 1)
                ? this.chainNodeByKey(nodes, 'craft_planks') || this.chainNodeByKey(nodes, 'craft_acacia_planks')
                : this.chainNodeByKey(nodes, 'search_any_log') || this.chainNodeByKey(nodes, 'collect_logs') || this.chainNodeByKey(nodes, 'collect_acacia_log');
        }
        if (!this.hasEquivalentInventory('wooden_pickaxe', 1)) {
            if (this.hasEquivalentInventory('planks', 3)) {
                return this.chainNodeByKey(nodes, 'craft_wooden_pickaxe');
            }
            return this.hasEquivalentInventory('log', 1)
                ? this.chainNodeByKey(nodes, 'craft_planks') || this.chainNodeByKey(nodes, 'craft_acacia_planks')
                : this.chainNodeByKey(nodes, 'search_any_log') || this.chainNodeByKey(nodes, 'collect_logs') || this.chainNodeByKey(nodes, 'collect_acacia_log');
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
                ? this.chainNodeByKey(nodes, 'go_to_surface_for_gravel') || this.chainNodeByKey(nodes, 'search_gravel')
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
        const placeholderResult = this.resolveRuntimeCommandPlaceholders(command);
        const resolvedCommand = placeholderResult.command;
        if (placeholderResult.missing.length) {
            const missingBindings = placeholderResult.missing
                .map(item => String(item || '').replace(/^\$?/, '').replace(/^chainContext\./, ''))
                .join(', ');
            const reason = `missing upstream binding ${missingBindings}`;
            lines.push(`[RUN_CHAIN] executing command=${command}`);
            lines.push(`[RUN_CHAIN] command_feedback=failure`);
            logger.append(`[CHAIN_COMMAND] ${quoteLogValue(command)}`);
            this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, reason, {
                missing_binding: missingBindings,
            });
            return {
                command,
                feedback: reason,
                feedbackSuccess: false,
                missingBinding: true,
                missingBindings: placeholderResult.missing,
            };
        }
        const command_started_at = nowIso();
        lines.push(`[RUN_CHAIN] executing command=${resolvedCommand}`);
        logger.append(`[CHAIN_COMMAND] ${quoteLogValue(resolvedCommand)}`);
        if (resolvedCommand !== command) {
            logger.appendVerbose(`[CHAIN_COMMAND_RESOLVED] original=${quoteLogValue(command)} resolved=${quoteLogValue(resolvedCommand)}`);
        }
        logger.appendVerbose(`[CHAIN_COMMAND_DEBUG] index=${index} command=${quoteLogValue(resolvedCommand)} start=${command_started_at}`);
        logger.currentCommandKey = `${index}:${resolvedCommand}:${command_started_at}`;

        let feedback = '';
        try {
            feedback = await this.executor(this.agent, resolvedCommand);
        } catch (error) {
            feedback = `Error executing ${resolvedCommand}: ${error.message}`;
        }

        const feedback_success = this.isSuccessfulFeedback(feedback);
        logger.appendCommandFeedback(resolvedCommand, feedback, feedback_success);
        if (feedback_success) {
            this.captureUpstreamBinding(resolvedCommand, feedback, logger);
        }
        logger.currentCommandKey = null;
        if (!options.suppressResultLog) {
            logger.appendVerbose(`[CHAIN_RESULT] index=${index} command=${quoteLogValue(resolvedCommand)} feedback_success=${feedback_success} end=${nowIso()}`);
        }
        lines.push(`[RUN_CHAIN] command_feedback=${feedback_success ? 'success' : 'failure'}`);
        return {
            command: resolvedCommand,
            feedback,
            feedbackSuccess: feedback_success,
        };
    }

    async repairCollectNode(index, macro, reason, logger, lines, repairAttempt) {
        const isBoundLogMacro = macro.bindingKey === 'selected_log_type' || macro.blockToBreak === 'log';
        if (isBoundLogMacro) {
            this.clearSelectedLogBinding(logger, reason || 'bound log collect repair');
        }
        const search_command = isBoundLogMacro
            ? ANY_LOG_SEARCH_COMMAND
            : `!searchForBlock("${macro.blockToBreak}", 511)`;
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
        const initial_count = this.getEquivalentInventoryCount(macro.verifyItem);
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
            const before_count = this.getEquivalentInventoryCount(macro.verifyItem);
            const command = this.substituteReplayStep(macro.pureActionCommand, requester);
            logger.appendVerbose(`[CHAIN_COLLECT_ATTEMPT] attempt=${attempt} command=${quoteLogValue(command)}`);
            const result = await this.executeChainCommand(index, command, logger, lines);
            if (result.missingBinding) {
                return {
                    state: CHAIN_NODE_STATES.FAIL,
                    reason: result.feedback,
                    failedCommand: command,
                    failureTarget: node.failure_edge_target || node.red_edge_target || null,
                };
            }
            const after_count = this.getEquivalentInventoryCount(macro.verifyItem);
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

            const current_count = this.getEquivalentInventoryCount(requirement.item);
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
        const initial_count = this.getEquivalentInventoryCount(macro.item);
        let repair_attempts = 0;
        let last_feedback = '';
        const command = this.substituteReplayStep(macro.command, requester);

        logger.appendVerbose(`[CHAIN_CRAFT_START] item=${macro.item} target=${macro.targetCount} initial=${initial_count}`);

        for (let attempt = 1; attempt <= thresholds.maxAttempts; attempt++) {
            const before_count = this.getEquivalentInventoryCount(macro.item);
            const result = await this.executeChainCommand(index, command, logger, lines);
            if (result.missingBinding) {
                return {
                    state: CHAIN_NODE_STATES.FAIL,
                    reason: result.feedback,
                    failedCommand: command,
                    failureTarget: node.failure_edge_target || node.red_edge_target || null,
                };
            }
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
            if (node.stores_pin || node.pin_output) {
                const coord = parseFirstCoordinateTriple(result.feedback);
                if (coord) {
                    this.storeChainPin(node, coord, logger, 'command_feedback');
                }
            }
            this.appendNodeState(logger, CHAIN_NODE_STATES.SUCCESS, 'command feedback completed without failure markers');
            return {
                state: CHAIN_NODE_STATES.SUCCESS,
                reason: 'command feedback completed without failure markers',
            };
        }

        const reason = result.feedback || 'command reported failure';
        if (/^!searchForBlock\("?(any_log|any_logs|log|logs)"?/i.test(command)) {
            this.clearSelectedLogBinding(logger, 'upstream log search failed');
        }
        this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, reason);
        return {
            state: CHAIN_NODE_STATES.FAIL,
            reason,
            failedCommand: command,
        };
    }

    storeChainPin(node, coord, logger = null, source = 'node') {
        if (!coord) {
            return null;
        }
        const context = this.getChainContext();
        context.pins ||= {};
        const pin = {
            x: Math.floor(coord.x),
            y: Math.floor(coord.y),
            z: Math.floor(coord.z),
        };
        context.last_pin = pin;
        context.last_action_coord = pin;
        const keys = uniq([
            node.key,
            node.pin_output,
            node.stores_pin === true ? null : node.stores_pin,
            node.label,
        ].map(value => typeof value === 'string' ? safeChainNodeKey(value) : value));
        keys.forEach((key) => {
            if (key) {
                context.pins[key] = pin;
            }
        });
        logger?.append?.(`[CHAIN_PIN] source=${quoteLogValue(source)} node=${quoteLogValue(node.label || node.key || 'unknown')} pin=${coordinateText(pin)} keys=${quoteLogValue(keys.join(','))}`);
        return pin;
    }

    resolvePinSource(pinSource = null) {
        const context = this.getChainContext();
        context.pins ||= {};
        if (pinSource && typeof pinSource === 'object') {
            const direct = pinSource.coord || pinSource.pin || pinSource;
            if (Number.isFinite(Number(direct.x)) && Number.isFinite(Number(direct.y)) && Number.isFinite(Number(direct.z))) {
                return {
                    x: Number(direct.x),
                    y: Number(direct.y),
                    z: Number(direct.z),
                };
            }
            if (pinSource.path) {
                return this.resolvePinSource(pinSource.path);
            }
        }

        const raw = String(pinSource || 'last_pin')
            .trim()
            .replace(/^\$/, '')
            .replace(/^chainContext\./, '');
        const directCoord = parseFirstCoordinateTriple(raw);
        if (directCoord) {
            return directCoord;
        }
        if (!raw || ['last_pin', 'lastPin', 'previous_pin', 'previousPin'].includes(raw)) {
            return context.last_pin || context.last_action_coord || null;
        }
        if (raw === 'portal_anchor_pin') {
            return context.portal_anchor_pin || this.agent.portal_lava_anchor?.pin || null;
        }
        if (raw.startsWith('pins.')) {
            return context.pins[safeChainNodeKey(raw.slice('pins.'.length))] || null;
        }
        if (raw.startsWith('pin.')) {
            return context.pins[safeChainNodeKey(raw.slice('pin.'.length))] || null;
        }
        return context.pins[safeChainNodeKey(raw)] || this.resolveContextPath(raw) || null;
    }

    portalReplayLogCandidates(node = {}) {
        const outputFile = node.portal_replay_output_file || PORTAL_REPLAY_OUTPUT_FILE;
        return uniq([
            this.agent.portal_replay_log?.outputPath,
            path.join(agentLogDirectory(this.agentDir, 'functional'), outputFile),
            path.join(this.agentDir, 'logs', outputFile),
        ].filter(Boolean));
    }

    readPortalGeneratedActionLine(node = {}) {
        const lineIndex = Number.parseInt(node.portal_replay_line_index || node.portalReplayLineIndex || 0, 10);
        if (!Number.isInteger(lineIndex) || lineIndex <= 0) {
            return {
                ok: false,
                reason: 'portal replay action node is missing a valid line index',
            };
        }

        const candidates = this.portalReplayLogCandidates(node);
        const logPath = candidates.find(candidate => existsSync(candidate));
        if (!logPath) {
            return {
                ok: false,
                reason: `generated portal replay log not found (${candidates.join(', ') || 'no candidates'})`,
            };
        }

        const actionLines = readFileSync(logPath, 'utf8')
            .split(/\r?\n/)
            .map(line => line.trim())
            .filter(line => line.startsWith('ACTION '));
        if (lineIndex > actionLines.length) {
            return {
                ok: false,
                reason: `generated portal replay log ${path.basename(logPath)} has ${actionLines.length} ACTION lines; missing line ${lineIndex}`,
            };
        }

        const line = actionLines[lineIndex - 1];
        const parsed = parseStructuredActionMemoryLine(line);
        if (!parsed) {
            return {
                ok: false,
                reason: `generated portal replay line ${lineIndex} is not replayable`,
            };
        }

        return {
            ok: true,
            reason: `generated portal replay line ${lineIndex} from ${path.basename(logPath)}`,
            lines: [line],
            pin: null,
            logPath,
            lineIndex,
            actionCount: actionLines.length,
        };
    }

    isPortalGeneratedActionNode(node = {}) {
        return actionNodeCoordinateMode(node) === 'portal_generated_line' || Boolean(node.portal_replay_line_index);
    }

    portalReplayFailureLine(feedback = '') {
        const text = String(feedback || '');
        const lineMatch = text.match(/\bREPLAY_ABORT\b[^\n]*\bline=(\d+)/i) ||
            text.match(/\[REPLAY_ABORT\][^\n]*\bline=(\d+)/i);
        if (lineMatch) {
            return Number.parseInt(lineMatch[1], 10);
        }
        const indexMatch = text.match(/\bREPLAY_ABORT\b[^\n]*\bindex=(\d+)/i) ||
            text.match(/\[REPLAY_ABORT\][^\n]*\bindex=(\d+)/i);
        if (indexMatch) {
            return Number.parseInt(indexMatch[1], 10) + 1;
        }
        return null;
    }

    portalActionNodeByLine(nodes = [], lineNumber = null) {
        const parsed = Number.parseInt(lineNumber, 10);
        if (!Number.isInteger(parsed) || parsed <= 0) {
            return null;
        }
        return nodes.find(candidate =>
            Number.parseInt(candidate.portal_replay_line_index || candidate.portalReplayLineIndex || 0, 10) === parsed
        ) || null;
    }

    buildActionNodeLogLines(node) {
        const lines = nodeActionLines(node);
        if (!lines.length) {
            return {
                ok: false,
                reason: 'action node has no ACTION lines',
                lines: [],
                pin: null,
            };
        }

        const mode = actionNodeCoordinateMode(node);
        if (this.isPortalGeneratedActionNode(node)) {
            return this.readPortalGeneratedActionLine(node);
        }

        const usesRelativePin = mode.includes('relative') || Boolean(node.pin_source) || lines.some(actionLineHasRelativeCoordinate);
        const pin = usesRelativePin ? this.resolvePinSource(node.pin_source || 'last_pin') : null;
        if (usesRelativePin && !pin) {
            return {
                ok: false,
                reason: `missing pin source ${node.pin_source || 'last_pin'}`,
                lines: [],
                pin: null,
            };
        }

        if (usesRelativePin && lines.some(line => /^ACTION\s+PIN\s+/.test(line))) {
            const transformed = rotatifyRelativeActionLog(lines.join('\n'), {
                pinResult: coordinateText(pin),
                rot: 0,
            });
            if (!transformed.actionCount) {
                return {
                    ok: false,
                    reason: 'relative ACTION template could not be anchored to its pin',
                    lines: [],
                    pin,
                };
            }
            return {
                ok: true,
                reason: `relative action log pinned at ${coordinateText(pin)}`,
                lines: transformed.previewLines,
                pin,
            };
        }

        return {
            ok: true,
            reason: usesRelativePin ? `relative action log pinned at ${coordinateText(pin)}` : 'absolute action log',
            lines: usesRelativePin
                ? lines.map(line => translateActionLineRelativeToPin(line, pin))
                : lines.map(actionLineWithoutPinMarker),
            pin,
        };
    }

    actionNodeLogFileName(node) {
        const chain = safeLogFileName(node.chain_id || 'chain');
        const key = safeLogFileName(node.key || node.label || 'action');
        return `chain_action_${chain}_${key}_${fileTimestamp()}.txt`;
    }

    writeActionNodeLog(node, lines) {
        const logsDir = agentLogDirectory(this.agentDir, 'functional');
        mkdirSync(logsDir, { recursive: true });
        const filename = this.actionNodeLogFileName(node);
        const filePath = path.join(logsDir, filename);
        writeFileSync(filePath, `${lines.join('\n')}\n`, 'utf8');
        return { filename, filePath };
    }

    lastActionResultCoord(lines = []) {
        for (let index = lines.length - 1; index >= 0; index -= 1) {
            const action = parseStructuredActionMemoryLine(lines[index]);
            const coord = parseActionCoordinate(action?.fields?.result_coord || '');
            if (coord) {
                return coord;
            }
        }
        return null;
    }

    storePortalLavaPickupFailureContext(node, actionLines = [], logger = null) {
        if (node.target_fluid !== 'lava' && !actionLines.some((line) => {
            const action = parseStructuredActionMemoryLine(line);
            return action?.type === 'use_bucket' && action.fields.target_fluid === 'lava';
        })) {
            return null;
        }

        const coord = this.lastActionResultCoord(actionLines);
        if (!coord) {
            logger?.append?.(`[CHAIN_PORTAL_REPLAY] lava_pickup_failed node=${quoteLogValue(node.label)} coord=missing`);
            return null;
        }

        const context = this.getChainContext();
        context.portal_lava_pickup_x = coord.x;
        context.portal_lava_pickup_y = coord.y;
        context.portal_lava_pickup_z = coord.z;
        context.portal_lava_pickup_coord_text = coordinateText(coord);
        context.portal_lava_pickup_coord = coord;
        logger?.append?.(`[CHAIN_PORTAL_REPLAY] lava_pickup_failed node=${quoteLogValue(node.label)} coord=${coordinateText(coord)}`);
        return coord;
    }

    portalReplayCommand(node, built) {
        const startLine = Number.parseInt(node.portal_replay_line_index || node.portalReplayLineIndex || 0, 10);
        const segmentEndLine = Number.parseInt(node.portal_replay_segment_end_line || node.portalReplaySegmentEndLine || 0, 10);
        const endLine = Number.isInteger(segmentEndLine) && segmentEndLine >= startLine
            ? Math.min(segmentEndLine, built.actionCount || segmentEndLine)
            : null;
        const options = [`failStop=true`, `startLine=${startLine}`];
        if (endLine) {
            options.push(`endLine=${endLine}`);
        }
        const replayFile = path.basename(built.logPath || node.portal_replay_output_file || PORTAL_REPLAY_OUTPUT_FILE);
        return {
            command: `!replayLog("${replayFile}", "${options.join(',')}")`,
            startLine,
            endLine,
        };
    }

    async executePortalGeneratedActionNode(node, index, nodes, logger, lines) {
        const templateLines = nodeActionLines(node);
        this.appendNodeDetailLines(logger, node, 'action', templateLines);
        const built = this.readPortalGeneratedActionLine(node);
        if (!built.ok) {
            this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, built.reason);
            return {
                state: CHAIN_NODE_STATES.FAIL,
                reason: built.reason,
            };
        }

        const replay = this.portalReplayCommand(node, built);
        logger.append([
            '[CHAIN_PORTAL_REPLAY]',
            `node=${quoteLogValue(node.label)}`,
            `replay_file=${quoteLogValue(path.basename(built.logPath))}`,
            `start_line=${replay.startLine}`,
            replay.endLine ? `end_line=${replay.endLine}` : 'end_line=end',
        ].join(' '));
        const result = await this.executeChainCommand(index, replay.command, logger, lines, { suppressResultLog: true });
        if (!result.feedbackSuccess) {
            const failedLine = this.portalReplayFailureLine(result.feedback) || replay.startLine;
            const failedNode = this.portalActionNodeByLine(nodes, failedLine) || node;
            const failedBuilt = failedNode === node ? built : this.readPortalGeneratedActionLine(failedNode);
            const failedLines = failedBuilt.ok ? failedBuilt.lines : built.lines;
            const reason = cleanLogText(result.feedback || `portal replay failed at line ${failedLine}`);
            logger.append(`[CHAIN_PORTAL_REPLAY] failed_line=${failedLine} failed_node=${quoteLogValue(failedNode.label)} reason=${quoteLogValue(reason)}`);
            this.storePortalLavaPickupFailureContext(failedNode, failedLines, logger);
            this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, reason);
            return {
                state: CHAIN_NODE_STATES.FAIL,
                reason,
                failedCommand: result.command,
                failedNode,
                failureTarget: failedNode.failure_edge_target || failedNode.red_edge_target || null,
            };
        }

        const lastCoord = this.lastActionResultCoord(built.lines);
        if (lastCoord) {
            this.storeChainPin(node, lastCoord, logger, 'action_result_coord');
        }
        const segmentText = replay.endLine
            ? `${replay.startLine}-${replay.endLine}`
            : `${replay.startLine}-end`;
        this.appendNodeState(logger, CHAIN_NODE_STATES.SUCCESS, `replayed generated ACTION lines ${segmentText}`);
        return {
            state: CHAIN_NODE_STATES.SUCCESS,
            reason: `replayed generated ACTION lines ${segmentText}`,
            completeChain: !replay.endLine,
        };
    }

    async executeActionNode(node, index, nodes, logger, lines) {
        if (this.isPortalGeneratedActionNode(node)) {
            return this.executePortalGeneratedActionNode(node, index, nodes, logger, lines);
        }

        const templateLines = nodeActionLines(node);
        this.appendNodeDetailLines(logger, node, 'action', templateLines);
        const built = this.buildActionNodeLogLines(node);
        if (!built.ok) {
            this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, built.reason);
            return {
                state: CHAIN_NODE_STATES.FAIL,
                reason: built.reason,
            };
        }

        const { filename, filePath } = this.writeActionNodeLog(node, built.lines);
        logger.append(`[CHAIN_ACTION_LOG] node=${quoteLogValue(node.label)} file=${quoteLogValue(filePath)} action_count=${built.lines.length}`);
        if (built.pin) {
            logger.append(`[CHAIN_ACTION_PIN] node=${quoteLogValue(node.label)} pin=${coordinateText(built.pin)} source=${quoteLogValue(node.pin_source || 'last_pin')}`);
        }
        const result = await this.executeChainCommand(index, `!replayLog("${filename}", "failStop=true")`, logger, lines, { suppressResultLog: true });
        if (!result.feedbackSuccess) {
            const reason = cleanLogText(result.feedback || 'action node replay failed');
            this.storePortalLavaPickupFailureContext(node, built.lines, logger);
            this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, reason);
            return {
                state: CHAIN_NODE_STATES.FAIL,
                reason,
                failedCommand: result.command,
                failureTarget: node.failure_edge_target || node.red_edge_target || null,
            };
        }

        const lastCoord = this.lastActionResultCoord(built.lines);
        if (lastCoord) {
            this.storeChainPin(node, lastCoord, logger, 'action_result_coord');
        }
        this.appendNodeState(logger, CHAIN_NODE_STATES.SUCCESS, `replayed ${built.lines.length} ACTION line${built.lines.length === 1 ? '' : 's'}`);
        return {
            state: CHAIN_NODE_STATES.SUCCESS,
            reason: `replayed ${built.lines.length} ACTION lines`,
        };
    }

    executeSemanticNode(node, logger) {
        const text = node.semantic_text || node.detail || node.label || '';
        logger.append(`[CHAIN_SEMANTIC] node=${quoteLogValue(node.label)} text=${quoteLogValue(text)}`);
        this.appendNodeState(logger, CHAIN_NODE_STATES.SUCCESS, 'semantic node observed');
        return {
            state: CHAIN_NODE_STATES.SUCCESS,
            reason: 'semantic node observed',
        };
    }

    executePinFinderNode(node, logger) {
        const finder = typeof node.pin_finder === 'string'
            ? { kind: node.pin_finder }
            : (node.pin_finder || {});
        const kind = String(finder.kind || finder.name || finder.type || node.internal_skill || '').trim();
        this.appendNodeDetailLines(logger, node, 'algorithm', this.pinFinderAlgorithmLogLines(node, finder, kind));
        let pin = null;
        let verticalLogStackAnalysis = null;
        if ([
            'tree.lowest_log_in_leaf_cluster',
            'tree.lowest_log_near_leaf_cluster',
            'lowest_log_in_leaf_cluster',
        ].includes(kind)) {
            pin = findLowestTreeLogPin(this.agent.bot, finder);
        } else if ([
            'block.nearest',
            'nearest_block',
            'block_nearest',
        ].includes(kind)) {
            pin = findNearestBlockPin(this.agent.bot, finder);
        } else if ([
            'tree.vertical_log_stack_second_from_bottom',
            'tree.vertical_log_stack_pin',
            'block.vertical_stack_second_from_bottom',
            'vertical_log_stack_second_from_bottom',
        ].includes(kind)) {
            verticalLogStackAnalysis = analyzeVerticalLogStackPin(this.agent.bot, finder);
            pin = verticalLogStackAnalysis.pin;
            this.appendVerticalLogStackDiagnostics(logger, node, kind, verticalLogStackAnalysis);
        } else {
            const reason = kind
                ? `unknown pin_finder kind ${kind}`
                : 'pin_finder node is missing a kind';
            this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, reason);
            return {
                state: CHAIN_NODE_STATES.FAIL,
                reason,
            };
        }

        if (!pin) {
            const reason = `pin_finder ${kind} found no pin`;
            this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, reason);
            return {
                state: CHAIN_NODE_STATES.FAIL,
                reason,
            };
        }

        this.storeChainPin(node, pin, logger, `pin_finder:${kind}`);
        logger.append(`[CHAIN_PIN_FINDER] kind=${quoteLogValue(kind)} algorithm=${quoteLogValue(node.natural_language_algorithm || node.detail || '')} pin=${coordinateText(pin)}`);
        this.appendNodeState(logger, CHAIN_NODE_STATES.SUCCESS, `pin=${coordinateText(pin)}`);
        return {
            state: CHAIN_NODE_STATES.SUCCESS,
            reason: `pin found at ${coordinateText(pin)}`,
        };
    }

    getChainContext() {
        if (!this.agent.chainContext) {
            this.agent.chainContext = {};
        }
        if (!this.agent.chainContext.stm || typeof this.agent.chainContext.stm !== 'object') {
            this.agent.chainContext.stm = {};
        }
        if (!Array.isArray(this.agent.chainContext.portal_anchor_ignored_lava)) {
            this.agent.chainContext.portal_anchor_ignored_lava = [];
        }
        return this.agent.chainContext;
    }

    shortTermMemoryDir() {
        return path.join(this.agentDir, 'short-term-memory');
    }

    latestShortTermMemoryFile() {
        const dir = this.shortTermMemoryDir();
        if (!existsSync(dir)) {
            return null;
        }
        const candidates = readdirSync(dir)
            .filter(file => file.endsWith('.txt'))
            .map(file => {
                const fullPath = path.join(dir, file);
                let mtimeMs = 0;
                try {
                    mtimeMs = statSync(fullPath).mtimeMs;
                } catch {
                    return null;
                }
                return { file: fullPath, mtimeMs };
            })
            .filter(Boolean)
            .sort((left, right) => right.mtimeMs - left.mtimeMs);
        return candidates[0]?.file || null;
    }

    findShortTermPlacedBlockLocation(blockName, logger = null) {
        const target = normalizeLabelTarget(blockName);
        if (!target) {
            return {
                found: false,
                reason: 'missing short-term-memory block target',
            };
        }

        const file = this.latestShortTermMemoryFile();
        if (!file) {
            return {
                found: false,
                reason: `no .txt short-term-memory session file found in ${this.shortTermMemoryDir()}`,
            };
        }

        const placed = new Map();
        const lines = readFileSync(file, 'utf8').split(/\r?\n/);
        for (const line of lines) {
            const action = parseStructuredActionMemoryLine(line);
            if (!action) {
                continue;
            }
            const resultCoord = parseActionCoordinate(action.fields.result_coord);
            const resultKey = coordinateKey(resultCoord);
            if (!resultKey) {
                continue;
            }
            if (action.type === 'break_block') {
                placed.delete(resultKey);
                continue;
            }

            const item = normalizeLabelTarget(action.fields.item || '');
            const resultBlock = normalizeLabelTarget(action.fields.result_block || '');
            const isPlacedTarget = ['place_block', 'use_item_on_block'].includes(action.type) &&
                (item === target || resultBlock === target);
            if (isPlacedTarget) {
                placed.set(resultKey, {
                    coord: resultCoord,
                    line,
                    item,
                    resultBlock,
                    file,
                });
            }
        }

        const newest = [...placed.values()].at(-1) || null;
        if (!newest) {
            return {
                found: false,
                reason: `no unbroken placed ${target} found in ${path.basename(file)}`,
                file,
            };
        }

        logger?.append?.(`[STM_USAGE] found ${target} at [${newest.coord.x},${newest.coord.y},${newest.coord.z}] file=${quoteLogValue(path.basename(file))}`);
        return {
            found: true,
            coord: newest.coord,
            file,
            line: newest.line,
        };
    }

    executeShortTermMemoryUsageInternalNode(node, logger) {
        const skill = String(node.internal_skill || '').trim();
        const match = skill.match(/^short_term_memory_usage\.find_placed_block_location\("([^"]+)"\)$/);
        if (!match) {
            this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, `unknown short-term-memory usage skill ${skill}`);
            return {
                state: CHAIN_NODE_STATES.FAIL,
                reason: `unknown short-term-memory usage skill ${skill}`,
            };
        }

        const blockName = normalizeLabelTarget(match[1]);
        const result = this.findShortTermPlacedBlockLocation(blockName, logger);
        if (!result.found) {
            this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, result.reason);
            return {
                state: CHAIN_NODE_STATES.FAIL,
                reason: result.reason,
            };
        }

        const context = this.getChainContext();
        context.stm[`${blockName}_coord`] = result.coord;
        context.stm.last_lookup = {
            block: blockName,
            coord: result.coord,
            file: result.file,
            line: result.line,
        };
        this.appendNodeState(logger, CHAIN_NODE_STATES.SUCCESS, `${blockName} coord [${result.coord.x},${result.coord.y},${result.coord.z}]`);
        logger.append(`[CHAIN_SIGNAL] psignalgenerate(tonode=gotoposition([${result.coord.x},${result.coord.y},${result.coord.z}]))`);
        return {
            state: CHAIN_NODE_STATES.SUCCESS,
            reason: `${blockName} coord found in short-term memory`,
        };
    }

    resolveContextPath(pathExpression = '') {
        const parts = String(pathExpression || '').split('.').filter(Boolean);
        if (!parts.length) {
            return undefined;
        }
        const context = this.getChainContext();
        let value = parts[0] === 'chainContext' ? context : context[parts[0]];
        for (const part of parts.slice(1)) {
            if (value == null) {
                return undefined;
            }
            value = value[part];
        }
        return value;
    }

    selectedLogBindingFromFeedback(command = '', feedback = '') {
        const parsed = parseChainCommand(command);
        const target = normalizeBindingItemName(parsed?.args?.[0] || '');
        if (parsed?.commandName !== '!searchForBlock' || !['any_log', 'any_logs', 'log', 'logs'].includes(target)) {
            return null;
        }

        const botBinding = this.agent.bot?._mindcraftSelectedLogBinding;
        const feedbackText = String(feedback || '');
        const selectedLogType = normalizeBindingItemName(
            botBinding?.selected_log_type ||
            feedbackText.match(/\bselected_log_type=([a-z0-9_]+)/i)?.[1] ||
            feedbackText.match(/\bSelected log type ([a-z0-9_]+)/i)?.[1] ||
            feedbackText.match(/\bFound ([a-z0-9_]+) at/i)?.[1] ||
            '',
        );
        if (!selectedLogType || !isLogFamilyInventoryName(selectedLogType)) {
            return null;
        }

        const selectedPlankType = normalizeBindingItemName(
            botBinding?.selected_plank_type ||
            feedbackText.match(/\bselected_plank_type=([a-z0-9_]+)/i)?.[1] ||
            logTypeToPlankType(selectedLogType),
        );
        const coord = botBinding?.selected_log_coord || parseFirstCoordinateTriple(feedbackText) || null;
        const clusterId = botBinding?.selected_cluster_id ||
            feedbackText.match(/\bselected_cluster_id=([^\s.]+)/i)?.[1] ||
            (coord ? `${selectedLogType}@[${coord.x},${coord.y},${coord.z}]` : selectedLogType);

        return {
            selected_log_type: selectedLogType,
            selected_plank_type: selectedPlankType,
            selected_log_coord: coord,
            selected_cluster_id: clusterId,
        };
    }

    bindSelectedLogType(binding, logger = null, source = 'search') {
        if (!binding?.selected_log_type) {
            return null;
        }
        const context = this.getChainContext();
        context.selected_log_type = binding.selected_log_type;
        context.selected_plank_type = binding.selected_plank_type || logTypeToPlankType(binding.selected_log_type);
        context.selected_log_coord = binding.selected_log_coord || null;
        context.selected_cluster_id = binding.selected_cluster_id || binding.selected_log_type;
        logger?.append?.([
            '[CHAIN_BINDING]',
            `source=${quoteLogValue(source)}`,
            `selected_log_type=${quoteLogValue(context.selected_log_type)}`,
            `selected_plank_type=${quoteLogValue(context.selected_plank_type || 'unknown')}`,
            `selected_cluster_id=${quoteLogValue(context.selected_cluster_id || 'unknown')}`,
        ].join(' '));
        return context;
    }

    clearSelectedLogBinding(logger = null, reason = 'clear') {
        const context = this.getChainContext();
        if (!context.selected_log_type && !context.selected_plank_type && !context.selected_log_coord && !context.selected_cluster_id) {
            return;
        }
        context.selected_log_type = null;
        context.selected_plank_type = null;
        context.selected_log_coord = null;
        context.selected_cluster_id = null;
        if (this.agent.bot?._mindcraftSelectedLogBinding) {
            delete this.agent.bot._mindcraftSelectedLogBinding;
        }
        logger?.append?.(`[CHAIN_BINDING_CLEAR] reason=${quoteLogValue(reason)}`);
    }

    captureUpstreamBinding(command = '', feedback = '', logger = null) {
        const binding = this.selectedLogBindingFromFeedback(command, feedback);
        if (!binding) {
            return null;
        }
        return this.bindSelectedLogType(binding, logger, command);
    }

    resolveRuntimeCommandPlaceholders(command = '') {
        const missing = [];
        const withMustache = String(command || '').replace(/\{\{([A-Za-z0-9_.]+)\}\}/g, (token, pathExpression) => {
            const context = this.getChainContext();
            if (pathExpression === 'selected_plank_type' && !context.selected_plank_type && context.selected_log_type) {
                context.selected_plank_type = logTypeToPlankType(context.selected_log_type);
            }
            const value = this.resolveContextPath(pathExpression);
            if (value == null || typeof value === 'object' || value === '') {
                missing.push(pathExpression);
                return token;
            }
            return String(value);
        });
        const resolved = withMustache.replace(/\$(chainContext|stm)(?:\.[A-Za-z0-9_]+)+/g, (token) => {
            const value = this.resolveContextPath(token.slice(1));
            if (value == null || typeof value === 'object') {
                missing.push(token);
                return token;
            }
            return String(value);
        });
        return {
            command: resolved,
            missing,
        };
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
        context.maxLavaSearchAttempts = LAVA_SEARCH_MAX_ATTEMPTS;
        this.agent.portal_lava_anchor = null;
        if (logger) {
            logger.append(`[CHAIN_CONTEXT_RESET] lavaSearchAttempts=0 maxLavaSearchAttempts=${formatAttemptLimit(LAVA_SEARCH_MAX_ATTEMPTS)} ignoredLavaCoords=0`);
        }
        return context;
    }

    resetFlintLoopContext(logger = null, maxAttempts = 40) {
        const context = this.getChainContext();
        context.flintAttempts = 0;
        context.maxFlintAttempts = maxAttempts;
        context.gravelSearchAttempts = 0;
        context.maxGravelSearchAttempts = GRAVEL_SEARCH_MAX_ATTEMPTS;
        if (logger) {
            logger.append(`[CHAIN_CONTEXT_RESET] flintAttempts=0 maxFlintAttempts=${maxAttempts} gravelSearchAttempts=0 maxGravelSearchAttempts=${GRAVEL_SEARCH_MAX_ATTEMPTS}`);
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

    async executeGravelSearchNode(node, index, logger, lines) {
        const context = this.getChainContext();
        const maxAttempts = this.getNodeMaxAttempts(node, context.maxGravelSearchAttempts || GRAVEL_SEARCH_MAX_ATTEMPTS);
        context.maxGravelSearchAttempts = maxAttempts;
        const attempts = Number.parseInt(context.gravelSearchAttempts || 0, 10) || 0;
        if (attempts >= maxAttempts) {
            const reason = `usable gravel not found after ${maxAttempts} local surface search attempts`;
            this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, reason);
            return {
                state: CHAIN_NODE_STATES.FAIL,
                reason,
                failureTarget: this.chainNodeId({ id: node.chain_id }, 'failure'),
            };
        }

        context.gravelSearchAttempts = attempts + 1;
        const command = node.raw_command || `!searchForBlock("gravel", ${GRAVEL_SEARCH_RANGE})`;
        logger.append(`[CHAIN_SEARCH] target=gravel range=${GRAVEL_SEARCH_RANGE} attempt=${context.gravelSearchAttempts}/${maxAttempts}`);
        const result = await this.executeChainCommand(index, command, logger, lines);
        if (result.feedbackSuccess) {
            this.appendNodeState(logger, CHAIN_NODE_STATES.SUCCESS, 'usable gravel found within local surface search radius', {
                attempt: `${context.gravelSearchAttempts}/${maxAttempts}`,
                range: GRAVEL_SEARCH_RANGE,
            });
            return {
                state: CHAIN_NODE_STATES.SUCCESS,
                reason: 'usable gravel found within local surface search radius',
            };
        }

        const rawReason = cleanLogText(result.feedback || 'no usable gravel found');
        const finalFailure = context.gravelSearchAttempts >= maxAttempts;
        const reason = finalFailure
            ? `usable gravel not found after ${maxAttempts} local surface search attempts`
            : `usable gravel not found in local surface search attempt ${context.gravelSearchAttempts}/${maxAttempts}; relocating before retry`;
        this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, reason, {
            range: GRAVEL_SEARCH_RANGE,
            feedback: rawReason,
        });
        return {
            state: CHAIN_NODE_STATES.FAIL,
            reason,
            failedCommand: command,
            failureTarget: finalFailure
                ? this.chainNodeId({ id: node.chain_id }, 'failure')
                : node.red_edge_target || node.failure_edge_target,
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
                candidate.method ? `method=${candidate.method}` : null,
                `anchor_direction=${candidate.anchorDirection}`,
                `helper_direction=${candidate.helperDirection}`,
                `pin=${candidate.pinText}`,
                candidate.safeStandText ? `safe_stand=${candidate.safeStandText}` : null,
                candidate.supportFillText ? `support_fill=[${candidate.supportFillText}]` : null,
                candidate.missingLavaText ? `missing_lava=[${candidate.missingLavaText}]` : null,
                candidate.donorLavaText ? `donor_lava=[${candidate.donorLavaText}]` : null,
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

    choosePortalSupportBlockItem() {
        const preferred = [
            'dirt',
            'cobblestone',
            'stone',
            'grass_block',
            'netherrack',
            'deepslate',
            'andesite',
            'granite',
            'diorite',
        ];
        return preferred.find(item => this.getInventoryCount(item) > 0) || null;
    }

    isPortalSupportBlock(block) {
        if (!block) {
            return false;
        }
        if (['air', 'cave_air', 'void_air', 'water', 'lava', 'fire', 'magma_block'].includes(block.name)) {
            return false;
        }
        if (block.boundingBox) {
            return block.boundingBox !== 'empty';
        }
        return true;
    }

    async materializeLavaAnchorSupport(candidate, logger) {
        const coords = (candidate?.supportFillCoords || []).filter(Boolean);
        if (!coords.length) {
            return {
                success: true,
                reason: 'support side already solid enough',
            };
        }

        const item = this.choosePortalSupportBlockItem();
        if (!item) {
            return {
                success: false,
                reason: 'no solid inventory block available for lava anchor support fill',
            };
        }

        this.appendLavaDebug(logger, `[LAVA_POOL] support_fill_item=${item} coords=[${coords.map(formatPin).join(',')}]`);
        for (const coord of coords) {
            const block = this.agent.bot?.blockAt?.(new Vec3(coord.x, coord.y, coord.z));
            if (this.isPortalSupportBlock(block)) {
                this.appendLavaDebug(logger, `[LAVA_POOL] support_fill_skip coord=${formatPin(coord)} block=${block.name}`);
                continue;
            }
            try {
                const placed = await placeBlock(this.agent.bot, item, coord.x, coord.y, coord.z, 'top');
                if (!placed) {
                    return {
                        success: false,
                        reason: `failed to place ${item} at ${formatPin(coord)}`,
                    };
                }
                this.appendLavaDebug(logger, `[LAVA_POOL] support_fill_placed coord=${formatPin(coord)} item=${item}`);
            } catch (error) {
                return {
                    success: false,
                    reason: `support fill threw at ${formatPin(coord)}: ${error.message}`,
                };
            }
        }

        return {
            success: true,
            reason: `filled ${coords.length} support coordinate${coords.length === 1 ? '' : 's'} with ${item}`,
        };
    }

    isPortalAnchorAirClear(block) {
        return !block || ['air', 'cave_air', 'void_air'].includes(block.name);
    }

    getBlockAtCoord(coord) {
        return this.agent.bot?.blockAt?.(new Vec3(coord.x, coord.y, coord.z)) || null;
    }

    parsePortalRelativeCoord(value) {
        if (Array.isArray(value) && value.length >= 3) {
            return {
                x: Number.parseInt(value[0], 10) || 0,
                y: Number.parseInt(value[1], 10) || 0,
                z: Number.parseInt(value[2], 10) || 0,
            };
        }
        const parsed = parseInlineCoordinate(String(value || ''), { relative: true });
        if (parsed) {
            return parsed;
        }
        return { x: 0, y: 0, z: 0 };
    }

    rotatePortalRelativeCoord(coord, rot = 0) {
        const normalized = ((Number.parseInt(rot, 10) % 360) + 360) % 360;
        switch (normalized) {
            case 90:
                return { x: -coord.z, y: coord.y, z: coord.x };
            case 180:
                return { x: -coord.x, y: coord.y, z: -coord.z };
            case 270:
                return { x: coord.z, y: coord.y, z: -coord.x };
            case 0:
            default:
                return { ...coord };
        }
    }

    resolvePortalRelativeCoord(relativeCoord) {
        const context = this.getChainContext();
        const pin = context.portal_anchor_pin || this.agent.portal_lava_anchor?.pin || this.agent.portal_replay_log?.anchor?.pin || null;
        const rot = context.portal_anchor_rot ?? this.agent.portal_lava_anchor?.rot ?? this.agent.portal_replay_log?.anchor?.rot ?? 0;
        if (!pin) {
            return {
                ok: false,
                reason: 'missing portal anchor pin',
            };
        }
        const relative = this.parsePortalRelativeCoord(relativeCoord);
        const rotated = this.rotatePortalRelativeCoord(relative, rot);
        return {
            ok: true,
            relative,
            rot,
            coord: {
                x: Math.floor(pin.x + rotated.x),
                y: Math.floor(pin.y + rotated.y),
                z: Math.floor(pin.z + rotated.z),
            },
        };
    }

    executePortalReplayVerifyAirNode(node, logger) {
        const resolved = this.resolvePortalRelativeCoord(node.relative_coord || PORTAL_AIR_CLEARANCE_COORDS[0]);
        if (!resolved.ok) {
            this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, resolved.reason);
            return this.lavaAnchorFail(resolved.reason, null, node.red_edge_target || node.failure_edge_target);
        }

        const context = this.getChainContext();
        context.portal_clearance_x = resolved.coord.x;
        context.portal_clearance_y = resolved.coord.y;
        context.portal_clearance_z = resolved.coord.z;
        context.portal_clearance_coord_text = coordinateText(resolved.coord);
        context.portal_clearance_coord = resolved.coord;
        logger.append([
            '[CHAIN_PORTAL_CLEARANCE]',
            `relative=${coordinateText(resolved.relative)}`,
            `rot=${resolved.rot}`,
            `coord=${coordinateText(resolved.coord)}`,
        ].join(' '));

        const block = this.getBlockAtCoord(resolved.coord);
        if (this.isPortalAnchorAirClear(block)) {
            this.appendNodeState(logger, CHAIN_NODE_STATES.SUCCESS, `air clear at ${coordinateText(resolved.coord)}`);
            return this.lavaAnchorSuccess(`air clear at ${coordinateText(resolved.coord)}`);
        }

        const reason = `portal clearance blocked by ${block?.name || 'unknown'} at ${coordinateText(resolved.coord)}`;
        this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, reason);
        return this.lavaAnchorFail(reason, null, node.red_edge_target || node.failure_edge_target);
    }

    executePortalReplayVerifyNotCobblestoneNode(node, logger) {
        const resolved = this.resolvePortalRelativeCoord(node.relative_coord || PORTAL_ACTION_003_RESULT_COORD);
        if (!resolved.ok) {
            this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, resolved.reason);
            return this.lavaAnchorFail(resolved.reason, null, node.red_edge_target || node.failure_edge_target);
        }

        const context = this.getChainContext();
        context.portal_cobblestone_x = resolved.coord.x;
        context.portal_cobblestone_y = resolved.coord.y;
        context.portal_cobblestone_z = resolved.coord.z;
        context.portal_cobblestone_coord_text = coordinateText(resolved.coord);
        context.portal_cobblestone_coord = resolved.coord;
        logger.append([
            '[CHAIN_PORTAL_COBBLESTONE_CHECK]',
            `relative=${coordinateText(resolved.relative)}`,
            `rot=${resolved.rot}`,
            `coord=${coordinateText(resolved.coord)}`,
        ].join(' '));

        const block = this.getBlockAtCoord(resolved.coord);
        if (block?.name === 'cobblestone') {
            const reason = `portal action 03 left cobblestone at ${coordinateText(resolved.coord)}`;
            this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, reason);
            return this.lavaAnchorFail(reason, null, node.red_edge_target || node.failure_edge_target);
        }

        const reason = `no cobblestone at ${coordinateText(resolved.coord)} (${block?.name || 'missing'})`;
        this.appendNodeState(logger, CHAIN_NODE_STATES.SUCCESS, reason);
        return this.lavaAnchorSuccess(reason);
    }

    async waitForPortalBlockState(coord, targetNames, timeoutMs = PORTAL_WATER_FLOW_TIMEOUT_MS) {
        const bot = this.agent.bot;
        const targets = new Set(targetNames);
        const readName = () => this.getBlockAtCoord(coord)?.name || 'missing';
        const initial = readName();
        if (targets.has(initial) || typeof bot?.on !== 'function' || timeoutMs <= 0) {
            return initial;
        }

        return await new Promise((resolve) => {
            let settled = false;
            let timer = null;
            const removeListener = () => {
                if (typeof bot.off === 'function') bot.off('blockUpdate', onBlockUpdate);
                else if (typeof bot.removeListener === 'function') bot.removeListener('blockUpdate', onBlockUpdate);
            };
            const finish = (name) => {
                if (settled) return;
                settled = true;
                if (timer) clearTimeout(timer);
                removeListener();
                resolve(name);
            };
            const onBlockUpdate = (oldBlock, newBlock) => {
                const changed = newBlock?.position || oldBlock?.position || null;
                if (!changed || Math.floor(changed.x) !== coord.x || Math.floor(changed.y) !== coord.y || Math.floor(changed.z) !== coord.z) {
                    return;
                }
                const name = readName();
                if (targets.has(name)) finish(name);
            };
            bot.on('blockUpdate', onBlockUpdate);
            const afterSubscribe = readName();
            if (targets.has(afterSubscribe)) {
                finish(afterSubscribe);
                return;
            }
            timer = setTimeout(() => finish(readName()), timeoutMs);
        });
    }

    async executePortalReplayVerifyWaterFlowNode(node, logger) {
        const resolved = this.resolvePortalRelativeCoord(node.relative_coord || PORTAL_ACTION_003_RESULT_COORD);
        if (!resolved.ok) {
            this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, resolved.reason);
            return this.lavaAnchorFail(resolved.reason, null, this.chainNodeId({ id: node.chain_id }, 'failure'));
        }

        const context = this.getChainContext();
        context.portal_action_003_coord = resolved.coord;
        const timeoutMs = Math.max(0, Number.parseInt(node.timeout_ms ?? PORTAL_WATER_FLOW_TIMEOUT_MS, 10));
        const observed = await this.waitForPortalBlockState(resolved.coord, ['water', 'cobblestone'], timeoutMs);
        logger.append([
            '[CHAIN_PORTAL_WATER_CHECK]',
            `relative=${coordinateText(resolved.relative)}`,
            `rot=${resolved.rot}`,
            `coord=${coordinateText(resolved.coord)}`,
            `observed=${observed}`,
        ].join(' '));

        if (observed === 'water') {
            const reason = `water flowed into portal Action 3 coordinate ${coordinateText(resolved.coord)}`;
            this.appendNodeState(logger, CHAIN_NODE_STATES.SUCCESS, reason);
            return this.lavaAnchorSuccess(reason);
        }
        if (observed === 'cobblestone') {
            const reason = `portal Action 3 coordinate became cobblestone at ${coordinateText(resolved.coord)}`;
            this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, reason);
            return this.lavaAnchorFail(reason, null, node.red_edge_target || node.failure_edge_target);
        }

        const reason = `water did not flow into portal Action 3 coordinate ${coordinateText(resolved.coord)} after ${timeoutMs}ms; observed ${observed}`;
        this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, reason);
        return this.lavaAnchorFail(reason, null, this.chainNodeId({ id: node.chain_id }, 'failure'));
    }

    async executePortalReplayBreakAction003CobblestoneNode(node, logger) {
        const resolved = this.resolvePortalRelativeCoord(node.relative_coord || PORTAL_ACTION_003_RESULT_COORD);
        if (!resolved.ok) {
            this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, resolved.reason);
            return this.lavaAnchorFail(resolved.reason, null, node.red_edge_target || node.failure_edge_target);
        }

        const before = this.getBlockAtCoord(resolved.coord)?.name || 'missing';
        if (before === 'water') {
            const reason = `water already occupies portal Action 3 coordinate ${coordinateText(resolved.coord)}`;
            this.appendNodeState(logger, CHAIN_NODE_STATES.SUCCESS, reason);
            return this.lavaAnchorSuccess(reason);
        }
        if (before !== 'cobblestone') {
            const reason = `cannot repair portal Action 3 coordinate ${coordinateText(resolved.coord)}; expected cobblestone, observed ${before}`;
            this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, reason);
            return this.lavaAnchorFail(reason, null, node.red_edge_target || node.failure_edge_target);
        }

        const broken = await this.helpers.breakBlockAt(this.agent.bot, resolved.coord.x, resolved.coord.y, resolved.coord.z);
        const observed = this.getBlockAtCoord(resolved.coord)?.name || 'missing';
        logger.append(`[CHAIN_PORTAL_COBBLESTONE_REPAIR] coord=${coordinateText(resolved.coord)} broken=${Boolean(broken)} observed=${observed}`);
        if (broken || observed !== 'cobblestone') {
            const reason = `removed cobblestone from portal Action 3 coordinate ${coordinateText(resolved.coord)}`;
            this.appendNodeState(logger, CHAIN_NODE_STATES.SUCCESS, reason);
            return this.lavaAnchorSuccess(reason);
        }

        const reason = `failed to remove cobblestone from portal Action 3 coordinate ${coordinateText(resolved.coord)}`;
        this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, reason);
        return this.lavaAnchorFail(reason, null, node.red_edge_target || node.failure_edge_target);
    }

    async collectLavaBucketForAnchorFill(candidate, usedDonorKeys, logger, lines, index) {
        if (this.hasEquivalentInventory('lava_bucket', 1)) {
            return {
                success: true,
                reason: 'already holding lava_bucket',
            };
        }

        const donors = (candidate?.donorLavaCoords || []).filter(coord => !usedDonorKeys.has(lavaCoordKey(coord)));
        for (const donor of donors) {
            const block = this.getBlockAtCoord(donor);
            if (!isLavaSourceBlock(block)) {
                this.appendLavaDebug(logger, `[LAVA_POOL] lava_fill_donor_skip coord=${formatPin(donor)} block=${block?.name || 'missing'}`);
                usedDonorKeys.add(lavaCoordKey(donor));
                continue;
            }
            try {
                this.appendLavaDebug(logger, `[LAVA_POOL] lava_fill_collect_donor coord=${formatPin(donor)}`);
                const used = await useToolOnBlock(this.agent.bot, 'bucket', block);
                usedDonorKeys.add(lavaCoordKey(donor));
                if (used || this.hasEquivalentInventory('lava_bucket', 1)) {
                    return {
                        success: true,
                        reason: `collected donor lava at ${formatPin(donor)}`,
                    };
                }
            } catch (error) {
                usedDonorKeys.add(lavaCoordKey(donor));
                this.appendLavaDebug(logger, `[LAVA_POOL] lava_fill_donor_error coord=${formatPin(donor)} reason=${quoteLogValue(error.message)}`);
            }
        }

        return {
            success: false,
            reason: donors.length
                ? 'failed to collect donor lava outside projected strip for lava fill'
                : 'no donor source lava outside projected strip for lava fill',
        };
    }

    async materializeLavaAnchorSourceStrip(candidate, logger, lines, index) {
        const coords = (candidate?.missingLavaCoords || []).filter(Boolean);
        if (!coords.length) {
            return {
                success: true,
                reason: 'source lava strip already complete',
            };
        }

        this.appendLavaDebug(logger, [
            `[LAVA_POOL] lava_fill_plan`,
            `present=[${candidate.presentLineText || ''}]`,
            `missing=[${coords.map(formatPin).join(',')}]`,
            candidate.donorLavaText ? `donors=[${candidate.donorLavaText}]` : 'donors=[]',
        ].join(' '));

        const usedDonorKeys = new Set();
        for (const coord of coords) {
            const existing = this.getBlockAtCoord(coord);
            if (isLavaSourceBlock(existing)) {
                this.appendLavaDebug(logger, `[LAVA_POOL] lava_fill_skip coord=${formatPin(coord)} block=lava`);
                continue;
            }
            if (existing && !this.isPortalAnchorAirClear(existing)) {
                this.appendLavaDebug(logger, `[LAVA_POOL] lava_fill_clear coord=${formatPin(coord)} block=${existing.name}`);
                try {
                    const cleared = await breakBlockAt(this.agent.bot, coord.x, coord.y, coord.z);
                    if (!cleared && !this.isPortalAnchorAirClear(this.getBlockAtCoord(coord))) {
                        return {
                            success: false,
                            reason: `failed to clear ${existing.name} at ${formatPin(coord)} before lava fill`,
                        };
                    }
                } catch (error) {
                    return {
                        success: false,
                        reason: `clearing ${formatPin(coord)} threw: ${error.message}`,
                    };
                }
            }

            const lava = await this.collectLavaBucketForAnchorFill(candidate, usedDonorKeys, logger, lines, index);
            if (!lava.success) {
                return lava;
            }
            try {
                const placed = await placeBlock(this.agent.bot, 'lava', coord.x, coord.y, coord.z, 'top');
                if (!placed && !isLavaSourceBlock(this.getBlockAtCoord(coord))) {
                    return {
                        success: false,
                        reason: `failed to place lava at ${formatPin(coord)}`,
                    };
                }
                this.appendLavaDebug(logger, `[LAVA_POOL] lava_fill_placed coord=${formatPin(coord)} reason=${quoteLogValue(lava.reason)}`);
            } catch (error) {
                return {
                    success: false,
                    reason: `placing lava at ${formatPin(coord)} threw: ${error.message}`,
                };
            }
        }

        return {
            success: true,
            reason: `filled ${coords.length} missing lava coordinate${coords.length === 1 ? '' : 's'}`,
        };
    }

    selectLavaAnchorCandidate(bot, lavaPool) {
        const edgeLava = identifyEdgeLava(bot, lavaPool);
        const edgeCandidates = findFourEdgeLavaLineCandidates(bot, edgeLava);
        const edgeChosen = edgeCandidates.find(candidate => candidate.valid) || null;
        if (edgeChosen) {
            return {
                edgeLava,
                candidates: edgeCandidates,
                chosen: edgeChosen,
                fallback: false,
            };
        }

        const fallbackCandidates = findFourSourceLavaLineCandidates(bot, lavaPool);
        if (fallbackCandidates.length) {
            return {
                edgeLava,
                candidates: [...edgeCandidates, ...fallbackCandidates],
                chosen: fallbackCandidates[0],
                fallback: true,
                construction: false,
            };
        }
        const constructionCandidates = findConstructableSourceLavaLineCandidates(bot, lavaPool);
        return {
            edgeLava,
            candidates: [...edgeCandidates, ...fallbackCandidates, ...constructionCandidates],
            chosen: constructionCandidates[0] || null,
            fallback: constructionCandidates.length > 0,
            construction: constructionCandidates.length > 0,
        };
    }

    async materializeLavaAnchorFallbacks(selection, fallbackStart, logger, lines, index, context) {
        let currentSelection = selection;
        let chosen = currentSelection.chosen;

        if (currentSelection.construction && chosen?.method === 'partial-source-strip-lava-fill') {
            const fill = await this.materializeLavaAnchorSourceStrip(chosen, logger, lines, index);
            if (!fill.success) {
                return {
                    success: false,
                    reason: fill.reason,
                    selection: currentSelection,
                    chosen,
                };
            }
            this.appendLavaDebug(logger, `[LAVA_POOL] partial_strip_ready reason=${quoteLogValue(fill.reason)}`);
            const seed = (chosen.line || []).find(pos => isLavaSourceBlock(this.getBlockAtCoord(pos)))
                || chosen.line?.[0]
                || fallbackStart;
            const refreshedPool = floodFillLavaPool(this.agent.bot, seed, { maxBlocks: 512 });
            context.lava_pool_blocks = refreshedPool.length ? refreshedPool : context.lava_pool_blocks;
            currentSelection = this.selectLavaAnchorCandidate(this.agent.bot, context.lava_pool_blocks || []);
            context.edge_lava_blocks = currentSelection.edgeLava;
            context.portal_anchor_candidates = currentSelection.candidates;
            chosen = currentSelection.chosen;
            this.appendLavaDebug(logger, `[LAVA_POOL] partial_strip_rerun_edge_lava_count=${currentSelection.edgeLava.length}`);
            this.appendLavaCandidateDebug(logger, currentSelection.candidates, chosen);
            if (currentSelection.construction && chosen?.method === 'partial-source-strip-lava-fill') {
                return {
                    success: false,
                    reason: 'partial lava strip fill did not produce a four-lava anchor line',
                    selection: currentSelection,
                    chosen,
                };
            }
        }

        if (currentSelection.fallback && chosen?.method === 'source-strip-support-fill') {
            const fill = await this.materializeLavaAnchorSupport(chosen, logger);
            if (!fill.success) {
                return {
                    success: false,
                    reason: fill.reason,
                    selection: currentSelection,
                    chosen,
                };
            }
            this.appendLavaDebug(logger, `[LAVA_POOL] fallback_support_ready reason=${quoteLogValue(fill.reason)}`);
            const refreshedPool = floodFillLavaPool(this.agent.bot, chosen.line?.[0] || fallbackStart, { maxBlocks: 512 });
            context.lava_pool_blocks = refreshedPool.length ? refreshedPool : context.lava_pool_blocks;
            currentSelection = this.selectLavaAnchorCandidate(this.agent.bot, context.lava_pool_blocks || []);
            context.edge_lava_blocks = currentSelection.edgeLava;
            context.portal_anchor_candidates = currentSelection.candidates;
            chosen = currentSelection.chosen || chosen;
            this.appendLavaDebug(logger, `[LAVA_POOL] fallback_rerun_edge_lava_count=${currentSelection.edgeLava.length}`);
            this.appendLavaCandidateDebug(logger, currentSelection.candidates, chosen);
        }

        return {
            success: Boolean(chosen),
            reason: chosen ? 'lava anchor fallback materialized' : 'no valid 4-lava anchor line in scanned pool',
            selection: currentSelection,
            chosen,
        };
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

    failureSourceSignalKey(context = {}) {
        return [
            context.chain_id || context.chain_name || 'unknown-chain',
            context.source_node_id || context.failed_node || 'unknown-node',
        ].join('::');
    }

    recordFailureSourceSignal(counts, context = {}, logger = null) {
        if (!counts || !context) {
            return 1;
        }
        const key = this.failureSourceSignalKey(context);
        const nextCount = (counts.get(key) || 0) + 1;
        counts.set(key, nextCount);
        logger?.append?.([
            '[FAILURE_NODE]',
            `source_signal_count=${nextCount}`,
            `limit=${FAILURE_SOURCE_SIGNAL_LIMIT}`,
            `chain=${quoteLogValue(context.chain_name)}`,
            `source_node=${quoteLogValue(context.failed_node)}`,
        ].join(' '));
        return nextCount;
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
                preferredGraphChain: 'craft crafting table',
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

    async runMissingCraftingTableRepair(decoded, logger, lines = [], context = {}) {
        const graphChainNames = uniq([
            decoded.preferredGraphChain,
            'craft crafting table',
        ]);
        const currentChainKey = normalizeInstructionLookup(context?.chain_name || '');

        for (const graphChainName of graphChainNames) {
            const resolvedGraphChain = this.resolveChainEntry(graphChainName);
            if (!resolvedGraphChain.entry) {
                continue;
            }
            const targetChainKey = normalizeInstructionLookup(resolvedGraphChain.entry.instruction);
            if (
                (currentChainKey && targetChainKey === currentChainKey) ||
                (context?.chain_id && resolvedGraphChain.entry.id === context.chain_id)
            ) {
                logger.append(`[FAILURE_NODE] skipped_self_referential_repair_chain=${quoteLogValue(resolvedGraphChain.entry.instruction)}`);
                continue;
            }

            const command = `!runChain("${resolvedGraphChain.entry.instruction}")`;
            logger.append(`[CHAIN_SIGNAL] fired_blue_dotted_edge from="Lackage" to=${quoteLogValue(resolvedGraphChain.entry.instruction)}`);
            const result = await this.executeChainCommand(-1, command, logger, lines);
            if (result.feedbackSuccess) {
                return {
                    repaired: true,
                    commands: [command],
                };
            }
            logger.append(`[FAILURE_NODE] graph_chain_repair_failed=${quoteLogValue(cleanLogText(result.feedback || 'unknown'))}`);
        }

        return this.runFailureRepairCommands({
            ...decoded,
            repairCommands: ['!craftRecipe("crafting_table", 1)'],
        }, logger, lines);
    }

    returnSSignalAfterFailureRepair(context, logger) {
        if (!context?.entry || !context?.nodes?.length) {
            return null;
        }
        logger.append(`[FAILURE_NODE] repair complete, returning S-signal to chain=${quoteLogValue(context.chain_name)} source_node=${quoteLogValue(context.failed_node)}`);
        return {
            complete: false,
            startNode: context.sourceNode,
            signal: 'S',
            reason: `failure repair complete; S-signal resumes at ${context.failed_node}`,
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
        const sourceSignalCount = this.recordFailureSourceSignal(options.failureSignalCounts, context, logger);
        if (sourceSignalCount > FAILURE_SOURCE_SIGNAL_LIMIT) {
            const reason = `failure repair signal limit exceeded for ${context.failed_node}`;
            logger.append(`[FAILURE_NODE] final_failure_route reason=${quoteLogValue(reason)}`);
            this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, reason);
            return {
                state: CHAIN_NODE_STATES.FAIL,
                reason,
                decoded,
            };
        }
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

        const repair = decoded.reasonType === 'missing_or_unusable_crafting_table'
            ? await this.runMissingCraftingTableRepair(decoded, logger, options.lines || [], context)
            : await this.runFailureRepairCommands(decoded, logger, options.lines || []);
        if (!repair.repaired) {
            this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, repair.reason || 'deterministic repair failed');
            return {
                state: CHAIN_NODE_STATES.FAIL,
                reason: repair.reason || 'deterministic repair failed',
                failedCommand: repair.failedCommand,
                decoded,
            };
        }

        const scan = this.returnSSignalAfterFailureRepair(context, logger);
        if (scan?.complete) {
            this.appendNodeState(logger, CHAIN_NODE_STATES.SUCCESS, 'failure repair satisfied source chain');
            return {
                state: 'REPAIRED',
                complete: true,
                reason: 'failure repair satisfied source chain',
                decoded,
                scan,
            };
        }
        if (!scan?.startNode) {
            const reason = 'failure repair complete but source node is unavailable';
            this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, reason);
            return {
                state: CHAIN_NODE_STATES.FAIL,
                reason,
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

        if (skill.startsWith('short_term_memory_usage.')) {
            return this.executeShortTermMemoryUsageInternalNode(node, logger);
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

        if (skill === 'portal_replay.verify_air') {
            return this.executePortalReplayVerifyAirNode(node, logger);
        }
        if (skill === 'portal_replay.verify_not_cobblestone') {
            return this.executePortalReplayVerifyNotCobblestoneNode(node, logger);
        }
        if (skill === 'portal_replay.verify_water_flow') {
            return this.executePortalReplayVerifyWaterFlowNode(node, logger);
        }
        if (skill === 'portal_replay.break_action_003_cobblestone') {
            return this.executePortalReplayBreakAction003CobblestoneNode(node, logger);
        }

        if (skill === 'flint_loop.craft_stone_shovel') {
            return this.executeInventoryPrerequisiteNode(node, index, logger, lines, 'stone_shovel', 'craft a stone shovel');
        }

        if (skill === 'flint_loop.search_gravel') {
            return this.executeGravelSearchNode(node, index, logger, lines);
        }

        if (skill === 'flint_loop.collect_gravel_once') {
            return this.executeFlintCollectNode(node, index, logger, lines);
        }

        if (skill === 'flint_loop.verify_flint') {
            return this.evaluateFlintVerifierPSignal(node, logger);
        }

        if (skill === 'lava_anchor.search_lava') {
            const maxAttempts = LAVA_SEARCH_MAX_ATTEMPTS;
            const finiteMaxAttempts = Number.isFinite(maxAttempts);
            const maxAttemptsLabel = formatAttemptLimit(maxAttempts);
            context.maxLavaSearchAttempts = maxAttempts;
            const attempts = Number.parseInt(context.portal_anchor_search_attempts || 0, 10) || 0;
            if (finiteMaxAttempts && attempts >= maxAttempts) {
                const reason = `safe lava patch not found after ${maxAttempts} local surface search attempts`;
                this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, reason);
                return this.lavaAnchorFail(reason, null, this.chainNodeId({ id: node.chain_id }, 'failure'));
            }

            // algorithm-ref:start lava_anchor.search_lava:search_command
            context.portal_anchor_search_attempts = attempts + 1;
            const command = node.raw_command || `!searchForBlock("lava", ${LAVA_SEARCH_RANGE})`;
            logger.append(`[CHAIN_SEARCH] target=lava range=${LAVA_SEARCH_RANGE} attempt=${context.portal_anchor_search_attempts}/${maxAttemptsLabel} probes=surface,y-40,y=-54`);
            const result = await this.executeChainCommand(index, command, logger, lines);
            const parsedCoord = parseFirstCoordinateTriple(result.feedback);
            const parsedIgnored = parsedCoord && this.isIgnoredLavaCoord(context, parsedCoord);
            // algorithm-ref:end lava_anchor.search_lava:search_command
            let found = null;
            if (parsedCoord && parsedIgnored) {
                // algorithm-ref:start lava_anchor.search_lava:reject_ignored
                this.appendNodeState(logger, CHAIN_NODE_STATES.REPEAT, 'found ignored lava; searching/moving again');
                // algorithm-ref:end lava_anchor.search_lava:reject_ignored
            } else if (parsedCoord) {
                // algorithm-ref:start lava_anchor.search_lava:redirect_surface
                found = findLavaSurfaceBlock(bot, parsedCoord, { searchRange: LAVA_SEARCH_RANGE, ignored });
                if (found && lavaCoordKey(found) !== lavaCoordKey(parsedCoord)) {
                    this.appendLavaDebug(logger, `[LAVA_POOL] search_result_surface_redirect from=${formatPin(parsedCoord)} to=${formatPin(found)}`);
                }
                if (!found) {
                    this.addIgnoredLavaCoords(context, [parsedCoord]);
                    this.appendNodeState(logger, CHAIN_NODE_STATES.REPEAT, 'found non-surface lava; searching/moving again');
                }
                // algorithm-ref:end lava_anchor.search_lava:redirect_surface
            }
            found ||= findLavaSurfaceBlock(bot, null, { searchRange: LAVA_SEARCH_RANGE, ignored: context.portal_anchor_ignored_lava });
            if (!found) {
                const localReason = parsedCoord
                    ? (parsedIgnored ? 'found ignored lava; searching/moving again' : 'found non-surface lava; searching/moving again')
                    : 'no surface source lava coordinate found';
                const finalFailure = finiteMaxAttempts && context.portal_anchor_search_attempts >= maxAttempts;
                const reason = finalFailure
                    ? `safe lava patch not found after ${maxAttempts} local surface search attempts`
                    : `${localReason}; relocating before retry`;
                this.appendNodeState(logger, finalFailure ? CHAIN_NODE_STATES.FAIL : CHAIN_NODE_STATES.REPEAT, reason, {
                    range: LAVA_SEARCH_RANGE,
                    feedback: cleanLogText(result.feedback || ''),
                });
                return {
                    state: finalFailure ? CHAIN_NODE_STATES.FAIL : CHAIN_NODE_STATES.REPEAT,
                    reason,
                    failedCommand: command,
                    failureTarget: finalFailure
                        ? this.chainNodeId({ id: node.chain_id }, 'failure')
                        : node.red_edge_target || node.failure_edge_target,
                };
            }
            // algorithm-ref:start lava_anchor.search_lava:store_candidate
            context.lava_pool_candidate = found;
            this.appendLavaDebug(logger, `[LAVA_POOL] found lava at=${formatPin(found)}`);
            this.appendNodeState(logger, CHAIN_NODE_STATES.SUCCESS, `found lava at=${formatPin(found)}`);
            return this.lavaAnchorSuccess(`found lava at=${formatPin(found)}`);
            // algorithm-ref:end lava_anchor.search_lava:store_candidate
        }

        if (skill === 'lava_anchor.move_search_again') {
            // algorithm-ref:start lava_anchor.move_search_again:move_away
            const command = node.raw_command || LAVA_SEARCH_RETRY_COMMAND;
            const result = await this.executeChainCommand(index, command, logger, lines);
            if (!result.feedbackSuccess) {
                this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, cleanLogText(result.feedback || 'move/search repair failed'));
                return this.lavaAnchorFail(cleanLogText(result.feedback || 'move/search repair failed'), command);
            }
            // algorithm-ref:end lava_anchor.move_search_again:move_away
            // algorithm-ref:start lava_anchor.move_search_again:clear_candidate
            context.lava_pool_candidate = null;
            this.appendNodeState(logger, CHAIN_NODE_STATES.SUCCESS, 'moved across surface to search a new lava area');
            return this.lavaAnchorSuccess('moved across surface to search a new lava area');
            // algorithm-ref:end lava_anchor.move_search_again:clear_candidate
        }

        if (skill === 'lava_anchor.verify_lava_pool') {
            // algorithm-ref:start lava_anchor.verify_lava_pool:verify_candidate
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
            // algorithm-ref:end lava_anchor.verify_lava_pool:verify_candidate

            // algorithm-ref:start lava_anchor.verify_lava_pool:flood_fill
            const lavaPool = floodFillLavaPool(bot, candidate, { maxBlocks: 512 });
            context.lava_pool_blocks = lavaPool;
            context.portal_anchor_scanned_pool_coords = lavaPool.map(lavaCoordKey).filter(Boolean);
            this.appendLavaDebug(logger, `[LAVA_POOL] flood_fill_start=${formatPin(candidate)}`);
            this.appendLavaDebug(logger, `[LAVA_POOL] flood_fill_count=${lavaPool.length}`);
            this.appendLavaDebug(logger, `[LAVA_POOL] lava_blocks=${formatLavaBlockList(lavaPool)}`);
            // algorithm-ref:end lava_anchor.verify_lava_pool:flood_fill
            // algorithm-ref:start lava_anchor.verify_lava_pool:reject_small_pool
            if (lavaPool.length < 4) {
                const ignoredCount = this.addIgnoredLavaCoords(context, lavaPool.length ? lavaPool : [candidate]);
                this.appendLavaDebug(logger, `[LAVA_POOL] ignored_lava_count=${ignoredCount}`);
                const reason = `flood_fill_count=${lavaPool.length} too small`;
                this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, reason);
                return this.lavaAnchorFail(reason);
            }
            // algorithm-ref:end lava_anchor.verify_lava_pool:reject_small_pool

            // algorithm-ref:start lava_anchor.verify_lava_pool:edge_anchor_line
            let selection = this.selectLavaAnchorCandidate(bot, lavaPool);
            context.edge_lava_blocks = selection.edgeLava;
            this.appendLavaDebug(logger, `[LAVA_POOL] edge_lava_count=${selection.edgeLava.length}`);
            context.portal_anchor_candidates = selection.candidates;
            let chosen = selection.chosen;
            this.appendLavaCandidateDebug(logger, selection.candidates, chosen);
            if (!chosen) {
                const ignoredCount = this.addIgnoredLavaCoords(context, lavaPool);
                this.appendLavaDebug(logger, `[LAVA_POOL] ignored_lava_count=${ignoredCount}`);
                const reason = 'no valid 4-lava anchor line in scanned pool';
                this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, reason);
                return this.lavaAnchorFail(reason);
            }
            const realized = await this.materializeLavaAnchorFallbacks(selection, candidate, logger, lines, index, context);
            if (!realized.success || !realized.chosen || realized.chosen.method === 'partial-source-strip-lava-fill') {
                const reason = realized.reason || 'no valid 4-lava anchor line in scanned pool';
                this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, reason);
                return this.lavaAnchorFail(reason);
            }
            selection = realized.selection;
            chosen = realized.chosen;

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
            // algorithm-ref:end lava_anchor.verify_lava_pool:edge_anchor_line
        }

        if (skill === 'lava_anchor.go_to_nearest_safe_block') {
            // algorithm-ref:start lava_anchor.go_to_nearest_safe_block:select_safe_stand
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
            // algorithm-ref:end lava_anchor.go_to_nearest_safe_block:select_safe_stand
            // algorithm-ref:start lava_anchor.go_to_nearest_safe_block:move_to_safe_stand
            const command = `!goToCoordinates(${safe.feet.x}, ${safe.feet.y}, ${safe.feet.z}, 1)`;
            const result = await this.executeChainCommand(index, command, logger, lines);
            if (!result.feedbackSuccess) {
                this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, cleanLogText(result.feedback || 'could not reach safe block'));
                return this.lavaAnchorFail(cleanLogText(result.feedback || 'could not reach safe block'), command);
            }
            this.appendNodeState(logger, CHAIN_NODE_STATES.SUCCESS, `reached safe stand coord ${formatPin(safe.feet)}`);
            return this.lavaAnchorSuccess(`reached safe stand coord ${formatPin(safe.feet)}`);
            // algorithm-ref:end lava_anchor.go_to_nearest_safe_block:move_to_safe_stand
        }

        if (skill === 'lava_anchor.find_lava_surface_block') {
            // algorithm-ref:start lava_anchor.find_lava_surface_block:store_surface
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
            // algorithm-ref:end lava_anchor.find_lava_surface_block:store_surface
        }

        if (skill === 'lava_anchor.flood_fill_lava_pool_map') {
            // algorithm-ref:start lava_anchor.flood_fill_lava_pool_map:flood_fill
            const lavaPool = floodFillLavaPool(bot, context.lava_surface_block, { maxBlocks: 512 });
            // algorithm-ref:end lava_anchor.flood_fill_lava_pool_map:flood_fill
            // algorithm-ref:start lava_anchor.flood_fill_lava_pool_map:store_pool
            context.lava_pool_blocks = lavaPool;
            context.portal_anchor_scanned_pool_coords = lavaPool.map(lavaCoordKey).filter(Boolean);
            this.appendLavaDebug(logger, `[LAVA_POOL] flood_fill_start=${formatPin(context.lava_surface_block)}`);
            this.appendLavaDebug(logger, `[LAVA_POOL] flood_fill_count=${lavaPool.length}`);
            this.appendLavaDebug(logger, `[LAVA_POOL] lava_blocks=${formatLavaBlockList(lavaPool)}`);
            // algorithm-ref:end lava_anchor.flood_fill_lava_pool_map:store_pool
            // algorithm-ref:start lava_anchor.flood_fill_lava_pool_map:reject_small
            if (lavaPool.length < 4) {
                const ignoredCount = this.addIgnoredLavaCoords(context, lavaPool.length ? lavaPool : [context.lava_surface_block].filter(Boolean));
                this.appendLavaDebug(logger, `[LAVA_POOL] ignored_lava_count=${ignoredCount}`);
                this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, `flood_fill_count=${lavaPool.length} too small`);
                return this.lavaAnchorFail(`flood_fill_count=${lavaPool.length} too small`);
            }
            // algorithm-ref:end lava_anchor.flood_fill_lava_pool_map:reject_small
            this.appendNodeState(logger, CHAIN_NODE_STATES.SUCCESS, `flood_fill_count=${lavaPool.length}`);
            return this.lavaAnchorSuccess(`flood_fill_count=${lavaPool.length}`);
        }

        if (skill === 'lava_anchor.identify_edge_lava') {
            const edgeLava = identifyEdgeLava(bot, context.lava_pool_blocks || []);
            context.edge_lava_blocks = edgeLava;
            this.appendLavaDebug(logger, `[LAVA_POOL] edge_lava_count=${edgeLava.length}`);
            // algorithm-ref:start lava_anchor.identify_edge_lava:require_edge_count
            if (edgeLava.length < 4) {
                this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, `edge_lava_count=${edgeLava.length} too small`);
                return this.lavaAnchorFail(`edge_lava_count=${edgeLava.length} too small`);
            }
            this.appendNodeState(logger, CHAIN_NODE_STATES.SUCCESS, `edge_lava_count=${edgeLava.length}`);
            return this.lavaAnchorSuccess(`edge_lava_count=${edgeLava.length}`);
            // algorithm-ref:end lava_anchor.identify_edge_lava:require_edge_count
        }

        if (skill === 'lava_anchor.find_4_consecutive_edge_lava_blocks') {
            let selection = this.selectLavaAnchorCandidate(bot, context.lava_pool_blocks || []);
            const candidates = selection.candidates;
            context.portal_anchor_candidates = candidates;
            const debug = formatLavaPoolAnchorDebug({
                foundLava: context.lava_pool_candidate,
                verification: context.lava_pool_verification,
                floodFillCount: context.lava_pool_blocks?.length || 0,
                edgeLavaCount: selection.edgeLava?.length || context.edge_lava_blocks?.length || 0,
                candidates,
                chosen: selection.chosen || null,
            });
            this.appendLavaDebug(logger, debug);
            let chosen = selection.chosen;
            if (!chosen) {
                const ignoredCount = this.addIgnoredLavaCoords(context, context.lava_pool_blocks?.length ? context.lava_pool_blocks : [context.lava_pool_candidate].filter(Boolean));
                this.appendLavaDebug(logger, `[LAVA_POOL] ignored_lava_count=${ignoredCount}`);
                this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, 'no valid 4-lava anchor line in scanned pool');
                return this.lavaAnchorFail('no valid 4-lava anchor line in scanned pool');
            }
            const realized = await this.materializeLavaAnchorFallbacks(selection, context.lava_surface_block || context.lava_pool_candidate, logger, lines, index, context);
            if (!realized.success || !realized.chosen || realized.chosen.method === 'partial-source-strip-lava-fill') {
                const reason = realized.reason || 'no valid 4-lava anchor line in scanned pool';
                this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, reason);
                return this.lavaAnchorFail(reason);
            }
            selection = realized.selection;
            chosen = realized.chosen;
            // algorithm-ref:start lava_anchor.find_4_consecutive_edge_lava_blocks:store_best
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
            // algorithm-ref:end lava_anchor.find_4_consecutive_edge_lava_blocks:store_best
        }

        if (skill === 'lava_anchor.compute_anchor_direction') {
            // algorithm-ref:start lava_anchor.compute_anchor_direction:read_line
            const direction = context.portal_anchor_candidate?.anchorDirection || null;
            if (!direction) {
                this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, 'missing anchor_direction');
                return this.lavaAnchorFail('missing anchor_direction');
            }
            // algorithm-ref:end lava_anchor.compute_anchor_direction:read_line
            // algorithm-ref:start lava_anchor.compute_anchor_direction:store_direction
            context.portal_anchor_direction = direction;
            this.appendLavaDebug(logger, `[LAVA_POOL] anchor_direction=${direction}`);
            this.appendNodeState(logger, CHAIN_NODE_STATES.SUCCESS, `anchor_direction=${direction}`);
            return this.lavaAnchorSuccess(`anchor_direction=${direction}`);
            // algorithm-ref:end lava_anchor.compute_anchor_direction:store_direction
        }

        if (skill === 'lava_anchor.compute_helper_direction') {
            const helper = context.portal_anchor_candidate?.helperDirection || null;
            if (!helper) {
                this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, 'missing helper_direction');
                return this.lavaAnchorFail('missing helper_direction');
            }
            // algorithm-ref:start lava_anchor.compute_helper_direction:store_helper
            context.portal_anchor_helper_direction = helper;
            this.appendLavaDebug(logger, `[LAVA_POOL] helper_direction=${helper}`);
            this.appendNodeState(logger, CHAIN_NODE_STATES.SUCCESS, `helper_direction=${helper}`);
            return this.lavaAnchorSuccess(`helper_direction=${helper}`);
            // algorithm-ref:end lava_anchor.compute_helper_direction:store_helper
        }

        if (skill === 'lava_anchor.choose_pin_lava') {
            const pin = context.portal_anchor_candidate?.pin || null;
            if (!pin) {
                this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, 'missing portal anchor pin');
                return this.lavaAnchorFail('missing portal anchor pin');
            }
            // algorithm-ref:start lava_anchor.choose_pin_lava:store_pin
            context.portal_anchor_pin = pin;
            this.appendLavaDebug(logger, `[LAVA_POOL] pin=${formatPin(pin)}`);
            this.appendNodeState(logger, CHAIN_NODE_STATES.SUCCESS, `pin=${formatPin(pin)}`);
            return this.lavaAnchorSuccess(`pin=${formatPin(pin)}`);
            // algorithm-ref:end lava_anchor.choose_pin_lava:store_pin
        }

        if (skill === 'lava_anchor.map_anchor_direction_to_rot') {
            const rot = context.portal_anchor_candidate?.rot;
            if (![0, 90, 180, 270].includes(rot)) {
                this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, 'missing portal anchor rot');
                return this.lavaAnchorFail('missing portal anchor rot');
            }
            // algorithm-ref:start lava_anchor.map_anchor_direction_to_rot:store_rot
            context.portal_anchor_rot = rot;
            this.appendLavaDebug(logger, `[LAVA_POOL] rot=${rot}`);
            this.appendNodeState(logger, CHAIN_NODE_STATES.SUCCESS, `rot=${rot}`);
            return this.lavaAnchorSuccess(`rot=${rot}`);
            // algorithm-ref:end lava_anchor.map_anchor_direction_to_rot:store_rot
        }

        if (skill === 'lava_anchor.store_portal_anchor_output') {
            // algorithm-ref:start lava_anchor.store_portal_anchor_output:require_outputs
            const pin = context.portal_anchor_pin;
            const rot = context.portal_anchor_rot;
            if (!pin || ![0, 90, 180, 270].includes(rot)) {
                this.appendNodeState(logger, CHAIN_NODE_STATES.FAIL, 'portal_anchor_pin or portal_anchor_rot missing');
                return this.lavaAnchorFail('portal_anchor_pin or portal_anchor_rot missing');
            }
            // algorithm-ref:end lava_anchor.store_portal_anchor_output:require_outputs
            // algorithm-ref:start lava_anchor.store_portal_anchor_output:publish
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
            // algorithm-ref:end lava_anchor.store_portal_anchor_output:publish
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
        if (isSemanticNodeType(node)) {
            return this.executeSemanticNode(node, logger);
        }

        if (isPinFinderNodeType(node)) {
            return this.executePinFinderNode(node, logger);
        }

        if (isActionNodeType(node)) {
            return this.executeActionNode(node, index, nodes, logger, lines);
        }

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
        const previous_explore_log_dir = this.agent.bot?._mindcraftSpatialLogDir;
        const inherit_parent_log = Boolean(previous_chain_run && !previous_chain_run.finished);
        const logger = inherit_parent_log
            ? this.createNestedChainRunLogger(previous_chain_run, entry, nodes, requester)
            : this.createChainRunLogger(entry, nodes, requester, run_options);
        const started_at_ms = Date.now();
        this.agent.running_chain = true;
        this.agent.activeChainRun = logger;
        if (this.agent.bot) {
            this.agent.bot.chainRunMode = true;
            this.agent.bot._mindcraftSpatialLogDir = agentLogDirectory(this.agentDir, 'spatial');
        }
        const stuck_recovery_state = this.agent.bot?.replayMode
            ? 'suppressed_by_replayMode'
            : (previous_unstuck_on ? 'allowed' : 'disabled');
        logger.appendVerbose(`[CHAIN_MODE] chainRunMode=true replayMode=${Boolean(this.agent.bot?.replayMode)} stuck_recovery=${stuck_recovery_state}`);

        const lines = [
            `[RUN_CHAIN] chain=${entry.instruction}`,
            `[RUN_CHAIN] chain_id=${entry.id} traversal=replay_steps_order`,
            `[RUN_CHAIN] log=${logger.logPath}`,
            `[RUN_CHAIN] debug_log=${logger.debugLogPath}`,
            `[RUN_CHAIN] log_scope=${inherit_parent_log ? 'inherited' : 'root'}`,
        ];

        try {
            const uses_lava_anchor = entry.id === FIND_PORTAL_ANCHOR_MEMORY_ID ||
                entry.id === FIND_LAVA_MEMORY_ID ||
                nodes.some(candidate => String(candidate.internal_skill || '').startsWith('lava_anchor.'));
            const uses_flint_loop = entry.id === FLINT_AND_STEEL_MEMORY_ID ||
                nodes.some(candidate => String(candidate.internal_skill || '').startsWith('flint_loop.'));
            const max_transitions = uses_lava_anchor ? Number.POSITIVE_INFINITY : Math.max(24, nodes.length * 8);
            let transition_count = 0;
            let node = nodes[0] || null;
            let p_scan_s_signal_node_id = null;
            let lava_anchor_context_reset = false;
            let flint_loop_context_reset = false;
            const failure_signal_counts_by_source = new Map();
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
                logger.beginNode?.(node);
                logger.append(`[CHAIN_NODE] ${quoteLogValue(node.label)}`);
                if (!lava_anchor_context_reset && uses_lava_anchor) {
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
                        const default_next_node = this.nextChainNode(nodes, index);
                        let next_node = default_next_node;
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
                        this.appendChainSignal(logger, node, next_node);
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
                    this.appendFailureSignal(logger, node, failure_node, reason);
                    if (failure_node) {
                        logger.append(`[CHAIN_NODE] ${quoteLogValue(failure_node.label)}`);
                        const failure_context = this.buildFailureContext(entry, nodes, node, { reason }, index);
                        const failure_result = await this.executeFailureNode(logger, failure_context, {
                            lines,
                            failureSignalCounts: failure_signal_counts_by_source,
                        });
                        if (failure_result.state === 'REPAIRED') {
                            if (failure_result.complete) {
                                node = null;
                                continue;
                            }
                            if (failure_result.startNode) {
                                node = failure_result.startNode;
                                if (failure_result.signal !== 'S') {
                                    p_scan_s_signal_node_id = node.id;
                                }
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
                    logger.flushFailureBundle?.(node, node_result.reason || 'failed');
                    this.finishChainRunLog(logger, 'failure', started_at_ms, {
                        failed_node: node.label,
                        reason: node_result.reason || 'failed',
                    });
                    return lines.join('\n');
                }

                if (node_result.state !== CHAIN_NODE_STATES.SUCCESS) {
                    const signal_node = node_result.failedNode || node;
                    const signal_index = nodes.findIndex(candidate => candidate.id === signal_node.id);
                    const context_index = signal_index >= 0 ? signal_index : index;
                    const failure_node = this.failureChainNode(nodes, signal_node, node_result);
                    this.appendFailureSignal(logger, signal_node, failure_node, node_result.reason || 'node did not reach SUCCESS');
                    if (failure_node && failure_node.label !== 'failure') {
                        logger.appendVerbose(`[CHAIN_RESULT] index=${context_index} success=false result=red_edge_follow target=${quoteLogValue(failure_node.label)} reason=${quoteLogValue(node_result.reason || 'node did not reach SUCCESS')} end=${nowIso()}`);
                        node = failure_node;
                        continue;
                    }

                    const remaining = this.getRemainingNodeLabels(nodes, context_index + 1);
                    lines.push(`[RUN_CHAIN] aborted at node=${signal_node.label}`);
                    if (node_result.failedCommand) {
                        lines.push(`[RUN_CHAIN] failed_command=${node_result.failedCommand}`);
                    }
                    lines.push(`[RUN_CHAIN] reason=${node_result.reason || 'node did not reach SUCCESS'}`);
                    lines.push(`[RUN_CHAIN] remaining=${remaining}`);
                    if (failure_node) {
                        logger.append(`[CHAIN_NODE] ${quoteLogValue(failure_node.label)}`);
                        const failure_context = this.buildFailureContext(entry, nodes, signal_node, node_result, context_index);
                        const failure_result = await this.executeFailureNode(logger, failure_context, {
                            lines,
                            failureSignalCounts: failure_signal_counts_by_source,
                        });
                        if (failure_result.state === 'REPAIRED') {
                            if (failure_result.complete) {
                                node = null;
                                continue;
                            }
                            if (failure_result.startNode) {
                                node = failure_result.startNode;
                                if (failure_result.signal !== 'S') {
                                    p_scan_s_signal_node_id = node.id;
                                }
                                continue;
                            }
                        }
                    }
                    entry.last_score = null;
                    entry.updated_at = nowIso();
                    this.save();
                    this.finishChainRunLog(logger, 'failure', started_at_ms, {
                        failed_node: signal_node.label,
                        failed_command: node_result.failedCommand,
                        reason: node_result.reason || 'node did not reach SUCCESS',
                        remaining,
                    });
                    return lines.join('\n');
                }

                if (node_result.completeChain) {
                    logger.appendVerbose(`[CHAIN_RESULT] index=${index} success=true result=node_complete_chain end=${nowIso()}`);
                    node = null;
                    continue;
                }

                const next_node = this.nextChainNode(nodes, index);
                this.appendChainSignal(logger, node, next_node);
                logger.appendVerbose(`[CHAIN_RESULT] index=${index} success=true result=node_complete end=${nowIso()}`);
                node = next_node;
            }
        } catch (error) {
            const reason = error?.message || String(error);
            lines.push(`[RUN_CHAIN] aborted at exception=${reason}`);
            logger.flushFailureBundle?.(logger._scope?.currentNode, reason);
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
                if (previous_explore_log_dir === undefined) {
                    delete this.agent.bot._mindcraftSpatialLogDir;
                } else {
                    this.agent.bot._mindcraftSpatialLogDir = previous_explore_log_dir;
                }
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
                const templatedCommand = this.substituteReplayStep(replay_step, source_player);
                const placeholderResult = this.resolveRuntimeCommandPlaceholders(templatedCommand);
                const command = placeholderResult.command;
                await this.agent.history.add(this.agent.name, command);

                let feedback = '';
                if (placeholderResult.missing.length) {
                    feedback = `missing upstream binding ${placeholderResult.missing.join(', ')}`;
                } else {
                    try {
                        feedback = await this.executor(this.agent, command);
                    } catch (error) {
                        feedback = `Error executing replay step ${command}: ${error.message}`;
                    }
                }
                if (feedback) {
                    await this.agent.history.add('system', feedback);
                }
                if (this.isSuccessfulFeedback(feedback)) {
                    this.captureUpstreamBinding(command, feedback, null);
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
    FIND_LAVA_MEMORY_ID,
    FIND_PORTAL_ANCHOR_MEMORY_ID,
    PORTAL_REPLAY_MEMORY_ID,
    PORTAL_SEED_MEMORY_ID,
    SEED_MEMORY_ID,
    STONE_SHOVEL_MEMORY_ID,
};
