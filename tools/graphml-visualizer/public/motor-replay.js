// Pure replay model. Time is always relative to the recording, never timer counts.
export const CONTROLS = [
  ['jump', 'JUMP', 'Space'], ['use', 'USE', 'RMB'],
  ['forward', 'FORWARD', 'W'], ['backward', 'BACK', 'S'],
  ['left', 'LEFT', 'A'], ['right', 'RIGHT', 'D'],
  ['sneak', 'SNEAK', 'Shift'], ['sprint', 'SPRINT', 'Ctrl'], ['attack', 'ATTACK', 'LMB'],
];
const empty = () => Object.fromEntries(CONTROLS.map(([key]) => [key, false]));
const normalize = motor => Object.fromEntries(CONTROLS.map(([key]) => [key, motor?.[key] === true]));

export function upperBound(items, value, key = 'ms') {
  let lo = 0, hi = items.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (items[mid][key] <= value) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function finish({ frames, ticks, duration, ...meta }) {
  if (!Number.isFinite(duration) || duration < 0) throw new Error('Invalid recording duration.');
  duration = Math.max(1, duration);
  const intervals = Object.fromEntries(CONTROLS.map(([key]) => [key, []]));
  const starts = {}, state = empty();
  frames.sort((a, b) => a.ms - b.ms);
  // Close all holds at the recording boundary, including truncated files.
  frames.push({ ms: duration, motor: empty(), terminal: true });
  for (const frame of frames) {
    for (const [key] of CONTROLS) {
      const held = frame.motor[key] === true;
      if (held && !state[key]) starts[key] = frame.ms;
      if (!held && state[key] && frame.ms > starts[key]) {
        intervals[key].push({ start: starts[key], end: frame.ms });
      }
      state[key] = held;
    }
  }
  const tickByNumber = new Map();
  ticks.forEach(t => {
    if (Number.isSafeInteger(t.tick) && (!tickByNumber.get(t.tick)?.applied || t.applied)) tickByNumber.set(t.tick, t);
  });
  ticks = [...tickByNumber.values()].sort((a, b) => a.ms - b.ms);
  return { ...meta, frames, ticks, intervals, duration };
}

export function parseMotorLog(text, filename = 'Motor recording') {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter(line => line.trim());
  if (!lines.length) throw new Error('This file is empty.');
  if (lines.some(line => /^\[\d+t\]\s+(?:W|S|A|D|JUMP|SPRINT|SHIFT|LMB|RMB)\s+[\d.]+s/.test(line))) {
    return parseHolds(lines, filename);
  }
  const rows = [];
  let header = {}, footer = null, sampled = false, dropped = 0, session = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.startsWith('{') && !line.startsWith('[BODY_STATE] ')) continue;
    let row;
    try {
      // Preserve integer nanoseconds beyond JS's safe integer range.
      row = JSON.parse(line.replace(/^\[BODY_STATE\] /, '').replace(
        /("(?:monotonic_nanos|source_nanos)"\s*:\s*)(-?\d+)/g, '$1"$2"'));
    } catch {
      throw new Error(`Malformed JSON on nonempty line ${i + 1}. Finish writing the log and try again.`);
    }
    if (row.type === 'episode.header' || row.type === 'motor_trace.header') header = row;
    if (row.type === 'episode.footer' || row.type === 'motor_trace.footer') footer = row;
    if (row.type === 'session.started' && row.schema === 'andy_teleoperation_learning_v1') {
      header = { ...row, command: row.name };
      session = row.session_id;
    }
    if (session && header.schema === 'andy_teleoperation_learning_v1' && row.session_id === session) {
      if (row.type === 'session.ended') footer = row;
      if (row.type === 'motor.applied') row = { ...row, motor: row.data,
        source: row.data.panel_motor !== 'none' ? row.data.panel_motor : header.data.owner };
    }
    if (row.schema === 'online_learning_event_v1') {
      if (session && row.session_id !== session) throw new Error('Load one learning session at a time.');
      session = row.session_id;
      dropped += Number(row.dropped_before || 0);
      if (row.type === 'session_started') header = { ...row, command: row.data?.algorithm };
      if (row.type === 'session_finished') footer = row;
      if (row.type === 'action_applied') row = { ...row, motor: row.data?.input, source: row.data?.source, context: row.data };
    }
    if (row.state?.motor) { row = { ...row.state, type: 'motor.applied' }; sampled = true; }
    if (row.monotonic_nanos !== undefined) {
      let nanos;
      try { nanos = BigInt(row.monotonic_nanos); } catch { throw new Error('Invalid monotonic timestamp.'); }
      rows.push({ ...row, nanos });
    }
  }
  if (!rows.length || (!rows.some(row => row.motor || row.type === 'body.pose') && !header.schema)) {
    throw new Error('No motor states found. Load an adaptive learning journal, raw motor episode, keystroke log, or BODY debug log. Pose-only trajectory and chain-signal logs cannot recover key presses.');
  }
  const origin = rows[0].nanos;
  let previous = origin;
  const frames = [], ticks = [];
  for (const row of rows) {
    if (row.nanos < previous) throw new Error('Timestamps move backwards. Load a single recording from one BODY session.');
    previous = row.nanos;
    const ms = Number(row.nanos - origin) / 1e6;
    if (Number.isSafeInteger(row.client_tick) && (row.motor || row.type === 'body.pose')) {
      ticks.push({ ms, tick: row.client_tick, applied: !!row.motor });
    }
    if (row.motor) frames.push({ ms, tick: row.client_tick, motor: normalize(row.motor), source: row.source || row.motor_source, context: row.context });
  }
  const duration = Number(previous - origin) / 1e6;
  const warnings = [];
  if (dropped) warnings.push(`Journal reports ${dropped} dropped events: some input transitions may be missing.`);
  if (sampled) warnings.push('Sampled BODY telemetry: short presses between snapshots may be missing.');
  else if (!footer) warnings.push('Unfinished recording: held controls end at the last observed timestamp.');
  if (!frames.some(frame => Object.values(frame.motor).some(Boolean))) warnings.push('No held controls were recorded in this run.');
  return finish({ frames, ticks, duration, filename,
    command: header.command || header.trigger || filename,
    quality: sampled ? 'Sampled · approximate' : dropped ? 'Recorded · event loss reported' : 'Recorded timestamps', warnings,
    complete: !!footer, clock: 'monotonic',
  });
}

