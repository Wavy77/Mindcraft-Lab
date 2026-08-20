import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  getInternalSkillDocs,
  resolveInternalSkillSourceSnippet,
} from '../src/agent/internal_skill_docs.js';

const repoRoot = process.cwd();

test('internal skill docs include verify lava pool and every step has code refs', () => {
  const docs = getInternalSkillDocs();
  const verify = docs.find(doc => doc.skill === 'lava_anchor.verify_lava_pool');

  assert.ok(verify);
  assert.equal(verify.title, 'Verify Lava Pool');
  assert.deepEqual(verify.steps.map(step => step.id), [
    'verify-candidate-source-lava',
    'flood-fill-source-lava',
    'reject-small-pool',
    'edge-anchor-line',
  ]);

  const missingRefs = docs.flatMap(doc =>
    doc.steps
      .filter(step => !step.codeRefs?.length)
      .map(step => `${doc.skill}:${step.id}`),
  );
  assert.deepEqual(missingRefs, []);
});

test('internal skill snippet resolver returns whitelisted symbol and marker snippets', async () => {
  const symbolSnippet = await resolveInternalSkillSourceSnippet({
    skill: 'lava_anchor.verify_lava_pool',
    step: 'flood-fill-source-lava',
    ref: 0,
    repoRoot,
  });
  assert.equal(symbolSnippet.file, 'src/utils/portal_lava_anchor.js');
  assert.equal(symbolSnippet.label, 'floodFillLavaPool');
  assert.match(symbolSnippet.text, /export function floodFillLavaPool/);
  assert.match(symbolSnippet.text, /queue\.push/);

  const markerSnippet = await resolveInternalSkillSourceSnippet({
    skill: 'lava_anchor.verify_lava_pool',
    step: 'flood-fill-source-lava',
    ref: 1,
    repoRoot,
  });
  assert.equal(markerSnippet.file, 'src/agent/task_memory.js');
  assert.match(markerSnippet.text, /const lavaPool = floodFillLavaPool\(bot, candidate/);
  assert.doesNotMatch(markerSnippet.text, /algorithm-ref:start/);
});

test('internal skill snippet resolver resolves every registered code ref', async () => {
  const failures = [];
  let count = 0;
  for (const doc of getInternalSkillDocs()) {
    for (const step of doc.steps) {
      for (let ref = 0; ref < (step.codeRefs || []).length; ref += 1) {
        try {
          const snippet = await resolveInternalSkillSourceSnippet({
            skill: doc.skill,
            step: step.id,
            ref,
            repoRoot,
          });
          count += 1;
          assert.ok(snippet.lines.length > 0);
        } catch (error) {
          failures.push(`${doc.skill}:${step.id}:${ref} ${error.message}`);
        }
      }
    }
  }

  assert.ok(count > 40);
  assert.deepEqual(failures, []);
});

test('snippet resolver supports class methods and pin-finder docs', async () => {
  const methodSnippet = await resolveInternalSkillSourceSnippet({
    skill: 'flint_loop.collect_gravel_once',
    step: 'collect-gravel',
    ref: 0,
    repoRoot,
  });
  assert.equal(methodSnippet.file, 'src/agent/task_memory.js');
  assert.match(methodSnippet.text, /executeFlintCollectNode\(node, index, logger, lines\)/);

  const shortTermSnippet = await resolveInternalSkillSourceSnippet({
    skill: 'short_term_memory_usage.find_placed_block_location("crafting_table")',
    step: 'store-coordinate',
    ref: 0,
    repoRoot,
  });
  assert.match(shortTermSnippet.text, /executeShortTermMemoryUsageInternalNode/);
  assert.match(shortTermSnippet.text, /context\.stm/);

  const pinSnippet = await resolveInternalSkillSourceSnippet({
    skill: 'pin_finder.tree.vertical_log_stack_second_from_bottom',
    step: 'search',
    ref: 0,
    repoRoot,
  });
  assert.match(pinSnippet.text, /function analyzeVerticalLogStackPin/);
  assert.match(pinSnippet.text, /findBlocks/);
});

test('internal skill snippet resolver rejects non-registry lookups', async () => {
  await assert.rejects(
    () => resolveInternalSkillSourceSnippet({
      skill: '../../src/agent/task_memory.js',
      step: 'flood-fill-source-lava',
      ref: 0,
      repoRoot,
    }),
    /Unknown internal skill/,
  );
  await assert.rejects(
    () => resolveInternalSkillSourceSnippet({
      skill: 'lava_anchor.verify_lava_pool',
      step: '../../src/agent/task_memory.js',
      ref: 0,
      repoRoot,
    }),
    /Unknown internal skill step/,
  );
});

test('literal internal skills in task memory have docs or intentional fallback', () => {
  const taskMemory = readFileSync(path.join(repoRoot, 'src/agent/task_memory.js'), 'utf8');
  const documented = new Set(getInternalSkillDocs().map(doc => doc.skill));
  const skills = [...taskMemory.matchAll(/internal_skill:\s*'([^']+)'/g)]
    .map(match => match[1])
    .filter(skill => skill !== 'pin_finder.execute');
  const missing = [...new Set(skills)]
    .filter(skill => !documented.has(skill))
    .filter(skill => !skill.startsWith('short_term_memory_usage.'));

  assert.deepEqual(missing, []);
});

test('current exported graph algorithm nodes have source-owned docs', () => {
  const graph = readFileSync(path.join(repoRoot, 'src/mindcraft/public/memory-exports/andy.graphml'), 'utf8');
  const documented = new Set(getInternalSkillDocs().map(doc => doc.skill));
  const internalSkillKey = graph.match(/<key[^>]+id="([^"]+)"[^>]+attr\.name="internal_skill"/)?.[1];
  const pinFinderKey = graph.match(/<key[^>]+id="([^"]+)"[^>]+attr\.name="pin_finder"/)?.[1];
  const labelKey = graph.match(/<key[^>]+id="([^"]+)"[^>]+attr\.name="label"/)?.[1];
  const missing = [];

  for (const nodeMatch of graph.matchAll(/<node\b[\s\S]*?<\/node>/g)) {
    const node = nodeMatch[0];
    const label = decodeXml(dataValue(node, labelKey) || 'unknown node');
    const internalSkill = decodeXml(dataValue(node, internalSkillKey));
    if (internalSkill && !documented.has(internalSkill)) {
      missing.push(`${label} -> ${internalSkill}`);
    }

    const pinFinderRaw = decodeXml(dataValue(node, pinFinderKey));
    if (pinFinderRaw) {
      const kind = pinFinderRaw.match(/"kind"\s*:\s*"([^"]+)"/)?.[1] || 'pin_finder.execute';
      const docSkill = kind === 'tree.vertical_log_stack_second_from_bottom'
        ? 'pin_finder.tree.vertical_log_stack_second_from_bottom'
        : `pin_finder.${kind}`;
      if (!documented.has(docSkill)) {
        missing.push(`${label} -> ${docSkill}`);
      }
    }
  }

  assert.deepEqual(missing, []);
});

function dataValue(nodeXml, key) {
  if (!key) {
    return '';
  }
  const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return nodeXml.match(new RegExp(`<data key="${escapedKey}">([\\s\\S]*?)<\\/data>`))?.[1] || '';
}

function decodeXml(value = '') {
  return String(value)
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .trim();
}
