function itemPath(value) {
    return String(value || '').replace(/^minecraft:/, '');
}

function isLog(item) {
    return /(?:^|_)(?:log|stem)$/.test(item) && !item.includes('stripped_');
}

function isPlanks(item) {
    return item.endsWith('_planks');
}

function isFuel(item) {
    return isLog(item) || isPlanks(item) || ['coal', 'charcoal', 'coal_block'].includes(item);
}

function isWoodenDoor(item) {
    return item.endsWith('_door') && item !== 'iron_door' && !item.startsWith('copper_');
}

export function familyMatches(key, item) {
    if (key === '#logs') return isLog(item);
    if (key === '#planks') return isPlanks(item);
    if (key === '#fuel') return item === '#logs' || item === '#planks' || isFuel(item);
    if (key === '#wooden_door') return isWoodenDoor(item);
    if (key === '#crafting_stone') return ['cobblestone', 'cobbled_deepslate', 'blackstone'].includes(item);
    return false;
}

export function countsFromState(state = {}) {
    const counts = new Map();
    const add = (item, count) => {
        const key = itemPath(item);
        const amount = Number(count);
        if (!key || key === 'air' || !Number.isFinite(amount) || amount <= 0) return;
        counts.set(key, (counts.get(key) || 0) + amount);
    };
    if (state.inventory_counts && typeof state.inventory_counts === 'object') {
        for (const [item, count] of Object.entries(state.inventory_counts)) add(item, count);
    } else {
        const slots = Array.isArray(state.inventory) ? state.inventory : state.hotbar;
        for (const stack of slots || []) add(stack?.item, stack?.count);
    }
    return counts;
}

class InventoryModel {
    constructor(state) {
        this.counts = countsFromState(state);
    }

    count(key) {
        const normalized = itemPath(key);
        if (!normalized.startsWith('#')) return this.counts.get(normalized) || 0;
        let total = this.counts.get(normalized) || 0;
        for (const [item, count] of this.counts) {
            if (item !== normalized && familyMatches(normalized, item)) total += count;
        }
        return total;
    }

    add(key, count) {
        const normalized = itemPath(key);
        this.counts.set(normalized, (this.counts.get(normalized) || 0) + count);
    }

    consume(key, count) {
        const normalized = itemPath(key);
        let remaining = count;
        const candidates = normalized.startsWith('#')
            ? [...this.counts.keys()].filter((item) => item === normalized || familyMatches(normalized, item))
            : [normalized];
        for (const item of candidates.sort()) {
            const available = this.counts.get(item) || 0;
            const taken = Math.min(available, remaining);
            if (taken > 0) this.counts.set(item, available - taken);
            remaining -= taken;
            if (remaining <= 0) return;
        }
        throw new Error(`preflight inventory underflow for ${normalized}: missing ${remaining}`);
    }
}

export function inventoryItemCount(state, key) {
    return new InventoryModel(state).count(key);
}

export function inventoryBindings(state = {}) {
    const counts = countsFromState(state);
    const log = [...counts.entries()]
        .filter(([item, count]) => count > 0 && isLog(item))
        .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))[0]?.[0];
    const planks = [...counts.entries()]
        .filter(([item, count]) => count > 0 && isPlanks(item))
        .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))[0]?.[0];
    const selectedPlanks = log
        ? `${log.replace(/_(?:log|stem)$/, '')}_planks`
        : planks;
    return {
        ...(log ? { selected_log_type: log } : {}),
        ...(selectedPlanks ? { selected_plank_type: selectedPlanks } : {}),
        ...(selectedPlanks ? { selected_door_type: selectedPlanks.replace(/_planks$/, '_door') } : {}),
    };
}

function positiveInteger(value, label) {
    const number = Number(value);
    if (!Number.isInteger(number) || number < 1) throw new Error(`${label} must be a positive integer`);
    return number;
}

function matchingResumeRule(entry, inventory) {
    const rules = Array.isArray(entry?.preflight?.resume_rules) ? entry.preflight.resume_rules : [];
    return rules.find((rule) => {
        const requirements = Array.isArray(rule?.when) ? rule.when : [rule?.when];
        return rule?.start && requirements.length > 0 && requirements.every((requirement) => {
            if (!requirement?.key) return false;
            return inventory.count(requirement.key) >= positiveInteger(
                requirement.count ?? 1,
                `resume rule ${rule.start} count`,
            );
        });
    }) ?? null;
}

