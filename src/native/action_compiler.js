const SUPPORTED_ACTIONS = new Set([
    'break_block', 'place_block', 'place_fluid', 'use_bucket',
    'use_item_on_block', 'move', 'jump_to', 'assert_block',
    'assert_inventory',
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
            id: `line_${String(lineNumber).padStart(3, '0')}`,
            index: actions.length,
            source_line: lineNumber,
            source_text: line,
            type: parts[1],
            fields,
            condition,
            pin: pendingPin,
            success_edge: null,
            failure_edge: 'failure',
        });
        pendingPin = null;
    }
    for (let index = 0; index < actions.length; index++) {
        actions[index].success_edge = actions[index + 1]?.id ?? 'complete';
        const recovery = actions[index + 1];
        if (
            actions[index].type === 'break_block'
            && recovery?.condition?.type === 'block'
            && recovery.condition.value === 'cobblestone'
            && sameCoord(actions[index].fields.result_coord, recovery.condition.coord)
        ) {
            actions[index].failure_edge = {
                when: recovery.condition,
                target: recovery.id,
                otherwise: 'failure',
            };
        }
    }
    return {
        schema: 'motor_program_v1',
        fail_stop: options.failStop ?? true,
        actions,
        semantic_markers: markers,
    };
}

function sameCoord(left, right) {
    return Boolean(left && right)
        && Number(left.x) === Number(right.x)
        && Number(left.y) === Number(right.y)
        && Number(left.z) === Number(right.z);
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
