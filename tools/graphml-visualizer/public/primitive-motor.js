import { CONTROLS, ReplayClock, demoRecording, frameAt, parseMotorLog, tickAt, timeAtTick, upperBound } from './motor-replay.js';

const seconds = ms => `${(ms / 1000).toFixed(3)} s`;
const positions = [[310, 230], [650, 230], [120, 370], [240, 370], [360, 370], [480, 370], [600, 370], [720, 370], [840, 370]];

export function mountPrimitiveMotor(root) {
  root.innerHTML = `
    <div class="motor-shell">
      <header class="motor-header"><div><p class="eyebrow">Activation replay</p><h2>Primitive Motor</h2><p>Each node lights for the time its control is held.</p></div><span class="motor-badge" id="motorQuality">No recording</span></header>
      <div class="motor-load"><label class="file-control"><input id="motorFile" type="file" accept=".jsonl,.txt,application/json,text/plain"><span>Load Motor Log</span></label><button id="motorDemo" type="button">Synthetic demo</button><span>Adaptive learning journal / raw episode / keystroke text / BODY debug log</span></div>
      <p class="motor-notice" id="motorNotice" role="status">Load a recording, or try the synthetic tower rhythm.</p>
      <section class="motor-network" aria-label="Applied control activations">
        <svg viewBox="0 0 960 450" role="img" aria-label="Motor output connected to nine control nodes">
          <g class="motor-links">${CONTROLS.map(([key], i) => `<path data-link="${key}" d="M480 115 Q480 175 ${positions[i][0]} ${positions[i][1]}"/>`).join('')}</g>
          <g class="motor-root" transform="translate(480 85)"><rect x="-185" y="-40" width="370" height="80" rx="28"/><text id="motorTask" text-anchor="middle" y="-4">Motor output</text><text id="motorTaskState" class="motor-subtext" text-anchor="middle" y="20">Awaiting recording</text></g>
          ${CONTROLS.map(([key, label, binding], i) => `<g class="motor-node" data-control="${key}" transform="translate(${positions[i][0]} ${positions[i][1]})" tabindex="0" role="img" aria-label="${label}: released"><circle class="motor-halo" r="49"/><circle class="motor-disc" r="39"/><text text-anchor="middle" y="-1">${binding}</text><text class="motor-subtext" text-anchor="middle" y="19">${label}</text><title>${label} / ${binding}</title></g>`).join('')}
        </svg>
        <div class="motor-inspect" id="motorInspect">Hover a node or timeline hold to inspect its duration.</div>
      </section>
      <section class="motor-transport" aria-label="Playback controls">
        <div class="motor-buttons"><button id="motorPlay" type="button" disabled>Play</button><button id="motorRestart" type="button" disabled>Restart</button><button id="motorPrev" type="button" disabled aria-label="Previous client tick">−1 tick</button><button id="motorNext" type="button" disabled aria-label="Next client tick">+1 tick</button><label>Speed<select id="motorSpeed"><option value="0.25">0.25×</option><option value="0.5">0.5×</option><option value="1" selected>1× · original timing</option><option value="2">2×</option></select></label></div>
        <div class="motor-readout"><strong id="motorTime">0.000 s / 0.000 s</strong><span id="motorTick">Tick —</span><span id="motorSource">—</span></div>
        <input id="motorSeek" type="range" min="0" max="1" step="0.01" value="0" disabled aria-label="Recording position">
      </section>
      <section class="motor-timeline-section"><div class="motor-timeline-header"><h3>Control holds</h3><label>Window<select id="motorWindow"><option value="0">Whole recording</option><option value="10000">10 seconds</option><option value="30000">30 seconds</option></select></label><span id="motorWindowLabel"></span></div><div class="motor-timeline" id="motorTimeline" tabindex="0" role="slider" aria-label="Seek control timeline" aria-valuemin="0" aria-valuemax="1" aria-valuenow="0"><canvas id="motorCanvas"></canvas><div class="motor-playhead" id="motorPlayhead"></div></div><p class="motor-help">Click or drag to seek. Arrow keys step one tick. Playback pauses when this view or browser tab is hidden.</p></section>
      <footer class="motor-footer" id="motorFilename">Replay only · no controls are sent to Minecraft</footer>
    </div>`;
  const $ = id => root.querySelector(`#${id}`);
  const clock = new ReplayClock();
  let recording = null, raf = 0, visible = !root.hidden, loadId = 0;
  let windowStart = 0, windowEnd = 1, drawnWindow = '', hoverKey = null;
  const nodes = new Map([...root.querySelectorAll('[data-control]')].map(node => [node.dataset.control, node]));
  const links = new Map([...root.querySelectorAll('[data-link]')].map(node => [node.dataset.link, node]));
  const timeline = $('motorTimeline'), canvas = $('motorCanvas');

  function pause() {
    clock.pause(performance.now(), recording?.duration);
    cancelAnimationFrame(raf); raf = 0;
    $('motorPlay').textContent = 'Play';
  }
  function seek(ms) {
    pause(); clock.seek(ms, performance.now(), recording.duration); render();
  }
  function play() {
    if (!recording || !visible || document.hidden) return;
    if (clock.playing) { pause(); render(); return; }
    if (clock.position >= recording.duration) clock.seek(0, performance.now(), recording.duration);
    clock.play(performance.now()); $('motorPlay').textContent = 'Pause';
    raf = requestAnimationFrame(animate);
  }
  function animate() {
    render();
    if (clock.now(performance.now(), recording.duration) >= recording.duration) { pause(); render(); }
    else raf = requestAnimationFrame(animate);
  }
  function load(next) {
    pause(); recording = next; drawnWindow = '';
    clock.seek(0, performance.now(), next.duration);
    $('motorQuality').textContent = next.quality;
    $('motorNotice').textContent = next.warnings.join(' ') || 'Original monotonic timestamps. Held-state changes are shown at the next browser frame.';
    $('motorFilename').textContent = `${next.filename} · ${next.frames.length - 1} input samples · replay only`;
    $('motorTask').textContent = /adaptive.?tower/i.test(next.command) ? 'Adaptive tower-up' : 'Motor output';
    $('motorTask').querySelector('title')?.remove();
    root.querySelector('.motor-root').setAttribute('aria-label', next.command);
    $('motorSeek').max = String(next.duration);
    timeline.setAttribute('aria-valuemax', String(next.duration / 1000));
    ['motorPlay', 'motorRestart', 'motorPrev', 'motorNext', 'motorSeek'].forEach(id => { $(id).disabled = false; });
    render();
  }
  function inspect(key, ms) {
    if (!recording || !key) return;
    const holds = recording.intervals[key];
    const hold = holds[upperBound(holds, ms, 'start') - 1];
    const label = CONTROLS.find(control => control[0] === key)[1];
    $('motorInspect').textContent = hold && ms < hold.end
      ? `${label} held · ${seconds(hold.start)} → ${seconds(hold.end)} · duration ${seconds(hold.end - hold.start)}`
      : `${label} released at ${seconds(ms)}`;
  }
  function render() {
    if (!recording) return;
    const ms = clock.now(performance.now(), recording.duration), frame = frameAt(recording, ms);
    for (const [key, label] of CONTROLS) {
      const held = frame.motor[key];
      nodes.get(key).classList.toggle('held', held);
      nodes.get(key).setAttribute('aria-label', `${label}: ${held ? 'held' : 'released'}`);
      links.get(key).classList.toggle('held', held);
    }
    root.querySelector('.motor-root').classList.toggle('held', ms < recording.duration);
    $('motorTaskState').textContent = ms >= recording.duration ? 'Recording ended · controls released' : clock.playing ? 'Replaying applied controls' : 'Paused · applied controls';
    $('motorTime').textContent = `${seconds(ms)} / ${seconds(recording.duration)}`;
    const tick = tickAt(recording, ms);
    $('motorTick').textContent = `Client tick ${tick ?? '—'}${recording.clock === 'ticks' ? ' · reconstructed' : ''}`;
    $('motorSource').textContent = frame.context
      ? `${frame.source || '—'} · ${frame.context.motor_phase || '—'} · revision ${frame.context.policy_revision ?? '—'}`
      : frame.source || recording.quality;
    $('motorSeek').value = String(ms);
    timeline.setAttribute('aria-valuenow', String(ms / 1000));
    timeline.setAttribute('aria-valuetext', `${seconds(ms)}, client tick ${tick ?? 'unknown'}`);
    const size = Number($('motorWindow').value);
    windowStart = size ? Math.floor(Math.min(ms, recording.duration - 0.001) / size) * size : 0;
    windowEnd = size ? Math.min(recording.duration, windowStart + size) : recording.duration;
    if (`${windowStart}:${windowEnd}` !== drawnWindow) drawTimeline();
    const width = timeline.clientWidth, left = 90, right = 18;
    $('motorPlayhead').style.left = `${left + (ms - windowStart) / (windowEnd - windowStart) * (width - left - right)}px`;
    if (hoverKey) inspect(hoverKey, ms);
  }
  function drawTimeline() {
    if (!recording || !timeline.clientWidth) return;
    drawnWindow = `${windowStart}:${windowEnd}`;
    const w = timeline.clientWidth, h = 280, ratio = window.devicePixelRatio || 1;
    canvas.width = Math.round(w * ratio); canvas.height = h * ratio;
    canvas.style.width = `${w}px`; canvas.style.height = `${h}px`;
    const ctx = canvas.getContext('2d'); ctx.scale(ratio, ratio);
    ctx.fillStyle = '#111820'; ctx.fillRect(0, 0, w, h);
    const x = ms => 90 + (ms - windowStart) / (windowEnd - windowStart) * (w - 108);
    ctx.font = '11px ui-monospace, monospace';
    for (let i = 0; i <= 4; i++) {
      const ms = windowStart + (windowEnd - windowStart) * i / 4;
      ctx.strokeStyle = '#263440'; ctx.beginPath(); ctx.moveTo(x(ms), 23); ctx.lineTo(x(ms), h); ctx.stroke();
      ctx.fillStyle = '#97aabb'; ctx.textAlign = i === 4 ? 'right' : 'left'; ctx.fillText(`${(ms / 1000).toFixed(2)}s`, x(ms), 15);
    }
    CONTROLS.forEach(([key, label, binding], i) => {
      const y = 34 + i * 27;
      ctx.textAlign = 'left'; ctx.fillStyle = '#adc0ce'; ctx.fillText(binding, 12, y + 11);
      ctx.fillStyle = '#192530'; ctx.fillRect(90, y, w - 108, 16);
      ctx.fillStyle = key === 'jump' ? '#8d9bff' : key === 'use' ? '#54e5c1' : '#64b5ed';
      for (const hold of recording.intervals[key]) {
        if (hold.end <= windowStart) continue;
        if (hold.start >= windowEnd) break;
        const left = x(Math.max(windowStart, hold.start)), right = x(Math.min(windowEnd, hold.end));
        ctx.fillRect(left, y, Math.max(0.5, right - left), 16);
      }
    });
    $('motorWindowLabel').textContent = `${seconds(windowStart)} – ${seconds(windowEnd)}`;
  }
  function step(direction) {
    if (!recording) return;
    const ms = clock.now(performance.now(), recording.duration), tick = tickAt(recording, ms);
    const target = timeAtTick(recording, (tick ?? 0) + direction);
    seek(direction > 0 && target <= ms ? recording.duration : target);
  }
  $('motorFile').addEventListener('change', async event => {
    const file = event.target.files[0], id = ++loadId;
    if (!file) return;
    pause();
    try {
      if (file.size > 64 * 1024 * 1024) throw new Error('Choose a recording smaller than 64 MiB for this demo.');
      const parsed = parseMotorLog(await file.text(), file.name);
      if (id === loadId) load(parsed);
    } catch (error) { if (id === loadId) $('motorNotice').textContent = error.message; }
    event.target.value = '';
  });
  $('motorDemo').addEventListener('click', () => { loadId++; load(demoRecording()); });
  $('motorPlay').addEventListener('click', play);
  $('motorRestart').addEventListener('click', () => seek(0));
  $('motorPrev').addEventListener('click', () => step(-1));
  $('motorNext').addEventListener('click', () => step(1));
  $('motorSeek').addEventListener('input', event => seek(Number(event.target.value)));
  $('motorSpeed').addEventListener('change', event => { clock.setSpeed(Number(event.target.value), performance.now(), recording?.duration); render(); });
  $('motorWindow').addEventListener('change', () => { drawnWindow = ''; render(); });
  for (const [key, node] of nodes) {
    node.addEventListener('pointerenter', () => { hoverKey = key; inspect(key, clock.now(performance.now(), recording?.duration)); });
    node.addEventListener('pointerleave', () => { hoverKey = null; });
    node.addEventListener('focus', () => { hoverKey = key; inspect(key, clock.now(performance.now(), recording?.duration)); });
    node.addEventListener('blur', () => { hoverKey = null; });
  }
  function pointerPosition(event) {
    const rect = timeline.getBoundingClientRect();
    return { ms: windowStart + Math.max(0, Math.min(1, (event.clientX - rect.left - 90) / (rect.width - 108))) * (windowEnd - windowStart), key: CONTROLS[Math.floor((event.clientY - rect.top - 34) / 27)]?.[0] };
  }
  timeline.addEventListener('pointerdown', event => { if (!recording) return; timeline.setPointerCapture(event.pointerId); seek(pointerPosition(event).ms); });
  timeline.addEventListener('pointermove', event => { if (!recording) return; const p = pointerPosition(event); if (timeline.hasPointerCapture(event.pointerId)) seek(p.ms); inspect(p.key, p.ms); });
  timeline.addEventListener('pointerup', event => { if (timeline.hasPointerCapture(event.pointerId)) timeline.releasePointerCapture(event.pointerId); });
  timeline.addEventListener('keydown', event => {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); step(event.key === 'ArrowRight' ? 1 : -1); }
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { pause(); render(); } });
  new ResizeObserver(() => { drawnWindow = ''; render(); }).observe(timeline);
  return { setVisible(value) { visible = value; if (!value) { pause(); render(); } else { drawnWindow = ''; render(); } } };
}
