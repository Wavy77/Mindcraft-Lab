import settings from './settings.js';
import convoManager from './conversation.js';
import { Vec3 } from 'vec3';
import {
    formatNormalizedActionLogLine,
} from './player_action_log_format.js';

const AIR_LIKE_BLOCKS = new Set(['air', 'cave_air', 'void_air']);
const LIQUID_BLOCKS = new Set(['water', 'lava']);
const FLUID_BUCKET_ITEMS = new Set(['water_bucket', 'lava_bucket']);

const FACE_OFFSETS = [
    { x: 0, y: -1, z: 0 },  // 0 = bottom
    { x: 0, y:  1, z: 0 },  // 1 = top
    { x: 0, y:  0, z: -1 }, // 2 = north
    { x: 0, y:  0, z:  1 }, // 3 = south
    { x: -1, y: 0, z: 0 },  // 4 = west
    { x:  1, y: 0, z: 0 },  // 5 = east
];
const FACE_NAMES = ['down', 'up', 'north', 'south', 'west', 'east'];

const DEFAULT_OBSERVER_CONFIG = Object.freeze({
    enabled: false,
    target_player: null,
    summary_interval_ms: 10000,
    action_radius: 6.5,
    surrounding_radius: 5,
    swing_window_ms: 1200,
    sound_window_ms: 1500,
    max_entries_per_category: 4,
    max_chat_length: 220,
    report_no_activity: false,
});

// Sound patterns that indicate player actions (server only sends these for
// intentional player interactions, NOT for environmental cascades).
const PLACE_SOUND_RE   = /^(minecraft:)?block\.\w+\.place$/;
const BUCKET_EMPTY_RE  = /^(minecraft:)?item\.bucket\.empty$/;
const BUCKET_FILL_RE   = /^(minecraft:)?item\.bucket\.fill$/;
const FLINT_STEEL_RE   = /^(minecraft:)?item\.flintandsteel\.use$/;

function parseBooleanSetting(value, fallback = false) {
    if (value === undefined || value === null) {
        return fallback;
    }
    if (typeof value === 'boolean') {
        return value;
    }
    if (typeof value === 'string') {
        const normalized = value.trim().toLowerCase();
        if (['true', '1', 'yes', 'on'].includes(normalized)) {
            return true;
        }
        if (['false', '0', 'no', 'off'].includes(normalized)) {
            return false;
        }
    }
    return Boolean(value);
}

function useModActionLogSource() {
    return parseBooleanSetting(
        settings.USE_MOD_ACTION_LOG_SOURCE ?? settings.use_mod_action_log_source,
        false,
    );
}

function useMineflayerActionObserver() {
    return parseBooleanSetting(
        settings.USE_MINEFLAYER_ACTION_OBSERVER ?? settings.use_mineflayer_action_observer,
        true,
    );
}

function clampPositiveNumber(value, fallback) {
    return Number.isFinite(value) && value > 0 ? value : fallback;
}

function normalizeOverflowBucket(bucket) {
    if (!bucket) {
        return { items: [], overflow: 0 };
    }
    if (Array.isArray(bucket)) {
        return { items: bucket, overflow: 0 };
    }
    return {
        items: Array.isArray(bucket.items) ? bucket.items : [],
        overflow: Number.isFinite(bucket.overflow) ? bucket.overflow : 0,
    };
}

function selectBucketEntries(bucket, maxEntries = Infinity) {
    const normalizedBucket = normalizeOverflowBucket(bucket);
    const safeMaxEntries = Number.isFinite(maxEntries) && maxEntries > 0
        ? Math.floor(maxEntries)
        : normalizedBucket.items.length;
    const items = normalizedBucket.items.slice(0, safeMaxEntries);
    const overflow = normalizedBucket.overflow + Math.max(0, normalizedBucket.items.length - items.length);
    return { items, overflow };
}

export function isAirLikeBlock(blockOrName) {
    const name = typeof blockOrName === 'string' ? blockOrName : blockOrName?.name;
    return AIR_LIKE_BLOCKS.has(name || '');
}

export function getBlockName(block) {
    return block?.name || 'unknown';
}

export function isFlowingLiquid(block) {
    if (!block || !LIQUID_BLOCKS.has(block.name)) {
        return false;
    }
    try {
        const properties = typeof block.getProperties === 'function' ? block.getProperties() : null;
        if (properties && 'level' in properties) {
            return properties.level > 0;
        }
    } catch {
        // fall through to metadata check
    }
    // Metadata 0 = source; 1-7 = flowing, 8+ = falling (bit 3) ± flowing
    if (Number.isInteger(block.metadata)) {
        return block.metadata !== 0;
    }
    return false;
}

export function classifyBlockUpdate(oldBlock, newBlock) {
    if (!oldBlock || !newBlock) {
        return { changed: false, kind: 'unknown' };
    }

    const oldName = getBlockName(oldBlock);
    const newName = getBlockName(newBlock);

    if (oldName === newName) {
        return { changed: false, kind: 'same', oldName, newName };
    }

    if (isAirLikeBlock(oldName) && !isAirLikeBlock(newName)) {
        return { changed: true, kind: 'place', oldName, newName };
    }

    if (!isAirLikeBlock(oldName) && isAirLikeBlock(newName)) {
        return { changed: true, kind: 'break', oldName, newName };
    }

    return { changed: true, kind: 'change', oldName, newName };
}

export function toBlockCoord(position) {
    if (!position) {
        return null;
    }

    return {
        x: Math.floor(position.x),
        y: Math.floor(position.y),
        z: Math.floor(position.z),
    };
}

export function formatCoord(coord) {
    if (!coord) {
        return '(unknown)';
    }
    return `(${coord.x}, ${coord.y}, ${coord.z})`;
}

function cloneCoord(coord) {
    return coord ? { x: coord.x, y: coord.y, z: coord.z } : null;
}

function sameCoord(a, b) {
    return !!a && !!b && a.x === b.x && a.y === b.y && a.z === b.z;
}

function distanceBetween(a, b) {
    if (!a || !b) {
        return Infinity;
    }
    const dx = a.x - b.x;
    const dy = a.y - b.y;
    const dz = a.z - b.z;
    return Math.sqrt((dx * dx) + (dy * dy) + (dz * dz));
}

