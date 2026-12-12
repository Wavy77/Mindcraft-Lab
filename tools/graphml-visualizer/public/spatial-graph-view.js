import { blobHighlightCommand, patchHighlightCommand } from './blob-highlight-command.js';

const AXES = ['x', 'y', 'z'];
const ANGLE = Math.PI / 6;
const COS = Math.cos(ANGLE);
const SIN = Math.sin(ANGLE);
const PADDING = 48;
const NODE_RADIUS = 7;
const SVG_NS = 'http://www.w3.org/2000/svg';

function svg(tag, attributes = {}, text) {
  const element = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  if (text !== undefined) element.textContent = text;
  return element;
}

function offset(point, direction, distance) {
  return Object.fromEntries(AXES.map(axis => [axis, point[axis] + direction[axis] * distance]));
}

function blockCenter(point) {
  return offset(point, { x: 1, y: 1, z: 1 }, .5);
}

export function worldProjection(yaw = 0, origin = { x: 0, y: 0, z: 0 }) {
  const sin = Math.sin(yaw * Math.PI / 180);
  const cos = Math.cos(yaw * Math.PI / 180);
  return ({ x, y, z }) => {
    const dx = x - origin.x, dz = z - origin.z;
    const right = -dx * cos - dz * sin;
    const front = -dx * sin + dz * cos;
    return { x: right * COS + front * SIN, y: -(y - origin.y) * COS + (right * SIN - front * COS) * SIN };
  };
}

function shapePoints(node) {
  const { preview, bounds } = node;
  if (preview?.shape === 'line') return [preview.anchor, offset(preview.anchor, preview.direction, preview.size)];
  if (preview?.shape === 'ring') {
    const [u, v] = preview.plane;
    return Array.from({ length: 40 }, (_, i) => {
      const angle = i / 40 * 2 * Math.PI;
      return { ...preview.anchor, [u]: preview.anchor[u] + preview.size * Math.cos(angle),
        [v]: preview.anchor[v] + preview.size * Math.sin(angle) };
    });
  }
  const { min, max } = bounds;
  // Bottom face first, then the matching top corners. Include each block's full volume.
  return [min.y, max.y + 1].flatMap(y =>
    [[min.x, min.z], [max.x + 1, min.z], [max.x + 1, max.z + 1], [min.x, max.z + 1]].map(([x, z]) => ({ x, y, z })));
}

function coordinates(points) {
  return points.map(({ x, y }) => `${x},${y}`).join(' ');
}

