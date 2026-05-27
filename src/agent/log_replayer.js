import { readFileSync, writeFileSync, mkdirSync } from 'fs';
import path from 'path';

const ACTION_TYPES = new Set([
    'place_block',
    'place_fluid',
    'use_bucket',
    'break_block',
    'use_item_on_block',
]);

const ESSENTIAL_FIELDS = [
    'item',
    'result_coord',
    'clicked_block',
    'clicked_face',
    'player_pos',
    'yaw',
    'pitch',
];

const FIELD_RE = /([A-Za-z_][A-Za-z0-9_]*)=(\[[^\]]*\]|[^\s]+)/g;
const TEMPLATE_COORD_FIELDS = ['result_coord', 'clicked_block', 'player_pos', 'standing_on'];
const TEMPLATE_OUTPUT_FIELDS = [
    'item',
    'result_coord',
    'clicked_block',
    'clicked_face',
    'player_pos',
    'yaw',
    'pitch',
    'sneaking',
    'standing_on',
    'hand',
];
const ROTATION_VALUES = new Set([0, 90, 180, 270]);
const HORIZONTAL_FACES = ['north', 'east', 'south', 'west'];

function parseFields(fieldText) {
    const fields = {};
    for (const match of fieldText.matchAll(FIELD_RE)) {
        fields[match[1]] = match[2];
    }
    return fields;
}

function parseActionParts(line) {
    const trimmed = String(line ?? '').trim();
    if (!trimmed) {
        return null;
    }

    const actionMatch = trimmed.match(/^ACTION\s+(?:(PIN)\s+)?(\S+)(?:\s+(.*))?$/);
    if (!actionMatch) {
        return null;
    }

    const actionType = actionMatch[2];
    if (!ACTION_TYPES.has(actionType)) {
        return null;
    }

    return {
        isPin: Boolean(actionMatch[1]),
        type: actionType,
        fields: parseFields(actionMatch[3] || ''),
        raw: trimmed,
    };
}

function parseCoord(value, { floats = false, allowPlus = false } = {}) {
    if (typeof value !== 'string') {
        return null;
    }

    const sign = allowPlus ? '[+-]?' : '-?';
    const number = `${sign}\\d+(?:\\.\\d+)?`;
    const match = value.trim().match(new RegExp(`^\\[\\s*(${number})\\s*,\\s*(${number})\\s*,\\s*(${number})\\s*\\]$`));
    if (!match) {
        return null;
    }

    const parse = floats ? parseFloat : (raw) => parseInt(raw, 10);
    return {
        x: parse(match[1]),
        y: parse(match[2]),
        z: parse(match[3]),
    };
}

function parseBoolean(value) {
    if (value === 'true') {
        return true;
    }
    if (value === 'false') {
        return false;
    }
    return null;
}

function parseNumber(value) {
    const parsed = parseFloat(value);
    return Number.isFinite(parsed) ? parsed : null;
}

function parseInteger(value) {
    const parsed = parseInt(value, 10);
    return Number.isFinite(parsed) ? parsed : null;
}

function cloneCoord(coord) {
    return coord ? { x: coord.x, y: coord.y, z: coord.z } : null;
}

function addCoords(a, b) {
    if (!a || !b) {
        return null;
    }
    return {
        x: a.x + b.x,
        y: a.y + b.y,
        z: a.z + b.z,
    };
}

function blockCenter(coord) {
    if (!coord) {
        return null;
    }
    return {
        x: coord.x + 0.5,
        y: coord.y,
        z: coord.z + 0.5,
    };
}

function parseRotationOption(value = 0) {
    if (value === undefined || value === null || value === '') {
        return 0;
    }

    let raw = value;
    if (typeof raw === 'string') {
        const trimmed = raw.trim();
        const match = trimmed.match(/^(?:--)?(?:rot|rotation)=(-?\d+(?:\.\d+)?)$/i)
            || trimmed.match(/^(-?\d+(?:\.\d+)?)$/);
        if (!match) {
            throw new Error(`Invalid rotation option "${value}". Use rot=0, rot=90, rot=180, or rot=270.`);
        }
        raw = match[1];
    }

    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) {
        throw new Error(`Invalid rotation option "${value}".`);
    }

    const normalized = ((Math.round(parsed) % 360) + 360) % 360;
    if (!ROTATION_VALUES.has(normalized) || Math.abs(parsed - Math.round(parsed)) > 0.000001) {
        throw new Error(`Unsupported rotation "${value}". Use 0, 90, 180, or 270 degrees.`);
    }
    return normalized;
}

function parseDebugIndexOption(value = null) {
    if (value === undefined || value === null || value === '') {
        return null;
    }

    let raw = value;
    if (typeof raw === 'string') {
        const trimmed = raw.trim();
        const match = trimmed.match(/^(?:--)?(?:debugIndex|debug_index|debug)=(-?\d+)$/i)
            || trimmed.match(/^(-?\d+)$/);
        if (!match) {
            throw new Error(`Invalid debug index option "${value}". Use debugIndex=11.`);
        }
        raw = match[1];
    }

    const parsed = Number(raw);
    if (!Number.isInteger(parsed) || parsed < 0) {
        throw new Error(`Invalid debug index "${value}". Use a non-negative action index.`);
    }
    return parsed;
}

function extractOptionValue(value) {
    if (typeof value !== 'string') {
        return value;
    }
    const trimmed = value.trim();
    const equalsIndex = trimmed.indexOf('=');
    return equalsIndex === -1 ? trimmed : trimmed.slice(equalsIndex + 1).trim();
}

function parseReplayBooleanOption(value, defaultValue = false) {
    if (value === undefined || value === null || value === '') {
        return defaultValue;
    }
    if (typeof value === 'boolean') {
        return value;
    }
    const raw = extractOptionValue(value);
    if (typeof raw === 'number') {
        return raw !== 0;
    }
    if (typeof raw === 'string') {
        const normalized = raw.trim().toLowerCase();
        if (['true', '1', 'yes', 'on'].includes(normalized)) return true;
        if (['false', '0', 'no', 'off'].includes(normalized)) return false;
    }
    throw new Error(`Invalid boolean replay option "${value}". Use true or false.`);
}

function parseReplayNumberOption(value, defaultValue) {
    if (value === undefined || value === null || value === '') {
        return defaultValue;
    }
    const parsed = Number(extractOptionValue(value));
    if (!Number.isFinite(parsed)) {
        throw new Error(`Invalid numeric replay option "${value}".`);
    }
    return parsed;
}

function rotateCoordOffset(coord, rotation = 0) {
    if (!coord) {
        return null;
    }

    switch (rotation) {
        case 0:
            return cloneCoord(coord);
        case 90:
            return { x: -coord.z, y: coord.y, z: coord.x };
        case 180:
            return { x: -coord.x, y: coord.y, z: -coord.z };
        case 270:
            return { x: coord.z, y: coord.y, z: -coord.x };
        default:
            throw new Error(`Unsupported rotation ${rotation}.`);
    }
}

function rotateClickedFace(face, rotation = 0) {
    if (!HORIZONTAL_FACES.includes(face)) {
        return face;
    }

    const turns = rotation / 90;
    const index = HORIZONTAL_FACES.indexOf(face);
    return HORIZONTAL_FACES[(index + turns) % HORIZONTAL_FACES.length];
}

function normalizeYawDegrees(yaw) {
    if (yaw === null || yaw === undefined) {
        return yaw;
    }
    const normalized = ((((yaw + 180) % 360) + 360) % 360) - 180;
    return Object.is(normalized, -0) ? 0 : normalized;
}

function rotateYaw(yaw, rotation = 0) {
    if (yaw === null || yaw === undefined) {
        return yaw;
    }
    return normalizeYawDegrees(yaw - rotation);
}

function subtractCoords(a, b) {
    if (!a || !b) {
        return null;
    }
    return {
        x: a.x - b.x,
        y: a.y - b.y,
        z: a.z - b.z,
    };
}

function formatSignedInt(value) {
    const rounded = Number.isFinite(value) ? Math.round(value) : 0;
    return `${rounded >= 0 ? '+' : ''}${rounded}`;
}

function formatSignedFloat(value) {
    const safe = Number.isFinite(value) ? value : 0;
    return `${safe >= 0 ? '+' : ''}${safe.toFixed(6)}`;
}

function formatIntCoord(coord, { signed = false } = {}) {
    if (!coord) {
        return 'unknown';
    }
    const formatter = signed ? formatSignedInt : (value) => String(Math.round(value));
    return `[${formatter(coord.x)},${formatter(coord.y)},${formatter(coord.z)}]`;
}

function formatFloatCoord(coord, { signed = false } = {}) {
    if (!coord) {
        return 'unknown';
    }
    const formatter = signed ? formatSignedFloat : (value) => Number(value).toFixed(6);
    return `[${formatter(coord.x)},${formatter(coord.y)},${formatter(coord.z)}]`;
}

function isFloatCoordField(fieldName) {
    return fieldName === 'player_pos';
}

function parseTemplateCoord(value, fieldName, { relative = false } = {}) {
    if (value === undefined || value === null || value === 'unknown') {
        return null;
    }
    return parseCoord(value, {
        floats: isFloatCoordField(fieldName),
        allowPlus: relative,
    });
}

function formatTemplateCoord(coord, fieldName, { signed = false } = {}) {
    return isFloatCoordField(fieldName)
        ? formatFloatCoord(coord, { signed })
        : formatIntCoord(coord, { signed });
}

function getTemplateField(fields, fieldName) {
    const value = fields[fieldName];
    return value === undefined || value === null || value === '' ? 'unknown' : value;
}

function formatRelocatableActionLine(record, pinRecord, { pin = false } = {}) {
    const parts = [pin ? `ACTION PIN ${record.type}` : `ACTION ${record.type}`];

    for (const fieldName of TEMPLATE_OUTPUT_FIELDS) {
        if (TEMPLATE_COORD_FIELDS.includes(fieldName)) {
            const rawValue = getTemplateField(record.fields, fieldName);
            const coord = parseTemplateCoord(rawValue, fieldName);
            if (!coord) {
                parts.push(`${fieldName}=unknown`);
                continue;
            }

            if (pin) {
                parts.push(`${fieldName}=${formatTemplateCoord(coord, fieldName)}`);
                continue;
            }

            const pinCoord = parseTemplateCoord(getTemplateField(pinRecord.fields, fieldName), fieldName);
            const relativeCoord = subtractCoords(coord, pinCoord);
            parts.push(`${fieldName}=${formatTemplateCoord(relativeCoord, fieldName, { signed: true })}`);
            continue;
        }

        parts.push(`${fieldName}=${getTemplateField(record.fields, fieldName)}`);
    }

    return parts.join(' ');
}

function parseActionRecords(logContent) {
    return String(logContent ?? '')
        .split('\n')
        .map(parseActionParts)
        .filter(Boolean);
}

export function relatifyActionLog(logContent) {
    const records = parseActionRecords(logContent);
    const pinRecord = records.find((record) => !record.isPin);
    if (!pinRecord) {
        return '';
    }

    return records
        .filter((record) => !record.isPin)
        .map((record, index) => formatRelocatableActionLine(record, pinRecord, { pin: index === 0 }))
        .join('\n');
}

function parsePinOverride(value, fieldName) {
    if (value === undefined || value === null || value === '') {
        return null;
    }
    if (typeof value === 'object') {
        return cloneCoord(value);
    }
    return parseCoord(String(value), {
        floats: isFloatCoordField(fieldName),
        allowPlus: false,
    });
}

function parsePinRecordCoords(pinRecord) {
    const coords = {};
    for (const fieldName of TEMPLATE_COORD_FIELDS) {
        coords[fieldName] = parseTemplateCoord(getTemplateField(pinRecord.fields, fieldName), fieldName);
    }
    return coords;
}

function buildRuntimePin(originalPin, overrides = {}, rotation = 0) {
    const runtimePin = {
        result_coord: parsePinOverride(overrides.pinResult, 'result_coord') || cloneCoord(originalPin.result_coord),
        clicked_block: parsePinOverride(overrides.pinClickedBlock, 'clicked_block'),
        player_pos: parsePinOverride(overrides.pinPlayerPos, 'player_pos'),
        standing_on: parsePinOverride(overrides.pinStandingOn, 'standing_on'),
    };

    for (const fieldName of ['clicked_block', 'standing_on']) {
        if (runtimePin[fieldName] || !runtimePin.result_coord) {
            continue;
        }
        const offsetFromPinResult = subtractCoords(originalPin[fieldName], originalPin.result_coord);
        runtimePin[fieldName] = addCoords(runtimePin.result_coord, rotateCoordOffset(offsetFromPinResult, rotation));
    }

    if (!runtimePin.player_pos && runtimePin.result_coord) {
        const originalPinBlockCenter = blockCenter(originalPin.result_coord);
        const runtimePinBlockCenter = blockCenter(runtimePin.result_coord);
        const relativePlayerFromOriginalCenter = subtractCoords(originalPin.player_pos, originalPinBlockCenter);
        runtimePin.player_pos = addCoords(
            runtimePinBlockCenter,
            rotateCoordOffset(relativePlayerFromOriginalCenter, rotation),
        );
    }

    return runtimePin;
}

