import { analyzeTimeline, temporalMotifs } from '../../src/native/action_concepts/temporal.js';

export const TIMELINE_SCHEMA = 'andy_stm_movement_timeline_v1';

export function buildMovementTimeline(journal) {
  const { poses, motors, header } = journal;
  const first = header.tick;
  const last = journal.end?.tick ?? Math.max(poses.at(-1)?.tick ?? first, motors.at(-1)?.tick ?? first);
  const analysis = analyzeTimeline(poses, motors, first, last, { perTick: journal.dense });
  const elements = [];
  const patterns = {};
  const coverage = new Int32Array(last - first + 2);
  const observed = new Int32Array(coverage.length);
  const mark = (lane, from, to) => { lane[from - first]++; lane[to - first]--; };

  if (analysis) {
    for (const motif of temporalMotifs(analysis.physical, Infinity)) {
      const occurrences = motif.occurrences.filter(({ from, to }) =>
        analysis.observed.some(span => span.from <= from && span.to >= to));
      if (occurrences.length < 2) continue;
      patterns[motif.key] = { parts: motif.parts, count: occurrences.length };
      for (const { from, to } of occurrences) {
        elements.push({ kind: 'pattern', pattern: motif.key, from, to });
        mark(coverage, from, to);
      }
    }
    for (const { from, to } of analysis.observed) mark(observed, from, to);
  }

  let covered = 0, hasBody = 0;
  let applied, next = 0, raw = null;
  for (let tick = first; tick < last; tick++) {
    covered += coverage[tick - first];
    hasBody += observed[tick - first];
    // The interval ending at tick + 1 describes that tick's applied input and its body result.
    while (motors[next]?.tick <= tick + 1) applied = motors[next++];
    const active = applied?.tick === tick + 1 && (applied.dx || applied.dy)
      ? [...applied.keys, 'look'] : applied?.keys ?? [];
    if (covered) { raw = null; continue; }
    const kind = hasBody ? 'raw' : 'gap';
    if (raw?.kind === kind && raw.keys.join() === active.join()) {
      raw.to = tick + 1;
    } else {
      raw = { kind, from: tick, to: tick + 1, keys: active };
      elements.push(raw);
    }
  }

  elements.sort((a, b) => a.from - b.from || a.to - b.to || (a.pattern ?? '').localeCompare(b.pattern ?? ''));
  return { schema: TIMELINE_SCHEMA, patterns, elements,
    physical: analysis?.physical ?? {}, motor: analysis?.motor ?? {}, coverage: analysis?.coverage ?? 0 };
}
