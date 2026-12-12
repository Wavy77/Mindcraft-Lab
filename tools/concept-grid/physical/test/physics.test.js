import test from 'node:test'
import assert from 'node:assert/strict'
import { createBody } from '../physics.js'
import { createWorld } from '../world.js'

const run = (body, count, input) => Array.from({ length: count }, () => body.step(input))
const stone = (x, y) => [x, y, 'stone']

test('walk, sprint and coast integrate on the flat floor; ice alters stopping distance', () => {
  const world = createWorld()
  const walking = createBody(world)
  const sprinting = createBody(world)
  const walk = run(walking, 35, { forward: true })
  const sprint = run(sprinting, 35, { forward: true, sprint: true })
  assert.ok(walk[2].velocity.x > walk[0].velocity.x)
  assert.ok(sprint.at(-1).feet.x > walk.at(-1).feet.x)
  assert.ok(walk.every(frame => frame.feet.y === 8))
  const released = run(walking, 25, {})
  assert.ok(released[0].feet.x > walk.at(-1).feet.x)
  assert.equal(released.at(-1).velocity.x, 0)
  const ice = createWorld({}, Array.from({ length: 30 }, (_, x) => [x + 12, 7, 'ice']))
  const coast = name => run(createBody(name, { x: 15.5, vx: 0.25 }), 10, {}).at(-1).feet.x
  assert.ok(coast(ice) > coast(world))
})

test('body clips against a wall, a one-block rise requires a jump, and a low ceiling clips the head', () => {
  const wall = createWorld({}, [stone(14, 8), stone(14, 9), stone(14, 10)])
  const contact = run(createBody(wall, { x: 12.5 }), 20, { forward: true }).at(-1)
  assert.ok(Math.abs(contact.box.right - 14) < 1e-8)
  assert.equal(contact.contacts.horizontal, true)
  assert.equal(contact.horizontalSide, 'right')
  const rise = createWorld({}, [stone(14, 8), stone(15, 8)])
  const approach = createBody(rise, { x: 12.5 })
  run(approach, 20, { forward: true })
  assert.equal(approach.frame().feet.y, 8)
  const jump = [approach.step({ forward: true, jump: true }), ...run(approach, 20, { forward: true })]
  assert.ok(jump.some(frame => frame.feet.y === 9 && frame.contacts.ground))
  assert.ok(jump[0].jumpTicks > 0)
  const ceiling = createWorld({}, [stone(14, 10)])
  const head = createBody(ceiling, { x: 14.5 }).step({ jump: true })
  assert.equal(head.contacts.head, true)
  assert.ok(Math.abs(head.box.top - 10) < 1e-8)
})

test('fall distance is tracked in air and damage is applied once on landing', () => {
  const body = createBody(createWorld(), { y: 14, grounded: false })
  const frames = run(body, 40, {})
  assert.ok(frames.some(frame => !frame.contacts.ground && frame.fallDistance > 3))
  const landing = frames.find(frame => frame.damage)
  assert.equal(landing.feet.y, 8)
  assert.equal(landing.landingDistance, 6)
  assert.equal(landing.damage, 3)
  assert.equal(frames.filter(frame => frame.damage).length, 1)
  assert.equal(body.frame().health, 17)
})

test('midair snapshots preserve tick state and forked input cannot mutate the parent', () => {
  const body = createBody(createWorld())
  run(body, 8, { forward: true })
  body.step({ forward: true, jump: true })
  const midair = body.snapshot()
  const branch = body.fork()
  const expected = run(body, 16, { forward: true, sprint: true })
  assert.deepEqual(run(branch, 16, { forward: true, sprint: true }), expected)
  body.restore(midair)
  assert.deepEqual(body.snapshot(), midair)
  run(branch, 20, { backward: true })
  assert.deepEqual(body.snapshot(), midair)
  assert.deepEqual(run(body, 16, { forward: true, sprint: true }), expected)
})