function inferResultBlock(actionType, item) {
    if (actionType === 'place_fluid') {
        if (item === 'water_bucket') return 'water';
        if (item === 'lava_bucket') return 'lava';
    }
    if (actionType === 'place_block') {
        return item && item !== 'unknown' ? item : null;
    }
    if (actionType === 'break_block' || actionType === 'use_bucket') {
        return 'air';
    }
    return null;
}

function absolutizeRecord(record, runtimePin, { isRuntimePin = false, rotation = 0 } = {}) {
    const absoluteFields = {};
    for (const fieldName of TEMPLATE_COORD_FIELDS) {
        const rawValue = getTemplateField(record.fields, fieldName);
        if (rawValue === 'unknown') {
            absoluteFields[fieldName] = null;
            continue;
        }

        if (isRuntimePin) {
            absoluteFields[fieldName] = cloneCoord(runtimePin[fieldName]);
            continue;
        }

        const relativeCoord = parseTemplateCoord(rawValue, fieldName, { relative: true });
        absoluteFields[fieldName] = addCoords(runtimePin[fieldName], rotateCoordOffset(relativeCoord, rotation));
    }

    const item = getTemplateField(record.fields, 'item');
    const previousBlock = getTemplateField(record.fields, 'previous_block');
    const explicitResultBlock = getTemplateField(record.fields, 'result_block');
    const resultBlock = explicitResultBlock !== 'unknown'
        ? explicitResultBlock
        : inferResultBlock(record.type, item);
    const yaw = parseNumber(getTemplateField(record.fields, 'yaw'));
    const action = {
        type: record.type,
        item,
        previousBlock: previousBlock === 'unknown' ? null : previousBlock,
        resultBlock,
        resultCoord: absoluteFields.result_coord,
        clickedBlock: absoluteFields.clicked_block,
        clickedFace: rotateClickedFace(getTemplateField(record.fields, 'clicked_face'), rotation),
        playerPos: absoluteFields.player_pos,
        yaw: rotateYaw(yaw, rotation),
        pitch: parseNumber(getTemplateField(record.fields, 'pitch')),
        sneaking: parseBoolean(getTemplateField(record.fields, 'sneaking')),
        standingOn: absoluteFields.standing_on,
        standingOnBlock: null,
        hand: getTemplateField(record.fields, 'hand'),
        tick: null,
        timestamp: null,
        raw: record.raw,
    };

    if (
        !action.resultCoord
        || !action.clickedBlock
        || !action.playerPos
        || action.yaw === null
        || action.pitch === null
    ) {
        return null;
    }

    return action;
}

function formatActionLogValue(value) {
    if (value === null || value === undefined || value === '') {
        return 'unknown';
    }
    return String(value);
}

function formatActionNumber(value, digits = 3) {
    if (value === null || value === undefined || !Number.isFinite(Number(value))) {
        return 'unknown';
    }
    return Number(value).toFixed(digits);
}

function formatNormalActionLine(action) {
    return [
        `ACTION ${action.type}`,
        `item=${formatActionLogValue(action.item)}`,
        `previous_block=${formatActionLogValue(action.previousBlock)}`,
        `result_block=${formatActionLogValue(action.resultBlock)}`,
        `result_coord=${formatIntCoord(action.resultCoord)}`,
        `clicked_block=${formatIntCoord(action.clickedBlock)}`,
        `clicked_face=${formatActionLogValue(action.clickedFace)}`,
        `player_pos=${formatFloatCoord(action.playerPos)}`,
        `yaw=${formatActionNumber(action.yaw, 3)}`,
        `pitch=${formatActionNumber(action.pitch, 3)}`,
        `sneaking=${action.sneaking === null || action.sneaking === undefined ? 'unknown' : String(Boolean(action.sneaking))}`,
        `standing_on=${formatIntCoord(action.standingOn)}`,
        `standing_on_block=${formatActionLogValue(action.standingOnBlock)}`,
        `hand=${formatActionLogValue(action.hand)}`,
        `tick=${formatActionLogValue(action.tick)}`,
        `timestamp=${formatActionLogValue(action.timestamp)}`,
    ].join(' ');
}

function formatDebugCoord(coord, fieldName) {
    return coord ? formatTemplateCoord(coord, fieldName) : 'unknown';
}

function reconstructOriginalActionPlayerPos(record, originalPin) {
    if (!record || !originalPin) {
        return null;
    }
    if (record.isPin) {
        return cloneCoord(originalPin.player_pos);
    }
    const relativePlayerOffset = parseTemplateCoord(
        getTemplateField(record.fields, 'player_pos'),
        'player_pos',
        { relative: true },
    );
    return addCoords(originalPin.player_pos, relativePlayerOffset);
}

function cornerRotatedPlayerPos(originalActionPlayerPos, originalPin, runtimePin, rotation) {
    if (!originalActionPlayerPos || !originalPin?.result_coord || !runtimePin?.result_coord) {
        return null;
    }
    return addCoords(
        runtimePin.result_coord,
        rotateCoordOffset(subtractCoords(originalActionPlayerPos, originalPin.result_coord), rotation),
    );
}

function buildRotationDebugLines(record, action, index, rotation, originalPin = null, runtimePin = null) {
    if (!action) {
        return [
            `[ROT] index=${index} type=${record.type}`,
            `[ROT] rot=${rotation}`,
            '[ROT] action skipped because essential transformed fields were missing',
        ];
    }

    const originalPinCenter = blockCenter(originalPin?.result_coord);
    const runtimePinCenter = blockCenter(runtimePin?.result_coord);
    const originalActionPlayerPos = reconstructOriginalActionPlayerPos(record, originalPin);
    const oldCornerPlayerPos = cornerRotatedPlayerPos(originalActionPlayerPos, originalPin, runtimePin, rotation);
    const playerPosDelta = subtractCoords(action.playerPos, oldCornerPlayerPos);

    return [
        `[ROT] index=${index} type=${action.type}`,
        `[ROT] rot=${rotation}`,
        `[ROT] original result_coord=${getTemplateField(record.fields, 'result_coord')} transformed result_coord=${formatDebugCoord(action.resultCoord, 'result_coord')}`,
        `[ROT] original clicked_block=${getTemplateField(record.fields, 'clicked_block')} transformed clicked_block=${formatDebugCoord(action.clickedBlock, 'clicked_block')}`,
        `[ROT] original pin result_coord=${formatDebugCoord(originalPin?.result_coord, 'result_coord')}`,
        `[ROT] original pin center=${formatDebugCoord(originalPinCenter, 'player_pos')}`,
        `[ROT] runtime pin result_coord=${formatDebugCoord(runtimePin?.result_coord, 'result_coord')}`,
        `[ROT] runtime pin center=${formatDebugCoord(runtimePinCenter, 'player_pos')}`,
        `[ROT] original action player_pos reconstructed=${formatDebugCoord(originalActionPlayerPos, 'player_pos')}`,
        `[ROT] old corner-based rotated player_pos=${formatDebugCoord(oldCornerPlayerPos, 'player_pos')}`,
        `[ROT] new center-based rotated player_pos=${formatDebugCoord(action.playerPos, 'player_pos')}`,
        `[ROT] player_pos center delta=${formatDebugCoord(playerPosDelta, 'player_pos')}`,
        `[ROT] original clicked_face=${getTemplateField(record.fields, 'clicked_face')} transformed clicked_face=${action.clickedFace || 'unknown'}`,
        `[ROT] original yaw=${getTemplateField(record.fields, 'yaw')} transformed yaw normalized=${action.yaw === null || action.yaw === undefined ? 'unknown' : action.yaw}`,
        `[ROT] pitch unchanged=${getTemplateField(record.fields, 'pitch')}`,
    ];
}

function absolutizeRelativeActionLogWithDebug(logContent, overrides = {}) {
    const records = parseActionRecords(logContent);
    const pinRecord = records.find((record) => record.isPin);
    if (!pinRecord) {
        return { actions: parseObservationLog(logContent), rotation: 0, rotationDebugLines: [] };
    }

    const originalPin = parsePinRecordCoords(pinRecord);
    const rotation = parseRotationOption(overrides.rot ?? overrides.rotation ?? 0);
    const runtimePin = buildRuntimePin(originalPin, overrides, rotation);
    const rotationDebugLines = [];
    const actions = [];

    records.forEach((record, index) => {
        const action = absolutizeRecord(record, runtimePin, { isRuntimePin: record.isPin, rotation });
        rotationDebugLines.push(...buildRotationDebugLines(record, action, index, rotation, originalPin, runtimePin));
        if (action) {
            actions.push(action);
        }
    });

    return { actions, rotation, rotationDebugLines };
}

export function absolutizeRelativeActionLog(logContent, overrides = {}) {
    return absolutizeRelativeActionLogWithDebug(logContent, overrides).actions;
}

export function rotatifyRelativeActionLog(logContent, overrides = {}) {
    const { actions, rotation, rotationDebugLines } = absolutizeRelativeActionLogWithDebug(logContent, overrides);
    const log = actions.map(formatNormalActionLine).join('\n');
    return {
        log,
        actions,
        actionCount: actions.length,
        rotation,
        rotationDebugLines,
        previewLines: actions.map(formatNormalActionLine),
    };
}

export function parseStructuredActionLine(line) {
    const trimmed = String(line ?? '').trim();
    if (!trimmed) {
        return null;
    }

    const actionMatch = trimmed.match(/^ACTION\s+(\S+)(?:\s+(.*))?$/);
    if (!actionMatch) {
        return null;
    }

    const actionType = actionMatch[1];
    if (!ACTION_TYPES.has(actionType)) {
        return null;
    }

    const fields = parseFields(actionMatch[2] || '');
    if (ESSENTIAL_FIELDS.some((field) => !fields[field])) {
        return null;
    }

    const resultCoord = parseCoord(fields.result_coord);
    const clickedBlock = parseCoord(fields.clicked_block);
    const playerPos = parseCoord(fields.player_pos, { floats: true });
    const yaw = parseNumber(fields.yaw);
    const pitch = parseNumber(fields.pitch);

    if (!resultCoord || !clickedBlock || !playerPos || yaw === null || pitch === null) {
        return null;
    }

    return {
        type: actionType,
        item: fields.item,
        previousBlock: fields.previous_block || null,
        resultBlock: fields.result_block || null,
        resultCoord,
        clickedBlock,
        clickedFace: fields.clicked_face,
        playerPos,
        yaw,
        pitch,
        sneaking: parseBoolean(fields.sneaking),
        standingOn: parseCoord(fields.standing_on),
        standingOnBlock: fields.standing_on_block || null,
        hand: fields.hand || null,
        tick: fields.tick ? parseInteger(fields.tick) : null,
        timestamp: fields.timestamp || null,
        raw: trimmed,
    };
}

/**
 * Parse one log line. Only structured ACTION lines are replayable.
 * Legacy chat messages like "you placed ..." and old observer summaries are
 * intentionally ignored.
 */
export function parseLogLine(line) {
    return parseStructuredActionLine(line);
}

export function parseObservationLog(logContent) {
    return String(logContent ?? '')
        .split('\n')
        .map(parseLogLine)
        .filter(Boolean);
}

function fmtString(value) {
    return JSON.stringify(String(value ?? ''));
}

function sanitizeActionForCode(action) {
    return {
        type: action.type,
        item: action.item,
        previousBlock: action.previousBlock,
        resultBlock: action.resultBlock,
        resultCoord: action.resultCoord,
        clickedBlock: action.clickedBlock,
        clickedFace: action.clickedFace,
        playerPos: action.playerPos,
        yaw: action.yaw,
        pitch: action.pitch,
        sneaking: action.sneaking,
        standingOn: action.standingOn,
        standingOnBlock: action.standingOnBlock,
        hand: action.hand,
        tick: action.tick,
        timestamp: action.timestamp,
    };
}

/**
 * Convert parsed ACTION records into executable bot JavaScript.
 *
 * The generated code is a raw function body intended for the Mindcraft sandbox
 * (globals: bot, skills, world, Vec3, log).
 */
