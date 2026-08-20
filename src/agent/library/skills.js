import * as mc from "../../utils/mcdata.js";
import * as world from "./world.js";
import pf from 'mineflayer-pathfinder';
import Vec3 from 'vec3';
import settings from "../../../settings.js";
import { appendFileSync, mkdirSync, writeFileSync } from 'fs';
import path from 'path';
import { botLogDirectory } from '../../utils/log_paths.js';

const blockPlaceDelay = settings.block_place_delay == null ? 0 : settings.block_place_delay;
const useDelay = blockPlaceDelay > 0;

export function log(bot, message) {
    bot.output += message + '\n';
}

const EMPTY_WORKSPACE_BLOCKS = new Set(['air', 'cave_air', 'void_air', 'water', 'lava', 'grass', 'short_grass', 'tall_grass', 'snow', 'dead_bush', 'fern', 'leaf_litter']);
const DRY_PASSABLE_BLOCKS = new Set(['air', 'cave_air', 'void_air', 'grass', 'short_grass', 'tall_grass', 'snow', 'dead_bush', 'fern', 'leaf_litter']);
const LIQUID_BLOCKS = new Set(['water', 'lava']);
const BOUNDED_EXPLORATION_TARGETS = new Set(['water', 'lava', 'gravel']);
const ANY_LOG_QUERIES = new Set(['any_log', 'any_logs', 'log', 'logs', '#minecraft:logs', 'minecraft:logs']);
const FALLBACK_LOG_BLOCK_NAMES = [
    'oak_log',
    'spruce_log',
    'birch_log',
    'jungle_log',
    'acacia_log',
    'dark_oak_log',
    'mangrove_log',
    'cherry_log',
    'crimson_stem',
    'warped_stem',
    'oak_wood',
    'spruce_wood',
    'birch_wood',
    'jungle_wood',
    'acacia_wood',
    'dark_oak_wood',
    'mangrove_wood',
    'cherry_wood',
    'crimson_hyphae',
    'warped_hyphae',
    'stripped_oak_log',
    'stripped_spruce_log',
    'stripped_birch_log',
    'stripped_jungle_log',
    'stripped_acacia_log',
    'stripped_dark_oak_log',
    'stripped_mangrove_log',
    'stripped_cherry_log',
    'stripped_crimson_stem',
    'stripped_warped_stem',
    'stripped_oak_wood',
    'stripped_spruce_wood',
    'stripped_birch_wood',
    'stripped_jungle_wood',
    'stripped_acacia_wood',
    'stripped_dark_oak_wood',
    'stripped_mangrove_wood',
    'stripped_cherry_wood',
    'stripped_crimson_hyphae',
    'stripped_warped_hyphae',
];
const WOOD_SPECIES_FOR_PLANKS = [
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
const WATER_REGION_MAX_BLOCKS = 32;
const WATER_REGION_BOUNDARY_CHECK_LIMIT = 16;
const WATER_REGION_PATH_PROBE_LIMIT = 6;
const WATER_SEARCH_MAX_ATTEMPTS = 10;
const WATER_SEARCH_RETRY_DISTANCE = 32;
const LAVA_DEEP_PROBE_OFFSET = 40;
const LAVA_DEEP_LAYER_Y = -54;
const BLOCK_SEARCH_SCAN_COUNT = 10000;
const BLOCK_SEARCH_PATH_PROBE_LIMIT = 10;
const GRAVEL_CLUSTER_MAX_BLOCKS = 64;
const EXPLORATION_KEYFRAME_MIN_DISTANCE = 12;
const EXPLORATION_HEADING_CHANGE_DEGREES = 30;
const EXPLORATION_DEFAULT_SEARCH_RADIUS = 48;
const EXPLORATION_MAX_KEYFRAMES = 80;
const EXPLORATION_ROUTE_SAMPLE_COUNT = 10;
const EXPLORATION_PATH_TIMEOUT_MS = 2500;
const EXPLORATION_MIN_PROGRESS_RATIO = 0.35;
const EXPLORATION_HEADING_OFFSETS_DEGREES = [0, 30, -30, 60, -60, 90, -90, 120, -120, 150, -150, 180];
const EXPLORATION_LIQUID_SAMPLE_PENALTY = 250;
const EXPLORATION_BODY_LIQUID_EXTRA_PENALTY = 250;
const EXPLORATION_BLOCKED_SPACE_PENALTY = 80;
const EXPLORATION_DROP_SAMPLE_PENALTY = 80;
const EXPLORATION_DROP_DEPTH_PENALTY = 90;
const EXPLORATION_MAX_DROP_SCAN_DEPTH = 12;
const EXPLORATION_VERTICAL_DELTA_PENALTY = 8;
const EXPLORATION_OVERLAP_IGNORE_INITIAL_PROGRESS = 0.25;
const EXPLORATION_OVERLAP_BLOCK_THRESHOLD = 20;
const EXPLORATION_MIN_ACTUAL_MOVEMENT = 1;
const SURFACE_PATCH_SIZE = 3;
const SURFACE_PATCH_RADIUS = Math.floor(SURFACE_PATCH_SIZE / 2);
const SURFACE_PATCH_MIN_USABLE_CELLS = 5;
const SURFACE_PATCH_MAX_HEIGHT_VARIANCE = 2;
const SURFACE_PATCH_MAX_STEP_HEIGHT = 1;
const SURFACE_PATCH_SEARCH_RADIUS = 96;
const HORIZONTAL_DIRS = [
    new Vec3(1, 0, 0),
    new Vec3(-1, 0, 0),
    new Vec3(0, 0, 1),
    new Vec3(0, 0, -1),
];

function toVec3(pos) {
    if (!pos) {
        return new Vec3(0, 0, 0);
    }
    if (typeof pos.offset === 'function' && typeof pos.plus === 'function') {
        return pos;
    }
    return new Vec3(Math.floor(pos.x || 0), Math.floor(pos.y || 0), Math.floor(pos.z || 0));
}

function formatVec(pos) {
    const vec = toVec3(pos);
    return `[${Math.floor(vec.x)},${Math.floor(vec.y)},${Math.floor(vec.z)}]`;
}

function explorationFileTimestamp(date = new Date()) {
    return date.toISOString().replace(/[:.]/g, '-');
}

function normalizeBlockIdentifier(bot, blockName) {
    const requested = String(blockName || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
    if (!requested) {
        return '';
    }
    if (bot?.registry?.blocksByName?.[requested]) {
        return requested;
    }
    try {
        if (mc.getBlockId(requested) != null) {
            return requested;
        }
    } catch {
        // Tests and early startup may not have minecraft-data initialized yet.
    }
    return requested;
}

function normalizeNamespacedIdentifier(value = '') {
    return String(value || '')
        .trim()
        .toLowerCase()
        .replace(/^#/, '')
        .replace(/^minecraft:/, '')
        .replace(/[\s-]+/g, '_');
}

function isAnyLogQuery(blockName = '') {
    return ANY_LOG_QUERIES.has(String(blockName || '').trim().toLowerCase()) ||
        ANY_LOG_QUERIES.has(normalizeNamespacedIdentifier(blockName));
}

function blockNameFromRegistryValue(bot, value) {
    if (typeof value === 'string') {
        return normalizeNamespacedIdentifier(value);
    }
    const numeric = Number(value);
    if (Number.isInteger(numeric)) {
        return normalizeNamespacedIdentifier(bot?.registry?.blocks?.[numeric]?.name || '');
    }
    if (value?.name) {
        return normalizeNamespacedIdentifier(value.name);
    }
    if (value?.id != null) {
        return blockNameFromRegistryValue(bot, value.id);
    }
    return '';
}

function addNamesFromTagValue(bot, tagValue, names) {
    if (!tagValue) {
        return;
    }
    if (Array.isArray(tagValue)) {
        tagValue.forEach(value => {
            const name = blockNameFromRegistryValue(bot, value);
            if (name) names.add(name);
        });
        return;
    }
    if (Array.isArray(tagValue.values)) {
        addNamesFromTagValue(bot, tagValue.values, names);
    }
    if (Array.isArray(tagValue.entries)) {
        addNamesFromTagValue(bot, tagValue.entries, names);
    }
}

function getRegistryLogBlockNames(bot) {
    const names = new Set();
    const registry = bot?.registry || {};
    const tagContainers = [
        registry.blockTagsByName,
        registry.blockTags,
        registry.tags?.blocks,
        registry.blocksByTag,
    ].filter(Boolean);
    const tagNames = ['logs', 'minecraft:logs', '#minecraft:logs'];
    for (const container of tagContainers) {
        for (const tagName of tagNames) {
            addNamesFromTagValue(bot, container[tagName] || container[normalizeNamespacedIdentifier(tagName)], names);
        }
    }

    if (names.size) {
        return Array.from(names).filter(name => registry.blocksByName?.[name] || mc.getBlockId(name) != null);
    }
    return FALLBACK_LOG_BLOCK_NAMES.filter(name => registry.blocksByName?.[name] || mc.getBlockId(name) != null);
}

function logTypeToPlankType(logType = '') {
    const normalized = normalizeNamespacedIdentifier(logType).replace(/^stripped_/, '');
    for (const species of WOOD_SPECIES_FOR_PLANKS) {
        if (
            normalized === `${species}_log` ||
            normalized === `${species}_wood` ||
            normalized === `${species}_stem` ||
            normalized === `${species}_hyphae`
        ) {
            return `${species}_planks`;
        }
    }
    return '';
}

function rememberSelectedLogBinding(bot, block, source = 'minecraft:logs') {
    if (!bot || !block?.name) {
        return null;
    }
    const selectedLogType = normalizeNamespacedIdentifier(block.name);
    const selectedPlankType = logTypeToPlankType(selectedLogType);
    const coord = block.position ? toVec3(block.position) : null;
    const binding = {
        selected_log_type: selectedLogType,
        selected_plank_type: selectedPlankType,
        selected_log_coord: coord ? { x: Math.floor(coord.x), y: Math.floor(coord.y), z: Math.floor(coord.z) } : null,
        selected_cluster_id: coord ? `${selectedLogType}@${formatVec(coord)}` : selectedLogType,
        source,
        createdAt: Date.now(),
    };
    bot._mindcraftSelectedLogBinding = binding;
    return binding;
}

function positionKey(pos) {
    const vec = toVec3(pos);
    return `${Math.floor(vec.x)},${Math.floor(vec.y)},${Math.floor(vec.z)}`;
}

function formatFloat(value, digits = 6) {
    const number = Number(value);
    return Number.isFinite(number) ? number.toFixed(digits) : 'unknown';
}

function radiansToDegrees(value) {
    const number = Number(value);
    return Number.isFinite(number) ? number * 180 / Math.PI : Number.NaN;
}

function formatFloatVec(pos) {
    if (!pos) {
        return '[unknown,unknown,unknown]';
    }
    return `[${formatFloat(pos.x)},${formatFloat(pos.y)},${formatFloat(pos.z)}]`;
}

function faceNameFromVec(faceVec) {
    const vec = faceVec ? toVec3(faceVec) : null;
    if (!vec) return 'unknown';
    if (vec.x === 1) return 'east';
    if (vec.x === -1) return 'west';
    if (vec.y === 1) return 'up';
    if (vec.y === -1) return 'down';
    if (vec.z === 1) return 'south';
    if (vec.z === -1) return 'north';
    return 'unknown';
}

function getStandingBlockInfo(bot) {
    const pos = bot?.entity?.position;
    if (!pos) {
        return {
            position: null,
            blockName: 'unknown',
        };
    }
    const standingPos = new Vec3(Math.floor(pos.x), Math.floor(pos.y) - 1, Math.floor(pos.z));
    return {
        position: standingPos,
        blockName: safeBlockAt(bot, standingPos)?.name || 'unknown',
    };
}

function shortTermMemoryFallbackPath(bot) {
    const botName = bot?.username || bot?.name || 'andy';
    const dir = path.join('.', 'bots', botName, 'short-term-memory');
    mkdirSync(dir, { recursive: true });
    if (!bot.short_term_memory_fp) {
        bot.short_term_memory_fp = path.join(dir, `session_${timestampForFilename()}.txt`);
        writeFileSync(bot.short_term_memory_fp, '', 'utf8');
    }
    return bot.short_term_memory_fp;
}

export function appendShortTermMemoryAction(bot, line) {
    const actionLine = typeof line === 'string' ? line.trim() : String(line ?? '').trim();
    if (!actionLine.startsWith('ACTION ')) {
        return false;
    }

    const history = bot?.agent?.history || bot?.mindcraftAgent?.history || bot?.history || null;
    if (typeof history?.appendShortTermMemoryLine === 'function') {
        history.appendShortTermMemoryLine(actionLine);
        return true;
    }

    appendFileSync(shortTermMemoryFallbackPath(bot), `${actionLine}\n`, 'utf8');
    return true;
}

function appendStructuredBotAction(bot, actionType, {
    item = null,
    previousBlock = 'unknown',
    resultBlock = 'unknown',
    resultCoord = null,
    clickedBlock = null,
    clickedFace = 'unknown',
    hand = 'main_hand',
} = {}) {
    const standing = getStandingBlockInfo(bot);
    const heldItem = item || bot?.heldItem?.name || 'hand';
    const line = [
        `ACTION ${actionType}`,
        `item=${heldItem}`,
        `previous_block=${previousBlock || 'unknown'}`,
        `result_block=${resultBlock || 'unknown'}`,
        `result_coord=${formatVec(resultCoord)}`,
        `clicked_block=${clickedBlock ? formatVec(clickedBlock) : 'unknown'}`,
        `clicked_face=${clickedFace || 'unknown'}`,
        `player_pos=${formatFloatVec(bot?.entity?.position)}`,
        `yaw=${formatFloat(radiansToDegrees(bot?.entity?.yaw), 3)}`,
        `pitch=${formatFloat(radiansToDegrees(bot?.entity?.pitch), 3)}`,
        `sneaking=${bot?.controlState?.sneak === undefined ? 'unknown' : String(Boolean(bot.controlState.sneak))}`,
        `standing_on=${standing.position ? formatVec(standing.position) : 'unknown'}`,
        `standing_on_block=${standing.blockName}`,
        `hand=${hand}`,
        `tick=${bot?.time?.age ?? 'unknown'}`,
        `timestamp=${new Date().toISOString()}`,
    ].join(' ');
    appendShortTermMemoryAction(bot, line);
    return line;
}

function safeBlockAt(bot, pos) {
    try {
        return bot.blockAt(toVec3(pos)) || { name: 'air', boundingBox: 'empty' };
    } catch {
        return { name: 'air', boundingBox: 'empty' };
    }
}

function isEmptyBlock(block) {
    return !block || EMPTY_WORKSPACE_BLOCKS.has(block.name) || block.boundingBox === 'empty';
}

function isSolidSupport(block) {
    return !!block && !isEmptyBlock(block) && block.name !== 'water' && block.name !== 'lava';
}

function isAirBlock(block) {
    return !block || block.name === 'air' || block.name === 'cave_air' || block.name === 'void_air';
}

function isLiquidBlock(block) {
    return !!block && LIQUID_BLOCKS.has(block.name);
}

function blockFluidLevel(block) {
    const props = typeof block?.getProperties === 'function' ? block.getProperties() : null;
    if (typeof props?.level === 'number') {
        return props.level;
    }
    if (typeof block?.metadata === 'number') {
        return block.metadata;
    }
    return null;
}

function isSourceFluidBlock(block, blockType) {
    if (!block || block.name !== blockType) {
        return false;
    }
    const level = blockFluidLevel(block);
    return level == null || level === 0;
}

function isCollectableFluidSourceBlock(bot, block, blockType) {
    if (!isSourceFluidBlock(block, blockType)) {
        return false;
    }
    if (blockType === 'water') {
        return true;
    }
    if (blockType === 'lava') {
        return isAirBlock(safeBlockAt(bot, block.position.offset(0, 1, 0)));
    }
    return true;
}

function isDryPassableBlock(block) {
    return !isLiquidBlock(block) && (!block || DRY_PASSABLE_BLOCKS.has(block.name) || block.boundingBox === 'empty');
}

function canStandAt(bot, feetPos) {
    const feet = toVec3(feetPos);
    return isSolidSupport(safeBlockAt(bot, feet.offset(0, -1, 0))) &&
        isEmptyBlock(safeBlockAt(bot, feet)) &&
        isEmptyBlock(safeBlockAt(bot, feet.offset(0, 1, 0)));
}

function canStandDryAt(bot, feetPos) {
    const feet = toVec3(feetPos);
    return isSolidSupport(safeBlockAt(bot, feet.offset(0, -1, 0))) &&
        isDryPassableBlock(safeBlockAt(bot, feet)) &&
        isDryPassableBlock(safeBlockAt(bot, feet.offset(0, 1, 0)));
}

function searchAudit(label, target, range) {
    return {
        label,
        target,
        range,
        rawCount: 0,
        sourceCount: 0,
        flowingCount: 0,
        regionCount: 0,
        acceptedCount: 0,
        rejectionCounts: {},
        inspected: [],
        selected: null,
    };
}

function countAuditRejection(audit, reason) {
    if (!audit || !reason) {
        return;
    }
    audit.rejectionCounts[reason] = (audit.rejectionCounts[reason] || 0) + 1;
}

function addAuditInspection(audit, entry) {
    if (!audit) {
        return;
    }
    audit.inspected.push(entry);
}

function auditSummary(audit) {
    const rejections = Object.entries(audit.rejectionCounts || {})
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, value]) => `${key}:${value}`)
        .join(', ') || 'none';
    return [
        `[SEARCH_AUDIT] target=${audit.target}`,
        `range=${audit.range}`,
        audit.searchPoints?.length ? `search_points=${audit.searchPoints.join('|')}` : null,
        `raw_blocks=${audit.rawCount}`,
        audit.sourceCount || audit.flowingCount ? `source_blocks=${audit.sourceCount}` : null,
        audit.flowingCount ? `flowing_blocks=${audit.flowingCount}` : null,
        audit.regionCount ? `regions=${audit.regionCount}` : null,
        `accepted_candidates=${audit.acceptedCount}`,
        `rejections=${rejections}`,
    ].filter(Boolean).join(' ');
}

function auditInspectionLine(audit, entry) {
    return [
        `[SEARCH_AUDIT] target=${audit.target}`,
        `candidate=${entry.position || 'unknown'}`,
        entry.block ? `block=${entry.block}` : null,
        entry.regionSize != null ? `region_size=${entry.regionSize}` : null,
        entry.clusterSize != null ? `cluster_size=${entry.clusterSize}` : null,
        entry.source != null ? `source=${entry.source}` : null,
        entry.above ? `above=${entry.above}` : null,
        entry.below ? `below=${entry.below}` : null,
        entry.neighbors ? `neighbors=${entry.neighbors}` : null,
        entry.accessibleFaces ? `accessible_faces=${entry.accessibleFaces}` : null,
        entry.standAttempts != null ? `stand_attempts=${entry.standAttempts}` : null,
        entry.bestStand ? `best_stand=${entry.bestStand}` : null,
        entry.pathStatus ? `path=${entry.pathStatus}` : null,
        entry.score != null ? `score=${Number(entry.score).toFixed(2)}` : null,
        entry.decision ? `decision=${entry.decision}` : null,
        entry.reason ? `reason=${entry.reason}` : null,
    ].filter(Boolean).join(' ');
}

function logSearchAudit(bot, audit, { maxDetails = 14 } = {}) {
    if (!audit) {
        return;
    }
    log(bot, auditSummary(audit));
    for (const entry of audit.inspected.slice(0, maxDetails)) {
        log(bot, auditInspectionLine(audit, entry));
    }
    if (audit.inspected.length > maxDetails) {
        log(bot, `[SEARCH_AUDIT] target=${audit.target} omitted_details=${audit.inspected.length - maxDetails}`);
    }
    if (audit.selected) {
        log(bot, [
            `[SEARCH_AUDIT] target=${audit.target}`,
            `selected=${audit.selected.position}`,
            audit.selected.stand ? `stand=${audit.selected.stand}` : null,
            audit.selected.pathStatus ? `path=${audit.selected.pathStatus}` : null,
            audit.selected.score != null ? `score=${Number(audit.selected.score).toFixed(2)}` : null,
            audit.selected.reason ? `reason=${audit.selected.reason}` : null,
        ].filter(Boolean).join(' '));
    }
}

function isTreeOverheadBlock(block) {
    const name = String(block?.name || '');
    return /(?:^|_)(?:log|leaves)$/.test(name);
}

function isAllowedSurfaceOverheadBlock(block) {
    return isDryPassableBlock(block) || isTreeOverheadBlock(block);
}

function columnAboveHasOnlySurfaceOverhead(bot, x, z, y, maxY) {
    for (let checkY = y + 1; checkY <= maxY; checkY += 1) {
        if (!isAllowedSurfaceOverheadBlock(safeBlockAt(bot, new Vec3(x, checkY, z)))) {
            return false;
        }
    }
    return true;
}

function columnAboveHasOnlyAir(bot, x, z, y, maxY) {
    for (let checkY = y + 1; checkY <= maxY; checkY += 1) {
        if (!isAirBlock(safeBlockAt(bot, new Vec3(x, checkY, z)))) {
            return false;
        }
    }
    return true;
}

function worldYBounds(bot) {
    const minY = Number.isFinite(bot?.game?.minY) ? bot.game.minY : -64;
    const maxY = Number.isFinite(bot?.game?.maxY)
        ? bot.game.maxY
        : Number.isFinite(bot?.game?.height)
            ? minY + bot.game.height - 1
            : 360;
    return { minY, maxY };
}

function normalizeSearchPoints(points = []) {
    const input = Array.isArray(points) ? points : [points];
    const seen = new Set();
    const result = [];
    for (const point of input) {
        if (!point) {
            continue;
        }
        const vec = toVec3(point);
        const floored = new Vec3(Math.floor(vec.x), Math.floor(vec.y), Math.floor(vec.z));
        const key = positionKey(floored);
        if (seen.has(key)) {
            continue;
        }
        seen.add(key);
        result.push(floored);
    }
    return result;
}

function lavaSearchProbePoints(bot) {
    if (!bot?.entity?.position) {
        return [];
    }
    const origin = toVec3(bot.entity.position);
    const { minY, maxY } = worldYBounds(bot);
    const clampY = y => Math.max(minY, Math.min(maxY, Math.floor(y)));
    const x = Math.floor(origin.x);
    const z = Math.floor(origin.z);
    return normalizeSearchPoints([
        new Vec3(x, clampY(origin.y), z),
        new Vec3(x, clampY(origin.y - LAVA_DEEP_PROBE_OFFSET), z),
        new Vec3(x, clampY(LAVA_DEEP_LAYER_Y), z),
    ]);
}

function normalizeRadians(angle) {
    let value = Number(angle);
    if (!Number.isFinite(value)) {
        return 0;
    }
    while (value > Math.PI) value -= Math.PI * 2;
    while (value <= -Math.PI) value += Math.PI * 2;
    return value;
}

function angleDifferenceRadians(left, right) {
    return Math.abs(normalizeRadians(left - right));
}

function headingVector(heading) {
    return new Vec3(Math.cos(heading), 0, Math.sin(heading));
}

function headingFromDelta(from, to, fallback = 0) {
    const dx = Number(to?.x || 0) - Number(from?.x || 0);
    const dz = Number(to?.z || 0) - Number(from?.z || 0);
    if (Math.hypot(dx, dz) < 0.001) {
        return fallback;
    }
    return Math.atan2(dz, dx);
}

function horizontalDistance(left, right) {
    return Math.hypot(Number(left?.x || 0) - Number(right?.x || 0), Number(left?.z || 0) - Number(right?.z || 0));
}

function plainPosition(pos) {
    const vec = toVec3(pos);
    return {
        x: Number(vec.x || 0),
        y: Number(vec.y || 0),
        z: Number(vec.z || 0),
    };
}

function compactExploreNumber(value, precision = 1) {
    const number = Number(value);
    if (!Number.isFinite(number)) {
        return null;
    }
    const factor = 10 ** precision;
    return Math.round(number * factor) / factor;
}

function compactExploreMetric(value, precision = 2) {
    if (value == null) {
        return null;
    }
    return compactExploreNumber(value, precision);
}

function compactExplorePosition(pos) {
    const position = plainPosition(pos);
    return [
        compactExploreNumber(position.x),
        compactExploreNumber(position.y),
        compactExploreNumber(position.z),
    ];
}

function getBoundedExplorationMemory(bot) {
    if (!bot) {
        return {
            keyframes: [],
            segments: [],
            lastHeading: 0,
        };
    }
    if (!bot._mindcraftBoundedExploration) {
        bot._mindcraftBoundedExploration = {
            keyframes: [],
            segments: [],
            lastHeading: null,
            createdAt: Date.now(),
        };
    }
    const memory = bot._mindcraftBoundedExploration;
    if (!Array.isArray(memory.keyframes)) memory.keyframes = [];
    if (!Array.isArray(memory.segments)) memory.segments = [];
    return memory;
}

function boundedExplorationLogDir(bot) {
    if (!bot) {
        return null;
    }
    if (bot._mindcraftSpatialLogDir) {
        return bot._mindcraftSpatialLogDir;
    }
    if (bot._mindcraftLogDir) {
        return bot._mindcraftLogDir;
    }
    if (bot._mindcraftLogsDir) {
        return bot._mindcraftLogsDir;
    }
    const name = bot.username || bot.name;
    return name ? botLogDirectory(name, 'spatial', process.cwd()) : null;
}

function boundedExplorationLogPath(bot) {
    const dir = boundedExplorationLogDir(bot);
    if (!dir) {
        return null;
    }
    const memory = getBoundedExplorationMemory(bot);
    if (!memory.logPath) {
        mkdirSync(dir, { recursive: true });
        memory.logPath = path.join(dir, `explore_log_${explorationFileTimestamp()}.txt`);
        writeFileSync(
            memory.logPath,
            [
                '# bounded novelty-driven exploration log',
                `# created_at=${new Date().toISOString()}`,
            ].join('\n') + '\n',
            'utf8',
        );
    }
    return memory.logPath;
}

