import { createHash } from 'node:crypto';
import { readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FAILURE_CSV_HEADER } from '../src/native/failure_counter.js';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const csvPath = path.join(rootDir, 'bots/andy/failures.csv');
const statePath = path.join(rootDir, 'bots/andy/failure-csv-drive.json');
const state = JSON.parse(readFileSync(statePath, 'utf8'));
const [command = 'prepare', sha256] = process.argv.slice(2);
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const snapshotPath = hash => path.join(rootDir, 'bots/andy', `failure-upload-${hash}.csv`);

if (command === 'prepare') {
    const bytes = readFileSync(csvPath);
    const text = bytes.toString('utf8');
    if (!text.startsWith(FAILURE_CSV_HEADER) || !text.endsWith('\n')) {
        throw new Error('Failure CSV is incomplete; leave the online copy unchanged and retry later.');
    }
    const hash = digest(bytes);
    if (hash === state.last_synced_sha256) {
        console.log(JSON.stringify({ changed: false }));
    } else {
        const file = snapshotPath(hash);
        writeFileSync(file, bytes, { mode: 0o600 });
        console.log(JSON.stringify({ changed: true, sha256: hash, file_uri: file,
            file_id: state.file_id, url: state.url, mime_type: 'text/csv' }));
    }
} else if (command === 'commit') {
    if (!/^[a-f0-9]{64}$/.test(sha256 ?? '')) throw new Error('Expected uploaded snapshot SHA-256');
    if (digest(readFileSync(snapshotPath(sha256))) !== sha256) throw new Error('Upload snapshot changed');
    state.last_synced_sha256 = sha256;
    state.last_synced_at = new Date().toISOString();
    const temporary = `${statePath}.tmp`;
    writeFileSync(temporary, `${JSON.stringify(state, null, 2)}\n`, { mode: 0o600 });
    renameSync(temporary, statePath);
    rmSync(snapshotPath(sha256));
    console.log(JSON.stringify({ synced: true, sha256 }));
} else {
    throw new Error('Usage: node scripts/failure-csv-sync.mjs prepare|commit <sha256>');
}
