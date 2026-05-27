import path from 'path';
import { fileURLToPath } from 'url';
import { readFileSync } from 'fs';
import yargs from 'yargs';
import { hideBin } from 'yargs/helpers';
import settings from '../../settings.js';
import { getServer } from '../mindcraft/mcserver.js';
import { DumbZombieBot, normalizePlayerKey } from './zombie_bot.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '../..');

function parseArguments() {
    return yargs(hideBin(process.argv))
        .option('targets', {
            type: 'array',
            describe: 'Optional list of usernames for the dumb bots to focus on',
        })
        .option('attack_ai_agents', {
            type: 'boolean',
            default: false,
            describe: 'Allow the dumb bots to attack Mindcraft AI agents too',
        })
        .help()
        .alias('help', 'h')
        .parse();
}

function cloneSettings(baseSettings) {
    return JSON.parse(JSON.stringify(baseSettings));
}

function applyEnvironmentOverrides(runtimeSettings) {
    if (process.env.MINECRAFT_PORT) {
        runtimeSettings.port = process.env.MINECRAFT_PORT;
    }
    if (process.env.PROFILES && JSON.parse(process.env.PROFILES).length > 0) {
        runtimeSettings.profiles = JSON.parse(process.env.PROFILES);
    }
    if (process.env.SETTINGS_JSON) {
        try {
            Object.assign(runtimeSettings, JSON.parse(process.env.SETTINGS_JSON));
        } catch (error) {
            console.error('Failed to parse SETTINGS_JSON:', error.message);
        }
    }
}

function loadMindcraftAgentNames(profilePaths = []) {
    const names = [];

    for (const profilePath of profilePaths) {
        try {
            const absolutePath = path.resolve(projectRoot, profilePath);
            const profile = JSON.parse(readFileSync(absolutePath, 'utf8'));
            if (profile?.name) {
                names.push(profile.name);
            }
        } catch (error) {
            console.warn(`[dumb-bots] Failed to load profile ${profilePath}: ${error.message}`);
        }
    }

    return names;
}

function normalizeMode(mode) {
    const normalized = String(mode || '').trim().toLowerCase();
    if (!normalized) {
        return null;
    }

    const supportedModes = new Set(['survival', 'creative', 'adventure', 'spectator']);
    return supportedModes.has(normalized) ? normalized : null;
}

async function resolveServer(runtimeSettings) {
    try {
        const server = await getServer(
            runtimeSettings.host,
            runtimeSettings.port,
            runtimeSettings.minecraft_version
        );
        runtimeSettings.host = server.host;
        runtimeSettings.port = server.port;
        runtimeSettings.minecraft_version = server.version;
    } catch (error) {
        console.warn('[dumb-bots] Failed to auto-resolve server:', error.message);
        if (runtimeSettings.minecraft_version === 'auto') {
            runtimeSettings.minecraft_version = null;
        }
        console.warn('[dumb-bots] Continuing with configured host/port/version.');
    }
}

async function main() {
    const runtimeSettings = cloneSettings(settings);
    applyEnvironmentOverrides(runtimeSettings);

    const args = parseArguments();
    const dumbBotSettings = runtimeSettings.dumb_bots || {};
    const roster = Array.isArray(dumbBotSettings.bots) ? dumbBotSettings.bots : [];

    if (roster.length === 0) {
        throw new Error('No dumb bots configured. Add entries to settings.dumb_bots.bots.');
    }

    await resolveServer(runtimeSettings);

    const ignoredPlayers = new Set(
        roster
            .map((entry) => normalizePlayerKey(entry.name))
            .filter(Boolean)
    );

    if (!args.attack_ai_agents) {
        for (const name of loadMindcraftAgentNames(runtimeSettings.profiles)) {
            ignoredPlayers.add(normalizePlayerKey(name));
        }
    }

    for (const name of dumbBotSettings.ignore_players || []) {
        ignoredPlayers.add(normalizePlayerKey(name));
    }

    const configuredTargets = args.targets?.length > 0
        ? args.targets
        : dumbBotSettings.target_players || [];

    const sharedSettings = {
        ignoredPlayers,
        targetPlayers: new Set(configuredTargets.map((name) => normalizePlayerKey(name)).filter(Boolean)),
        searchRadius: Number(dumbBotSettings.search_radius ?? 64),
        followRange: Number(dumbBotSettings.follow_range ?? 1.5),
        viewDistance: Number(dumbBotSettings.view_distance ?? 96),
        attackRange: Number(dumbBotSettings.attack_range ?? 2.7),
        retargetIntervalMs: Number(dumbBotSettings.retarget_interval_ms ?? 500),
        applySkins: dumbBotSettings.apply_skins !== false,
        defaultGamemode: normalizeMode(dumbBotSettings.default_gamemode ?? runtimeSettings.default_gamemode),
    };

    console.log('[dumb-bots] Starting roster:', roster.map((entry) => entry.name).join(', '));
    if (sharedSettings.targetPlayers.size > 0) {
        console.log('[dumb-bots] Targeting only:', Array.from(sharedSettings.targetPlayers).join(', '));
    } else {
        console.log('[dumb-bots] Targeting any nearby non-bot player.');
    }

    const bots = [];
    for (const botConfig of roster) {
        const bot = new DumbZombieBot(runtimeSettings, botConfig, sharedSettings);
        await bot.start();
        bots.push(bot);
        await new Promise((resolve) => setTimeout(resolve, 400));
    }

    const shutdown = () => {
        console.log('[dumb-bots] Shutting down dumb bots...');
        for (const bot of bots) {
            bot.shutdown();
        }
        setTimeout(() => process.exit(0), 500);
    };

    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
}

main().catch((error) => {
    console.error('[dumb-bots] Fatal error:', error.message);
    process.exit(1);
});