function appendBoundedExplorationLog(bot, payload = {}) {
    try {
        const file = boundedExplorationLogPath(bot);
        if (!file) {
            return null;
        }
        appendFileSync(file, `[EXPLORE_KEYFRAME] ${JSON.stringify(payload)}\n`, 'utf8');
        return file;
    } catch {
        return null;
    }
}

function refreshBoundedExplorationSegments(memory) {
    const keyframes = Array.isArray(memory?.keyframes) ? memory.keyframes : [];
    memory.segments = [];
    for (let index = 1; index < keyframes.length; index += 1) {
        const from = keyframes[index - 1];
        const to = keyframes[index];
        const length = horizontalDistance(from.position, to.position);
        if (length < 1) {
            continue;
        }
        const searchRadius = Math.max(
            Number(from.searchRadius || 0),
            Number(to.searchRadius || 0),
            EXPLORATION_DEFAULT_SEARCH_RADIUS,
        );
        memory.segments.push({
            from: plainPosition(from.position),
            to: plainPosition(to.position),
            heading: headingFromDelta(from.position, to.position, Number(to.heading || from.heading || 0)),
            timestamp: to.timestamp || Date.now(),
            searchRadius,
            halfWidth: searchRadius,
            length,
        });
    }
}

function explorationHeadingFromBot(bot, memory = getBoundedExplorationMemory(bot)) {
    if (Number.isFinite(memory.lastHeading)) {
        return normalizeRadians(memory.lastHeading);
    }
    const yaw = Number(bot?.entity?.yaw);
    if (Number.isFinite(yaw)) {
        return normalizeRadians(Math.atan2(Math.cos(yaw), -Math.sin(yaw)));
    }
    return 0;
}

function recordBoundedExplorationKeyframe(bot, options = {}) {
    const memory = getBoundedExplorationMemory(bot);
    const position = plainPosition(options.position || bot?.entity?.position || new Vec3(0, 0, 0));
    const heading = normalizeRadians(Number.isFinite(options.heading)
        ? options.heading
        : explorationHeadingFromBot(bot, memory));
    const searchRadius = Math.max(1, Number(options.searchRadius || EXPLORATION_DEFAULT_SEARCH_RADIUS));
    const last = memory.keyframes.at(-1);
    const headingChanged = last
        ? angleDifferenceRadians(heading, Number(last.heading || 0)) >= EXPLORATION_HEADING_CHANGE_DEGREES * Math.PI / 180
        : true;
    const moved = last ? horizontalDistance(last.position, position) : Number.POSITIVE_INFINITY;
    const force = Boolean(options.force);
    if (!force && last && moved < EXPLORATION_KEYFRAME_MIN_DISTANCE && !headingChanged && options.type !== 'search') {
        memory.lastHeading = heading;
        return false;
    }
    const keyframe = {
        position,
        heading,
        headingDegrees: Math.round(radiansToDegrees(heading)),
        timestamp: options.timestamp || Date.now(),
        searchRadius,
        type: options.type || 'move',
        target: options.target || null,
    };
    memory.keyframes.push(keyframe);
    while (memory.keyframes.length > EXPLORATION_MAX_KEYFRAMES) {
        memory.keyframes.shift();
    }
    memory.lastHeading = heading;
    refreshBoundedExplorationSegments(memory);
    appendBoundedExplorationLog(bot, {
        event: keyframe.type,
        position: compactExplorePosition(keyframe.position),
        pitch: keyframe.headingDegrees,
        candidate_headings: [],
        target: keyframe.target,
        result: null,
        water_lava_drop_intersections: [],
        overlap: null,
        forward_progress: null,
        selected_direction: keyframe.headingDegrees,
    });
    return true;
}

function recordBoundedExplorationSearch(bot, target, searchRadius) {
    if (!['water', 'lava', 'gravel'].includes(target)) {
        return;
    }
    recordBoundedExplorationKeyframe(bot, {
        type: 'search',
        target,
        searchRadius,
        force: true,
    });
}

function pointToSegmentDistanceXZ(point, from, to) {
    const px = Number(point.x || 0);
    const pz = Number(point.z || 0);
    const ax = Number(from.x || 0);
    const az = Number(from.z || 0);
    const bx = Number(to.x || 0);
    const bz = Number(to.z || 0);
    const dx = bx - ax;
    const dz = bz - az;
    const lengthSq = dx * dx + dz * dz;
    if (lengthSq <= 0.0001) {
        return Math.hypot(px - ax, pz - az);
    }
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / lengthSq));
    return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}

function sampleSegmentPoints(start, end, count = EXPLORATION_ROUTE_SAMPLE_COUNT) {
    const points = [];
    const from = plainPosition(start);
    const to = plainPosition(end);
    for (let index = 1; index <= count; index += 1) {
        const t = index / count;
        points.push(new Vec3(
            from.x + (to.x - from.x) * t,
            from.y + (to.y - from.y) * t,
            from.z + (to.z - from.z) * t,
        ));
    }
    return points;
}

function sampledPathPoints(path, start, fallbackEnd) {
    const raw = Array.isArray(path) && path.length
        ? [start, ...path]
        : [start, fallbackEnd];
    const points = [];
    for (let index = 1; index < raw.length; index += 1) {
        points.push(...sampleSegmentPoints(raw[index - 1], raw[index], Math.max(2, Math.ceil(EXPLORATION_ROUTE_SAMPLE_COUNT / raw.length))));
    }
    return points.length ? points : sampleSegmentPoints(start, fallbackEnd);
}

function searchedTerritoryPenalty(memory, points, currentHeading) {
    const segments = Array.isArray(memory?.segments) ? memory.segments.slice(-30) : [];
    const result = {
        penalty: 0,
        blocked: false,
        overlapSamples: 0,
        maxDepth: 0,
        blockingScore: 0,
    };
    if (!segments.length || !points.length) {
        return result;
    }
    for (let index = 0; index < points.length; index += 1) {
        const point = points[index];
        const routeProgress = (index + 1) / points.length;
        let nearest = Number.POSITIVE_INFINITY;
        let nearestSegment = null;
        for (const segment of segments) {
            const distance = pointToSegmentDistanceXZ(point, segment.from, segment.to);
            if (distance < nearest) {
                nearest = distance;
                nearestSegment = segment;
            }
        }
        if (!nearestSegment) {
            continue;
        }
        const halfWidth = Math.max(1, Number(nearestSegment.halfWidth || EXPLORATION_DEFAULT_SEARCH_RADIUS));
        if (nearest < halfWidth) {
            const depth = 1 - nearest / halfWidth;
            result.maxDepth = Math.max(result.maxDepth, depth);
            let samplePenalty = depth * (routeProgress < EXPLORATION_OVERLAP_IGNORE_INITIAL_PROGRESS ? 2 : 12);
            if (angleDifferenceRadians(currentHeading, nearestSegment.heading) > Math.PI * 0.67) {
                samplePenalty += depth * 18;
            }
            result.penalty += samplePenalty;
            if (routeProgress >= EXPLORATION_OVERLAP_IGNORE_INITIAL_PROGRESS) {
                result.overlapSamples += 1;
                result.blockingScore += samplePenalty;
            }
        }
    }
    result.blocked = result.blockingScore >= EXPLORATION_OVERLAP_BLOCK_THRESHOLD;
    return result;
}

function estimateExplorationDropDepth(bot, belowFeet) {
    for (let depth = 1; depth <= EXPLORATION_MAX_DROP_SCAN_DEPTH; depth += 1) {
        const pos = belowFeet.offset(0, -(depth - 1), 0);
        const block = safeBlockAt(bot, pos);
        if (isSolidSupport(block)) {
            return depth;
        }
    }
    return EXPLORATION_MAX_DROP_SCAN_DEPTH;
}

function routeRiskPenalty(bot, points) {
    let penalty = 0;
    let liquidPenalty = 0;
    let dropPenalty = 0;
    let blockedSpacePenalty = 0;
    const intersections = [];
    const addIntersection = (entry) => {
        if (intersections.length < 16) {
            intersections.push(entry);
        }
    };
    for (const point of points) {
        const feet = new Vec3(Math.floor(point.x), Math.floor(point.y), Math.floor(point.z));
        const feetBlock = safeBlockAt(bot, feet);
        const headBlock = safeBlockAt(bot, feet.offset(0, 1, 0));
        const belowBlock = safeBlockAt(bot, feet.offset(0, -1, 0));
        for (const [space, block] of [['feet', feetBlock], ['head', headBlock], ['below', belowBlock]]) {
            if (isLiquidBlock(block)) {
                const liquidCost = EXPLORATION_LIQUID_SAMPLE_PENALTY +
                    (space === 'feet' || space === 'head' ? EXPLORATION_BODY_LIQUID_EXTRA_PENALTY : 0);
                liquidPenalty += liquidCost;
                penalty += liquidCost;
                addIntersection({
                    type: block.name,
                    space,
                    position: plainPosition(space === 'head' ? feet.offset(0, 1, 0) : space === 'below' ? feet.offset(0, -1, 0) : feet),
                });
            }
        }
        for (const [space, block] of [['feet', feetBlock], ['head', headBlock]]) {
            if (!isDryPassableBlock(block)) {
                blockedSpacePenalty += EXPLORATION_BLOCKED_SPACE_PENALTY;
                penalty += EXPLORATION_BLOCKED_SPACE_PENALTY;
                addIntersection({
                    type: 'blocked_space',
                    space,
                    position: plainPosition(space === 'head' ? feet.offset(0, 1, 0) : feet),
                    block: block?.name || 'unknown',
                });
            }
        }
        if (isDryPassableBlock(feetBlock) && !isSolidSupport(belowBlock)) {
            const below = feet.offset(0, -1, 0);
            const depth = estimateExplorationDropDepth(bot, below);
            const sampleDropPenalty = EXPLORATION_DROP_SAMPLE_PENALTY + depth * EXPLORATION_DROP_DEPTH_PENALTY;
            dropPenalty += sampleDropPenalty;
            penalty += sampleDropPenalty;
            addIntersection({
                type: 'drop',
                space: 'below',
                position: plainPosition(below),
                block: belowBlock?.name || 'unknown',
                depth,
            });
        }
    }
    return { penalty, liquidPenalty, dropPenalty, blockedSpacePenalty, intersections };
}

function explorationPathEnd(pathResult, fallbackEnd) {
    const path = Array.isArray(pathResult?.path) ? pathResult.path : [];
    return path.length ? toVec3(path[path.length - 1]) : toVec3(fallbackEnd);
}

function isExplorationPathAttemptable(pathStatus, path = []) {
    if (pathStatus === 'success' || pathStatus === 'unavailable') {
        return true;
    }
    if ((pathStatus === 'partial' || pathStatus === 'timeout') && path.length > 0) {
        return true;
    }
    return false;
}

function explorationPathPenalty(pathStatus, path = []) {
    if (pathStatus === 'success' || pathStatus === 'unavailable') {
        return 0;
    }
    if (pathStatus === 'partial' && path.length > 0) {
        return 150;
    }
    if (pathStatus === 'timeout' && path.length > 0) {
        return 250;
    }
    return 400;
}

async function evaluateBoundedExplorationCandidate(bot, start, distance, baseHeading, heading, movement, index) {
    const direction = headingVector(heading);
    const target = new Vec3(start.x + direction.x * distance, start.y, start.z + direction.z * distance);
    const goal = new pf.goals.GoalNearXZ(target.x, target.z, 2);
    let pathResult = null;
    let pathStatus = 'unavailable';
    try {
        if (typeof bot?.pathfinder?.getPathTo === 'function') {
            pathResult = await bot.pathfinder.getPathTo(movement, goal, EXPLORATION_PATH_TIMEOUT_MS);
            pathStatus = pathResult?.status || 'unknown';
        }
    } catch (error) {
        pathResult = { status: 'error', error: error.message || String(error), path: [] };
        pathStatus = 'error';
    }
    const end = explorationPathEnd(pathResult, target);
    const deltaX = end.x - start.x;
    const deltaZ = end.z - start.z;
    const progress = deltaX * direction.x + deltaZ * direction.z;
    const movedDistance = Math.hypot(deltaX, deltaZ);
    const path = pathResult?.path || [];
    const points = sampledPathPoints(path, start, end);
    const risk = routeRiskPenalty(bot, points);
    const memory = getBoundedExplorationMemory(bot);
    const overlap = searchedTerritoryPenalty(memory, points, heading);
    const headingPenalty = angleDifferenceRadians(heading, baseHeading) * 3;
    const pathPenalty = explorationPathPenalty(pathStatus, path);
    const progressPenalty = progress < distance * EXPLORATION_MIN_PROGRESS_RATIO ? 600 : Math.max(0, distance - progress);
    const verticalDelta = end.y - start.y;
    const verticalPenalty = Math.abs(verticalDelta) * EXPLORATION_VERTICAL_DELTA_PENALTY;
    const attemptable = isExplorationPathAttemptable(pathStatus, path);
    const score = overlap.penalty + risk.penalty + verticalPenalty + headingPenalty + pathPenalty + progressPenalty - movedDistance * 0.1;
    const valid = attemptable && !overlap.blocked;
    return {
        index,
        heading,
        headingDegrees: Math.round(radiansToDegrees(heading)),
        target,
        goal,
        end,
        path,
        pathStatus,
        progress,
        movedDistance,
        overlapPenalty: overlap.penalty,
        overlapBlocked: overlap.blocked,
        overlapSamples: overlap.overlapSamples,
        overlapMaxDepth: overlap.maxDepth,
        overlapBlockingScore: overlap.blockingScore,
        dryPenalty: risk.penalty,
        liquidPenalty: risk.liquidPenalty,
        dropPenalty: risk.dropPenalty,
        blockedSpacePenalty: risk.blockedSpacePenalty,
        verticalDelta,
        verticalPenalty,
        attemptable,
        blocked: overlap.blocked,
        intersections: risk.intersections,
        score,
        valid,
    };
}

function summarizeExplorationCandidate(candidate) {
    if (!candidate) {
        return null;
    }
    return {
        index: candidate.index,
        pitch: candidate.headingDegrees,
        target: compactExplorePosition(candidate.target),
        result: candidate.pathStatus,
        water_lava_drop_intersections: candidate.intersections || [],
        overlap: compactExploreMetric(candidate.overlapPenalty || 0),
        forward_progress: compactExploreMetric(candidate.progress || 0),
        selected_direction: candidate.headingDegrees,
        score: compactExploreMetric(candidate.score || 0),
        overlap_blocked: Boolean(candidate.overlapBlocked),
        liquid_penalty: compactExploreMetric(candidate.liquidPenalty || 0),
        drop_penalty: compactExploreMetric(candidate.dropPenalty || 0),
        vertical_delta: compactExploreMetric(candidate.verticalDelta || 0),
        attemptable: Boolean(candidate.attemptable),
        valid: Boolean(candidate.valid),
    };
}

function explorationReplanningReason(selected, baseHeading) {
    if (!selected) {
        return 'no candidate headings available';
    }
    if (!selected.valid) {
        if (selected.overlapBlocked) {
            return 'candidate route overlapped recently searched territory';
        }
        if (!selected.attemptable) {
            return `pathfinder result ${selected.pathStatus}`;
        }
        return 'no go-able exploration route';
    }
    if (angleDifferenceRadians(selected.heading, baseHeading) >= Math.PI / 12) {
        return 'current heading was blocked or overlapped explored trail; selected alternate heading';
    }
    return 'current heading remains safe enough';
}

function surfacePatchOptions(bot, options = {}) {
    const bounds = worldYBounds(bot);
    const maxSearchRadius = Number.isFinite(options.maxSearchRadius)
        ? Math.max(0, Math.floor(options.maxSearchRadius))
        : SURFACE_PATCH_SEARCH_RADIUS;
    const maxHeightVariance = Number.isFinite(options.maxHeightVariance)
        ? Math.max(0, Math.floor(options.maxHeightVariance))
        : SURFACE_PATCH_MAX_HEIGHT_VARIANCE;
    const minUsableCells = Number.isFinite(options.minUsableCells)
        ? Math.max(1, Math.floor(options.minUsableCells))
        : SURFACE_PATCH_MIN_USABLE_CELLS;
    const maxStepHeight = Number.isFinite(options.maxStepHeight)
        ? Math.max(0, Math.floor(options.maxStepHeight))
        : SURFACE_PATCH_MAX_STEP_HEIGHT;
    const minY = Number.isFinite(options.minY) ? Math.floor(options.minY) : bounds.minY;
    const maxY = Number.isFinite(options.maxY) ? Math.floor(options.maxY) : bounds.maxY;
    return {
        maxSearchRadius,
        maxHeightVariance,
        minUsableCells,
        maxStepHeight,
        minY,
        maxY,
    };
}

function surfaceSearchOffsets(maxRadius) {
    const offsets = [];
    for (let dx = -maxRadius; dx <= maxRadius; dx += 1) {
        for (let dz = -maxRadius; dz <= maxRadius; dz += 1) {
            offsets.push({
                dx,
                dz,
                distanceSquared: dx * dx + dz * dz,
                ring: Math.max(Math.abs(dx), Math.abs(dz)),
            });
        }
    }
    offsets.sort((left, right) =>
        left.distanceSquared - right.distanceSquared ||
        left.ring - right.ring ||
        left.dx - right.dx ||
        left.dz - right.dz
    );
    return offsets;
}

function getCachedStrictSurfaceSupport(bot, x, z, options, cache) {
    const key = `${x},${z}`;
    if (!cache.has(key)) {
        cache.set(key, findStrictSurfaceSupportInColumn(bot, x, z, options));
    }
    return cache.get(key);
}

function findStrictSurfaceSupportInColumn(bot, x, z, options) {
    const { minY, maxY } = options;
    for (let y = maxY; y >= minY; y -= 1) {
        const block = safeBlockAt(bot, new Vec3(x, y, z));
        if (!isSolidSupport(block) || isTreeOverheadBlock(block)) {
            continue;
        }
        const feet = new Vec3(x, y + 1, z);
        if (
            canStandDryAt(bot, feet) &&
            columnAboveHasOnlyAir(bot, x, z, y + 1, maxY)
        ) {
            return block;
        }
    }
    return null;
}

function connectedSurfaceComponent(cells, options) {
    const byKey = new Map(cells.map(block => [positionKey(block.position), block]));
    const seen = new Set();
    let best = [];

    for (const block of cells) {
        const startKey = positionKey(block.position);
        if (seen.has(startKey)) {
            continue;
        }
        const component = [];
        const queue = [block];
        seen.add(startKey);
        while (queue.length) {
            const current = queue.shift();
            component.push(current);
            for (const dir of HORIZONTAL_DIRS) {
                const neighbor = byKey.get(positionKey(current.position.plus(dir)));
                if (!neighbor) {
                    continue;
                }
                const key = positionKey(neighbor.position);
                if (seen.has(key)) {
                    continue;
                }
                if (Math.abs(neighbor.position.y - current.position.y) > options.maxStepHeight) {
                    continue;
                }
                seen.add(key);
                queue.push(neighbor);
            }
        }
        if (component.length > best.length) {
            best = component;
        }
    }
    return best;
}

function buildSurfacePatchAtCenter(bot, centerX, centerZ, options, cache, origin) {
    const blocks = [];
    for (let dx = -SURFACE_PATCH_RADIUS; dx <= SURFACE_PATCH_RADIUS; dx += 1) {
        for (let dz = -SURFACE_PATCH_RADIUS; dz <= SURFACE_PATCH_RADIUS; dz += 1) {
            const x = centerX + dx;
            const z = centerZ + dz;
            const block = getCachedStrictSurfaceSupport(bot, x, z, options, cache);
            if (block?.position) {
                blocks.push(block);
            }
        }
    }

    if (blocks.length < options.minUsableCells) {
        return null;
    }

    const connectedBlocks = connectedSurfaceComponent(blocks, options);
    if (connectedBlocks.length < options.minUsableCells) {
        return null;
    }

    const heights = connectedBlocks.map(block => Math.floor(block.position.y));
    const minY = Math.min(...heights);
    const maxY = Math.max(...heights);
    if (maxY - minY > options.maxHeightVariance) {
        return null;
    }

    let highestBlock = connectedBlocks[0];
    let highestDistanceSquared = Infinity;
    for (const block of connectedBlocks) {
        const y = Math.floor(block.position.y);
        const dx = Math.floor(block.position.x) - Math.floor(origin.x);
        const dz = Math.floor(block.position.z) - Math.floor(origin.z);
        const distanceSquared = dx * dx + dz * dz;
        if (
            y > Math.floor(highestBlock.position.y) ||
            (y === Math.floor(highestBlock.position.y) && distanceSquared < highestDistanceSquared)
        ) {
            highestBlock = block;
            highestDistanceSquared = distanceSquared;
        }
    }

    const stand = highestBlock.position.offset(0, 1, 0);
    if (!canStandDryAt(bot, stand)) {
        return null;
    }

    return {
        center: new Vec3(centerX, maxY + 1, centerZ),
        blocks: connectedBlocks,
        usableCellCount: connectedBlocks.length,
        highestBlock,
        stand,
        minY,
        maxY,
        heightVariance: maxY - minY,
        size: SURFACE_PATCH_SIZE,
    };
}

export function findSurfacePatch(bot, options = {}) {
    const position = bot?.entity?.position;
    if (!position) {
        return null;
    }
    const normalized = surfacePatchOptions(bot, options);
    if (normalized.maxY < normalized.minY) {
        return null;
    }
    const origin = toVec3(position);
    const originX = Math.floor(position.x);
    const originZ = Math.floor(position.z);
    const cache = new Map();

    for (const offset of surfaceSearchOffsets(normalized.maxSearchRadius)) {
        const centerX = originX + offset.dx;
        const centerZ = originZ + offset.dz;
        const patch = buildSurfacePatchAtCenter(bot, centerX, centerZ, normalized, cache, origin);
        if (patch) {
            patch.distanceSquared = offset.distanceSquared;
            return patch;
        }
    }
    return null;
}

export function isAtSurfacePatch(bot, options = {}) {
    const position = bot?.entity?.position;
    if (!position) {
        return false;
    }
    const normalized = surfacePatchOptions(bot, options);
    if (normalized.maxY < normalized.minY) {
        return false;
    }

    const feetX = Math.floor(position.x);
    const feetY = Math.floor(position.y + 0.01);
    const feetZ = Math.floor(position.z);
    const supportPos = new Vec3(feetX, feetY - 1, feetZ);
    const cache = new Map();
    const support = getCachedStrictSurfaceSupport(bot, supportPos.x, supportPos.z, normalized, cache);
    if (!support?.position || positionKey(support.position) !== positionKey(supportPos)) {
        return false;
    }

    const origin = toVec3(position);
    for (let dx = -SURFACE_PATCH_RADIUS; dx <= SURFACE_PATCH_RADIUS; dx += 1) {
        for (let dz = -SURFACE_PATCH_RADIUS; dz <= SURFACE_PATCH_RADIUS; dz += 1) {
            const patch = buildSurfacePatchAtCenter(
                bot,
                supportPos.x - dx,
                supportPos.z - dz,
                normalized,
                cache,
                origin,
            );
            if (patch?.highestBlock?.position && positionKey(patch.highestBlock.position) === positionKey(supportPos)) {
                return true;
            }
        }
    }
    return false;
}

function findSurfaceSupportInCurrentColumn(bot) {
    const pos = bot?.entity?.position;
    if (!pos) {
        return null;
    }
    const x = Math.floor(pos.x);
    const z = Math.floor(pos.z);
    const { minY, maxY } = worldYBounds(bot);
    for (let y = maxY; y >= minY; y -= 1) {
        const block = safeBlockAt(bot, new Vec3(x, y, z));
        if (!isSolidSupport(block) || isTreeOverheadBlock(block)) {
            continue;
        }
        if (columnAboveHasOnlySurfaceOverhead(bot, x, z, y, maxY)) {
            return block;
        }
    }
    return null;
}

function isExposedSurfaceBlock(bot, block) {
    if (!block?.position || !isAirBlock(safeBlockAt(bot, block.position.offset(0, 1, 0)))) {
        return false;
    }
    const { maxY } = worldYBounds(bot);
    return columnAboveHasOnlySurfaceOverhead(
        bot,
        Math.floor(block.position.x),
        Math.floor(block.position.z),
        Math.floor(block.position.y),
        maxY,
    );
}

function isSurfaceSearchTargetBlock(bot, block, blockType) {
    return !!block && block.name === blockType && isExposedSurfaceBlock(bot, block);
}

function findSurfaceStandNearSupport(bot, supportBlock) {
    if (!supportBlock?.position) {
        return null;
    }
    const direct = supportBlock.position.offset(0, 1, 0);
    if (canStandDryAt(bot, direct)) {
        return direct;
    }
    for (let radius = 1; radius <= 3; radius += 1) {
        for (let dx = -radius; dx <= radius; dx += 1) {
            for (let dz = -radius; dz <= radius; dz += 1) {
                if (Math.max(Math.abs(dx), Math.abs(dz)) !== radius) {
                    continue;
                }
                const candidate = direct.offset(dx, 0, dz);
                if (canStandDryAt(bot, candidate)) {
                    return candidate;
                }
            }
        }
    }
    return direct;
}

function makeDryFluidBucketMovements(bot) {
    const movements = new pf.Movements(bot);
    movements.canDig = false;
    movements.allow1by1towers = false;
    movements.allowParkour = false;
    movements.allowSprinting = false;
    movements.dontCreateFlow = true;
    movements.liquidCost = 100;
    const waterId = bot.registry?.blocksByName?.water?.id;
    const lavaId = bot.registry?.blocksByName?.lava?.id;
    if (waterId != null) movements.blocksToAvoid.add(waterId);
    if (lavaId != null) movements.blocksToAvoid.add(lavaId);
    return movements;
}

