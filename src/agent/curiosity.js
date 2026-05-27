import settings from './settings.js';
import convoManager from './conversation.js';
import * as world from './library/world.js';
import * as mc from '../utils/mcdata.js';
import { containsCommand, executeCommand, getCommand, parseCommandMessage } from './commands/index.js';

const DEFAULT_COMMAND = '!nearbyBlocks';
const APPROACH_COMMANDS = new Set(['!searchForBlock', '!searchForEntity', '!goToCoordinates']);
const SAFE_SAMPLE_BLOCK_MATCHES = [
    'flower',
    'poppy',
    'dandelion',
    'tulip',
    'daisy',
    'cornflower',
    'allium',
    'lily',
    'petals',
    'bamboo',
    'sugar_cane',
    'kelp',
    'pumpkin',
    'melon',
    'cactus',
    'mushroom',
    'oak_log',
    'birch_log',
    'spruce_log',
    'jungle_log',
    'acacia_log',
    'dark_oak_log',
    'mangrove_log',
    'cherry_log',
    'stone',
    'cobblestone',
    'dirt',
    'sand',
    'gravel',
    'clay'
];
const HAZARDOUS_BLOCK_MATCHES = ['lava', 'fire', 'magma', 'cactus'];

function toIntPosition(position) {
    return {
        x: Math.floor(position.x),
        y: Math.floor(position.y),
        z: Math.floor(position.z)
    };
}

function distanceTo(bot, position) {
    if (!position) {
        return Infinity;
    }
    return bot.entity.position.distanceTo(position);
}

function isApproachCommand(commandName) {
    return APPROACH_COMMANDS.has(commandName);
}

function trimOutcome(outcome) {
    return String(outcome || 'No notable output.').replace(/\s+/g, ' ').trim();
}

export class CuriosityThread {
    constructor(agent) {
        this.agent = agent;
        this.idle_time = 0;
        this.active = false;
        this.last_run_at = 0;
        this.recent_focuses = new Map();
        this.recent_notes = [];
    }

    update(delta) {
        if (!this.shouldRun()) {
            this.idle_time = 0;
            return;
        }

        this.idle_time += delta;
        const activationDelay = settings.curiosity_activation_delay_ms ?? 12000;
        const cooldown = settings.curiosity_cooldown_ms ?? 45000;
        const now = Date.now();

        if (this.active) {
            return;
        }
        if (this.idle_time < activationDelay) {
            return;
        }
        if (now - this.last_run_at < cooldown) {
            return;
        }

        this.active = true;
        this.last_run_at = now;
        this.idle_time = 0;
        this.explore().catch((error) => {
            console.error('Curiosity thread failed:', error);
        }).finally(() => {
            this.active = false;
        });
    }

    shouldRun() {
        if (settings.enable_curiosity === false) {
            return false;
        }
        if (this.agent.shut_up) {
            return false;
        }
        if (this.agent.task?.data) {
            return false;
        }
        if (!this.agent.bot || !this.agent.isIdle()) {
            return false;
        }
        if (this.agent.self_prompter.isActive() || this.agent.self_prompter.isPaused()) {
            return false;
        }
        if (convoManager.inConversation()) {
            return false;
        }
        if (this.agent.npc?.data?.curr_goal) {
            return false;
        }
        if (Array.isArray(this.agent.npc?.data?.goals) && this.agent.npc.data.goals.length > 0) {
            return false;
        }
        return true;
    }

