import { readFile } from 'node:fs/promises';
import { expandNativeProcedures } from './procedural_chains.js';
import path from 'node:path';
import { NativeRunLogger, formatNativeRunResult } from './run_logger.js';
import { inventoryItemCount, planNativeChain } from './chain_preflight.js';

const MATERIAL_FAILURE_REASONS = new Set([
    'RECIPE_NOT_CRAFTABLE',
    'CRAFT_OUTPUT_NOT_AVAILABLE',
    'SMELT_INPUT_NOT_AVAILABLE',
    'SMELT_INPUT_STACK_NOT_AVAILABLE',
    'SMELT_FUEL_NOT_AVAILABLE',
    'USE_ON_TOOL_NOT_AVAILABLE',
    'CRAFTING_TABLE_REQUIRED',
    'FURNACE_REQUIRED',
]);

const REQUIRED_STATION_ITEMS = new Map([
    ['CRAFTING_TABLE_REQUIRED', 'crafting_table'],
    ['FURNACE_REQUIRED', 'furnace'],
]);

function normalizeEntries(document) {
    if (Array.isArray(document)) return document;
    if (Array.isArray(document?.entries)) return document.entries;
    if (Array.isArray(document?.chains)) return document.chains;
    return [];
}

function entryTargets(entry) {
    if (Array.isArray(entry?.preflight?.targets)) return entry.preflight.targets;
    return entry?.preflight?.target ? [entry.preflight.target] : [];
}

function composedChildren(entry, entries, active = new Set()) {
    const components = Array.isArray(entry?.compose_entries) ? entry.compose_entries : [];
    if (!components.length) return [];
    const entryId = entry.id || entry.instruction;
    if (active.has(entryId)) throw new Error(`cyclic native chain composition at ${entryId}`);
    const seen = new Set();
    return components.map((component) => {
        const reference = component.entry_id || component.entry || component.id;
        const child = entries.find((candidate) => candidate.id === reference);
        if (!child) throw new Error(`composed native chain entry ${reference || '<missing>'} was not found`);
        if (seen.has(reference)) throw new Error(`duplicate composed native chain entry ${reference}`);
        seen.add(reference);
        return child;
    });
}

function entrySatisfiedByState(entry, state) {
    const evidence = entry?.preflight?.completion_evidence;
    if (evidence) {
        const inventory = Array.isArray(evidence.inventory) ? evidence.inventory : [];
        const status = Array.isArray(evidence.status) ? evidence.status : [];
        return inventory.every(({ key, count = 1 }) => stateItemCount(state, key) >= Number(count))
            && status.every(({ path, equals }) => {
                const value = String(path || '').split('.').filter(Boolean)
                    .reduce((current, key) => current?.[key], state);
                return value === equals;
            });
    }
    const targets = entryTargets(entry);
    return targets.length > 0 && targets.every((target) => (
        stateItemCount(state, target.key) >= Number(target.count ?? 1)
    ));
}

