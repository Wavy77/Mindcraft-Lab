import { createEpisode } from './episode.js'
import { TERRAIN_ACTIONS, stepTerrainAction } from './terrain-actions.js'
import { searchTerrain } from './terrain-search.js'
import { SKILLS } from './skill-library.js'
import { integer } from './world.js'

export function rollTerrainPolicy(world, policy, { maxTicks = 1200, skills = SKILLS, retainStates = false } = {}) {
  const episode = createEpisode(world)
  const actions = []
  const states = []
  const stalledActions = new Set()
  let reason = 'tick_limit'
  while (episode.body().tick < maxTicks) {
    const observation = episode.frame().observation
    const { distance, ranked, scores } = policy.choose(observation, skills)
    const action = ranked.find(id => !stalledActions.has(id))
    if (action === undefined) {
      reason = 'stalled'
      break
    }
    if (retainStates) states.push(episode.snapshot())
    const previousEdits = episode.edits().length
    const result = stepTerrainAction(episode, action, maxTicks)
    actions.push({ action, source: 'learned', distance, ranked, scores, inhibited: [...stalledActions] })
    if (result.status) {
      reason = result.status
      break
    }
    const prior = observation.proprioception.feet
    const { x, y } = result.body.feet
    const climbed = result.body.contacts.ground && Math.abs(y - prior.y) >= .5
    const changedTerrain = episode.edits().length !== previousEdits
    if (x - prior.x >= .27 || climbed || changedTerrain) stalledActions.clear()
    else stalledActions.add(action)
  }
  return { reason, actions, states }
}

function repairRoute(world, learned, options) {
  let expansions = 0
  let simulatedTicks = 0
  const { states } = learned
  // Back up only inside the simulated plan. The replay starts from the original
  // body and executes exactly one route with normal motor and physics updates.
  const prefixes = [...new Set([states.length - 5, states.length - 9, 0].map(i => Math.max(0, i)))]
  for (const prefix of prefixes) {
    const episode = createEpisode(world)
    episode.restore(states[prefix])
    const result = searchTerrain(episode, world.config, { ...options, expansions: 1650 })
    expansions += result.attempted
    simulatedTicks += result.physicsTicks
    if (result.status === 'reached_endpoint') {
      return { repair: 'reached_endpoint', expansions, simulatedTicks, actions: learned.actions.slice(0, prefix)
        .concat(result.actions.map(action => ({ action, source: 'diffuser' }))) }
    }
  }
  return { repair: 'unresolved', expansions, simulatedTicks, actions: learned.actions }
}

export function traverseTerrain(world, policy, options = {}, checkpoints) {
  const mode = options.mode ?? 'independent'
  if (mode !== 'independent' && mode !== 'assisted') throw new RangeError('Choose a terrain policy mode')
  const maxTicks = integer(options.maxTicks ?? 1200, 'Branch tick limit', 1, 2400)
  const skills = options.skills ?? SKILLS
  if (!Array.isArray(skills) || !skills.length || skills.some(skill => !SKILLS.includes(skill))) {
    throw new RangeError('Choose one or more supported motor episodes')
  }
  const started = performance.now()
  const learned = rollTerrainPolicy(world, policy, { maxTicks, skills, retainStates: mode === 'assisted' })
  const plan = mode === 'assisted' && learned.reason !== 'reached_endpoint' ?
    repairRoute(world, learned, { maxTicks, skills }) : { repair: null, expansions: 0, simulatedTicks: 0, actions: learned.actions }

  const episode = createEpisode(world)
  const frames = [episode.frame()]
  checkpoints?.push(episode.snapshot())
  const actions = []
  for (const { action, ...decision } of plan.actions) {
    const initial = episode.body()
    const result = stepTerrainAction(episode, action, maxTicks, frame => {
      frames.push(frame)
      checkpoints?.push(episode.snapshot())
    })
    actions.push({ ...TERRAIN_ACTIONS[action], action, ...decision, fromTick: initial.tick, toTick: result.body.tick,
      fromX: initial.feet.x, x: result.body.feet.x, y: result.body.feet.y })
    if (result.status) break
  }
  const status = frames.at(-1).status ?? learned.reason
  return { status, frames, terrainPolicy: { mode, repair: plan.repair, learnedOutcome: learned.reason,
    expansions: plan.expansions, simulatedTicks: plan.simulatedTicks, computationMs: performance.now() - started, actions },
  selectedTicks: frames.at(-1).observation.sourceTick, maxTicks }
}