function distanceToBlock(position, blockPosition) {
    if (!position || !blockPosition) {
        return Infinity;
    }
    return distanceBetween(position, {
        x: blockPosition.x + 0.5,
        y: blockPosition.y + 0.5,
        z: blockPosition.z + 0.5,
    });
}

function formatDistance(distance) {
    if (!Number.isFinite(distance) || distance <= 0) {
        return null;
    }
    return `${distance.toFixed(1)}m`;
}

function clampPrecision(value, fallback = 0) {
    return Number.isFinite(value) && value >= 0 ? Math.min(6, Math.floor(value)) : fallback;
}

function formatNumber(value, precision = 0) {
    if (!Number.isFinite(value)) {
        return 'unknown';
    }
    const safePrecision = clampPrecision(precision, 0);
    if (safePrecision === 0) {
        return Number.isInteger(value) ? String(value) : Number(value).toFixed(0);
    }
    return Number(value).toFixed(safePrecision);
}

export function formatCoordWithPrecision(coord, precision = 0) {
    if (!coord) {
        return '(unknown)';
    }
    return `(${formatNumber(coord.x, precision)}, ${formatNumber(coord.y, precision)}, ${formatNumber(coord.z, precision)})`;
}

function getEntityHeldItemName(entity) {
    return entity?.heldItem?.name || entity?.equipment?.[0]?.name || 'hand';
}

function getEntityHandName(entity) {
    if (entity?.heldItem?.name || entity?.equipment?.[0]?.name) {
        return 'main_hand';
    }
    if (entity?.equipment?.[1]?.name) {
        return 'off_hand';
    }
    return 'unknown';
}

function radiansToDegrees(value) {
    return Number.isFinite(value) ? value * 180 / Math.PI : null;
}

function getBotTick(bot) {
    const candidates = [
        bot?.time?.age,
        bot?.time?.time,
        bot?.time?.timeOfDay,
    ];
    return candidates.find((value) => Number.isFinite(value)) ?? null;
}

function getStandingBlockState(bot, entity) {
    if (!entity?.position) {
        return { position: null, blockName: 'unknown' };
    }

    const position = {
        x: Math.floor(entity.position.x),
        y: Math.floor(entity.position.y - 0.01),
        z: Math.floor(entity.position.z),
    };

    let blockName = 'unknown';
    if (typeof bot?.blockAt === 'function') {
        try {
            blockName = bot.blockAt(new Vec3(position.x, position.y, position.z))?.name || 'unknown';
        } catch {
            blockName = 'unknown';
        }
    }

    return { position, blockName };
}

function formatIntCoord(coord) {
    if (!coord) {
        return 'unknown';
    }
    return `[${Math.floor(coord.x)},${Math.floor(coord.y)},${Math.floor(coord.z)}]`;
}

function formatFloat(value, precision = 6) {
    return Number.isFinite(value) ? Number(value).toFixed(precision) : 'unknown';
}

function formatFloatCoord(coord) {
    if (!coord) {
        return 'unknown';
    }
    return `[${formatFloat(coord.x)},${formatFloat(coord.y)},${formatFloat(coord.z)}]`;
}

function actionTypeForEvent(event) {
    if (event.kind === 'place') {
        const item = event.item || event.interaction?.item || '';
        if (LIQUID_BLOCKS.has(event.block) || FLUID_BUCKET_ITEMS.has(item) || event.soundAction === 'bucket_empty') {
            return 'place_fluid';
        }
        return 'place_block';
    }

    if (event.kind === 'break') {
        const previousBlock = event.previousBlock || event.block;
        if (event.soundAction === 'bucket_fill' || (event.tool === 'bucket' && LIQUID_BLOCKS.has(previousBlock))) {
            return 'use_bucket';
        }
        return 'break_block';
    }

    if (event.kind === 'use') {
        return 'use_item_on_block';
    }

    return null;
}

export function formatStructuredActionLogLine(event) {
    const actionType = actionTypeForEvent(event);
    if (!actionType) {
        return null;
    }

    const interaction = event.interaction || {};
    const resultBlock = event.resultBlock
        || (event.kind === 'place' ? event.block : event.kind === 'break' ? 'air' : event.block)
        || 'unknown';
    const item = event.item || event.tool || interaction.item || 'unknown';

    const fields = [
        `ACTION ${actionType}`,
        `item=${item}`,
    ];

    if (event.previousBlock) {
        fields.push(`previous_block=${event.previousBlock}`);
    }

    fields.push(
        `result_block=${resultBlock}`,
        `result_coord=${formatIntCoord(event.position)}`,
        `clicked_block=${formatIntCoord(interaction.clickedBlock)}`,
        `clicked_face=${interaction.clickedFace || 'unknown'}`,
        `player_pos=${formatFloatCoord(interaction.playerPosition || event.actorPosition)}`,
        `yaw=${formatFloat(interaction.yaw, 3)}`,
        `pitch=${formatFloat(interaction.pitch, 3)}`,
        `sneaking=${interaction.sneaking === undefined ? 'unknown' : String(Boolean(interaction.sneaking))}`,
        `standing_on=${formatIntCoord(interaction.standingOn)}`,
        `standing_on_block=${interaction.standingOnBlock || 'unknown'}`,
        `hand=${interaction.hand || 'unknown'}`,
        `tick=${interaction.tick ?? 'unknown'}`,
        `timestamp=${interaction.timestamp || 'unknown'}`,
    );

    return fields.join(' ');
}

function createOverflowBucket() {
    return {
        items: [],
        overflow: 0,
    };
}

function createEmptyWindow() {
    return {
        movement: {
            start: null,
            end: null,
            distance: 0,
            lastBlock: null,
            lastRaw: null,
        },
        placements: createOverflowBucket(),
        breaks: createOverflowBucket(),
        uses: createOverflowBucket(),
        nearbyChanges: createOverflowBucket(),
        timeline: [],
        seen: new Set(),
    };
}

function summarizeMovement(movement, options = {}) {
    if (!movement?.start || !movement?.end) {
        return null;
    }

    const displacement = distanceBetween(movement.start, movement.end);
    const traveledDistance = Number.isFinite(movement.distance) ? movement.distance : 0;
    if (traveledDistance < 0.25 && displacement < 0.15) {
        return null;
    }

    const precision = clampPrecision(options.movement_precision, 0);
    const parts = [`moved ${formatCoordWithPrecision(movement.start, precision)} -> ${formatCoordWithPrecision(movement.end, precision)}`];
    const distance = formatDistance(traveledDistance);
    if (distance) {
        parts.push(`(${distance})`);
    }
    return parts.join(' ');
}