function makeExplorationMovements(bot, requestedDistance) {
    const movements = new pf.Movements(bot);
    movements.canDig = false;
    movements.allow1by1towers = false;
    movements.allowParkour = true;
    movements.liquidCost = 100;
    movements.maxDropDown = Math.max(64, Math.ceil(Number(requestedDistance || 0) * 2));
    const waterId = bot.registry?.blocksByName?.water?.id;
    const lavaId = bot.registry?.blocksByName?.lava?.id;
    if (waterId != null) movements.blocksToAvoid.delete(waterId);
    if (lavaId != null) movements.blocksToAvoid.delete(lavaId);
    return movements;
}

function inventoryCount(bot, itemName) {
    try {
        if (typeof bot?.inventory?.items === 'function') {
            return bot.inventory.items()
                .filter(item => item?.name === itemName)
                .reduce((sum, item) => sum + Number(item.count || 0), 0);
        }
    } catch {
        // Fall back to slots below.
    }
    const slots = bot?.inventory?.slots || [];
    return slots
        .filter(item => item?.name === itemName)
        .reduce((sum, item) => sum + Number(item.count || 0), 0);
}

function botFeetBlock(bot) {
    const pos = bot?.entity?.position || new Vec3(0, 0, 0);
    return new Vec3(Math.floor(pos.x), Math.floor(pos.y), Math.floor(pos.z));
}

function botIsInLiquid(bot) {
    const feet = botFeetBlock(bot);
    return isLiquidBlock(safeBlockAt(bot, feet)) || isLiquidBlock(safeBlockAt(bot, feet.offset(0, 1, 0)));
}

function fluidLookTargets(block, feetPos = null) {
    const source = block.position;
    const sideX = feetPos?.x < source.x ? 0.05 : feetPos?.x > source.x ? 0.95 : 0.5;
    const sideZ = feetPos?.z < source.z ? 0.05 : feetPos?.z > source.z ? 0.95 : 0.5;
    const targets = [];
    for (const x of [0.15, 0.5, 0.85]) {
        for (const z of [0.15, 0.5, 0.85]) {
            targets.push(source.offset(x, 0.875, z));
        }
    }
    if (sideX !== 0.5) {
        for (const y of [0.2, 0.5, 0.8]) {
            for (const z of [0.15, 0.5, 0.85]) {
                targets.push(source.offset(sideX, y, z));
            }
        }
    }
    if (sideZ !== 0.5) {
        for (const y of [0.2, 0.5, 0.8]) {
            for (const x of [0.15, 0.5, 0.85]) {
                targets.push(source.offset(x, y, sideZ));
            }
        }
    }
    targets.push(source.offset(0.5, 0.5, 0.5));
    return targets;
}

function isSameBlockPosition(left, right) {
    return Math.floor(left?.x) === Math.floor(right?.x) &&
        Math.floor(left?.y) === Math.floor(right?.y) &&
        Math.floor(left?.z) === Math.floor(right?.z);
}

function traceFluidBucketRay(bot, from, to, targetBlock) {
    const distance = from.distanceTo(to);
    if (distance <= 0) {
        return { clear: true, blockers: [] };
    }
    const blockers = [];
    const seen = new Set();
    const steps = Math.max(1, Math.ceil(distance / 0.15));
    for (let i = 1; i < steps; i++) {
        const t = i / steps;
        const pos = new Vec3(
            from.x + (to.x - from.x) * t,
            from.y + (to.y - from.y) * t,
            from.z + (to.z - from.z) * t,
        );
        if (isSameBlockPosition(pos, targetBlock.position)) {
            continue;
        }
        const block = safeBlockAt(bot, pos);
        if (!isDryPassableBlock(block) && !isLiquidBlock(block)) {
            const blockKey = formatVec(block.position || pos);
            if (!seen.has(blockKey)) {
                blockers.push(block);
                seen.add(blockKey);
            }
        }
    }
    return { clear: blockers.length === 0, blockers };
}

function analyzeFluidVisibilityFrom(bot, block, feetPos, eyeHeight = bot?.entity?.eyeHeight || 1.62) {
    const feet = toVec3(feetPos);
    const eye = feet.offset(0.5, eyeHeight, 0.5);
    let bestBlockedTrace = null;
    for (const target of fluidLookTargets(block, feet)) {
        const trace = traceFluidBucketRay(bot, eye, target, block);
        if (trace.clear) {
            return { lookTarget: target, blockers: [] };
        }
        if (!bestBlockedTrace || trace.blockers.length < bestBlockedTrace.blockers.length) {
            bestBlockedTrace = { lookTarget: target, blockers: trace.blockers };
        }
    }
    return { lookTarget: null, blockers: bestBlockedTrace?.blockers || [] };
}

function findVisibleFluidLookTarget(bot, block, feetPos, eyeHeight = bot?.entity?.eyeHeight || 1.62) {
    return analyzeFluidVisibilityFrom(bot, block, feetPos, eyeHeight).lookTarget;
}

function fluidPickupSucceeded(bot, block, expectedBucketName, beforeFilledCount) {
    const heldName = bot?.heldItem?.name || bot?.entity?.heldItem?.name || null;
    if (heldName === expectedBucketName) {
        return true;
    }
    if (inventoryCount(bot, expectedBucketName) > beforeFilledCount) {
        return true;
    }
    const currentBlock = safeBlockAt(bot, block.position);
    return currentBlock.name !== block.name || (currentBlock.metadata != null && currentBlock.metadata !== 0);
}

function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

export function floodFillFluidRegion(bot, start, blockType = 'water', options = {}) {
    const startPos = toVec3(start?.position || start);
    const includeBlock = typeof options.includeBlock === 'function'
        ? options.includeBlock
        : block => isSourceFluidBlock(block, blockType);
    if (!includeBlock(safeBlockAt(bot, startPos))) {
        return {
            blocks: [],
            truncated: false,
        };
    }

    const maxBlocks = Number.parseInt(options.maxBlocks || WATER_REGION_MAX_BLOCKS, 10);
    const y = Math.floor(startPos.y);
    const queue = [startPos];
    const seen = new Set();
    const blocks = [];

    while (queue.length && blocks.length < maxBlocks) {
        const pos = queue.shift();
        const key = positionKey(pos);
        if (seen.has(key)) {
            continue;
        }
        seen.add(key);
        if (Math.floor(pos.y) !== y) {
            continue;
        }
        const block = safeBlockAt(bot, pos);
        if (!includeBlock(block)) {
            continue;
        }
        blocks.push(block);
        for (const dir of HORIZONTAL_DIRS) {
            queue.push(pos.plus(dir));
        }
    }

    return {
        blocks,
        blockKeys: new Set(blocks.map((block) => positionKey(block.position))),
        truncated: queue.length > 0,
    };
}

function isFluidRegionBoundaryBlock(bot, block, region, blockType) {
    if (!isCollectableFluidSourceBlock(bot, block, blockType)) {
        return false;
    }
    if (isDryPassableBlock(safeBlockAt(bot, block.position.offset(0, 1, 0)))) {
        return true;
    }
    const regionKeys = region.blockKeys || new Set(region.blocks.map((entry) => positionKey(entry.position)));
    return HORIZONTAL_DIRS.some((dir) => {
        const neighborPos = block.position.plus(dir);
        return !regionKeys.has(positionKey(neighborPos)) ||
            !isSourceFluidBlock(safeBlockAt(bot, neighborPos), blockType);
    });
}

function fluidRegionBoundaryBlocks(bot, region, blockType) {
    const origin = bot?.entity?.position || new Vec3(0, 0, 0);
    return region.blocks
        .filter((block) => isFluidRegionBoundaryBlock(bot, block, region, blockType))
        .sort((left, right) => left.position.distanceTo(origin) - right.position.distanceTo(origin));
}

function isSurfaceSourceFluidBlock(bot, block, blockType) {
    return isSourceFluidBlock(block, blockType) &&
        isAirBlock(safeBlockAt(bot, block.position.offset(0, 1, 0)));
}

function isSurfaceSourceWaterBlock(bot, block) {
    return isSurfaceSourceFluidBlock(bot, block, 'water');
}

function findSurfaceWaterRun(bot, region, minLength = SURFACE_WATER_RUN_LENGTH) {
    const origin = bot?.entity?.position || new Vec3(0, 0, 0);
    const keys = region.blockKeys || new Set((region.blocks || []).map(block => positionKey(block.position)));
    const byKey = new Map((region.blocks || []).map(block => [positionKey(block.position), block]));
    const starts = [...(region.blocks || [])]
        .filter(block => isSurfaceSourceWaterBlock(bot, block))
        .sort((left, right) => left.position.distanceTo(origin) - right.position.distanceTo(origin));
    const axes = [
        { name: 'x', dir: new Vec3(1, 0, 0) },
        { name: 'z', dir: new Vec3(0, 0, 1) },
    ];
    const candidates = [];

    for (const block of starts) {
        for (const axis of axes) {
            const previousKey = positionKey(block.position.offset(-axis.dir.x, -axis.dir.y, -axis.dir.z));
            if (keys.has(previousKey)) {
                continue;
            }
            const run = [];
            let cursor = block.position;
            while (keys.has(positionKey(cursor))) {
                const water = byKey.get(positionKey(cursor)) || safeBlockAt(bot, cursor);
                if (!isSurfaceSourceWaterBlock(bot, water)) {
                    break;
                }
                run.push(water);
                cursor = cursor.plus(axis.dir);
            }
            if (run.length >= minLength) {
                const selected = run.slice(0, minLength);
                const center = selected[Math.floor(selected.length / 2)].position;
                candidates.push({
                    origin: selected[0].position,
                    center,
                    blocks: selected,
                    length: run.length,
                    minLength,
                    axis: axis.name,
                    distance: center.distanceTo(origin),
                });
            }
        }
    }

    return candidates.sort((left, right) => left.distance - right.distance)[0] || null;
}

function identifySurfaceWaterEdgeSources(bot, region) {
    const origin = bot?.entity?.position || new Vec3(0, 0, 0);
    return [...(region.blocks || [])]
        .filter(block => isSurfaceSourceWaterBlock(bot, block))
        .filter(block => HORIZONTAL_DIRS.some((dir) => {
            const neighbor = safeBlockAt(bot, block.position.plus(dir));
            return !isSurfaceSourceWaterBlock(bot, neighbor);
        }))
        .sort((left, right) => left.position.distanceTo(origin) - right.position.distanceTo(origin));
}

function buildCollectableSurfaceWaterCandidate(bot, region, options = {}) {
    const run = findSurfaceWaterRun(bot, region, Number.parseInt(options.minSurfaceRunLength || SURFACE_WATER_RUN_LENGTH, 10));
    if (!run) {
        return null;
    }

    const edgeBlocks = identifySurfaceWaterEdgeSources(bot, region);
    const sourceCandidates = [];
    for (const block of edgeBlocks) {
        const standCandidates = findFluidBucketStandCandidates(bot, block);
        if (!standCandidates.length) {
            continue;
        }
        const stand = standCandidates[0];
        const regionPenalty = region.truncated ? 12 : Math.min(region.blocks.length, WATER_REGION_MAX_BLOCKS) * 0.04;
        const elevationPenalty = Math.max(0, Math.abs((bot?.entity?.position?.y || block.position.y) - stand.position.y) - 1) * 1.5;
        sourceCandidates.push({
            block,
            stand,
            alternateStands: standCandidates.slice(1, 4),
            score: stand.score + regionPenalty + elevationPenalty,
        });
    }

    sourceCandidates.sort((left, right) => left.score - right.score);
    const best = sourceCandidates[0] || null;
    if (!best) {
        return null;
    }
    return {
        ...best,
        blockType: 'water',
        structureType: 'surface_water_run',
        region,
        surfaceWaterRun: run,
        regionSize: region.blocks.length,
        edgeCount: edgeBlocks.length,
    };
}

function buildCollectableFluidCandidate(bot, region, blockType, options = {}) {
    const boundaryLimit = Number.parseInt(options.boundaryCheckLimit || WATER_REGION_BOUNDARY_CHECK_LIMIT, 10);
    const boundaryBlocks = fluidRegionBoundaryBlocks(bot, region, blockType).slice(0, boundaryLimit);
    const sourceCandidates = [];

    for (const block of boundaryBlocks) {
        const standCandidates = findFluidBucketStandCandidates(bot, block);
        if (!standCandidates.length) {
            continue;
        }
        const stand = standCandidates[0];
        const regionPenalty = region.truncated ? 12 : Math.min(region.blocks.length, WATER_REGION_MAX_BLOCKS) * 0.05;
        const elevationPenalty = Math.max(0, Math.abs((bot?.entity?.position?.y || block.position.y) - stand.position.y) - 1) * 1.5;
        sourceCandidates.push({
            block,
            stand,
            alternateStands: standCandidates.slice(1, 4),
            score: stand.score + regionPenalty + elevationPenalty,
        });
    }

    sourceCandidates.sort((left, right) => left.score - right.score);
    const best = sourceCandidates[0] || null;
    if (!best) {
        return null;
    }
    return {
        ...best,
        blockType,
        region,
        regionSize: region.blocks.length,
        boundaryCount: boundaryBlocks.length,
    };
}

export function findCollectableFluidRegions(bot, blockType = 'water', range = 64, options = {}) {
    const scanCount = Number.parseInt(options.scanCount || BLOCK_SEARCH_SCAN_COUNT, 10);
    const regionLimit = Number.parseInt(options.regionLimit || WATER_REGION_MAX_BLOCKS, 10);
    const audit = options.audit || null;
    const searchPoints = normalizeSearchPoints(options.searchPoints || []);
    const rawBlocks = scanLoadedBlocksByName(bot, blockType, range, scanCount, { searchPoints });
    const sourceBlocks = rawBlocks.filter(block => isCollectableFluidSourceBlock(bot, block, blockType));
    if (audit) {
        if (searchPoints.length) {
            audit.searchPoints = searchPoints.map(formatVec);
        }
        audit.rawCount = rawBlocks.length;
        audit.sourceCount = rawBlocks.filter(block => isSourceFluidBlock(block, blockType)).length;
        audit.flowingCount = rawBlocks.length - audit.sourceCount;
        for (const block of rawBlocks) {
            if (!isSourceFluidBlock(block, blockType)) {
                countAuditRejection(audit, 'flowing_rather_than_source');
                if (audit.inspected.length < 24) {
                    addAuditInspection(audit, {
                        position: formatVec(block.position),
                        block: block.name,
                        source: false,
                        above: safeBlockAt(bot, block.position.offset(0, 1, 0)).name,
                        neighbors: neighborSummary(bot, block, blockType),
                        decision: 'reject',
                        reason: 'flowing_rather_than_source',
                    });
                }
            } else if (!isCollectableFluidSourceBlock(bot, block, blockType)) {
                countAuditRejection(audit, 'covered_above_or_no_air');
                if (audit.inspected.length < 24) {
                    addAuditInspection(audit, {
                        position: formatVec(block.position),
                        block: block.name,
                        source: true,
                        above: safeBlockAt(bot, block.position.offset(0, 1, 0)).name,
                        neighbors: neighborSummary(bot, block, blockType),
                        decision: 'reject',
                        reason: 'covered_above_or_no_air',
                    });
                }
            }
        }
    }
    const scanned = new Set();
    const candidates = [];

    for (const sourceBlock of sourceBlocks) {
        const sourceKey = positionKey(sourceBlock.position);
        if (scanned.has(sourceKey)) {
            continue;
        }
        const region = floodFillFluidRegion(bot, sourceBlock.position, blockType, { maxBlocks: regionLimit });
        for (const block of region.blocks) {
            scanned.add(positionKey(block.position));
        }
        if (!region.blocks.length) {
            continue;
        }
        if (audit) {
            audit.regionCount += 1;
        }
        const candidate = buildCollectableFluidCandidate(bot, region, blockType, options);
        if (candidate) {
            candidates.push(candidate);
            addAuditInspection(audit, {
                position: formatVec(candidate.block.position),
                block: candidate.block.name,
                source: true,
                above: safeBlockAt(bot, candidate.block.position.offset(0, 1, 0)).name,
                neighbors: neighborSummary(bot, candidate.block, blockType),
                regionSize: region.blocks.length,
                standAttempts: 1 + (candidate.alternateStands?.length || 0),
                bestStand: formatVec(candidate.stand.position),
                decision: 'candidate',
                score: candidate.score,
            });
        } else {
            countAuditRejection(audit, 'no_dry_standing_position');
            addAuditInspection(audit, {
                position: formatVec(sourceBlock.position),
                block: sourceBlock.name,
                source: true,
                above: safeBlockAt(bot, sourceBlock.position.offset(0, 1, 0)).name,
                neighbors: neighborSummary(bot, sourceBlock, blockType),
                regionSize: region.blocks.length,
                decision: 'reject',
                reason: 'no_dry_standing_position',
            });
        }
    }

    const sorted = candidates.sort((left, right) => left.score - right.score);
    if (audit) {
        audit.acceptedCount = sorted.length;
        if (!rawBlocks.length) {
            countAuditRejection(audit, `no_raw_${blockType}_loaded`);
        }
        if (sorted[0]) {
            audit.selected = {
                position: formatVec(sorted[0].block.position),
                stand: formatVec(sorted[0].stand.position),
                score: sorted[0].score,
                reason: `region_size=${sorted[0].regionSize}`,
            };
        }
    }
    return sorted;
}

function estimateDryStandPath(bot, candidate, options = {}) {
    if (typeof options.pathCostForStand === 'function') {
        const cost = Number(options.pathCostForStand(candidate.stand, candidate)) || 0;
        return {
            status: 'success',
            cost,
            pathLength: 0,
        };
    }
    if (!bot?.pathfinder?.getPathTo || !bot?.registry) {
        return {
            status: 'unavailable',
            cost: 0,
            pathLength: 0,
        };
    }
    try {
        const movements = makeDryFluidBucketMovements(bot);
        const stand = candidate.stand.position;
        const goal = new pf.goals.GoalBlock(stand.x, stand.y, stand.z);
        const result = bot.pathfinder.getPathTo(
            movements,
            goal,
            Number.parseInt(options.pathProbeTimeout || 250, 10),
        );
        return {
            status: result?.status || 'unknown',
            cost: Number(result?.cost || 0),
            pathLength: Array.isArray(result?.path) ? result.path.length : 0,
        };
    } catch (err) {
        return {
            status: 'error',
            cost: Number.POSITIVE_INFINITY,
            pathLength: 0,
            error: err.message || String(err),
        };
    }
}

function scanLoadedBlocksByName(bot, blockName, range, count = BLOCK_SEARCH_SCAN_COUNT, options = {}) {
    const searchPoints = normalizeSearchPoints(options.searchPoints || options.point || []);
    if (!searchPoints.length) {
        return world.getNearestBlocksWhere(
            bot,
            block => block?.name === blockName,
            range,
            count,
        ).filter(Boolean);
    }

    const seen = new Set();
    const blocks = [];
    for (const point of searchPoints) {
        const positions = bot.findBlocks({
            matching: block => block?.name === blockName,
            maxDistance: range,
            count,
            point,
        }) || [];
        for (const position of positions) {
            const block = bot.blockAt(position);
            if (!block) {
                continue;
            }
            const key = positionKey(block.position);
            if (seen.has(key)) {
                continue;
            }
            seen.add(key);
            blocks.push(block);
        }
    }
    return blocks;
}

function floodFillBlockCluster(bot, start, blockType, options = {}) {
    const startPos = toVec3(start?.position || start);
    if (safeBlockAt(bot, startPos)?.name !== blockType) {
        return {
            blocks: [],
            blockKeys: new Set(),
            truncated: false,
        };
    }
    const maxBlocks = Number.parseInt(options.maxBlocks || GRAVEL_CLUSTER_MAX_BLOCKS, 10);
    const dirs = [
        ...HORIZONTAL_DIRS,
        new Vec3(0, 1, 0),
        new Vec3(0, -1, 0),
    ];
    const queue = [startPos];
    const seen = new Set();
    const blocks = [];
    while (queue.length && blocks.length < maxBlocks) {
        const pos = queue.shift();
        const key = positionKey(pos);
        if (seen.has(key)) {
            continue;
        }
        seen.add(key);
        const block = safeBlockAt(bot, pos);
        if (block?.name !== blockType) {
            continue;
        }
        blocks.push(block);
        for (const dir of dirs) {
            queue.push(pos.plus(dir));
        }
    }
    return {
        blocks,
        blockKeys: new Set(blocks.map(block => positionKey(block.position))),
        truncated: queue.length > 0,
    };
}

function neighborSummary(bot, block, sameName = null) {
    return HORIZONTAL_DIRS.map((dir) => {
        const neighbor = safeBlockAt(bot, block.position.plus(dir));
        const same = sameName && neighbor?.name === sameName ? '*' : '';
        return `${faceNameFromVec(dir)}:${neighbor?.name || 'unknown'}${same}`;
    }).join('|');
}

function clusterTouchesLiquid(bot, cluster, liquidName) {
    for (const block of cluster?.blocks || []) {
        if (safeBlockAt(bot, block.position.offset(0, 1, 0))?.name === liquidName) {
            return true;
        }
        if (HORIZONTAL_DIRS.some(dir => safeBlockAt(bot, block.position.plus(dir))?.name === liquidName)) {
            return true;
        }
    }
    return false;
}

function gravelPillarInfo(bot, block, cluster) {
    const clusterKeys = cluster?.blockKeys || new Set((cluster?.blocks || []).map(entry => positionKey(entry.position)));
    let top = block;
    let cursor = block.position.offset(0, 1, 0);
    while (clusterKeys.has(positionKey(cursor)) && safeBlockAt(bot, cursor)?.name === 'gravel') {
        top = safeBlockAt(bot, cursor);
        cursor = cursor.offset(0, 1, 0);
    }
    const aboveTop = safeBlockAt(bot, top.position.offset(0, 1, 0));
    return {
        top,
        aboveTop,
        dryTop: aboveTop?.name !== 'water' && !isLiquidBlock(aboveTop),
    };
}

function blockExposureAnalysis(bot, block, blockType) {
    const above = safeBlockAt(bot, block.position.offset(0, 1, 0));
    const below = safeBlockAt(bot, block.position.offset(0, -1, 0));
    const sideBlocks = HORIZONTAL_DIRS.map(dir => ({
        dir,
        block: safeBlockAt(bot, block.position.plus(dir)),
    }));
    const accessibleFaces = [];
    if (isDryPassableBlock(above)) {
        accessibleFaces.push('top');
    } else if (isLiquidBlock(above)) {
        accessibleFaces.push(`top-liquid:${above.name}`);
    }
    for (const side of sideBlocks) {
        if (isDryPassableBlock(side.block)) {
            accessibleFaces.push(faceNameFromVec(side.dir));
        } else if (isLiquidBlock(side.block)) {
            accessibleFaces.push(`${faceNameFromVec(side.dir)}-liquid:${side.block.name}`);
        }
    }
    const sameNeighborCount = sideBlocks.filter(side => side.block?.name === blockType).length;
    const liquidNeighborCount = sideBlocks.filter(side => isLiquidBlock(side.block)).length + (isLiquidBlock(above) ? 1 : 0);
    const enclosed = accessibleFaces.length === 0;
    return {
        above,
        below,
        sideBlocks,
        accessibleFaces,
        sameNeighborCount,
        liquidNeighborCount,
        enclosed,
        coveredAbove: !isDryPassableBlock(above),
        underwater: above?.name === 'water' || sideBlocks.some(side => side.block?.name === 'water'),
        dangerous: above?.name === 'lava' || sideBlocks.some(side => side.block?.name === 'lava') || below?.name === 'lava',
    };
}

function blockDigLookTargets(block) {
    const source = block.position;
    const targets = [source.offset(0.5, 0.5, 0.5)];
    for (const x of [0.2, 0.5, 0.8]) {
        for (const z of [0.2, 0.5, 0.8]) {
            targets.push(source.offset(x, 0.95, z));
            targets.push(source.offset(x, 0.05, z));
        }
    }
    for (const y of [0.25, 0.5, 0.75]) {
        targets.push(source.offset(0.05, y, 0.5));
        targets.push(source.offset(0.95, y, 0.5));
        targets.push(source.offset(0.5, y, 0.05));
        targets.push(source.offset(0.5, y, 0.95));
    }
    return targets;
}

function analyzeBlockVisibilityFrom(bot, block, feetPos, eyeHeight = bot?.entity?.eyeHeight || 1.62) {
    const feet = toVec3(feetPos);
    const eye = feet.offset(0.5, eyeHeight, 0.5);
    let bestBlockedTrace = null;
    for (const target of blockDigLookTargets(block)) {
        const trace = traceFluidBucketRay(bot, eye, target, block);
        if (trace.clear) {
            return { lookTarget: target, blockers: [] };
        }
        if (!bestBlockedTrace || trace.blockers.length < bestBlockedTrace.blockers.length) {
            bestBlockedTrace = { lookTarget: target, blockers: trace.blockers };
        }
    }
    return { lookTarget: null, blockers: bestBlockedTrace?.blockers || [] };
}

function gravelStandSearchPositions(block) {
    const source = block.position;
    const positions = [];
    const seen = new Set();
    const add = (pos, mode) => {
        const key = positionKey(pos);
        if (seen.has(key)) {
            return;
        }
        seen.add(key);
        positions.push({ position: pos, mode });
    };

    for (const dir of HORIZONTAL_DIRS) {
        add(source.plus(dir), `side-low:${faceNameFromVec(dir)}`);
        add(source.plus(dir).offset(0, 1, 0), `side-level:${faceNameFromVec(dir)}`);
        add(source.plus(dir).offset(0, -1, 0), `side-lower:${faceNameFromVec(dir)}`);
    }
    add(source.offset(0, 1, 0), 'above-target-risky');

    for (let radius = 2; radius <= 3; radius += 1) {
        for (let dx = -radius; dx <= radius; dx += 1) {
            for (let dz = -radius; dz <= radius; dz += 1) {
                if (Math.max(Math.abs(dx), Math.abs(dz)) !== radius) {
                    continue;
                }
                for (let dy = -1; dy <= 2; dy += 1) {
                    add(source.offset(dx, dy, dz), `nearby-r${radius}`);
                }
            }
        }
    }
    return positions;
}

