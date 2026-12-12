import { mountActionConcepts } from './action-concepts.js';
import { ConceptMonitorModel, MONITOR_GROUPS } from './concept-monitor-model.js';
import { mountBlobMotifMonitor } from './blob-motif-monitor.js';
import { mountConceptDotter } from './concept-dotter.js?v=structure-dotting';
import { mountConceptTeaching } from './concept-teaching.js?v=structure-dotting';
import { mountStmInspector } from './stm-inspector.js';

const element = (tag, className = '', text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};
const trendLabels = { rising: 'Rising', falling: 'Falling', steady: 'Steady', unknown: 'No trend' };
const targetText = target => target ? `${target.block || 'Target'} [${[target.x, target.y, target.z].map(value => Number.isFinite(value) ? value.toFixed(1) : '?').join(', ')}]` : '';
const ageText = age => age == null ? '—' : age < 1000 ? `${Math.round(age)} ms` : `${(age / 1000).toFixed(1)} s`;

export async function mountConceptMonitor(root) {
  const response = await fetch('/api/concept-web', { cache: 'no-store' });
  if (!response.ok) throw new Error('Concept catalog unavailable');
  const catalog = await response.json();
  const model = new ConceptMonitorModel(catalog);
  root.innerHTML = `
    <section class="cm-shell">
      <header class="cm-header"><div><p class="cm-eyebrow">Live cognition</p><h2>Concept Monitor</h2></div><span id="cmFeed" class="cm-feed" role="status">Waiting for publication</span></header>
      <div class="cm-tabs" role="tablist" aria-label="Concept Monitor views">
        <button id="cmGeospatialTab" type="button" role="tab" aria-selected="false" aria-controls="cmGeospatialPanel" tabindex="-1">Geospatial graphs</button>
        <button id="cmIsTab" type="button" role="tab" aria-selected="false" aria-controls="cmIsPanel" tabindex="-1">Is · Structure Dotting</button>
        <button id="cmToTab" type="button" role="tab" aria-selected="false" aria-controls="cmToPanel" tabindex="-1">To</button>
        <button id="cmActionTab" type="button" role="tab" aria-selected="false" aria-controls="cmActionPanel" tabindex="-1">Action</button>
        <button id="cmStmTab" type="button" role="tab" aria-selected="false" aria-controls="cmStmPanel" tabindex="-1">STM</button>
        <button id="cmSkillDotterTab" type="button" role="tab" aria-selected="false" aria-controls="cmSkillDotterPanel" tabindex="-1">Skill Dotter</button>
        <button id="cmLiveTab" type="button" role="tab" aria-selected="true" aria-controls="cmLivePanel">Live monitor</button>
      </div>
      <section class="cm-motifs" id="cmGeospatialPanel" role="tabpanel" aria-labelledby="cmGeospatialTab" hidden>
        <div class="cm-motif-heading"><h3>Geospatial graphs</h3>
          <div class="cm-motif-actions"><button type="button" data-motif-analyze>Analyze Current View</button>
            <button type="button" data-motif-live aria-pressed="false">Live</button></div></div>
        <p data-motif-status role="status">Off</p><p data-motif-stats></p>
        <p data-motif-recording></p>
        <p data-motif-copy-status role="status"></p><input data-motif-command readonly hidden aria-label="Highlight command">
        <section class="cm-similar" data-similar-library aria-labelledby="cmSimilarTitle">
          <div class="cm-similar-heading">
            <h4 id="cmSimilarTitle">Similar relation graphs</h4>
            <div class="cm-motif-actions" aria-label="Similar graph type" role="group">
              <button type="button" data-similar-type="relation" aria-pressed="true">Relations + material</button>
              <button type="button" data-similar-type="attributed" aria-pressed="false">Material and shape</button>
            </div>
          </div>
          <p data-similar-status>Loading saved graphs…</p>
          <p data-similar-warning role="status"></p>
          <div class="cm-similar-cards" data-similar-cards></div>
          <div class="cm-motif-actions" data-similar-navigation hidden>
            <button type="button" data-similar-back>Previous graphs</button>
            <button type="button" data-similar-next>Next graphs</button>
          </div>
        </section>
        <section class="cm-spatial" data-spatial-graph aria-label="Geospatial graph" hidden>
          <div class="cm-spatial-toolbar">
            <div class="cm-spatial-controls" role="group" aria-label="Graph view">
              <button type="button" data-spatial-mode="world" aria-pressed="true">World blobs</button>
              <button type="button" data-spatial-mode="patches" aria-pressed="false">Grid patches</button>
            </div>
            <div class="cm-spatial-controls">
              <button type="button" data-spatial-topology aria-pressed="false">Nodes &amp; edges</button>
              <label class="cm-spatial-filter"><input type="checkbox" data-spatial-far>Show far links</label>
              <div class="cm-spatial-controls" role="group" aria-label="Zoom">
                <button type="button" data-spatial-zoom=".8" aria-label="Zoom out">−</button>
                <button type="button" data-spatial-zoom="1.25" aria-label="Zoom in">+</button>
                <button type="button" data-spatial-zoom="0">Fit</button>
              </div>
            </div>
          </div>
          <p data-spatial-caption></p>
          <p data-spatial-empty hidden></p>
          <div class="cm-spatial-viewport" data-spatial-viewport>
            <svg data-spatial-canvas role="group" aria-label="World coordinates and spatial links"></svg>
            <svg data-spatial-axes viewBox="0 0 100 57" role="img" aria-label="Axes showing up, front, and right"></svg>
          </div>
          <div class="cm-spatial-selection" data-spatial-selection></div>
        </section>
        <details data-motif-blobs hidden><summary>World blobs and edges</summary><ul></ul></details>
        <details data-motif-patches hidden><summary>Grid patches</summary><button type="button" data-patches-reset hidden>Show all grid patches</button><ul></ul></details>
        <div data-motif-list class="cm-motif-list" aria-label="Recurring graphs"></div>
        <button type="button" data-motif-more hidden>Show more</button>
        <section class="cm-similar cm-ranking" data-graphlet-ranking aria-labelledby="cmRankingTitle">
          <div class="cm-similar-heading">
            <h4 id="cmRankingTitle">Graphlet frequency</h4>
            <label>Graph type
              <select data-ranking-type><option value="relation">Relations + material</option><option value="attributed">Material and shape</option></select>
            </label>
          </div>
          <p>Distinct placements from all saved analyses. Revisiting the same placement adds no count.</p>
          <p data-ranking-status role="status">Loading long-term catalog…</p>
          <div class="cm-ranking-layout" data-ranking-content hidden>
            <ol class="cm-ranking-bars" data-ranking-bars aria-label="Graphlets ranked by appearance count"></ol>
            <div data-ranking-preview></div>
          </div>
          <div class="cm-motif-actions" data-ranking-navigation hidden>
            <button type="button" data-ranking-back>Previous ranks</button>
            <button type="button" data-ranking-next>Next ranks</button>
          </div>
        </section>
      </section>
      <div id="cmIsPanel" role="tabpanel" aria-labelledby="cmIsTab" hidden>
        <div id="cmIsTeaching" class="cm-teach"></div>
        <section aria-labelledby="cmStructureTitle">
          <h3 id="cmStructureTitle" tabindex="-1">Structure Dotting</h3>
          <div id="cmDotterPanel" class="cm-dotter"></div>
        </section>
      </div>
      <div id="cmToPanel" class="cm-teach" role="tabpanel" aria-labelledby="cmToTab" hidden></div>
      <div id="cmActionPanel" class="ac-panel" role="tabpanel" aria-labelledby="cmActionTab" hidden></div>
      <div id="cmStmPanel" class="ac-panel stm-panel" role="tabpanel" aria-labelledby="cmStmTab" hidden></div>
      <div id="cmSkillDotterPanel" class="ac-panel" role="tabpanel" aria-labelledby="cmSkillDotterTab" hidden></div>
      <div id="cmLivePanel" role="tabpanel" aria-labelledby="cmLiveTab">
      <div class="cm-toolbar">
        <label class="cm-search">Search<input id="cmSearch" type="search" aria-label="Search concepts" autocomplete="off"></label>
        <label>Group<select id="cmGroup"><option value="all">All groups</option><option value="observe">Observed</option><option value="internal">Internal</option><option value="route">Route / derived</option></select></label>
        <label>Order<select id="cmSort"><option value="stable">Stable order</option><option value="activation">Highest activation</option></select></label>
        <label class="cm-checkbox"><input id="cmFreshOnly" type="checkbox">Fresh only</label>
        <button id="cmPause" type="button" aria-pressed="false">Pause</button><button id="cmRefresh" type="button">Refresh</button>
      </div>
      <section class="cm-attention" aria-label="Primitive concept attention">
        <label for="cmExploration">Random primitive attention <output id="cmExplorationValue" for="cmExploration">0.00</output></label>
        <input id="cmExploration" type="range" min="0" max="1" step="0.01" value="0" aria-describedby="cmExplorationHelp" disabled>
        <p id="cmExplorationHelp">0 adds no random requests. 1 fills spare slots with random observed block/fluid concepts. Task requests take priority.</p>
        <p id="cmAttentionStatus" role="status">Connecting to primitive evaluators…</p>
        <div id="cmAttentionSlots" class="cm-attention-slots" aria-label="Active primitive slots"></div>
      </section>
      <div class="cm-summary"><span id="cmCounts">—</span><span id="cmPublication">No publication</span><span>Trend · 30 s</span></div>
      <div class="cm-layout">
        <section class="cm-board" aria-label="Concept activation board">
          <table class="cm-table"><caption class="cm-sr-only">Concept activation, recent trend, freshness and evidence</caption><thead><tr><th scope="col">Concept</th><th scope="col">Activation</th><th scope="col">Trend</th><th scope="col">Status</th><th scope="col">Evidence / target</th></tr></thead></table>
          <p id="cmEmpty" class="cm-empty" hidden>No matching concepts</p>
        </section>
        <aside class="cm-inspector" aria-label="Concept details"><h3 id="cmDetailTitle">Concept detail</h3><div id="cmDetails">No selection</div></aside>
      </div>
      </div>
    </section>`;
  const $ = id => root.querySelector(`#${id}`);
  const motifs = mountBlobMotifMonitor(root.querySelector('.cm-motifs'));
  const geospatialTab = $('cmGeospatialTab'), liveTab = $('cmLiveTab');
  const isTab = $('cmIsTab'), toTab = $('cmToTab');
  const isTeaching = mountConceptTeaching($('cmIsTeaching'), 'is');
  const toTeaching = mountConceptTeaching($('cmToPanel'), 'to');
  const actionTab = $('cmActionTab'), skillDotterTab = $('cmSkillDotterTab'), stmTab = $('cmStmTab');
  const actionConcepts = mountActionConcepts($('cmActionPanel'), $('cmSkillDotterPanel'));
  const tabs = [geospatialTab, isTab, toTab, actionTab, stmTab, skillDotterTab, liveTab];
  const stm = mountStmInspector($('cmStmPanel'), root.querySelector('[data-spatial-graph]'), (...interval) => {
    selectTab(tabs.indexOf(actionTab));
    void actionConcepts.openInterval(...interval);
  });
  const panels = tabs.map(tab => $(tab.getAttribute('aria-controls')));
  const dotter = mountConceptDotter($('cmDotterPanel'));
  const table = root.querySelector('.cm-table');
  const groups = new Map(MONITOR_GROUPS.map(([kind, label]) => {
    const body = element('tbody'); body.dataset.group = kind; body.setAttribute('aria-label', label);
    const heading = element('tr', 'cm-group');
    const cell = element('th', '', label); cell.scope = 'rowgroup'; cell.colSpan = 5;
    heading.append(cell); body.append(heading); table.append(body);
    return [kind, body];
  }));
  const rows = new Map();
  let monitorVisible = false, activeTab = liveTab;
  let visible = false, paused = false, frame = null, timer = null, abort = null, requestVersion = 0;
  let selected = null, lastNow = Date.now(), error = '';
  let detailId = null, detailValues = new Map(), detailReason = null, detailEvidence = null;
  let expiryTimer = null, attentionBusy=false, attentionVersion=0, attentionTimer=null, attentionState=null;
  let attentionEditing=false, queuedIntensity=null;

  function createRow(data) {
    const row = element('tr'); row.dataset.concept = data.id; row.dataset.kind = data.kind;
    const concept = element('td');
    const button = element('button', 'cm-concept', data.label); button.type = 'button'; button.setAttribute('aria-pressed', 'false');
    button.addEventListener('click', () => { selected = data.id; renderSelection(); }); concept.append(button);
    const activationCell = element('td');
    const activation = element('div', 'cm-activation');
    const value = element('span', 'cm-activation-value');
    const meter = element('span', 'cm-meter'); meter.setAttribute('role', 'meter');
    meter.setAttribute('aria-label', `${data.label} activation`); meter.setAttribute('aria-valuemin', '0'); meter.setAttribute('aria-valuemax', '1');
    const fill = element('span', 'cm-meter-fill'); meter.append(fill); activation.append(value, meter); activationCell.append(activation);
    const trendCell = element('td');
    const trend = element('div', 'cm-trend');
    const canvas = element('canvas'); canvas.setAttribute('role', 'img');
    const direction = element('span', 'cm-trend-direction'); trend.append(canvas, direction); trendCell.append(trend);
    const status = element('td', 'cm-row-status');
    const evidence = element('td', 'cm-evidence');
    const target = element('span', 'cm-target'), reason = element('span', 'cm-reason'); evidence.append(target, reason);
    row.append(concept, activationCell, trendCell, status, evidence);
    return { row, button, meter, fill, value, canvas, direction, status, target, reason, data: null, changedUntil: 0 };
  }

  function drawTrend(entry) {
    const { canvas, data } = entry;
    const width = 92, height = 26, ratio = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = width * ratio; canvas.height = height * ratio;
    const ctx = entry.canvas.getContext('2d'); ctx.scale(ratio, ratio);
    ctx.clearRect(0, 0, width, height);
    ctx.strokeStyle = '#344248'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, height - 2); ctx.lineTo(width, height - 2); ctx.stroke();
    ctx.strokeStyle = data.available ? '#78d6b0' : '#7b858b'; ctx.lineWidth = 1.5;
    ctx.beginPath(); let drawing = false;
    for (const sample of data.history) {
      if (sample.value == null) { drawing = false; continue; }
      const x = Math.max(1, Math.min(width - 1, (sample.at - (lastNow - model.windowMs)) / model.windowMs * width));
      const y = 2 + (1 - sample.value) * (height - 4);
      if (drawing) ctx.lineTo(x, y); else ctx.moveTo(x, y);
      drawing = true;
      ctx.fillStyle = ctx.strokeStyle; ctx.fillRect(x - 1, y - 1, 2, 2);
    }
    ctx.stroke();
    canvas.setAttribute('aria-label', `${data.label}: ${trendLabels[data.trend]}, ${data.history.filter(sample => sample.value != null).length} samples in the last 30 seconds`);
  }

  function updateRow(data) {
    let entry = rows.get(data.id);
    if (!entry) { entry = createRow(data); rows.set(data.id, entry); }
    if (data.available && entry.data?.available && Math.abs(data.value - entry.data.value) >= 0.015) entry.changedUntil = lastNow + 700;
    entry.data = data;
    entry.row.classList.toggle('cm-changed', entry.changedUntil > lastNow);
    entry.row.dataset.status = data.status;
    entry.value.textContent = data.available ? data.value.toFixed(2) : '—';
    entry.fill.style.width = `${data.available ? data.value * 100 : 0}%`;
    entry.meter.hidden = !data.available;
    if (data.available) entry.meter.setAttribute('aria-valuenow', String(data.value));
    else entry.meter.removeAttribute('aria-valuenow');
    entry.status.textContent = data.status; entry.status.title = data.kind === 'route' ? 'No live observer value for route previews' : `Observation age: ${ageText(data.age_ms)}`;
    entry.direction.textContent = ({ rising: '↑', falling: '↓', steady: '→', unknown: '—' })[data.trend];
    entry.direction.setAttribute('aria-label', trendLabels[data.trend]);
    entry.target.textContent = targetText(data.target);
    entry.reason.textContent = data.reason || (data.kind === 'route' ? 'Route evaluator · no live measurement' : 'No assessment received');
    entry.reason.title = data.reason || '';
    return entry;
  }

  function detailRow(list, label, value) {
    const output = element('dd', '', value);
    list.append(element('dt', '', label), output);
    return output;
  }
  function renderSelection() {
    for (const [id, entry] of rows) {
      entry.row.classList.toggle('cm-selected', id === selected);
      entry.button.setAttribute('aria-pressed', String(id === selected));
    }
    const data = model.rows.find(row => row.id === selected);
    if (!data) return;
    if (detailId !== data.id) {
      detailId = data.id;
      $('cmDetailTitle').textContent = data.label;
      const details = $('cmDetails'); details.replaceChildren();
      details.append(element('p', 'cm-detail-id', data.id));
      const facts = element('dl'); detailValues = new Map();
      for (const label of ['Group', 'Status', 'Activation', 'Observation age', 'Coverage', 'Target', 'Distance', 'Closing rate', 'Feature weights', 'Request owner']) {
        detailValues.set(label, detailRow(facts, label, '—'));
      }
      detailRow(facts, 'Motor execution', 'Not reported by this feed');
      details.append(facts);
      detailReason = element('p'); detailEvidence = element('div');
      details.append(element('h4', '', 'Latest received evidence'), detailReason, detailEvidence);
      details.append(element('h4', '', 'Definition'), element('p', '', data.detail || 'Registered concept'));
      details.append(element('h4', '', 'Declared motor connections'));
      const connections = catalog.edges.filter(edge => edge.source === data.id && edge.kind === 'association');
      if (!connections.length) details.append(element('p', '', 'No direct motor association'));
      for (const edge of connections) {
        const motor = catalog.nodes.find(node => node.id === edge.target);
        details.append(element('strong', '', motor?.label || edge.target), element('p', '', edge.reason));
      }
      const sources = element('details'); sources.append(element('summary', '', 'Source references'));
      for (const source of data.sources || []) sources.append(element('code', 'cm-source', source));
      details.append(sources);
    }
    const values = {
      Group: MONITOR_GROUPS.find(([kind]) => kind === data.kind)[1], Status: paused ? `${data.status} at pause` : data.status,
      Activation: data.available ? data.value.toFixed(3) : data.kind === 'route' ? 'Not measured' : 'Unavailable',
      'Observation age': ageText(data.age_ms), Coverage: data.coverage == null || data.kind === 'route' ? '—' : `${Math.round(data.coverage * 100)}%`,
      Target: targetText(data.target) || '—', Distance: Number.isFinite(data.distance_m) ? `${data.distance_m.toFixed(2)} m` : '—',
      'Closing rate': Number.isFinite(data.closing_rate_mps) ? `${data.closing_rate_mps.toFixed(2)} m/s` : '—',
      'Feature weights':data.weights?`existence ${data.weights.existence??0} · closeness ${data.weights.closeness??0} · quantity ${data.weights.quantity??0}`:'—',
      'Request owner':data.request_owner||'—',
    };
    for (const [label, value] of Object.entries(values)) if (detailValues.get(label).textContent !== value) detailValues.get(label).textContent = value;
    const reason = data.reason || 'No assessment received';
    if (detailReason.textContent !== reason) detailReason.textContent = reason;
    const evidenceKey = JSON.stringify(data.evidence_ids);
    if (detailEvidence.dataset.key !== evidenceKey) {
      detailEvidence.dataset.key = evidenceKey;
      detailEvidence.replaceChildren(...data.evidence_ids.map(id => element('code', 'cm-source', String(id))));
    }
  }

  function render() {
    const listed = model.visibleRows({ query: $('cmSearch').value, group: $('cmGroup').value,
      sort: $('cmSort').value, freshOnly: $('cmFreshOnly').checked });
    const included = new Set(listed.map(data => data.id));
    for (const [id, entry] of rows) if (!included.has(id)) entry.row.remove();
    for (const [kind, body] of groups) {
      const groupRows = listed.filter(row => row.kind === kind);
      body.hidden = !groupRows.length;
      groupRows.forEach((data, index) => {
        const entry = updateRow(data);
        if (body.children[index + 1] !== entry.row) body.insertBefore(entry.row, body.children[index + 1] || null);
        drawTrend(entry);
      });
    }
    $('cmEmpty').hidden = listed.length > 0;
    const fresh = model.rows.filter(row => row.available).length;
    const measured = model.rows.filter(row => row.kind !== 'route').length;
    $('cmCounts').textContent = `${fresh}/${measured} fresh · ${listed.length}/${model.rows.length} shown`;
    $('cmFeed').textContent = paused ? 'Paused' : error || (fresh ? 'Live publication' : 'Unavailable / stale');
    $('cmFeed').dataset.state = paused ? 'paused' : fresh ? 'live' : 'offline';
    const publication = frame?.published_at_ms;
    $('cmPublication').textContent = Number.isFinite(publication)
      ? `${paused ? 'Snapshot' : 'Published'} ${new Date(publication).toLocaleTimeString()}${frame.dimension ? ` · ${frame.dimension}` : ''}` : 'No publication';
    renderSelection();
    scheduleExpiry();
  }

  function renderAttention(status) {
    if(!status)return;
    attentionState=status;
    $('cmExploration').disabled=false;
    if(!attentionEditing&&queuedIntensity===null){$('cmExploration').value=String(status.intensity);$('cmExplorationValue').textContent=Number(status.intensity).toFixed(2);}
    $('cmAttentionStatus').textContent=`${status.used_slots}/${status.capacity} primitive slots · ${status.explicit_slots} task/explicit · ${status.random_slots} random · resamples every ${(status.random_period_ms/1000).toFixed(0)} s`;
    $('cmAttentionSlots').replaceChildren(...(status.slots??[]).map(slot=>{
      const item=element('span','cm-attention-slot',`${slot.label||slot.id} · ${slot.state==='active'?Number(slot.activation).toFixed(2):slot.state}`);
      item.dataset.concept=slot.id;item.title=`${slot.request_owner} · existence ${slot.weights?.existence??0}, closeness ${slot.weights?.closeness??0}, quantity ${slot.weights?.quantity??0}`;return item;
    }));
  }
  async function attentionRequest(intensity) {
    if(attentionBusy){if(intensity!==undefined)queuedIntensity=intensity;return;}
    attentionBusy=true;const version=++attentionVersion;
    try {
      const result=await fetch('/api/concept-attention',intensity===undefined?{cache:'no-store'}:
        {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({intensity})});
      const payload=await result.json();if(!result.ok)throw new Error(payload.error||'Primitive attention unavailable');
      if(version===attentionVersion)renderAttention(payload.primitive_attention);
    }catch(failure){$('cmAttentionStatus').textContent=failure.message; if(!attentionState)$('cmExploration').disabled=true;}
    finally{attentionBusy=false;if(queuedIntensity!==null){const next=queuedIntensity;queuedIntensity=null;void attentionRequest(next);}}
  }
  $('cmExploration').addEventListener('input',()=>{
    attentionEditing=true;$('cmExplorationValue').textContent=Number($('cmExploration').value).toFixed(2);
    clearTimeout(attentionTimer);attentionTimer=setTimeout(()=>{attentionEditing=false;void attentionRequest(Number($('cmExploration').value));},180);
  });
  $('cmExploration').addEventListener('change',()=>{clearTimeout(attentionTimer);attentionEditing=false;void attentionRequest(Number($('cmExploration').value));});
  function stop() { clearTimeout(timer); clearTimeout(expiryTimer); timer = null; expiryTimer = null; requestVersion++; abort?.abort(); abort = null; }
  function runnable() { return visible && !paused && !document.hidden; }
  function scheduleExpiry() {
    clearTimeout(expiryTimer);
    const fresh = model.rows.filter(row => row.available);
    if (!runnable() || !fresh.length) return;
    const timestamps = [frame.published_at_ms, ...fresh.map(row => frame.concept_observations[row.concept_id ?? row.id.split(':')[1]].observation_at_ms)];
    const delay = Math.max(1, Math.min(...timestamps) + 1501 - Date.now());
    // Expire cached values even if the next HTTP request stalls.
    expiryTimer = setTimeout(() => { lastNow = Date.now(); model.update(frame, lastNow); render(); }, delay);
  }
  async function poll() {
    if (!runnable() || abort) return;
    const version = ++requestVersion;
    const controller = new AbortController(); abort = controller;
    const timeout = setTimeout(() => controller.abort(), 4000);
    try {
      const result = await fetch('/api/concept-live', { cache: 'no-store', signal: controller.signal });
      if (!result.ok) throw new Error('Live feed unavailable');
      const next = await result.json();
      if (version !== requestVersion || !runnable()) return;
      frame = next; error = '';
      if(next.available&&next.primitive_attention)renderAttention(next.primitive_attention);
    } catch (failure) {
      if (version !== requestVersion || !runnable()) return;
      frame = null; error = failure.name === 'AbortError' ? 'Live feed timed out' : 'Live feed unavailable';
    } finally {
      clearTimeout(timeout);
      if (abort === controller) abort = null;
      if (version === requestVersion && runnable()) {
        lastNow = Date.now(); model.update(frame, lastNow); render();
        timer = setTimeout(poll, 500);
      }
    }
  }
  for (const id of ['cmSearch', 'cmGroup', 'cmSort', 'cmFreshOnly']) $(id).addEventListener(id === 'cmSearch' ? 'input' : 'change', render);
  $('cmPause').addEventListener('click', () => {
    paused = !paused; stop();
    $('cmPause').textContent = paused ? 'Resume' : 'Pause'; $('cmPause').setAttribute('aria-pressed', String(paused));
    $('cmRefresh').disabled = paused;
    if (!paused) { lastNow = Date.now(); model.update(frame, lastNow); void poll(); }
    render();
  });
  $('cmRefresh').addEventListener('click', () => { stop(); void poll(); });
  function updateVisibility() {
    visible = monitorVisible && activeTab === liveTab;
    motifs.setVisible(monitorVisible && activeTab === geospatialTab);
    isTeaching.setVisible(monitorVisible && activeTab === isTab);
    toTeaching.setVisible(monitorVisible && activeTab === toTab);
    actionConcepts.setVisible(!monitorVisible ? '' : activeTab === actionTab ? 'action'
      : activeTab === skillDotterTab ? 'dotter' : '');
    stm.setVisible(monitorVisible && activeTab === stmTab);
    if (monitorVisible && activeTab === isTab) dotter.refreshWiring();
    stop();
    if (runnable()) {
      lastNow = Date.now(); model.update(frame, lastNow); render(); void poll(); void attentionRequest();
    }
  }
  function selectTab(index) {
    if (tabs[index] === activeTab) return;
    activeTab = tabs[index];
    tabs.forEach((tab, i) => {
      tab.setAttribute('aria-selected', String(i === index));
      tab.tabIndex = i === index ? 0 : -1;
      panels[i].hidden = i !== index;
    });
    $('cmFeed').hidden = activeTab !== liveTab;
    updateVisibility();
  }
  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => selectTab(index));
    tab.addEventListener('keydown', event => {
      const next = { ArrowLeft: (index + tabs.length - 1) % tabs.length,
        ArrowRight: (index + 1) % tabs.length, Home: 0, End: tabs.length - 1 }[event.key];
      if (next === undefined) return;
      event.preventDefault();
      selectTab(next);
      tabs[next].focus();
    });
  });
  document.addEventListener('visibilitychange', () => {
    stop();
    if (runnable()) { lastNow = Date.now(); model.update(frame, lastNow); render(); void poll(); }
  });
  model.update(null, lastNow); render();
  return {
    selectPanel(name) {
      if (name === 'action') selectTab(tabs.indexOf(actionTab));
      if (name === 'stm') selectTab(tabs.indexOf(stmTab));
      if (name === 'skill-dotter') selectTab(tabs.indexOf(skillDotterTab));
    },
    setVisible(next) {
      monitorVisible = next;
      updateVisibility();
    },
  };
}
