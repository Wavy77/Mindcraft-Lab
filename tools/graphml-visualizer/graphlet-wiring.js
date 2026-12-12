import { readFileSync } from 'node:fs';
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { validateDotterQuery } from './concept-dotter.js';
import { compileGraphlet } from './graphlet-matcher.js';

export const graphletWiringPath = (rootDir, agentName) =>
  path.join(rootDir, 'bots', agentName, 'long-term-memory', 'graphlet-wiring.json');

const PRIMITIVES = new Set(['LOG', 'LEAVES', 'WATER']);
export const graphletTargets = nodes => nodes.filter(node => node.kind === 'observe'
  && node.concept_id && !node.primitive && !PRIMITIVES.has(node.concept_id));

export function createGraphletWiring(file) {
  let rules = new Map();
  let compiled = new Map();
  let writing = Promise.resolve();
  function replace(next) {
    compiled = new Map([...next].map(([id, graph]) => [id, compileGraphlet(validateDotterQuery(graph))]));
    rules = next;
  }
  try {
    const saved = JSON.parse(readFileSync(file, 'utf8'));
    replace(new Map(Object.entries(saved.rules)));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  return {
    get rules() { return rules; },
    get compiled() { return compiled; },
    set(id, graph) {
      const work = writing.then(async () => {
        const next = new Map(rules);
        if (graph === null) next.delete(id);
        else next.set(id, graph);
        const temp = `${file}.${randomUUID()}.tmp`;
        await mkdir(path.dirname(file), { recursive: true });
        try {
          await writeFile(temp, JSON.stringify({ schema: 'andy_graphlet_wiring_v1', rules: Object.fromEntries(next) }, null, 2) + '\n',
            { flag: 'wx', mode: 0o600 });
          await rename(temp, file);
        } finally {
          await rm(temp, { force: true });
        }
        replace(next);
      });
      writing = work.catch(() => {});
      return work;
    }
  };
}
