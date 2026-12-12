import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { graphletWiringPath } from '../../tools/graphml-visualizer/graphlet-wiring.js';
import { connectedBlobMembers, describeBlob } from './blob_detector.js';
import { buildBlobGraph } from './blob_graph.js';
import { validateDotterQuery } from '../../tools/graphml-visualizer/concept-dotter.js';
import { compileGraphlet, evaluateGraphlets, structureExclusions } from '../../tools/graphml-visualizer/graphlet-matcher.js';

export async function startTreeGraphLive(signal, onDisconnect) {
    const origin = 'http://127.0.0.1:8766';
    const session = new AbortController();
    const abort = () => session.abort(signal?.reason);
    signal?.throwIfAborted();
    signal?.addEventListener('abort', abort, { once: true });
    const stop = () => {
        signal?.removeEventListener('abort', abort);
        session.abort();
    };
    const deadline = setTimeout(stop, 2500);
    try {
        const response = await fetch(origin + '/api/autoporting/live', {
            method: 'POST',
            headers: { Origin: origin, 'Content-Type': 'application/json' },
            signal: session.signal,
        });
        if (!response.ok || !response.headers.get('content-type')?.startsWith('text/event-stream')) {
            throw new Error(`Unexpected visualizer response (${response.status})`);
        }
        // Keep the analyzer's lease tied to this connection, including on process exit.
        void response.text().catch(() => {}).then(() => {
            if (!session.signal.aborted) {
                onDisconnect(Object.assign(new Error('Autoporting Live analysis disconnected.'), {
                    code: 'TREE_GRAPH_LIVE_DISCONNECTED',
                }));
            }
        });
        return stop;
    } catch (error) {
        stop();
        signal?.throwIfAborted();
        throw new Error('Open the updated Andy visualizer on port 8766 to use TREE graph search.', { cause: error });
    } finally {
        clearTimeout(deadline);
    }
}

export async function loadTreeGraph(rootDir, agentName) {
    const file = graphletWiringPath(rootDir, agentName);
    const [wiring, teaching] = await Promise.all([file, path.join(path.dirname(file), 'concept-teaching.json')]
        .map(filename => readFile(filename, 'utf8').then(JSON.parse).catch(error => {
            if (error.code !== 'ENOENT') throw error;
        })));
    if (!wiring?.rules?.TREE) throw new Error('Save a TREE graph in Is · Structure Dotting before using graph search.');
    const tree = prepareTreeGraph(wiring.rules.TREE);
    const rules = new Map([['TREE', tree.compiled]]);
    const exclusions = (teaching?.rules ?? []).filter(({ source, target }) => target === 'TREE' && wiring.rules[source]);
    for (const { source } of exclusions) {
        rules.set(source, compileGraphlet(validateDotterQuery(wiring.rules[source])));
    }
    return { ...tree, rules, exclusions };
}

export function prepareTreeGraph(definition) {
    const query = validateDotterQuery(definition);
    const materials = query.nodes.map(role => query.nodeAttributes.get(role)?.blockId);
    if (materials.some(block => !block)) {
        throw new Error('Set a block material for every node of the TREE graph in Structure Dotting.');
    }
    return { query, compiled: compileGraphlet(query), materials: [...new Set(materials)] };
}

export function matchTreeGraph({ query, compiled, rules = new Map([['TREE', compiled]]), exclusions = [] },
    { origin, materials, cells, truncated, visible_root: visibleRoot, rejected_roots: rejectedRoots = [] }) {
    if (truncated) throw new Error('TREE graph scan exceeded its block budget.');
    const logRoles = query.nodes.filter(role => materials.some(({ id, log }) =>
        log && id === query.nodeAttributes.get(role).blockId));
    if (!logRoles.length) throw new Error('The TREE graph needs a log material for its root.');
    const blocks = new Map(cells.map(([x, y, z, material]) =>
        [`${x},${y},${z}`, { x, y, z, block: materials[material].id }]));
    const blobs = connectedBlobMembers(blocks).map(members => describeBlob(members));
    if (blobs.length > 1024) throw new Error('TREE graph scan exceeded its blob budget.');
    const distance = ({ x, y, z }) => (x - origin.x) ** 2 + (y - origin.y) ** 2 + (z - origin.z) ** 2;
    const graph = buildBlobGraph(blobs, { worldDirections: true });
    graph.nodes.sort((a, b) => distance(a.anchor) - distance(b.anchor));
    const rootRole = logRoles[0];
    const excludedNodes = structureExclusions(graph, rules, exclusions, 'TREE');
    const match = evaluateGraphlets(graph, new Map([['TREE', compiled]]), {
        excludedNodes, fullMatchRoot: rootRole,
        admitRoot: node => (!visibleRoot || node.worldCells.some(cell => samePosition(cell, visibleRoot)))
            && !rejectedRoots.some(root => node.worldCells.some(cell => samePosition(cell, root))),
    }).TREE;
    if (!match?.assignment) return null;

    const nodes = new Map(graph.nodes.map(node => [node.id, node]));
    const root = nodes.get(match.assignment[rootRole]).anchor;
    const matchedNodes = query.nodes.map(role => {
        const { id, blockId, anchor, bounds, voxelCount } = nodes.get(match.assignment[role]);
        return { role, id, blockId, anchor, bounds, voxelCount };
    });
    const matchedEdges = query.edges.map(({ from, to }) => {
        const edge = graph.edges.find(e => e.from === match.assignment[from] && e.to === match.assignment[to]);
        return { ...edge, from, to };
    });
    const logs = logRoles.flatMap(role => nodes.get(match.assignment[role]).worldCells)
        .sort((a, b) => a.y - b.y || distance(a) - distance(b)).slice(0, 256);
    const support = query.nodes.flatMap(role => nodes.get(match.assignment[role]).worldCells);
    // Bound the BODY telemetry for large matches, keeping samples throughout the graph.
    const stride = Math.max(1, Math.ceil(support.length / 512));
    const arrival_cells = support.filter((_, index) => index % stride === 0).map(({ x, y, z }) => [x, y, z]);
    return { root, nodes: matchedNodes, edges: matchedEdges, logs, arrival_cells };
}

function samePosition(a, b) {
    return a.x === b.x && a.y === b.y && a.z === b.z;
}