    async explore() {
        if (!this.agent.bot?.entity?.position) {
            return;
        }

        const emotionState = this.agent.emotions?.getState() || {
            dominant: 'happy',
            levels: { happy: 0.25, sad: 0.1, fear: 0.05, anger: 0.05 },
            reasons: { happy: [], sad: [], fear: [], anger: [] },
            summary: 'Emotion: happy'
        };
        const snapshot = this._buildSnapshot(emotionState);
        if (snapshot.candidates.length === 0) {
            return;
        }

        const allowedCommands = this._getAllowedCommands(snapshot.candidates);
        const response = await this.agent.prompter.promptCuriosity(
            snapshot.prompt,
            this._getRecentNotesText(),
            this._getAllowedCommandDocs(allowedCommands),
            this._formatEmotionPrompt(emotionState)
        );
        const parsed = this._parseResponse(response);
        const fallbackCandidate = this._preferredFallbackCandidate(snapshot.candidates, emotionState);
        const selectedCandidate = this._selectCandidate(parsed, snapshot.candidates, fallbackCandidate, emotionState);
        const parsedMatchesCandidate = this._candidateMatchesText(selectedCandidate, parsed.focus);
        const focus = parsedMatchesCandidate && parsed.focus ? parsed.focus : selectedCandidate.label;
        const reason = parsedMatchesCandidate && parsed.reason ? parsed.reason : selectedCandidate.reason;
        const question = parsedMatchesCandidate && parsed.question ? parsed.question : `I wonder what I can learn from ${focus}.`;
        const preferredCommand = this._selectCommand(parsed.command, selectedCandidate, allowedCommands);
        const plan = this._buildEmbodiedPlan(selectedCandidate, preferredCommand, emotionState);

        await this.agent.history.add(
            'system',
            `[Curiosity|${emotionState.dominant}] Focus: ${focus}. Reason: ${reason}. Question: ${question}. Plan: ${plan.style}.`
        );

        if (settings.narrate_curiosity) {
            this.agent.openChat(`${question} (${emotionState.dominant}) ${this._chatPlanLine(plan.style)}`);
        }

        const outcomes = [];
        for (const command of plan.commands) {
            const outcome = trimOutcome(await executeCommand(this.agent, command));
            outcomes.push({ command, outcome });
        }

        const outcomeSummary = outcomes.map(entry => `${entry.command} => ${entry.outcome}`).join(' | ');
        await this.agent.history.add('system', `[Curiosity] Outcome: ${outcomeSummary}`);
        await this.agent.history.save();

        this._rememberFocus(selectedCandidate.key, focus, question, outcomeSummary);
    }

