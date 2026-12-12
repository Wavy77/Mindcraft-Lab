import { createReadStream } from 'node:fs';
import { lstat, readdir } from 'node:fs/promises';
import path from 'node:path';
import { motorState } from '../../src/native/action_concepts/temporal.js';

export const journalName = /^teleop_\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d(?:\.\d+)?Z\.jsonl$/;
const fault = (status, message) => Object.assign(new Error(message), { status });

function ingest(journal, row) {
    const tick = row.client_tick, data = row.data;
    if (!Number.isSafeInteger(tick) || !data) return;
    if (row.type === 'session.started' && data.schema === 'andy_teleoperation_memory_v1') {
        journal.header = { ...data, tick, started: Date.parse(row.wall_time), dimension: data.dimension, owner: data.owner };
    } else if (row.type === 'session.ended') {
        journal.ended = true;
        journal.end = { tick, time: Date.parse(row.wall_time), reason: data.reason };
    } else if (row.type === 'motor.applied') {
        journal.motors.push({ tick, ...motorState(data), data });
    } else if (row.type === 'vision.palette') {
        for (const entry of data.entries ?? []) journal.palette.set(entry.code, entry);
    } else if (['body.sample', 'body.proprioception'].includes(row.type)
        && ['x', 'y', 'z', 'yaw', 'pitch'].every(key => Number.isFinite(data[key]))) {
        const { x, y, z, yaw, pitch, on_ground, horizontal_speed } = data;
        const pose = { tick, time: Date.parse(row.wall_time), elapsed_nanos: row.elapsed_nanos,
            x, y, z, yaw, pitch, on_ground, horizontal_speed, velocity_x: data.velocity_x,
            velocity_y: data.velocity_y, velocity_z: data.velocity_z };
        const lane = row.type === 'body.sample' ? journal.periodic : journal.proprioception;
        if (!(lane.at(-1)?.tick >= tick)) lane.push(pose);
        if (row.type === 'body.proprioception') journal.dense = true;
    }
}

async function readRows(file, metadata, cursor, accept) {
    if (cursor.offset < metadata.size) {
        for await (const chunk of createReadStream(file, { start: cursor.offset, end: metadata.size - 1 })) {
            const bytes = cursor.leftover.length ? Buffer.concat([cursor.leftover, chunk]) : chunk;
            let from = 0, newline;
            while ((newline = bytes.indexOf(10, from)) !== -1) {
                try { accept(JSON.parse(bytes.toString('utf8', from, newline))); }
                catch (error) { if (!(error instanceof SyntaxError)) throw error; }
                from = newline + 1;
            }
            cursor.leftover = bytes.subarray(from);
        }
        cursor.offset = metadata.size;
    }
    cursor.mtimeMs = metadata.mtimeMs;
}

export function createActionJournals(directory) {
    const cache = new Map();
    const inFlight = new Map();

    async function list() {
        const entries = await readdir(directory, { withFileTypes: true }).catch(error => {
            if (error.code === 'ENOENT') return [];
            throw error;
        });
        return entries.filter(entry => entry.isFile() && journalName.test(entry.name)).map(entry => entry.name)
            .sort((a, b) => b.localeCompare(a)).slice(0, 50);
    }

    function read(id) {
        if (!journalName.test(id ?? '')) throw fault(400, 'Choose a teleop recording.');
        if (inFlight.has(id)) return inFlight.get(id);
        const task = (async () => {
            const file = path.join(directory, id);
            let metadata;
            try { metadata = await lstat(file); }
            catch (error) { if (error.code === 'ENOENT') throw fault(404, 'This teleop recording is no longer available.'); throw error; }
            const { size, ino, mtimeMs } = metadata;
            if (!metadata.isFile()) throw fault(404, 'This teleop recording is unavailable.');
            let journal = cache.get(id);
            if (!journal || journal.ino !== ino || journal.offset > size || (journal.offset === size && journal.mtimeMs !== mtimeMs)) {
                journal = { ino, offset: 0, leftover: Buffer.alloc(0), periodic: [], proprioception: [], motors: [], palette: new Map(),
                    body: { offset: 0, leftover: Buffer.alloc(0), rows: [] } };
            }
            const poseCount = journal.periodic.length + journal.proprioception.length + journal.body.rows.length;
            const previousBody = journal.body;
            await readRows(file, metadata, journal, row => ingest(journal, row));
            const bodyName = id.replace(/\.jsonl$/, '.body.jsonl');
            if (journal.header?.proprioception?.schema === 'andy_stm_proprioception_v1' &&
                journal.header.proprioception.file === bodyName) {
                const bodyPath = path.join(directory, bodyName);
                const bodyStat = await lstat(bodyPath).catch(error => {
                    if (error.code === 'ENOENT') return null;
                    throw error;
                });
                if (bodyStat?.isFile()) {
                    if (journal.body.ino !== bodyStat.ino || journal.body.offset > bodyStat.size ||
                        (journal.body.offset === bodyStat.size && journal.body.mtimeMs !== bodyStat.mtimeMs)) {
                        journal.body = { ino: bodyStat.ino, offset: 0, leftover: Buffer.alloc(0), rows: [] };
                    }
                    await readRows(bodyPath, bodyStat, journal.body, row => {
                        if (row.type !== 'body.proprioception') return;
                        const lane = { proprioception: journal.body.rows };
                        ingest(lane, row);
                    });
                } else if (journal.body.ino != null) {
                    journal.body = { offset: 0, leftover: Buffer.alloc(0), rows: [] };
                }
            }
            if (!journal.poses || previousBody !== journal.body ||
                poseCount !== journal.periodic.length + journal.proprioception.length + journal.body.rows.length) {
                const byTick = new Map();
                for (const source of [journal.periodic, journal.body.rows, journal.proprioception]) {
                    for (const pose of source) byTick.set(pose.tick, pose);
                }
                journal.poses = [...byTick.values()].sort((a, b) => a.tick - b.tick);
            }
            journal.dense = Boolean(journal.proprioception.length || journal.body.rows.length);
            cache.delete(id);
            cache.set(id, journal);
            if (cache.size > 3) cache.delete(cache.keys().next().value);
            if (!journal.header) throw fault(422, 'The recording has no supported teleop header.');
            return journal;
        })().finally(() => inFlight.delete(id));
        inFlight.set(id, task);
        return task;
    }

    return { list, read };
}
