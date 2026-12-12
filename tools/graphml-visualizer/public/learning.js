import { mountLearningTouch } from './learning-touch.js';
import { mountLearnedSkills } from './learned-skills.js';
import { mountSpatialGraph } from './spatial-graph-view.js';

const element = (tag, text) => Object.assign(document.createElement(tag), { textContent: text });
const material = block => block?.replace(/^minecraft:/, '').replaceAll('_', ' ') ?? 'unknown';
const coords = point => point ? [point.x, point.y, point.z].join(', ') : 'unknown';
const describeAction = data => data.action === 'place_block' ? `Place ${material(data.result_block)}` : `Break ${material(data.previous_block)}`;
const query = new URLSearchParams(location.search);

export async function learningRequest(op, fields) {
  const response = await fetch(`/api/learning${typeof op === 'string' && op.startsWith('?') ? op : ''}`,
    op && !op.startsWith('?') ? {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ op, ...fields }),
      keepalive: op === 'panel' && fields?.input?.op === 'release',
    } : { cache: 'no-store' });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  return result;
}

export function addLearningExamples(node, details) {
  if (!node.kind || node.observedThisFrame === false) return;
  const button = element('button', 'Find demonstrated actions');
  const output = element('div', '');
  output.className = 'learning-examples';
  button.onclick = async () => {
    button.disabled = true;
    try {
      const feature = { kind: node.kind, sizeXYZ: node.sizeXYZ, blockId: node.blockId };
      const { matches } = await learningRequest('match', { feature });
      output.replaceChildren(...matches.map(match => {
        const link = element('a', `${match.action === 'place_block' ? 'Place' : 'Break'} · ${match.name}${match.face ? ` · ${match.face} face` : ''}`);
        link.href = `/?learning=${encodeURIComponent(match.id)}&action=${match.sequence}#primitive-motor`;
        return link;
      }));
      if (!matches.length) output.textContent = 'No demonstrations match this feature yet.';
    } catch (error) { output.textContent = error.message; }
    finally { button.disabled = false; }
  };
  details.append(button, output);
}

