import { EYE_RANGE, TERRAIN_RANGE } from './perception.js'
import { SKILLS } from './skill-library.js'

export const MATERIAL_CHANNELS = Object.freeze(['rock', 'soil', 'wood', 'ice'])
const category = { stone: 'rock', obsidian: 'rock', bedrock: 'rock', dirt: 'soil', oak_planks: 'wood', ice: 'ice' }
const clamp = (value, low = -1, high = 1) => Math.max(low, Math.min(high, value))
const materialBits = (material, vocabulary) => vocabulary.map(name => Number(name === (category[material] ?? material)))
const orientation = face => face === 'top' || face === 'bottom' ? [1, 0] : [0, 1]
const distance = (a, b) => Math.hypot(b.x - a.x, b.y - a.y)

function shareObservedFace(a, b) {
  if (!a.hit.face || a.hit.face !== b.hit.face || a.hit.material !== b.hit.material) return false
  const [x] = orientation(a.hit.face)
  return x ? a.hit.y === b.hit.y && Math.abs(a.hit.x - b.hit.x) <= 1 :
    a.hit.x === b.hit.x && Math.abs(a.hit.y - b.hit.y) <= 1
}

/** Groups consecutive observed coplanar faces. Unknown gaps cannot become observed connections. */
export function spatialGraph(frame) {
  const groups = []
  for (const [index, ray] of frame.eyeRays.entries()) {
    if (!ray.valid || !ray.hit) continue
    const last = groups.at(-1)
    if (last && last.indices.at(-1) + 1 === index && shareObservedFace(last.rays.at(-1), ray)) {
      last.indices.push(index)
      last.rays.push(ray)
    } else groups.push({ indices: [index], rays: [ray] })
  }
  const nodes = groups.slice(0, 7).map(({ indices, rays }, id) => {
    const { end: first, hit } = rays[0]
    const last = rays.at(-1).end
    const length = distance(first, last)
    return {
      id, supportingRays: indices, first, last,
      center: { x: (first.x + last.x) / 2, y: (first.y + last.y) / 2 },
      length, orientation: length > 1e-6 ? orientation(hit.face) : null,
      material: hit.material, confidence: Math.min(1, rays.length / 3),
    }
  })
  const pairs = []
  for (const [index, a] of nodes.entries()) {
    for (const b of nodes.slice(index + 1)) {
      const adjacentRays = a.supportingRays.at(-1) + 1 === b.supportingRays[0]
      const separation = Math.min(...[a.first, a.last].flatMap(p => [b.first, b.last].map(q => distance(p, q))))
      const connectivity = adjacentRays && separation < 1e-6 ? 'observed' :
        adjacentRays && separation <= 0.5 ? 'inferred' : 'unknown'
      pairs.push({ from: a.id, to: b.id, connectivity, dx: b.center.x - a.center.x, dy: b.center.y - a.center.y })
    }
  }
  return { nodes, pairs }
}

/** The raw and graph pathways share exactly the same terrain and proprioception tail. */
export function encodePerception(frame, { graph = false, materials = MATERIAL_CHANNELS, skills = SKILLS } = {}) {
  const p = frame.proprioception
  const rayFeatures = (ray, scalar) => [
    ray.valid ? scalar : 0, Number(Boolean(ray.hit)), Number(ray.valid), ...materialBits(ray.hit?.material, materials),
  ]
  const vision = frame.eyeRays.flatMap(ray => rayFeatures(ray, clamp(ray.distance / EYE_RANGE, 0, 1)))
  const terrain = frame.terrainRays.flatMap(ray => rayFeatures(ray,
    ray.hit ? clamp((ray.end.y - p.feet.y) / TERRAIN_RANGE) : 0))
  const pitch = (p.pitch ?? 0) * Math.PI / 180
  const active = p.motor?.skill ?? 'idle'
  const proprioception = [
    clamp(p.velocity.x), clamp(p.velocity.y), Math.sin(pitch), Math.cos(pitch), clamp((p.pitchDelta ?? 0) / 180),
    Number(p.contacts.ground), Number(p.horizontalSide === 'right'), Number(p.horizontalSide === 'left'),
    Number(p.contacts.head), Number(p.contacts.ground), clamp(p.fallDistance / 20, 0, 1),
    clamp(p.jumpTicks / 10, 0, 1), Number(p.sprinting), Number(p.posture === 'crouching'),
    ...['forward', 'backward', 'jump', 'sneak', 'attack', 'use'].map(key => Number(Boolean(p.inputs[key]))),
    ...['idle', ...skills].map(skill => Number(skill === active)), clamp((p.motor?.elapsed ?? 0) / 120, 0, 1),
  ]
  const raw = [...vision, ...terrain, ...proprioception]
  if (!graph) return { vision, terrain, proprioception, raw }

  const geometry = spatialGraph(frame)
  const padding = 8 + materials.length
  const nodeFeatures = Array.from({ length: 7 }, (_, index) => {
    const node = geometry.nodes[index]
    if (!node) return Array(padding).fill(0)
    return [
      1, clamp((node.center.x - p.eye.x) / EYE_RANGE), clamp((node.center.y - p.eye.y) / EYE_RANGE),
      clamp(node.length / EYE_RANGE, 0, 1), ...(node.orientation ?? [0, 0]),
      Number(Boolean(node.orientation)), node.confidence, ...materialBits(node.material, materials),
    ]
  }).flat()
  const pairFeatures = []
  const byPair = new Map(geometry.pairs.map(pair => [`${pair.from},${pair.to}`, pair]))
  for (let from = 0; from < 7; from++) {
    for (let to = from + 1; to < 7; to++) {
      const pair = byPair.get(`${from},${to}`)
      pairFeatures.push(pair?.connectivity === 'observed' ? 1 : pair?.connectivity === 'inferred' ? 0.5 : 0,
        clamp((pair?.dx ?? 0) / EYE_RANGE), clamp((pair?.dy ?? 0) / EYE_RANGE))
    }
  }
  const graphFeatures = [...nodeFeatures, ...pairFeatures]
  return { vision, terrain, proprioception, raw, geometry, graphFeatures,
    graphed: [...graphFeatures, ...terrain, ...proprioception] }
}
