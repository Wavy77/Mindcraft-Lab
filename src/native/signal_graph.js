import { createHash } from 'node:crypto';

// Runtime observations decorate the graph; they never authorize or modify execution.
export function projectSignalGraph(agentName, observations, nodeMap, edgeMap, insertNode = (map, node) => map.set(node.id, node)) {
    const digest = value => createHash('sha256').update(value).digest('hex').slice(0, 20);
    for (const observation of observations) {
        const { chain_id: chain, source, target, ok } = observation;
        if (!chain || typeof source !== 'string' || typeof target !== 'string') continue;
        const resolve = label => {
            const matches = [...nodeMap.values()].filter(n => [n.label, n.originalLabel, n.name].includes(label));
            const scoped = matches.filter(n => n.chainIds?.includes(chain));
            if (scoped.length === 1) return scoped[0].id;
            const instruction = matches.filter(n => n.type === 'instruction');
            if (!scoped.length && instruction.length === 1) return instruction[0].id;
            // Ambiguous labels must not be connected to an arbitrary executable node.
            const id = `agent:${agentName}:observed:${digest(JSON.stringify([chain, label]))}`;
            if (!nodeMap.has(id)) insertNode(nodeMap, { id, label, originalLabel: label, name: label,
                type: 'memory-unit', runtimeObservation: true, chainIds: [chain], executable: false,
                detail: 'Observed signal endpoint; no unique executable node identity was available.' });
            return id;
        };
        const from = resolve(source), to = resolve(target);
        const id = `observed:${digest(JSON.stringify([chain, from, to, Boolean(ok)]))}`;
        edgeMap.set(id, { id, source: from, target: to, type: ok ? 'success' : 'failure', edgeKind: 'runtime_signal',
            color: ok ? 'green' : 'red', weight: 1, chainIds: [chain],
            label: ok ? 'observed success' : 'observed failure', observed: true,
            reason: observation.reason || '', executable: false });
    }
}