    _buildSnapshot(emotionState) {
        const bot = this.agent.bot;
        const position = bot.entity.position;
        const inventory = world.getInventoryCounts(bot);
        const inventoryEntries = Object.entries(inventory).sort((a, b) => b[1] - a[1]);
        const craftable = world.getCraftableItems(bot).slice(0, 10);
        const nearbyBlockTypes = world.getNearbyBlockTypes(bot, 10).slice(0, 14);
        const nearbyEntities = world.getNearbyEntities(bot, 16)
            .filter(entity => entity.name !== 'item' && entity.type !== 'player')
            .slice(0, 12);

        const candidates = [];

        for (const blockType of nearbyBlockTypes) {
            const nearestBlock = world.getNearestBlock(bot, blockType, 16);
            if (!nearestBlock) {
                continue;
            }
            const blockPos = nearestBlock.position;
            const intPos = toIntPosition(blockPos);
            const label = `${blockType} @ ${intPos.x},${intPos.y},${intPos.z}`;
            candidates.push({
                key: `block:${blockType}:${intPos.x}:${intPos.y}:${intPos.z}`,
                type: 'block',
                subject: blockType,
                label,
                position: blockPos,
                distance: distanceTo(bot, blockPos),
                hazardous: this._isHazardousSubject(blockType),
                inspectCommand: settings.allow_vision
                    ? `!lookAtPosition(${intPos.x}, ${intPos.y}, ${intPos.z})`
                    : '!nearbyBlocks',
                approachCommand: `!goToCoordinates(${intPos.x}, ${intPos.y}, ${intPos.z}, 2)`
            });
        }

        for (const [item, count] of inventoryEntries.slice(0, 10)) {
            candidates.push({
                key: `inventory:${item}`,
                type: 'inventory',
                subject: item,
                label: `${item} x${count}`,
                distance: 0,
                inspectCommand: '!inventory'
            });
        }

        for (const item of craftable) {
            candidates.push({
                key: `craftable:${item}`,
                type: 'craftable',
                subject: item,
                label: item,
                distance: 0,
                inspectCommand: `!getCraftingPlan("${item}", 1)`
            });
        }

        for (const entity of nearbyEntities) {
            const entityPos = entity.position;
            const intPos = toIntPosition(entityPos);
            const hostile = mc.isHostile(entity);
            const label = entity.name === 'villager'
                ? `villager ${entity.id} (${world.getVillagerProfession(entity)})`
                : `${entity.name} @ ${intPos.x},${intPos.y},${intPos.z}`;
            candidates.push({
                key: `entity:${entity.name}:${entity.id}`,
                type: 'entity',
                subject: entity.name,
                label,
                position: entityPos,
                distance: distanceTo(bot, entityPos),
                hostile,
                inspectCommand: entity.name === 'villager'
                    ? `!showVillagerTrades(${entity.id})`
                    : '!entities',
                approachCommand: `!goToCoordinates(${intPos.x}, ${intPos.y}, ${intPos.z}, 2)`
            });
        }

        const chest = world.getNearestBlock(bot, 'chest', 8);
        if (chest) {
            const chestPos = chest.position;
            const intPos = toIntPosition(chestPos);
            candidates.push({
                key: `container:chest:${intPos.x}:${intPos.y}:${intPos.z}`,
                type: 'container',
                subject: 'chest',
                label: `chest @ ${intPos.x},${intPos.y},${intPos.z}`,
                position: chestPos,
                distance: distanceTo(bot, chestPos),
                inspectCommand: '!viewChest',
                approachCommand: `!goToCoordinates(${intPos.x}, ${intPos.y}, ${intPos.z}, 2)`
            });
        }

        for (const candidate of candidates) {
            candidate.reason = this._reasonFor(candidate, emotionState);
            candidate.score = this._scoreCandidate(candidate, emotionState);
        }

        const uniqueCandidates = [];
        const seenSubjects = new Set();
        for (const candidate of candidates.sort((a, b) => b.score - a.score)) {
            const subjectKey = `${candidate.type}:${candidate.subject}`;
            if (seenSubjects.has(subjectKey)) {
                continue;
            }
            seenSubjects.add(subjectKey);
            uniqueCandidates.push(candidate);
        }

        const topCandidates = uniqueCandidates.slice(0, 8);
        const lines = [
            `Current position: ${Math.floor(position.x)}, ${Math.floor(position.y)}, ${Math.floor(position.z)}`,
            `Emotion state: ${emotionState.summary}`,
            `Emotion triggers: ${this._formatEmotionReasons(emotionState)}`,
            `Nearby blocks: ${nearbyBlockTypes.length > 0 ? nearbyBlockTypes.join(', ') : 'none'}`,
            `Nearby entities: ${nearbyEntities.length > 0 ? nearbyEntities.map(entity => entity.name === 'villager' ? `villager ${entity.id} (${world.getVillagerProfession(entity)})` : entity.name).join(', ') : 'none'}`,
            `Inventory highlights: ${inventoryEntries.slice(0, 8).map(([item, count]) => `${item} x${count}`).join(', ') || 'empty'}`,
            `Craftable now: ${craftable.length > 0 ? craftable.join(', ') : 'nothing obvious'}`,
            `Top curiosity candidates: ${topCandidates.map(candidate => `${candidate.label} [${candidate.reason}]`).join('; ')}`
        ];

        return {
            candidates: topCandidates,
            prompt: lines.join('\n')
        };
    }

