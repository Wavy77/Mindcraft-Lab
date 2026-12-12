import { EFFECT_AXES, temporalMotifs } from './temporal.js';

export function motorProgram(motion) {
    if (!motion.some(({ keys, dx, dy }) => keys.length || dx || dy)
        || motion.some(({ keys, dx, dy }) => keys.includes('attack') || keys.includes('use')
            || Math.abs(dx) > 600 || Math.abs(dy) > 600)) return null;
    return motion.map(({ keys, dx, dy }) => ({
        ...Object.fromEntries(keys.map(key => [key, true])),
        ...(dx || dy ? { mouse_dx: dx, mouse_dy: dy } : {}),
    }));
}

function effectMean(samples) {
    return Object.fromEntries(EFFECT_AXES.map(({ id }) => [id,
        samples.reduce((total, sample) => total + sample.effect[id], 0) / samples.length]));
}

function startingContext(sample) {
    const grounded = sample.initial.onGround;
    return grounded == null ? 'Unknown' : grounded ? 'Grounded' : 'Airborne';
}

export function actionSkills(concepts) {
    return concepts.flatMap(concept => {
        const samples = concept.samples.filter(sample => sample.label === 'positive');
        if (!samples.length) return [];
        const byContext = {};
        for (const sample of samples) {
            const context = startingContext(sample);
            (byContext[context] ??= []).push(sample);
        }
        const evidence = Object.entries(byContext)
            .map(([context, examples]) => ({ context, count: examples.length, effect: effectMean(examples),
                playable: examples.some(example => example.program) }));
        const motifs = new Map();
        for (const sample of samples) {
            for (const motif of temporalMotifs(sample.physical)) {
                const prior = motifs.get(motif.key);
                if (prior) { prior.count += motif.count; prior.samples++; }
                else motifs.set(motif.key, { ...motif, samples: 1 });
            }
        }
        return [{ id: concept.id, name: concept.name, count: samples.length, effect: effectMean(samples),
            evidence, motifs: [...motifs.values()].filter(motif => motif.count > 1)
                .sort((a, b) => b.samples - a.samples || b.count - a.count || b.parts.length - a.parts.length).slice(0, 12) }];
    });
}

export function rankSkills(skills, wanting, context) {
    const desiredVector = EFFECT_AXES.map(({ id, scale }) => (wanting[id] ?? 0) / scale);
    const norm = Math.hypot(...desiredVector);
    if (!norm) return [];
    return skills.map(skill => {
        const evidence = skill.evidence.find(row => row.context === context);
        const effect = evidence?.effect ?? skill.effect;
        const contributions = Object.fromEntries(EFFECT_AXES.map(({ id, scale }, index) =>
            [id, (effect[id] / scale) * (desiredVector[index] / norm)]));
        const score = Object.values(contributions).reduce((sum, value) => sum + value, 0);
        return { id: skill.id, name: skill.name, score, effect, contributions, count: evidence?.count ?? skill.count,
            context: evidence?.context ?? 'All starts',
            playable: evidence?.playable ?? (context === 'All starts' && skill.evidence.some(row => row.playable)) };
    }).sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
}

export function representativeDemo(concept, effect, context) {
    const distance = sample => EFFECT_AXES.reduce((sum, { id, scale }) =>
        sum + ((sample.effect[id] - effect[id]) / scale) ** 2, 0);
    const candidates = concept.samples.filter(sample => sample.label === 'positive' && sample.program
        && (context === 'All starts' || startingContext(sample) === context));
    return candidates.sort((a, b) => distance(a) - distance(b))[0];
}
