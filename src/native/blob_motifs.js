import { blobDirection, OPPOSITE } from './blob_graph.js';

const MAX_NODES = 4;
const DEFAULT_BUDGET = 2000;

function orderings(indices) {
    if (indices.length === 0) return [[]];
    return indices.flatMap((index, i) => orderings(indices.filter((_, j) => j !== i)).map(tail => [index, ...tail]));
}

const ORDERS = Array.from({ length: MAX_NODES + 1 }, (_, size) =>
    orderings(Array.from({ length: size }, (_, i) => i)));

function sizeBand(size) {
    if (size === 1) return '1';
    if (size <= 4) return '2–4';
    return size <= 8 ? '5–8' : '9+';
}

export function attributedLabel(node) {
    const { x, y, z } = node.sizeXYZ;
    return { blockId: node.blockId, orientation: node.orientation,
        sizeBands: { height: sizeBand(y), width: sizeBand(Math.min(x, z)), length: sizeBand(Math.max(x, z)) } };
}

function foregroundGraph(graph) {
    const nodes = graph.nodes.filter(node => !node.context).sort((a, b) => a.id.localeCompare(b.id));
    const byId = new Map(nodes.map((node, i) => [node.id, i]));
    const neighbors = nodes.map(() => new Map());
    for (const edge of graph.edges) {
        const fromIndex = byId.get(edge.from);
        const toIndex = byId.get(edge.to);
        if (fromIndex === undefined || toIndex === undefined || edge.distance === 'far') continue;
        const { from, to } = edge.cells;
        const direction = blobDirection({ dx: to.x - from.x, dy: to.y - from.y, dz: to.z - from.z });
        neighbors[fromIndex].set(toIndex, { direction, distance: edge.distance });
    }
    return { nodes, neighbors };
}

function* extensions(set, neighbors) {
    const adjacent = new Set(set.flatMap(i => [...neighbors[i].keys()]));
    for (const neighbor of [...adjacent].sort((a, b) => a - b)) {
        if (!set.includes(neighbor)) yield [...set, neighbor].sort((a, b) => a - b);
    }
}

function connectedSets(neighbors, budget) {
    let level = neighbors.map((_, i) => [i]);
    const sets = [];
    let truncated = false;
    for (let size = 2; size <= MAX_NODES && level.length; size++) {
        const next = new Map();
        // Carry forward unused capacity and reserve room for bigger sets on dense graphs.
        const limit = Math.ceil(budget * (size - 1) / (MAX_NODES - 1));
        let pending = level.map(set => extensions(set, neighbors));
        grow: while (pending.length) {
            const unfinished = [];
            for (const iterator of pending) {
                let candidate = iterator.next();
                while (!candidate.done && next.has(candidate.value.join(','))) candidate = iterator.next();
                if (candidate.done) continue;
                if (sets.length === limit) {
                    truncated = true;
                    break grow;
                }
                next.set(candidate.value.join(','), candidate.value);
                sets.push(candidate.value);
                unfinished.push(iterator);
            }
            pending = unfinished;
        }
        level = [...next.values()];
    }
    return { sets, truncated };
}

const flipDistance = distance => distance === 'close' ? 'touching' : 'close';

function canonicalForm(labels, adjacency, topologyFirst = false) {
    let best;
    for (const order of ORDERS[labels.length]) {
        const edges = [];
        for (let i = 0; i < order.length; i++) {
            for (let j = i + 1; j < order.length; j++) {
                const edge = adjacency[order[i]][order[j]];
                edges.push(edge ? `${edge.direction}/${edge.distance}` : null);
            }
        }
        const orderedLabels = order.map(i => labels[i]);
        const key = JSON.stringify(topologyFirst ? [edges, orderedLabels] : [orderedLabels, edges]);
        if (!best || key < best.key) best = { key, order };
    }
    return best;
}

/** Bind observed node attributes and the actual edge labels to a recurring graphlet. */
export function bindGraphletOccurrence(pattern, { nodeIds, difference }, labels) {
    const adjacency = labels.map(() => Array(labels.length).fill(null));
    for (const { from, to, direction, distance } of pattern.edges) {
        const observedDistance = nodeIds[from] === difference?.from && nodeIds[to] === difference?.to
            ? difference.observedDistance : distance;
        adjacency[from][to] = { direction, distance: observedDistance };
        adjacency[to][from] = { direction: OPPOSITE[direction], distance: observedDistance };
    }
    const { key, order } = canonicalForm(labels, adjacency, true);
    const edges = [];
    for (let from = 0; from < order.length; from++) {
        for (let to = from + 1; to < order.length; to++) {
            const edge = adjacency[order[from]][order[to]];
            if (edge) edges.push({ from, to, ...edge });
        }
    }
    return { key, nodes: order.map(i => labels[i]), edges, nodeIds: order.map(i => nodeIds[i]) };
}

