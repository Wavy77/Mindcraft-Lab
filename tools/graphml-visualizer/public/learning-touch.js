function holdId() {
  const digits = Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
  return [digits.slice(0, 8), digits.slice(8, 12), digits.slice(12, 16), digits.slice(16, 20), digits.slice(20)].join('-');
}

export function mountLearningTouch(root, request) {
  root.innerHTML = `
    <p class="learning-pad-status" role="status"></p>
    <div class="learning-pad-buttons"></div>`;
  const status = root.querySelector('[role=status]');
  const grid = root.querySelector('.learning-pad-buttons');
  let buttons = [], controlsKey = '';
  let ready = false, current, feedback = '';

  function render() {
    for (const button of buttons) {
      const held = current?.button === button && !current.released;
      button.disabled = !ready || (Boolean(current) && !held);
      button.setAttribute('aria-pressed', String(held));
    }
    status.textContent = feedback || (current && !current.released
      ? `Holding ${current.button.textContent.toLowerCase()}…` : ready ? (buttons.length ? 'Touch and hold a motor.' : 'No held motors in the source catalog.') : 'Waiting for Learning on the Mac.');
  }

  async function send(press, op) {
    try {
      const result = await request({ op, id: press.id, motor: press.button.dataset.motor });
      if (!result.held && !press.released) throw new Error('The hold expired. Press again.');
    } catch (error) {
      if (!press.released) feedback = error.message;
      press.released = true;
    }
    if (!press.released) {
      press.timer = setTimeout(() => { press.pending = send(press, 'pulse'); }, 140);
      return;
    }
    await finish(press);
  }

  function finish(press) {
    if (!press.releaseRequest) {
      press.releaseRequest = request({ op: 'release', id: press.id }).catch(() => {}).finally(() => {
        if (current === press) current = null;
        render();
      });
    }
    return press.releaseRequest;
  }

  function release() {
    const press = current;
    if (!press || press.released) return;
    press.released = true;
    clearTimeout(press.timer);
    // Queue release after the initial press or in-flight renewal, whichever is outstanding.
    void press.pending.finally(() => finish(press));
    render();
  }

  function start(button, pointer) {
    if (!ready || current || document.hidden) return false;
    feedback = '';
    current = { id: holdId(), button, pointer };
    current.pending = send(current, 'press');
    render();
    return true;
  }

  function setMotors(motors) {
    const key = JSON.stringify(motors.map(({ id, label }) => [id, label]));
    if (key === controlsKey) return;
    controlsKey = key;
    release();
    buttons = motors.map(({ id, label }) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.motor = id;
      button.textContent = label;
      return button;
    });
    grid.replaceChildren(...buttons);
    for (const button of buttons) {
      button.addEventListener('pointerdown', event => {
        if (event.button !== 0 || !start(button, event.pointerId)) return;
        button.setPointerCapture(event.pointerId);
        event.preventDefault();
      });
      for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) {
        button.addEventListener(event, input => { if (current?.pointer === input.pointerId) release(); });
      }
      button.addEventListener('contextmenu', event => event.preventDefault());
      button.addEventListener('keydown', event => {
        if (![' ', 'Enter'].includes(event.key)) return;
        event.preventDefault();
        if (!event.repeat) start(button, event.key);
      });
      button.addEventListener('keyup', event => { if (current?.pointer === event.key) release(); });
      button.addEventListener('blur', () => { if (typeof current?.pointer === 'string') release(); });
    }
    render();
  }

  window.addEventListener('blur', release);
  window.addEventListener('pagehide', release);
  document.addEventListener('visibilitychange', () => { if (document.hidden) release(); });
  render();
  return {
    setMotors,
    setReady(value, message = '') {
      if (value === ready && !message) return;
      ready = value;
      if (!ready) release();
      if (!current) feedback = message;
      render();
    },
  };
}

const pairedPanel = document.querySelector('[data-paired-learning-panel]');
if (pairedPanel) {
  const token = location.hash.slice(1);
  if (token) history.replaceState(null, '', location.pathname);
  const request = async input => {
    const response = await fetch('/hold', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(input),
      keepalive: input.op === 'release',
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error);
    return data;
  };
  const pad = mountLearningTouch(pairedPanel, request);
  async function poll() {
    if (!document.hidden) {
      try {
        const data = await request({ op: 'status' });
        pad.setMotors(data.motors ?? []);
        pad.setReady(data.ready);
      }
      catch (error) { pad.setReady(false, error.message === 'Failed to fetch' ? 'Touch panel disconnected. Pair again on the Mac.' : error.message); }
    }
    setTimeout(poll, 1200);
  }
  if (token) void poll();
  else pad.setReady(false, 'Open the pairing link from the Mac.');
}
