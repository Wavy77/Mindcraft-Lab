const material = block => block.replace(/^minecraft:/, '').replaceAll('_', ' ');
const location = ({ x, y, z }) => `${x}, ${y}, ${z}`;
const palette = { anchor: '#dfca90', include: '#86dbb1', exclude: '#f09d89', support: '#77a9c5', neutral: '#6c7773' };

export function mountConceptRefinement(root, { load, mutate }) {
  root.innerHTML = `
    <section>
      <div class="cm-teach-actions">
        <h3>Inspect and refine</h3>
        <button type="button" data-open-refinement>Open saved scans</button>
      </div>
      <div data-example-editor hidden>
        <div class="cm-teach-actions">
          <label>Scan <select data-example></select></label>
          <label>View <select data-projection><option value="side">Side</option><option value="top">Top</option><option value="front">Front</option></select></label>
          <label>Click to <select data-mark><option value="include">Include</option><option value="exclude">Exclude</option><option value="">Clear mark</option></select></label>
          <button type="button" data-save-refinement>Save refinement</button>
        </div>
        <p data-example-focus></p>
        <p>Gold marks the anchor. Blue is evaluated, green is marked Include, and red is removed. Include marks limit this scan to the selected blobs or edges.</p>
        <div class="cm-refine-grid">
          <canvas data-scan-canvas width="580" height="330" role="img" aria-label="Saved graph. Use the blob list to mark parts with the keyboard."></canvas>
          <div data-scan-blobs></div>
        </div>
        <details data-edge-editor><summary>Mark edges</summary><div data-scan-edges></div></details>
      </div>
    </section>
    <section>
      <h3>Concept dotting</h3>
      <div class="cm-teach-actions">
        <select aria-label="Concept that identifies evidence to remove" data-rule-source></select>
        <span>is not</span>
        <select aria-label="Concept receiving the exclusion" data-rule-target></select>
        <button type="button" data-save-rule>Add</button>
      </div>
      <p>Removes the blobs identified by the first concept from the second concept’s evaluation graph.</p>
      <div data-rules></div>
    </section>
    <p role="status" data-refine-message></p>`;

  const $ = selector => root.querySelector(selector);
  const scanPicker = $('[data-example]');
  const canvas = $('[data-scan-canvas]');
  const ruleSource = $('[data-rule-source]');
  const ruleTarget = $('[data-rule-target]');
  let selected, activeId, data, marks = new Map(), edgeMarks = new Map(), positions = [], busy = false, revision = 0, ruleSignature;
  const saveButton = $('[data-save-refinement]');

  function say(message) { $('[data-refine-message]').textContent = message; }

  function appearance(node) {
    if (data.example.anchor === node.id) return 'anchor';
    const part = data.example.parts.find(part => part.id === node.id);
    return marks.get(node.id) || (part?.used ? 'support' : part?.reason ? 'exclude' : 'neutral');
  }

  function draw() {
    if (!data?.example) return;
    const graph = data.example.graph;
    const [horizontal, vertical] = { side: ['x', 'y'], top: ['x', 'z'], front: ['z', 'y'] }[$('[data-projection]').value];
    const points = graph.nodes.flatMap(node => node.worldCells);
    const lowH = Math.min(...points.map(p => p[horizontal])), highH = Math.max(...points.map(p => p[horizontal]));
    const lowV = Math.min(...points.map(p => p[vertical])), highV = Math.max(...points.map(p => p[vertical]));
    const size = Math.min((canvas.width - 80) / (highH - lowH + 1), (canvas.height - 62) / (highV - lowV + 1), 36);
    const pixel = point => [40 + (point[horizontal] - lowH + .5) * size, canvas.height - 32 - (point[vertical] - lowV + .5) * size];
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#b7c9be';
    ctx.font = '14px system-ui';
    ctx.fillText(`${horizontal.toUpperCase()} →   ${vertical.toUpperCase()} ↑`, 16, 23);
    const nodes = new Map(graph.nodes.map(node => [node.id, node]));
    for (const edge of data.example.edges.filter(edge => edge.distance !== 'far')) {
      const style = edgeMarks.get(edge.id) || (edge.used ? 'support' : 'exclude');
      ctx.globalAlpha = edge.used || edgeMarks.has(edge.id) ? .8 : .3;
      ctx.strokeStyle = palette[style];
      ctx.beginPath();
      ctx.moveTo(...pixel(nodes.get(edge.from).anchor));
      ctx.lineTo(...pixel(nodes.get(edge.to).anchor));
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    positions = [];
    const ordered = [...graph.nodes].sort((a, b) => Number(appearance(a) !== 'neutral') - Number(appearance(b) !== 'neutral'));
    for (const node of ordered) for (const cell of node.worldCells) {
      const [x, y] = pixel(cell);
      const radius = Math.max(2, size * .43);
      ctx.fillStyle = palette[appearance(node)];
      ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
      positions.push({ x, y, radius, id: node.id });
    }
  }

  function renderMarks() {
    const list = $('[data-scan-blobs]');
    for (const row of list.children) {
      const node = data.example.graph.nodes.find(node => node.id === row.dataset.nodeId);
      const state = appearance(node);
      row.dataset.mark = state;
      row.querySelector('select').value = state === 'anchor' ? 'include' : marks.get(node.id) || '';
    }
    for (const row of $('[data-scan-edges]').children) {
      const edge = data.example.edges.find(edge => edge.id === row.dataset.edgeId);
      row.dataset.mark = edgeMarks.get(edge.id) || (edge.used ? 'support' : 'exclude');
    }
    draw();
  }

  function renderExample() {
    $('[data-example-editor]').hidden = !data?.example;
    if (!data?.example) return;
    scanPicker.replaceChildren(...data.examples.map(example => {
      const option = document.createElement('option');
      option.value = example.id;
      option.textContent = `Scan ${example.index} · ${example.applies ? 'Applies' : 'Reject'} · ${location(example.point)}`;
      return option;
    }));
    scanPicker.value = data.example.id;
    $('[data-example-focus]').textContent = `Anchor · ${material(data.example.point.block)} at ${location(data.example.point)}`;
    const list = $('[data-scan-blobs]');
    list.replaceChildren(...data.example.graph.nodes.map(node => {
      const row = document.createElement('label');
      row.dataset.nodeId = node.id;
      row.dataset.material = node.blockId;
      const description = document.createElement('span');
      description.textContent = `${material(node.blockId)} · ${node.voxelCount} blocks · ${location(node.anchor)}`;
      description.title = data.example.parts.find(part => part.id === node.id)?.reason ?? '';
      const mark = document.createElement('select');
      mark.innerHTML = '<option value="">Unmarked</option><option value="include">Include</option><option value="exclude">Exclude</option>';
      mark.disabled = node.id === data.example.anchor;
      mark.setAttribute('aria-label', `Mark ${description.textContent}`);
      mark.addEventListener('change', () => { marks.set(node.id, mark.value); renderMarks(); });
      row.append(description, mark);
      return row;
    }));
    const nodes = new Map(data.example.graph.nodes.map(node => [node.id, node]));
    $('[data-edge-editor]').hidden = !data.example.edges.length;
    $('[data-scan-edges]').replaceChildren(...data.example.edges.map(edge => {
      const row = document.createElement('label');
      row.dataset.edgeId = edge.id;
      const span = document.createElement('span');
      const from = nodes.get(edge.from), to = nodes.get(edge.to);
      span.textContent = `${material(from.blockId)} (${location(from.anchor)}) → ${edge.direction} → ${material(to.blockId)} (${location(to.anchor)})`;
      span.title = edge.reason ?? '';
      const mark = document.createElement('select');
      mark.innerHTML = '<option value="">Unmarked</option><option value="include">Include</option><option value="exclude">Exclude</option>';
      mark.value = edgeMarks.get(edge.id) || '';
      mark.setAttribute('aria-label', `Mark edge ${span.textContent}`);
      mark.addEventListener('change', () => { edgeMarks.set(edge.id, mark.value); renderMarks(); });
      row.append(span, mark);
      return row;
    }));
    renderMarks();
  }

  async function open(id, example) {
    if (!id) return;
    const ticket = ++revision;
    try {
      const reply = await load(id, example);
      if (ticket !== revision || selected?.id !== id) return;
      activeId = id;
      data = reply;
      marks = new Map([
        ...(data.example?.refinement.include ?? []).map(id => [id, 'include']),
        ...(data.example?.refinement.exclude ?? []).map(id => [id, 'exclude'])
      ]);
      edgeMarks = new Map([
        ...(data.example?.refinement.includeEdges ?? []).map(id => [id, 'include']),
        ...(data.example?.refinement.excludeEdges ?? []).map(id => [id, 'exclude'])
      ]);
      renderExample();
    } catch (error) { if (ticket === revision) say(error.message); }
  }

  async function update(action, args, message) {
    if (busy) return false;
    busy = true;
    saveButton.disabled = true;
    try { await mutate(action, args); say(message); return true; }
    catch (error) { say(error.message); return false; }
    finally { busy = false; saveButton.disabled = false; }
  }

  $('[data-open-refinement]').addEventListener('click', () => void open(selected?.id));
  scanPicker.addEventListener('change', () => void open(activeId, scanPicker.value));
  $('[data-projection]').addEventListener('change', draw);
  canvas.addEventListener('click', event => {
    const rect = canvas.getBoundingClientRect();
    const x = (event.clientX - rect.left) * canvas.width / rect.width;
    const y = (event.clientY - rect.top) * canvas.height / rect.height;
    const hit = positions.findLast(point => Math.abs(x - point.x) <= point.radius && Math.abs(y - point.y) <= point.radius);
    if (!hit || hit.id === data.example.anchor) return;
    marks.set(hit.id, $('[data-mark]').value);
    renderMarks();
  });
  saveButton.addEventListener('click', async () => {
    const id = activeId, exampleId = data.example.id;
    const ok = await update('refine', { id, exampleId, revision: data.example.refinement.revision,
      include: [...marks].filter(([, mark]) => mark === 'include').map(([id]) => id),
      exclude: [...marks].filter(([, mark]) => mark === 'exclude').map(([id]) => id),
      includeEdges: [...edgeMarks].filter(([, mark]) => mark === 'include').map(([id]) => id),
      excludeEdges: [...edgeMarks].filter(([, mark]) => mark === 'exclude').map(([id]) => id)
    }, 'Refinement saved.');
    if (ok && activeId === id && data.example.id === exampleId) await open(id, exampleId);
  });
  $('[data-save-rule]').addEventListener('click', () => void update('set-exclusion',
    { source: ruleSource.value, target: ruleTarget.value, enabled: true }, 'Exclusion saved.'));

  return {
    render(concept, models, rules) {
      selected = concept;
      $('[data-open-refinement]').disabled = !(selected?.positive || selected?.negative);
      if (activeId && selected?.id !== activeId) {
        activeId = undefined;
        revision++;
        $('[data-example-editor]').hidden = true;
      }
      const trained = models.filter(model => model.mode === 'is' && (model.trained || model.structured));
      const signature = JSON.stringify([trained.map(({ id, label }) => [id, label]), rules]);
      if (signature === ruleSignature) return;
      ruleSignature = signature;
      const current = [ruleSource.value, ruleTarget.value];
      for (const [i, select] of [ruleSource, ruleTarget].entries()) {
        select.replaceChildren(...trained.map(({ id, label }) => new Option(label, id)));
        if (trained.some(model => model.id === current[i])) select.value = current[i];
        else if (i === 1 && trained.length > 1) select.selectedIndex = 1;
      }
      $('[data-save-rule]').disabled = trained.length < 2;
      const labels = new Map(trained.map(({ id, label }) => [id, label]));
      $('[data-rules]').replaceChildren(...rules.map(({ source, target }) => {
        const row = document.createElement('div');
        const text = document.createElement('span');
        text.textContent = `${labels.get(source) ?? source} is not ${labels.get(target) ?? target}`;
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.textContent = 'Remove';
        remove.setAttribute('aria-label', 'Remove ' + text.textContent);
        remove.addEventListener('click', () => void update('set-exclusion', { source, target, enabled: false }, 'Exclusion removed.'));
        row.append(text, remove);
        return row;
      }));
    }
  };
}