function findGravelStandCandidates(bot, block, options = {}) {
    const maxReach = Number(options.maxReach || 4.5);
    const current = bot?.entity?.position || block.position;
    const targetCenter = block.position.offset(0.5, 0.5, 0.5);
    const candidates = [];

    for (const attempt of gravelStandSearchPositions(block)) {
        const feet = attempt.position;
        const support = safeBlockAt(bot, feet.offset(0, -1, 0));
        const feetBlock = safeBlockAt(bot, feet);
        const headBlock = safeBlockAt(bot, feet.offset(0, 1, 0));
        const naturalStand = canStandDryAt(bot, feet);
        const supportCouldBeCreated = !naturalStand &&
            isDryPassableBlock(feetBlock) &&
            isDryPassableBlock(headBlock) &&
            !isLiquidBlock(support);
        if (!naturalStand) {
            continue;
        }
        const eye = feet.offset(0.5, bot?.entity?.eyeHeight || 1.62, 0.5);
        const reachDistance = eye.distanceTo(targetCenter);
        if (reachDistance > maxReach) {
            continue;
        }
        const visibility = analyzeBlockVisibilityFrom(bot, block, feet);
        if (!visibility.lookTarget) {
            continue;
        }
        const standCenter = feet.offset(0.5, 0, 0.5);
        const horizontalDistance = Math.hypot(feet.x - block.position.x, feet.z - block.position.z);
        const verticalDistance = Math.abs(feet.y - (block.position.y + 1));
        const riskyAbovePenalty = attempt.mode === 'above-target-risky' ? 10 : 0;
        candidates.push({
            position: feet,
            lookTarget: visibility.lookTarget,
            blockers: visibility.blockers,
            mode: attempt.mode,
            support: support.name || 'unknown',
            supportCouldBeCreated,
            score: current.distanceTo(standCenter) + horizontalDistance * 0.8 + verticalDistance * 2 + riskyAbovePenalty,
            reachDistance,
            horizontalDistance,
            verticalDistance,
        });
    }

    return candidates.sort((left, right) => left.score - right.score);
}

function gravelCandidateReason(analysis, standCandidates, context = {}) {
    if (analysis.dangerous) {
        return 'dangerous_location';
    }
    if (context.waterAdjacentCluster && !context.dryTopPillar) {
        return context.pillarTopAbove === 'water'
            ? 'water_directly_on_gravel_pillar'
            : 'water_adjacent_patch_non_pillar';
    }
    if (analysis.enclosed) {
        return 'enclosed_by_blocks';
    }
    if (analysis.underwater && !context.waterAdjacentCluster) {
        return 'underwater';
    }
    if (!standCandidates.length) {
        return analysis.accessibleFaces.some(face => face.includes('liquid'))
            ? 'path_requires_entering_liquid'
            : 'no_safe_standing_position';
    }
    return null;
}

function buildGravelCandidate(bot, block, cluster, options = {}) {
    const analysis = blockExposureAnalysis(bot, block, 'gravel');
    const waterAdjacentCluster = clusterTouchesLiquid(bot, cluster, 'water');
    const pillar = gravelPillarInfo(bot, block, cluster);
    const dryTopPillar = !waterAdjacentCluster || pillar.dryTop;
    const standCandidates = findGravelStandCandidates(bot, block, options);
    const hardReason = gravelCandidateReason(analysis, standCandidates, {
        waterAdjacentCluster,
        dryTopPillar,
        pillarTopAbove: pillar.aboveTop?.name || 'unknown',
    });
    if (hardReason) {
        return {
            accepted: false,
            reason: hardReason,
            analysis,
            standCandidates,
        };
    }
    const stand = standCandidates[0];
    const clusterSize = cluster?.blocks?.length || 1;
    const distance = (bot?.entity?.position || block.position).distanceTo(block.position);
    const verticalPenalty = Math.abs((bot?.entity?.position?.y || block.position.y) - block.position.y) * 1.2;
    const coveredPenalty = analysis.coveredAbove ? 5 : 0;
    const sideOnlyPenalty = !analysis.accessibleFaces.includes('top') ? 3 : 0;
    const wetPatchPenalty = waterAdjacentCluster ? 8 : 0;
    const obstructionPenalty = (stand.blockers?.length || 0) * 5;
    const clusterBonus = Math.min(clusterSize, 8) * 0.6;
    const score = stand.score + distance * 0.25 + verticalPenalty + coveredPenalty + sideOnlyPenalty + wetPatchPenalty + obstructionPenalty - clusterBonus;
    return {
        accepted: true,
        block,
        blockType: 'gravel',
        cluster,
        clusterSize,
        waterAdjacentCluster,
        pillarTop: pillar.top?.position || block.position,
        pillarTopAbove: pillar.aboveTop?.name || 'unknown',
        stand,
        standCandidates,
        alternateStands: standCandidates.slice(1, 5),
        analysis,
        score,
    };
}

export function findCollectableGravel(bot, range = 64, options = {}) {
    const audit = options.audit || null;
    const rawBlocks = scanLoadedBlocksByName(bot, 'gravel', range, options.scanCount || BLOCK_SEARCH_SCAN_COUNT);
    if (audit) {
        audit.rawCount = rawBlocks.length;
    }

    const clusterCache = new Map();
    const candidates = [];
    for (const block of rawBlocks) {
        const key = positionKey(block.position);
        let cluster = clusterCache.get(key);
        if (!cluster) {
            cluster = floodFillBlockCluster(bot, block.position, 'gravel', { maxBlocks: GRAVEL_CLUSTER_MAX_BLOCKS });
            for (const clusterBlock of cluster.blocks) {
                clusterCache.set(positionKey(clusterBlock.position), cluster);
            }
        }
        const candidate = buildGravelCandidate(bot, block, cluster, options);
        const entry = {
            position: formatVec(block.position),
            block: block.name,
            above: safeBlockAt(bot, block.position.offset(0, 1, 0)).name,
            below: safeBlockAt(bot, block.position.offset(0, -1, 0)).name,
            neighbors: neighborSummary(bot, block, 'gravel'),
            accessibleFaces: candidate.analysis.accessibleFaces.join('|') || 'none',
            clusterSize: cluster.blocks.length,
            standAttempts: candidate.standCandidates.length,
        };
        if (!candidate.accepted) {
            countAuditRejection(audit, candidate.reason);
            addAuditInspection(audit, {
                ...entry,
                decision: 'reject',
                reason: candidate.reason,
            });
            continue;
        }
        candidates.push(candidate);
        addAuditInspection(audit, {
            ...entry,
            bestStand: formatVec(candidate.stand.position),
            decision: 'candidate',
            score: candidate.score,
        });
    }

    const probeLimit = Number.parseInt(options.pathProbeLimit || BLOCK_SEARCH_PATH_PROBE_LIMIT, 10);
    const probed = candidates
        .sort((left, right) => left.score - right.score)
        .slice(0, probeLimit)
        .map((candidate) => {
            const path = estimateDryStandPath(bot, candidate, options);
            const pathPenalty = path.status === 'success'
                ? path.cost
                : path.status === 'unavailable'
                    ? 0
                    : 10000 + (Number.isFinite(path.cost) ? path.cost : 0);
            const totalCost = candidate.score + pathPenalty;
            if (path.status !== 'success' && path.status !== 'unavailable') {
                countAuditRejection(audit, 'unreachable_path');
            }
            return {
                ...candidate,
                path,
                totalCost,
            };
        });

    const pathWasAvailable = probed.some(candidate => candidate.path.status !== 'unavailable');
    const reachable = probed.filter(candidate => candidate.path.status === 'success');
    const pool = reachable.length > 0
        ? reachable
        : pathWasAvailable
            ? []
            : probed;
    const selected = pool.sort((left, right) => left.totalCost - right.totalCost)[0] || null;
    if (audit) {
        audit.acceptedCount = candidates.length;
        if (rawBlocks.length === 0) {
            countAuditRejection(audit, 'no_raw_gravel_loaded');
        }
        if (!selected && candidates.length > 0 && pathWasAvailable) {
            countAuditRejection(audit, 'unreachable_path');
        }
        if (selected) {
            audit.selected = {
                position: formatVec(selected.block.position),
                stand: formatVec(selected.stand.position),
                pathStatus: selected.path.status,
                score: selected.totalCost,
                reason: `cluster_size=${selected.clusterSize}`,
            };
        }
    }
    return selected;
}

function chooseReachableFluidCandidate(bot, candidates, audit, options = {}) {
    const probeLimit = Number.parseInt(options.pathProbeLimit || WATER_REGION_PATH_PROBE_LIMIT, 10);
    const probed = candidates
        .sort((left, right) => left.score - right.score)
        .slice(0, probeLimit)
        .map((candidate) => {
            const path = estimateDryStandPath(bot, candidate, options);
            const pathPenalty = path.status === 'success'
                ? path.cost
                : path.status === 'unavailable'
                    ? 0
                    : 10000 + (Number.isFinite(path.cost) ? path.cost : 0);
            return {
                ...candidate,
                path,
                totalCost: candidate.score + pathPenalty,
            };
        });

    const pathWasAvailable = probed.some(candidate => candidate.path.status !== 'unavailable');
    const reachable = probed.filter(candidate => candidate.path.status === 'success');
    const pool = reachable.length > 0
        ? reachable
        : pathWasAvailable
            ? []
            : probed;

    const selected = pool.sort((left, right) => left.totalCost - right.totalCost)[0] || null;
    if (audit) {
        audit.acceptedCount = candidates.length;
        if (!selected && candidates.length > 0 && pathWasAvailable) {
            countAuditRejection(audit, 'unreachable_path');
        }
        if (selected) {
            audit.selected = {
                position: formatVec(selected.block.position),
                stand: formatVec(selected.stand.position),
                pathStatus: selected.path.status,
                score: selected.totalCost,
                reason: `region_size=${selected.regionSize}`,
            };
        }
    }
    return selected;
}

function findCollectableWaterCandidate(bot, range = 64, options = {}) {
    const audit = options.audit || null;
    const candidates = findCollectableFluidRegions(bot, 'water', range, options);
    return chooseReachableFluidCandidate(bot, candidates, audit, options);
}

export function findCollectableSurfaceWater(bot, range = 64, options = {}) {
    return findCollectableWaterCandidate(bot, range, options);
}

export function findCollectablePond(bot, range = 64, options = {}) {
    return findCollectableWaterCandidate(bot, range, options);
}

export function findCollectableWaterSource(bot, range = 64, options = {}) {
    return findCollectableWaterCandidate(bot, range, options);
}

function rememberFluidBucketTarget(bot, candidate) {
    if (!bot || !candidate?.block?.position) {
        return;
    }
    bot._mindcraftFluidBucketTarget = {
        blockType: candidate.block.name,
        structureType: candidate.structureType || null,
        position: candidate.block.position.clone ? candidate.block.position.clone() : toVec3(candidate.block.position),
        stand: candidate.stand?.position
            ? (candidate.stand.position.clone ? candidate.stand.position.clone() : toVec3(candidate.stand.position))
            : null,
        createdAt: Date.now(),
    };
}

function getRememberedFluidBucketTarget(bot, blockType) {
    const remembered = bot?._mindcraftFluidBucketTarget;
    if (!remembered || remembered.blockType !== blockType || !remembered.position) {
        return null;
    }
    const block = safeBlockAt(bot, remembered.position);
    if (!isSourceFluidBlock(block, blockType)) {
        return null;
    }
    return block;
}

function clearRememberedFluidBucketTarget(bot, blockType = null) {
    if (!bot?._mindcraftFluidBucketTarget) {
        return;
    }
    if (!blockType || bot._mindcraftFluidBucketTarget.blockType === blockType) {
        delete bot._mindcraftFluidBucketTarget;
    }
}

function rememberBlockCollectTarget(bot, blockType, block) {
    if (!bot || !block?.position) {
        return;
    }
    bot._mindcraftBlockCollectTarget = {
        blockType,
        position: block.position.clone ? block.position.clone() : toVec3(block.position),
        createdAt: Date.now(),
    };
}

function getRememberedBlockCollectTarget(bot, blockTypes = [], exclude = null) {
    const remembered = bot?._mindcraftBlockCollectTarget;
    if (!remembered?.position || !blockTypes.includes(remembered.blockType)) {
        return null;
    }
    if (Date.now() - Number(remembered.createdAt || 0) > 120000) {
        delete bot._mindcraftBlockCollectTarget;
        return null;
    }
    if (exclude?.some(position => positionKey(position) === positionKey(remembered.position))) {
        return null;
    }
    const block = safeBlockAt(bot, remembered.position);
    return blockTypes.includes(block?.name) ? block : null;
}

function clearRememberedBlockCollectTarget(bot, blockType = null) {
    if (!bot?._mindcraftBlockCollectTarget) {
        return;
    }
    if (!blockType || bot._mindcraftBlockCollectTarget.blockType === blockType) {
        delete bot._mindcraftBlockCollectTarget;
    }
}

export function findFluidBucketStandCandidates(bot, block, options = {}) {
    const maxRadius = options.maxRadius || 3;
    const maxReach = options.maxReach || 4.5;
    const requireVisible = options.requireVisible !== false;
    const eyeHeight = bot?.entity?.eyeHeight || 1.62;
    const source = block.position;
    const targetCenter = source.offset(0.5, 0.5, 0.5);
    const current = bot?.entity?.position || targetCenter;
    const candidates = [];

    for (let yOffset = -1; yOffset <= 2; yOffset++) {
        for (let dx = -maxRadius; dx <= maxRadius; dx++) {
            for (let dz = -maxRadius; dz <= maxRadius; dz++) {
                if (dx === 0 && dz === 0) {
                    continue;
                }
                const horizontalDistance = Math.sqrt(dx * dx + dz * dz);
                if (horizontalDistance > maxRadius) {
                    continue;
                }
                const feet = source.offset(dx, yOffset, dz);
                if (!canStandDryAt(bot, feet)) {
                    continue;
                }
                const eye = feet.offset(0.5, eyeHeight, 0.5);
                const reachDistance = eye.distanceTo(targetCenter);
                if (reachDistance > maxReach) {
                    continue;
                }
                const visibility = analyzeFluidVisibilityFrom(bot, block, feet, eyeHeight);
                if (requireVisible && !visibility.lookTarget) {
                    continue;
                }
                const standCenter = feet.offset(0.5, 0, 0.5);
                const preferredDistancePenalty = Math.abs(horizontalDistance - 2);
                const yPenalty = yOffset < 0 ? 2 : Math.abs(yOffset - 1) * 0.25;
                const score = current.distanceTo(standCenter) + preferredDistancePenalty * 1.5 + yPenalty;
                candidates.push({
                    position: feet,
                    lookTarget: visibility.lookTarget,
                    blockers: visibility.blockers,
                    score,
                    reachDistance,
                    horizontalDistance,
                });
            }
        }
    }

    return candidates.sort((a, b) => a.score - b.score);
}

function isUnsafeExposureBlockForStand(block, standPosition) {
    const pos = block?.position;
    if (!pos) {
        return true;
    }
    const stand = toVec3(standPosition);
    return isSameBlockPosition(pos, stand) ||
        isSameBlockPosition(pos, stand.offset(0, 1, 0)) ||
        isSameBlockPosition(pos, stand.offset(0, -1, 0));
}

function isDiggableFluidExposureBlock(block) {
    if (!block || isLiquidBlock(block) || isEmptyBlock(block)) {
        return false;
    }
    if (['bedrock', 'barrier', 'command_block', 'chain_command_block', 'repeating_command_block'].includes(block.name)) {
        return false;
    }
    return block.diggable !== false;
}

export function findFluidBucketExposurePlan(bot, block, candidates = null) {
    const dryCandidates = candidates || findFluidBucketStandCandidates(bot, block, { requireVisible: false });
    for (const candidate of dryCandidates.slice(0, 12)) {
        for (const blocker of candidate.blockers || []) {
            if (!isDiggableFluidExposureBlock(blocker)) {
                continue;
            }
            if (isUnsafeExposureBlockForStand(blocker, candidate.position)) {
                continue;
            }
            const eye = candidate.position.offset(0.5, bot?.entity?.eyeHeight || 1.62, 0.5);
            if (eye.distanceTo(blocker.position.offset(0.5, 0.5, 0.5)) > 4.5) {
                continue;
            }
            return {
                stand: candidate,
                block: blocker,
            };
        }
    }
    return null;
}

function fluidClearanceBlockOffsets(block, standPosition) {
    const source = block.position;
    const stand = toVec3(standPosition);
    const dx = stand.x - source.x;
    const dz = stand.z - source.z;
    const preferred = Math.abs(dx) >= Math.abs(dz)
        ? new Vec3(Math.sign(dx) || 1, 0, 0)
        : new Vec3(0, 0, Math.sign(dz) || 1);
    const offsets = [
        new Vec3(0, 1, 0),
        preferred,
        new Vec3(1, 0, 0),
        new Vec3(-1, 0, 0),
        new Vec3(0, 0, 1),
        new Vec3(0, 0, -1),
    ];
    const seen = new Set();
    return offsets.filter(offset => {
        const key = formatVec(source.plus(offset));
        if (seen.has(key)) {
            return false;
        }
        seen.add(key);
        return true;
    });
}

export function findFluidBucketClearancePlan(bot, block, candidates = null) {
    const dryCandidates = candidates || findFluidBucketStandCandidates(bot, block, { requireVisible: false });
    for (const candidate of dryCandidates.slice(0, 12)) {
        for (const offset of fluidClearanceBlockOffsets(block, candidate.position)) {
            const blocker = safeBlockAt(bot, block.position.plus(offset));
            if (!isDiggableFluidExposureBlock(blocker)) {
                continue;
            }
            if (isUnsafeExposureBlockForStand(blocker, candidate.position)) {
                continue;
            }
            const eye = candidate.position.offset(0.5, bot?.entity?.eyeHeight || 1.62, 0.5);
            if (eye.distanceTo(blocker.position.offset(0.5, 0.5, 0.5)) > 4.5) {
                continue;
            }
            return {
                stand: candidate,
                block: blocker,
            };
        }
    }
    return null;
}

async function digFluidExposurePlan(bot, block, plan, actionLabel = 'Exposed') {
    if (!plan) {
        return false;
    }
    const stand = await goToFluidBucketStand(bot, block, [plan.stand]);
    if (!stand || botIsInLiquid(bot)) {
        log(bot, `Aborting fluid exposure: no dry reachable perch.`);
        return false;
    }

    const exposureBlock = safeBlockAt(bot, plan.block.position);
    if (!isDiggableFluidExposureBlock(exposureBlock)) {
        return false;
    }
    try {
        if (bot.game?.gameMode !== 'creative') {
            await bot.tool.equipForBlock(exposureBlock);
            const itemId = bot.heldItem ? bot.heldItem.type : null;
            if (typeof exposureBlock.canHarvest === 'function' && !exposureBlock.canHarvest(itemId)) {
                log(bot, `Don't have right tools to expose ${block.name}; blocked by ${exposureBlock.name}.`);
                return false;
            }
        }
        await bot.dig(exposureBlock, true);
        await sleep(650);
        if (botIsInLiquid(bot)) {
            log(bot, `Aborting bucket pickup: exposure put Andy in liquid.`);
            return false;
        }
        log(bot, `${actionLabel} ${block.name} by breaking ${exposureBlock.name} at ${formatVec(exposureBlock.position)} from dry perch.`);
        return true;
    } catch (err) {
        log(bot, `Failed to expose ${block.name}: ${err.message || err}.`);
        return false;
    }
}

async function exposeFluidForBucket(bot, block, dryCandidates) {
    return await digFluidExposurePlan(bot, block, findFluidBucketExposurePlan(bot, block, dryCandidates));
}

async function clearMoreFluidForBucket(bot, block, dryCandidates) {
    return await digFluidExposurePlan(
        bot,
        block,
        findFluidBucketClearancePlan(bot, block, dryCandidates),
        'Cleared more visible space around',
    );
}

async function tryBucketPickupFromStand(bot, block, stand, expectedBucketName) {
    if (botIsInLiquid(bot)) {
        log(bot, `Aborting ${block.name} pickup: Andy is in liquid before bucket use.`);
        return false;
    }

    const equipped = await equip(bot, 'bucket');
    if (!equipped) {
        log(bot, `Could not equip bucket.`);
        return false;
    }

    const beforeFilledCount = inventoryCount(bot, expectedBucketName);
    const target = findVisibleFluidLookTarget(bot, block, botFeetBlock(bot)) || stand.lookTarget || block.position.offset(0.5, 0.9, 0.5);
    const shouldSneak = block.name === 'lava' && typeof bot?.setControlState === 'function';
    const previousSneak = Boolean(bot?.controlState?.sneak);
    if (shouldSneak) {
        bot.setControlState('sprint', false);
        bot.setControlState('sneak', true);
    }
    const attempts = [
        async () => {
            await bot.lookAt(target, true);
            if (botIsInLiquid(bot)) {
                throw new Error('Andy entered liquid before bucket use');
            }
            if (typeof bot.blockAtCursor === 'function') {
                const cursorBlock = bot.blockAtCursor(5);
                if (cursorBlock && !cursorBlock.position.equals(block.position)) {
                    log(bot, `Cursor ray sees ${cursorBlock.name} at ${formatVec(cursorBlock.position)}; still using bucket because fluids are not normal raycast blocks.`);
                }
            }
            await bot.activateItem();
        },
        async () => {
            await bot.activateBlock(block);
        },
    ];

    try {
        for (let i = 0; i < attempts.length; i++) {
            try {
                await attempts[i]();
                await sleep(650);
                if (botIsInLiquid(bot)) {
                    log(bot, `Aborting ${block.name} pickup: Andy entered liquid after bucket attempt.`);
                    return false;
                }
                if (fluidPickupSucceeded(bot, block, expectedBucketName, beforeFilledCount)) {
                    log(bot, `Collected ${block.name} with bucket from dry spot ${formatVec(stand.position)}.`);
                    return true;
                }
            } catch (err) {
                log(bot, `Bucket pickup attempt ${i + 1} failed: ${err.message || err}.`);
            }
        }
        return false;
    } finally {
        if (shouldSneak) {
            bot.setControlState('sneak', previousSneak);
        }
    }
}

async function goToFluidBucketStand(bot, block, candidates) {
    if (!candidates.length) {
        log(bot, `No dry standing spot found near source ${block.name} at ${formatVec(block.position)}.`);
        return null;
    }

    for (const candidate of candidates.slice(0, 8)) {
        try {
            if (bot.modes?.isOn?.('cheat')) {
                const moved = await goToPosition(bot, candidate.position.x, candidate.position.y, candidate.position.z, 0);
                if (moved && !botIsInLiquid(bot)) {
                    return candidate;
                }
                continue;
            }
            bot.pathfinder.setMovements(makeDryFluidBucketMovements(bot));
            await bot.pathfinder.goto(new pf.goals.GoalBlock(candidate.position.x, candidate.position.y, candidate.position.z));
            if (!botIsInLiquid(bot)) {
                return candidate;
            }
        } catch (err) {
            log(bot, `Could not reach dry bucket spot ${formatVec(candidate.position)}: ${err.message || err}.`);
        }
    }
    return null;
}

async function useBucketOnFluidSource(bot, block) {
    const expectedBucketName = `${block.name}_bucket`;
    if (botIsInLiquid(bot)) {
        log(bot, `Aborting ${block.name} pickup: Andy is already in liquid.`);
        return false;
    }

    let candidates = findFluidBucketStandCandidates(bot, block);
    if (candidates.length === 0) {
        const dryCandidates = findFluidBucketStandCandidates(bot, block, { requireVisible: false });
        if (await exposeFluidForBucket(bot, block, dryCandidates)) {
            candidates = findFluidBucketStandCandidates(bot, safeBlockAt(bot, block.position));
        }
    }

    let currentBlock = safeBlockAt(bot, block.position);
    if (!isLiquidBlock(currentBlock)) {
        log(bot, `${block.name} source at ${formatVec(block.position)} is no longer present.`);
        return false;
    }

    let stand = await goToFluidBucketStand(bot, currentBlock, candidates);
    if (!stand) {
        log(bot, `Could not find a dry reachable spot to collect ${block.name}.`);
        return false;
    }
    if (botIsInLiquid(bot)) {
        log(bot, `Aborting ${block.name} pickup: Andy entered liquid while moving to bucket perch.`);
        return false;
    }

    if (await tryBucketPickupFromStand(bot, currentBlock, stand, expectedBucketName)) {
        return true;
    }

    if (botIsInLiquid(bot)) {
        return false;
    }

    log(bot, `Bucket click did not collect ${block.name}; trying to clear more visible space around the source.`);
    const dryCandidates = findFluidBucketStandCandidates(bot, currentBlock, { requireVisible: false });
    if (await clearMoreFluidForBucket(bot, currentBlock, [stand, ...dryCandidates])) {
        currentBlock = safeBlockAt(bot, block.position);
        if (isLiquidBlock(currentBlock)) {
            candidates = findFluidBucketStandCandidates(bot, currentBlock);
            stand = await goToFluidBucketStand(bot, currentBlock, candidates);
            if (stand && !botIsInLiquid(bot) && await tryBucketPickupFromStand(bot, currentBlock, stand, expectedBucketName)) {
                return true;
            }
        }
    }

    log(bot, `Failed to collect ${block.name} with bucket from ${formatVec(block.position)}.`);
    return false;
}

