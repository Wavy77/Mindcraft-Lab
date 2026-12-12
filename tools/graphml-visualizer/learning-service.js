import { randomUUID } from 'node:crypto';
import { mkdir, open, stat } from 'node:fs/promises';
import path from 'node:path';
import { BodyClient } from '../../src/native/body_client.js';
import { isMissingLearningJournal, learningJournalIds, moveLearningJournal, readLearningJournal, validLearningName } from '../../src/native/learning_archive.js';
import { bindLearningAction, featureSignature } from './learning-actions.js';
import { createMotorCatalogReader, motorControls } from './primitive_motor_catalog.js';

const readCatalog = createMotorCatalogReader();
const readMotors = async () => motorControls(await readCatalog());

const holdMs = 500;
const idPattern = /^[0-9a-f-]{36}$/i;
const fault = (status, message) => Object.assign(new Error(message), { status });
const bodyFaults = {
  LEARNING_TELEOP_REQUIRED: 'Enter Minecraft teleop with F5 first.',
  LEARNING_ALREADY_ACTIVE: 'Andy is finishing a previous session. Try again shortly.',
  LEARNING_CLOSE_GAME_SCREEN: 'Close the open Minecraft screen before holding a motor.',
  LEARNING_SESSION_ENDED: 'The Learning session ended.',
  LEARNING_HOLD_EXPIRED: 'The hold expired. Press again.',
  UNKNOWN_COMMAND: 'Learning V1 requires the updated Andy BODY mod.',
};

