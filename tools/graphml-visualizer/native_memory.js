import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { NativeChainRunner, nativeChainInternals } from '../../src/native/chain_runner.js';
import { projectNativeCompositions } from '../../src/native/procedural_chains.js';
import { sequenceEntries } from '../../src/native/chain_sequence.js';
import { buildPortalSymbolicTopology } from '../../src/native/portal_symbolic_plan.js';
import { RepairMemoryStore } from '../../src/native/repair_memory.js';
import { AUTOPORTING_ID, loadAutoporting } from '../../src/native/autoporting.js';
import { familyMatches } from '../../src/native/chain_preflight.js';

const digest = value => createHash('sha256').update(value).digest('hex');
const nodeId = (chain, node) => `native:${chain}:${node}`;

// Decode the runner's expanded entries, never the legacy task-memory/export overlay.
export function decodeNativeMemory(entries, programs = new Map(), repairMemory = { circuits: [] }) {
  entries = projectNativeCompositions(sequenceEntries(entries));
  const nodes = [];
  const edges = [];
  const ids = new Set();
  const add = (id, values) => {
    if (ids.has(id)) throw new Error(`Duplicate memory node ${id}`);
    ids.add(id);
    nodes.push({ id, ...values });
  };
  const connect = (source, target, type = 'success', extra = {}) => {
    edges.push({ id: `native-edge:${edges.length}`, source, target, type, weight: 1, ...extra });
  };

  for (const entry of entries) {
    if (!entry.id) throw new Error('Native memory entry has no stable ID');
    const chain = entry.id;
    const storedCircuit = repairMemory.circuits.find(circuit => circuit.acquisition_entry?.id === entry.id);
    const source = storedCircuit ? `bots/andy/memories/material-repairs/${storedCircuit.id}.json#/acquisition_entry`
      : entry.autoporting_source ? 'src/native/autoporting.js'
        : `bots/andy/native_chains.json#/entries/${entries.indexOf(entry)}`;
    const common = { chain_ids: chain, origin: source };
    const root = nodeId(chain, 'instruction');
    add(root, { ...common, label: entry.instruction || chain, type: 'instruction', depth: 0,
      detail: entry.completion_boundary || '', definition: entry,
      preflight: entry.preflight || null, procedure: entry.procedure || null });
    const failure = nodeId(chain, 'failure');
    add(failure, { ...common, label: 'failure', type: 'failure', depth: 0,
      detail: 'The native runner terminates on unresolved failure after eligible material repair.' });
    const components = entry.compose_entries || [];
    const needExecution = entry.need_execution;
    const steps = nativeChainInternals.commandsForEntry(entry).map((step, index) => {
      const component = components[index];
      return component ? { ...step, target: component.entry_id || component.entry || component.id } : step;
    });
    steps.forEach((step, index) => {
      const id = nodeId(chain, step.id);
      const commands = step.commands || [step.command];
      const command = needExecution && step.need_command ? step.need_command : commands.join('\n');
      const template = command.includes('{{');
      add(id, { ...common, label: step.label || step.name || step.id, type: step.target ? 'instruction' : 'command',
        category: step.category || '', depth: index + 1,
        executable: !needExecution || Boolean(step.need), raw_command: command, executable_commands: command,
        command_template: template ? command : '', binding_key: template ? 'upstream' : '',
        detail: step.success_condition || '', definition: step,
        execution_order: needExecution ? null : index, declared_success_target: needExecution ? null : step.success_edge_target || null,
        continuation: needExecution ? 'Replan from verified BODY evidence after each action' : 'runner sequence after preflight selection',
        failure_policy: needExecution ? 'Replan with another feasible producer, or terminate on an unresolved need'
          : components.length ? 'child failure terminates parent' : 'eligible material repair, retry same node, otherwise terminate',
        source_definition: source, generated_by: entry.procedure ? 'src/native/procedural_chains.js' : null,
      });
      if (needExecution && step.need) {
        const produces = key => step.need.effects.some(effect => key === effect.key || familyMatches(key, effect.key));
        const goals = needExecution.portal_supplies ? needExecution.goals
          : entry.preflight?.completion_evidence?.inventory ?? needExecution.goals;
        if (goals.some(goal => produces(goal.key))) connect(id, root, 'dependency', { chain_ids: chain, detail: 'Possible goal producer' });
        for (const consumer of steps) {
          if (consumer.id === step.id) continue;
          const required = (consumer.need?.requirements ?? []).filter(input => produces(input.key)).map(input => input.key);
          if (required.length) connect(id, nodeId(chain, consumer.id), 'dependency', { chain_ids: chain, detail: required.join(', ') });
        }
      } else if (!needExecution) {
        if (index === 0) connect(root, id, 'success', { chain_ids: chain });
        if (step.success_edge_target !== null) connect(id, nodeId(chain, step.success_edge_target), 'success', { chain_ids: chain });
      }
      if (!needExecution || step.need) connect(id, failure, 'failure', { chain_ids: chain });
      if (step.target) connect(id, nodeId(step.target, 'instruction'), 'instruction-reference', { chain_ids: chain });

      // The portal builder supplies actual symbolic action IDs and branch targets.
      const program = programs.get(chain);
      if (/^!replayMotorProgram\b/.test(command) && program) {
        const prefix = `${step.id}:program`;
        const actionId = target => target === 'failure' ? failure : nodeId(chain, `${prefix}:${target}`);
        const complete = actionId('complete');
        add(complete, { ...common, program_owner: id, label: 'program complete', type: 'verification', depth: index + 2 });
        for (const action of program.actions) {
          add(actionId(action.id), { ...common, program_owner: id, label: action.id.replaceAll('_', ' '), type: 'action',
            category: 'native-symbolic-program', depth: index + 2 + action.index,
            action_lines: JSON.stringify({ action: action.type, condition: action.condition, fields: action.fields }, null, 2),
            definition: action, operation: action.type,
            success_edge_target: action.success_edge, failure_edge_target: action.failure_edge,
            executable: false, detail: 'Executed inside the native motor program; coordinates relative to an unbound portal anchor.',
            origin: 'src/native/portal_symbolic_plan.js',
          });
          if (action.success_edge) connect(actionId(action.id), actionId(action.success_edge), 'success', { chain_ids: chain });
          const failureEdge = action.failure_edge;
          if (typeof failureEdge === 'string') connect(actionId(action.id), actionId(failureEdge), 'failure', { chain_ids: chain });
          else if (failureEdge) {
            for (const branch of failureEdge.cases || []) connect(actionId(action.id), actionId(branch.target), 'failure', { chain_ids: chain, condition: branch.block });
            if (failureEdge.otherwise) connect(actionId(action.id), actionId(failureEdge.otherwise), 'failure', { chain_ids: chain, condition: 'otherwise' });
          }
        }
        if (program.actions.length) connect(id, actionId(program.actions[0].id), 'instruction-reference', { chain_ids: chain });
      }
    });
  }
  for (const circuit of repairMemory.circuits) {
    const sourceId = nodeId(circuit.source.chain_id, circuit.source.node_id);
    const caller = nodes.find(node => node.id === sourceId);
    const active = Boolean(caller && caller.executable_commands === circuit.source.command);
    const ref = id => nodeId(circuit.id, id);
    const sourcePath = `bots/andy/memories/material-repairs/${circuit.id}.json`;
    for (const [index, control] of circuit.nodes.entries()) {
      const detector = control.type === 'repeat-detector';
      const suppress = control.type === 'suppress-source';
      add(ref(control.id), {
        label: detector ? `repeat detector ≤ ${control.max_count}` : control.label,
        type: control.type, category: 'material-repair', visual_role: suppress || control.type === 'call-chain' ? 'instruction' : 'info-processing',
        visual_shape: detector ? 'double-triangle' : suppress || control.type === 'call-chain' ? 'square' : 'circle',
        chain_ids: active ? caller.chain_ids : circuit.id,
        depth: (active ? caller.depth : 0) + index, repair_source: active ? sourceId : '', repair_circuit: circuit.id,
        repair_active: active, executable: true, origin: sourcePath, definition: control, operation: control.type,
        success_edge_target: control.success_edge_target, failure_edge_target: control.failure_edge_target,
        max_count: control.max_count, counter_scope: control.scope,
        detail: `${active ? '' : 'Inactive: source node is absent or its command changed. '}${control.type}. Material: ${circuit.item}. ${detector
          ? `At most ${control.max_count} repair entries per original node per run, shared across materials.` : ''}`,
      });
      const attributes = { chain_ids: active ? caller.chain_ids : circuit.id, repair_circuit: circuit.id };
      if (control.success_edge_target) connect(ref(control.id), ref(control.success_edge_target), 'success', attributes);
      if (control.failure_edge_target) connect(ref(control.id), ref(control.failure_edge_target), 'failure', attributes);
      if (active && control.type === 'retry-source') connect(ref(control.id), sourceId, 'success', attributes);
      if (active && suppress) connect(ref(control.id), sourceId, 'suppression', attributes);
      if (control.type === 'call-chain' && ids.has(nodeId(control.chain_id, 'instruction'))) {
        connect(ref(control.id), nodeId(control.chain_id, 'instruction'), 'instruction-reference', attributes);
      }
    }
    if (active) connect(sourceId, ref(circuit.entry_node), 'failure', { chain_ids: caller.chain_ids, repair_circuit: circuit.id });
  }
  for (const edge of edges) {
    if (!ids.has(edge.source) || !ids.has(edge.target)) throw new Error(`Invalid memory connection ${edge.source} -> ${edge.target}`);
  }
  return { nodes, edges };
}

