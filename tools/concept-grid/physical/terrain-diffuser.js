import { createEpisode } from './episode.js'
import { createHebbianPolicy } from './hebbian.js'
import { encodePerception } from './processor.js'
import { SKILLS } from './skill-library.js'
import { terrainWatch, watchTerrain } from './terrain-decisions.js'
import { integer } from './world.js'

export const TERRAIN_DIFFUSER_MODEL = 'physical-grid-terrain-nodes-v1'
const CHUNK = 40
const STALL_TICKS = 20
const GOAL = 'reached_endpoint'
const MOTOR_TICKS = { WALK: 32, RUN: 40, JUMP: 120, TUNNEL: 42, TOWER: 28 }
const COMBINATIONS = ['RUN', 'JUMP']

function features(observation, encoding) {
  const input = encodePerception(observation, { graph: encoding === 'graphed' })[encoding]
  // Normalize update magnitude across encodings. The encoder uses relative ray
  // geometry and body state, so a flat pattern can recur in a different course.
  const scale = 3 / Math.max(1, Math.hypot(...input))
  return input.map(value => value * scale)
}

function snapshotPattern(observation) {
  const p = observation.proprioception
  return {
    vision: observation.eyeRays.map(ray => [ray.type, ray.distance, ray.hit?.material ?? null]),
    terrain: observation.terrainRays.map(ray => [ray.offset, ray.type, ray.hit ? ray.end.y - p.feet.y : null,
      ray.hit?.material ?? null]),
    body: { velocity: p.velocity, contacts: p.contacts, pitch: p.pitch, motor: p.motor, inputs: p.inputs },
  }
}

function proposals(body, reason, skills, decision, independent) {
  const active = body.motor?.skill
  const blocked = reason.kind === 'stall' || ['protected_obstruction', 'protected_column', 'no_placement_material'].includes(body.motor?.reason)
  const resume = active && skills.includes(active) && !body.motor.done && !blocked
  const singles = skills.filter(skill => skill !== active || (!resume && (!blocked || !independent)))
    .map(skill => ({ skill, type: 'switch', label: skill }))
  if (resume) singles.unshift({ skill: active, type: 'continue', label: `Continue ${active}` })
  const probability = p => decision.probabilities[SKILLS.indexOf(p.skill)]
  singles.sort((a, b) => probability(b) - probability(a))
  if (independent) return singles.length ? singles : [{ skill: active, type: 'switch', label: active }]
  const combinations = skills.includes('WALK') ? COMBINATIONS.filter(skill => skills.includes(skill)).map(next => ({
    skill: 'WALK', next, type: 'combination', label: `WALK 3 → ${next}`,
  })) : []
  return [...singles, ...combinations]
}

function begin(episode, skill) {
  episode.begin(skill, { ticks: MOTOR_TICKS[skill], hold: true, lookLevel: true })
}

/** A 40-tick chunk only accounts for work. The same motor instance survives
 * every chunk until a decision, termination, or a timed step of a proposal. */
function simulate(episode, previous, proposal, maxTicks, visit) {
  const watch = { ...previous }
  const start = episode.body().tick
  if (proposal.type !== 'continue') begin(episode, proposal.skill)
  let transitioned = false
  let chunks = 0
  let progressX = episode.body().feet.x
  let supportY = previous.floor
  let lastProgress = start
  let jumpAirborne = !episode.body().contacts.ground
  let body = episode.body()
  let reason
  while (!reason && body.tick < maxTicks) {
    chunks++
    const end = Math.min(maxTicks, body.tick + CHUNK)
    while (!reason && body.tick < end) {
      const grounded = body.contacts.ground
      const inCombo = proposal.next && !transitioned
      if (inCombo && body.tick - start >= 3 && grounded) {
        begin(episode, proposal.next)
        transitioned = true
        jumpAirborne = false
      }
      const step = episode.step(undefined, { sense: false })
      body = step.body
      const geometry = watchTerrain(watch, episode.terrain(body.feet), body, grounded, !inCombo || transitioned)
      const current = body.motor
      if (current.skill === 'JUMP') {
        jumpAirborne ||= !body.contacts.ground
        if (body.contacts.ground && (jumpAirborne || current.elapsed >= 12)) {
          episode.endMotor(jumpAirborne ? 'jump_landed' : 'jump_did_not_lift')
          body = episode.body()
        }
      }
      const climbed = body.contacts.ground && Math.abs(body.feet.y - supportY) >= .2
      if (Math.abs(body.feet.x - progressX) >= .24 || climbed || step.changes.length) {
        progressX = body.feet.x
        lastProgress = body.tick
      }
      if (body.contacts.ground) supportY = body.feet.y
      if (step.status) reason = { kind: step.status }
      else if (body.tick >= maxTicks) reason = { kind: 'tick_limit' }
      else if (geometry) reason = geometry
      else if (body.motor.done && body.contacts.ground) reason = { kind: 'motor_complete', detail: body.motor.reason }
      else if (body.contacts.ground && body.tick - lastProgress >= STALL_TICKS) reason = { kind: 'stall' }
      visit?.(episode, body)
    }
  }
  return { body, watch, reason, chunks }
}

const terminal = new Set([GOAL, 'tick_limit', 'dead', 'fell_out'])

function lineage(branches, selected) {
  const result = []
  for (let node = branches[selected]; node.parent !== null; node = branches[node.parent]) result.push(node)
  return result.reverse()
}

