import { createHash } from 'crypto';
import { expandNativeProcedures, projectNativeCompositions } from '../native/procedural_chains.js';
import { projectSignalGraph } from '../native/signal_graph.js';
import { projectNativePortalReplay } from '../native/portal_chain_projection.js';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'fs';
import path from 'path';
import {
    buildActionSemanticConcepts,
    buildInstructionSemanticConcepts,
    extractSemanticTargetItem,
    getSemanticConceptMeta,
    isSemanticConceptId,
    labelForSemanticConcept,
} from '../utils/memory_semantics.js';
import {
    parseChainCommand,
    parseCollectMacroNode,
    parseCraftMacroNode,
} from '../utils/chain_conditions.js';

function safeReadJson(filePath, fallback = null) {
    if (!existsSync(filePath)) {
        return fallback;
    }

    try {
        return JSON.parse(readFileSync(filePath, 'utf8'));
    } catch (error) {
        console.warn(`Failed to parse memory snapshot file ${filePath}:`, error.message);
        return fallback;
    }
}

function uniq(values) {
    return [...new Set(values.filter(Boolean))];
}

function uniqObjects(values) {
    const seen = new Set();
    return values.filter((value) => {
        if (!value) {
            return false;
        }
        const key = JSON.stringify(value);
        if (seen.has(key)) {
            return false;
        }
        seen.add(key);
        return true;
    });
}

const VISUAL_LINK_THRESHOLD = 0.5;
const MAX_VISUAL_LINKS_PER_NODE = 3;
const STM_CRAFTING_TABLE_CHAIN_ID = 'stm-retrieve-crafting-table-location-v1';
const STM_CRAFTING_TABLE_INSTRUCTION = 'retrieve crafting table location';
const CRAFTING_TABLE_CHAIN_ID = 'task-crafting-table-v1';
const CRAFTING_TABLE_INSTRUCTION = 'craft crafting table';
const CRAFTING_TABLE_FAILURE_NODE_KEY = 'crafting-node-failure-v1';
const CRAFTING_TABLE_REQUIRED_ITEMS = new Set([
    'barrel',
    'blast_furnace',
    'bow',
    'brewing_stand',
    'bucket',
    'chest',
    'crossbow',
    'dispenser',
    'dropper',
    'enchanting_table',
    'furnace',
    'hopper',
    'shield',
    'smoker',
    'stonecutter',
]);

function slugifyFileName(text) {
    return String(text || 'graph')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        || 'graph';
}

function slugifyNodeKey(text) {
    return String(text || 'node')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '')
        || 'node';
}

function normalizeChainOrigin(value) {
    const origin = String(value || 'human').trim().toLowerCase();
    return origin === 'codex' ? 'codex' : 'human';
}

function addNodeOrigin(node, origin) {
    if (!node) {
        return;
    }
    node.origins = uniq([...(node.origins || []), normalizeChainOrigin(origin)]);
    node.origin = node.origins.join('|');
}

function graphEditPath(agentDir) {
    return path.join(agentDir, 'memory_graph_edits.json');
}

function canonicalVisualCommandNodeId(agentName, command = '') {
    const parsed = parseChainCommand(command);
    if (!parsed || parsed.commandName === '!runChain') {
        return null;
    }
    const key = JSON.stringify({ command: parsed.commandName, args: parsed.args });
    return `agent:${agentName}:canonical-command:${createHash('sha1').update(key).digest('hex').slice(0, 12)}`;
}

function emptyGraphEdits() {
    return {
        version: 1,
        updated_at: null,
        nodes: {},
        deleted_nodes: [],
        edges: {},
        deleted_edges: [],
        chunks: [],
    };
}

function readGraphEdits(agentDir) {
    return {
        ...emptyGraphEdits(),
        ...(safeReadJson(graphEditPath(agentDir), {}) || {}),
    };
}

function writeGraphEdits(agentDir, edits) {
    mkdirSync(agentDir, { recursive: true });
    const next = {
        ...emptyGraphEdits(),
        ...(edits || {}),
        updated_at: new Date().toISOString(),
    };
    writeFileSync(graphEditPath(agentDir), JSON.stringify(next, null, 2), 'utf8');
    return next;
}

function average(values) {
    if (!values.length) {
        return 0;
    }
    return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function humanizeToken(value) {
    if (typeof value !== 'string') {
        return value;
    }

    return value
        .replace(/^minecraft:/, '')
        .replaceAll('<current_sender>', 'current requester')
        .replaceAll('_', ' ')
        .trim();
}

function escapeXml(value) {
    return String(value ?? '')
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&apos;');
}

function appendWeightedToken(tokenMap, token, weight = 1) {
    if (!token) {
        return;
    }
    tokenMap.set(token, (tokenMap.get(token) || 0) + weight);
}

function addSplitTokens(tokenMap, value, weight = 1, prefix = 'term') {
    const tokens = String(value || '')
        .toLowerCase()
        .replaceAll('<current_sender>', 'requester')
        .replaceAll('_', ' ')
        .match(/[a-z0-9]+/g) || [];

    tokens.forEach((token) => appendWeightedToken(tokenMap, `${prefix}:${token}`, weight));
    return tokens;
}

function addItemTokens(tokenMap, value, baseWeight = 1.6) {
    const normalized = String(value || '')
        .toLowerCase()
        .replace(/^minecraft:/, '')
        .trim();
    if (!normalized) {
        return;
    }

    appendWeightedToken(tokenMap, `item:${normalized}`, baseWeight);
    const parts = normalized.split('_').filter(Boolean);
    parts.forEach((part) => appendWeightedToken(tokenMap, `term:${part}`, baseWeight * 0.45));

    if (parts.length > 1) {
        appendWeightedToken(tokenMap, `material:${parts[0]}`, baseWeight * 0.55);
        appendWeightedToken(tokenMap, `family:${parts[parts.length - 1]}`, baseWeight * 0.65);
    }
}

function buildNodeTokenEmbedding(node) {
    const tokenMap = new Map();
    appendWeightedToken(tokenMap, `type:${node.type || 'memory-unit'}`, 0.2);
    appendWeightedToken(tokenMap, `category:${node.category || node.type || 'memory'}`, 1.1);
    addSplitTokens(tokenMap, node.label, 0.55);
    addSplitTokens(tokenMap, node.detail, 0.16);
    (node.semanticConnections || []).forEach((connectionId) => {
        const normalized = String(connectionId || '').toLowerCase().trim();
        if (!normalized) {
            return;
        }
        appendWeightedToken(tokenMap, `semantic:${normalized}`, 1.7);
        const [group, value] = normalized.split(':');
        if (group) {
            appendWeightedToken(tokenMap, `semantic-group:${group}`, 0.75);
        }
        if (value) {
            appendWeightedToken(tokenMap, `semantic-value:${value}`, 1.05);
            addSplitTokens(tokenMap, value.replaceAll('_', ' '), 0.28, 'semantic-term');
        }
    });

    const rawCommand = String(node.rawCommand || '').trim();
    if (!rawCommand) {
        const magnitude = Math.sqrt([...tokenMap.values()].reduce((sum, value) => sum + (value ** 2), 0));
        return { tokenMap, magnitude };
    }

    const match = rawCommand.match(/^!?([a-zA-Z0-9_]+)\((.*)\)$/);
    if (!match) {
        addSplitTokens(tokenMap, rawCommand, 0.42);
        const magnitude = Math.sqrt([...tokenMap.values()].reduce((sum, value) => sum + (value ** 2), 0));
        return { tokenMap, magnitude };
    }

    const [, action, rawArgs] = match;
    const args = parseCommandArgs(rawArgs);
    const normalizedAction = action.replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase();
    appendWeightedToken(tokenMap, `action:${normalizedAction}`, 2.2);
    appendWeightedToken(tokenMap, `verb:${normalizedAction.split('_')[0]}`, 1.3);

    if (action === 'givePlayer') {
        appendWeightedToken(tokenMap, 'workflow:handoff', 1.3);
        addItemTokens(tokenMap, args[1], 2.8);
        addSplitTokens(tokenMap, args[1], 0.5);
        appendWeightedToken(tokenMap, 'handoff:item_delivery', 1.2);
        if (typeof args[0] === 'string') {
            appendWeightedToken(tokenMap, `recipient:${String(args[0]).toLowerCase()}`, 0.6);
        }
        if (typeof args[2] === 'number') {
            appendWeightedToken(tokenMap, `count:${args[2]}`, 0.4);
        }
    }
    else if (action === 'craftRecipe') {
        appendWeightedToken(tokenMap, 'workflow:craft', 1.2);
        addItemTokens(tokenMap, args[0], 2.5);
        addSplitTokens(tokenMap, args[0], 0.46);
        if (typeof args[1] === 'number') {
            appendWeightedToken(tokenMap, `count:${args[1]}`, 0.35);
        }
    }
    else if (action === 'collectBlocks' || action === 'searchForBlock') {
        appendWeightedToken(tokenMap, action === 'collectBlocks' ? 'workflow:collect' : 'workflow:search', 1.15);
        addItemTokens(tokenMap, args[0], 2.1);
        addSplitTokens(tokenMap, args[0], 0.42);
        if (typeof args[1] === 'number') {
            appendWeightedToken(tokenMap, `count:${args[1]}`, 0.25);
        }
    }
    else {
        args.forEach((arg) => {
            if (typeof arg === 'number') {
                appendWeightedToken(tokenMap, `count:${arg}`, 0.2);
            }
            else {
                addItemTokens(tokenMap, arg, 1.2);
                addSplitTokens(tokenMap, arg, 0.3);
            }
        });
    }

    const magnitude = Math.sqrt([...tokenMap.values()].reduce((sum, value) => sum + (value ** 2), 0));
    return { tokenMap, magnitude };
}

function cosineTokenSimilarity(left, right) {
    if (!left?.magnitude || !right?.magnitude) {
        return 0;
    }

    const leftEntries = left.tokenMap.size <= right.tokenMap.size
        ? left.tokenMap.entries()
        : right.tokenMap.entries();
    const otherMap = left.tokenMap.size <= right.tokenMap.size ? right.tokenMap : left.tokenMap;

    let dot = 0;
    for (const [token, value] of leftEntries) {
        const other = otherMap.get(token);
        if (other) {
            dot += value * other;
        }
    }

    return dot / (left.magnitude * right.magnitude);
}

function getSharedEmbeddingTokens(leftEmbedding, rightEmbedding, limit = 4) {
    const shared = [];
    const smaller = leftEmbedding.tokenMap.size <= rightEmbedding.tokenMap.size
        ? leftEmbedding.tokenMap.entries()
        : rightEmbedding.tokenMap.entries();
    const largerMap = leftEmbedding.tokenMap.size <= rightEmbedding.tokenMap.size
        ? rightEmbedding.tokenMap
        : leftEmbedding.tokenMap;

    for (const [token, value] of smaller) {
        const other = largerMap.get(token);
        if (!other) {
            continue;
        }
        shared.push({ token, score: value * other });
    }

    return shared
        .sort((left, right) => right.score - left.score)
        .map(({ token }) => token.replace(/^(term|item|material|family|action|verb|workflow|category|semantic|semantic-group|semantic-value|semantic-term):/, ''))
        .filter((token, index, all) => token.length > 1 && all.indexOf(token) === index)
        .slice(0, limit);
}

function buildSemanticConceptNode(conceptId) {
    const meta = getSemanticConceptMeta(conceptId);
    const group = meta?.group || 'concept';
    return {
        id: `semantic:${conceptId}`,
        type: 'semantic-concept',
        label: labelForSemanticConcept(conceptId),
        detail: `Shared semantic concept: ${labelForSemanticConcept(conceptId)}.`,
        category: 'semantic',
        semanticGroup: group,
        conceptId,
        activationCount: 0,
        chainIds: [],
        depths: [-1],
        executable: false,
        executableCommands: [],
    };
}

function buildChainSemanticState(entry) {
    const replaySteps = Array.isArray(entry.replay_steps) ? entry.replay_steps : [];
    const targetItem = entry.target_item || extractSemanticTargetItem({
        instruction: entry.instruction,
        replaySteps,
    });
    const instructionConcepts = buildInstructionSemanticConcepts({
        instruction: entry.instruction,
        targetItem,
    });
    return {
        targetItem,
        instructionConcepts,
        replaySteps,
    };
}

function buildVisualSimilarityLinks(nodes, chainOrder = new Map()) {
    const eligibleNodes = nodes.filter((node) => node.type === 'memory-unit');
    const embeddings = new Map(eligibleNodes.map((node) => [node.id, buildNodeTokenEmbedding(node)]));
    const neighborMap = new Map(eligibleNodes.map((node) => [node.id, []]));

    const rowIndexForNode = (node) => {
        const indices = (node.chainIds || [])
            .map((chainId) => chainOrder.get(chainId))
            .filter((value) => Number.isFinite(value));
        if (!indices.length) {
            return 0;
        }
        return average(indices);
    };

    for (let leftIndex = 0; leftIndex < eligibleNodes.length; leftIndex++) {
        const leftNode = eligibleNodes[leftIndex];
        for (let rightIndex = leftIndex + 1; rightIndex < eligibleNodes.length; rightIndex++) {
            const rightNode = eligibleNodes[rightIndex];
            if ((leftNode.category || '') !== (rightNode.category || '')) {
                continue;
            }
            if (Math.abs((leftNode.depth || 0) - (rightNode.depth || 0)) > 2) {
                continue;
            }
            if (Math.abs(rowIndexForNode(leftNode) - rowIndexForNode(rightNode)) > 2.25) {
                continue;
            }

            const similarity = cosineTokenSimilarity(
                embeddings.get(leftNode.id),
                embeddings.get(rightNode.id),
            );
            if (similarity < VISUAL_LINK_THRESHOLD) {
                continue;
            }

            const sharedTokens = getSharedEmbeddingTokens(
                embeddings.get(leftNode.id),
                embeddings.get(rightNode.id),
            );
            if (sharedTokens.length < 2) {
                continue;
            }

            const candidate = {
                otherId: rightNode.id,
                similarity,
                sharedTokens,
            };
            neighborMap.get(leftNode.id).push(candidate);
            neighborMap.get(rightNode.id).push({
                otherId: leftNode.id,
                similarity,
                sharedTokens,
            });
        }
    }

    const visualLinks = new Map();
    for (const node of eligibleNodes) {
        const neighbors = (neighborMap.get(node.id) || [])
            .sort((left, right) => right.similarity - left.similarity)
            .slice(0, MAX_VISUAL_LINKS_PER_NODE);

        neighbors.forEach((neighbor) => {
            const source = node.id < neighbor.otherId ? node.id : neighbor.otherId;
            const target = node.id < neighbor.otherId ? neighbor.otherId : node.id;
            const key = `${source}~${target}`;
            const sourceNode = eligibleNodes.find((candidate) => candidate.id === source);
            const targetNode = eligibleNodes.find((candidate) => candidate.id === target);
            const chainIds = uniq([...(sourceNode?.chainIds || []), ...(targetNode?.chainIds || [])]);

            const existing = visualLinks.get(key);
            if (!existing || neighbor.similarity > existing.strength) {
                visualLinks.set(key, {
                    id: key,
                    source,
                    target,
                    type: 'visual-similarity',
                    strength: Number(neighbor.similarity.toFixed(4)),
                    chainIds,
                    sharedTokens: neighbor.sharedTokens,
                });
            }
        });
    }

    return [...visualLinks.values()];
}

function parseCommandArgs(rawArgs) {
    const args = [];
    const matcher = /"([^"]*)"|(-?\d+(?:\.\d+)?)|(true|false)/g;
    let match = matcher.exec(rawArgs);

    while (match) {
        if (match[1] != null) {
            args.push(match[1]);
        } else if (match[2] != null) {
            args.push(Number(match[2]));
        } else if (match[3] != null) {
            args.push(match[3] === 'true');
        }
        match = matcher.exec(rawArgs);
    }

    return args;
}

