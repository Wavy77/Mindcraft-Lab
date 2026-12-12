const create = (tag, text) => Object.assign(document.createElement(tag), { textContent: text });
const formatBlock = block => block?.replace('minecraft:', '').replaceAll('_', ' ') ?? '';
const coordinates = ({ x, y, z }) => `${x}, ${y}, ${z}`;
const isActive = run => run?.state === 'running';
const savedRunKey = 'andy.mimic.run';

export function mountLearnedSkills(root, request, viewDemonstration) {
  root.innerHTML = `
    <div class="learning-toolbar">
      <label>Skill <select data-skill-select></select></label>
      <button type="button" data-skill-refresh>Refresh</button>
    </div>
    <ul class="learned-demonstrations" data-skill-demos></ul>
    <details data-deleted-demonstrations hidden>
      <summary>Recently deleted</summary>
      <ul class="learned-demonstrations" data-deleted-demos></ul>
    </details>
    <p data-mimic-instructions id="mimic-instructions">Point Andy at a matching structure and choose Preview mimic. Start mimic unlocks after a target is found.</p>
    <div class="learning-toolbar">
      <button type="button" data-mimic-preview>Preview mimic</button>
      <button type="button" data-mimic-start disabled>Start mimic</button>
      <button type="button" data-mimic-stop hidden>Stop mimic</button>
    </div>
    <p role="status" data-mimic-status id="mimic-status"></p>
    <figure data-mimic-figure hidden>
      <div class="mimic-ray-grid" data-mimic-grid role="img" aria-label="Andy’s sampled view with the first mimic target highlighted"></div>
      <figcaption data-mimic-caption></figcaption>
    </figure>`;
  const get = key => root.querySelector(`[data-${key}]`);
  const chooser = get('skill-select'), previewButton = get('mimic-preview'), start = get('mimic-start'), stop = get('mimic-stop');
  let skills = [], deleted = [], preview, run, visible = false, busy = false, message = '', timer, pollGeneration = 0;
  let runId = sessionStorage.getItem(savedRunKey);

  function render() {
    const skill = skills.find(item => item.id === chooser.value);
    const running = isActive(run);
    const pending = Boolean(runId && !run);
    chooser.disabled = busy || running || pending || skills.length === 0;
    previewButton.disabled = busy || running || pending || !skill?.usable;
    start.disabled = busy || running || pending || !preview;
    stop.hidden = !running;
    stop.disabled = busy || Boolean(run?.cancellation_requested);
    get('skill-demos').replaceChildren(...(skill?.demos ?? []).map(demo => demonstrationRow(demo, false)));
    get('deleted-demonstrations').hidden = !deleted.length;
    get('deleted-demos').replaceChildren(...deleted.map(demo => demonstrationRow(demo, true)));
    const instructions = get('mimic-instructions');
    instructions.hidden = Boolean(preview) || running || pending || !skill?.usable;
    start.setAttribute('aria-describedby', preview ? 'mimic-status' : 'mimic-instructions');
    start.title = !preview ? 'Choose Preview mimic and match a target first.' : '';
    const progress = run?.mimic_progress;
    const reason = run?.error?.message ?? run?.result?.match(/^\[NATIVE_COMMAND\] reason=(.+)$/m)?.[1];
    get('mimic-status').textContent = message || (running
      ? progress?.total
        ? `${progress.completed} of ${progress.total} verified${progress.target ? ` · ${progress.action?.replace('_block', '')} [${coordinates(progress.target)}]` : ''}`
        : 'Matching the live structure…'
      : run?.state === 'succeeded' ? `Finished · ${progress?.completed ?? ''} verified edits`
        : run?.state === 'cancelled' ? 'Mimic stopped.'
          : run?.state === 'failed' ? reason || 'Mimic stopped before completion.'
            : pending ? 'Looking up the current mimic run…'
              : !skills.length ? 'Saved demonstrations will appear here.'
                : !skill?.usable ? 'This skill needs a completed demonstration with linked block actions.'
                  : preview?.teleop ? 'Preview ready. Release Minecraft teleop before starting.'
                    : preview ? 'Preview ready.' : 'Look toward the structure you want Andy to mimic on.');
    get('mimic-figure').hidden = !preview;
    if (!preview) return;
    const grid = get('mimic-grid');
    if (grid.dataset.token === preview.token) return;
    grid.dataset.token = preview.token;
    grid.style.setProperty('--ray-columns', preview.gridWidth);
    const hits = new Map(preview.grid.map(ray => [ray.index, ray]));
    grid.replaceChildren(...Array.from({ length: preview.gridWidth ** 2 }, (_, index) => {
      const cell = create('span', '');
      const ray = hits.get(index);
      if (ray?.target) cell.dataset.ray = 'target';
      else if (ray?.selected) cell.dataset.ray = 'structure';
      else if (ray?.hit) cell.dataset.ray = 'hit';
      return cell;
    }));
    const action = preview.action === 'place_block' ? `Place at [${coordinates(preview.destination)}] on its matched support`
      : `Break ${formatBlock(preview.material)} at [${coordinates(preview.target)}]`;
    get('mimic-caption').textContent = `${action} · ${preview.total} steps · ${preview.examples} matching demonstration${preview.examples === 1 ? '' : 's'}`;
  }

  function demonstrationRow(demo, removed) {
    const row = create('li', '');
    const details = create('span', '');
    const edits = (demo.edits ?? []).map(edit => `${edit.type === 'place' ? 'Place' : 'Break'} ${formatBlock(edit.block)}`).join(' · ');
    const date = new Date(demo.startedAt).toLocaleString();
    const status = removed ? '' : demo.usable ? `${demo.actions} actions` : demo.complete ? 'Review only' : 'Incomplete';
    details.textContent = [date, status, edits].filter(Boolean).join(' · ');
    const title = create(removed ? 'strong' : 'button', demo.name);
    if (!removed) {
      title.type = 'button';
      title.onclick = () => viewDemonstration(demo.id);
    }
    const action = create('button', removed ? 'Restore' : 'Delete');
    action.type = 'button';
    action.dataset[removed ? 'restoreDemo' : 'deleteDemo'] = demo.id;
    action.disabled = busy || isActive(run) || Boolean(runId && !run);
    action.setAttribute('aria-label', `${action.textContent} ${demo.name} · ${details.textContent}`);
    action.onclick = () => void perform(async () => {
      await request(removed ? 'restore-demonstration' : 'delete-demonstration', { id: demo.id });
      preview = null;
      await refresh();
      message = removed ? 'Demonstration restored.' : 'Demonstration moved to Recently deleted.';
    });
    row.append(title, details, action);
    return row;
  }

  async function perform(operation) {
    if (busy) return;
    busy = true;
    message = '';
    render();
    try { await operation(); }
    catch (error) { message = error.message; }
    finally { busy = false; render(); }
  }

  async function refresh(preferred = chooser.value) {
    const reply = await request('?skills');
    const priorDemos = skills.find(skill => skill.id === preview?.id)?.demos;
    skills = reply.skills;
    deleted = reply.deleted ?? [];
    chooser.replaceChildren(...skills.map(skill => new Option(
      `${skill.name}${skill.named ? '' : ' · ungrouped'} (${skill.demos.length})`, skill.id)));
    const selected = skills.find(skill => skill.id === preferred) ?? skills.find(skill => skill.usable) ?? skills[0];
    chooser.value = selected?.id ?? '';
    if (preview && (preview.id !== chooser.value || JSON.stringify(selected?.demos) !== JSON.stringify(priorDemos))) preview = null;
  }

  function setRun(value) {
    run = value;
    runId = value.run_id;
    if (isActive(value)) sessionStorage.setItem(savedRunKey, runId);
    else sessionStorage.removeItem(savedRunKey);
  }

  async function poll(generation) {
    if (!visible || generation !== pollGeneration || !runId || (run && !isActive(run))) return;
    try {
      const value = await request('mimic-status', { runId });
      if (generation !== pollGeneration) return;
      setRun(value);
      message = '';
    } catch (error) {
      if (generation !== pollGeneration) return;
      message = error.message;
      if (/unknown run id/i.test(error.message)) {
        sessionStorage.removeItem(savedRunKey);
        runId = null;
      }
    }
    render();
    if (runId && (!run || isActive(run))) timer = setTimeout(() => void poll(generation), 900);
  }

  chooser.onchange = () => {
    message = '';
    preview = null;
    run = null;
    runId = null;
    render();
  };
  get('skill-refresh').onclick = () => void perform(() => refresh());
  previewButton.onclick = () => void perform(async () => {
    preview = null;
    preview = await request('mimic-preview', { skill: chooser.value });
  });
  start.onclick = () => void perform(async () => {
    const response = await request('mimic-start', { skill: preview.id, token: preview.token });
    setRun(response.run);
    preview = null;
    void poll(++pollGeneration);
  });
  stop.onclick = () => void perform(async () => setRun(await request('mimic-stop', { runId })));

  render();
  return {
    show(value, preferred) {
      visible = value;
      clearTimeout(timer);
      pollGeneration++;
      if (visible) {
        void perform(() => refresh(preferred));
        void poll(pollGeneration);
      }
    },
  };
}
