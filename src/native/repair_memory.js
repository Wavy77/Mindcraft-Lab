import { readFile, readdir, mkdir, writeFile, rename } from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sequenceEntries } from './chain_sequence.js';

const shippedPolicy = fileURLToPath(new URL('../../bots/andy/memories/material-repair-policy.json', import.meta.url));
const operations = new Set(['repeat-detector', 'call-chain', 'verify-inventory', 'retry-source', 'suppress-source']);
const queues = new Map();

export function validateRepairPolicy(policy) {
    if (policy?.schema !== 'native_material_repair_policy_v1'
        || !Array.isArray(policy.material_failure_reasons)
        || !policy.material_failure_reasons.every(reason => typeof reason === 'string')
        || !policy.station_items || typeof policy.station_items !== 'object'
        || policy.repeat_detector?.type !== 'repeat-detector'
        || !Number.isInteger(policy.repeat_detector.max_count) || policy.repeat_detector.max_count < 1
        || policy.repeat_detector.scope !== 'source-node-per-run') throw new Error('Invalid material repair policy');
    return policy;
}

export function repairSourceKey(source) {
    return JSON.stringify([source.chain_id, source.node_id]);
}

export function validateRepairCircuit(circuit) {
    if (circuit?.schema !== 'native_repair_circuit_v1' || !/^[A-Za-z0-9:_-]+$/.test(circuit.id || '')
        || !circuit.source?.chain_id || !circuit.source.node_id || !circuit.item
        || !circuit.acquisition_chain_id || !Array.isArray(circuit.nodes)) throw new Error('Invalid repair circuit');
    const byId = new Map(circuit.nodes.map(node => [node.id, node]));
    if (byId.size !== circuit.nodes.length || !byId.has(circuit.entry_node)) throw new Error(`Invalid repair circuit IDs: ${circuit.id}`);
    const types = new Set(circuit.nodes.map(node => node.type));
    if ([...operations].some(type => !types.has(type))) throw new Error(`Repair circuit ${circuit.id} needs detector, call, verification, return, and suppression nodes`);
    for (const node of circuit.nodes) {
        if (!operations.has(node.type)) throw new Error(`Unknown repair operation ${node.type}`);
        if (node.type === 'repeat-detector' && (!Number.isInteger(node.max_count) || node.max_count < 1
            || node.scope !== 'source-node-per-run')) throw new Error(`Invalid repeat detector ${node.id}`);
        if (node.type === 'call-chain' && node.chain_id !== circuit.acquisition_chain_id) throw new Error('Repair acquisition reference mismatch');
        if (node.type === 'verify-inventory' && (node.item !== circuit.item || node.required !== 'failure.required')) throw new Error('Repair verification must check the failed requirement');
        for (const target of [node.success_edge_target, node.failure_edge_target]) {
            if (target != null && !byId.has(target)) throw new Error(`Unknown repair target ${target}`);
        }
        if (['repeat-detector', 'call-chain', 'verify-inventory'].includes(node.type)
            && (!node.success_edge_target || !node.failure_edge_target)) throw new Error(`Repair operation ${node.id} needs both outcomes`);
        if (['retry-source', 'suppress-source'].includes(node.type)
            && (node.success_edge_target != null || node.failure_edge_target != null)) throw new Error('Repair return/suppression nodes are terminal');
    }
    // Control graphs may branch, but return to the caller closes the outer loop.
    // Reject internal cycles and require the detector before any acquisition.
    const visited = new Set();
    const walk = (id, active = new Set(), guarded = false, verified = false) => {
        if (active.has(id)) throw new Error(`Internal repair cycle at ${id}`);
        const node = byId.get(id);
        if (node.type === 'call-chain' && !guarded) throw new Error('Repair acquisition must pass a repeat detector');
        if (node.type === 'retry-source' && !verified) throw new Error('Repair return must pass inventory verification');
        visited.add(id);
        const nextActive = new Set(active).add(id);
        if (node.success_edge_target) walk(node.success_edge_target, nextActive,
            guarded || node.type === 'repeat-detector', verified || node.type === 'verify-inventory');
        if (node.failure_edge_target) walk(node.failure_edge_target, nextActive, guarded, verified);
    };
    walk(circuit.entry_node);
    if (visited.size !== byId.size) throw new Error(`Unreachable repair nodes in ${circuit.id}`);
    if (circuit.acquisition_entry) {
        if (circuit.acquisition_entry.id !== circuit.acquisition_chain_id) throw new Error('Stored acquisition ID mismatch');
        sequenceEntries([circuit.acquisition_entry]);
    }
    return circuit;
}

