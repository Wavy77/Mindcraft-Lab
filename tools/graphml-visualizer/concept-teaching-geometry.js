import { buildBlobGraph, isForwardRelation } from '../../src/native/blob_graph.js';
import { describeBlob } from '../../src/native/blob_detector.js';

export const V = {
  minus: (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }),
  squared: ({ x, y, z }) => x * x + y * y + z * z,
  center: ({ x, y, z }) => ({ x: x + .5, y: y + .5, z: z + .5 }),
  key: ({ x, y, z }) => `${x},${y},${z}`,
  valid: point => point && [point.x, point.y, point.z].every(Number.isFinite)
};

const RADIUS = 9;
const MAX_PARTS = 16;
const includes = (node, key) => node.worldCells.some(cell => V.key(cell) === key);

export function focusGraph(blobs, point) {
  const key = V.key(point);
  const root = blobs.find(node => includes(node, key));
  if (!root) return null;
  const local = blobs.flatMap(node => {
    const cells = node.worldCells.filter(cell => V.squared(V.minus(cell, point)) <= RADIUS ** 2);
    if (!cells.length) return [];
    const distance = cells.reduce((best, cell) => Math.min(best, V.squared(V.minus(cell, point))), Infinity);
    return [{ id: node.id, distance, cells, blockId: node.blockId }];
  }).sort((a, b) => a.distance - b.distance).slice(0, MAX_PARTS);
  const graph = buildBlobGraph(local.map(part => ({
    ...describeBlob(part.cells.map(cell => ({ ...cell, block: part.blockId }))), id: part.id
  })), { worldDirections: true });
  const reachable = graph.components.find(ids => ids.includes(root.id)) ?? [root.id];
  const nodes = graph.nodes.filter(node => reachable.includes(node.id))
    .map(({ id, blockId, anchor, bounds, sizeXYZ, voxelCount, orientation, worldCells }) =>
      ({ id, blockId, anchor, bounds, sizeXYZ, voxelCount, orientation, worldCells }));
  const ids = new Set(nodes.map(node => node.id));
  return { nodes, edges: graph.edges.filter(edge => ids.has(edge.to) && ids.has(edge.from) && isForwardRelation(edge)) };
}

export function participant(point, graph) {
  const anchor = V.center(point);
  const cells = graph?.nodes.flatMap(node => node.worldCells) ?? [point];
  const count = cells.length;
  const center = cells.reduce((total, cell) => ({
    x: total.x + (cell.x + .5) / count,
    y: total.y + (cell.y + .5) / count,
    z: total.z + (cell.z + .5) / count
  }), { x: 0, y: 0, z: 0 });
  return {
    anchor, center, near(to) {
      return cells.reduce((best, cell) => {
        const current = V.center(cell);
        return V.squared(V.minus(current, to)) < V.squared(V.minus(best, to)) ? current : best;
      }, anchor);
    }
  };
}