export function checkCraftingTableWorkspace(bot, feetPos = null) {
    const feet = feetPos ? toVec3(feetPos) : new Vec3(
        Math.floor(bot?.entity?.position?.x || 0),
        Math.floor(bot?.entity?.position?.y || 0),
        Math.floor(bot?.entity?.position?.z || 0),
    );
    if (!isSolidSupport(safeBlockAt(bot, feet.offset(0, -1, 0)))) {
        return { ok: false, reason: 'no_solid_floor', position: feet };
    }
    if (!isEmptyBlock(safeBlockAt(bot, feet)) || !isEmptyBlock(safeBlockAt(bot, feet.offset(0, 1, 0)))) {
        return { ok: false, reason: 'blocked_headroom', position: feet };
    }

    const openSides = HORIZONTAL_DIRS.filter(dir => canStandAt(bot, feet.plus(dir))).length;
    if (openSides < 1) {
        return { ok: false, reason: 'narrow_hole', position: feet };
    }

    const hasPlacementFace = HORIZONTAL_DIRS.some(dir => isSolidSupport(safeBlockAt(bot, feet.plus(dir).offset(0, -1, 0))));
    if (!hasPlacementFace) {
        return { ok: false, reason: 'no_adjacent_placement_face', position: feet };
    }
    return { ok: true, reason: 'ok', position: feet };
}

function isDiggableForCraftingTableHoleRepair(block) {
    return !!block &&
        !isEmptyBlock(block) &&
        !['bedrock', 'barrier', 'water', 'lava', 'crafting_table'].includes(block.name);
}

export function findCraftingTableHoleRepairPlan(bot, feetPos = null) {
    const feet = feetPos ? toVec3(feetPos) : new Vec3(
        Math.floor(bot?.entity?.position?.x || 0),
        Math.floor(bot?.entity?.position?.y || 0),
        Math.floor(bot?.entity?.position?.z || 0),
    );
    const directions = [
        { label: '+X', dir: new Vec3(1, 0, 0) },
        { label: '-X', dir: new Vec3(-1, 0, 0) },
        { label: '+Z', dir: new Vec3(0, 0, 1) },
        { label: '-Z', dir: new Vec3(0, 0, -1) },
    ];

    for (const { label, dir } of directions) {
        const sideFeet = feet.plus(dir);
        const sideHead = sideFeet.offset(0, 1, 0);
        const footBlock = safeBlockAt(bot, sideFeet);
        const headBlock = safeBlockAt(bot, sideHead);
        const blocksToDig = [];

        if (isDiggableForCraftingTableHoleRepair(footBlock)) {
            blocksToDig.push(footBlock);
        }
        if (isDiggableForCraftingTableHoleRepair(headBlock)) {
            blocksToDig.push(headBlock);
        }
        if (blocksToDig.length > 0 || (isEmptyBlock(footBlock) && isEmptyBlock(headBlock))) {
            return {
                direction: label,
                placePosition: sideFeet,
                blocksToDig,
            };
        }
    }
    return null;
}

async function repairCraftingTableWorkspace(bot) {
    const check = checkCraftingTableWorkspace(bot);
    if (check.ok) {
        return { ok: true, repaired: false, placePosition: null };
    }
    if (check.reason !== 'narrow_hole' && check.reason !== 'no_adjacent_placement_face') {
        return { ok: false, repaired: false, placePosition: null };
    }

    log(bot, `[CRAFT_TABLE_HOLE_REPAIR] detected narrow hole`);
    const plan = findCraftingTableHoleRepairPlan(bot, check.position);
    if (!plan) {
        log(bot, `[CRAFT_TABLE_HOLE_REPAIR] failed to create side workspace`);
        return { ok: false, repaired: false, placePosition: null };
    }

    for (const block of plan.blocksToDig) {
        log(bot, `[CRAFT_TABLE_HOLE_REPAIR] digging side block at ${formatVec(block.position)} direction=${plan.direction}`);
        const dug = await breakBlockAt(bot, block.position.x, block.position.y, block.position.z);
        if (!dug) {
            log(bot, `[CRAFT_TABLE_HOLE_REPAIR] failed to create side workspace`);
            return { ok: false, repaired: false, placePosition: plan.placePosition };
        }
        await new Promise(resolve => setTimeout(resolve, 200));
    }

    return { ok: true, repaired: true, placePosition: plan.placePosition };
}

function timestampForFilename(date = new Date()) {
    return date.toISOString().replace(/[:.]/g, '-');
}

function getBotLogDirectory(bot) {
    const botName = bot?.username || bot?.name || 'andy';
    return botLogDirectory(botName, 'functional');
}

export function createReplayActionLog(bot, prefix = 'andy_log') {
    /**
     * Create an action replay log file for this bot and return its path.
     * @param {MinecraftBot} bot, reference to the minecraft bot.
     * @param {string} prefix, filename prefix such as "andy_log" or "andy_replay_compare".
     * @returns {string} path to the created log file.
     * @example
     * const logPath = skills.createReplayActionLog(bot, "andy_log");
     **/
    const safePrefix = String(prefix || 'andy_log').replace(/[^a-zA-Z0-9_-]/g, '_');
    const logDir = getBotLogDirectory(bot);
    mkdirSync(logDir, { recursive: true });
    const logPath = path.resolve(logDir, `${safePrefix}_${timestampForFilename()}.txt`);
    writeFileSync(logPath, '', 'utf8');
    return logPath;
}

export function appendReplayActionLog(bot, logPath, line) {
    /**
     * Append one line to a replay action log file.
     * @param {MinecraftBot} bot, reference to the minecraft bot.
     * @param {string} logPath, path returned by skills.createReplayActionLog.
     * @param {string} line, line to append.
     * @returns {boolean} true if the line was written.
     * @example
     * skills.appendReplayActionLog(bot, logPath, "ACTION break_block item=dirt ...");
     **/
    if (!logPath || !line) {
        return false;
    }
    appendFileSync(logPath, `${line}\n`, 'utf8');
    appendShortTermMemoryAction(bot, line);
    return true;
}

async function autoLight(bot) {
    if (world.shouldPlaceTorch(bot)) {
        try {
            const pos = world.getPosition(bot);
            return await placeBlock(bot, 'torch', pos.x, pos.y, pos.z, 'bottom', true);
        } catch (err) {return false;}
    }
    return false;
}

async function equipHighestAttack(bot) {
    let weapons = bot.inventory.items().filter(item => item.name.includes('sword') || (item.name.includes('axe') && !item.name.includes('pickaxe')));
    if (weapons.length === 0)
        weapons = bot.inventory.items().filter(item => item.name.includes('pickaxe') || item.name.includes('shovel'));
    if (weapons.length === 0)
        return;
    weapons.sort((a, b) => a.attackDamage < b.attackDamage);
    let weapon = weapons[0];
    if (weapon)
        await bot.equip(weapon, 'hand');
}

export async function craftRecipe(bot, itemName, num=1) {
    /**
     * Attempt to craft the given item name from a recipe. May craft many items.
     * @param {MinecraftBot} bot, reference to the minecraft bot.
     * @param {string} itemName, the item name to craft.
     * @returns {Promise<boolean>} true if the recipe was crafted, false otherwise.
     * @example
     * await skills.craftRecipe(bot, "stick");
     **/
    let placedTable = false;

    if (mc.getItemCraftingRecipes(itemName).length == 0) {
        log(bot, `${itemName} is either not an item, or it does not have a crafting recipe!`);
        return false;
    }

    // get recipes that don't require a crafting table
    let recipes = bot.recipesFor(mc.getItemId(itemName), null, 1, null);
    let craftingTable = null;
    const craftingTableRange = 16;
    placeTable: if (!recipes || recipes.length === 0) {
        recipes = bot.recipesFor(mc.getItemId(itemName), null, 1, true);
        if(!recipes || recipes.length === 0) break placeTable; //Don't bother going to the table if we don't have the required resources.

        // Look for crafting table
        craftingTable = world.getNearestBlock(bot, 'crafting_table', craftingTableRange);
        if (craftingTable === null){

            // Try to place crafting table
            let hasTable = world.getInventoryCounts(bot)['crafting_table'] > 0;
            if (hasTable) {
                const workspaceRepair = await repairCraftingTableWorkspace(bot);
                let pos = workspaceRepair.placePosition || world.getNearestFreeSpace(bot, 1, 6);
                const placed = await placeBlock(bot, 'crafting_table', pos.x, pos.y, pos.z);
                if (workspaceRepair.repaired && placed) {
                    log(bot, `[CRAFT_TABLE_HOLE_REPAIR] placed crafting_table at ${formatVec(pos)}`);
                }
                craftingTable = world.getNearestBlock(bot, 'crafting_table', craftingTableRange);
                if (craftingTable) {
                    recipes = bot.recipesFor(mc.getItemId(itemName), null, 1, craftingTable);
                    placedTable = true;
                }
            }
            else {
                log(bot, `Crafting ${itemName} requires a crafting table.`)
                return false;
            }
        }
        else {
            recipes = bot.recipesFor(mc.getItemId(itemName), null, 1, craftingTable);
        }
    }
    if (!recipes || recipes.length === 0) {
        log(bot, `You do not have the resources to craft a ${itemName}. It requires: ${Object.entries(mc.getItemCraftingRecipes(itemName)[0][0]).map(([key, value]) => `${key}: ${value}`).join(', ')}.`);
        if (placedTable) {
            await collectBlock(bot, 'crafting_table', 1);
        }
        return false;
    }

    if (craftingTable && bot.entity.position.distanceTo(craftingTable.position) > 4) {
        await goToNearestBlock(bot, 'crafting_table', 4, craftingTableRange);
    }

    const recipe = recipes[0];
    console.log('crafting...');
    //Check that the agent has sufficient items to use the recipe `num` times.
    const inventory = world.getInventoryCounts(bot); //Items in the agents inventory
    const requiredIngredients = mc.ingredientsFromPrismarineRecipe(recipe); //Items required to use the recipe once.
    const craftLimit = mc.calculateLimitingResource(inventory, requiredIngredients);

    await bot.craft(recipe, Math.min(craftLimit.num, num), craftingTable);
    if(craftLimit.num<num) log(bot, `Not enough ${craftLimit.limitingResource} to craft ${num}, crafted ${craftLimit.num}. You now have ${world.getInventoryCounts(bot)[itemName]} ${itemName}.`);
    else log(bot, `Successfully crafted ${itemName}, you now have ${world.getInventoryCounts(bot)[itemName]} ${itemName}.`);
    if (placedTable) {
        await collectBlock(bot, 'crafting_table', 1);
    }

    //Equip any armor the bot may have crafted.
    //There is probablly a more efficient method than checking the entire inventory but this is all mineflayer-armor-manager provides. :P
    bot.armorManager.equipAll();

    return true;
}

export async function wait(bot, milliseconds) {
    /**
     * Waits for the given number of milliseconds.
     * @param {MinecraftBot} bot, reference to the minecraft bot.
     * @param {number} milliseconds, the number of milliseconds to wait.
     * @returns {Promise<boolean>} true if the wait was successful, false otherwise.
     * @example
     * await skills.wait(bot, 1000);
     **/
    // setTimeout is disabled to prevent unawaited code, so this is a safe alternative that enables interrupts
    let timeLeft = milliseconds;
    let startTime = Date.now();

    while (timeLeft > 0) {
        if (bot.interrupt_code) return false;

        let waitTime = Math.min(2000, timeLeft);
        await new Promise(resolve => setTimeout(resolve, waitTime));

        let elapsed = Date.now() - startTime;
        timeLeft = milliseconds - elapsed;
    }
    return true;
}

export async function smeltItem(bot, itemName, num=1) {
    /**
     * Puts 1 coal in furnace and smelts the given item name, waits until the furnace runs out of fuel or input items.
     * @param {MinecraftBot} bot, reference to the minecraft bot.
     * @param {string} itemName, the item name to smelt. Ores must contain "raw" like raw_iron.
     * @param {number} num, the number of items to smelt. Defaults to 1.
     * @returns {Promise<boolean>} true if the item was smelted, false otherwise. Fail
     * @example
     * await skills.smeltItem(bot, "raw_iron");
     * await skills.smeltItem(bot, "beef");
     **/

    if (!mc.isSmeltable(itemName)) {
        log(bot, `Cannot smelt ${itemName}. Hint: make sure you are smelting the 'raw' item.`);
        return false;
    }

    let placedFurnace = false;
    let furnaceBlock = undefined;
    const furnaceRange = 16;
    furnaceBlock = world.getNearestBlock(bot, 'furnace', furnaceRange);
    if (!furnaceBlock){
        // Try to place furnace
        let hasFurnace = world.getInventoryCounts(bot)['furnace'] > 0;
        if (hasFurnace) {
            let pos = world.getNearestFreeSpace(bot, 1, furnaceRange);
            await placeBlock(bot, 'furnace', pos.x, pos.y, pos.z);
            furnaceBlock = world.getNearestBlock(bot, 'furnace', furnaceRange);
            placedFurnace = true;
        }
    }
    if (!furnaceBlock){
        log(bot, `There is no furnace nearby and you have no furnace.`)
        return false;
    }
    if (bot.entity.position.distanceTo(furnaceBlock.position) > 4) {
        await goToNearestBlock(bot, 'furnace', 4, furnaceRange);
    }
    bot.modes.pause('unstuck');
    await bot.lookAt(furnaceBlock.position);

    console.log('smelting...');
    const furnace = await bot.openFurnace(furnaceBlock);
    // check if the furnace is already smelting something
    let input_item = furnace.inputItem();
    if (input_item && input_item.type !== mc.getItemId(itemName) && input_item.count > 0) {
        // TODO: check if furnace is currently burning fuel. furnace.fuel is always null, I think there is a bug.
        // This only checks if the furnace has an input item, but it may not be smelting it and should be cleared.
        log(bot, `The furnace is currently smelting ${mc.getItemName(input_item.type)}.`);
        if (placedFurnace)
            await collectBlock(bot, 'furnace', 1);
        return false;
    }
    // check if the bot has enough items to smelt
    let inv_counts = world.getInventoryCounts(bot);
    if (!inv_counts[itemName] || inv_counts[itemName] < num) {
        log(bot, `You do not have enough ${itemName} to smelt.`);
        if (placedFurnace)
            await collectBlock(bot, 'furnace', 1);
        return false;
    }

    // fuel the furnace
    if (!furnace.fuelItem()) {
        let fuel = mc.getSmeltingFuel(bot);
        if (!fuel) {
            log(bot, `You have no fuel to smelt ${itemName}, you need coal, charcoal, or wood.`);
            if (placedFurnace)
                await collectBlock(bot, 'furnace', 1);
            return false;
        }
        log(bot, `Using ${fuel.name} as fuel.`);

        const put_fuel = Math.ceil(num / mc.getFuelSmeltOutput(fuel.name));

        if (fuel.count < put_fuel) {
            log(bot, `You don't have enough ${fuel.name} to smelt ${num} ${itemName}; you need ${put_fuel}.`);
            if (placedFurnace)
                await collectBlock(bot, 'furnace', 1);
            return false;
        }
        await furnace.putFuel(fuel.type, null, put_fuel);
        log(bot, `Added ${put_fuel} ${mc.getItemName(fuel.type)} to furnace fuel.`);
        console.log(`Added ${put_fuel} ${mc.getItemName(fuel.type)} to furnace fuel.`)
    }
    // put the items in the furnace
    await furnace.putInput(mc.getItemId(itemName), null, num);
    // wait for the items to smelt
    let total = 0;
    let smelted_item = null;
    await new Promise(resolve => setTimeout(resolve, 200));
    let last_collected = Date.now();
    while (total < num) {
        await new Promise(resolve => setTimeout(resolve, 1000));
        if (furnace.outputItem()) {
            smelted_item = await furnace.takeOutput();
            if (smelted_item) {
                total += smelted_item.count;
                last_collected = Date.now();
            }
        }
        if (Date.now() - last_collected > 11000) {
            break; // if nothing has been collected in 11 seconds, stop
        }
        if (bot.interrupt_code) {
            break;
        }
    }
    // take all remaining in input/fuel slots
    if (furnace.inputItem()) {
        await furnace.takeInput();
    }
    if (furnace.fuelItem()) {
        await furnace.takeFuel();
    }

    await bot.closeWindow(furnace);

    if (placedFurnace) {
        await collectBlock(bot, 'furnace', 1);
    }
    if (total === 0) {
        log(bot, `Failed to smelt ${itemName}.`);
        return false;
    }
    if (total < num) {
        log(bot, `Only smelted ${total} ${mc.getItemName(smelted_item.type)}.`);
        return false;
    }
    log(bot, `Successfully smelted ${itemName}, got ${total} ${mc.getItemName(smelted_item.type)}.`);
    return true;
}

export async function clearNearestFurnace(bot) {
    /**
     * Clears the nearest furnace of all items.
     * @param {MinecraftBot} bot, reference to the minecraft bot.
     * @returns {Promise<boolean>} true if the furnace was cleared, false otherwise.
     * @example
     * await skills.clearNearestFurnace(bot);
     **/
    let furnaceBlock = world.getNearestBlock(bot, 'furnace', 32);
    if (!furnaceBlock) {
        log(bot, `No furnace nearby to clear.`);
        return false;
    }
    if (bot.entity.position.distanceTo(furnaceBlock.position) > 4) {
        await goToNearestBlock(bot, 'furnace', 4, 32);
    }

    console.log('clearing furnace...');
    const furnace = await bot.openFurnace(furnaceBlock);
    console.log('opened furnace...')
    // take the items out of the furnace
    let smelted_item, intput_item, fuel_item;
    if (furnace.outputItem())
        smelted_item = await furnace.takeOutput();
    if (furnace.inputItem())
        intput_item = await furnace.takeInput();
    if (furnace.fuelItem())
        fuel_item = await furnace.takeFuel();
    console.log(smelted_item, intput_item, fuel_item)
    let smelted_name = smelted_item ? `${smelted_item.count} ${smelted_item.name}` : `0 smelted items`;
    let input_name = intput_item ? `${intput_item.count} ${intput_item.name}` : `0 input items`;
    let fuel_name = fuel_item ? `${fuel_item.count} ${fuel_item.name}` : `0 fuel items`;
    log(bot, `Cleared furnace, received ${smelted_name}, ${input_name}, and ${fuel_name}.`);
    return true;

}


export async function attackNearest(bot, mobType, kill=true) {
    /**
     * Attack mob of the given type.
     * @param {MinecraftBot} bot, reference to the minecraft bot.
     * @param {string} mobType, the type of mob to attack.
     * @param {boolean} kill, whether or not to continue attacking until the mob is dead. Defaults to true.
     * @returns {Promise<boolean>} true if the mob was attacked, false if the mob type was not found.
     * @example
     * await skills.attackNearest(bot, "zombie", true);
     **/
    bot.modes.pause('cowardice');
    if (mobType === 'drowned' || mobType === 'cod' || mobType === 'salmon' || mobType === 'tropical_fish' || mobType === 'squid')
        bot.modes.pause('self_preservation'); // so it can go underwater. TODO: have an drowning mode so we don't turn off all self_preservation
    const mob = world.getNearbyEntities(bot, 24).find(entity => entity.name === mobType);
    if (mob) {
        return await attackEntity(bot, mob, kill);
    }
    log(bot, 'Could not find any '+mobType+' to attack.');
    return false;
}

export async function attackEntity(bot, entity, kill=true) {
    /**
     * Attack mob of the given type.
     * @param {MinecraftBot} bot, reference to the minecraft bot.
     * @param {Entity} entity, the entity to attack.
     * @returns {Promise<boolean>} true if the entity was attacked, false if interrupted
     * @example
     * await skills.attackEntity(bot, entity);
     **/

    let pos = entity.position;
    await equipHighestAttack(bot)

    if (!kill) {
        if (bot.entity.position.distanceTo(pos) > 5) {
            console.log('moving to mob...')
            await goToPosition(bot, pos.x, pos.y, pos.z);
        }
        console.log('attacking mob...')
        await bot.attack(entity);
    }
    else {
        bot.pvp.attack(entity);
        while (world.getNearbyEntities(bot, 24).includes(entity)) {
            await new Promise(resolve => setTimeout(resolve, 1000));
            if (bot.interrupt_code) {
                bot.pvp.stop();
                return false;
            }
        }
        log(bot, `Successfully killed ${entity.name}.`);
        await pickupNearbyItems(bot);
        return true;
    }
}

export async function defendSelf(bot, range=9) {
    /**
     * Defend yourself from all nearby hostile mobs until there are no more.
     * @param {MinecraftBot} bot, reference to the minecraft bot.
     * @param {number} range, the range to look for mobs. Defaults to 8.
     * @returns {Promise<boolean>} true if the bot found any enemies and has killed them, false if no entities were found.
     * @example
     * await skills.defendSelf(bot);
     * **/
    bot.modes.pause('self_defense');
    bot.modes.pause('cowardice');
    let attacked = false;
    let enemy = world.getNearestEntityWhere(bot, entity => mc.isHostile(entity), range);
    while (enemy) {
        await equipHighestAttack(bot);
        if (bot.entity.position.distanceTo(enemy.position) >= 4 && enemy.name !== 'creeper' && enemy.name !== 'phantom') {
            try {
                bot.pathfinder.setMovements(new pf.Movements(bot));
                await bot.pathfinder.goto(new pf.goals.GoalFollow(enemy, 3.5), true);
            } catch (err) {/* might error if entity dies, ignore */}
        }
        if (bot.entity.position.distanceTo(enemy.position) <= 2) {
            try {
                bot.pathfinder.setMovements(new pf.Movements(bot));
                let inverted_goal = new pf.goals.GoalInvert(new pf.goals.GoalFollow(enemy, 2));
                await bot.pathfinder.goto(inverted_goal, true);
            } catch (err) {/* might error if entity dies, ignore */}
        }
        bot.pvp.attack(enemy);
        attacked = true;
        await new Promise(resolve => setTimeout(resolve, 500));
        enemy = world.getNearestEntityWhere(bot, entity => mc.isHostile(entity), range);
        if (bot.interrupt_code) {
            bot.pvp.stop();
            return false;
        }
    }
    bot.pvp.stop();
    if (attacked)
        log(bot, `Successfully defended self.`);
    else
        log(bot, `No enemies nearby to defend self from.`);
    return attacked;
}



export async function collectBlock(bot, blockType, num=1, exclude=null) {
    /**
     * Collect one of the given block type.
     * @param {MinecraftBot} bot, reference to the minecraft bot.
     * @param {string} blockType, the type of block to collect.
     * @param {number} num, the number of blocks to collect. Defaults to 1.
     * @param {list} exclude, a list of positions to exclude from the search. Defaults to null.
     * @returns {Promise<boolean>} true if the block was collected, false if the block type was not found.
     * @example
     * await skills.collectBlock(bot, "oak_log");
     **/
    if (num < 1) {
        log(bot, `Invalid number of blocks to collect: ${num}.`);
        return false;
    }
    let blocktypes = [blockType];
    if (blockType === 'coal' || blockType === 'diamond' || blockType === 'emerald' || blockType === 'iron' || blockType === 'gold' || blockType === 'lapis_lazuli' || blockType === 'redstone')
        blocktypes.push(blockType+'_ore');
    if (blockType.endsWith('ore'))
        blocktypes.push('deepslate_'+blockType);
    if (blockType === 'dirt')
        blocktypes.push('grass_block');
    if (blockType === 'cobblestone')
        blocktypes.push('stone');
    const isLiquid = blockType === 'lava' || blockType === 'water';

    let collected = 0;

    let movements = new pf.Movements(bot);
    movements.dontMineUnderFallingBlock = false;
    movements.dontCreateFlow = true;

    // Blocks to ignore safety for, usually next to lava/water
    const unsafeBlocks = ['obsidian'];

    for (let i=0; i<num; i++) {
        const rememberedBlock = getRememberedBlockCollectTarget(bot, blocktypes, exclude);
        let blocks = rememberedBlock && (blockType === 'gravel' || movements.safeToBreak(rememberedBlock) || unsafeBlocks.includes(rememberedBlock.name))
            ? [rememberedBlock]
            : [];
        if (!blocks.length) {
            blocks = world.getNearestBlocksWhere(bot, block => {
                if (!blocktypes.includes(block.name)) {
                    return false;
                }
                if (exclude) {
                    for (let position of exclude) {
                        if (block.position.x === position.x && block.position.y === position.y && block.position.z === position.z) {
                            return false;
                        }
                    }
                }
                if (isLiquid) {
                    // collect only source blocks
                    return block.metadata === 0;
                }

                return movements.safeToBreak(block) || unsafeBlocks.includes(block.name);
            }, 64, 1);
        }

        if (blocks.length === 0) {
            if (collected === 0)
                log(bot, `No ${blockType} nearby to collect.`);
            else
                log(bot, `No more ${blockType} nearby to collect.`);
            break;
        }
        const block = blocks[0];
        await bot.tool.equipForBlock(block);
        if (isLiquid) {
            const bucket = bot.inventory.findInventoryItem('bucket');
            if (!bucket) {
                log(bot, `Don't have bucket to harvest ${blockType}.`);
                return false;
            }
            await bot.equip(bucket, 'hand');
        }
        const itemId = bot.heldItem ? bot.heldItem.type : null
        if (!block.canHarvest(itemId)) {
            log(bot, `Don't have right tools to harvest ${blockType}.`);
            return false;
        }
        try {
            let success = false;
            if (isLiquid) {
                success = await useToolOnBlock(bot, 'bucket', block);
            }
            else if (mc.mustCollectManually(blockType)) {
                await goToPosition(bot, block.position.x, block.position.y, block.position.z, 2);
                await bot.dig(block);
                await pickupNearbyItems(bot);
                success = true;
            }
            else {
                await bot.collectBlock.collect(block);
                success = true;
            }
            if (success) {
                if (!isLiquid) {
                    appendStructuredBotAction(bot, 'break_block', {
                        item: bot.heldItem?.name || 'hand',
                        previousBlock: block.name,
                        resultBlock: 'air',
                        resultCoord: block.position,
                        clickedBlock: block.position,
                    });
                }
                clearRememberedBlockCollectTarget(bot, block.name);
                collected++;
            }
            await autoLight(bot);
        }
        catch (err) {
            if (err.name === 'NoChests') {
                log(bot, `Failed to collect ${blockType}: Inventory full, no place to deposit.`);
                break;
            }
            else {
                log(bot, `Failed to collect ${blockType}: ${err}.`);
                continue;
            }
        }

        if (bot.interrupt_code)
            break;
    }
    log(bot, `Collected ${collected} ${blockType}.`);
    return collected > 0;
}