function formatActorPosition(entry, options = {}) {
    if (!entry?.actorPosition) {
        return null;
    }
    const precision = clampPrecision(options.actor_position_precision, 2);
    return formatCoordWithPrecision(entry.actorPosition, precision);
}

function formatActorPositionSuffix(entry, options = {}) {
    const actorPosition = formatActorPosition(entry, options);
    if (!options.include_actor_position || !actorPosition) {
        return '';
    }
    return ` from ${actorPosition}`;
}

function summarizePlacements(placements, maxEntries = Infinity, options = {}) {
    const bucket = selectBucketEntries(placements, maxEntries);
    if (bucket.items.length === 0 && bucket.overflow === 0) {
        return null;
    }

    const items = bucket.items.map((entry) => `${entry.block} @ ${formatCoord(entry.position)}${formatActorPositionSuffix(entry, options)}`);
    let summary = `placed ${items.join(', ')}`;
    if (bucket.overflow > 0) {
        summary += ` +${bucket.overflow} more`;
    }
    return summary;
}

function summarizeBreaks(breaks, maxEntries = Infinity, options = {}) {
    const bucket = selectBucketEntries(breaks, maxEntries);
    if (bucket.items.length === 0 && bucket.overflow === 0) {
        return null;
    }

    const items = bucket.items.map((entry) => `${entry.block} with ${entry.tool} @ ${formatCoord(entry.position)}${formatActorPositionSuffix(entry, options)}`);
    let summary = `broke ${items.join(', ')}`;
    if (bucket.overflow > 0) {
        summary += ` +${bucket.overflow} more`;
    }
    return summary;
}

function summarizeUses(uses, maxEntries = Infinity, options = {}) {
    const bucket = selectBucketEntries(uses, maxEntries);
    if (bucket.items.length === 0 && bucket.overflow === 0) {
        return null;
    }

    const items = bucket.items.map((entry) => `${entry.item} @ ${formatCoord(entry.position)}${formatActorPositionSuffix(entry, options)}`);
    let summary = `used ${items.join(', ')}`;
    if (bucket.overflow > 0) {
        summary += ` +${bucket.overflow} more`;
    }
    return summary;
}

function summarizeNearbyChanges(nearbyChanges, maxEntries = Infinity, options = {}) {
    const bucket = selectBucketEntries(nearbyChanges, maxEntries);
    if (bucket.items.length === 0 && bucket.overflow === 0) {
        return null;
    }

    const items = bucket.items.map((entry) => {
        const suffix = formatActorPositionSuffix(entry, options);
        const posStr = formatCoord(entry.position);
        if (isAirLikeBlock(entry.from) && !isAirLikeBlock(entry.to)) {
            return `${entry.to} emerged @ ${posStr}${suffix}`;
        }
        if (!isAirLikeBlock(entry.from) && isAirLikeBlock(entry.to)) {
            return `${entry.from} vanished @ ${posStr}${suffix}`;
        }
        return `${entry.from} became ${entry.to} @ ${posStr}${suffix}`;
    });
    let summary = items.join(', ');
    if (bucket.overflow > 0) {
        summary += ` +${bucket.overflow} more`;
    }
    return summary;
}

function summarizeTimelineEvent(event, options = {}) {
    if (!event) {
        return null;
    }

    if (event.kind === 'place') {
        return `placed ${event.block} @ ${formatCoord(event.position)}${formatActorPositionSuffix(event, options)}`;
    }

    if (event.kind === 'break') {
        return `broke ${event.block} with ${event.tool} @ ${formatCoord(event.position)}${formatActorPositionSuffix(event, options)}`;
    }

    if (event.kind === 'use') {
        return `used ${event.item} @ ${formatCoord(event.position)}${formatActorPositionSuffix(event, options)}`;
    }

    const suffix = formatActorPositionSuffix(event, options);
    const posStr = formatCoord(event.position);

    if (event.kind === 'emerged') {
        return `${event.to} emerged @ ${posStr}${suffix}`;
    }
    if (event.kind === 'vanished') {
        return `${event.from} vanished @ ${posStr}${suffix}`;
    }
    if (event.kind === 'transformed') {
        return `${event.from} became ${event.to} @ ${posStr}${suffix}`;
    }

    // Legacy fallback for old snapshots
    if (event.kind === 'nearby') {
        return `${event.from} -> ${event.to} @ ${posStr}${suffix}`;
    }

    return null;
}

function formatMovementLogLine(movement, options = {}) {
    if (!movement?.start || !movement?.end) {
        return null;
    }

    const displacement = distanceBetween(movement.start, movement.end);
    const traveledDistance = Number.isFinite(movement.distance) ? movement.distance : 0;
    if (traveledDistance < 0.25 && displacement < 0.15) {
        return null;
    }

    const precision = clampPrecision(options.movement_precision, 2);
    return `Moved from ${formatCoordWithPrecision(movement.start, precision)} to ${formatCoordWithPrecision(movement.end, precision)}`;
}

function formatActionLogLine(event) {
    if (event?.kind === 'place') {
        return formatNormalizedActionLogLine({
            type: 'place',
            block: event.block,
            position: event.position,
        });
    }

    if (event?.kind === 'break') {
        return formatNormalizedActionLogLine({
            type: 'break',
            block: event.block,
            position: event.position,
        });
    }

    if (event?.kind === 'use') {
        return formatNormalizedActionLogLine({
            type: 'use',
            item: event.item,
            position: event.position,
        });
    }

    return null;
}

function formatEventLogLine(event, options = {}) {
    if (!event) {
        return null;
    }

    const actorPosition = formatActorPosition(event, options);
    const actorSuffix = actorPosition ? ` at ${actorPosition}` : '';
    const posStr = formatCoord(event.position);

    if (event.kind === 'place') {
        return `Placed ${event.block} @ ${posStr}${actorSuffix}`;
    }

    if (event.kind === 'break') {
        return `Broke ${event.block} with ${event.tool} @ ${posStr}${actorSuffix}`;
    }

    if (event.kind === 'use') {
        return `Used ${event.item} @ ${posStr}${actorSuffix}`;
    }

    if (event.kind === 'emerged') {
        return `${event.to} emerged @ ${posStr}${actorSuffix}`;
    }

    if (event.kind === 'vanished') {
        return `${event.from} vanished @ ${posStr}${actorSuffix}`;
    }

    if (event.kind === 'transformed') {
        return `${event.from} became ${event.to} @ ${posStr}${actorSuffix}`;
    }

    // Legacy fallback
    if (event.kind === 'nearby') {
        return `${event.from} -> ${event.to} @ ${posStr}${actorSuffix}`;
    }

    return null;
}