function line(a, b, attributes = {}) {
  return svg('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y, ...attributes });
}

function extent(points) {
  const xs = points.map(p => p.x), ys = points.map(p => p.y);
  return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
}

function topologyPositions(nodes, width, height, screen) {
  const ids = [...nodes.keys()];
  const halfWidth = width / 2 - PADDING;
  const halfHeight = height / 2 - PADDING;
  if (ids.length === 1) return new Map([[ids[0], screen({ x: 0, y: 0 })]]);
  if (ids.length <= 20) {
    const radiusX = Math.min(halfWidth, halfHeight * 1.65);
    return new Map(ids.map((id, i) => {
      const angle = (i / ids.length - (ids.length === 2 ? 0 : .25)) * 2 * Math.PI;
      return [id, screen({ x: radiusX * Math.cos(angle), y: halfHeight * Math.sin(angle) })];
    }));
  }
  const columns = Math.ceil(Math.sqrt(ids.length * halfWidth / halfHeight));
  const rows = Math.ceil(ids.length / columns);
  return new Map(ids.map((id, i) => {
    const row = Math.floor(i / columns), column = i % columns;
    return [id, screen({ x: ((column + .5) / columns * 2 - 1) * halfWidth,
      y: ((row + .5) / rows * 2 - 1) * halfHeight })];
  }));
}

function topologyEndpoints(from, to) {
  const dx = to.x - from.x, dy = to.y - from.y;
  const length = Math.hypot(dx, dy);
  const inset = Math.min(NODE_RADIUS + 2, length / 3) / length;
  return [{ x: from.x + dx * inset, y: from.y + dy * inset },
    { x: to.x - dx * inset, y: to.y - dy * inset }];
}

function projectedLayout(result, width, height, screen) {
  const { blobs, gridPatches, worldGraph, patchGraph } = result;
  // Both graph sources share the frame, so switching preserves the spatial scale.
  const project = worldProjection(worldGraph.yaw, blobs[0]?.anchor ?? gridPatches[0].preview.anchor);
  const shapes = new Map([...blobs, ...gridPatches].map(node => [node.id, shapePoints(node).map(project)]));
  const witnesses = edge => [project(blockCenter(edge.cells.from)), project(blockCenter(edge.cells.to))];
  const bounds = extent([...shapes.values()].flat().concat([...worldGraph.edges, ...patchGraph.edges].flatMap(witnesses)));
  const scale = Math.min(72,
    (width - 2 * PADDING) / Math.max(1, bounds.right - bounds.left),
    (height - 2 * PADDING) / Math.max(1, bounds.bottom - bounds.top));
  const place = p => screen({ x: (p.x - (bounds.left + bounds.right) / 2) * scale,
    y: (p.y - (bounds.top + bounds.bottom) / 2) * scale });
  return { points: id => shapes.get(id).map(place), endpoints: edge => witnesses(edge).map(place) };
}

function materialName(id) {
  return id.replace(/^minecraft:/, '').replaceAll('_', ' ');
}

function materialColor(id) {
  if (id.includes('leaves')) return '#89df9c';
  if (id.includes('grass')) return '#bed67b';
  if (/log|wood|stem/.test(id)) return '#e9ae79';
  if (/water|ice/.test(id)) return '#7ecdf4';
  return '#c5bfdf';
}

const linkKey = edge => `${edge.from}>${edge.to}`;
const pointText = p => AXES.map(axis => Number(p[axis].toFixed(2))).join(', ');
const patchIdentity = node => `${node.blockId}@${AXES.map(axis => Math.floor(node.preview.anchor[axis])).join(',')}`;
const witnessIdentity = edge => `${pointText(edge.cells.from)}>${pointText(edge.cells.to)}`;

let graphInstance = 0;

export function mountSpatialGraph(panel, copyButton, nodeDetails) {
  const markerId = `cm-spatial-arrow-${++graphInstance}`;
  const canvas = panel.querySelector('[data-spatial-canvas]');
  const legend = panel.querySelector('[data-spatial-axes]');
  const details = panel.querySelector('[data-spatial-selection]');
  const caption = panel.querySelector('[data-spatial-caption]');
  const empty = panel.querySelector('[data-spatial-empty]');
  const viewport = panel.querySelector('[data-spatial-viewport]');
  const far = panel.querySelector('[data-spatial-far]');
  const topologyToggle = panel.querySelector('[data-spatial-topology]');
  const tabs = [...panel.querySelectorAll('[data-spatial-mode]')];
  let result, scope, selection, detailKey, drag;
  let mode = 'world', topology = false, zoom = 1;
  let pan = { x: 0, y: 0 };
  let panFrame = 0;

  function inspect(nodes, edges, overlaps) {
    const node = selection?.type === 'node' && nodes.get(selection.id);
    const edge = selection?.type === 'link' && edges.find(item => linkKey(item) === selection.id);
    const describe = text => Object.assign(document.createElement('p'), { textContent: text });
    const lines = [];
    let command;
    if (node) {
      const position = node.anchor ?? node.preview.anchor;
      const size = node.preview ? ` · ${node.preview.shape === 'ring' ? 'Radius' : 'Length'} ${node.preview.size.toFixed(2)} blocks` : '';
      lines.push(`${materialName(node.blockId)} · ${node.voxelCount} distinct blocks · [${pointText(position)}]${size}${node.observedThisFrame === false ? ' · Remembered' : ''}`);
      if (mode === 'patches') {
        const shared = overlaps.filter(item => item.from === node.id || item.to === node.id);
        for (const overlap of shared) {
          const other = nodes.get(overlap.from === node.id ? overlap.to : overlap.from);
          if (other) lines.push(`Shares ${overlap.sharedBlocks} observed block(s) with ${materialName(other.blockId)} at [${pointText(other.preview.anchor)}]`);
        }
        lines.push(`${node.worldComponentIds.length} world component(s) in this patch`);
      }
      command = node.preview ? patchHighlightCommand(result.dimension, node.preview)
        : blobHighlightCommand(result.dimension, [node.anchor]);
    } else if (edge) {
      const from = materialName(nodes.get(edge.from).blockId), to = materialName(nodes.get(edge.to).blockId);
      lines.push(`${from} [${pointText(edge.cells.from)}] → ${to} [${pointText(edge.cells.to)}] · ${edge.direction} · ${edge.distance} · ${edge.distanceBlocks.toFixed(2)} blocks between centers`);
    } else {
      lines.push(`Select ${topology ? 'a node or edge' : 'a shape or link'} to inspect its world coordinates.`);
    }
    const key = JSON.stringify([lines, command, node?.id, scope]);
    if (key === detailKey) return;
    detailKey = key;
    details.replaceChildren(...lines.map(describe));
    if (command && copyButton) details.append(copyButton('Copy Minecraft highlight', command));
    if (node) nodeDetails?.(node, details);
  }

  function drawAxes(yaw) {
    const radians = yaw * Math.PI / 180;
    const sin = Math.sin(radians), cos = Math.cos(radians);
    const project = worldProjection(yaw);
    const center = { x: 23, y: 39 };
    legend.replaceChildren();
    for (const [label, vector] of [
      ['Up', { x: 0, y: 1, z: 0 }],
      ['Front', { x: -sin, y: 0, z: cos }],
      ['Right', { x: -cos, y: 0, z: -sin }]
    ]) {
      const point = project(vector);
      const tip = { x: center.x + point.x * 39, y: center.y + point.y * 39 };
      legend.append(line(center, tip), svg('text', { x: tip.x + 4, y: tip.y + 3 }, label));
    }
  }

  function render() {
    panel.hidden = !result?.worldGraph;
    if (panel.hidden) return;
    for (const tab of tabs) tab.setAttribute('aria-pressed', String(tab.dataset.spatialMode === mode));
    const patches = mode === 'patches';
    const worldGraph = result.worldGraph;
    const graph = patches ? result.patchGraph : worldGraph;
    const nodes = new Map((patches ? result.gridPatches : result.blobs).map(node => [node.id, node]));
    const edges = graph.edges.filter(edge => (far.checked || edge.distance !== 'far') && nodes.has(edge.from) && nodes.has(edge.to));
    if (selection?.type === 'node') {
      const node = nodes.get(selection.id);
      if (!node || (patches && patchIdentity(node) !== selection.identity)) selection = null;
    }
    if (selection?.type === 'link') {
      const edge = edges.find(item => linkKey(item) === selection.id);
      if (!edge || (patches && selection.identity !== witnessIdentity(edge))) selection = null;
    }
    const omitted = (graph.omittedNearLinks ?? 0) + (far.checked ? graph.omittedFarLinks ?? 0 : 0);
    caption.textContent = `${nodes.size} ${topology ? 'nodes' : 'shapes'} · ${edges.length} ${topology ? 'edges' : 'links'} · ${worldGraph.basis === 'world' ? 'World directions' : 'Directions relative to Andy’s sampled yaw'}${omitted ? ` · ${omitted} links omitted by display limit` : ''}`;
    empty.hidden = nodes.size > 0;
    empty.textContent = patches ? 'No patches in this view.' : 'No world blobs or edges in this analysis.';
    viewport.hidden = !nodes.size;
    details.hidden = !nodes.size;
    if (!nodes.size) {
      canvas.replaceChildren();
      details.replaceChildren();
      detailKey = null;
      return;
    }
    inspect(nodes, edges, graph.overlaps ?? []);
    legend.toggleAttribute('hidden', topology);
    if (!topology) drawAxes(worldGraph.yaw);
    canvas.setAttribute('aria-label', topology ? 'Graph nodes and edges' : 'World coordinates and spatial links');
    const focused = canvas.contains(document.activeElement) ? document.activeElement.dataset : null;
    const width = Math.max(260, canvas.clientWidth);
    const height = Math.max(240, canvas.clientHeight);
    canvas.dataset.zoomed = String(zoom > 1);
    canvas.setAttribute('viewBox', `0 0 ${width} ${height}`);
    const screen = p => ({ x: width / 2 + pan.x + p.x * zoom, y: height / 2 + pan.y + p.y * zoom });
    const positions = topology ? topologyPositions(nodes, width, height, screen) : null;
    const layout = positions ? {
      points: id => [positions.get(id)],
      endpoints: edge => topologyEndpoints(positions.get(edge.from), positions.get(edge.to))
    } : projectedLayout(result, width, height, screen);
    const defs = svg('defs');
    const arrow = svg('marker', { id: markerId, class: 'cm-spatial-arrow', viewBox: '0 0 7 7', markerWidth: 5, markerHeight: 5,
      refX: 6, refY: 3.5, orient: 'auto', markerUnits: 'userSpaceOnUse' });
    arrow.append(svg('path', { d: 'M0 0 L7 3.5 L0 7 Z' }));
    defs.append(arrow);
    const shapesLayer = svg('g', { class: 'cm-spatial-shapes' });
    const linksLayer = svg('g', { class: 'cm-spatial-links' });
    const labelsLayer = svg('g', { class: 'cm-spatial-labels', 'aria-hidden': 'true' });
    const ground = new Set(result.contextBlobIds);
    const labels = [];
    const placeLabel = (text, x, y, kind, priority) => labels.push({ text, x, y, kind, priority });
    for (const [id, node] of nodes) {
      const points = layout.points(id);
      const frame = extent(points);
      const group = svg('g', { 'data-spatial-node': id, 'aria-label': materialName(node.blockId), role: 'button', tabindex: 0,
        'aria-pressed': String(selection?.type === 'node' && selection.id === id),
        'data-remembered': String(node.observedThisFrame === false), style: `--shape-color:${materialColor(node.blockId)}` });
      group.append(svg('title', {}, `${materialName(node.blockId)} · ${node.voxelCount} blocks`));
      if (topology) {
        group.append(svg('circle', { cx: points[0].x, cy: points[0].y, r: NODE_RADIUS, class: 'cm-spatial-dot' }));
      } else if (node.preview?.shape === 'line') {
        group.append(line(...points, { class: 'cm-spatial-shape-hit' }), line(...points, { class: 'cm-spatial-segment' }));
      } else if (node.preview?.shape === 'ring') {
        group.append(svg('polygon', { points: coordinates(points) }));
      } else {
        group.append(svg('polygon', { points: coordinates(points.slice(0, 4)) }));
        for (let i = 0; i < 4; i++) group.append(line(points[i], points[i + 4]));
        group.append(svg('polygon', { points: coordinates(points.slice(4)) }));
      }
      shapesLayer.append(group);
      const groundContext = ground.has(id) || node.worldComponentIds?.some(component => ground.has(component));
      placeLabel(materialName(node.blockId), (frame.left + frame.right) / 2,
        topology ? frame.top - NODE_RADIUS - 5 : groundContext ? frame.bottom + 14 : frame.top - 8, 'material',
        selection?.id === id ? 0 : 1);
    }
    // Paint shorter relations above longer ones while retaining a target for inspecting each.
    for (const edge of [...edges].sort((a, b) => b.distanceBlocks - a.distanceBlocks)) {
      const [a, b] = layout.endpoints(edge);
      const id = linkKey(edge);
      const text = `${edge.direction} · ${edge.distance}`;
      const selected = selection?.id === id;
      const incident = selection?.type === 'node' && (edge.from === selection.id || edge.to === selection.id);
      const group = svg('g', { 'data-spatial-link': id, 'data-distance': edge.distance, role: 'button', tabindex: 0,
        'aria-pressed': String(selected), 'aria-label': `${materialName(nodes.get(edge.from).blockId)} to ${materialName(nodes.get(edge.to).blockId)} · ${text}` });
      group.append(svg('title', {}, text), line(a, b, { class: 'cm-spatial-link-hit' }),
        line(a, b, { class: 'cm-spatial-connector', 'marker-end': `url(#${markerId})` }));
      if (selected) for (const point of [a, b]) group.append(svg('circle', { cx: point.x, cy: point.y, r: 3 }));
      linksLayer.append(group);
      placeLabel(text, (a.x + b.x) / 2, (a.y + b.y) / 2 - 6, 'relation',
        selected ? 0 : incident ? 2 : edge.distance === 'touching' ? 3 : 4);
    }
    const placed = [];
    for (const { text, x, y, kind, priority } of labels.sort((a, b) => a.priority - b.priority)) {
      const half = text.length * 3.55 + 4;
      const position = Math.max(half, Math.min(width - half, x));
      const tag = { left: position - half, right: position + half, top: y - 12, bottom: y + 4 };
      if (y < 12 || y > height || (priority !== 0 && placed.some(other =>
        tag.left < other.right && tag.right > other.left && tag.top < other.bottom && tag.bottom > other.top))) continue;
      placed.push(tag);
      labelsLayer.append(svg('text', { x: position, y, class: `cm-spatial-${kind}`, 'text-anchor': 'middle' }, text));
    }
    if (topology) canvas.replaceChildren(defs, linksLayer, shapesLayer, labelsLayer);
    else canvas.replaceChildren(defs, shapesLayer, linksLayer, labelsLayer);
    if (focused) {
      const target = [...shapesLayer.children, ...linksLayer.children].find(element =>
        focused.spatialNode ? element.dataset.spatialNode === focused.spatialNode : element.dataset.spatialLink === focused.spatialLink);
      target?.focus({ preventScroll: true });
    }
  }

  function select(target) {
    const element = target.closest('[data-spatial-node], [data-spatial-link]');
    if (!element) return;
    const { spatialNode, spatialLink } = element.dataset;
    const id = spatialNode ?? spatialLink;
    let identity;
    if (mode === 'patches') {
      identity = spatialNode ? patchIdentity(result.gridPatches.find(node => node.id === id))
        : witnessIdentity(result.patchGraph.edges.find(edge => linkKey(edge) === id));
    }
    selection = selection?.id === id ? null
      : { id, type: spatialNode ? 'node' : 'link', identity };
    render();
  }

  canvas.addEventListener('click', event => select(event.target));
  canvas.addEventListener('keydown', event => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    select(event.target);
  });
  canvas.addEventListener('pointerdown', event => {
    if (zoom <= 1 || event.button !== 0 || event.target !== canvas) return;
    drag = { pointer: event.pointerId, x: event.clientX - pan.x, y: event.clientY - pan.y };
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', event => {
    if (drag?.pointer !== event.pointerId) return;
    pan = { x: event.clientX - drag.x, y: event.clientY - drag.y };
    if (!panFrame) panFrame = requestAnimationFrame(() => {
      panFrame = 0;
      render();
    });
  });
  canvas.addEventListener('lostpointercapture', () => { drag = null; });
  for (const tab of tabs) tab.addEventListener('click', () => {
    if (mode === tab.dataset.spatialMode) return;
    mode = tab.dataset.spatialMode;
    selection = null;
    render();
  });
  topologyToggle.addEventListener('click', () => {
    topology = !topology;
    topologyToggle.setAttribute('aria-pressed', String(topology));
    zoom = 1;
    pan = { x: 0, y: 0 };
    render();
  });
  far.addEventListener('change', render);
  for (const button of panel.querySelectorAll('[data-spatial-zoom]')) button.addEventListener('click', () => {
    const factor = Number(button.dataset.spatialZoom);
    zoom = factor === 0 ? 1 : Math.max(.5, Math.min(4, zoom * factor));
    if (zoom <= 1) pan = { x: 0, y: 0 };
    render();
  });
  new ResizeObserver(render).observe(canvas);
  return {
    update(next, selectedNode) {
      const nextScope = next && `${next.dimension}:${next.contextId}:${next.worldGraph?.basis}`;
      if (scope !== nextScope) {
        scope = nextScope;
        selection = null;
        zoom = 1;
        pan = { x: 0, y: 0 };
      }
      result = next;
      if (selectedNode) selection = { type: 'node', id: selectedNode };
      render();
    }
  };
}
