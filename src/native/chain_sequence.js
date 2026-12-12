export class ChainSequenceError extends Error {
    constructor(chain, node, expected, actual) {
        super(`Chain ${JSON.stringify(chain)}, node ${JSON.stringify(node)}: success_edge_target must be ${JSON.stringify(expected)} to match array order; got ${JSON.stringify(actual)}. Reorder/update the array and regenerate its success targets together.`);
        this.name = 'ChainSequenceError';
        this.code = 'INVALID_CHAIN_SEQUENCE';
    }
}

// Array order is authoritative. Only explicit reorder/generation operations may
// overwrite existing targets; loading user definitions must reject contradictions.
export function sequenceNodes(nodes, { chain = 'unnamed', regenerate = false } = {}) {
    const ids = nodes.map((node, index) => node.id || node.key || `command_${index + 1}`);
    if (ids.some(id => typeof id !== 'string' || !id || id === 'complete' || id === 'failure') || new Set(ids).size !== ids.length) {
        throw new Error(`Chain ${JSON.stringify(chain)} has duplicate, invalid, or reserved node IDs`);
    }
    return nodes.map((node, index) => {
        const expected = ids[index + 1] ?? null;
        if (!regenerate && Object.hasOwn(node, 'success_edge_target') && node.success_edge_target !== expected) {
            throw new ChainSequenceError(chain, ids[index], expected, node.success_edge_target);
        }
        return { ...node, id: ids[index], success_edge_target: expected };
    });
}

export function sequenceEntries(entries) {
    return entries.map(entry => !entry.instruction_chain_nodes?.length ? entry : {
        ...entry,
        instruction_chain_nodes: sequenceNodes(entry.instruction_chain_nodes, { chain: entry.id || entry.instruction }),
    });
}
