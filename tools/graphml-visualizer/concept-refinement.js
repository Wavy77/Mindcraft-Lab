import { OPPOSITE } from '../../src/native/blob_graph.js';
import { describeObject, fitExemplars } from './concept-exemplars.js';
import { V } from './concept-teaching-geometry.js';
import { evaluateGraphlets } from './graphlet-matcher.js';

const blank = { nodes: [], edges: [] };
const axes = ['x', 'y', 'z'];
const logGap = (a, b) => Math.abs(Math.log1p(a) - Math.log1p(b));
const keyPair = (a, b) => JSON.stringify(a < b ? [a, b] : [b, a]);
export const edgeKey = edge => keyPair(edge.from, edge.to);

export function anchorNode(graph, point) {
  return point && graph.nodes.find(node => node.worldCells.some(cell => V.key(cell) === V.key(point)));
}

function retain(graph, nodes, edges) {
  return {
    nodes: graph.nodes.filter(node => nodes.has(node.id)),
    edges: graph.edges.filter(edge => nodes.has(edge.from) && nodes.has(edge.to) && (!edges || edges.has(edgeKey(edge))))
  };
}

function reachable(graph, root) {
  if (!graph.nodes.some(node => node.id === root)) return blank;
  const ids = new Set([root]);
  let previous = 0;
  while (previous !== ids.size) {
    previous = ids.size;
    for (const edge of graph.edges) {
      if (edge.distance === 'far') continue;
      if (ids.has(edge.from)) ids.add(edge.to);
      if (ids.has(edge.to)) ids.add(edge.from);
    }
  }
  return retain(graph, ids);
}

function selectMarks(example, graph, root) {
  const marks = example.refinement;
  if (!marks) return { graph, nodeReasons: new Map(), edgeReasons: new Map() };
  const ids = new Map(example.graph.nodes.map(node => [node.id, node]));
  const savedEdges = new Map(example.graph.edges.map(edge => [edgeKey(edge), edge]));
  const includes = new Set(marks.include);
  const excludes = new Set(marks.exclude);
  for (const key of marks.includeEdges ?? []) {
    const edge = savedEdges.get(key);
    if (edge) { includes.add(edge.from); includes.add(edge.to); }
  }
  const allowedEdges = new Set(marks.includeEdges);
  const disallowedEdges = new Set(marks.excludeEdges);

  const cellOrigin = new Map([...ids].flatMap(([id, node]) => node.worldCells.map(cell => [V.key(cell), id])));
  const origin = new Map(graph.nodes.map(node => {
    if (graph === example.graph) return [node.id, node.id];
    const votes = new Map();
    for (const cell of node.worldCells) {
      const id = cellOrigin.get(V.key(cell));
      if (id) votes.set(id, (votes.get(id) ?? 0) + 1);
    }
    return [node.id, [...votes].sort((a, b) => b[1] - a[1])[0]?.[0]];
  }));

  const nodeReasons = new Map(), edgeReasons = new Map();
  for (const [id, source] of origin) {
    if (id === root) continue;
    if (excludes.has(source)) nodeReasons.set(id, 'Excluded in this scan');
    else if (includes.size && !includes.has(source)) nodeReasons.set(id, 'Outside this scan’s included nodes');
  }
  for (const edge of graph.edges) {
    const source = keyPair(origin.get(edge.from), origin.get(edge.to));
    if (disallowedEdges.has(source)) edgeReasons.set(edgeKey(edge), 'Excluded in this scan');
    else if (allowedEdges.size && !allowedEdges.has(source)) edgeReasons.set(edgeKey(edge), 'Outside this scan’s included edges');
  }
  return { graph: retain(graph, new Set(graph.nodes.filter(node => !nodeReasons.has(node.id)).map(node => node.id)),
    new Set(graph.edges.map(edgeKey).filter(id => !edgeReasons.has(id)))), nodeReasons, edgeReasons };
}

function structureMatch(graph, root, structure) {
  if (!structure || !graph.nodes.length) return { graph, match: null };
  const reverse = graph.edges.map(edge => ({ ...edge, from: edge.to, to: edge.from, direction: OPPOSITE[edge.direction] }));
  const match = evaluateGraphlets({ ...graph, edges: [...graph.edges, ...reverse] }, new Map([['structure', structure]]),
    { requiredNode: root, exposeRelations: true }).structure;
  return {
    graph: match?.activation ? retain(graph, new Set(match.evidenceIds), new Set(match.relations.map(edgeKey))) : blank,
    match
  };
}

