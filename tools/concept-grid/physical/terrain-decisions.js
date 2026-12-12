const LOOKAHEAD = 6
const CHANGE = 0.75
const PERSIST = 2
const REARM = 3

export function terrainWatch(body) {
  return { floor: body.feet.y, pending: null, samples: 0, active: null, clear: 0, crossedUnsupported: false }
}

function sameEdge(a, b) {
  return a && b && a.kind === b.kind && Math.abs(a.column - b.column) <= 1
}

/** Observe shape in the ground frame. World columns only debounce the same edge;
 * the policy receives local rays and body features, never these identifiers. */
export function watchTerrain(watch, rays, body, wasGrounded, allowLookahead = true) {
  const grounded = body.contacts.ground
  const reference = grounded ? body.feet.y : watch.floor
  const underneath = rays.find(ray => ray.offset === 0)
  if (!grounded && underneath.valid && (!underneath.hit || underneath.end.y < reference - CHANGE)) {
    watch.crossedUnsupported = true
  }
  const landed = grounded && !wasGrounded && (watch.crossedUnsupported || Math.abs(body.feet.y - watch.floor) >= CHANGE)
  if (grounded) {
    watch.floor = body.feet.y
    watch.crossedUnsupported = false
  }

  let edge = null
  for (const ray of rays) {
    if (ray.offset <= 0 || ray.offset > LOOKAHEAD || !ray.valid) continue
    const delta = ray.end.y - reference
    if (ray.hit && Math.abs(delta) < CHANGE) continue
    edge = { kind: !ray.hit || delta < 0 ? 'gap_ahead' : 'step_ahead', column: Math.floor(ray.origin.x), offset: ray.offset }
    break
  }
  watch.clear = edge ? 0 : watch.clear + 1
  if (watch.clear >= REARM) watch.active = null
  watch.samples = edge ? (sameEdge(watch.pending, edge) ? watch.samples + 1 : 1) : 0
  watch.pending = edge
  if (landed) {
    // The landing already gives the policy a decision with the visible obstacle.
    if (edge) watch.active = edge
    return { kind: 'support_returned' }
  }
  if (allowLookahead && grounded && watch.samples >= PERSIST && !sameEdge(watch.active, edge)) {
    watch.active = edge
    return edge
  }
  return null
}
