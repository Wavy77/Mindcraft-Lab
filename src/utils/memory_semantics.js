import { WOOD_TYPES } from './mcdata.js';

export const TOOL_FAMILIES = new Set(['sword', 'pickaxe', 'axe', 'shovel', 'hoe', 'firestarter']);

export const BASE_CONCEPT_WEB_IDS = [
    'concept:surface',
    'concept:tree',
    'concept:river',
    'concept:cave',
    'concept:water',
];

const ITEM_FAMILY_OVERRIDES = {
    flint_and_steel: 'firestarter',
};

const MATERIAL_ALIASES = {
    wood: 'wood',
    wooden: 'wood',
    oak: 'wood',
    birch: 'wood',
    spruce: 'wood',
    jungle: 'wood',
    acacia: 'wood',
    dark_oak: 'wood',
    mangrove: 'wood',
    cherry: 'wood',
    bamboo: 'wood',
    crimson: 'wood',
    warped: 'wood',
    cobblestone: 'stone',
    flint: 'flint',
    gravel: 'flint',
    steel: 'iron',
};

export const SEMANTIC_CONCEPT_META = {
    'concept:get_item': { label: 'get item', group: 'intent' },
    'concept:get_weapon': { label: 'get weapon', group: 'intent' },
    'concept:get_tool': { label: 'get tool', group: 'intent' },
    'concept:craft_item': { label: 'craft item', group: 'process' },
    'concept:handoff_item': { label: 'handoff item', group: 'process' },
    'concept:gather_wood': { label: 'gather wood', group: 'process' },
    'concept:gather_stone': { label: 'gather stone', group: 'process' },
    'concept:gather_iron': { label: 'gather iron', group: 'process' },
    'concept:gather_gravel': { label: 'gather gravel', group: 'process' },
    'concept:lava_pool': { label: 'lava pool', group: 'process' },
    'concept:nether_portal': { label: 'nether portal', group: 'object' },
    'concept:surface': { label: 'surface', group: 'place' },
    'concept:tree': { label: 'tree', group: 'place' },
    'concept:river': { label: 'river', group: 'place' },
    'concept:cave': { label: 'cave', group: 'place' },
    'concept:water': { label: 'water', group: 'material' },
    'concept:wood': { label: 'wood', group: 'material' },
    'concept:stone': { label: 'stone', group: 'material' },
    'concept:iron': { label: 'iron', group: 'material' },
    'concept:flint': { label: 'flint', group: 'material' },
    'concept:sword': { label: 'sword', group: 'object' },
    'concept:axe': { label: 'axe', group: 'object' },
    'concept:pickaxe': { label: 'pickaxe', group: 'object' },
    'concept:shovel': { label: 'shovel', group: 'object' },
    'concept:hoe': { label: 'hoe', group: 'object' },
    'concept:firestarter': { label: 'firestarter', group: 'object' },
};

