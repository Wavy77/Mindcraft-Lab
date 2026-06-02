import os from 'node:os';
import path from 'node:path';
import { open, stat } from 'node:fs/promises';
import {
    extractMinecraftClientStructuredActionLine,
    extractMinecraftSystemChatMessage,
} from './player_action_log_format.js';

const DEFAULT_POLL_INTERVAL_MS = 350;
const MAX_DEDUPED_ACTIONS = 5000;

export function getDefaultMinecraftLatestLogPath() {
    return path.join(os.homedir(), 'Library', 'Application Support', 'minecraft1211', 'logs', 'latest.log');
}

export class MinecraftClientLogBridge {
    constructor(agent, {
        logPath = getDefaultMinecraftLatestLogPath(),
        pollIntervalMs = DEFAULT_POLL_INTERVAL_MS,
    } = {}) {
        this.agent = agent;
        this.logPath = logPath;
        this.pollIntervalMs = pollIntervalMs;

        this.offset = 0;
        this.partialLine = '';
        this.interval = null;
        this.isPolling = false;
        this.pollQueued = false;
        this.initialized = false;
        this.seenActionLines = new Set();
        this.seenActionQueue = [];
    }

    async start() {
        if (this.interval) {
            return;
        }

        await this._initializeOffset();
        this._debug(`watching latest.log: ${this.logPath}`);

        this.interval = setInterval(() => {
            void this.poll();
        }, this.pollIntervalMs);
        this.interval.unref?.();
    }

    stop() {
        if (this.interval) {
            clearInterval(this.interval);
            this.interval = null;
        }

        this.isPolling = false;
        this.pollQueued = false;
        this.partialLine = '';
    }

    async poll() {
        if (this.isPolling) {
            this.pollQueued = true;
            return;
        }

        this.isPolling = true;
        try {
            do {
                this.pollQueued = false;
                await this._pollOnce();
            } while (this.pollQueued);
        } finally {
            this.isPolling = false;
        }
    }

    async _initializeOffset() {
        try {
            const fileStat = await stat(this.logPath);
            this.offset = fileStat.size;
        } catch (error) {
            if (error?.code !== 'ENOENT') {
                console.warn(`Failed to initialize Minecraft client log bridge from ${this.logPath}: ${error.message}`);
            }
            this.offset = 0;
        }

        this.initialized = true;
    }

    async _pollOnce() {
        let fileStat = null;
        try {
            fileStat = await stat(this.logPath);
        } catch (error) {
            if (error?.code === 'ENOENT') {
                this.offset = 0;
                this.partialLine = '';
                return;
            }

            console.warn(`Failed to stat Minecraft client log ${this.logPath}: ${error.message}`);
            return;
        }

        if (!this.initialized) {
            this.offset = fileStat.size;
            this.initialized = true;
            return;
        }

        if (fileStat.size < this.offset) {
            this.offset = 0;
            this.partialLine = '';
        }

        if (fileStat.size <= this.offset) {
            return;
        }

        const bytesToRead = fileStat.size - this.offset;
        const fileHandle = await open(this.logPath, 'r');

        try {
            const buffer = Buffer.alloc(bytesToRead);
            const { bytesRead } = await fileHandle.read(buffer, 0, bytesToRead, this.offset);
            if (bytesRead <= 0) {
                return;
            }

            this.offset += bytesRead;
            this._consumeChunk(buffer.subarray(0, bytesRead).toString('utf8'));
        } catch (error) {
            console.warn(`Failed to read Minecraft client log ${this.logPath}: ${error.message}`);
        } finally {
            await fileHandle.close();
        }
    }

    _consumeChunk(chunk) {
        const combined = this.partialLine + String(chunk ?? '');
        const lines = combined.split(/\r?\n/);
        this.partialLine = lines.pop() ?? '';
        for (const line of lines) {
            this._consumeLine(line);
        }
    }

    _consumeLine(line) {
        const actionLine = extractMinecraftClientStructuredActionLine(line);
        if (!actionLine) {
            if (extractMinecraftSystemChatMessage(line)) {
                this._debug('skipped non-ACTION chat line');
            }
            return;
        }

        this._debug(`extracted ACTION: ${actionLine}`);
        if (this._isDuplicateAction(actionLine)) {
            this._debug('skipped duplicate ACTION');
            return;
        }

        const accepted = this.agent?.learning_mode?.observePlayerActionLine?.(actionLine, {
            source: 'minecraft_latest_log',
            rawLine: line,
        });
        if (accepted) {
            this._debug('appended ACTION to active learn episode');
        } else {
            this._debug('ignored ACTION outside active/valid learn episode');
        }
    }

    _isDuplicateAction(actionLine) {
        if (this.seenActionLines.has(actionLine)) {
            return true;
        }

        this.seenActionLines.add(actionLine);
        this.seenActionQueue.push(actionLine);
        while (this.seenActionQueue.length > MAX_DEDUPED_ACTIONS) {
            const oldest = this.seenActionQueue.shift();
            this.seenActionLines.delete(oldest);
        }
        return false;
    }

    _debug(message) {
        console.log(`[MOD_BRIDGE] ${message}`);
    }
}
