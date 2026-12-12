const get = id => document.getElementById(id);
const monitor = get('parkour-monitor');
const channels = get('parkour-channel');
const canvas = get('parkour-grid');
const format = value => Number.isFinite(value) ? value.toFixed(2) : '—';
let frame, revision, timer;

function table(id, labels, rows) {
  const content = [labels, ...rows].map((values, index) => {
    const row = document.createElement('tr');
    for (const [column, value] of values.entries()) {
      const cell = document.createElement(!index || !column ? 'th' : 'td');
      if (cell.tagName === 'TH') cell.scope = index ? 'row' : 'col';
      cell.textContent = value;
      row.append(cell);
    }
    return row;
  });
  get(id).replaceChildren(...content);
}

function drawGrid() {
  if (!frame) return;
  const { center, width, channels: ids, cells } = frame.spatial;
  const ctx = canvas.getContext('2d');
  const cellSize = canvas.width / width;
  const selected = ids.indexOf(channels.value);
  ctx.fillStyle = '#111a17';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  for (const [index, activation] of cells) {
    if (index % ids.length !== selected) continue;
    const plot = Math.floor(index / ids.length);
    ctx.fillStyle = activation < 0 ? `rgba(234,153,103,${-activation})` : `rgba(157,233,192,${activation})`;
    ctx.fillRect((plot % width) * cellSize, Math.floor(plot / width) * cellSize, cellSize - 1, cellSize - 1);
  }
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 2;
  const middle = Math.floor(width / 2);
  ctx.strokeRect(middle * cellSize, middle * cellSize, cellSize - 1, cellSize - 1);
  const gx = Math.floor(frame.target.x) - center.x + middle, gz = Math.floor(frame.target.z) - center.z + middle;
  if (gx >= 0 && gx < width && gz >= 0 && gz < width) {
    ctx.strokeStyle = '#eac778';
    ctx.strokeRect(gx * cellSize + 3, gz * cellSize + 3, cellSize - 7, cellSize - 7);
  }
  canvas.setAttribute('aria-label', `${channels.value} across local world columns centered on ${center.x}, ${center.z}`);
  get('parkour-grid-label').textContent = `North ↑ · Andy at (${center.x}, ${center.z}) · Target in gold when in range`;
}

function render(status) {
  frame = status?.current;
  get('parkour-reading').hidden = !frame;
  const info = get('parkour-status');
  if (!status) { info.textContent = 'Waiting for a PARKOUR V1 run.'; return; }
  if (status.state === 'finished') info.textContent = `Run finished · ${status.reason ?? ''} · ${status.updates} total updates`;
  else info.textContent = frame ? `Decision ${frame.step} · Target (${frame.target.x}, ${frame.target.y}, ${frame.target.z})`
    : 'Searching for a tree coordinate.';
  if (!frame) return;
  const choice = channels.value;
  if (Array.from(channels.options, option => option.value).join() !== frame.spatial.channels.join()) {
    channels.replaceChildren(...frame.spatial.channels.map(id => new Option(id, id)));
    channels.value = frame.spatial.channels.includes(choice) ? choice : 'SURFACE';
  }
  drawGrid();
  const last = status.completed;
  const step = last ? ` · Step ${last.step}` : '';
  table('parkour-effects', ['Effect', 'Wanting', `Observed${step}`], Object.entries(frame.wanting)
    .map(([id, value]) => [id, format(value), format(last?.outcome?.actual?.[id])]));
  table('parkour-rewards', ['Component', 'Value estimate', `Reward${step}`, 'Weight'], Object.entries(frame.critic.values)
    .map(([id, value]) => [id, format(value), format(last?.reward?.[id]), format(frame.critic.rewardWeights[id])]));
  table('parkour-actions', ['Concept', 'Activation'], Object.entries(frame.actions)
    .map(([id, value]) => [frame.actionNames[id] ?? id, format(value)]));
  const skill = frame.selected?.name ?? 'No matching skill';
  const outcome = last?.outcome;
  const end = outcome?.poses?.at(-1);
  const at = end ? ` · End (${format(end.x)}, ${format(end.y)}, ${format(end.z)}) · Health ${format(end.health)}` : '';
  get('parkour-outcome').textContent = outcome ? `${skill} · Last outcome from ${last.selected?.name ?? 'no matching skill'}${step} · ${outcome.reason || outcome.state}${at}` : skill;
  displayParkourTimeline(get('parkour-keys'), outcome?.keyLanes ?? frame.timeline?.motor,
    outcome ? 0 : frame.timeline?.from, outcome?.ticks ?? frame.timeline?.to);
}

async function refresh() {
  try {
    const response = await fetch('./api/autoporting/parkour', { cache: 'no-store' });
    if (!response.ok) throw new Error();
    const status = await response.json();
    const key = status ? `${status.requestId}/${status.time}/${status.state}` : 'idle';
    if (key !== revision) { revision = key; render(status); }
  } catch {
    revision = undefined;
    get('parkour-status').textContent = 'PARKOUR telemetry is unavailable.';
  } finally {
    if (monitor.open) timer = setTimeout(refresh, 750);
  }
}
monitor.addEventListener('toggle', () => {
  clearTimeout(timer);
  if (monitor.open) void refresh();
});
channels.addEventListener('change', drawGrid);

function displayParkourTimeline(container, lanes, from, to) {
  const labels = { forward: 'W', backward: 'S', left: 'A', right: 'D',
    jump: 'Space', sprint: 'Ctrl', sneak: 'Shift', look: 'Mouse', attack: 'LMB', use: 'RMB' };
  const rows = from < to ? Object.entries(lanes ?? {}).map(([key, spans]) => {
    const row = document.createElement('div');
    const label = document.createElement('span');
    const track = document.createElement('div');
    row.className = 'parkour-key-row';
    label.textContent = labels[key] ?? key;
    track.className = 'parkour-key-track';
    for (const span of spans) {
      const mark = document.createElement('span');
      mark.style.left = `${100 * (span.from - from) / (to - from)}%`;
      mark.style.width = `${100 * (span.to - span.from) / (to - from)}%`;
      mark.title = `Ticks ${span.from}–${span.to}`;
      track.append(mark);
    }
    row.append(label, track);
    return row;
  }) : [];
  container.replaceChildren(...(rows.length ? rows : [document.createTextNode('No active inputs in this window.')]));
}