export async function pickupNearbyItems(bot) {
    /**
     * Pick up all nearby items.
     * @param {MinecraftBot} bot, reference to the minecraft bot.
     * @returns {Promise<boolean>} true if the items were picked up, false otherwise.
     * @example
     * await skills.pickupNearbyItems(bot);
     **/
    const distance = 8;
    const getNearestItem = bot => bot.nearestEntity(entity => entity.name === 'item' && bot.entity.position.distanceTo(entity.position) < distance);
    let nearestItem = getNearestItem(bot);
    let pickedUp = 0;
    while (nearestItem) {
        let movements = new pf.Movements(bot);
        movements.canDig = false;
        bot.pathfinder.setMovements(movements);
        await goToGoal(bot, new pf.goals.GoalFollow(nearestItem, 1));
        await new Promise(resolve => setTimeout(resolve, 200));
        let prev = nearestItem;
        nearestItem = getNearestItem(bot);
        if (prev === nearestItem) {
            break;
        }
        pickedUp++;
    }
    log(bot, `Picked up ${pickedUp} items.`);
    return true;
}


export async function breakBlockAt(bot, x, y, z) {
    /**
     * Break the block at the given position. Will use the bot's equipped item.
     * @param {MinecraftBot} bot, reference to the minecraft bot.
     * @param {number} x, the x coordinate of the block to break.
     * @param {number} y, the y coordinate of the block to break.
     * @param {number} z, the z coordinate of the block to break.
     * @returns {Promise<boolean>} true if the block was broken, false otherwise.
     * @example
     * let position = world.getPosition(bot);
     * await skills.breakBlockAt(bot, position.x, position.y - 1, position.x);
     **/
    if (x == null || y == null || z == null) throw new Error('Invalid position to break block at.');
    let block = bot.blockAt(Vec3(x, y, z));
    if (block.name !== 'air' && block.name !== 'water' && block.name !== 'lava') {
        if (bot.modes.isOn('cheat')) {
            if (useDelay) { await new Promise(resolve => setTimeout(resolve, blockPlaceDelay)); }
            let msg = '/setblock ' + Math.floor(x) + ' ' + Math.floor(y) + ' ' + Math.floor(z) + ' air';
            bot.chat(msg);
            log(bot, `Used /setblock to break block at ${x}, ${y}, ${z}.`);
            appendStructuredBotAction(bot, 'break_block', {
                item: bot.heldItem?.name || 'hand',
                previousBlock: block.name,
                resultBlock: 'air',
                resultCoord: block.position,
                clickedBlock: block.position,
            });
            return true;
        }

        if (bot.entity.position.distanceTo(block.position) > 4.5) {
            let pos = block.position;
            let movements = new pf.Movements(bot);
            movements.canPlaceOn = false;
            movements.allow1by1towers = false;
            bot.pathfinder.setMovements(movements);
            await goToGoal(bot, new pf.goals.GoalNear(pos.x, pos.y, pos.z, 4));
        }
        if (bot.game.gameMode !== 'creative') {
            await bot.tool.equipForBlock(block);
            const itemId = bot.heldItem ? bot.heldItem.type : null
            if (!block.canHarvest(itemId)) {
                log(bot, `Don't have right tools to break ${block.name}.`);
                return false;
            }
        }
        await bot.dig(block, true);
        log(bot, `Broke ${block.name} at x:${x.toFixed(1)}, y:${y.toFixed(1)}, z:${z.toFixed(1)}.`);
        appendStructuredBotAction(bot, 'break_block', {
            item: bot.heldItem?.name || 'hand',
            previousBlock: block.name,
            resultBlock: 'air',
            resultCoord: block.position,
            clickedBlock: block.position,
        });
    }
    else {
        log(bot, `Skipping block at x:${x.toFixed(1)}, y:${y.toFixed(1)}, z:${z.toFixed(1)} because it is ${block.name}.`);
        return false;
    }
    return true;
}

export async function collectLava1(bot, x = null, y = null, z = null, range = 64) {
    /**
     * Collect one loaded source-lava block near a coordinate or the bot.
     * @param {MinecraftBot} bot, reference to the Minecraft bot.
     * @param {number|null} x, optional search-origin x coordinate.
     * @param {number|null} y, optional search-origin y coordinate.
     * @param {number|null} z, optional search-origin z coordinate.
     * @param {number} range, maximum loaded-block search distance.
     * @returns {Promise<boolean>} true after a lava bucket is collected.
     */
    const current = bot.entity?.position;
    const origin = new Vec3(
        Number.isFinite(Number(x)) ? Number(x) : current?.x || 0,
        Number.isFinite(Number(y)) ? Number(y) : current?.y || 0,
        Number.isFinite(Number(z)) ? Number(z) : current?.z || 0,
    );
    const maxDistance = Math.max(1, Number.parseInt(range, 10) || 64);
    const positions = typeof bot.findBlocks === 'function'
        ? bot.findBlocks({
            matching: block => {
                if (block?.name !== 'lava') return false;
                const properties = typeof block.getProperties === 'function' ? block.getProperties() : null;
                const level = typeof properties?.level === 'number' ? properties.level : block.metadata;
                return level == null || level === 0;
            },
            point: origin,
            maxDistance,
            count: 64,
        })
        : [];
    positions.sort((left, right) => left.distanceSquared(origin) - right.distanceSquared(origin));

    for (const position of positions) {
        const block = bot.blockAt(position);
        if (!block || block.name !== 'lava') continue;
        try {
            const used = await useToolOnBlock(bot, 'bucket', block, { recordAction: false });
            const hasLavaBucket = bot.inventory?.items?.().some(item => item?.name === 'lava_bucket' && item.count > 0);
            if (used && hasLavaBucket) {
                log(bot, `Collected one lava bucket from ${position.x}, ${position.y}, ${position.z}.`);
                return true;
            }
        } catch (error) {
            log(bot, `Skipped lava at ${position.x}, ${position.y}, ${position.z}: ${error.message}`);
        }
    }

    log(bot, `Could not collect source lava within ${maxDistance} blocks of ${Math.floor(origin.x)}, ${Math.floor(origin.y)}, ${Math.floor(origin.z)}; candidates=${positions.length}.`);
    return false;
}


export async function placeBlock(bot, blockType, x, y, z, placeOn='bottom', dontCheat=false) {
    /**
     * Place the given block type at the given position. It will build off from any adjacent blocks. Will fail if there is a block in the way or nothing to build off of.
     * @param {MinecraftBot} bot, reference to the minecraft bot.
     * @param {string} blockType, the type of block to place, which can be a block or item name.
     * @param {number} x, the x coordinate of the block to place.
     * @param {number} y, the y coordinate of the block to place.
     * @param {number} z, the z coordinate of the block to place.
     * @param {string} placeOn, the preferred side of the block to place on. Can be 'top', 'bottom', 'north', 'south', 'east', 'west', or 'side'. Defaults to bottom. Will place on first available side if not possible.
     * @param {boolean} dontCheat, overrides cheat mode to place the block normally. Defaults to false.
     * @returns {Promise<boolean>} true if the block was placed, false otherwise.
     * @example
     * let p = world.getPosition(bot);
     * await skills.placeBlock(bot, "oak_log", p.x + 2, p.y, p.x);
     * await skills.placeBlock(bot, "torch", p.x + 1, p.y, p.x, 'side');
     **/
    const requestedBlockType = blockType;
    let target_dest = new Vec3(Math.floor(x), Math.floor(y), Math.floor(z));
    let craftingTableHoleRepair = null;

    if (blockType === 'air') {
        log(bot, `Placing air (removing block) at ${target_dest}.`);
        return await breakBlockAt(bot, x, y, z);
    }

    if (blockType === 'crafting_table') {
        craftingTableHoleRepair = await repairCraftingTableWorkspace(bot);
        if (craftingTableHoleRepair.placePosition) {
            target_dest = toVec3(craftingTableHoleRepair.placePosition);
            x = target_dest.x;
            y = target_dest.y;
            z = target_dest.z;
        }
    }

    if (bot.modes.isOn('cheat') && !dontCheat) {
        const targetBlock = safeBlockAt(bot, target_dest);
        if (bot.restrict_to_inventory) {
            let block = bot.inventory.findInventoryItem(blockType);
            if (!block) {
                log(bot, `Cannot place ${blockType}, you are restricted to your current inventory.`);
                return false;
            }
        }

        // invert the facing direction
        let face = placeOn === 'north' ? 'south' : placeOn === 'south' ? 'north' : placeOn === 'east' ? 'west' : 'east';
        if (blockType.includes('torch') && placeOn !== 'bottom') {
            // insert wall_ before torch
            blockType = blockType.replace('torch', 'wall_torch');
            if (placeOn !== 'side' && placeOn !== 'top') {
                blockType += `[facing=${face}]`;
            }
        }
        if (blockType.includes('button') || blockType === 'lever') {
            if (placeOn === 'top') {
                blockType += `[face=ceiling]`;
            }
            else if (placeOn === 'bottom') {
                blockType += `[face=floor]`;
            }
            else {
                blockType += `[facing=${face}]`;
            }
        }
        if (blockType === 'ladder' || blockType === 'repeater' || blockType === 'comparator') {
            blockType += `[facing=${face}]`;
        }
        if (blockType.includes('stairs')) {
            blockType += `[facing=${face}]`;
        }
        if (useDelay) { await new Promise(resolve => setTimeout(resolve, blockPlaceDelay)); }
        let msg = '/setblock ' + Math.floor(x) + ' ' + Math.floor(y) + ' ' + Math.floor(z) + ' ' + blockType;
        bot.chat(msg);
        if (blockType.includes('door')) {
            if (useDelay) { await new Promise(resolve => setTimeout(resolve, blockPlaceDelay)); }
            bot.chat('/setblock ' + Math.floor(x) + ' ' + Math.floor(y+1) + ' ' + Math.floor(z) + ' ' + blockType + '[half=upper]');
        }
        if (blockType.includes('bed')) {
            if (useDelay) { await new Promise(resolve => setTimeout(resolve, blockPlaceDelay)); }
            bot.chat('/setblock ' + Math.floor(x) + ' ' + Math.floor(y) + ' ' + Math.floor(z-1) + ' ' + blockType + '[part=head]');
        }
        log(bot, `Used /setblock to place ${blockType} at ${target_dest}.`);
        appendStructuredBotAction(bot, requestedBlockType === 'water' || requestedBlockType === 'lava' ? 'place_fluid' : 'place_block', {
            item: requestedBlockType === 'water' ? 'water_bucket' : requestedBlockType === 'lava' ? 'lava_bucket' : requestedBlockType,
            previousBlock: targetBlock.name,
            resultBlock: requestedBlockType,
            resultCoord: target_dest,
            clickedBlock: target_dest.offset(0, -1, 0),
            clickedFace: 'up',
        });
        return true;
    }

    let item_name = blockType;
    if (item_name == "redstone_wire")
        item_name = "redstone";
    else if (item_name === 'water') {
        item_name = 'water_bucket';
    }
    else if (item_name === 'lava') {
        item_name = 'lava_bucket';
    }
    let block_item = bot.inventory.findInventoryItem(item_name);
    if (!block_item && bot.game.gameMode === 'creative' && !bot.restrict_to_inventory) {
        await bot.creative.setInventorySlot(36, mc.makeItem(item_name, 1)); // 36 is first hotbar slot
        block_item = bot.inventory.findInventoryItem(item_name);
    }
    if (!block_item) {
        log(bot, `Don't have any ${item_name} to place.`);
        return false;
    }

    const targetBlock = bot.blockAt(target_dest);
    if (targetBlock.name === blockType || (targetBlock.name === 'grass_block' && blockType === 'dirt')) {
        log(bot, `${blockType} already at ${targetBlock.position}.`);
        return false;
    }
    const empty_blocks = ['air', 'water', 'lava', 'grass', 'short_grass', 'tall_grass', 'snow', 'dead_bush', 'fern', 'leaf_litter'];
    if (!empty_blocks.includes(targetBlock.name)) {
        log(bot, `${targetBlock.name} in the way at ${targetBlock.position}.`);
        const removed = await breakBlockAt(bot, x, y, z);
        if (!removed) {
            log(bot, `Cannot place ${blockType} at ${targetBlock.position}: block in the way.`);
            return false;
        }
        await new Promise(resolve => setTimeout(resolve, 200)); // wait for block to break
    }
    // get the buildoffblock and facevec based on whichever adjacent block is not empty
    let buildOffBlock = null;
    let faceVec = null;
    const dir_map = {
        'top': Vec3(0, 1, 0),
        'bottom': Vec3(0, -1, 0),
        'north': Vec3(0, 0, -1),
        'south': Vec3(0, 0, 1),
        'east': Vec3(1, 0, 0),
        'west': Vec3(-1, 0, 0),
    }
    let dirs = [];
    if (placeOn === 'side') {
        dirs.push(dir_map['north'], dir_map['south'], dir_map['east'], dir_map['west']);
    }
    else if (dir_map[placeOn] !== undefined) {
        dirs.push(dir_map[placeOn]);
    }
    else {
        dirs.push(dir_map['bottom']);
        log(bot, `Unknown placeOn value "${placeOn}". Defaulting to bottom.`);
    }
    dirs.push(...Object.values(dir_map).filter(d => !dirs.includes(d)));

    for (let d of dirs) {
        const block = bot.blockAt(target_dest.plus(d));
        if (!empty_blocks.includes(block.name)) {
            buildOffBlock = block;
            faceVec = new Vec3(-d.x, -d.y, -d.z); // invert
            break;
        }
    }
    if (!buildOffBlock) {
        log(bot, `Cannot place ${blockType} at ${targetBlock.position}: nothing to place on.`);
        return false;
    }

    const pos = bot.entity.position;
    const pos_above = pos.plus(Vec3(0,1,0));
    const dont_move_for = ['torch', 'redstone_torch', 'redstone', 'lever', 'button', 'rail', 'detector_rail',
        'powered_rail', 'activator_rail', 'tripwire_hook', 'tripwire', 'water_bucket', 'string'];
    if (!dont_move_for.includes(item_name) && (pos.distanceTo(targetBlock.position) < 1.1 || pos_above.distanceTo(targetBlock.position) < 1.1)) {
        // too close
        let goal = new pf.goals.GoalNear(targetBlock.position.x, targetBlock.position.y, targetBlock.position.z, 2);
        let inverted_goal = new pf.goals.GoalInvert(goal);
        bot.pathfinder.setMovements(new pf.Movements(bot));
        await bot.pathfinder.goto(inverted_goal);
    }
    if (bot.entity.position.distanceTo(targetBlock.position) > 4.5) {
        // too far
        let pos = targetBlock.position;
        let movements = new pf.Movements(bot);
        bot.pathfinder.setMovements(movements);
        await goToGoal(bot, new pf.goals.GoalNear(pos.x, pos.y, pos.z, 4));
    }

    // will throw error if an entity is in the way, and sometimes even if the block was placed
    try {
        if (item_name.includes('bucket')) {
            const success = await useToolOnBlock(bot, item_name, buildOffBlock, { recordAction: false });
            if (success) {
                appendStructuredBotAction(bot, blockType === 'water' || blockType === 'lava' ? 'place_fluid' : 'use_item_on_block', {
                    item: item_name,
                    previousBlock: targetBlock.name,
                    resultBlock: blockType === 'water' || blockType === 'lava' ? blockType : safeBlockAt(bot, target_dest).name,
                    resultCoord: target_dest,
                    clickedBlock: buildOffBlock.position,
                    clickedFace: faceNameFromVec(faceVec),
                });
            }
            return success;
        }
        else {
            await bot.equip(block_item, 'hand');
            await bot.lookAt(buildOffBlock.position.offset(0.5, 0.5, 0.5));
            await bot.placeBlock(buildOffBlock, faceVec);
            log(bot, `Placed ${blockType} at ${target_dest}.`);
            appendStructuredBotAction(bot, 'place_block', {
                item: item_name,
                previousBlock: targetBlock.name,
                resultBlock: blockType,
                resultCoord: target_dest,
                clickedBlock: buildOffBlock.position,
                clickedFace: faceNameFromVec(faceVec),
            });
            if (blockType === 'crafting_table' && craftingTableHoleRepair?.repaired) {
                log(bot, `[CRAFT_TABLE_HOLE_REPAIR] placed crafting_table at ${formatVec(target_dest)}`);
            }
            await new Promise(resolve => setTimeout(resolve, 200));
            return true;
        }
    } catch (err) {
        log(bot, `Failed to place ${blockType} at ${target_dest}.`);
        return false;
    }
}

export async function equip(bot, itemName) {
    /**
     * Equip the given item to the proper body part, like tools or armor.
     * @param {MinecraftBot} bot, reference to the minecraft bot.
     * @param {string} itemName, the item or block name to equip.
     * @returns {Promise<boolean>} true if the item was equipped, false otherwise.
     * @example
     * await skills.equip(bot, "iron_pickaxe");
     **/
    if (itemName === 'hand') {
        await bot.unequip('hand');
        log(bot, `Unequipped hand.`);
        return true;
    }
    let item = bot.inventory.slots.find(slot => slot && slot.name === itemName);
    if (!item) {
        if (bot.game.gameMode === "creative") {
            await bot.creative.setInventorySlot(36, mc.makeItem(itemName, 1));
            item = bot.inventory.findInventoryItem(itemName);
        }
        else {
            log(bot, `You do not have any ${itemName} to equip.`);
            return false;
        }
    }
    if (itemName.includes('leggings')) {
        await bot.equip(item, 'legs');
    }
    else if (itemName.includes('boots')) {
        await bot.equip(item, 'feet');
    }
    else if (itemName.includes('helmet')) {
        await bot.equip(item, 'head');
    }
    else if (itemName.includes('chestplate') || itemName.includes('elytra')) {
        await bot.equip(item, 'torso');
    }
    else if (itemName.includes('shield')) {
        await bot.equip(item, 'off-hand');
    }
    else {
        await bot.equip(item, 'hand');
    }
    log(bot, `Equipped ${itemName}.`);
    return true;
}

export async function discard(bot, itemName, num=-1) {
    /**
     * Discard the given item.
     * @param {MinecraftBot} bot, reference to the minecraft bot.
     * @param {string} itemName, the item or block name to discard.
     * @param {number} num, the number of items to discard. Defaults to -1, which discards all items.
     * @returns {Promise<boolean>} true if the item was discarded, false otherwise.
     * @example
     * await skills.discard(bot, "oak_log");
     **/
    let discarded = 0;
    while (true) {
        let item = bot.inventory.findInventoryItem(itemName);
        if (!item) {
            break;
        }
        let to_discard = num === -1 ? item.count : Math.min(num - discarded, item.count);
        await bot.toss(item.type, null, to_discard);
        discarded += to_discard;
        if (num !== -1 && discarded >= num) {
            break;
        }
    }
    if (discarded === 0) {
        log(bot, `You do not have any ${itemName} to discard.`);
        return false;
    }
    log(bot, `Discarded ${discarded} ${itemName}.`);
    return true;
}

export async function putInChest(bot, itemName, num=-1) {
    /**
     * Put the given item in the nearest chest.
     * @param {MinecraftBot} bot, reference to the minecraft bot.
     * @param {string} itemName, the item or block name to put in the chest.
     * @param {number} num, the number of items to put in the chest. Defaults to -1, which puts all items.
     * @returns {Promise<boolean>} true if the item was put in the chest, false otherwise.
     * @example
     * await skills.putInChest(bot, "oak_log");
     **/
    let chest = world.getNearestBlock(bot, 'chest', 32);
    if (!chest) {
        log(bot, `Could not find a chest nearby.`);
        return false;
    }
    let item = bot.inventory.findInventoryItem(itemName);
    if (!item) {
        log(bot, `You do not have any ${itemName} to put in the chest.`);
        return false;
    }
    let to_put = num === -1 ? item.count : Math.min(num, item.count);
    await goToPosition(bot, chest.position.x, chest.position.y, chest.position.z, 2);
    const chestContainer = await bot.openContainer(chest);
    await chestContainer.deposit(item.type, null, to_put);
    await chestContainer.close();
    log(bot, `Successfully put ${to_put} ${itemName} in the chest.`);
    return true;
}

export async function takeFromChest(bot, itemName, num=-1) {
    /**
     * Take the given item from the nearest chest, potentially from multiple slots.
     * @param {MinecraftBot} bot, reference to the minecraft bot.
     * @param {string} itemName, the item or block name to take from the chest.
     * @param {number} num, the number of items to take from the chest. Defaults to -1, which takes all items.
     * @returns {Promise<boolean>} true if the item was taken from the chest, false otherwise.
     * @example
     * await skills.takeFromChest(bot, "oak_log");
     * **/
    let chest = world.getNearestBlock(bot, 'chest', 32);
    if (!chest) {
        log(bot, `Could not find a chest nearby.`);
        return false;
    }
    await goToPosition(bot, chest.position.x, chest.position.y, chest.position.z, 2);
    const chestContainer = await bot.openContainer(chest);

    // Find all matching items in the chest
    let matchingItems = chestContainer.containerItems().filter(item => item.name === itemName);
    if (matchingItems.length === 0) {
        log(bot, `Could not find any ${itemName} in the chest.`);
        await chestContainer.close();
        return false;
    }

    let totalAvailable = matchingItems.reduce((sum, item) => sum + item.count, 0);
    let remaining = num === -1 ? totalAvailable : Math.min(num, totalAvailable);
    let totalTaken = 0;

    // Take items from each slot until we've taken enough or run out
    for (const item of matchingItems) {
        if (remaining <= 0) break;

        let toTakeFromSlot = Math.min(remaining, item.count);
        await chestContainer.withdraw(item.type, null, toTakeFromSlot);

        totalTaken += toTakeFromSlot;
        remaining -= toTakeFromSlot;
    }

    await chestContainer.close();
    log(bot, `Successfully took ${totalTaken} ${itemName} from the chest.`);
    return totalTaken > 0;
}

export async function viewChest(bot) {
    /**
     * View the contents of the nearest chest.
     * @param {MinecraftBot} bot, reference to the minecraft bot.
     * @returns {Promise<boolean>} true if the chest was viewed, false otherwise.
     * @example
     * await skills.viewChest(bot);
     * **/
    let chest = world.getNearestBlock(bot, 'chest', 32);
    if (!chest) {
        log(bot, `Could not find a chest nearby.`);
        return false;
    }
    await goToPosition(bot, chest.position.x, chest.position.y, chest.position.z, 2);
    const chestContainer = await bot.openContainer(chest);
    let items = chestContainer.containerItems();
    if (items.length === 0) {
        log(bot, `The chest is empty.`);
    }
    else {
        log(bot, `The chest contains:`);
        for (let item of items) {
            log(bot, `${item.count} ${item.name}`);
        }
    }
    await chestContainer.close();
    return true;
}

export async function consume(bot, itemName="") {
    /**
     * Eat/drink the given item.
     * @param {MinecraftBot} bot, reference to the minecraft bot.
     * @param {string} itemName, the item to eat/drink.
     * @returns {Promise<boolean>} true if the item was eaten, false otherwise.
     * @example
     * await skills.eat(bot, "apple");
     **/
    let item, name;
    if (itemName) {
        item = bot.inventory.findInventoryItem(itemName);
        name = itemName;
    }
    if (!item) {
        log(bot, `You do not have any ${name} to eat.`);
        return false;
    }
    await bot.equip(item, 'hand');
    await bot.consume();
    log(bot, `Consumed ${item.name}.`);
    return true;
}


export async function giveToPlayer(bot, itemType, username, num=1) {
    /**
     * Give one of the specified item to the specified player
     * @param {MinecraftBot} bot, reference to the minecraft bot.
     * @param {string} itemType, the name of the item to give.
     * @param {string} username, the username of the player to give the item to.
     * @param {number} num, the number of items to give. Defaults to 1.
     * @returns {Promise<boolean>} true if the item was given, false otherwise.
     * @example
     * await skills.giveToPlayer(bot, "oak_log", "player1");
     **/
    if (bot.username === username) {
        log(bot, `You cannot give items to yourself.`);
        return false;
    }
    let player = bot.players[username].entity
    if (!player) {
        log(bot, `Could not find ${username}.`);
        return false;
    }
    await goToPlayer(bot, username, 3);
    // if we are 2 below the player
    log(bot, bot.entity.position.y, player.position.y);
    if (bot.entity.position.y < player.position.y - 1) {
        await goToPlayer(bot, username, 1);
    }
    // if we are too close, make some distance
    if (bot.entity.position.distanceTo(player.position) < 2) {
        let too_close = true;
        let start_moving_away = Date.now();
        await moveAwayFromEntity(bot, player, 2);
        while (too_close && !bot.interrupt_code) {
            await new Promise(resolve => setTimeout(resolve, 500));
            too_close = bot.entity.position.distanceTo(player.position) < 5;
            if (too_close) {
                await moveAwayFromEntity(bot, player, 5);
            }
            if (Date.now() - start_moving_away > 3000) {
                break;
            }
        }
        if (too_close) {
            // In cramped spaces, tossing anyway is often better than aborting the handoff.
            log(bot, `Still close to ${username}; attempting the handoff anyway.`);
        }
    }

    await bot.lookAt(player.position);
    if (await discard(bot, itemType, num)) {
        let given = false;
        bot.once('playerCollect', (collector, collected) => {
            console.log(collected.name);
            if (collector.username === username) {
                log(bot, `${username} received ${itemType}.`);
                given = true;
            }
        });
        let start = Date.now();
        while (!given && !bot.interrupt_code) {
            await new Promise(resolve => setTimeout(resolve, 500));
            if (given) {
                return true;
            }
            if (Date.now() - start > 3000) {
                break;
            }
        }
    }
    log(bot, `Failed to give ${itemType} to ${username}, it was never received.`);
    return false;
}