function parseHolds(lines, filename) {
  const byLabel = Object.fromEntries(CONTROLS.map(([key, label, binding]) => [label === 'SNEAK' ? 'SHIFT' : binding.toUpperCase() === 'SPACE' ? 'JUMP' : binding.toUpperCase(), key]));
  byLabel.SPRINT = 'sprint';
  const holds = [];
  for (const line of lines) {
    const match = line.match(/^\[(\d+)t\]\s+(W|S|A|D|JUMP|SPRINT|SHIFT|LMB|RMB)\s+(\d+(?:\.\d+)?)s\s*$/);
    if (!match) {
      if (/^\[\d+t\]/.test(line)) throw new Error('Malformed keystroke hold line.');
      continue;
    }
    const end = Number(match[1]), length = Math.max(1, Math.round(Number(match[3]) * 20));
    if (!Number.isSafeInteger(end) || !Number.isSafeInteger(length)) throw new Error('Invalid hold tick.');
    holds.push({ key: byLabel[match[2]], start: end - length, end });
  }
  const first = holds.reduce((value, hold) => Math.min(value, hold.start), Infinity);
  const last = holds.reduce((value, hold) => Math.max(value, hold.end), -Infinity);
  // Merge overlapping reconstructed holds before forming whole motor snapshots.
  const changes = new Map();
  for (const hold of holds) {
    for (const [tick, delta] of [[hold.start, 1], [hold.end, -1]]) {
      if (!changes.has(tick)) changes.set(tick, []);
      changes.get(tick).push([hold.key, delta]);
    }
  }
  const counts = {}, frames = [], ticks = [];
  for (const [tick, list] of [...changes].sort((a, b) => a[0] - b[0])) {
    list.forEach(([key, delta]) => { counts[key] = (counts[key] || 0) + delta; });
    const ms = (tick - first) * 50;
    frames.push({ ms, tick, motor: Object.fromEntries(CONTROLS.map(([key]) => [key, counts[key] > 0])) });
    ticks.push({ ms, tick });
  }
  return finish({ frames, ticks, duration: (last - first) * 50, filename,
    command: 'Session keystrokes · task identity unavailable', quality: 'Rounded holds · approximate',
    warnings: ['Hold durations were rounded to 0.1 s. Start ticks are reconstructed; timing assumes 20 ticks/s and cannot reproduce stalls. This file contains session controls, not task boundaries.'],
    complete: true, clock: 'ticks',
  });
}

