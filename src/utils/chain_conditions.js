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

export const LOG_FAMILY_NAMES = Object.freeze([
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
]);

export const PLANK_FAMILY_NAMES = Object.freeze([
    'oak_planks',
    'spruce_planks',
    'birch_planks',
    'jungle_planks',
    'acacia_planks',
    'dark_oak_planks',
    'mangrove_planks',
    'cherry_planks',
    'crimson_planks',
    'warped_planks',
]);

export function normalizeChainItemName(text = '') {
    const normalized = String(text || '')
        .toLowerCase()
        .replace(/^minecraft:/, '')
        .replace(/[^a-z0-9_ ]/g, ' ')
        .trim()
        .replace(/\s+/g, '_');
    if (normalized === 'logs' || normalized === 'any_log' || normalized === 'any_logs') {
        return 'log';
    }
    return normalized;
}

export function getCollectVerifyItem(blockToBreak = '') {
    const normalized = normalizeChainItemName(blockToBreak);
    if (normalized === 'log') {
        return 'log';
    }
    return COLLECT_BLOCK_DROP_OVERRIDES[normalized] || normalized;
}

export function isLogFamilyName(itemName = '') {
    const normalized = normalizeChainItemName(itemName);
    return normalized === 'log' || LOG_FAMILY_NAMES.includes(normalized);
}

export function isPlankFamilyName(itemName = '') {
    const normalized = normalizeChainItemName(itemName);
    return normalized === 'planks' || PLANK_FAMILY_NAMES.includes(normalized);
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
            commandTemplate: '',
            blockToBreak: '',
            verifyItem: '',
            outputFamily: '',
            bindingKey: '',
        };
    }

    const executableCommands = input?.executable_commands || input?.executableCommands || [];
    return {
        command: input?.raw_command || input?.rawCommand || executableCommands[0] || '',
        label: input?.label || input?.name || '',
        successMode: input?.success_mode || input?.successMode || null,
        commandTemplate: input?.command_template || input?.commandTemplate || '',
        blockToBreak: input?.block_to_break || input?.blockToBreak || '',
        verifyItem: input?.verify_item || input?.verifyItem || '',
        outputFamily: input?.output_family || input?.outputFamily || '',
        bindingKey: input?.binding_key || input?.bindingKey || '',
    };
}

function buildCollectMacro(blockToBreak, targetCount, successMode = 'gain', options = {}) {
    if (!blockToBreak || !Number.isFinite(targetCount) || targetCount < 1) {
        return null;
    }

    const verifyItem = options.verifyItem || getCollectVerifyItem(blockToBreak);
    const genericLogFamily = normalizeChainItemName(blockToBreak) === 'log' || options.outputFamily === 'logs';
    const displayItem = genericLogFamily ? 'logs' : verifyItem;
    const pureActionCommand = options.pureActionCommand || `!collectBlocks("${blockToBreak}", 1)`;
    const commandTemplate = options.commandTemplate || (pureActionCommand.includes('{{') ? pureActionCommand : '');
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
        pureActionCommand,
        pure_command: pureActionCommand,
        commandTemplate,
        command_template: commandTemplate,
        bindingKey: options.bindingKey || '',
        binding_key: options.bindingKey || '',
        outputFamily: options.outputFamily || (genericLogFamily ? 'logs' : ''),
        output_family: options.outputFamily || (genericLogFamily ? 'logs' : ''),
        numericalLabel: String(targetCount),
        verifierLabel: `inventory ${displayItem} increased`,
        successCondition: successMode === 'total'
            ? `inventory ${displayItem} count is at least ${targetCount}`
            : `inventory ${displayItem} gained >= ${targetCount}`,
        repeatCondition: 'inventory progress increased but target is not reached',
        repairCondition: `searchForBlock("${blockToBreak}") again, reposition, then retry collect x1`,
        failCondition: 'max attempts, no-progress attempts, or repair attempts exceeded',
    };
}

