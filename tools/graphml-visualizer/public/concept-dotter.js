import { renderSimilarGraphDiagram } from './similar-graph-library.js?v=20261126-dotter';

const NODE_IDS = ['A', 'B', 'C', 'D'];
const DIRECTIONS = ['up', 'down', 'left', 'right', 'front', 'back'];
const DISTANCES = ['touching', 'close'];
const ORIENTATIONS = ['horizontal', 'vertical', 'mixed', 'undetermined'];
const SIZE_BANDS = ['1', '2–4', '5–8', '9+'];
const PAGE_SIZE = 12;

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

export function mountConceptDotter(panel) {
  panel.innerHTML = `
    <form class="cm-dotter-editor" aria-labelledby="cmDotterQuery">
      <h3 id="cmDotterQuery">Query graph</h3>
      <label class="cm-dotter-library">Search library
        <select data-dotter-library><option value="relation">Relations</option><option value="attributed">Material and shape</option></select>
      </label>
      <div class="cm-dotter-node-controls">
        <span data-dotter-nodes aria-live="polite"></span>
        <button type="button" data-dotter-add-node>Add node</button>
        <button type="button" data-dotter-remove-node>Remove last node</button>
      </div>
      <details class="cm-dotter-node-attributes">
        <summary>Node attributes</summary>
        <p data-dotter-node-help></p>
        <div class="cm-dotter-node-fields" data-dotter-node-fields></div>
      </details>
      <h4 class="cm-dotter-edge-heading" data-dotter-edge-heading>Edge attributes</h4>
      <div class="cm-dotter-edges" data-dotter-edges></div>
      <p class="cm-dotter-help" data-dotter-edge-help></p>
      <div class="cm-dotter-actions">
        <button type="button" data-dotter-add-edge>Add edge</button>
        <button type="submit" class="cm-dotter-submit">Find matches</button>
      </div>
      <section class="cm-dotter-wiring" aria-labelledby="cmDotterWiring">
        <h4 id="cmDotterWiring">Concept activation</h4>
        <label>Concept<select data-dotter-concept disabled><option value="">Choose an existing concept</option></select></label>
        <p>The saved structure supplies live activation. Autoporting uses the saved TREE structure for graph search.</p>
        <div class="cm-dotter-node-controls">
          <button type="button" data-dotter-save-wiring disabled>Save wiring</button>
          <button type="button" data-dotter-load-wiring disabled>Load saved graph</button>
          <button type="button" data-dotter-remove-wiring disabled>Remove wiring</button>
        </div>
        <p role="status" data-dotter-wiring-status></p>
      </section>
    </form>
    <section class="cm-dotter-results" aria-labelledby="cmDotterResults">
      <h3 id="cmDotterResults">Matches</h3>
      <p role="status" data-dotter-status>Find matches to search the saved graphs.</p>
      <div class="cm-dotter-result-layout" data-dotter-results hidden>
        <div>
          <ol class="cm-dotter-list" data-dotter-list aria-label="Saved graph matches"></ol>
          <button type="button" data-dotter-more hidden>Show more</button>
        </div>
        <div data-dotter-preview></div>
      </div>
    </section>`;
  const editor = panel.querySelector('form');
  const field = name => panel.querySelector(`[data-dotter-${name}]`);
  const addNode = field('add-node');
  const removeNode = field('remove-node');
  const addEdge = field('add-edge');
  const more = field('more');
  const status = field('status');
  const list = field('list');
  const preview = field('preview');
  const nodes = NODE_IDS.slice(0, 2);
  const nodeAttributes = new Map();
  let edges = [{ from: 'A', to: 'B' }];
  let request;
  let searched = false;
  let matches = [];
  let selectedButton;
  let materials = [], rules = {}, saving = false, refreshing;
  const concept = field('concept');
  const wiringStatus = field('wiring-status');

  function queryGraph() {
    const matchType = field('library').value;
    return { matchType, nodes, edges, nodeAttributes: Object.fromEntries([...nodeAttributes].map(([node, attributes]) =>
      [node, matchType === 'attributed' ? attributes : { blockId: attributes.blockId }])) };
  }

  function updateWiringButtons() {
    const saved = Boolean(rules[concept.value]);
    field('save-wiring').disabled = saving || !concept.value;
    field('load-wiring').disabled = field('remove-wiring').disabled = saving || !saved;
  }

  async function fetchWiring(change) {
    const response = await fetch('/api/graphlet-wiring', change ? {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(change)
    } : { cache: 'no-store' });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error);
    rules = payload.rules;
    return payload;
  }

  async function saveWiring(graph) {
    const conceptId = concept.value;
    saving = true;
    updateWiringButtons();
    try {
      await fetchWiring({ conceptId, graph });
      wiringStatus.textContent = graph ? `Saved graph for ${conceptId}.` : `Removed graph for ${conceptId}.`;
    } catch (error) { wiringStatus.textContent = error.message; }
    finally { saving = false; updateWiringButtons(); }
  }

  concept.addEventListener('change', () => {
    updateWiringButtons();
    wiringStatus.textContent = rules[concept.value] ? 'This concept has a saved graph.' : '';
  });
  field('save-wiring').addEventListener('click', () => void saveWiring(queryGraph()));
  field('remove-wiring').addEventListener('click', () => void saveWiring(null));
  field('load-wiring').addEventListener('click', () => {
    const graph = structuredClone(rules[concept.value]);
    field('library').value = graph.matchType;
    nodes.splice(0, nodes.length, ...graph.nodes);
    edges = graph.edges;
    nodeAttributes.clear();
    for (const [id, attributes] of Object.entries(graph.nodeAttributes ?? {})) nodeAttributes.set(id, attributes);
    renderEditor();
    wiringStatus.textContent = `Loaded graph for ${concept.value}.`;
  });

  function clearMatches(message) {
    request?.abort();
    request = undefined;
    matches = [];
    selectedButton = undefined;
    list.replaceChildren();
    preview.replaceChildren();
    field('results').hidden = true;
    status.textContent = message;
  }

  function firstUnusedPair() {
    for (const [index, from] of nodes.entries()) {
      for (const to of nodes.slice(index + 1)) {
        if (!edges.some(edge => (edge.from === from && edge.to === to) || (edge.from === to && edge.to === from))) {
          return { from, to };
        }
      }
    }
    return null;
  }

  function changed() {
    addEdge.disabled = edges.length >= nodes.length * (nodes.length - 1) / 2 || !firstUnusedPair();
    if (searched) clearMatches('Graph changed. Find matches to search again.');
  }

  function renderNodeAttributes() {
    const attributed = field('library').value === 'attributed';
    field('node-help').textContent = attributed
      ? 'Use Any to leave a field unconstrained. Size bands are in blocks.'
      : 'Material uses saved examples. Choose Material and shape for orientation and size.';
    const attributeField = (node, attributes, key, label, options) => {
      const wrapper = element('label', label);
      const control = element('select');
      control.setAttribute('aria-label', `Node ${node} ${label.toLowerCase()}`);
      control.append(new Option('Any', ''));
      for (const value of options) {
        const name = key === 'blockId' ? value.replace(/^minecraft:/, '').replaceAll('_', ' ') : value;
        control.append(new Option(name, value));
      }
      control.value = attributes[key] ?? '';
      control.addEventListener('change', () => {
        attributes[key] = control.value.trim() || undefined;
        changed();
      });
      wrapper.append(control);
      return wrapper;
    };
    field('node-fields').replaceChildren(...nodes.map(node => {
      if (!nodeAttributes.has(node)) nodeAttributes.set(node, {});
      const attributes = nodeAttributes.get(node);
      const row = element('fieldset', '', 'cm-dotter-node');
      row.append(element('legend', `Node ${node}`), attributeField(node, attributes, 'blockId', 'Material', materials));
      if (attributed) {
        row.append(attributeField(node, attributes, 'orientation', 'Orientation', ORIENTATIONS),
          attributeField(node, attributes, 'height', 'Height', SIZE_BANDS),
          attributeField(node, attributes, 'width', 'Width', SIZE_BANDS),
          attributeField(node, attributes, 'length', 'Length', SIZE_BANDS));
      }
      return row;
    }));
  }

  function edgeField(edge, key, label, values, index, optional = false) {
    const wrapper = element('label', label);
    const select = element('select');
    select.setAttribute('aria-label', `Edge ${index + 1} ${label.toLowerCase()}`);
    if (optional) select.append(new Option('Any', ''));
    for (const value of values) select.append(new Option(value[0].toUpperCase() + value.slice(1), value));
    select.value = edge[key] ?? '';
    select.addEventListener('change', () => {
      edge[key] = select.value || undefined;
      changed();
    });
    wrapper.append(select);
    return wrapper;
  }

  function renderEditor() {
    field('nodes').textContent = `Nodes ${nodes.join(', ')}`;
    addNode.disabled = nodes.length === NODE_IDS.length;
    const single = nodes.length === 1;
    removeNode.disabled = single;
    field('edge-heading').hidden = single;
    addEdge.hidden = single;
    field('edge-help').textContent = single
      ? 'A single node matches on its attributes.'
      : 'Connect every node. Direction describes the target relative to the source in world axes.';
    renderNodeAttributes();
    field('edges').replaceChildren(...edges.map((edge, index) => {
      const row = element('div', '', 'cm-dotter-edge');
      const remove = element('button', 'Remove');
      remove.type = 'button';
      remove.setAttribute('aria-label', `Remove edge ${index + 1}`);
      remove.addEventListener('click', () => {
        edges.splice(index, 1);
        renderEditor();
        addEdge.focus();
      });
      row.append(edgeField(edge, 'from', 'From', nodes, index), edgeField(edge, 'to', 'To', nodes, index),
        edgeField(edge, 'direction', 'Direction', DIRECTIONS, index, true),
        edgeField(edge, 'distance', 'Distance', DISTANCES, index, true), remove);
      return row;
    }));
    changed();
  }

  function showMatch(match, button, index) {
    selectedButton?.setAttribute('aria-pressed', 'false');
    selectedButton = button;
    button.setAttribute('aria-pressed', 'true');
    const card = element('article', '', 'cm-similar-card cm-dotter-preview');
    const matchedPairs = Object.entries(match.nodeMap).map(([query, saved]) => `${query} → ${saved + 1}`);
    card.append(element('h4', `Graph ${index + 1}`), renderSimilarGraphDiagram(match.graph, match.example, match),
      element('p', `Matched nodes · ${matchedPairs.join(' · ')}`));
    if (match.graph.nodes.every(node => node?.sizeBands)) {
      const sizes = element('ol', '', 'cm-similar-materials');
      sizes.setAttribute('aria-label', 'Node orientation and size in height, width, length order');
      for (const { orientation, sizeBands: { height, width, length } } of match.graph.nodes) {
        sizes.append(element('li', `${orientation} · ${height} × ${width} × ${length} blocks`));
      }
      card.append(sizes);
    }
    preview.replaceChildren(card);
  }

  function showNextPage() {
    const start = list.children.length;
    const end = Math.min(start + PAGE_SIZE, matches.length);
    for (let index = start; index < end; index++) {
      const match = matches[index];
      const item = element('li');
      const button = element('button', '', 'cm-dotter-match');
      button.type = 'button';
      button.setAttribute('aria-pressed', 'false');
      const { nodes, edges } = match.graph;
      button.append(element('strong', `Graph ${index + 1}`),
        element('span', `${nodes.length} nodes · ${edges.length} ${edges.length === 1 ? 'edge' : 'edges'}`),
        element('span', match.kind === 'exact' ? 'Exact' : 'Contains', 'cm-dotter-kind'));
      button.addEventListener('click', () => showMatch(match, button, index));
      item.append(button);
      list.append(item);
      if (index === 0) showMatch(match, button, index);
    }
    more.hidden = end === matches.length;
    if (start === 0) list.scrollTop = 0;
    else list.children[start]?.querySelector('button').focus();
  }

  editor.addEventListener('submit', async event => {
    event.preventDefault();
    searched = true;
    clearMatches('Searching saved graphs…');
    const controller = new AbortController();
    request = controller;
    try {
      const response = await fetch('/api/concept-dotter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(queryGraph()),
        signal: controller.signal
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error);
      if (request !== controller) return;
      matches = payload.matches;
      const exact = matches.filter(match => match.kind === 'exact').length;
      status.textContent = matches.length ? `${exact} exact · ${matches.length - exact} contain the graphlet` : 'No matching saved graphs.';
      field('results').hidden = matches.length === 0;
      showNextPage();
    } catch (error) {
      if (request === controller) clearMatches(error.message || 'Could not search the saved graphs.');
    } finally {
      if (request === controller) request = undefined;
    }
  });

  field('library').addEventListener('change', () => {
    renderNodeAttributes();
    changed();
  });
  addNode.addEventListener('click', () => {
    const id = NODE_IDS.find(id => !nodes.includes(id));
    if (nodes.length === 1) edges.push({ from: nodes[0], to: id });
    nodes.push(id);
    renderEditor();
    if (addNode.disabled) removeNode.focus();
  });
  removeNode.addEventListener('click', () => {
    const removed = nodes.pop();
    nodeAttributes.delete(removed);
    edges = edges.filter(edge => edge.from !== removed && edge.to !== removed);
    renderEditor();
    if (removeNode.disabled) addNode.focus();
  });
  addEdge.addEventListener('click', () => {
    const edge = firstUnusedPair();
    if (!edge) return;
    edges.push(edge);
    renderEditor();
    field('edges').lastElementChild.querySelector('select').focus();
  });
  more.addEventListener('click', showNextPage);
  renderEditor();
  function refreshWiring() {
    if (refreshing || saving) return;
    refreshing = fetchWiring().then(payload => {
      const firstLoad = !materials.length;
      const selected = concept.value;
      materials = payload.blockIds;
      concept.replaceChildren(new Option('Choose an existing concept', ''),
        ...payload.targets.map(({ id, label }) => new Option(label, id)));
      if (payload.targets.some(target => target.id === selected)) concept.value = selected;
      concept.disabled = false;
      if (firstLoad) renderNodeAttributes();
      updateWiringButtons();
    }).catch(error => { wiringStatus.textContent = error.message; }).finally(() => { refreshing = null; });
  }
  refreshWiring();
  return { refreshWiring };
}