export function generateReplayCode(actions, label = '', options = {}) {
    const replayActions = actions.map(sanitizeActionForCode);
    const preludeLogs = Array.isArray(options.preludeLogs) ? options.preludeLogs : [];
    const replayOptions = {
        relativeReplay: Boolean(options.relativeReplay),
        strictUtilityMovement: parseReplayBooleanOption(options.strictUtilityMovement, false),
        utilityMovementAbortThreshold: parseReplayNumberOption(options.utilityMovementAbortThreshold ?? options.maxUtilityPosError, 0.45),
        utilityMovementWarningThreshold: parseReplayNumberOption(options.utilityMovementWarningThreshold ?? options.utilityWarningThreshold, 0.45),
        debugIndex: Number.isInteger(options.debugIndex) ? options.debugIndex : null,
        activeDebug: parseReplayBooleanOption(options.activeDebug, false),
        failStop: parseReplayBooleanOption(options.failStop ?? options.fail_stop, false),
    };
    const lines = [];

    if (label) {
        lines.push(`bot.chat("Replaying ${label.replace(/"/g, '\\"')}");`);
        lines.push('');
    }

    lines.push(`const ACTIONS = ${JSON.stringify(replayActions, null, 4)};`);
    lines.push(`const REPLAY_LABEL = ${JSON.stringify(String(label || 'replay'))};`);
    lines.push(`const REPLAY_OPTIONS = ${JSON.stringify(replayOptions, null, 4)};`);
    lines.push('const ANDY_ACTION_LOG_PATH = skills.createReplayActionLog(bot, "andy_log");');
    lines.push('const REPLAY_COMPARE_LOG_PATH = skills.createReplayActionLog(bot, "andy_replay_compare");');
    lines.push('log(bot, `[REPLAY] Andy action log file: ${ANDY_ACTION_LOG_PATH}`);');
    lines.push('log(bot, `[REPLAY] Replay compare log file: ${REPLAY_COMPARE_LOG_PATH}`);');
    lines.push('log(bot, `[REPLAY] options ${JSON.stringify(REPLAY_OPTIONS)}`);');
    for (const preludeLog of preludeLogs) {
        lines.push(`log(bot, ${JSON.stringify(String(preludeLog))});`);
    }
    lines.push('');
    lines.push('class ReplayAbortError extends Error {');
    lines.push('    constructor(message) {');
    lines.push('        super(message);');
    lines.push('        this.name = "ReplayAbortError";');
    lines.push('    }');
    lines.push('}');
    lines.push('');
    lines.push('const FACE_VECTORS = {');
    lines.push('    down: new Vec3(0, -1, 0),');
    lines.push('    up: new Vec3(0, 1, 0),');
    lines.push('    north: new Vec3(0, 0, -1),');
    lines.push('    south: new Vec3(0, 0, 1),');
    lines.push('    west: new Vec3(-1, 0, 0),');
    lines.push('    east: new Vec3(1, 0, 0),');
    lines.push('};');
    lines.push('');
    lines.push('const AIR_NAMES = new Set(["air", "cave_air", "void_air"]);');
    lines.push('');
    lines.push('function coordText(coord) {');
    lines.push('    if (!coord) return "unknown";');
    lines.push('    return `[${coord.x},${coord.y},${coord.z}]`;');
    lines.push('}');
    lines.push('');
    lines.push('function formatPointNumber(value) {');
    lines.push('    if (!Number.isFinite(value)) return "unknown";');
    lines.push('    if (Number.isInteger(value)) return value.toFixed(1);');
    lines.push('    return String(Number(value.toFixed(6)));');
    lines.push('}');
    lines.push('');
    lines.push('function vecText(vec) {');
    lines.push('    if (!vec) return "unknown";');
    lines.push('    return `[${formatPointNumber(vec.x)},${formatPointNumber(vec.y)},${formatPointNumber(vec.z)}]`;');
    lines.push('}');
    lines.push('');
    lines.push('function posText(pos) {');
    lines.push('    if (!pos) return "unknown";');
    lines.push('    return `[${pos.x},${pos.y},${pos.z}]`;');
    lines.push('}');
    lines.push('');
    lines.push('function degToRad(degrees) {');
    lines.push('    return degrees * Math.PI / 180;');
    lines.push('}');
    lines.push('');
    lines.push('function radToDeg(radians) {');
    lines.push('    return radians * 180 / Math.PI;');
    lines.push('}');
    lines.push('');
    lines.push('function normalizeDegrees(degrees) {');
    lines.push('    if (!Number.isFinite(degrees)) return null;');
    lines.push('    const normalized = ((((degrees + 180) % 360) + 360) % 360) - 180;');
    lines.push('    return Object.is(normalized, -0) ? 0 : normalized;');
    lines.push('}');
    lines.push('');
    lines.push('function circularDegreesError(a, b) {');
    lines.push('    if (!Number.isFinite(a) || !Number.isFinite(b)) return null;');
    lines.push('    return Math.abs(normalizeDegrees(a - b));');
    lines.push('}');
    lines.push('');
    lines.push('function blockAtCoord(coord) {');
    lines.push('    if (!coord) return null;');
    lines.push('    return bot.blockAt(new Vec3(coord.x, coord.y, coord.z));');
    lines.push('}');
    lines.push('');
    lines.push('function sameCoord(a, b) {');
    lines.push('    return !!a && !!b && a.x === b.x && a.y === b.y && a.z === b.z;');
    lines.push('}');
    lines.push('');
    lines.push('function addCoord(coord, vec) {');
    lines.push('    if (!coord || !vec) return null;');
    lines.push('    return { x: coord.x + vec.x, y: coord.y + vec.y, z: coord.z + vec.z };');
    lines.push('}');
    lines.push('');
    lines.push('function heldItemName() {');
    lines.push('    return bot.heldItem?.name || "none";');
    lines.push('}');
    lines.push('');
    lines.push('function distanceBetween(a, b) {');
    lines.push('    if (!a || !b) return Infinity;');
    lines.push('    const dx = a.x - b.x;');
    lines.push('    const dy = a.y - b.y;');
    lines.push('    const dz = a.z - b.z;');
    lines.push('    return Math.sqrt(dx * dx + dy * dy + dz * dz);');
    lines.push('}');
    lines.push('');
    lines.push('function floatText(value, precision = 6) {');
    lines.push('    return Number.isFinite(value) ? Number(value).toFixed(precision) : "unknown";');
    lines.push('}');
    lines.push('');
    lines.push('function fixedCoordText(coord, precision = 6) {');
    lines.push('    if (!coord) return "unknown";');
    lines.push('    return `[${floatText(coord.x, precision)},${floatText(coord.y, precision)},${floatText(coord.z, precision)}]`;');
    lines.push('}');
    lines.push('');
    lines.push('function actualYawDegrees() {');
    lines.push('    return Number.isFinite(bot.entity?.yaw) ? radToDeg(bot.entity.yaw) : null;');
    lines.push('}');
    lines.push('');
    lines.push('function actualPitchDegrees() {');
    lines.push('    return Number.isFinite(bot.entity?.pitch) ? radToDeg(bot.entity.pitch) : null;');
    lines.push('}');
    lines.push('');
    lines.push('function getSneakState() {');
    lines.push('    if (typeof bot.getControlState === "function") return Boolean(bot.getControlState("sneak"));');
    lines.push('    return Boolean(bot.controlState?.sneak);');
    lines.push('}');
    lines.push('');
    lines.push('function getBotTick() {');
    lines.push('    const candidates = [bot.time?.age, bot.time?.time, bot.time?.timeOfDay];');
    lines.push('    return candidates.find((value) => Number.isFinite(value)) ?? "unknown";');
    lines.push('}');
    lines.push('');
    lines.push('function getStandingState() {');
    lines.push('    const pos = bot.entity?.position;');
    lines.push('    if (!pos) return { position: null, blockName: "unknown" };');
    lines.push('    const standing = { x: Math.floor(pos.x), y: Math.floor(pos.y - 0.01), z: Math.floor(pos.z) };');
    lines.push('    const blockName = blockAtCoord(standing)?.name || "unknown";');
    lines.push('    return { position: standing, blockName };');
    lines.push('}');
    lines.push('');
    lines.push('function blockDebugText(coord) {');
    lines.push('    const block = blockAtCoord(coord);');
    lines.push('    if (!block) return `missing at ${coordText(coord)}`;');
    lines.push('    const props = typeof block.getProperties === "function" ? block.getProperties() : null;');
    lines.push('    const level = props && props.level !== undefined ? ` level=${props.level}` : "";');
    lines.push('    const metadata = block.metadata !== undefined ? ` metadata=${block.metadata}` : "";');
    lines.push('    return `${block.name} at ${coordText(block.position)}${metadata}${level}`;');
    lines.push('}');
    lines.push('');
    lines.push('function faceVectorForAction(action) {');
    lines.push('    return FACE_VECTORS[action.clickedFace] || null;');
    lines.push('}');
    lines.push('');
    lines.push('function clickPointForAction(action) {');
    lines.push('    const faceVector = faceVectorForAction(action);');
    lines.push('    if (!action.clickedBlock || !faceVector) return null;');
    lines.push('    return new Vec3(');
    lines.push('        action.clickedBlock.x + 0.5 + faceVector.x * 0.5,');
    lines.push('        action.clickedBlock.y + 0.5 + faceVector.y * 0.5,');
    lines.push('        action.clickedBlock.z + 0.5 + faceVector.z * 0.5,');
    lines.push('    );');
    lines.push('}');
    lines.push('');
    lines.push('function getEyePosition() {');
    lines.push('    const pos = bot.entity?.position;');
    lines.push('    if (!pos) return null;');
    lines.push('    return pos.offset(0, bot.entity?.height || 1.62, 0);');
    lines.push('}');
    lines.push('');
    lines.push('function actionLogValue(value) {');
    lines.push('    if (value === null || value === undefined) return "unknown";');
    lines.push('    return String(value);');
    lines.push('}');
    lines.push('');
    lines.push('function formatAndyActionLine(record) {');
    lines.push('    return [');
    lines.push('        `ACTION ${record.type}`,');
    lines.push('        `item=${actionLogValue(record.item)}`,');
    lines.push('        `previous_block=${actionLogValue(record.previousBlock)}`,');
    lines.push('        `result_block=${actionLogValue(record.resultBlock)}`,');
    lines.push('        `result_coord=${coordText(record.resultCoord)}`,');
    lines.push('        `clicked_block=${coordText(record.clickedBlock)}`,');
    lines.push('        `clicked_face=${actionLogValue(record.clickedFace)}`,');
    lines.push('        `player_pos=${fixedCoordText(record.playerPos, 6)}`,');
    lines.push('        `yaw=${floatText(record.yaw, 3)}`,');
    lines.push('        `pitch=${floatText(record.pitch, 3)}`,');
    lines.push('        `sneaking=${record.sneaking === null || record.sneaking === undefined ? "unknown" : String(Boolean(record.sneaking))}`,');
    lines.push('        `standing_on=${coordText(record.standingOn)}`,');
    lines.push('        `standing_on_block=${actionLogValue(record.standingOnBlock)}`,');
    lines.push('        `hand=${actionLogValue(record.hand)}`,');
    lines.push('        `tick=${actionLogValue(record.tick)}`,');
    lines.push('        `timestamp=${actionLogValue(record.timestamp)}`,');
    lines.push('    ].join(" ");');
    lines.push('}');
    lines.push('');
    lines.push('function captureAndyActionRecord(action, { clickedBlock = action.clickedBlock, clickedFace = action.clickedFace, previousBlock = null, resultBlock = null } = {}) {');
    lines.push('    const standing = getStandingState();');
    lines.push('    return {');
    lines.push('        type: action.type,');
    lines.push('        item: heldItemName(),');
    lines.push('        previousBlock,');
    lines.push('        resultBlock,');
    lines.push('        resultCoord: action.resultCoord,');
    lines.push('        clickedBlock,');
    lines.push('        clickedFace,');
    lines.push('        playerPos: bot.entity?.position ? { x: bot.entity.position.x, y: bot.entity.position.y, z: bot.entity.position.z } : null,');
    lines.push('        yaw: actualYawDegrees(),');
    lines.push('        pitch: actualPitchDegrees(),');
    lines.push('        sneaking: getSneakState(),');
    lines.push('        standingOn: standing.position,');
    lines.push('        standingOnBlock: standing.blockName,');
    lines.push('        hand: action.hand || "main_hand",');
    lines.push('        tick: getBotTick(),');
    lines.push('        timestamp: new Date().toISOString(),');
    lines.push('    };');
    lines.push('}');
    lines.push('');
    lines.push('function appendAndyActionRecord(record) {');
    lines.push('    const line = formatAndyActionLine(record);');
    lines.push('    skills.appendReplayActionLog(bot, ANDY_ACTION_LOG_PATH, line);');
    lines.push('    log(bot, `[REPLAY] wrote Andy ACTION: ${line}`);');
    lines.push('}');
    lines.push('');
    lines.push('function appendCompareLine(action, record, index, success, reason) {');
    lines.push('    const posError = distanceBetween(action.playerPos, record.playerPos);');
    lines.push('    const yawError = circularDegreesError(action.yaw, record.yaw);');
    lines.push('    const pitchError = Number.isFinite(action.pitch) && Number.isFinite(record.pitch) ? Math.abs(action.pitch - record.pitch) : null;');
    lines.push('    const clickedBlockMatch = sameCoord(action.clickedBlock, record.clickedBlock);');
    lines.push('    const clickedFaceMatch = action.clickedFace === record.clickedFace;');
    lines.push('    const line = [');
    lines.push('        `COMPARE index=${index}`,');
    lines.push('        `player_type=${action.type}`,');
    lines.push('        `andy_type=${record.type}`,');
    lines.push('        `player_item=${action.item}`,');
    lines.push('        `andy_item=${record.item}`,');
    lines.push('        `pos_error=${floatText(posError, 6)}`,');
    lines.push('        `yaw_error=${yawError === null ? "unknown" : floatText(yawError, 3)}`,');
    lines.push('        `pitch_error=${pitchError === null ? "unknown" : floatText(pitchError, 3)}`,');
    lines.push('        `clicked_block_match=${clickedBlockMatch}`,');
    lines.push('        `clicked_face_match=${clickedFaceMatch}`,');
    lines.push('        `expected=${action.resultBlock}@${coordText(action.resultCoord)}`,');
    lines.push('        `andy_result=${record.resultBlock}@${coordText(record.resultCoord)}`,');
    lines.push('        `success=${Boolean(success)}`,');
    lines.push('        `reason=${String(reason || "").replace(/\\s+/g, "_")}`,');
    lines.push('    ].join(" ");');
    lines.push('    skills.appendReplayActionLog(bot, REPLAY_COMPARE_LOG_PATH, line);');
    lines.push('}');
    lines.push('');
    lines.push('function formatActionForDebug(action) {');
    lines.push('    return [');
    lines.push('        `ACTION ${action.type}`,');
    lines.push('        `item=${actionLogValue(action.item)}`,');
    lines.push('        `result_block=${actionLogValue(action.resultBlock)}`,');
    lines.push('        `result_coord=${coordText(action.resultCoord)}`,');
    lines.push('        `clicked_block=${coordText(action.clickedBlock)}`,');
    lines.push('        `clicked_face=${actionLogValue(action.clickedFace)}`,');
    lines.push('        `player_pos=${fixedCoordText(action.playerPos, 6)}`,');
    lines.push('        `yaw=${floatText(action.yaw, 3)}`,');
    lines.push('        `pitch=${floatText(action.pitch, 3)}`,');
    lines.push('    ].join(" ");');
    lines.push('}');
    lines.push('');
    lines.push('function expectedKnown(action) {');
    lines.push('    return Boolean(action.resultBlock && action.resultBlock !== "unknown");');
    lines.push('}');
    lines.push('');
    lines.push('function actionFailureReason(action, fallback = "action reported failure") {');
    lines.push('    const actual = blockAtCoord(action.resultCoord)?.name || "missing";');
    lines.push('    if (expectedKnown(action) && actual !== action.resultBlock) {');
    lines.push('        return `expected ${action.resultBlock}, got ${actual}`;');
    lines.push('    }');
    lines.push('    if (action.type === "use_bucket") {');
    lines.push('        return `use_bucket failed; held=${heldItemName()} actual=${actual}`;');
    lines.push('    }');
    lines.push('    return `${fallback}; actual=${actual}`;');
    lines.push('}');
    lines.push('');
    lines.push('function replayResult(action, index, success, reason) {');
    lines.push('    const finalReason = reason || (success ? "success" : (action.replayFailureReason || actionFailureReason(action)));');
    lines.push('    return { success: Boolean(success), reason: finalReason, index, action };');
    lines.push('}');
    lines.push('');
    lines.push('function appendReplayAbortLine(result) {');
    lines.push('    const reason = String(result?.reason || "unknown").replace(/\\s+/g, "_");');
    lines.push('    const line = `REPLAY_ABORT index=${result?.index ?? "unknown"} reason=${reason}`;');
    lines.push('    skills.appendReplayActionLog(bot, REPLAY_COMPARE_LOG_PATH, line);');
    lines.push('}');
    lines.push('');
    lines.push('function logReplayAbort(result) {');
    lines.push('    const action = result.action || {};');
    lines.push('    const actual = blockAtCoord(action.resultCoord)?.name || "missing";');
    lines.push('    log(bot, `[REPLAY_ABORT] index=${result.index}`);');
    lines.push('    log(bot, `[REPLAY_ABORT] type=${action.type || "unknown"}`);');
    lines.push('    log(bot, `[REPLAY_ABORT] item=${action.item || "unknown"}`);');
    lines.push('    log(bot, `[REPLAY_ABORT] result_coord=${coordText(action.resultCoord)}`);');
    lines.push('    log(bot, `[REPLAY_ABORT] clicked_block=${coordText(action.clickedBlock)}`);');
    lines.push('    log(bot, `[REPLAY_ABORT] clicked_face=${action.clickedFace || "unknown"}`);');
    lines.push('    log(bot, `[REPLAY_ABORT] expected=${action.resultBlock || "unknown"}`);');
    lines.push('    log(bot, `[REPLAY_ABORT] actual=${actual}`);');
    lines.push('    log(bot, `[REPLAY_ABORT] reason=${result.reason || "unknown"}`);');
    lines.push('    log(bot, `[REPLAY_ABORT] failed action: ${formatActionForDebug(action)}`);');
    lines.push('    log(bot, "[REPLAY_ABORT] replay stopped; later actions were not executed");');
    lines.push('    appendReplayAbortLine(result);');
    lines.push('}');
    lines.push('');
    lines.push('function appendPlayerIntentLine(action, index) {');
    lines.push('    const line = [');
    lines.push('        `PLAYER index=${index}`,');
    lines.push('        `ACTION ${action.type}`,');
    lines.push('        `item=${actionLogValue(action.item)}`,');
    lines.push('        `previous_block=${actionLogValue(action.previousBlock)}`,');
    lines.push('        `result_block=${actionLogValue(action.resultBlock)}`,');
    lines.push('        `result_coord=${coordText(action.resultCoord)}`,');
    lines.push('        `clicked_block=${coordText(action.clickedBlock)}`,');
    lines.push('        `clicked_face=${actionLogValue(action.clickedFace)}`,');
    lines.push('        `player_pos=${fixedCoordText(action.playerPos, 6)}`,');
    lines.push('        `yaw=${floatText(action.yaw, 3)}`,');
    lines.push('        `pitch=${floatText(action.pitch, 3)}`,');
    lines.push('        `sneaking=${action.sneaking === null || action.sneaking === undefined ? "unknown" : String(Boolean(action.sneaking))}`,');
    lines.push('        `standing_on=${coordText(action.standingOn)}`,');
    lines.push('        `standing_on_block=${actionLogValue(action.standingOnBlock)}`,');
    lines.push('        `hand=${actionLogValue(action.hand)}`,');
    lines.push('        `tick=${actionLogValue(action.tick)}`,');
    lines.push('        `timestamp=${actionLogValue(action.timestamp)}`,');
    lines.push('    ].join(" ");');
    lines.push('    skills.appendReplayActionLog(bot, REPLAY_COMPARE_LOG_PATH, line);');
    lines.push('}');
    lines.push('');
    lines.push('async function pause(ms) {');
    lines.push('    await skills.wait(bot, ms);');
    lines.push('}');
    lines.push('');
    lines.push('function getReplayGeometry(action) {');
    lines.push('    const faceVector = faceVectorForAction(action);');
    lines.push('    const clickPoint = clickPointForAction(action);');
    lines.push('    const eyePosition = getEyePosition();');
    lines.push('    const cursorBlock = typeof bot.blockAtCursor === "function" ? bot.blockAtCursor(5) : null;');
    lines.push('    return {');
    lines.push('        faceVector,');
    lines.push('        clickPoint,');
    lines.push('        eyePosition,');
    lines.push('        eyeToClickPointDistance: clickPoint && eyePosition ? distanceBetween(eyePosition, clickPoint) : Infinity,');
    lines.push('        cursorBlock,');
    lines.push('        cursorMatchesClickedBlock: sameCoord(cursorBlock?.position, action.clickedBlock),');
    lines.push('        resultBlock: blockAtCoord(action.resultCoord),');
    lines.push('    };');
    lines.push('}');
    lines.push('');
    lines.push('function logReplayDiagnostics(action, phase = "before action") {');
    lines.push('    const geometry = getReplayGeometry(action);');
    lines.push('    log(bot, `[REPLAY] diagnostics phase ${phase}`);');
    lines.push('    log(bot, `[REPLAY] recorded player_pos ${posText(action.playerPos)}`);');
    lines.push('    log(bot, `[REPLAY] actual bot position ${bot.entity?.position ? fixedCoordText(bot.entity.position, 6) : "unknown"}`);');
    lines.push('    log(bot, `[REPLAY] position error distance ${floatText(distanceBetween(bot.entity?.position, action.playerPos), 6)}`);');
    lines.push('    log(bot, `[REPLAY] recorded yaw/pitch ${action.yaw}/${action.pitch}`);');
    lines.push('    log(bot, `[REPLAY] actual yaw/pitch ${floatText(actualYawDegrees(), 3)}/${floatText(actualPitchDegrees(), 3)}`);');
    lines.push('    log(bot, `[REPLAY] sneaking state ${getSneakState()}`);');
    lines.push('    log(bot, `[REPLAY] clicked_block ${coordText(action.clickedBlock)}`);');
    lines.push('    log(bot, `[REPLAY] clicked_face ${action.clickedFace || "unknown"}`);');
    lines.push('    log(bot, `[REPLAY] faceVector ${geometry.faceVector ? vecText(geometry.faceVector) : "unknown"}`);');
    lines.push('    log(bot, `[REPLAY] clickPoint ${geometry.clickPoint ? vecText(geometry.clickPoint) : "unknown"}`);');
    lines.push('    log(bot, `[REPLAY] eye position ${geometry.eyePosition ? fixedCoordText(geometry.eyePosition, 6) : "unknown"}`);');
    lines.push('    log(bot, `[REPLAY] eye-to-clickPoint distance ${floatText(geometry.eyeToClickPointDistance, 6)}`);');
    lines.push('    log(bot, `[REPLAY] blockAtCursor before action ${geometry.cursorBlock ? `${geometry.cursorBlock.name} at ${coordText(geometry.cursorBlock.position)}` : "none"}`);');
    lines.push('    log(bot, `[REPLAY] cursor matches clicked_block? ${geometry.cursorMatchesClickedBlock}`);');
    lines.push('    log(bot, `[REPLAY] expected result_block/result_coord ${action.resultBlock || "unknown"} at ${coordText(action.resultCoord)}`);');
    lines.push('    log(bot, `[REPLAY] actual result ${phase}: ${geometry.resultBlock?.name || "missing"}`);');
    lines.push('    return geometry;');
    lines.push('}');
    lines.push('');
    lines.push('function logActionWorldState(action, index, phase, movement = null) {');
    lines.push('    const standing = getStandingState();');
    lines.push('    const actualPos = bot.entity?.position || null;');
    lines.push('    const posError = distanceBetween(actualPos, action.playerPos);');
    lines.push('    const standingMatches = sameCoord(standing.position, action.standingOn);');
    lines.push('    const pathGoal = bot.pathfinder?.goal ? (bot.pathfinder.goal.constructor?.name || "set") : "none";');
    lines.push('    log(bot, `[REPLAY] action index ${index} ${phase}`);');
    lines.push('    log(bot, `[REPLAY] action type/item ${action.type}/${action.item}`);');
    lines.push('    log(bot, `[REPLAY] target player_pos ${posText(action.playerPos)}`);');
    lines.push('    log(bot, `[REPLAY] actual bot position ${actualPos ? fixedCoordText(actualPos, 6) : "unknown"}`);');
    lines.push('    log(bot, `[REPLAY] pos_error ${floatText(posError, 6)}`);');
    lines.push('    log(bot, `[REPLAY] movement succeeded=${movement ? movement.moved : "unknown"} used_fallback=${movement ? movement.usedFallback : "unknown"} tolerance=${movement ? movement.tolerance : "unknown"} fallback_tolerance=${movement ? movement.fallbackTolerance ?? "none" : "unknown"}`);');
    lines.push('    log(bot, `[REPLAY] pathfinder goal/tolerance ${pathGoal}/${movement ? movement.tolerance : "unknown"}`);');
    lines.push('    log(bot, `[REPLAY] expected standing_on ${coordText(action.standingOn)}`);');
    lines.push('    log(bot, `[REPLAY] actual standing_on ${coordText(standing.position)} block=${standing.blockName}`);');
    lines.push('    log(bot, `[REPLAY] standing_on matches expected? ${standingMatches}`);');
    lines.push('    log(bot, `[REPLAY] expected result_coord ${coordText(action.resultCoord)}`);');
    lines.push('    log(bot, `[REPLAY] block at result_coord before action ${blockDebugText(action.resultCoord)}`);');
    lines.push('    log(bot, `[REPLAY] clicked_block ${coordText(action.clickedBlock)}`);');
    lines.push('    log(bot, `[REPLAY] block at clicked_block before action ${blockDebugText(action.clickedBlock)}`);');
    lines.push('    log(bot, `[REPLAY] replayMode=${Boolean(bot.replayMode)}; stuck recovery/path recovery should be suppressed during replay`);');
    lines.push('    return { posError, standing, standingMatches };');
    lines.push('}');
    lines.push('');
    lines.push('function normalMovementOptions() {');
    lines.push('    return REPLAY_OPTIONS.relativeReplay');
    lines.push('        ? { tolerance: 0.35, fallbackTolerance: 0.6, warningThreshold: 0.35 }');
    lines.push('        : {};');
    lines.push('}');
    lines.push('');
    lines.push('function utilityMovementOptions() {');
    lines.push('    return { tolerance: 0.15, fallbackTolerance: 0.6, warningThreshold: REPLAY_OPTIONS.utilityMovementWarningThreshold };');
    lines.push('}');
    lines.push('');
    lines.push('function handleUtilityMovementDivergence(action, index, movement, label) {');
    lines.push('    const warningThreshold = Number.isFinite(REPLAY_OPTIONS.utilityMovementWarningThreshold) ? REPLAY_OPTIONS.utilityMovementWarningThreshold : 0.45;');
    lines.push('    const abortThreshold = Number.isFinite(REPLAY_OPTIONS.utilityMovementAbortThreshold) ? REPLAY_OPTIONS.utilityMovementAbortThreshold : 0.45;');
    lines.push('    const state = logActionWorldState(action, index, `${label} after movement`, movement);');
    lines.push('    if (action.standingOn && !state.standingMatches) {');
    lines.push('        log(bot, `[${label}] standing_on warning: expected ${coordText(action.standingOn)}, actual ${coordText(state.standing.position)} (${state.standing.blockName})`);');
    lines.push('    }');
    lines.push('    if (state.posError > warningThreshold) {');
    lines.push('        log(bot, `[${label}] movement divergence warning: pos_error ${floatText(state.posError, 6)} exceeds warning threshold ${warningThreshold}; continuing replay`);');
    lines.push('    }');
    lines.push('    if (REPLAY_OPTIONS.failStop && REPLAY_OPTIONS.strictUtilityMovement && state.posError > abortThreshold) {');
    lines.push('        const reason = `movement divergence: pos_error ${floatText(state.posError, 6)} exceeds strict abort threshold ${abortThreshold}`;');
    lines.push('        log(bot, `[${label}] aborting replay: ${reason}`);');
    lines.push('        throw new ReplayAbortError(reason);');
    lines.push('    }');
    lines.push('    if (!REPLAY_OPTIONS.failStop && REPLAY_OPTIONS.strictUtilityMovement && state.posError > abortThreshold) {');
    lines.push('        log(bot, `[${label}] strict movement divergence would abort, but failStop=false; continuing replay`);');
    lines.push('    }');
    lines.push('    return false;');
    lines.push('}');
    lines.push('');
    lines.push('function nudgeTargetsFor(action) {');
    lines.push('    const base = bot.entity?.position || new Vec3(action.playerPos.x, action.playerPos.y, action.playerPos.z);');
    lines.push('    const recorded = new Vec3(action.playerPos.x, action.playerPos.y, action.playerPos.z);');
    lines.push('    const yaw = degToRad(action.yaw);');
    lines.push('    const forward = new Vec3(-Math.sin(yaw), 0, -Math.cos(yaw));');
    lines.push('    const right = new Vec3(Math.cos(yaw), 0, -Math.sin(yaw));');
    lines.push('    const offsets = [');
    lines.push('        new Vec3(0, 0, 0),');
    lines.push('        forward.scaled(0.08),');
    lines.push('        forward.scaled(-0.08),');
    lines.push('        right.scaled(0.08),');
    lines.push('        right.scaled(-0.08),');
    lines.push('        forward.scaled(0.16),');
    lines.push('        forward.scaled(-0.16),');
    lines.push('        right.scaled(0.16),');
    lines.push('        right.scaled(-0.16),');
    lines.push('    ];');
    lines.push('    const targets = [];');
    lines.push('    for (const origin of [base, recorded]) {');
    lines.push('        for (const offset of offsets) {');
    lines.push('            targets.push(origin.offset(offset.x, 0, offset.z));');
    lines.push('        }');
    lines.push('    }');
    lines.push('    return targets;');
    lines.push('}');
    lines.push('');
    lines.push('async function alignCursorToClickedBlock(action, clickPoint) {');
    lines.push('    let geometry = getReplayGeometry(action);');
    lines.push('    if (geometry.cursorMatchesClickedBlock) {');
    lines.push('        log(bot, `[REPLAY] cursor already matches clicked_block`);');
    lines.push('        return { matched: true, geometry, attempts: 0 };');
    lines.push('    }');
    lines.push('    log(bot, `[REPLAY] cursor mismatch before action; starting nudge search`);');
    lines.push('    if (!clickPoint) {');
    lines.push('        log(bot, `[REPLAY] nudge search skipped: clickPoint unknown`);');
    lines.push('        return { matched: false, geometry, attempts: 0 };');
    lines.push('    }');
    lines.push('    const targets = nudgeTargetsFor(action);');
    lines.push('    for (let i = 0; i < targets.length; i++) {');
    lines.push('        const target = targets[i];');
    lines.push('        log(bot, `[REPLAY] nudge attempt ${i + 1}: ${fixedCoordText(target, 6)}`);');
    lines.push('        await skills.goToPosition(bot, target.x, target.y, target.z, 0.05);');
    lines.push('        await bot.lookAt(clickPoint, true);');
    lines.push('        geometry = getReplayGeometry(action);');
    lines.push('        log(bot, `[REPLAY] nudge attempt ${i + 1} cursor ${geometry.cursorBlock ? `${geometry.cursorBlock.name} at ${coordText(geometry.cursorBlock.position)}` : "none"} match=${geometry.cursorMatchesClickedBlock}`);');
    lines.push('        if (geometry.cursorMatchesClickedBlock) {');
    lines.push('            return { matched: true, geometry, attempts: i + 1 };');
    lines.push('        }');
    lines.push('    }');
    lines.push('    return { matched: false, geometry, attempts: targets.length };');
    lines.push('}');
    lines.push('');
    lines.push('async function moveToRecordedPosition(action, { tolerance = 0.6, fallbackTolerance = 2, warningThreshold = 0.35 } = {}) {');
    lines.push('    const pos = action.playerPos;');
    lines.push('    log(bot, `[REPLAY] recorded player_pos ${posText(pos)}`);');
    lines.push('    log(bot, `Moving to recorded player_pos: ${posText(pos)}`);');
    lines.push('    log(bot, `[REPLAY] movement tolerance ${tolerance}`);');
    lines.push('    let moved = await skills.goToPosition(bot, pos.x, pos.y, pos.z, tolerance);');
    lines.push('    let actual = bot.entity?.position || null;');
    lines.push('    let error = distanceBetween(actual, pos);');
    lines.push('    let usedFallback = false;');
    lines.push('    if (!moved || error > tolerance) {');
    lines.push('        log(bot, `[REPLAY] precise movement miss: moved=${moved} error=${floatText(error, 6)} tolerance=${tolerance}`);');
    lines.push('        if (fallbackTolerance !== null && fallbackTolerance !== undefined && fallbackTolerance > tolerance) {');
    lines.push('            log(bot, `[REPLAY] trying fallback movement tolerance ${fallbackTolerance}`);');
    lines.push('            usedFallback = true;');
    lines.push('            moved = await skills.goToPosition(bot, pos.x, pos.y, pos.z, fallbackTolerance);');
    lines.push('            actual = bot.entity?.position || null;');
    lines.push('            error = distanceBetween(actual, pos);');
    lines.push('        }');
    lines.push('    }');
    lines.push('    log(bot, `[REPLAY] actual bot position ${actual ? fixedCoordText(actual, 6) : "unknown"}`);');
    lines.push('    log(bot, `[REPLAY] position error distance ${floatText(error, 6)}`);');
    lines.push('    log(bot, `[REPLAY] movement succeeded=${moved} used_fallback=${usedFallback}`);');
    lines.push('    if (error > warningThreshold) {');
    lines.push('        log(bot, `Replay precision warning: actual position differs from recorded player_pos by ${floatText(error, 6)}; raycast may fail.`);');
    lines.push('    }');
    lines.push('    return { moved, actual, error, tolerance, fallbackTolerance, usedFallback };');
    lines.push('}');
    lines.push('');
    lines.push('async function setRecordedLook(action) {');
    lines.push('    log(bot, `Setting yaw/pitch: ${action.yaw}/${action.pitch}`);');
    lines.push('    log(bot, `[REPLAY] recorded yaw/pitch ${action.yaw}/${action.pitch}`);');
    lines.push('    await bot.look(degToRad(action.yaw), degToRad(action.pitch), true);');
    lines.push('    log(bot, `[REPLAY] actual yaw/pitch ${floatText(actualYawDegrees(), 3)}/${floatText(actualPitchDegrees(), 3)}`);');
    lines.push('}');
    lines.push('');
    lines.push('function setRecordedSneak(action) {');
    lines.push('    if (action.sneaking === null || action.sneaking === undefined) {');
    lines.push('        log(bot, "Sneaking: unknown");');
    lines.push('        return;');
    lines.push('    }');
    lines.push('    log(bot, `Sneaking: ${action.sneaking}`);');
    lines.push('    if (typeof bot.setControlState === "function") {');
    lines.push('        bot.setControlState("sneak", action.sneaking);');
    lines.push('        log(bot, `[REPLAY] sneaking state ${getSneakState()}`);');
    lines.push('    } else {');
    lines.push('        log(bot, "Replay failure: bot.setControlState is unavailable for sneaking");');
    lines.push('    }');
    lines.push('}');
    lines.push('');
    lines.push('async function equipRecordedItem(action) {');
    lines.push('    log(bot, `Equipping item: ${action.item}`);');
    lines.push('    if (!action.item || action.item === "unknown") return false;');
    lines.push('    return await skills.equip(bot, action.item);');
    lines.push('}');
    lines.push('');
    lines.push('async function clickRecordedBlockFace(action, index) {');
    lines.push('    log(bot, `Clicked block: ${coordText(action.clickedBlock)}`);');
    lines.push('    log(bot, `Clicked face: ${action.clickedFace}`);');
    lines.push('    const block = blockAtCoord(action.clickedBlock);');
    lines.push('    if (!block) {');
    lines.push('        log(bot, `Replay failure: clicked block is unavailable at ${coordText(action.clickedBlock)}`);');
    lines.push('        return false;');
    lines.push('    }');
    lines.push('    const faceVector = FACE_VECTORS[action.clickedFace];');
    lines.push('    if (!faceVector) {');
    lines.push('        log(bot, `Replay failure: unsupported clicked face ${action.clickedFace}`);');
    lines.push('        return false;');
    lines.push('    }');
    lines.push('    logReplayDiagnostics(action, "before place_block");');
    lines.push('    const previousBlock = blockAtCoord(action.resultCoord)?.name || "unknown";');
    lines.push('    const record = captureAndyActionRecord(action, {');
    lines.push('        clickedBlock: block.position,');
    lines.push('        clickedFace: action.clickedFace,');
    lines.push('        previousBlock,');
    lines.push('    });');
    lines.push('    try {');
    lines.push('        if (typeof bot._genericPlace === "function") {');
    lines.push('            await bot._genericPlace(block, faceVector, {');
    lines.push('                swingArm: action.hand === "off_hand" ? "left" : "right",');
    lines.push('                showHand: true,');
    lines.push('                offhand: action.hand === "off_hand",');
    lines.push('                forceLook: "ignore",');
    lines.push('            });');
    lines.push('        } else if (action.type === "place_block" && typeof bot.placeBlock === "function") {');
    lines.push('            await bot.placeBlock(block, faceVector);');
    lines.push('        } else {');
    lines.push('            await bot.activateBlock(block, faceVector);');
    lines.push('        }');
    lines.push('        await pause(550);');
    lines.push('        const actual = blockAtCoord(action.resultCoord)?.name || "missing";');
    lines.push('        record.resultBlock = actual;');
    lines.push('        appendAndyActionRecord(record);');
    lines.push('        const success = expectedKnown(action) ? actual === action.resultBlock : true;');
    lines.push('        appendCompareLine(action, record, index, success, success ? "success" : `expected ${action.resultBlock}, got ${actual}`);');
    lines.push('        logReplayDiagnostics(action, "after place_block");');
    lines.push('        return success;');
    lines.push('    } catch (error) {');
    lines.push('        log(bot, `Replay failure: click interaction failed: ${error.message}`);');
    lines.push('        const actual = blockAtCoord(action.resultCoord)?.name || "missing";');
    lines.push('        record.resultBlock = actual;');
    lines.push('        appendAndyActionRecord(record);');
    lines.push('        appendCompareLine(action, record, index, false, `place_block threw: ${error.message}`);');
    lines.push('        log(bot, `Replay success/failure: failure: place_block threw: ${error.message}`);');
    lines.push('        return false;');
    lines.push('    }');
    lines.push('}');
    lines.push('');
    lines.push('async function useBucketRecorded(action, index) {');
    lines.push('    const missing = [];');
    lines.push('    if (!action.item) missing.push("item");');
    lines.push('    if (!action.resultCoord) missing.push("result_coord");');
    lines.push('    if (!action.playerPos) missing.push("player_pos");');
    lines.push('    if (action.yaw === null || action.yaw === undefined) missing.push("yaw");');
    lines.push('    if (action.pitch === null || action.pitch === undefined) missing.push("pitch");');
    lines.push('    log(bot, `[BUCKET] result_coord: ${coordText(action.resultCoord)}`);');
    lines.push('    if (missing.length > 0) {');
    lines.push('        const reason = `missing required bucket fields: ${missing.join(", ")}`;');
    lines.push('        log(bot, `[BUCKET] success/failure reason: ${reason}`);');
    lines.push('        log(bot, `Replay success/failure: failure: ${reason}`);');
    lines.push('        return false;');
    lines.push('    }');
    lines.push('');
    lines.push('    const movement = await moveToRecordedPosition(action, utilityMovementOptions());');
    lines.push('    handleUtilityMovementDivergence(action, index, movement, "BUCKET");');
    lines.push('    await setRecordedLook(action);');
    lines.push('    setRecordedSneak(action);');
    lines.push('');
    lines.push('    const beforeBlock = blockAtCoord(action.resultCoord);');
    lines.push('    const previousBlockName = beforeBlock?.name || "missing";');
    lines.push('    log(bot, `[BUCKET] previous block at result_coord: ${previousBlockName}`);');
    lines.push('    const recordedPreviousBlock = action.previousBlock || previousBlockName;');
    lines.push('    const expectedFilledItem = recordedPreviousBlock === "water" || previousBlockName === "water"');
    lines.push('        ? "water_bucket"');
    lines.push('        : recordedPreviousBlock === "lava" || previousBlockName === "lava" ? "lava_bucket" : null;');
    lines.push('    if (previousBlockName !== "water" && previousBlockName !== "lava") {');
    lines.push('        const reason = `expected water/lava at result_coord before bucket pickup, got ${previousBlockName}`;');
    lines.push('        log(bot, `[BUCKET] success/failure reason: ${reason}`);');
    lines.push('        const record = captureAndyActionRecord(action, {');
    lines.push('            clickedBlock: action.clickedBlock || action.resultCoord,');
    lines.push('            clickedFace: action.clickedFace,');
    lines.push('            previousBlock: previousBlockName,');
    lines.push('            resultBlock: previousBlockName,');
    lines.push('        });');
    lines.push('        appendAndyActionRecord(record);');
    lines.push('        appendCompareLine(action, record, index, false, reason);');
    lines.push('        log(bot, `Replay success/failure: failure: ${reason}`);');
    lines.push('        return false;');
    lines.push('    }');
    lines.push('');
    lines.push('    log(bot, `[BUCKET] held item before equip: ${heldItemName()}`);');
    lines.push('    try {');
    lines.push('        await equipRecordedItem(action);');
    lines.push('    } catch (error) {');
    lines.push('        const reason = `${action.item} not equipped: ${error.message}`;');
    lines.push('        log(bot, `[BUCKET] success/failure reason: ${reason}`);');
    lines.push('        log(bot, `Replay success/failure: failure: ${reason}`);');
    lines.push('        return false;');
    lines.push('    }');
    lines.push('    const heldAfterEquip = heldItemName();');
    lines.push('    log(bot, `[BUCKET] held item after equip: ${heldAfterEquip}`);');
    lines.push('    if (heldAfterEquip !== "bucket") {');
    lines.push('        const reason = `bucket not equipped; held ${heldAfterEquip}`;');
    lines.push('        log(bot, `[BUCKET] success/failure reason: ${reason}`);');
    lines.push('        log(bot, `Replay success/failure: failure: ${reason}`);');
    lines.push('        return false;');
    lines.push('    }');
    lines.push('');
    lines.push('    const fluidCenter = new Vec3(');
    lines.push('        action.resultCoord.x + 0.5,');
    lines.push('        action.resultCoord.y + 0.5,');
    lines.push('        action.resultCoord.z + 0.5,');
    lines.push('    );');
    lines.push('    log(bot, `[BUCKET] looking at fluid center: ${vecText(fluidCenter)}`);');
    lines.push('    await bot.lookAt(fluidCenter, true);');
    lines.push('    const cursorBlock = typeof bot.blockAtCursor === "function" ? bot.blockAtCursor(5) : null;');
    lines.push('    log(bot, `[BUCKET] blockAtCursor before activateItem, diagnostic only: ${cursorBlock ? `${cursorBlock.name} at ${coordText(cursorBlock.position)}` : "none"}`);');
    lines.push('');
    lines.push('    const record = captureAndyActionRecord(action, {');
    lines.push('        clickedBlock: action.clickedBlock || action.resultCoord,');
    lines.push('        clickedFace: action.clickedFace,');
    lines.push('        previousBlock: previousBlockName,');
    lines.push('    });');
    lines.push('    try {');
    lines.push('        if (typeof bot.activateItem !== "function") throw new Error("bot.activateItem is unavailable");');
    lines.push('        log(bot, `[BUCKET] index=${index} trying Option A activateItem`);');
    lines.push('        log(bot, "[BUCKET] calling activateItem");');
    lines.push('        await bot.activateItem(action.hand === "off_hand");');
    lines.push('    } catch (error) {');
    lines.push('        const actual = blockAtCoord(action.resultCoord)?.name || "missing";');
    lines.push('        record.resultBlock = actual;');
    lines.push('        appendAndyActionRecord(record);');
    lines.push('        const reason = `activateItem threw error: ${error.message}`;');
    lines.push('        appendCompareLine(action, record, index, false, reason);');
    lines.push('        action.replayFailureReason = reason;');
    lines.push('        log(bot, `[BUCKET] Option A result failure reason: ${reason}`);');
    lines.push('        log(bot, `[BUCKET] success/failure reason: ${reason}`);');
    lines.push('        log(bot, `Replay success/failure: failure: ${reason}`);');
    lines.push('        return false;');
    lines.push('    }');
    lines.push('');
    lines.push('    await pause(650);');
    lines.push('    const heldAfterActivation = heldItemName();');
    lines.push('    const afterBlock = blockAtCoord(action.resultCoord);');
    lines.push('    const actual = afterBlock?.name || "missing";');
    lines.push('    log(bot, `[BUCKET] held item after activateItem: ${heldAfterActivation}`);');
    lines.push('    log(bot, `[BUCKET] result_coord after activateItem: ${actual}`);');
    lines.push('    record.resultBlock = actual;');
    lines.push('    appendAndyActionRecord(record);');
    lines.push('');
    lines.push('    const heldSuccess = expectedFilledItem ? heldAfterActivation === expectedFilledItem : false;');
    lines.push('    const resultSuccess = action.resultBlock ? actual === action.resultBlock : false;');
    lines.push('    const success = heldSuccess || resultSuccess;');
    lines.push('    const reason = success');
    lines.push('        ? (heldSuccess ? `held item changed to ${heldAfterActivation}` : `result_coord became ${actual}`)');
    lines.push('        : `expected held item ${expectedFilledItem || "filled_bucket"} or ${action.resultBlock} at result_coord, got held ${heldAfterActivation} and block ${actual}`;');
    lines.push('    appendCompareLine(action, record, index, success, reason);');
    lines.push('    if (!success) action.replayFailureReason = reason;');
    lines.push('    log(bot, `[BUCKET] Option A result ${success ? "success" : "failure"} reason: ${reason}`);');
    lines.push('    log(bot, `[BUCKET] final action result ${success ? "success" : "failure"} reason: ${reason}`);');
    lines.push('    log(bot, `[BUCKET] success/failure reason: ${reason}`);');
    lines.push('    log(bot, success ? "Replay success/failure: success" : `Replay success/failure: failure: ${reason}`);');
    lines.push('    return success;');
    lines.push('}');
    lines.push('');
    lines.push('async function useUtilityItemRecorded(action, index) {');
    lines.push('    const missing = [];');
    lines.push('    if (!action.item) missing.push("item");');
    lines.push('    if (!action.resultCoord) missing.push("result_coord");');
    lines.push('    if (!action.playerPos) missing.push("player_pos");');
    lines.push('    if (action.yaw === null || action.yaw === undefined) missing.push("yaw");');
    lines.push('    if (action.pitch === null || action.pitch === undefined) missing.push("pitch");');
    lines.push('    log(bot, `[UTILITY] action type: ${action.type}`);');
    lines.push('    log(bot, `[UTILITY] item: ${action.item}`);');
    lines.push('    log(bot, `[UTILITY] playerPos target: ${posText(action.playerPos)}`);');
    lines.push('    if (missing.length > 0) {');
    lines.push('        const reason = `missing required utility fields: ${missing.join(", ")}`;');
    lines.push('        log(bot, `[UTILITY] final success/failure reason: ${reason}`);');
    lines.push('        log(bot, `Replay success/failure: failure: ${reason}`);');
    lines.push('        return false;');
    lines.push('    }');
    lines.push('');
    lines.push('    const movement = await moveToRecordedPosition(action, utilityMovementOptions());');
    lines.push('    handleUtilityMovementDivergence(action, index, movement, "UTILITY");');
    lines.push('    log(bot, `[UTILITY] actual bot position after movement: ${vecText(bot.entity?.position)}`);');
    lines.push('    log(bot, `[UTILITY] recorded yaw/pitch: ${action.yaw}/${action.pitch}`);');
    lines.push('    await setRecordedLook(action);');
    lines.push('    log(bot, `[UTILITY] actual yaw/pitch after look: ${floatText(actualYawDegrees(), 3)}/${floatText(actualPitchDegrees(), 3)}`);');
    lines.push('    setRecordedSneak(action);');
    lines.push('    log(bot, `[UTILITY] sneaking: ${action.sneaking}`);');
    lines.push('');
    lines.push('    const refBlock = action.clickedBlock ? blockAtCoord(action.clickedBlock) : null;');
    lines.push('    const faceVector = FACE_VECTORS[action.clickedFace];');
    lines.push('    const predictedResult = (action.clickedBlock && faceVector) ? addCoord(action.clickedBlock, faceVector) : null;');
    lines.push('    const predictedMatchesRecorded = sameCoord(predictedResult, action.resultCoord);');
    lines.push('    const clickPoint = (action.clickedBlock && faceVector) ? new Vec3(');
    lines.push('        action.clickedBlock.x + 0.5 + faceVector.x * 0.5,');
    lines.push('        action.clickedBlock.y + 0.5 + faceVector.y * 0.5,');
    lines.push('        action.clickedBlock.z + 0.5 + faceVector.z * 0.5,');
    lines.push('    ) : null;');
    lines.push('    if (action.clickedBlock) {');
    lines.push('        log(bot, `[UTILITY] clicked block fallback: ${refBlock ? `${refBlock.name} at ${coordText(refBlock.position)}` : "missing"}`);');
    lines.push('    }');
    lines.push('    log(bot, `[UTILITY] clicked face fallback: ${action.clickedFace || "unknown"}`);');
    lines.push('    log(bot, `[UTILITY] faceVector: ${faceVector ? vecText(faceVector) : "unknown"}`);');
    lines.push('    log(bot, `[UTILITY] predictedResult (clickedBlock + faceVector): ${predictedResult ? coordText(predictedResult) : "unknown"}`);');
    lines.push('    log(bot, `[UTILITY] recorded resultCoord: ${coordText(action.resultCoord)}`);');
    lines.push('    log(bot, `[UTILITY] predictedResult matches resultCoord? ${predictedMatchesRecorded}`);');
    lines.push('    log(bot, `[UTILITY] clickPoint (face center): ${clickPoint ? vecText(clickPoint) : "unknown"}`);');
    lines.push('');
    lines.push('    log(bot, `[UTILITY] held item before equip: ${heldItemName()}`);');
    lines.push('    try {');
    lines.push('        await equipRecordedItem(action);');
    lines.push('    } catch (error) {');
    lines.push('        const reason = `${action.item} not equipped: ${error.message}`;');
    lines.push('        log(bot, `[UTILITY] final success/failure reason: ${reason}`);');
    lines.push('        log(bot, `Replay success/failure: failure: ${reason}`);');
    lines.push('        return false;');
    lines.push('    }');
    lines.push('    const heldAfterEquip = heldItemName();');
    lines.push('    log(bot, `[UTILITY] held item after equip: ${heldAfterEquip}`);');
    lines.push('    if (heldAfterEquip !== action.item) {');
    lines.push('        const reason = `${action.item} not equipped; held ${heldAfterEquip}`;');
    lines.push('        log(bot, `[UTILITY] final success/failure reason: ${reason}`);');
    lines.push('        log(bot, `Replay success/failure: failure: ${reason}`);');
    lines.push('        return false;');
    lines.push('    }');
    lines.push('');
    lines.push('    const cursorBlock = typeof bot.blockAtCursor === "function" ? bot.blockAtCursor(5) : null;');
    lines.push('    log(bot, `[UTILITY] blockAtCursor before activateItem: ${cursorBlock ? `${cursorBlock.name} at ${coordText(cursorBlock.position)}` : "none"}`);');
    lines.push('    const expected = action.resultBlock || "unknown";');
    lines.push('    log(bot, `Expected result: ${expected} at ${coordText(action.resultCoord)}`);');
    lines.push('    const beforeBlock = blockAtCoord(action.resultCoord);');
    lines.push('    log(bot, `[UTILITY] result block before: ${beforeBlock?.name || "missing"}`);');
    lines.push('    logReplayDiagnostics(action, "before utility action");');
    lines.push('    const cursorAlignment = await alignCursorToClickedBlock(action, clickPoint);');
    lines.push('    logReplayDiagnostics(action, "after cursor alignment");');
    lines.push('    if (!cursorAlignment.matched) {');
    lines.push('        log(bot, `[REPLAY] cursor still does not match clicked_block after ${cursorAlignment.attempts} nudge attempts; skipping raw activateItem to avoid blind right-click.`);');
    lines.push('    }');
    lines.push('');
    lines.push('    const handOptions = {');
    lines.push('        swingArm: action.hand === "off_hand" ? "left" : "right",');
    lines.push('        showHand: true,');
    lines.push('        offhand: action.hand === "off_hand",');
    lines.push('    };');
    lines.push('    const methods = [');
    lines.push('        {');
    lines.push('            name: "Option A activateItem",');
    lines.push('            run: async () => {');
    lines.push('                if (typeof bot.activateItem !== "function") throw new Error("bot.activateItem is unavailable");');
    lines.push('                if (!cursorAlignment.matched) throw new Error("cursor is not targeting clicked_block before activateItem");');
    lines.push('                await bot.activateItem(action.hand === "off_hand");');
    lines.push('            },');
    lines.push('        },');
    lines.push('        {');
    lines.push('            name: "Option B activateBlock",');
    lines.push('            run: async () => {');
    lines.push('                if (typeof bot.activateBlock !== "function") throw new Error("bot.activateBlock is unavailable");');
    lines.push('                if (!refBlock || AIR_NAMES.has(refBlock.name)) throw new Error(`clicked_block is ${refBlock?.name || "missing"} at ${coordText(action.clickedBlock)}`);');
    lines.push('                if (clickPoint && typeof bot.lookAt === "function") {');
    lines.push('                    await bot.lookAt(clickPoint, true);');
    lines.push('                    const cursorAfterLook = typeof bot.blockAtCursor === "function" ? bot.blockAtCursor(5) : null;');
    lines.push('                    log(bot, `[UTILITY] blockAtCursor before Option B (after lookAt clickPoint): ${cursorAfterLook ? `${cursorAfterLook.name} at ${coordText(cursorAfterLook.position)}` : "none"}`);');
    lines.push('                }');
    lines.push('                await bot.activateBlock(refBlock);');
    lines.push('            },');
    lines.push('        },');
    lines.push('        {');
    lines.push('            name: "Option C _genericPlace fallback",');
    lines.push('            run: async () => {');
    lines.push('                if (typeof bot._genericPlace !== "function") throw new Error("bot._genericPlace is unavailable");');
    lines.push('                if (!refBlock || AIR_NAMES.has(refBlock.name)) throw new Error(`clicked_block is ${refBlock?.name || "missing"} at ${coordText(action.clickedBlock)}`);');
    lines.push('                if (!faceVector) throw new Error(`unsupported clicked_face ${action.clickedFace}`);');
    lines.push('                await bot._genericPlace(refBlock, faceVector, { ...handOptions, forceLook: true });');
    lines.push('            },');
    lines.push('        },');
    lines.push('    ];');
    lines.push('');
    lines.push('    let failureReason = "server accepted action but result remained unchanged";');
    lines.push('    let heldItemChangedWithoutResult = null;');
    lines.push('    let finalRecord = null;');
    lines.push('    for (const method of methods) {');
    lines.push('        log(bot, `[UTILITY] index=${index} trying ${method.name}`);');
    lines.push('        const geometryBeforeMethod = getReplayGeometry(action);');
    lines.push('        const methodClickedBlock = method.name === "Option A activateItem"');
    lines.push('            ? (geometryBeforeMethod.cursorBlock?.position || action.clickedBlock)');
    lines.push('            : (refBlock?.position || action.clickedBlock);');
    lines.push('        const previousBlockName = blockAtCoord(action.resultCoord)?.name || "unknown";');
    lines.push('        const record = captureAndyActionRecord(action, {');
    lines.push('            clickedBlock: methodClickedBlock,');
    lines.push('            clickedFace: action.clickedFace,');
    lines.push('            previousBlock: previousBlockName,');
    lines.push('        });');
    lines.push('        try {');
    lines.push('            await method.run();');
    lines.push('        } catch (error) {');
    lines.push('            failureReason = `${method.name} threw error: ${error.message}`;');
    lines.push('            log(bot, `[UTILITY] ${failureReason}`);');
    lines.push('            await pause(250);');
    lines.push('            const afterErrorBlock = blockAtCoord(action.resultCoord);');
    lines.push('            const heldAfterError = heldItemName();');
    lines.push('            log(bot, `[UTILITY] result block after ${method.name}: ${afterErrorBlock?.name || "missing"}`);');
    lines.push('            log(bot, `[UTILITY] held item after ${method.name}: ${heldAfterError}`);');
    lines.push('            log(bot, `[UTILITY] ${method.name} result failure reason: ${failureReason}`);');
    lines.push('            if (heldAfterError !== action.item && !heldItemChangedWithoutResult) {');
    lines.push('                heldItemChangedWithoutResult = `held item changed from ${action.item} to ${heldAfterError}, but ${expected} did not appear at ${coordText(action.resultCoord)}`;');
    lines.push('            }');
    lines.push('            continue;');
    lines.push('        }');
    lines.push('');
    lines.push('        await pause(650);');
    lines.push('        const afterBlock = blockAtCoord(action.resultCoord);');
    lines.push('        const actual = afterBlock?.name || "missing";');
    lines.push('        const heldAfterActivation = heldItemName();');
    lines.push('        log(bot, `[UTILITY] result block after ${method.name}: ${actual}`);');
    lines.push('        log(bot, `[UTILITY] held item after ${method.name}: ${heldAfterActivation}`);');
    lines.push('        record.resultBlock = actual;');
    lines.push('        finalRecord = record;');
    lines.push('        const hasExactExpected = expected && expected !== "unknown";');
    lines.push('        const exactSuccess = hasExactExpected && actual === expected;');
    lines.push('        const resultChanged = actual !== "missing" && previousBlockName !== "unknown" && actual !== previousBlockName;');
    lines.push('        const consumedItem = heldAfterActivation !== action.item;');
    lines.push('        const transformedFluidSuccess = hasExactExpected && action.type === "place_fluid" && consumedItem && resultChanged;');
    lines.push('        const utilityEffectSuccess = !hasExactExpected && resultChanged;');
    lines.push('        if (exactSuccess || transformedFluidSuccess || utilityEffectSuccess) {');
    lines.push('            const reason = exactSuccess');
    lines.push('                ? `${expected} appeared at recorded result_coord using ${method.name}`');
    lines.push('                : `${method.name} changed result_coord from ${previousBlockName} to ${actual}${consumedItem ? ` and consumed ${action.item}` : ""}`;');
    lines.push('            log(bot, `[UTILITY] ${method.name} result success reason: ${reason}`);');
    lines.push('            log(bot, `[UTILITY] final action result success reason: ${reason}`);');
    lines.push('            log(bot, `[UTILITY] final success/failure reason: ${reason}`);');
    lines.push('            log(bot, "Replay success/failure: success");');
    lines.push('            appendAndyActionRecord(record);');
    lines.push('            appendCompareLine(action, record, index, true, reason);');
    lines.push('            logReplayDiagnostics(action, `after ${method.name}`);');
    lines.push('            return true;');
    lines.push('        }');
    lines.push('        if (heldAfterActivation !== action.item) {');
    lines.push('            if (!heldItemChangedWithoutResult) {');
    lines.push('                heldItemChangedWithoutResult = `held item changed from ${action.item} to ${heldAfterActivation}, but ${expected} did not appear at ${coordText(action.resultCoord)}`;');
    lines.push('            }');
    lines.push('        }');
    lines.push('        failureReason = `server accepted ${method.name} but result remained ${actual}`;');
    lines.push('        log(bot, `[UTILITY] ${method.name} result failure reason: ${failureReason}`);');
    lines.push('    }');
    lines.push('');
    lines.push('    const finalReason = `all options failed: ${heldItemChangedWithoutResult || failureReason}`;');
    lines.push('    action.replayFailureReason = finalReason;');
    lines.push('    if (!finalRecord) {');
    lines.push('        finalRecord = captureAndyActionRecord(action, {');
    lines.push('            clickedBlock: action.clickedBlock,');
    lines.push('            clickedFace: action.clickedFace,');
    lines.push('            previousBlock: beforeBlock?.name || "unknown",');
    lines.push('            resultBlock: blockAtCoord(action.resultCoord)?.name || "missing",');
    lines.push('        });');
    lines.push('    }');
    lines.push('    appendAndyActionRecord(finalRecord);');
    lines.push('    appendCompareLine(action, finalRecord, index, false, finalReason);');
    lines.push('    logReplayDiagnostics(action, "after utility action");');
    lines.push('    log(bot, `[UTILITY] final action result failure reason: ${finalReason}`);');
    lines.push('    log(bot, `[UTILITY] final success/failure reason: ${finalReason}`);');
    lines.push('    log(bot, `Replay success/failure: failure: ${finalReason}`);');
    lines.push('    return false;');
    lines.push('}');
    lines.push('');
    lines.push('async function breakRecordedBlock(action, index) {');
    lines.push('    const targetCoord = action.clickedBlock || action.resultCoord;');
    lines.push('    log(bot, `Clicked block: ${coordText(targetCoord)}`);');
    lines.push('    log(bot, `Clicked face: ${action.clickedFace}`);');
    lines.push('    const block = blockAtCoord(targetCoord);');
    lines.push('    if (!block || ["air", "cave_air", "void_air"].includes(block.name)) {');
    lines.push('        log(bot, `Replay failure: no breakable block at ${coordText(targetCoord)}`);');
    lines.push('        return false;');
    lines.push('    }');
    lines.push('    logReplayDiagnostics(action, "before break_block");');
    lines.push('    const previousBlock = blockAtCoord(action.resultCoord)?.name || "unknown";');
    lines.push('    const record = captureAndyActionRecord(action, {');
    lines.push('        clickedBlock: block.position,');
    lines.push('        clickedFace: action.clickedFace,');
    lines.push('        previousBlock,');
    lines.push('    });');
    lines.push('    try {');
    lines.push('        await bot.dig(block, true);');
    lines.push('        await pause(550);');
    lines.push('        const actual = blockAtCoord(action.resultCoord)?.name || "missing";');
    lines.push('        record.resultBlock = actual;');
    lines.push('        appendAndyActionRecord(record);');
    lines.push('        const success = expectedKnown(action) ? actual === action.resultBlock : true;');
    lines.push('        appendCompareLine(action, record, index, success, success ? "success" : `expected ${action.resultBlock}, got ${actual}`);');
    lines.push('        logReplayDiagnostics(action, "after break_block");');
    lines.push('        return success;');
    lines.push('    } catch (error) {');
    lines.push('        log(bot, `Replay failure: break failed: ${error.message}`);');
    lines.push('        const actual = blockAtCoord(action.resultCoord)?.name || "missing";');
    lines.push('        record.resultBlock = actual;');
    lines.push('        appendAndyActionRecord(record);');
    lines.push('        appendCompareLine(action, record, index, false, `break_block threw: ${error.message}`);');
    lines.push('        log(bot, `Replay success/failure: failure: break_block threw: ${error.message}`);');
    lines.push('        return false;');
    lines.push('    }');
    lines.push('}');
    lines.push('');
    lines.push('async function debugReplayIndex(action, index) {');
    lines.push('    log(bot, `[DEBUG_INDEX] stopping normal replay before executing index ${index}`);');
    lines.push('    log(bot, `[DEBUG_INDEX] mode ${REPLAY_OPTIONS.activeDebug ? "active/mutating" : "passive/inspect-only"}`);');
    lines.push('    const movement = await moveToRecordedPosition(action, action.type === "use_bucket" || action.type === "place_fluid" || action.type === "use_item_on_block" ? utilityMovementOptions() : normalMovementOptions());');
    lines.push('    logActionWorldState(action, index, "debugIndex after movement", movement);');
    lines.push('    log(bot, `[DEBUG_INDEX] current held item before equip ${heldItemName()}`);');
    lines.push('    if (REPLAY_OPTIONS.activeDebug && action.item && action.item !== "unknown") {');
    lines.push('        try { await equipRecordedItem(action); } catch (error) { log(bot, `[DEBUG_INDEX] equip failed: ${error.message}`); }');
    lines.push('    } else if (action.item && action.item !== "unknown") {');
    lines.push('        log(bot, `[DEBUG_INDEX] passiveDebug=true; skipping equip of ${action.item}`);');
    lines.push('    }');
    lines.push('    log(bot, `[DEBUG_INDEX] current held item after equip ${heldItemName()}`);');
    lines.push('    const faceVector = FACE_VECTORS[action.clickedFace];');
    lines.push('    const clickPoint = clickPointForAction(action);');
    lines.push('    const fluidCenter = action.resultCoord ? new Vec3(action.resultCoord.x + 0.5, action.resultCoord.y + 0.5, action.resultCoord.z + 0.5) : null;');
    lines.push('    const lookTarget = action.type === "use_bucket" ? fluidCenter : clickPoint || fluidCenter;');
    lines.push('    log(bot, `[DEBUG_INDEX] result_coord state ${blockDebugText(action.resultCoord)}`);');
    lines.push('    log(bot, `[DEBUG_INDEX] clicked_block state ${blockDebugText(action.clickedBlock)}`);');
    lines.push('    log(bot, `[DEBUG_INDEX] faceVector ${faceVector ? vecText(faceVector) : "unknown"}`);');
    lines.push('    log(bot, `[DEBUG_INDEX] clickPoint ${clickPoint ? vecText(clickPoint) : "unknown"}`);');
    lines.push('    log(bot, `[DEBUG_INDEX] fluidCenter ${fluidCenter ? vecText(fluidCenter) : "unknown"}`);');
    lines.push('    log(bot, `[DEBUG_INDEX] look target ${lookTarget ? vecText(lookTarget) : "unknown"}`);');
    lines.push('    if (lookTarget) await bot.lookAt(lookTarget, true);');
    lines.push('    const cursorBlock = typeof bot.blockAtCursor === "function" ? bot.blockAtCursor(5) : null;');
    lines.push('    log(bot, `[DEBUG_INDEX] blockAtCursor after look ${cursorBlock ? `${cursorBlock.name} at ${coordText(cursorBlock.position)}` : "none"}`);');
    lines.push('    if (action.type === "use_bucket" || action.type === "place_fluid" || action.type === "use_item_on_block") {');
    lines.push('        if (!REPLAY_OPTIONS.activeDebug) {');
    lines.push('            log(bot, "[DEBUG_INDEX] passiveDebug=true; skipping diagnostic activateItem so world/inventory are unchanged");');
    lines.push('            log(bot, `[DEBUG_INDEX] debug stop complete; normal replay halted at index ${index}`);');
    lines.push('            return;');
    lines.push('        }');
    lines.push('        const beforeHeld = heldItemName();');
    lines.push('        const beforeResult = blockAtCoord(action.resultCoord)?.name || "missing";');
    lines.push('        log(bot, `[DEBUG_INDEX] diagnostic activateItem before held=${beforeHeld} result=${beforeResult}`);');
    lines.push('        try {');
    lines.push('            if (typeof bot.activateItem !== "function") throw new Error("bot.activateItem is unavailable");');
    lines.push('            await bot.activateItem(action.hand === "off_hand");');
    lines.push('            await pause(650);');
    lines.push('        } catch (error) {');
    lines.push('            log(bot, `[DEBUG_INDEX] diagnostic activateItem threw ${error.message}`);');
    lines.push('        }');
    lines.push('        const afterHeld = heldItemName();');
    lines.push('        const afterResult = blockAtCoord(action.resultCoord)?.name || "missing";');
    lines.push('        log(bot, `[DEBUG_INDEX] diagnostic activateItem after held=${afterHeld} result=${afterResult}`);');
    lines.push('        log(bot, `[DEBUG_INDEX] activateItem changed held item? ${afterHeld !== beforeHeld}`);');
    lines.push('        log(bot, `[DEBUG_INDEX] activateItem changed result_coord? ${afterResult !== beforeResult}`);');
    lines.push('    }');
    lines.push('    log(bot, `[DEBUG_INDEX] debug stop complete; normal replay halted at index ${index}`);');
    lines.push('}');
    lines.push('');
    lines.push('function verifyExpectedResult(action) {');
    lines.push('    const expected = action.resultBlock;');
    lines.push('    log(bot, `Expected result: ${expected || "unknown"} at ${coordText(action.resultCoord)}`);');
    lines.push('    if (!expectedKnown(action)) {');
    lines.push('        log(bot, "Replay success/failure: skipped verification because expected result_block is missing");');
    lines.push('        return true;');
    lines.push('    }');
    lines.push('    const block = blockAtCoord(action.resultCoord);');
    lines.push('    const actual = block?.name || "unknown";');
    lines.push('    const success = actual === expected;');
    lines.push('    const reason = success ? "success" : "failure: expected " + expected + ", got " + actual;');
    lines.push('    log(bot, `Replay success/failure: ${reason}`);');
    lines.push('    return success;');
    lines.push('}');
    lines.push('');
    lines.push('async function replayAction(action, index) {');
    lines.push('    log(bot, `Parsed ACTION line: ${action.type}`);');
    lines.push('    appendPlayerIntentLine(action, index);');
    lines.push('    let attempted = false;');
    lines.push('    if (action.type === "use_bucket") {');
    lines.push('        const success = await useBucketRecorded(action, index);');
    lines.push('        return replayResult(action, index, success, success ? "success" : (action.replayFailureReason || actionFailureReason(action, "use_bucket failed after activateItem")));');
    lines.push('    }');
    lines.push('    if (action.type === "place_fluid" || action.type === "use_item_on_block") {');
    lines.push('        const success = await useUtilityItemRecorded(action, index);');
    lines.push('        return replayResult(action, index, success, success ? "success" : (action.replayFailureReason || actionFailureReason(action, `${action.type} exhausted all utility attempts`)));');
    lines.push('    }');
    lines.push('');
    lines.push('    const movement = await moveToRecordedPosition(action, normalMovementOptions());');
    lines.push('    logActionWorldState(action, index, "after normal movement", movement);');
    lines.push('    await setRecordedLook(action);');
    lines.push('    setRecordedSneak(action);');
    lines.push('    let equipped = false;');
    lines.push('    try {');
    lines.push('        equipped = await equipRecordedItem(action);');
    lines.push('    } catch (error) {');
    lines.push('        return replayResult(action, index, false, `${action.item} not equipped: ${error.message}`);');
    lines.push('    }');
    lines.push('    if (!equipped && action.item && action.item !== "unknown") {');
    lines.push('        return replayResult(action, index, false, `${action.item} not equipped`);');
    lines.push('    }');
    lines.push('');
    lines.push('    if (action.type === "break_block") {');
    lines.push('        attempted = await breakRecordedBlock(action, index);');
    lines.push('    } else if (action.type === "place_block") {');
    lines.push('        attempted = await clickRecordedBlockFace(action, index);');
    lines.push('    } else {');
    lines.push('        log(bot, `Replay failure: unsupported ACTION type ${action.type}`);');
    lines.push('        return replayResult(action, index, false, `unsupported ACTION type ${action.type}`);');
    lines.push('    }');
    lines.push('');
    lines.push('    const verified = attempted ? verifyExpectedResult(action) : false;');
    lines.push('    const success = Boolean(attempted && verified);');
    lines.push('    return replayResult(action, index, success, success ? "success" : actionFailureReason(action, `${action.type} failed`));');
    lines.push('}');
    lines.push('');
    lines.push('let replayAborted = false;');
    lines.push('for (let index = 0; index < ACTIONS.length; index++) {');
    lines.push('    if (REPLAY_OPTIONS.debugIndex === index) {');
    lines.push('        await debugReplayIndex(ACTIONS[index], index);');
    lines.push('        break;');
    lines.push('    }');
    lines.push('    let result;');
    lines.push('    try {');
    lines.push('        result = await replayAction(ACTIONS[index], index);');
    lines.push('    } catch (error) {');
    lines.push('        if (error instanceof ReplayAbortError) {');
    lines.push('            result = { success: false, reason: error.message, index, action: ACTIONS[index] };');
    lines.push('        } else {');
    lines.push('            throw error;');
    lines.push('        }');
    lines.push('    }');
    lines.push('    if (!result || !result.success) {');
    lines.push('        const failedResult = result || { success: false, reason: "replayAction returned no result", index, action: ACTIONS[index] };');
    lines.push('        if (REPLAY_OPTIONS.failStop) {');
    lines.push('            log(bot, `[REPLAY_ABORT] index=${index} final action failed after all attempts; stopping before next action`);');
    lines.push('            logReplayAbort(failedResult);');
    lines.push('            replayAborted = true;');
    lines.push('            break;');
    lines.push('        } else {');
    lines.push('            log(bot, `[REPLAY] action index ${index} failed after all attempts; continuing because failStop=false`);');
    lines.push('        }');
    lines.push('    }');
    lines.push('}');
    lines.push('if (typeof bot.setControlState === "function") {');
    lines.push('    bot.setControlState("sneak", false);');
    lines.push('}');
    if (label) {
        lines.push(`bot.chat(replayAborted ? "${label.replace(/"/g, '\\"')} replay aborted." : "${label.replace(/"/g, '\\"')} replay complete.");`);
    }
    lines.push('log(bot, replayAborted ? "Replay aborted." : "Replay complete.");');

    return lines.join('\n');
}

