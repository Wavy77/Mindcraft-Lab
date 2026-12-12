import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { runTerrainEpisode } from '../simulation.js'
import { terrainMotorPolicy } from '../terrain-policy.js'

const policy = terrainMotorPolicy(JSON.parse(readFileSync(new URL('../terrain-model.json', import.meta.url))))

function heldOut(shape, seed, difficulty, mode) {
  return runTerrainEpisode({ generation: { mode: 'isolated', shape, seed, difficulty }, terrainPolicy: { mode } }, policy)
}

test('associations sprint-jump on flat ground and take off near a one-block gap', () => {
  const flat = runTerrainEpisode({ generation: { mode: 'flat' } }, policy)
  assert.equal(flat.status, 'reached_endpoint')
  assert.ok(flat.frames.some(({ observation: { proprioception: { inputs } } }) => inputs.sprint && inputs.jump))
  assert.ok(flat.frames.every(frame => frame.changes.length === 0))

  const edge = 33
  const cells = Array.from({ length: 8 }, (_, y) => [edge, y, 'air'])
  const gap = runTerrainEpisode({ cells }, policy)
  assert.equal(gap.status, 'reached_endpoint')
  assert.equal(gap.terrainPolicy.expansions, 0)
  assert.ok(gap.frames.some(({ observation: { proprioception: current } }, i) => {
    const before = gap.frames[i - 1]?.observation.proprioception
    return before?.contacts.ground && before.feet.x >= edge - .6 && before.feet.x < edge &&
      current.inputs.jump && current.feet.y > before.feet.y + .2
  }))
})

test('independent joint control digs and places blocks on different held-out difficulty-four walls', () => {
  const tunnel = heldOut('wall', 252791119, 4, 'independent')
  const tower = heldOut('wall', 3090773326, 4, 'independent')
  for (const [result, skill, material] of [[tunnel, 'TUNNEL', 'air'], [tower, 'TOWER', 'oak_planks']]) {
    assert.equal(result.status, 'reached_endpoint')
    assert.equal(result.terrainPolicy.expansions, 0)
    assert.ok(result.frames.some(frame => frame.observation.proprioception.motor?.skill === skill &&
      frame.changes.some(edit => edit.after === material && edit.before !== material)))
  }
})

test('assisted route replays a real recovery with contiguous physics ticks', () => {
  const independent = heldOut('gap', 2045104098, 2, 'independent')
  const assisted = heldOut('gap', 2045104098, 2, 'assisted')
  assert.equal(independent.status, 'stalled')
  assert.equal(assisted.status, 'reached_endpoint')
  assert.equal(assisted.terrainPolicy.learnedOutcome, independent.status)
  assert.ok(assisted.terrainPolicy.expansions > 0)
  assert.ok(assisted.terrainPolicy.actions.some(action => action.source === 'diffuser'))
  assert.ok(assisted.frames.every((frame, tick) => frame.observation.sourceTick === tick))
})