    _scoreCandidate(candidate, emotionState) {
        let score = this._noveltyScore(candidate.key) + 1;

        if (candidate.type === 'craftable') {
            score += 1.5;
        } else if (candidate.type === 'container') {
            score += 4.8;
        } else if (candidate.type === 'entity') {
            score += 3.8;
        } else if (candidate.type === 'inventory') {
            score += 0.4;
        } else {
            score += 3.2;
        }

        if (candidate.subject.includes('ore') || candidate.subject.startsWith('raw_')) {
            score += 2.4;
        }
        if (candidate.subject === 'villager' || candidate.subject === 'chest' || candidate.subject === 'crafting_table' || candidate.subject === 'furnace') {
            score += 2.6;
        }
        if (candidate.type === 'block' && this._isSafeSampleBlock(candidate.subject)) {
            score += 1;
        }
        if (candidate.distance && candidate.distance < 6) {
            score += 0.8;
        }
        if (candidate.position) {
            score += 1.4;
        }
        if (candidate.hazardous) {
            score += 1.5;
        }
        if (candidate.hostile) {
            score += 1.5;
        }

        const dominant = emotionState?.dominant;
        if (dominant === 'happy') {
            if (candidate.type === 'block' && this._isSafeSampleBlock(candidate.subject)) {
                score += 2;
            }
            if (candidate.subject.includes('flower') || candidate.subject.includes('bamboo') || candidate.subject.includes('pumpkin') || candidate.subject === 'villager') {
                score += 1.4;
            }
        } else if (dominant === 'sad') {
            if (candidate.subject === 'chest' || candidate.subject.includes('bed') || candidate.subject === 'villager') {
                score += 1.8;
            }
            if (candidate.type === 'craftable' || candidate.type === 'inventory') {
                score += 0.8;
            }
        } else if (dominant === 'fear') {
            if (candidate.hostile || candidate.hazardous) {
                score += 2.2;
            }
            if (candidate.subject.includes('door') || candidate.subject.includes('bed') || candidate.subject === 'chest' || candidate.subject === 'furnace') {
                score += 1.4;
            }
        } else if (dominant === 'anger') {
            if (candidate.hostile) {
                score += 2.2;
            }
            if (candidate.subject.includes('ore') || candidate.subject.includes('stone') || candidate.subject.includes('log')) {
                score += 1.2;
            }
        }

        return score;
    }

    _reasonFor(candidate, emotionState) {
        if (candidate.type === 'craftable' || candidate.type === 'container') {
            return 'usefulness';
        }
        if (candidate.hostile || candidate.hazardous) {
            return 'uncertainty';
        }
        if (this.recentFocuses(candidate.key)) {
            return 'follow-up';
        }
        if (emotionState?.dominant === 'fear' && (candidate.subject.includes('door') || candidate.subject.includes('bed') || candidate.subject === 'chest')) {
            return 'usefulness';
        }
        return 'novelty';
    }

    _noveltyScore(key) {
        const revisitWindow = settings.curiosity_revisit_window_ms ?? 180000;
        const lastSeen = this.recent_focuses.get(key);
        if (!lastSeen) {
            return 4;
        }
        const elapsed = Date.now() - lastSeen;
        if (elapsed > revisitWindow) {
            return 2;
        }
        if (elapsed > revisitWindow / 2) {
            return 0.5;
        }
        return -4;
    }

    _rememberFocus(key, focus, question, outcome) {
        const now = Date.now();
        this.recent_focuses.set(key, now);
        this.recent_focuses.set(`focus:${focus.toLowerCase()}`, now);

        const maxFocuses = settings.curiosity_max_recent_focuses ?? 12;
        while (this.recent_focuses.size > maxFocuses) {
            const firstKey = this.recent_focuses.keys().next().value;
            this.recent_focuses.delete(firstKey);
        }

        this.recent_notes.push({ focus, question, outcome, at: now });
        const maxNotes = settings.curiosity_note_count ?? 6;
        if (this.recent_notes.length > maxNotes) {
            this.recent_notes = this.recent_notes.slice(-maxNotes);
        }
    }

    _getRecentNotesText() {
        if (this.recent_notes.length === 0) {
            return 'None yet.';
        }
        return this.recent_notes.map((note) => {
            return `- Focus: ${note.focus}. Question: ${note.question}. Outcome: ${note.outcome}`;
        }).join('\n');
    }