export function buildReplayFromLog(logFilePath, outputDir, overrides = {}) {
    const logContent = readFileSync(logFilePath, 'utf8');
    const actions = parseObservationLog(logContent);
    const failStop = parseReplayBooleanOption(overrides.failStop ?? overrides.fail_stop, false);

    if (actions.length === 0) {
        return { outputPath: null, code: '', actionCount: 0 };
    }

    const logBaseName = path.basename(logFilePath, '.txt');
    const label = logBaseName;
    const code = generateReplayCode(actions, label, { failStop });

    mkdirSync(outputDir, { recursive: true });
    const outputPath = path.join(outputDir, `replay_${logBaseName}.js`);
    writeFileSync(outputPath, code, 'utf8');

    return { outputPath, code, actionCount: actions.length };
}

export function buildRelativeTemplateFromLog(logFilePath, outputPath) {
    const logContent = readFileSync(logFilePath, 'utf8');
    const template = relatifyActionLog(logContent);
    const actionCount = template
        ? template.split('\n').filter((line) => line.trim().startsWith('ACTION')).length
        : 0;

    if (actionCount === 0) {
        return { outputPath: null, template: '', actionCount: 0 };
    }

    mkdirSync(path.dirname(outputPath), { recursive: true });
    writeFileSync(outputPath, `${template}\n`, 'utf8');
    return { outputPath, template, actionCount };
}

