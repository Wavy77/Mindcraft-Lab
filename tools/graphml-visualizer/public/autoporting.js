const get = id => document.getElementById(id);
const graphArea = get('graph');
const stageSelect = get('stage-select');
const algorithms = get('algorithms');
const closeSource = get('close-source');
const status = get('status');
const save = get('save');
const reload = get('reload');
const defaults = get('defaults');
const fit = get('fit');
const focus = get('stage-focus');
const objective = get('objective');
const sharedTraversal = get('shared-traversal-choice');
const quantity = get('quantity-value');

let snapshot;
let draft;
let graph;
let busy = false;
let fitWhenShown = false;
const dirty = () => JSON.stringify(draft) !== JSON.stringify(snapshot?.profile);
const activeStages = () => snapshot.stages.filter(stage => !stage.objective || stage.objective === draft.objective);

function message(text, error = false) {
  status.textContent = text;
  status.classList.toggle('error', error);
}

function updateControls() {
  const quantityHidden = get('gathering-quantity').hidden;
  save.disabled = busy || !snapshot || !dirty() || (!quantityHidden && !quantity.validity.valid);
  stageSelect.disabled = busy || !snapshot;
  objective.disabled = busy || !snapshot;
  algorithms.disabled = busy || !snapshot;
  closeSource.disabled = busy || !snapshot;
  sharedTraversal.disabled = busy || !snapshot;
  quantity.disabled = busy || !snapshot || quantityHidden;
  defaults.disabled = busy || !snapshot;
  reload.disabled = busy;
}

async function request(options) {
  const response = await fetch('./api/autoporting', { ...options, cache: 'no-store' });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Autoporting request failed.');
  return result;
}

function drawGraph() {
  fitWhenShown = get('stage-wiring').hidden;
  const columns = 4;
  const nodes = activeStages().map((stage, index) => {
    const row = Math.floor(index / columns);
    const column = index % columns;
    return {
      data: { id: stage.id, label: stage.label },
      position: { x: (row % 2 ? columns - 1 - column : column) * 233, y: row * 107 },
      classes: Object.keys(stage.algorithms).filter(id => id !== 'skip').length === 1 ? 'fixed' : '',
    };
  });
  graph = window.cytoscape({
    container: graphArea,
    elements: nodes,
    layout: { name: 'preset', fit: true, padding: 22 },
    minZoom: .2,
    maxZoom: 2,
    boxSelectionEnabled: false,
    autoungrabify: true,
    selectionType: 'single',
    style: [
      { selector: 'node', style: {
        shape: 'round-rectangle', width: 191, height: 73, label: 'data(label)',
        'text-wrap': 'wrap', 'text-max-width': 163, 'text-valign': 'center',
        'font-family': 'system-ui, sans-serif', 'font-size': 15,
        color: '#eaf0ed', 'background-color': '#294338', 'border-color': '#81bd9f', 'border-width': 1,
      } },
      { selector: 'node.fixed', style: { 'background-color': '#26332e', 'border-color': '#798c84' } },
      { selector: 'node:selected', style: { 'border-color': '#b9f5d2', 'border-width': 3 } },
      { selector: '.dimmed', style: { opacity: .26 } },
      { selector: 'edge', style: {
        width: 2, 'line-color': '#6c9382', 'target-arrow-color': '#6c9382',
        'target-arrow-shape': 'triangle', 'curve-style': 'bezier',
      } },
    ],
  });
  graph.on('tap', 'node', ({ target }) => {
    if (!busy) inspect(target.id());
  });
  fit.disabled = false;
  updateFocus();
}

function traversalStage(stage) {
  const shared = snapshot.stages.find(other => other.id === stage.traversalStage);
  return shared && !bypassed(shared) && draft.wiring[stage.id] !== stage.stationaryAlgorithm ? shared : null;
}

function bypassingStage(stage) {
  return Object.entries(stage.skipWhen ?? {}).find(([id, choices]) => choices.includes(draft.wiring[id]))?.[0];
}

function bypassed(stage) {
  return draft.wiring[stage.id] === 'skip' || Boolean(bypassingStage(stage));
}

function dependenciesFor(stage, byId) {
  return [...new Set(stage.after.flatMap(id => {
    const parent = byId.get(id);
    return bypassed(parent) ? dependenciesFor(parent, byId) : [id];
  }))];
}

