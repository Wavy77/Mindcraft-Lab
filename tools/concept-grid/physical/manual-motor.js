import { createEpisode } from './episode.js'
import { SKILLS } from './skill-library.js'
import { createWorld, integer } from './world.js'

const holdTicks = { WALK: 24, RUN: 24, JUMP: 12, TUNNEL: 42, TOWER: 28 }

/** Continue a recorded body, including its momentum, inventory, and world edits. */
export function runManualMotor(trace, { body, tick, skill }) {
  if (!SKILLS.includes(skill)) throw new RangeError('Unknown motor skill')
  if (body !== 'main' && body !== 'branch') throw new RangeError('Unknown replay body')
  integer(tick, 'Source tick', 0, 2399)
  const { layout, challenge, checkpoints } = trace
  const history = body === 'branch' ? checkpoints.branch : checkpoints.main
  const firstTick = history[0]?.body.tick
  const checkpoint = history[tick - firstTick]
  if (!checkpoint) throw new RangeError('The selected body has no frame at this tick')
  const episode = createEpisode(createWorld(layout, challenge.cells))
  const initial = episode.restore(checkpoint)
  if (initial.status) throw new RangeError('Choose a tick before the episode ended')

  episode.begin(skill, { ticks: holdTicks[skill] })
  const prefix = body === 'branch' ? checkpoints.main.slice(0, firstTick).concat(history.slice(0, tick - firstTick + 1)) :
    checkpoints.main.slice(0, tick + 1)
  const frames = []
  let frame
  do {
    frame = episode.step()
    frames.push(frame)
    prefix.push(episode.snapshot())
  } while (!frame.status && !frame.observation.proprioception.motor.done && frame.observation.sourceTick < 2400)
  const motor = frame.observation.proprioception.motor
  return {
    frames, status: frame.status ?? motor.reason ?? 'trace_tick_limit', startedAt: tick,
    trace: { layout, challenge, checkpoints: { main: prefix, branch: [] } },
  }
}
