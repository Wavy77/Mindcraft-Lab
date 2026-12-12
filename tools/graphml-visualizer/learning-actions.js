import { detectBlobs } from '../../src/native/blob_detector.js';
import { buildBlobGraph, isForwardRelation } from '../../src/native/blob_graph.js';
import { observedBoundarySegments } from '../../src/native/blob_world_edges.js';

const axes = ['x', 'y', 'z'];
const coordinate = point => point && axes.map(axis => point[axis]).join(',');
const membership = (nodes, point) => point && nodes.find(node =>
  node.worldCells.some(cell => coordinate(cell) === coordinate(point)));
const faceAxis = { west: 'x', east: 'x', down: 'y', up: 'y', north: 'z', south: 'z' };

export function featureSignature(node) {
  if (!node || !['edge', 'blob', 'block'].includes(node.kind) || typeof node.blockId !== 'string') return null;
  const axesSpanned = axes.filter(axis => Number(node.sizeXYZ?.[axis]) > 1);
  return { kind: node.kind, blockId: node.blockId, axes: axesSpanned.join('') };
}

function graphOf(view) {
  if (!view?.valid) return { nodes: [], edges: [] };
  const graph = buildBlobGraph(detectBlobs(view));
  return {
    yaw: graph.yaw,
    nodes: graph.nodes.map(({ id, blockId, kind, sizeXYZ, worldCells, anchor, bounds, voxelCount }) => ({
      id, blockId, kind, sizeXYZ, worldCells, anchor, bounds, voxelCount,
    })),
    edges: graph.edges.filter(isForwardRelation),
  };
}

function relativeHit(view, hit, support, destination) {
  if (!hit || !view?.eye || !Number.isFinite(view.yaw) || !Number.isFinite(view.pitch)) return null;
  const { x, y, z } = Object.fromEntries(axes.map(axis => [axis, hit[axis] - view.eye[axis]]));
  const yaw = view.yaw * Math.PI / 180, pitch = view.pitch * Math.PI / 180;
  const horizontal = -x * Math.sin(yaw) + z * Math.cos(yaw);
  return {
    distance: Math.hypot(x, y, z),
    right: -x * Math.cos(yaw) - z * Math.sin(yaw),
    up: y * Math.cos(pitch) + horizontal * Math.sin(pitch),
    forward: horizontal * Math.cos(pitch) - y * Math.sin(pitch),
    support_offset: support && Object.fromEntries(axes.map(axis => [axis, destination[axis] - support[axis]])),
  };
}

function hitBoundary(view, target, hit, face) {
  if (!view?.valid || !target || !hit || !faceAxis[face]) return null;
  const segments = [...observedBoundarySegments(view, detectBlobs(view)).values()].filter(edge =>
    edge.axis !== faceAxis[face] && edge.supports.some(support => support.key === coordinate(target))
    && axes.every(axis => axis === edge.axis
      ? hit[axis] >= edge.start[axis] && hit[axis] <= edge.start[axis] + 1
      : Math.abs(hit[axis] - edge.start[axis]) <= .125));
  if (segments.length !== 1) return null;
  const { key: id, kind, axis, start } = segments[0];
  return { id, kind, axis, start };
}

export function bindLearningAction(event) {
  const { before_view: before, after_view: after, ...data } = event.data;
  const valid = ['client_observed', 'server_observed'].includes(data.confirmation);
  const placing = data.action === 'place_block';
  const target = placing ? data.clicked_block : data.result_coord;
  const graph = graphOf(before);
  const found = valid ? membership(graph.nodes, target) : null;
  const component = found && (placing || found.blockId === data.previous_block) ? found : null;
  const resultGraph = valid && placing ? graphOf(after) : null;
  const resultFeature = resultGraph && membership(resultGraph.nodes, data.result_coord);
  const boundary = component ? hitBoundary(before, target, data.hit_point, data.clicked_face) : null;
  return {
    ...event,
    data: {
      ...data,
      relative_hit: relativeHit(before, data.hit_point, data.clicked_block, data.result_coord),
      graph: { id: `${event.session_id}:${event.sequence}:before`, ...graph },
      feature: component ? { id: component.id, role: placing ? 'support' : 'target_removal',
        signature: featureSignature(component), boundary } : null,
      ...(resultFeature?.blockId === data.result_block && { result_graph: resultGraph, result_feature_id: resultFeature.id }),
      association: component ? 'matched' : valid ? 'no_visible_member' : 'unconfirmed',
    },
  };
}
