import mineflayer from 'mineflayer';
import { pathfinder, Movements } from 'mineflayer-pathfinder';
import { plugin as pvp } from 'mineflayer-pvp';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function normalizePlayerKey(name) {
    return String(name || '').trim().toLowerCase();
}

function formatReason(reason) {
    if (typeof reason === 'string') {
        return reason;
    }

    try {
        return JSON.stringify(reason);
    } catch {
        return String(reason);
    }
}

function patchConnection(bot) {
    let lastPositionUpdate = 0;
    let pendingPositionPacket = null;
    const POSITION_THROTTLE_MS = 50;
    const originalWrite = bot._client.write.bind(bot._client);
    bot._client.write = function(name, data) {
        if (name === 'position' || name === 'position_look' || name === 'look') {
            const now = Date.now();
            if (now - lastPositionUpdate < POSITION_THROTTLE_MS) {
                if (!pendingPositionPacket) {
                    pendingPositionPacket = setTimeout(() => {
                        pendingPositionPacket = null;
                        lastPositionUpdate = Date.now();
                        originalWrite(name, data);
                    }, POSITION_THROTTLE_MS - (now - lastPositionUpdate));
                }
                return;
            }
            lastPositionUpdate = now;
            if (pendingPositionPacket) {
                clearTimeout(pendingPositionPacket);
                pendingPositionPacket = null;
            }
        }
        return originalWrite(name, data);
    };

    const originalEmit = bot._client.emit.bind(bot._client);
    bot._client.emit = function(event, ...args) {
        if (event === 'error' && args[0]) {
            const err = args[0];
            const errString = err instanceof Error ? err.message : String(err);
            if (errString.includes('PartialReadError')) {
                console.warn('[dumb-bots] Suppressed PartialReadError:', errString.slice(0, 120));
                return true;
            }
        }
        return originalEmit(event, ...args);
    };
}

function buildBotConnection(runtimeSettings, username) {
    const options = {
        username,
        host: runtimeSettings.host,
        port: runtimeSettings.port,
        auth: runtimeSettings.auth,
        checkTimeoutInterval: 60000,
        respawn: true,
    };

    if (runtimeSettings.minecraft_version && runtimeSettings.minecraft_version !== 'auto') {
        options.version = runtimeSettings.minecraft_version;
    }

    const bot = mineflayer.createBot(options);
    patchConnection(bot);
    bot.loadPlugin(pathfinder);
    bot.loadPlugin(pvp);
    bot.once('resourcePack', () => {
        bot.acceptResourcePack();
    });
    return bot;
}

export class DumbZombieBot {
    constructor(runtimeSettings, botConfig, sharedSettings) {
        this.runtimeSettings = runtimeSettings;
        this.botConfig = botConfig;
        this.sharedSettings = sharedSettings;
        this.name = String(botConfig.name || '').trim();
        this.currentTargetKey = null;
        this.brainInterval = null;
        this.spawned = false;
    }

    log(...args) {
        console.log(`[dumb-bot:${this.name}]`, ...args);
    }

    async start() {
        if (!this.name) {
            throw new Error('Dumb bot is missing a name.');
        }

        this.bot = buildBotConnection(this.runtimeSettings, this.name);
        this.installEventHandlers();
    }

    installEventHandlers() {
        this.bot.once('login', () => {
            this.log('logged in');
            this.applySkin();
        });

        this.bot.once('spawn', async () => {
            this.spawned = true;
            this.log('spawned');
            await this.initializeCombatState();
        });

        this.bot.on('respawn', async () => {
            this.currentTargetKey = null;
            this.log('respawned');
            await this.initializeCombatState();
        });

        this.bot.on('death', () => {
            this.currentTargetKey = null;
            this.stopAttacking();
            this.log('died');
        });

        this.bot.on('stoppedAttacking', () => {
            this.currentTargetKey = null;
        });

        this.bot.on('error', (error) => {
            this.log('error:', String(error));
        });

        this.bot.on('kicked', (reason) => {
            this.log('kicked:', formatReason(reason));
        });

        this.bot.on('end', (reason) => {
            this.log('disconnected:', formatReason(reason));
            this.stopBrain();
        });
    }

