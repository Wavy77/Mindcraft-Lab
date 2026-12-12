import { existsSync, readdirSync, unlinkSync } from 'node:fs';
import path from 'node:path';

import { AGENT_LOG_FOLDERS } from './log_paths.js';

const UTC_DAY = '(\\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\\d|3[01]))';
const DASHED_TIMESTAMP = `${UTC_DAY}T(?:[01]\\d|2[0-3])-[0-5]\\d-[0-5]\\d-\\d{3}Z`;
const FRACTIONAL_TIMESTAMP = `${UTC_DAY}T(?:[01]\\d|2[0-3])-[0-5]\\d-[0-5]\\d(?:\\.\\d{1,9})?Z`;
const SAFE_PART = '[a-z0-9]+(?:_[a-z0-9]+)*';
const STM_SUFFIXES = ['.jsonl', '.body.jsonl', '.vision.bin', '.graph.jsonl', '.timeline.json', '.manifest.json'];
const STM_SUFFIX_PATTERN = `(?:${STM_SUFFIXES.map(suffix => suffix.replaceAll('.', '\\.')).join('|')})`;

export const GENERATED_LOG_PATTERNS = Object.freeze({
    instruction: Object.freeze([
        new RegExp(`^chain_${SAFE_PART}_${DASHED_TIMESTAMP}\\.txt$`, 'i'),
        new RegExp(`^validation_${SAFE_PART}_${DASHED_TIMESTAMP}\\.txt$`, 'i'),
    ]),
    debug: Object.freeze([
        new RegExp(`^chain_${SAFE_PART}_${DASHED_TIMESTAMP}\\.txt$`, 'i'),
    ]),
    other: Object.freeze([
        new RegExp(`^(?:chat|conversation|coding|memSaving|curiosity|memory_sleep|signal_sleep_log)_${DASHED_TIMESTAMP}\\.(?:txt|json)$`),
    ]),
    functional: Object.freeze([
        new RegExp(`^(?:andy_log|andy_replay_compare|replay_block_trace)_${DASHED_TIMESTAMP}\\.txt$`),
        new RegExp(`^chain_action_${SAFE_PART}_${DASHED_TIMESTAMP}\\.txt$`, 'i'),
    ]),
    spatial: Object.freeze([
        new RegExp(`^explore_log_${DASHED_TIMESTAMP}\\.txt$`),
    ]),
    keystroke: Object.freeze([
        new RegExp(`^keystrokes_${FRACTIONAL_TIMESTAMP}\\.txt$`),
    ]),
    trajectory: Object.freeze([
        new RegExp(`^trajectory_${SAFE_PART}_${FRACTIONAL_TIMESTAMP}_[a-z0-9_]+\\.txt$`, 'i'),
    ]),
    ranking: Object.freeze([
        new RegExp(`^rankings_${FRACTIONAL_TIMESTAMP}\\.txt$`),
    ]),
    pathPlan: Object.freeze([
        new RegExp(`^path_plans_${FRACTIONAL_TIMESTAMP}\\.txt$`),
    ]),
    routeFunction: Object.freeze([
        new RegExp(`^${FRACTIONAL_TIMESTAMP}_${SAFE_PART}\\.txt$`),
    ]),
    shortTermMemory: Object.freeze([
        new RegExp(`^teleop_${FRACTIONAL_TIMESTAMP}${STM_SUFFIX_PATTERN}$`),
    ]),
});

function isValidCalendarDay(day) {
    const parsed = new Date(`${day}T00:00:00.000Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === day;
}

export function generatedLogDay(kind, filename) {
    const patterns = GENERATED_LOG_PATTERNS[kind] || [];
    for (const pattern of patterns) {
        const match = String(filename || '').match(pattern);
        const day = match?.[1] || '';
        if (day && isValidCalendarDay(day)) return day;
    }
    return null;
}

function hasKeepMarker(kind, filePath) {
    if (existsSync(`${filePath}.keep`)) return true;
    if (kind !== 'shortTermMemory') return false;
    const stem = filePath.replace(new RegExp(`${STM_SUFFIX_PATTERN}$`), '');
    return STM_SUFFIXES.some(suffix => existsSync(`${stem}${suffix}.keep`));
}

function cleanupOneDirectory(directory, kind, report) {
    let entries;
    try {
        entries = readdirSync(directory, { withFileTypes: true });
    } catch (error) {
        report.errors.push({ path: directory, message: error.message });
        return;
    }

    const recognized = [];
    const childDirectories = [];
    for (const entry of entries) {
        const entryPath = path.join(directory, entry.name);
        if (entry.isDirectory()) {
            childDirectories.push(entryPath);
            continue;
        }
        if (!entry.isFile()) {
            report.ignored += 1;
            continue;
        }
        report.scanned += 1;
        const day = generatedLogDay(kind, entry.name);
        if (!day) {
            report.ignored += 1;
            continue;
        }
        recognized.push({ day, path: entryPath });
    }

    if (recognized.length) {
        const latestDay = recognized.reduce((latest, file) => file.day > latest ? file.day : latest, '');
        report.directories.push({ directory, kind, latestDay, matched: recognized.length });
        for (const file of recognized) {
            report.matched += 1;
            if (file.day === latestDay || hasKeepMarker(kind, file.path)) {
                report.kept += 1;
                continue;
            }
            try {
                unlinkSync(file.path);
                report.deleted += 1;
                report.deletedFiles.push(file.path);
            } catch (error) {
                report.errors.push({ path: file.path, message: error.message });
            }
        }
    }

    for (const childDirectory of childDirectories) {
        cleanupOneDirectory(childDirectory, kind, report);
    }
}

export function cleanupGeneratedLogs(agentDir, { preserve = false } = {}) {
    const report = {
        agentDir,
        scanned: 0,
        matched: 0,
        kept: 0,
        deleted: 0,
        ignored: 0,
        deletedFiles: [],
        directories: [],
        errors: [],
    };

    if (preserve) return { ...report, preserved: true };

    for (const [kind, folder] of Object.entries(AGENT_LOG_FOLDERS)) {
        const directory = path.join(agentDir, folder);
        if (existsSync(directory)) cleanupOneDirectory(directory, kind, report);
    }
    return report;
}

export function formatLogCleanupSummary(report) {
    if (report.preserved) return '[LOG_CLEANUP] skipped: preserving generated run evidence';
    return `[LOG_CLEANUP] matched=${report.matched} kept=${report.kept} deleted=${report.deleted} ignored=${report.ignored} errors=${report.errors.length}`;
}
