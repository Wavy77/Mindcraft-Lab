import { TERRAIN_ACTIONS, stepTerrainAction } from './terrain-actions.js'

// Practical state resolution for this bounded search. Preserve contact, momentum,
// mining progress, inventory and terrain edits alongside position.
function searchKey(episode, body) {
  const bin = (value, size) => Math.round(value / size)
  const { blocks, miningTarget, miningTicks, useCooldown } = body.inventory
  return JSON.stringify([
    bin(body.feet.x, .18), bin(body.feet.y, .18), bin(body.velocity.x, .07), bin(body.velocity.y, .1),
    body.contacts.ground, body.horizontalSide, body.jumpTicks, blocks, miningTarget, miningTicks, useCooldown,
    episode.edits(),
  ])
}

class Frontier {
  entries = []

  push(node) {
    const a = this.entries
    let i = a.length
    a.push(node)
    while (i > 0) {
      const parent = (i - 1) >> 1
      if (a[parent].priority <= node.priority) break
      a[i] = a[parent]
      i = parent
    }
    a[i] = node
  }

  pop() {
    const a = this.entries
    const first = a[0]
    const last = a.pop()
    if (!a.length) return first
    let i = 0
    while (2 * i + 1 < a.length) {
      const left = 2 * i + 1
      const right = left + 1
      const child = right < a.length && a[right].priority < a[left].priority ? right : left
      if (a[child].priority >= last.priority) break
      a[i] = a[child]
      i = child
    }
    a[i] = last
    return first
  }
}

function ancestors(node) {
  const actions = []
  while (node.parent) {
    actions.push(node.action)
    node = node.parent
  }
  return actions.reverse()
}

/** Search cloned bodies for training demonstrations. The learned controller does
 * not receive the world, search state, or endpoint coordinate as policy inputs. */
export function searchTerrain(start, layout, { expansions = 3200, maxTicks = 1200, skills, progressWeight = 6 } = {}) {
  const rootBody = start.body()
  const goal = layout.width - layout.end + .3
  const enabled = TERRAIN_ACTIONS.flatMap(({ skill }, index) => !skills || skills.includes(skill) ? [index] : [])
  const frontier = new Frontier()
  const root = { episode: start, priority: 0 }
  frontier.push(root)
  const visited = new Map([[searchKey(start, rootBody), rootBody.tick]])
  let furthest = root
  let furthestX = rootBody.feet.x
  let attempted = 0
  let physicsTicks = 0
  for (let parent; attempted < expansions && (parent = frontier.pop());) {
    const from = parent.episode.body()
    let winner = null
    for (const action of enabled) {
      if (attempted === expansions) break
      const episode = parent.episode.fork()
      const { body, status } = stepTerrainAction(episode, action, maxTicks)
      attempted++
      physicsTicks += body.tick - from.tick
      const node = { episode, action, parent }
      if (status === 'reached_endpoint') {
        if (!winner || body.tick < winner.body.tick) winner = { node, body }
        continue
      }
      if (status || body.tick >= maxTicks) continue
      const key = searchKey(episode, body)
      if (visited.get(key) <= body.tick) continue
      visited.set(key, body.tick)
      if (body.feet.x > furthestX) {
        furthest = node
        furthestX = body.feet.x
      }
      const relativeHeight = body.feet.y - layout.floor
      const heightPenalty = Math.max(-4, Math.min(6, -relativeHeight)) * 8
      node.priority = (body.tick - rootBody.tick) * .4 + Math.max(0, goal - body.feet.x) * progressWeight + heightPenalty
      frontier.push(node)
    }
    if (winner) return { status: 'reached_endpoint', actions: ancestors(winner.node), attempted, physicsTicks,
      tick: winner.body.tick, x: winner.body.feet.x }
  }
  return { status: attempted >= expansions ? 'expansion_budget' : 'frontier_exhausted',
    actions: ancestors(furthest), attempted, physicsTicks, tick: furthest.episode.body().tick, x: furthestX }
}