    async initializeCombatState() {
        this.configureMovements();
        await sleep(1000);
        await this.ensureDefaultGameMode();
        this.startBrain();
    }

    configureMovements() {
        const movements = new Movements(this.bot);

        // Keep the bots intentionally dumb and zombie-like.
        movements.canDig = false;
        movements.canOpenDoors = false;
        movements.allow1by1towers = false;
        movements.allowParkour = false;
        movements.allowSprinting = false;
        movements.scafoldingBlocks = [];

        this.bot.pathfinder.setMovements(movements);
        this.bot.pvp.movements = movements;
        this.bot.pvp.followRange = this.sharedSettings.followRange;
        this.bot.pvp.viewDistance = this.sharedSettings.viewDistance;
        this.bot.pvp.attackRange = this.sharedSettings.attackRange;
    }

    async ensureDefaultGameMode() {
        const desiredMode = this.sharedSettings.defaultGamemode;
        if (!desiredMode) {
            return;
        }

        this.bot.chat(`/gamemode ${desiredMode}`);
        await sleep(500);
    }

    applySkin() {
        if (!this.sharedSettings.applySkins) {
            return;
        }

        const skin = this.botConfig.skin;
        if (!skin?.path) {
            return;
        }

        const model = skin.model || 'classic';
        this.bot.chat(`/skin set URL ${model} ${skin.path}`);
    }

    startBrain() {
        if (this.brainInterval) {
            return;
        }

        this.brainInterval = setInterval(() => {
            this.tick();
        }, this.sharedSettings.retargetIntervalMs);
    }

    stopBrain() {
        if (!this.brainInterval) {
            return;
        }

        clearInterval(this.brainInterval);
        this.brainInterval = null;
    }

    tick() {
        if (!this.bot?.entity) {
            return;
        }

        const target = this.findNearestTarget();
        if (!target) {
            if (this.currentTargetKey) {
                this.log(`lost target ${this.currentTargetKey}`);
                this.currentTargetKey = null;
            }
            this.stopAttacking();
            return;
        }

        const targetKey = normalizePlayerKey(target.username);
        if (this.currentTargetKey !== targetKey || this.bot.pvp.target?.id !== target.id) {
            this.currentTargetKey = targetKey;
            this.log(`chasing ${target.username}`);
            void this.bot.pvp.attack(target).catch((error) => {
                this.log(`failed to attack ${target.username}:`, error.message);
            });
        }
    }

    stopAttacking() {
        if (this.bot?.pvp?.target) {
            void this.bot.pvp.stop().catch(() => {});
        }
        if (this.bot?.pathfinder?.goal) {
            this.bot.pathfinder.setGoal(null);
        }
    }

    findNearestTarget() {
        const players = Object.values(this.bot.players)
            .filter((player) => player?.entity)
            .filter((player) => {
                const username = player.username || player.entity?.username;
                if (!username) {
                    return false;
                }

                const targetKey = normalizePlayerKey(username);
                if (targetKey === normalizePlayerKey(this.name)) {
                    return false;
                }
                if (this.sharedSettings.ignoredPlayers.has(targetKey)) {
                    return false;
                }
                if (this.sharedSettings.targetPlayers.size > 0 && !this.sharedSettings.targetPlayers.has(targetKey)) {
                    return false;
                }

                return this.bot.entity.position.distanceTo(player.entity.position) <= this.sharedSettings.searchRadius;
            })
            .sort((left, right) => {
                const leftDistance = this.bot.entity.position.distanceTo(left.entity.position);
                const rightDistance = this.bot.entity.position.distanceTo(right.entity.position);
                return leftDistance - rightDistance;
            });

        return players[0]?.entity || null;
    }

    shutdown() {
        this.stopBrain();
        this.stopAttacking();
        if (this.bot && this.spawned) {
            this.bot.quit('Dumb bot shutdown');
        }
    }
}