export function createNativeMemoryReader(rootDir) {
  const runner = new NativeChainRunner(null, { rootDir });
  const repairStore = new RepairMemoryStore(rootDir);
  let cached;
  let pending;
  const codePaths = ['src/native/chain_runner.js', 'src/native/chain_sequence.js', 'src/native/repair_memory.js', 'src/native/procedural_chains.js',
    'src/native/chain_preflight.js', 'src/native/chain_needs.js', 'src/native/starter_needs.js',
    'src/native/portal_symbolic_plan.js', 'src/native/autoporting.js'];
  let loadedCode;
  return async function readMemory() {
    if (pending) return pending;
    pending = (async () => {
      const code = await Promise.all(codePaths.map(file => readFile(path.join(rootDir, file), 'utf8')));
      const codeRevision = digest(code.join('\n'));
      loadedCode ??= codeRevision;
      if (loadedCode !== codeRevision) throw new Error('Native memory code changed. Restart the visualizer to reload the decoder dependencies.');
      const definition = await readFile(path.join(rootDir, 'bots/andy/native_chains.json'), 'utf8');
      const document = JSON.parse(definition);
      const hasAutoporting = (document.entries ?? document.chains ?? document).some(entry => entry.id === AUTOPORTING_ID);
      const readWiring = async () => hasAutoporting ? JSON.stringify(await loadAutoporting(rootDir)) : '';
      const wiring = await readWiring();
      const template = await readFile(path.join(rootDir, 'bots/andy/functional logs/portal_rot0.txt'), 'utf8');
      const repairDefinition = JSON.stringify(await repairStore.load());
      const revision = digest(definition + template + repairDefinition + codeRevision + wiring);
      if (cached?.revision === revision) return cached;
      const entries = await runner.loadEntries();
      if (runner.lastMemoryError) throw runner.lastMemoryError;
      // Prevent publishing mixed revisions if an external editor writes during loading.
      if (definition !== await readFile(path.join(rootDir, 'bots/andy/native_chains.json'), 'utf8')) throw new Error('Memory changed while reading; retrying on next refresh.');
      if (wiring !== await readWiring()) throw new Error('Autoporting wiring changed while reading; retrying on next refresh.');
      if (repairDefinition !== JSON.stringify(runner.repairMemory)) throw new Error('Repair memory changed while reading; retrying on next refresh.');
      const programs = new Map();
      for (const entry of entries) {
        if (entry.instruction_chain_nodes?.some(node => /^!replayMotorProgram\b/.test(node.command || ''))) {
          programs.set(entry.id, buildPortalSymbolicTopology(template, { anchor: { x: 0, y: 0, z: 0 }, rotation: 0 }));
        }
      }
      cached = { schema: 'native_memory_view_v1', revision, source: 'native-memory',
        source_path: path.join(rootDir, 'bots/andy/native_chains.json'),
        loaded_at: new Date().toISOString(), chain_count: entries.length,
        runtime_revision: null, read_only: true,
        repair_circuit_count: runner.repairMemory.circuits.length,
        ...decodeNativeMemory(entries, programs, runner.repairMemory) };
      return cached;
    })();
    try { return await pending; } finally { pending = null; }
  };
}