function updateFocus() {
  if (!graph) return;
  const mode = focus.value;
  const stages = activeStages();
  const byId = new Map(stages.map(stage => [stage.id, stage]));
  const edges = new Map();
  for (const stage of stages) {
    if (bypassed(stage)) continue;
    for (const source of dependenciesFor(stage, byId)) {
      const id = `edge:${source}:${stage.id}`;
      edges.set(id, { data: { id, source, target: stage.id } });
    }
  }
  graph.batch(() => {
    graph.edges().filter(edge => !edges.has(edge.id())).remove();
    graph.add([...edges.values()].filter(({ data }) => graph.getElementById(data.id).empty()));
    for (const stage of stages) {
      const matches = mode === 'all' || stage.category === mode || stage.also === mode
        || mode === 'traversal' && traversalStage(stage);
      graph.getElementById(stage.id).toggleClass('dimmed', !matches || Boolean(bypassed(stage)));
    }
    graph.edges().forEach(edge => {
      edge.toggleClass('dimmed', edge.source().hasClass('dimmed') && edge.target().hasClass('dimmed'));
    });
  });
}

function showSteering(stage) {
  const selected = draft.wiring[stage.id];
  get('output').textContent = bypassed(stage) ? 'Stage skipped' : (stage.outputs?.[selected] ?? stage.output);
  const policy = stage.steering?.[selected];
  const bypass = selected === 'skip' ? null : bypassingStage(stage);
  const related = stage.sharedTaskStages?.map(id => snapshot.stages.find(item => item.id === id).label);
  const skipDetail = related?.length
    ? `This task also runs ${related.join(', ')}. Skipping this stage bypasses the whole task.`
    : 'Continues with the remaining stages. Have any required items or setup ready.';
  const detail = bypass
    ? `Bypassed by the selected behavior for ${snapshot.stages.find(item => item.id === bypass).label}.`
    : selected === 'skip' ? [stage.details?.skip ?? skipDetail, stage.skipNote].filter(Boolean).join(' ')
      : (policy?.detail ?? stage.details?.[selected]);
  get('steering-policy').hidden = !detail;
  get('steering-title').textContent = bypassed(stage) ? 'Stage skipped' : policy ? 'Steering policy' : (stage.detailLabel ?? 'Algorithm details');
  get('steering-label').hidden = !policy;
  get('steering-label').textContent = policy?.label ?? '';
  get('steering-detail').textContent = detail ?? '';
}

function inspect(id) {
  const stage = snapshot.stages.find(item => item.id === id);
  stageSelect.value = id;
  graph.$(':selected').unselect();
  graph.getElementById(id).select();
  const byId = new Map(snapshot.stages.map(item => [item.id, item]));
  const dependencies = dependenciesFor(stage, byId);
  get('depends').textContent = dependencies.length
    ? dependencies.map(parent => byId.get(parent).label).join(', ')
    : 'Start of log harvest';
  showSteering(stage);
  showSharedTraversal(stage);
  showQuantity(stage);
  get('stage-title').textContent = stage.algorithmLabel ?? 'Algorithm';
  const steps = stage.steps ?? [];
  get('stage-breakdown').hidden = !steps.length;
  get('stage-steps').replaceChildren(...steps.map(({ label, detail }) => {
    const item = document.createElement('li');
    const title = document.createElement('strong');
    title.textContent = label;
    const description = document.createElement('p');
    description.textContent = detail;
    item.append(title, description);
    return item;
  }));
  algorithms.replaceChildren();
  const choices = Object.entries(stage.algorithms);
  for (const [value, label] of choices) {
    if (choices.length === 1) {
      const fixed = document.createElement('p');
      fixed.className = 'fixed-algorithm';
      fixed.textContent = label;
      algorithms.append(fixed);
      continue;
    }

    const option = document.createElement('label');
    const radio = document.createElement('input');
    radio.type = 'radio';
    radio.name = 'implementation';
    radio.value = value;
    radio.checked = draft.wiring[id] === value;
    radio.addEventListener('change', () => {
      draft.wiring[id] = value;
      showSteering(stage);
      showSharedTraversal(stage);
      showQuantity(stage);
      updateFocus();
      updateControls();
      message(dirty() ? 'Unsaved wiring.' : 'Using saved wiring.');
    });
    option.append(radio, label);
    algorithms.append(option);
  }
  updateControls();
}

function showQuantity(stage) {
  const visible = Boolean(stage.quantity && !bypassed(stage));
  get('gathering-quantity').hidden = !visible;
  quantity.disabled = busy || !visible;
  quantity.value = visible ? draft.quantities?.[stage.id] ?? '' : '';
  if (visible) {
    get('quantity-label').textContent = stage.quantity.label;
    get('quantity-help').textContent = stage.quantity.help;
  }
}

function showSharedTraversal(stage) {
  const shared = bypassed(stage) ? null : traversalStage(stage);
  get('shared-traversal').hidden = !shared;
  if (!shared) return;
  get('shared-traversal-stage').textContent = shared.label;
  sharedTraversal.replaceChildren(...Object.entries(shared.algorithms)
    .filter(([value]) => value !== 'skip').map(([value, label]) => new Option(label, value)));
  sharedTraversal.value = draft.wiring[shared.id];
}