export function buildRotatifiedLogFromRelativeTemplate(logFilePath, outputPath, overrides = {}) {
    const logContent = readFileSync(logFilePath, 'utf8');
    const result = rotatifyRelativeActionLog(logContent, overrides);

    if (result.actionCount === 0) {
        return { outputPath: null, log: '', actionCount: 0, previewLines: [] };
    }

    mkdirSync(path.dirname(outputPath), { recursive: true });
    writeFileSync(outputPath, `${result.log}\n`, 'utf8');
    return { outputPath, ...result };
}

export function buildReplayFromRelativeLog(logFilePath, outputDir, overrides = {}) {
    const logContent = readFileSync(logFilePath, 'utf8');
    const { actions, rotationDebugLines } = absolutizeRelativeActionLogWithDebug(logContent, overrides);
    const debugIndex = parseDebugIndexOption(overrides.debugIndex ?? overrides.debug_index ?? overrides.debug ?? null);
    const strictUtilityMovement = parseReplayBooleanOption(overrides.strictUtilityMovement ?? overrides.strict_utility_movement, false);
    const activeDebug = parseReplayBooleanOption(overrides.activeDebug ?? overrides.active_debug, false);
    const failStop = parseReplayBooleanOption(overrides.failStop ?? overrides.fail_stop, false);
    const utilityMovementAbortThreshold = parseReplayNumberOption(
        overrides.utilityMovementAbortThreshold ?? overrides.maxUtilityPosError ?? overrides.utility_abort_threshold,
        0.45,
    );
    const utilityMovementWarningThreshold = parseReplayNumberOption(
        overrides.utilityMovementWarningThreshold ?? overrides.utilityWarningThreshold ?? overrides.utility_warning_threshold,
        0.45,
    );

    if (actions.length === 0) {
        return { outputPath: null, code: '', actionCount: 0 };
    }

    const logBaseName = path.basename(logFilePath, '.txt');
    const label = `${logBaseName}_relative`;
    const code = generateReplayCode(actions, label, {
        preludeLogs: rotationDebugLines,
        relativeReplay: true,
        strictUtilityMovement,
        utilityMovementAbortThreshold,
        utilityMovementWarningThreshold,
        debugIndex,
        activeDebug,
        failStop,
    });

    mkdirSync(outputDir, { recursive: true });
    const outputPath = path.join(outputDir, `replay_${label}.js`);
    writeFileSync(outputPath, code, 'utf8');

    return { outputPath, code, actionCount: actions.length };
}