/**
 * Builds the smallest executable dependency slice for a declarative native
 * chain. It mutates only a simulated inventory: successful command outputs and
 * recipe consumption are inferred instead of forcing another world rescan.
 */
export function planNativeChain(entry, state = {}) {
    const nodes = Array.isArray(entry?.instruction_chain_nodes) ? entry.instruction_chain_nodes : [];
    const targets = Array.isArray(entry?.preflight?.targets)
        ? entry.preflight.targets
        : (entry?.preflight?.target ? [entry.preflight.target] : []);
    const bootstrap = Array.isArray(entry?.preflight?.bootstrap)
        ? entry.preflight.bootstrap
        : (entry?.preflight?.bootstrap ? [entry.preflight.bootstrap] : []);
    if (!targets.length || !nodes.length) return null;
    const byId = new Map(nodes.map((node) => [node.id || node.key, node]));
    const inventory = new InventoryModel(state);
    const planned = [];
    const active = new Set();
    const resumeRule = matchingResumeRule(entry, inventory);
    const resumeIndex = resumeRule
        ? nodes.findIndex((node) => (node.id || node.key) === resumeRule.start)
        : -1;
    if (resumeRule && resumeIndex < 0) {
        throw new Error(`preflight resume node ${resumeRule.start} was not found`);
    }

    const ensure = (requirement) => {
        const key = itemPath(requirement.key);
        const desired = positiveInteger(requirement.count ?? 1, `requirement ${key} count`);
        if (inventory.count(key) >= desired) return;
        const producerId = requirement.producer;
        const node = byId.get(producerId);
        if (!node) throw new Error(`no producer ${producerId || '<missing>'} for ${key}`);
        const producerIndex = nodes.indexOf(node);
        if (resumeIndex >= 0 && producerIndex < resumeIndex) {
            // A P-signal resume point is evidence that the earlier chain
            // infrastructure already exists in inventory or the nearby world.
            // Model only the missing amount so planning begins at the selected
            // checkpoint instead of rebuilding the child chain from its root.
            inventory.add(key, desired - inventory.count(key));
            return;
        }
        planNode(node, desired);
        if (inventory.count(key) < desired) {
            throw new Error(`producer ${producerId} did not satisfy ${key} x${desired}`);
        }
    };

    const planNode = (node, desiredOutput) => {
        const id = node.id || node.key;
        if (!id) throw new Error('declarative chain node is missing id');
        if (active.has(id)) throw new Error(`cyclic native chain dependency at ${id}`);
        const output = node.output;
        if (!output?.key) throw new Error(`native chain node ${id} is missing output metadata`);
        const outputPerExecution = positiveInteger(output.per_execution ?? 1, `${id} output per_execution`);
        const deficit = Math.max(0, desiredOutput - inventory.count(output.key));
        if (deficit === 0) return;
        const executions = Math.ceil(deficit / outputPerExecution);
        active.add(id);
        for (const input of node.inputs || []) {
            const needed = positiveInteger(input.count ?? 1, `${id} input count`)
                * (input.consume === false ? 1 : executions);
            ensure({ ...input, count: needed });
            if (input.consume === false) continue;
            inventory.consume(input.key, needed);
        }
        inventory.add(output.key, outputPerExecution * executions);
        planned.push({ ...node, executions });
        active.delete(id);
    };

    const finalTargetAlreadySatisfied = targets.every((target) => (
        inventory.count(target.key) >= positiveInteger(target.count ?? 1, `requirement ${target.key} count`)
    ));
    if (!finalTargetAlreadySatisfied && !resumeRule) {
        for (const requirement of bootstrap) ensure(requirement);
    }
    for (const target of targets) ensure(target);
    const plannedExecutions = new Map();
    for (const node of planned) {
        const id = node.id || node.key;
        plannedExecutions.set(id, (plannedExecutions.get(id) || 0) + node.executions);
    }
    const decisions = nodes.map((node) => ({
        id: node.id || node.key,
        label: String(node.label || node.name || node.id || node.key)
            .replaceAll('{{count}}', String(plannedExecutions.get(node.id || node.key) || 1)),
        satisfied: !plannedExecutions.has(node.id || node.key),
    }));
    return {
        complete: planned.length === 0,
        planned,
        decisions,
        bindings: inventoryBindings(state),
        inventory: Object.fromEntries(countsFromState(state)),
        resume: resumeRule ? { start: resumeRule.start, index: resumeIndex } : null,
    };
}

export const chainPreflightInternals = {
    countsFromState,
    inventoryBindings,
    familyMatches,
    matchingResumeRule,
};
