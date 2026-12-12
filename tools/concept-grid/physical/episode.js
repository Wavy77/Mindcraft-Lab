import { createBody, motorInputs } from './physics.js'
import { observe, terrainRays } from './perception.js'
import { applyInteraction, beginMotor, motorTick } from './motors.js'
import { createPerceptionStream } from './perception-stream.js'

function outcome(world, body) {
  if (body.health <= 0) return 'dead'
  if (body.box.top <= 0) return 'fell_out'
  const { width, end, floor } = world.config
  return body.contacts.ground && Math.abs(body.feet.y - floor) < 1e-6 && body.box.left >= width - end ?
    'reached_endpoint' : null
}

function setupEpisode(world, body, record, inherited) {
  const stream = createPerceptionStream()
  let resource = { blocks: 6, miningTarget: null, miningTicks: 0, useCooldown: 0 }
  let active = null
  let changes = []
  function bodyFrame() {
    return { ...body.frame(), motor: active ? structuredClone(active) : null, inventory: { ...resource } }
  }
  function sample(frame = bodyFrame()) {
    return { status: outcome(world, frame), observation: observe(world, frame), changes: [...changes] }
  }

  function step(inputs, { sense = true } = {}) {
    const before = bodyFrame()
    if (outcome(world, before)) return sense ? sample(before) : { status: outcome(world, before), body: before, changes: [] }
    if (inputs !== undefined) {
      active = null
      inputs = motorInputs(inputs)
    } else inputs = active ? motorTick(active, before, world, resource) : {}
    const next = body.step(inputs)
    changes = applyInteraction(world, next, inputs, resource, active)
    const frame = bodyFrame()
    if (!sense && !record) return { status: outcome(world, frame), body: frame, changes }
    const result = sample(frame)
    if (record) stream.append(result.observation)
    return sense ? result : { status: result.status, body: frame, changes: result.changes }
  }

  function snapshot() {
    return { body: body.snapshot(), resource: { ...resource }, motor: active ? structuredClone(active) : null,
      edits: world.edits(), changes: structuredClone(changes) }
  }

  function restoreState(saved) {
    body.restore(saved.body)
    world.restoreEdits(saved.edits)
    resource = { ...saved.resource }
    active = saved.motor ? structuredClone(saved.motor) : null
    changes = structuredClone(saved.changes)
  }

  if (inherited) {
    restoreState(inherited.state)
    stream.restore(inherited.history)
  } else if (record) stream.append(sample().observation)
  return {
    frame: sample, body: bodyFrame, step, snapshot, stream,
    terrain(feet) { return terrainRays(world, feet) },
    begin(skill, options) { active = beginMotor(skill, body.frame(), options) },
    endMotor(reason) {
      if (active) Object.assign(active, { done: true, reason })
    },
    edits: world.edits,
    restore(saved) {
      restoreState(saved)
      stream.restore(null)
      const result = sample()
      if (record) stream.append(result.observation)
      return result
    },
    fork() {
      const branchWorld = world.fork()
      return setupEpisode(branchWorld, createBody(branchWorld), record, {
        state: snapshot(), history: stream.checkpoint(),
      })
    },
  }
}

export function createEpisode(world, { record = false, initial } = {}) {
  const branchWorld = world.fork()
  return setupEpisode(branchWorld, createBody(branchWorld, initial), record)
}