export async function goToGoal(bot, goal) {
    /**
     * Navigate to the given goal. Use doors and attempt minimally destructive movements.
     * @param {MinecraftBot} bot, reference to the minecraft bot.
     * @param {pf.goals.Goal} goal, the goal to navigate to.
     **/

    const nonDestructiveMovements = new pf.Movements(bot);
    const dontBreakBlocks = ['glass', 'glass_pane'];
    for (let block of dontBreakBlocks) {
        nonDestructiveMovements.blocksCantBreak.add(mc.getBlockId(block));
    }
    nonDestructiveMovements.placeCost = 2;
    nonDestructiveMovements.digCost = 10;

    const destructiveMovements = new pf.Movements(bot);

    let final_movements = destructiveMovements;

    const pathfind_timeout = 1000;
    if (await bot.pathfinder.getPathTo(nonDestructiveMovements, goal, pathfind_timeout).status === 'success') {
        final_movements = nonDestructiveMovements;
        log(bot, `Found non-destructive path.`);
    }
    else if (await bot.pathfinder.getPathTo(destructiveMovements, goal, pathfind_timeout).status === 'success') {
        log(bot, `Found destructive path.`);
    }
    else {
        log(bot, `Path not found, but attempting to navigate anyway using destructive movements.`);
    }

    const doorCheckInterval = startDoorInterval(bot);

    bot.pathfinder.setMovements(final_movements);
    try {
        await bot.pathfinder.goto(goal);
        clearInterval(doorCheckInterval);
        return true;
    } catch (err) {
        clearInterval(doorCheckInterval);
        // we need to catch so we can clean up the door check interval, then rethrow the error
        throw err;
    }
}

let _doorInterval = null;

function isDoorHelperOpenableBlock(block) {
    const name = block?.name || '';
    return block &&
        block._properties?.open !== true &&
        !name.includes('iron') &&
        (name.includes('door') || name.includes('fence_gate') || name.includes('trapdoor'));
}

function getDoorHelperForward(bot) {
    const yaw = bot.entity?.yaw || 0;
    return {
        x: -Math.sin(yaw),
        z: -Math.cos(yaw),
    };
}

function getDoorHelperPositions(bot) {
    const position = bot.entity.position;
    const feet = new Vec3(Math.floor(position.x), Math.floor(position.y), Math.floor(position.z));
    const forward = getDoorHelperForward(bot);
    const directions = [...HORIZONTAL_DIRS]
        .map(dir => ({
            dir,
            score: dir.x * forward.x + dir.z * forward.z,
        }))
        .sort((a, b) => b.score - a.score)
        .filter((entry, index) => index === 0 || entry.score >= -0.15)
        .map(entry => entry.dir);

    const bases = [feet, ...directions.map(dir => feet.plus(dir))];
    const positions = [];
    const seen = new Set();

    for (const base of bases) {
        for (const dy of [0, 1]) {
            const pos = base.offset(0, dy, 0);
            const key = `${pos.x},${pos.y},${pos.z}`;
            if (!seen.has(key)) {
                seen.add(key);
                positions.push(pos);
            }
        }
    }

    const overhead = feet.offset(0, 2, 0);
    const overheadKey = `${overhead.x},${overhead.y},${overhead.z}`;
    if (!seen.has(overheadKey)) {
        positions.push(overhead);
    }

    return positions;
}

function openNearbyPathDoor(bot) {
    const positions = getDoorHelperPositions(bot);
    for (const position of positions) {
        const block = bot.blockAt(position);
        if (isDoorHelperOpenableBlock(block)) {
            const activation = bot.activateBlock(block);
            if (activation?.catch) {
                activation.catch(() => {});
            }
            return true;
        }
    }
    return false;
}

function startDoorInterval(bot) {
    /**
     * Start helper interval that opens nearby doors if the bot is stuck.
     * @param {MinecraftBot} bot, reference to the minecraft bot.
     * @returns {number} the interval id.
     **/
    if (bot.replayMode) {
        log(bot, '[REPLAY] pathfinder door stuck helper suppressed during replay');
        return null;
    }
    if (_doorInterval) {
        clearInterval(_doorInterval);
    }
    let prev_pos = bot.entity.position.clone();
    let prev_check = Date.now();
    let stuck_time = 0;


    const doorCheckInterval = setInterval(() => {
        const now = Date.now();
        if (bot.entity.position.distanceTo(prev_pos) >= 0.1) {
            stuck_time = 0;
        } else {
            stuck_time += now - prev_check;
        }

        if (stuck_time > 1200) {
            const pathfinderActive = bot.pathfinder?.isMoving?.() || bot.pathfinder?.isBuilding?.();
            if (pathfinderActive) {
                openNearbyPathDoor(bot);
            }
            stuck_time = 0;
        }
        prev_pos = bot.entity.position.clone();
        prev_check = now;
    }, 200);
    _doorInterval = doorCheckInterval;
    return doorCheckInterval;
}

export async function goToPosition(bot, x, y, z, min_distance=2) {
    /**
     * Navigate to the given position.
     * @param {MinecraftBot} bot, reference to the minecraft bot.
     * @param {number} x, the x coordinate to navigate to. If null, the bot's current x coordinate will be used.
     * @param {number} y, the y coordinate to navigate to. If null, the bot's current y coordinate will be used.
     * @param {number} z, the z coordinate to navigate to. If null, the bot's current z coordinate will be used.
     * @param {number} distance, the distance to keep from the position. Defaults to 2.
     * @returns {Promise<boolean>} true if the position was reached, false otherwise.
     * @example
     * let position = world.world.getNearestBlock(bot, "oak_log", 64).position;
     * await skills.goToPosition(bot, position.x, position.y, position.x + 20);
     **/
    if (x == null || y == null || z == null) {
        log(bot, `Missing coordinates, given x:${x} y:${y} z:${z}`);
        return false;
    }
    if (bot.modes.isOn('cheat')) {
        bot.chat('/tp @s ' + x + ' ' + y + ' ' + z);
        log(bot, `Teleported to ${x}, ${y}, ${z}.`);
        return true;
    }

    const checkDigProgress = () => {
        if (bot.targetDigBlock) {
            const targetBlock = bot.targetDigBlock;
            const itemId = bot.heldItem ? bot.heldItem.type : null;
            if (!targetBlock.canHarvest(itemId)) {
                log(bot, `Pathfinding stopped: Cannot break ${targetBlock.name} with current tools.`);
                bot.pathfinder.stop();
                bot.stopDigging();
            }
        }
    };

    const progressInterval = setInterval(checkDigProgress, 1000);

    try {
        await goToGoal(bot, new pf.goals.GoalNear(x, y, z, min_distance));
        clearInterval(progressInterval);
        const distance = bot.entity.position.distanceTo(new Vec3(x, y, z));
        if (distance <= min_distance+1) {
            log(bot, `You have reached at ${x}, ${y}, ${z}.`);
            return true;
        }
        else {
            log(bot, `Unable to reach ${x}, ${y}, ${z}, you are ${Math.round(distance)} blocks away.`);
            return false;
        }
    } catch (err) {
        log(bot, `Pathfinding stopped: ${err.message}.`);
        clearInterval(progressInterval);
        return false;
    }
}

export async function goToNearestBlock(bot, blockType,  min_distance=2, range=64) {
    /**
     * Navigate to the nearest block of the given type.
     * @param {MinecraftBot} bot, reference to the minecraft bot.
     * @param {string} blockType, the type of block to navigate to.
     * @param {number} min_distance, the distance to keep from the block. Defaults to 2.
     * @param {number} range, the range to look for the block. Defaults to 64.
     * @returns {Promise<boolean>} true if the block was reached, false otherwise.
     * @example
     * await skills.goToNearestBlock(bot, "oak_log", 64, 2);
     * **/
    const MAX_RANGE = 512;
    blockType = normalizeBlockIdentifier(bot, blockType);
    if (range > MAX_RANGE) {
        log(bot, `Maximum search range capped at ${MAX_RANGE}. `);
        range = MAX_RANGE;
    }
    if (isAnyLogQuery(blockType)) {
        const logSearchRange = Math.min(range, EXPLORATION_DEFAULT_SEARCH_RADIUS);
        if (range !== logSearchRange) {
            log(bot, `Upstream-bound log search caps any_log radius at ${logSearchRange} blocks.`);
        }
        const logNames = new Set(getRegistryLogBlockNames(bot));
        const candidates = world.getNearestBlocksWhere(bot, block => logNames.has(block?.name), logSearchRange, 1);
        const selected = candidates[0] || null;
        if (!selected) {
            delete bot._mindcraftSelectedLogBinding;
            log(bot, `Could not find any usable log from minecraft:logs in ${logSearchRange} blocks.`);
            return false;
        }
        const binding = rememberSelectedLogBinding(bot, selected);
        rememberBlockCollectTarget(bot, selected.name, selected);
        log(bot, `Selected log type ${binding.selected_log_type} at ${formatVec(selected.position)} from minecraft:logs; binding selected_log_type=${binding.selected_log_type} selected_plank_type=${binding.selected_plank_type || 'unknown'} selected_cluster_id=${binding.selected_cluster_id}.`);
        log(bot, `Found ${binding.selected_log_type} at ${selected.position}. Navigating...`);
        await goToPosition(bot, selected.position.x, selected.position.y, selected.position.z, min_distance);
        return true;
    }
    if (BOUNDED_EXPLORATION_TARGETS.has(blockType) && range > EXPLORATION_DEFAULT_SEARCH_RADIUS) {
        log(bot, `Bounded novelty-driven exploration caps ${blockType} search radius at ${EXPLORATION_DEFAULT_SEARCH_RADIUS} blocks.`);
        range = EXPLORATION_DEFAULT_SEARCH_RADIUS;
    }
    let block = null;
    if (blockType === 'water') {
        for (let attempt = 1; attempt <= WATER_SEARCH_MAX_ATTEMPTS; attempt += 1) {
            const audit = searchAudit('water-search', 'water', range);
            const target = findCollectableWaterSource(bot, range, { audit });
            logSearchAudit(bot, audit);
            recordBoundedExplorationSearch(bot, 'water', range);
            if (target) {
                log(bot, `Selected water source at ${formatVec(target.block.position)} region_size=${target.regionSize} dry_spot=${formatVec(target.stand.position)} estimated_cost=${target.totalCost.toFixed(2)} path_status=${target.path.status}.`);
                const stand = await goToFluidBucketStand(bot, target.block, [target.stand, ...target.alternateStands]);
                if (!stand) {
                    log(bot, `Could not reach selected dry water spot ${formatVec(target.stand.position)}.`);
                    return false;
                }
                rememberFluidBucketTarget(bot, target);
                log(bot, `Found water source at ${formatVec(target.block.position)}. Navigated to dry collection spot ${formatVec(stand.position)}.`);
                return true;
            }
            if (attempt >= WATER_SEARCH_MAX_ATTEMPTS) {
                break;
            }
            log(bot, `Could not find reachable collectable water with an existing dry spot in ${range} blocks; moving ${WATER_SEARCH_RETRY_DISTANCE} blocks and retrying (${attempt}/${WATER_SEARCH_MAX_ATTEMPTS - 1}).`);
            const moved = await moveAway(bot, WATER_SEARCH_RETRY_DISTANCE);
            if (!moved) {
                log(bot, 'Water search retry movement failed.');
                return false;
            }
        }
        log(bot, `Could not find reachable collectable water with an existing dry spot in ${range} blocks after ${WATER_SEARCH_MAX_ATTEMPTS} attempts.`);
        return false;
    }
    if (blockType === 'lava') {
        const audit = searchAudit('lava-search', 'lava', range);
        const searchPoints = lavaSearchProbePoints(bot);
        const candidates = findCollectableFluidRegions(bot, 'lava', range, { audit, searchPoints });
        const probed = candidates.slice(0, BLOCK_SEARCH_PATH_PROBE_LIMIT).map((candidate) => {
            const path = estimateDryStandPath(bot, candidate);
            const pathPenalty = path.status === 'success'
                ? path.cost
                : path.status === 'unavailable'
                    ? 0
                    : 10000 + (Number.isFinite(path.cost) ? path.cost : 0);
            return {
                ...candidate,
                path,
                totalCost: candidate.score + pathPenalty,
            };
        });
        const pathWasAvailable = probed.some(candidate => candidate.path.status !== 'unavailable');
        const reachable = probed.filter(candidate => candidate.path.status === 'success');
        const target = (reachable.length ? reachable : pathWasAvailable ? [] : probed)
            .sort((left, right) => left.totalCost - right.totalCost)[0] || null;
        if (target) {
            audit.selected = {
                position: formatVec(target.block.position),
                stand: formatVec(target.stand.position),
                pathStatus: target.path.status,
                score: target.totalCost,
                reason: `region_size=${target.regionSize}`,
            };
        } else if (candidates.length > 0 && pathWasAvailable) {
            countAuditRejection(audit, 'unreachable_path');
        }
        logSearchAudit(bot, audit);
        recordBoundedExplorationSearch(bot, 'lava', range);
        if (!target) {
            log(bot, `Could not find usable source lava with air above and a reachable dry stand in ${range} blocks.`);
            return false;
        }
        const stand = await goToFluidBucketStand(bot, target.block, [target.stand, ...target.alternateStands]);
        if (!stand) {
            log(bot, `Could not reach selected dry lava spot ${formatVec(target.stand.position)}.`);
            return false;
        }
        rememberFluidBucketTarget(bot, target);
        block = target.block;
        log(bot, `Found lava at ${formatVec(block.position)}. Navigated to dry inspection spot ${formatVec(stand.position)}.`);
        return true;
    }
    else if (blockType === 'gravel') {
        const audit = searchAudit('gravel-search', 'gravel', range);
        const target = findCollectableGravel(bot, range, { audit });
        logSearchAudit(bot, audit);
        recordBoundedExplorationSearch(bot, 'gravel', range);
        if (!target) {
            log(bot, `Could not find reachable exposed gravel with a safe dry standing position in ${range} blocks.`);
            return false;
        }
        const moved = await goToPosition(bot, target.stand.position.x, target.stand.position.y, target.stand.position.z, 0);
        if (!moved) {
            log(bot, `Could not reach selected gravel dry spot ${formatVec(target.stand.position)} for gravel at ${formatVec(target.block.position)}.`);
            return false;
        }
        block = target.block;
        rememberBlockCollectTarget(bot, 'gravel', block);
        log(bot, `Found gravel at ${formatVec(block.position)}. Navigated to dry mining spot ${formatVec(target.stand.position)} cluster_size=${target.clusterSize} path_status=${target.path.status}.`);
        return true;
    }
    else
        block = world.getNearestBlock(bot, blockType, range);
    if (!block) {
        log(bot, `Could not find any ${blockType} in ${range} blocks.`);
        return false;
    }
    log(bot, `Found ${blockType} at ${block.position}. Navigating...`);
    await goToPosition(bot, block.position.x, block.position.y, block.position.z, min_distance);
    return true;
}

export async function goToNearestEntity(bot, entityType, min_distance=2, range=64) {
    /**
     * Navigate to the nearest entity of the given type.
     * @param {MinecraftBot} bot, reference to the minecraft bot.
     * @param {string} entityType, the type of entity to navigate to.
     * @param {number} min_distance, the distance to keep from the entity. Defaults to 2.
     * @param {number} range, the range to look for the entity. Defaults to 64.
     * @returns {Promise<boolean>} true if the entity was reached, false otherwise.
     **/
    let entity = world.getNearestEntityWhere(bot, entity => entity.name === entityType, range);
    if (!entity) {
        log(bot, `Could not find any ${entityType} in ${range} blocks.`);
        return false;
    }
    let distance = bot.entity.position.distanceTo(entity.position);
    log(bot, `Found ${entityType} ${distance} blocks away.`);
    await goToPosition(bot, entity.position.x, entity.position.y, entity.position.z, min_distance);
    return true;
}

export async function goToPlayer(bot, username, distance=3) {
    /**
     * Navigate to the given player.
     * @param {MinecraftBot} bot, reference to the minecraft bot.
     * @param {string} username, the username of the player to navigate to.
     * @param {number} distance, the goal distance to the player.
     * @returns {Promise<boolean>} true if the player was found, false otherwise.
     * @example
     * await skills.goToPlayer(bot, "player");
     **/
    if (bot.username === username) {
        log(bot, `You are already at ${username}.`);
        return true;
    }
    if (bot.modes.isOn('cheat')) {
        bot.chat('/tp @s ' + username);
        log(bot, `Teleported to ${username}.`);
        return true;
    }

    bot.modes.pause('self_defense');
    bot.modes.pause('cowardice');
    let player = bot.players[username].entity
    if (!player) {
        log(bot, `Could not find ${username}.`);
        return false;
    }

    distance = Math.max(distance, 0.5);
    const goal = new pf.goals.GoalFollow(player, distance);

    await goToGoal(bot, goal, true);

    log(bot, `You have reached ${username}.`);
}


export async function followPlayer(bot, username, distance=4) {
    /**
     * Follow the given player endlessly. Will not return until the code is manually stopped.
     * @param {MinecraftBot} bot, reference to the minecraft bot.
     * @param {string} username, the username of the player to follow.
     * @returns {Promise<boolean>} true if the player was found, false otherwise.
     * @example
     * await skills.followPlayer(bot, "player");
     **/
    let player = bot.players[username].entity
    if (!player)
        return false;

    const move = new pf.Movements(bot);
    move.digCost = 10;
    bot.pathfinder.setMovements(move);
    let doorCheckInterval = startDoorInterval(bot);

    bot.pathfinder.setGoal(new pf.goals.GoalFollow(player, distance), true);
    log(bot, `You are now actively following player ${username}.`);


    while (!bot.interrupt_code) {
        await new Promise(resolve => setTimeout(resolve, 500));
        // in cheat mode, if the distance is too far, teleport to the player
        const distance_from_player = bot.entity.position.distanceTo(player.position);

        const teleport_distance = 100;
        const ignore_modes_distance = 30;
        const nearby_distance = distance + 2;

        if (distance_from_player > teleport_distance && bot.modes.isOn('cheat')) {
            // teleport with cheat mode
            await goToPlayer(bot, username);
        }
        else if (distance_from_player > ignore_modes_distance) {
            // these modes slow down the bot, and we want to catch up
            bot.modes.pause('item_collecting');
            bot.modes.pause('hunting');
            bot.modes.pause('torch_placing');
        }
        else if (distance_from_player <= ignore_modes_distance) {
            bot.modes.unpause('item_collecting');
            bot.modes.unpause('hunting');
            bot.modes.unpause('torch_placing');
        }

        if (distance_from_player <= nearby_distance) {
            clearInterval(doorCheckInterval);
            doorCheckInterval = null;
            bot.modes.pause('unstuck');
            bot.modes.pause('elbow_room');
        }
        else {
            if (!doorCheckInterval) {
                doorCheckInterval = startDoorInterval(bot);
            }
            bot.modes.unpause('unstuck');
            bot.modes.unpause('elbow_room');
        }
    }
    clearInterval(doorCheckInterval);
    return true;
}


export async function moveAway(bot, distance, options = {}) {
    /**
     * Move in one novelty-biased dry direction from the current position.
     * @param {MinecraftBot} bot, reference to the minecraft bot.
     * @param {number} distance, the distance to move away.
     * @returns {Promise<boolean>} true if the bot moved away, false otherwise.
     * @example
     * await skills.moveAway(bot, 8);
     **/
    const modes = bot?.modes;
    const previousUnstuckOn = modes?.isOn?.('unstuck');
    if (previousUnstuckOn != null && typeof modes?.setOn === 'function') {
        modes.setOn('unstuck', false);
    }

    try {
        const requestedDistance = Math.max(1, Number(distance || 0));
        const start = toVec3(bot.entity.position);
        const memory = getBoundedExplorationMemory(bot);
        const baseHeading = explorationHeadingFromBot(bot, memory);
        if (!memory.keyframes.length) {
            recordBoundedExplorationKeyframe(bot, {
                type: 'start',
                position: start,
                heading: baseHeading,
                force: true,
            });
        }

        const movement = makeExplorationMovements(bot, requestedDistance);
        const candidates = [];
        for (let index = 0; index < EXPLORATION_HEADING_OFFSETS_DEGREES.length; index += 1) {
            const offset = EXPLORATION_HEADING_OFFSETS_DEGREES[index] * Math.PI / 180;
            const heading = normalizeRadians(baseHeading + offset);
            candidates.push(await evaluateBoundedExplorationCandidate(bot, start, requestedDistance, baseHeading, heading, movement, index));
        }
        candidates.sort((left, right) => {
            if (left.valid !== right.valid) {
                return left.valid ? -1 : 1;
            }
            return left.score - right.score;
        });
        const selected = candidates[0] || null;
        const candidateHeadings = candidates.map(candidate => candidate.headingDegrees);
        const planningReason = options.replanningReason || explorationReplanningReason(selected, baseHeading);
        const exploreLogPath = appendBoundedExplorationLog(bot, {
            event: 'move_away_plan',
            position: compactExplorePosition(start),
            pitch: Math.round(radiansToDegrees(baseHeading)),
            candidate_headings: candidateHeadings,
            target: selected ? compactExplorePosition(selected.target) : null,
            result: selected?.pathStatus || 'none',
            water_lava_drop_intersections: selected?.intersections || [],
            overlap: selected ? compactExploreMetric(selected.overlapPenalty || 0) : null,
            forward_progress: selected ? compactExploreMetric(selected.progress || 0) : null,
            selected_direction: selected?.headingDegrees ?? null,
            reason: planningReason,
            distance: requestedDistance,
            candidates: candidates.map(summarizeExplorationCandidate),
        });
        if (exploreLogPath) {
            log(bot, `[BOUNDED_EXPLORATION_LOG] file=${exploreLogPath}`);
        }
        if (!selected || !selected.valid) {
            log(bot, `Bounded novelty-driven exploration could not find a non-overlapping go-able exploration route for ${requestedDistance} blocks.`);
            return false;
        }

        log(bot, [
            `[BOUNDED_EXPLORATION]`,
            `selected_heading=${selected.headingDegrees}`,
            `distance=${requestedDistance}`,
            `progress=${selected.progress.toFixed(2)}`,
            `path=${selected.pathStatus}`,
            `overlap_penalty=${selected.overlapPenalty.toFixed(2)}`,
            `dry_penalty=${selected.dryPenalty.toFixed(2)}`,
            `score=${selected.score.toFixed(2)}`,
        ].join(' '));

        if (modes?.isOn?.('cheat')) {
            const x = Math.floor(selected.end.x);
            const y = Math.floor(selected.end.y);
            const z = Math.floor(selected.end.z);
            bot.chat('/tp @s ' + x + ' ' + y + ' ' + z);
            recordBoundedExplorationKeyframe(bot, {
                type: 'move',
                position: selected.end,
                heading: selected.heading,
                searchRadius: EXPLORATION_DEFAULT_SEARCH_RADIUS,
                force: true,
            });
            log(bot, `Moved away from ${formatVec(start)} to ${formatVec(selected.end)} using bounded novelty-driven exploration.`);
            return true;
        }

        bot.pathfinder.setMovements(movement);
        await bot.pathfinder.goto(selected.goal);
        const new_pos = toVec3(bot.entity.position);
        const actualHeading = headingFromDelta(start, new_pos, selected.heading);
        const actualProgress = horizontalDistance(start, new_pos);
        if (actualProgress < EXPLORATION_MIN_ACTUAL_MOVEMENT) {
            appendBoundedExplorationLog(bot, {
                event: 'move_away_result',
                position: compactExplorePosition(new_pos),
                pitch: Math.round(radiansToDegrees(actualHeading)),
                candidate_headings: candidateHeadings,
                target: compactExplorePosition(selected.target),
                result: 'actual_progress_too_small',
                water_lava_drop_intersections: selected.intersections || [],
                overlap: compactExploreMetric(selected.overlapPenalty || 0),
                forward_progress: compactExploreMetric(actualProgress),
                selected_direction: selected.headingDegrees,
                reason: 'pathfinder returned less than one block from the previous position',
                distance: requestedDistance,
            });
            log(bot, `Bounded novelty-driven exploration made too little progress: ${actualProgress.toFixed(2)} blocks.`);
            return false;
        }
        recordBoundedExplorationKeyframe(bot, {
            type: 'move',
            position: new_pos,
            heading: actualHeading,
            searchRadius: EXPLORATION_DEFAULT_SEARCH_RADIUS,
        });
        appendBoundedExplorationLog(bot, {
            event: 'move_away_result',
            position: compactExplorePosition(new_pos),
            pitch: Math.round(radiansToDegrees(actualHeading)),
            candidate_headings: candidateHeadings,
            target: compactExplorePosition(selected.target),
            result: selected.pathStatus,
            water_lava_drop_intersections: selected.intersections || [],
            overlap: compactExploreMetric(selected.overlapPenalty || 0),
            forward_progress: compactExploreMetric(actualProgress),
            selected_direction: Math.round(radiansToDegrees(actualHeading)),
            reason: 'movement completed and keyframe stored',
            distance: requestedDistance,
        });
        log(bot, `Moved away from ${formatVec(start)} to ${formatVec(new_pos)} using bounded novelty-driven exploration.`);
        return true;
    } catch (err) {
        appendBoundedExplorationLog(bot, {
            event: 'move_away_error',
            position: compactExplorePosition(bot?.entity?.position || new Vec3(0, 0, 0)),
            pitch: null,
            candidate_headings: [],
            target: null,
            result: 'error',
            water_lava_drop_intersections: [],
            overlap: null,
            forward_progress: null,
            selected_direction: null,
            reason: err.message || String(err),
            distance: Number(distance || 0),
        });
        log(bot, `Bounded novelty-driven exploration failed: ${err.message || err}.`);
        return false;
    } finally {
        if (previousUnstuckOn != null && typeof modes?.setOn === 'function') {
            modes.setOn('unstuck', previousUnstuckOn);
        }
    }
}

