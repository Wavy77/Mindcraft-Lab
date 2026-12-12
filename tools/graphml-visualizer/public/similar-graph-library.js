const SVG_NS = 'http://www.w3.org/2000/svg';
const POSITIONS = {
  2: [[48, 80], [312, 80]],
  3: [[180, 32], [48, 126], [312, 126]],
  4: [[48, 34], [312, 34], [312, 126], [48, 126]]
};
const RADIUS = 13;
const materialName = id => id ? id.replace(/^minecraft:/, '').replaceAll('_', ' ') : 'Material unavailable';
const materialFamily = id => {
  if (id?.endsWith('_log') || id?.endsWith('_wood')) return 'wood';
  if (id?.endsWith('_leaves')) return 'leaves';
  if (id === 'minecraft:grass_block') return 'grass';
  return 'other';
};

function svg(tag, attributes, text) {
  const element = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  if (text) element.textContent = text;
  return element;
}

function el(tag, className, text) {
  const element = document.createElement(tag);
  element.className = className;
  if (text) element.textContent = text;
  return element;
}

export function renderSimilarGraphDiagram(pattern, example, match) {
  const id = crypto.randomUUID();
  const positions = POSITIONS[pattern.nodes.length];
  const canvas = svg('svg', { viewBox: '0 0 360 160', role: 'img', 'aria-labelledby': `pattern-title-${id}` });
  const edges = pattern.edges.map(edge => (example?.difference?.from === edge.from && example.difference.to === edge.to)
    ? { ...edge, distance: example.difference.distance } : edge);
  const description = edges.map(edge => `Node ${edge.from + 1} to node ${edge.to + 1}, ${edge.direction} and ${edge.distance}`);
  canvas.append(svg('title', { id: `pattern-title-${id}` }, description.join('. ')));
  const defs = svg('defs', {});
  const marker = svg('marker', { id: `pattern-arrow-${id}`, viewBox: '0 0 8 8', markerWidth: 7, markerHeight: 7,
    markerUnits: 'userSpaceOnUse', refX: 7, refY: 4, orient: 'auto' });
  marker.append(svg('path', { d: 'M0 0 L8 4 L0 8 Z' }));
  defs.append(marker);
  canvas.append(defs);
  const labels = [];
  for (const [index, { from, to, direction, distance }] of edges.entries()) {
    const [x1, y1] = positions[from], [x2, y2] = positions[to];
    const dx = x2 - x1, dy = y2 - y1;
    const inset = (RADIUS + 3) / Math.hypot(dx, dy);
    const line = svg('line', { x1: x1 + dx * inset, y1: y1 + dy * inset, x2: x2 - dx * inset, y2: y2 - dy * inset,
      'data-similar-edge': `${from + 1}-${to + 1}`, 'data-distance': distance, 'marker-end': `url(#pattern-arrow-${id})` });
    if (match) line.dataset.matched = String(match.edgeMap.includes(index));
    canvas.append(line);
    const crossing = pattern.nodes.length === 4 && dx && dy;
    const fraction = crossing ? .30 : .5;
    const side = !dx && x1 > 180 ? -1 : 1;
    const x = x1 + dx * fraction + (!dx ? side * 10 : 0);
    const y = y1 + dy * fraction - 7;
    labels.push(svg('text', { x, y, 'text-anchor': dx ? 'middle' : side === 1 ? 'start' : 'end',
      class: 'cm-similar-edge-label' }, `${direction} · ${distance}`));
  }
  canvas.append(...labels);
  const matchedNodes = match && new Set(Object.values(match.nodeMap));
  positions.forEach(([cx, cy], index) => {
    const blockId = example?.blockIds[index] ?? pattern.nodes[index]?.blockId;
    const circle = svg('circle', { r: RADIUS, cx, cy, 'data-similar-node': index + 1, 'data-material-family': materialFamily(blockId) });
    if (match) circle.dataset.matched = String(matchedNodes.has(index));
    canvas.append(circle, svg('text', { x: cx, y: cy + 4, 'text-anchor': 'middle', class: 'cm-similar-node-label' }, index + 1));
    if (match && !blockId) return;
    const label = materialName(blockId);
    const anchor = cx < 80 ? 'start' : cx > 280 ? 'end' : 'middle';
    const text = svg('text', { x: anchor === 'start' ? cx - RADIUS : anchor === 'end' ? cx + RADIUS : cx,
      y: cy < 40 ? cy - 19 : cy + 25, 'text-anchor': anchor, class: 'cm-similar-node-material',
      'data-similar-material': index + 1 }, label.length > 28 ? `${label.slice(0, 27)}…` : label);
    if (blockId) text.append(svg('title', {}, blockId));
    canvas.append(text);
  });
  return canvas;
}

