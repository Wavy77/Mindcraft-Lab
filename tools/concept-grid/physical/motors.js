import { lookRay } from './perception.js'
import { integer, MATERIALS } from './world.js'

import { SKILLS } from './skill-library.js'
export { SKILLS }
const REACH = 4.5

export function beginMotor(skill, body, options = {}) {
  if (!SKILLS.includes(skill)) throw new RangeError(`Unknown primitive: ${skill}`)
  const ticks = integer(options.ticks ?? 12, 'Motor duration', 1, 120)
  const startColumn = Math.floor(body.feet.x)
  return {
    skill, elapsed: 0, ticks, startColumn, startY: Math.floor(body.feet.y),
    endColumn: startColumn + integer(options.distance ?? 2, 'Tunnel distance', 1, 12),
    endY: Math.floor(body.feet.y) + integer(options.rise ?? 1, 'Tower rise', 1, 8),
    ...(options.lookLevel === true ? { lookLevel: true } : {}),
    ...(options.hold === true && (skill === 'WALK' || skill === 'RUN') ? { hold: true } : {}),
    latched: false, centered: false, phase: 'starting', done: false, reason: null,
  }
}

const stop = (motor, reason) => {
  motor.done = true
  motor.reason = reason
  return {}
}

function align(body, column) {
  const error = column + 0.5 - body.feet.x
  return { centered: Math.abs(error) <= 0.12,
    input: { forward: error > 0.12, backward: error < -0.12 } }
}

function tunnel(motor, body, world) {
  if (body.feet.x >= motor.endColumn + 0.5) return stop(motor, 'distance_reached')
  if (!motor.centered) {
    const center = align(body, motor.startColumn)
    motor.centered = center.centered
    if (!motor.centered) return center.input
  }
  let target
  const first = Math.max(motor.startColumn + 1, Math.floor(body.feet.x))
  for (let x = first; x <= Math.min(motor.endColumn, first + 2) && !target; x++) {
    for (const y of [motor.startY + 1, motor.startY]) {
      const material = world.materialAt(x, y)
      if (material !== 'air') { target = { x, y, material }; break }
    }
  }
  if (target && (!world.editable(target.x, target.y) || !MATERIALS[target.material].breakable)) {
    return stop(motor, 'protected_obstruction')
  }
  const aim = target ? -Math.atan2(target.y + 0.5 - body.eye.y, target.x + 0.5 - body.eye.x) * 180 / Math.PI : 0
  const pitch = Math.max(-90, Math.min(90, aim))
  const hit = target ? lookRay(world, body.eye, pitch, REACH).hit : null
  const ready = !target || (hit?.x === target.x && hit?.y === target.y)
  motor.target = target && ready ? { x: target.x, y: target.y } : null
  if (ready) motor.latched = true // SideMiningMotor
  motor.phase = motor.latched ? 'digging_side' : 'aligning_side'
  return { forward: true, attack: motor.latched && ready && Boolean(target), pitch }
}

function tower(motor, body, world, inventory) {
  const supported = body.contacts.ground && Math.floor(body.feet.y) >= motor.endY
  if (supported) return stop(motor, 'end_y_reached')
  if (inventory.blocks === 0 && body.contacts.ground && body.feet.y < motor.endY) {
    return stop(motor, 'no_placement_material')
  }
  if (!world.editable(Math.floor(body.feet.x), motor.startY)) return stop(motor, 'protected_column')
  const center = align(body, motor.startColumn)
  if (!motor.latched && !center.centered) {
    motor.phase = 'aligning_tower'
    return { ...center.input, pitch: 90 }
  }
  motor.latched = true // TowerUpMotor holds jump and use together.
  motor.phase = center.centered ? 'towering_up' : 'realigning_while_jump_use_held'
  return { jump: true, use: true, pitch: 90 }
}

/** Port of the input logic, with finite hold windows owned by the experiment. */
export function motorTick(motor, body, world, inventory) {
  if (motor.done) return {}
  if (!motor.hold && motor.elapsed >= motor.ticks) return stop(motor, 'tick_budget')
  motor.elapsed++
  const look = motor.lookLevel ? { pitch: 0 } : {}
  switch (motor.skill) {
    case 'RUN':
      motor.phase = 'held'
      return { forward: true, sprint: true, jump: true, ...look } // RunMotor
    case 'WALK':
      motor.phase = 'held'
      return { forward: true, ...look } // Forward-only baseline.
    case 'JUMP':
      motor.phase = 'held'
      return { forward: true, jump: true, ...look } // Raw jump/forward baseline.
    case 'TUNNEL': return tunnel(motor, body, world)
    case 'TOWER': return tower(motor, body, world, inventory)
  }
}

/** Interaction mechanics use the first crosshair hit; they are independent of skill names. */
export function applyInteraction(world, body, inputs, resource, motor) {
  const changes = []
  const hit = inputs.attack || inputs.use ?
    lookRay(world, body.eye, body.pitch, REACH).hit : null
  const targetMatches = motor?.skill !== 'TUNNEL' ||
    (motor.target?.x === hit?.x && motor.target?.y === hit?.y && body.feet.x < motor.endColumn + 0.5)
  if (inputs.attack && targetMatches && hit && world.editable(hit.x, hit.y) && MATERIALS[hit.material].breakable) {
    const key = `${hit.x},${hit.y}`
    resource.miningTicks = resource.miningTarget === key ? resource.miningTicks + 1 : 1
    resource.miningTarget = key
    // Deterministic tool assumption for this grid. This is not the native inventory/tool resolver.
    const required = Math.max(1, Math.ceil(MATERIALS[hit.material].hardness * 6))
    if (resource.miningTicks >= required && world.setCell(hit.x, hit.y, 'air')) {
      changes.push({ x: hit.x, y: hit.y, before: hit.material, after: 'air', work: 1 + MATERIALS[hit.material].hardness })
      resource.miningTarget = null
      resource.miningTicks = 0
    }
  } else {
    resource.miningTarget = null
    resource.miningTicks = 0
  }
  if (resource.useCooldown > 0) resource.useCooldown--
  if (inputs.use && hit?.face && resource.blocks > 0 && resource.useCooldown === 0) {
    const [dx, dy] = { left: [-1, 0], right: [1, 0], bottom: [0, -1], top: [0, 1] }[hit.face]
    const x = hit.x + dx
    const y = hit.y + dy
    const overlaps = body.box.left < x + 1 - 1e-8 && body.box.right > x + 1e-8 &&
      body.box.bottom < y + 1 - 1e-8 && body.box.top > y + 1e-8
    const inTowerColumn = motor?.skill !== 'TOWER' || (x === motor.startColumn && y >= motor.startY && y < motor.endY)
    if (!overlaps && inTowerColumn && world.materialAt(x, y) === 'air' && world.setCell(x, y, 'oak_planks')) {
      resource.blocks--
      resource.useCooldown = 4
      changes.push({ x, y, before: 'air', after: 'oak_planks', work: 1 })
    }
  }
  return changes
}
