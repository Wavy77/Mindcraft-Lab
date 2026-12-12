export const EYE_COUNT = 7
export const EYE_RANGE = 32
export const TERRAIN_COUNT = 15
export const TERRAIN_RANGE = 12
export const VERTICAL_FOV = 90

/** First hit through the full-cube voxel slice. Coordinates are sampled surfaces. */
export function castRay(world, origin, dx, dy, range) {
  let x = Math.floor(origin.x)
  let y = Math.floor(origin.y)
  const stepX = Math.sign(dx)
  const stepY = Math.sign(dy)
  const strideX = dx === 0 ? Infinity : Math.abs(1 / dx)
  const strideY = dy === 0 ? Infinity : Math.abs(1 / dy)
  let nextX = dx === 0 ? Infinity : (x + (dx > 0 ? 1 : 0) - origin.x) / dx
  let nextY = dy === 0 ? Infinity : (y + (dy > 0 ? 1 : 0) - origin.y) / dy
  let distance = 0
  let face = null
  const sample = (type, hit = null) => ({
    origin, direction: { x: dx, y: dy }, type, valid: type !== 'unavailable', hit, distance,
    end: { x: origin.x + dx * distance, y: origin.y + dy * distance },
  })
  while (distance <= range) {
    const material = world.materialAt(x, y)
    if (material == null) return sample('unavailable')
    if (material !== 'air') return sample('block', { x, y, material, face })
    if (Math.abs(nextX - nextY) < 1e-10) {
      // A corner touch has no face area. Move directly into the diagonal cell.
      distance = nextX
      x += stepX
      y += stepY
      nextX += strideX
      nextY += strideY
      face = null
    } else if (nextX < nextY) {
      distance = nextX
      x += stepX
      nextX += strideX
      face = stepX > 0 ? 'left' : 'right'
    } else {
      distance = nextY
      y += stepY
      nextY += strideY
      face = stepY > 0 ? 'bottom' : 'top'
    }
  }
  distance = range
  return sample('miss')
}

export function lookRay(world, eye, pitch, range) {
  const angle = -pitch * Math.PI / 180
  return castRay(world, eye, Math.cos(angle), Math.sin(angle), range)
}

export function terrainRays(world, feet) {
  return Array.from({ length: TERRAIN_COUNT }, (_, index) => {
    const offset = -1 + index * 0.5
    return { offset, ...castRay(world, { x: feet.x + offset, y: feet.y + 3 }, 0, -1, TERRAIN_RANGE) }
  })
}

export function observe(world, body) {
  const pitch = (body.pitch ?? 0) * Math.PI / 180
  const tangent = Math.tan(VERTICAL_FOV * Math.PI / 360)
  const eyeRays = Array.from({ length: EYE_COUNT }, (_, index) => {
    // Center column of ViewRayGrid: frustum cell centers, not equally spaced angles.
    const angle = Math.atan((1 - 2 * (index + 0.5) / EYE_COUNT) * tangent) - pitch
    return castRay(world, body.eye, Math.cos(angle), Math.sin(angle), EYE_RANGE)
  })
  return {
    schema: 'andy_physical_grid_observation_v2', sourceTick: body.tick, heading: 'right',
    eyeRays, terrainRays: terrainRays(world, body.feet), proprioception: body,
  }
}
