const API = '/api/action-concepts';
const TICKS = 20;
const WINDOW = 600;
export const FEATURES = {
  forward: 'Forward', backward: 'Backward', left: 'Left', right: 'Right',
  accelerating: 'Accelerating', decelerating: 'Decelerating', fast: 'Fast travel',
  rising: 'Ascending', falling: 'Descending', airborne: 'Airborne', landed: 'Landing',
  turn_left: 'Turn left', turn_right: 'Turn right', look_up: 'Look up', look_down: 'Look down',
};
export const KEYS = {
  forward: 'W', backward: 'S', left: 'A', right: 'D', jump: 'Space',
  sprint: 'Ctrl', sneak: 'Shift', attack: 'LMB', use: 'RMB', look: 'Mouse look',
};
const AXES = [
  ['forward', 'Forward / back', 'blocks'], ['right', 'Right / left', 'blocks'],
  ['elevation', 'Final elevation', 'blocks'], ['rise', 'Peak rise', 'blocks'],
  ['fall', 'Peak drop', 'blocks'], ['yaw', 'Turn right / left', '°'], ['pitch', 'Look down / up', '°'],
];
const seconds = value => (value / TICKS).toFixed(2);
const decimal = value => Number.isFinite(value) ? (Math.abs(value) < .005 ? '0.00' : value.toFixed(2)) : '—';
const asNumber = (control, fallback) => Number.isFinite(control.valueAsNumber) ? control.valueAsNumber : fallback;

function element(tag, className, label) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (label != null) node.textContent = label;
  return node;
}