    _getAllowedCommandDocs(allowedCommands) {
        return allowedCommands.map((commandName) => {
            const command = getCommand(commandName);
            if (!command) {
                return commandName;
            }
            let doc = `${commandName}: ${command.description}`;
            if (command.params) {
                const params = Object.keys(command.params).join(', ');
                if (params.length > 0) {
                    doc += ` Params: ${params}`;
                }
            }
            return doc;
        }).join('\n');
    }

    _getAllowedCommands(candidates = []) {
        const allowed = new Set([
            '!stats',
            '!emotions',
            '!inventory',
            '!nearbyBlocks',
            '!entities',
            '!craftable',
            '!getCraftingPlan',
            '!goToCoordinates',
            '!searchForBlock',
            '!searchForEntity',
            '!collectBlocks',
            '!moveAway',
            '!savedPlaces'
        ]);

        if (world.getNearestBlock(this.agent.bot, 'chest', 8)) {
            allowed.add('!viewChest');
        }
        if (candidates.some(candidate => candidate.type === 'entity' && candidate.subject === 'villager')) {
            allowed.add('!showVillagerTrades');
        }
        if (settings.allow_vision) {
            allowed.add('!lookAtPosition');
        }

        return Array.from(allowed).filter((name) => getCommand(name));
    }

    _parseResponse(response) {
        const cleaned = String(response || '')
            .replaceAll('```', '')
            .trim();

        const parsed = {
            question: '',
            focus: '',
            reason: '',
            command: ''
        };

        for (const line of cleaned.split('\n')) {
            const trimmed = line.trim();
            if (trimmed.toUpperCase().startsWith('QUESTION:')) {
                parsed.question = trimmed.slice('QUESTION:'.length).trim();
            } else if (trimmed.toUpperCase().startsWith('FOCUS:')) {
                parsed.focus = trimmed.slice('FOCUS:'.length).trim();
            } else if (trimmed.toUpperCase().startsWith('REASON:')) {
                parsed.reason = trimmed.slice('REASON:'.length).trim();
            } else if (trimmed.toUpperCase().startsWith('COMMAND:')) {
                parsed.command = trimmed.slice('COMMAND:'.length).trim();
            }
        }

        if (!parsed.command) {
            parsed.command = containsCommand(cleaned) ? cleaned.slice(cleaned.indexOf('!')).trim() : '';
        }

        return parsed;
    }

    _preferredFallbackCandidate(candidates, emotionState) {
        const embodiedCandidate = candidates.find(candidate => this._canTakeEmbodiedAction(candidate, emotionState));
        return embodiedCandidate || candidates[0];
    }

    _selectCandidate(parsed, candidates, fallbackCandidate, emotionState) {
        const focus = String(parsed?.focus || '').trim().toLowerCase();
        const command = String(parsed?.command || '').trim().toLowerCase();

        if (!focus && !command) {
            return fallbackCandidate;
        }

        let bestCandidate = fallbackCandidate;
        let bestScore = -Infinity;

        for (const candidate of candidates) {
            const subject = String(candidate.subject || '').toLowerCase();
            const label = String(candidate.label || '').toLowerCase();
            const key = String(candidate.key || '').toLowerCase();
            let score = candidate === fallbackCandidate ? 0.5 : 0;

            if (focus) {
                if (focus === subject || focus === label) {
                    score += 6;
                }
                if (label.includes(focus) || focus.includes(label)) {
                    score += 3.5;
                }
                if (subject.includes(focus) || focus.includes(subject)) {
                    score += 3;
                }
                if (key.includes(focus)) {
                    score += 2;
                }
            }

            if (command) {
                if (String(candidate.inspectCommand || '').toLowerCase() === command) {
                    score += 5;
                }
                if (String(candidate.approachCommand || '').toLowerCase() === command) {
                    score += 4;
                }
                if (subject && command.includes(subject)) {
                    score += 1.5;
                }
            }

            score += (candidate.score || 0) / 100;

            if (score > bestScore) {
                bestScore = score;
                bestCandidate = candidate;
            }
        }

        if (!this._canTakeEmbodiedAction(bestCandidate, emotionState)) {
            const embodiedCandidate = candidates.find(candidate => this._canTakeEmbodiedAction(candidate, emotionState));
            if (embodiedCandidate) {
                return embodiedCandidate;
            }
        }

        return bestCandidate || fallbackCandidate;
    }