function normalizeText(text) {
    return String(text || '')
        .toLowerCase()
        .replace(/[^a-z0-9_ ]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function addConcept(concepts, conceptId) {
    if (conceptId && SEMANTIC_CONCEPT_META[conceptId]) {
        concepts.add(conceptId);
    }
}

function inferMaterialFromText(normalizedText) {
    if (!normalizedText) {
        return null;
    }

    if (/\b(wood|wooden|oak|birch|spruce|jungle|acacia|dark oak|mangrove|cherry|bamboo)\b/.test(normalizedText)) {
        return 'wood';
    }
    if (/\b(stone|cobblestone)\b/.test(normalizedText)) {
        return 'stone';
    }
    if (/\b(iron|raw iron|iron ore)\b/.test(normalizedText)) {
        return 'iron';
    }
    if (/\b(flint|gravel|flint and steel|flint_and_steel)\b/.test(normalizedText)) {
        return 'flint';
    }

    return null;
}

function inferFamilyFromText(normalizedText) {
    if (!normalizedText) {
        return null;
    }

    if (/\b(flint and steel|flint_and_steel|firestarter|lighter)\b/.test(normalizedText)) {
        return 'firestarter';
    }

    for (const family of TOOL_FAMILIES) {
        const familyPattern = new RegExp(`\\b${family.replace('_', ' ')}\\b`);
        if (familyPattern.test(normalizedText)) {
            return family;
        }
    }

    return null;
}

function addFamilyRoleConcepts(concepts, family) {
    if (!family) {
        return;
    }

    addConcept(concepts, `concept:${family}`);
    if (family === 'sword') {
        addConcept(concepts, 'concept:get_weapon');
    }
    else if (TOOL_FAMILIES.has(family)) {
        addConcept(concepts, 'concept:get_tool');
    }
}

function addMaterialConcepts(concepts, materialTag) {
    if (!materialTag) {
        return;
    }
    if (materialTag === 'water') {
        return;
    }

    addConcept(concepts, `concept:${materialTag}`);
}

function addBlockGatherConcepts(concepts, blockName) {
    const normalized = String(blockName || '')
        .toLowerCase()
        .replace(/^minecraft:/, '')
        .trim();
    if (!normalized) {
        return;
    }

    if (
        normalized.endsWith('_log') ||
        normalized.endsWith('_planks') ||
        normalized === 'wood' ||
        normalized === 'crafting_table' ||
        WOOD_TYPES.some((type) => normalized.startsWith(`${type}_`))
    ) {
        addConcept(concepts, 'concept:wood');
        addConcept(concepts, 'concept:gather_wood');
        return;
    }

    if (
        normalized === 'stone' ||
        normalized === 'cobblestone' ||
        normalized.startsWith('stone_')
    ) {
        addConcept(concepts, 'concept:stone');
        addConcept(concepts, 'concept:gather_stone');
        return;
    }

    if (normalized.includes('iron')) {
        addConcept(concepts, 'concept:iron');
        addConcept(concepts, 'concept:gather_iron');
        return;
    }

    if (normalized === 'gravel' || normalized.includes('flint')) {
        addConcept(concepts, 'concept:flint');
        addConcept(concepts, 'concept:gather_gravel');
    }
}

export function parseCraftedItem(command) {
    const match = String(command || '').match(/^!craftRecipe\("([^"]+)"/);
    const item = match?.[1] || null;
    return item && !item.includes('{{') ? item : null;
}

export function parseGivenItem(command) {
    const match = String(command || '').match(/^!givePlayer\("([^"]+)",\s*"([^"]+)"/);
    return match?.[2] || null;
}

export function parseSearchedBlock(command) {
    const match = String(command || '').match(/^!searchForBlock\("([^"]+)"/);
    return match?.[1] || null;
}

export function parseCollectedBlock(command) {
    const match = String(command || '').match(/^!collectBlocks\("([^"]+)"/);
    return match?.[1] || null;
}

export function parseFilledBucket(command) {
    const match = String(command || '').match(/^!useOn\("bucket",\s*"([^"]+)"\)/);
    if (!match) {
        return null;
    }

    if (match[1] === 'water') {
        return 'water_bucket';
    }
    if (match[1] === 'lava') {
        return 'lava_bucket';
    }
    return null;
}

export function getItemFamily(itemName) {
    if (!itemName || !itemName.includes('_')) {
        return null;
    }

    const normalized = String(itemName)
        .toLowerCase()
        .replace(/^minecraft:/, '')
        .trim();
    if (ITEM_FAMILY_OVERRIDES[normalized]) {
        return ITEM_FAMILY_OVERRIDES[normalized];
    }

    const family = normalized.split('_').slice(-1)[0];
    return TOOL_FAMILIES.has(family) ? family : null;
}

export function getMaterialTag(itemName) {
    if (!itemName) {
        return null;
    }

    const normalized = String(itemName)
        .toLowerCase()
        .replace(/^minecraft:/, '')
        .trim();
    if (!normalized) {
        return null;
    }

    if (
        normalized === 'crafting_table' ||
        normalized === 'stick' ||
        normalized.endsWith('_log') ||
        normalized.endsWith('_planks')
    ) {
        return 'wood';
    }

    if (normalized === 'stone' || normalized === 'cobblestone' || normalized.startsWith('stone_')) {
        return 'stone';
    }

    if (normalized === 'flint_and_steel') {
        return 'flint';
    }

    if (!normalized.includes('_')) {
        return MATERIAL_ALIASES[normalized] || null;
    }

    const material = normalized.split('_').slice(0, -1).join('_');
    if (!material) {
        return null;
    }

    if (WOOD_TYPES.includes(material)) {
        return 'wood';
    }

    return MATERIAL_ALIASES[material] || material;
}

export function extractTargetItemFromReplaySteps(replaySteps = []) {
    for (let index = replaySteps.length - 1; index >= 0; index--) {
        const givenItem = parseGivenItem(replaySteps[index]);
        if (givenItem) {
            return givenItem;
        }
    }

    for (let index = replaySteps.length - 1; index >= 0; index--) {
        const filledBucket = parseFilledBucket(replaySteps[index]);
        if (filledBucket) {
            return filledBucket;
        }
    }

    const skipItems = new Set(['crafting_table', 'stick', 'oak_planks']);
    for (let index = replaySteps.length - 1; index >= 0; index--) {
        const craftedItem = parseCraftedItem(replaySteps[index]);
        if (craftedItem && !skipItems.has(craftedItem)) {
            return craftedItem;
        }
    }

    return null;
}

export function extractTargetItemFromText(text = '', knownItemNames = []) {
    const normalized = normalizeText(text);
    if (!normalized) {
        return null;
    }

    for (const itemName of knownItemNames) {
        const spaced = String(itemName).replaceAll('_', ' ');
        if (normalized.includes(spaced) || normalized.includes(String(itemName))) {
            return itemName;
        }
    }

    const family = inferFamilyFromText(normalized);
    const material = inferMaterialFromText(normalized);
    if (family && material) {
        const normalizedMaterial = material === 'wood' ? 'wooden' : material;
        return `${normalizedMaterial}_${family}`;
    }

    return null;
}

export function extractSemanticTargetItem({ instruction = '', replaySteps = [], knownItemNames = [] } = {}) {
    return extractTargetItemFromReplaySteps(replaySteps)
        || extractTargetItemFromText(instruction, knownItemNames);
}

export function buildInstructionSemanticConcepts({ instruction = '', targetItem = null } = {}) {
    const normalized = normalizeText(instruction);
    const concepts = new Set();
    const family = getItemFamily(targetItem) || inferFamilyFromText(normalized);
    const materialTag = getMaterialTag(targetItem) || inferMaterialFromText(normalized);
    const mentionsTool = /\btool\b/.test(normalized);
    const mentionsWeapon = /\bweapon\b/.test(normalized);
    const recognizedRequest = Boolean(targetItem || family || materialTag || mentionsTool || mentionsWeapon);

    if (recognizedRequest && /\b(get|give|bring|fetch|deliver|need|want|craft|make|arm)\b/.test(normalized)) {
        addConcept(concepts, 'concept:get_item');
    }

    if (
        recognizedRequest &&
        (
            /\b(give|bring|deliver|fetch)\b/.test(normalized) ||
            normalized.includes('get me') ||
            normalized.includes('to me')
        )
    ) {
        addConcept(concepts, 'concept:handoff_item');
    }

    if (recognizedRequest && /\b(craft|make|forge|smelt)\b/.test(normalized)) {
        addConcept(concepts, 'concept:craft_item');
    }

    if (/\b(nether portal|portal)\b/.test(normalized)) {
        addConcept(concepts, 'concept:nether_portal');
    }
    if (/\b(lava pool|lava)\b/.test(normalized)) {
        addConcept(concepts, 'concept:lava_pool');
    }

    addFamilyRoleConcepts(concepts, family);
    addMaterialConcepts(concepts, materialTag);

    if (mentionsTool) {
        addConcept(concepts, 'concept:get_tool');
    }
    if (mentionsWeapon) {
        addConcept(concepts, 'concept:get_weapon');
    }

    return [...concepts].sort();
}

export function buildActionSemanticConcepts({ command = '', targetItem = null } = {}) {
    const normalizedCommand = String(command || '').trim();
    const concepts = new Set();

    if (!normalizedCommand) {
        return [];
    }

    const craftedItem = parseCraftedItem(normalizedCommand);
    const givenItem = parseGivenItem(normalizedCommand);
    const searchedBlock = parseSearchedBlock(normalizedCommand);
    const collectedBlock = parseCollectedBlock(normalizedCommand);
    const filledBucket = parseFilledBucket(normalizedCommand);
    const finalItem = craftedItem || givenItem || filledBucket || targetItem || null;

    if (craftedItem) {
        addConcept(concepts, 'concept:craft_item');
    }

    if (givenItem) {
        addConcept(concepts, 'concept:get_item');
        addConcept(concepts, 'concept:handoff_item');
    }

    if (searchedBlock) {
        addBlockGatherConcepts(concepts, searchedBlock);
    }

    if (collectedBlock) {
        addBlockGatherConcepts(concepts, collectedBlock);
    }

    if (/^!(?:rotatifyPortalLogFromAnchor|buildNetherPortalFromLavaPool|verifyNetherPortalNearAnchor|runChain)\b/.test(normalizedCommand) ||
        /\b(find portal lava anchor|lava anchor|lava pool)\b/i.test(normalizedCommand)) {
        addConcept(concepts, 'concept:lava_pool');
        addConcept(concepts, 'concept:nether_portal');
    }

    if (finalItem) {
        addMaterialConcepts(concepts, getMaterialTag(finalItem));
        addFamilyRoleConcepts(concepts, getItemFamily(finalItem));
    }

    return [...concepts].sort();
}

export function buildEntrySemanticConcepts({ instruction = '', replaySteps = [], targetItem = null } = {}) {
    const concepts = new Set(buildInstructionSemanticConcepts({ instruction, targetItem }));
    replaySteps.forEach((command) => {
        buildActionSemanticConcepts({ command, targetItem })
            .forEach((conceptId) => concepts.add(conceptId));
    });
    return [...concepts].sort();
}

export function isSemanticConceptId(connectionId) {
    return String(connectionId || '').startsWith('concept:');
}

export function getSemanticConceptMeta(conceptId) {
    return SEMANTIC_CONCEPT_META[conceptId] || null;
}

export function labelForSemanticConcept(conceptId) {
    return getSemanticConceptMeta(conceptId)?.label
        || String(conceptId || '')
            .replace(/^concept:/, '')
            .replaceAll('_', ' ')
            .trim();
}
