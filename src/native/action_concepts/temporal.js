export const TICKS_PER_SECOND = 20;
export const MAX_WINDOW_TICKS = 600;
const PHASES = 8;

export const MOTOR_KEYS = {
    forward: 'W', backward: 'S', left: 'A', right: 'D', jump: 'Space',
    sprint: 'Ctrl', sneak: 'Shift', attack: 'LMB', use: 'RMB', look: 'Mouse look',
};
export const FEATURE_GROUPS = {
    Travel: { forward: 'Forward', backward: 'Backward', left: 'Left', right: 'Right',
        accelerating: 'Accelerating', decelerating: 'Decelerating', fast: 'Fast travel' },
    Vertical: { rising: 'Ascending', falling: 'Descending', airborne: 'Airborne', landed: 'Landing' },
    Rotation: { turn_left: 'Turn left', turn_right: 'Turn right', look_up: 'Look up', look_down: 'Look down' },
};
const FEATURES = Object.keys(Object.assign({}, ...Object.values(FEATURE_GROUPS)));

export const EFFECT_AXES = [
    { id: 'forward', label: 'Forward', unit: 'blocks', scale: 3 },
    { id: 'right', label: 'Right', unit: 'blocks', scale: 3 },
    { id: 'elevation', label: 'Final elevation', unit: 'blocks', scale: 1 },
    { id: 'rise', label: 'Peak rise', unit: 'blocks', scale: 1 },
    { id: 'fall', label: 'Peak drop', unit: 'blocks', scale: 1 },
    { id: 'yaw', label: 'Turn right', unit: 'degrees', scale: 90 },
    { id: 'pitch', label: 'Look down', unit: 'degrees', scale: 45 },
];

export const wrapDegrees = angle => ((angle + 180) % 360 + 360) % 360 - 180;

export function egocentric(dx, dz, yaw) {
    const radians = yaw * Math.PI / 180;
    return {
        forward: -dx * Math.sin(radians) + dz * Math.cos(radians),
        right: -dx * Math.cos(radians) - dz * Math.sin(radians),
    };
}

function addSpan(lanes, feature, from, to) {
    const lane = lanes[feature] ??= [];
    const last = lane.at(-1);
    if (last?.to === from) last.to = to;
    else lane.push({ from, to });
}

export function motorState(data) {
    return {
        keys: Object.keys(MOTOR_KEYS).filter(key => key !== 'look' && data[key] === true),
        dx: Number.isFinite(data.mouse_dx) ? data.mouse_dx : 0,
        dy: Number.isFinite(data.mouse_dy) ? data.mouse_dy : 0,
    };
}

// Motor rows are state changes plus one-tick mouse impulses. The input at tick t
// precedes the end-of-tick proprioceptive measurement at t.
function motorTimeline(events, from, to) {
    const lanes = {};
    const motion = [];
    const pending = events.findLastIndex(event => event.tick <= from);
    let keys = events[pending]?.keys ?? [];
    let next = pending + 1;
    for (let tick = from + 1; tick <= to; tick++) {
        let dx = 0, dy = 0;
        while (events[next]?.tick <= tick) {
            const event = events[next++];
            keys = event.keys;
            if (event.tick === tick) { dx += event.dx; dy += event.dy; }
        }
        keys.forEach(key => addSpan(lanes, key, tick - 1, tick));
        if (dx || dy) addSpan(lanes, 'look', tick - 1, tick);
        motion.push({ keys, dx, dy });
    }
    return { lanes, motion };
}

