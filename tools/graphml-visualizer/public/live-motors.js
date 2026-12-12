async function request(op, payload = {}) {
  const response = await fetch('/api/live-motors', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ op, ...payload }),
    signal: AbortSignal.timeout(4500),
    keepalive: op === 'release',
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Live motor controls are unavailable.');
  return data;
}

export function mountLiveMotors(root) {
  root.innerHTML = `
    <div class="live-motor-toolbar">
      <p data-status role="status">Connecting to Andy…</p>
      <button type="button" data-stop>Stop motors</button>
    </div>
    <p class="motor-help">Hold to run until release. Run starts a finite action.</p>
    <div class="live-motor-grid"></div>
    <form data-arguments hidden></form>`;

  const status = root.querySelector('[data-status]');
  const stop = root.querySelector('[data-stop]');
  const form = root.querySelector('[data-arguments]');
  const grid = root.querySelector('.live-motor-grid');
  let motors = [], controlsKey = '', holdButtons = [], runButtons = [];
  let visible = false, timer, visibleGeneration = 0;
  let active, pendingRun, stopping = false, snapshot = {}, feedback = '', activityRevision = 0;

  function busy() { return Boolean(pendingRun || stopping); }

  function render() {
    const running = snapshot.run?.state === 'running';
    const blocked = !snapshot.ready || busy() || running || snapshot.held || Boolean(active);
    for (const button of holdButtons) {
      const held = button === active?.button && !active.released;
      button.disabled = blocked && !held;
      button.setAttribute('aria-pressed', String(held));
    }
    for (const button of runButtons) button.disabled = blocked;
    const submit = form.querySelector('[type=submit]');
    if (submit) submit.disabled = blocked;
    stop.disabled = stopping || (!active && !running && !snapshot.held && !pendingRun);
    const run = snapshot.run;
    const runStatus = run && `${run.label}: ${run.state}${run.detail ? ` · ${run.detail}` : ''}`;
    const text = feedback || (active?.released ? 'Releasing motor…' : active ? `Holding ${active.label}…` : '')
      || runStatus || snapshot.problem || (snapshot.ready ? 'Andy is ready.' : 'Connecting to Andy…');
    if (status.textContent !== text) status.textContent = text;
  }

  async function poll(generation) {
    if (!visible || generation !== visibleGeneration) return;
    if (!active && !busy()) {
      const revision = activityRevision;
      try {
        const latest = await request('status');
        if (generation === visibleGeneration && revision === activityRevision) snapshot = latest;
      } catch (error) {
        if (generation === visibleGeneration && revision === activityRevision) {
          snapshot = { ...snapshot, ready: false, problem: error.message };
        }
      }
      render();
    }
    if (generation === visibleGeneration) timer = setTimeout(() => void poll(generation), 800);
  }

  function finishHold(current) {
    if (current.releaseRequest) return current.releaseRequest;
    current.releaseRequest = request('release', { id: current.id }).catch(error => {
      feedback = `${error.message} The hold lease will expire.`;
    }).finally(() => {
      if (active === current) active = undefined;
      render();
    });
    return current.releaseRequest;
  }

  function release() {
    const current = active;
    if (!current || current.released) return;
    current.released = true;
    clearTimeout(current.timer);
    if (current.started) void finishHold(current);
    render();
  }

  async function sendHold(current, op) {
    try {
      const result = await request(op, { id: current.id, motor: current.motor });
      if (!result.held && !current.released) throw new Error('Hold expired. Press again.');
      current.started = true;
    } catch (error) {
      if (!current.released) feedback = error.message;
      current.released = true;
    }
    if (current.released) await finishHold(current);
    else current.timer = setTimeout(() => void sendHold(current, 'pulse'), 150);
  }

  function press(button, source) {
    if (!visible || document.hidden || active || button.disabled) return false;
    activityRevision++;
    feedback = '';
    form.hidden = true;
    const motor = motors.find(item => item.id === button.dataset.hold);
    active = { id: crypto.randomUUID(), motor: motor.id, label: motor.label, button, source };
    active.pressRequest = sendHold(active, 'press');
    render();
    return true;
  }

  function bindHoldButtons() {
    for (const button of holdButtons) {
      button.addEventListener('pointerdown', event => {
        if (event.button === 0 && !event.ctrlKey && press(button, event.pointerId)) {
          button.setPointerCapture(event.pointerId);
          event.preventDefault();
        }
      });
      for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
        button.addEventListener(type, event => { if (active?.source === event.pointerId) release(); });
      }
      button.addEventListener('contextmenu', event => event.preventDefault());
      button.addEventListener('keydown', event => {
        if (event.key !== ' ' && event.key !== 'Enter') return;
        event.preventDefault();
        if (!event.repeat) press(button, event.key);
      });
      button.addEventListener('keyup', event => { if (active?.source === event.key) release(); });
      button.addEventListener('blur', () => { if (active?.button === button) release(); });
    }
  }

  async function runMotor(motor, args) {
    activityRevision++;
    feedback = `Starting ${motor.label}…`;
    pendingRun = request('run', { motor: motor.id, args });
    render();
    try {
      snapshot = await pendingRun;
      form.hidden = true;
      if (!stopping) feedback = '';
    } catch (error) {
      if (!stopping) feedback = error.message;
    } finally {
      pendingRun = undefined;
      render();
    }
  }

  function bindRunButtons() {
    for (const button of runButtons) button.addEventListener('click', () => {
      const motor = motors.find(item => item.id === button.dataset.run);
      if (!motor.fields.length) { void runMotor(motor, []); return; }
      form.innerHTML = `<h3>Run ${motor.label}</h3><div class="live-motor-arguments">
        ${motor.fields.map(([label, value = '']) => `<label>${label}<input type="number" step="1" required value="${value}"></label>`).join('')}
        <button type="submit">Start</button><button type="button" data-dismiss>Cancel</button></div>`;
      form.hidden = false;
      form.querySelector('input').focus();
      form.querySelector('[data-dismiss]').onclick = () => { form.hidden = true; button.focus(); };
      form.onsubmit = event => {
        event.preventDefault();
        if (!busy()) void runMotor(motor, [...form.querySelectorAll('input')].map(input => input.valueAsNumber));
      };
    });
  }

  stop.addEventListener('click', async () => {
    const current = active;
    activityRevision++;
    stopping = true;
    release();
    feedback = 'Stopping motors…';
    render();
    try {
      // Wait for the initial press to reach the server before issuing Stop.
      await current?.pressRequest;
      await pendingRun?.catch(() => {});
      snapshot = await request('stop');
      feedback = '';
    } catch (error) {
      feedback = error.message;
    } finally {
      stopping = false;
      render();
    }
  });

  window.addEventListener('blur', release);
  window.addEventListener('pagehide', release);
  document.addEventListener('visibilitychange', () => { if (document.hidden) release(); });
  function controlButton(motor, kind, label) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset[kind] = motor.id;
    button.textContent = label;
    button.setAttribute('aria-label', `${label} ${motor.label}`);
    return button;
  }

  function setMotors(next) {
    const key = JSON.stringify(next);
    if (key === controlsKey) return;
    controlsKey = key;
    release();
    motors = next;
    form.hidden = true;
    grid.replaceChildren(...motors.map(motor => {
      const card = document.createElement('section');
      card.className = 'live-motor-card';
      const heading = document.createElement('h3');
      heading.textContent = motor.label;
      const buttons = document.createElement('div');
      if (motor.held) buttons.append(controlButton(motor, 'hold', 'Hold'));
      if (motor.task) buttons.append(controlButton(motor, 'run', 'Run'));
      card.append(heading, buttons);
      return card;
    }));
    holdButtons = [...grid.querySelectorAll('[data-hold]')];
    runButtons = [...grid.querySelectorAll('[data-run]')];
    bindHoldButtons();
    bindRunButtons();
    render();
  }

  return {
    setMotors,
    setVisible(value) {
      if (visible === value) return;
      visible = value;
      clearTimeout(timer);
      if (visible) void poll(++visibleGeneration);
      else { visibleGeneration++; release(); }
    },
  };
}
