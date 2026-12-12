import { readFileSync } from 'node:fs';

const read = name => JSON.parse(readFileSync(new URL(name, import.meta.url), 'utf8'));
const catalog = read('./diffusion_concepts.json');
const normalized = name => String(name).trim().toUpperCase().replace(/[\s_-]/g, '');
const identities = new Set();
const unit = value => Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
export const spatialConcepts = Object.freeze(catalog.concepts.map(definition => {
    if (!/^[A-Z][A-Z0-9_]*$/.test(definition.id) || !/^[a-z_]+_concept\.json$/.test(definition.rule_file))
        throw new Error('Invalid spatial concept descriptor');
    if(identities.has(normalized(definition.id)))throw new Error(`Duplicate spatial concept: ${definition.id}`);
    identities.add(normalized(definition.id));
    const rule = Object.freeze(read(`./${definition.rule_file}`));
    if (!(rule.walk_threshold > 0 && rule.walk_threshold <= 1 && rule.minimum_coverage > 0 && rule.minimum_coverage <= 1))
        throw new Error(`Invalid spatial concept threshold: ${definition.id}`);
    const terms=Object.freeze(definition.terms.map(term=>Object.freeze({...term,features:Object.freeze([...term.features])})));
    return Object.freeze({ ...definition,terms,rule });
}));

/** Name lookup, shared by commands and observers; never chooses coordinates or runs a search. */
export function spatialConcept(name) {
    const found = spatialConcepts.find(d => normalized(d.id) === normalized(name));
    if (!found) throw new Error(`Unknown or non-spatial concept ${JSON.stringify(name)}; supported: ${spatialConcepts.map(d=>d.id).join(', ')}`);
    return found;
}

export function spatialContributions(name, features) {
    const definition = spatialConcept(name);
    return Object.fromEntries(definition.terms.map(term => [term.name,
        term.features.reduce((value,key)=>value*unit(features[key]),definition.rule[term.weight])]));
}
export function spatialActivation(name, features) {
    const definition = spatialConcept(name);
    return unit(Object.values(spatialContributions(name,features)).reduce((sum,value)=>sum
        +(definition.round_contributions ? Math.round(value*1000)/1000 : value),0));
}
