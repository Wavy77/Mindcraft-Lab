import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { TaskMemory } from '../../src/agent/task_memory.js';

function parseTaskMemory(raw) {
  const parsed = JSON.parse(raw);
  if (Array.isArray(parsed)) {
    return {
      version: 3,
      entries: parsed,
      neurons: [],
      memory_chunk_state: { command_counters: {} },
    };
  }

  return {
    ...parsed,
    version: parsed?.version || 3,
    entries: Array.isArray(parsed?.entries) ? parsed.entries : [],
    neurons: Array.isArray(parsed?.neurons) ? parsed.neurons : [],
    memory_chunk_state: parsed?.memory_chunk_state && typeof parsed.memory_chunk_state === 'object'
      ? parsed.memory_chunk_state
      : { command_counters: {} },
  };
}

function slugifyNodeKey(text) {
  return String(text || 'node')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    || 'node';
}

function unique(values = []) {
  return [...new Set(values
    .map(value => String(value ?? '').trim())
    .filter(Boolean))];
}

function rebuildTaskMemory(data, taskMemoryPath, agentName) {
  const baseDir = taskMemoryPath
    ? path.dirname(path.dirname(path.resolve(taskMemoryPath)))
    : './bots';
  const taskMemory = new TaskMemory(
    { name: agentName },
    { baseDir, graphmlRuntimeImport: false },
  );
  taskMemory.entries = data.entries;
  taskMemory.neurons = data.neurons;
  taskMemory.memory_chunk_state = data.memory_chunk_state;
  taskMemory.rebuildNeurons();

  return {
    ...data,
    entries: taskMemory.entries,
    neurons: taskMemory.neurons,
    memory_chunk_state: {
      ...(taskMemory.memory_chunk_state || {}),
      command_counters: taskMemory.memory_chunk_state?.command_counters || {},
    },
  };
}

function instructionNodeId(agentName, entry) {
  return `agent:${agentName}:instruction:${entry.id}`;
}

function structuredNodeId(agentName, entry, node, index) {
  const key = node?.key || node?.id || node?.label || `step_${index + 1}`;
  return `agent:${agentName}:chain-node:${entry.id}:${slugifyNodeKey(key)}`;
}

function findStructuredNode(data, nodeId, agentName, chainIds = []) {
  const allowedChains = new Set(unique(chainIds));
  for (const entry of data.entries) {
    if (allowedChains.size && !allowedChains.has(String(entry?.id || ''))) {
      continue;
    }
    const nodes = Array.isArray(entry?.instruction_chain_nodes) ? entry.instruction_chain_nodes : [];
    const index = nodes.findIndex((node, nodeIndex) => structuredNodeId(agentName, entry, node, nodeIndex) === nodeId);
    if (index >= 0) {
      return { entry, nodes, node: nodes[index], index };
    }
  }
  return null;
}

function removeObservedCommand(entry, command) {
  if (!command || !Array.isArray(entry.observed_steps)) {
    return;
  }
  entry.observed_steps = entry.observed_steps.filter(step => String(step?.command || '').trim() !== command);
}

function removeReplayCommand(entry, command) {
  if (!command || !Array.isArray(entry.replay_steps)) {
    return;
  }
  let removed = false;
  entry.replay_steps = entry.replay_steps.filter((step) => {
    if (!removed && String(step || '').trim() === command) {
      removed = true;
      return false;
    }
    return true;
  });
}

function rewireAroundStructuredNode(nodes, removedNode) {
  const removedKey = String(removedNode?.key || removedNode?.id || '').trim();
  if (!removedKey) {
    return;
  }
  const successTarget = removedNode.blue_edge_target ?? removedNode.success_edge_target ?? removedNode.next ?? null;
  const failureTarget = removedNode.red_edge_target ?? removedNode.failure_edge_target ?? 'failure';
  for (const node of nodes) {
    for (const field of ['blue_edge_target', 'success_edge_target', 'next']) {
      if (node[field] === removedKey) {
        node[field] = successTarget;
      }
    }
    for (const field of ['red_edge_target', 'failure_edge_target']) {
      if (node[field] === removedKey) {
        node[field] = failureTarget;
      }
    }
  }
}

