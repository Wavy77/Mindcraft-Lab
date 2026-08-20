import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile } from 'node:fs/promises';
import { constants as fsConstants } from 'node:fs';
import path from 'node:path';

export async function verifyEpisode(episodePath) {
    const bytes = await readFile(episodePath);
    const text = bytes.toString('utf8');
    const lines = text.split('\n');
    if (lines.at(-1) === '') lines.pop();
    if (lines.length < 2) throw new Error('episode is incomplete');
    const header = JSON.parse(lines[0]);
    const footer = JSON.parse(lines.at(-1));
    if (header.type !== 'episode.header' || header.schema !== 'raw_motor_episode_v1') {
        throw new Error('episode header/schema is invalid');
    }
    if (footer.type !== 'episode.footer' || !/^[a-f0-9]{64}$/.test(footer.content_sha256 ?? '')) {
        throw new Error('episode footer/checksum is invalid');
    }
    const hashedContent = `${lines.slice(0, -1).join('\n')}\n`;
    const actual = createHash('sha256').update(hashedContent, 'utf8').digest('hex');
    if (actual !== footer.content_sha256) throw new Error('episode checksum mismatch');
    return { header, footer, sha256: actual, bytes: bytes.length };
}

export async function importEpisode(episodePath, destinationDirectory) {
    const verification = await verifyEpisode(episodePath);
    await mkdir(destinationDirectory, { recursive: true });
    const sourceName = path.basename(episodePath);
    const destination = path.join(destinationDirectory, sourceName);
    await copyFile(episodePath, destination, fsConstants.COPYFILE_EXCL);
    return { destination, ...verification };
}
