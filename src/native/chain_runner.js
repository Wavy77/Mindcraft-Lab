import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { NativeRunLogger, formatNativeRunResult } from './run_logger.js';

function normalizeEntries(document) {
    if (Array.isArray(document)) return document;
    if (Array.isArray(document?.entries)) return document.entries;
    if (Array.isArray(document?.chains)) return document.chains;
    return [];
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
    for (const key of ['selected_log_type', 'selected_plank_type']) {
        if (result?.[key]) bindings[key] = result[key];
    }
}

export class NativeChainRunner {
    constructor(router, options = {}) {
        this.router = router;
        this.rootDir = options.rootDir ?? process.cwd();
        this.agentName = options.agentName ?? 'andy';
        this.onConcise = options.onConcise;
        this.chainFiles = options.chainFiles ?? [
            path.join(this.rootDir, 'bots', this.agentName, 'native_chains.json'),
            path.join(this.rootDir, 'bots', this.agentName, 'task_memories.json'),
        ];
    }

    isRunChain(input) {
        return /^\/?andy\s+!runChain\(/i.test(String(input).trim())
            || /^!runChain\(/i.test(String(input).trim());
    }

    async resolve(instruction) {
        const entries = [];
        for (const file of this.chainFiles) {
            try {
                entries.push(...normalizeEntries(JSON.parse(await readFile(file, 'utf8'))));
            } catch (error) {
                if (error.code !== 'ENOENT') throw error;
            }
        }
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
        const normalizedLine = String(input).trim().replace(/^\/andy\s+/, '');
        const requested = runChainTarget(normalizedLine);
        const entry = await this.resolve(requested);
        const label = entry?.instruction || requested;
        const logger = new NativeRunLogger({
            rootDir: this.rootDir,
            agentName: this.agentName,
            label,
            prefix: 'chain',
            origin: options.origin,
            onConcise: this.onConcise,
        });
        if (!entry) {
            const reason = `No native chain matched "${requested}".`;
            logger.beginNode(requested, normalizedLine);
            logger.output(reason);
            logger.failNode(reason);
            logger.finish('failure', { reason });
            return formatNativeRunResult({ state: 'failure', logger, chain: requested, failedNode: requested, reason });
        }

        const nodes = commandsForEntry(entry);
        if (!nodes.length) {
            const reason = 'native chain has no executable command nodes';
            logger.beginNode(label, normalizedLine);
            logger.output(reason);
            logger.failNode(reason);
            logger.finish('failure', { reason });
            return formatNativeRunResult({ state: 'failure', logger, chain: label, failedNode: label, reason });
        }

        const bindings = {};
        logger.signal(label, nodes[0].label, true);
        for (let nodeIndex = 0; nodeIndex < nodes.length; nodeIndex++) {
            const node = nodes[nodeIndex];
            for (const template of node.commands) {
                let command;
                try {
                    command = resolvePlaceholders(template, bindings);
                    logger.beginNode(node.label, command);
                    const result = await this.router.execute(command, {
                        waitForCompletion: true,
                        timeoutMs: options.timeoutMs,
                        onStatus: (event, payload) => logger.status(event, payload),
                    });
                    captureBindings(result, bindings);
                    logger.output(result);
                } catch (error) {
                    const reason = error?.message || String(error);
                    if (error?.status) logger.output(error.status);
                    else logger.output(reason);
                    logger.failNode(reason);
                    logger.finish('failure', { failed_node: node.label, command: command || template, reason, bindings });
                    return formatNativeRunResult({
                        state: 'failure',
                        logger,
                        chain: label,
                        failedNode: node.label,
                        reason,
                    });
                }
            }
            const nextLabel = nodes[nodeIndex + 1]?.label || 'complete';
            logger.succeedNode(nextLabel);
        }

        logger.finish('success', { bindings, nodes: nodes.length });
        return formatNativeRunResult({ state: 'success', logger, chain: label });
    }
}

export const nativeChainInternals = {
    commandsForEntry,
    labelForCommand,
    resolvePlaceholders,
    captureBindings,
    runChainTarget,
};
