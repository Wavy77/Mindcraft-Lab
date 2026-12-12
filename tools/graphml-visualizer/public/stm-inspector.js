import { FEATURES, KEYS, timelineChart } from './action-concepts.js';
import { mountSpatialGraph } from './spatial-graph-view.js';

const element = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
};
const time = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit' });
const decimal = value => Number.isFinite(value) ? value.toFixed(2) : '—';
const material = id => id?.replace(/^minecraft:/, '').replaceAll('_', ' ');
const chord = keys => keys.map(key => KEYS[key] ?? key).join(' + ');
const patternName = key => key.split(/([=~>])/).map(part =>
  ({ '=': ' = ', '~': ' + ', '>': ' → ' })[part] ?? FEATURES[part] ?? part).join('');
function sessionTitle(session) {
  const kind = session.kind === 'graph' ? session.mode === 'once' ? 'View analysis' : 'Graph recording'
    : session.owner === 'LOCAL_BODY' ? 'Direct tele-op' : 'Remote tele-op';
  const world = session.world?.endsWith(':25568') ? 'Superflat'
    : session.world?.endsWith(':25566') ? 'Local world' : session.dimension?.replace('minecraft:', '');
  const duration = session.end == null ? null : Math.max(0, (session.end - session.start) / 1000);
  return [time.format(session.start), kind, world, duration == null ? null : duration < 60
    ? duration.toFixed(1) + ' s' : Math.floor(duration / 60) + ' min ' + Math.floor(duration % 60) + ' s'].filter(Boolean).join(' · ');
}

async function request(params = {}, signal, keep = false) {
  const response = await fetch('/api/stm?' + new URLSearchParams(params), keep ? {
    signal, method: 'POST', headers: { 'Content-Type': 'application/json' },
  } : { signal });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error ?? 'STM Inspector is unavailable. Check the local visualizer.');
  return data;
}

