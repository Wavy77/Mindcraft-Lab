const MOD_PLACE_RE = /^you placed (.+?) at \[(-?\d+),\s*(-?\d+),\s*(-?\d+)\]!$/i;
const MOD_BREAK_RE = /^you broke (.+?) at \[(-?\d+),\s*(-?\d+),\s*(-?\d+)\]!$/i;
const MOD_USE_RE = /^you used (.+?) at \[(-?\d+),\s*(-?\d+),\s*(-?\d+)\]!$/i;
const MINECRAFT_CHAT_MARKER = '[CHAT]';
const STRUCTURED_ACTION_RE = /^(?:\[[^\]]+\]\s*)*(ACTION\s+(place_block|break_block|place_fluid|use_bucket|use_item_on_block)\b.*)$/;

const RAW_PLACE_RE = /^placed (.+?) @ \((-?\d+),\s*(-?\d+),\s*(-?\d+)\)\.?$/i;
const RAW_BREAK_RE = /^broke (.+?) @ \((-?\d+),\s*(-?\d+),\s*(-?\d+)\)\.?$/i;
const RAW_USE_RE = /^used (.+?) @ \((-?\d+),\s*(-?\d+),\s*(-?\d+)\)\.?$/i;

function toPosition(match, startIndex = 2) {
    return {
        x: parseInt(match[startIndex], 10),
        y: parseInt(match[startIndex + 1], 10),
        z: parseInt(match[startIndex + 2], 10),
    };
}

export function normalizeActionName(name) {
    return String(name ?? '')
        .trim()
        .toLowerCase()
        .replace(/&/g, ' and ')
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .replace(/_+/g, '_');
}

export function parseModActionChatMessage(message) {
    const trimmed = String(message ?? '').trim();
    if (!trimmed) {
        return null;
    }

    let match = trimmed.match(MOD_PLACE_RE);
    if (match) {
        return {
            type: 'place',
            block: normalizeActionName(match[1]),
            position: toPosition(match),
        };
    }

    match = trimmed.match(MOD_BREAK_RE);
    if (match) {
        return {
            type: 'break',
            block: normalizeActionName(match[1]),
            position: toPosition(match),
        };
    }

    match = trimmed.match(MOD_USE_RE);
    if (match) {
        return {
            type: 'use',
            item: normalizeActionName(match[1]),
            position: toPosition(match),
        };
    }

    return null;
}

export function parseNormalizedActionLogLine(line) {
    const trimmed = String(line ?? '').trim();
    if (!trimmed) {
        return null;
    }

    let match = trimmed.match(RAW_PLACE_RE);
    if (match) {
        return {
            type: 'place',
            block: normalizeActionName(match[1]),
            position: toPosition(match),
        };
    }

    match = trimmed.match(RAW_BREAK_RE);
    if (match) {
        return {
            type: 'break',
            block: normalizeActionName(match[1]),
            position: toPosition(match),
        };
    }

    match = trimmed.match(RAW_USE_RE);
    if (match) {
        return {
            type: 'use',
            item: normalizeActionName(match[1]),
            position: toPosition(match),
        };
    }

    return null;
}

export function formatNormalizedActionLogLine(action) {
    if (!action?.position) {
        return null;
    }

    const pos = `(${action.position.x},${action.position.y},${action.position.z})`;
    if (action.type === 'place' && action.block) {
        return `Placed ${normalizeActionName(action.block)} @ ${pos}`;
    }
    if (action.type === 'break' && action.block) {
        return `Broke ${normalizeActionName(action.block)} @ ${pos}`;
    }
    if (action.type === 'use' && action.item) {
        return `Used ${normalizeActionName(action.item)} @ ${pos}`;
    }
    return null;
}

export function normalizeActionChatToLogLine(message) {
    const action = parseModActionChatMessage(message);
    return action ? formatNormalizedActionLogLine(action) : null;
}

export function extractBlockActionChatMessage(message) {
    const trimmed = String(message ?? '').trim();
    const action = parseModActionChatMessage(trimmed);
    if (!action || (action.type !== 'place' && action.type !== 'break')) {
        return null;
    }
    return trimmed;
}

export function extractMinecraftSystemChatMessage(line) {
    const text = String(line ?? '').trim();
    if (!text) {
        return null;
    }

    const markerIndex = text.lastIndexOf(MINECRAFT_CHAT_MARKER);
    if (markerIndex === -1) {
        return null;
    }

    const message = text.slice(markerIndex + MINECRAFT_CHAT_MARKER.length).trim();
    return message || null;
}

export function extractStructuredActionLine(message) {
    const trimmed = String(message ?? '').trim();
    if (!trimmed) {
        return null;
    }

    const match = trimmed.match(STRUCTURED_ACTION_RE)
        || trimmed.match(/:\s*(ACTION\s+(place_block|break_block|place_fluid|use_bucket|use_item_on_block)\b.*)$/);
    return match ? match[1].trim() : null;
}

export function extractMinecraftClientStructuredActionLine(line) {
    const message = extractMinecraftSystemChatMessage(line);
    return extractStructuredActionLine(message || line);
}

export function normalizeMinecraftClientLogLineToActionLogLine(line) {
    const message = extractMinecraftSystemChatMessage(line);
    return message ? normalizeActionChatToLogLine(message) : null;
}

export function extractMinecraftClientBlockActionChatMessage(line) {
    const message = extractMinecraftSystemChatMessage(line);
    return message ? extractBlockActionChatMessage(message) : null;
}

export function isNormalizedActionLogLine(line) {
    return parseNormalizedActionLogLine(line) !== null;
}