function showCloseSource() {
  closeSource.value = draft.close_source;
  get('close-source-detail').textContent = snapshot.closeSources[draft.close_source].detail;
}

function showObjective(rebuildGraph) {
  objective.value = draft.objective;
  const stages = activeStages();
  const selection = stages.find(stage => stage.id === stageSelect.value) ?? stages[0];
  if (rebuildGraph) {
    graph?.destroy();
    drawGraph();
    stageSelect.replaceChildren(...stages.map(stage => new Option(stage.label, stage.id)));
    get('stage-count').textContent = `${graph.nodes().length} stages`;
  }
  updateFocus();
  inspect(selection.id);
}

function adopt(result) {
  const stagesChanged = !graph || draft.objective !== result.profile.objective
    || JSON.stringify(snapshot.stages) !== JSON.stringify(result.stages);
  snapshot = result;
  draft = structuredClone(result.profile);
  objective.replaceChildren(...Object.entries(result.objectives).map(([value, label]) => new Option(label, value)));
  closeSource.replaceChildren(...Object.entries(result.closeSources).map(([value, source]) => new Option(source.label, value)));
  showCloseSource();
  showObjective(stagesChanged);
}

async function synchronize(saving) {
  if (busy) return;
  busy = true;
  updateControls();
  try {
    const result = await request(saving ? {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ profile: draft, revision: snapshot.revision }),
    } : undefined);
    adopt(result);
    message(saving ? 'Saved for the next Autoporting run.' : 'Using saved wiring.');
  } catch (error) {
    message(error.message, true);
  } finally {
    busy = false;
    updateControls();
  }
}

stageSelect.addEventListener('change', () => inspect(stageSelect.value));
objective.addEventListener('change', () => {
  draft.objective = objective.value;
  showObjective(true);
  updateControls();
  message(dirty() ? 'Unsaved wiring.' : 'Using saved wiring.');
});
quantity.addEventListener('input', () => {
  if (!quantity.validity.valid) {
    updateControls();
    message('Choose a whole number from 1 to 64, or leave the quantity blank.', true);
    return;
  }
  const id = stageSelect.value;
  const quantities = { ...draft.quantities };
  if (quantity.value === '') delete quantities[id];
  else quantities[id] = quantity.valueAsNumber;
  if (Object.keys(quantities).length) draft.quantities = quantities;
  else delete draft.quantities;
  updateControls();
  message(dirty() ? 'Unsaved wiring.' : 'Using saved wiring.');
});
closeSource.addEventListener('change', () => {
  draft.close_source = closeSource.value;
  showCloseSource();
  updateControls();
  message(dirty() ? 'Unsaved wiring.' : 'Using saved wiring.');
});
focus.addEventListener('change', updateFocus);
sharedTraversal.addEventListener('change', () => {
  const stage = traversalStage(snapshot.stages.find(item => item.id === stageSelect.value));
  draft.wiring[stage.id] = sharedTraversal.value;
  updateControls();
  message(dirty() ? 'Unsaved wiring.' : 'Using saved wiring.');
});
fit.addEventListener('click', () => graph.fit(undefined, 22));
reload.addEventListener('click', () => synchronize(false));
save.addEventListener('click', () => synchronize(true));
defaults.addEventListener('click', () => {
  const previousObjective = draft.objective;
  draft = structuredClone(snapshot.defaults);
  showCloseSource();
  showObjective(previousObjective !== draft.objective);
  updateControls();
  message(dirty() ? 'Defaults loaded. Save to apply them.' : 'Already using defaults.');
});
get('copy').addEventListener('click', async event => {
  const button = event.currentTarget;
  try {
    await navigator.clipboard.writeText(document.querySelector('.run-command code').textContent);
    button.textContent = 'Copied';
    setTimeout(() => { button.textContent = 'Copy command'; }, 1600);
  } catch {
    message('Clipboard unavailable. Select the chat command to copy it.', true);
  }
});
function showView() {
  const evolution = location.hash === '#architecture-evolution';
  get('stage-wiring').hidden = evolution;
  get('architecture-evolution').hidden = !evolution;
  get(evolution ? 'evolution-tab' : 'wiring-tab').setAttribute('aria-current', 'page');
  get(evolution ? 'wiring-tab' : 'evolution-tab').removeAttribute('aria-current');
  if (!evolution) {
    if (!snapshot && !busy) synchronize(false);
    graph?.resize();
    if (fitWhenShown) {
      graph.fit(undefined, 22);
      fitWhenShown = false;
    }
  }
}
window.addEventListener('hashchange', showView);
showView();
