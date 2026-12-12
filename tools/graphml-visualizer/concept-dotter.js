import { OPPOSITE } from '../../src/native/blob_graph.js';

const MAX_NODES = 4;
const MATCH_TYPES = ['relation', 'attributed'];
const DISTANCES = ['touching', 'close'];
const ORIENTATIONS = ['horizontal', 'vertical', 'mixed', 'undetermined'];
const SIZE_BANDS = ['1', '2–4', '5–8', '9+'];
const DIMENSIONS = ['height', 'width', 'length'];
const NODE_ATTRIBUTES = ['blockId', 'orientation', ...DIMENSIONS];

function validateNodeAttributes(input, nodes, matchType) {
  if (input == null) return new Map();
  if (typeof input !== 'object' || Array.isArray(input)) throw new Error('Enter attributes by node ID.');
  const attributes = new Map();
  for (const [node, fields] of Object.entries(input)) {
    if (!nodes.includes(node) || !fields || typeof fields !== 'object' || Array.isArray(fields)
        || Object.keys(fields).some(field => !NODE_ATTRIBUTES.includes(field))) {
      throw new Error('Enter supported attributes for a node in the graphlet.');
    }
    const { blockId, orientation, ...sizeBands } = fields;
    if (blockId != null && (typeof blockId !== 'string' || blockId.length > 128
        || !/^(?:[a-z0-9_.-]+:)?[a-z0-9_./-]+$/.test(blockId))) {
      throw new Error(`Node ${node} needs a valid block ID, such as oak_log.`);
    }
    if ((orientation != null && !ORIENTATIONS.includes(orientation))
        || Object.values(sizeBands).some(band => band != null && !SIZE_BANDS.includes(band))) {
      throw new Error(`Choose a valid orientation or size band for node ${node}.`);
    }
    const bands = Object.entries(sizeBands).filter(([, value]) => value != null);
    if (matchType === 'relation' && (orientation != null || bands.length)) {
      throw new Error('Choose Material and shape to match orientation or size.');
    }
    if (blockId != null || orientation != null || bands.length) {
      attributes.set(node, {
        blockId: blockId && (blockId.includes(':') ? blockId : `minecraft:${blockId}`), orientation, bands
      });
    }
  }
  return attributes;
}

export function validateDotterQuery(input) {
  const { matchType, nodes, edges, nodeAttributes } = input ?? {};
  if (!MATCH_TYPES.includes(matchType)) throw new Error('Choose a graph library.');
  if (!Array.isArray(nodes) || nodes.length < 1 || nodes.length > MAX_NODES
      || nodes.some(id => typeof id !== 'string' || !/^[a-z][a-z0-9_-]{0,31}$/i.test(id))
      || new Set(nodes).size !== nodes.length) {
    throw new Error('Enter one to four nodes with unique IDs.');
  }
  const maxEdges = nodes.length * (nodes.length - 1) / 2;
  const minEdges = nodes.length > 1 ? 1 : 0;
  if (!Array.isArray(edges) || edges.length < minEdges || edges.length > maxEdges) {
    throw new Error(nodes.length === 1 ? 'A single-node graph has zero edges.' : `Enter between ${minEdges} and ${maxEdges} edges.`);
  }
  const neighbors = new Map(nodes.map(id => [id, new Set()]));
  for (const edge of edges) {
    const { from, to, direction, distance } = edge ?? {};
    if (from === to || !neighbors.has(from) || !neighbors.has(to)) {
      throw new Error('Connect two different nodes in each edge.');
    }
    if (neighbors.get(from).has(to)) throw new Error('Use one edge per pair of nodes.');
    if ((direction != null && (typeof direction !== 'string' || !Object.hasOwn(OPPOSITE, direction)))
        || (distance != null && !DISTANCES.includes(distance))) {
      throw new Error('Choose a valid direction and distance, or Any.');
    }
    neighbors.get(from).add(to);
    neighbors.get(to).add(from);
  }
  const connected = new Set([nodes[0]]);
  for (const node of connected) {
    for (const neighbor of neighbors.get(node)) connected.add(neighbor);
  }
  if (connected.size !== nodes.length) throw new Error('Connect every node to the graphlet.');
  return { matchType, nodes, edges, nodeAttributes: validateNodeAttributes(nodeAttributes, nodes, matchType) };
}

function matchGraph(query, graph) {
  const size = graph.nodes.length;
  if (size < query.nodes.length || graph.edges.length < query.edges.length) return null;

  const adjacency = graph.nodes.map(() => []);
  for (const [index, { from, to, direction, distance }] of graph.edges.entries()) {
    adjacency[from][to] = { index, direction, distance };
    adjacency[to][from] = { index, direction: OPPOSITE[direction], distance };
  }
  const assignment = new Map();
  const assigned = new Set();
  const exactExamples = (graph.examples ?? []).filter(example => !example.difference);
  const materialConstraints = graph.matchType === 'relation' ? [...query.nodeAttributes] : [];

  function tryAssignment() {
    if (assignment.size === query.nodes.length) {
      const edgeMap = [];
      for (const { from, to, direction, distance } of query.edges) {
        const edge = adjacency[assignment.get(from)][assignment.get(to)];
        if (!edge || (direction != null && direction !== edge.direction)
            || (distance != null && distance !== edge.distance)) return null;
        edgeMap.push(edge.index);
      }
      let example = exactExamples[0];
      if (materialConstraints.length) {
        example = exactExamples.find(({ blockIds }) => materialConstraints.every(
          ([node, { blockId }]) => blockIds?.[assignment.get(node)] === blockId));
        if (!example) return null;
      }
      return { nodeMap: Object.fromEntries(assignment), edgeMap, example };
    }
    const node = query.nodes[assignment.size];
    const attributes = query.nodeAttributes.get(node);
    for (let index = 0; index < size; index++) {
      if (assigned.has(index)) continue;
      if (attributes && graph.matchType === 'attributed') {
        const saved = graph.nodes[index];
        if ((attributes.blockId != null && attributes.blockId !== saved?.blockId)
            || (attributes.orientation != null && attributes.orientation !== saved?.orientation)
            || attributes.bands.some(([axis, band]) => band !== saved?.sizeBands?.[axis])) continue;
      }
      assignment.set(node, index);
      assigned.add(index);
      const mapping = tryAssignment();
      if (mapping) return mapping;
      assignment.delete(node);
      assigned.delete(index);
    }
    return null;
  }
  const mapping = tryAssignment();
  if (!mapping) return null;
  const exact = size === query.nodes.length && graph.edges.length === query.edges.length;
  const { key, matchType, nodes, edges, sampleId } = graph;
  return {
    id: `${matchType}:${key}`, kind: exact ? 'exact' : 'contains',
    graph: { nodes, edges, sampleId }, ...mapping
  };
}

export function findDotterMatches(query, catalogue) {
  const matches = [];
  for (const graph of catalogue) {
    if (graph.matchType !== query.matchType) continue;
    const match = matchGraph(query, graph);
    if (match) matches.push(match);
  }
  return matches.sort((a, b) => Number(b.kind === 'exact') - Number(a.kind === 'exact')
    || a.graph.nodes.length - b.graph.nodes.length || a.graph.edges.length - b.graph.edges.length
    || a.id.localeCompare(b.id));
}