function recordOccurrence(buckets, labels, adjacency, nodeIds) {
    const { key, order } = canonicalForm(labels, adjacency);
    let bucket = buckets.get(key);
    if (!bucket) {
        const ordered = order.map(i => order.map(j => adjacency[i][j]));
        const edges = [];
        for (let from = 0; from < ordered.length; from++) {
            for (let to = from + 1; to < ordered.length; to++) {
                if (ordered[from][to]) edges.push({ from, to, ...ordered[from][to] });
            }
        }
        bucket = { key, nodes: order.map(i => labels[i]), adjacency: ordered, edges, exact: [], near: new Map() };
        buckets.set(key, bucket);
    }
    bucket.exact.push({ nodeIds: order.map(i => nodeIds[i]), difference: null });
}

function disjointSupport(occurrences) {
    const used = new Set();
    let count = 0;
    for (const { nodeIds } of occurrences) {
        if (nodeIds.some(id => used.has(id))) continue;
        for (const id of nodeIds) used.add(id);
        count++;
    }
    // Greedy packing gives a lower bound. Check all pairs if the first pick hid a repeat.
    if (count === 1 && occurrences.length > 2) {
        for (let i = 1; i < occurrences.length; i++) {
            for (let j = i + 1; j < occurrences.length; j++) {
                const a = occurrences[i].nodeIds;
                const b = occurrences[j].nodeIds;
                if (!a.some(id => b.includes(id))) return 2;
            }
        }
    }
    return count;
}

function addNearMatches(bucket, ranked, ranks) {
    for (const edge of bucket.edges) {
        const observedDistance = flipDistance(edge.distance);
        const adjacency = bucket.adjacency.map(row => [...row]);
        adjacency[edge.from][edge.to] = { ...adjacency[edge.from][edge.to], distance: observedDistance };
        adjacency[edge.to][edge.from] = { ...adjacency[edge.to][edge.from], distance: observedDistance };
        const { key, order } = canonicalForm(bucket.nodes, adjacency);
        const rank = ranks.get(key);
        // Only extend the stronger exact bucket. Compare against its exact pattern every time.
        if (rank === undefined || rank <= ranks.get(bucket.key)) continue;
        for (const occurrence of ranked[rank].exact) {
            const nodeIds = [];
            order.forEach((role, i) => { nodeIds[role] = occurrence.nodeIds[i]; });
            const identity = [...nodeIds].sort().join('\0');
            if (!bucket.near.has(identity)) {
                bucket.near.set(identity, { nodeIds, difference: { from: nodeIds[edge.from], to: nodeIds[edge.to],
                    expectedDistance: edge.distance, observedDistance } });
            }
        }
    }
}

function repeatedPatterns(buckets, allowNearMatches) {
    const ranked = [...buckets.values()];
    for (const bucket of ranked) bucket.exactSupport = disjointSupport(bucket.exact);
    ranked.sort((a, b) => b.exactSupport - a.exactSupport || b.exact.length - a.exact.length || a.key.localeCompare(b.key));
    if (allowNearMatches) {
        const ranks = new Map(ranked.map((bucket, i) => [bucket.key, i]));
        for (const bucket of ranked) addNearMatches(bucket, ranked, ranks);
    }
    const patterns = [];
    for (const { key, nodes, edges, exactSupport, exact, near } of ranked) {
        const occurrences = [...exact, ...near.values()];
        const support = Math.max(exactSupport, disjointSupport(occurrences));
        if (support >= 2) patterns.push({ key, nodes, edges, support, exactSupport, occurrences });
    }
    return patterns.sort((a, b) => b.support - a.support || b.exactSupport - a.exactSupport
        || b.nodes.length - a.nodes.length || a.key.localeCompare(b.key));
}

/** Mine small recurring connected patterns from one buildBlobGraph result. */
export function mineBlobMotifs(graph, { maxCandidates = DEFAULT_BUDGET, allowNearMatches = true } = {}) {
    if (!Number.isSafeInteger(maxCandidates) || maxCandidates < 0) throw new RangeError('Invalid motif candidate budget');
    const { nodes, neighbors } = foregroundGraph(graph);
    const { sets, truncated } = connectedSets(neighbors, maxCandidates);
    const relational = new Map();
    const attributed = new Map();
    const labels = nodes.map(attributedLabel);
    for (const set of sets) {
        const adjacency = set.map(i => set.map(j => neighbors[i].get(j) ?? null));
        const nodeIds = set.map(i => nodes[i].id);
        recordOccurrence(relational, set.map(() => null), adjacency, nodeIds);
        recordOccurrence(attributed, set.map(i => labels[i]), adjacency, nodeIds);
    }
    return { relationPatterns: repeatedPatterns(relational, allowNearMatches),
        attributedPatterns: repeatedPatterns(attributed, allowNearMatches), candidatesExamined: sets.length, truncated };
}