export function buildTaskMemoryAfterNodeEdit({
  raw,
  operation,
  taskMemoryPath,
  agentName = 'andy',
} = {}) {
  const data = parseTaskMemory(raw);
  const type = String(operation?.type || '').trim();
  const nodeId = String(operation?.nodeId || '').trim();
  const chainIds = unique(operation?.chainIds || operation?.chain_ids || []);
  const rawCommand = String(operation?.rawCommand || operation?.raw_command || '').trim();
  if (!nodeId) {
    throw new Error('A node ID is required.');
  }

  const instructionEntry = data.entries.find(entry => instructionNodeId(agentName, entry) === nodeId);
  const structured = findStructuredNode(data, nodeId, agentName, chainIds);
  let entry = instructionEntry || structured?.entry || null;

  if (type === 'rename_node') {
    const label = String(operation?.label || '').trim();
    if (!label) {
      throw new Error('A non-empty node label is required.');
    }
    if (instructionEntry) {
      const previousInstruction = instructionEntry.instruction;
      instructionEntry.aliases = unique([...(instructionEntry.aliases || []), previousInstruction]);
      instructionEntry.instruction = label;
      instructionEntry.name = label;
      instructionEntry.label = label;
      instructionEntry.instruction_embedding = null;
    } else if (structured) {
      structured.node.label = label;
      structured.node.name = label;
    } else if (rawCommand && chainIds.length) {
      for (const candidate of data.entries.filter(item => chainIds.includes(String(item?.id || '')))) {
        candidate.node_label_overrides = {
          ...(candidate.node_label_overrides || {}),
          [rawCommand]: label,
        };
        entry ||= candidate;
      }
    }
  } else if (type === 'delete_node') {
    if (instructionEntry) {
      throw new Error('Instruction nodes must be deleted through the chain deletion endpoint.');
    }
    if (structured) {
      rewireAroundStructuredNode(structured.nodes, structured.node);
      structured.nodes.splice(structured.index, 1);
      removeReplayCommand(structured.entry, String(structured.node.command || '').trim());
      removeObservedCommand(structured.entry, String(structured.node.command || '').trim());
    } else if (rawCommand && chainIds.length) {
      for (const candidate of data.entries.filter(item => chainIds.includes(String(item?.id || '')))) {
        const before = Array.isArray(candidate.replay_steps) ? candidate.replay_steps.length : 0;
        removeReplayCommand(candidate, rawCommand);
        removeObservedCommand(candidate, rawCommand);
        if ((candidate.replay_steps?.length || 0) !== before) {
          entry ||= candidate;
        }
      }
    }
  } else {
    throw new Error(`Unsupported task-memory node edit: ${type || 'unknown'}`);
  }

  if (!entry) {
    return {
      coreUpdated: false,
      nodeId,
      entry: null,
      data,
      serialized: JSON.stringify(data, null, 2),
    };
  }

  entry.updated_at = new Date().toISOString();
  const nextData = rebuildTaskMemory(data, taskMemoryPath, agentName);
  return {
    coreUpdated: true,
    nodeId,
    entry,
    data: nextData,
    serialized: JSON.stringify(nextData, null, 2),
  };
}

export async function editTaskMemoryNode({
  taskMemoryPath,
  operation,
  agentName = 'andy',
} = {}) {
  if (!taskMemoryPath) {
    throw new Error('A task memory path is required.');
  }
  const raw = await readFile(taskMemoryPath, 'utf8');
  const result = buildTaskMemoryAfterNodeEdit({ raw, operation, taskMemoryPath, agentName });
  if (result.coreUpdated) {
    await writeFile(taskMemoryPath, result.serialized, 'utf8');
  }
  return result;
}

export function buildTaskMemoryAfterChainDeletion({
  raw,
  chainId,
  taskMemoryPath,
  agentName = 'andy',
} = {}) {
  const normalizedChainId = String(chainId || '').trim();
  if (!normalizedChainId) {
    throw new Error('A chain ID is required.');
  }

  const data = parseTaskMemory(raw);
  const entry = data.entries.find(candidate => String(candidate?.id || '') === normalizedChainId);
  if (!entry) {
    throw new Error(`Task memory chain does not exist: ${normalizedChainId}`);
  }

  data.entries = data.entries.filter(candidate => candidate !== entry);
  const nextData = rebuildTaskMemory(data, taskMemoryPath, agentName);

  return {
    chainId: normalizedChainId,
    entry,
    data: nextData,
    serialized: JSON.stringify(nextData, null, 2),
  };
}

export async function deleteTaskMemoryChain({
  taskMemoryPath,
  chainId,
  agentName = 'andy',
} = {}) {
  if (!taskMemoryPath) {
    throw new Error('A task memory path is required.');
  }

  const raw = await readFile(taskMemoryPath, 'utf8');
  const result = buildTaskMemoryAfterChainDeletion({
    raw,
    chainId,
    taskMemoryPath,
    agentName,
  });
  await writeFile(taskMemoryPath, result.serialized, 'utf8');
  return result;
}
