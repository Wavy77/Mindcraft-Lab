import { EFFECT_AXES } from '../action_concepts/temporal.js';
import { contextSize, encodeContext, GRID_WIDTH, PARKOUR_V1 } from './observation.js';

export const DEFAULT_REWARD_WEIGHTS = Object.freeze({ goal: 5, physical: 1, efficiency: 1 });
const COMPONENTS = Object.keys(DEFAULT_REWARD_WEIGHTS);
const PROJECTION = 16;
const HIDDEN = 32;
const SIGMA = .45;
const DISCOUNT_PER_SECOND = .97;
const RATE = .003;
const bounded = (value, limit) => Math.max(-limit, Math.min(limit, value));

function layer(width, size, random) {
    const scale = Math.sqrt(3 / width);
    return { weights: Array.from({ length: size }, () =>
        Array.from({ length: width }, () => (2 * random() - 1) * scale)), bias: Array(size).fill(0) };
}

function evaluate({ weights, bias }, input) {
    return weights.map((row, output) => input.reduce((sum, [index, value]) =>
        sum + row[index] * value, bias[output]));
}

const entries = values => values.flatMap((value, index) => value ? [[index, value]] : []);

function backprop(layer, input, gradient, inputGradient = []) {
    for (const [index, delta] of gradient.entries()) {
        const step = RATE * bounded(delta, 4);
        const row = layer.weights[index];
        for (const [feature, value] of input) {
            inputGradient[feature] = (inputGradient[feature] ?? 0) + row[feature] * delta;
            row[feature] += step * value;
        }
        layer.bias[index] += step;
    }
    return inputGradient;
}

function normal(random) {
    return Math.sqrt(-2 * Math.log(Math.max(1e-12, random()))) * Math.cos(2 * Math.PI * random());
}

export function rewardComponents(poses, motors, { reached, failed, ticks }) {
    const first = poses[0];
    const damage = first ? Math.max(0, first.health - Math.min(...poses.map(pose => pose.health))) : 0;
    const drop = first ? Math.max(0, first.y - Math.min(...poses.map(pose => pose.y))) : 0;
    const fall = Math.max(0, ...poses.map(pose => pose.fall_distance));
    const effort = motors.filter(motor => motor.keys.length || motor.dx || motor.dy).length;
    return {
        goal: Number(reached),
        physical: -(damage / 2 + Math.max(0, Math.max(drop, fall) - 2) / 3 + Number(failed)),
        efficiency: -(ticks / 200 + effort / 400),
    };
}

function validatedWeights(weights) {
    if (COMPONENTS.some(id => !Number.isFinite(weights[id]) || weights[id] < 0 || weights[id] > 100)
        || Object.keys(weights).some(id => !COMPONENTS.includes(id))) throw new Error('Invalid PARKOUR reward weights.');
    return weights;
}

/** Coordinate-conditioned policy. decide() returns only Skill Dotter's physical effect axes. */
export function createParkourPlanner({ channels, actionIds, checkpoint, random = Math.random,
    rewardWeights = DEFAULT_REWARD_WEIGHTS, training = true }) {
    const weights = validatedWeights({ ...DEFAULT_REWARD_WEIGHTS, ...rewardWeights });
    const dimensions = {
        space: [GRID_WIDTH, GRID_WIDTH, channels.length],
        context: contextSize(actionIds),
        projection: PROJECTION, hidden: HIDDEN, wanting: EFFECT_AXES.length, critic: COMPONENTS.length,
    };
    const widths = {
        space: [GRID_WIDTH ** 2 * channels.length, PROJECTION],
        fusion: [PROJECTION + dimensions.context, HIDDEN],
        actor: [HIDDEN, dimensions.wanting],
        critic: [HIDDEN, dimensions.critic],
    };
    const model = checkpoint?.model ?? Object.fromEntries(Object.entries(widths)
        .map(([id, [width, size]]) => [id, layer(width, size, random)]));
    for (const [id, [width, size]] of Object.entries(widths)) {
        const candidate = model[id];
        if (candidate?.bias?.length !== size || !candidate.bias.every(Number.isFinite)
            || candidate.weights?.length !== size || candidate.weights.some(row =>
                row?.length !== width || !row.every(Number.isFinite))) throw new Error('Invalid PARKOUR checkpoint.');
    }

    let target, pending, feedback, reading;
    let updates = checkpoint?.updates ?? 0;

    function forward(observation) {
        const spatial = observation.spatial.cells;
        const projected = evaluate(model.space, spatial).map(Math.tanh);
        const fused = entries([...projected, ...encodeContext(observation.pose, target,
            observation.timeline, observation.actions, actionIds)]);
        const hidden = evaluate(model.fusion, fused).map(Math.tanh);
        const features = entries(hidden);
        return { spatial, projected, fused, hidden, features,
            means: evaluate(model.actor, features), values: evaluate(model.critic, features) };
    }

    function learn(transition, nextValues = [0, 0, 0]) {
        if (!pending) return;
        const { frame, noise } = pending;
        pending = undefined;
        if (!training || !transition.valid) return;
        const discount = DISCOUNT_PER_SECOND ** (transition.ticks / 20);
        const td = COMPONENTS.map((id, i) =>
            bounded(transition.reward[id] + discount * nextValues[i] - frame.values[i], 5));
        const advantage = bounded(COMPONENTS.reduce((sum, id, i) => sum + weights[id] * td[i], 0), 5);
        const hiddenGradient = backprop(model.actor, frame.features, noise.map(value => advantage * value / SIGMA));
        backprop(model.critic, frame.features, td, hiddenGradient);
        const fusionGradient = backprop(model.fusion, frame.fused,
            frame.hidden.map((value, i) => (hiddenGradient[i] ?? 0) * (1 - value ** 2)));
        backprop(model.space, frame.spatial,
            frame.projected.map((value, i) => (fusionGradient[i] ?? 0) * (1 - value ** 2)));
        updates++;
    }

    return {
        dimensions,
        setGoal(coord) {
            if (!coord || !['x', 'y', 'z'].every(axis => Number.isFinite(coord[axis]))) {
                throw new Error('PARKOUR needs a finite target coordinate.');
            }
            if (!target || ['x', 'y', 'z'].some(axis => coord[axis] !== target[axis])) {
                if (feedback) learn(feedback);
                target = { ...coord };
                pending = feedback = undefined;
            }
        },
        decide(observation) {
            if (!target) throw new Error('Set the PARKOUR target coordinate first.');
            if (pending && !feedback) throw new Error('PARKOUR is still waiting for the prior outcome.');
            if (feedback) {
                learn(feedback, forward(observation).values);
                feedback = undefined;
            }
            const frame = forward(observation);
            const noise = frame.means.map(() => training ? normal(random) : 0);
            const wanting = Object.fromEntries(EFFECT_AXES.map(({ id, scale }, i) => {
                const sample = Math.tanh(frame.means[i] + SIGMA * noise[i]);
                return [id, scale * (id === 'rise' || id === 'fall' ? (sample + 1) / 2 : sample)];
            }));
            pending = { frame, noise };
            reading = { values: Object.fromEntries(COMPONENTS.map((id, i) => [id, frame.values[i]])), rewardWeights: { ...weights }, updates };
            return wanting;
        },
        observe(transition) {
            if (!pending || feedback) return;
            if (transition.terminal || !transition.valid) learn(transition);
            else feedback = transition;
        },
        end() {
            if (feedback) learn(feedback);
            pending = feedback = undefined;
        },
        diagnostics: () => reading,
        checkpoint: () => ({ schema: PARKOUR_V1, channels, actionIds, dimensions, model, updates }),
    };
}
