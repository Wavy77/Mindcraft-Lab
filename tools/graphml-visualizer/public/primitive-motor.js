import { CONTROLS, ReplayClock, demoRecording, frameAt, parseMotorLog, tickAt, timeAtTick, upperBound } from './motor-replay.js';
import { mountLiveMotors } from './live-motors.js';
import { mountLearning } from './learning.js';

const seconds = ms => `${(ms / 1000).toFixed(3)} s`;
const positions = [[310, 230], [650, 230], [120, 370], [240, 370], [360, 370], [480, 370], [600, 370], [720, 370], [840, 370]];
const extraControls = [['hotbar_slot', 'HOTBAR', '1–9'], ['mouse', 'LOOK', 'Mouse']];
const allControls = [...CONTROLS, ...extraControls];
const allPositions = [...positions, [350, 510], [610, 510]];

export function mountPrimitiveMotor(root) {
  root.innerHTML = `
    <div class="motor-shell">
      <header class="motor-header"><div><p class="eyebrow">Native control outputs</p><h2>Primitive Motor</h2></div><span class="motor-badge" id="motorQuality">Source wiring</span></header>
      <div class="motor-mode-switch" role="group" aria-label="Motor view">
        <button id="motorWiringMode" type="button" aria-pressed="true">Keystroke connections</button>
        <button id="motorRecordingMode" type="button" aria-pressed="false">Recording replay</button>
        <button id="motorLiveMode" type="button" aria-pressed="false">Live controls</button>
        <button id="motorLearningMode" type="button" aria-pressed="false">Learning V1</button>
      </div>
      <section class="live-motors" id="motorLive" aria-label="Live motor controls" hidden></section>
      <div class="learning-mode" id="motorLearning" hidden></div>
      <div class="motor-inspection" id="motorInspection">
      <div class="motor-wiring-controls" id="motorWiringControls"><label for="motorPrimitive">Primitive</label><select id="motorPrimitive" disabled><option>Loading primitives…</option></select><button id="motorReloadSources" type="button">Reload sources</button><span class="motor-connection-key">Connected output</span></div>
      <div class="motor-load" id="motorLoad" hidden><label class="file-control"><input id="motorFile" type="file" accept=".jsonl,.txt,application/json,text/plain"><span>Load Motor Log</span></label><button id="motorDemo" type="button">Synthetic demo</button><span>Adaptive learning journal / raw episode / keystroke text / BODY debug log</span></div>
      <p class="motor-notice" id="motorNotice" role="status">Load a recording, or try the synthetic tower rhythm.</p>
      <section id="motorSequence" class="motor-sequence" aria-label="Primitive execution order">
        <div class="motor-sequence-header"><h3>Input order</h3><div class="motor-mode-switch" role="group" aria-label="Connection scope"><button id="motorOrderMode" type="button" aria-pressed="true">Execution order</button><button id="motorAllMode" type="button" aria-pressed="false">All connections</button></div></div>
        <p id="motorSequenceFlow" class="motor-sequence-flow"></p>
        <ol id="motorPhases" class="motor-phases"></ol>
        <p id="motorPhaseCondition" class="motor-phase-condition" aria-live="polite"></p>
        <p id="motorPhaseRepeat" class="motor-phase-repeat" hidden></p>
        <div class="motor-phase-legend"><span class="phase-hold-key">Held together</span><span class="phase-conditional-key">Conditional / alongside</span></div>
      </section>
      <section class="motor-network" aria-label="Applied control activations">
        <svg viewBox="0 0 960 450" role="img" aria-label="Motor output connected to nine control nodes">
          <g class="motor-links">${allControls.map(([key], i) => `<path data-link="${key}" ${i >= CONTROLS.length ? 'class="motor-extra"' : ''} d="M480 115 Q480 175 ${allPositions[i][0]} ${allPositions[i][1]}"/>`).join('')}</g>
          <g class="motor-root" transform="translate(480 85)"><rect x="-185" y="-40" width="370" height="80" rx="28"/><text id="motorTask" text-anchor="middle" y="-4">Motor output</text><text id="motorTaskState" class="motor-subtext" text-anchor="middle" y="20">Awaiting recording</text></g>
          ${allControls.map(([key, label, binding], i) => `<g class="motor-node ${i >= CONTROLS.length ? 'motor-extra' : ''}" data-control="${key}" transform="translate(${allPositions[i][0]} ${allPositions[i][1]})" tabindex="0" role="button" aria-label="${label}: released"><circle class="motor-halo" r="49"/><circle class="motor-disc" r="39"/><text text-anchor="middle" y="-1">${binding}</text><text class="motor-subtext" text-anchor="middle" y="19">${label}</text><title>${label} / ${binding}</title></g>`).join('')}
        </svg>
        <div class="motor-inspect" id="motorInspect">Hover a node or timeline hold to inspect its duration.</div>
      </section>
      <section id="motorWiringDetails" class="motor-wiring-details" aria-label="Selected primitive wiring">
        <h3 id="motorConnectionTitle">Output connections</h3><div id="motorConnectionDetails"></div>
        <details id="motorPhaseEvidence"><summary>Phase source</summary><div id="motorPhaseSource"></div></details>
        <details><summary>BODY adapter source</summary><div id="motorAdapterSource"></div></details>
        <details><summary>Motor source</summary><p id="motorImplementationFile"></p><pre id="motorImplementation"></pre></details>
      </section>
      <section id="motorTransport" class="motor-transport" aria-label="Playback controls" hidden>
        <div class="motor-buttons"><button id="motorPlay" type="button" disabled>Play</button><button id="motorRestart" type="button" disabled>Restart</button><button id="motorPrev" type="button" disabled aria-label="Previous client tick">−1 tick</button><button id="motorNext" type="button" disabled aria-label="Next client tick">+1 tick</button><label>Speed<select id="motorSpeed"><option value="0.25">0.25×</option><option value="0.5">0.5×</option><option value="1" selected>1× · original timing</option><option value="2">2×</option></select></label></div>
        <div class="motor-readout"><strong id="motorTime">0.000 s / 0.000 s</strong><span id="motorTick">Tick —</span><span id="motorSource">—</span></div>
        <input id="motorSeek" type="range" min="0" max="1" step="0.01" value="0" disabled aria-label="Recording position">
      </section>
      <section id="motorTimelineSection" class="motor-timeline-section" hidden><div class="motor-timeline-header"><h3>Control holds</h3><label>Window<select id="motorWindow"><option value="0">Whole recording</option><option value="10000">10 seconds</option><option value="30000">30 seconds</option></select></label><span id="motorWindowLabel"></span></div><div class="motor-timeline" id="motorTimeline" tabindex="0" role="slider" aria-label="Seek control timeline" aria-valuemin="0" aria-valuemax="1" aria-valuenow="0"><canvas id="motorCanvas"></canvas><div class="motor-playhead" id="motorPlayhead"></div></div><p class="motor-help">Click or drag to seek. Arrow keys step one tick. Playback pauses when this view or browser tab is hidden.</p></section>
      <footer class="motor-footer" id="motorFilename">Replay only · no controls are sent to Minecraft</footer>
      </div>
    </div>`;
  const $ = id => root.querySelector(`#${id}`);
  const live = mountLiveMotors($('motorLive'));
  const learning = mountLearning($('motorLearning'), (rows, tick) => {
    const next = parseMotorLog(rows.map(row => JSON.stringify(row)).join('\n'), rows[0].name);
    load(next);
    seek(timeAtTick(next, tick));
  });
  const clock = new ReplayClock();
  let recording = null, raf = 0, visible = !root.hidden, loadId = 0;
  let windowStart = 0, windowEnd = 1, drawnWindow = '', hoverKey = null;
  let catalogRevision = '', catalogRequest, catalogTimer, catalogError = false;
  let mode = 'wiring', primitives = [], selectedPrimitive = null, selectedWire = 'attack';
  let orderMode = true, selectedPhaseId = '', phaseRenderKey = '';
  const nodes = new Map([...root.querySelectorAll('[data-control]')].map(node => [node.dataset.control, node]));
  const links = new Map([...root.querySelectorAll('[data-link]')].map(node => [node.dataset.link, node]));
  const timeline = $('motorTimeline'), canvas = $('motorCanvas');

  function currentPhase() {
    const sequence = selectedPrimitive?.sequence;
    if (!orderMode || !sequence?.available) return null;
    return sequence.phases.find(step => step.id === selectedPhaseId) || sequence.phases[0];
  }
  function bindingFor(key) { return allControls.find(control => control[0] === key)?.[2] || key; }
  function renderSequence() {
    const sequence = selectedPrimitive?.sequence;
    const available = Boolean(selectedPrimitive?.available && sequence?.available);
    $('motorOrderMode').disabled = !available;
    $('motorOrderMode').setAttribute('aria-pressed', String(orderMode && available));
    $('motorAllMode').setAttribute('aria-pressed', String(!orderMode || !available));
    root.classList.toggle('motor-phase-mode', Boolean(currentPhase()));
    $('motorSequenceFlow').textContent = available ? sequence.flow : sequence?.error || 'Execution phases unavailable.';
    const renderKey = `${selectedPrimitive?.id}:${selectedPrimitive?.revision}`;
    if (phaseRenderKey !== renderKey) {
      phaseRenderKey = renderKey;
      $('motorPhases').replaceChildren();
      (available ? sequence.phases : []).forEach((step, index) => {
        const item = document.createElement('li');
        const button = document.createElement('button'); button.type = 'button'; button.dataset.phase = step.id;
        const number = document.createElement('span'); number.className = 'motor-phase-number'; number.textContent = String(index + 1);
        const title = document.createElement('strong'); title.textContent = step.label;
        const keys = document.createElement('span'); keys.className = 'motor-phase-keys';
        keys.textContent = [...step.held.map(bindingFor), ...step.conditional.map(key => `${bindingFor(key)}?`)].join(' + ') || 'Keys released';
        button.append(number, title, keys);
        button.addEventListener('click', () => { selectedPhaseId = step.id; orderMode = true; renderWiring(); });
        item.append(button); $('motorPhases').append(item);
      });
    }
    const selected = currentPhase();
    $('motorPhases').querySelectorAll('button').forEach(button => {
      button.setAttribute('aria-pressed', String(button.dataset.phase === selected?.id));
    });
    $('motorPhaseCondition').textContent = selected?.condition || (available ? 'All possible outputs across the motor’s phases.' : '');
    $('motorPhaseRepeat').hidden = !available || !sequence.repeat;
    $('motorPhaseRepeat').textContent = sequence?.repeat?.condition || '';
    $('motorPhaseEvidence').hidden = !selected;
    $('motorPhaseSource').replaceChildren();
    for (const reference of selected?.evidence || []) {
      const location = document.createElement('p'); location.textContent = `${reference.file}:${reference.line}`;
      const code = document.createElement('pre'); code.textContent = reference.quote;
      $('motorPhaseSource').append(location, code);
    }
  }

  function outputRows(key) {
    return (selectedPrimitive?.outputs || []).filter(output => key === 'mouse'
      ? ['mouse_dx', 'mouse_dy'].includes(output.name) : output.name === key);
  }
  function inspectWiring(key) {
    if (!selectedPrimitive?.available) return;
    selectedWire = key;
    const output = outputRows(key);
    const [, label, binding] = allControls.find(control => control[0] === key);
    $('motorConnectionTitle').textContent = `${binding} · ${label}`;
    $('motorConnectionDetails').replaceChildren();
    output.forEach(channel => channel.expressions.forEach(row => {
      const section = document.createElement('div');
      const heading = document.createElement('p');
      heading.textContent = `${channel.name} · ${selectedPrimitive.adapter_file}:${row.line}`;
      const code = document.createElement('code'); code.textContent = row.expression;
      section.append(heading, code); $('motorConnectionDetails').append(section);
    }));
    const step = currentPhase();
    const state = step ? step.held.includes(key) ? 'Held in this phase' : step.conditional.includes(key)
      ? 'Conditional in this phase' : 'No request in this phase'
      : output.some(channel => channel.connected) ? 'Connected · depends on motor state' : 'No active output in this adapter';
    $('motorInspect').textContent = `${selectedPrimitive.label} → ${binding} · ${state}`;
    for (const [control, node] of nodes) node.classList.toggle('wire-selected', control === key);
  }
  function renderWiring() {
    root.classList.add('motor-wiring-mode');
    renderSequence();
    const step = currentPhase();
    $('motorTask').textContent = selectedPrimitive?.label || 'Primitive motor';
    $('motorTaskState').textContent = step ? `${step.label} · phase preview`
      : selectedPrimitive?.available ? 'Source connections · not live input' : selectedPrimitive?.implementation ? 'Source only' : 'Wiring unavailable';
    root.querySelector('.motor-root').classList.remove('held');
    for (const [key, node] of nodes) {
      const connected = selectedPrimitive?.available && outputRows(key).some(output => output.connected);
      node.classList.remove('held'); node.classList.toggle('connected', Boolean(connected));
      node.classList.toggle('phase-held', Boolean(step?.held.includes(key)));
      node.classList.toggle('phase-conditional', Boolean(step?.conditional.includes(key)));
      const status = step ? step.held.includes(key) ? 'held in this phase'
        : step.conditional.includes(key) ? 'conditional in this phase' : 'no request in this phase'
        : connected ? 'connected' : 'not connected';
      node.setAttribute('aria-label', `${allControls.find(control => control[0] === key)[1]}: ${status}`);
      links.get(key).classList.remove('held'); links.get(key).classList.toggle('connected', Boolean(connected));
      links.get(key).classList.toggle('phase-held', Boolean(step?.held.includes(key)));
      links.get(key).classList.toggle('phase-conditional', Boolean(step?.conditional.includes(key)));
    }
    $('motorQuality').textContent = selectedPrimitive?.available ? 'Source wiring' : selectedPrimitive?.implementation ? 'Source only' : 'Unavailable';
    $('motorNotice').textContent = selectedPrimitive?.available
      ? `${selectedPrimitive.label} · source revision ${selectedPrimitive.revision.slice(0, 10)} · ${step ? 'phase preview · durations depend on state' : 'conditional connections, not simultaneous key holds'}`
      : selectedPrimitive?.error || 'Loading native primitive wiring…';
    $('motorFilename').textContent = 'BODY source wiring · default key labels · no controls sent';
    $('motorAdapterSource').replaceChildren();
    $('motorImplementation').textContent = selectedPrimitive?.implementation || '';
    $('motorImplementationFile').textContent = selectedPrimitive?.muscle_file || '';
    if (!selectedPrimitive?.available) {
      $('motorConnectionTitle').textContent = 'Output connections unavailable';
      $('motorConnectionDetails').replaceChildren();
      $('motorInspect').textContent = 'No source wiring available.';
    }
    for (const call of selectedPrimitive?.calls || []) {
      const title = document.createElement('p'); title.textContent = `${selectedPrimitive.adapter_file}:${call.line}`;
      const code = document.createElement('pre'); code.textContent = call.source;
      $('motorAdapterSource').append(title, code);
    }
    inspectWiring(selectedWire);
  }
  function setMode(next) {
    pause(); mode = next; hoverKey = null;
    const liveMode = mode === 'live';
    const wiring = mode === 'wiring';
    $('motorLiveMode').setAttribute('aria-pressed', String(liveMode));
    const learningMode = mode === 'learning';
    $('motorLive').hidden = !liveMode;
    $('motorLearning').hidden = !learningMode;
    $('motorLearningMode').setAttribute('aria-pressed', String(learningMode));
    $('motorInspection').hidden = liveMode || learningMode;
    live.setVisible(visible && liveMode);
    learning.setVisible(visible && learningMode);
    root.classList.toggle('motor-wiring-mode', wiring);
    $('motorWiringMode').setAttribute('aria-pressed', String(wiring));
    $('motorRecordingMode').setAttribute('aria-pressed', String(mode === 'recording'));
    if (liveMode || learningMode) { $('motorQuality').textContent = learningMode ? 'Teleop demonstrations' : 'Live BODY'; return; }
    ['motorWiringControls', 'motorWiringDetails', 'motorSequence'].forEach(id => { $(id).hidden = !wiring; });
    if (!wiring) root.classList.remove('motor-phase-mode');
    ['motorLoad', 'motorTransport', 'motorTimelineSection'].forEach(id => { $(id).hidden = wiring; });
    root.querySelectorAll('.motor-extra').forEach(element => { element.style.display = wiring ? '' : 'none'; });
    root.querySelector('.motor-network svg').setAttribute('viewBox', wiring ? '0 0 960 580' : '0 0 960 450');
    root.querySelector('.motor-network svg').setAttribute('aria-label', wiring ? 'Selected primitive connected to keyboard and mouse outputs' : 'Recorded motor output connected to nine control nodes');
    for (const node of [...nodes.values(), ...links.values()]) node.classList.remove('connected', 'wire-selected', 'held', 'phase-held', 'phase-conditional');
    drawnWindow = '';
    if (!wiring && !recording) {
      $('motorTask').textContent = 'Motor output'; $('motorTaskState').textContent = 'Awaiting recording';
      $('motorNotice').textContent = 'No recording loaded.'; $('motorQuality').textContent = 'No recording';
      $('motorInspect').textContent = 'No recorded control holds.';
      $('motorFilename').textContent = 'Replay only · no controls are sent to Minecraft';
    }
    render();
  }
  function loadPrimitives({ force = false } = {}) {
    if (catalogRequest) return catalogRequest;
    $('motorReloadSources').disabled = force;
    catalogRequest = (async () => {
      try {
        const revision = force ? '' : catalogRevision;
        const response = await fetch(`/api/primitive-motors?revision=${revision}`, { cache: 'no-store', signal: AbortSignal.timeout(4000) });
        if (response.status === 304) {
          if (catalogError && mode === 'wiring') renderWiring();
          catalogError = false;
          return;
        }
        const catalog = await response.json();
        if (!response.ok || catalog.schema !== 'native_primitive_wiring_v1') throw new Error(catalog.error || 'Native motor catalog unavailable');
        catalogRevision = catalog.revision ?? '';
        catalogError = false;
        primitives = catalog.motors;
        const preferredId = $('motorPrimitive').value || 'digdown';
        const controls = primitives.flatMap(motor => motor.control ? [{ label: motor.label, ...motor.control }] : []);
        live.setMotors(controls);
        learning.setMotors(controls);
        $('motorPrimitive').replaceChildren(...primitives.map(motor => {
          const option = document.createElement('option');
          option.value = motor.id;
          option.textContent = `${motor.label}${motor.available ? '' : ' · source only'}`;
          return option;
        }));
        $('motorPrimitive').disabled = primitives.length === 0;
        selectedPrimitive = primitives.find(motor => motor.id === preferredId) || primitives.find(motor => motor.id === 'digdown') || primitives[0];
        if (selectedPrimitive) $('motorPrimitive').value = selectedPrimitive.id;
        if (mode === 'wiring') renderWiring();
      } catch (error) {
        catalogError = true;
        if (!selectedPrimitive) selectedPrimitive = { available: false, error: error.message };
        if (mode === 'wiring') $('motorNotice').textContent = error.message;
      } finally {
        catalogRequest = undefined;
        $('motorReloadSources').disabled = false;
      }
    })();
    return catalogRequest;
  }

  async function pollCatalog() {
    if (!visible || document.hidden) return;
    await loadPrimitives();
    clearTimeout(catalogTimer);
    if (visible && !document.hidden) catalogTimer = setTimeout(pollCatalog, 1250);
  }

  function pause() {
    clock.pause(performance.now(), recording?.duration);
    cancelAnimationFrame(raf); raf = 0;
    $('motorPlay').textContent = 'Play';
  }
  function seek(ms) {
    pause(); clock.seek(ms, performance.now(), recording.duration); render();
  }
  function play() {
    if (mode !== 'recording' || !recording || !visible || document.hidden) return;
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
    setMode('recording');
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
    if (mode === 'live') return;
    if (mode === 'wiring') { renderWiring(); return; }
    if (!recording) return;
    $('motorQuality').textContent = recording.quality;
    $('motorNotice').textContent = recording.warnings.join(' ') || 'Original monotonic timestamps.';
    $('motorFilename').textContent = `${recording.filename} · ${recording.frames.length - 1} input samples · replay only`;
    $('motorTask').textContent = /adaptive.?tower/i.test(recording.command) ? 'Adaptive tower-up' : 'Motor output';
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
  $('motorWiringMode').addEventListener('click', () => setMode('wiring'));
  $('motorRecordingMode').addEventListener('click', () => setMode('recording'));
  $('motorLiveMode').addEventListener('click', () => setMode('live'));
  $('motorLearningMode').addEventListener('click', () => setMode('learning'));
  $('motorOrderMode').addEventListener('click', () => { orderMode = true; renderWiring(); });
  $('motorAllMode').addEventListener('click', () => { orderMode = false; renderWiring(); });
  $('motorReloadSources').addEventListener('click', () => void loadPrimitives({ force: true }));
  $('motorPrimitive').addEventListener('change', event => {
    selectedPrimitive = primitives.find(motor => motor.id === event.target.value); selectedPhaseId = ''; renderWiring();
  });
  $('motorPlay').addEventListener('click', play);
  $('motorRestart').addEventListener('click', () => seek(0));
  $('motorPrev').addEventListener('click', () => step(-1));
  $('motorNext').addEventListener('click', () => step(1));
  $('motorSeek').addEventListener('input', event => seek(Number(event.target.value)));
  $('motorSpeed').addEventListener('change', event => { clock.setSpeed(Number(event.target.value), performance.now(), recording?.duration); render(); });
  $('motorWindow').addEventListener('change', () => { drawnWindow = ''; render(); });
  for (const [key, node] of nodes) {
    node.addEventListener('click', () => { if (mode === 'wiring') inspectWiring(key); });
    node.addEventListener('keydown', event => {
      if (mode === 'wiring' && ['Enter', ' '].includes(event.key)) { event.preventDefault(); inspectWiring(key); }
    });
    node.addEventListener('pointerenter', () => { if (mode === 'wiring') return; hoverKey = key; inspect(key, clock.now(performance.now(), recording?.duration)); });
    node.addEventListener('pointerleave', () => { hoverKey = null; });
    node.addEventListener('focus', () => { if (mode === 'wiring') { inspectWiring(key); return; } hoverKey = key; inspect(key, clock.now(performance.now(), recording?.duration)); });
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
  document.addEventListener('visibilitychange', () => {
    clearTimeout(catalogTimer);
    if (document.hidden) { pause(); render(); }
    else void pollCatalog();
  });
  new ResizeObserver(() => { drawnWindow = ''; render(); }).observe(timeline);
  setMode(new URLSearchParams(location.search).has('learning') ? 'learning' : 'wiring');
  void pollCatalog();
  return { setVisible(value) {
    visible = value;
    clearTimeout(catalogTimer);
    if (value) void pollCatalog();
    live.setVisible(value && mode === 'live');
    learning.setVisible(value && mode === 'learning');
    if (!value) pause();
    else drawnWindow = '';
    render();
  } };
}