async function request(params = {}, input) {
  const response = await fetch(`${API}?${new URLSearchParams(params)}`, input === undefined ? undefined : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new Error(data?.error ?? 'Action Concepts is unavailable. Check the visualizer server.');
  return data;
}

export function timelineChart(target, groups, from, to, { offset = from, selection, compact = false, onInterval } = {}) {
  target.replaceChildren();
  if (!(to > from)) {
    target.append(element('p', 'ac-muted', 'Waiting for two recorded body samples.'));
    return;
  }
  const percent = tick => `${100 * (tick - from) / (to - from)}%`;
  const grid = element('div', `ac-chart${compact ? ' ac-chart-compact' : ''}`);
  const axis = element('div', 'ac-axis');
  for (let index = 0; index <= 4; index++) {
    axis.append(element('span', '', `${seconds(from - offset + index * (to - from) / 4)}s`));
  }
  grid.append(element('div', 'ac-axis-label', 'Time'), axis);
  for (const { title, rows, tone } of groups) {
    if (!rows.length) continue;
    if (title) grid.append(element('h4', 'ac-group-label', title));
    for (const [label, spans] of rows) {
      const name = element('span', 'ac-lane-name', label);
      name.title = label;
      const track = element('div', 'ac-track');
      if (selection) {
        const shade = element('span', 'ac-selection');
        shade.style.left = percent(Math.max(from, Math.min(to, selection.from)));
        shade.style.right = `${100 - parseFloat(percent(Math.min(to, Math.max(from, selection.to))))}%`;
        track.append(shade);
      }
      for (const span of spans) {
        const selectable = onInterval && span.kind;
        const bar = element(selectable ? 'button' : 'span', `ac-span ac-${tone}`);
        const strength = span.score == null ? '' : ` · ${Math.round(span.score * 100)}% match`;
        bar.title = `${label} · ${seconds(span.from - offset)}–${seconds(span.to - offset)} s${strength}`;
        const left = Math.max(from, span.from), right = Math.min(to, span.to);
        bar.style.left = percent(left);
        bar.style.width = `${parseFloat(percent(right)) - parseFloat(percent(left))}%`;
        if (selectable) {
          bar.type = 'button';
          bar.setAttribute('aria-label', bar.title);
          bar.addEventListener('click', () => onInterval(span));
        }
        track.append(bar);
      }
      if (spans.length) name.setAttribute('aria-label', `${label}, ${spans.length} intervals`);
      grid.append(name, track);
    }
  }
  target.append(grid);
}

function effectValues(holder, effects, { contributions = false } = {}) {
  const list = element('dl', 'ac-effects');
  for (const [id, label, unit] of AXES) {
    list.append(element('dt', '', label), element('dd', '', `${decimal(effects[id])}${contributions ? '' : ` ${unit}`}`));
  }
  holder.append(list);
}

function recordingLabel(recording) {
  return recording.replace(/^teleop_(\d{4}-\d\d-\d\d)T(\d\d)-(\d\d)-(\d\d)(?:\.\d+)?Z\.jsonl$/, '$1 $2:$3:$4 UTC');
}

export function mountActionConcepts(action, dotter) {
  action.innerHTML = `
    <div class="ac-heading"><div><h3>Action Concepts</h3><p>Read motor input and body motion on the same timeline. Label clips to teach a verb.</p></div>
      <button type="button" id="acReload">Refresh recordings</button></div>
    <p class="ac-message" id="acMessage" role="status"></p>
    <div class="ac-layout">
      <section class="ac-card ac-timeline-card" aria-label="Temporal action timeline">
        <div class="ac-card-head"><h3>Temporal timeline</h3><span class="ac-tag" id="acResolution">Teleoperation</span></div>
        <div class="ac-controls">
          <label class="ac-grow">Recording<select id="acRecording"></select></label>
          <label>Window<select id="acWindow"><option value="100">5 s</option><option value="200">10 s</option><option value="400" selected>20 s</option><option value="600">30 s</option></select></label>
          <button type="button" id="acLive" aria-pressed="false">Follow live</button>
        </div>
        <div class="ac-navigation">
          <button type="button" id="acEarlier">Earlier</button>
          <label for="acSeek" class="cm-sr-only">Timeline position</label><input type="range" id="acSeek" min="0" max="0" value="0">
          <button type="button" id="acLater">Later</button>
        </div>
        <div id="acTimeline" class="ac-timeline" aria-label="Stacked feature intervals"></div>
        <p id="acTimelineEmpty" class="ac-muted">Enter Minecraft teleop to start a recording.</p>
      </section>
      <section class="ac-card ac-pattern-card" aria-label="Recurring temporal patterns">
        <div class="ac-card-head"><h3>Recurring patterns</h3><span class="ac-tag" id="acMotifCount">0 matches</span></div>
        <div id="acMotifs" class="ac-motifs"></div>
      </section>
    </div>
    <section class="ac-card ac-teaching" aria-label="Teach an action concept">
      <div class="ac-card-head"><h3>Teach an action</h3><span class="ac-tag" id="acLibraryCount">0 concepts</span></div>
      <div class="ac-controls">
        <label class="ac-grow">Action concept<select id="acConcept"></select></label>
        <form class="ac-controls ac-create" id="acCreate"><label>Name<input name="name" maxlength="48" required placeholder="e.g. WALK"></label><button type="submit">Add concept</button></form>
      </div>
      <div class="ac-teach-grid">
        <section><h4>Structure Dotting</h4><p>Mark an attempted action when all assigned controls are active together.</p>
          <fieldset class="ac-keys" id="acKeys" aria-label="Motor chord"></fieldset><button type="button" id="acSaveKeys">Save controls</button></section>
        <section><h4>Sample Dotting</h4>
          <div class="ac-controls"><button type="button" id="acArm">Start sample</button><button type="button" id="acCancel" hidden>Cancel</button>
          <button type="button" id="acUseWindow">Use timeline window</button></div>
          <div class="ac-controls ac-clip">
            <label>Start · s<input id="acFrom" type="number" min="0" step="0.05"></label>
            <label>End · s<input id="acTo" type="number" min="0" step="0.05"></label>
          </div>
          <div class="ac-controls"><button id="acPositive" class="ac-primary" type="button">Save positive</button>
          <button id="acNegative" type="button">Save negative</button></div>
          <div class="ac-controls"><button id="acLabelPattern" type="button" disabled>Name selected pattern</button>
          <button id="acClearPattern" type="button" hidden>Clear pattern name</button></div>
        </section>
        <section><h4>Concept Dotting</h4><p>When two excluded actions match together, the stronger temporal match wins. Ties suppress both.</p>
          <div id="acConstraints" class="ac-constraints"></div></section>
      </div>
      <div id="acSamples" class="ac-samples"></div>
      <div id="acSampleDetail" hidden></div>
    </section>`;

  dotter.innerHTML = `
    <div class="ac-heading"><div><h3>Skill Dotter</h3><p>Supply a desired body change and inspect the learned skills it activates.</p></div></div>
    <p class="ac-message" id="sdMessage" role="status"></p>
    <details class="ac-architecture" open><summary>Matching architecture</summary>
      <ol><li>Wanting Stream</li><li>Scale effect axes</li><li>Dot product</li><li>Rank learned skills</li><li>Replay and measure</li></ol>
      <p>Score = unit-length wanted vector · mean demonstrated effect. Both vectors use the same scales: 3 blocks for horizontal travel, 1 block for vertical change, 90° yaw and 45° pitch.</p>
    </details>
    <div class="ac-layout ac-dotter-layout">
      <section class="ac-card"><div class="ac-card-head"><h3>Wanting Stream</h3><span class="ac-tag" id="sdSource">Manual</span></div>
        <div class="ac-presets" aria-label="Desired effect presets"><button type="button" data-preset="forward">Move forward</button>
          <button type="button" data-preset="rise">Move up</button><button type="button" data-preset="both">Forward + up</button>
          <button type="button" data-preset="clear">Clear</button></div>
        <form id="sdWanting"><div class="ac-axes"></div>
          <div class="ac-controls"><label>Starting context<select name="context"><option>Grounded</option><option>Airborne</option><option>All starts</option></select></label>
            <button class="ac-primary" type="submit">Rank skills</button></div>
        </form>
        <details class="ac-world-target"><summary>Derive from a world target</summary>
          <p>Projects a target relative to the latest pose in the selected teleop recording.</p>
          <form id="sdTarget" class="ac-controls">
            <label>X<input name="x" type="number" step="any" required></label><label>Y<input name="y" type="number" step="any" required></label>
            <label>Z<input name="z" type="number" step="any" required></label><button type="submit">Use target</button>
          </form>
        </details>
      </section>
      <section class="ac-card"><div class="ac-card-head"><h3>Ranked skills</h3><span id="sdRankCount" class="ac-tag">0 skills</span></div>
        <div id="sdRanks" class="ac-ranks"></div><div id="sdInspector" class="ac-skill-inspector" hidden></div>
        <div id="sdPlayback" class="ac-playback" aria-live="polite" hidden></div>
      </section>
    </div>`;

  const $ = id => (id.startsWith('sd') ? dotter : action).querySelector(`#${id}`);
  const wants = $('sdWanting');
  for (const [id, label, unit] of AXES) {
    const field = element('label', '', `${label} · ${unit}`);
    const input = element('input');
    Object.assign(input, { name: id, type: 'number', step: 'any', value: '0' });
    if (['rise', 'fall'].includes(id)) input.min = '0';
    field.append(input); wants.querySelector('.ac-axes').append(field);
  }
  for (const [key, label] of Object.entries(KEYS)) {
    const chip = element('label', 'ac-key');
    const input = element('input');
    input.type = 'checkbox'; input.value = key;
    chip.append(input, element('span', '', label)); $('acKeys').append(chip);
  }

  let state = { concepts: [], skills: [], ranking: [] };
  let recording = '', view = {}, selectedId = '', rankId = '', sampleId = '';
  let follow = false, followTimer, playbackTimer, token, tab = '', version = 0;
  let clip = null, activePattern = null, taskRunning = false, renderedWanting;
  const selected = () => state.concepts.find(concept => concept.id === selectedId);
  const announce = (message = '', failure = false, panel = tab) => {
    const status = $(panel === 'dotter' ? 'sdMessage' : 'acMessage');
    status.textContent = message;
    status.dataset.error = String(failure);
  };

  async function perform(operation) {
    if (taskRunning) return;
    taskRunning = true;
    try { await operation(); }
    catch (error) { announce(error.message, true); }
    finally { taskRunning = false; renderControls(); }
  }

  function groups(data, includeConcepts = true) {
    return [
      { title: 'Proprioception', tone: 'physical', rows: Object.entries(FEATURES)
        .flatMap(([id, label]) => data.physical?.[id]?.length ? [[label, data.physical[id]]] : []) },
      { title: 'Motor history', tone: 'motor', rows: Object.entries(KEYS)
        .flatMap(([id, key]) => data.motor?.[id]?.length ? [[key, data.motor[id]]] : []) },
      ...(includeConcepts ? [
        { title: 'Structure matches · attempted', tone: 'attempt', rows: state.concepts.flatMap(({ id, name }) =>
          data.attempts?.[id]?.length ? [[name, data.attempts[id]]] : []) },
        { title: 'Learned action activations', tone: 'concept', rows: state.concepts.flatMap(({ id, name }) =>
          data.activations?.[id]?.length ? [[name, data.activations[id]]] : []) },
      ] : []),
    ];
  }

  function renderTimeline() {
    const timeline = $('acTimeline');
    if (!view.recording) { timeline.replaceChildren(); $('acTimelineEmpty').hidden = false; }
    else {
      $('acTimelineEmpty').hidden = true;
      timelineChart(timeline, groups(view), view.from, view.to, { offset: view.base, selection: clip });
      if (view.from != null && !groups(view).some(group => group.rows.length)) {
        timeline.append(element('p', 'ac-muted', 'No movement features or motor input in this window.'));
      }
    }
    const seek = $('acSeek');
    seek.min = String(view.base ?? 0); seek.max = String(view.limit ?? 0); seek.value = String(view.end ?? 0);
    seek.setAttribute('aria-valuetext', `${seconds((view.end ?? 0) - (view.base ?? 0))} seconds`);
    $('acResolution').textContent = view.recording
      ? `${view.dense ? 'Per tick' : 'Legacy · every 10 ticks'}${view.ended ? '' : ' · open journal'}` : 'Teleoperation';
    renderMotifs();
    renderControls();
  }

  function renderMotif(motif, onSelect) {
    const item = element('article', 'ac-motif');
    const title = motif.parts.map(part => FEATURES[part.feature]).join(' · ');
    const header = element(onSelect ? 'button' : 'div', 'ac-motif-label');
    if (onSelect) { header.type = 'button'; header.addEventListener('click', onSelect); }
    const label = view.patternLabels?.[motif.key]?.name;
    header.append(element('span', '', label ?? title), element('strong', '', `×${motif.count}`));
    if (label) header.title = title;
    item.append(header);
    const chart = element('div', 'ac-mini');
    const byFeature = new Map();
    for (const part of motif.parts) {
      if (!byFeature.has(part.feature)) byFeature.set(part.feature, []);
      byFeature.get(part.feature).push(part);
    }
    timelineChart(chart, [{ tone: 'physical', rows: [...byFeature].map(([id, parts]) => [FEATURES[id], parts]) }],
      0, motif.duration, { compact: true });
    item.append(chart);
    return item;
  }

  function renderMotifs() {
    const holder = $('acMotifs');
    holder.replaceChildren();
    const motifs = view.motifs ?? [];
    $('acMotifCount').textContent = `${motifs.length} recurring`;
    if (!motifs.length) holder.append(element('p', 'ac-muted', 'Patterns appear when feature combinations recur in the window.'));
    for (const motif of motifs) holder.append(renderMotif(motif, () => {
      const next = (motif.occurrences.findIndex(item => item.from === clip?.from) + 1) % motif.occurrences.length;
      const occurrence = motif.occurrences[next];
      setClip(occurrence.from, Math.min(view.limit, Math.max(occurrence.to, occurrence.from + 4)), motif.key);
      announce('Pattern occurrence selected for Sample Dotting.');
    }));
  }

  function renderControls() {
    const hasRange = clip && view.recording && clip.to - clip.from >= 4 && clip.to - clip.from <= WINDOW;
    $('acEarlier').disabled = !view.recording || view.start <= view.base || follow;
    $('acLater').disabled = !view.recording || view.end >= view.limit || follow;
    $('acSeek').disabled = !view.recording || follow;
    $('acRecording').disabled = !$('acRecording').options.length || follow;
    $('acArm').textContent = token ? 'Finish sample' : 'Start sample';
    $('acCancel').hidden = !token;
    $('acUseWindow').disabled = view.from == null;
    $('acFrom').disabled = $('acTo').disabled = view.base == null;
    $('acSaveKeys').disabled = !selected();
    $('acLabelPattern').disabled = !activePattern || !selected();
    $('acClearPattern').hidden = !activePattern || view.patternLabels?.[activePattern]?.id !== selectedId;
    $('acPositive').disabled = $('acNegative').disabled = !selected() || !hasRange || Boolean(token);
  }

  function setClip(from, to, pattern = null) {
    activePattern = pattern;
    clip = Number.isFinite(from) && Number.isFinite(to) ? { from, to } : null;
    $('acFrom').value = clip ? seconds(from - view.base) : '';
    $('acTo').value = clip ? seconds(to - view.base) : '';
    renderTimeline();
  }

  async function loadTimeline(end, start) {
    const seq = ++version;
    const range = Number($('acWindow').value);
    const params = { timeline: '1' };
    if (follow) params.live = '1';
    else if (recording) params.recording = recording;
    if (Number.isFinite(end)) Object.assign(params, { from: start ?? end - range, to: end });
    const data = await request(params);
    if (seq !== version) return;
    if (!data.recording || data.recording !== view.recording) { clip = null; activePattern = null; }
    view = data;
    recording = data.recording ?? '';
    if (recording && !Array.from($('acRecording').options).some(option => option.value === recording)) {
      $('acRecording').prepend(new Option(recordingLabel(recording), recording));
    }
    $('acRecording').value = recording;
    if (end === undefined && data.to != null && data.to - data.start !== range && data.start > data.base) {
      return loadTimeline(data.to, data.to - range);
    }
    $('acFrom').value = clip ? seconds(clip.from - view.base) : '';
    $('acTo').value = clip ? seconds(clip.to - view.base) : '';
    renderTimeline();
  }

  async function refreshRecordings() {
    const result = await request({ recordings: '1' });
    $('acRecording').replaceChildren(...result.recordings.map(id => new Option(recordingLabel(id), id)));
    if (!result.recordings.includes(recording)) recording = result.recordings[0] ?? '';
    $('acRecording').value = recording;
  }

  function renderConcept() {
    const concept = selected();
    $('acKeys').disabled = !concept;
    $('acKeys').querySelectorAll('input').forEach(input => { input.checked = concept?.keys.includes(input.value) ?? false; });
    const constraints = $('acConstraints');
    constraints.replaceChildren();
    if (!concept || state.concepts.length < 2) constraints.append(element('span', 'ac-muted', 'Add two action concepts to set an exclusion.'));
    for (const other of state.concepts) {
      if (!concept || other.id === concept.id) continue;
      const label = element('label', 'ac-constraint');
      const input = element('input');
      input.type = 'checkbox'; input.checked = concept.excludes.includes(other.id);
      input.addEventListener('change', () => perform(async () => {
        const restore = !input.checked;
        try {
          await request({}, { op: 'constraint', id: concept.id, other: other.id, enabled: input.checked });
          await refreshAfterSave();
        } catch (error) { input.checked = restore; throw error; }
      }));
      label.append(input, element('span', '', `Exclude ${other.name}`)); constraints.append(label);
    }
    const holder = $('acSamples');
    holder.replaceChildren();
    if (!concept) { renderControls(); return; }
    holder.append(element('h4', '', 'Saved samples'));
    if (!concept.samples.length) holder.append(element('p', 'ac-muted', 'Use a teleop interval to save the first positive or negative sample.'));
    for (const sample of concept.samples) {
      const row = element('div', 'ac-sample-row');
      const badge = element('span', `ac-tag ${sample.label}`, sample.label === 'positive' ? 'Positive' : 'Negative');
      const inspect = element('button', 'ac-link', `${seconds(sample.to - sample.from)} s · ${recordingLabel(sample.recording)}`);
      inspect.type = 'button'; inspect.setAttribute('aria-pressed', String(sampleId === sample.id));
      inspect.addEventListener('click', () => perform(async () => {
        sampleId = sample.id;
        const data = await request({ concept: concept.id, sample: sample.id });
        const detail = $('acSampleDetail');
        detail.replaceChildren(element('h4', '', `${concept.name} · ${sample.label} sample`));
        const chart = element('div', 'ac-timeline');
        timelineChart(chart, groups(data, false), data.from, data.to);
        detail.append(chart, element('p', 'ac-muted',
          `${sample.initial.onGround ? 'Grounded' : sample.initial.onGround === false ? 'Airborne' : 'Unknown'} start · ${sample.playable ? 'Movement replay available' : 'Observation only'}`));
        effectValues(detail, data.effect); detail.hidden = false;
        renderConcept();
      }));
      const remove = element('button', '', 'Remove');
      remove.type = 'button'; remove.setAttribute('aria-label', `Remove ${sample.label} sample at tick ${sample.from}`);
      remove.addEventListener('click', () => perform(async () => {
        await request({}, { op: 'remove-sample', id: concept.id, sample: sample.id });
        if (sampleId === sample.id) { sampleId = ''; $('acSampleDetail').hidden = true; }
        await refreshAfterSave('Sample removed.');
      }));
      row.append(badge, inspect, remove); holder.append(row);
    }
    renderControls();
  }

  function fillWanting(effects = {}) {
    AXES.forEach(([id]) => { wants.elements[id].value = effects[id] ?? 0; });
  }

  function renderRanks() {
    const list = $('sdRanks');
    list.replaceChildren();
    $('sdRankCount').textContent = `${state.ranking.length} ranked`;
    if (!state.ranking.length) list.append(element('p', 'ac-muted', state.skills.length
      ? 'Enter a nonzero desired effect to rank your learned skills.' : 'Save a positive Action sample to build a skill representation.'));
    if (!state.ranking.some(item => item.id === rankId)) rankId = state.ranking[0]?.id ?? '';
    for (const item of state.ranking) {
      const pick = element('button', 'ac-rank');
      pick.type = 'button'; pick.setAttribute('aria-pressed', String(item.id === rankId));
      pick.append(element('strong', '', item.name), element('span', 'ac-muted', `${item.count} sample${item.count === 1 ? '' : 's'} · ${item.context}`),
        element('output', '', decimal(item.score)));
      pick.addEventListener('click', () => { rankId = item.id; renderRanks(); });
      list.append(pick);
    }
    const item = state.ranking.find(skill => skill.id === rankId);
    const holder = $('sdInspector');
    holder.replaceChildren();
    holder.hidden = !item;
    if (item) {
      const skill = state.skills.find(entry => entry.id === item.id);
      holder.append(element('h4', '', `${item.name} · expected effects`));
      effectValues(holder, item.effect);
      const breakdown = element('details', 'ac-score');
      breakdown.append(element('summary', '', 'Dot product contributions'));
      effectValues(breakdown, item.contributions, { contributions: true });
      holder.append(breakdown);
      const conditions = element('details', 'ac-score');
      conditions.append(element('summary', '', 'Effects by starting context'));
      for (const evidence of skill.evidence) {
        conditions.append(element('h4', '', `${evidence.context} · ${evidence.count}`)); effectValues(conditions, evidence.effect);
      }
      holder.append(conditions);
      if (skill.motifs.length) {
        const patterns = element('details', 'ac-score');
        patterns.append(element('summary', '', 'Recurring patterns in positive samples'));
        skill.motifs.forEach(motif => patterns.append(renderMotif(motif)));
        holder.append(patterns);
      }
      const run = element('button', 'ac-primary', 'Replay selected demonstration');
      run.id = 'sdRun'; run.type = 'button';
      run.disabled = !item.playable || item.score <= 0 || isPlaying(state.playback);
      run.addEventListener('click', () => perform(async () => {
        state.playback = await request({}, { op: 'run', id: item.id, wanting: state.wanting.id });
        announce('');
        renderPlayback();
      }));
      holder.append(run);
      if (!item.playable || item.score <= 0) holder.append(element('p', 'ac-muted', item.score <= 0
        ? 'The expected effect has no positive match with this wanting vector.' : 'This context has no supported movement demonstration.'));
    }
    renderPlayback();
  }

  const isPlaying = value => ['starting', 'running'].includes(value?.state);
  function renderPlayback() {
    const holder = $('sdPlayback'), replay = state.playback;
    holder.replaceChildren(); holder.hidden = !replay;
    if (!replay) return;
    const busy = isPlaying(replay);
    const run = $('sdRun');
    if (run) {
      const item = state.ranking.find(skill => skill.id === rankId);
      run.disabled = busy || !item?.playable || item.score <= 0;
    }
    holder.append(element('h4', '', `${replay.name} · ${replay.state}`));
    if (replay.reason) holder.append(element('p', 'ac-muted', replay.reason));
    if (busy) {
      const stop = element('button', '', 'Stop playback'); stop.type = 'button';
      stop.addEventListener('click', () => perform(async () => {
        state.playback = await request({}, { op: 'stop-run' }); renderPlayback();
      }));
      holder.append(stop);
    }
    if (replay.actual) {
      const comparison = element('div', 'ac-feedback');
      for (const [label, values] of [['Demonstrated', replay.expected], ['Observed', replay.actual]]) {
        const section = element('section'); section.append(element('h4', '', label)); effectValues(section, values); comparison.append(section);
      }
      holder.append(comparison);
    }
    clearTimeout(playbackTimer);
    if (busy && tab === 'dotter') playbackTimer = setTimeout(() => {
      void request({ playback: '1' }).then(data => { state.playback = data.playback; renderPlayback(); })
        .catch(error => announce(error.message, true, 'dotter'));
    }, 650);
  }

  async function refreshCatalog(nextId, applyWant = false) {
    state = await request();
    selectedId = state.concepts.some(concept => concept.id === (nextId ?? selectedId))
      ? nextId ?? selectedId : state.concepts[0]?.id ?? '';
    $('acConcept').replaceChildren(...state.concepts.map(concept => new Option(concept.name, concept.id)));
    $('acConcept').value = selectedId;
    $('acLibraryCount').textContent = `${state.concepts.length} concept${state.concepts.length === 1 ? '' : 's'}`;
    $('sdSource').textContent = state.wanting?.source === 'world_target' ? 'World target' : 'Manual';
    if (state.wanting && (applyWant || renderedWanting !== state.wanting.id)) {
      fillWanting(state.wanting.effects);
      wants.elements.context.value = state.wanting.context;
      renderedWanting = state.wanting.id;
    }
    renderConcept(); renderRanks();
  }

  async function refreshAfterSave(message, id) {
    await refreshCatalog(id);
    await loadTimeline(view.end, view.start);
    if (message) announce(message);
  }

  function scheduleFollow() {
    clearTimeout(followTimer);
    if (!follow || tab !== 'action' || document.hidden) return;
    followTimer = setTimeout(async () => {
      try { await loadTimeline(); }
      catch (error) { announce(error.message, true, 'action'); }
      finally { scheduleFollow(); }
    }, 900);
  }

  function setFollow(next) {
    follow = next;
    $('acLive').setAttribute('aria-pressed', String(follow));
    renderControls(); scheduleFollow();
  }

  $('acReload').addEventListener('click', () => perform(async () => {
    await refreshRecordings(); await loadTimeline(); announce('');
  }));
  $('acRecording').addEventListener('change', () => perform(async () => {
    recording = $('acRecording').value; await loadTimeline();
  }));
  $('acWindow').addEventListener('change', () => perform(() => loadTimeline(view.end)));
  $('acEarlier').addEventListener('click', () => perform(() => {
    const width = Number($('acWindow').value);
    return loadTimeline(Math.max(view.base + width, view.end - width));
  }));
  $('acLater').addEventListener('click', () => perform(() => loadTimeline(Math.min(view.limit, view.end + Number($('acWindow').value)))));
  $('acSeek').addEventListener('change', () => perform(() => loadTimeline(Number($('acSeek').value))));
  $('acLive').addEventListener('click', () => perform(async () => {
    setFollow(!follow);
    if (follow) await loadTimeline();
  }));
  $('acConcept').addEventListener('change', () => {
    selectedId = $('acConcept').value; sampleId = ''; $('acSampleDetail').hidden = true; renderConcept(); renderControls();
  });
  $('acCreate').addEventListener('submit', event => {
    event.preventDefault();
    void perform(async () => {
      const field = event.currentTarget?.elements.name ?? $('acCreate').elements.name;
      const result = await request({}, { op: 'create', name: field.value });
      field.value = ''; sampleId = ''; $('acSampleDetail').hidden = true;
      await refreshAfterSave('Action concept added.', result.id);
    });
  });
  $('acSaveKeys').addEventListener('click', () => perform(async () => {
    const keys = Array.from($('acKeys').querySelectorAll('input:checked'), input => input.value);
    await request({}, { op: 'structure', id: selectedId, keys });
    await refreshAfterSave('Motor chord saved.');
  }));
  for (const enabled of [true, false]) {
    $(enabled ? 'acLabelPattern' : 'acClearPattern').addEventListener('click', () => perform(async () => {
      await request({}, { op: 'pattern-label', id: selectedId, pattern: activePattern, enabled });
      await refreshAfterSave(enabled ? 'Pattern named in STM.' : 'Pattern name cleared.');
    }));
  }
  $('acArm').addEventListener('click', () => perform(async () => {
    if (!token) {
      token = (await request({}, { op: 'arm' })).token;
      announce('Sample armed. Perform the action in Minecraft teleop, then finish the sample here.');
      return;
    }
    const result = await request({}, { op: 'finish', token });
    token = null; setFollow(false); recording = result.recording;
    await loadTimeline(result.to, result.from);
    setClip(result.from, result.to);
    announce(result.trimmed ? 'Selected the final 30 seconds. Trim the clip before labeling it.'
      : 'Capture selected. Trim the clip if needed, then save a positive or negative sample.');
  }));
  $('acCancel').addEventListener('click', () => perform(async () => {
    await request({}, { op: 'cancel-capture', token }); token = null; announce('Sample capture cleared.');
  }));
  $('acUseWindow').addEventListener('click', () => setClip(view.from, view.to));
  for (const id of ['acFrom', 'acTo']) $(id).addEventListener('change', () => {
    activePattern = null;
    const from = asNumber($('acFrom'), NaN), to = asNumber($('acTo'), NaN);
    clip = Number.isFinite(from) && Number.isFinite(to) && to > from
      ? { from: view.base + Math.round(from * TICKS), to: view.base + Math.round(to * TICKS) } : null;
    renderTimeline();
  });
  for (const label of ['positive', 'negative']) {
    $(label === 'positive' ? 'acPositive' : 'acNegative').addEventListener('click', () => perform(async () => {
      await request({}, { op: 'sample', label, id: selectedId, recording, ...clip });
      await refreshAfterSave(`${label === 'positive' ? 'Positive' : 'Negative'} sample saved.`);
    }));
  }

  dotter.querySelectorAll('[data-preset]').forEach(button => button.addEventListener('click', () => {
    const preset = button.dataset.preset;
    fillWanting({ forward: ['forward', 'both'].includes(preset) ? 3 : 0, rise: ['rise', 'both'].includes(preset) ? 1 : 0 });
    announce('Desired effect ready. Rank skills to publish it.', false, 'dotter');
  }));
  wants.addEventListener('submit', event => {
    event.preventDefault();
    void perform(async () => {
      const effects = Object.fromEntries(AXES.map(([id]) => [id, asNumber(wants.elements[id], 0)]));
      await request({}, { op: 'wanting', effects, context: wants.elements.context.value });
      rankId = ''; await refreshCatalog(undefined, true); announce('Wanting Stream updated.', false, 'dotter');
    });
  });
  $('sdTarget').addEventListener('submit', event => {
    event.preventDefault();
    void perform(async () => {
      const form = $('sdTarget');
      const target = Object.fromEntries(['x', 'y', 'z'].map(axis => [axis, form.elements[axis].valueAsNumber]));
      await request({}, { op: 'wanting', target, context: wants.elements.context.value, recording });
      rankId = ''; await refreshCatalog(undefined, true); announce('Wanting Stream updated from the world target.', false, 'dotter');
    });
  });

  document.addEventListener('visibilitychange', scheduleFollow);
  renderControls();
  return { openInterval(id, from, to, pattern) {
    return perform(async () => {
      setFollow(false);
      recording = id;
      await refreshCatalog();
      await refreshRecordings();
      if (recording !== id) return;
      const ending = Math.min(from + WINDOW, Math.max(from + 4, to));
      await loadTimeline(ending, from);
      const finish = Math.min(view.limit, ending);
      setClip(Math.max(view.from ?? from, Math.min(from, finish - 4)), finish, pattern);
    });
  }, setVisible(next) {
    if (tab === next) return;
    tab = next;
    clearTimeout(followTimer); clearTimeout(playbackTimer);
    if (!tab) return;
    void (async () => {
      await refreshCatalog();
      if (next === 'action' && tab === next && !taskRunning) {
        await refreshRecordings();
        if (tab !== next) return;
        await loadTimeline(view.recording === recording && !follow ? view.end : undefined);
        scheduleFollow();
      }
    })().catch(error => announce(error.message, true, next));
  } };
}
