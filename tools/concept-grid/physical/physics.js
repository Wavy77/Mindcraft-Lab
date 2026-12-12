import prismarinePhysics from 'prismarine-physics'
import vec3 from 'vec3'
import { createRequire } from 'node:module'
import { data, MINECRAFT_VERSION } from './world.js'

const { Vec3 } = vec3
const { Physics, PlayerState } = prismarinePhysics
const require = createRequire(import.meta.url)
export const ENGINE = Object.freeze({
  library: 'prismarine-physics', version: require('prismarine-physics/package.json').version,
  minecraft: MINECRAFT_VERSION, tickHz: 20,
})
export const BODY = Object.freeze({ width: 0.6, height: 1.8, eyeHeight: 1.62 })
const CONTROL_KEYS = ['forward', 'backward', 'sprint', 'jump', 'sneak', 'attack', 'use']
const CROUCH = { height: 1.5, eyeHeight: 1.27 }
const YAW = -Math.PI / 2
const LANE = 0.5

export function motorInputs(input = {}) {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) throw new TypeError('Controls must be an object')
  for (const [name, value] of Object.entries(input)) {
    if (name === 'pitch') {
      if (!Number.isFinite(value) || Math.abs(value) > 90) throw new RangeError('Pitch must be between -90° and 90°')
    } else if (!CONTROL_KEYS.includes(name) || typeof value !== 'boolean') throw new TypeError(`Invalid raw control: ${name}`)
  }
  return { ...Object.fromEntries(CONTROL_KEYS.map(key => [key, input[key] ?? false])), ...(input.pitch === undefined ? {} : { pitch: input.pitch }) }
}

export function createBody(world, initial = {}) {
  const physics = Physics(data, world)
  const pos = new Vec3(initial.x ?? 1.5, initial.y ?? world.config.floor, LANE)
  const vel = new Vec3(initial.vx ?? 0, initial.vy ?? 0, 0)
  if (![pos.x, pos.y, vel.x, vel.y].every(Number.isFinite)) throw new RangeError('Initial body state must be finite')
  const makeInitial = () => new PlayerState({
    version: MINECRAFT_VERSION,
    entity: {
      position: pos, velocity: vel, onGround: initial.grounded ?? true,
      yaw: YAW, pitch: 0, attributes: {}, effects: {},
      isInWater: false, isInLava: false, isInWeb: false, elytraFlying: false,
      isCollidedHorizontally: false, isCollidedVertically: false,
    },
    inventory: { slots: [] }, jumpTicks: 0, jumpQueued: false, fireworkRocketDuration: 0,
  }, {})
  let state = makeInitial()
  let tick = 0
  let controls = motorInputs()
  let fallDistance = 0
  let landingDistance = 0
  let health = 20
  let damage = 0
  let horizontalSide = null
  let crouched = false
  let pitch = 0
  let pitchDelta = 0

  function frame() {
    const { x, y } = state.pos
    const posture = crouched ? CROUCH : BODY
    return {
      tick, pitch, pitchDelta, feet: { x, y }, eye: { x, y: y + posture.eyeHeight }, posture: crouched ? 'crouching' : 'standing',
      velocity: { x: state.vel.x, y: state.vel.y },
      box: { left: x - BODY.width / 2, right: x + BODY.width / 2, bottom: y, top: y + posture.height },
      contacts: {
        ground: state.onGround,
        head: state.isCollidedVertically && !state.onGround,
        horizontal: state.isCollidedHorizontally,
      },
      horizontalSide, sprinting: Boolean(state.control?.sprint), inputs: { ...controls }, jumpTicks: state.jumpTicks,
      fallDistance, landingDistance, health, damage,
    }
  }

  // The engine owns movement. Standard dry-land fall damage is accounted for on the landing tick.
  function step(input) {
    controls = motorInputs(input)
    const nextPitch = controls.pitch ?? pitch
    pitchDelta = nextPitch - pitch
    pitch = nextPitch
    state.pitch = pitch * Math.PI / 180
    crouched = controls.sneak || (crouched && world.intersects({
      left: state.pos.x - BODY.width / 2, right: state.pos.x + BODY.width / 2,
      bottom: state.pos.y, top: state.pos.y + BODY.height,
    }))
    physics.playerHeight = crouched ? CROUCH.height : BODY.height
    state.control = {
      forward: controls.forward, back: controls.backward, jump: controls.jump,
      sprint: controls.sprint && controls.forward && !controls.backward && !crouched,
      left: false, right: false, sneak: crouched,
    }
    const previousX = state.pos.x
    const previousY = state.pos.y
    const previousVx = state.vel.x
    physics.simulatePlayer(state, world)
    state.pos.z = LANE
    state.vel.z = 0
    tick++
    const horizontalDirection = Math.sign(state.pos.x - previousX || previousVx ||
      Number(controls.forward) - Number(controls.backward))
    horizontalSide = !state.isCollidedHorizontally || horizontalDirection === 0 ? null :
      horizontalDirection > 0 ? 'right' : 'left'
    const descent = previousY - state.pos.y
    if (descent < 0) fallDistance = 0
    if (descent > 0) fallDistance += descent
    landingDistance = 0
    damage = 0
    if (state.onGround) {
      landingDistance = fallDistance
      damage = Math.max(0, Math.ceil(fallDistance - 3 - 1e-9))
      health = Math.max(0, health - damage)
      fallDistance = 0
    }
    return frame()
  }

  function snapshot() {
    return structuredClone({ state, tick, controls, fallDistance, landingDistance, health, damage, horizontalSide, crouched, pitch, pitchDelta })
  }

  function restore(saved) {
    const copy = structuredClone(saved)
    const { pos, vel } = copy.state
    state = Object.assign(makeInitial(), copy.state, {
      pos: new Vec3(pos.x, pos.y, pos.z), vel: new Vec3(vel.x, vel.y, vel.z),
    })
    ;({ tick, controls, fallDistance, landingDistance, health, damage, horizontalSide, crouched, pitch, pitchDelta } = copy)
    return frame()
  }

  function fork(branchWorld = world) {
    const branch = createBody(branchWorld, initial)
    branch.restore(snapshot())
    return branch
  }

  return { step, frame, snapshot, restore, fork }
}