/** Produce one graph for scoring. Remove links when either endpoint is removed. */
export function evaluationGraph(observed, root, { example, excluded = new Set(), structure, localized } = {}) {
  const manual = example ? selectMarks(example, observed, root)
    : { graph: observed, nodeReasons: new Map(), edgeReasons: new Map() };
  const { nodeReasons, edgeReasons } = manual;
  for (const id of excluded) if (!nodeReasons.has(id)) nodeReasons.set(id, 'Removed by a concept exclusion');
  if (localized) for (const node of manual.graph.nodes) {
    if (!localized.has(node.id) && !nodeReasons.has(node.id)) nodeReasons.set(node.id, 'Outside the localized exemplar');
  }
  const surviving = retain(manual.graph, new Set(manual.graph.nodes.map(node => node.id).filter(id => !nodeReasons.has(id))));
  const connected = reachable(surviving, root);
  const { graph, match } = structureMatch(connected, root, structure);
  const usedNodes = new Set(graph.nodes.map(node => node.id));
  const usedEdges = new Set(graph.edges.map(edgeKey));
  const connectedNodes = new Set(connected.nodes.map(node => node.id));
  const connectedEdges = new Set(connected.edges.map(edgeKey));
  return {
    graph, match,
    parts: observed.nodes.map(node => ({
      id: node.id, block: node.blockId, anchor: node.anchor, used: usedNodes.has(node.id),
      reason: nodeReasons.get(node.id) ?? (!connectedNodes.has(node.id) ? 'Disconnected from the anchor'
        : !usedNodes.has(node.id) ? 'Outside the structured match' : undefined)
    })),
    edges: observed.edges.map(edge => ({
      ...edge, id: edgeKey(edge), used: usedEdges.has(edgeKey(edge)),
      reason: edgeReasons.get(edgeKey(edge)) ?? (nodeReasons.get(edge.from) ?? nodeReasons.get(edge.to))
        ?? (!connectedEdges.has(edgeKey(edge)) ? 'Disconnected from the anchor'
          : !usedEdges.has(edgeKey(edge)) ? 'Outside the structured match' : undefined)
    }))
  };
}

function appearance(a, b) {
  if (a.blockId !== b.blockId) return Infinity;
  return .18 * axes.reduce((sum, axis) => sum + logGap(a.sizeXYZ[axis], b.sizeXYZ[axis]), 0)
    + .15 * logGap(a.voxelCount, b.voxelCount)
    + (a.orientation !== b.orientation && a.voxelCount > 1 && b.voxelCount > 1 ? .16 : 0);
}

const emptyScore = { activation: 0, uncertainty: 1, examples: [], matchedNodes: 0, matchedEdges: 0, evidenceIds: [] };

export function fitObjectRefinement(examples, structure, exclusionsFor) {
  const transformed = examples.flatMap(example => {
    function mask(graph) {
      const anchor = anchorNode(graph, example.point);
      return anchor && evaluationGraph(graph, anchor.id, { example, structure, excluded: exclusionsFor?.(graph) }).graph;
    }
    const graph = mask(example.graph);
    if (!graph?.nodes.length) return [];
    return [{ ...example, graph, views: example.views?.map(mask).filter(view => view?.nodes.length) }];
  });
  const infer = transformed.some(example => example.applies) ? fitExemplars('is', transformed) : null;
  const templates = transformed.filter(example => example.applies).map(example => example.graph.nodes);
  const refined = examples.some(example => example.refinement?.include.length || example.refinement?.exclude.length
    || example.refinement?.includeEdges?.length || example.refinement?.excludeEdges?.length);

  function evaluate({ graph, match }) {
    if (!graph.nodes.length) return emptyScore;
    const shape = match?.activation ?? 1;
    if (!infer && examples.length) return emptyScore;
    const score = infer ? infer(describeObject(graph), { partial: true }) : { activation: 1, uncertainty: 0, examples: [] };
    return { ...score, activation: score.activation * shape,
      matchedNodes: graph.nodes.length, matchedEdges: graph.edges.length, evidenceIds: graph.nodes.map(node => node.id) };
  }

  function localize(observed, root, excluded) {
    const prepared = evaluationGraph(observed, root, { structure, excluded });
    if (structure || !prepared.graph.nodes.length) return { ...evaluate(prepared), parts: prepared.parts, edges: prepared.edges };
    let best = emptyScore, localized = new Set();
    const seen = new Set();
    for (const template of templates) {
      const ids = new Set(prepared.graph.nodes.filter(node => template.some(part => appearance(node, part) <= .9)).map(node => node.id));
      if (!ids.has(root)) continue;
      const graph = reachable(retain(prepared.graph, ids), root);
      const key = JSON.stringify(graph.nodes.map(node => node.id));
      if (seen.has(key)) continue;
      seen.add(key);
      const score = evaluate({ graph });
      if (score.activation * (1 - score.uncertainty) > best.activation * (1 - best.uncertainty)) {
        best = score;
        localized = ids;
      }
    }
    const projection = evaluationGraph(observed, root, { excluded, localized });
    return { ...best, parts: projection.parts, edges: projection.edges };
  }

  return {
    refined, structured: Boolean(structure), samples: transformed.length,
    score(graph, root, excluded, example) {
      const prepared = evaluationGraph(graph, root, { structure, excluded, example });
      return { ...evaluate(prepared), parts: prepared.parts, edges: prepared.edges };
    },
    localize
  };
}

/** Source matches use the same unexcluded models, so chained rules do not depend on evaluation order. */
export function applyLocalExclusions(rules, candidates, sources) {
  const claimed = new Map();
  const byTarget = new Map();
  for (const { source, target } of rules) {
    const model = sources.get(source);
    if (!model) continue;
    if (!claimed.has(source)) {
      const ids = new Set();
      for (const { graph, root } of candidates) {
        const score = model.localize(graph, root);
        if (score.activation * (1 - score.uncertainty) >= .38) {
          for (const id of score.evidenceIds) ids.add(id);
        }
      }
      claimed.set(source, ids);
    }
    const excluded = byTarget.get(target) ?? new Set();
    for (const id of claimed.get(source)) excluded.add(id);
    byTarget.set(target, excluded);
  }
  return byTarget;
}
