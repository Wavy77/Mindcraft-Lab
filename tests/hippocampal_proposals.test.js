import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import path from 'path';
import { tmpdir } from 'os';

import { TaskMemory } from '../src/agent/task_memory.js';
import {
  buildTaskMemoryEntryFromProposal,
  effectiveProposalStatus,
  installHippocampalProposalIntoTaskMemory,
  listHippocampalProposals,
  normalizeProposalStatus,
  updateHippocampalProposalStatus,
  wireHippocampalProposalIntoGraphML,
} from '../tools/graphml-visualizer/hippocampal_proposals.js';

function makeTempDir(t) {
  const dir = mkdtempSync(path.join(tmpdir(), 'mindcraft-hippocampus-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function writeJson(filePath, value) {
  writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function sampleProposal(overrides = {}) {
  return {
    schema_version: 'hippocampal_chain_proposal_v2',
    proposal_id: 'hippocampal-test',
    status: 'ready_for_wire',
    decision: 'create_chain',
    decision_reason: 'The player demonstrated collecting a small local oak log cluster.',
    learned_concept: {
      name: 'finish local oak logs',
      explanation: 'Collect local logs before searching somewhere else.',
      observed_pattern_summary: 'Two nearby oak logs were broken.',
    },
    chain: {
      id: 'learned_finish_local_oak_logs_v1',
      instruction: 'finish local oak logs',
      name: 'finish local oak logs',
      label: 'finish local oak logs',
      executable: true,
      approval_required: true,
      replay_steps: [
        '!searchForBlock("oak_log", 32)',
        '!collectBlocks("oak_log", 2)',
      ],
      instruction_chain_nodes: [
        {
          key: 'search_local_oak_log',
          type: 'search',
          name: 'search local oak log',
          label: 'search local oak log',
          command: '!searchForBlock("oak_log", 32)',
          blue_edge_target: 'collect_local_oak_logs',
          red_edge_target: 'failure',
          success_condition: 'A local oak log is found.',
          failure_condition: 'No local oak log is found.',
          evidence: ['ACTION break_block previous_block=oak_log result_coord=[1,64,1]'],
        },
        {
          key: 'collect_local_oak_logs',
          type: 'action',
          name: 'collect local oak logs',
          label: 'collect local oak logs x2',
          command: '!collectBlocks("oak_log", 2)',
          blue_edge_target: null,
          red_edge_target: 'failure',
          success_condition: 'Two local oak logs are collected.',
          failure_condition: 'Collection fails.',
          evidence: ['ACTION break_block previous_block=oak_log result_coord=[1,65,1]'],
        },
      ],
    },
    raw_log_excerpt: 'ACTION break_block previous_block=oak_log',
    notes_for_human_approval: [],
    ...overrides,
  };
}

function mixedNodeProposal(overrides = {}) {
  return sampleProposal({
    proposal_id: 'hippocampal-mixed-test',
    chain: {
      id: 'learned_tree_motor_pattern_v1',
      instruction: 'mine learned tree motor pattern',
      name: 'mine learned tree motor pattern',
      label: 'mine learned tree motor pattern',
      executable: true,
      approval_required: true,
      replay_steps: [],
      instruction_chain_nodes: [
        {
          key: 'find_tree_base',
          type: 'pin_finder',
          name: 'find tree base',
          label: 'find tree base',
          pin_finder: {
            kind: 'tree.lowest_log_in_leaf_cluster',
            search_range: 32,
            log_blocks: ['oak_log'],
            leaf_blocks: ['oak_leaves'],
          },
          pin_output: 'tree_base_log',
          natural_language_algorithm: 'Find a nearby log inside leaves and descend to the lowest connected log.',
          blue_edge_target: 'mine_vertical_logs',
          red_edge_target: 'failure',
        },
        {
          key: 'mine_vertical_logs',
          type: 'action',
          name: 'mine vertical logs',
          label: 'mine vertical logs',
          action_coordinate_mode: 'relative_to_pin',
          pin_source: 'pin.tree_base_log',
          action_lines: [
            'ACTION break_block item=unknown previous_block=oak_log result_block=air result_coord=[0,0,0] clicked_block=[0,0,0] clicked_face=up player_pos=[0.500000,0.000000,1.500000] yaw=0 pitch=0 sneaking=false standing_on=[0,-1,1] standing_on_block=grass_block hand=main_hand tick=unknown timestamp=unknown',
          ],
          blue_edge_target: 'tree_log_concept',
          red_edge_target: 'failure',
        },
        {
          key: 'tree_log_concept',
          type: 'semantic',
          name: 'logs useful for planks',
          label: 'logs useful for planks',
          semantic_text: 'Logs are useful for planks, sticks, tools, and building.',
          blue_edge_target: null,
          red_edge_target: 'failure',
        },
      ],
    },
    ...overrides,
  });
}

test('hippocampal proposal listing filters requests and legacy ready proposals', async (t) => {
  const dir = makeTempDir(t);
  writeJson(path.join(dir, 'proposal_request_2026.json'), { schema_version: 'request' });
  writeJson(path.join(dir, 'proposal_ready.json'), sampleProposal({ proposal_id: 'ready' }));
  writeJson(path.join(dir, 'proposal_spaced_status.json'), sampleProposal({ proposal_id: 'spaced', status: 'ready for wire' }));
  writeJson(path.join(dir, 'proposal_wired.json'), sampleProposal({ proposal_id: 'wired', status: 'wired' }));
  writeJson(path.join(dir, 'proposal_legacy.json'), sampleProposal({ proposal_id: 'legacy', status: undefined }));
  writeJson(path.join(dir, 'proposal_declined.json'), {
    schema_version: 'hippocampal_chain_proposal_v2',
    proposal_id: 'declined',
    decision: 'no_chain_needed',
  });

  const ready = await listHippocampalProposals({ proposalDir: dir, status: 'ready_for_wire' });

  assert.deepEqual(new Set(ready.map(entry => entry.filename)), new Set([
    'proposal_ready.json',
    'proposal_spaced_status.json',
    'proposal_legacy.json',
  ]));
  assert.equal(ready.find(entry => entry.filename === 'proposal_legacy.json')?.legacy_status_inferred, true);
  assert.equal(effectiveProposalStatus({ decision: 'create_chain' }), 'ready_for_wire');
  assert.equal(effectiveProposalStatus({ status: 'ready for wired', decision: 'create_chain' }), 'ready_for_wire');
  assert.equal(normalizeProposalStatus('ready-to-be-wired'), 'ready_for_wire');
  assert.equal(effectiveProposalStatus({ decision: 'no_chain_needed' }), 'no_chain_needed');
});

test('hippocampal proposal status updates write wired and rejected states', async (t) => {
  const dir = makeTempDir(t);
  const filename = 'proposal_ready.json';
  writeJson(path.join(dir, filename), sampleProposal());

  const wired = await updateHippocampalProposalStatus({
    proposalDir: dir,
    filename,
    status: 'wired',
    metadata: { chain_id: 'learned_finish_local_oak_logs_v1' },
  });

  assert.equal(wired.status, 'wired');
  assert.equal(wired.proposal.status, 'wired');
  assert.equal(wired.proposal.hippocampal_review.chain_id, 'learned_finish_local_oak_logs_v1');
  assert.match(wired.proposal.wired_at, /^\d{4}-\d{2}-\d{2}T/);

  const rejected = await updateHippocampalProposalStatus({
    proposalDir: dir,
    filename,
    status: 'rejected',
    note: 'Not useful.',
  });

  assert.equal(rejected.status, 'rejected');
  assert.equal(JSON.parse(readFileSync(path.join(dir, filename), 'utf8')).status, 'rejected');
  assert.equal(rejected.proposal.hippocampal_review.note, 'Not useful.');
});

test('hippocampal proposal installs as source task memory entry', async (t) => {
  const dir = makeTempDir(t);
  const taskMemoryPath = path.join(dir, 'task_memories.json');
  writeJson(taskMemoryPath, {
    version: 3,
    entries: [],
    neurons: [],
    memory_chunk_state: { command_counters: {} },
  });

  const proposal = sampleProposal();
  const entry = buildTaskMemoryEntryFromProposal({
    proposal,
    timestamp: '2026-06-03T21:20:00.000Z',
  });

  assert.equal(entry.id, 'learned_finish_local_oak_logs_v1');
  assert.equal(entry.chain_type, 'hippocampal_proposal');
  assert.equal(entry.origin, 'codex');
  assert.deepEqual(entry.replay_steps, [
    '!searchForBlock("oak_log", 32)',
    '!collectBlocks("oak_log", 2)',
  ]);
  assert.deepEqual(entry.instruction_chain_nodes.map(node => node.key), [
    'search_local_oak_log',
    'collect_local_oak_logs',
  ]);
  assert.equal(entry.instruction_chain_nodes[0].blue_edge_target, 'collect_local_oak_logs');
  assert.equal(entry.instruction_chain_nodes[0].red_edge_target, 'failure');

  const installed = await installHippocampalProposalIntoTaskMemory({
    taskMemoryPath,
    proposal,
    timestamp: '2026-06-03T21:20:00.000Z',
  });
  const saved = JSON.parse(readFileSync(taskMemoryPath, 'utf8'));

  assert.equal(installed.action, 'inserted');
  assert.equal(saved.entries.length, 1);
  assert.equal(saved.entries[0].id, 'learned_finish_local_oak_logs_v1');
  assert.equal(saved.entries[0].hippocampal_proposal.proposal_id, 'hippocampal-test');
  assert.equal(saved.entries[0].instruction_chain_nodes[1].command, '!collectBlocks("oak_log", 2)');
});

test('hippocampal proposal accepts mixed pin/action/semantic nodes', () => {
  const entry = buildTaskMemoryEntryFromProposal({
    proposal: mixedNodeProposal(),
    timestamp: '2026-06-04T10:00:00.000Z',
  });

  assert.equal(entry.id, 'learned_tree_motor_pattern_v1');
  assert.equal(entry.replay_steps.length, 0);
  assert.deepEqual(entry.instruction_chain_nodes.map(node => node.type), [
    'pin_finder',
    'action',
    'semantic',
  ]);
  assert.equal(entry.instruction_chain_nodes[0].pin_finder.kind, 'tree.lowest_log_in_leaf_cluster');
  assert.equal(entry.instruction_chain_nodes[0].pin_output, 'tree_base_log');
  assert.equal(entry.instruction_chain_nodes[1].pin_source, 'pin.tree_base_log');
  assert.equal(entry.instruction_chain_nodes[1].action_lines.length, 1);
  assert.equal(entry.instruction_chain_nodes[2].semantic_text, 'Logs are useful for planks, sticks, tools, and building.');
});

test('hippocampal proposal promotes complete ACTION evidence into a pinned executable node', () => {
  const proposal = sampleProposal();
  const action = proposal.chain.instruction_chain_nodes[1];
  action.command = '';
  action.evidence = [
    'ACTION break_block item=unknown previous_block=oak_log result_block=air result_coord=[98,69,295] clicked_block=[98,69,295] clicked_face=north player_pos=[98.70,67.94,293.50] yaw=7.912 pitch=13.378 sneaking=false standing_on=[98,66,293] standing_on_block=dirt hand=main_hand tick=48885 timestamp=unknown',
    'ACTION break_block item=unknown previous_block=oak_log result_block=air result_coord=[98,68,295] clicked_block=[98,68,295] clicked_face=north player_pos=[98.70,67.94,293.50] yaw=6.999 pitch=20.763 sneaking=false standing_on=[98,66,293] standing_on_block=dirt hand=main_hand tick=48901 timestamp=unknown',
  ];

  const entry = buildTaskMemoryEntryFromProposal({ proposal });
  const nodes = entry.instruction_chain_nodes;
  const pin = nodes.find(node => node.type === 'pin_finder');
  const installedAction = nodes.find(node => node.key === 'collect_local_oak_logs');

  assert.equal(pin.pin_finder.kind, 'block.nearest');
  assert.deepEqual(pin.pin_finder.block_names, ['oak_log']);
  assert.equal(nodes.find(node => node.key === 'search_local_oak_log').blue_edge_target, pin.key);
  assert.equal(pin.blue_edge_target, installedAction.key);
  assert.equal(installedAction.pin_source, `pin.${pin.key}`);
  assert.match(installedAction.action_lines[0], /^ACTION PIN break_block /);
  assert.match(installedAction.action_lines[1], /result_coord=\[\+0,-1,\+0\]/);
});

test('hippocampal proposal wiring appends importable GraphML chain', async (t) => {
  const tempDir = makeTempDir(t);
  const graphPath = path.join(tempDir, 'andy.graphml');
  const graphml = `<?xml version="1.0" encoding="UTF-8"?>
<graphml xmlns="http://graphml.graphdrawing.org/xmlns">
  <graph id="mindcraft-andy" edgedefault="directed">
  </graph>
</graphml>
`;
  const wired = wireHippocampalProposalIntoGraphML({
    graphml,
    proposal: sampleProposal(),
    agentName: 'andy',
  });

  assert.match(wired.graphml, /<key id="node_name" for="node" attr.name="name"/);
  assert.match(wired.graphml, /agent:andy:instruction:learned_finish_local_oak_logs_v1/);
  assert.match(wired.graphml, /agent:andy:chain-node:learned_finish_local_oak_logs_v1:search_local_oak_log/);
  assert.match(wired.graphml, /<data key="node_label">collect local oak logs x2<\/data>/);
  assert.match(wired.graphml, /<data key="node_raw_command">!collectBlocks\("oak_log", 2\)<\/data>/);
  assert.match(wired.graphml, /<data key="edge_type">success<\/data>/);
  assert.match(wired.graphml, /<data key="edge_type">failure<\/data>/);
  assert.match(wired.graphml, /<data key="edge_chain_ids">learned_finish_local_oak_logs_v1<\/data>/);

  writeFileSync(graphPath, wired.graphml, 'utf8');
  const agent = { name: 'andy', prompter: {}, history: {}, bot: {} };
  agent.task_memory = new TaskMemory(agent, {
    baseDir: tempDir,
    graphmlRuntimeImport: true,
    graphmlRuntimePath: graphPath,
  });
  const imported = agent.task_memory.importRuntimeGraphMLOverlay();
  const entry = agent.task_memory.entries.find(candidate => candidate.id === 'learned_finish_local_oak_logs_v1');

  assert.equal(imported, true);
  assert.equal(entry.graphml_imported, true);
  assert.equal(entry.instruction, 'finish local oak logs');
  assert.deepEqual(entry.instruction_chain_nodes.map(node => node.command), [
    '!searchForBlock("oak_log", 32)',
    '!collectBlocks("oak_log", 2)',
  ]);
  assert.equal(entry.instruction_chain_nodes[0].blue_edge_target, 'collect_local_oak_logs');
  assert.equal(entry.instruction_chain_nodes[0].red_edge_target, 'failure');
});

test('hippocampal proposal GraphML wiring preserves mixed node payload fields', () => {
  const graphml = `<?xml version="1.0" encoding="UTF-8"?>
<graphml xmlns="http://graphml.graphdrawing.org/xmlns">
  <graph id="mindcraft-andy" edgedefault="directed">
  </graph>
</graphml>
`;
  const wired = wireHippocampalProposalIntoGraphML({
    graphml,
    proposal: mixedNodeProposal(),
    agentName: 'andy',
  });

  assert.match(wired.graphml, /<key id="node_action_lines" for="node" attr.name="action_lines"/);
  assert.match(wired.graphml, /<data key="node_type">pin_finder<\/data>/);
  assert.match(wired.graphml, /<data key="node_pin_output">tree_base_log<\/data>/);
  assert.match(wired.graphml, /<data key="node_type">action<\/data>/);
  assert.match(wired.graphml, /<data key="node_action_coordinate_mode">relative_to_pin<\/data>/);
  assert.match(wired.graphml, /<data key="node_pin_source">pin.tree_base_log<\/data>/);
  assert.match(wired.graphml, /ACTION break_block item=unknown/);
  assert.match(wired.graphml, /<data key="node_type">semantic<\/data>/);
  assert.match(wired.graphml, /<data key="node_semantic_text">Logs are useful for planks, sticks, tools, and building\.<\/data>/);
});