export function createLearningService({ directory, acquireLive, makeBody = () =>
  new BodyClient({ peerRole: 'WEB_LEARNING', requestTimeoutMs: 1500 }), now = () => performance.now(), getMotors = readMotors }) {
  let active, latest, hold, busy = false;
  const journalIndex = new Map();
  const moving = new Set();

  function status() {
    const session = active ?? latest;
    return {
      active: Boolean(active?.ready && !active.ending),
      busy,
      session: session && { id: session.id, name: session.name, matched: session.matched,
        unmatched: session.unmatched, actions: session.actions, reason: session.reason, error: session.error },
      held: Boolean(hold && now() < hold.expires),
    };
  }

  async function request(session, type, data) {
    try {
      return await session.body.request(type, { session_id: session.id, ...data });
    } catch (error) {
      throw fault(error.code === 'LEARNING_TELEOP_REQUIRED' || bodyFaults[error.code] ? 409 : 503,
        bodyFaults[error.code] ?? 'Andy BODY did not acknowledge the Learning request.');
    }
  }

  function append(session, row) {
    session.writes = session.writes.then(() => session.file.appendFile(JSON.stringify(row) + '\n')).catch(error => {
      session.error = `Learning journal write failed: ${error.code ?? error.message}`;
      if (!session.ending) void finish(session, 'write_failed');
    });
  }

  function onEvent(session, event) {
    if (event.session_id !== session.id || session.ended) return;
    if (event.sequence !== session.sequence + 1) session.error = 'BODY events are missing from this recording.';
    session.sequence = event.sequence;
    let row = event;
    if (row.type === 'session.started') {
      row = { ...event, schema: 'andy_teleoperation_learning_v1', name: session.name, skill_name: session.skillName };
    } else if (row.type === 'action.outcome') {
      row = bindLearningAction(event);
      if (row.data.association === 'matched') session.matched++;
      else session.unmatched++;
      session.actions++;
    } else if (row.type === 'session.ended') {
      session.ended = true;
      session.reason = row.data.reason;
    }
    append(session, row);
    if (session.ended && !session.ending) void finish(session, session.reason);
  }

  function finish(session, reason) {
    if (session.ending) return session.ending;
    session.ending = Promise.resolve().then(async () => {
      clearInterval(session.heartbeat);
      clearTimeout(hold?.timer);
      hold = null;
      try {
        if (session.ready && !session.ended && session.body.authenticated) {
          await request(session, 'learning.stop');
        }
      } catch (error) {
        session.error ??= error.message;
      } finally {
        session.body.close();
        session.releaseLive?.();
        session.onFinish?.();
        if (!session.ended) {
          session.reason = reason;
          append(session, { type: 'session.interrupted', session_id: session.id, reason, wall_time_ms: Date.now() });
        }
        await session.writes;
        await session.file.close().catch(error => { session.error ??= error.message; });
        if (active === session) active = null;
        latest = session;
      }
    });
    return session.ending;
  }

  async function start(name) {
    if (busy || active) throw fault(409, 'A Learning session is already active.');
    if (name != null && name !== '' && !validLearningName(name)) throw fault(400, 'Use a skill name of up to 100 characters.');
    busy = true;
    const id = randomUUID();
    const skillName = name?.trim() || null;
    const session = { id, name: skillName || 'Teleop demonstration', skillName,
      body: makeBody(), matched: 0, unmatched: 0, actions: 0, sequence: 0, writes: Promise.resolve() };
    try {
      await session.body.connect();
      await mkdir(directory, { recursive: true });
      session.file = await open(path.join(directory, `learning_${id}.jsonl`), 'ax', 0o600);
      active = session;
      session.body.on('learning.event', event => onEvent(session, event));
      const onTelemetry = state => { session.heldActions = state.teleoperation?.held_motor_actions; };
      session.body.on('state.telemetry', onTelemetry);
      session.body.on('disconnected', () => { void finish(session, 'body_disconnected'); });
      await request(session, 'learning.start');
      session.ready = true;
      if (session.ending) throw fault(409, 'Andy ended the Learning session during startup.');
      session.releaseLive = acquireLive?.();
      let renewing = false;
      session.heartbeat = setInterval(async () => {
        if (renewing || session.ending) return;
        renewing = true;
        try { await request(session, 'learning.heartbeat'); }
        catch { void finish(session, 'body_heartbeat_failed'); }
        finally { renewing = false; }
      }, 1000);
      session.heartbeat.unref?.();
      return { ...status(), busy: false };
    } catch (error) {
      if (session.file) await finish(session, 'start_failed');
      else session.body.close();
      throw error.status ? error : fault(503, 'Could not connect to BODY or open the Learning journal.');
    } finally { busy = false; }
  }

  async function release(current) {
    if (hold !== current || !current) return;
    clearTimeout(current.timer);
    hold = null;
    if (current.action && !current.session.ending) {
      await request(current.session, 'learning.hold', { motor: current.action, active: false });
    }
  }

  async function panel(input, sessionId = active?.id) {
    const session = active;
    if (!session?.ready || session.ending || session.id !== sessionId) throw fault(409, 'Start Learning on the Mac first.');
    if (input.op === 'status') {
      const motors = (await getMotors()).filter(motor => motor.held).map(({ id, label }) => ({ id, label }));
      return { ready: true, held: status().held, motors };
    }
    if (!idPattern.test(input.id ?? '')) throw fault(400, 'Invalid hold ID.');
    if (input.op === 'release') {
      if (hold?.id === input.id) await release(hold);
      return { held: false };
    }
    if (!['press', 'pulse'].includes(input.op)) throw fault(400, 'Choose a held motor.');
    if (hold && now() >= hold.expires) await release(hold);
    if (input.op === 'press') {
      if (hold) throw fault(409, 'Another button is already held.');
      hold = { id: input.id, session, motor: input.motor, expires: now() + holdMs };
    } else if (hold?.id !== input.id || hold.motor !== input.motor) {
      throw fault(409, 'The hold expired. Press again.');
    }
    const current = hold;
    try {
      const motor = (await getMotors()).find(item => item.id === current.motor);
      if (hold !== current || session.ending || now() >= current.expires) throw fault(409, 'The hold expired. Press again.');
      if (!motor?.held || (current.action && current.action !== motor.held)) throw fault(400, 'Choose a held motor in the current catalog.');
      if (Array.isArray(session.heldActions) && !session.heldActions.includes(motor.held)) throw fault(409, 'Reload Andy BODY to use this motor.');
      current.action = motor.held;
      current.expires = now() + holdMs;
      clearTimeout(current.timer);
      current.timer = setTimeout(() => { void release(current).catch(() => {}); }, holdMs);
      await request(session, 'learning.hold', { motor: current.action, active: true });
      return { held: hold === current };
    } catch (error) {
      await release(current).catch(() => {});
      throw error;
    }
  }

  const read = id => readLearningJournal(directory, id);

  async function index() {
    const ids = await learningJournalIds(directory);
    for (const id of journalIndex.keys()) if (!ids.includes(id)) journalIndex.delete(id);
    const entries = await Promise.all(ids.map(async id => {
      const { mtimeMs, size } = await stat(path.join(directory, `learning_${id}.jsonl`));
      const cached = journalIndex.get(id);
      if (cached?.mtimeMs === mtimeMs && cached.size === size) return cached;
      const rows = await read(id);
      const first = rows[0];
      if (first?.type !== 'session.started') return null;
      let actions = 0;
      const examples = [];
      for (const row of rows) {
        if (row.type !== 'action.outcome') continue;
        actions++;
        if (row.data.association !== 'matched') continue;
        examples.push({
          signature: row.data.feature.signature,
          sequence: row.sequence, action: row.data.action, face: row.data.clicked_face, distance: row.data.relative_hit?.distance,
        });
      }
      const entry = { mtimeMs, size, examples, summary: { id, name: first.name, startedAt: first.wall_time_ms, actions } };
      journalIndex.set(id, entry);
      return entry;
    }).map(pending => pending.catch(error => {
      if (isMissingLearningJournal(error)) return null;
      throw error;
    })));
    return entries.filter(Boolean).sort((a, b) => b.summary.startedAt - a.summary.startedAt);
  }

  async function list() {
    return (await index()).map(entry => entry.summary);
  }

  async function related(node) {
    const signature = featureSignature(node);
    if (!signature) return [];
    const matches = [];
    for (const { summary, examples } of await index()) {
      for (const { signature: stored, ...example } of examples) {
        if (stored.kind === signature.kind && stored.blockId === signature.blockId && stored.axes === signature.axes) {
          matches.push({ id: summary.id, name: summary.name, ...example });
          if (matches.length === 12) return matches;
        }
      }
    }
    return matches;
  }

  async function setDeleted(id, deleted) {
    if (active?.id === id) throw fault(409, 'Stop the recording before deleting this demonstration.');
    if (moving.has(id)) throw fault(409, 'This demonstration is already being updated.');
    moving.add(id);
    try {
      await moveLearningJournal(directory, id, deleted);
      journalIndex.delete(id);
      if (deleted && latest?.id === id) latest = null;
    } finally { moving.delete(id); }
  }

  return {
    status, start, panel, list, read, related, setDeleted,
    releasePanel: () => release(hold),
    stop: async () => { if (active) await finish(active, 'stopped'); return status(); },
    pairSession(onFinish) {
      if (!active?.ready || active.ending) throw fault(409, 'Start Learning before pairing a touch panel.');
      active.onFinish = onFinish;
      return active.id;
    },
  };
}
