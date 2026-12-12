import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';

const PORTAL_ROTATIONS = new Set([0, 90, 180, 270]);
const COORD_FIELD_RE = /\b(result_coord|clicked_block|player_pos|standing_on)=\[\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*\]/g;
const RESULT_COORD_RE = /\bresult_coord=\[\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*\]/;

// These are the same eleven clearances used by the legacy portal chain. They
// are relative to portal Action 1's pinned result coordinate at rotation zero.
export const PORTAL_AIR_CLEARANCE_COORDS = Object.freeze([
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

function normalizeRotation(value) {
    const normalized = ((Number(value) % 360) + 360) % 360;
    if (!PORTAL_ROTATIONS.has(normalized)) {
        throw new Error('portal rotation must be one of 0, 90, 180, or 270');
    }
    return normalized;
}

function numericCoord(value, label) {
    const coord = Array.isArray(value)
        ? { x: value[0], y: value[1], z: value[2] }
        : value;
    if (!coord || [coord.x, coord.y, coord.z].some((part) => !Number.isFinite(Number(part)))) {
        throw new Error(`${label} must contain numeric x, y, z coordinates`);
    }
    return { x: Number(coord.x), y: Number(coord.y), z: Number(coord.z) };
}

function formatNumber(value) {
    if (Number.isInteger(value)) return String(value);
    return Number(value.toFixed(6)).toFixed(6);
}

function formatCoord(coord) {
    return `[${formatNumber(coord.x)},${formatNumber(coord.y)},${formatNumber(coord.z)}]`;
}

function parseResultCoord(line) {
    const match = String(line).match(RESULT_COORD_RE);
    if (!match) return null;
    return { x: Number(match[1]), y: Number(match[2]), z: Number(match[3]) };
}

function translateActionLine(line, delta) {
    return String(line).replace(COORD_FIELD_RE, (_, field, x, y, z) => (
        `${field}=${formatCoord({
            x: Number(x) + delta.x,
            y: Number(y) + delta.y,
            z: Number(z) + delta.z,
        })}`
    ));
}

function rotateOffset([x, y, z], rotation) {
    switch (rotation) {
        case 0: return { x, y, z };
        case 90: return { x: -z, y, z: x };
        case 180: return { x: -x, y, z: -z };
        case 270: return { x: z, y, z: -x };
        default: throw new Error(`unsupported portal rotation ${rotation}`);
    }
}

function absoluteOffset(anchor, offset, rotation) {
    const rotated = rotateOffset(offset, rotation);
    return {
        x: anchor.x + rotated.x,
        y: anchor.y + rotated.y,
        z: anchor.z + rotated.z,
    };
}

// Canonical portal frame: +right = local +Z, +up = +Y, +away = -X
// (behind the recorded scaffold at X=-1). Rotate with the pinned template, not player yaw.
export function portalPinCoordinate(anchor, rotation, [right, up, away]) {
    return absoluteOffset(numericCoord(anchor, 'portal pin'), [-away, up, right], normalizeRotation(rotation));
}

function clearanceLine(coord) {
    const text = formatCoord(coord);
    return `IF coord=${text} isn't block=air ACTION break_block with_tool=pickaxe item=pickaxe verification=exact_air result_block=air result_coord=${text} clicked_block=${text}`;
}

function actionThreeSolidRepair(anchor, block) {
    const text = formatCoord(anchor);
    return `IF coord=${text} is block=${block} ACTION break_block with_tool=pickaxe item=pickaxe result_block=air result_coord=${text} clicked_block=${text} clicked_face=up`;
}

function actionThreeWaterAssertion(anchor) {
    const text = formatCoord(anchor);
    return `ACTION assert_block block=water timeout_ms=450 result_coord=${text}`;
}

function requireSafeBasename(fileName, label) {
    const value = String(fileName || '');
    if (!value || path.basename(value) !== value || value === '.' || value === '..') {
        throw new Error(`${label} must be a filename without directory traversal`);
    }
    return value;
}

export function buildPortalActionLog(templateText, options = {}) {
    const anchor = numericCoord(options.anchor, 'portal anchor');
    const rotation = normalizeRotation(options.rotation ?? 0);
    const sourceActions = String(templateText)
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line.startsWith('ACTION '));
    if (sourceActions.length === 0) throw new Error('portal rotation template contains no ACTION lines');
    const templatePin = parseResultCoord(sourceActions[0]);
    if (!templatePin) throw new Error('portal rotation template first ACTION has no result_coord pin');
    const delta = {
        x: anchor.x - templatePin.x,
        y: anchor.y - templatePin.y,
        z: anchor.z - templatePin.z,
    };
    const translated = sourceActions.map((line) => translateActionLine(line, delta));
    // The final ignition action has a causal native postcondition. Historical
    // result_block=unknown was only an observation and would otherwise time out.
    translated[translated.length - 1] = translated[translated.length - 1]
        .replace(/\bresult_block=unknown\b/, 'result_block=nether_portal');

    const clearance = PORTAL_AIR_CLEARANCE_COORDS.map((offset) => (
        clearanceLine(absoluteOffset(anchor, offset, rotation))
    ));
    const outputLines = [
        ...clearance,
        ...translated.slice(0, 3),
        actionThreeSolidRepair(anchor, 'cobblestone'),
        actionThreeSolidRepair(anchor, 'stone'),
        actionThreeWaterAssertion(anchor),
        ...translated.slice(3),
    ];
    return {
        log: `${outputLines.join('\n')}\n`,
        lines: outputLines,
        actionCount: outputLines.length,
        sourceActionCount: sourceActions.length,
        anchor,
        rotation,
        actionThreeLine: clearance.length + 3,
        actionThreeRepairLine: clearance.length + 4,
        actionThreeStoneRepairLine: clearance.length + 5,
        actionThreeWaterAssertionLine: clearance.length + 6,
    };
}

export async function generatePortalActionLog(options = {}) {
    const rootDir = path.resolve(options.rootDir ?? process.cwd());
    const agentName = String(options.agentName ?? 'andy');
    const functionalDir = path.join(rootDir, 'bots', agentName, 'functional logs');
    const rotation = normalizeRotation(options.rotation ?? 0);
    const templatePrefix = requireSafeBasename(options.templatePrefix ?? 'portal_rot', 'portal template prefix');
    const outputFile = requireSafeBasename(options.outputFile ?? 'portal_native_replay.txt', 'portal output file');
    const templatePath = path.join(functionalDir, `${templatePrefix}${rotation}.txt`);
    const outputPath = path.join(functionalDir, outputFile);
    const built = buildPortalActionLog(await readFile(templatePath, 'utf8'), {
        anchor: options.anchor,
        rotation,
    });
    await mkdir(functionalDir, { recursive: true });
    await writeFile(outputPath, built.log, 'utf8');
    return { ...built, templatePath, outputPath };
}

export const portalActionLogInternals = {
    normalizeRotation,
    parseResultCoord,
    rotateOffset,
    translateActionLine,
};