export function diffuseAtTerrainNodes(world, options = {}, { checkpoints, initial, capture = true } = {}) {
  const started = performance.now()
  const budget = integer(options.budget ?? 600, 'Expansion budget', 1, 3200)
  const maxTicks = integer(options.maxTicks ?? 1200, 'Branch tick limit', 1, 2400)
  const start = initial?.fork() ?? createEpisode(world)
  const first = start.frame()
  const origin = first.observation.proprioception
  const tickLimit = origin.tick + maxTicks
  const goalX = world.config.width - world.config.end + .3
  const skills = [...new Set(options.skills ?? SKILLS)]
  if (!skills.length || skills.some(skill => !SKILLS.includes(skill))) throw new RangeError('Choose supported motors')
  const settings = options.learning ?? { mode: 'unguided', encoding: 'raw' }
  if (settings.regime && settings.regime !== 'branch-preference') throw new RangeError('Terrain nodes use branch preference')
  const policy = createHebbianPolicy(settings, first.observation, skills,
    { modelVersion: TERRAIN_DIFFUSER_MODEL, encode: features })
  const independent = policy.mode === 'independent'
  const training = policy.mode === 'train'
  const root = { id: 0, episode: start, watch: terrainWatch(origin), reason: { kind: 'start' }, stalls: 0 }
  const branches = [{ id: 0, parent: null, tick: origin.tick, x: origin.feet.x, y: origin.feet.y,
    state: first.status ?? 'root', reason: root.reason }]
  const frontier = first.status ? [] : [root]
  let physicsTicks = 0
  let chunks = 0
  let winner = first.status === GOAL ? branches[0] : null
  let furthest = branches[0]
  const priority = node => {
    const { x, tick } = branches[node.id]
    return tick + 3 * Math.max(0, goalX - x) + 18 * node.stalls - 4 * (node.preference ?? 0)
  }

  while (frontier.length && (independent || branches.length <= budget) && (training || !winner)) {
    frontier.sort((a, b) => priority(a) - priority(b) || a.id - b.id)
    const parent = frontier.shift()
    const observation = parent.episode.frame().observation
    const decision = policy.decide(parent.id, observation)
    decision.reason = parent.reason
    if (capture) decision.pattern = snapshotPattern(observation)
    const alternatives = proposals(observation.proprioception, parent.reason, skills, decision, independent)
    const available = independent ? 1 : budget - branches.length + 1
    for (const proposal of alternatives.slice(0, available)) {
      const episode = parent.episode.fork()
      const trajectory = capture ? [] : null
      const res = simulate(episode, parent.watch, proposal, tickLimit,
        trajectory ? (_, body) => trajectory.push(body.feet) : undefined)
      const id = branches.length
      const from = branches[parent.id]
      const { x, y } = res.body.feet
      const state = terminal.has(res.reason.kind) ? res.reason.kind : 'retained'
      const branch = { id, parent: parent.id, start: from.tick, tick: res.body.tick, x, y, state,
        skill: proposal.skill, proposal, reason: res.reason, chunks: res.chunks, motor: res.body.motor,
        ...(trajectory && { trajectory }) }
      branches.push(branch)
      physicsTicks += branch.tick - from.tick
      chunks += res.chunks
      decision.choices.push({ branch: id, skill: proposal.skill, proposal: proposal.label, state,
        nextNode: res.reason.kind, ticks: branch.tick - from.tick })
      if (state === GOAL && (!winner || branch.tick < winner.tick)) winner = branch
      if (state === 'retained') frontier.push({ id, episode, watch: res.watch, reason: res.reason,
        stalls: res.reason.kind === 'stall' || x - from.x < .2 && Math.abs(y - from.y) < .2 ? parent.stalls + 1 : 0,
        preference: decision.probabilities[SKILLS.indexOf(proposal.skill)] })
      if (branch.x > furthest.x || independent) furthest = branch
    }
  }

  const learning = policy.finish(branches, maxTicks)
  const selected = winner ?? furthest
  const path = lineage(branches, selected.id)
  const used = new Map(path.map(node => [node.parent, node.id]))
  const decisions = new Map(learning.decisions.map(decision => [decision.branch, decision]))
  for (const decision of decisions.values()) {
    decision.selected = used.get(decision.branch) ?? null
    decision.bestEvaluated = decision.choices.reduce((best, choice) =>
      choice.cost !== null && (!best || choice.cost < best.cost) ? choice : best, null)?.branch ?? null
  }
  const inspect = options.inspect == null ? selected.id : integer(options.inspect, 'Branch ID', 0, branches.length - 1)
  const frames = capture ? [first] : []
  checkpoints?.push(start.snapshot())
  if (capture || checkpoints) {
    const replay = start.fork()
    let watch = terrainWatch(origin)
    for (const branch of lineage(branches, inspect)) {
      const res = simulate(replay, watch, branch.proposal, tickLimit, episode => {
        if (capture) frames.push(episode.frame())
        checkpoints?.push(episode.snapshot())
      })
      watch = res.watch
    }
  }
  const status = winner ? GOAL : independent ? selected.state : frontier.length ? 'expansion_budget' : first.status ?? 'frontier_exhausted'
  return { status, expanded: independent ? 0 : branches.length - 1,
    motorEpisodes: branches.length - 1, physicsTicks, chunks, selectedTicks: selected.tick - origin.tick,
    maxTicks, computationMs: performance.now() - started, branches, selected: selected.id, inspected: inspect,
    frames, learning: { ...learning, searchStop: independent ? null : !training && winner ? GOAL :
      branches.length > budget ? 'expansion_budget' : 'frontier_exhausted' },
    terrainDecisions: { windowTicks: CHUNK, path: path.map(branch => ({ branch: branch.id,
      tick: branch.start, endTick: branch.tick, proposal: branch.proposal.label, nextNode: branch.reason.kind })) } }
}
