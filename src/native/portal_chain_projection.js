import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { buildPortalSymbolicTopology } from './portal_symbolic_plan.js';

const CHAIN_ID = 'goal-portal-template-replay-v1';
const isPortalReplay = (node) => /^!replayMotorProgram(?:\s|\()/i.test(node.command || '');

function fieldText(value) {
    if (value && typeof value === 'object' && 'x' in value && 'y' in value && 'z' in value) {
        return `[${value.x},${value.y},${value.z}]`;
    }
    return typeof value === 'object' ? JSON.stringify(value) : String(value);
}

/** Display the runtime builder's topology, including its conditional repair edges. */
export function projectPortalSymbolicChain(program) {
    const nodes = [];
    for (const action of program.actions) {
        const fields = { ...action.fields };
        // These legacy-template observations are not the motor priors used by
        // execution. This topology-only view must not present them as Andy's pose.
        for (const key of ['player_pos', 'yaw', 'pitch', 'sneaking', 'standing_on', 'standing_on_block']) {
            delete fields[key];
        }
        if (action.type === 'use_bucket') delete fields.clicked_face;
        const actionLine = `ACTION ${action.type} ${Object.entries(fields)
            .map(([key, value]) => `${key}=${fieldText(value)}`).join(' ')}`;
        const cases = action.failure_edge?.cases || [];
        const terminal = (target) => target === 'complete' ? null : target;
        const failureStart = cases.length ? `${action.id}_failure_case_1`
            : typeof action.failure_edge === 'string' ? action.failure_edge : 'failure';
        const gate = fields.activation_gate;
        const condition = action.condition?.raw || (gate ? `${gate.concept} >= ${gate.threshold} (latched ${gate.group}; otherwise skip)` : null);
        const pickup = action.type === 'use_bucket';
        nodes.push({
            key: action.id,
            label: action.id.replaceAll('_', ' '),
            type: action.type.startsWith('assert_') || condition ? 'action-condition' : 'action',
            category: 'native-portal-symbolic',
            executable: false,
            action_lines: [condition ? `IF ${condition} ${actionLine}` : actionLine],
            action_coordinate_mode: 'portal_anchor_relative',
            portal_replay_source: 'native_symbolic_plan_projection',
            portal_replay_template_file: 'portal_rot0.txt',
            portal_replay_output_file: 'portal_symbolic_plan.json',
            portal_replay_line_index: action.index + 1,
            visual_role: 'action-line',
            visual_shape: action.type.startsWith('assert_') || condition ? 'backward-triangle' : 'circle',
            activation_gate: gate || null,
            relative_coord: fields.result_coord
                ? [fields.result_coord.x, fields.result_coord.y, fields.result_coord.z] : null,
            target_fluid: fields.target_fluid || null,
            detail: `${fields.symbolic_goal || action.id}. ${pickup
                ? 'Pickup accepts any face of the intended source; verify the filled bucket.'
                : 'Symbolic postcondition controls completion.'} Coordinates are (X, up, Z) relative to the pin. ${fields.pin_offset_right_up_away ? `Pin (right,up,away) = ${JSON.stringify(fields.pin_offset_right_up_away)}; canonical +right=+Z, +away=-X, then portal rotation.` : ''}`,
            success_condition: fields.symbolic_goal || 'Symbolic action succeeds.',
            failure_condition: cases.length
                ? 'Inspect the observed block and follow the matching repair branch.'
                : `Follow ${failureStart} if the check or action fails.`,
            blue_edge_target: terminal(action.success_edge),
            red_edge_target: failureStart,
        });
        cases.forEach((branch, index) => nodes.push({
            key: `${action.id}_failure_case_${index + 1}`,
            label: `${action.id.replaceAll('_', ' ')}: result is ${branch.block}?`,
            type: 'action-condition',
            category: 'native-portal-symbolic-branch',
            executable: false,
            visual_shape: 'backward-triangle',
            detail: `On failure, compare the observed result with ${branch.block}.`,
            blue_edge_target: branch.target,
            red_edge_target: index + 1 < cases.length
                ? `${action.id}_failure_case_${index + 2}` : action.failure_edge.otherwise,
        }));
    }
    return {
        id: CHAIN_ID,
        instruction: 'replay portal template action chain',
        goal: 'replay_portal_template_action_chain',
        display_only: true,
        replay_steps: [],
        instruction_chain_nodes: nodes,
    };
}

/** Native graphs replace the legacy display projection without changing legacy execution. */
export function projectNativePortalReplay(entries, agentDir) {
    const replaysPortal = entries.some((entry) => (entry.instruction_chain_nodes || []).some(isPortalReplay));
    const templatePath = path.join(agentDir, 'functional logs', 'portal_rot0.txt');
    if (!replaysPortal || !existsSync(templatePath)) return entries;
    const program = buildPortalSymbolicTopology(readFileSync(templatePath, 'utf8'), {
        anchor: { x: 0, y: 0, z: 0 }, rotation: 0,
    });
    return [
        ...entries.map((entry) => ({
            ...entry,
            instruction_chain_nodes: (entry.instruction_chain_nodes || []).map((node) =>
                isPortalReplay(node)
                    ? { ...node, display_chain_reference: CHAIN_ID } : node),
        })),
        projectPortalSymbolicChain(program),
    ];
}
