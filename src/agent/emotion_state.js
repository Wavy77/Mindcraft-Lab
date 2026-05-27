import * as world from './library/world.js';
import * as mc from '../utils/mcdata.js';
import convoManager from './conversation.js';

const EMOTIONS = ['happy', 'sad', 'fear', 'anger'];
const FLOWER_NAMES = [
    'poppy', 'dandelion', 'blue_orchid', 'allium', 'azure_bluet', 'oxeye_daisy',
    'cornflower', 'lilac', 'lily_of_the_valley', 'sunflower', 'rose_bush',
    'peony', 'tulip', 'pink_petals'
];

function clamp(value, min = 0, max = 1) {
    return Math.max(min, Math.min(max, value));
}

function pushReason(reasons, emotion, weight, message) {
    if (weight <= 0) {
        return;
    }
    reasons[emotion].push({ weight, message });
}

function normalizeEmotion(value) {
    return Number(clamp(value).toFixed(2));
}

export class EmotionState {
    constructor(agent) {
        this.agent = agent;
        this.levels = {
            happy: 0.28,
            sad: 0.1,
            fear: 0.06,
            anger: 0.05
        };
        this.lastSnapshot = null;
        this.lastReasons = {
            happy: [],
            sad: [],
            fear: [],
            anger: []
        };
    }

    update(delta) {
        if (!this.agent.bot?.entity?.position) {
            return;
        }

        const snapshot = this._buildSnapshot();
        const { targets, reasons } = this._scoreSnapshot(snapshot);
        const blend = Math.min(0.35, Math.max(0.08, delta / 4000));

        for (const emotion of EMOTIONS) {
            this.levels[emotion] += (targets[emotion] - this.levels[emotion]) * blend;
            this.levels[emotion] = normalizeEmotion(this.levels[emotion]);
        }

        this.lastSnapshot = snapshot;
        this.lastReasons = reasons;
    }

    getState() {
        const state = this._buildState();
        return {
            ...state,
            summary: this.getSummaryLine(state)
        };
    }

    getSummaryLine(state = null) {
        const currentState = state || this._buildState();
        return `Emotion: ${currentState.dominant} (happy ${currentState.levels.happy}, sad ${currentState.levels.sad}, fear ${currentState.levels.fear}, anger ${currentState.levels.anger})`;
    }

    getDisplayLines() {
        const state = this.getState();
        const lines = [state.summary];
        const dominantReasons = state.reasons[state.dominant];
        if (dominantReasons.length > 0) {
            lines.push(`Emotion triggers: ${dominantReasons.map(reason => reason.message).join('; ')}`);
        }
        return lines;
    }

    _buildState() {
        const levels = {};
        for (const emotion of EMOTIONS) {
            levels[emotion] = normalizeEmotion(this.levels[emotion]);
        }

        const dominant = EMOTIONS.slice().sort((a, b) => levels[b] - levels[a])[0];
        return {
            dominant,
            levels,
            reasons: this._sortedReasons()
        };
    }

    _sortedReasons() {
        const reasons = {};
        for (const emotion of EMOTIONS) {
            reasons[emotion] = (this.lastReasons[emotion] || [])
                .slice()
                .sort((a, b) => b.weight - a.weight)
                .slice(0, 3);
        }
        return reasons;
    }

    _buildSnapshot() {
        const bot = this.agent.bot;
        const position = bot.entity.position;
        const nearbyEntities = world.getNearbyEntities(bot, 16)
            .filter(entity => entity.type !== 'player' && entity.name !== 'item');
        const hostiles = nearbyEntities.filter(entity => mc.isHostile(entity));
        const passives = nearbyEntities.filter(entity => mc.isHuntable(entity));
        const nearbyBlocks = world.getNearbyBlockTypes(bot, 10);
        const inventory = world.getInventoryCounts(bot);
        const nearbyPlayers = world.getNearbyPlayerNames(bot)
            .filter(name => !convoManager.getInGameAgents().includes(name));
        const nearbyBots = convoManager.getInGameAgents().filter(name => name !== this.agent.name);

        const legBlock = world.getBlockAtPosition(bot, 0, 0, 0).name;
        const headBlock = world.getBlockAtPosition(bot, 0, 1, 0).name;
        const belowBlock = world.getBlockAtPosition(bot, 0, -1, 0).name;

        const distanceToClosestHostile = hostiles.length > 0
            ? Math.min(...hostiles.map(entity => entity.position.distanceTo(position)))
            : Infinity;

        const recentDamage = Date.now() - (bot.lastDamageTime || 0) < 6000;
        const weather = bot.thunderState > 0 ? 'Thunderstorm' : (bot.rainState > 0 ? 'Rain' : 'Clear');

        return {
            health: Math.round(bot.health),
            hunger: Math.round(bot.food),
            weather,
            timeOfDay: bot.time.timeOfDay,
            hostiles,
            passives,
            nearbyBlocks,
            inventory,
            nearbyPlayers,
            nearbyBots,
            legBlock,
            headBlock,
            belowBlock,
            recentDamage,
            distanceToClosestHostile
        };
    }

