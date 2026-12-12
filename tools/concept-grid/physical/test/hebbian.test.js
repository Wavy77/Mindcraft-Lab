import test from 'node:test'
import assert from 'node:assert/strict'
import { createWorld } from '../world.js'
import { createEpisode } from '../episode.js'
import { diffuse } from '../diffuser.js'
import { createHebbianPolicy } from '../hebbian.js'
import { terminalCost } from '../trajectory-cost.js'

const layout = { width: 30, height: 18, start: 7, end: 6, floor: 6 }

test('same-state continuation costs mask unresolved skills and both learning rules prefer the successful skill', () => {
  const observation = createEpisode(createWorld(layout)).frame().observation
  for (const regime of ['branch-preference', 'outcome-modulated']) {
    const policy = createHebbianPolicy({ mode: 'train', encoding: 'raw', regime }, observation, ['WALK', 'RUN', 'JUMP'])
    const decision = policy.decide(0, observation)
    assert.deepEqual(decision.probabilities, [1 / 3, 1 / 3, 1 / 3, 0, 0])
    decision.choices.push({ branch: 1, skill: 'WALK' }, { branch: 2, skill: 'RUN' }, { branch: 3, skill: 'JUMP' })
    const result = policy.finish([
      { parent: null, state: 'root', tick: 0 },
      { parent: 0, state: 'retained', tick: 25 },
      { parent: 0, state: 'fell_out', tick: 18 },
      { parent: 0, state: 'retained', tick: 12 },
      { parent: 1, state: 'reached_endpoint', tick: 60 },
    ], 100)
    assert.deepEqual(decision.costs, [60, 119, null, null, null])
    assert.equal(decision.target[2], null)
    assert.ok(result.model.bias[0] > 0 && result.model.bias[1] < 0)
    assert.deepEqual(result.model.weights[2], Array(181).fill(0))
    assert.equal(result.updates, 1)
  }
  assert.equal(terminalCost('expansion_budget', 50, 100), null)
  assert.ok(terminalCost('tick_limit', 100, 100) > terminalCost('reached_endpoint', 100, 100))
})

test('grid training updates both encodings independently and a checkpoint can control one physical path', () => {
  const world = createWorld(layout)
  for (const [encoding, width] of [['raw', 181], ['graphed', 279]]) {
    const training = diffuse(world, { budget: 400, learning: { mode: 'train', encoding } })
    const { model, updates } = training.learning
    assert.equal(training.status, 'reached_endpoint')
    assert.equal(training.expanded, 400)
    assert.ok(updates > 0)
    assert.equal(model.episodes, 1)
    assert.ok(model.weights.every(row => row.length === width))
    const guided = diffuse(world, { budget: 400, learning: { mode: 'guided', encoding, model } })
    assert.deepEqual(guided.learning.model, model)
    assert.ok(guided.learning.decisions[0].probabilities.some(p => Math.abs(p - .2) > 1e-6))
    const independent = diffuse(world, { maxTicks: 120, learning: { mode: 'independent', encoding, model } })
    assert.equal(independent.expanded, 0)
    assert.equal(independent.frames.length, independent.selectedTicks + 1)
    for (const branch of independent.branches.slice(1)) {
      assert.equal(branch.parent, branch.id - 1)
      assert.equal(branch.attempts[0].tick, branch.start + 1)
      assert.ok(branch.attempts.every(attempt => attempt.motor.skill === branch.skill))
    }
    const otherEncoding = encoding === 'raw' ? 'graphed' : 'raw'
    assert.throws(() => diffuse(world, { learning: { mode: 'guided', encoding: otherEncoding, model } }), /Incompatible/)
  }
})

test('a longer path can finish under the default tick limit', () => {
  const world = createWorld({ width: 150 })
  const options = { skills: ['WALK'], learning: { mode: 'independent', encoding: 'raw' } }
  const short = diffuse(world, { ...options, maxTicks: 480 })
  assert.equal(short.status, 'tick_limit')
  assert.equal(short.selectedTicks, 480)
  const extended = diffuse(world, options)
  assert.equal(extended.maxTicks, 1200)
  assert.equal(extended.status, 'reached_endpoint')
  assert.ok(extended.selectedTicks > short.selectedTicks)
})

test('guided search starts each skill in baseline order even with a strong JUMP preference', () => {
  const world = createWorld()
  const observation = createEpisode(world).frame().observation
  const skills = ['WALK', 'RUN', 'JUMP', 'TUNNEL', 'TOWER']
  const model = createHebbianPolicy({ mode: 'train', encoding: 'raw' }, observation, skills).finish([], 1200).model
  model.bias[skills.indexOf('JUMP')] = 12
  const search = diffuse(world, { budget: 600, skills, learning: { mode: 'train', encoding: 'raw', model } })
  const root = search.learning.decisions[0]
  assert.ok(root.probabilities[skills.indexOf('JUMP')] > 0.99)
  assert.deepEqual(root.choices.slice(0, skills.length).map(choice => choice.skill), skills)
  assert.equal(search.status, 'reached_endpoint')
  const winner = search.frames.at(-1).observation.proprioception
  assert.equal(winner.motor.skill, 'RUN')
  assert.equal(winner.inputs.sprint, true)
})