export function mountLearning(root, openMotorReplay) {
  root.innerHTML = `
    <div class="motor-mode-switch" role="group" aria-label="Learning view">
      <button type="button" data-learning-record-view aria-pressed="true">Record &amp; review</button>
      <button type="button" data-learning-skills-view aria-pressed="false">Learned skills</button>
    </div>
    <div class="learning-record-view" data-learning-record-panel>
    <section class="learning-controls">
      <form data-learning-form>
        <label>Skill name <input name="name" maxlength="100" list="andy-learning-skill-names" placeholder="Optional name">
          <datalist id="andy-learning-skill-names"></datalist>
        </label>
        <button type="submit">Start Learning</button>
        <button type="button" data-learning-stop disabled>Stop &amp; save</button>
      </form>
      <p data-learning-status role="status">Enter Minecraft teleop with F5 to start.</p>
      <div class="learning-toolbar">
        <button type="button" data-learning-pair disabled>Pair iPad or phone</button>
        <button type="button" data-learning-unpair hidden>Disconnect touch panel</button>
      </div>
      <div data-learning-links hidden></div>
      <div data-learning-pad hidden></div>
    </section>
    <section class="learning-review">
      <h3>Demonstrations</h3>
      <div class="learning-toolbar">
        <label>Session <select data-learning-sessions><option value="">Choose a session</option></select></label>
        <button type="button" data-learning-refresh>Refresh</button>
        <button type="button" data-learning-delete disabled>Delete demonstration</button>
      </div>
      <p data-learning-review-status role="status"></p>
      <ol data-learning-actions></ol>
      <section class="learning-action" data-learning-action hidden>
        <div class="learning-toolbar">
          <h3 data-action-label></h3>
          <button type="button" data-action-replay>Open motor replay</button>
        </div>
        <p data-action-match></p>
        <label>Motor tick <input data-action-seek type="range" step="1"></label>
        <output data-action-keys></output>
        <div class="cm-spatial" data-action-graph hidden>
          <div class="learning-toolbar">
            <button type="button" data-spatial-topology aria-pressed="false">Node layout</button>
            <label class="cm-spatial-filter"><input type="checkbox" data-spatial-far> Distant links</label>
            <span data-spatial-caption></span>
          </div>
          <p data-spatial-empty hidden></p>
          <div class="cm-spatial-viewport" data-spatial-viewport>
            <svg data-spatial-canvas role="group" aria-label="Pre-action feature graph"></svg>
            <svg data-spatial-axes viewBox="0 0 100 57" aria-hidden="true"></svg>
          </div>
          <div class="cm-spatial-selection" data-spatial-selection></div>
        </div>
      </section>
    </section>
    </div>
    <section class="learned-skills" data-learning-skills-panel hidden></section>`;
  const select = key => root.querySelector(`[data-${key}]`);
  const form = select('learning-form'), status = select('learning-status');
  const start = form.querySelector('button[type=submit]'), stop = select('learning-stop');
  const pair = select('learning-pair'), unpair = select('learning-unpair'), links = select('learning-links');
  const chooser = select('learning-sessions'), reviewStatus = select('learning-review-status');
  const deleteDemo = select('learning-delete');
  const pane = select('learning-action'), seek = select('action-seek');
  const pad = mountLearningTouch(select('learning-pad'), input => learningRequest('panel', { input }));
  let visible = false, busy = false, timer, generation = 0, readGeneration = 0;
  let current, historyKey, rows = [], inputs = [], selected, graphChange, notice = '';

  let mode = query.has('skills') ? 'skills' : 'record';
  const skills = mountLearnedSkills(select('learning-skills-panel'), learningRequest, id => {
    setMode('record');
    void refresh(id);
  });

  function setMode(next) {
    mode = next;
    const showSkills = mode === 'skills';
    select('learning-skills-view').setAttribute('aria-pressed', String(showSkills));
    select('learning-record-view').setAttribute('aria-pressed', String(!showSkills));
    select('learning-skills-panel').hidden = !showSkills;
    select('learning-record-panel').hidden = showSkills;
    skills.show(visible && showSkills);
    render();
    if (visible && !showSkills) void fillSkillNames();
  }

  async function fillSkillNames() {
    try {
      const { skills: items } = await learningRequest('?skills');
      form.querySelector('datalist').replaceChildren(...items.filter(item => item.named).map(item => new Option(item.name, item.name)));
    } catch { /* a new skill name can still be entered directly */ }
  }
  select('learning-record-view').onclick = () => setMode('record');
  select('learning-skills-view').onclick = () => setMode('skills');

  const graph = mountSpatialGraph(select('action-graph'), null, (node, details) => {
    const action = selected?.data;
    if (node.id === action?.feature?.id) {
      details.append(element('p', `${describeAction(action)} demonstrated on this feature.`));
    }
  });

  function render() {
    const active = Boolean(current?.active);
    const session = current?.session;
    start.disabled = busy || active;
    stop.disabled = busy || !active;
    deleteDemo.disabled = busy || !chooser.value || (active && chooser.value === session?.id);
    form.elements.name.disabled = busy || active;
    pair.disabled = busy || !active;
    unpair.hidden = !active || !current?.paired;
    links.hidden = !active || !links.children.length;
    select('learning-pad').hidden = !active;
    pad.setReady(visible && mode === 'record' && active);
    status.textContent = notice || session?.error || (active
      ? `Recording ${session.name} · ${session.matched} linked · ${session.unmatched} unmatched`
      : session ? `Session ended · ${session.matched} linked · ${session.unmatched} unmatched`
        : 'Enter Minecraft teleop with F5 to start.');
  }

  async function run(operation) {
    if (busy) return;
    busy = true;
    notice = '';
    render();
    try { await operation(); }
    catch (error) { notice = error.message; }
    finally { busy = false; render(); }
  }

  async function refresh(id = chooser.value, action = selected?.sequence) {
    const request = ++readGeneration;
    try {
      const { sessions } = await learningRequest('?list');
      if (request !== readGeneration) return;
      chooser.replaceChildren(new Option('Choose a session', ''),
        ...sessions.map(session => new Option(`${session.name} · ${session.actions} edits · ${new Date(session.startedAt).toLocaleString()}`, session.id)));
      chooser.value = sessions.some(session => session.id === id) ? id : sessions[0]?.id ?? '';
      render();
      await loadReview(chooser.value, action);
    } catch (error) { reviewStatus.textContent = error.message; }
  }

  async function loadReview(id, sequence) {
    const request = ++readGeneration;
    selected = null;
    if (!id) {
      reviewStatus.textContent = 'Saved demonstrations will appear here.';
      select('learning-actions').replaceChildren();
      pane.hidden = true;
      return;
    }
    try {
      const journal = await learningRequest(`?id=${encodeURIComponent(id)}`);
      if (request !== readGeneration) return;
      rows = journal.rows;
      inputs = rows.filter(row => row.type === 'motor.applied');
      const actions = rows.filter(row => row.type === 'action.outcome');
      reviewStatus.textContent = actions.length ? '' : 'No block edits recorded in this session.';
      select('learning-actions').replaceChildren(...actions.map(row => {
        const listItem = element('li', '');
        const link = element('button', `${describeAction(row.data)} · ${coords(row.data.result_coord)} · ${row.data.association === 'matched' ? 'Linked' : 'Unmatched'}`);
        link.type = 'button';
        link.dataset.sequence = row.sequence;
        link.onclick = () => selectAction(row);
        listItem.append(link);
        return listItem;
      }));
      selectAction(actions.find(row => row.sequence === Number(sequence)) ?? actions[0]);
    } catch (error) {
      if (request === readGeneration) {
        reviewStatus.textContent = error.message;
        select('learning-actions').replaceChildren();
        pane.hidden = true;
      }
    }
  }

  function selectAction(row) {
    selected = row;
    pane.hidden = !row;
    if (!row) return;
    for (const item of select('learning-actions').querySelectorAll('button')) {
      item.setAttribute('aria-pressed', String(Number(item.dataset.sequence) === row.sequence));
    }
    const { data } = row;
    const feature = data.feature?.signature;
    const distance = data.relative_hit?.distance;
    select('action-label').textContent = describeAction(data);
    select('action-match').textContent = [
      `Changed [${coords(data.result_coord)}] at tick ${data.changed_tick}`,
      data.clicked_face && `${data.clicked_face} face at [${coords(data.clicked_block)}]`,
      Number.isFinite(distance) && `${distance.toFixed(2)} blocks from Andy's eyes`,
      feature ? `Linked ${material(feature.blockId)} ${feature.kind}` : 'No feature linked',
      data.confirmation.replaceAll('_', ' '),
    ].filter(Boolean).join(' · ');
    select('action-replay').disabled = !inputs.length;
    seek.min = String(Math.max(rows[0].client_tick, data.motor_start_tick));
    seek.max = String(data.changed_tick);
    seek.value = seek.max;
    renderKeys();
    const frame = data.graph;
    const identity = frame.id;
    if (graphChange !== identity) {
      graphChange = identity;
      graph.update({ contextId: identity, blobs: frame.nodes, gridPatches: [], patchGraph: { edges: [] },
        worldGraph: { yaw: frame.yaw ?? 0, edges: frame.edges } }, data.feature?.id);
    }
  }

  function renderKeys() {
    const tick = Number(seek.value);
    let low = 0, high = inputs.length;
    while (low < high) {
      const middle = (low + high) >>> 1;
      if (inputs[middle].client_tick <= tick) low = middle + 1;
      else high = middle;
    }
    const input = inputs[low - 1];
    const data = input?.data ?? {};
    const held = Object.keys(data).filter(key => data[key] === true);
    if (data.panel_motor && data.panel_motor !== 'none') held.unshift(data.panel_motor.replaceAll('_', ' '));
    if (input?.client_tick === tick && (data.mouse_dx || data.mouse_dy)) held.push(`look ${data.mouse_dx.toFixed(1)}, ${data.mouse_dy.toFixed(1)}`);
    select('action-keys').textContent = `Tick ${tick} · ${held.length ? held.join(' + ') : 'neutral'}`;
  }

  form.onsubmit = event => {
    event.preventDefault();
    void run(async () => {
      current = await learningRequest('start', { name: form.elements.name.value });
      await refresh(current.session.id);
    });
  };
  stop.onclick = () => void run(async () => {
    current = await learningRequest('stop');
    links.replaceChildren();
    await refresh(current.session?.id);
  });
  pair.onclick = () => void run(async () => {
    const result = await learningRequest('pair');
    current.paired = true;
    const hint = element('p', 'Open a pairing link in Safari on the same Wi-Fi.');
    links.replaceChildren(hint, ...result.links.map(url => {
      const row = element('div', '');
      row.className = 'learning-toolbar';
      const field = document.createElement('input');
      field.value = url;
      field.readOnly = true;
      field.setAttribute('aria-label', 'Touch pairing URL');
      field.onclick = () => field.select();
      const copy = element('button', 'Copy pairing link');
      copy.type = 'button';
      copy.onclick = async () => {
        try { await navigator.clipboard.writeText(url); copy.textContent = 'Copied'; }
        catch { field.select(); }
      };
      row.append(field, copy);
      return row;
    }));
  });
  unpair.onclick = () => void run(async () => {
    await learningRequest('unpair');
    current.paired = false;
    links.replaceChildren();
  });
  chooser.onchange = () => { render(); void loadReview(chooser.value); };
  select('learning-refresh').onclick = () => void refresh();
  deleteDemo.onclick = () => void run(async () => {
    const id = chooser.value;
    if (!id) return;
    await learningRequest('delete-demonstration', { id });
    await refresh('');
    notice = 'Demonstration moved to Recently deleted under Learned skills.';
  });
  seek.oninput = renderKeys;
  select('action-replay').onclick = () => openMotorReplay(rows, Number(seek.value));

  async function poll(epoch) {
    if (!visible || epoch !== generation) return;
    try {
      if (!busy) {
        const data = await learningRequest();
        if (epoch !== generation || busy) return;
        current = data;
        render();
        const key = data.session && `${data.session.id}:${data.session.actions}:${data.active}`;
        if (key !== historyKey) {
          historyKey = key;
          if (chooser.value === data.session?.id || !chooser.value) {
            await refresh(data.session?.id, selected?.sequence);
          }
        }
      }
    } catch (error) {
      if (epoch === generation) {
        status.textContent = error.message;
        pad.setReady(false);
      }
    } finally {
      if (epoch === generation) timer = setTimeout(() => void poll(epoch), 1100);
    }
  }

  return {
    setMotors(motors) { pad.setMotors(motors.filter(motor => motor.held)); },
    setVisible(value) {
      if (visible === value) return;
      visible = value;
      generation++;
      clearTimeout(timer);
      render();
      setMode(mode);
      if (visible) {
        void refresh(query.get('learning') || chooser.value, query.get('action') || selected?.sequence);
        void poll(generation);
      }
    },
  };
}
