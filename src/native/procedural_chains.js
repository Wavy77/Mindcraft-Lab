// Execution and visualization share this deterministic expansion. No concept chooser.
import { sequenceNodes } from './chain_sequence.js';
export const STARTER_BUDGET = Object.freeze({ pickaxe: 3, axe: 3, shovel: 1, furnace: 8, retainedLogs: 3, plankLogs: 6 });

function link(nodes) {
    return sequenceNodes(nodes.map(node => ({ type: 'action', category: 'PERFORM', ...node,
        failure_edge_target: 'failure' })), { regenerate: true });
}

export function expandNativeProcedures(entries) {
    const base = entries.find(entry => entry.procedure === 'starter_kit');
    return entries.map(entry => {
        if (entry.procedure === 'portal_with_local_dirt') {
            const portal = entries.find(candidate => candidate.id === 'native-build-nether-portal-action-line-v1');
            if (!portal) throw new Error('portal template missing');
            const nodes = structuredClone(portal.instruction_chain_nodes);
            nodes.splice(nodes.findIndex(node => node.id === 'execute_portal_symbolic_plan'), 0, {
                id: 'collect_anchor_local_dirt', label: 'ensure one temporary-plug dirt within four blocks of the bound anchor',
                command: '!collectPortalDirt("{{portal_symbolic_plan_path}}")',
                success_condition: 'inventory contains at least one dirt for the temporary water plug',
            });
            return { ...entry, instruction_chain_nodes: link(nodes) };
        }
        if (!['starter_kit', 'starter_kit_with_furnace'].includes(entry.procedure)) return entry;
        if (!base) throw new Error('starter-kit template missing');
        const furnace = entry.procedure === 'starter_kit_with_furnace';
        const nodes = structuredClone(base.instruction_chain_nodes);
        const descent=nodes.findIndex(n=>n.id==='dig_down_until_stoneish');
        if(descent>=0&&!nodes.some(n=>n.id==='find_dig_worksite'))nodes.splice(descent,0,{
            id:'find_dig_worksite',type:'action',category:'PERFORM',label:'find low-edge surface ground for descent',
            command:'!findDigWorksite()',success_condition:'fresh observed surface worksite at actual grounded feet meets GOAL threshold',
        });
        const remaining = STARTER_BUDGET.axe + STARTER_BUDGET.shovel + (furnace ? STARTER_BUDGET.furnace : 0);
        Object.assign(nodes.find(n => n.id === 'collect_remaining_stone'), {
            label: `collect remaining tool${furnace ? ' and furnace' : ''} stone x${remaining}`,
            command: `!collectStarterStone(${remaining})`,
        });
        if (furnace) nodes.splice(nodes.findIndex(n => n.id === 'recover_crafting_table'), 0, {
            id: 'craft_furnace', label: 'craft one furnace', command: '!craftRecipe("furnace", 1)',
        });
        Object.assign(nodes.find(n => n.id === 'reach_surface'), {
            type: 'action', category: 'PERFORM', label: 'return to the recorded dig-start position',
            command: '!returnToDigStart()',
            success_condition: 'within 0.3 horizontal and 0.1 vertical blocks of the recorded start; grounded for three ticks',
        });
        const wood = nodes.findIndex(n => n.id === 'collect_retained_logs');
        nodes.splice(wood, 2, {
            id: 'collect_post_tool_logs', type: 'numerical', label: 'collect post-tool logs x9',
            command: `!collectBlocks("any_log", ${STARTER_BUDGET.retainedLogs + STARTER_BUDGET.plankLogs})`,
            stored_outputs: ['selected_log_type', 'selected_plank_type'],
        });
        if (furnace) Object.assign(nodes.find(n => n.id === 'verify_starter_pack'), {
            label: 'verify starter kit with furnace', command: '!verifyStarterPackWithFurnace()',
            success_condition: 'starter tools, recovered crafting table, at least three logs and twenty-four planks, and one furnace are present',
        });
        const completionEvidence = {
            inventory: [
                { key: 'wooden_pickaxe', count: 1 }, { key: 'stone_pickaxe', count: 1 },
                { key: 'stone_axe', count: 1 }, { key: 'stone_shovel', count: 1 },
            ],
        };
        return { ...structuredClone(base), ...entry,
            completion_boundary: 'Execute the shared deterministic starter procedure and verify tools, recovered table, wood reserves' + (furnace ? ', and furnace.' : '.'),
            preflight: { completion_evidence: completionEvidence },
            semantic_concepts: ['skill:dig_down_until_stoneish', 'skill:return_to_dig_start', 'skill:starter_kit'],
            instruction_chain_nodes: link(nodes) };
    });
}

export function projectNativeCompositions(entries) {
    return entries.map(entry => !entry.compose_entries?.length ? entry : { ...entry,
        instruction_chain_nodes: link(entry.compose_entries.map((component, index) => {
            const id = component.entry_id || component.entry || component.id;
            const child = entries.find(candidate => candidate.id === id);
            if (!child) throw new Error(`missing composed chain ${id}`);
            return { id: `call_${index + 1}`, label: child.instruction, command: `!runChain(${JSON.stringify(id)})`,
                category: 'P/S',
                success_condition: child.preflight?.completion_evidence
                    ? 'P checks declared completion evidence; if unmet, S invokes this child; success resumes the parent'
                    : 'P cannot prove completion, so S invokes this child; success resumes the parent' };
        })) });
}
