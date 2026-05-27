export const CHAIN_NODE_STATES = Object.freeze({
    SUCCESS: 'SUCCESS',
    REPEAT: 'REPEAT',
    REPAIR: 'REPAIR',
    REQUIRES_ACTION: 'REQUIRES_ACTION',
    FAIL: 'FAIL',
});

export const DEFAULT_CHAIN_THRESHOLDS = Object.freeze({
    maxNoProgressAttempts: 3,
    maxRepairAttempts: 3,
});

export const COLLECT_BLOCK_DROP_OVERRIDES = Object.freeze({
    stone: 'cobblestone',
    iron_ore: 'raw_iron',
    deepslate_iron_ore: 'raw_iron',
});

export function normalizeChainItemName(text = '') {
    return String(text || '')
        .toLowerCase()
        .replace(/^minecraft:/, '')
        .replace(/[^a-z0-9_ ]/g, ' ')
        .trim()
        .replace(/\s+/g, '_');
}

export function getCollectVerifyItem(blockToBreak = '') {
    const normalized = normalizeChainItemName(blockToBreak);
    return COLLECT_BLOCK_DROP_OVERRIDES[normalized] || normalized;
}

export function parseChainCommand(command = '') {
    const raw = String(command || '').trim();
    const match = raw.match(/^!([A-Za-z0-9_]+)(?:\((.*)\))?$/);
    if (!match) {
        return null;
    }

    const args = [];
    const matcher = /"([^"]*)"|(-?\d+(?:\.\d+)?)|(true|false)/g;
    let argMatch = matcher.exec(match[2] || '');
    while (argMatch) {
        if (argMatch[1] != null) {
            args.push(argMatch[1]);
        }
        else if (argMatch[2] != null) {
            args.push(Number(argMatch[2]));
        }
        else if (argMatch[3] != null) {
            args.push(argMatch[3] === 'true');
        }
        argMatch = matcher.exec(match[2] || '');
    }

    return {
        commandName: `!${match[1]}`,
        action: match[1],
        args,
        raw,
    };
}

function normalizeNodeInput(input) {
    if (typeof input === 'string') {
        return {
            command: input,
            label: input,
        };
    }

    const executableCommands = input?.executable_commands || input?.executableCommands || [];
    return {
        command: input?.raw_command || input?.rawCommand || executableCommands[0] || '',
        label: input?.label || input?.name || '',
        successMode: input?.success_mode || input?.successMode || null,
    };
}

function buildCollectMacro(blockToBreak, targetCount, successMode = 'gain') {
    if (!blockToBreak || !Number.isFinite(targetCount) || targetCount < 1) {
        return null;
    }

    const verifyItem = getCollectVerifyItem(blockToBreak);
    return {
        type: 'collect',
        item: blockToBreak,
        blockToBreak,
        block_to_break: blockToBreak,
        verifyItem,
        verify_item: verifyItem,
        inventoryItemToVerify: verifyItem,
        targetCount,
        target_count: targetCount,
        successMode,
        pureActionCommand: `!collectBlocks("${blockToBreak}", 1)`,
        pure_command: `!collectBlocks("${blockToBreak}", 1)`,
        numericalLabel: String(targetCount),
        verifierLabel: `inventory ${verifyItem} increased`,
        successCondition: successMode === 'total'
            ? `inventory ${verifyItem} count is at least ${targetCount}`
            : `inventory ${verifyItem} gained >= ${targetCount}`,
        repeatCondition: 'inventory progress increased but target is not reached',
        repairCondition: `searchForBlock("${blockToBreak}") again, reposition, then retry collect x1`,
        failCondition: 'max attempts, no-progress attempts, or repair attempts exceeded',
    };
}

