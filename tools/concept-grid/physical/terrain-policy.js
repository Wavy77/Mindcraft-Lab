import { TERRAIN_ACTIONS } from './terrain-actions.js'

const kind = 'physical-grid-associative-v1'
const clamp = (value, limit = 1) => Math.max(-limit, Math.min(limit, value))

/** Egocentric features from observed ray hits and proprioception. Each terrain
 * ray stays separate, so the learner can distinguish where a change occurs. */
export function terrainFeatures(observation) {
  const p = observation.proprioception
  const terrain = observation.terrainRays.map(({ hit, end, offset }) => {
    const relativeHeight = hit ? clamp(end.y - p.feet.y, 5) : -5
    return relativeHeight * (offset >= 0 && offset <= 3 ? .78 : .38)
  })
  const vision = observation.eyeRays.flatMap(({ hit, end, direction }) => {
    const distance = Math.max(0, end.x - p.eye.x)
    const close = hit ? Math.max(0, 1 - distance / 9) : 0
    return [close, close * Number(hit?.face === 'left'), close * direction.y]
  })
  return [
    ...terrain, ...vision, p.velocity.x * 4, p.velocity.y * 2,
    Number(p.contacts.ground) * .9, Number(p.horizontalSide === 'right') * 1.25,
    Number(p.contacts.head) * .65, p.pitch / 90, p.jumpTicks / 15,
    (p.inventory.blocks ?? 0) / 12,
  ]
}

export function createTerrainMemory() {
  return { version: kind, samples: [] }
}

export function rememberTerrainAction(memory, features, action, credit = 1) {
  memory.samples.push({ features: features.map(value => Math.round(value * 100) / 100), action, credit })
}

export function terrainMotorPolicy(memory) {
  if (memory?.version !== kind || !memory.samples?.length) throw new RangeError('Terrain policy checkpoint is unavailable')
  const groups = new Map()
  for (const { features, action, credit } of memory.samples) {
    const signature = features.join(',')
    if (!groups.has(signature)) groups.set(signature, { features, votes: new Float64Array(TERRAIN_ACTIONS.length) })
    groups.get(signature).votes[action] += credit
  }
  const prototypes = [...groups.values()]
  return {
    choose(observation, enabled) {
      const input = terrainFeatures(observation)
      const closest = []
      for (const prototype of prototypes) {
        let distance = 0
        for (let i = 0; i < input.length; i++) distance += (input[i] - prototype.features[i]) ** 2
        const position = closest.findIndex(other => distance < other.distance)
        if (position >= 0) closest.splice(position, 0, { distance, prototype })
        else if (closest.length < 7) closest.push({ distance, prototype })
        if (closest.length > 7) closest.pop()
      }
      const scores = new Float64Array(TERRAIN_ACTIONS.length)
      for (const { distance, prototype } of closest) {
        const strength = 1 / (.025 + distance) ** 2
        for (const [id, vote] of prototype.votes.entries()) {
          if (!enabled || enabled.includes(TERRAIN_ACTIONS[id].skill)) scores[id] += Math.log1p(vote) * strength
        }
      }
      const ranked = [...scores.keys()].filter(id => !enabled || enabled.includes(TERRAIN_ACTIONS[id].skill))
        .sort((a, b) => scores[b] - scores[a])
      return { action: ranked[0], ranked, scores: [...scores], distance: closest[0].distance, features: input }
    },
  }
}
