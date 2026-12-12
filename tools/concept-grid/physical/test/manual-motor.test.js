import test from 'node:test'
import assert from 'node:assert/strict'
import { createEpisode, replay, runDiffuser } from '../simulation.js'
import { runManualMotor } from '../manual-motor.js'
import { createWorld } from '../world.js'
import { SKILLS } from '../skill-library.js'

const layout = { width: 30, height: 18, start: 7, end: 6, floor: 6 }
const cells = [[12, 6, 'dirt'], [12, 7, 'dirt'], [12, 8, 'dirt']]
const recorded = () => ({ main: [], branch: [] })

test('every manual button runs the motor from the chosen replay tick', () => {
  const checkpoints = recorded()
  const result = replay({ layout, cells, inputs: [{ ticks: 100, forward: true }] }, checkpoints)
  const source = { ...result, checkpoints }
  const tick = result.frames.findIndex(frame => frame.observation.proprioception.contacts.horizontal)
  assert.ok(tick > 0)
  for (const skill of SKILLS) {
    const next = runManualMotor(source, { body: 'main', tick, skill })
    assert.equal(next.frames[0].observation.sourceTick, tick + 1)
    assert.equal(next.frames[0].observation.proprioception.motor.skill, skill)
    assert.deepEqual(next.trace.checkpoints.main[tick], checkpoints.main[tick])
    if (skill === 'TUNNEL') assert.ok(next.frames.some(frame => frame.changes.some(change => change.after === 'air')))
    if (skill === 'TOWER') assert.ok(next.frames.some(frame => frame.changes.some(change => change.after === 'oak_planks')))
    assert.deepEqual(checkpoints.main[tick].edits, [])
  }
})

test('a second click continues an edited trace and does not change the source or mirror fork', () => {
  const checkpoints = recorded()
  const result = replay({
    layout, cells, inputs: [{ ticks: 90, forward: true }],
    branch: { tick: 70, inputs: [{ ticks: 18, forward: true }] },
  }, checkpoints)
  const dig = runManualMotor({ ...result, checkpoints }, { body: 'branch', tick: 75, skill: 'TUNNEL' })
  const final = dig.trace.checkpoints.main.at(-1)
  assert.ok(final.edits.length > 0)
  const walk = runManualMotor(dig.trace, { body: 'main', tick: final.body.tick, skill: 'WALK' })
  assert.deepEqual(walk.trace.checkpoints.main[final.body.tick].edits, final.edits)
  assert.ok(checkpoints.branch.every(frame => frame.edits.length === 0))
  assert.throws(() => runManualMotor({ ...result, checkpoints }, { body: 'branch', tick: 69, skill: 'RUN' }), /no frame/)
})

test('diffuser checkpoints reproduce the displayed lineage and retain mid-tick state for manual continuation', () => {
  const checkpoints = recorded()
  const trace = runDiffuser({ layout, cells, diffuser: { budget: 600 } }, checkpoints)
  assert.equal(trace.status, 'reached_endpoint')
  assert.equal(checkpoints.main.length, trace.frames.length)
  const restored = createEpisode(createWorld(layout, cells))
  for (const [index, frame] of trace.frames.entries()) {
    assert.deepEqual(restored.restore(checkpoints.main[index]), frame)
  }
  const tick = 7
  const manual = runManualMotor({ ...trace, checkpoints }, { body: 'main', tick, skill: 'JUMP' })
  assert.equal(manual.frames[0].observation.sourceTick, tick + 1)
  assert.equal(manual.frames[0].observation.proprioception.motor.skill, 'JUMP')
})
