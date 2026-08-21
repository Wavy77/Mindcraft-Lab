import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { botLogDirectory } from '../utils/log_paths.js';

function safeFilePart(value) {
    return String(value || 'native-command')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 80) || 'native_command';
}

function timestampForFile(date = new Date()) {
    return date.toISOString().replace(/[:.]/g, '-');
}

function oneLine(value) {
    return String(value ?? '')
        .replace(/[\r\n]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function quoted(value) {
    return JSON.stringify(oneLine(value));
}

export class NativeRunLogger {
    constructor(options = {}) {
        const rootDir = options.rootDir ?? process.cwd();
        const agentName = options.agentName ?? 'andy';
        const label = options.label ?? 'native command';
        const prefix = options.prefix ?? 'chain';
        const fileName = `${prefix}_${safeFilePart(label)}_${timestampForFile(options.startedAt)}.txt`;
        this.logPath = path.join(botLogDirectory(agentName, 'instruction', rootDir), fileName);
        this.debugLogPath = path.join(botLogDirectory(agentName, 'debug', rootDir), fileName);
        this.onConcise = options.onConcise ?? (() => {});
        this.currentNode = null;
        this.currentCommand = null;
        this.currentOutput = null;
        this.finished = false;
        mkdirSync(path.dirname(this.logPath), { recursive: true });
        mkdirSync(path.dirname(this.debugLogPath), { recursive: true });
        writeFileSync(this.logPath, '', 'utf8');
        writeFileSync(this.debugLogPath, '', 'utf8');
        this.append(`[NODE] ${quoted(label)}`, { concise: true });
        this.debug(`[NATIVE_RUN] started_at=${new Date(options.startedAt ?? Date.now()).toISOString()} origin=${quoted(options.origin ?? 'unknown')}`);
    }

    append(line, options = {}) {
        const normalized = oneLine(line);
        appendFileSync(this.debugLogPath, `${normalized}\n`, 'utf8');
        if (options.concise) {
            appendFileSync(this.logPath, `${normalized}\n`, 'utf8');
            this.onConcise(normalized);
        }
    }

    debug(line) {
        this.append(line);
    }

    signal(source, target, ok = true, reason = '') {
        const suffix = reason ? ` reason=${quoted(reason)}` : '';
        this.append(`[SIGNAL] ${quoted(source)} → ${quoted(target)} ${ok ? '✔' : '✘'}${suffix}`, { concise: true });
    }

    beginNode(label, command) {
        this.currentNode = label;
        this.currentCommand = command;
        this.currentOutput = null;
        this.append(`[S_START] ${quoted(label)}`, { concise: true });
        this.debug(`[CHAIN_NODE] label=${quoted(label)} executable=true`);
        this.debug(`[COMMAND] ${quoted(command)}`);
    }

    status(eventName, payload) {
        this.debug(`[STATUS] event=${eventName} payload=${quoted(JSON.stringify(payload ?? {}))}`);
    }

    output(value) {
        const text = typeof value === 'string' ? value : JSON.stringify(value ?? {});
        this.currentOutput = text;
        this.debug(`[OUTPUT] ${quoted(text)}`);
    }

    succeedNode(nextLabel = 'complete', reason = 'command completed') {
        this.debug(`[STATE] ${quoted(`SUCCESS ${reason}`)}`);
        this.signal(this.currentNode, nextLabel, true);
        this.currentNode = null;
        this.currentCommand = null;
        this.currentOutput = null;
    }

    failNode(reason) {
        const label = this.currentNode || 'native command';
        this.append(`[NODE] ${quoted(label)}`, { concise: true });
        if (this.currentCommand) this.append(`  [COMMAND] ${quoted(this.currentCommand)}`, { concise: true });
        if (this.currentOutput) this.append(`  [OUTPUT] ${quoted(this.currentOutput)}`, { concise: true });
        this.append(`  [STATE] ${quoted(`FAIL ${reason}`)}`, { concise: true });
        this.signal(label, 'failure', false, reason);
    }

    finish(state, details = {}) {
        if (this.finished) return;
        this.finished = true;
        this.debug(`[NATIVE_RUN] state=${state} finished_at=${new Date().toISOString()} details=${quoted(JSON.stringify(details))}`);
    }
}

export function formatNativeRunResult({ state, logger, chain = null, failedNode = null, reason = null }) {
    return [
        `[RUN_CHAIN] state=${state}`,
        chain ? `[RUN_CHAIN] chain=${chain}` : null,
        failedNode ? `[RUN_CHAIN] failed_node=${failedNode}` : null,
        reason ? `[RUN_CHAIN] reason=${oneLine(reason)}` : null,
        `[RUN_CHAIN] log=${logger.logPath}`,
        `[RUN_CHAIN] debug_log=${logger.debugLogPath}`,
    ].filter(Boolean).join('\n');
}

export function formatNativeCommandResult({ state, logger, command, reason = null }) {
    return [
        `[NATIVE_COMMAND] state=${state}`,
        `[NATIVE_COMMAND] command=${oneLine(command)}`,
        reason ? `[NATIVE_COMMAND] reason=${oneLine(reason)}` : null,
        `[NATIVE_COMMAND] log=${logger.logPath}`,
        `[NATIVE_COMMAND] debug_log=${logger.debugLogPath}`,
    ].filter(Boolean).join('\n');
}
