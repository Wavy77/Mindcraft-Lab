import { lstat, mkdir, readFile, readdir, rename } from 'node:fs/promises';
import path from 'node:path';

const filePattern = /^learning_([a-f0-9-]{36})\.jsonl$/i;
const deletedFolder = 'deleted';
const defaultName = 'Teleop demonstration';

export function validLearningName(value) {
    return typeof value === 'string' && value.trim().length > 0 && value.length <= 100 && !/[\u0000-\u001f\u007f]/u.test(value);
}

export function skillKey(name) {
    return name.trim().normalize('NFKC').replace(/\s+/gu, ' ').toLowerCase();
}

export async function learningJournalIds(directory) {
    const names = await readdir(directory).catch(error => {
        if (error.code === 'ENOENT') return [];
        throw error;
    });
    return names.flatMap(name => filePattern.exec(name)?.[1] ?? []);
}

export async function readLearningJournal(directory, id) {
    const file = journalFile(id);
    const data = await readFile(path.join(directory, file), 'utf8').catch(error => {
        if (error.code === 'ENOENT') throw Object.assign(new Error('Learning session not found.'), { status: 404 });
        throw error;
    });
    // Ignore the unfinished last line of a journal that is still being appended.
    return data.split('\n').slice(0, -1).filter(Boolean).map(line => JSON.parse(line));
}

function journalFile(id) {
    if (typeof id !== 'string' || !filePattern.test(`learning_${id}.jsonl`)) {
        throw Object.assign(new Error('Invalid session ID.'), { status: 400 });
    }
    return `learning_${id}.jsonl`;
}

export function isMissingLearningJournal(error) {
    return error?.status === 404 || error?.code === 'ENOENT';
}

export async function moveLearningJournal(directory, id, deleted) {
    const file = journalFile(id);
    const archive = path.join(directory, deletedFolder);
    const source = path.join(deleted ? directory : archive, file);
    const destination = path.join(deleted ? archive : directory, file);
    if (deleted) await mkdir(archive, { recursive: true });
    const occupied = await lstat(destination).then(() => true, error => {
        if (error.code === 'ENOENT') return false;
        throw error;
    });
    if (occupied) throw Object.assign(new Error(deleted ? 'This demonstration is already deleted.' : 'A demonstration with this ID already exists.'),
        { status: 409 });
    await rename(source, destination).catch(error => {
        if (error.code === 'ENOENT') throw Object.assign(new Error('Demonstration not found.'), { status: 404 });
        throw error;
    });
}

export async function listDeletedLearning(directory) {
    const archive = path.join(directory, deletedFolder);
    const entries = await Promise.all((await learningJournalIds(archive)).map(async id => {
        const rows = await readLearningJournal(archive, id).catch(error => {
            if (isMissingLearningJournal(error)) return [];
            throw error;
        });
        const first = rows[0];
        if (first?.type !== 'session.started') return null;
        return { id, name: first.name, startedAt: first.wall_time_ms, edits: describeLearningEdits(rows) };
    }));
    return entries.filter(Boolean).sort((a, b) => b.startedAt - a.startedAt);
}

export function describeLearningEdits(rows) {
    const labels = rows.flatMap(row => {
        const data = row.data;
        if (row.type !== 'action.outcome' || !data) return [];
        if (data.action === 'place_block') return [{ type: 'place', block: data.result_block }];
        if (data.action === 'break_block') return [{ type: 'break', block: data.previous_block }];
        return [];
    });
    return labels.filter((label, index) =>
        labels.findIndex(other => other.type === label.type && other.block === label.block) === index).slice(0, 3);
}

export function learningCategory(header) {
    // A null field distinguishes new unnamed recordings from historical named recordings.
    const value = Object.hasOwn(header, 'skill_name') ? header.skill_name
        : header.name === defaultName ? null : header.name;
    return validLearningName(value) ? value.trim() : null;
}
