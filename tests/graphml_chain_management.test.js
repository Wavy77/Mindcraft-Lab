import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { tmpdir } from 'node:os';

import {
  buildTaskMemoryAfterNodeEdit,
  buildTaskMemoryAfterChainDeletion,
  deleteTaskMemoryChain,
} from '../tools/graphml-visualizer/chain_management.js';
import { TaskMemory } from '../src/agent/task_memory.js';

function makeTempDir(t) {
  const dir = mkdtempSync(path.join(tmpdir(), 'mindcraft-chain-delete-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function memoryData() {
  return {
    version: 3,
    entries: [
      {
        id: 'delete-me',
        instruction: 'delete me',
        replay_steps: [
          '!craftRecipe("stick", 1)',
          '!craftRecipe("stone_sword", 1)',
        ],
      },
      {
        id: 'keep-me',
        instruction: 'keep me',
        replay_steps: [
          '!craftRecipe("stick", 1)',
          '!craftRecipe("wooden_sword", 1)',
        ],
      },
    ],
    neurons: [],
    memory_chunk_state: { command_counters: {} },
  };
}

test('buildTaskMemoryAfterChainDeletion removes the exact chain and rebuilds neurons', () => {
  const result = buildTaskMemoryAfterChainDeletion({
    raw: JSON.stringify(memoryData()),
    chainId: 'delete-me',
    taskMemoryPath: '/tmp/bots/andy/task_memories.json',
  });

  assert.equal(result.entry.instruction, 'delete me');
  assert.deepEqual(result.data.entries.map(entry => entry.id), ['keep-me']);
  assert.ok(result.data.neurons.some(neuron => neuron.id === 'item:wooden_sword'));
  assert.ok(result.data.neurons.some(neuron => neuron.id === 'motif:stick_support'));
  assert.equal(result.data.neurons.some(neuron => neuron.id === 'item:stone_sword'), false);
});

test('deleteTaskMemoryChain persists deletion to task_memories.json', async (t) => {
  const tempDir = makeTempDir(t);
  const taskMemoryPath = path.join(tempDir, 'bots', 'andy', 'task_memories.json');
  mkdirSync(path.dirname(taskMemoryPath), { recursive: true });
  writeFileSync(taskMemoryPath, JSON.stringify(memoryData(), null, 2), 'utf8');

  await deleteTaskMemoryChain({
    taskMemoryPath,
    chainId: 'delete-me',
  });

  const saved = JSON.parse(readFileSync(taskMemoryPath, 'utf8'));
  assert.deepEqual(saved.entries.map(entry => entry.id), ['keep-me']);
  assert.equal(saved.neurons.some(neuron => neuron.id === 'item:stone_sword'), false);
});

test('chain deletion rejects an unknown chain id without changing serialized memory', () => {
  const raw = JSON.stringify(memoryData(), null, 2);
  assert.throws(
    () => buildTaskMemoryAfterChainDeletion({
      raw,
      chainId: 'missing-chain',
      taskMemoryPath: '/tmp/bots/andy/task_memories.json',
    }),
    /Task memory chain does not exist/,
  );
});

test('TaskMemory reloads an externally deleted chain before resolving it', () => {
  const tempDir = mkdtempSync(path.join(tmpdir(), 'mindcraft-memory-reload-'));
  try {
    const botsDir = path.join(tempDir, 'bots');
    const taskMemoryPath = path.join(botsDir, 'andy', 'task_memories.json');
    mkdirSync(path.dirname(taskMemoryPath), { recursive: true });
    writeFileSync(taskMemoryPath, JSON.stringify(memoryData(), null, 2), 'utf8');

    const memory = new TaskMemory(
      { name: 'andy' },
      {
        baseDir: botsDir,
        graphmlRuntimeImport: false,
        watchExternalChanges: false,
      },
    );
    memory.load();
    memory.rebuildNeurons();
    assert.equal(memory.resolveChainEntry('delete-me').entry?.id, 'delete-me');

    const externallyDeleted = buildTaskMemoryAfterChainDeletion({
      raw: readFileSync(taskMemoryPath, 'utf8'),
      chainId: 'delete-me',
      taskMemoryPath,
    });
    writeFileSync(taskMemoryPath, externallyDeleted.serialized, 'utf8');
    memory.memory_file_mtime_ms = 0;

    assert.equal(memory.resolveChainEntry('delete-me').entry, null);
    assert.equal(memory.entries.some(entry => entry.id === 'delete-me'), false);
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test('node rename persists instruction and structured node labels', () => {
  const data = memoryData();
  data.entries[0].instruction_chain_nodes = [
    {
      key: 'first_step',
      label: 'first step',
      command: '!craftRecipe("stick", 1)',
      blue_edge_target: 'second_step',
      red_edge_target: 'failure',
    },
    {
      key: 'second_step',
      label: 'second step',
      command: '!craftRecipe("stone_sword", 1)',
      blue_edge_target: null,
      red_edge_target: 'failure',
    },
  ];

  const instructionRename = buildTaskMemoryAfterNodeEdit({
    raw: JSON.stringify(data),
    operation: {
      type: 'rename_node',
      nodeId: 'agent:andy:instruction:delete-me',
      label: 'renamed chain',
    },
    taskMemoryPath: '/tmp/bots/andy/task_memories.json',
  });
  assert.equal(instructionRename.data.entries[0].instruction, 'renamed chain');
  assert.ok(instructionRename.data.entries[0].aliases.includes('delete me'));

  const childRename = buildTaskMemoryAfterNodeEdit({
    raw: instructionRename.serialized,
    operation: {
      type: 'rename_node',
      nodeId: 'agent:andy:chain-node:delete-me:first_step',
      label: 'renamed first step',
      chainIds: ['delete-me'],
    },
    taskMemoryPath: '/tmp/bots/andy/task_memories.json',
  });
  assert.equal(childRename.data.entries[0].instruction_chain_nodes[0].label, 'renamed first step');
  assert.equal(childRename.data.entries[0].instruction_chain_nodes[0].name, 'renamed first step');
});

test('structured node deletion rewires success targets and rebuilds neurons', () => {
  const data = memoryData();
  data.entries[0].instruction_chain_nodes = [
    {
      key: 'first_step',
      command: '!craftRecipe("stick", 1)',
      blue_edge_target: 'middle_step',
      red_edge_target: 'failure',
    },
    {
      key: 'middle_step',
      command: '!craftRecipe("stone_sword", 1)',
      blue_edge_target: 'last_step',
      red_edge_target: 'failure',
    },
    {
      key: 'last_step',
      command: '!craftRecipe("wooden_sword", 1)',
      blue_edge_target: null,
      red_edge_target: 'failure',
    },
  ];

  const result = buildTaskMemoryAfterNodeEdit({
    raw: JSON.stringify(data),
    operation: {
      type: 'delete_node',
      nodeId: 'agent:andy:chain-node:delete-me:middle_step',
      chainIds: ['delete-me'],
    },
    taskMemoryPath: '/tmp/bots/andy/task_memories.json',
  });

  const entry = result.data.entries[0];
  assert.deepEqual(entry.instruction_chain_nodes.map(node => node.key), ['first_step', 'last_step']);
  assert.equal(entry.instruction_chain_nodes[0].blue_edge_target, 'last_step');
  assert.equal(entry.replay_steps.includes('!craftRecipe("stone_sword", 1)'), false);
  assert.equal(result.data.neurons.some(neuron => neuron.id === 'item:stone_sword'), false);
});
