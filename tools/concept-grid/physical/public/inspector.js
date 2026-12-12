import { encodePerception, MATERIAL_CHANNELS } from './processor.js'

const $ = id => document.getElementById(id)
const point = p => `(${p.x.toFixed(2)}, ${p.y.toFixed(2)})`
const format = (_, value) => typeof value === 'number' ? Number(value.toFixed(4)) : value

export function geometryFor(frame) {
  if (!frame || !$('perception-inspector').open || !$('graph-processor').checked) return null
  return encodePerception(frame, { graph: true })
}

export function inspectPerception(frame, processed) {
  if (!$('perception-inspector').open) return
  const output = $('sensor-data')
  if (!frame) {
    output.textContent = 'This body has no sample at the current tick.'
    return
  }
  const body = frame.proprioception
  const heading = `Source tick ${frame.sourceTick} · ${body.motor?.skill ?? 'idle'} · pitch ${body.pitch.toFixed(1)}°\n`
  if ($('sensor-mode').value === 'attempt') {
    output.textContent = heading + JSON.stringify({ motor: body.motor, inputs: body.inputs }, format, 2)
    return
  }
  if ($('sensor-mode').value === 'vectors') {
    const encoded = processed ?? encodePerception(frame)
    const lines = [
      `Material channels: ${MATERIAL_CHANNELS.join(', ')}`,
      `Vision (${encoded.vision.length})  ${JSON.stringify(encoded.vision, format)}`,
      `Terrain (${encoded.terrain.length})  ${JSON.stringify(encoded.terrain, format)}`,
      `Proprioception (${encoded.proprioception.length})  ${JSON.stringify(encoded.proprioception, format)}`,
      `Raw (${encoded.raw.length})  ${JSON.stringify(encoded.raw, format)}`,
    ]
    if (encoded.graphed) lines.push(`Graphed (${encoded.graphed.length})  ${JSON.stringify(encoded.graphed, format)}`)
    output.textContent = heading + lines.join('\n\n')
    return
  }
  if ($('sensor-mode').value === 'graph') {
    if (!processed) output.textContent = heading + 'Enable the graph processor to inspect geometric features.'
    else {
      const { geometry, graphFeatures } = processed
      output.textContent = heading + `${geometry.nodes.length} nodes · ${geometry.pairs.length} pairs · ${graphFeatures.length} graph features\n\n` +
        JSON.stringify(geometry, format, 2)
    }
    return
  }
  const lines = rays => rays.map((ray, i) => {
    const hit = ray.hit ? `${ray.hit.material} ${point(ray.end)} face=${ray.hit.face ?? 'corner'}` : '—'
    return `${i + 1}. ${ray.type} · valid=${ray.valid} · ${ray.distance.toFixed(2)} blocks · direction ${point(ray.direction)} · ${hit}`
  }).join('\n')
  output.textContent = heading + `Eye rays (${frame.eyeRays.length})\n${lines(frame.eyeRays)}\n\n` +
    `Terrain rays (${frame.terrainRays.length})\n${lines(frame.terrainRays)}\n\nProprioception\n${JSON.stringify(body, format, 2)}`
}
