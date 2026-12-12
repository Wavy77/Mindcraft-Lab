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
        this.signalGraphPath = path.join(rootDir, 'bots', agentName, 'native-signals.jsonl');
        this.chainId = null;
        this.currentNode = null;
        this.currentCommand = null;
        this.currentOutput = null;
        this.finished = false;
        mkdirSync(path.dirname(this.logPath), { recursive: true });
        mkdirSync(path.dirname(this.debugLogPath), { recursive: true });
        writeFileSync(this.logPath, '', 'utf8');
        writeFileSync(this.debugLogPath, '', 'utf8');
        this.telemetryBody = null;
        this.telemetryListener = null;
        this.debug(`[NODE] ${quoted(label)}`);
        this.debug(`[DEBUG_SCHEMA] ${JSON.stringify({
            schema: 'andy_native_debug_log_v2',
            body_state_prefix: '[BODY_STATE]',
            body_state_cadence: 'every BODY telemetry broadcast, normally every 2 client ticks',
        })}`);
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
        if (this.chainId) appendFileSync(this.signalGraphPath, `${JSON.stringify({
            chain_id: this.chainId, source, target, ok, reason,
        })}\n`, 'utf8');
        const suffix = reason ? ` reason=${quoted(reason)}` : '';
        this.append(`[SIGNAL] ${quoted(source)} → ${quoted(target)} ${ok ? '✔' : '✘'}${suffix}`, { concise: true });
    }

    preflight(decisions, startLabel = 'complete') {
        this.debug('[P_START] inventory-and-dependency scan');
        for (const decision of decisions) {
            const line = `[P] ${quoted(decision.label)} ${decision.satisfied ? '✔' : '✘'}`;
            this.append(line, { concise: true });
        }
        this.debug(`[P_END] ${startLabel === 'complete' ? 'complete ✔' : `start=${quoted(startLabel)}`}`);
    }

    missingMaterial(node, deficit) {
        this.append(
            `[MISSING_MATERIAL] node=${quoted(node)} item=${quoted(deficit.key)} required=${deficit.required} available=${deficit.available} missing=${deficit.missing}`,
            { concise: true },
        );
    }

    beginNode(label, command) {
        this.currentNode = label;
        this.currentCommand = command;
        this.currentOutput = null;
        this.debug(`[S_START] ${quoted(label)}`);
        this.debug(`[CHAIN_NODE] label=${quoted(label)} executable=true`);
        this.debug(`[COMMAND] ${quoted(command)}`);
    }

    status(eventName, payload) {
        this.debug(`[STATUS] event=${eventName} payload=${quoted(JSON.stringify(payload ?? {}))}`);
    }

    attachBodyTelemetry(body) {
        this.detachBodyTelemetry();
        if (!body?.on) return;
        this.telemetryBody = body;
        this.conceptListener = payload => this.debug(`[CONCEPT_ACTIVATION] ${JSON.stringify(payload)}`);
        body.on('concept.activation', this.conceptListener);
        this.conceptPathListener = (payload, envelope = {}) => this.debug(`[CONCEPT_PATH] ${JSON.stringify({
            received_at: new Date().toISOString(), source_nanos: envelope.source_nanos ?? null,
            chain_id: this.chainId, node: this.currentNode, command: this.currentCommand, payload,
            relation: 'observed_during_chain_node',
        })}`);
        body.on('planner.conceptgrow', this.conceptPathListener);
        body.on('planner.conceptplan', this.conceptPathListener);
        if (body.conceptActivationSnapshot) {
            this.debug(`[CONCEPT_SNAPSHOT] ${JSON.stringify(body.conceptActivationSnapshot)}`);
        }
        this.telemetryListener = (payload, envelope = {}) => {
            this.debug(`[BODY_STATE] ${JSON.stringify({
                received_at: new Date().toISOString(),
                sequence: envelope.sequence ?? null,
                correlation_id: envelope.correlation_id ?? null,
                source_nanos: envelope.source_nanos ?? null,
                state: payload ?? {},
            })}`);
        };
        body.on('state.telemetry', this.telemetryListener);
    }

    detachBodyTelemetry() {
        if (this.telemetryBody && this.conceptPathListener) {
            this.telemetryBody.off('planner.conceptgrow', this.conceptPathListener);
            this.telemetryBody.off('planner.conceptplan', this.conceptPathListener);
        }
        this.conceptPathListener = null;
        if (this.telemetryBody && this.conceptListener) {
            this.telemetryBody.off('concept.activation', this.conceptListener);
        }
        this.conceptListener = null;
        if (this.telemetryBody && this.telemetryListener) {
            this.telemetryBody.off('state.telemetry', this.telemetryListener);
        }
        this.telemetryBody = null;
        this.telemetryListener = null;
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
        this.debug(`[NODE] ${quoted(label)}`);
        if (this.currentCommand) this.append(`  [COMMAND] ${quoted(this.currentCommand)}`, { concise: true });
        if (this.currentOutput) this.append(`  [OUTPUT] ${quoted(this.currentOutput)}`, { concise: true });
        this.append(`  [STATE] ${quoted(`FAIL ${reason}`)}`, { concise: true });
        this.signal(label, 'failure', false, reason);
    }

    finish(state, details = {}) {
        if (this.finished) return;
        this.finished = true;
        try {
            this.debug(`[NATIVE_RUN] state=${state} finished_at=${new Date().toISOString()} details=${quoted(JSON.stringify(details))}`);
        } finally {
            this.detachBodyTelemetry();
        }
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