    _selectCommand(command, fallbackCandidate, allowedCommands) {
        const candidateCommand = String(command || '').trim();
        const fallbackCommand = fallbackCandidate?.inspectCommand || DEFAULT_COMMAND;
        if (!candidateCommand) {
            return fallbackCommand;
        }

        const parsed = parseCommandMessage(candidateCommand);
        if (typeof parsed === 'string') {
            return fallbackCommand;
        }
        if (!allowedCommands.includes(parsed.commandName)) {
            return fallbackCommand;
        }
        if (!this._commandMatchesCandidate(candidateCommand, fallbackCandidate)) {
            return fallbackCommand;
        }
        return candidateCommand;
    }

    _buildEmbodiedPlan(candidate, preferredCommand, emotionState) {
        const commands = [];
        const maxCommands = settings.curiosity_embodied_max_commands ?? 2;
        const parsedPreferred = parseCommandMessage(preferredCommand);
        const preferredName = typeof parsedPreferred === 'string' ? null : parsedPreferred.commandName;
        const approachCommand = this._candidateApproachCommand(candidate, emotionState);
        const inspectCommand = preferredCommand || candidate.inspectCommand || DEFAULT_COMMAND;
        const sampleCommand = this._candidateSampleCommand(candidate, emotionState);
        const fear = emotionState?.levels?.fear ?? 0;
        const anger = emotionState?.levels?.anger ?? 0;

        if (candidate.hostile && fear >= anger) {
            commands.push('!moveAway(8)');
            if (commands.length < maxCommands) {
                commands.push('!entities');
            }
            return { commands, style: 'fear-driven retreat and observation' };
        }
        if (candidate.hazardous && fear > 0.35) {
            commands.push('!moveAway(6)');
            if (commands.length < maxCommands) {
                commands.push('!nearbyBlocks');
            }
            return { commands, style: 'careful retreat from a nearby hazard' };
        }

        if (approachCommand && (!preferredName || !isApproachCommand(preferredName))) {
            commands.push(approachCommand);
        }
        if (inspectCommand) {
            commands.push(inspectCommand);
        }
        if (preferredName && isApproachCommand(preferredName) && candidate.inspectCommand && candidate.inspectCommand !== preferredCommand && commands.length < maxCommands) {
            commands.push(candidate.inspectCommand);
        }
        if (sampleCommand && commands.length < maxCommands) {
            commands.push(sampleCommand);
        }

        const deduped = [];
        for (const command of commands) {
            if (!command || deduped.includes(command)) {
                continue;
            }
            deduped.push(command);
            if (deduped.length >= maxCommands) {
                break;
            }
        }

        if (deduped.length === 0) {
            deduped.push(DEFAULT_COMMAND);
        }

        return {
            commands: deduped,
            style: this._describePlanStyle(emotionState, deduped)
        };
    }

    _candidateApproachCommand(candidate, emotionState) {
        if (!candidate.approachCommand) {
            return null;
        }
        if (!this._shouldApproach(candidate, emotionState)) {
            return null;
        }
        return candidate.approachCommand;
    }

    _candidateSampleCommand(candidate, emotionState) {
        if (candidate.type !== 'block') {
            return null;
        }
        if (!this._shouldSample(candidate, emotionState)) {
            return null;
        }
        return `!collectBlocks("${candidate.subject}", 1)`;
    }

    _shouldApproach(candidate, emotionState) {
        const fear = emotionState?.levels?.fear ?? 0;
        const anger = emotionState?.levels?.anger ?? 0;

        if (!candidate.distance || candidate.distance <= 2.25) {
            return false;
        }
        if (candidate.hazardous) {
            return false;
        }
        if (candidate.hostile) {
            return anger > 0.65 && fear < 0.45;
        }
        if (fear > 0.65 && candidate.type !== 'container' && candidate.subject !== 'villager') {
            return false;
        }
        return true;
    }