export function hasObservationActivity(windowSnapshot) {
    if (!windowSnapshot) {
        return false;
    }

    const movement = summarizeMovement(windowSnapshot.movement);
    if (movement) {
        return true;
    }

    if (Array.isArray(windowSnapshot.timeline) && windowSnapshot.timeline.length > 0) {
        return true;
    }

    const buckets = [
        normalizeOverflowBucket(windowSnapshot.placements),
        normalizeOverflowBucket(windowSnapshot.breaks),
        normalizeOverflowBucket(windowSnapshot.uses),
        normalizeOverflowBucket(windowSnapshot.nearbyChanges),
    ];

    return buckets.some((bucket) => bucket.items.length > 0 || bucket.overflow > 0);
}

export function buildObservationMessages(targetName, windowSnapshot, options = {}) {
    const config = {
        ...DEFAULT_OBSERVER_CONFIG,
        ...(options || {}),
    };

    const maxEntries = clampPositiveNumber(
        config.max_entries_per_category,
        DEFAULT_OBSERVER_CONFIG.max_entries_per_category,
    );
    const safeTarget = targetName || 'player';
    const segments = config.use_event_timeline && Array.isArray(windowSnapshot?.timeline)
        ? [
            summarizeMovement(windowSnapshot?.movement, config),
            ...windowSnapshot.timeline.map((entry) => summarizeTimelineEvent(entry, config)),
        ].filter(Boolean)
        : [
            summarizeMovement(windowSnapshot?.movement, config),
            summarizePlacements(windowSnapshot?.placements, maxEntries, config),
            summarizeBreaks(windowSnapshot?.breaks, maxEntries, config),
            summarizeUses(windowSnapshot?.uses, maxEntries, config),
            summarizeNearbyChanges(windowSnapshot?.nearbyChanges, maxEntries, config),
        ].filter(Boolean);

    if (segments.length === 0) {
        if (!config.report_no_activity) {
            return [];
        }
        segments.push('no clear actions in the last 10s');
    }

    const maxChatLength = Math.max(80, clampPositiveNumber(config.max_chat_length, DEFAULT_OBSERVER_CONFIG.max_chat_length));
    const prefix = `${safeTarget}: `;
    const messages = [];
    let current = prefix;

    for (const segment of segments) {
        const separator = current === prefix ? '' : '; ';
        const candidate = `${current}${separator}${segment}`;

        if (candidate.length <= maxChatLength) {
            current = candidate;
            continue;
        }

        if (current !== prefix) {
            messages.push(current);
        }

        if ((prefix.length + segment.length) <= maxChatLength) {
            current = `${prefix}${segment}`;
            continue;
        }

        const available = Math.max(0, maxChatLength - prefix.length - 3);
        const truncatedSegment = `${segment.slice(0, available)}...`;
        messages.push(`${prefix}${truncatedSegment}`);
        current = prefix;
    }

    if (current !== prefix) {
        messages.push(current);
    }

    return messages;
}

export function buildObservationLogLines(windowSnapshot, options = {}) {
    const config = {
        ...DEFAULT_OBSERVER_CONFIG,
        ...(options || {}),
    };

    const lines = [];
    const movementLine = formatMovementLogLine(windowSnapshot?.movement, config);
    if (movementLine) {
        lines.push(movementLine);
    }

    if (config.use_event_timeline && Array.isArray(windowSnapshot?.timeline) && windowSnapshot.timeline.length > 0) {
        for (const entry of windowSnapshot.timeline) {
            const line = formatActionLogLine(entry) || formatEventLogLine(entry, config);
            if (line) {
                lines.push(line);
            }
        }
    }
    else {
        for (const entry of normalizeOverflowBucket(windowSnapshot?.placements).items) {
            const line = formatActionLogLine({ kind: 'place', ...entry }) || formatEventLogLine({ kind: 'place', ...entry }, config);
            if (line) {
                lines.push(line);
            }
        }

        for (const entry of normalizeOverflowBucket(windowSnapshot?.breaks).items) {
            const line = formatActionLogLine({ kind: 'break', ...entry }) || formatEventLogLine({ kind: 'break', ...entry }, config);
            if (line) {
                lines.push(line);
            }
        }

        for (const entry of normalizeOverflowBucket(windowSnapshot?.uses).items) {
            const line = formatActionLogLine({ kind: 'use', ...entry }) || formatEventLogLine({ kind: 'use', ...entry }, config);
            if (line) {
                lines.push(line);
            }
        }

        for (const entry of normalizeOverflowBucket(windowSnapshot?.nearbyChanges).items) {
            const line = formatEventLogLine({ kind: 'nearby', ...entry }, config);
            if (line) {
                lines.push(line);
            }
        }
    }

    if (lines.length === 0 && config.report_no_activity) {
        lines.push('No clear actions');
    }

    return lines;
}

export class PlayerActionObserver {
    constructor(agent) {
        this.agent = agent;
        this.bot = agent.bot;
        this.targetName = null;
        this.window = createEmptyWindow();
        this.completedWindows = [];
        this.lastSwing = null;
        this.summaryTimer = null;
        this.started = false;
        this.flushing = false;

        // Protocol-level signals (server-authoritative)
        this.pendingBreaks = new Map();   // coordKey → { time, tool }
        this.recentSounds  = [];          // [{ position, time, action }]

        this.onPhysicsTick = this.onPhysicsTick.bind(this);
        this.onEntitySwingArm = this.onEntitySwingArm.bind(this);
        this.onBlockUpdate = this.onBlockUpdate.bind(this);
        this.onBlockBreakProgress = this.onBlockBreakProgress.bind(this);
        this.onBlockBreakEnd = this.onBlockBreakEnd.bind(this);
        this.onSoundEffect = this.onSoundEffect.bind(this);
    }

