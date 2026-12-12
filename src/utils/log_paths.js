import { existsSync } from 'fs';
import path from 'path';

export const AGENT_LOG_FOLDERS = Object.freeze({
    instruction: 'logs',
    debug: 'debug logs',
    other: 'Other Logs',
    functional: 'functional logs',
    spatial: 'spatial logs',
    keystroke: 'keystroke log',
    trajectory: 'motion trajectory log',
    ranking: 'ranking log',
    pathPlan: 'path-plan log',
    routeFunction: 'function log',
    shortTermMemory: 'short-term-memory',
});

export function agentLogDirectory(agentDir, kind = 'instruction') {
    const folder = AGENT_LOG_FOLDERS[kind] || AGENT_LOG_FOLDERS.instruction;
    return path.join(agentDir, folder);
}

export function botLogDirectory(agentName, kind = 'instruction', rootDir = '.') {
    return agentLogDirectory(path.join(rootDir, 'bots', agentName), kind);
}

export function resolveBotLogPath(agentName, fileName, options = {}) {
    if (path.isAbsolute(fileName)) {
        return fileName;
    }

    const rootDir = options.rootDir || '.';
    const preferredKind = options.kind || 'functional';
    const preferred = path.join(botLogDirectory(agentName, preferredKind, rootDir), fileName);
    if (options.forWrite || existsSync(preferred)) {
        return preferred;
    }

    const fallbackKinds = options.fallbackKinds || ['instruction', 'other', 'spatial'];
    for (const kind of fallbackKinds) {
        const candidate = path.join(botLogDirectory(agentName, kind, rootDir), fileName);
        if (existsSync(candidate)) {
            return candidate;
        }
    }
    return preferred;
}
