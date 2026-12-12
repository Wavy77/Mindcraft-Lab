import test from 'node:test'
import assert from 'node:assert/strict'
import { createWorld } from '../world.js'
import { createEpisode } from '../episode.js'
import { beginMotor, motorTick, SKILLS } from '../motors.js'
import { encodePerception, spatialGraph } from '../processor.js'
import { diffuse } from '../diffuser.js'

const layout = { width: 30, height: 18, start: 7, end: 6, floor: 6 }
const wall = [[12, 6, 'dirt'], [12, 7, 'dirt'], [12, 8, 'dirt']]

test('RUN preserves held native keys; tunnel and tower apply physical edits only to their branch', () => {
  const world = createWorld(layout, wall)
  const parent = createEpisode(world, { record: true, initial: { x: 11.5 } })
  assert.deepEqual(motorTick(beginMotor('RUN', parent.body()), parent.body(), world, {}), {
    forward: true, sprint: true, jump: true,
  })
  const child = parent.fork()
  child.begin('TUNNEL', { ticks: 42 })
  for (let tick = 0; tick < 12; tick++) child.step()
  assert.ok(child.edits().some(cell => cell[2] === 'air'))
  assert.deepEqual(parent.edits(), [])
  assert.equal(world.materialAt(12, 7), 'dirt')
  const snapshot = child.snapshot()
  const sibling = child.fork()
  assert.deepEqual(sibling.snapshot(), snapshot)
  assert.deepEqual(sibling.step(), child.step())
  assert.equal(parent.stream.history().length, 1)
  assert.notDeepEqual(parent.stream.latest().eyeRays, child.stream.latest().eyeRays)
  assert.throws(() => { child.stream.latest().eyeRays[0].distance = 0 }, TypeError)
  const tower = createEpisode(world, { initial: { x: 10.5 } })
  tower.begin('TOWER', { ticks: 28 })
  for (let tick = 0; tick < 18; tick++) tower.step()
  assert.deepEqual(tower.edits(), [[10, 6, 'oak_planks']])
  assert.ok(tower.body().contacts.ground)
  assert.equal(tower.body().feet.y, 7)
  assert.equal(tower.body().inventory.blocks, 5)
})

test('pitch moves the eye fan while gravity-aligned terrain rays keep their offsets', () => {
  const ep = createEpisode(createWorld(layout))
  const before = ep.frame().observation
  const after = ep.step({ pitch: 30, sneak: true }).observation
  assert.equal(before.eyeRays.length, 7)
  assert.ok(Math.abs(after.eyeRays[3].direction.y + 0.5) < 1e-12)
  assert.equal(after.eyeRays[3].valid, true)
  assert.deepEqual(after.terrainRays, before.terrainRays)
  assert.equal(after.terrainRays[0].offset, -1)
  assert.equal(after.terrainRays.at(-1).offset, 6)
  assert.equal(after.proprioception.posture, 'crouching')
  assert.ok(after.proprioception.eye.y < before.proprioception.eye.y)
})

test('optional processor is deterministic, uses only visible records, and preserves the common feature tail', () => {
  const world = createWorld(layout, wall)
  const ep = createEpisode(world, { initial: { x: 10.5 } })
  const observations = ep.frame().observation
  const basic = encodePerception(observations)
  assert.deepEqual([basic.vision.length, basic.terrain.length, basic.proprioception.length, basic.raw.length],
    [49, 105, 27, 181])
  assert.equal(basic.geometry, undefined)
  const graph = encodePerception(observations, { skills: SKILLS, graph: true })
  assert.ok(graph.geometry.nodes.length > 0 && graph.geometry.nodes.length <= 7)
  assert.equal(graph.graphFeatures.length, 147)
  assert.equal(graph.graphed.length, 279)
  assert.deepEqual(graph.raw.slice(49), graph.graphed.slice(147))
  assert.deepEqual(spatialGraph(structuredClone(observations)), graph.geometry)
  for (const node of graph.geometry.nodes) {
    assert.ok(node.supportingRays.every(index => observations.eyeRays[index].hit?.material === node.material))
  }
})

test('weighted diffuser reaches real simulated endpoints on flat, bump, gap, and breakable wall fixtures', () => {
  const fixtures = [[], [[10, 6, 'stone'], [11, 6, 'stone']], [[12, 5, 'air'], [13, 5, 'air']], wall]
  for (const cells of fixtures) {
    const world = createWorld(layout, cells)
    const result = diffuse(world, { budget: 600 })
    assert.equal(result.status, 'reached_endpoint')
    assert.equal(result.selected, result.branches.at(-1).id)
    assert.equal(result.encoded, undefined)
    assert.equal(result.frames.at(-1).status, 'reached_endpoint')
    assert.ok(result.frames.every((frame, i) => frame.observation.sourceTick === i))
    if (cells === wall) {
      assert.ok(result.frames.some(frame => frame.changes.some(edit => edit.after === 'air')))
      assert.equal(world.materialAt(12, 7), 'dirt')
      const inspected = diffuse(world, { budget: 600, inspect: 1 })
      assert.equal(inspected.selected, result.selected)
      assert.equal(inspected.frames.at(-1).observation.sourceTick, result.branches[1].tick)
    }
  }
  const blocked = diffuse(createWorld(layout, Array.from({ length: 18 }, (_, y) => [12, y, 'bedrock'])),
    { budget: 80 })
  assert.equal(blocked.status, 'expansion_budget')
  assert.equal(blocked.expanded, 80)
})
