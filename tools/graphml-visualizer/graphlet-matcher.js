import { attributedLabel } from '../../src/native/blob_motifs.js';

const PARTIAL_CAP = .75;
const MAX_ASSIGNMENTS = 100_000;

function matchesNode(node, filter) {
  return !filter || ((!filter.blockId || filter.blockId === node.blockId)
    && (!filter.orientation || filter.orientation === node.orientation)
    && filter.bands.every(([axis, band]) => node.sizeBands[axis] === band));
}

/** Rank connected pieces of the query. Isolated node evidence requires an explicit attribute. */
export function compileGraphlet(query) {
  const { nodes, edges, nodeAttributes } = query;
  const total = nodes.length + edges.length;
  const pieces = [{ roles: nodes, edges, activation: 1 }];
  for (let mask = 1; mask < 2 ** edges.length - 1; mask++) {
    const selected = edges.filter((_, i) => mask & (1 << i));
    const roles = new Set([selected[0].from]);
    for (const role of roles) {
      for (const { from, to } of selected) {
        if (role === from) roles.add(to);
        if (role === to) roles.add(from);
      }
    }
    if (selected.every(({ from }) => roles.has(from))) {
      pieces.push({ roles: [...roles], edges: selected, activation: Math.min(PARTIAL_CAP, (roles.size + selected.length) / total) });
    }
  }
  if (nodes.length > 1) {
    for (const role of nodes.filter(id => nodeAttributes.has(id))) {
      pieces.push({ roles: [role], edges: [], activation: 1 / total });
    }
  }
  return { nodes, nodeAttributes, pieces: pieces.sort((a, b) => b.activation - a.activation) };
}

export function evaluateGraphlets(graph, rules, { fullMatchRoot, admitRoot, requiredNode, fullOnly = false, excludedNodes, exposeRelations = false } = {}) {
  const byId = new Map(graph.nodes.map(node => [node.id, node]));
  const labels = new Map(graph.nodes.map(node => [node.id, attributedLabel(node)]));
  const adjacency = new Map(graph.nodes.map(node => [node.id, new Map()]));
  for (const edge of graph.edges) {
    if (edge.distance !== 'far') adjacency.get(edge.from).set(edge.to, edge);
  }
  const scores = {};
  for (const [conceptId, query] of rules) {
    let remainingAssignments = MAX_ASSIGNMENTS;
    const excluded = excludedNodes?.get(conceptId);
    const candidates = new Map(query.nodes.map(role => [role,
      [...labels].filter(([id, node]) => !excluded?.has(id) && matchesNode(node, query.nodeAttributes.get(role))
        && (role !== fullMatchRoot || !admitRoot || admitRoot(byId.get(id)))).map(([id]) => id)]));
    let score = { activation: 0, matchedNodes: 0, matchedEdges: 0, evidenceIds: [] };
    for (const piece of query.pieces) {
      if ((fullMatchRoot || fullOnly) && piece.activation !== 1) break;
      if (requiredNode != null && !piece.roles.some(role => candidates.get(role).includes(requiredNode))) continue;
      const assigned = new Map(), used = new Set();
      // Bind the most selective role first, then expand along the connected query edges.
      const remaining = new Set([...piece.roles].sort((a, b) => candidates.get(a).length - candidates.get(b).length));
      const checks = new Map();
      while (remaining.size) {
        const parentEdges = role => piece.edges.filter(edge =>
          edge.from === role && !remaining.has(edge.to) || edge.to === role && !remaining.has(edge.from));
        const roles = [...remaining];
        const role = !checks.size && fullMatchRoot ? fullMatchRoot : roles.find(role => parentEdges(role).length) ?? roles[0];
        checks.set(role, parentEdges(role));
        remaining.delete(role);
      }
      const order = [...checks.keys()];
      function bind(depth) {
        if (depth === order.length) return requiredNode == null || used.has(requiredNode);
        const role = order[depth];
        for (const id of candidates.get(role)) {
          if (--remainingAssignments < 0) return false;
          if (used.has(id)) continue;
          const matches = checks.get(role).every(edge => {
            const from = edge.from === role ? id : assigned.get(edge.from);
            const to = edge.to === role ? id : assigned.get(edge.to);
            const observed = adjacency.get(from).get(to);
            return observed && (edge.direction == null || edge.direction === observed.direction)
              && (edge.distance == null || edge.distance === observed.distance);
          });
          if (!matches) continue;
          assigned.set(role, id);
          used.add(id);
          if (bind(depth + 1)) return true;
          assigned.delete(role);
          used.delete(id);
        }
        return false;
      }
      if (bind(0)) {
        const node = byId.get(assigned.get(fullMatchRoot ?? query.nodes[0]) ?? used.values().next().value);
        score = { activation: piece.activation, matchedNodes: piece.roles.length, matchedEdges: piece.edges.length,
          evidenceIds: [...used], target: { ...node.anchor, block: node.blockId } };
        if (fullMatchRoot) score.assignment = Object.fromEntries(assigned);
        if (exposeRelations) score.relations = piece.edges.map(edge => ({
          from: assigned.get(edge.from), to: assigned.get(edge.to)
        }));
        break;
      }
      if (remainingAssignments < 0) { score = null; break; }
    }
    if (score) scores[conceptId] = score;
  }
  return scores;
}

/** An Is exclusion removes nodes claimed by a complete source structure.
 * Evaluate sources on the original graph so reciprocal rules are order independent.
 */
export function structureExclusions(graph, rules, exclusions, targetId) {
  const byTarget = new Map();
  let labels;
  const claims = new Map();
  for (const { source, target } of exclusions) {
    if (targetId && target !== targetId) continue;
    const sourceRule = rules.get(source), targetRule = rules.get(target);
    if (!sourceRule || !targetRule) continue;
    labels ??= new Map(graph.nodes.map(node => [node.id, attributedLabel(node)]));
    const sourceOnly = new Map([[source, sourceRule]]);
    const sourceClaims = claims.get(source) ?? new Map();
    const excluded = byTarget.get(target) ?? new Set();
    for (const [id, label] of labels) {
      if (!targetRule.nodes.some(role => matchesNode(label, targetRule.nodeAttributes.get(role)))
        || !sourceRule.nodes.some(role => matchesNode(label, sourceRule.nodeAttributes.get(role)))) continue;
      if (!sourceClaims.has(id)) {
        const match = evaluateGraphlets(graph, sourceOnly, { requiredNode: id, fullOnly: true })[source];
        sourceClaims.set(id, match?.activation === 1);
      }
      if (sourceClaims.get(id)) excluded.add(id);
    }
    claims.set(source, sourceClaims);
    byTarget.set(target, excluded);
  }
  return byTarget;
}