export function mountStmInspector(root, spatialTemplate, openAction) {
  root.innerHTML = [
    '<div class="ac-heading"><h3>STM Inspector</h3><button type="button" data-stm-refresh>Refresh sessions</button></div>',
    '<div class="ac-controls stm-picker"><label class="ac-grow">Session<select data-stm-session></select></label>',
    '<button data-stm-keep type="button" hidden>Keep session</button></div>',
    '<p data-stm-status class="ac-message" role="status"></p>',
    '<div data-stm-content hidden>',
    '<section class="ac-card" aria-label="Episode timeline">',
    '<div class="ac-card-head"><h3>Episode timeline</h3><output data-stm-clock></output></div>',
    '<div class="ac-navigation stm-navigation"><button data-stm-step="-1" type="button">Previous</button>',
    '<input data-stm-seek type="range" min="0" max="0" value="0" aria-label="Episode position">',
    '<button data-stm-step="1" type="button">Next</button></div>',
    '<div data-stm-timeline></div><button data-stm-more type="button" hidden>Show all patterns</button><p data-stm-selection></p>',
    '<button data-stm-action type="button" hidden>Open interval in Action</button>',
    '<details data-stm-raw-lanes hidden><summary>Body features and motor history</summary><div data-stm-lanes></div></details>',
    '</section>',
    '<div class="stm-replay"><section class="ac-card stm-sensors"><h3>Raw frame</h3>',
    '<div class="stm-rays" data-stm-rays role="group" aria-label="49 perception rays"></div>',
    '<p data-stm-ray-detail></p><dl class="stm-pose" data-stm-pose></dl></section>',
    '<section class="ac-card"><h3>Space graph</h3><p data-stm-graph-time></p><div data-stm-graph></div><ul data-stm-patterns></ul></section></div>',
    '<details class="ac-card" data-stm-files hidden><summary>Recording files and formats</summary><dl></dl></details></div>',
  ].join('');
  const $ = name => root.querySelector('[data-stm-' + name + ']');
  const select = $('session'), seek = $('seek'), status = $('status');
  const graphPanel = spatialTemplate.cloneNode(true);
  graphPanel.hidden = false;
  $('graph').append(graphPanel);
  const graph = mountSpatialGraph(graphPanel);
  let visible = false, active, movement, selected, rayIndex = 24, timer, version = 0, frameAbort, windowAbort;
  let currentFrame, currentTick, graphKey, nextWindow, showAll = false;

  function labelFor(span) {
    const pattern = movement?.patterns[span.pattern];
    if (pattern) return pattern.label ?? patternName(span.pattern);
    if (span.kind === 'gap') return 'Body sample unavailable';
    return chord(span.keys ?? []) || 'Unclassified body motion';
  }

  function renderTimeline() {
    const target = $('timeline'), raw = $('raw-lanes');
    target.replaceChildren();
    raw.hidden = !movement;
    if (!movement) return;
    const patterns = new Map(), fallback = new Map();
    for (const span of movement.elements) {
      const track = span.kind === 'pattern' ? patterns : fallback;
      const key = span.pattern ?? labelFor(span);
      if (!track.has(key)) track.set(key, []);
      track.get(key).push(span);
    }
    const ranked = [...patterns].sort(([a, first], [b, second]) => {
      const left = movement.patterns[a], right = movement.patterns[b];
      return Number(Boolean(right.label)) - Number(Boolean(left.label)) || second.length - first.length
        || left.parts.length - right.parts.length || a.localeCompare(b);
    });
    const patternRows = (showAll ? ranked : ranked.slice(0, 8)).map(([, spans]) => [labelFor(spans[0]), spans]);
    $('more').hidden = ranked.length <= 8;
    $('more').textContent = showAll ? 'Show fewer patterns' : 'Show all ' + ranked.length + ' patterns';
    $('more').setAttribute('aria-expanded', String(showAll));
    const options = { offset: active.base, selection: selected, onInterval: span => {
      selected = span;
      seek.value = String(Math.max(movement.from, span.from));
      renderTimeline();
      void refreshFrame();
    } };
    timelineChart(target, [
      { title: 'Recognized patterns', rows: patternRows, tone: 'concept' },
      { title: 'Raw intervals', rows: [...fallback], tone: 'motor' },
    ], movement.from, movement.to, options);
    timelineChart($('lanes'), [
      { title: 'Proprioception', rows: Object.entries(movement.physical).map(([key, spans]) => [FEATURES[key] ?? key, spans]), tone: 'physical' },
      { title: 'Motor input', rows: Object.entries(movement.motor).map(([key, spans]) => [KEYS[key] ?? key, spans]), tone: 'motor' },
    ], movement.from, movement.to, options);
    const pattern = movement.patterns[selected?.pattern];
    $('selection').textContent = selected
      ? [labelFor(selected), pattern?.label ? patternName(selected.pattern) : null,
        ((selected.from - active.base) / 20).toFixed(2) + '–' + ((selected.to - active.base) / 20).toFixed(2) + ' s'].filter(Boolean).join(' · ')
      : '';
    $('action').hidden = !selected;
  }

  function rayDetails(frame) {
    const cell = frame?.vision?.cells?.[rayIndex];
    $('ray-detail').textContent = cell
      ? 'Cell ' + (rayIndex + 1) + ' · ' + (cell.type === 'block'
        ? material(cell.block) + ' [' + [cell.x, cell.y, cell.z].join(', ') + '] · ' + decimal(cell.distance) + ' blocks'
          + (cell.fluid && cell.fluid !== 'empty' ? ' · ' + material(cell.fluid) : '')
        : cell.type === 'miss' ? 'Clear miss' : 'Unavailable')
      : frame?.visionError ? 'Ray frame could not be read.' : 'No ray frame at this tick.';
  }

  function renderFrame(frame) {
    currentFrame = frame;
    $('rays').replaceChildren(...(frame?.vision?.cells ?? []).map((cell, index) => {
      const label = cell.type === 'block' ? material(cell.block) : cell.type === 'miss' ? 'Clear miss' : 'Unavailable';
      const button = element('button', 'stm-ray stm-' + cell.type, cell.type === 'block' ? label.slice(0, 2).toUpperCase() : '·');
      button.type = 'button';
      button.title = 'Cell ' + (index + 1) + ' · ' + label;
      button.setAttribute('aria-label', button.title);
      button.setAttribute('aria-pressed', String(index === rayIndex));
      button.addEventListener('click', () => {
        rayIndex = index;
        for (const item of $('rays').children) item.setAttribute('aria-pressed', String(item === button));
        rayDetails(currentFrame);
      });
      return button;
    }));
    rayDetails(frame);
    const pose = frame?.pose, motor = frame?.motor;
    const pairs = [];
    if (pose) {
      pairs.push(['Body sample', pose.tick === currentTick ? 'This tick' : 'Last recorded at tick ' + pose.tick],
        ['Feet', [pose.x, pose.y, pose.z].map(decimal).join(', ')], ['Yaw / pitch', decimal(pose.yaw) + '° / ' + decimal(pose.pitch) + '°'],
        ['Grounded', pose.on_ground == null ? '—' : pose.on_ground ? 'Yes' : 'No'], ['Horizontal speed', decimal(pose.horizontal_speed) + ' blocks/s']);
      if (Number.isFinite(pose.velocity_x)) pairs.push(['Velocity', [pose.velocity_x, pose.velocity_y, pose.velocity_z].map(decimal).join(', ') + ' blocks/tick']);
    }
    if (motor) pairs.push(['Controls', chord(Object.keys(KEYS).filter(key => motor[key] === true)) || 'Released'],
      ['Mouse', decimal(motor.mouse_dx) + ', ' + decimal(motor.mouse_dy)]);
    $('pose').replaceChildren(...pairs.flatMap(([key, value]) => [element('dt', '', key), element('dd', '', value)]));
    const graphFrame = frame?.graph;
    const key = graphFrame && [active?.id, graphFrame.tick, graphFrame.observedAt].join(':');
    if (key !== graphKey) {
      graphKey = key;
      graph.update(graphFrame?.result && { ...graphFrame.result, contextId: active?.id + ':' + (graphFrame.result.contextId ?? '') });
      $('patterns').replaceChildren(...(graphFrame?.result?.patterns ?? []).slice(0, 6).map(pattern => {
        const names = [...new Set((pattern.nodes ?? []).map(node => material(node.blockId)).filter(Boolean))].join(' · ');
        return element('li', '', names || (pattern.matchType === 'relation' ? 'Relation graphlet' : 'Shape graphlet'));
      }));
    }
    graphPanel.hidden = !graphFrame;
    $('graph-time').textContent = graphFrame
      ? graphFrame.tick == null ? time.format(graphFrame.observedAt) : 'Analyzed ray frame at tick ' + graphFrame.tick
      : 'No graph analysis for this part of the episode.';
  }

  async function refreshFrame() {
    if (!visible || !active) return;
    currentTick = Number(seek.value);
    const tick = currentTick, id = active.id;
    $('clock').textContent = active.kind === 'graph' ? 'Graph ' + (active.graphCount ? tick + 1 : 0) + ' of ' + (active.graphCount ?? 0)
      : ((tick - active.base) / 20).toFixed(2) + ' s · tick ' + tick;
    seek.setAttribute('aria-valuetext', $('clock').textContent);
    for (const button of root.querySelectorAll('[data-stm-step]')) {
      button.disabled = Number(button.dataset.stmStep) < 0 ? tick <= active.base : tick >= active.limit;
    }
    if (active.state === 'ready' && active.kind === 'teleop' && (!movement || tick < movement.from || tick > movement.to)
      && nextWindow !== tick) {
      nextWindow = tick;
      windowAbort?.abort();
      const controller = windowAbort = new AbortController();
      void request({ session: id, tick, window: 1 }, controller.signal).then(value => {
        if (controller !== windowAbort || active?.id !== id) return;
        movement = value; renderTimeline();
      }).catch(error => { if (error.name !== 'AbortError') status.textContent = error.message; })
        .finally(() => { if (controller === windowAbort) nextWindow = null; });
    }
    frameAbort?.abort();
    const controller = frameAbort = new AbortController();
    try {
      const data = await request({ session: id, tick }, controller.signal);
      if (controller === frameAbort && active?.id === id) renderFrame(data);
    } catch (error) { if (error.name !== 'AbortError') status.textContent = error.message; }
  }

  async function openSession(id, preserve = false) {
    const started = ++version;
    clearTimeout(timer);
    if (!id) { $('content').hidden = true; status.textContent = 'No STM sessions yet.'; return; }
    if (!preserve) {
      frameAbort?.abort(); windowAbort?.abort();
      $('content').hidden = true;
      active = movement = selected = null; nextWindow = null; showAll = false;
      $('more').hidden = true;
      $('keep').hidden = true;
      $('selection').textContent = ''; $('action').hidden = true;
      status.textContent = 'Opening session…';
    }
    const data = await request({ session: id });
    if (started !== version || !visible) return;
    active = data;
    $('keep').hidden = data.kind !== 'teleop';
    $('keep').disabled = data.kept;
    $('keep').textContent = data.kept ? 'Session kept' : 'Keep session';
    $('content').hidden = false;
    seek.min = data.base; seek.max = data.limit;
    seek.value = preserve ? Math.max(data.base, Math.min(data.limit, Number(seek.value)))
      : Math.min(data.limit, data.base + Number(data.kind === 'teleop'));
    $('files').hidden = !data.files;
    if (data.files) $('files').querySelector('dl').replaceChildren(...Object.entries(data.files).flatMap(([role, value]) => [
      element('dt', '', role), element('dd', '', value.file + ' · ' + value.schema + (value.fallback ? ' · fallback ' + value.fallback : '')),
    ]));
    status.textContent = data.error ?? { processing: 'Building movement and space tracks from this recording…',
      recording: 'Journal is open. Raw frames are available.',
      interrupted: 'No recent writes or closing event. Recorded raw frames are available.' }[data.state] ?? '';
    if (!preserve || !movement) renderTimeline();
    await refreshFrame();
    if (visible && started === version && ['processing', 'recording'].includes(data.state)) {
      timer = setTimeout(() => void run(() => openSession(id, true)), 1500);
    }
  }

  async function refresh() {
    const { sessions } = await request();
    if (!visible) return;
    const previous = select.value;
    select.replaceChildren(...sessions.map(session => new Option(sessionTitle(session), session.id)));
    if (sessions.some(session => session.id === previous)) select.value = previous;
    else if (sessions.some(session => session.kind === 'teleop')) select.value = sessions.find(session => session.kind === 'teleop').id;
    await openSession(select.value);
  }

  async function run(operation) {
    try { await operation(); } catch (error) { status.textContent = error.message; }
  }
  $('refresh').addEventListener('click', () => void run(refresh));
  $('more').addEventListener('click', () => { showAll = !showAll; renderTimeline(); });
  $('keep').addEventListener('click', () => void run(async () => {
    const id = active?.id;
    if (!id) return;
    await request({ session: id }, undefined, true);
    if (active?.id === id) {
      $('keep').disabled = true;
      $('keep').textContent = 'Session kept';
    }
  }));
  select.addEventListener('change', () => void run(() => openSession(select.value)));
  seek.addEventListener('input', () => void refreshFrame());
  for (const button of root.querySelectorAll('[data-stm-step]')) button.addEventListener('click', () => {
    seek.value = Number(seek.value) + Number(button.dataset.stmStep);
    void refreshFrame();
  });
  $('action').addEventListener('click', () => {
    if (selected && active?.kind === 'teleop') openAction(active.id, selected.from, selected.to, selected.pattern);
  });

  return { setVisible(next) {
    if (visible === next) return;
    visible = next;
    if (visible) void run(refresh);
    else {
      ++version;
      clearTimeout(timer);
      frameAbort?.abort(); windowAbort?.abort();
    }
  } };
}
