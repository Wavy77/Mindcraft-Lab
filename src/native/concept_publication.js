import { mkdir, writeFile, rename, readFile } from 'node:fs/promises';
import path from 'node:path';

/** Coalesce publications into an atomic local snapshot for the read-only Concept Web. */
export class ConceptPublication {
    constructor(file) { this.file = file; this.pending = null; this.writing = null; this.error = null; }
    publish(snapshot, at = Date.now()) {
        this.pending = { ...structuredClone(snapshot), published_at_ms:at };
        if (!this.writing) this.writing = this.drain();
    }
    async drain() {
        try {
            await mkdir(path.dirname(this.file), { recursive:true });
            while (this.pending) {
                const snapshot = this.pending; this.pending = null;
                await writeFile(`${this.file}.tmp`,JSON.stringify(snapshot));
                await rename(`${this.file}.tmp`,this.file);
            }
        } catch(error) { this.error = error.message; }
        finally { this.writing = null; }
    }
    async flush() { while (this.writing) await this.writing; }
}

export async function readConceptPublication(file, now = Date.now()) {
    try {
        const frame = JSON.parse(await readFile(file,'utf8'));
        const age = now-frame.published_at_ms;
        return { available:age >= -1000 && age <= 1500,age_ms:age,...frame };
    } catch(error) {
        if (error.code !== 'ENOENT') throw error;
        return { available:false,age_ms:null,values:{},catalog:[],concept_observations:{} };
    }
}