function normalizeLookup(value) {
    return String(value || '')
        .toLowerCase()
        .replace(/[_-]+/g, ' ')
        .replace(/[^a-z0-9 ]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function runChainTarget(line) {
    const match = String(line).trim().match(/^!runChain\(\s*(["'])(.+?)\1(?:\s*,.*)?\s*\)$/i);
    if (!match) throw new Error('usage: !runChain("instruction")');
    return match[2];
}

function labelForCommand(command) {
    const collect = command.match(/^!collectBlocks\(\s*["']([^"']+)["']\s*,\s*(\d+)\s*\)$/i);
    if (collect) {
        const block = /^(?:any_)?logs?$/.test(collect[1]) ? 'any usable logs' : collect[1].replaceAll('_', ' ');
        return `collect ${block} x${collect[2]}`;
    }
    const craft = command.match(/^!craftRecipe\(\s*["']([^"']+)["']\s*,\s*(\d+)\s*\)$/i);
    if (craft) return `craft ${craft[1].replaceAll('_', ' ')} x${craft[2]}`;
    const smelt = command.match(/^!smeltItem\(\s*["']([^"']+)["']\s*,\s*(\d+)\s*\)$/i);
    if (smelt) return `smelt ${smelt[1].replaceAll('_', ' ')} x${smelt[2]}`;
    const useOn = command.match(/^!useOn\(\s*["']([^"']+)["']\s*,\s*["']([^"']+)["']\s*\)$/i);
    if (useOn) return `use ${useOn[1].replaceAll('_', ' ')} on ${useOn[2].replaceAll('_', ' ')}`;
    return command.replace(/^!/, '').replace(/\(.*/, '').replaceAll('_', ' ');
}

function commandsForEntry(entry) {
    if (Array.isArray(entry.instruction_chain_nodes) && entry.instruction_chain_nodes.length) {
        return entry.instruction_chain_nodes.map((node, index) => ({
            ...node,
            id: node.id || node.key || `command_${index + 1}`,
            label: node.label || node.name || node.key || `command ${index + 1}`,
            commands: node.command ? [node.command] : (node.executable_commands || []),
            executable: node.executable !== false,
        })).filter((node) => node.executable && node.commands.length);
    }
    return (entry.replay_steps || []).map((command) => ({
        label: labelForCommand(command),
        commands: [command],
        executable: true,
    }));
}

function resolvePlaceholders(command, bindings) {
    const missing = [];
    const resolved = String(command).replace(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g, (_, key) => {
        if (bindings[key] == null || bindings[key] === '') {
            missing.push(key);
            return `{{${key}}}`;
        }
        return String(bindings[key]);
    });
    if (missing.length) throw new Error(`missing upstream binding ${missing.join(', ')}`);
    return resolved;
}

function captureBindings(result, bindings) {
    for (const key of [
        'selected_log_type',
        'selected_plank_type',
        'portal_anchor_x',
        'portal_anchor_y',
        'portal_anchor_z',
        'portal_anchor_rot',
        'portal_anchor_support_x',
        'portal_anchor_support_y',
        'portal_anchor_support_z',
        'portal_anchor_support_required',
        'portal_anchor_clearance_required',
        'portal_anchor_geometric_windows',
        'portal_anchor_edge_depth',
        'portal_anchor_candidate_sides',
        'portal_anchor_surface_candidate_sides',
        'portal_anchor_selection_pass',
        'portal_anchor_selection_strategy',
        'portal_anchor_surface',
        'portal_anchor_rejected_candidate_layers',
        'portal_replay_path',
        'portal_replay_action_count',
        'portal_symbolic_plan_path',
        'portal_symbolic_action_count',
        'portal_preferred_motor_episode',
    ]) {
        if (result?.[key] !== undefined && result?.[key] !== null) bindings[key] = result[key];
    }
    if (bindings.selected_plank_type && !bindings.selected_door_type) {
        bindings.selected_door_type = String(bindings.selected_plank_type).replace(/_planks$/, '_door');
    }
}

function stateItemCount(state, requestedItem) {
    const item = String(requestedItem || '').replace(/^minecraft:/, '');
    if (!item) return 0;
    if (state?.inventory_counts && typeof state.inventory_counts === 'object') {
        return Number(state.inventory_counts[item] ?? state.inventory_counts[`minecraft:${item}`] ?? 0) || 0;
    }
    return (state?.inventory || state?.hotbar || []).reduce((total, stack) => {
        const stackItem = String(stack?.item || '').replace(/^minecraft:/, '');
        return stackItem === item ? total + (Number(stack?.count) || 0) : total;
    }, 0);
}

function applyExecutionCount(value, executions) {
    return String(value).replaceAll('{{count}}', String(executions));
}

function plannedExecutionNodes(entry, allNodes, state) {
    const plan = planNativeChain(entry, state);
    if (!plan) return { plan: null, nodes: allNodes, bindings: {} };
    const nodesById = new Map(allNodes.map((node) => [node.id, node]));
    const nodes = plan.planned.map((planned) => {
        const executable = nodesById.get(planned.id || planned.key);
        if (!executable) throw new Error(`planned native node ${planned.id || planned.key} is not executable`);
        return {
            ...executable,
            label: applyExecutionCount(executable.label, planned.executions),
            commands: executable.commands.map((command) => applyExecutionCount(command, planned.executions)),
            executions: planned.executions,
        };
    });
    return { plan, nodes, bindings: plan.bindings };
}

function materialFailureReason(error) {
    return String(error?.status?.reason || error?.code || error?.message || '').trim().toUpperCase();
}

function missingNodeMaterials(node, state, error) {
    const failureReason = materialFailureReason(error);
    if (!MATERIAL_FAILURE_REASONS.has(failureReason) && !failureReason.startsWith('MISSING_MATERIAL')) return [];
    const reported = Array.isArray(error?.status?.missing_materials)
        ? error.status.missing_materials
        : [];
    if (reported.length) {
        return reported.map((entry) => {
            const key = String(entry?.item || entry?.key || '').replace(/^minecraft:/, '');
            const required = Number(entry?.required ?? 1);
            const available = Number(entry?.available ?? inventoryItemCount(state, key));
            return {
                key,
                required,
                available,
                missing: Math.max(0, required - available),
            };
        }).filter(({ key, required, missing }) => key && Number.isFinite(required) && required > 0 && missing > 0);
    }
    const requiredStation = REQUIRED_STATION_ITEMS.get(failureReason);
    if (requiredStation) {
        const available = inventoryItemCount(state, requiredStation);
        return available >= 1 ? [] : [{
            key: requiredStation,
            required: 1,
            available,
            missing: 1 - available,
        }];
    }
    const executions = Number(node?.executions ?? 1);
    return (node?.inputs || []).filter((input) => input?.key && input.consume !== false)
        .map((input) => {
            const required = Number(input.count ?? 1) * executions;
            const available = inventoryItemCount(state, input.key);
            return {
                key: String(input.key).replace(/^minecraft:/, ''),
                required,
                available,
                missing: Math.max(0, required - available),
            };
        })
        .filter(({ required, missing }) => Number.isFinite(required) && required > 0 && missing > 0);
}

function acquisitionEntryFor(entries, itemKey, excludedEntryIds = new Set()) {
    const requested = String(itemKey || '').replace(/^minecraft:/, '');
    return entries.find((entry) => (
        String(entry?.target_item || '').replace(/^minecraft:/, '') === requested
        && !excludedEntryIds.has(entry.id || entry.instruction)
    )) ?? null;
}

function synthesizedAcquisitionEntry(sourceEntry, itemKey) {
    const requested = String(itemKey || '').replace(/^minecraft:/, '');
    const nodes = Array.isArray(sourceEntry?.instruction_chain_nodes)
        ? sourceEntry.instruction_chain_nodes
        : [];
    const producer = nodes.find((node) => (
        String(node?.output?.key || '').replace(/^minecraft:/, '') === requested
    ));
    const producerId = producer?.id || producer?.key;
    if (!requested || !producerId) return null;
    const sourceId = sourceEntry.id || sourceEntry.instruction || 'native-chain';
    return {
        id: `${sourceId}::repair::${requested}`,
        instruction: `repair ${requested}`,
        target_item: requested,
        preflight: {
            target: { key: requested, count: 1, producer: producerId },
        },
        instruction_chain_nodes: nodes,
    };
}

function withTargetCount(entry, itemKey, count) {
    const requested = String(itemKey || '').replace(/^minecraft:/, '');
    const update = (target) => (
        String(target?.key || '').replace(/^minecraft:/, '') === requested
            ? { ...target, count }
            : target
    );
    const preflight = { ...(entry.preflight || {}) };
    if (Array.isArray(preflight.targets)) preflight.targets = preflight.targets.map(update);
    else if (preflight.target) preflight.target = update(preflight.target);
    return { ...entry, preflight };
}

export class NativeChainRunner {
    constructor(router, options = {}) {
        this.router = router;
        this.rootDir = options.rootDir ?? process.cwd();
        this.agentName = options.agentName ?? 'andy';
        this.onConcise = options.onConcise;
        this.chainFiles = options.chainFiles ?? [
            path.join(this.rootDir, 'bots', this.agentName, 'native_chains.json'),
        ];
    }

    isRunChain(input) {
        return /^\/?(?:andy|nd)\s+!runChain\(/i.test(String(input).trim())
            || /^!runChain\(/i.test(String(input).trim());
    }

    async loadEntries() {
        const entries = [];
        for (const file of this.chainFiles) {
            try {
                entries.push(...normalizeEntries(JSON.parse(await readFile(file, 'utf8'))));
            } catch (error) {
                if (error.code !== 'ENOENT') throw error;
            }
        }
        return expandNativeProcedures(entries);
    }

    async resolve(instruction) {
        const entries = await this.loadEntries();
        const requested = normalizeLookup(instruction);
        const candidates = entries.map((entry, index) => {
            const names = [entry.id, entry.instruction, entry.goal, entry.target_item, ...(entry.aliases || [])]
                .filter(Boolean);
            let score = 0;
            if (names.some((name) => String(name) === instruction)) score = 100;
            else if (names.some((name) => normalizeLookup(name) === requested)) score = 90;
            else if (requested && names.some((name) => normalizeLookup(name).includes(requested))) score = 70;
            else if (requested && names.some((name) => requested.includes(normalizeLookup(name)))) score = 60;
            return { entry, index, score };
        }).filter(({ score }) => score > 0)
            .sort((left, right) => right.score - left.score || left.index - right.index);
        return candidates[0]?.entry ?? null;
    }

    async run(input, options = {}) {
        const normalizedLine = String(input).trim().replace(/^\/(?:andy|nd)\s+/i, '');
        const requested = runChainTarget(normalizedLine);
        const resolvedEntry = options._resolvedEntry ?? await this.resolve(requested);
        const label = resolvedEntry?.instruction || requested;
        const ownsLogger = !options._logger;
        const logger = options._logger ?? new NativeRunLogger({
            rootDir: this.rootDir,
            agentName: this.agentName,
            label,
            prefix: 'chain',
            origin: options.origin,
            onConcise: this.onConcise,
        });
        if (ownsLogger) logger.attachBodyTelemetry(this.router.body);
        if (!resolvedEntry) {
            const reason = `No native chain matched "${requested}".`;
            logger.beginNode(requested, normalizedLine);
            logger.output(reason);
            logger.failNode(reason);
            if (ownsLogger) logger.finish('failure', { reason });
            return formatNativeRunResult({ state: 'failure', logger, chain: requested, failedNode: requested, reason });
        }

        const entries = options._entries ?? await this.loadEntries();
        logger.chainId = resolvedEntry.id || label;
        if (resolvedEntry.compose_entries?.length) {
            return this.#runComposedEntry(resolvedEntry, entries, options, logger, ownsLogger);
        }

        const entry = resolvedEntry;
        try {
            composedChildren(entry, entries, options._activeCompositions ?? new Set());
        } catch (error) {
            const reason = `native chain composition failed: ${error?.message || String(error)}`;
            logger.beginNode('composition', normalizedLine);
            logger.output(reason);
            logger.failNode(reason);
            if (ownsLogger) logger.finish('failure', { reason });
            return formatNativeRunResult({ state: 'failure', logger, chain: label, failedNode: 'composition', reason });
        }

        const allNodes = commandsForEntry(entry);
        if (!allNodes.length) {
            const reason = 'native chain has no executable command nodes';
            logger.beginNode(label, normalizedLine);
            logger.output(reason);
            logger.failNode(reason);
            if (ownsLogger) logger.finish('failure', { reason });
            return formatNativeRunResult({ state: 'failure', logger, chain: label, failedNode: label, reason });
        }

        let selection;
        try {
            let state = {};
            if (entry.preflight?.target || entry.preflight?.targets?.length) {
                state = await this.router.execute('!state', {
                    waitForCompletion: true,
                    recordMotionTrajectory: false,
                    timeoutMs: Math.min(options.timeoutMs ?? 5000, 5000),
                    onStatus: (event, payload) => logger.status(event, payload),
                });
            }
            selection = plannedExecutionNodes(entry, allNodes, state);
        } catch (error) {
            const reason = `native preflight failed: ${error?.message || String(error)}`;
            logger.beginNode('preflight', '!state');
            logger.output(reason);
            logger.failNode(reason);
            if (ownsLogger) logger.finish('failure', { reason });
            return formatNativeRunResult({ state: 'failure', logger, chain: label, failedNode: 'preflight', reason });
        }

        const { plan, nodes, bindings } = selection;
        if (plan) logger.preflight(plan.decisions, nodes[0]?.label || 'complete');
        if (!nodes.length) {
            const continuation = options._continuationLabel ?? 'complete';
            logger.signal(label, continuation, true, 'preflight target already satisfied');
            if (ownsLogger) logger.finish('success', { bindings, nodes: 0, preflight_complete: true });
            return formatNativeRunResult({ state: 'success', logger, chain: label });
        }

        logger.signal(label, nodes[0].label, true);
        for (let nodeIndex = 0; nodeIndex < nodes.length; nodeIndex++) {
            logger.chainId = entry.id || label;
            const node = nodes[nodeIndex];
            for (const template of node.commands) {
                let command;
                let repairAttempts = 0;
                while (true) {
                    try {
                        command = resolvePlaceholders(template, bindings);
                        logger.beginNode(node.label, command);
                        const result = await this.#executeNodeCommand(node, command, options, logger);
                        captureBindings(result, bindings);
                        logger.output(result);
                        break;
                    } catch (error) {
                        const reason = error?.message || String(error);
                        if (error?.status) logger.output(error.status);
                        else logger.output(reason);
                        const repair = !options.signal?.aborted && repairAttempts < 4
                            ? await this.#repairMissingMaterial({
                                node,
                                error,
                                entries,
                                options,
                                logger,
                                sourceEntry: entry,
                            })
                            : { repaired: false };
                        if (repair.repaired) {
                            logger.chainId = entry.id || label;
                            repairAttempts++;
                            continue;
                        }
                        if (logger.currentNode !== node.label) {
                            logger.chainId = entry.id || label;
                            logger.beginNode(node.label, command || template);
                            if (error?.status) logger.output(error.status);
                            else logger.output(reason);
                        }
                        logger.failNode(repair.reason || reason);
                        const failureReason = repair.reason || reason;
                        if (ownsLogger) {
                            logger.finish('failure', {
                                failed_node: node.label,
                                command: command || template,
                                reason: failureReason,
                                bindings,
                            });
                        }
                        return formatNativeRunResult({
                            state: 'failure',
                            logger,
                            chain: label,
                            failedNode: node.label,
                            reason: failureReason,
                        });
                    }
                }
            }
            const nextLabel = nodes[nodeIndex + 1]?.label || options._continuationLabel || 'complete';
            logger.succeedNode(nextLabel);
        }

        if (ownsLogger) logger.finish('success', { bindings, nodes: nodes.length });
        return formatNativeRunResult({ state: 'success', logger, chain: label });
    }

    async #repairMissingMaterial({ node, error, entries, options, logger, sourceEntry }) {
        if (options.signal?.aborted) return { repaired: false, reason: 'Stopped by operator' };
        let state;
        try {
            state = await this.router.execute('!state', {
                waitForCompletion: true,
                recordMotionTrajectory: false,
                timeoutMs: Math.min(options.timeoutMs ?? 5000, 5000),
                onStatus: (event, payload) => logger.status(event, payload),
            });
        } catch {
            return { repaired: false };
        }
        const deficits = missingNodeMaterials(node, state, error);
        if (!deficits.length) return { repaired: false };
        for (const deficit of deficits) logger.missingMaterial(node.label, deficit);

        const repairStack = new Set(options._repairStack ?? []);
        const sourceId = sourceEntry.id || sourceEntry.instruction;
        repairStack.add(sourceId);
        const repair = deficits.map((candidate) => ({
            deficit: candidate,
            acquisition: acquisitionEntryFor(entries, candidate.key, repairStack)
                ?? synthesizedAcquisitionEntry(sourceEntry, candidate.key),
        })).find(({ acquisition }) => (
            acquisition && !repairStack.has(acquisition.id || acquisition.instruction)
        ));
        if (!repair) {
            const summary = deficits.map(({ key, missing }) => `${key} x${missing}`).join(', ');
            return { repaired: false, reason: `missing material ${summary}; no producer-backed acquisition chain is available` };
        }
        const { deficit, acquisition } = repair;
        const acquisitionId = acquisition.id || acquisition.instruction;
        repairStack.add(acquisitionId);
        const reason = `missing ${deficit.key} x${deficit.missing} (required=${deficit.required}, available=${deficit.available})`;
        logger.signal(node.label, acquisition.instruction || acquisition.id, false, reason);

        const targetedEntry = withTargetCount(acquisition, deficit.key, deficit.required);
        const result = await this.run(`!runChain(${JSON.stringify(acquisition.id || acquisition.instruction)})`, {
            ...options,
            _logger: logger,
            _entries: entries,
            _resolvedEntry: targetedEntry,
            _repairStack: repairStack,
            _continuationLabel: node.label,
        });
        if (!/^\[RUN_CHAIN\] state=success$/m.test(result)) {
            const childReason = result.match(/^\[RUN_CHAIN\] reason=(.+)$/m)?.[1]
                || `acquisition chain ${acquisition.instruction || acquisition.id} failed`;
            return { repaired: false, reason: `missing ${deficit.key} x${deficit.missing}; ${childReason}` };
        }

        let refreshed;
        try {
            refreshed = await this.router.execute('!state', {
                waitForCompletion: true,
                recordMotionTrajectory: false,
                timeoutMs: Math.min(options.timeoutMs ?? 5000, 5000),
                onStatus: (event, payload) => logger.status(event, payload),
            });
        } catch (stateError) {
            return { repaired: false, reason: `material repair completed but inventory verification failed: ${stateError?.message || stateError}` };
        }
        const observed = inventoryItemCount(refreshed, deficit.key);
        if (observed < deficit.required) {
            return {
                repaired: false,
                reason: `material repair did not obtain ${deficit.key} x${deficit.required}; observed=${observed}`,
            };
        }
        logger.debug(`[FAILURE_EDGE] repaired=${JSON.stringify(deficit.key)} required=${deficit.required} observed=${observed} retry=${JSON.stringify(node.label)}`);
        return { repaired: true };
    }

    async #runComposedEntry(entry, entries, options, logger, ownsLogger) {
        const entryId = entry.id || entry.instruction;
        const active = new Set(options._activeCompositions ?? []);
        let children;
        try {
            children = composedChildren(entry, entries, active);
        } catch (error) {
            const reason = `native chain composition failed: ${error?.message || String(error)}`;
            logger.beginNode('composition', `!runChain(${JSON.stringify(entry.instruction)})`);
            logger.output(reason);
            logger.failNode(reason);
            if (ownsLogger) logger.finish('failure', { reason });
            return formatNativeRunResult({ state: 'failure', logger, chain: entry.instruction, failedNode: 'composition', reason });
        }
        active.add(entryId);
        if (!children.length) {
            const reason = 'composed native chain has no child chains';
            logger.beginNode('composition', `!runChain(${JSON.stringify(entry.instruction)})`);
            logger.output(reason);
            logger.failNode(reason);
            if (ownsLogger) logger.finish('failure', { reason });
            return formatNativeRunResult({ state: 'failure', logger, chain: entry.instruction, failedNode: 'composition', reason });
        }

        let state;
        try {
            state = await this.router.execute('!state', {
                waitForCompletion: true,
                recordMotionTrajectory: false,
                timeoutMs: Math.min(options.timeoutMs ?? 5000, 5000),
                onStatus: (event, payload) => logger.status(event, payload),
            });
        } catch (error) {
            const reason = `native preflight failed: ${error?.message || String(error)}`;
            logger.beginNode('preflight', '!state');
            logger.output(reason);
            logger.failNode(reason);
            if (ownsLogger) logger.finish('failure', { reason });
            return formatNativeRunResult({ state: 'failure', logger, chain: entry.instruction, failedNode: 'preflight', reason });
        }

        const decisions = children.map((child) => ({
            id: child.id,
            label: child.instruction || child.id,
            satisfied: entrySatisfiedByState(child, state),
        }));
        const firstUnsatisfied = decisions.findIndex(({ satisfied }) => !satisfied);
        logger.preflight(decisions, firstUnsatisfied < 0 ? 'complete' : decisions[firstUnsatisfied].label);
        if (firstUnsatisfied < 0) {
            const continuation = options._continuationLabel ?? 'complete';
            logger.signal(entry.instruction, continuation, true, 'all child-chain targets already satisfied');
            if (ownsLogger) logger.finish('success', { nodes: 0, preflight_complete: true, composed_children: children.length });
            return formatNativeRunResult({ state: 'success', logger, chain: entry.instruction });
        }

        logger.signal(entry.instruction, decisions[firstUnsatisfied].label, true);
        for (let index = firstUnsatisfied; index < children.length; index++) {
            if (decisions[index].satisfied) continue;
            const child = children[index];
            const nextUnsatisfied = decisions.findIndex((decision, candidateIndex) => (
                candidateIndex > index && !decision.satisfied
            ));
            const continuation = nextUnsatisfied >= 0
                ? decisions[nextUnsatisfied].label
                : options._continuationLabel || 'complete';
            const result = await this.run(`!runChain(${JSON.stringify(child.id)})`, {
                ...options,
                _logger: logger,
                _entries: entries,
                _resolvedEntry: child,
                _activeCompositions: active,
                _continuationLabel: continuation,
            });
            logger.chainId = entry.id || entry.instruction;
            if (!/^\[RUN_CHAIN\] state=success$/m.test(result)) {
                const reason = result.match(/^\[RUN_CHAIN\] reason=(.+)$/m)?.[1]
                    || `child chain ${child.instruction || child.id} failed`;
                if (ownsLogger) logger.finish('failure', { failed_child: child.id, reason });
                return formatNativeRunResult({
                    state: 'failure',
                    logger,
                    chain: entry.instruction,
                    failedNode: child.instruction || child.id,
                    reason,
                });
            }
        }

        if (ownsLogger) logger.finish('success', { composed_children: children.length });
        return formatNativeRunResult({ state: 'success', logger, chain: entry.instruction });
    }

    async #executeNodeCommand(node, command, options, logger) {
        const execute = async (repeatUntil = null) => {
            options.signal?.throwIfAborted();
            const result = await this.router.execute(command, {
                signal: options.signal,
                waitForCompletion: true,
                timeoutMs: options.timeoutMs,
                onStatus: (event, payload) => logger.status(event, payload),
                ...(options.conceptApproachTrial ? { conceptApproachTrial: options.conceptApproachTrial } : {}),
                ...(repeatUntil ? { repeatUntil } : {}),
            });
            options.signal?.throwIfAborted();
            return result;
        };
        const repeat = node.repeat_until;
        if (!repeat?.key) return execute();
        const desired = Number(repeat.count ?? 1);
        const maxAttempts = Number(repeat.max_attempts ?? 1);
        if (!Number.isInteger(desired) || desired < 1) {
            throw new Error(`${node.id} repeat_until count must be a positive integer`);
        }
        if (!Number.isInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > 64) {
            throw new Error(`${node.id} repeat_until max_attempts must be between 1 and 64`);
        }
        const readState = () => this.router.execute('!state', {
            waitForCompletion: true,
            recordMotionTrajectory: false,
            timeoutMs: Math.min(options.timeoutMs ?? 5000, 5000),
            onStatus: (event, payload) => logger.status(event, payload),
        });
        let state = await readState();
        if (stateItemCount(state, repeat.key) >= desired) {
            return { state: 'succeeded', repeat_until: repeat.key, attempts: 0, observed: desired };
        }
        const persistentCollection = /^!collectBlocks\(/i.test(command);
        let result;
        let firstAttempt = 1;
        if (persistentCollection) {
            result = await execute({ key: repeat.key, count: desired, maxAttempts });
            state = await readState();
            const observed = stateItemCount(state, repeat.key);
            if (observed >= desired) {
                return typeof result === 'object' && result !== null
                    ? { ...result, repeat_until: repeat.key,
                        attempts: Number(result.attempts ?? 1), observed }
                    : { result, repeat_until: repeat.key, attempts: 1, observed };
            }
            // A stale BODY ignores the optional repeat fields and completes one
            // block. Retain the old loop as a compatibility fallback until BODY
            // is restarted with the persistent collector.
            if (result?.repeat_until === repeat.key) {
                throw new Error(
                    `${node.id} did not obtain ${repeat.key} x${desired} after ${maxAttempts} attempts`
                );
            }
            firstAttempt = 2;
        }
        for (let attempt = firstAttempt; attempt <= maxAttempts; attempt++) {
            result = await execute();
            state = await readState();
            const observed = stateItemCount(state, repeat.key);
            if (observed >= desired) {
                return typeof result === 'object' && result !== null
                    ? { ...result, repeat_until: repeat.key, attempts: attempt, observed }
                    : { result, repeat_until: repeat.key, attempts: attempt, observed };
            }
        }
        throw new Error(
            `${node.id} did not obtain ${repeat.key} x${desired} after ${maxAttempts} attempts`
        );
    }
}

export const nativeChainInternals = {
    commandsForEntry,
    labelForCommand,
    resolvePlaceholders,
    captureBindings,
    runChainTarget,
    plannedExecutionNodes,
    composedChildren,
    entrySatisfiedByState,
    stateItemCount,
    missingNodeMaterials,
    acquisitionEntryFor,
    synthesizedAcquisitionEntry,
    withTargetCount,
};