    _scoreSnapshot(snapshot) {
        const reasons = {
            happy: [],
            sad: [],
            fear: [],
            anger: []
        };

        const lowHealth = clamp((10 - snapshot.health) / 10);
        const lowHunger = clamp((10 - snapshot.hunger) / 10);
        const storminess = snapshot.weather === 'Thunderstorm' ? 1 : (snapshot.weather === 'Rain' ? 0.55 : 0);
        const nightness = snapshot.timeOfDay >= 12000 ? 1 : 0;
        const daySafety = snapshot.weather === 'Clear' && snapshot.timeOfDay < 12000 ? 1 : 0;
        const lonely = snapshot.nearbyPlayers.length === 0 && snapshot.nearbyBots.length === 0 && snapshot.passives.length === 0 ? 1 : 0;
        const social = snapshot.nearbyPlayers.length > 0 || snapshot.nearbyBots.length > 0 ? 1 : 0;
        const passiveCount = Math.min(snapshot.passives.length, 4) / 4;
        const hostileCount = Math.min(snapshot.hostiles.length, 4) / 4;
        const hostileProximity = Number.isFinite(snapshot.distanceToClosestHostile)
            ? clamp((12 - snapshot.distanceToClosestHostile) / 12)
            : 0;
        const inHazard = ['lava', 'fire'].includes(snapshot.legBlock) || ['lava', 'fire'].includes(snapshot.headBlock);
        const drowning = snapshot.headBlock === 'water';
        const flowersNearby = snapshot.nearbyBlocks.some(block => FLOWER_NAMES.some(flower => block.includes(flower))) ? 1 : 0;
        const hasFood = Object.keys(snapshot.inventory).some(item => item.includes('bread') || item.includes('beef') || item.includes('chicken') || item.includes('berry') || item.includes('carrot') || item.includes('potato')) ? 1 : 0;
        const richInventory = Object.keys(snapshot.inventory).length > 6 ? 1 : 0;

        let fear = 0.04;
        fear += hostileCount * 0.3;
        fear += hostileProximity * 0.32;
        fear += lowHealth * 0.35;
        fear += snapshot.recentDamage ? 0.28 : 0;
        fear += inHazard ? 0.4 : 0;
        fear += drowning ? 0.2 : 0;
        fear += nightness * 0.08;
        fear += storminess * 0.08;

        pushReason(reasons, 'fear', hostileCount * 0.3, `${snapshot.hostiles.length} hostile mob(s) nearby`);
        pushReason(reasons, 'fear', hostileProximity * 0.32, `closest hostile only ${Number.isFinite(snapshot.distanceToClosestHostile) ? snapshot.distanceToClosestHostile.toFixed(1) : 'far'} blocks away`);
        pushReason(reasons, 'fear', lowHealth * 0.35, `health is only ${snapshot.health}/20`);
        pushReason(reasons, 'fear', snapshot.recentDamage ? 0.28 : 0, 'was hurt recently');
        pushReason(reasons, 'fear', inHazard ? 0.4 : 0, `standing in ${snapshot.legBlock === 'lava' || snapshot.headBlock === 'lava' ? 'lava' : 'fire'}`);
        pushReason(reasons, 'fear', drowning ? 0.2 : 0, 'head is underwater');

        let anger = 0.03;
        anger += snapshot.recentDamage ? 0.45 : 0;
        anger += hostileProximity * 0.18;
        anger += hostileCount * 0.14;
        anger += inHazard ? 0.08 : 0;

        pushReason(reasons, 'anger', snapshot.recentDamage ? 0.45 : 0, 'something hurt me recently');
        pushReason(reasons, 'anger', hostileProximity * 0.18, 'danger is crowding my space');
        pushReason(reasons, 'anger', hostileCount * 0.14, `too many threats nearby`);

        let sad = 0.05;
        sad += storminess * 0.22;
        sad += nightness * 0.12;
        sad += lonely * 0.24;
        sad += lowHunger * 0.18;
        sad += lowHealth * 0.12;

        pushReason(reasons, 'sad', storminess * 0.22, `the weather is ${snapshot.weather.toLowerCase()}`);
        pushReason(reasons, 'sad', lonely * 0.24, 'nobody seems nearby');
        pushReason(reasons, 'sad', lowHunger * 0.18, `hunger is only ${snapshot.hunger}/20`);
        pushReason(reasons, 'sad', nightness * 0.12, 'it is nighttime');

        let happy = 0.08;
        happy += daySafety * 0.28;
        happy += passiveCount * 0.16;
        happy += social * 0.14;
        happy += flowersNearby ? 0.12 : 0;
        happy += hasFood ? 0.09 : 0;
        happy += richInventory ? 0.08 : 0;
        happy += snapshot.health >= 16 ? 0.12 : 0;
        happy -= fear * 0.22;
        happy -= sad * 0.1;

        pushReason(reasons, 'happy', daySafety * 0.28, 'the day feels calm and clear');
        pushReason(reasons, 'happy', passiveCount * 0.16, `${snapshot.passives.length} peaceful animal(s) are nearby`);
        pushReason(reasons, 'happy', social * 0.14, 'other players are around');
        pushReason(reasons, 'happy', flowersNearby ? 0.12 : 0, 'there are flowers nearby');
        pushReason(reasons, 'happy', hasFood ? 0.09 : 0, 'I have food on hand');
        pushReason(reasons, 'happy', richInventory ? 0.08 : 0, 'my inventory feels resourceful');

        const targets = {
            happy: normalizeEmotion(happy),
            sad: normalizeEmotion(sad),
            fear: normalizeEmotion(fear),
            anger: normalizeEmotion(anger)
        };

        return { targets, reasons };
    }
}
