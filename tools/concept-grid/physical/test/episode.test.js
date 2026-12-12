import test from 'node:test'
import assert from 'node:assert/strict'
import { generateChallenge, SHAPES } from '../challenge-terrain.js'
import { buildEpisode, createEpisode, replay } from '../simulation.js'
import { castRay } from '../perception.js'
import { createWorld } from '../world.js'

test('seeded geometry reproducibly preserves both fixed flats across shapes and difficulties', () => {
  const layout = { width: 46, height: 20, start: 9, end: 7, floor: 6 }
  const base = createWorld(layout)
  const check = (generation) => {
    const terrain = generateChallenge(layout, generation)
    assert.deepEqual(generateChallenge(layout, generation), terrain)
    assert.ok(terrain.cells.length > 0)
    const world = createWorld(layout, terrain.cells)
    for (let y = 0; y < layout.height; y++) {
      assert.deepEqual(world.rows[y].slice(0, layout.start), base.rows[y].slice(0, layout.start))
      assert.deepEqual(world.rows[y].slice(-layout.end), base.rows[y].slice(-layout.end))
    }
    return JSON.stringify(terrain.cells)
  }
  for (const shape of SHAPES) {
    const unique = new Set()
    for (let seed = 0; seed < 20; seed++) unique.add(check({ shape, seed, materials: { obsidian: 1 } }))
    assert.ok(unique.size >= 10, shape)
  }
  const options = { seed: 42, mode: 'mixed', difficulty: 5, maxWidth: 4, spacing: 1 }
  assert.ok(JSON.parse(check({ ...options, density: 1 })).length > JSON.parse(check({ ...options, density: .01 })).length)
})

test('manual cells can add roofs and remove ground, while edits to either flat are rejected', () => {
  const { world, challenge } = buildEpisode({ cells: [[22, 10, 'oak_planks'], [23, 7, 'air']] })
  assert.equal(challenge.intent, 'manual_unverified')
  assert.equal(world.materialAt(22, 10), 'oak_planks')
  assert.equal(world.materialAt(23, 7), 'air')
  assert.throws(() => buildEpisode({ cells: [[11, 8, 'stone']] }), /Challenge x/)
  assert.throws(() => buildEpisode({ cells: [[52, 7, 'air']] }), /Challenge x/)
  assert.throws(() => buildEpisode({ cells: [[15, 8, 'WALL']] }), /Unknown material/)
})

test('flat replay reaches the right grounded endpoint; a full-height barrier remains impassable', () => {
  const layout = { width: 28, height: 14, start: 7, end: 6, floor: 4 }
  const inputs = [{ ticks: 240, forward: true, sprint: true }]
  const flat = replay({ layout, generation: { mode: 'flat' }, inputs })
  assert.equal(flat.status, 'reached_endpoint')
  const landed = flat.frames.at(-1).observation.proprioception
  assert.ok(landed.contacts.ground && landed.box.left >= 22)
  const barrier = replay({ layout, generation: { mode: 'impossible' }, inputs: [{ ...inputs[0], jump: true }] })
  assert.equal(barrier.challenge.intent, 'intentionally_impossible')
  assert.equal(barrier.status, 'input_sequence_ended')
  assert.equal(barrier.challenge.cells.length, layout.height)
  assert.ok(barrier.frames.some(frame => frame.observation.proprioception.contacts.horizontal))
})

test('sensors see the first occluding face and replay branches start from the same full state', () => {
  const world = createWorld({}, [[16, 9, 'stone'], [18, 9, 'dirt']])
  const ray = castRay(world, { x: 14.5, y: 9.5 }, 1, 0, 10)
  assert.deepEqual(ray.hit, { x: 16, y: 9, material: 'stone', face: 'left' })
  assert.equal(ray.distance, 1.5)
  const episode = createEpisode(world)
  const headless = episode.step({ forward: true }, { sense: false })
  assert.equal(headless.body.tick, 1)
  assert.equal(headless.observation, undefined)
  const sample = episode.frame().observation
  assert.equal(sample.eyeRays.length, 7)
  assert.equal(sample.terrainRays.length, 15)
  assert.ok(sample.terrainRays.every(terrain => terrain.hit.material === 'stone'))
  for (const key of ['rows', 'challenge', 'seed', 'goal']) assert.equal(sample[key], undefined)
  const trace = replay({
    cells: [], inputs: [{ ticks: 30, forward: true }],
    branch: { tick: 9, inputs: [{ ticks: 1, forward: true, jump: true }, { ticks: 20, forward: true }] },
  })
  assert.deepEqual(trace.frames[9], trace.branch[0])
  assert.ok(trace.branch[1].observation.proprioception.feet.y > trace.frames[10].observation.proprioception.feet.y)
})