const nodeLabel = node => materialName(node?.blockId);
const nodeShape = ({ orientation, sizeBands: { height, width, length } }) => `${orientation} ${height} × ${width} × ${length}`;
const countLabel = count => `${count.toLocaleString()} ${count === 1 ? 'placement' : 'placements'}`;

function card(pattern) {
  const item = el('article', 'cm-similar-card');
  item.append(el('h5', '', pattern.nodes.map(nodeLabel).join(' / ')),
    el('p', 'cm-similar-evidence', countLabel(pattern.appearanceCount)), renderSimilarGraphDiagram(pattern));
  if (pattern.matchType === 'attributed') {
    const list = el('ol', 'cm-similar-materials');
    for (const node of pattern.nodes) {
      list.append(el('li', '', `${nodeLabel(node)} · ${nodeShape(node)}`));
    }
    item.append(list);
  }
  item.append(el('p', 'cm-similar-evidence', `First seen in sample ${pattern.sampleId}`));
  return item;
}

export function mountSimilarGraphLibrary(panel) {
  const select = selector => panel.querySelector(selector);
  const cards = select('[data-similar-cards]');
  const status = select('[data-similar-status]');
  const warning = select('[data-similar-warning]');
  const filters = [...panel.querySelectorAll('[data-similar-type]')];
  const back = select('[data-similar-back]');
  const next = select('[data-similar-next]');
  const navigation = select('[data-similar-navigation]');
  let type = 'relation', offset = 0, pageSize = 12, revision, wanted, request, visible = false;

  async function load() {
    request?.abort();
    const controller = new AbortController();
    const requestedRevision = wanted;
    request = controller;
    back.disabled = next.disabled = true;
    let loaded = false;
    try {
      const query = new URLSearchParams({ type, offset, view: 'variants', order: 'frequency' });
      const response = await fetch(`/api/blob-motif-library?${query}`, { signal: controller.signal, cache: 'no-store' });
      const payload = await response.json();
      if (request !== controller) return;
      if (!response.ok) throw new Error(payload.error);
      revision = payload.revision;
      offset = payload.offset;
      pageSize = payload.pageSize;
      const end = offset + payload.entries.length;
      navigation.hidden = payload.total <= pageSize;
      back.disabled = offset === 0;
      next.disabled = end >= payload.total;
      status.textContent = payload.total
        ? `Ranks ${offset + 1}–${end} of ${payload.total.toLocaleString()} graphlets by frequency`
        : 'No similar graphs saved yet.';
      cards.replaceChildren(...payload.entries.map(card));
      loaded = true;
    } catch (error) {
      if (request === controller && !controller.signal.aborted) {
        status.textContent = error.message || 'Could not load saved graphs.';
      }
    } finally {
      if (request === controller) {
        request = null;
        if (loaded && visible && wanted !== requestedRevision && wanted > revision) void load();
      }
    }
  }

  for (const filter of filters) filter.addEventListener('click', () => {
    if (type === filter.dataset.similarType) return;
    type = filter.dataset.similarType;
    for (const button of filters) button.setAttribute('aria-pressed', String(button === filter));
    offset = 0;
    cards.replaceChildren();
    navigation.hidden = true;
    status.textContent = 'Loading saved graphs…';
    void load();
  });
  back.addEventListener('click', () => { offset = Math.max(0, offset - pageSize); void load(); });
  next.addEventListener('click', () => { offset += pageSize; void load(); });
  return {
    update(version, error) {
      warning.textContent = error ?? '';
      wanted = version;
      if (visible && !request && Number.isInteger(version) && (revision === undefined || version > revision)) void load();
    },
    setVisible(nextVisible) {
      visible = nextVisible;
      if (visible) void load();
      else {
        request?.abort();
        request = null;
      }
    }
  };
}

