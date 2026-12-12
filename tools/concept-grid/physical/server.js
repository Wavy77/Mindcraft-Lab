import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { replay, runDiffuser, runTerrainEpisode } from './simulation.js'
import { runManualMotor } from './manual-motor.js'
import { terrainMotorPolicy } from './terrain-policy.js'

const port = Number(process.env.PHYSICAL_GRID_PORT ?? 8774)
const traces = new Map()
let terrainPolicy
function retain(trace) {
  const id = randomUUID()
  traces.set(id, trace)
  if (traces.size > 12) traces.delete(traces.keys().next().value)
  return id
}
const assets = new Map([
  ['/', ['index.html', 'text/html']],
  ['/app.js', ['app.js', 'text/javascript']],
  ['/style.css', ['style.css', 'text/css']],
  ['/processor.js', ['../processor.js', 'text/javascript']],
  ['/perception.js', ['../perception.js', 'text/javascript']],
  ['/skill-library.js', ['../skill-library.js', 'text/javascript']],
  ['/inspector.js', ['inspector.js', 'text/javascript']],
  ['/learning-view.js', ['learning-view.js', 'text/javascript']],
])

function respond(response, status, type, body) {
  response.writeHead(status, {
    'Content-Type': type + '; charset=utf-8', 'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  })
  response.end(body)
}

const json = (response, status, value) => respond(response, status, 'application/json', JSON.stringify(value))

createServer(async (request, response) => {
  const path = request.url?.split('?')[0]
  if (request.method === 'GET' && path === '/api/terrain-node-model') {
    try {
      return respond(response, 200, 'application/json', await readFile(new URL('./terrain-node-model.json', import.meta.url)))
    } catch (error) {
      if (error.code === 'ENOENT') return json(response, 404, { error: 'No trained terrain-node policy is available' })
      console.error(error)
      return json(response, 500, { error: 'Could not load the terrain-node policy' })
    }
  }
  if (request.method === 'GET' && assets.has(path)) {
    const [file, type] = assets.get(path)
    return respond(response, 200, type, await readFile(new URL('./public/' + file, import.meta.url)))
  }
  if (request.method !== 'POST' || !['/api/replay', '/api/diffuse', '/api/motor', '/api/terrain-policy'].includes(path)) {
    return json(response, 404, { error: 'Not found' })
  }
  if (request.headers['content-type'] !== 'application/json') return json(response, 415, { error: 'Expected JSON' })
  try {
    let body = ''
    for await (const chunk of request.setEncoding('utf8')) {
      body += chunk
      if (body.length > 262144) {
        json(response, 413, { error: 'Episode specification is too large' })
        return
      }
    }
    const spec = JSON.parse(body)
    if (!spec || typeof spec !== 'object' || Array.isArray(spec)) throw new TypeError('Provide an episode specification')
    if (path === '/api/motor') {
      const source = traces.get(spec.traceId)
      if (!source) return json(response, 409, { error: 'This replay expired. Run the episode again.' })
      const { trace, ...result } = runManualMotor(source, spec)
      return json(response, 200, { ...result, traceId: retain(trace) })
    }
    const checkpoints = { main: [], branch: [] }
    let result
    if (path === '/api/terrain-policy') {
      terrainPolicy ??= terrainMotorPolicy(JSON.parse(await readFile(new URL('./terrain-model.json', import.meta.url), 'utf8')))
      result = runTerrainEpisode(spec, terrainPolicy, checkpoints)
    } else {
      result = path === '/api/diffuse' ? runDiffuser(spec, checkpoints) : replay(spec, checkpoints)
    }
    const traceId = retain({ layout: result.layout, challenge: result.challenge, checkpoints })
    return json(response, 200, { ...result, traceId })
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof RangeError || error instanceof TypeError) {
      return json(response, 400, { error: error.message })
    }
    console.error(error)
    return json(response, 500, { error: 'Simulation failed' })
  }
}).listen(port, '127.0.0.1', () => console.log(`Physical Diffuser at http://127.0.0.1:${port}`))