    _shouldSample(candidate, emotionState) {
        const fear = emotionState?.levels?.fear ?? 0;
        const happy = emotionState?.levels?.happy ?? 0;
        const anger = emotionState?.levels?.anger ?? 0;

        if (candidate.hazardous || candidate.distance > 5) {
            return false;
        }
        if (!this._isSafeSampleBlock(candidate.subject)) {
            return false;
        }
        if (fear > 0.45) {
            return false;
        }
        return happy > 0.4 || anger > 0.55 || candidate.reason === 'usefulness';
    }

    _isSafeSampleBlock(subject) {
        return SAFE_SAMPLE_BLOCK_MATCHES.some(match => subject.includes(match));
    }

    _isHazardousSubject(subject) {
        return HAZARDOUS_BLOCK_MATCHES.some(match => subject.includes(match));
    }

    _canTakeEmbodiedAction(candidate, emotionState) {
        if (!candidate) {
            return false;
        }
        if ((candidate.hostile || candidate.hazardous) && (emotionState?.levels?.fear ?? 0) > 0.25) {
            return true;
        }
        if (this._candidateApproachCommand(candidate, emotionState)) {
            return true;
        }
        if (this._candidateSampleCommand(candidate, emotionState)) {
            return true;
        }
        return candidate.type === 'container';
    }

    _candidateMatchesText(candidate, text) {
        const normalized = String(text || '').trim().toLowerCase();
        if (!normalized) {
            return false;
        }
        const subject = String(candidate.subject || '').toLowerCase();
        const label = String(candidate.label || '').toLowerCase();
        const key = String(candidate.key || '').toLowerCase();
        return normalized === subject
            || normalized === label
            || subject.includes(normalized)
            || label.includes(normalized)
            || normalized.includes(subject)
            || key.includes(normalized);
    }

    _commandMatchesCandidate(command, candidate) {
        const normalized = String(command || '').trim().toLowerCase();
        if (!normalized || !candidate) {
            return false;
        }
        return normalized === String(candidate.inspectCommand || '').toLowerCase()
            || normalized === String(candidate.approachCommand || '').toLowerCase()
            || normalized.includes(String(candidate.subject || '').toLowerCase());
    }

    _formatEmotionPrompt(emotionState) {
        const reasonText = this._formatEmotionReasons(emotionState);
        return `${emotionState.summary}. Triggers: ${reasonText}`;
    }

    _formatEmotionReasons(emotionState) {
        const dominant = emotionState?.dominant;
        const reasons = emotionState?.reasons?.[dominant] || [];
        if (reasons.length === 0) {
            return 'nothing especially intense';
        }
        return reasons.map(reason => reason.message).join('; ');
    }

    _describePlanStyle(emotionState, commands) {
        const dominant = emotionState?.dominant || 'happy';
        const includesApproach = commands.some(command => {
            const parsed = parseCommandMessage(command);
            return typeof parsed !== 'string' && isApproachCommand(parsed.commandName);
        });
        if (dominant === 'fear') {
            return includesApproach
                ? 'nervous but deliberate approach'
                : 'cautious observation';
        }
        if (dominant === 'sad') {
            return 'gentle, reflective investigation';
        }
        if (dominant === 'anger') {
            return 'direct embodied inspection';
        }
        return 'playful embodied curiosity';
    }

    _chatPlanLine(style) {
        if (style.includes('retreat')) {
            return "I'll back up and check it from there.";
        }
        if (style.includes('approach')) {
            return "I'll walk over and inspect it.";
        }
        if (style.includes('direct')) {
            return "I'll go check it out directly.";
        }
        if (style.includes('gentle')) {
            return "I'll take a closer look.";
        }
        return "I'll check it out.";
    }

    recentFocuses(key) {
        return this.recent_focuses.has(key) || this.recent_focuses.has(`focus:${key.toLowerCase()}`);
    }
}
