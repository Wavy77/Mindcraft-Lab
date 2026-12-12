import { conceptNameKey } from './concept-name.js';
import { mountConceptRefinement } from './concept-refinement.js?v=is-graph-evidence';

const endpoint = '/api/concept-teaching';
const blockName = block => block?.replace(/^minecraft:/, '').replaceAll('_', ' ') ?? 'Block';
const targetText = target => target ? `${blockName(target.block)} · ${target.x}, ${target.y}, ${target.z}` : 'Point to a block';

async function request(url, options) {
  const response = await fetch(url, { cache: 'no-store', ...options });
  const reply = await response.json();
  if (!response.ok) throw new Error(reply.error || 'Could not reach concept teaching.');
  return reply;
}

export function mountConceptTeaching(root, mode) {
  const isObject = mode === 'is';
  root.innerHTML = `
    ${isObject ? '<div class="cm-teach-actions cm-dotting-heading"><h3>Sample dotting</h3><a href="#cmStructureTitle" data-structured-dotter>Structure Dotting</a></div>' : ''}
    <div class="cm-teach-controls">
      <label>${isObject ? 'Object concept' : 'Relation'}<input maxlength="36" data-name aria-describedby="cm-teaching-name-${mode}" placeholder="${isObject ? 'tree' : 'close'}" autocomplete="off"></label>
      ${isObject ? '<label>Example<select data-label><option value="yes">Applies</option><option value="no">Reject</option></select></label>' : ''}
      <div class="cm-teach-actions">
        ${isObject ? '<button type="button" data-action="start">Start</button><button type="button" data-action="pause">Pause and save</button><button type="button" data-action="cancel">Cancel scan</button>'
          : '<button type="button" data-action="positive">Applies</button><button type="button" data-action="negative">Doesn’t apply</button>'}
        <button type="button" data-action="finish">Finish Learning</button>
      </div>
    </div>
    <p id="cm-teaching-name-${mode}" data-name-status hidden></p>
    <p data-progress></p>
    <div class="cm-teach-layout">
      <section>
        <h3>${isObject ? 'Point to the example' : 'Participants'}</h3>
        <div class="cm-teach-actions">
          ${isObject ? '<span data-focus="is"></span>' : `<button type="button" data-slot="first" aria-pressed="false">First</button>
            <span data-focus="first"></span><button type="button" data-action="andy">Use Andy</button>
            <button type="button" data-slot="second" aria-pressed="true">Second</button><span data-focus="second"></span>`}
        </div>
        <p><button type="button" data-action="crosshair">Use crosshair</button></p>
        ${isObject ? '<p data-live-evidence hidden></p>' : ''}
        <div class="cm-teach-rays" data-rays role="group" aria-label="Pick a block from Andy’s view"></div>
        ${isObject ? '<details data-live-edges hidden><summary>Live edges</summary><ul></ul></details>' : ''}
      </section>
      <section>
        <h3>Saved concepts</h3>
        <div data-models></div>
      </section>
    </div>
    ${isObject ? '<div class="cm-refine" data-refinement></div>' : ''}
    <p role="status" data-message></p>`;

  const $ = selector => root.querySelector(selector);
  const name = $('[data-name]');
  const rays = $('[data-rays]');
  const models = $('[data-models]');
  const label = $('[data-label]');
  const liveEdges = $('[data-live-edges]');
  $('[data-structured-dotter]')?.addEventListener('click', event => {
    event.preventDefault();
    const title = document.getElementById('cmStructureTitle');
    title.scrollIntoView({ block: 'start' });
    title.focus({ preventScroll: true });
  });
  const refinement = isObject ? mountConceptRefinement($('[data-refinement]'), {
    load(concept, example) {
      const query = new URLSearchParams({ concept });
      if (example) query.set('example', example);
      return request(`${endpoint}?${query}`);
    },
    mutate(action, args) {
      return request(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, ...args }) });
    }
  }) : null;
  const buttons = [...root.querySelectorAll('[data-action]')];
  let slot = isObject ? 'is' : 'second';
  let state, timer, subscription, busy = false, visible = false, message = '';

  function render() {
    const frame = state?.frame;
    const scan = isObject && state?.scan;
    const focused = state?.targets ?? {};
    const pairReady = frame && focused.second && (state.firstIsAndy || focused.first);
    const saved = (state?.models ?? []).filter(entry => entry.mode === mode);
    const key = conceptNameKey(name.value);
    const selected = saved.find(entry => conceptNameKey(entry.label) === key);
    const otherTeachingSource = state?.models?.find(entry => entry.mode !== mode && conceptNameKey(entry.label) === key);
    const nameStatus = $('[data-name-status]');
    const occupied = state?.occupiedNames?.includes(key);
    const shared = isObject ? ['TREE', 'CAVE', 'SURFACE', 'RIVER'].includes(key) : key === 'CLOSE';
    const blocked = !selected && (otherTeachingSource || occupied && !shared);
    nameStatus.textContent = !isObject && key === 'CLOSE' && !blocked
      ? 'CLOSE is already registered. These examples train its learned activation source.'
      : blocked ? `The name "${otherTeachingSource?.label ?? key}" is already occupied.`
      : selected ? 'Using the existing teaching source.' : '';
    nameStatus.hidden = !nameStatus.textContent;
    const parts = new Map(selected?.score?.parts?.map(part => [part.id, part]));
    refinement?.render(selected, saved, state?.rules ?? []);
    if (isObject) {
      const caption = $('[data-live-evidence]');
      caption.hidden = !parts.size;
      if (parts.size) caption.textContent = `${selected.label} teaching preview · green is evaluated · red is removed`;
      const edges = selected?.score?.edges ?? [];
      liveEdges.hidden = !edges.length;
      if (liveEdges.open) {
        const entries = edges.map(edge => {
          const li = document.createElement('li');
          li.textContent = `${targetText({ ...parts.get(edge.from)?.anchor, block: parts.get(edge.from)?.block })} → ${edge.direction} → ${targetText({ ...parts.get(edge.to)?.anchor, block: parts.get(edge.to)?.block })} · ${edge.used ? 'Evaluated' : edge.reason}`;
          return li;
        });
        liveEdges.querySelector('ul').replaceChildren(...entries);
      }
    }
    name.disabled = Boolean(scan);
    if (scan) name.value = scan.concept;
    if (label) {
      label.disabled = Boolean(scan);
      if (scan) label.value = scan.applies ? 'yes' : 'no';
    }
    $('[data-progress]').textContent = scan?.interrupted ? 'The world changed. Cancel the scan to start again.' : scan ? focused.is
      ? `Scanning · ${scan.views} saved view angles. Walk around the object, then pause to save.`
      : 'Scan started. Point to the object to begin collecting views.'
      : !frame ? 'Waiting for Andy’s live view.' : isObject ? 'Start a scan and walk around the object in tele-op.'
        : 'Select a target, then label moments as you move.';
    for (const button of buttons) {
      const action = button.dataset.action;
      button.hidden = action === 'cancel' && !scan;
      button.disabled = busy || ({
        start: Boolean(scan) || !name.value.trim() || blocked,
        pause: !scan?.ready || !frame,
        finish: Boolean(scan) || !selected?.positive,
        positive: !pairReady || !name.value.trim() || blocked,
        negative: !pairReady || !name.value.trim() || blocked,
        crosshair: !frame || Boolean(scan && (scan.interrupted || focused.is))
      })[action] === true;
    }
    for (const element of root.querySelectorAll('[data-focus]')) {
      const key = element.dataset.focus;
      element.textContent = key === 'first' && state?.firstIsAndy !== false ? 'Andy' : targetText(focused[key]);
    }
    for (const button of root.querySelectorAll('[data-slot]')) {
      button.setAttribute('aria-pressed', String(slot === button.dataset.slot));
    }
    const size = frame?.rays.length || 0;
    if (rays.children.length !== size) {
      rays.replaceChildren(...Array.from({ length: size }, (_, index) => {
        const cell = document.createElement('button');
        cell.type = 'button';
        cell.addEventListener('click', () => void act('point', { slot, index, frame: state?.frame?.key }));
        return cell;
      }));
    }
    if (frame) rays.style.setProperty('--ray-width', Math.max(1, frame.width));
    frame?.rays.forEach((ray, index) => {
      const cell = rays.children[index];
      const part = parts.get(ray?.blobId);
      const description = ray ? targetText(ray) : 'No block';
      if (cell.title !== description) {
        cell.title = description;
        cell.textContent = ray ? blockName(ray.block) : '·';
        cell.setAttribute('aria-label', `Ray ${index + 1}, ${description}`);
      }
      cell.disabled = busy || !ray || Boolean(scan && (scan.interrupted || focused.is));
      if (!part) cell.removeAttribute('data-evidence');
      else cell.dataset.evidence = part.used ? 'included' : 'removed';
      cell.title = part?.reason ? `${description} · ${part.reason}` : description;
      const selected = focused[slot];
      cell.setAttribute('aria-pressed', String(Boolean(ray && selected && ['x', 'y', 'z'].every(axis => ray[axis] === selected[axis]))));
    });
    if (models.children.length !== saved.length) {
      models.replaceChildren(...saved.map(() => {
        const row = document.createElement('div');
        const button = document.createElement('button');
        button.type = 'button';
        button.addEventListener('click', () => {
          name.value = button.textContent;
          render();
        });
        const summary = document.createElement('span');
        const meter = document.createElement('meter');
        meter.min = 0;
        meter.max = 1;
        meter.title = 'Live activation';
        row.append(button, summary, meter);
        return row;
      }));
    }
    saved.forEach((entry, index) => {
      const [button, summary, meter] = models.children[index].children;
      button.textContent = entry.label;
      button.disabled = Boolean(scan);
      let status = entry.trained || entry.structured ? 'Waiting for live evidence' : 'Ready to train after labeling';
      if (entry.score) status = `${entry.structured ? 'Teaching preview' : 'Activation'} ${entry.score.activation.toFixed(2)} · uncertainty ${entry.score.uncertainty.toFixed(2)}`;
      if (entry.refined) status += ' · refined';
      if (entry.structured) status += ' · structured';
      if (entry.trained && entry.eligibleSamples < entry.trained) status += ` · ${entry.eligibleSamples} of ${entry.trained} scans have an evaluation graph`;
      if (entry.trained && entry.trained < entry.positive + entry.negative) status += ' · new examples pending';
      summary.textContent = `${entry.positive} positive · ${entry.negative} negative · ${status}`;
      meter.hidden = !entry.score;
      if (entry.score) meter.value = entry.score.activation;
    });
    $('[data-message]').textContent = message;
  }

  async function act(action, extra = {}) {
    if (busy) return;
    busy = true;
    render();
    try {
      state = await request(endpoint, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, mode, label: name.value, ...extra })
      });
      message = ({ pause: 'Example saved.', example: 'Example saved.', finish: 'Concept trained. Live activation is enabled.' })[action] || '';
    } catch (error) { message = error.message; }
    finally { busy = false; render(); }
  }

  async function poll(signal) {
    try {
      const next = await request(endpoint, { signal });
      if (!busy && !signal.aborted) { state = next; render(); }
    } catch (error) {
      if (!signal.aborted) { message = error.message; render(); }
    }
    if (!signal.aborted) timer = setTimeout(() => void poll(signal), 325);
  }

  name.addEventListener('input', render);
  liveEdges?.addEventListener('toggle', render);
  for (const button of root.querySelectorAll('[data-slot]')) {
    button.addEventListener('click', () => { slot = button.dataset.slot; render(); });
  }
  for (const button of buttons) {
    button.addEventListener('click', () => {
      const action = button.dataset.action;
      if (action === 'crosshair') void act('point', { slot, index: 'crosshair' });
      else if (action === 'start') void act(action, { applies: label.value === 'yes' });
      else if (action === 'positive' || action === 'negative') void act('example', { applies: action === 'positive' });
      else void act(action);
    });
  }

  render();
  return { setVisible(next) {
    if (visible === next) return;
    visible = next;
    if (!visible) {
      clearTimeout(timer);
      subscription?.abort();
      return;
    }
    subscription = new AbortController();
    const { signal } = subscription;
    void fetch(endpoint + '/live', { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal })
      .then(response => { if (!response.ok) throw new Error('Could not start Andy’s live view.'); })
      .catch(error => { if (!signal.aborted) { message = error.message; render(); } });
    void poll(signal);
  } };
}
