import test from 'node:test'
import assert from 'node:assert/strict'
import { createWorld } from '../world.js'
import { diffuseAtTerrainNodes, TERRAIN_DIFFUSER_MODEL } from '../terrain-diffuser.js'
import { terrainWatch, watchTerrain } from '../terrain-decisions.js'
import { runDiffuser } from '../simulation.js'

const layout = { width: 64, height: 24, start: 12, end: 12, floor: 8 }
const gap = Array.from({ length: 16 }, (_, index) => [30 + Math.floor(index / 8), index % 8, 'air'])
const wall = [[43, 8, 'dirt'], [43, 9, 'dirt'], [43, 10, 'dirt']]
const options = { budget: 600, maxTicks: 240, learning: { mode: 'train', encoding: 'raw' } }
const search = (cells, overrides = {}, checkpoints) => diffuseAtTerrainNodes(createWorld(layout, cells),
  { ...options, ...overrides }, { checkpoints })

test('a terrain edge must persist, and jitter at that edge cannot immediately rearm it', () => {
  const body = { feet: { x: 2, y: 8 }, contacts: { ground: true } }
  const watch = terrainWatch(body)
  const ray = (column, hit) => ({ offset: 4, valid: true, origin: { x: column }, hit, end: { y: hit ? 8 : -1 } })
  const sample = (column, hit) => watchTerrain(watch, [ray(column, hit)], body, true)
  assert.equal(sample(6, false), null)
  assert.equal(sample(6, false)?.kind, 'gap_ahead')
  assert.equal(sample(7, false), null)
  assert.equal(sample(7, true), null)
  assert.equal(sample(6, false), null)
  assert.equal(sample(6, false), null)
  for (let i = 0; i < 3; i++) assert.equal(sample(6, true), null)
  assert.equal(sample(6, false), null)
  assert.equal(sample(6, false)?.kind, 'gap_ahead')
})

test('flat RUN crosses multiple timing chunks with one decision and one continuous motor', () => {
  const checkpoints = []
  const training = search([], {}, checkpoints)
  assert.equal(training.status, 'reached_endpoint')
  assert.equal(training.learning.model.version, TERRAIN_DIFFUSER_MODEL)
  const path = training.terrainDecisions.path
  assert.deepEqual(path.map(({ proposal, nextNode }) => [proposal, nextNode]), [['RUN', 'reached_endpoint']])
  assert.ok(training.branches[training.selected].chunks > 1)
  assert.equal(training.frames.length, training.selectedTicks + 1)
  assert.equal(checkpoints.length, training.frames.length)
  assert.equal(checkpoints.at(-1).motor.elapsed, training.selectedTicks)
  assert.equal(training.learning.decisions[0].reason.kind, 'start')
  const root = training.learning.decisions[0]
  assert.ok(root.choices.some(({ proposal, nextNode }) => proposal === 'WALK 3 → RUN' && nextNode === 'reached_endpoint'))
  assert.ok(training.learning.updates > 0)
})

test('the flat policy transfers to an unseen mixed prefix, then responds to gap, landing and wall rays', () => {
  const flat = search([])
  const mixed = search([...gap, ...wall], { learning: { ...options.learning, mode: 'independent', model: flat.learning.model } })
  assert.deepEqual(mixed.learning.decisions[0].x, flat.learning.decisions[0].x)
  assert.equal(mixed.expanded, 0)
  const [prefix, crossing] = mixed.terrainDecisions.path
  assert.equal(prefix.proposal, 'RUN')
  assert.equal(prefix.nextNode, 'gap_ahead')
  assert.ok(mixed.branches[prefix.branch].x < 29)
  assert.equal(crossing.proposal, 'Continue RUN')
  assert.equal(crossing.nextNode, 'support_returned')
  assert.equal(mixed.frames[crossing.endTick].observation.proprioception.motor.elapsed, crossing.endTick)
  assert.ok(mixed.learning.decisions.some(decision => decision.reason.kind === 'step_ahead'))
  assert.ok(mixed.learning.decisions.some(decision => decision.reason.kind === 'stall'))
  assert.deepEqual(mixed.learning.model, flat.learning.model)
})

test('gap and wall nodes try motion alternatives from a shared state and compare downstream outcomes', () => {
  const gapRun = search(gap)
  const gapNode = gapRun.learning.decisions.find(node => node.reason.kind === 'gap_ahead' &&
    node.choices.some(choice => choice.proposal.startsWith('Continue')) && node.choices.some(choice => choice.skill === 'JUMP'))
  assert.ok(gapNode)
  assert.ok(gapNode.choices.some(choice => choice.proposal === 'WALK 3 → RUN'))
  assert.ok(gapNode.choices.every(choice => gapRun.branches[choice.branch].parent === gapNode.branch &&
    gapRun.branches[choice.branch].start === gapNode.tick))
  assert.ok(gapNode.pattern.terrain.some(([offset, type]) => offset > 0 && type === 'miss'))
  assert.ok(Number.isFinite(gapNode.pattern.body.velocity.x))
  assert.ok(gapRun.branches.some(branch => branch.motor?.reason === 'jump_landed' && branch.reason.kind === 'motor_complete'))
  const wallRun = search(wall)
  const wallNodes = wallRun.learning.decisions.filter(node => node.reason.kind === 'step_ahead')
  assert.ok(wallNodes.some(node => node.pattern.vision.some(([type, , material]) => type === 'block' && material === 'dirt')))
  assert.ok(wallNodes.some(node => node.choices.some(choice => choice.skill === 'TUNNEL' && choice.cost !== null)))
  const blocked = search(wall, { skills: ['WALK'] })
  const hit = blocked.learning.decisions.find(node => node.reason.kind === 'stall')
  assert.ok(hit?.choices.length)
  assert.ok(blocked.branches[hit.branch].motor.elapsed >= 20)
})

test('the public request dispatch preserves tick windows and separates checkpoint versions', () => {
  const cells = []
  const defaultMode = { budget: 20, maxTicks: 170, learning: { mode: 'train', encoding: 'raw' } }
  const tickWindow = runDiffuser({ layout, cells, diffuser: defaultMode })
  assert.ok(tickWindow.branches.some(branch => branch.boundary === 'tick_window'))
  assert.equal(tickWindow.terrainDecisions, undefined)
  const eventMode = { ...defaultMode, decisions: 'terrain-nodes' }
  const terrain = runDiffuser({ layout, cells, diffuser: eventMode })
  assert.ok(terrain.terrainDecisions)
  assert.throws(() => runDiffuser({ layout, cells, diffuser: { ...eventMode,
    learning: { ...eventMode.learning, model: tickWindow.learning.model } } }), /Incompatible/)
})
