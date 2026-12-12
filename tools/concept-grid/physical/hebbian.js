import { encodePerception } from './processor.js'
import { SKILLS } from './skill-library.js'
import { continuationCosts } from './trajectory-cost.js'

const modes = ['train', 'unguided', 'guided', 'independent']
const regimes = ['branch-preference', 'outcome-modulated']
const encodings = ['raw', 'graphed']
const version = 'physical-grid-hebbian-v1'
const learningRate = 0.025
const temperature = 20

function softmax(logits, indices) {
  const peak = Math.max(...indices.map(i => logits[i]))
  const exponentials = indices.map(i => Math.exp(logits[i] - peak))
  const sum = exponentials.reduce((total, value) => total + value, 0)
  return exponentials.map(value => value / sum)
}

function validateModel(model, encoding, size, modelVersion) {
  const vector = (values, length) => Array.isArray(values) && values.length === length &&
    values.every(value => Number.isFinite(value) && Math.abs(value) < 1e6)
  if (model?.version !== modelVersion || model.encoding !== encoding ||
      !Array.isArray(model.skills) || model.skills.join() !== SKILLS.join() ||
      !Number.isSafeInteger(model.episodes) || model.episodes < 0 ||
      !vector(model.bias, SKILLS.length) || !Array.isArray(model.weights) ||
      model.weights.length !== SKILLS.length || !model.weights.every(row => vector(row, size))) {
    throw new RangeError('Incompatible Hebbian model for this perception encoding')
  }
}

export function createHebbianPolicy(options, initialObservation, skills, {
  modelVersion = version,
  encode = (observation, encoding) => encodePerception(observation, { graph: encoding === 'graphed' })[encoding],
} = {}) {
  const { mode, encoding, regime = 'branch-preference' } = options
  if (!modes.includes(mode) || !encodings.includes(encoding) || !regimes.includes(regime)) {
    throw new RangeError('Choose a supported Hebbian mode, perception encoding, and learning rule')
  }
  const features = observation => encode(observation, encoding)
  const size = features(initialObservation).length
  const model = options.model == null || mode === 'unguided' ? {
    version: modelVersion, encoding, skills: SKILLS, episodes: 0,
    weights: SKILLS.map(() => Array(size).fill(0)), bias: SKILLS.map(() => 0),
  } : structuredClone(options.model)
  validateModel(model, encoding, size, modelVersion)
  const enabled = SKILLS.flatMap((skill, index) => skills.includes(skill) ? [index] : [])
  const decisions = []

  function decide(branch, observation) {
    const x = features(observation)
    const logits = model.weights.map((row, i) => row.reduce((sum, weight, j) => sum + weight * x[j], model.bias[i]))
    const values = softmax(logits, enabled)
    const probabilities = SKILLS.map((_, i) => values[enabled.indexOf(i)] ?? 0)
    const decision = { branch, tick: observation.sourceTick, x, probabilities, logits, choices: [] }
    decisions.push(decision)
    return decision
  }

  function finish(branches, maxTicks) {
    const costs = continuationCosts(branches, maxTicks)
    const biasBefore = model.bias.slice()
    const weightsBefore = model.weights.map(row => row.slice())
    let updates = 0
    for (const decision of decisions) {
      const best = SKILLS.map(() => null)
      for (const choice of decision.choices) {
        const cost = costs[choice.branch]
        choice.cost = cost === null ? null : cost - decision.tick
        const i = SKILLS.indexOf(choice.skill)
        if (choice.cost !== null && (best[i] === null || choice.cost < best[i])) best[i] = choice.cost
      }
      const known = enabled.filter(i => best[i] !== null)
      decision.costs = best
      decision.target = SKILLS.map(() => null)
      decision.adjustment = SKILLS.map(() => 0)
      if (known.length < 2 || mode === 'independent') continue
      const predicted = softmax(decision.logits, known)
      const target = softmax(best.map(cost => -cost / temperature), known)
      const mean = known.reduce((sum, i) => sum + best[i], 0) / known.length
      const scale = Math.max(temperature, ...known.map(i => Math.abs(mean - best[i])))
      const advantages = known.map(i => (mean - best[i]) / (scale * known.length))
      for (const [offset, i] of known.entries()) {
        decision.target[i] = regime === 'branch-preference' ? target[offset] : null
        if (mode !== 'train') continue
        // Average the competitive, outcome-modulated one-hot updates over comparable actions.
        const error = regime === 'branch-preference' ? target[offset] - predicted[offset] :
          advantages.reduce((sum, advantage, selected) => sum + advantage * (Number(selected === offset) - predicted[offset]), 0)
        const delta = learningRate * error
        decision.adjustment[i] = delta
        model.bias[i] += delta
        for (let j = 0; j < size; j++) model.weights[i][j] += delta * decision.x[j]
      }
      if (decision.adjustment.some(delta => Math.abs(delta) > 1e-12)) updates++
    }
    if (mode === 'train') model.episodes++
    return { mode, regime, model, decisions, updates, failurePenalty: maxTicks + 1,
      changes: { bias: model.bias.map((value, i) => value - biasBefore[i]),
        weights: model.weights.map((row, i) => row.map((value, j) => value - weightsBefore[i][j])) } }
  }

  return { mode, decide, finish }
}
