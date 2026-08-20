import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'fs';
import path from 'path';
import {
    writeHippocampalProposalRequest,
    writeLatestHippocampalProposalRequest,
} from './hippocampal_proposals.js';

function nowIso() {
    return new Date().toISOString();
}

function fileTimestamp(timestamp = nowIso()) {
    return String(timestamp).replace(/[:.]/g, '-');
}

function cleanInline(value = '') {
    return String(value ?? '').replace(/\r?\n/g, ' | ').trim();
}

function stripWrappingQuotes(value = '') {
    const text = String(value ?? '').trim();
    if (
        (text.startsWith('"') && text.endsWith('"')) ||
        (text.startsWith("'") && text.endsWith("'"))
    ) {
        return text.slice(1, -1).replace(/\\"/g, '"').replace(/\\'/g, "'");
    }
    return text;
}

function parseDelimitedArgs(raw = '') {
    const args = [];
    const matcher = /"((?:\\"|[^"])*)"|'((?:\\'|[^'])*)'|([^,\s)]+)/g;
    let match = matcher.exec(raw);
    while (match) {
        args.push(stripWrappingQuotes(match[1] ?? match[2] ?? match[3] ?? ''));
        match = matcher.exec(raw);
    }
    return args;
}

export function parseLearnCommandArguments(message = '') {
    const text = String(message ?? '').trim();
    const match = text.match(/^!learn\b([\s\S]*)$/i);
    if (!match) {
        return null;
    }

    const rest = match[1].trim();
    if (!rest) {
        return [];
    }

    const parenMatch = rest.match(/^\(([\s\S]*)\)\s*$/);
    if (parenMatch) {
        return parseDelimitedArgs(parenMatch[1]);
    }

    const actionMatch = rest.match(/^([A-Za-z_][A-Za-z0-9_-]*)\b([\s\S]*)$/);
    if (!actionMatch) {
        return [stripWrappingQuotes(rest)];
    }

    const action = actionMatch[1];
    const remainder = actionMatch[2].trim();
    if (!remainder) {
        return [action];
    }
    return [action, stripWrappingQuotes(remainder)];
}

function parseActionCoordinate(value = '') {
    const match = String(value || '').match(/^\[?(-?\d+),\s*(-?\d+),\s*(-?\d+)\]?$/);
    if (!match) {
        return null;
    }
    return {
        x: Number.parseInt(match[1], 10),
        y: Number.parseInt(match[2], 10),
        z: Number.parseInt(match[3], 10),
    };
}

function parseVectorCoordinate(value = '') {
    const match = String(value || '').match(/^\[?(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)\]?$/);
    if (!match) {
        return null;
    }
    return {
        x: Number.parseFloat(match[1]),
        y: Number.parseFloat(match[2]),
        z: Number.parseFloat(match[3]),
    };
}

function distanceBetween(a, b) {
    if (!a || !b) {
        return Infinity;
    }
    const dx = a.x - b.x;
    const dy = a.y - b.y;
    const dz = a.z - b.z;
    return Math.sqrt((dx * dx) + (dy * dy) + (dz * dz));
}

function parseStructuredActionLine(line = '') {
    const parts = String(line || '').trim().split(/\s+/).filter(Boolean);
    if (parts[0] !== 'ACTION') {
        return null;
    }

    let cursor = 1;
    if (parts[cursor] === 'PIN') {
        cursor += 1;
    }

    const type = parts[cursor] || '';
    cursor += 1;

    const fields = {};
    for (let index = cursor; index < parts.length; index++) {
        const eq = parts[index].indexOf('=');
        if (eq <= 0) {
            continue;
        }
        fields[parts[index].slice(0, eq)] = parts[index].slice(eq + 1);
    }

    return { type, fields, line };
}

function normalizeTargetLabel(text = '') {
    return String(text || '')
        .toLowerCase()
        .replace(/^minecraft:/, '')
        .replace(/[^a-z0-9_ ]/g, ' ')
        .trim()
        .replace(/\s+/g, '_');
}

function humanLabel(text = '') {
    return normalizeTargetLabel(text).replace(/_/g, ' ');
}

function targetForAction(action) {
    if (!action) {
        return 'unknown';
    }
    if (action.type === 'break_block') {
        return normalizeTargetLabel(action.fields.previous_block || action.fields.result_block || action.fields.item || 'unknown');
    }
    if (action.type === 'place_block' || action.type === 'place_fluid') {
        return normalizeTargetLabel(action.fields.result_block || action.fields.item || 'unknown');
    }
    return normalizeTargetLabel(action.fields.item || action.fields.result_block || action.fields.previous_block || 'unknown');
}

function describeCoordRange(coords = []) {
    if (!coords.length) {
        return null;
    }
    const xs = coords.map(coord => coord.x);
    const ys = coords.map(coord => coord.y);
    const zs = coords.map(coord => coord.z);
    return {
        min: {
            x: Math.min(...xs),
            y: Math.min(...ys),
            z: Math.min(...zs),
        },
        max: {
            x: Math.max(...xs),
            y: Math.max(...ys),
            z: Math.max(...zs),
        },
    };
}

function deriveInstructionFromExplanation(explanation = '') {
    const text = cleanInline(explanation);
    const thisIs = text.match(/\bthis is\s+([^.!?]+)/i);
    if (thisIs?.[1]) {
        return thisIs[1].trim();
    }

    const firstSentence = text.split(/[.!?]/)[0]?.trim();
    return firstSentence || 'learned player action';
}

function createPrimaryPattern(actions = []) {
    const counts = new Map();
    for (const action of actions) {
        const target = targetForAction(action);
        const key = `${action.type}:${target}`;
        const existing = counts.get(key) || {
            type: action.type,
            target,
            count: 0,
            coords: [],
            lines: [],
        };
        existing.count += 1;
        const coord = parseActionCoordinate(action.fields.result_coord);
        if (coord) {
            existing.coords.push(coord);
        }
        existing.lines.push(action.line);
        counts.set(key, existing);
    }

    return [...counts.values()].sort((left, right) => right.count - left.count)[0] || null;
}

function buildCandidateChain({ id, sourcePlayer, explanation, actions, logFile }) {
    const primary = createPrimaryPattern(actions);
    const instruction = deriveInstructionFromExplanation(explanation);
    const createdAt = nowIso();

    if (!primary) {
        return {
            id,
            status: 'pending_approval',
            type: 'learned_episode_candidate',
            created_at: createdAt,
            updated_at: createdAt,
            source_player: sourcePlayer,
            explanation,
            stm_log_file: logFile,
            action_count: actions.length,
            action_summary: 'No structured ACTION lines were observed.',
            candidate_chain: {
                label: instruction,
                instruction,
                executable: false,
                replay_steps: [],
                nodes: [],
            },
        };
    }

    const coordRange = describeCoordRange(primary.coords);
    const targetLabel = humanLabel(primary.target);
    const isTreeMining = primary.type === 'break_block' && primary.target.endsWith('_log');
    const replaySteps = primary.type === 'break_block'
        ? [
            `!searchForBlock("${primary.target}", 64)`,
            `!collectBlocks("${primary.target}", ${Math.max(1, primary.count)})`,
        ]
        : [];
    const chainLabel = isTreeMining
        ? 'mine tree -> collect logs'
        : primary.type === 'break_block'
            ? `collect ${targetLabel}`
            : `${primary.type.replace(/_/g, ' ')} ${targetLabel}`;

    const nodes = [
        {
            key: `observe_${primary.type}_${primary.target}`,
            label: isTreeMining ? 'mine tree' : `${primary.type.replace(/_/g, ' ')} ${targetLabel}`,
            type: 'observed_action_pattern',
            action_type: primary.type,
            target: primary.target,
            observed_count: primary.count,
            coord_range: coordRange,
            evidence_lines: primary.lines.slice(0, 8),
        },
    ];

    if (isTreeMining) {
        nodes.push({
            key: 'collect_logs',
            label: 'collect logs',
            type: 'observed_outcome',
            target_item: primary.target,
            note: 'Breaking tree log blocks yields logs that can be turned into planks, sticks, tools, and building materials.',
        });
    }

    return {
        id,
        status: 'pending_approval',
        type: 'learned_episode_candidate',
        created_at: createdAt,
        updated_at: createdAt,
        source_player: sourcePlayer,
        explanation,
        stm_log_file: logFile,
        action_count: actions.length,
        action_summary: `${primary.count}x ${primary.type} ${primary.target}`,
        primary_pattern: {
            action_type: primary.type,
            target: primary.target,
            count: primary.count,
            coord_range: coordRange,
        },
        candidate_chain: {
            label: chainLabel,
            instruction,
            executable: false,
            approval_required: true,
            replay_steps: replaySteps,
            nodes,
        },
    };
}

export class LearningMode {
    constructor(agent, options = {}) {
        this.agent = agent;
        this.baseDir = options.baseDir || './bots';
        this.active = null;
    }

    agentDir() {
        return this.agent?.task_memory?.agentDir || path.join(this.baseDir, this.agent.name);
    }

    shortTermMemoryDir() {
        return path.join(this.agentDir(), 'short-term-memory');
    }

    displayPath(filePath) {
        const agentRelative = path.relative(this.agentDir(), filePath);
        if (agentRelative && !agentRelative.startsWith('..') && !path.isAbsolute(agentRelative)) {
            return agentRelative;
        }

        const cwdRelative = path.relative(process.cwd(), filePath);
        if (cwdRelative && !cwdRelative.startsWith('..') && !path.isAbsolute(cwdRelative)) {
            return cwdRelative;
        }

        return filePath;
    }

    start(sourcePlayer = null, rawMessage = '!learn start') {
        if (this.active) {
            return `Learning is already active. Use !learn stop "what this means" to save it.`;
        }

        const startedAt = nowIso();
        this.active = {
            id: `learn-${fileTimestamp(startedAt)}`,
            source_player: sourcePlayer,
            start_message: rawMessage,
            started_at: startedAt,
            observed_action_lines: [],
        };

        return `Learning started. I will watch ${sourcePlayer || 'the player'} until !learn stop "explanation".`;
    }

    getTargetEntity() {
        const sourcePlayer = this.active?.source_player;
        return sourcePlayer ? this.agent?.bot?.players?.[sourcePlayer]?.entity || null : null;
    }

    getBotPosition() {
        return this.agent?.bot?.entity?.position || null;
    }

    actionTimestampInActiveWindow(action) {
        const timestamp = action?.fields?.timestamp;
        if (!timestamp || timestamp === 'unknown') {
            return true;
        }

        const actionMs = Date.parse(timestamp);
        const startMs = Date.parse(this.active?.started_at || '');
        if (!Number.isFinite(actionMs) || !Number.isFinite(startMs)) {
            return true;
        }

        // Allow a small clock/flush skew, but reject older lines copied from latest.log.
        return actionMs >= (startMs - 10000);
    }

    actionMatchesLearningActor(action) {
        const actorPosition = parseVectorCoordinate(action?.fields?.player_pos || '');
        if (!actorPosition) {
            return true;
        }

        const targetPosition = this.getTargetEntity()?.position || null;
        if (targetPosition) {
            return distanceBetween(actorPosition, targetPosition) <= 8;
        }

        const botPosition = this.getBotPosition();
        if (botPosition && distanceBetween(actorPosition, botPosition) <= 1.25) {
            return false;
        }

        return true;
    }

    observePlayerActionLine(line, meta = {}) {
        if (!this.active) {
            return false;
        }

        const actionLine = typeof line === 'string' ? line.trim() : String(line ?? '').trim();
        const action = parseStructuredActionLine(actionLine);
        if (!action) {
            return false;
        }

        if (!this.actionTimestampInActiveWindow(action) || !this.actionMatchesLearningActor(action)) {
            return false;
        }

        this.active.observed_action_lines.push({
            line: actionLine,
            source: meta.source || 'unknown',
            rawLine: meta.rawLine || null,
            observed_at: nowIso(),
        });
        return true;
    }

    readObservedActionLines() {
        return (this.active?.observed_action_lines || []).map(entry => entry.line);
    }

    learnLogPath(timestamp = nowIso()) {
        const dir = this.shortTermMemoryDir();
        mkdirSync(dir, { recursive: true });
        return path.join(dir, `learn_log_${fileTimestamp(timestamp)}.txt`);
    }

    writeLearnLog({ stoppedAt, stopMessage, explanation, actionLines, candidate }) {
        const logPath = this.learnLogPath(stoppedAt);
        const lines = [
            `USER_START_MESSAGE ${this.active.source_player || 'unknown'}: ${cleanInline(this.active.start_message)}`,
            `USER_STOP_MESSAGE ${this.active.source_player || 'unknown'}: ${cleanInline(stopMessage)}`,
            `LEARN_EVENT ${this.active.id}`,
            `STARTED_AT ${this.active.started_at}`,
            `STOPPED_AT ${stoppedAt}`,
            `SOURCE_PLAYER ${this.active.source_player || 'unknown'}`,
            `EXPLANATION ${cleanInline(explanation)}`,
            `CANDIDATE_ID ${candidate.id}`,
            `CANDIDATE_CHAIN ${candidate.candidate_chain.label}`,
            `OBSERVED_ACTION_COUNT ${actionLines.length}`,
            'ACTION_MESSAGES',
            ...(actionLines.length > 0 ? actionLines : ['NO_ACTIONS_RECORDED']),
        ];

        writeFileSync(logPath, `${lines.join('\n')}\n`, 'utf8');
        return logPath;
    }

    async stop(explanation = '', sourcePlayer = null, rawMessage = '!learn stop') {
        if (!this.active) {
            return 'Learning is not active. Use !learn start first.';
        }

        const stoppedAt = nowIso();
        const actionLines = this.readObservedActionLines();
        const actions = actionLines
            .map(line => parseStructuredActionLine(line))
            .filter(Boolean);
        const candidateId = `candidate-${fileTimestamp(stoppedAt)}`;
        const provisionalCandidate = buildCandidateChain({
            id: candidateId,
            sourcePlayer: sourcePlayer || this.active.source_player,
            explanation,
            actions,
            logFile: null,
        });
        const logPath = this.writeLearnLog({
            stoppedAt,
            stopMessage: rawMessage,
            explanation,
            actionLines,
            candidate: provisionalCandidate,
        });

        const candidate = {
            ...provisionalCandidate,
            stm_log_file: path.basename(logPath),
        };

        let proposalRequest = null;
        try {
            proposalRequest = writeHippocampalProposalRequest({
                agent: this.agent,
                baseDir: this.baseDir,
                learnLogPath: logPath,
                candidate,
            });
        } catch (error) {
            console.warn(`[LearningMode] Failed to write hippocampal proposal request: ${error.message}`);
        }

        const candidateToStore = proposalRequest
            ? {
                ...candidate,
                hippocampal_proposal_request: {
                    schema_version: 'hippocampal_proposal_request_v3',
                    proposal_id: proposalRequest.proposalId,
                    request_file: this.displayPath(proposalRequest.requestJsonPath),
                    prompt_file: this.displayPath(proposalRequest.promptPath),
                    latest_prompt_file: this.displayPath(proposalRequest.latestPromptPath),
                    new_chat_message_file: this.displayPath(proposalRequest.latestNewChatPath),
                    expected_proposal_file: this.displayPath(proposalRequest.proposalOutputPath),
                },
            }
            : candidate;

        this.agent?.task_memory?.storeLearnedCandidate?.(candidateToStore);
        this.active = null;

        const promptSuffix = proposalRequest
            ? ` Codex prompt: ${this.displayPath(proposalRequest.latestNewChatPath)}.`
            : '';
        return `Saved learned episode ${path.basename(logPath)} with ${actionLines.length} observed actions. Candidate chain: ${candidate.candidate_chain.label} (pending approval).${promptSuffix}`;
    }

    status() {
        if (!this.active) {
            return 'Learning is idle. Use !learn start to begin recording a player demonstration, or !learn prompt to regenerate the Codex proposal prompt from the latest learn log.';
        }
        return `Learning is active since ${this.active.started_at}. Use !learn stop "what this means" to save the episode.`;
    }

    writeLatestProposalPrompt() {
        return writeLatestHippocampalProposalRequest(this.agent, this.baseDir);
    }

    async handleCommand(action = 'status', explanation = '', context = {}) {
        const normalized = String(action || 'status').toLowerCase();
        if (normalized === 'start') {
            return this.start(context.source_player, context.raw_message || '!learn start');
        }
        if (normalized === 'stop') {
            return await this.stop(
                explanation,
                context.source_player,
                context.raw_message || '!learn stop',
            );
        }
        if (normalized === 'status') {
            return this.status();
        }
        if (['prompt', 'proposal', 'propose', 'codex'].includes(normalized)) {
            const proposalRequest = this.writeLatestProposalPrompt();
            if (!proposalRequest) {
                return 'No learn_log_*.txt file was found. Use !learn start and !learn stop "explanation" first.';
            }
            return `Wrote Codex hippocampal proposal prompt ${this.displayPath(proposalRequest.latestPromptPath)}. New chat message: ${this.displayPath(proposalRequest.latestNewChatPath)}. Expected proposal: ${this.displayPath(proposalRequest.proposalOutputPath)}.`;
        }
        return `Unknown learn action "${action}". Use !learn start, !learn status, !learn prompt, or !learn stop "explanation".`;
    }

    listLearnLogs() {
        const dir = this.shortTermMemoryDir();
        if (!existsSync(dir)) {
            return [];
        }
        return readdirSync(dir)
            .filter(file => file.startsWith('learn_log_') && file.endsWith('.txt'))
            .sort();
    }
}