export function frameAt(recording, ms) {
  const index = upperBound(recording.frames, ms) - 1;
  return index < 0 ? { motor: empty() } : recording.frames[index];
}

export function tickAt(recording, ms) {
  const ticks = recording.ticks;
  if (!ticks.length) return null;
  const i = upperBound(ticks, ms) - 1;
  if (i < 0) return ticks[0].tick;
  const a = ticks[i], b = ticks[i + 1];
  if (!b || b.ms <= a.ms) return a.tick;
  return Math.min(b.tick - 1, a.tick + Math.floor((ms - a.ms) / (b.ms - a.ms) * (b.tick - a.tick)));
}

export function timeAtTick(recording, tick) {
  const ticks = recording.ticks;
  if (!ticks.length) return 0;
  const i = upperBound(ticks, tick, 'tick') - 1;
  if (i < 0) return ticks[0].ms;
  const a = ticks[i], b = ticks[i + 1];
  if (!b) return a.ms;
  return a.ms + (tick - a.tick) / (b.tick - a.tick) * (b.ms - a.ms);
}

export class ReplayClock {
  constructor() { this.position = 0; this.speed = 1; this.playing = false; this.anchor = 0; }
  now(timestamp, duration = Infinity) {
    const ms = this.position + (this.playing ? (timestamp - this.anchor) * this.speed : 0);
    return Math.max(0, Math.min(duration, ms));
  }
  pause(timestamp, duration) { this.position = this.now(timestamp, duration); this.playing = false; }
  play(timestamp) { this.anchor = timestamp; this.playing = true; }
  seek(ms, timestamp, duration) { this.position = Math.max(0, Math.min(duration, ms)); this.anchor = timestamp; }
  setSpeed(speed, timestamp, duration) {
    this.position = this.now(timestamp, duration); this.anchor = timestamp; this.speed = speed;
  }
}

export function demoRecording() {
  const rows = [{ type: 'motor_trace.header', command: 'Adaptive tower-up · synthetic rhythm demo', monotonic_nanos: '0' }];
  let tick = 1000;
  // Illustrative legal TowerRhythmMotor phase lengths; no learning or world success is implied.
  for (let cycle = 0; cycle < 8; cycle++) {
    for (const [phase, length] of [['jump', 10], ['delay', 3], ['use', 6], ['rest', 7]]) {
      for (let i = 0; i < length; i++, tick++) rows.push({
        type: 'motor.applied', client_tick: tick, monotonic_nanos: String((tick - 1000) * 50_000_000),
        motor: { jump: phase === 'jump', use: phase === 'use' }, source: 'SYNTHETIC',
      });
    }
  }
  rows.push({ type: 'motor_trace.footer', monotonic_nanos: String((tick - 1000) * 50_000_000) });
  const recording = parseMotorLog(rows.map(row => JSON.stringify(row)).join('\n'), 'Synthetic tower rhythm');
  recording.quality = 'Synthetic demo';
  recording.warnings = ['Generated 10 / 3 / 6 / 7 tick rhythm at 20 ticks/s. This demonstrates playback; it is not a recorded game run.'];
  return recording;
}
