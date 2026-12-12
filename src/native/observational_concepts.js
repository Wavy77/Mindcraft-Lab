import { readdir,stat } from 'node:fs/promises';
import { pathToFileURL, fileURLToPath } from 'node:url';
import path from 'node:path';

/** Each module exports a descriptor or descriptor array; the catalog can refresh while HUD stays mounted. */
export async function loadObservationalConcepts(directory = new URL('./observational_concepts/', import.meta.url), {reload=false}={}) {
    const folder = directory instanceof URL ? fileURLToPath(directory) : directory;
    const definitions = [];
    for (const file of (await readdir(folder)).filter(f => /\.(?:m?js)$/.test(f)).sort()) {
        const url=pathToFileURL(path.join(folder,file));
        if(reload){const info=await stat(path.join(folder,file));url.searchParams.set('revision',`${info.mtimeMs}-${info.size}`);}
        const module = await import(url.href);
        for (const d of Array.isArray(module.default) ? module.default : [module.default]) {
            if (!d || !/^[A-Z][A-Z0-9_]{0,47}$/.test(d.id) || d.kind !== 'observational'
                || typeof d.label !== 'string' || d.label.length > 48 || !/^#[0-9A-Fa-f]{6}$/.test(d.color)
                || !Array.isArray(d.inputs) || d.inputs.some(k => typeof k !== 'string')
                || !['environment','body','view','perception','LAVA_POOL','LAVA_SCENARIOS','experience'].includes(d.evidence ?? 'environment')
                || d.group != null && !['observed','internal'].includes(d.group)
                || !(file === 'builtin.js' && d.builtin || typeof d.evaluate === 'function'))
                throw new Error(`Invalid observational concept descriptor: ${file}`);
            if (definitions.some(v => v.id === d.id)) throw new Error(`Duplicate observational concept: ${d.id}`);
            definitions.push(Object.freeze({ ...d, builtin: file === 'builtin.js' && Boolean(d.builtin),
                order: Number.isFinite(d.order) ? d.order : 100, source: file }));
        }
    }
    if (definitions.length > 128) throw new Error('Observational concept limit is 128');
    return Object.freeze(definitions.sort((a,b) => a.order-b.order || a.id.localeCompare(b.id)));
}
export const observationalConcepts = await loadObservationalConcepts();
export const conceptCatalog = definitions => definitions.map(({ evaluate, builtin, ...metadata }) => ({ ...metadata }));

/** Keep the last good catalog on a malformed edit. This changes data, never HUD registration/mode. */
export function watchObservationalConcepts({directory=new URL('./observational_concepts/',import.meta.url),onReload,onError=()=>{},intervalMs=1000}={}) {
    const folder=directory instanceof URL?fileURLToPath(directory):directory;
    let signature=null,busy=false,closed=false;
    const scan=async()=>{
        if(busy||closed)return;busy=true;
        try {
            const files=(await readdir(folder)).filter(f=>/\.(?:m?js)$/.test(f)).sort();
            const stamps=await Promise.all(files.map(async f=>{const s=await stat(path.join(folder,f));return `${f}:${s.mtimeMs}:${s.size}`;}));
            const next=stamps.join('|');
            if(next!==signature){const definitions=await loadObservationalConcepts(folder,{reload:true});if(!closed){signature=next;onReload(definitions);}}
        }catch(error){if(!closed)onError(error);}finally{busy=false;}
    };
    const timer=setInterval(scan,intervalMs);timer.unref?.();void scan();
    return ()=>{closed=true;clearInterval(timer);};
}