export function parseCollectMacroNode(input) {
    const { command, label, successMode, commandTemplate, blockToBreak, verifyItem, outputFamily, bindingKey } = normalizeNodeInput(input);
    const explicitSuccessMode = successMode === 'total' ? 'total' : 'gain';
    const parsed = parseChainCommand(command);
    if (parsed?.commandName === '!collectBlocks') {
        const rawItem = String(parsed.args[0] || '');
        const isSelectedLogTemplate = rawItem.includes('{{selected_log_type}}') || command.includes('{{selected_log_type}}');
        const item = isSelectedLogTemplate
            ? 'log'
            : normalizeChainItemName(blockToBreak || rawItem);
        const targetCount = Number.parseInt(parsed.args[1] || 1, 10);
        const pureActionCommand = isSelectedLogTemplate
            ? '!collectBlocks("{{selected_log_type}}", 1)'
            : `!collectBlocks("${item}", 1)`;
        return buildCollectMacro(item, targetCount, explicitSuccessMode, {
            verifyItem: normalizeChainItemName(verifyItem || (isSelectedLogTemplate ? 'log' : '')),
            outputFamily: outputFamily || (isSelectedLogTemplate ? 'logs' : ''),
            bindingKey: bindingKey || (isSelectedLogTemplate ? 'selected_log_type' : ''),
            commandTemplate: commandTemplate || (command.includes('{{') ? command : ''),
            pureActionCommand,
        });
    }

    const normalizedLabel = String(label || '')
        .toLowerCase()
        .replace(/\s+/g, ' ')
        .trim();

    let match = normalizedLabel.match(/^collect ([a-z0-9_ ]+?)(?: x\s*(\d+))$/);
    if (match) {
        const item = normalizeChainItemName(blockToBreak || match[1]);
        const rawItem = normalizeChainItemName(match[1]);
        const isGenericLogFamily = item === 'log' || rawItem === 'log';
        return buildCollectMacro(
            isGenericLogFamily ? 'log' : item,
            Number.parseInt(match[2], 10),
            explicitSuccessMode,
            {
                verifyItem: normalizeChainItemName(verifyItem || (isGenericLogFamily ? 'log' : '')),
                outputFamily: outputFamily || (isGenericLogFamily ? 'logs' : ''),
                bindingKey: bindingKey || '',
                commandTemplate,
            },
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

function buildCraftMacro(item, targetCount, options = {}) {
    if (!item || !Number.isFinite(targetCount) || targetCount < 1) {
        return null;
    }

    const genericPlankFamily = normalizeChainItemName(item) === 'planks' || options.outputFamily === 'planks';
    const command = options.command || `!craftRecipe("${item}", ${targetCount})`;
    const displayItem = genericPlankFamily ? 'planks' : item;
    return {
        type: 'craft',
        item,
        targetCount,
        command,
        commandTemplate: options.commandTemplate || (command.includes('{{') ? command : ''),
        command_template: options.commandTemplate || (command.includes('{{') ? command : ''),
        bindingKey: options.bindingKey || '',
        binding_key: options.bindingKey || '',
        outputFamily: options.outputFamily || (genericPlankFamily ? 'planks' : ''),
        output_family: options.outputFamily || (genericPlankFamily ? 'planks' : ''),
        successCondition: `inventory ${displayItem} increased by ${targetCount} or contains at least ${targetCount}`,
        repairCondition: 'repair missing craft ingredients when a subgoal is available',
        failCondition: 'inventory target is not verified after allowed attempts or no repair path exists',
    };
}

export function parseCraftMacroNode(input) {
    const { command, label, commandTemplate, outputFamily, bindingKey } = normalizeNodeInput(input);
    const parsed = parseChainCommand(command);
    if (parsed?.commandName === '!craftRecipe') {
        const rawItem = String(parsed.args[0] || '');
        const isSelectedPlankTemplate = rawItem.includes('{{selected_plank_type}}') || command.includes('{{selected_plank_type}}');
        const item = isSelectedPlankTemplate ? 'planks' : normalizeChainItemName(parsed.args[0]);
        const targetCount = Number.parseInt(parsed.args[1] || 1, 10);
        return buildCraftMacro(item, targetCount, {
            command,
            commandTemplate: commandTemplate || (command.includes('{{') ? command : ''),
            outputFamily: outputFamily || (isSelectedPlankTemplate ? 'planks' : ''),
            bindingKey: bindingKey || (isSelectedPlankTemplate ? 'selected_plank_type' : ''),
        });
    }

    const normalizedLabel = String(label || '')
        .toLowerCase()
        .replace(/\s+/g, ' ')
        .trim();
    const match = normalizedLabel.match(/^craft ([a-z0-9_ ]+?)(?: x\s*(\d+))$/);
    if (!match) {
        return null;
    }

    const item = normalizeChainItemName(match[1]);
    return buildCraftMacro(
        item,
        Number.parseInt(match[2], 10),
        {
            commandTemplate,
            outputFamily: outputFamily || (item === 'planks' ? 'planks' : ''),
            bindingKey,
        },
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