export function makeRepairCircuit({ source, item, acquisition, synthesized, policy }) {
    const id = `material-repair-${createHash('sha256').update(JSON.stringify([source, item])).digest('hex').slice(0, 20)}`;
    return validateRepairCircuit({
        schema: 'native_repair_circuit_v1', id, source, item,
        created_at: new Date().toISOString(), acquisition_chain_id: acquisition.id,
        ...(synthesized ? { acquisition_entry: structuredClone(acquisition) } : {}),
        entry_node: 'repeat_detector',
        nodes: [
            { id: 'repeat_detector', type: 'repeat-detector', label: 'material repair repeat detector',
                max_count: policy.repeat_detector.max_count, scope: 'source-node-per-run',
                success_edge_target: 'acquire', failure_edge_target: 'suppress' },
            { id: 'acquire', type: 'call-chain', label: acquisition.instruction || 'acquire material',
                chain_id: acquisition.id, success_edge_target: 'verify', failure_edge_target: 'suppress' },
            { id: 'verify', type: 'verify-inventory', label: `verify ${item} acquired`,
                item, required: 'failure.required',
                success_edge_target: 'return', failure_edge_target: 'suppress' },
            { id: 'return', type: 'retry-source', label: 'retry failed node', success_edge_target: null },
            { id: 'suppress', type: 'suppress-source', label: 'suppress failed node', success_edge_target: null },
        ],
    });
}

export class RepairMemoryStore {
    constructor(rootDir, agentName = 'andy') {
        this.directory = path.join(rootDir, 'bots', agentName, 'memories');
        this.circuitDirectory = path.join(this.directory, 'material-repairs');
    }
    async load() {
        let policy;
        try { policy = JSON.parse(await readFile(path.join(this.directory, 'material-repair-policy.json'), 'utf8')); }
        catch (error) { if (error.code !== 'ENOENT') throw error; policy = JSON.parse(await readFile(shippedPolicy, 'utf8')); }
        validateRepairPolicy(policy);
        let files;
        try { files = (await readdir(this.circuitDirectory)).filter(name => name.endsWith('.json')).sort(); }
        catch (error) { if (error.code !== 'ENOENT') throw error; files = []; }
        const circuits = [];
        const ids = new Set();
        for (const file of files) {
            const circuit = validateRepairCircuit(JSON.parse(await readFile(path.join(this.circuitDirectory, file), 'utf8')));
            if (ids.has(circuit.id)) throw new Error(`Duplicate repair memory ${circuit.id}`);
            ids.add(circuit.id);
            circuits.push(circuit);
        }
        return { policy, circuits };
    }
    async remember(candidate) {
        validateRepairCircuit(candidate);
        const previous = queues.get(this.directory) || Promise.resolve();
        const operation = previous.catch(() => {}).then(async () => {
            const memory = await this.load();
            const existing = memory.circuits.find(circuit => circuit.id === candidate.id);
            if (existing) return existing;
            await mkdir(this.circuitDirectory, { recursive: true });
            try {
                await writeFile(path.join(this.directory, 'material-repair-policy.json'), `${JSON.stringify(memory.policy, null, 2)}\n`, { flag: 'wx' });
            } catch (error) { if (error.code !== 'EEXIST') throw error; }
            await this.#write(path.join(this.circuitDirectory, `${candidate.id}.json`), candidate);
            return candidate;
        });
        queues.set(this.directory, operation);
        try { return await operation; }
        finally { if (queues.get(this.directory) === operation) queues.delete(this.directory); }
    }
    async #write(file, document) {
        const temp = `${file}.${randomUUID()}.tmp`;
        await writeFile(temp, `${JSON.stringify(document, null, 2)}\n`, { flag: 'wx' });
        await rename(temp, file);
    }
}

// Execute stored control nodes. The graph owns the limit, call and return links;
// native handlers implement the individual operations, just like command nodes.
export async function executeRepairCircuit(circuit, { counters, required, stateCount, acquire, verify, onNode, signal }) {
    validateRepairCircuit(circuit);
    const byId = new Map(circuit.nodes.map(node => [node.id, node]));
    const scope = repairSourceKey(circuit.source);
    let reason = '';
    for (let node = byId.get(circuit.entry_node); node;) {
        signal?.throwIfAborted();
        if (node.type !== 'repeat-detector') onNode?.(node, { count: counters.get(scope) || 0, reason });
        let ok = true;
        switch (node.type) {
            case 'repeat-detector': {
                const count = (counters.get(scope) || 0) + 1;
                counters.set(scope, count);
                ok = count <= node.max_count;
                if (!ok) reason = `material repair repeat limit exceeded: ${count} > ${node.max_count}`;
                onNode?.(node, { count, reason });
                break;
            }
            case 'call-chain': {
                const result = await acquire(node.chain_id);
                ok = result.ok;
                if (!ok) reason = result.reason || 'material acquisition failed';
                break;
            }
            case 'verify-inventory': {
                const state = await verify();
                const observed = stateCount(state, node.item);
                ok = observed >= required;
                if (!ok) reason = `material repair did not obtain ${circuit.item} x${required}; observed=${observed}`;
                break;
            }
            case 'retry-source': return { repaired: true };
            case 'suppress-source': return { repaired: false, suppressed: true, reason };
        }
        node = byId.get(ok ? node.success_edge_target : node.failure_edge_target);
    }
    return { repaired: false, reason: 'repair circuit ended without returning to its source' };
}