export function parseCollectMacroNode(input) {
    const { command, label, successMode } = normalizeNodeInput(input);
    const explicitSuccessMode = successMode === 'total' ? 'total' : 'gain';
    const parsed = parseChainCommand(command);
    if (parsed?.commandName === '!collectBlocks') {
        const item = normalizeChainItemName(parsed.args[0]);
        const targetCount = Number.parseInt(parsed.args[1] || 1, 10);
        return buildCollectMacro(item, targetCount, explicitSuccessMode);
    }

    const normalizedLabel = String(label || '')
        .toLowerCase()
        .replace(/\s+/g, ' ')
        .trim();

    let match = normalizedLabel.match(/^collect ([a-z0-9_ ]+?)(?: x\s*(\d+))$/);
    if (match) {
        return buildCollectMacro(
            normalizeChainItemName(match[1]),
            Number.parseInt(match[2], 10),
            explicitSuccessMode,
        );
    }

    match = normalizedLabel.match(/^have(?: at least)?\s+(\d+)\s+([a-z0-9_ ]+)$/);
    if (match) {
        return buildCollectMacro(
            normalizeChainItemName(match[2]),
            Number.parseInt(match[1], 10),
            'total',
        );
    }

    match = normalizedLabel.match(/^have(?: at least)?\s+([a-z0-9_ ]+?)\s+x\s*(\d+)$/);
    if (match) {
        return buildCollectMacro(
            normalizeChainItemName(match[1]),
            Number.parseInt(match[2], 10),
            'total',
        );
    }

    return null;
}

function buildCraftMacro(item, targetCount) {
    if (!item || !Number.isFinite(targetCount) || targetCount < 1) {
        return null;
    }

    return {
        type: 'craft',
        item,
        targetCount,
        command: `!craftRecipe("${item}", ${targetCount})`,
        successCondition: `inventory ${item} increased by ${targetCount} or contains at least ${targetCount}`,
        repairCondition: 'repair missing craft ingredients when a subgoal is available',
        failCondition: 'inventory target is not verified after allowed attempts or no repair path exists',
    };
}

export function parseCraftMacroNode(input) {
    const { command, label } = normalizeNodeInput(input);
    const parsed = parseChainCommand(command);
    if (parsed?.commandName === '!craftRecipe') {
        const item = normalizeChainItemName(parsed.args[0]);
        const targetCount = Number.parseInt(parsed.args[1] || 1, 10);
        return buildCraftMacro(item, targetCount);
    }

    const normalizedLabel = String(label || '')
        .toLowerCase()
        .replace(/\s+/g, ' ')
        .trim();
    const match = normalizedLabel.match(/^craft ([a-z0-9_ ]+?)(?: x\s*(\d+))$/);
    if (!match) {
        return null;
    }

    return buildCraftMacro(
        normalizeChainItemName(match[1]),
        Number.parseInt(match[2], 10),
    );
}

export function chainThresholdsForTarget(targetCount) {
    const normalizedTarget = Math.max(1, Number.parseInt(targetCount || 1, 10));
    return {
        maxAttempts: normalizedTarget * 4,
        maxNoProgressAttempts: DEFAULT_CHAIN_THRESHOLDS.maxNoProgressAttempts,
        maxRepairAttempts: DEFAULT_CHAIN_THRESHOLDS.maxRepairAttempts,
    };
}

export function isRecoverableCollectFeedback(feedback = '') {
    const normalized = String(feedback || '').toLowerCase();
    return [
        'timeout',
        'timed out',
        'pathfinding stopped',
        'path not found',
        'no reachable',
        'no route',
        'not nearby',
        'no ',
        'gone',
        'aborted',
        'stuck',
        'digging',
        'could not collect',
        'failed to collect',
    ].some((pattern) => normalized.includes(pattern));
}

export function parseMissingRequirements(feedback = '') {
    const text = String(feedback || '').replaceAll('minecraft:', '');
    const marker = /it\s+requires\s*:/i.exec(text);
    if (!marker) {
        return [];
    }

    const afterMarker = text.slice(marker.index + marker[0].length);
    const endIndex = afterMarker.search(/[.|\n]/);
    const requirementText = endIndex >= 0 ? afterMarker.slice(0, endIndex) : afterMarker;
    const requirements = [];
    const matcher = /\b([a-zA-Z0-9_]+)\s*:\s*(\d+)\b/g;
    let match = matcher.exec(requirementText);
    while (match) {
        requirements.push({
            item: normalizeChainItemName(match[1]),
            count: Number.parseInt(match[2], 10),
        });
        match = matcher.exec(requirementText);
    }
    return requirements.filter(requirement => requirement.item && Number.isFinite(requirement.count) && requirement.count > 0);
}

export function extractMissingCraftItem(feedback = '') {
    return parseMissingRequirements(feedback)[0]?.item || null;
}
