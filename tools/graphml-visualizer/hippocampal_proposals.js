import { mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { relatifyActionLog, rotatifyRelativeActionLog } from '../../src/agent/log_replayer.js';

export const HIPPOCAMPAL_PROPOSAL_STATUSES = new Set([
  'ready_for_wire',
  'wired',
  'rejected',
  'no_chain_needed',
  'draft',
]);

const READY_FOR_WIRE_ALIASES = new Set([
  'ready_for_wire',
  'ready_for_wired',
  'ready_to_wire',
  'ready_to_be_wired',
  'ready_for_wiring',
]);

const GRAPHML_KEYS = [
  '  <key id="graph_label" for="graph" attr.name="label" attr.type="string"/>',
  '  <key id="graph_summary" for="graph" attr.name="summary" attr.type="string"/>',
  '  <key id="graph_turn_count" for="graph" attr.name="turn_count" attr.type="int"/>',
  '  <key id="graph_chain_count" for="graph" attr.name="chain_count" attr.type="int"/>',
  '  <key id="graph_generated_at" for="graph" attr.name="generated_at" attr.type="string"/>',
  '  <key id="node_label" for="node" attr.name="label" attr.type="string"/>',
  '  <key id="node_name" for="node" attr.name="name" attr.type="string"/>',
  '  <key id="node_type" for="node" attr.name="type" attr.type="string"/>',
  '  <key id="node_category" for="node" attr.name="category" attr.type="string"/>',
  '  <key id="node_detail" for="node" attr.name="detail" attr.type="string"/>',
  '  <key id="node_raw_command" for="node" attr.name="raw_command" attr.type="string"/>',
  '  <key id="node_executable" for="node" attr.name="executable" attr.type="int"/>',
  '  <key id="node_executable_commands" for="node" attr.name="executable_commands" attr.type="string"/>',
  '  <key id="node_action_lines" for="node" attr.name="action_lines" attr.type="string"/>',
  '  <key id="node_action_coordinate_mode" for="node" attr.name="action_coordinate_mode" attr.type="string"/>',
  '  <key id="node_pin_source" for="node" attr.name="pin_source" attr.type="string"/>',
  '  <key id="node_pin_output" for="node" attr.name="pin_output" attr.type="string"/>',
  '  <key id="node_pin_finder" for="node" attr.name="pin_finder" attr.type="string"/>',
  '  <key id="node_semantic_text" for="node" attr.name="semantic_text" attr.type="string"/>',
  '  <key id="node_origin" for="node" attr.name="origin" attr.type="string"/>',
  '  <key id="node_activation_count" for="node" attr.name="activation_count" attr.type="int"/>',
  '  <key id="node_depth" for="node" attr.name="depth" attr.type="double"/>',
  '  <key id="node_shared_across_chains" for="node" attr.name="shared_across_chains" attr.type="int"/>',
  '  <key id="node_chain_ids" for="node" attr.name="chain_ids" attr.type="string"/>',
  '  <key id="node_p_signal_counter" for="node" attr.name="p_signal_counter" attr.type="int"/>',
  '  <key id="node_g_signal_counter" for="node" attr.name="g_signal_counter" attr.type="int"/>',
  '  <key id="node_d_signal_counter" for="node" attr.name="d_signal_counter" attr.type="int"/>',
  '  <key id="node_prepare_for_chunkizing" for="node" attr.name="prepare_for_chunkizing" attr.type="string"/>',
  '  <key id="edge_type" for="edge" attr.name="type" attr.type="string"/>',
  '  <key id="edge_weight" for="edge" attr.name="weight" attr.type="double"/>',
  '  <key id="edge_chain_ids" for="edge" attr.name="chain_ids" attr.type="string"/>',
];

export function isHippocampalProposalFilename(filename = '') {
  return /^proposal_(?!request_).+\.json$/.test(path.basename(filename));
}

export function normalizeProposalStatus(status = '') {
  const value = String(status || '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
  if (!value) {
    return '';
  }
  if (READY_FOR_WIRE_ALIASES.has(value)) {
    return 'ready_for_wire';
  }
  return value;
}

export function effectiveProposalStatus(proposal = {}) {
  const explicit = normalizeProposalStatus(proposal.status || '');
  if (explicit) {
    return explicit;
  }
  if (proposal.decision === 'create_chain') {
    return 'ready_for_wire';
  }
  if (proposal.decision === 'no_chain_needed') {
    return 'no_chain_needed';
  }
  return 'draft';
}

function assertProposalFilename(filename = '') {
  const safe = path.basename(filename);
  if (safe !== filename || !isHippocampalProposalFilename(safe)) {
    throw new Error(`Invalid hippocampal proposal filename: ${filename}`);
  }
  return safe;
}

async function readProposalJson(filePath) {
  const raw = await readFile(filePath, 'utf8');
  return JSON.parse(raw);
}

export async function listHippocampalProposals({ proposalDir, status = null } = {}) {
  if (!proposalDir) {
    throw new Error('proposalDir is required.');
  }
  const desiredStatus = status ? normalizeProposalStatus(status) : null;

  let entries = [];
  try {
    entries = await readdir(proposalDir, { withFileTypes: true });
  } catch (error) {
    if (error.code === 'ENOENT') {
      return [];
    }
    throw error;
  }

  const proposals = [];
  for (const entry of entries) {
    if (!entry.isFile() || !isHippocampalProposalFilename(entry.name)) {
      continue;
    }

    const filePath = path.join(proposalDir, entry.name);
    try {
      const [proposal, details] = await Promise.all([
        readProposalJson(filePath),
        stat(filePath),
      ]);
      const effectiveStatus = effectiveProposalStatus(proposal);
      if (desiredStatus && effectiveStatus !== desiredStatus) {
        continue;
      }
      proposals.push({
        filename: entry.name,
        path: filePath,
        mtimeMs: details.mtimeMs,
        mtime: details.mtime.toISOString(),
        status: effectiveStatus,
        legacy_status_inferred: !proposal.status,
        proposal,
      });
    } catch (error) {
      if (desiredStatus && desiredStatus !== 'invalid') {
        continue;
      }
      proposals.push({
        filename: entry.name,
        path: filePath,
        status: 'invalid',
        error: error.message || String(error),
      });
    }
  }

  return proposals.sort((left, right) => (left.mtimeMs || 0) - (right.mtimeMs || 0) || left.filename.localeCompare(right.filename));
}

export async function updateHippocampalProposalStatus({
  proposalDir,
  filename,
  status,
  note = '',
  metadata = {},
} = {}) {
  if (!proposalDir) {
    throw new Error('proposalDir is required.');
  }

  const safeFilename = assertProposalFilename(filename);
  const nextStatus = normalizeProposalStatus(status || '');
  if (!HIPPOCAMPAL_PROPOSAL_STATUSES.has(nextStatus)) {
    throw new Error(`Invalid hippocampal proposal status: ${status}`);
  }

  const filePath = path.join(proposalDir, safeFilename);
  const proposal = await readProposalJson(filePath);
  const timestamp = new Date().toISOString();
  const updated = {
    ...proposal,
    status: nextStatus,
    updated_at: timestamp,
    hippocampal_review: {
      ...(proposal.hippocampal_review || {}),
      last_status: nextStatus,
      last_status_at: timestamp,
      ...(note ? { note } : {}),
      ...metadata,
    },
  };
  if (nextStatus === 'wired') {
    updated.wired_at = timestamp;
  }
  if (nextStatus === 'rejected') {
    updated.rejected_at = timestamp;
  }

  await writeFile(filePath, `${JSON.stringify(updated, null, 2)}\n`, 'utf8');
  return {
    filename: safeFilename,
    path: filePath,
    status: nextStatus,
    proposal: updated,
  };
}

function decodeXmlText(value = '') {
  return String(value || '')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function escapeXmlText(value = '') {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeXmlAttribute(value = '') {
  return escapeXmlText(value)
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function splitList(value = '') {
  return String(value || '')
    .split('|')
    .map(item => item.trim())
    .filter(Boolean);
}

function safeGraphKey(value = '', fallback = 'node') {
  const key = String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_.:-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return key || fallback;
}

function unique(values = []) {
  return [...new Set(values
    .map(value => String(value ?? '').trim())
    .filter(Boolean))];
}

function textOrNull(value) {
  const text = String(value ?? '').trim();
  return text || null;
}

function normalizeActionLines(value = []) {
  const raw = Array.isArray(value)
    ? value
    : String(value || '').split(/\r?\n/);
  return raw
    .map(line => String(line || '').trim())
    .filter(line => line.startsWith('ACTION '));
}

function proposalNodeType(node = {}) {
  return String(node.type || node.category || '').trim().toLowerCase();
}

function proposalNodeHasExecutablePayload(node = {}) {
  const type = proposalNodeType(node);
  if (String(node.command || '').trim()) {
    return true;
  }
  if (normalizeActionLines(node.action_lines || node.actionLines || node.action_log || node.actions).length) {
    return true;
  }
  if (['pin_finder', 'pin-finder', 'pin finder'].includes(type) && (node.pin_finder || node.pinFinder)) {
    return true;
  }
  return false;
}

function actionLinesFromEvidence(node = {}) {
  return normalizeActionLines(Array.isArray(node.evidence) ? node.evidence : []);
}

function actionBlockName(actionLines = []) {
  const first = actionLines[0] || '';
  const actionType = first.match(/^ACTION\s+(?:PIN\s+)?(\S+)/)?.[1] || '';
  if (actionType !== 'break_block') {
    return null;
  }
  const previousBlock = first.match(/\bprevious_block=([^\s]+)/)?.[1] || '';
  return previousBlock && !['air', 'unknown', 'null'].includes(previousBlock) ? previousBlock : null;
}

function expandEvidenceActionNodes(specs = []) {
  const expanded = [];
  const generatedPins = new Map();

  specs.forEach((sourceNode, index) => {
    const rawKey = sourceNode.key || sourceNode.id || sourceNode.label || `step_${index + 1}`;
    const type = proposalNodeType(sourceNode);
    if (type !== 'action') {
      expanded.push({ ...sourceNode });
      return;
    }

    const explicitLines = normalizeActionLines(
      sourceNode.action_lines || sourceNode.actionLines || sourceNode.action_log || sourceNode.actions,
    );
    const sourceLines = explicitLines.length ? explicitLines : actionLinesFromEvidence(sourceNode);
    if (!sourceLines.length) {
      expanded.push({ ...sourceNode });
      return;
    }

    const relativeTemplate = sourceLines.some(line => /^ACTION\s+PIN\s+/.test(line))
      ? sourceLines.join('\n')
      : relatifyActionLog(sourceLines.join('\n'));
    const actionLines = normalizeActionLines(relativeTemplate);
    const validated = rotatifyRelativeActionLog(relativeTemplate);
    if (!actionLines.length || validated.actionCount !== sourceLines.length) {
      expanded.push({ ...sourceNode });
      return;
    }
    const hasPinSource = Boolean(sourceNode.pin_source || sourceNode.pinSource);
    const blockName = actionBlockName(sourceLines);
    let pinKey = null;
    if (!hasPinSource && blockName) {
      pinKey = safeGraphKey(`${rawKey}_pin`, `step_${index + 1}_pin`);
      generatedPins.set(String(rawKey), pinKey);
      expanded.push({
        key: pinKey,
        type: 'pin_finder',
        category: 'pin_finder',
        name: `find ${blockName} action pin`,
        label: `find ${blockName} action pin`,
        pin_finder: {
          kind: 'block.nearest',
          block_names: [blockName],
          search_range: 32,
        },
        pin_output: pinKey,
        natural_language_algorithm: `Find the nearest ${blockName} block and use its coordinate as the replay anchor.`,
        blue_edge_target: rawKey,
        red_edge_target: 'failure',
        success_condition: `A nearby ${blockName} coordinate is stored as ${pinKey}.`,
        failure_condition: `No ${blockName} block is found within 32 blocks.`,
        evidence: sourceLines.slice(0, 1),
        generated_for_action: rawKey,
      });
    }

    expanded.push({
      ...sourceNode,
      key: rawKey,
      action_lines: actionLines,
      action_coordinate_mode: 'relative_to_pin',
      pin_source: sourceNode.pin_source || sourceNode.pinSource || (pinKey ? `pin.${pinKey}` : null),
    });
  });

  if (!generatedPins.size) {
    return expanded;
  }
  return expanded.map((node) => {
    if (node.generated_for_action) {
      const { generated_for_action, ...clean } = node;
      return clean;
    }
    const rewrite = (target) => generatedPins.get(String(target)) || target;
    return {
      ...node,
      blue_edge_target: rewrite(node.blue_edge_target),
      success_edge_target: rewrite(node.success_edge_target),
      next: rewrite(node.next),
    };
  });
}

function validateChainId(chainId = '') {
  const value = String(chainId || '').trim();
  if (!/^[A-Za-z0-9][A-Za-z0-9_.:-]*$/.test(value)) {
    throw new Error(`Invalid proposal chain id: ${chainId}`);
  }
  return value;
}

function graphmlExistingIds(graphml = '') {
  const nodeIds = new Set();
  const edgeIds = new Set();
  const chainIds = new Set();

  let match = null;
  const nodeMatcher = /<node\s+id="([^"]+)"[\s\S]*?<\/node>/g;
  while ((match = nodeMatcher.exec(graphml)) !== null) {
    nodeIds.add(decodeXmlText(match[1]));
    for (const chainMatch of match[0].matchAll(/<data\s+key="node_chain_ids">([\s\S]*?)<\/data>/g)) {
      splitList(decodeXmlText(chainMatch[1])).forEach(chainId => chainIds.add(chainId));
    }
  }

  const edgeMatcher = /<edge\s+id="([^"]+)"/g;
  while ((match = edgeMatcher.exec(graphml)) !== null) {
    edgeIds.add(decodeXmlText(match[1]));
  }

  return { nodeIds, edgeIds, chainIds };
}

function ensureGraphMLKeyDefinitions(graphml = '') {
  const existing = new Set([...graphml.matchAll(/<key\s+id="([^"]+)"/g)].map(match => match[1]));
  const missing = GRAPHML_KEYS.filter(line => {
    const id = line.match(/id="([^"]+)"/)?.[1];
    return id && !existing.has(id);
  });
  if (!missing.length) {
    return graphml;
  }

  const graphmlOpen = graphml.match(/<graphml\b[^>]*>/);
  if (!graphmlOpen) {
    throw new Error('Active graph is not valid GraphML: missing <graphml>.');
  }

  const insertAt = graphmlOpen.index + graphmlOpen[0].length;
  return `${graphml.slice(0, insertAt)}\n${missing.join('\n')}${graphml.slice(insertAt)}`;
}

function appendData(lines, key, value) {
  lines.push(`      <data key="${key}">${escapeXmlText(value)}</data>`);
}

function nodeXml(id, data) {
  const lines = [`    <node id="${escapeXmlAttribute(id)}">`];
  appendData(lines, 'node_label', data.label);
  appendData(lines, 'node_name', data.name || data.label);
  appendData(lines, 'node_type', data.type);
  appendData(lines, 'node_category', data.category);
  appendData(lines, 'node_detail', data.detail);
  appendData(lines, 'node_raw_command', data.raw_command);
  appendData(lines, 'node_executable', data.executable ? '1' : '0');
  appendData(lines, 'node_executable_commands', data.executable_commands);
  appendData(lines, 'node_action_lines', Array.isArray(data.action_lines) ? JSON.stringify(data.action_lines) : data.action_lines);
  appendData(lines, 'node_action_coordinate_mode', data.action_coordinate_mode);
  appendData(lines, 'node_pin_source', data.pin_source);
  appendData(lines, 'node_pin_output', data.pin_output);
  appendData(lines, 'node_pin_finder', data.pin_finder && typeof data.pin_finder === 'object' ? JSON.stringify(data.pin_finder) : data.pin_finder);
  appendData(lines, 'node_semantic_text', data.semantic_text);
  appendData(lines, 'node_origin', data.origin || 'codex');
  appendData(lines, 'node_activation_count', data.activation_count ?? 0);
  appendData(lines, 'node_depth', data.depth ?? '');
  appendData(lines, 'node_shared_across_chains', data.shared_across_chains ?? 0);
  appendData(lines, 'node_chain_ids', data.chain_ids);
  appendData(lines, 'node_p_signal_counter', data.p_signal_counter ?? 0);
  appendData(lines, 'node_g_signal_counter', data.g_signal_counter ?? 0);
  appendData(lines, 'node_d_signal_counter', data.d_signal_counter ?? 0);
  appendData(lines, 'node_prepare_for_chunkizing', data.prepare_for_chunkizing || '');
  lines.push('    </node>');
  return lines.join('\n');
}

function edgeXml(id, source, target, type, chainId) {
  return [
    `    <edge id="${escapeXmlAttribute(id)}" source="${escapeXmlAttribute(source)}" target="${escapeXmlAttribute(target)}">`,
    `      <data key="edge_type">${escapeXmlText(type)}</data>`,
    '      <data key="edge_weight">1</data>',
    `      <data key="edge_chain_ids">${escapeXmlText(chainId)}</data>`,
    '    </edge>',
  ].join('\n');
}

function proposalNodeDetail(node, proposal) {
  const evidence = Array.isArray(node.evidence) ? node.evidence : [];
  return [
    node.name && node.name !== node.label ? `Name: ${node.name}` : '',
    node.success_condition ? `Success: ${node.success_condition}` : '',
    node.failure_condition ? `Failure: ${node.failure_condition}` : '',
    evidence.length ? `Evidence: ${evidence.join(' | ')}` : '',
    proposal.proposal_id ? `Proposal: ${proposal.proposal_id}` : '',
  ].filter(Boolean).join('\n');
}

export function buildTaskMemoryEntryFromProposal({
  proposal,
  timestamp = new Date().toISOString(),
} = {}) {
  if (!proposal || effectiveProposalStatus(proposal) !== 'ready_for_wire') {
    throw new Error('Proposal is not ready for wire.');
  }
  if (proposal.decision !== 'create_chain') {
    throw new Error('Only create_chain proposals can be installed into task memory.');
  }

  const chain = proposal.chain || {};
  const chainId = validateChainId(chain.id || proposal.proposal_id || '');
  const sourceSpecs = Array.isArray(chain.instruction_chain_nodes) ? chain.instruction_chain_nodes : [];
  const specs = expandEvidenceActionNodes(sourceSpecs);
  if (!specs.length || !specs.some(proposalNodeHasExecutablePayload)) {
    throw new Error('Proposal lacks an executable instruction chain.');
  }

  const rawKeyToKey = new Map();
  const normalizedSpecs = specs.map((node, index) => {
    const rawKey = node.key || node.id || node.label || `step_${index + 1}`;
    const key = safeGraphKey(rawKey, `step_${index + 1}`);
    if ([...rawKeyToKey.values()].includes(key)) {
      throw new Error(`Duplicate proposal node key after normalization: ${key}`);
    }
    rawKeyToKey.set(String(rawKey), key);
    rawKeyToKey.set(key, key);
    return { ...node, key };
  });

  const normalizeTarget = (target, { defaultFailure = false } = {}) => {
    if (target == null || target === '') {
      return defaultFailure ? 'failure' : null;
    }
    const raw = String(target).trim();
    if (!raw || raw === 'failure') {
      return defaultFailure ? 'failure' : null;
    }
    const mapped = rawKeyToKey.get(raw) || rawKeyToKey.get(safeGraphKey(raw));
    if (!mapped) {
      throw new Error(`Invalid edge target "${target}" in proposal chain ${chainId}.`);
    }
    return mapped;
  };

  const instruction_chain_nodes = normalizedSpecs.map((node) => {
    const command = String(node.command || '').trim();
    const actionLines = normalizeActionLines(node.action_lines || node.actionLines || node.action_log || node.actions);
    const type = textOrNull(node.type || node.category || (command ? 'command' : (actionLines.length ? 'action' : 'semantic'))) || 'semantic';
    const evidence = Array.isArray(node.evidence)
      ? node.evidence.map(item => String(item || '').trim()).filter(Boolean)
      : [];
    return {
      key: node.key,
      type,
      category: textOrNull(node.category || type),
      name: textOrNull(node.name || node.label || node.key),
      label: textOrNull(node.label || node.name || node.key),
      command,
      action_lines: actionLines,
      action_coordinate_mode: textOrNull(node.action_coordinate_mode || node.coordinate_mode || node.actionCoordinateMode),
      pin_source: textOrNull(node.pin_source || node.pinSource),
      pin_output: textOrNull(node.pin_output || node.pinOutput ||
        (typeof node.stores_pin === 'string' ? node.stores_pin : '') ||
        (typeof node.storesPin === 'string' ? node.storesPin : '')),
      pin_finder: node.pin_finder || node.pinFinder || null,
      semantic_text: textOrNull(node.semantic_text || node.semanticText),
      natural_language_algorithm: textOrNull(node.natural_language_algorithm || node.algorithm_description || node.algorithm),
      blue_edge_target: normalizeTarget(node.blue_edge_target ?? node.success_edge_target ?? node.next ?? null),
      red_edge_target: normalizeTarget(node.red_edge_target ?? node.failure_edge_target ?? 'failure', { defaultFailure: true }),
      success_condition: textOrNull(node.success_condition || node.successCondition || ''),
      failure_condition: textOrNull(node.failure_condition || node.failureCondition || ''),
      detail: textOrNull(node.detail || proposalNodeDetail(node, proposal)),
      evidence,
      source_proposal_id: textOrNull(proposal.proposal_id),
    };
  });

  const replay_steps = (Array.isArray(chain.replay_steps) && chain.replay_steps.length
    ? chain.replay_steps
    : instruction_chain_nodes.map(node => node.command))
    .map(command => String(command || '').trim())
    .filter(Boolean);
  const instruction = textOrNull(chain.instruction || chain.label || chain.name || proposal.learned_concept?.name || chainId) || chainId;
  const observed_steps = instruction_chain_nodes
    .filter(node => node.command || node.action_lines?.length || node.pin_finder)
    .map((node) => ({
      command: node.command || (node.action_lines?.length ? `ACTION_NODE ${node.key}` : `PIN_FINDER ${node.key}`),
      feedback: node.evidence?.[0] || node.success_condition || `Approved hippocampal proposal ${proposal.proposal_id || chainId}.`,
      ok: true,
      proposal_node_key: node.key,
      source: 'hippocampal_proposal',
    }));

  return {
    id: chainId,
    instruction,
    origin: textOrNull(chain.origin || proposal.origin) || 'codex',
    instruction_embedding: null,
    source_player: textOrNull(proposal.source_player || proposal.player || proposal.learned_from) || 'hippocampal_proposal',
    chain_type: 'hippocampal_proposal',
    aliases: unique([
      instruction,
      chain.name,
      chain.label,
      proposal.learned_concept?.name,
      chainId,
    ]),
    observed_steps,
    replay_steps,
    instruction_chain_nodes,
    hippocampal_proposal: {
      proposal_id: textOrNull(proposal.proposal_id),
      source_learn_log: textOrNull(proposal.source_learn_log || proposal.learn_log_path),
      decision_reason: textOrNull(proposal.decision_reason),
      raw_log_excerpt: textOrNull(proposal.raw_log_excerpt),
      approved_by: 'sleep_v2',
      approved_at: timestamp,
    },
    replay_count: 0,
    last_score: null,
    created_at: timestamp,
    updated_at: timestamp,
  };
}

export async function installHippocampalProposalIntoTaskMemory({
  taskMemoryPath,
  proposal,
  timestamp = new Date().toISOString(),
} = {}) {
  if (!taskMemoryPath) {
    throw new Error('taskMemoryPath is required.');
  }

  const entry = buildTaskMemoryEntryFromProposal({ proposal, timestamp });
  let data = {
    version: 3,
    entries: [],
    neurons: [],
    memory_chunk_state: { command_counters: {} },
  };

  try {
    data = {
      ...data,
      ...JSON.parse(await readFile(taskMemoryPath, 'utf8')),
    };
  } catch (error) {
    if (error.code !== 'ENOENT') {
      throw error;
    }
  }

  if (!Array.isArray(data.entries)) {
    data.entries = [];
  }
  if (!Array.isArray(data.neurons)) {
    data.neurons = [];
  }
  data.memory_chunk_state ||= { command_counters: {} };

  const existingIndex = data.entries.findIndex(candidate => candidate?.id === entry.id);
  let taskMemoryAction = 'inserted';
  if (existingIndex >= 0) {
    const existing = data.entries[existingIndex] || {};
    const sameProposal = existing.hippocampal_proposal?.proposal_id
      && entry.hippocampal_proposal.proposal_id
      && existing.hippocampal_proposal.proposal_id === entry.hippocampal_proposal.proposal_id;
    if (!sameProposal) {
      throw new Error(`Task memory chain id already exists: ${entry.id}`);
    }
    data.entries[existingIndex] = {
      ...existing,
      ...entry,
      created_at: existing.created_at || entry.created_at,
      replay_count: existing.replay_count || 0,
      last_score: existing.last_score ?? null,
    };
    taskMemoryAction = 'updated';
  } else {
    data.entries.push(entry);
  }

  await mkdir(path.dirname(taskMemoryPath), { recursive: true });
  await writeFile(taskMemoryPath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  return {
    taskMemoryPath,
    action: taskMemoryAction,
    entry,
  };
}

function uniqueEdgeId(base, existingEdgeIds) {
  let candidate = base;
  let suffix = 2;
  while (existingEdgeIds.has(candidate)) {
    candidate = `${base}:${suffix}`;
    suffix += 1;
  }
  existingEdgeIds.add(candidate);
  return candidate;
}

export function buildHippocampalGraphMLAppendix({ graphml, proposal, agentName = 'andy' } = {}) {
  if (!graphml || !String(graphml).includes('</graph>')) {
    throw new Error('Active graph is not valid GraphML: missing </graph>.');
  }
  if (!proposal || effectiveProposalStatus(proposal) !== 'ready_for_wire') {
    throw new Error('Proposal is not ready for wire.');
  }
  if (proposal.decision !== 'create_chain') {
    throw new Error('Only create_chain proposals can be wired.');
  }

  const chain = proposal.chain || {};
  const chainId = validateChainId(chain.id || proposal.proposal_id || '');
  const specs = Array.isArray(chain.instruction_chain_nodes) ? chain.instruction_chain_nodes : [];
  if (!specs.length || !specs.some(proposalNodeHasExecutablePayload)) {
    throw new Error('Proposal lacks an executable instruction chain.');
  }

  const existing = graphmlExistingIds(graphml);
  if (existing.chainIds.has(chainId)) {
    throw new Error(`Chain id already exists in GraphML: ${chainId}`);
  }

  const instructionId = `agent:${agentName}:instruction:${chainId}`;
  const failureId = `agent:${agentName}:chain-node:${chainId}:failure`;
  const nodeKeyByRaw = new Map();
  const nodeIdByKey = new Map();
  const normalizedSpecs = specs.map((node, index) => {
    const rawKey = node.key || node.id || node.label || `step_${index + 1}`;
    const key = safeGraphKey(rawKey, `step_${index + 1}`);
    if (nodeIdByKey.has(key)) {
      throw new Error(`Duplicate proposal node key after normalization: ${key}`);
    }
    nodeKeyByRaw.set(String(rawKey), key);
    nodeKeyByRaw.set(key, key);
    const id = `agent:${agentName}:chain-node:${chainId}:${key}`;
    nodeIdByKey.set(key, id);
    return { ...node, key, id };
  });

  const plannedNodeIds = [instructionId, failureId, ...normalizedSpecs.map(node => node.id)];
  const existingNode = plannedNodeIds.find(id => existing.nodeIds.has(id));
  if (existingNode) {
    throw new Error(`Proposal node already exists in GraphML: ${existingNode}`);
  }

  const nodes = [
    nodeXml(instructionId, {
      label: chain.instruction || chain.label || chain.name || chainId,
      name: chain.name || chain.instruction || chain.label || chainId,
      type: 'instruction',
      category: 'goal',
      detail: proposal.decision_reason || chain.instruction || chainId,
      raw_command: '',
      executable: false,
      executable_commands: '',
      depth: 0,
      chain_ids: chainId,
    }),
    ...normalizedSpecs.map((node, index) => {
      const command = String(node.command || '').trim();
      const actionLines = normalizeActionLines(node.action_lines || node.actionLines || node.action_log || node.actions);
      const type = node.type || node.category || (command ? 'command' : (actionLines.length ? 'action' : 'semantic'));
      const pinFinder = node.pin_finder || node.pinFinder || null;
      return nodeXml(node.id, {
        label: node.label || node.name || node.key,
        name: node.name || node.label || node.key,
        type,
        category: node.category || type,
        detail: node.detail || proposalNodeDetail(node, proposal),
        raw_command: command,
        executable: Boolean(command || actionLines.length || pinFinder || type === 'semantic'),
        executable_commands: command,
        action_lines: actionLines,
        action_coordinate_mode: node.action_coordinate_mode || node.coordinate_mode || node.actionCoordinateMode || '',
        pin_source: node.pin_source || node.pinSource || '',
        pin_output: node.pin_output || node.pinOutput ||
          (typeof node.stores_pin === 'string' ? node.stores_pin : '') ||
          (typeof node.storesPin === 'string' ? node.storesPin : ''),
        pin_finder: pinFinder,
        semantic_text: node.semantic_text || node.semanticText || '',
        depth: index + 1,
        chain_ids: chainId,
      });
    }),
    nodeXml(failureId, {
      label: 'failure',
      name: 'failure',
      type: 'failure',
      category: 'failure',
      detail: 'Default failure node. Outputs failed in chat/log.',
      raw_command: 'failure.output_failed',
      executable: true,
      executable_commands: 'failure.output_failed',
      depth: 9999,
      chain_ids: chainId,
    }),
  ];

  const edges = [];
  const first = normalizedSpecs[0];
  edges.push(edgeXml(
    uniqueEdgeId(`hippocampal:${chainId}:edge:instruction:${first.key}`, existing.edgeIds),
    instructionId,
    first.id,
    'success',
    chainId,
  ));

  for (const node of normalizedSpecs) {
    const blueTarget = node.blue_edge_target ?? node.success_edge_target ?? node.next ?? null;
    if (blueTarget) {
      const targetKey = nodeKeyByRaw.get(String(blueTarget));
      if (!targetKey || !nodeIdByKey.has(targetKey)) {
        throw new Error(`Invalid blue_edge_target "${blueTarget}" on proposal node "${node.key}".`);
      }
      edges.push(edgeXml(
        uniqueEdgeId(`hippocampal:${chainId}:edge:${node.key}:success:${targetKey}`, existing.edgeIds),
        node.id,
        nodeIdByKey.get(targetKey),
        'success',
        chainId,
      ));
    }

    const redTarget = node.red_edge_target ?? node.failure_edge_target ?? 'failure';
    const redTargetId = !redTarget || redTarget === 'failure'
      ? failureId
      : nodeIdByKey.get(nodeKeyByRaw.get(String(redTarget)));
    if (!redTargetId) {
      throw new Error(`Invalid red_edge_target "${redTarget}" on proposal node "${node.key}".`);
    }
    edges.push(edgeXml(
      uniqueEdgeId(`hippocampal:${chainId}:edge:${node.key}:failure`, existing.edgeIds),
      node.id,
      redTargetId,
      'failure',
      chainId,
    ));
  }

  return {
    chainId,
    instructionId,
    nodeCount: nodes.length,
    edgeCount: edges.length,
    xml: [...nodes, ...edges].join('\n'),
  };
}

export function wireHippocampalProposalIntoGraphML({ graphml, proposal, agentName = 'andy' } = {}) {
  const withKeys = ensureGraphMLKeyDefinitions(graphml);
  const appendix = buildHippocampalGraphMLAppendix({ graphml: withKeys, proposal, agentName });
  return {
    ...appendix,
    graphml: withKeys.replace(/\s*<\/graph>\s*<\/graphml>\s*$/m, `\n${appendix.xml}\n  </graph>\n</graphml>\n`),
  };
}
