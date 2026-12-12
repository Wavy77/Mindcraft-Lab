import { createHash, randomUUID } from 'node:crypto';
import { rename, unlink, writeFile } from 'node:fs/promises';
import { autoportingPath, autoportingStages, autoportingCloseSources, autoportingObjectives, defaultAutoporting, loadAutoporting,
    validateAutoporting } from '../../src/native/autoporting.js';

export function createAutoportingStore(rootDir) {
    const file = autoportingPath(rootDir);
    let pending = Promise.resolve();

    async function read() {
        const profile = await loadAutoporting(rootDir);
        return {
            profile,
            revision: createHash('sha256').update(JSON.stringify(profile)).digest('hex'),
            stages: autoportingStages,
            objectives: autoportingObjectives,
            closeSources: autoportingCloseSources,
            defaults: defaultAutoporting,
        };
    }

    function save(input) {
        const write = pending.then(async () => {
            let profile;
            try {
                profile = validateAutoporting(input?.profile);
            } catch (error) {
                error.status = 400;
                throw error;
            }
            const current = await read();
            if (input.revision !== current.revision) {
                throw Object.assign(new Error('The saved graph changed. Reload the wiring before saving again.'), { status: 409 });
            }
            const temporary = `${file}.${randomUUID()}.tmp`;
            try {
                await writeFile(temporary, JSON.stringify(profile, null, 2) + '\n', { flag: 'wx' });
                await rename(temporary, file);
            } finally {
                await unlink(temporary).catch(error => {
                    if (error.code !== 'ENOENT') throw error;
                });
            }
            return read();
        });
        pending = write.catch(() => {});
        return write;
    }

    return { read, save };
}
