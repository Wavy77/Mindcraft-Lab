import { integer, layoutConfig, MATERIALS } from './world.js'

export const GENERATOR_VERSION = 1
export const SHAPES = ['bump', 'hill', 'wall', 'gap', 'overhang']

function seededRandom(seed) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6D2B79F5) >>> 0
    let value = Math.imul(state ^ (state >>> 15), state | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

function weights(options) {
  const entries = Object.entries(options ?? { stone: 3, dirt: 2, oak_planks: 1 }).filter(([, weight]) => weight !== 0)
  if (entries.length === 0 || entries.some(([name, weight]) =>
    !Object.hasOwn(MATERIALS, name) || name === 'air' || !Number.isFinite(weight) || weight < 0)) {
    throw new RangeError('Provide positive weights for known solid materials')
  }
  const total = entries.reduce((sum, [, weight]) => sum + weight, 0)
  if (!Number.isFinite(total)) throw new RangeError('Material weights must have a finite sum')
  return entries.sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
}

/** Stamps geometry only. Presets, seed, difficulty and reachability stay outside body observations. */
export function generateChallenge(layout, options = {}) {
  const { width, height, start, end, floor } = layoutConfig(layout)
  const seed = integer(options.seed ?? 42, 'Seed', 0, 0xffffffff)
  const random = seededRandom(seed)
  const pick = (min, max) => min + Math.floor(random() * (max - min + 1))
  const mode = options.mode ?? 'isolated'
  const shape = options.shape ?? 'any'
  const difficulty = integer(options.difficulty ?? 1, 'Difficulty', 1, 5)
  const density = options.density ?? 0.35
  if (!Number.isFinite(density) || density < 0 || density > 1) throw new RangeError('Density must be from 0 to 1')
  if (!['flat', 'isolated', 'mixed', 'impossible'].includes(mode)) throw new RangeError('Unknown generator mode')
  if (!['any', ...SHAPES].includes(shape)) throw new RangeError('Unknown challenge shape')
  const challengeWidth = width - start - end
  const maxHeight = integer(options.maxHeight ?? Math.min(height - floor, difficulty + 1), 'Max feature height', 1, height - floor)
  const maxWidth = integer(options.maxWidth ?? Math.min(challengeWidth, 3 + difficulty), 'Max feature width', 1, challengeWidth)
  const maxDepth = integer(options.maxDepth ?? Math.min(floor, difficulty + 1), 'Max gap depth', 1, floor)
  const spacing = integer(options.spacing ?? Math.min(challengeWidth, Math.max(0, 4 - difficulty)), 'Feature spacing', 0, challengeWidth)
  const clearance = integer(options.clearance ?? Math.min(height - floor - 1, 2), 'Overhang clearance', 0, height - floor - 1)
  const materials = weights(options.materials)
  const settings = { seed, mode, shape, difficulty, density, maxHeight, maxWidth, maxDepth, spacing, clearance,
    materials: Object.fromEntries(materials) }
  const chooseMaterial = () => {
    let draw = random() * materials.reduce((sum, [, weight]) => sum + weight, 0)
    return materials.find(([, weight]) => (draw -= weight) < 0)?.[0] ?? materials.at(-1)[0]
  }
  const cells = new Map()
  const put = (x, y, material) => cells.set(y * width + x, [x, y, material])
  const fill = (x, fromY, toY, material) => {
    for (let y = fromY; y < toY; y++) put(x, y, material)
  }
  if (mode === 'impossible') {
    fill(pick(start, width - end - 1), 0, height, 'bedrock')
  } else if (mode !== 'flat' && density > 0) {
    const count = mode === 'isolated' ? 1 : Math.max(1, Math.min(2 * difficulty,
      Math.round(challengeWidth * density / (1 + maxWidth / 2 + spacing))))
    const spans = []
    for (let index = 0; index < count; index++) {
      const kind = shape === 'any' ? SHAPES[pick(0, SHAPES.length - 1)] : shape
      const minimum = kind === 'hill' && maxWidth >= 3 ? 3 : 1
      const span = pick(minimum, maxWidth)
      const spots = []
      for (let x = start; x + span <= width - end; x++) {
        if (spans.every(([left, right]) => x + span <= left - spacing || x >= right + spacing)) spots.push(x)
      }
      if (!spots.length) continue
      const x = spots[pick(0, spots.length - 1)]
      spans.push([x, x + span])
      const solid = chooseMaterial()
      const rise = kind === 'bump' ? pick(1, Math.min(2, maxHeight)) :
        kind === 'wall' ? pick(Math.min(2, maxHeight), maxHeight) : pick(1, maxHeight)
      const depth = pick(1, maxDepth)
      for (let offset = 0; offset < span; offset++) {
        const col = x + offset
        if (kind === 'gap') {
          fill(col, floor - depth, floor, 'air')
          continue
        }
        if (kind === 'overhang') {
          // High difficulty permits an extra raised lip under the roof.
          const lip = mode === 'mixed' && difficulty >= 4 && clearance >= 2 && offset === 0
          if (lip) put(col, floor, solid)
          fill(col, floor + clearance, Math.min(height, floor + clearance + rise), solid)
          continue
        }
        const elevation = kind === 'hill' ? Math.min(rise, 1 + offset, span - offset) : rise
        fill(col, floor, floor + elevation, solid)
      }
    }
  }
  return {
    version: GENERATOR_VERSION, settings,
    intent: mode === 'impossible' ? 'intentionally_impossible' : 'potentially_traversable',
    cells: [...cells.entries()].sort(([a], [b]) => a - b).map(([, cell]) => cell),
  }
}