    getConfig() {
        return {
            ...DEFAULT_OBSERVER_CONFIG,
            ...(settings.player_action_observer || {}),
        };
    }

    start() {
        if (this.started) {
            return;
        }

        const config = this.getConfig();
        if (!config.enabled) {
            return;
        }
        if (useModActionLogSource() && !useMineflayerActionObserver()) {
            console.log('[OBSERVER] disabled as ACTION source because USE_MOD_ACTION_LOG_SOURCE=true');
            return;
        }

        this.started = true;
        this.refreshTarget(true);

        this.bot.on('physicsTick', this.onPhysicsTick);
        this.bot.on('entitySwingArm', this.onEntitySwingArm);
        this.bot.on('blockUpdate', this.onBlockUpdate);
        this.bot.on('blockBreakProgressObserved', this.onBlockBreakProgress);
        this.bot.on('blockBreakProgressEnd', this.onBlockBreakEnd);
        this.bot.on('soundEffectHeard', this.onSoundEffect);

        this.summaryTimer = setInterval(() => {
            void this.flushSummary();
        }, clampPositiveNumber(config.summary_interval_ms, DEFAULT_OBSERVER_CONFIG.summary_interval_ms));
    }

    stop() {
        if (!this.started) {
            return;
        }

        this.started = false;
        clearInterval(this.summaryTimer);
        this.summaryTimer = null;

        this.bot.removeListener('physicsTick', this.onPhysicsTick);
        this.bot.removeListener('entitySwingArm', this.onEntitySwingArm);
        this.bot.removeListener('blockUpdate', this.onBlockUpdate);
        this.bot.removeListener('blockBreakProgressObserved', this.onBlockBreakProgress);
        this.bot.removeListener('blockBreakProgressEnd', this.onBlockBreakEnd);
        this.bot.removeListener('soundEffectHeard', this.onSoundEffect);
    }

    isBotUsername(username) {
        if (!username) {
            return false;
        }

        return username === this.bot.username
            || convoManager.isOtherAgent(username)
            || this.agent.task?.agent_names?.includes(username);
    }

    getPinnedTargetName() {
        const configuredTarget = typeof this.getConfig().target_player === 'string'
            ? this.getConfig().target_player.trim()
            : '';
        if (configuredTarget) {
            return configuredTarget;
        }

        if (!Array.isArray(settings.only_chat_with)) {
            return null;
        }

        return settings.only_chat_with.find((username) => username && !this.isBotUsername(username)) || null;
    }

    resolveTargetName() {
        const pinnedTarget = this.getPinnedTargetName();
        if (pinnedTarget) {
            return pinnedTarget;
        }

        if (this.targetName && this.bot.players[this.targetName]?.entity && !this.isBotUsername(this.targetName)) {
            return this.targetName;
        }

        const candidates = Object.values(this.bot.players)
            .filter((player) => player?.username && player.entity && !this.isBotUsername(player.username))
            .sort((left, right) => left.entity.position.distanceTo(this.bot.entity.position) - right.entity.position.distanceTo(this.bot.entity.position));

        return candidates[0]?.username || null;
    }

    refreshTarget(force = false) {
        const nextTarget = this.resolveTargetName();
        if (!force && nextTarget === this.targetName) {
            return nextTarget;
        }

        if (nextTarget !== this.targetName) {
            if (this.targetName) {
                this.queueCurrentWindow(this.targetName);
            }

            this.targetName = nextTarget;
            this.lastSwing = null;
            this.pendingBreaks.clear();
            this.recentSounds = [];
            this.window = createEmptyWindow();
            this.seedWindowFromCurrentTarget();

            if (nextTarget) {
                console.log(`${this.agent.name} observing player ${nextTarget}`);
            }
        }

        return nextTarget;
    }

    getTargetEntity() {
        const targetName = this.refreshTarget();
        if (!targetName) {
            return null;
        }
        return this.bot.players[targetName]?.entity || null;
    }

    seedWindowFromCurrentTarget() {
        const entity = this.targetName ? this.bot.players[this.targetName]?.entity : null;
        if (!entity?.position) {
            return;
        }

        const blockCoord = toBlockCoord(entity.position);
        this.window.movement.start = {
            x: entity.position.x,
            y: entity.position.y,
            z: entity.position.z,
        };
        this.window.movement.end = {
            x: entity.position.x,
            y: entity.position.y,
            z: entity.position.z,
        };
        this.window.movement.lastBlock = cloneCoord(blockCoord);
        this.window.movement.lastRaw = {
            x: entity.position.x,
            y: entity.position.y,
            z: entity.position.z,
        };
    }

    snapshotWindow(window = this.window) {
        return {
            movement: {
                start: cloneCoord(window.movement.start),
                end: cloneCoord(window.movement.end),
                distance: window.movement.distance,
            },
            placements: {
                items: window.placements.items.map((entry) => ({
                    block: entry.block,
                    position: cloneCoord(entry.position),
                    actorPosition: cloneCoord(entry.actorPosition),
                })),
                overflow: window.placements.overflow,
            },
            breaks: {
                items: window.breaks.items.map((entry) => ({
                    block: entry.block,
                    tool: entry.tool,
                    position: cloneCoord(entry.position),
                    actorPosition: cloneCoord(entry.actorPosition),
                })),
                overflow: window.breaks.overflow,
            },
            uses: {
                items: window.uses.items.map((entry) => ({
                    item: entry.item,
                    position: cloneCoord(entry.position),
                    actorPosition: cloneCoord(entry.actorPosition),
                })),
                overflow: window.uses.overflow,
            },
            nearbyChanges: {
                items: window.nearbyChanges.items.map((entry) => ({
                    from: entry.from,
                    to: entry.to,
                    position: cloneCoord(entry.position),
                    actorPosition: cloneCoord(entry.actorPosition),
                })),
                overflow: window.nearbyChanges.overflow,
            },
            timeline: window.timeline.map((entry) => ({
                kind: entry.kind,
                block: entry.block,
                item: entry.item,
                tool: entry.tool,
                from: entry.from,
                to: entry.to,
                position: cloneCoord(entry.position),
                actorPosition: cloneCoord(entry.actorPosition),
            })),
        };
    }

    queueCurrentWindow(targetName) {
        const snapshot = this.snapshotWindow();
        if (!hasObservationActivity(snapshot)) {
            return;
        }

        this.completedWindows.push({
            targetName,
            snapshot,
        });
    }

