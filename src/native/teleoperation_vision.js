import { createReadStream } from 'node:fs';
import { open } from 'node:fs/promises';
import path from 'node:path';
import { createInterface } from 'node:readline';

const MAGIC = Buffer.from('ANDYOBS1', 'ascii');
const CELL_COUNT = 49;
const FRAME_BYTES = 56 + 12 * CELL_COUNT;

function decodeFrame(bytes, offset, palette) {
    const cells = Array.from({ length: CELL_COUNT }, (_, index) => {
        const cellOffset = offset + 56 + index * 12;
        const code = bytes.readUInt16BE(cellOffset);
        if (code < 2) return { type: code === 0 ? 'miss' : 'unavailable' };
        const material = palette.get(code);
        if (!material) throw new Error(`Unknown teleoperation vision palette code ${code}`);
        const position = bytes.readBigInt64BE(cellOffset + 4);
        return {
            type: 'block',
            block: material.block,
            fluid: material.fluid,
            source_fluid: material.source_fluid,
            distance: bytes.readUInt16BE(cellOffset + 2) / 1000,
            x: Number(position >> 38n),
            y: Number(BigInt.asIntN(12, position)),
            z: Number(BigInt.asIntN(26, position >> 12n)),
        };
    });
    return {
        client_tick: Number(bytes.readBigInt64BE(offset)),
        elapsed_nanos: Number(bytes.readBigInt64BE(offset + 8)),
        eye: {
            x: bytes.readDoubleBE(offset + 16),
            y: bytes.readDoubleBE(offset + 24),
            z: bytes.readDoubleBE(offset + 32),
        },
        yaw: bytes.readFloatBE(offset + 40),
        pitch: bytes.readFloatBE(offset + 44),
        vertical_fov: bytes.readFloatBE(offset + 48),
        aspect: bytes.readFloatBE(offset + 52),
        cells,
    };
}

/** Seek a tick in a packed stream without decoding earlier cells. */
export async function readTeleoperationVisionAt(visionPath, tick, palette) {
    const file = await open(visionPath);
    try {
        const header = Buffer.alloc(MAGIC.length);
        await file.read(header, 0, header.length, 0);
        if (!header.equals(MAGIC)) throw new Error('Invalid teleoperation vision header');
        const { size } = await file.stat();
        let from = 0, to = Math.floor((size - MAGIC.length) / FRAME_BYTES) - 1;
        const tickBytes = Buffer.alloc(8);
        while (from <= to) {
            const index = Math.floor((from + to) / 2);
            const offset = MAGIC.length + index * FRAME_BYTES;
            if ((await file.read(tickBytes, 0, 8, offset)).bytesRead !== 8) return null;
            const candidate = Number(tickBytes.readBigInt64BE());
            if (candidate === tick) {
                const frame = Buffer.alloc(FRAME_BYTES);
                if ((await file.read(frame, 0, FRAME_BYTES, offset)).bytesRead !== FRAME_BYTES) return null;
                return decodeFrame(frame, 0, palette);
            }
            if (candidate < tick) from = index + 1;
            else to = index - 1;
        }
        return null;
    } finally {
        await file.close();
    }
}

/** Stream decoded frames from a completed timeline. */
export async function* readTeleoperationVision(timelinePath) {
    const visionPath = timelinePath.replace(/\.jsonl$/, '.vision.bin');
    if (visionPath === timelinePath) throw new Error('Expected a teleoperation .jsonl timeline');

    const palette = new Map();
    let header;
    const timeline = await open(timelinePath);
    const input = timeline.createReadStream();
    const lines = createInterface({ input, crlfDelay: Infinity });
    try {
        for await (const line of lines) {
            if (!line.trim()) continue;
            const event = JSON.parse(line);
            if (event.type === 'session.started') header = event.data.vision;
            if (event.type === 'vision.palette') {
                for (const entry of event.data.entries) palette.set(entry.code, entry);
            }
        }
    } finally {
        lines.close();
        input.destroy();
    }
    if (header?.schema !== 'andy_teleoperation_vision_v1' || header.file !== path.basename(visionPath)
        || header.cells !== CELL_COUNT || header.frame_bytes !== FRAME_BYTES) {
        throw new Error('Timeline has no supported teleoperation vision stream');
    }

    let remainder = Buffer.alloc(0);
    let readMagic = false;
    for await (const chunk of createReadStream(visionPath)) {
        const bytes = remainder.length ? Buffer.concat([remainder, chunk]) : chunk;
        let offset = 0;
        if (!readMagic) {
            if (bytes.length < MAGIC.length) {
                remainder = bytes;
                continue;
            }
            if (!bytes.subarray(0, MAGIC.length).equals(MAGIC)) throw new Error('Invalid teleoperation vision header');
            offset = MAGIC.length;
            readMagic = true;
        }
        for (; offset + FRAME_BYTES <= bytes.length; offset += FRAME_BYTES) {
            yield decodeFrame(bytes, offset, palette);
        }
        remainder = bytes.subarray(offset);
    }
    if (!readMagic) throw new Error('Incomplete teleoperation vision header');
    // An interrupted recording can leave one incomplete frame at the end.
}