function craftTargetFromCommand(command = '') {
    const parsed = parseChainCommand(command);
    if (parsed?.commandName !== '!craftRecipe') {
        return null;
    }
    return String(parsed.args[0] || '')
        .toLowerCase()
        .replace(/^minecraft:/, '')
        .replace(/[^a-z0-9_ ]/g, ' ')
        .trim()
        .replace(/\s+/g, '_');
}

function craftLikelyRequiresCraftingTable(item = '') {
    const normalized = String(item || '').toLowerCase().trim();
    if (!normalized || normalized === 'crafting_table') {
        return false;
    }
    if (CRAFTING_TABLE_REQUIRED_ITEMS.has(normalized)) {
        return true;
    }
    return /_(pickaxe|axe|hoe|shovel|sword|helmet|chestplate|leggings|boots)$/.test(normalized);
}

function normalizeChainLookupText(text = '') {
    return String(text || '')
        .toLowerCase()
        .replace(/^!/, '')
        .replace(/[^a-z0-9_ ]/g, ' ')
        .replaceAll('_', ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function chainLookupNames(entry) {
    const names = [
        entry?.id,
        entry?.instruction,
        entry?.goal,
        entry?.goal ? `GOAL ${entry.goal}` : null,
        entry?.goal ? `GOAL ${String(entry.goal).replaceAll('_', ' ')}` : null,
        ...(Array.isArray(entry?.aliases) ? entry.aliases : []),
    ];
    return uniq(names.map(name => String(name || '').trim()).filter(Boolean));
}

function parseRunChainTarget(command = '') {
    const rawCommand = String(command || '').trim();
    const match = rawCommand.match(/^!?runChain\((.*)\)$/);
    if (!match) {
        return null;
    }
    const args = parseCommandArgs(match[1] || '');
    return typeof args[0] === 'string' && args[0].trim()
        ? args[0].trim()
        : null;
}

function commandToSkillPayload(command) {
    const rawCommand = String(command || '').trim();
    const match = rawCommand.match(/^!?([a-zA-Z0-9_]+)(?:\((.*)\))?$/);
    if (!match) {
        return null;
    }
    return {
        command: match[1],
        args: parseCommandArgs(match[2] || ''),
        source: 'BOT_COMMANDS.md',
    };
}

function commandRequiredItemHints(command) {
    const skill = commandToSkillPayload(command);
    if (!skill) {
        return [];
    }

    switch (skill.command) {
        case 'equip':
        case 'placeHere':
        case 'useOn':
        case 'smeltItem':
            return typeof skill.args[0] === 'string' ? [skill.args[0]] : [];
        default:
            return [];
    }
}

function executableNodeMetadata(command) {
    const skill = commandToSkillPayload(command);
    const collectMacro = parseCollectMacroNode(command);
    if (collectMacro) {
        return {
            skills: skill ? [skill] : [],
            requiredItems: [],
            successCondition: collectMacro.successCondition,
            repeatCondition: collectMacro.repeatCondition,
            repairCondition: collectMacro.repairCondition,
            failCondition: collectMacro.failCondition,
            failureRepairStrategy: collectMacro.repairCondition,
            hardFields: ['rawCommand', 'executableCommands', 'skills', 'successCondition'],
            softFields: ['label', 'detail', 'semanticConnections', 'repeatCondition', 'repairCondition', 'failCondition'],
        };
    }

    const craftMacro = parseCraftMacroNode(command);
    if (craftMacro) {
        return {
            skills: skill ? [skill] : [],
            requiredItems: commandRequiredItemHints(command),
            successCondition: craftMacro.successCondition,
            repeatCondition: 'retry only after a repair action changes available ingredients or crafting context',
            repairCondition: craftMacro.repairCondition,
            failCondition: craftMacro.failCondition,
            failureRepairStrategy: craftMacro.repairCondition,
            hardFields: ['rawCommand', 'executableCommands', 'skills', 'successCondition'],
            softFields: ['label', 'detail', 'semanticConnections', 'repeatCondition', 'repairCondition', 'failCondition'],
        };
    }

    return {
        skills: skill ? [skill] : [],
        requiredItems: commandRequiredItemHints(command),
        successCondition: command
            ? 'Command feedback must complete without failure markers.'
            : 'Semantic child nodes must complete successfully.',
        failureRepairStrategy: command
            ? 'Stop the chain and report the failed node, command, reason, and remaining nodes.'
            : 'Expand into child nodes; abort if no executable descendants exist.',
        hardFields: command
            ? ['rawCommand', 'executableCommands', 'skills']
            : ['expandsTo'],
        softFields: ['label', 'detail', 'semanticConnections'],
    };
}

function commandCategory(action) {
    if (action.startsWith('craft') || action.startsWith('smelt')) return 'craft';
    if (action.startsWith('search')) return 'search';
    if (action.startsWith('collect')) return 'collect';
    if (action.startsWith('give')) return 'handoff';
    if (action.startsWith('move') || action.startsWith('go') || action.startsWith('stay')) return 'movement';
    if (action.startsWith('equip') || action.startsWith('place') || action.startsWith('use')) return 'interact';
    if (action.startsWith('inventory')) return 'inspect';
    return 'system';
}

function formatFallbackLabel(action, args) {
    const readableAction = action.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
    const readableArgs = args
        .map((arg) => (typeof arg === 'number' ? arg : humanizeToken(arg)))
        .filter(Boolean)
        .join(' ');

    return readableArgs ? `${readableAction} ${readableArgs}` : readableAction;
}

export function commandToMemoryUnit(command) {
    const rawCommand = String(command || '').trim();
    if (!rawCommand) {
        return {
            key: 'empty-command',
            label: 'empty command',
            detail: 'No command was recorded for this memory unit.',
            category: 'system',
            rawCommand,
        };
    }

    const match = rawCommand.match(/^!?([a-zA-Z0-9_]+)\((.*)\)$/);
    if (!match) {
        return {
            key: createHash('sha1').update(rawCommand).digest('hex').slice(0, 12),
            label: rawCommand,
            detail: rawCommand,
            category: 'system',
            rawCommand,
        };
    }

    const [, action, rawArgs] = match;
    const args = parseCommandArgs(rawArgs);
    const first = humanizeToken(args[0]);
    const second = humanizeToken(args[1]);
    const third = humanizeToken(args[2]);

    let label = formatFallbackLabel(action, args);
    let detail = rawCommand;
    let commandTemplate = rawCommand.includes('{{') ? rawCommand : null;
    let bindingKey = null;
    let outputFamily = null;

    switch (action) {
        case 'searchForBlock': {
            const radius = typeof args[1] === 'number' ? args[1] : null;
            if (args[0] === 'any_log' || args[0] === 'any_logs' || args[0] === 'log' || args[0] === 'logs') {
                label = 'search any usable log';
                detail = radius == null
                    ? 'Resolve any_log through minecraft:logs and bind selected_log_type plus selected_plank_type for downstream commands.'
                    : `Resolve any_log through minecraft:logs within ${radius} blocks and bind selected_log_type plus selected_plank_type for downstream commands.`;
            } else if (args[0] === 'water') {
                label = 'search collectible water';
                detail = radius == null
                    ? 'Search for source water with an existing dry bucket stand, visible reach, and a dry path.'
                    : `Search for source water within ${radius} blocks with an existing dry bucket stand, visible reach, and a dry path.`;
            } else {
                label = `search ${first}`;
                detail = radius == null
                    ? `Search for ${first}.`
                    : `Search for ${first} within ${radius} blocks.`;
            }
            break;
        }
        case 'collectBlocks': {
            const count = typeof args[1] === 'number' ? args[1] : null;
            if (args[0] === '{{selected_log_type}}') {
                label = count == null ? 'collect logs' : `collect logs x${count}`;
                detail = count == null
                    ? 'Collect the upstream-bound selected log type.'
                    : `Collect ${count} logs using the upstream-bound selected_log_type.`;
                bindingKey = 'selected_log_type';
                outputFamily = 'logs';
            } else {
                label = count == null ? `collect ${first}` : `collect ${first} x${count}`;
                detail = count == null
                    ? `Collect ${first}.`
                    : `Collect ${count} ${first}.`;
            }
            break;
        }
        case 'craftRecipe': {
            const count = typeof args[1] === 'number' ? args[1] : null;
            if (args[0] === '{{selected_plank_type}}') {
                label = count == null ? 'craft planks' : `craft planks x${count}`;
                detail = count == null
                    ? 'Craft planks using the upstream-bound selected_plank_type.'
                    : `Craft ${count} planks using the upstream-bound selected_plank_type.`;
                bindingKey = 'selected_plank_type';
                outputFamily = 'planks';
            } else {
                label = count == null ? `craft ${first}` : `craft ${first} x${count}`;
                detail = count == null
                    ? `Craft ${first}.`
                    : `Craft ${count} ${first}.`;
            }
            break;
        }
        case 'smeltItem': {
            const count = typeof args[1] === 'number' ? args[1] : null;
            label = count == null ? `smelt ${first}` : `smelt ${first} x${count}`;
            detail = count == null
                ? `Smelt ${first} through a native furnace interaction.`
                : `Smelt ${count} ${first} through a native furnace interaction.`;
            break;
        }
        case 'useOn': {
            label = `use ${first} on ${second}`;
            detail = `Use ${first} on ${second} through native aim and right-click input.`;
            break;
        }
        case 'givePlayer': {
            const count = typeof args[2] === 'number' ? args[2] : null;
            label = count == null ? `give ${second}` : `give ${second} x${count}`;
            detail = count == null
                ? `Deliver ${second} to ${first}.`
                : `Deliver ${count} ${second} to ${first}.`;
            break;
        }
        case 'rotatifyPortalLogFromAnchor': {
            label = 'generate rotated portal log';
            detail = `Generate ${second || 'tempreplay'} from ${first || 'portal template'} using the stored lava-pool anchor.`;
            break;
        }
        case 'replayLog': {
            label = first && first.includes('tempreplay') ? 'replay portal log' : `replay ${first || 'action log'}`;
            detail = `Replay ACTION log ${first || rawCommand}.`;
            break;
        }
        case 'verifyNetherPortalNearAnchor': {
            label = 'verify nether portal';
            detail = 'Verify that a nether_portal block exists near the stored lava-pool anchor.';
            break;
        }
        case 'buildNetherPortalFromLavaPool': {
            label = 'build nether portal from lava pool';
            detail = 'Find lava-pool portal anchor, generate rotated replay log, replay it, and verify the portal.';
            break;
        }
        case 'inventory': {
            label = 'inspect inventory';
            detail = 'Inspect the current inventory state.';
            break;
        }
        case 'stay': {
            label = 'hold position';
            detail = 'Pause movement and hold position.';
            break;
        }
        case 'goToSurface': {
            label = 'go to surface';
            detail = 'Move to the highest block in the nearest connected 3x3 clear-sky surface region with traversable neighboring height differences.';
            break;
        }
        case 'equip': {
            label = `equip ${first}`;
            detail = third ? `Equip ${first} in ${third}.` : `Equip ${first}.`;
            break;
        }
        default:
            break;
    }

    return {
        key: createHash('sha1').update(rawCommand).digest('hex').slice(0, 12),
        label,
        detail,
        category: commandCategory(action),
        rawCommand,
        commandTemplate,
        bindingKey,
        outputFamily,
    };
}

function normalizeTaskEntries(taskData) {
    if (Array.isArray(taskData)) {
        return taskData;
    }
    if (Array.isArray(taskData?.entries)) {
        return taskData.entries;
    }
    return [];
}

function isSyntheticLatestSessionChainId(id = '') {
    return /^(?:latest|lastest)-session-[a-z0-9_-]+$/i.test(String(id || '').trim());
}

function isSyntheticLatestSessionEntry(entry) {
    return entry?.chain_type === 'latest-session' || isSyntheticLatestSessionChainId(entry?.id);
}

function extractCommandText(content) {
    const trimmed = String(content || '').trim();
    if (!trimmed) {
        return null;
    }
    if (trimmed.startsWith('!')) {
        return trimmed;
    }

    const trailingCommand = trimmed.match(/(![a-zA-Z0-9_]+\([^]*\))$/);
    return trailingCommand?.[1] || null;
}

function parseUserInstruction(content) {
    const raw = String(content || '').trim();
    if (!raw) {
        return {
            sourcePlayer: null,
            instruction: 'latest session',
        };
    }

    const match = raw.match(/^([^:]+):\s*(.+)$/);
    if (match) {
        return {
            sourcePlayer: match[1].trim(),
            instruction: match[2].trim(),
        };
    }

    return {
        sourcePlayer: null,
        instruction: raw,
    };
}

function buildLatestSessionEntry(agentName, episodicMemory) {
    const turns = Array.isArray(episodicMemory?.turns) ? episodicMemory.turns : [];
    if (!turns.length) {
        return null;
    }

    let lastUserIndex = -1;
    for (let index = turns.length - 1; index >= 0; index--) {
        if (turns[index]?.role === 'user') {
            lastUserIndex = index;
            break;
        }
    }

    const userTurn = lastUserIndex >= 0 ? turns[lastUserIndex] : null;
    const { sourcePlayer: parsedSourcePlayer, instruction } = parseUserInstruction(userTurn?.content || 'latest session');
    const sourcePlayer = episodicMemory?.last_sender || parsedSourcePlayer || null;

    const relevantTurns = lastUserIndex >= 0 ? turns.slice(lastUserIndex + 1) : turns.slice();
    const observed_steps = relevantTurns
        .map((turn) => {
            const command = turn?.role === 'assistant' ? extractCommandText(turn.content) : null;
            if (!command) {
                return null;
            }
            return {
                command,
                feedback: 'Recorded from the latest episodic memory.',
                ok: true,
            };
        })
        .filter(Boolean);

    if (!observed_steps.length) {
        return null;
    }

    const replay_steps = observed_steps.map((step) => step.command);
    const chainHash = createHash('sha1')
        .update(`${agentName}:${instruction}:${replay_steps.join('|')}`)
        .digest('hex')
        .slice(0, 12);

    return {
        id: `latest-session-${chainHash}`,
        instruction,
        source_player: sourcePlayer,
        observed_steps,
        replay_steps,
        created_at: null,
        updated_at: null,
        replay_count: 1,
        last_score: null,
        chain_type: 'latest-session',
    };
}

function upsertNode(nodeMap, node) {
    const existing = nodeMap.get(node.id);
    if (!existing) {
        nodeMap.set(node.id, {
            ...node,
            activationCount: node.activationCount || 0,
            chainIds: [...(node.chainIds || [])],
            depths: [...(node.depths || [])],
            semanticConnections: [...(node.semanticConnections || [])],
            skills: uniqObjects(node.skills || []),
            requiredItems: uniq(node.requiredItems || []),
            sourceActionIndices: uniq(node.sourceActionIndices || []),
            incomingEdges: uniq(node.incomingEdges || []),
            outgoingEdges: uniq(node.outgoingEdges || []),
            hardFields: uniq(node.hardFields || []),
            softFields: uniq(node.softFields || []),
            macro: node.macro || null,
            macroRole: node.macroRole || null,
            itemName: node.itemName || null,
            blockToBreak: node.blockToBreak || null,
            verifyItem: node.verifyItem || null,
            commandTemplate: node.commandTemplate || null,
            lastResolvedCommand: node.lastResolvedCommand || null,
            bindingKey: node.bindingKey || null,
            outputFamily: node.outputFamily || null,
            targetCount: node.targetCount || null,
            currentCounter: node.currentCounter ?? null,
            pureActionCommand: node.pureActionCommand || null,
            repeatCondition: node.repeatCondition || null,
            repairCondition: node.repairCondition || null,
            failCondition: node.failCondition || null,
            failureCondition: node.failureCondition || null,
            blueEdgeTarget: node.blueEdgeTarget || null,
            redEdgeTarget: node.redEdgeTarget || null,
            storedOutputs: uniq(node.storedOutputs || []),
            outputItem: node.outputItem || null,
            requiredQuantity: node.requiredQuantity || null,
            targetItem: node.targetItem || null,
            maxAttempts: node.maxAttempts || null,
            signalModeSupported: uniq(node.signalModeSupported || []),
            connectedMacroNodeIds: uniq(node.connectedMacroNodeIds || []),
            subchainCalls: uniqObjects(node.subchainCalls || []),
            actionLines: uniq(node.actionLines || []),
            actionCoordinateMode: node.actionCoordinateMode || null,
            portalReplayLineIndex: node.portalReplayLineIndex || null,
            portalReplayTemplateFile: node.portalReplayTemplateFile || null,
            portalReplayOutputFile: node.portalReplayOutputFile || null,
            portalReplaySource: node.portalReplaySource || null,
            targetFluid: node.targetFluid || null,
            relativeCoord: node.relativeCoord || null,
            pinSource: node.pinSource || null,
            pinOutput: node.pinOutput || null,
            pinFinder: node.pinFinder || null,
            semanticText: node.semanticText || null,
            origins: uniq(node.origins || (node.origin ? [node.origin] : [])),
            origin: node.origin || '',
        });
        return nodeMap.get(node.id);
    }

    if (node.label && !existing.label) existing.label = node.label;
    if (node.detail && !existing.detail) existing.detail = node.detail;
    if (node.rawCommand && !existing.rawCommand) existing.rawCommand = node.rawCommand;
    if (node.category && !existing.category) existing.category = node.category;
    if (node.summary && !existing.summary) existing.summary = node.summary;
    if (node.semanticGroup && !existing.semanticGroup) existing.semanticGroup = node.semanticGroup;
    if (node.conceptId && !existing.conceptId) existing.conceptId = node.conceptId;
    if (node.executable != null) existing.executable = Boolean(existing.executable || node.executable);
    existing.executableCommands = uniq((existing.executableCommands || []).concat(node.executableCommands || []));
    existing.expandsTo = uniq((existing.expandsTo || []).concat(node.expandsTo || []));
    existing.skills = uniqObjects((existing.skills || []).concat(node.skills || []));
    existing.requiredItems = uniq((existing.requiredItems || []).concat(node.requiredItems || []));
    existing.sourceActionIndices = uniq((existing.sourceActionIndices || []).concat(node.sourceActionIndices || []));
    existing.incomingEdges = uniq((existing.incomingEdges || []).concat(node.incomingEdges || []));
    existing.outgoingEdges = uniq((existing.outgoingEdges || []).concat(node.outgoingEdges || []));
    existing.hardFields = uniq((existing.hardFields || []).concat(node.hardFields || []));
    existing.softFields = uniq((existing.softFields || []).concat(node.softFields || []));
    if (node.successCondition && !existing.successCondition) existing.successCondition = node.successCondition;
    if (node.failureRepairStrategy && !existing.failureRepairStrategy) existing.failureRepairStrategy = node.failureRepairStrategy;
    if (node.repeatCondition && !existing.repeatCondition) existing.repeatCondition = node.repeatCondition;
    if (node.repairCondition && !existing.repairCondition) existing.repairCondition = node.repairCondition;
    if (node.failCondition && !existing.failCondition) existing.failCondition = node.failCondition;
    if (node.failureCondition && !existing.failureCondition) existing.failureCondition = node.failureCondition;
    if (node.blueEdgeTarget && !existing.blueEdgeTarget) existing.blueEdgeTarget = node.blueEdgeTarget;
    if (node.redEdgeTarget && !existing.redEdgeTarget) existing.redEdgeTarget = node.redEdgeTarget;
    existing.storedOutputs = uniq((existing.storedOutputs || []).concat(node.storedOutputs || []));
    if (node.outputItem && !existing.outputItem) existing.outputItem = node.outputItem;
    if (node.requiredQuantity && !existing.requiredQuantity) existing.requiredQuantity = node.requiredQuantity;
    if (node.targetItem && !existing.targetItem) existing.targetItem = node.targetItem;
    if (node.maxAttempts && !existing.maxAttempts) existing.maxAttempts = node.maxAttempts;
    existing.signalModeSupported = uniq((existing.signalModeSupported || []).concat(node.signalModeSupported || []));
    if (node.macro && !existing.macro) existing.macro = node.macro;
    if (node.macroRole && !existing.macroRole) existing.macroRole = node.macroRole;
    if (node.itemName && !existing.itemName) existing.itemName = node.itemName;
    if (node.blockToBreak && !existing.blockToBreak) existing.blockToBreak = node.blockToBreak;
    if (node.verifyItem && !existing.verifyItem) existing.verifyItem = node.verifyItem;
    if (node.commandTemplate && !existing.commandTemplate) existing.commandTemplate = node.commandTemplate;
    if (node.lastResolvedCommand && !existing.lastResolvedCommand) existing.lastResolvedCommand = node.lastResolvedCommand;
    if (node.bindingKey && !existing.bindingKey) existing.bindingKey = node.bindingKey;
    if (node.outputFamily && !existing.outputFamily) existing.outputFamily = node.outputFamily;
    if (node.targetCount && !existing.targetCount) existing.targetCount = node.targetCount;
    if (node.currentCounter != null && existing.currentCounter == null) existing.currentCounter = node.currentCounter;
    if (node.pureActionCommand && !existing.pureActionCommand) existing.pureActionCommand = node.pureActionCommand;
    existing.connectedMacroNodeIds = uniq((existing.connectedMacroNodeIds || []).concat(node.connectedMacroNodeIds || []));
    existing.subchainCalls = uniqObjects((existing.subchainCalls || []).concat(node.subchainCalls || []));
    existing.actionLines = uniq((existing.actionLines || []).concat(node.actionLines || []));
    if (node.actionCoordinateMode && !existing.actionCoordinateMode) existing.actionCoordinateMode = node.actionCoordinateMode;
    if (node.portalReplayLineIndex && !existing.portalReplayLineIndex) existing.portalReplayLineIndex = node.portalReplayLineIndex;
    if (node.portalReplayTemplateFile && !existing.portalReplayTemplateFile) existing.portalReplayTemplateFile = node.portalReplayTemplateFile;
    if (node.portalReplayOutputFile && !existing.portalReplayOutputFile) existing.portalReplayOutputFile = node.portalReplayOutputFile;
    if (node.portalReplaySource && !existing.portalReplaySource) existing.portalReplaySource = node.portalReplaySource;
    if (node.targetFluid && !existing.targetFluid) existing.targetFluid = node.targetFluid;
    if (node.relativeCoord && !existing.relativeCoord) existing.relativeCoord = node.relativeCoord;
    if (node.pinSource && !existing.pinSource) existing.pinSource = node.pinSource;
    if (node.pinOutput && !existing.pinOutput) existing.pinOutput = node.pinOutput;
    if (node.pinFinder && !existing.pinFinder) existing.pinFinder = node.pinFinder;
    if (node.semanticText && !existing.semanticText) existing.semanticText = node.semanticText;
    existing.origins = uniq((existing.origins || (existing.origin ? [existing.origin] : [])).concat(node.origins || (node.origin ? [node.origin] : [])));
    existing.origin = existing.origins.join('|');
    existing.activationCount += node.activationCount || 0;
    existing.chainIds = uniq(existing.chainIds.concat(node.chainIds || []));
    existing.depths.push(...(node.depths || []));
    existing.semanticConnections = uniq((existing.semanticConnections || []).concat(node.semanticConnections || []));
    return existing;
}

function upsertEdge(edgeMap, edge) {
    const existing = edgeMap.get(edge.id);
    if (!existing) {
        edgeMap.set(edge.id, {
            ...edge,
            chainIds: [...(edge.chainIds || [])],
            weight: edge.weight || 1,
        });
        return;
    }

    existing.weight += edge.weight || 1;
    existing.chainIds = uniq(existing.chainIds.concat(edge.chainIds || []));
    for (const key of [
        'label',
        'command',
        'callsChain',
        'targetChainName',
        'targetInstructionNodeId',
        'canonicalInstructionNodeId',
        'visualTarget',
        'edgeKind',
        'tooltip',
        'reference',
        'condition',
    ]) {
        if (edge[key] != null && existing[key] == null) {
            existing[key] = edge[key];
        }
    }
    existing.subchain = Boolean(existing.subchain || edge.subchain);
    existing.reference = Boolean(existing.reference || edge.reference);
}

function instructionReferenceNodeId(agentName, chainId, key, stepIndex, target) {
    return `agent:${agentName}:chain-node:${chainId}:instruction-ref:${slugifyNodeKey(key || `step_${stepIndex + 1}`)}:${slugifyNodeKey(target?.chainId || target?.targetChainName || 'chain')}`;
}

function graphEditNodeFromPayload(agentName, node = {}) {
    const id = String(node.id || `agent:${agentName}:custom-node:${Date.now()}`).trim();
    const label = String(node.label || node.name || 'new node').trim() || 'new node';
    const command = String(node.command || node.rawCommand || '').trim();
    const chainIds = uniq(node.chainIds || node.chain_ids || []);
    const visualPosition = node.visualPosition || (
        Number.isFinite(Number(node.x)) && Number.isFinite(Number(node.y))
            ? { x: Number(node.x), y: Number(node.y) }
            : null
    );
    return {
        id,
        type: node.type || 'memory-unit',
        category: node.category || node.type || 'manual',
        label,
        originalLabel: node.originalLabel || label,
        name: node.name || label,
        detail: node.description || node.detail || '',
        rawCommand: command,
        activationCount: node.activationCount || 1,
        chainIds,
        depths: node.depths || [],
        executable: node.executable ?? Boolean(command),
        executableCommands: command ? [command] : uniq(node.executableCommands || node.executable_commands || []),
        skills: node.skills || [],
        successCondition: node.successCondition || node.success_condition || '',
        failureCondition: node.failureCondition || node.failure_condition || '',
        outputItem: node.outputItem || node.output_item || null,
        requiredQuantity: node.requiredQuantity || node.required_quantity || null,
        targetItem: node.targetItem || node.target_item || node.targetBlock || node.target_block || null,
        description: node.description || node.detail || '',
        visualPosition,
        custom: true,
        editorCreated: node.editorCreated ?? true,
    };
}

function graphEditEdgeFromPayload(edge = {}) {
    const source = String(edge.source || '').trim();
    const target = String(edge.target || '').trim();
    const type = edge.type === 'failure'
        ? 'failure'
        : edge.type === 'instruction-reference'
            ? 'instruction-reference'
            : edge.type === 'information-reference'
                ? 'information-reference'
                : 'success';
    const id = String(edge.id || `${source}->${target}:${type}`).trim();
    return {
        id,
        source,
        target,
        type,
        color: type === 'failure'
            ? 'red'
            : type === 'instruction-reference'
                ? 'yellow'
                : type === 'information-reference'
                    ? 'purple'
                    : 'blue',
        weight: edge.weight || 1,
        chainIds: uniq(edge.chainIds || edge.chain_ids || []),
        label: edge.label || null,
        condition: edge.condition || null,
        command: edge.command || null,
        custom: true,
        editorCreated: edge.editorCreated ?? true,
    };
}

function updateAutoChunkInstructionFromGraphEdit(agentDir, node) {
    const match = String(node?.id || '').match(/^agent:[^:]+:instruction:(auto-chunk-[a-f0-9]+)$/);
    const nextInstruction = String(node?.label || node?.name || '').trim();
    if (!match || !nextInstruction) {
        return false;
    }
    const taskMemoryPath = path.join(agentDir, 'task_memories.json');
    const data = safeReadJson(taskMemoryPath, null);
    if (!data || !Array.isArray(data.entries)) {
        return false;
    }
    const entry = data.entries.find(candidate => candidate?.id === match[1] && candidate.chain_type === 'auto_chunk');
    if (!entry || entry.instruction === nextInstruction) {
        return false;
    }
    const previousInstruction = entry.instruction;
    entry.aliases = uniq([...(Array.isArray(entry.aliases) ? entry.aliases : []), previousInstruction]);
    entry.instruction = nextInstruction;
    entry.updated_at = new Date().toISOString();
    writeFileSync(taskMemoryPath, JSON.stringify(data, null, 2), 'utf8');
    return true;
}

function applyGraphEditOverlay(agentName, agentDir, nodeMap, edgeMap, chains) {
    const edits = readGraphEdits(agentDir);
    const deletedNodes = new Set(edits.deleted_nodes || []);
    const deletedEdges = new Set(edits.deleted_edges || []);

    for (const nodeId of deletedNodes) {
        nodeMap.delete(nodeId);
    }
    for (const [edgeId, edge] of edgeMap.entries()) {
        if (deletedEdges.has(edgeId) || deletedNodes.has(edge.source) || deletedNodes.has(edge.target)) {
            edgeMap.delete(edgeId);
        }
    }

    for (const [nodeId, nodeEdit] of Object.entries(edits.nodes || {})) {
        if (deletedNodes.has(nodeId)) {
            continue;
        }
        const existing = nodeMap.get(nodeId);
        if (existing) {
            Object.assign(existing, {
                ...nodeEdit,
                id: nodeId,
                label: nodeEdit.label || existing.label,
                name: nodeEdit.name || nodeEdit.label || existing.name || existing.label,
                detail: nodeEdit.description || nodeEdit.detail || existing.detail,
                chainIds: uniq([...(existing.chainIds || []), ...(nodeEdit.chainIds || nodeEdit.chain_ids || [])]),
                visualPosition: nodeEdit.visualPosition || existing.visualPosition || null,
                editorEdited: true,
            });
            if (nodeEdit.command != null || nodeEdit.rawCommand != null) {
                existing.rawCommand = nodeEdit.command || nodeEdit.rawCommand || '';
                existing.executableCommands = existing.rawCommand ? [existing.rawCommand] : [];
                existing.executable = Boolean(existing.rawCommand);
            }
        } else {
            upsertNode(nodeMap, graphEditNodeFromPayload(agentName, {
                ...nodeEdit,
                id: nodeId,
            }));
        }
    }

    for (const edgeId of deletedEdges) {
        edgeMap.delete(edgeId);
    }
    for (const [edgeId, edgeEdit] of Object.entries(edits.edges || {})) {
        if (deletedEdges.has(edgeId) || !edgeEdit?.source || !edgeEdit?.target) {
            continue;
        }
        const edge = graphEditEdgeFromPayload({
            ...edgeEdit,
            id: edgeId,
        });
        if (deletedNodes.has(edge.source) || deletedNodes.has(edge.target)) {
            continue;
        }
        edgeMap.set(edge.id, edge);
    }
    for (const [edgeId, nextType] of Object.entries(edits.edge_type_overrides || {})) {
        const existing = edgeMap.get(edgeId);
        if (!existing) {
            continue;
        }
        edgeMap.delete(edgeId);
        const replacement = {
            ...existing,
            id: `${existing.source}->${existing.target}:${nextType}`,
            type: nextType === 'failure' ? 'failure' : 'success',
            color: nextType === 'failure' ? 'red' : 'blue',
            editorEdited: true,
        };
        edgeMap.set(replacement.id, replacement);
    }

    if (Array.isArray(edits.chunks) && edits.chunks.length) {
        for (const chunk of edits.chunks) {
            const chunkId = chunk.id || `manual-chunk-${slugifyNodeKey(chunk.name || chunk.chunkName || 'chunk')}`;
            const instructionNodeId = `agent:${agentName}:instruction:${chunkId}`;
            const nodeIds = uniq(chunk.nodeIds || chunk.node_ids || []);
            const label = chunk.name || chunk.chunkName || 'manual instruction chunk';
            upsertNode(nodeMap, {
                id: instructionNodeId,
                type: 'instruction',
                category: 'instruction',
                label,
                originalLabel: label,
                name: label,
                detail: `Manual chunk from selected nodes: ${nodeIds.join(', ')}`,
                activationCount: 1,
                chainIds: [chunkId],
                depths: [0],
                executable: false,
                executableCommands: [],
                successCondition: 'Selected chunk nodes complete successfully.',
                failureCondition: 'Any selected chunk node fails.',
                blueEdgeTarget: nodeIds[0] || null,
                redEdgeTarget: null,
                manualChunk: true,
                chunkNodeIds: nodeIds,
            });
            chains.push({
                id: chunkId,
                instruction: label,
                instructionNodeId,
                sourcePlayer: null,
                createdAt: chunk.created_at || null,
                updatedAt: edits.updated_at || null,
                replayCount: 0,
                lastScore: null,
                chainType: 'manual-chunk',
                stepCount: nodeIds.length,
                orderedNodeIds: uniq([instructionNodeId, ...nodeIds]),
                steps: nodeIds.map((nodeId, index) => ({
                    index: index + 1,
                    nodeId,
                    label: nodeMap.get(nodeId)?.label || nodeId,
                    rawCommand: nodeMap.get(nodeId)?.rawCommand || '',
                    category: nodeMap.get(nodeId)?.category || nodeMap.get(nodeId)?.type || 'chunk',
                    executableCommands: nodeMap.get(nodeId)?.executableCommands || [],
                    ok: true,
                })),
            });
            if (nodeIds[0]) {
                upsertEdge(edgeMap, {
                    id: `${instructionNodeId}->${nodeIds[0]}:success`,
                    source: instructionNodeId,
                    target: nodeIds[0],
                    type: 'success',
                    color: 'blue',
                    weight: 1,
                    chainIds: [chunkId],
                    label: 'chunk start',
                });
            }
        }
    }

    return edits;
}

function addShortTermMemoryRuntimeSystem(agentName, nodeMap, edgeMap, chains, chainInstructionTargets = new Map()) {
    const chainId = STM_CRAFTING_TABLE_CHAIN_ID;
    const instructionNodeId = `agent:${agentName}:instruction:${chainId}`;
    const actualMemoryNodeId = `agent:${agentName}:system:actual-short-term-memory-v1`;
    const usageNodeId = `agent:${agentName}:system:short-term-memory-usage-v1`;
    const efficiencyNodeId = `agent:${agentName}:system:short-term-memory-efficiency-improver-v1`;
    const rememberNodeId = `agent:${agentName}:chain-node:${chainId}:remember_location`;
    const goNodeId = `agent:${agentName}:chain-node:${chainId}:go_to_that_location`;
    const craftingFailureNodeId = `agent:${agentName}:chain-node:${CRAFTING_TABLE_FAILURE_NODE_KEY}`;
    const craftingTableTarget = chainInstructionTargets.get(normalizeChainLookupText(CRAFTING_TABLE_INSTRUCTION)) ||
        chainInstructionTargets.get(normalizeChainLookupText(CRAFTING_TABLE_CHAIN_ID)) ||
        null;
    const craftingTableInstructionNodeId = craftingTableTarget?.instructionNodeId || null;
    const lookupCommand = 'short_term_memory_usage.find_placed_block_location("crafting_table")';
    const gotoCommand = '!goToCoordinates($stm.crafting_table_coord.x, $stm.crafting_table_coord.y, $stm.crafting_table_coord.z, 1)';

    upsertNode(nodeMap, {
        id: instructionNodeId,
        type: 'instruction',
        category: 'instruction',
        label: STM_CRAFTING_TABLE_INSTRUCTION,
        originalLabel: STM_CRAFTING_TABLE_INSTRUCTION,
        name: STM_CRAFTING_TABLE_INSTRUCTION,
        detail: 'Use short-term memory to recover the newest unbroken crafting table placement, then path to it.',
        activationCount: 1,
        chainIds: [chainId],
        depths: [0],
        executable: false,
        executableCommands: [],
        expandsTo: [rememberNodeId],
        successCondition: 'A remembered crafting_table coordinate is found and the go-to command completes.',
        failureCondition: 'No current crafting_table placement can be recovered from short-term memory.',
        blueEdgeTarget: rememberNodeId,
        redEdgeTarget: null,
        visualFamilyKey: `instruction:${chainId}`,
    });

    upsertNode(nodeMap, {
        id: actualMemoryNodeId,
        type: 'system',
        category: 'actual-short-term-memory',
        label: 'actual short term memory',
        originalLabel: 'actual short term memory',
        name: 'actual short term memory',
        detail: 'Session-scoped ACTION lines under bots/andy/short-term-memory/*.txt.',
        activationCount: 1,
        chainIds: [chainId],
        depths: [0.3],
        executable: false,
        executableCommands: [],
        successCondition: 'Structured ACTION lines are available for this session.',
        failureCondition: 'No session ACTION memory file exists or it has no useful placement records.',
    });

    upsertNode(nodeMap, {
        id: usageNodeId,
        type: 'system',
        category: 'short-term-memory-usage',
        label: 'short term memory usage',
        originalLabel: 'short term memory usage',
        name: 'short term memory usage',
        detail: 'Runtime functions that read actual short-term memory and return useful coordinates to failure repair chains.',
        activationCount: 1,
        chainIds: [chainId],
        depths: [0.4],
        executable: false,
        executableCommands: [],
        successCondition: 'A usage function returns a value usable by the next chain node.',
        failureCondition: 'The usage function cannot extract a valid value.',
    });

    upsertNode(nodeMap, {
        id: efficiencyNodeId,
        type: 'system',
        category: 'short-term-memory-efficiency-improver',
        label: 'short term memory efficiency improver',
        originalLabel: 'short term memory efficiency improver',
        name: 'short term memory efficiency improver',
        detail: 'Reserved for future logic that removes unnecessary session memory or improves lookup algorithms.',
        activationCount: 1,
        chainIds: [chainId],
        depths: [0.5],
        executable: false,
        executableCommands: [],
        successCondition: 'Reserved for v2.',
        failureCondition: 'No v1 runtime behavior.',
    });

    upsertNode(nodeMap, {
        id: rememberNodeId,
        type: 'short-term-memory-usage-function',
        category: 'short-term-memory-usage',
        label: 'remember location',
        originalLabel: 'remember location',
        name: 'remember location',
        detail: 'Find the newest placed crafting_table coordinate that has not later been broken.',
        rawCommand: lookupCommand,
        activationCount: 1,
        chainIds: [chainId],
        depths: [1],
        executable: true,
        executableCommands: [lookupCommand],
        skills: [{ command: lookupCommand, args: ['crafting_table'] }],
        successCondition: 'short_term_memory_usage.find_placed_block_location("crafting_table") stores stm.crafting_table_coord.',
        failureCondition: 'No unbroken crafting_table placement exists; repair routes to craft crafting table instead of retrying STM.',
        blueEdgeTarget: goNodeId,
        redEdgeTarget: craftingTableInstructionNodeId || null,
        storedOutputs: ['stm.crafting_table_coord'],
        visualFamilyKey: 'short-term-memory-usage:crafting_table_location',
    });

    upsertNode(nodeMap, {
        id: goNodeId,
        type: 'movement',
        category: 'movement',
        label: 'go to that location',
        originalLabel: 'go to that location',
        name: 'go to that location',
        detail: 'Path to the crafting table coordinate returned by short-term memory usage.',
        rawCommand: gotoCommand,
        activationCount: 1,
        chainIds: [chainId],
        depths: [2],
        executable: true,
        executableCommands: [gotoCommand],
        skills: [{ command: 'goToCoordinates', args: ['$stm.crafting_table_coord'] }],
        successCondition: 'Andy reaches the remembered crafting table coordinate.',
        failureCondition: 'The remembered coordinate is missing or pathfinding to it fails.',
        blueEdgeTarget: null,
        redEdgeTarget: craftingTableInstructionNodeId || null,
        visualFamilyKey: 'movement:remembered_crafting_table',
    });

    upsertEdge(edgeMap, {
        id: `${instructionNodeId}->${rememberNodeId}:success`,
        source: instructionNodeId,
        target: rememberNodeId,
        type: 'success',
        color: 'blue',
        weight: 1,
        chainIds: [chainId],
        label: 'run STM lookup',
    });
    upsertEdge(edgeMap, {
        id: `${rememberNodeId}->${goNodeId}:success`,
        source: rememberNodeId,
        target: goNodeId,
        type: 'success',
        color: 'blue',
        weight: 1,
        chainIds: [chainId],
        label: 'coordinate remembered',
    });
    upsertEdge(edgeMap, {
        id: `${actualMemoryNodeId}->${rememberNodeId}:success`,
        source: actualMemoryNodeId,
        target: rememberNodeId,
        type: 'success',
        color: 'blue',
        weight: 0.35,
        chainIds: [chainId],
        label: 'read session file',
    });
    upsertEdge(edgeMap, {
        id: `${usageNodeId}->${rememberNodeId}:success`,
        source: usageNodeId,
        target: rememberNodeId,
        type: 'success',
        color: 'blue',
        weight: 0.35,
        chainIds: [chainId],
        label: 'usage function',
    });

    if (craftingTableTarget) {
        upsertEdge(edgeMap, {
            id: `${rememberNodeId}->${craftingTableInstructionNodeId}:failure:craft-table-repair`,
            source: rememberNodeId,
            target: craftingTableInstructionNodeId,
            type: 'failure',
            color: 'red',
            weight: 0.65,
            chainIds: [chainId, craftingTableTarget.chainId],
            edgeKind: 'short_term_memory_lookup_failure_repair_route',
            label: 'craft crafting table',
            condition: 'STM lookup found no placed crafting table, so repair acquires one instead of retrying retrieval',
            callsChain: craftingTableTarget.instruction,
            targetChainName: craftingTableTarget.instruction,
            targetInstructionNodeId: craftingTableInstructionNodeId,
        });
    }

    if (!chains.some((chain) => chain.id === chainId)) {
        chains.push({
            id: chainId,
            instruction: STM_CRAFTING_TABLE_INSTRUCTION,
            instructionNodeId,
            sourcePlayer: null,
            createdAt: null,
            updatedAt: null,
            replayCount: 0,
            lastScore: null,
            chainType: 'short-term-memory-runtime',
            stepCount: 2,
            orderedNodeIds: [
                instructionNodeId,
                rememberNodeId,
                goNodeId,
                actualMemoryNodeId,
                usageNodeId,
                efficiencyNodeId,
            ],
            steps: [
                {
                    index: 1,
                    nodeId: rememberNodeId,
                    label: 'remember location',
                    rawCommand: lookupCommand,
                    category: 'short-term-memory-usage',
                    executableCommands: [lookupCommand],
                    ok: true,
                },
                {
                    index: 2,
                    nodeId: goNodeId,
                    label: 'go to that location',
                    rawCommand: gotoCommand,
                    category: 'movement',
                    executableCommands: [gotoCommand],
                    ok: true,
                },
            ],
        });
    }

    const affectedChainIds = new Set([chainId]);
    const targetCraftNodeIds = [];
    for (const node of nodeMap.values()) {
        const craftTarget = craftTargetFromCommand(node.rawCommand);
        if (!craftLikelyRequiresCraftingTable(craftTarget)) {
            continue;
        }
        targetCraftNodeIds.push(node.id);
        for (const nodeChainId of node.chainIds || []) {
            affectedChainIds.add(nodeChainId);
        }
    }

    upsertNode(nodeMap, {
        id: craftingFailureNodeId,
        type: 'failure',
        category: 'short-term-memory-usage',
        label: 'Lackage',
        originalLabel: 'Lackage',
        name: 'Lackage',
        detail: 'Missing/unusable crafting table repair node. It acquires a crafting table through the craft crafting table chain, then returns an S-signal directly to the failed source node.',
        activationCount: Math.max(1, targetCraftNodeIds.length),
        chainIds: [...affectedChainIds],
        depths: [3],
        executable: true,
        executableCommands: [],
        skills: [{ command: 'failure.crafting_table_context', args: [] }],
        successCondition: 'A crafting table is present in inventory, then the failed source craft node is retried by S-signal.',
        failureCondition: 'The craft crafting table chain or direct fallback command cannot produce a crafting table.',
        blueEdgeTarget: craftingTableInstructionNodeId,
        redEdgeTarget: null,
        visualFamilyKey: 'failure:crafting_table_context',
    });

    for (const nodeId of targetCraftNodeIds) {
        const node = nodeMap.get(nodeId);
        upsertEdge(edgeMap, {
            id: `${nodeId}->${craftingFailureNodeId}:failure:missing-crafting-table`,
            source: nodeId,
            target: craftingFailureNodeId,
            type: 'failure',
            color: 'red',
            weight: 0.8,
            chainIds: node?.chainIds || [],
            edgeKind: 'short_term_memory_crafting_failure',
            label: 'crafting table missing',
            condition: 'craft failed because no usable crafting table was available',
        });
    }

    if (craftingTableTarget) {
        upsertEdge(edgeMap, {
            id: `${craftingFailureNodeId}->${craftingTableInstructionNodeId}:success:craft-table-repair`,
            source: craftingFailureNodeId,
            target: craftingTableInstructionNodeId,
            type: 'success',
            color: 'blue',
            weight: 0.7,
            chainIds: [...affectedChainIds, craftingTableTarget.chainId],
            edgeKind: 'crafting_table_failure_repair_route',
            label: 'craft crafting table',
            condition: 'failure decoder selects craft crafting table for missing crafting table context',
            callsChain: craftingTableTarget.instruction,
            targetChainName: craftingTableTarget.instruction,
            targetInstructionNodeId: craftingTableInstructionNodeId,
        });
    }
}

function macroHelperNodeId(agentName, role, key) {
    const safeKey = String(key || role)
        .toLowerCase()
        .replace(/[^a-z0-9_]+/g, '_')
        .replace(/^_+|_+$/g, '');
    return `agent:${agentName}:macro:${role}:${safeKey}`;
}

function addCollectMacroExpansion({ agentName, chainId, macroNodeId, macro, nodeMap, edgeMap }) {
    if (!macro) {
        return null;
    }

    const pureActionNodeId = macroHelperNodeId(agentName, 'pure-action', `collect_${macro.blockToBreak}`);
    const numericalNodeId = macroHelperNodeId(agentName, 'number', macro.targetCount);
    const verifierNodeId = macroHelperNodeId(agentName, 'verifier', `inventory_${macro.verifyItem}_increased`);
    const connectedMacroNodeIds = [macroNodeId];

    upsertNode(nodeMap, {
        id: pureActionNodeId,
        type: 'macro-helper',
        category: 'pure-action',
        macroRole: 'PureActionNode',
        label: `collect ${humanizeToken(macro.blockToBreak)}`,
        name: `collect ${humanizeToken(macro.blockToBreak)}`,
        detail: `Pure action used by collect macros: ${macro.pureActionCommand}.`,
        rawCommand: macro.pureActionCommand,
        activationCount: 1,
        chainIds: [chainId],
        depths: [-0.5],
        executable: true,
        executableCommands: [macro.pureActionCommand],
        skills: commandToSkillPayload(macro.pureActionCommand) ? [commandToSkillPayload(macro.pureActionCommand)] : [],
        itemName: macro.blockToBreak,
        blockToBreak: macro.blockToBreak,
        verifyItem: macro.verifyItem,
        pureActionCommand: macro.pureActionCommand,
        successCondition: 'A verifier node must confirm inventory increased after this action.',
        repeatCondition: macro.repeatCondition,
        repairCondition: macro.repairCondition,
        failCondition: macro.failCondition,
        connectedMacroNodeIds,
        hardFields: ['pureActionCommand', 'successCondition'],
        softFields: ['repeatCondition', 'repairCondition', 'failCondition'],
    });

    upsertNode(nodeMap, {
        id: numericalNodeId,
        type: 'macro-helper',
        category: 'numerical',
        macroRole: 'NumericalNode',
        label: macro.numericalLabel,
        name: macro.numericalLabel,
        detail: `Target counter for collect macros requiring ${macro.targetCount} ${macro.verifyItem}.`,
        activationCount: 1,
        chainIds: [chainId],
        depths: [-0.5],
        executable: false,
        executableCommands: [],
        itemName: macro.verifyItem,
        blockToBreak: macro.blockToBreak,
        verifyItem: macro.verifyItem,
        targetCount: macro.targetCount,
        currentCounter: null,
        successCondition: `current counter reaches ${macro.targetCount}`,
        repeatCondition: 'current counter is below target after verified progress',
        repairCondition: macro.repairCondition,
        failCondition: macro.failCondition,
        connectedMacroNodeIds,
        hardFields: ['targetCount'],
        softFields: ['currentCounter', 'repeatCondition', 'repairCondition', 'failCondition'],
    });

    upsertNode(nodeMap, {
        id: verifierNodeId,
        type: 'macro-helper',
        category: 'verifier',
        macroRole: 'VerifierNode',
        label: `inventory ${humanizeToken(macro.verifyItem)} increased`,
        name: `inventory ${humanizeToken(macro.verifyItem)} increased`,
        detail: `Checks inventory ${macro.verifyItem} before and after each pure action.`,
        activationCount: 1,
        chainIds: [chainId],
        depths: [-0.5],
        executable: false,
        executableCommands: [],
        itemName: macro.verifyItem,
        blockToBreak: macro.blockToBreak,
        verifyItem: macro.verifyItem,
        successCondition: macro.successCondition,
        repeatCondition: macro.repeatCondition,
        repairCondition: macro.repairCondition,
        failCondition: macro.failCondition,
        connectedMacroNodeIds,
        hardFields: ['successCondition'],
        softFields: ['repeatCondition', 'repairCondition', 'failCondition'],
    });

    [
        { id: pureActionNodeId, role: 'pure-action' },
        { id: numericalNodeId, role: 'number' },
        { id: verifierNodeId, role: 'verifier' },
    ].forEach((target) => {
        upsertEdge(edgeMap, {
            id: `${macroNodeId}->${target.id}`,
            source: macroNodeId,
            target: target.id,
            type: 'macro-special',
            role: target.role,
            weight: 0.35,
            chainIds: [chainId],
        });
    });

    return {
        ...macro,
        pureActionNodeId,
        numericalNodeId,
        verifierNodeId,
        currentCounter: null,
    };
}

function buildCollectVisualMetadata(input) {
    const macro = parseCollectMacroNode(input);
    if (!macro) {
        return null;
    }

    const displayBlock = macro.outputFamily === 'logs' ? 'logs' : humanizeToken(macro.blockToBreak);
    return {
        ...macro,
        normalizedVisualLabel: `collect ${displayBlock}`,
        visualFamilyKey: `collect:${macro.outputFamily || macro.blockToBreak}`,
        displayQuantity: `x${macro.targetCount}`,
        currentCounter: null,
    };
}

function buildAgentMemoryGraph(agentName, agentDir) {
    const memoryPath = path.join(agentDir, 'memory.json');
    const taskMemoryPath = path.join(agentDir, 'task_memories.json');
    const nativeChainPath = path.join(agentDir, 'native_chains.json');

    const episodicMemory = safeReadJson(memoryPath, {}) || {};
    const failureHistory = safeReadJson(path.join(agentDir, 'failure_contexts.json'), { contexts: [] }) || { contexts: [] };
    const failureContexts = Array.isArray(failureHistory.contexts) ? failureHistory.contexts : [];
    const nativeEntries = projectNativePortalReplay(projectNativeCompositions(
        expandNativeProcedures(normalizeTaskEntries(safeReadJson(nativeChainPath, {})))), agentDir);
    const seenEntryIds = new Set();
    const taskEntries = [
        ...nativeEntries,
        ...normalizeTaskEntries(safeReadJson(taskMemoryPath, {})),
    ].filter((entry) => {
        if (!entry?.instruction || isSyntheticLatestSessionEntry(entry)) return false;
        const identity = String(entry.id || entry.instruction);
        if (seenEntryIds.has(identity)) return false;
        seenEntryIds.add(identity);
        return true;
    });
    const summaryText = typeof episodicMemory.memory === 'string' ? episodicMemory.memory.trim() : '';

    if (!summaryText && taskEntries.length === 0) {
        return null;
    }

    const nodeMap = new Map();
    const edgeMap = new Map();
    const chains = [];
    const allChainIds = [];

    const chainEntries = taskEntries;

    const chainInstructionTargets = new Map();
    chainEntries.forEach((entry, entryIndex) => {
        const chainId = entry.id || `chain-${entryIndex + 1}`;
        const instructionNodeId = `agent:${agentName}:instruction:${chainId}`;
        const target = {
            chainId,
            entry,
            instructionNodeId,
            instruction: entry.instruction,
        };
        chainLookupNames(entry).forEach((name) => {
            const normalized = normalizeChainLookupText(name);
            if (normalized && !chainInstructionTargets.has(normalized)) {
                chainInstructionTargets.set(normalized, target);
            }
        });
    });

    const resolveRunChainTarget = (command) => {
        const targetChainName = parseRunChainTarget(command);
        if (!targetChainName) {
            return null;
        }
        const normalized = normalizeChainLookupText(targetChainName);
        const variants = uniq([
            normalized,
            normalized.replace(/^goal /, ''),
            `goal ${normalized}`,
        ].filter(Boolean));
        for (const variant of variants) {
            const target = chainInstructionTargets.get(variant);
            if (target) {
                return {
                    ...target,
                    targetChainName,
                    targetInstructionNodeId: target.instructionNodeId,
                    command,
                };
            }
        }
        for (const [candidateName, target] of chainInstructionTargets.entries()) {
            if (
                normalized.length > 0 &&
                (candidateName.includes(normalized) || normalized.includes(candidateName))
            ) {
                return {
                    ...target,
                    targetChainName,
                    targetInstructionNodeId: target.instructionNodeId,
                    command,
                };
            }
        }
        return null;
    };

    const resolveDisplayChainTarget = (spec, command = '') => {
        const reference = String(spec?.display_chain_reference || spec?.displayChainReference || '').trim();
        if (!reference) {
            return null;
        }
        const byId = chainEntries.find((entry) => String(entry?.id || '') === reference);
        const target = byId || chainInstructionTargets.get(normalizeChainLookupText(reference))?.entry;
        if (!target) {
            return null;
        }
        const chainId = target.id;
        return {
            chainId,
            entry: target,
            instructionNodeId: `agent:${agentName}:instruction:${chainId}`,
            instruction: target.instruction,
            targetChainName: target.instruction,
            targetInstructionNodeId: `agent:${agentName}:instruction:${chainId}`,
            command,
            displayOnly: true,
        };
    };

    const attachSubchainCall = (sourceId, call) => {
        const sourceNode = nodeMap.get(sourceId);
        if (!sourceNode) {
            return;
        }
        sourceNode.subchainCalls = uniqObjects([...(sourceNode.subchainCalls || []), call]);
    };

    chainEntries.forEach((entry, entryIndex) => {
        const chainId = entry.id || `chain-${entryIndex + 1}`;
        const origin = normalizeChainOrigin(entry.origin);
        const instructionNodeId = `agent:${agentName}:instruction:${chainId}`;
        const replaySteps = Array.isArray(entry.replay_steps) ? entry.replay_steps : [];
        const structuredSpecs = Array.isArray(entry.instruction_chain_nodes) ? entry.instruction_chain_nodes : [];
        const structuredNodeId = (spec, index) =>
            (spec.memory_signal?.graph_canonicalize && spec.command
                ? canonicalVisualCommandNodeId(agentName, spec.command)
                : null) ||
            `agent:${agentName}:chain-node:${chainId}:${slugifyNodeKey(spec.key || spec.id || spec.label || `step_${index + 1}`)}`;
        const firstStepUnit = !structuredSpecs.length && replaySteps[0] ? commandToMemoryUnit(replaySteps[0]) : null;
        const firstReplaySubchainTarget = !structuredSpecs.length && replaySteps[0]
            ? resolveRunChainTarget(replaySteps[0])
            : null;
        const firstStructuredSubchainTarget = structuredSpecs[0]?.command
            ? resolveRunChainTarget(structuredSpecs[0].command) || resolveDisplayChainTarget(structuredSpecs[0], structuredSpecs[0].command)
            : null;
        const firstStepNodeId = structuredSpecs[0]
            ? firstStructuredSubchainTarget
                ? instructionReferenceNodeId(agentName, chainId, structuredSpecs[0].key || structuredSpecs[0].id || structuredSpecs[0].label || 'step_1', 0, firstStructuredSubchainTarget)
                : structuredNodeId(structuredSpecs[0], 0)
            : firstReplaySubchainTarget
                ? instructionReferenceNodeId(agentName, chainId, firstReplaySubchainTarget.targetChainName, 0, firstReplaySubchainTarget)
                : (firstStepUnit ? `agent:${agentName}:unit:${firstStepUnit.key}` : null);
        const failureNodeId = `agent:${agentName}:chain-node:${chainId}:failure`;
        const recentFailureContexts = failureContexts
            .filter((context) => context.chain_id === chainId || context.chain_name === entry.instruction)
            .slice(0, 5);
        allChainIds.push(chainId);

        upsertNode(nodeMap, {
            id: instructionNodeId,
            type: 'instruction',
            label: entry.instruction,
            originalLabel: entry.instruction,
            name: entry.instruction,
            detail: entry.instruction,
            instructionName: entry.instruction,
            goalName: entry.instruction,
            canonicalInstructionStarter: true,
            originalInstructionNode: true,
            visualRole: 'instruction',
            visualShape: 'square',
            activationCount: 1,
            chainIds: [chainId],
            depths: [0],
            executable: false,
            executableCommands: [],
            skills: [],
            expandsTo: firstStepNodeId ? [firstStepNodeId] : [],
            requiredItems: [],
            successCondition: firstStepNodeId
                ? 'All ordered executable child nodes complete successfully.'
                : 'No executable child nodes are recorded.',
            failureRepairStrategy: firstStepNodeId
                ? 'Expand into ordered child nodes; stop and report the first child failure.'
                : 'Mark as a non-executable leaf until concrete child nodes are added.',
            sourceActionIndices: [],
            failureCondition: 'Any child node fails or no executable path exists.',
            blueEdgeTarget: firstStepNodeId,
            redEdgeTarget: failureNodeId,
            visualFamilyKey: `instruction:${chainId}`,
            hardFields: ['expandsTo'],
            softFields: ['instructionName'],
        });

        upsertNode(nodeMap, {
            id: failureNodeId,
            type: 'failure',
            category: 'failure',
            label: 'failure',
            originalLabel: 'failure',
            name: 'failure',
            detail: 'Active deterministic v1 failure node. Decodes structured failure context, routes known repairs, then returns an S-signal directly to the failed source node.',
            activationCount: 1,
            chainIds: [chainId],
            depths: [structuredSpecs.length ? structuredSpecs.length + 1 : replaySteps.length + 1],
            executable: true,
            executableCommands: [],
            skills: [{ command: 'failure.output_failed', args: [] }],
            successCondition: 'Known failure reason is repaired and source node S-signal resumes.',
            failureCondition: 'Unknown reason or repair circuit fails; output failed.',
            decoderRules: [
                'missing_or_unusable_crafting_table',
                'missing_craft_requirements',
                'missing_water_bucket',
                'pathfinding_or_runtime_failure',
            ],
            repairRoutes: [
                'runChain("craft crafting table")',
                'craft/acquire parsed missing requirements',
                'runChain("craft a water bucket")',
            ],
            recentFailureContexts,
            lastDecodedReason: recentFailureContexts[0]?.reason_type || null,
            hardFields: ['successCondition'],
            softFields: ['decoderRules', 'repairRoutes', 'recentFailureContexts'],
        });

        upsertEdge(edgeMap, {
            id: `${instructionNodeId}->${failureNodeId}:failure`,
            source: instructionNodeId,
            target: failureNodeId,
            type: 'failure',
            color: 'red',
            weight: 0.45,
            chainIds: [chainId],
        });

        const observedByCommand = new Map();
        if (Array.isArray(entry.observed_steps)) {
            entry.observed_steps.forEach((step) => {
                if (step?.command && !observedByCommand.has(step.command)) {
                    observedByCommand.set(step.command, step);
                }
            });
        }

        const chainSteps = [];

        const addStepFailureEdge = (nodeId, targetId = failureNodeId, metadata = {}) => {
            upsertEdge(edgeMap, {
                id: `${nodeId}->${targetId}:failure`,
                source: nodeId,
                target: targetId,
                type: 'failure',
                color: 'red',
                weight: targetId === failureNodeId ? 0.45 : 0.8,
                chainIds: [chainId],
                ...metadata,
            });
        };

        const addStepSuccessEdge = (sourceId, targetId, metadata = {}) => {
            if (!targetId) return;
            upsertEdge(edgeMap, {
                id: `${sourceId}->${targetId}:success`,
                source: sourceId,
                target: targetId,
                type: 'success',
                color: 'blue',
                weight: 1,
                chainIds: [chainId],
                ...metadata,
            });
        };

        if (structuredSpecs.length) {
            const subchainTargetByKey = new Map();
            const specIdByKey = new Map(structuredSpecs.map((spec, index) => {
                const key = spec.key || spec.id || spec.label || `step_${index + 1}`;
                const subchainTarget = spec.command
                    ? resolveRunChainTarget(spec.command) || resolveDisplayChainTarget(spec, spec.command)
                    : resolveDisplayChainTarget(spec);
                if (subchainTarget) {
                    subchainTargetByKey.set(key, subchainTarget);
                }
                return [
                    key,
                    subchainTarget
                        ? instructionReferenceNodeId(agentName, chainId, key, index, subchainTarget)
                        : structuredNodeId(spec, index),
                ];
            }));

            structuredSpecs.forEach((spec, stepIndex) => {
                const key = spec.key || spec.id || spec.label || `step_${stepIndex + 1}`;
                const nodeId = specIdByKey.get(key);
                const subchainTarget = subchainTargetByKey.get(key) || null;
                const successTarget = spec.blue_edge_target || spec.success_edge_target || spec.next || null;
                const failureTarget = spec.red_edge_target || spec.failure_edge_target || 'failure';
                const successNodeId = successTarget ? specIdByKey.get(successTarget) || failureNodeId : null;
                const failureTargetNodeId = failureTarget === 'failure'
                    ? failureNodeId
                    : specIdByKey.get(failureTarget) || failureNodeId;
                const command = spec.command || '';
                const executionMeta = command
                    ? executableNodeMetadata(command)
                    : {
                        skills: spec.internal_skill ? [{ command: spec.internal_skill, args: [] }] : [],
                        requiredItems: [],
                        successCondition: spec.success_condition || 'Explicit success condition must be satisfied.',
                        repeatCondition: spec.repeat_condition || null,
                        repairCondition: spec.repair_condition || null,
                        failCondition: spec.failure_condition || null,
                        failureRepairStrategy: spec.failure_condition || 'Fire red dotted edge.',
                        hardFields: spec.internal_skill ? ['skills', 'successCondition'] : ['successCondition'],
                        softFields: ['failureCondition', 'storedOutputs'],
                    };
                if (subchainTarget) {
                    const callMetadata = {
                        subchain: true,
                        edgeKind: 'subchain',
                        label: subchainTarget.displayOnly ? 'replay display reference' : 'runChain',
                        command,
                        callsChain: subchainTarget.targetChainName,
                        targetChainName: subchainTarget.targetChainName,
                        targetInstructionNodeId: subchainTarget.targetInstructionNodeId,
                        visualTarget: subchainTarget.targetInstructionNodeId,
                    };
                    upsertNode(nodeMap, {
                        id: nodeId,
                        type: 'instruction',
                        category: 'instruction',
                        label: spec.label || subchainTarget.instruction || key,
                        originalLabel: spec.label || subchainTarget.instruction || key,
                        name: spec.label || subchainTarget.instruction || key,
                        detail: spec.detail || spec.success_condition || (subchainTarget.displayOnly
                            ? `Replay the generated log; show ${subchainTarget.targetChainName} as its display projection.`
                            : `Run instruction chain ${subchainTarget.targetChainName}.`),
                        rawCommand: command,
                        instructionName: spec.label || subchainTarget.instruction || key,
                        activationCount: 1,
                        chainIds: [chainId],
                        depths: [stepIndex + 1],
                        executable: true,
                        executableCommands: command ? [command] : [],
                        skills: executionMeta.skills,
                        requiredItems: executionMeta.requiredItems,
                        successCondition: spec.success_condition || (subchainTarget.displayOnly
                            ? 'The generated replay log completes successfully.'
                            : `Instruction chain ${subchainTarget.targetChainName} completes successfully.`),
                        failureCondition: spec.failure_condition || `Instruction chain ${subchainTarget.targetChainName} fails.`,
                        blueEdgeTarget: successNodeId,
                        redEdgeTarget: failureTargetNodeId,
                        subchainReference: true,
                        displayOnlyReference: Boolean(subchainTarget.displayOnly),
                        visualRole: 'instruction',
                        visualShape: 'square',
                        callsChain: subchainTarget.targetChainName,
                        targetChainName: subchainTarget.targetChainName,
                        targetInstructionNodeId: subchainTarget.targetInstructionNodeId,
                        canonicalInstructionNodeId: subchainTarget.targetInstructionNodeId,
                        visualFamilyKey: `instruction-reference:${chainId}:${key}`,
                        subchainCalls: [callMetadata],
                        hardFields: ['successCondition', 'failureCondition'],
                        softFields: ['instructionName', 'subchainCalls'],
                    });
                    attachSubchainCall(nodeId, callMetadata);
                    if (stepIndex === 0) {
                        addStepSuccessEdge(instructionNodeId, nodeId);
                    }
                    addStepSuccessEdge(nodeId, successNodeId);
                    addStepFailureEdge(nodeId, failureTargetNodeId, {
                        edgeKind: 'subchain_failure',
                        command,
                        callsChain: subchainTarget.targetChainName,
                        targetChainName: subchainTarget.targetChainName,
                        targetInstructionNodeId: subchainTarget.targetInstructionNodeId,
                    });
                    upsertEdge(edgeMap, {
                        id: `${nodeId}->${subchainTarget.targetInstructionNodeId}:instruction-reference`,
                        source: nodeId,
                        target: subchainTarget.targetInstructionNodeId,
                        type: 'instruction-reference',
                        color: 'yellow',
                        weight: 0.32,
                        chainIds: [chainId],
                        reference: true,
                        label: subchainTarget.displayOnly ? 'replay display reference' : 'instruction reference',
                        command,
                        callsChain: subchainTarget.targetChainName,
                        targetChainName: subchainTarget.targetChainName,
                        targetInstructionNodeId: subchainTarget.targetInstructionNodeId,
                        canonicalInstructionNodeId: subchainTarget.targetInstructionNodeId,
                        edgeKind: 'instruction_reference',
                    });
                    chainSteps.push({
                        index: stepIndex + 1,
                        nodeId,
                        label: spec.label || subchainTarget.instruction || key,
                        detail: spec.detail || spec.success_condition || `Run instruction chain ${subchainTarget.targetChainName}.`,
                        rawCommand: command,
                        category: spec.category || spec.type || 'subchain',
                        executableCommands: command ? [command] : [],
                        skills: executionMeta.skills,
                        feedback: '',
                        ok: true,
                        callsChain: subchainTarget.targetChainName,
                        targetChainName: subchainTarget.targetChainName,
                        targetInstructionNodeId: subchainTarget.targetInstructionNodeId,
                    });
                    return;
                }

                const collectVisual = buildCollectVisualMetadata({
                    rawCommand: command,
                    label: spec.label || key,
                    success_mode: spec.success_mode || spec.successMode || null,
                });
                upsertNode(nodeMap, {
                    id: nodeId,
                    type: spec.type || 'memory-unit',
                    category: spec.category || spec.type || 'skill',
                    label: spec.label || key,
                    originalLabel: spec.label || key,
                    name: spec.label || key,
                    detail: spec.detail || spec.success_condition || spec.label || key,
                    rawCommand: command,
                    commandTemplate: spec.command_template || spec.commandTemplate || (String(command || '').includes('{{') ? command : null),
                    lastResolvedCommand: spec.last_resolved_command || spec.lastResolvedCommand || null,
                    bindingKey: spec.binding_key || spec.bindingKey || null,
                    internalSkill: spec.internal_skill || spec.internalSkill || null,
                    activationCount: 1,
                    chainIds: [chainId],
                    depths: [stepIndex + 1],
                    feedback: '',
                    executable: spec.executable !== false,
                    executableCommands: command ? [command] : [],
                    skills: executionMeta.skills,
                    requiredItems: executionMeta.requiredItems,
                    successCondition: spec.success_condition || executionMeta.successCondition,
                    repeatCondition: spec.repeat_condition || executionMeta.repeatCondition,
                    repairCondition: spec.repair_condition || executionMeta.repairCondition,
                    failCondition: spec.fail_condition || executionMeta.failCondition,
                    failureCondition: spec.failure_condition || executionMeta.failCondition || 'Fire red dotted edge if success condition is not satisfied.',
                    failureRepairStrategy: executionMeta.failureRepairStrategy,
                    blueEdgeTarget: successNodeId,
                    redEdgeTarget: failureTargetNodeId,
                    storedOutputs: spec.stored_outputs || [],
                    outputItem: spec.output_item || spec.outputItem || null,
                    requiredQuantity: spec.required_quantity || spec.requiredQuantity || spec.target_count || spec.targetCount || null,
                    targetItem: spec.target_item || spec.targetItem || spec.output_item || spec.outputItem || null,
                    maxAttempts: spec.max_attempts || spec.maxAttempts || null,
                    signalModeSupported: Array.isArray(spec.signal_mode_supported)
                        ? spec.signal_mode_supported
                        : Array.isArray(spec.signalModeSupported)
                            ? spec.signalModeSupported
                            : [],
                    sourceActionIndices: [stepIndex + 1],
                    macro: collectVisual,
                    normalizedVisualLabel: collectVisual?.normalizedVisualLabel || null,
                    visualFamilyKey: collectVisual?.visualFamilyKey || `${spec.category || spec.type || 'skill'}:${slugifyNodeKey(spec.label || key)}`,
                    displayQuantity: collectVisual?.displayQuantity || null,
                    itemName: collectVisual?.verifyItem || spec.output_item || spec.target_item || null,
                    blockToBreak: collectVisual?.blockToBreak || spec.block_to_break || spec.blockToBreak || null,
                    verifyItem: collectVisual?.verifyItem || spec.verify_item || spec.verifyItem || null,
                    outputFamily: collectVisual?.outputFamily || spec.output_family || spec.outputFamily || null,
                    targetCount: collectVisual?.targetCount || spec.target_count || spec.targetCount || null,
                    currentCounter: collectVisual?.currentCounter ?? null,
                    pureActionCommand: collectVisual?.pureActionCommand || spec.pure_command || spec.pureCommand || null,
                    actionLines: Array.isArray(spec.action_lines)
                        ? spec.action_lines
                        : Array.isArray(spec.actionLines)
                            ? spec.actionLines
                            : typeof spec.action_log === 'string'
                                ? spec.action_log.split(/\r?\n/).filter(Boolean)
                                : [],
                    actionCoordinateMode: spec.action_coordinate_mode || spec.coordinate_mode || spec.actionCoordinateMode || null,
                    visualRole: spec.visual_role || spec.visualRole || null,
                    visualShape: spec.visual_shape || spec.visualShape || null,
                    portalReplayLineIndex: spec.portal_replay_line_index || spec.portalReplayLineIndex || null,
                    portalReplaySegmentEndLine: spec.portal_replay_segment_end_line || spec.portalReplaySegmentEndLine || null,
                    portalReplayTemplateFile: spec.portal_replay_template_file || spec.portalReplayTemplateFile || null,
                    portalReplayOutputFile: spec.portal_replay_output_file || spec.portalReplayOutputFile || null,
                    portalReplaySource: spec.portal_replay_source || spec.portalReplaySource || null,
                    targetFluid: spec.target_fluid || spec.targetFluid || null,
                    relativeCoord: spec.relative_coord || spec.relativeCoord || null,
                    pinSource: spec.pin_source || spec.pinSource || null,
                    pinOutput: spec.pin_output || spec.pinOutput ||
                        (typeof spec.stores_pin === 'string' ? spec.stores_pin : null) ||
                        (typeof spec.storesPin === 'string' ? spec.storesPin : null),
                    pinFinder: spec.pin_finder || spec.pinFinder || null,
                    naturalLanguageAlgorithm: spec.natural_language_algorithm || spec.algorithm_description || spec.algorithm || null,
                    semanticText: spec.semantic_text || spec.semanticText || null,
                    hardFields: executionMeta.hardFields,
                    softFields: executionMeta.softFields,
                });

                if (stepIndex === 0) {
                    addStepSuccessEdge(instructionNodeId, nodeId);
                }
                addStepSuccessEdge(nodeId, successNodeId);
                addStepFailureEdge(nodeId, failureTargetNodeId);

                chainSteps.push({
                    index: stepIndex + 1,
                    nodeId,
                    label: spec.label || key,
                    originalLabel: spec.label || key,
                    normalizedVisualLabel: collectVisual?.normalizedVisualLabel || null,
                    displayQuantity: collectVisual?.displayQuantity || null,
                    detail: spec.detail || spec.success_condition || '',
                    rawCommand: command,
                    category: spec.category || spec.type || 'skill',
                    executableCommands: command ? [command] : [],
                    skills: executionMeta.skills,
                    outputItem: spec.output_item || spec.outputItem || null,
                    requiredQuantity: spec.required_quantity || spec.requiredQuantity || null,
                    targetItem: spec.target_item || spec.targetItem || null,
                    maxAttempts: spec.max_attempts || spec.maxAttempts || null,
                    signalModeSupported: Array.isArray(spec.signal_mode_supported)
                        ? spec.signal_mode_supported
                        : Array.isArray(spec.signalModeSupported)
                            ? spec.signalModeSupported
                            : [],
                    feedback: '',
                    ok: true,
                });
            });
        } else {
            let previousNodeId = instructionNodeId;

            replaySteps.forEach((command, stepIndex) => {
            const subchainTarget = resolveRunChainTarget(command);
            if (subchainTarget) {
                const nodeId = instructionReferenceNodeId(agentName, chainId, subchainTarget.targetChainName, stepIndex, subchainTarget);
                const executionMeta = executableNodeMetadata(command);
                upsertNode(nodeMap, {
                    id: nodeId,
                    type: 'instruction',
                    category: 'instruction',
                    label: subchainTarget.instruction,
                    originalLabel: subchainTarget.instruction,
                    name: subchainTarget.instruction,
                    detail: `Run instruction chain ${subchainTarget.targetChainName}.`,
                    rawCommand: command,
                    instructionName: subchainTarget.instruction,
                    activationCount: 1,
                    chainIds: [chainId],
                    depths: [stepIndex + 1],
                    executable: true,
                    executableCommands: [command],
                    skills: executionMeta.skills,
                    expandsTo: [],
                    requiredItems: [],
                    successCondition: `Instruction chain ${subchainTarget.targetChainName} completes successfully.`,
                    failureCondition: `Instruction chain ${subchainTarget.targetChainName} fails.`,
                    blueEdgeTarget: null,
                    redEdgeTarget: failureNodeId,
                    subchainReference: true,
                    callsChain: subchainTarget.targetChainName,
                    targetChainName: subchainTarget.targetChainName,
                    targetInstructionNodeId: subchainTarget.targetInstructionNodeId,
                    canonicalInstructionNodeId: subchainTarget.targetInstructionNodeId,
                    visualFamilyKey: `instruction-reference:${chainId}:${subchainTarget.chainId}`,
                    subchainCalls: [{
                        subchain: true,
                        edgeKind: 'subchain',
                        label: 'runChain',
                        command,
                        callsChain: subchainTarget.targetChainName,
                        targetChainName: subchainTarget.targetChainName,
                        targetInstructionNodeId: subchainTarget.targetInstructionNodeId,
                        visualTarget: subchainTarget.targetInstructionNodeId,
                    }],
                    hardFields: ['expandsTo'],
                    softFields: ['instructionName'],
                });
                const callMetadata = {
                    subchain: true,
                    edgeKind: 'subchain',
                    label: 'runChain',
                    command,
                    callsChain: subchainTarget.targetChainName,
                    targetChainName: subchainTarget.targetChainName,
                    targetInstructionNodeId: subchainTarget.targetInstructionNodeId,
                    visualTarget: subchainTarget.targetInstructionNodeId,
                };
                attachSubchainCall(previousNodeId, callMetadata);
                addStepSuccessEdge(previousNodeId, nodeId);
                addStepFailureEdge(nodeId, failureNodeId, {
                    edgeKind: 'subchain_failure',
                    command,
                    callsChain: subchainTarget.targetChainName,
                    targetChainName: subchainTarget.targetChainName,
                    targetInstructionNodeId: subchainTarget.targetInstructionNodeId,
                });
                upsertEdge(edgeMap, {
                    id: `${nodeId}->${subchainTarget.targetInstructionNodeId}:instruction-reference`,
                    source: nodeId,
                    target: subchainTarget.targetInstructionNodeId,
                    type: 'instruction-reference',
                    color: 'yellow',
                    weight: 0.32,
                    chainIds: [chainId],
                    reference: true,
                    label: 'instruction reference',
                    command,
                    callsChain: subchainTarget.targetChainName,
                    targetChainName: subchainTarget.targetChainName,
                    targetInstructionNodeId: subchainTarget.targetInstructionNodeId,
                    canonicalInstructionNodeId: subchainTarget.targetInstructionNodeId,
                    edgeKind: 'instruction_reference',
                });
                chainSteps.push({
                    index: stepIndex + 1,
                    nodeId,
                    label: subchainTarget.instruction,
                    originalLabel: subchainTarget.instruction,
                    normalizedVisualLabel: null,
                    displayQuantity: null,
                    detail: `Run instruction chain ${subchainTarget.targetChainName}.`,
                    rawCommand: command,
                    category: 'subchain',
                    executableCommands: [command],
                    skills: executionMeta.skills,
                    feedback: observedByCommand.get(command)?.feedback || '',
                    ok: observedByCommand.get(command)?.ok ?? true,
                    callsChain: subchainTarget.targetChainName,
                    targetChainName: subchainTarget.targetChainName,
                    targetInstructionNodeId: subchainTarget.targetInstructionNodeId,
                });
                previousNodeId = nodeId;
                return;
            }
            const unit = commandToMemoryUnit(command);
            const nodeId = `agent:${agentName}:unit:${unit.key}`;
            const observed = observedByCommand.get(command);
            const executionMeta = executableNodeMetadata(unit.rawCommand);
            const macroDetails = buildCollectVisualMetadata(unit.rawCommand);
            const displayLabel = entry.node_label_overrides?.[unit.rawCommand] || unit.label;

            upsertNode(nodeMap, {
                id: nodeId,
                type: 'memory-unit',
                label: displayLabel,
                originalLabel: unit.label,
                name: displayLabel,
                detail: unit.detail,
                rawCommand: unit.rawCommand,
                commandTemplate: unit.commandTemplate || (String(unit.rawCommand || '').includes('{{') ? unit.rawCommand : null),
                lastResolvedCommand: null,
                bindingKey: macroDetails?.bindingKey || unit.bindingKey || null,
                category: unit.category,
                activationCount: 1,
                chainIds: [chainId],
                depths: [stepIndex + 1],
                feedback: observed?.feedback || '',
                executable: Boolean(unit.rawCommand),
                executableCommands: unit.rawCommand ? [unit.rawCommand] : [],
                skills: executionMeta.skills,
                requiredItems: executionMeta.requiredItems,
                successCondition: executionMeta.successCondition,
                repeatCondition: executionMeta.repeatCondition,
                repairCondition: executionMeta.repairCondition,
                failCondition: executionMeta.failCondition,
                failureRepairStrategy: executionMeta.failureRepairStrategy,
                macro: macroDetails,
                itemName: macroDetails?.verifyItem || null,
                blockToBreak: macroDetails?.blockToBreak || null,
                verifyItem: macroDetails?.verifyItem || null,
                outputFamily: macroDetails?.outputFamily || unit.outputFamily || null,
                targetCount: macroDetails?.targetCount || null,
                currentCounter: macroDetails?.currentCounter ?? null,
                pureActionCommand: macroDetails?.pureActionCommand || null,
                sourceActionIndices: [stepIndex + 1],
                failureCondition: executionMeta.failCondition || 'Fire red dotted edge if command feedback fails.',
                blueEdgeTarget: null,
                redEdgeTarget: failureNodeId,
                normalizedVisualLabel: macroDetails?.normalizedVisualLabel || null,
                visualFamilyKey: macroDetails?.visualFamilyKey || `${unit.category}:${unit.key}`,
                displayQuantity: macroDetails?.displayQuantity || null,
                hardFields: executionMeta.hardFields,
                softFields: executionMeta.softFields,
            });

            addStepSuccessEdge(previousNodeId, nodeId);
            addStepFailureEdge(nodeId);

            chainSteps.push({
                index: stepIndex + 1,
                nodeId,
                label: displayLabel,
                originalLabel: unit.label,
                normalizedVisualLabel: macroDetails?.normalizedVisualLabel || null,
                displayQuantity: macroDetails?.displayQuantity || null,
                detail: unit.detail,
                rawCommand: unit.rawCommand,
                category: unit.category,
                executableCommands: unit.rawCommand ? [unit.rawCommand] : [],
                skills: executionMeta.skills,
                macro: macroDetails,
                feedback: observed?.feedback || '',
                ok: observed?.ok ?? true,
            });

            previousNodeId = nodeId;
            });
        }

        for (const nodeId of uniq([instructionNodeId, failureNodeId, ...chainSteps.map((step) => step.nodeId)])) {
            addNodeOrigin(nodeMap.get(nodeId), origin);
        }

        chains.push({
            id: chainId,
            instruction: entry.instruction,
            origin,
            instructionNodeId,
            sourcePlayer: entry.source_player || null,
            createdAt: entry.created_at || null,
            updatedAt: entry.updated_at || null,
            replayCount: entry.replay_count || 0,
            lastScore: typeof entry.last_score === 'number' ? entry.last_score : null,
            chainType: entry.chain_type || 'task-memory',
            stepCount: chainSteps.length,
            orderedNodeIds: uniq([instructionNodeId, ...chainSteps.map((step) => step.nodeId)]),
            steps: chainSteps,
        });
    });

    const deterministicFailureRepairRoutes = [
        { lookup: 'craft a water bucket', label: 'repair water bucket' },
        { lookup: 'acquire flint and steel', label: 'repair flint and steel' },
        { lookup: 'craft a stone shovel', label: 'repair stone shovel' },
    ];
    chainEntries.forEach((entry, entryIndex) => {
        const chainId = entry.id || `chain-${entryIndex + 1}`;
        const failureNodeId = `agent:${agentName}:chain-node:${chainId}:failure`;
        deterministicFailureRepairRoutes.forEach((route) => {
            const target = chainInstructionTargets.get(normalizeChainLookupText(route.lookup));
            if (!target || target.chainId === chainId) {
                return;
            }
            upsertEdge(edgeMap, {
                id: `${failureNodeId}->${target.instructionNodeId}:success:repair:${slugifyNodeKey(route.lookup)}`,
                source: failureNodeId,
                target: target.instructionNodeId,
                type: 'success',
                color: 'blue',
                weight: 0.24,
                chainIds: [chainId],
                edgeKind: 'failure_repair_route',
                label: route.label,
                condition: 'deterministic failure decoder selects this repair route',
                callsChain: target.instruction,
                targetChainName: target.instruction,
                targetInstructionNodeId: target.instructionNodeId,
            });
        });
    });

    const informationEndpointNodeId = (endpoint = {}) => {
        if (endpoint.node_id) {
            return String(endpoint.node_id);
        }
        if (!endpoint.chain_id || !endpoint.node_key) {
            return null;
        }
        return `agent:${agentName}:chain-node:${endpoint.chain_id}:${slugifyNodeKey(endpoint.node_key)}`;
    };

    chainEntries.forEach((entry, entryIndex) => {
        const sourceChainId = entry.id || `chain-${entryIndex + 1}`;
        const informationEdges = Array.isArray(entry.information_edges) ? entry.information_edges : [];
        informationEdges.forEach((infoEdge, edgeIndex) => {
            const source = informationEndpointNodeId({
                node_id: infoEdge.source_node_id,
                chain_id: infoEdge.source_chain_id || sourceChainId,
                node_key: infoEdge.source_node_key,
            });
            const target = informationEndpointNodeId({
                node_id: infoEdge.target_node_id,
                chain_id: infoEdge.target_chain_id,
                node_key: infoEdge.target_node_key,
            });
            if (!source || !target || !nodeMap.has(source) || !nodeMap.has(target)) {
                return;
            }
            const targetChainId = infoEdge.target_chain_id || null;
            const chainIds = uniq([sourceChainId, targetChainId].filter(Boolean));
            upsertEdge(edgeMap, {
                id: infoEdge.id || `${source}->${target}:information-reference:${edgeIndex + 1}`,
                source,
                target,
                type: infoEdge.type || 'information-reference',
                color: 'purple',
                weight: infoEdge.weight || 0.28,
                chainIds,
                reference: true,
                label: infoEdge.label || 'information reference',
                edgeKind: 'information_reference',
                tooltip: Array.isArray(infoEdge.information_keys)
                    ? `information: ${infoEdge.information_keys.join(', ')}`
                    : 'information channel',
            });
        });
    });

    if (existsSync(path.join(agentDir, 'short-term-memory'))) {
        addShortTermMemoryRuntimeSystem(agentName, nodeMap, edgeMap, chains, chainInstructionTargets);
    }

    const signalPath = path.join(agentDir, 'native-signals.jsonl');
    if (existsSync(signalPath)) {
        const observations = readFileSync(signalPath, 'utf8').split('\n').filter(Boolean).flatMap(line => {
            try { return [JSON.parse(line)]; } catch { return []; }
        });
        projectSignalGraph(agentName, observations, nodeMap, edgeMap, upsertNode);
    }
    const graphEdits = applyGraphEditOverlay(agentName, agentDir, nodeMap, edgeMap, chains);
    const originByChainId = new Map(chainEntries.map((entry, entryIndex) => [
        String(entry.id || `chain-${entryIndex + 1}`),
        normalizeChainOrigin(entry.origin),
    ]));
    for (const node of nodeMap.values()) {
        for (const chainId of uniq(node.chainIds || [])) {
            addNodeOrigin(node, originByChainId.get(String(chainId)) || 'human');
        }
        if (!node.origin) {
            addNodeOrigin(node, 'human');
        }
    }

    const edges = [...edgeMap.values()].map((edge) => ({
        ...edge,
        chainIds: uniq(edge.chainIds),
    }));
    const incomingByNode = new Map();
    const outgoingByNode = new Map();
    edges.forEach((edge) => {
        incomingByNode.set(edge.target, uniq([...(incomingByNode.get(edge.target) || []), edge.source]));
        outgoingByNode.set(edge.source, uniq([...(outgoingByNode.get(edge.source) || []), edge.target]));
    });

    const nodes = [...nodeMap.values()].map((node) => ({
        ...node,
        chainIds: uniq(node.chainIds),
        semanticConnections: uniq(node.semanticConnections || []),
        executableCommands: uniq(node.executableCommands || []),
        expandsTo: uniq(node.expandsTo || []),
        skills: uniqObjects(node.skills || []),
        requiredItems: uniq(node.requiredItems || []),
        sourceActionIndices: uniq(node.sourceActionIndices || []),
        subchainCalls: uniqObjects(node.subchainCalls || []),
        hardFields: uniq(node.hardFields || []),
        softFields: uniq(node.softFields || []),
        incomingEdges: uniq([...(node.incomingEdges || []), ...(incomingByNode.get(node.id) || [])]),
        outgoingEdges: uniq([...(node.outgoingEdges || []), ...(outgoingByNode.get(node.id) || [])]),
        depth: average(node.depths),
        sharedAcrossChains: uniq(node.chainIds).length,
    }));
    const nodeById = new Map(nodes.map((node) => [node.id, node]));
    chains.forEach((chain) => {
        const chainEdges = edges.filter((edge) =>
            (edge.type === 'success' || edge.type === 'failure' || edge.type === 'instruction-reference' || edge.type === 'information-reference') &&
            edge.chainIds.includes(chain.id)
        );
        const visibleNodeIds = new Set(chain.orderedNodeIds);
        chainEdges.forEach((edge) => {
            visibleNodeIds.add(edge.source);
            visibleNodeIds.add(edge.target);
        });
        chain.visibleNodeIds = [...visibleNodeIds].filter((nodeId) => nodeById.has(nodeId));
        chain.failureNodeIds = [...new Set(
            chainEdges
                .filter((edge) => edge.type === 'failure')
                .map((edge) => edge.target)
                .filter((nodeId) => nodeById.get(nodeId)?.type === 'failure'),
        )];
        chain.edgeCount = chainEdges.length;
        chain.hasFailureEdges = chainEdges.some((edge) => edge.type === 'failure');
    });

    const memoryUnitCount = nodes.filter((node) => node.type !== 'instruction' && node.type !== 'failure').length;
    const instructionCount = nodes.filter((node) => node.type === 'instruction').length;

    return {
        name: agentName,
        summary: summaryText,
        turnCount: Array.isArray(episodicMemory.turns) ? episodicMemory.turns.length : 0,
        lastSender: episodicMemory.last_sender || null,
        chainCount: chains.length,
        memoryUnitCount,
        instructionCount,
        semanticConceptCount: 0,
        maxDepth: Math.max(0, ...nodes.map((node) => Math.ceil(node.depth || 0))),
        nodes,
        edges,
        visualLinks: [],
        chains,
        editMetadata: {
            file: graphEditPath(agentDir),
            updatedAt: graphEdits.updated_at || null,
            nodeEditCount: Object.keys(graphEdits.nodes || {}).length,
            edgeEditCount: Object.keys(graphEdits.edges || {}).length,
            chunkCount: Array.isArray(graphEdits.chunks) ? graphEdits.chunks.length : 0,
        },
    };
}

export function buildStaticMemoryGraph(options = {}) {
    const botsDir = options.botsDir || path.resolve(process.cwd(), 'bots');
    if (!existsSync(botsDir)) {
        return {
            generatedAt: new Date().toISOString(),
            botsDir,
            totals: {
                agents: 0,
                chains: 0,
                memoryUnits: 0,
            },
            agents: [],
        };
    }

    const agents = readdirSync(botsDir, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => buildAgentMemoryGraph(entry.name, path.join(botsDir, entry.name)))
        .filter(Boolean)
        .sort((left, right) => left.name.localeCompare(right.name));

    return {
        generatedAt: new Date().toISOString(),
        botsDir,
        totals: {
            agents: agents.length,
            chains: agents.reduce((sum, agent) => sum + agent.chainCount, 0),
            memoryUnits: agents.reduce((sum, agent) => sum + agent.memoryUnitCount, 0),
        },
        agents,
    };
}

export function applyMemoryGraphEdit(options = {}) {
    const botsDir = options.botsDir || path.resolve(process.cwd(), 'bots');
    const agentName = String(options.agentName || '').trim();
    if (!agentName) {
        throw new Error('agentName is required');
    }
    const agentDir = path.join(botsDir, agentName);
    const operation = options.operation || {};
    const edits = readGraphEdits(agentDir);
    edits.nodes ||= {};
    edits.edges ||= {};
    edits.deleted_nodes ||= [];
    edits.deleted_edges ||= [];
    edits.chunks ||= [];

    switch (operation.type) {
        case 'move_node': {
            const nodeId = String(operation.nodeId || '').trim();
            if (!nodeId) throw new Error('move_node requires nodeId');
            edits.nodes[nodeId] = {
                ...(edits.nodes[nodeId] || {}),
                id: nodeId,
                visualPosition: {
                    x: Number(operation.x) || 0,
                    y: Number(operation.y) || 0,
                },
            };
            break;
        }
        case 'rename_node': {
            const nodeId = String(operation.nodeId || '').trim();
            const label = String(operation.label || '').trim();
            if (!nodeId) throw new Error('rename_node requires nodeId');
            if (!label) throw new Error('rename_node requires label');
            edits.nodes[nodeId] = {
                ...(edits.nodes[nodeId] || {}),
                id: nodeId,
                label,
                name: label,
            };
            edits.deleted_nodes = edits.deleted_nodes.filter((id) => id !== nodeId);
            break;
        }
        case 'upsert_node': {
            const node = graphEditNodeFromPayload(agentName, operation.node || {});
            updateAutoChunkInstructionFromGraphEdit(agentDir, node);
            edits.nodes[node.id] = {
                ...(edits.nodes[node.id] || {}),
                ...node,
            };
            edits.deleted_nodes = edits.deleted_nodes.filter((id) => id !== node.id);
            break;
        }
        case 'delete_node': {
            const nodeId = String(operation.nodeId || '').trim();
            if (!nodeId) throw new Error('delete_node requires nodeId');
            edits.deleted_nodes = uniq([...(edits.deleted_nodes || []), nodeId]);
            delete edits.nodes[nodeId];
            for (const [edgeId, edge] of Object.entries(edits.edges || {})) {
                if (edge.source === nodeId || edge.target === nodeId) {
                    delete edits.edges[edgeId];
                    edits.deleted_edges = uniq([...(edits.deleted_edges || []), edgeId]);
                }
            }
            break;
        }
        case 'upsert_edge': {
            const edge = graphEditEdgeFromPayload(operation.edge || {});
            if (!edge.source || !edge.target) throw new Error('upsert_edge requires source and target');
            edits.edges[edge.id] = edge;
            edits.deleted_edges = edits.deleted_edges.filter((id) => id !== edge.id);
            break;
        }
        case 'delete_edge': {
            const edgeId = String(operation.edgeId || '').trim();
            if (!edgeId) throw new Error('delete_edge requires edgeId');
            edits.deleted_edges = uniq([...(edits.deleted_edges || []), edgeId]);
            delete edits.edges[edgeId];
            break;
        }
        case 'set_edge_type': {
            const edgeId = String(operation.edgeId || '').trim();
            const nextType = operation.edgeType === 'failure' ? 'failure' : 'success';
            if (!edgeId) throw new Error('set_edge_type requires edgeId');
            const existing = edits.edges[edgeId];
            if (existing) {
                delete edits.edges[edgeId];
                const next = graphEditEdgeFromPayload({
                    ...existing,
                    type: nextType,
                    id: `${existing.source}->${existing.target}:${nextType}`,
                });
                edits.edges[next.id] = next;
                edits.deleted_edges = uniq([...(edits.deleted_edges || []), edgeId]).filter((id) => id !== next.id);
            } else {
                edits.edge_type_overrides ||= {};
                edits.edge_type_overrides[edgeId] = nextType;
            }
            break;
        }
        case 'manual_chunk': {
            const chunkName = String(operation.chunkName || operation.name || '').trim();
            if (!chunkName) throw new Error('manual_chunk requires chunkName');
            const nodeIds = uniq(operation.nodeIds || []);
            if (!nodeIds.length) throw new Error('manual_chunk requires nodeIds');
            edits.chunks.push({
                id: `manual-chunk-${slugifyNodeKey(chunkName)}-${createHash('sha1').update(nodeIds.join('|')).digest('hex').slice(0, 8)}`,
                name: chunkName,
                nodeIds,
                parentChainId: operation.chainId || null,
                created_at: new Date().toISOString(),
            });
            break;
        }
        case 'store_chunk_suggestions': {
            edits.chunk_suggestions = operation.suggestions || [];
            break;
        }
        default:
            throw new Error(`Unsupported graph edit operation "${operation.type || 'unknown'}"`);
    }

    return writeGraphEdits(agentDir, edits);
}

export function serializeAgentGraphToGraphML(agent, options = {}) {
    const graphId = options.graphId || `mindcraft-${agent.name}`;
    const graphLabel = options.graphLabel || `${agent.name} memory network`;

    const keys = [
        { id: 'graph_label', target: 'graph', name: 'label', type: 'string' },
        { id: 'graph_summary', target: 'graph', name: 'summary', type: 'string' },
        { id: 'graph_turn_count', target: 'graph', name: 'turn_count', type: 'int' },
        { id: 'graph_chain_count', target: 'graph', name: 'chain_count', type: 'int' },
        { id: 'graph_generated_at', target: 'graph', name: 'generated_at', type: 'string' },
        { id: 'node_label', target: 'node', name: 'label', type: 'string' },
        { id: 'node_name', target: 'node', name: 'name', type: 'string' },
        { id: 'node_type', target: 'node', name: 'type', type: 'string' },
        { id: 'node_category', target: 'node', name: 'category', type: 'string' },
        { id: 'node_detail', target: 'node', name: 'detail', type: 'string' },
        { id: 'node_raw_command', target: 'node', name: 'raw_command', type: 'string' },
        { id: 'node_command_template', target: 'node', name: 'command_template', type: 'string' },
        { id: 'node_last_resolved_command', target: 'node', name: 'last_resolved_command', type: 'string' },
        { id: 'node_binding_key', target: 'node', name: 'binding_key', type: 'string' },
        { id: 'node_output_family', target: 'node', name: 'output_family', type: 'string' },
        { id: 'node_internal_skill', target: 'node', name: 'internal_skill', type: 'string' },
        { id: 'node_executable', target: 'node', name: 'executable', type: 'int' },
        { id: 'node_executable_commands', target: 'node', name: 'executable_commands', type: 'string' },
        { id: 'node_skills', target: 'node', name: 'skills', type: 'string' },
        { id: 'node_action_lines', target: 'node', name: 'action_lines', type: 'string' },
        { id: 'node_action_coordinate_mode', target: 'node', name: 'action_coordinate_mode', type: 'string' },
        { id: 'node_portal_replay_line_index', target: 'node', name: 'portal_replay_line_index', type: 'int' },
        { id: 'node_portal_replay_segment_end_line', target: 'node', name: 'portal_replay_segment_end_line', type: 'int' },
        { id: 'node_portal_replay_template_file', target: 'node', name: 'portal_replay_template_file', type: 'string' },
        { id: 'node_portal_replay_output_file', target: 'node', name: 'portal_replay_output_file', type: 'string' },
        { id: 'node_portal_replay_source', target: 'node', name: 'portal_replay_source', type: 'string' },
        { id: 'node_target_fluid', target: 'node', name: 'target_fluid', type: 'string' },
        { id: 'node_relative_coord', target: 'node', name: 'relative_coord', type: 'string' },
        { id: 'node_pin_source', target: 'node', name: 'pin_source', type: 'string' },
        { id: 'node_pin_output', target: 'node', name: 'pin_output', type: 'string' },
        { id: 'node_pin_finder', target: 'node', name: 'pin_finder', type: 'string' },
        { id: 'node_natural_language_algorithm', target: 'node', name: 'natural_language_algorithm', type: 'string' },
        { id: 'node_semantic_text', target: 'node', name: 'semantic_text', type: 'string' },
        { id: 'node_visual_role', target: 'node', name: 'visual_role', type: 'string' },
        { id: 'node_visual_shape', target: 'node', name: 'visual_shape', type: 'string' },
        { id: 'node_origin', target: 'node', name: 'origin', type: 'string' },
        { id: 'node_activation_count', target: 'node', name: 'activation_count', type: 'int' },
        { id: 'node_depth', target: 'node', name: 'depth', type: 'double' },
        { id: 'node_shared_across_chains', target: 'node', name: 'shared_across_chains', type: 'int' },
        { id: 'node_chain_ids', target: 'node', name: 'chain_ids', type: 'string' },
        { id: 'edge_type', target: 'edge', name: 'type', type: 'string' },
        { id: 'edge_weight', target: 'edge', name: 'weight', type: 'double' },
        { id: 'edge_chain_ids', target: 'edge', name: 'chain_ids', type: 'string' },
    ];

    const keyXml = keys
        .map((key) => `<key id="${key.id}" for="${key.target}" attr.name="${key.name}" attr.type="${key.type}"/>`)
        .join('\n  ');

    const graphData = [
        ['graph_label', graphLabel],
        ['graph_summary', agent.summary || ''],
        ['graph_turn_count', agent.turnCount || 0],
        ['graph_chain_count', agent.chainCount || 0],
        ['graph_generated_at', options.generatedAt || new Date().toISOString()],
    ]
        .map(([key, value]) => `    <data key="${key}">${escapeXml(value)}</data>`)
        .join('\n');

    const nodeXml = agent.nodes
        .map((node) => {
            const nodeData = [
                ['node_label', node.label || ''],
                ['node_name', node.name || node.label || ''],
                ['node_type', node.type || ''],
                ['node_category', node.category || ''],
                ['node_detail', node.detail || ''],
                ['node_raw_command', node.rawCommand || ''],
                ['node_command_template', node.commandTemplate || ''],
                ['node_last_resolved_command', node.lastResolvedCommand || ''],
                ['node_binding_key', node.bindingKey || ''],
                ['node_output_family', node.outputFamily || ''],
                ['node_internal_skill', node.internalSkill || ''],
                ['node_executable', node.executable ? 1 : 0],
                ['node_executable_commands', (node.executableCommands || []).join('|')],
                ['node_skills', node.skills?.length ? JSON.stringify(node.skills) : ''],
                ['node_action_lines', JSON.stringify(node.actionLines || [])],
                ['node_action_coordinate_mode', node.actionCoordinateMode || ''],
                ['node_portal_replay_line_index', node.portalReplayLineIndex || 0],
                ['node_portal_replay_segment_end_line', node.portalReplaySegmentEndLine || 0],
                ['node_portal_replay_template_file', node.portalReplayTemplateFile || ''],
                ['node_portal_replay_output_file', node.portalReplayOutputFile || ''],
                ['node_portal_replay_source', node.portalReplaySource || ''],
                ['node_target_fluid', node.targetFluid || ''],
                ['node_relative_coord', node.relativeCoord ? JSON.stringify(node.relativeCoord) : ''],
                ['node_pin_source', node.pinSource || ''],
                ['node_pin_output', node.pinOutput || ''],
                ['node_pin_finder', node.pinFinder ? JSON.stringify(node.pinFinder) : ''],
                ['node_natural_language_algorithm', node.naturalLanguageAlgorithm || ''],
                ['node_semantic_text', node.semanticText || ''],
                ['node_visual_role', node.visualRole || ''],
                ['node_visual_shape', node.visualShape || ''],
                ['node_origin', node.origin || ''],
                ['node_activation_count', node.activationCount || 0],
                ['node_depth', node.depth || 0],
                ['node_shared_across_chains', node.sharedAcrossChains || 0],
                ['node_chain_ids', (node.chainIds || []).join('|')],
            ]
                .map(([key, value]) => `      <data key="${key}">${escapeXml(value)}</data>`)
                .join('\n');

            return `    <node id="${escapeXml(node.id)}">\n${nodeData}\n    </node>`;
        })
        .join('\n');

    const edgeXml = agent.edges
        .map((edge, index) => {
            const edgeData = [
                ['edge_type', edge.type || ''],
                ['edge_weight', edge.weight || 1],
                ['edge_chain_ids', (edge.chainIds || []).join('|')],
            ]
                .map(([key, value]) => `      <data key="${key}">${escapeXml(value)}</data>`)
                .join('\n');

            return `    <edge id="e${index}" source="${escapeXml(edge.source)}" target="${escapeXml(edge.target)}">\n${edgeData}\n    </edge>`;
        })
        .join('\n');

    return `<?xml version="1.0" encoding="UTF-8"?>\n<graphml xmlns="http://graphml.graphdrawing.org/xmlns">\n  ${keyXml}\n  <graph id="${escapeXml(graphId)}" edgedefault="directed">\n${graphData}\n${nodeXml ? `${nodeXml}\n` : ''}${edgeXml ? `${edgeXml}\n` : ''}  </graph>\n</graphml>\n`;
}

export function writeStaticMemoryGraphAssets(publicDir, options = {}) {
    const snapshot = buildStaticMemoryGraph(options);
    mkdirSync(publicDir, { recursive: true });
    const exportDir = path.join(publicDir, 'memory-exports');
    mkdirSync(exportDir, { recursive: true });

    const jsonPath = path.join(publicDir, 'memory-graph.snapshot.json');
    const jsPath = path.join(publicDir, 'memory-graph.snapshot.js');

    snapshot.agents.forEach((agent) => {
        const filename = `${slugifyFileName(agent.name)}.graphml`;
        const graphmlPath = path.join(exportDir, filename);
        const graphml = serializeAgentGraphToGraphML(agent, {
            graphId: `mindcraft-${slugifyFileName(agent.name)}`,
            graphLabel: `${agent.name} memory activation graph`,
            generatedAt: snapshot.generatedAt,
        });
        writeFileSync(graphmlPath, graphml, 'utf8');
        agent.exportGraphMLPath = `./memory-exports/${filename}`;
    });

    const json = JSON.stringify(snapshot, null, 2);

    writeFileSync(jsonPath, json, 'utf8');
    writeFileSync(jsPath, `window.MINDCRAFT_STATIC_SNAPSHOT = ${json};\n`, 'utf8');

    return snapshot;
}

export function refreshStaticMemoryGraphAsset(projectRoot = process.cwd()) {
    return writeStaticMemoryGraphAssets(
        path.resolve(projectRoot, 'src/mindcraft/public'),
        { botsDir: path.resolve(projectRoot, 'bots') },
    );
}