    recordBucketEntry(bucket, key, entry) {
        if (this.window.seen.has(key)) {
            return false;
        }

        this.window.seen.add(key);
        bucket.items.push(entry);
        return true;
    }

    recordTimelineEntry(entry) {
        this.window.timeline.push(entry);
    }

    recordAction(bucket, key, entry, timelineEntry) {
        if (!this.recordBucketEntry(bucket, key, entry)) {
            return false;
        }

        this.recordTimelineEntry(timelineEntry);
        this.appendStructuredActionLog(timelineEntry);
        return true;
    }

    appendStructuredActionLog(entry) {
        if (useModActionLogSource()) {
            console.log('[OBSERVER] disabled as ACTION source because USE_MOD_ACTION_LOG_SOURCE=true');
            return;
        }

        const line = formatStructuredActionLogLine(entry);
        if (!line) {
            return;
        }

        try {
            this.agent?.learning_mode?.observePlayerActionLine?.(line, {
                source: 'mineflayer_action_observer',
                targetName: this.targetName,
            });
        } catch (error) {
            console.warn(`Failed to append structured player-action log: ${error.message}`);
        }
    }

    captureInteractionState(entity, {
        clickedBlock = null,
        clickedFace = null,
    } = {}) {
        const standing = getStandingBlockState(this.bot, entity);
        const pos = entity?.position;

        return {
            timestamp: new Date().toISOString(),
            tick: getBotTick(this.bot),
            item: getEntityHeldItemName(entity),
            playerPosition: pos ? { x: pos.x, y: pos.y, z: pos.z } : null,
            yaw: radiansToDegrees(entity?.yaw),
            pitch: radiansToDegrees(entity?.pitch),
            sneaking: Boolean(entity?.crouching),
            standingOn: standing.position,
            standingOnBlock: standing.blockName,
            hand: getEntityHandName(entity),
            clickedBlock: cloneCoord(clickedBlock),
            clickedFace,
        };
    }

    findMatchingSwingInteraction(blockCoord, matchKinds, { allowConsumed = false } = {}) {
        if (!this.lastSwing || (this.lastSwing.consumed && !allowConsumed)) {
            return null;
        }

        const config = this.getConfig();
        if ((Date.now() - this.lastSwing.time) > clampPositiveNumber(config.swing_window_ms, DEFAULT_OBSERVER_CONFIG.swing_window_ms)) {
            return null;
        }

        const { targetPosition, adjacentPosition } = this.lastSwing;
        if (targetPosition || adjacentPosition) {
            const matchesTarget = matchKinds.includes('target') && targetPosition && sameCoord(blockCoord, targetPosition);
            const matchesAdjacent = matchKinds.includes('adjacent') && adjacentPosition && sameCoord(blockCoord, adjacentPosition);
            return matchesTarget || matchesAdjacent ? this.lastSwing.interaction : null;
        }

        if (distanceToBlock(this.lastSwing.position, blockCoord) <= clampPositiveNumber(config.action_radius, DEFAULT_OBSERVER_CONFIG.action_radius)) {
            return this.lastSwing.interaction;
        }

        return null;
    }

    onPhysicsTick() {
        const entity = this.getTargetEntity();
        if (!entity?.position) {
            return;
        }

        const rawPosition = {
            x: entity.position.x,
            y: entity.position.y,
            z: entity.position.z,
        };
        const blockCoord = toBlockCoord(entity.position);
        const movement = this.window.movement;

        if (!movement.start) {
            movement.start = cloneCoord(rawPosition);
            movement.end = cloneCoord(rawPosition);
            movement.lastBlock = cloneCoord(blockCoord);
            movement.lastRaw = rawPosition;
            return;
        }

        movement.distance += distanceBetween(rawPosition, movement.lastRaw);
        movement.lastRaw = rawPosition;
        movement.end = cloneCoord(rawPosition);

        if (!sameCoord(blockCoord, movement.lastBlock)) {
            movement.lastBlock = cloneCoord(blockCoord);
        }
    }

    onEntitySwingArm(entity) {
        if (!entity?.username || entity.username !== this.refreshTarget()) {
            return;
        }

        // Raycast from the entity's eye position to find the exact block
        // they're targeting.  This replaces the old radius-based guessing.
        let targetPosition = null;
        let adjacentPosition = null;
        let targetFace = null;
        let targetFaceName = null;

        try {
            const targetBlock = typeof this.bot.blockAtEntityCursor === 'function'
                ? this.bot.blockAtEntityCursor(entity, 6)
                : null;

            if (targetBlock?.position) {
                const tp = targetBlock.position;
                targetPosition = { x: tp.x, y: tp.y, z: tp.z };

                // Compute where a placed block would appear (adjacent face).
                const face = targetBlock.face;
                if (Number.isInteger(face) && face >= 0 && face < 6) {
                    targetFace = face;
                    targetFaceName = FACE_NAMES[face];
                    const off = FACE_OFFSETS[face];
                    adjacentPosition = {
                        x: tp.x + off.x,
                        y: tp.y + off.y,
                        z: tp.z + off.z,
                    };
                }
            }
        } catch {
            // Raycast unavailable or failed — fall through with null targets.
        }

        this.lastSwing = {
            time: Date.now(),
            position: {
                x: entity.position.x,
                y: entity.position.y,
                z: entity.position.z,
            },
            tool: getEntityHeldItemName(entity),
            consumed: false,
            targetPosition,
            adjacentPosition,
            targetFace,
            targetFaceName,
            interaction: this.captureInteractionState(entity, {
                clickedBlock: targetPosition,
                clickedFace: targetFaceName,
            }),
        };
    }