function observeStep(a, b, speed) {
    const ticks = b.tick - a.tick;
    const seconds = ticks / TICKS_PER_SECOND;
    const yaw = wrapDegrees(b.yaw - a.yaw);
    const pitch = b.pitch - a.pitch;
    const dy = b.y - a.y;
    const { forward, right } = egocentric(b.x - a.x, b.z - a.z, a.yaw + yaw / 2);
    const horizontal = Math.hypot(forward, right) / seconds;
    // Reject discontinuities such as a respawn or teleport within a journal.
    if (ticks > 12 || horizontal > 18 || Math.abs(dy) / seconds > 55) return null;
    const acceleration = speed === undefined ? 0 : (horizontal - speed) / seconds;
    const features = Object.entries({
        forward: forward / seconds > .28, backward: forward / seconds < -.28,
        right: right / seconds > .28, left: right / seconds < -.28,
        rising: dy / seconds > .5, falling: dy / seconds < -.5,
        airborne: b.on_ground === false, landed: a.on_ground === false && b.on_ground === true,
        accelerating: acceleration > 9, decelerating: acceleration < -9, fast: horizontal > 4.8,
        turn_left: yaw / seconds < -18, turn_right: yaw / seconds > 18,
        look_up: pitch / seconds < -18, look_down: pitch / seconds > 18,
    }).filter(([, active]) => active).map(([feature]) => feature);
    return { forward, right, yaw, pitch, horizontal, features };
}

export function analyzeTimeline(poses, motors, start, end, { perTick = false } = {}) {
    const physical = {};
    const observed = {};
    const window = poses.filter(pose => pose.tick >= start && pose.tick <= end);
    const first = window[0], last = window.at(-1);
    if (!first || first === last) return null;
    const from = first.tick, to = last.tick;
    const effect = Object.fromEntries(EFFECT_AXES.map(({ id }) => [id, 0]));
    let speed, covered = 0, largestStep = 0;
    for (let index = 1; index < window.length; index++) {
        const a = window[index - 1], b = window[index];
        const step = perTick && b.tick !== a.tick + 1 ? null : observeStep(a, b, speed);
        if (!step) { speed = undefined; continue; }
        speed = step.horizontal;
        addSpan(observed, 'body', a.tick, b.tick);
        covered += b.tick - a.tick;
        largestStep = Math.max(largestStep, b.tick - a.tick);
        for (const id of ['forward', 'right', 'yaw', 'pitch']) effect[id] += step[id];
        effect.elevation += b.y - a.y;
        effect.rise = Math.max(effect.rise, effect.elevation);
        effect.fall = Math.max(effect.fall, -effect.elevation);
        step.features.forEach(feature => addSpan(physical, feature, a.tick, b.tick));
    }
    const { lanes: motor, motion } = motorTimeline(motors, from, to);
    return { from, to, physical, motor, motion, effect, observed: observed.body ?? [], coverage: covered / (to - from), largestStep,
        initial: { onGround: first.on_ground ?? null, yaw: first.yaw, pitch: first.pitch,
            speed: first.horizontal_speed ?? null } };
}

function intersection(span, from, to) {
    return Math.max(0, Math.min(to, span.to) - Math.max(from, span.from));
}

export function phaseSignature(lanes, from, to) {
    const step = (to - from) / PHASES;
    return Object.fromEntries(FEATURES.map(feature => [feature,
        Array.from({ length: PHASES }, (_, phase) => {
            const left = from + phase * step;
            return (lanes[feature] ?? []).reduce((sum, span) => sum + intersection(span, left, left + step), 0) / step;
        })]));
}

function similarity(a, b) {
    let overlap = 0, total = 0;
    for (const key of FEATURES) {
        a[key].forEach((value, phase) => {
            overlap += Math.min(value, b[key][phase]);
            total += Math.max(value, b[key][phase]);
        });
    }
    return total ? overlap / total : 0;
}

// Drop the quiet lead-in and tail from matching while retaining the full
// recording interval for sample inspection and motor playback.
function motionTemplate(sample) {
    const spans = Object.values(sample.physical ?? {}).flat();
    if (!spans.length) return { ...sample, duration: sample.to - sample.from };
    const from = Math.min(...spans.map(span => span.from));
    const to = Math.max(...spans.map(span => span.to));
    return { label: sample.label, duration: to - from, signature: phaseSignature(sample.physical, from, to) };
}

function markEvidence(scores, timeline, template, from, to, score) {
    const step = (to - from) / PHASES;
    for (const [feature, spans] of Object.entries(timeline.physical)) {
        template.signature[feature].forEach((expected, phase) => {
            if (expected <= 0) return;
            const left = from + phase * step;
            for (const span of spans) {
                const first = Math.max(span.from, left);
                const last = Math.min(span.to, left + step);
                if (last <= first) continue;
                for (let tick = Math.floor(first); tick < Math.ceil(last); tick++) {
                    const index = tick - timeline.from;
                    scores[index] = Math.max(scores[index], score);
                }
            }
        });
    }
}

