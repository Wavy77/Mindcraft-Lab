import { appendFileSync, closeSync, mkdirSync, openSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

export const FAILURE_CSV_HEADER = 'failure_index,failure_time,reason\n';

function briefReason(value) {
    const text = String(value?.message ?? value ?? 'Run failed without a reason')
        .replace(/\x1b\[[0-9;]*m/g, '')
        .replace(/\s+/g, ' ').trim() || 'Run failed without a reason';
    return text.length > 240 ? `…${text.slice(-239)}` : text;
}

function csvText(value) {
    // Keep automatically supplied messages as text in spreadsheet viewers.
    const text = /^[=+@-]/.test(value) ? `'${value}` : value;
    return `"${text.replaceAll('"', '""')}"`;
}

export function failureTime(date, timeZone = 'America/Los_Angeles') {
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
        timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(date).map(({ type, value }) => [type, value]));
    return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`;
}

export class FailureCounter {
    constructor(options = {}) {
        this.csvPath = options.csvPath ?? path.join(
            options.rootDir ?? process.cwd(), 'bots', options.agentName ?? 'andy', 'failures.csv',
        );
        this.now = options.now ?? (() => new Date());
        this.timeZone = options.timeZone ?? 'America/Los_Angeles';
    }

    ensureFile() {
        mkdirSync(path.dirname(this.csvPath), { recursive: true });
        try {
            const fd = openSync(this.csvPath, 'wx', 0o600);
            try { writeFileSync(fd, FAILURE_CSV_HEADER, 'utf8'); }
            finally { closeSync(fd); }
        } catch (error) {
            if (error.code !== 'EEXIST') throw error;
        }
        return this.csvPath;
    }

    record(reason) {
        this.ensureFile();
        // Cognition is the single writer. Read the durable index before each
        // append so a restarted runtime never resets or reuses an index.
        const csv = readFileSync(this.csvPath, 'utf8');
        if (!csv.startsWith(FAILURE_CSV_HEADER) || !csv.endsWith('\n')) {
            throw new Error(`Failure CSV has an invalid header or incomplete row: ${this.csvPath}`);
        }
        const rows = csv.trimEnd().split('\n').slice(1);
        let index = 0;
        for (const row of rows) {
            const match = row.match(/^(\d+),"\d{4}-\d{2}-\d{2} \d{2}:\d{2}","(?:[^"]|"")*"$/);
            if (!match || Number(match[1]) !== index + 1) {
                throw new Error(`Failure CSV has an invalid row: ${this.csvPath}`);
            }
            index++;
        }
        const entry = {
            failure_index: index + 1,
            failure_time: failureTime(new Date(this.now()), this.timeZone),
            reason: briefReason(reason),
        };
        appendFileSync(this.csvPath,
            `${entry.failure_index},${csvText(entry.failure_time)},${csvText(entry.reason)}\n`, 'utf8');
        return entry;
    }
}

export function nativeFailureReason(result) {
    const text = String(result ?? '');
    if (!/^\[(?:RUN_CHAIN|NATIVE_COMMAND)\] state=(?:failure|failed)\s*$/m.test(text)) return null;
    return text.match(/^\[(?:RUN_CHAIN|NATIVE_COMMAND)\] reason=(.*)$/m)?.[1]
        || 'Run failed without a reason';
}