    /**
     * Try to attribute a block change to an unconsumed player swing.
     *
     * With raycast data: only the exact target block (break) or adjacent
     * face block (place) can match.  Without raycast data (fallback):
     * use the old distance-based check.
     *
     * Each swing can only produce ONE attributed action.
     */
    consumeSwingForAction(blockPosition) {
        if (!this.lastSwing || this.lastSwing.consumed) {
            return false;
        }

        const config = this.getConfig();
        if ((Date.now() - this.lastSwing.time) > clampPositiveNumber(config.swing_window_ms, DEFAULT_OBSERVER_CONFIG.swing_window_ms)) {
            return false;
        }

        const { targetPosition, adjacentPosition } = this.lastSwing;

        if (targetPosition || adjacentPosition) {
            // Raycast data available — only match the precise coordinates.
            const matchesTarget   = targetPosition   && sameCoord(blockPosition, targetPosition);
            const matchesAdjacent = adjacentPosition  && sameCoord(blockPosition, adjacentPosition);
            if (!matchesTarget && !matchesAdjacent) {
                return false;
            }
        } else {
            // Fallback: no raycast — use distance check.
            if (distanceToBlock(this.lastSwing.position, blockPosition) > clampPositiveNumber(config.action_radius, DEFAULT_OBSERVER_CONFIG.action_radius)) {
                return false;
            }
        }

        this.lastSwing.consumed = true;
        return true;
    }

    /**
     * Mark the current swing as consumed (if any).
     * Called when a protocol signal (priority 1/2) accounts for the player's
     * action so that the swing+raycast fallback (priority 3) won't reuse it
     * on subsequent environmental block changes.
     */
    consumeCurrentSwing() {
        if (this.lastSwing && !this.lastSwing.consumed) {
            this.lastSwing.consumed = true;
        }
    }

    // ── Protocol signal: server tells us WHO is breaking WHAT ────────────

    onBlockBreakProgress(block, destroyStage, entity) {
        if (!entity?.username || entity.username !== this.targetName) {
            return;
        }
        const pos = block?.position;
        if (!pos) {
            return;
        }
        const blockCoord = toBlockCoord(pos);
        const key = `${blockCoord.x},${blockCoord.y},${blockCoord.z}`;
        this.pendingBreaks.set(key, {
            time: Date.now(),
            tool: getEntityHeldItemName(entity),
            interaction: this.findMatchingSwingInteraction(blockCoord, ['target'])
                || this.captureInteractionState(entity, { clickedBlock: blockCoord }),
        });
    }

    onBlockBreakEnd(block, entity) {
        if (!entity?.username || entity.username !== this.targetName) {
            return;
        }
        const pos = block?.position;
        if (!pos) {
            return;
        }
        const key = `${Math.floor(pos.x)},${Math.floor(pos.y)},${Math.floor(pos.z)}`;
        this.pendingBreaks.delete(key);
    }

    // ── Protocol signal: server sends placement / bucket / ignition sounds ──

    onSoundEffect(soundName, position) {
        if (!soundName || !position) {
            return;
        }

        let action = null;
        if (PLACE_SOUND_RE.test(soundName))       action = 'place';
        else if (BUCKET_EMPTY_RE.test(soundName))  action = 'bucket_empty';
        else if (BUCKET_FILL_RE.test(soundName))   action = 'bucket_fill';
        else if (FLINT_STEEL_RE.test(soundName))   action = 'flint_steel';
        if (!action) {
            return;
        }

        // Only keep sounds near the target player (within action radius).
        const targetEntity = this.targetName
            ? this.bot.players[this.targetName]?.entity
            : null;
        if (!targetEntity?.position) {
            return;
        }
        const config = this.getConfig();
        const radius = clampPositiveNumber(config.action_radius, DEFAULT_OBSERVER_CONFIG.action_radius);
        if (distanceBetween(targetEntity.position, position) > radius) {
            return;
        }

        this.recentSounds.push({
            position: toBlockCoord(position),
            time: Date.now(),
            action,
            item: getEntityHeldItemName(targetEntity),
            interaction: this.captureInteractionState(targetEntity),
        });

        // Evict stale entries.
        const cutoff = Date.now() - clampPositiveNumber(config.sound_window_ms, DEFAULT_OBSERVER_CONFIG.sound_window_ms);
        this.recentSounds = this.recentSounds.filter(s => s.time >= cutoff);
    }

    /**
     * Find and consume a recent sound event at the given block coordinate.
     * Returns the sound entry or null.
     */
    consumeSound(blockCoord) {
        const config = this.getConfig();
        const cutoff = Date.now() - clampPositiveNumber(config.sound_window_ms, DEFAULT_OBSERVER_CONFIG.sound_window_ms);
        const idx = this.recentSounds.findIndex(s =>
            s.time >= cutoff &&
            s.position.x === blockCoord.x &&
            s.position.y === blockCoord.y &&
            s.position.z === blockCoord.z,
        );
        if (idx === -1) {
            return null;
        }
        return this.recentSounds.splice(idx, 1)[0];
    }

