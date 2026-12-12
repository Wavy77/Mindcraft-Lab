import minecraftData from 'minecraft-data'
import prismarineBlock from 'prismarine-block'

export const MINECRAFT_VERSION = '1.21.11'
export const data = minecraftData(MINECRAFT_VERSION)
const Block = prismarineBlock(MINECRAFT_VERSION)

// Full-cube materials for the first dry-land experiment.
export const MATERIALS = Object.freeze(Object.fromEntries([
  ['air', null], ['stone', 0.6], ['dirt', 0.6], ['oak_planks', 0.6],
  ['ice', 0.98], ['obsidian', 0.6], ['bedrock', 0.6],
].map(([name, slipperiness]) => {
  const block = Block.fromStateId(data.blocksByName[name].defaultState, 0)
  return [name, Object.freeze({
    stateId: block.stateId, slipperiness, hardness: block.hardness,
    breakable: block.diggable, shapes: Object.freeze(block.shapes.map(shape => Object.freeze([...shape]))),
  })]
})))

export function integer(value, name, min, max) {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new RangeError(`${name} must be an integer from ${min} to ${max}`)
  }
  return value
}

export function layoutConfig(options = {}) {
  const width = integer(options.width ?? 64, 'Grid width', 10, 192)
  const height = integer(options.height ?? 24, 'Grid height', 6, 64)
  const start = integer(options.start ?? 12, 'Start columns', 2, width - 4)
  const end = integer(options.end ?? 12, 'Endpoint columns', 2, width - start - 2)
  const floor = integer(options.floor ?? 8, 'Floor elevation', 1, height - 3)
  return { width, height, start, end, floor }
}

// Only the episode builder defines the fixed flats and boundary. A challenge is sparse cell edits.
export function createWorld(options = {}, cells = []) {
  const config = Object.freeze(layoutConfig(options))
  const { width, height, start, end, floor } = config
  const grid = Array.from({ length: height }, (_, y) => Array(width).fill(y < floor ? 'stone' : 'air'))
  for (const cell of cells) {
    if (!Array.isArray(cell) || cell.length !== 3) throw new TypeError('Each cell must be [x, y, material]')
    const [x, y, material] = cell
    integer(x, 'Challenge x', start, width - end - 1)
    integer(y, 'Challenge y', 0, height - 1)
    if (!Object.hasOwn(MATERIALS, material)) throw new RangeError(`Unknown material: ${material}`)
    grid[y][x] = material
  }
  const rows = Object.freeze(grid.map(row => Object.freeze(row)))
  return createWorldView(config, rows)
}

/** A branch overlays only its own edits on the immutable episode map. */
function createWorldView(config, rows, edits = new Map()) {
  const { width, height, start, end } = config
  const inside = (x, y) => x >= 0 && x < width && y >= 0 && y < height
  const materialAt = (x, y) => x < 0 || x >= width || y >= height ? 'bedrock' :
    y < 0 ? 'air' : edits.get(y * width + x) ?? rows[y][x]
  const editable = (x, y) => inside(x, y) && x >= start && x < width - end
  function intersects(box) {
    for (let y = Math.floor(box.bottom + 1e-8); y < box.top - 1e-8; y++) {
      for (let x = Math.floor(box.left + 1e-8); x < box.right - 1e-8; x++) {
        if (materialAt(x, y) !== 'air') return true
      }
    }
    return false
  }
  function getBlock(position) {
    const blockPosition = position.floored()
    // Lateral travel is locked, and the block slice is extruded along z.
    const block = Block.fromStateId(MATERIALS[materialAt(blockPosition.x, blockPosition.y)].stateId, 0)
    block.position = blockPosition
    return block
  }
  return Object.freeze({
    config, rows, materialAt, getBlock, intersects, editable,
    setCell(x, y, material) {
      if (!editable(x, y) || !Object.hasOwn(MATERIALS, material)) return false
      const key = y * width + x
      if (rows[y][x] === material) edits.delete(key)
      else edits.set(key, material)
      return true
    },
    edits: () => [...edits.entries()].sort(([a], [b]) => a - b)
      .map(([index, material]) => [index % width, Math.floor(index / width), material]),
    restoreEdits(cells) {
      edits.clear()
      for (const cell of cells) this.setCell(...cell)
    },
    fork: () => createWorldView(config, rows, new Map(edits)),
  })
}
