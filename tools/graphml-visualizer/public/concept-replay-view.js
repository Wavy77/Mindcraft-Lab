import { ReplayClock, upperBound } from './motor-replay.js';
import { parseConceptLog, createConceptRecording, demoConceptRecording, conceptRouteTrack, conceptBankAt } from './concept-replay.js';

const seconds = ms => `${(ms / 1000).toFixed(3)} s`;
const el = (tag, text, cls) => { const n = document.createElement(tag); if (text !== undefined) n.textContent = text; if (cls) n.className = cls; return n; };
const svg = (tag, attrs, text) => { const n = document.createElementNS('http://www.w3.org/2000/svg', tag); Object.entries(attrs || {}).forEach(([k, v]) => n.setAttribute(k, String(v))); if (text !== undefined) n.textContent = text; return n; };

export function mountConceptReplay(root) {
  root.innerHTML = `<div class="motor-shell concept-replay-shell">
    <header class="motor-header"><div><p class="eyebrow">Activation replay</p><h2>Concept Replay</h2><p>A fixed concept bank replaying the selected route's recorded growth.</p></div><span id="conceptReplayQuality" class="motor-badge">No recording</span></header>
    <div class="motor-load"><label class="file-control"><input id="conceptReplayFile" type="file" multiple accept=".jsonl,.txt,text/plain,application/json"><span>Load Concept Logs</span></label><button id="conceptReplayRecent" type="button">Recent recordings</button><button id="conceptReplayDemo" type="button">Synthetic demo</button><label class="concept-auto"><input id="conceptReplayAuto" type="checkbox" checked>Play after loading</label></div>
    <div id="conceptRecentPicker" hidden><label>Native concept log<select id="conceptRecentSelect"></select></label><button id="conceptRecentLoad" type="button">Load recording</button></div>
    <p id="conceptReplayNotice" class="motor-notice" role="status">Load a recording. Its final selected route will be identified before playback.</p>
    <section class="concept-route-picker"><div class="concept-picker-heading"><strong id="conceptReplayFinal">No route loaded</strong><button id="conceptReplayFinalBtn" disabled>Final selected route</button></div><div class="concept-picker-controls"><label>Route<select id="conceptReplayRoute" disabled aria-label="Choose concept route"></select></label><input id="conceptReplayFilter" type="search" placeholder="Find another route, concept, or skill" aria-label="Filter available routes"></div><p id="conceptReplayRouteCount" class="motor-help"></p></section>
    <div class="concept-replay-context"><strong id="conceptReplayOrigin">No request loaded</strong><span id="conceptReplayRequest"></span><span id="conceptReplayExecution">Planning replay · proposed motors are shown separately from recorded calls.</span></div>
    <section class="motor-network concept-bank-network"><svg id="conceptReplayBank" role="img" aria-label="Concept activation bank"></svg><div id="conceptReplayInspect" class="motor-inspect" tabindex="0">Hover or select a concept for its recorded strength, cost, and reason.</div></section>
    <section class="motor-transport" aria-label="Concept playback controls"><div class="motor-buttons"><button id="conceptReplayPlay" disabled>Play</button><button id="conceptReplayRestart" disabled>Restart route</button><button id="conceptReplayPrev" disabled>−1 sample</button><button id="conceptReplayNext" disabled>+1 sample</button><button id="conceptReplayPrevTick" disabled title="Previous recorded search tick">Prev tick</button><button id="conceptReplayNextTick" disabled title="Next recorded search tick">Next tick</button><label>Speed<select id="conceptReplaySpeed"><option value="0.1">0.1×</option><option value="0.25">0.25×</option><option value="0.5">0.5×</option><option value="1" selected>1× · recorded timing</option><option value="2">2×</option></select></label></div><div class="motor-readout"><strong id="conceptReplayTime">0.000 s</strong><span id="conceptReplayTick">Search tick —</span><span id="conceptReplayEvent">Sample —</span><span id="conceptReplayStatus">—</span></div><input id="conceptReplaySeek" type="range" min="0" max="1" step="0.001" value="0" disabled aria-label="Concept recording position"></section>
    <section class="concept-progress-section"><div class="motor-timeline-header"><h3>Selected route decisions</h3><span id="conceptReplayPhase">No phase recorded yet</span></div><div id="conceptReplayProgress" class="concept-decision-strip"></div><p class="motor-help">Decision boundaries can indicate a motor change or a significant concept update. The strip shows spatial route order.</p></section>
    <section class="motor-timeline-section"><div class="motor-timeline-header"><h3>Concept activation through time</h3><span id="conceptReplayTimelineNote"></span></div><div id="conceptReplayTimeline" class="concept-activation-timeline" tabindex="0" role="slider" aria-label="Seek selected route activations" aria-valuemin="0" aria-valuemax="1" aria-valuenow="0"><canvas id="conceptReplayCanvas"></canvas><div id="conceptReplayHead" class="motor-playhead"></div></div><p id="conceptReplayTimelineHover" class="motor-help">Click or drag to seek. Arrow keys step this route's samples.</p></section>
    <details class="concept-inspector"><summary>Recorded assessment / event</summary><pre id="conceptReplayDetail"></pre></details><footer id="conceptReplayFilename" class="motor-footer">Replay only · no game inputs are sent.</footer>
  </div>`;
  const $ = id => root.querySelector(`#${id}`), clock = new ReplayClock();
  let recording = null, track = null, frame = null, visible = !root.hidden, raf = 0, loadId = 0, manualIndex = null;
  let timelineDirty = true, lastSample = null, hover = null;
  const nodes = new Map(), links = new Map();
  function pause() { clock.pause(performance.now(), recording?.duration); cancelAnimationFrame(raf); raf = 0; $('conceptReplayPlay').textContent = 'Play'; }
  function seek(ms, index = null) { if (!recording) return; pause(); manualIndex = index; clock.seek(ms, performance.now(), recording.duration); render(); }
  function step(direction) {
    if (!track?.frames.length) return;
    const i = Math.max(0, Math.min(track.frames.length - 1, (frame?.frameIndex ?? -1) + direction)); seek(track.frames[i].ms, i);
  }
  function stepTick(direction) {
    if (!track) return;
    const tick = frame?.searchTick;
    const choices = track.frames.map((sample, i) => ({ tick: sample.searchTick, i })).filter(p => p.tick !== null && (direction > 0 ? p.tick > tick : p.tick < tick));
    const target = direction > 0 ? choices[0] : choices.at(-1); if (target) seek(track.frames[target.i].ms, target.i);
  }
  function play() {
    if (!track?.frames.length || !visible || document.hidden) return;
    if (clock.playing) { pause(); render(); return; }
    manualIndex = null;
    if (clock.position >= recording.duration) clock.seek(track.start, performance.now(), recording.duration);
    clock.play(performance.now()); $('conceptReplayPlay').textContent = 'Pause'; raf = requestAnimationFrame(animate);
  }
  function animate() { render(); if (clock.now(performance.now(), recording.duration) >= recording.duration) { pause(); render(); } else raf = requestAnimationFrame(animate); }
  function load(next) {
    pause(); recording = next; track = null; frame = null; hover = null; lastSample = null; manualIndex = null; timelineDirty = true;
    clock.seek(0, performance.now(), next.duration);
    $('conceptReplayQuality').textContent = next.quality;
    $('conceptReplayFilename').textContent = `${next.filenames.join(' + ')} · ${next.events.length} events · ${next.routeOptions.length} route choices`;
    $('conceptReplaySeek').max = String(next.duration); $('conceptReplayTimeline').setAttribute('aria-valuemax', String(next.duration / 1000));
    const defaultOption=next.routeOptions.find(r=>r.id===next.defaultRoute);
    $('conceptReplayFinal').textContent=defaultOption?.live?'Recorded observed / internal activations':defaultOption?`Final selected: ${defaultOption.label.split(' — ')[0]}`:'No finalized route recorded · choose an alternative explicitly';
    $('conceptReplayFinalBtn').textContent=defaultOption?.live?'Activation stream':'Final selected route';
    $('conceptReplayFinalBtn').disabled = !next.defaultRoute; $('conceptReplayRoute').disabled = !next.routeOptions.length;
    $('conceptReplayFilter').value = ''; renderOptions(next.defaultRoute); buildBank(); selectRoute(next.defaultRoute, false);
    if (next.defaultRoute && $('conceptReplayAuto').checked) play();
  }
  function renderOptions(selected = track?.id || '') {
    if (!recording) return;
    const filter = $('conceptReplayFilter').value.toLowerCase();
    const matching = recording.routeOptions.filter(r => `${r.label} ${r.skill || ''} ${Object.keys(r.concepts).join(' ')}`.toLowerCase().includes(filter));
    const options = matching.slice(0, 300), current = recording.routeOptions.find(r => r.id === selected);
    if (current && !options.includes(current)) options.unshift(current);
    const select = $('conceptReplayRoute'); select.replaceChildren();
    const blank = el('option', 'Choose a recorded route'); blank.value = ''; select.append(blank);
    for (const r of options) { const option = el('option', r.label); option.value = r.id; option.dataset.final = String(r.finalSelected); select.append(option); }
    select.value = selected || '';
    $('conceptReplayRouteCount').textContent = `${matching.length} matching routes · showing ${options.length}${matching.length > 300 ? ' · refine filter for others' : ''}`;
  }
  function selectRoute(id, autoplay = true) {
    pause(); track = id ? conceptRouteTrack(recording, id) : null; frame = null; manualIndex = null; lastSample = null; hover = null; timelineDirty = true;
    clock.seek(track?.start || 0, performance.now(), recording.duration); $('conceptReplayRoute').value = id || '';
    $('conceptReplayInspect').textContent = 'Hover or select a concept for this route’s recorded strength, cost, and reason.';
    const warnings = [...recording.warnings, ...(track?.warnings || [])];
    if (track?.missingPrefix) warnings.push('Earlier ancestry is missing from this recording.');
    if (!recording.defaultRoute && !track?.selected.live) warnings.unshift('No final selected route is recorded; alternatives retain their recorded state.');
    $('conceptReplayNotice').textContent = warnings.join(' ') || 'Source timestamps drive this route’s concept strengths. Other branches cannot change this bank.';
    $('conceptReplayRouteBadge').textContent = track ? track.selected.label.split(' — ')[0] : 'No selected route';
    $('conceptReplayBankRoot').classList.toggle('final-route', !!track?.selected.finalSelected);
    $('conceptReplayBankRoot').setAttribute('aria-label', track?.selected.label || 'No selected route');
    const context = track ? recording.events.find(e => e.session === track.selected.session)?.context || {} : {};
    $('conceptReplayOrigin').textContent = context.origin || 'Concept planning replay';
    $('conceptReplayRequest').textContent = [context.request_id && `Request ${context.request_id}`, context.resource, context.chain && `Observed during chain ${context.chain}`].filter(Boolean).join(' · ');
    const hasSamples = !!track?.frames.length;
    for (const name of ['conceptReplayPlay', 'conceptReplayRestart', 'conceptReplayPrev', 'conceptReplayNext', 'conceptReplaySeek']) $(name).disabled = !hasSamples;
    const hasTicks = !!track?.frames.some(s => s.searchTick !== null);
    $('conceptReplayPrevTick').disabled = !hasTicks; $('conceptReplayNextTick').disabled = !hasTicks;
    renderProgress(); render(); if (autoplay && $('conceptReplayAuto').checked && hasSamples) play();
  }
  function buildBank() {
    nodes.clear(); links.clear(); const bank = $('conceptReplayBank'); bank.replaceChildren();
    const internal=recording.conceptNames.filter(name=>recording.conceptGroups?.[name]==='internal');
    const other=recording.conceptNames.filter(name=>!internal.includes(name));
    const count=recording.conceptNames.length, cols=internal.length?3:4;
    const height=175+Math.max(1,Math.ceil(other.length/cols),internal.length)*145;
    bank.setAttribute('viewBox', `0 0 1000 ${height}`);
    const lineLayer = svg('g', { class: 'motor-links' }); bank.append(lineLayer);
    const hub = svg('g', { id: 'conceptReplayBankRoot', class: 'motor-root', transform: 'translate(500 65)' });
    hub.append(svg('rect', { x: -185, y: -35, width: 370, height: 70, rx: 26 }), svg('text', { id: 'conceptReplayRouteBadge', 'text-anchor': 'middle', y: -3 }, 'No selected route'), svg('text', { id: 'conceptReplayRouteMode', class: 'motor-subtext', 'text-anchor': 'middle', y: 20 }, 'Planning growth replay')); bank.append(hub);
    if(internal.length) {
      bank.append(svg('text',{x:375,y:130,'text-anchor':'middle',class:'motor-subtext',fill:'#acbdd0'},'OBSERVED / ROUTE'));
      bank.append(svg('text',{x:875,y:130,'text-anchor':'middle',class:'motor-subtext',fill:'#acbdd0'},'INTERNAL'));
    }
    recording.conceptNames.forEach(name => {
      const isInternal=internal.includes(name), i=isInternal?internal.indexOf(name):other.indexOf(name);
      const x=isInternal?875:125+i%cols*250, y=190+(isInternal?i:Math.floor(i/cols))*145;
      const line = svg('path', { d: `M500 100 Q500 ${y - 85} ${x} ${y - 48}` }); lineLayer.append(line); links.set(name, line);
      const node = svg('g', { class: 'motor-node concept-bank-node', 'data-concept': name, transform: `translate(${x} ${y})`, tabindex: '0', role: 'button', 'aria-label': `${name}: inactive` });
      node.append(svg('circle', { class: 'motor-halo', r: 55 }), svg('circle', { class: 'motor-disc', r: 47 }), svg('text', { 'text-anchor': 'middle', y: -3 }, name), svg('text', { class: 'motor-subtext concept-strength', 'text-anchor': 'middle', y: 20 }, '0.00'));
      const inspect = () => { hover = name; inspectConcept(name); };
      node.addEventListener('pointerenter', inspect); node.addEventListener('focus', inspect); node.addEventListener('click', inspect);
      node.addEventListener('pointerleave', () => { hover = null; }); node.addEventListener('blur', () => { hover = null; });
      node.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); inspect(); } }); bank.append(node); nodes.set(name, node);
    });
    if (!count) bank.append(svg('text', { x: 500, y: 190, 'text-anchor': 'middle', class: 'motor-subtext' }, 'No route vectors in this recording'));
  }
  function inspectConcept(name) {
    const value = frame?.concepts[name];
    $('conceptReplayInspect').textContent = value ? `${name} · recorded ${Number(value.activation).toFixed(3)}${frame.inactive ? ' · route inactive' : ''} · cost ${value.cost ?? 'unrecorded'} · ${value.reason || 'No reason recorded'}${value.evidence_ids?.length ? ` · Experience: ${value.evidence_ids.join(', ')}` : ''}` : `${name} · no value recorded for this route at the current time`;
    $('conceptReplayDetail').textContent = JSON.stringify({ selected_route: track?.selected.label, phase: frame?.phaseId, concept: name, assessment: value, source_event: frame?.event }, null, 2);
  }
  function renderProgress() {
    const strip = $('conceptReplayProgress'); strip.replaceChildren();
    if (!track) { strip.append(el('span', 'Choose a route to inspect its segments.', 'motor-help')); return; }
    track.path.filter(p => p.skill).forEach((phase, i) => {
      const point = track.phaseTimes.get(phase.id), button = el('button', undefined, 'concept-decision'); button.type = 'button'; button.dataset.phase = phase.id;
      button.append(el('strong', `Segment ${i + 1}`), el('span', phase.skill), el('small', point ? seconds(point.ms) : 'No timed sample')); button.title = phase.node_triggers?.join('; ') || phase.reason || 'Route segment';
      button.addEventListener('click', () => { if (point) seek(point.ms, point.frame); else { pause(); $('conceptReplayDetail').textContent = JSON.stringify(phase, null, 2); $('conceptReplayInspect').textContent = 'This spatial phase has no timed activation sample. Its assessment is available below.'; } }); strip.append(button);
    });
  }
  function render() {
    if (!recording) return;
    const ms = clock.now(performance.now(), recording.duration);
    frame = track ? conceptBankAt(track, ms, manualIndex) : { concepts: {}, active: {}, inactive: true, frameIndex: -1 };
    for (const [name, node] of nodes) {
      const raw = frame.concepts[name]?.activation || 0, shown = frame.inactive ? 0 : raw, lit = !frame.inactive && !!frame.active[name];
      node.classList.toggle('held', lit); links.get(name).classList.toggle('held', lit); node.style.setProperty('--activation', String(shown)); node.querySelector('.concept-strength').textContent = shown.toFixed(2);
      node.setAttribute('aria-label', `${name}: ${lit ? 'active' : 'inactive'}, recorded activation ${raw.toFixed(3)}`);
    }
    $('conceptReplayRouteMode').textContent = track?.selected.live ? (clock.playing?'Replaying recorded activations':'Paused · recorded activations') : !track ? 'No final route selected' : frame.inactive ? 'Before growth / route inactive' : clock.playing ? 'Replaying route growth' : 'Paused · recorded route vector';
    const sample = frame.frameIndex ?? -1;
    $('conceptReplayTime').textContent = `${seconds(ms)} / ${seconds(recording.duration)}`; $('conceptReplaySeek').value = String(ms);
    $('conceptReplayTick').textContent = `Search tick ${frame.searchTick ?? '—'}`; $('conceptReplayEvent').textContent = `Sample ${sample + 1} / ${track?.frames.length || 0}`; $('conceptReplayStatus').textContent = frame.event?.kind || 'No route sample yet';
    if (sample !== lastSample) {
      lastSample = sample; $('conceptReplayPhase').textContent = frame.skill ? `Current proposed motor: ${frame.skill}` : 'No motor phase recorded yet';
      root.querySelectorAll('.concept-decision').forEach(button => button.classList.toggle('current', button.dataset.phase === frame.phaseId));
      if (!hover) {
        $('conceptReplayDetail').textContent = JSON.stringify({ selected_route: track?.selected.label, source_event: frame.event }, null, 2);
        $('conceptReplayInspect').textContent = frame.event ? `${frame.inactive ? 'Route inactive' : 'Recorded route vector'} at ${seconds(frame.ms)}. Hover a concept to inspect its value.` : 'No concept sample at this time. Hover a concept to inspect its value.';
      }
    }
    const execution = track?.selected.finalSelected ? track.execution[upperBound(track.execution, ms) - 1] : null;
    $('conceptReplayExecution').textContent = execution ? `${execution.kind.replace(/^execution_/, '')} · ${execution.data.function || execution.data.reason || execution.data.command || 'recorded'} · ${seconds(execution.ms)}` : track?.selected.live ? 'Recorded observed and internal states · experience evidence is available on each concept.' : track && !track.selected.finalSelected ? 'Alternative route · no execution is attributed to this choice.' : 'Planning growth replay · no motor call recorded at this time.';
    $('conceptReplayExecution').classList.toggle('called', /motor_called/.test(execution?.kind || ''));
    const timeline = $('conceptReplayTimeline'); timeline.setAttribute('aria-valuenow', String(ms / 1000)); timeline.setAttribute('aria-valuetext', `${seconds(ms)}, selected route sample ${sample + 1}`);
    if (timelineDirty && timeline.clientWidth) drawTimeline(); $('conceptReplayHead').style.left = `${125 + ms / recording.duration * (timeline.clientWidth - 143)}px`;
    if (hover) inspectConcept(hover);
  }
  function drawTimeline() {
    timelineDirty = false;
    const canvas = $('conceptReplayCanvas'), width = canvas.parentElement.clientWidth, height = 30 + recording.conceptNames.length * 26, ratio = window.devicePixelRatio || 1;
    canvas.parentElement.style.height = `${height}px`; canvas.width = Math.round(width * ratio); canvas.height = height * ratio; canvas.style.width = `${width}px`; canvas.style.height = `${height}px`;
    const ctx = canvas.getContext('2d'); ctx.scale(ratio, ratio); ctx.fillStyle = '#101923'; ctx.fillRect(0, 0, width, height); ctx.font = '10px ui-monospace, monospace';
    const x = ms => 125 + ms / recording.duration * (width - 143);
    for (let i = 0; i <= 4; i++) { ctx.fillStyle = '#a7bbce'; ctx.textAlign = i === 4 ? 'right' : 'left'; ctx.fillText(`${(recording.duration * i / 4000).toFixed(2)}s`, x(recording.duration * i / 4), 15); }
    recording.conceptNames.forEach((name, i) => {
      const y = 29 + i * 26; ctx.fillStyle = '#acb9d2'; ctx.textAlign = 'left'; ctx.fillText(name, 8, y + 12); ctx.fillStyle = '#1b2533'; ctx.fillRect(125, y, width - 143, 17);
      track?.frames.forEach((sample, j) => { const strength = sample.inactive ? 0 : sample.concepts[name]?.activation || 0; if (!strength || !sample.active[name]) return; ctx.fillStyle = `rgba(164,155,255,${0.2 + 0.8 * strength})`; ctx.fillRect(x(sample.ms), y, Math.max(0.5, x(track.frames[j + 1]?.ms ?? recording.duration) - x(sample.ms)), 17); });
    });
    $('conceptReplayTimelineNote').textContent = track?.selected.live ? 'Recorded activations · brightness represents strength' : track?.selected.finalSelected ? 'Final selected route · brightness represents strength' : 'Explicitly selected alternative';
  }
  async function loadFiles(files) {
    const id = ++loadId; pause();
    try { if (files.reduce((sum, f) => sum + f.size, 0) > 64 * 1024 * 1024) throw new Error('Choose logs totaling less than 64 MiB.'); const logs = await Promise.all(files.map(async f => parseConceptLog(await f.text(), f.name))); if (id === loadId) load(createConceptRecording(logs)); }
    catch (error) { if (id === loadId) $('conceptReplayNotice').textContent = error.message; }
  }
  $('conceptReplayFile').addEventListener('change', e => { const files = [...e.target.files]; if (files.length) void loadFiles(files); e.target.value = ''; });
  $('conceptReplayDemo').addEventListener('click', () => { loadId++; load(demoConceptRecording()); });
  $('conceptReplayRoute').addEventListener('change', e => selectRoute(e.target.value)); $('conceptReplayFilter').addEventListener('input', () => renderOptions());
  $('conceptReplayFinalBtn').addEventListener('click', () => { $('conceptReplayFilter').value = ''; renderOptions(recording.defaultRoute); selectRoute(recording.defaultRoute); });
  $('conceptReplayPlay').addEventListener('click', play); $('conceptReplayRestart').addEventListener('click', () => seek(track?.start || 0));
  $('conceptReplayPrev').addEventListener('click', () => step(-1)); $('conceptReplayNext').addEventListener('click', () => step(1)); $('conceptReplayPrevTick').addEventListener('click', () => stepTick(-1)); $('conceptReplayNextTick').addEventListener('click', () => stepTick(1));
  $('conceptReplaySeek').addEventListener('input', e => seek(Number(e.target.value))); $('conceptReplaySpeed').addEventListener('change', e => clock.setSpeed(Number(e.target.value), performance.now(), recording?.duration));
  const timeline = $('conceptReplayTimeline');
  const pointerTime = e => { const box = timeline.getBoundingClientRect(); return Math.max(0, Math.min(1, (e.clientX - box.left - 125) / (box.width - 143))) * recording.duration; };
  timeline.addEventListener('pointerdown', e => { if (track) { timeline.setPointerCapture(e.pointerId); seek(pointerTime(e)); } });
  timeline.addEventListener('pointermove', e => { if (!track) return; const ms = pointerTime(e); if (timeline.hasPointerCapture(e.pointerId)) seek(ms); const point = conceptBankAt(track, ms); $('conceptReplayTimelineHover').textContent = `${seconds(ms)} · ${point.skill || 'before growth'} · search tick ${point.searchTick ?? '—'}`; });
  timeline.addEventListener('pointerup', e => { if (timeline.hasPointerCapture(e.pointerId)) timeline.releasePointerCapture(e.pointerId); });
  timeline.addEventListener('keydown', e => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); step(e.key === 'ArrowRight' ? 1 : -1); } });
  $('conceptReplayRecent').addEventListener('click', async () => {
    try { const response = await fetch('/api/concept-replay/logs'); if (!response.ok) throw new Error('Recent recordings need the updated native server; local file loading is available.'); const result = await response.json(); const select = $('conceptRecentSelect'); select.replaceChildren(); result.logs.forEach(log => { const option = el('option', `${log.name} · ${(log.size / 1024).toFixed(0)} KiB`); option.value = log.name; select.append(option); }); $('conceptRecentPicker').hidden = false; $('conceptRecentLoad').disabled = !result.logs.length; }
    catch (error) { $('conceptReplayNotice').textContent = error.message; }
  });
  $('conceptRecentLoad').addEventListener('click', async () => {
    const id = ++loadId, name = $('conceptRecentSelect').value; pause();
    try { const response = await fetch(`/api/concept-replay/log?name=${encodeURIComponent(name)}`); if (!response.ok) throw new Error('Could not read this native concept log.'); const parsed = parseConceptLog(await response.text(), name); if (id === loadId) load(createConceptRecording([parsed])); }
    catch (error) { if (id === loadId) $('conceptReplayNotice').textContent = error.message; }
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { pause(); render(); } }); new ResizeObserver(() => { timelineDirty = true; render(); }).observe(timeline);
  return { setVisible(value) { visible = value; if (!value) pause(); else timelineDirty = true; render(); } };
}
