import { createEpisode } from './episode.js'
import { SKILLS } from './motors.js'
import { integer } from './world.js'
import { encodePerception } from './processor.js'
import { createHebbianPolicy } from './hebbian.js'

const MIN_COST = 0.15
const CONNECTED_GOAL = 'reached_endpoint'
export const DEFAULT_SKILLS = Object.freeze([...SKILLS])

// Different duration windows allow takeoff, momentum, and braking histories to remain distinct.
const choices = {
  WALK: [{ ticks: 32 }, { ticks: 3 }, { ticks: 12 }],
  RUN: [{ ticks: 40 }, { ticks: 8 }, { ticks: 24 }],
  JUMP: [{ ticks: 12 }],
  TUNNEL: [{ ticks: 42, distance: 2 }],
  TOWER: [{ ticks: 28, rise: 1 }],
}

function identity(episode) {
  const snapshot = episode.snapshot()
  const { state, ...physical } = snapshot.body
  // µblock precision collapses numerical drift while retaining different physical/motor states.
  const round = n => Math.round(n * 1e6)
  const { pos, vel } = state
  return JSON.stringify([
    round(pos.x), round(pos.y), round(vel.x), round(vel.y), state.onGround,
    state.isCollidedHorizontally, state.isCollidedVertically, state.jumpTicks, physical.horizontalSide,
    physical.pitch, physical.pitchDelta, physical.crouched, round(physical.fallDistance), physical.health,
    physical.controls, snapshot.resource, snapshot.motor, snapshot.edits,
  ])
}

