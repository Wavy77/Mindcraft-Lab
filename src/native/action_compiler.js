const SUPPORTED_ACTIONS = new Set([
    'break_block', 'place_block', 'place_fluid', 'use_bucket',
    'use_item_on_block', 'move', 'jump_to',
]);
const FIELD_RE = /([A-Za-z_][A-Za-z0-9_]*)=(\[[^\]]*\]|"[^"]*"|'[^']*'|[^\s]+)/g;

function parseScalar(value) {
    if (value === undefined) return undefined;
    const trimmed = value.replace(/^(['"])(.*)\1$/, '$2');
    const coord = trimmed.match(/^\[\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*\]$/);
    if (coord) return { x: Number(coord[1]), y: Number(coord[2]), z: Number(coord[3]) };
    if (trimmed === 'true') return true;
    if (trimmed === 'false') return false;
    if (/^-?\d+(?:\.\d+)?$/.test(trimmed)) return Number(trimmed);
    return trimmed;
}

export function compileActionLines(text, options = {}) {
    const actions = [];
    const markers = [];
    let pendingPin = null;
    for (const [zeroIndex, source] of String(text).split(/\r?\n/).entries()) {
        const lineNumber = zeroIndex + 1;
        const line = source.trim();
        if (!line) continue;
        if (line.startsWith('PIN ')) {
            pendingPin = parseFields(line.slice(4));
            markers.push({ line: lineNumber, raw: line, type: 'pin' });
            continue;
        }
        let condition = null;
        let actionText = null;
        const conditional = line.match(/^IF\s+(.+?)\s+ACTION\s+(.+)$/);
        if (conditional) {
            condition = parseCondition(conditional[1]);
            actionText = conditional[2];
        } else {
            const ordinary = line.match(/^(?:CONDITIONAL\s+)?ACTION\s+(.+)$/);
            if (ordinary) actionText = ordinary[1];
        }
        if (!actionText) continue;
        const parts = actionText.match(/^(?:PIN\s+)?(\S+)(?:\s+(.*))?$/);
        if (!parts || !SUPPORTED_ACTIONS.has(parts[1])) {
            throw new Error(`unsupported ACTION at line ${lineNumber}: ${line}`);
        }
        const fields = parseFields(parts[2] ?? '');
        actions.push({
            index: actions.length,
            source_line: lineNumber,
            source_text: line,
            type: parts[1],
            fields,
            condition,
            pin: pendingPin,
        });
        pendingPin = null;
    }
    return {
        schema: 'motor_program_v1',
        fail_stop: options.failStop ?? true,
        actions,
        semantic_markers: markers,
    };
}

function parseFields(text) {
    const result = {};
    for (const match of text.matchAll(FIELD_RE)) result[match[1]] = parseScalar(match[2]);
    return result;
}

function parseCondition(text) {
    const block = text.match(/^coord=(\[[^\]]+\])\s+(is|isn't|is_not|isnt)\s+block=([^\s]+)$/i);
    if (block) {
        return {
            type: 'block',
            coord: parseScalar(block[1]),
            negated: block[2].toLowerCase() !== 'is',
            value: parseScalar(block[3]),
            raw: text,
        };
    }
    const item = text.match(/^player\s+(has|doesn't have|doesnt have|lacks)\s+item=([^\s]+)$/i);
    if (item) {
        return {
            type: 'item',
            negated: item[1].toLowerCase() !== 'has',
            value: parseScalar(item[2]),
            raw: text,
        };
    }
    throw new Error(`unsupported ACTION condition: ${text}`);
}