export function mountGraphletRanking(panel) {
  const find = name => panel.querySelector(`[data-ranking-${name}]`);
  const type = find('type'), status = find('status'), bars = find('bars'), preview = find('preview');
  const content = find('content'), navigation = find('navigation');
  const back = find('back'), next = find('next');
  let request, wanted, revision, payload, selected, previewed, previewedCount;
  let visible = false, offset = 0;

  function select(entry) {
    selected = entry?.key;
    for (const button of bars.querySelectorAll('button')) {
      button.setAttribute('aria-pressed', String(button.dataset.graphlet === selected));
    }
    const key = entry && `${entry.matchType}:${entry.key}`;
    if (key !== previewed || entry?.appearanceCount !== previewedCount) {
      previewed = key;
      previewedCount = entry?.appearanceCount;
      preview.replaceChildren(...(entry ? [card(entry)] : []));
    }
  }

  function render() {
    const { entries, total, maxCount } = payload;
    const end = offset + entries.length;
    content.hidden = !entries.length;
    navigation.hidden = total <= payload.pageSize;
    back.disabled = offset === 0;
    next.disabled = end >= total;
    status.textContent = total ? `Ranks ${offset + 1}–${end} of ${total.toLocaleString()} graphlets`
      : 'No graphlets with recorded placements yet.';
    const focused = bars.contains(document.activeElement) ? document.activeElement.dataset.graphlet : undefined;
    const rows = entries.map((entry, index) => {
      const relation = entry.edges.map(edge => `${edge.from + 1}→${edge.to + 1} ${edge.direction} · ${edge.distance}`).join(' / ');
      const names = entry.nodes.map(nodeLabel).join(' / ');
      const label = `${names} · ${relation}`;
      const row = el('li', '');
      const button = el('button', 'cm-ranking-row');
      button.type = 'button';
      button.dataset.graphlet = entry.key;
      button.title = entry.matchType === 'attributed' ? `${label} · ${entry.nodes.map(nodeShape).join(' / ')}` : label;
      const track = el('span', 'cm-ranking-track');
      track.setAttribute('aria-hidden', 'true');
      const fill = el('span', 'cm-ranking-fill');
      fill.style.width = `${100 * entry.appearanceCount / maxCount}%`;
      track.append(fill);
      const count = el('span', 'cm-ranking-count', entry.appearanceCount.toLocaleString());
      count.setAttribute('aria-label', `${entry.appearanceCount} distinct placements`);
      button.append(el('span', 'cm-ranking-rank', `#${offset + index + 1}`), el('span', 'cm-ranking-label', label), count, track);
      if (entry.matchType === 'attributed') {
        button.insertBefore(el('span', 'cm-ranking-attributes', entry.nodes.map(nodeShape).join(' / ')), track);
      }
      button.addEventListener('click', () => select(entry));
      row.append(button);
      return row;
    });
    bars.replaceChildren(...rows);
    select(entries.find(entry => entry.key === selected) ?? entries[0]);
    if (focused !== undefined) rows.find(row => row.firstChild.dataset.graphlet === focused)?.firstChild.focus({ preventScroll: true });
  }

  async function load() {
    request?.abort();
    const controller = new AbortController();
    const requestedRevision = wanted;
    request = controller;
    back.disabled = next.disabled = true;
    let loaded = false;
    try {
      const query = new URLSearchParams({ type: type.value, offset, view: 'variants', order: 'frequency' });
      const response = await fetch(`/api/blob-motif-library?${query}`, { signal: controller.signal, cache: 'no-store' });
      const body = await response.json();
      if (request !== controller) return;
      if (!response.ok) throw new Error(body.error);
      payload = body;
      revision = body.revision;
      offset = body.offset;
      render();
      loaded = true;
    } catch (error) {
      if (request === controller) status.textContent = error.message || 'Could not load graphlet frequencies.';
    } finally {
      if (request === controller) {
        request = null;
        if (loaded && visible && wanted !== requestedRevision && wanted > revision) void load();
      }
    }
  }

  type.addEventListener('change', () => {
    offset = 0;
    content.hidden = navigation.hidden = true;
    status.textContent = 'Loading long-term catalog…';
    void load();
  });
  back.addEventListener('click', () => { offset = Math.max(0, offset - payload.pageSize); void load(); });
  next.addEventListener('click', () => { offset += payload.pageSize; void load(); });
  return {
    update(version) {
      wanted = version;
      if (visible && !request && Number.isInteger(version) && (revision === undefined || version > revision)) void load();
    },
    setVisible(nextVisible) {
      visible = nextVisible;
      if (visible) void load();
      else {
        request?.abort();
        request = null;
      }
    }
  };
}