export async function moveAwayFromEntity(bot, entity, distance=16) {
    /**
     * Move away from the given entity.
     * @param {MinecraftBot} bot, reference to the minecraft bot.
     * @param {Entity} entity, the entity to move away from.
     * @param {number} distance, the distance to move away.
     * @returns {Promise<boolean>} true if the bot moved away, false otherwise.
     **/
    let goal = new pf.goals.GoalFollow(entity, distance);
    let inverted_goal = new pf.goals.GoalInvert(goal);
    bot.pathfinder.setMovements(new pf.Movements(bot));
    await bot.pathfinder.goto(inverted_goal);
    return true;
}

export async function avoidEnemies(bot, distance=16) {
    /**
     * Move a given distance away from all nearby enemy mobs.
     * @param {MinecraftBot} bot, reference to the minecraft bot.
     * @param {number} distance, the distance to move away.
     * @returns {Promise<boolean>} true if the bot moved away, false otherwise.
     * @example
     * await skills.avoidEnemies(bot, 8);
     **/
    bot.modes.pause('self_preservation'); // prevents damage-on-low-health from interrupting the bot
    let enemy = world.getNearestEntityWhere(bot, entity => mc.isHostile(entity), distance);
    while (enemy) {
        const follow = new pf.goals.GoalFollow(enemy, distance+1); // move a little further away
        const inverted_goal = new pf.goals.GoalInvert(follow);
        bot.pathfinder.setMovements(new pf.Movements(bot));
        bot.pathfinder.setGoal(inverted_goal, true);
        await new Promise(resolve => setTimeout(resolve, 500));
        enemy = world.getNearestEntityWhere(bot, entity => mc.isHostile(entity), distance);
        if (bot.interrupt_code) {
            break;
        }
        if (enemy && bot.entity.position.distanceTo(enemy.position) < 3) {
            await attackEntity(bot, enemy, false);
        }
    }
    bot.pathfinder.stop();
    log(bot, `Moved ${distance} away from enemies.`);
    return true;
}

export async function stay(bot, seconds=30) {
    /**
     * Stay in the current position until interrupted. Disables all modes.
     * @param {MinecraftBot} bot, reference to the minecraft bot.
     * @param {number} seconds, the number of seconds to stay. Defaults to 30. -1 for indefinite.
     * @returns {Promise<boolean>} true if the bot stayed, false otherwise.
     * @example
     * await skills.stay(bot);
     **/
    bot.modes.pause('self_preservation');
    bot.modes.pause('unstuck');
    bot.modes.pause('cowardice');
    bot.modes.pause('self_defense');
    bot.modes.pause('hunting');
    bot.modes.pause('torch_placing');
    bot.modes.pause('item_collecting');
    let start = Date.now();
    while (!bot.interrupt_code && (seconds === -1 || Date.now() - start < seconds*1000)) {
        await new Promise(resolve => setTimeout(resolve, 500));
    }
    log(bot, `Stayed for ${(Date.now() - start)/1000} seconds.`);
    return true;
}

export async function useDoor(bot, door_pos=null) {
    /**
     * Use the door at the given position.
     * @param {MinecraftBot} bot, reference to the minecraft bot.
     * @param {Vec3} door_pos, the position of the door to use. If null, the nearest door will be used.
     * @returns {Promise<boolean>} true if the door was used, false otherwise.
     * @example
     * let door = world.getNearestBlock(bot, "oak_door", 16).position;
     * await skills.useDoor(bot, door);
     **/
    if (!door_pos) {
        for (let door_type of ['oak_door', 'spruce_door', 'birch_door', 'jungle_door', 'acacia_door', 'dark_oak_door',
                               'mangrove_door', 'cherry_door', 'bamboo_door', 'crimson_door', 'warped_door']) {
            door_pos = world.getNearestBlock(bot, door_type, 16).position;
            if (door_pos) break;
        }
    } else {
        door_pos = Vec3(door_pos.x, door_pos.y, door_pos.z);
    }
    if (!door_pos) {
        log(bot, `Could not find a door to use.`);
        return false;
    }

    bot.pathfinder.setGoal(new pf.goals.GoalNear(door_pos.x, door_pos.y, door_pos.z, 1));
    await new Promise((resolve) => setTimeout(resolve, 1000));
    while (bot.pathfinder.isMoving()) {
        await new Promise((resolve) => setTimeout(resolve, 100));
    }

    let door_block = bot.blockAt(door_pos);
    await bot.lookAt(door_pos);
    if (!door_block._properties.open)
        await bot.activateBlock(door_block);

    bot.setControlState("forward", true);
    await new Promise((resolve) => setTimeout(resolve, 600));
    bot.setControlState("forward", false);
    await bot.activateBlock(door_block);

    log(bot, `Used door at ${door_pos}.`);
    return true;
}

export async function goToBed(bot) {
    /**
     * Sleep in the nearest bed.
     * @param {MinecraftBot} bot, reference to the minecraft bot.
     * @returns {Promise<boolean>} true if the bed was found, false otherwise.
     * @example
     * await skills.goToBed(bot);
     **/
    const beds = bot.findBlocks({
        matching: (block) => {
            return block.name.includes('bed');
        },
        maxDistance: 32,
        count: 1
    });
    if (beds.length === 0) {
        log(bot, `Could not find a bed to sleep in.`);
        return false;
    }
    let loc = beds[0];
    await goToPosition(bot, loc.x, loc.y, loc.z);
    const bed = bot.blockAt(loc);
    await bot.sleep(bed);
    log(bot, `You are in bed.`);
    bot.modes.pause('unstuck');
    while (bot.isSleeping) {
        await new Promise(resolve => setTimeout(resolve, 500));
    }
    log(bot, `You have woken up.`);
    return true;
}

export async function tillAndSow(bot, x, y, z, seedType=null) {
    /**
     * Till the ground at the given position and plant the given seed type.
     * @param {MinecraftBot} bot, reference to the minecraft bot.
     * @param {number} x, the x coordinate to till.
     * @param {number} y, the y coordinate to till.
     * @param {number} z, the z coordinate to till.
     * @param {string} plantType, the type of plant to plant. Defaults to none, which will only till the ground.
     * @returns {Promise<boolean>} true if the ground was tilled, false otherwise.
     * @example
     * let position = world.getPosition(bot);
     * await skills.tillAndSow(bot, position.x, position.y - 1, position.x, "wheat");
     **/
    let pos = new Vec3(Math.floor(x), Math.floor(y), Math.floor(z));
    let block = bot.blockAt(pos);
    log(bot, `Planting ${seedType} at x:${x.toFixed(1)}, y:${y.toFixed(1)}, z:${z.toFixed(1)}.`);

    if (bot.modes.isOn('cheat')) {
        let to_remove = ['_seed', '_seeds'];
        for (let remove of to_remove) {
            if (seedType.endsWith(remove)) {
                seedType = seedType.replace(remove, '');
            }
        }
        placeBlock(bot, 'farmland', x, y, z);
        placeBlock(bot, seedType, x, y+1, z);
        return true;
    }

    if (block.name !== 'grass_block' && block.name !== 'dirt' && block.name !== 'farmland') {
        log(bot, `Cannot till ${block.name}, must be grass_block or dirt.`);
        return false;
    }
    let above = bot.blockAt(new Vec3(x, y+1, z));
    if (above.name !== 'air') {
        if (block.name === 'farmland') {
            log(bot, `Land is already farmed with ${above.name}.`);
            return true;
        }
        let broken = await breakBlockAt(bot, x, y+1, z);
        if (!broken) {
            log(bot, `Cannot cannot break above block to till.`);
            return false;
        }
    }
    // if distance is too far, move to the block
    if (bot.entity.position.distanceTo(block.position) > 4.5) {
        let pos = block.position;
        bot.pathfinder.setMovements(new pf.Movements(bot));
        await goToGoal(bot, new pf.goals.GoalNear(pos.x, pos.y, pos.z, 4));
    }
    if (block.name !== 'farmland') {
        let hoe = bot.inventory.items().find(item => item.name.includes('hoe'));
        let to_equip = hoe?.name || 'diamond_hoe';
        if (!await equip(bot, to_equip)) {
            log(bot, `Cannot till, no hoes.`);
            return false;
        }
        await bot.activateBlock(block);
        log(bot, `Tilled block x:${x.toFixed(1)}, y:${y.toFixed(1)}, z:${z.toFixed(1)}.`);
    }

    if (seedType) {
        if (seedType.endsWith('seed') && !seedType.endsWith('seeds'))
            seedType += 's'; // fixes common mistake
        let equipped_seeds = await equip(bot, seedType);
        if (!equipped_seeds) {
            log(bot, `No ${seedType} to plant.`);
            return false;
        }

        await bot.activateBlock(block);
        log(bot, `Planted ${seedType} at x:${x.toFixed(1)}, y:${y.toFixed(1)}, z:${z.toFixed(1)}.`);
    }
    return true;
}

export async function activateNearestBlock(bot, type) {
    /**
     * Activate the nearest block of the given type.
     * @param {MinecraftBot} bot, reference to the minecraft bot.
     * @param {string} type, the type of block to activate.
     * @returns {Promise<boolean>} true if the block was activated, false otherwise.
     * @example
     * await skills.activateNearestBlock(bot, "lever");
     * **/
    let block = world.getNearestBlock(bot, type, 16);
    if (!block) {
        log(bot, `Could not find any ${type} to activate.`);
        return false;
    }
    if (bot.entity.position.distanceTo(block.position) > 4.5) {
        let pos = block.position;
        bot.pathfinder.setMovements(new pf.Movements(bot));
        await goToGoal(bot, new pf.goals.GoalNear(pos.x, pos.y, pos.z, 4));
    }
    await bot.activateBlock(block);
    log(bot, `Activated ${type} at x:${block.position.x.toFixed(1)}, y:${block.position.y.toFixed(1)}, z:${block.position.z.toFixed(1)}.`);
    return true;
}

/**
 * Helper function to find and navigate to a villager for trading
 * @param {MinecraftBot} bot - reference to the minecraft bot
 * @param {number} id - the entity id of the villager
 * @returns {Promise<Object|null>} the villager entity if found and reachable, null otherwise
 */
async function findAndGoToVillager(bot, id) {
    id = id+"";
    const entity = bot.entities[id];

    if (!entity) {
        log(bot, `Cannot find villager with id ${id}`);
        let entities = world.getNearbyEntities(bot, 16);
        let villager_list = "Available villagers:\n";
        for (let entity of entities) {
            if (entity.name === 'villager') {
                if (entity.metadata && entity.metadata[16] === 1) {
                    villager_list += `${entity.id}: baby villager\n`;
                } else {
                    const profession = world.getVillagerProfession(entity);
                    villager_list += `${entity.id}: ${profession}\n`;
                }
            }
        }
        if (villager_list === "Available villagers:\n") {
            log(bot, "No villagers found nearby.");
            return null;
        }
        log(bot, villager_list);
        return null;
    }

    if (entity.entityType !== bot.registry.entitiesByName.villager.id) {
        log(bot, 'Entity is not a villager');
        return null;
    }

    if (entity.metadata && entity.metadata[16] === 1) {
        log(bot, 'This is either a baby villager or a villager with no job - neither can trade');
        return null;
    }

    const distance = bot.entity.position.distanceTo(entity.position);
    if (distance > 4) {
        log(bot, `Villager is ${distance.toFixed(1)} blocks away, moving closer...`);
        try {
            bot.modes.pause('unstuck');
            const goal = new pf.goals.GoalFollow(entity, 2);
            await goToGoal(bot, goal);


            log(bot, 'Successfully reached villager');
        } catch (err) {
            log(bot, 'Failed to reach villager - pathfinding error or villager moved');
            console.log(err);
            return null;
        } finally {
            bot.modes.unpause('unstuck');
        }
    }

    return entity;
}

/**
 * Show available trades for a specified villager
 * @param {MinecraftBot} bot - reference to the minecraft bot
 * @param {number} id - the entity id of the villager to show trades for
 * @returns {Promise<boolean>} true if trades were shown successfully, false otherwise
 * @example
 * await skills.showVillagerTrades(bot, "123");
 */
export async function showVillagerTrades(bot, id) {
    const villagerEntity = await findAndGoToVillager(bot, id);
    if (!villagerEntity) {
        return false;
    }

    try {
        const villager = await bot.openVillager(villagerEntity);

        if (!villager.trades || villager.trades.length === 0) {
            log(bot, 'This villager has no trades available - might be sleeping, a baby, or jobless');
            villager.close();
            return false;
        }

        log(bot, `Villager has ${villager.trades.length} available trades:`);
        stringifyTrades(bot, villager.trades).forEach((trade, i) => {
            const tradeInfo = `${i + 1}: ${trade}`;
            console.log(tradeInfo);
            log(bot, tradeInfo);
        });

        villager.close();
        return true;
    } catch (err) {
        log(bot, 'Failed to open villager trading interface - they might be sleeping, a baby, or jobless');
        console.log('Villager trading error:', err.message);
        return false;
    }
}

/**
 * Trade with a specified villager
 * @param {MinecraftBot} bot - reference to the minecraft bot
 * @param {number} id - the entity id of the villager to trade with
 * @param {number} index - the index (1-based) of the trade to execute
 * @param {number} count - how many times to execute the trade (optional)
 * @returns {Promise<boolean>} true if trade was successful, false otherwise
 * @example
 * await skills.tradeWithVillager(bot, "123", "1", "2");
 */
export async function tradeWithVillager(bot, id, index, count) {
    const villagerEntity = await findAndGoToVillager(bot, id);
    if (!villagerEntity) {
        return false;
    }

    try {
        const villager = await bot.openVillager(villagerEntity);

        if (!villager.trades || villager.trades.length === 0) {
            log(bot, 'This villager has no trades available - might be sleeping, a baby, or jobless');
            villager.close();
            return false;
        }

        const tradeIndex = parseInt(index) - 1; // Convert to 0-based index
        const trade = villager.trades[tradeIndex];

        if (!trade) {
            log(bot, `Trade ${index} not found. This villager has ${villager.trades.length} trades available.`);
            villager.close();
            return false;
        }

        if (trade.disabled) {
            log(bot, `Trade ${index} is currently disabled`);
            villager.close();
            return false;
        }

        const item_2 = trade.inputItem2 ? stringifyItem(bot, trade.inputItem2)+' ' : '';
        log(bot, `Trading ${stringifyItem(bot, trade.inputItem1)} ${item_2}for ${stringifyItem(bot, trade.outputItem)}...`);

        const maxPossibleTrades = trade.maximumNbTradeUses - trade.nbTradeUses;
        const requestedCount = count;
        const actualCount = Math.min(requestedCount, maxPossibleTrades);

        if (actualCount <= 0) {
            log(bot, `Trade ${index} has been used to its maximum limit`);
            villager.close();
            return false;
        }

        if (!hasResources(villager.slots, trade, actualCount)) {
            log(bot, `Don't have enough resources to execute trade ${index} ${actualCount} time(s)`);
            villager.close();
            return false;
        }

        log(bot, `Executing trade ${index} ${actualCount} time(s)...`);

        try {
            await bot.trade(villager, tradeIndex, actualCount);
            log(bot, `Successfully traded ${actualCount} time(s)`);
            villager.close();
            return true;
        } catch (tradeErr) {
            log(bot, 'An error occurred while trying to execute the trade');
            console.log('Trade execution error:', tradeErr.message);
            villager.close();
            return false;
        }
    } catch (err) {
        log(bot, 'Failed to open villager trading interface');
        console.log('Villager interface error:', err.message);
        return false;
    }
}

function hasResources(window, trade, count) {
    const first = enough(trade.inputItem1, count);
    const second = !trade.inputItem2 || enough(trade.inputItem2, count);
    return first && second;

    function enough(item, count) {
        let c = 0;
        window.forEach((element) => {
            if (element && element.type === item.type && element.metadata === item.metadata) {
                c += element.count;
            }
        });
        return c >= item.count * count;
    }
}

function stringifyTrades(bot, trades) {
    return trades.map((trade) => {
        let text = stringifyItem(bot, trade.inputItem1);
        if (trade.inputItem2) text += ` & ${stringifyItem(bot, trade.inputItem2)}`;
        if (trade.disabled) text += ' x '; else text += ' » ';
        text += stringifyItem(bot, trade.outputItem);
        return `(${trade.nbTradeUses}/${trade.maximumNbTradeUses}) ${text}`;
    });
}

function stringifyItem(bot, item) {
    if (!item) return 'nothing';
    let text = `${item.count} ${item.displayName}`;
    if (item.nbt && item.nbt.value) {
        const ench = item.nbt.value.ench;
        const StoredEnchantments = item.nbt.value.StoredEnchantments;
        const Potion = item.nbt.value.Potion;
        const display = item.nbt.value.display;

        if (Potion) text += ` of ${Potion.value.replace(/_/g, ' ').split(':')[1] || 'unknown type'}`;
        if (display) text += ` named ${display.value.Name.value}`;
        if (ench || StoredEnchantments) {
            text += ` enchanted with ${(ench || StoredEnchantments).value.value.map((e) => {
                const lvl = e.lvl.value;
                const id = e.id.value;
                return bot.registry.enchantments[id].displayName + ' ' + lvl;
            }).join(' ')}`;
        }
    }
    return text;
}

export async function digDown(bot, distance = 10) {
    /**
     * Digs down a specified distance. Will stop if it reaches lava, water, or a fall of >=4 blocks below the bot.
     * @param {MinecraftBot} bot, reference to the minecraft bot.
     * @param {int} distance, distance to dig down.
     * @returns {Promise<boolean>} true if successfully dug all the way down.
     * @example
     * await skills.digDown(bot, 10);
     **/

    let start_block_pos = bot.blockAt(bot.entity.position).position;
    for (let i = 1; i <= distance; i++) {
        const targetBlock = bot.blockAt(start_block_pos.offset(0, -i, 0));
        let belowBlock = bot.blockAt(start_block_pos.offset(0, -i-1, 0));

        if (!targetBlock || !belowBlock) {
            log(bot, `Dug down ${i-1} blocks, but reached the end of the world.`);
            return true;
        }

        // Check for lava, water
        if (targetBlock.name === 'lava' || targetBlock.name === 'water' ||
            belowBlock.name === 'lava' || belowBlock.name === 'water') {
            log(bot, `Dug down ${i-1} blocks, but reached ${belowBlock ? belowBlock.name : '(lava/water)'}`)
            return false;
        }

        const MAX_FALL_BLOCKS = 2;
        let num_fall_blocks = 0;
        for (let j = 0; j <= MAX_FALL_BLOCKS; j++) {
            if (!belowBlock || (belowBlock.name !== 'air' && belowBlock.name !== 'cave_air')) {
                break;
            }
            num_fall_blocks++;
            belowBlock = bot.blockAt(belowBlock.position.offset(0, -1, 0));
        }
        if (num_fall_blocks > MAX_FALL_BLOCKS) {
            log(bot, `Dug down ${i-1} blocks, but reached a drop below the next block.`);
            return false;
        }

        if (targetBlock.name === 'air' || targetBlock.name === 'cave_air') {
            log(bot, 'Skipping air block');
            console.log(targetBlock.position);
            continue;
        }

        let dug = await breakBlockAt(bot, targetBlock.position.x, targetBlock.position.y, targetBlock.position.z);
        if (!dug) {
            log(bot, 'Failed to dig block at position:' + targetBlock.position);
            return false;
        }
    }
    log(bot, `Dug down ${distance} blocks.`);
    return true;
}

export async function goToSurface(bot) {
    /**
     * Navigate to the nearest connected 3x3 clear-sky surface region and stand on its highest block.
     * @param {MinecraftBot} bot, reference to the minecraft bot.
     * @returns {Promise<boolean>} true if the surface was reached, false otherwise.
     **/
    if (isAtSurfacePatch(bot)) {
        log(bot, 'Already standing on the highest block of a connected 3x3 clear-sky surface region.');
        return true;
    }
    const patch = findSurfacePatch(bot);
    if (!patch) {
        log(bot, `Could not identify a connected ${SURFACE_PATCH_SIZE}x${SURFACE_PATCH_SIZE} clear-sky surface region within ${SURFACE_PATCH_SEARCH_RADIUS} blocks.`);
        return false;
    }
    const reached = await goToPosition(bot, patch.stand.x, patch.stand.y, patch.stand.z, 0);
    if (!reached) {
        log(bot, `Failed to reach surface region at support=${formatVec(patch.highestBlock.position)} stand=${formatVec(patch.stand)}.`);
        return false;
    }
    log(bot, `Going to surface region center=${formatVec(patch.center)} highest_support=${formatVec(patch.highestBlock.position)} stand=${formatVec(patch.stand)} usable_cells=${patch.usableCellCount} height_variance=${patch.heightVariance}.`);
    return true;
}

export async function useToolOn(bot, toolName, targetName) {
    /**
     * Equip a tool and use it on the nearest target.
     * @param {MinecraftBot} bot
     * @param {string} toolName - item name of the tool to equip, or "hand" for no tool.
     * @param {string} targetName - entity type, block type, or "nothing" for no target
     * @returns {Promise<boolean>} true if action succeeded
     */
    if (!bot.inventory.slots.find(slot => slot && slot.name === toolName) && !bot.game.gameMode === 'creative') {
        log(bot, `You do not have any ${toolName} to use.`);
        return false;
    }

    targetName = targetName.toLowerCase();
    if (targetName === 'nothing') {
        const equipped = await equip(bot, toolName);
        if (!equipped) {
            return false;
        }
        await bot.activateItem();
        log(bot, `Used ${toolName}.`);
    } else if (world.isEntityType(targetName)) {
        const entity = world.getNearestEntityWhere(bot, e => e.name === targetName, 64);
        if (!entity) {
            log(bot, `Could not find any ${targetName}.`);
            return false;
        }
        await goToPosition(bot, entity.position.x, entity.position.y, entity.position.z);
        if (toolName === 'hand') {
            await bot.unequip('hand');
        }
        else {
            const equipped = await equip(bot, toolName);
            if (!equipped) return false;
        }
        await bot.useOn(entity);
        log(bot, `Used ${toolName} on ${targetName}.`);
    } else {
        let block = null;
        if (targetName === 'water' || targetName === 'lava') {
            block = getRememberedFluidBucketTarget(bot, targetName);
            if (block) {
                log(bot, `Using remembered ${targetName} bucket target at ${formatVec(block.position)}.`);
            }
            // we want to get liquid source blocks, not flowing blocks
            // so search for blocks with metadata 0 (not flowing)
            if (!block) {
                let blocks = world.getNearestBlocksWhere(bot, block => block.name === targetName && block.metadata === 0, 64, 1);
                if (blocks.length === 0) {
                    log(bot, `Could not find any source ${targetName}.`);
                    return false;
                }
                block = blocks[0];
            }
        }
        else {
            block = world.getNearestBlock(bot, targetName, 64);
        }
        if (!block) {
            log(bot, `Could not find any ${targetName}.`);
            return false;
        }
        const used = await useToolOnBlock(bot, toolName, block);
        if (toolName === 'bucket' && (targetName === 'water' || targetName === 'lava')) {
            clearRememberedFluidBucketTarget(bot, targetName);
        }
        return used;
    }

    return true;
 }

 export async function useToolOnBlock(bot, toolName, block, options = {}) {
    /**
     * Use a tool on a specific block.
     * @param {MinecraftBot} bot
     * @param {string} toolName - item name of the tool to equip, or "hand" for no tool.
     * @param {Block} block - the block reference to use the tool on.
     * @returns {Promise<boolean>} true if action succeeded
     */

    if (toolName === 'bucket' && isLiquidBlock(block)) {
        const success = await useBucketOnFluidSource(bot, block);
        if (success && options.recordAction !== false) {
            appendStructuredBotAction(bot, 'use_bucket', {
                item: 'bucket',
                previousBlock: block.name,
                resultBlock: 'air',
                resultCoord: block.position,
                clickedBlock: block.position,
            });
        }
        return success;
    }

    const distance = toolName === 'water_bucket' && block.name !== 'lava' ? 1.5 : 2;
    await goToPosition(bot, block.position.x, block.position.y, block.position.z, distance);
    await bot.lookAt(block.position.offset(0.5, 0.5, 0.5));

    // if block in view is closer than the target block, it is in our way. try to move closer
    const viewBlocked = () => {
        const blockInView = bot.blockAtCursor(5);
        const headPos = bot.entity.position.offset(0, bot.entity.height, 0);
        return blockInView &&
            !blockInView.position.equals(block.position) &&
            blockInView.position.distanceTo(headPos) < block.position.distanceTo(headPos);
    }
    const blockInView = bot.blockAtCursor(5);
    if (viewBlocked()) {
        log(bot, `Block ${blockInView.name} is in the way, moving closer...`);
        // choose random block next to target block, go to it
        const nearbyPos = block.position.offset(Math.random() * 2 - 1, 0, Math.random() * 2 - 1);
        await goToPosition(bot, nearbyPos.x, nearbyPos.y, nearbyPos.z, 1);
        await bot.lookAt(block.position.offset(0.5, 0.5, 0.5));
        if (viewBlocked()) {
            const blockInView = bot.blockAtCursor(5);
            log(bot, `Block ${blockInView.name} is in the way, not using ${toolName}.`);
            return false;
        }
    }

    const equipped = await equip(bot, toolName);

    if (!equipped) {
        log(bot, `Could not equip ${toolName}.`);
        return false;
    }
    if (toolName.includes('bucket')) {
        await bot.activateItem();
    }
    else {
        await bot.activateBlock(block);
    }
    log(bot, `Used ${toolName} on ${block.name}.`);
    if (options.recordAction !== false) {
        const isFluidPlacement = toolName === 'water_bucket' || toolName === 'lava_bucket';
        const resultBlock = toolName === 'water_bucket'
            ? 'water'
            : toolName === 'lava_bucket'
                ? 'lava'
                : block.name;
        appendStructuredBotAction(bot, isFluidPlacement ? 'place_fluid' : 'use_item_on_block', {
            item: toolName,
            previousBlock: block.name,
            resultBlock,
            resultCoord: options.resultCoord || block.position,
            clickedBlock: block.position,
        });
    }
    return true;
 }