export function diffuse(world, options = {}, checkpoints) {
  const budget = integer(options.budget ?? 250, 'Expansion budget', 1, 600)
  const maxTicks = integer(options.maxTicks ?? 1200, 'Branch tick limit', 1, 2400)
  const enabled = options.skills ?? DEFAULT_SKILLS
  if (!Array.isArray(enabled) || !enabled.length || enabled.some(skill => !SKILLS.includes(skill))) {
    throw new RangeError('Choose one or more supported motor episodes')
  }
  const uniqueSkills = [...new Set(enabled)]
  const proposals = uniqueSkills.flatMap(skill => choices[skill].map(parameters => ({ skill, parameters })))
  const goalX = world.config.width - world.config.end + .3
  const delay = branch => Math.max(MIN_COST, branch.cost + 3 * Math.max(0, goalX - branch.episode.body().feet.x))
  const started = performance.now()
  const rootEpisode = createEpisode(world, { record: true })
  const initial = rootEpisode.frame()
  const policy = options.learning ? createHebbianPolicy(options.learning, initial.observation, enabled) : null
  const independent = policy?.mode === 'independent'
  const training = policy?.mode === 'train'
  function expansionChoices(branch) {
    if (!policy) return proposals
    branch.decision = policy.decide(branch.id, branch.frames.at(-1).observation)
    const { probabilities } = branch.decision
    const offered = uniqueSkills.map(skill => ({ skill, probability: probabilities[SKILLS.indexOf(skill)] }))
    const ranked = offered.slice().sort((a, b) => b.probability - a.probability)
    if (independent) return [{ ...ranked[0], parameters: choices[ranked[0].skill][0] }]
    // Give every skill an initial turn in the baseline order. Use learned priority for
    // additional windows, so high confidence cannot move a skill back on every branch.
    const windows = Math.max(...uniqueSkills.map(skill => choices[skill].length))
    return Array.from({ length: windows }, (_, index) => (index === 0 ? offered : ranked).flatMap(proposal => {
      const parameters = choices[proposal.skill][index]
      return parameters ? [{ ...proposal, parameters }] : []
    })).flat()
  }
  function expansionRate(proposal) {
    // Keep most compute uniform so early weights cannot overwhelm search within a finite budget.
    return proposal.probability === undefined ? 1 : 0.75 + 0.25 * uniqueSkills.length * proposal.probability
  }
  const root = { id: 0, episode: rootEpisode, frames: [initial], cost: 0, finish: MIN_COST, cursor: 0 }
  root.finish = delay(root)
  const frontier = [root]
  const branches = [{ id: 0, parent: null, start: 0, cost: 0, finish: 0, state: 'root',
    x: rootEpisode.body().feet.x, y: rootEpisode.body().feet.y, tick: 0 }]
  const seen = new Map([[identity(rootEpisode), 0]])
  const inspect = options.inspect == null ? null : integer(options.inspect, 'Branch ID', 0, independent ? maxTicks : budget)
  let inspected = inspect === 0 ? root : null
  let winner = null
  let furthest = root
  let lastBranch = root
  let expanded = 0
  let physicsTicks = 0
  while (frontier.length && (independent || expanded < budget) && (training || !winner)) {
    frontier.sort((a, b) => a.finish - b.finish || a.id - b.id)
    const parent = frontier.shift()
    parent.proposals ??= expansionChoices(parent)
    const proposal = parent.proposals[parent.cursor++]
    const { skill, parameters } = proposal
    const episode = parent.episode.fork()
    episode.begin(skill, parameters)
    const start = parent.episode.body()
    const frames = []
    let work = 0
    let backwards = 0
    let previousX = start.feet.x
    while (episode.body().tick < maxTicks) {
      const frame = episode.step()
      frames.push(frame)
      const body = frame.observation.proprioception
      if (!policy) {
        backwards += Math.max(0, previousX - body.feet.x)
        previousX = body.feet.x
        work += frame.changes.reduce((sum, edit) => sum + edit.work, 0)
      }
      if (frame.status || body.motor.done || body.motor.elapsed >= parameters.ticks) break
    }
    expanded++
    physicsTicks += frames.length
    const last = frames.at(-1)
    const end = episode.body()
    // Physical work and OFFDIRECTION-style reverse travel. No terrain-to-skill dispatch.
    const cost = policy ? end.tick : parent.cost + .15 * frames.length + work + backwards * 24
    const workDelay = delay(parent) / expansionRate(proposal)
    const finish = parent.finish + workDelay * frames.length / 20
    parent.finish = finish + workDelay
    if (parent.cursor < parent.proposals.length) frontier.push(parent)
    const exact = independent ? null : identity(episode)
    const duplicate = !independent && seen.get(exact) <= cost
    const state = last?.status ?? (end.tick >= maxTicks ? 'tick_limit' :
      duplicate ? 'dominated' : 'retained')
    const boundary = last?.status ?? (end.tick >= maxTicks ? 'tick_limit' :
      end.motor.done ? 'motor_complete' : 'tick_window')
    const id = branches.length
    const child = { id, episode, frames, parent, skill, parameters, cost, cursor: 0 }
    lastBranch = child
    child.finish = finish + delay(child)
    if (id === inspect) inspected = child
    parent.decision?.choices.push({ branch: id, skill, parameters, state })
    branches.push({ id, parent: parent.id, start: start.tick, skill, parameters, cost, finish: child.finish, state, boundary,
      x: end.feet.x, y: end.feet.y, tick: end.tick,
      trajectory: frames.map(({ observation }) => observation.proprioception.feet),
      ...(policy ? { attempts: frames.map(({ observation: { sourceTick, proprioception } }) => ({
        tick: sourceTick, inputs: proprioception.inputs, motor: proprioception.motor,
      })) } : {}),
    })
    if (last?.status === CONNECTED_GOAL) {
      if (!winner || end.tick < winner.episode.body().tick) winner = child
    } else if (state === 'retained') {
      if (!independent) seen.set(exact, cost)
      frontier.push(child)
      if (end.feet.x > furthest.episode.body().feet.x) furthest = child
    }
  }
  const learning = policy?.finish(branches, maxTicks)
  const computationMs = performance.now() - started
  const selected = winner ?? (independent ? lastBranch : furthest)
  if (inspect !== null && !inspected) throw new RangeError('Branch is unavailable for this run')
  const lineage = []
  for (let branch = inspected ?? selected; branch; branch = branch.parent) lineage.unshift(branch)
  const frames = lineage.flatMap(branch => branch.frames)
  if (checkpoints) {
    // Only reconstruct the displayed lineage. The search need not retain every tick snapshot.
    for (const branch of lineage) {
      if (!branch.parent) {
        checkpoints.push(branch.episode.snapshot())
        continue
      }
      const episode = branch.parent.episode.fork()
      episode.begin(branch.skill, branch.parameters)
      for (const _frame of branch.frames) {
        episode.step(undefined, { sense: false })
        checkpoints.push(episode.snapshot())
      }
    }
  }
  return {
    status: winner ? CONNECTED_GOAL : independent ? branches.at(-1).state :
      frontier.length ? 'expansion_budget' : 'frontier_exhausted',
    expanded: independent ? 0 : expanded, motorEpisodes: expanded, physicsTicks,
    selectedTicks: selected.episode.body().tick, maxTicks, computationMs,
    branches, selected: selected.id, inspected: inspected?.id ?? selected.id, frames,
    ...(learning ? { learning: { ...learning, searchStop: independent ? null : winner && !training ? CONNECTED_GOAL :
      frontier.length ? 'expansion_budget' : 'frontier_exhausted' } } : {}),
    ...(options.processor ? { encoded: frames.map(({ observation }) =>
      encodePerception(observation, { graph: true, skills: SKILLS })) } : {}),
  }
}