    onBlockUpdate(oldBlock, newBlock) {
        const targetEntity = this.getTargetEntity();
        const position = newBlock?.position || oldBlock?.position;

        if (!targetEntity?.position || !position) {
            return;
        }

        const config = this.getConfig();
        const surroundingRadius = clampPositiveNumber(config.surrounding_radius, DEFAULT_OBSERVER_CONFIG.surrounding_radius);
        const targetDistance = distanceToBlock(targetEntity.position, position);
        const withinSurroundings = targetDistance <= surroundingRadius;

        const change = classifyBlockUpdate(oldBlock, newBlock);
        if (!change.changed) {
            return;
        }

        const blockCoord = toBlockCoord(position);
        const coordKey = `${blockCoord.x},${blockCoord.y},${blockCoord.z}`;
        const actorPosition = {
            x: targetEntity.position.x,
            y: targetEntity.position.y,
            z: targetEntity.position.z,
        };

        // Flowing liquid is never a direct player action — always environmental.
        const isFlowingNew = !isAirLikeBlock(change.newName) && isFlowingLiquid(newBlock);
        const isFlowingOld = !isAirLikeBlock(change.oldName) && isFlowingLiquid(oldBlock);

        // ── Priority 1: pending break from blockBreakProgressObserved ───
        // The server told us exactly who is breaking this block.
        const pendingBreak = this.pendingBreaks.get(coordKey);
        if (pendingBreak && isAirLikeBlock(change.newName)) {
            this.pendingBreaks.delete(coordKey);
            // The swing that produced this break is accounted for —
            // consume it so priority 3 can't reuse it on environmental changes.
            const interaction = this.findMatchingSwingInteraction(blockCoord, ['target'])
                || pendingBreak.interaction
                || this.captureInteractionState(targetEntity, { clickedBlock: blockCoord });
            this.consumeCurrentSwing();
            const entry = {
                block: change.oldName,
                tool: pendingBreak.tool || getEntityHeldItemName(targetEntity),
                item: pendingBreak.tool || getEntityHeldItemName(targetEntity),
                previousBlock: change.oldName,
                resultBlock: change.newName,
                position: blockCoord,
                actorPosition,
                interaction,
            };
            this.recordAction(this.window.breaks, `break:${coordKey}:${change.oldName}`, entry, { kind: 'break', ...entry });
            return;
        }

        // ── Priority 2: placement / bucket sound from soundEffectHeard ──
        // The server only sends these sounds for real player interactions,
        // NOT for environmental cascades (water flow, obsidian forming, etc).
        const sound = this.consumeSound(blockCoord);
        if (sound && !isFlowingNew) {
            // One action = one swing.  Consume it so subsequent environmental
            // block changes (obsidian from water+lava, portal cascade, etc.)
            // fall through to the environmental bucket instead of being
            // falsely attributed via the swing+raycast fallback.
            const soundMatchKinds = sound.action === 'bucket_fill' ? ['target'] : ['adjacent'];
            const interaction = this.findMatchingSwingInteraction(blockCoord, soundMatchKinds)
                || sound.interaction
                || this.captureInteractionState(targetEntity);
            this.consumeCurrentSwing();
            if (sound.action === 'bucket_fill' && isAirLikeBlock(change.newName)) {
                // Collected liquid with bucket → break
                const entry = {
                    block: change.oldName,
                    tool: 'bucket',
                    item: 'bucket',
                    previousBlock: change.oldName,
                    resultBlock: change.newName,
                    position: blockCoord,
                    actorPosition,
                    interaction,
                    soundAction: sound.action,
                };
                this.recordAction(this.window.breaks, `break:${coordKey}:${change.oldName}`, entry, { kind: 'break', ...entry });
            } else if (sound.action === 'flint_steel' && !isAirLikeBlock(change.newName)) {
                const entry = {
                    item: 'flint_and_steel',
                    previousBlock: change.oldName,
                    resultBlock: change.newName,
                    position: blockCoord,
                    actorPosition,
                    interaction,
                    soundAction: sound.action,
                };
                this.recordAction(this.window.uses, `use:${coordKey}:flint_and_steel`, entry, { kind: 'use', ...entry });
            } else if (!isAirLikeBlock(change.newName)) {
                // Placed block / emptied bucket / ignited → placement
                const entry = {
                    block: change.newName,
                    item: interaction?.item || sound.item || getEntityHeldItemName(targetEntity),
                    previousBlock: change.oldName,
                    resultBlock: change.newName,
                    position: blockCoord,
                    actorPosition,
                    interaction,
                    soundAction: sound.action,
                };
                this.recordAction(this.window.placements, `place:${coordKey}:${change.newName}`, entry, { kind: 'place', ...entry });
            }
            return;
        }

        // ── Priority 3: swing + raycast fallback ────────────────────────
        // For instant breaks (creative) or actions that don't produce sounds.
        if (!isFlowingNew && !isFlowingOld && this.consumeSwingForAction(blockCoord)) {
            const interaction = this.lastSwing?.interaction || this.captureInteractionState(targetEntity);
            if (isAirLikeBlock(change.newName)) {
                const entry = {
                    block: change.oldName,
                    tool: this.lastSwing?.tool || getEntityHeldItemName(targetEntity),
                    item: this.lastSwing?.tool || getEntityHeldItemName(targetEntity),
                    previousBlock: change.oldName,
                    resultBlock: change.newName,
                    position: blockCoord,
                    actorPosition,
                    interaction,
                };
                this.recordAction(this.window.breaks, `break:${coordKey}:${change.oldName}`, entry, { kind: 'break', ...entry });
            } else {
                const swingTool = this.lastSwing?.tool || getEntityHeldItemName(targetEntity);
                if (swingTool === 'flint_and_steel') {
                    const entry = {
                        item: swingTool,
                        previousBlock: change.oldName,
                        resultBlock: change.newName,
                        position: blockCoord,
                        actorPosition,
                        interaction,
                    };
                    this.recordAction(this.window.uses, `use:${coordKey}:${swingTool}`, entry, { kind: 'use', ...entry });
                } else {
                    const entry = {
                        block: change.newName,
                        item: swingTool,
                        previousBlock: change.oldName,
                        resultBlock: change.newName,
                        position: blockCoord,
                        actorPosition,
                        interaction,
                    };
                    this.recordAction(this.window.placements, `place:${coordKey}:${change.newName}`, entry, { kind: 'place', ...entry });
                }
            }
            return;
        }

        // ── Environmental change (no protocol signal matched) ───────────
        if (!withinSurroundings) {
            return;
        }

        let envKind;
        if (isAirLikeBlock(change.oldName) && !isAirLikeBlock(change.newName)) {
            envKind = 'emerged';
        } else if (!isAirLikeBlock(change.oldName) && isAirLikeBlock(change.newName)) {
            envKind = 'vanished';
        } else {
            envKind = 'transformed';
        }

        const entry = {
            from: change.oldName,
            to: change.newName,
            position: blockCoord,
            actorPosition,
        };
        if (this.recordBucketEntry(this.window.nearbyChanges, `nearby:${coordKey}:${change.oldName}:${change.newName}`, entry)) {
            this.recordTimelineEntry({ kind: envKind, ...entry });
        }
    }

    async flushSummary() {
        if (!this.started || this.flushing) {
            return;
        }

        this.flushing = true;
        try {
            this.refreshTarget();
            const currentTargetName = this.targetName;
            const currentSnapshot = this.snapshotWindow();
            const queuedWindows = this.completedWindows.slice();
            this.completedWindows = [];

            this.window = createEmptyWindow();
            this.seedWindowFromCurrentTarget();

            if (currentTargetName && (hasObservationActivity(currentSnapshot) || this.getConfig().report_no_activity)) {
                queuedWindows.push({
                    targetName: currentTargetName,
                    snapshot: currentSnapshot,
                });
            }

            for (const entry of queuedWindows) {
                const messages = buildObservationMessages(entry.targetName, entry.snapshot, {
                    ...this.getConfig(),
                    movement_precision: 2,
                });
                for (const message of messages) {
                    await this.agent.openChat(message, { logTag: 'observer', skipChatLog: true });
                }
            }
        } finally {
            this.flushing = false;
        }
    }
}
