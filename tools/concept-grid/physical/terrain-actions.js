export const TERRAIN_ACTIONS = Object.freeze([
  ['WALK', 4], ['WALK', 10], ['WALK', 24],
  ['RUN', 8], ['RUN', 16], ['RUN', 32],
  ['JUMP', 8], ['JUMP', 14],
  ['TUNNEL', 50, { distance: 1 }], ['TUNNEL', 75, { distance: 3 }],
  ['TOWER', 55, { rise: 1 }], ['TOWER', 85, { rise: 2 }],
].map(([skill, ticks, options]) => Object.freeze({ skill, ticks, ...options })))

function terrainChangedAhead(observation) {
  const rays = observation.terrainRays
  const below = rays.find(ray => ray.offset === 0)
  if (!below.hit) return true
  return rays.some(ray => ray.offset > 0 && ray.offset <= 4 &&
    (!ray.hit || Math.abs(ray.end.y - below.end.y) >= .8))
}

export function stepTerrainAction(episode, actionId, tickLimit, visit) {
  const action = TERRAIN_ACTIONS[actionId]
  const reactToTerrain = action.ticks > 16 && (action.skill === 'WALK' || action.skill === 'RUN')
  episode.begin(action.skill, { ...action, lookLevel: true })
  let progress
  let body
  do {
    progress = episode.step(undefined, { sense: Boolean(visit) })
    visit?.(progress)
    body = progress.body ?? progress.observation.proprioception
    if (reactToTerrain && body.motor.elapsed >= 8 && body.motor.elapsed % 4 === 0 &&
        terrainChangedAhead(progress.observation ?? episode.frame().observation)) break
  } while (!progress.status && !body.motor.done && body.motor.elapsed < action.ticks && body.tick < tickLimit)
  return { status: progress.status, body }
}
