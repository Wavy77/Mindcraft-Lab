import { randomBytes } from 'node:crypto'
import { createWorld, integer, MATERIALS } from './world.js'
import { ENGINE, motorInputs } from './physics.js'
import { generateChallenge } from './challenge-terrain.js'
import { createEpisode } from './episode.js'
import { diffuse } from './diffuser.js'
import { diffuseAtTerrainNodes } from './terrain-diffuser.js'
import { traverseTerrain } from './terrain-traversal.js'
export { createEpisode } from './episode.js'

export function buildEpisode({ layout, generation, cells } = {}) {
  if (cells !== undefined && !Array.isArray(cells)) throw new TypeError('Manual cells must be an array')
  const challenge = cells === undefined ? generateChallenge(layout, {
    ...generation, seed: generation?.seed ?? randomBytes(4).readUInt32LE(),
  }) :
    { version: null, settings: null, intent: 'manual_unverified', cells }
  const world = createWorld(layout, challenge.cells)
  return { world, challenge }
}

export function inputSequence(segments) {
  if (!Array.isArray(segments) || segments.length > 1200) throw new RangeError('Provide at most 1,200 input segments')
  let count = 0
  for (const segment of segments) {
    if (segment === null || typeof segment !== 'object' || !Object.hasOwn(segment, 'ticks')) {
      throw new TypeError('Each input segment requires a tick count')
    }
    count += integer(segment.ticks, 'Segment ticks', 1, 1200)
    if (count > 1200) throw new RangeError('An input sequence may contain at most 1,200 ticks')
  }
  return segments.flatMap(({ ticks, ...inputs }) => Array(ticks).fill(motorInputs(inputs)))
}

/** Replay is a debugger/test fixture. Neither the world nor a diffuser chooses controls here. */
export function replay(spec = {}, checkpoints) {
  const { world, challenge } = buildEpisode(spec)
  const controls = inputSequence(spec.inputs ?? [])
  const alternative = spec.branch ? inputSequence(spec.branch.inputs ?? []) : []
  const forkTick = spec.branch ? integer(spec.branch.tick, 'Fork tick', 0, controls.length) : null
  const episode = createEpisode(world)
  const frames = [episode.frame()]
  checkpoints?.main.push(episode.snapshot())
  let forked = forkTick === 0 ? episode.fork() : null
  for (const input of controls) {
    if (frames.at(-1).status) break
    const sample = episode.step(input)
    frames.push(sample)
    checkpoints?.main.push(episode.snapshot())
    if (sample.observation.sourceTick === forkTick) forked = episode.fork()
  }
  if (forkTick !== null && !forked) throw new RangeError('Fork tick is after the recorded run ended')
  const branch = forked ? [forked.frame()] : []
  if (forked) checkpoints?.branch.push(forked.snapshot())
  for (const input of alternative) {
    if (branch.at(-1).status) break
    branch.push(forked.step(input))
    checkpoints?.branch.push(forked.snapshot())
  }
  return {
    schema: 'andy_physical_grid_replay_v1', engine: ENGINE,
    layout: world.config, challenge, rows: world.rows, materials: MATERIALS,
    inputs: spec.inputs ?? [], branchSpec: spec.branch ?? null,
    status: frames.at(-1).status ?? 'input_sequence_ended',
    branchStatus: branch.length ? branch.at(-1).status ?? 'input_sequence_ended' : null,
    frames, branch,
  }
}

export function runDiffuser(spec = {}, checkpoints) {
  const { world, challenge } = buildEpisode(spec)
  const options = spec.diffuser ?? {}
  if (![undefined, 'tick-window', 'terrain-nodes'].includes(options.decisions)) throw new RangeError('Choose a decision mode')
  const result = options.decisions === 'terrain-nodes' ? diffuseAtTerrainNodes(world, options, { checkpoints: checkpoints?.main }) :
    diffuse(world, options, checkpoints?.main)
  return {
    schema: 'andy_physical_diffuser_replay_v1', engine: ENGINE,
    layout: world.config, challenge, rows: world.rows, materials: MATERIALS,
    diffuser: spec.diffuser ?? {},
    ...result, branch: [],
  }
}

export function runTerrainEpisode(spec, policy, checkpoints) {
  const { world, challenge } = buildEpisode(spec)
  return {
    schema: 'andy_physical_terrain_replay_v1', engine: ENGINE,
    layout: world.config, challenge, rows: world.rows, materials: MATERIALS,
    ...traverseTerrain(world, policy, spec.terrainPolicy, checkpoints?.main), branch: [],
  }
}