export function actionActivations(timeline, concepts) {
    const learned = concepts.filter(concept => concept.samples?.some(sample => sample.label === 'positive'));
    const models = learned.map(concept => {
        const samples = concept.samples.map(motionTemplate);
        const durations = samples.filter(sample => sample.label === 'positive')
            .map(sample => sample.duration).sort((a, b) => a - b);
        const typical = durations[Math.floor(durations.length / 2)];
        return { concept, samples, durations: [...new Set([.75, 1, 1.35].map(scale => Math.max(4, Math.round(scale * typical))))] };
    });
    const signatures = new Map();
    const evidence = new Map(models.map(({ concept }) => [concept.id, new Float64Array(timeline.to - timeline.from)]));
    const scanEnds = [];
    for (let tick = timeline.from + 4; tick < timeline.to; tick += 4) scanEnds.push(tick);
    scanEnds.push(timeline.to);
    for (const to of scanEnds) {
        for (const model of models) {
            for (const duration of model.durations) {
                const from = to - duration;
                if (from < timeline.from) continue;
                const key = `${from}:${to}`;
                if (!signatures.has(key)) signatures.set(key, phaseSignature(timeline.physical, from, to));
                const signature = signatures.get(key);
                let positive = 0, negative = 0, bestTemplate;
                for (const sample of model.samples) {
                    const match = similarity(signature, sample.signature);
                    if (sample.label === 'negative') negative = Math.max(negative, match);
                    else if (match > positive) {
                        positive = match;
                        bestTemplate = sample;
                    }
                }
                const score = positive - negative * .65;
                if (score >= .58) markEvidence(evidence.get(model.concept.id), timeline, bestTemplate, from, to, score);
            }
        }
    }

    const lanes = {};
    for (const concept of learned) {
        evidence.get(concept.id).forEach((score, index) => {
            if (score < .58 || concept.excludes.some(id => (evidence.get(id)?.[index] ?? 0) >= score)) return;
            const from = timeline.from + index;
            const lane = lanes[concept.id] ??= [];
            const prior = lane.at(-1);
            if (prior?.to === from) {
                prior.to++;
                prior.score = Math.max(score, prior.score);
            } else lane.push({ from, to: from + 1, score });
        });
    }
    return lanes;
}

// Look for local intervals that overlap or start within 300 ms of each other.
// Preserve relative order and overlap while allowing durations to vary.
export function temporalMotifs(lanes, occurrenceLimit = 100) {
    const intervals = Object.entries(lanes)
        .flatMap(([feature, spans]) => spans.map(span => ({ feature, ...span })))
        .sort((a, b) => a.from - b.from || a.feature.localeCompare(b.feature));
    const motifs = new Map();
    function add(parts) {
        const origin = parts[0].from;
        const key = parts.map((part, index) => {
            if (!index) return part.feature;
            const prior = parts[index - 1];
            const relation = part.from === prior.from ? '=' : part.from < prior.to ? '~' : '>';
            return relation + part.feature;
        }).join('');
        const end = Math.max(...parts.map(part => part.to));
        const entry = motifs.get(key) ?? { key, count: 0, duration: end - origin,
            parts: parts.map(part => ({ feature: part.feature, from: part.from - origin, to: part.to - origin })),
            occurrences: [] };
        entry.count++;
        if (entry.occurrences.length < occurrenceLimit) entry.occurrences.push({ from: origin, to: end });
        motifs.set(key, entry);
    }
    for (let i = 0; i < intervals.length; i++) {
        const first = intervals[i];
        for (let j = i + 1; j < intervals.length && intervals[j].from <= first.to + 6; j++) {
            const second = intervals[j];
            if (second.from - first.from > 30) break;
            add([first, second]);
            const third = intervals[j + 1];
            if (third && third.from <= second.to + 6 && third.from - first.from <= 40) add([first, second, third]);
        }
    }
    return [...motifs.values()];
}
