import { geometryFor, inspectPerception } from './inspector.js'
import { SKILLS } from './skill-library.js'
import { learningOptions, loadLearning, saveLearning, showCheckpoint } from './learning-view.js'

const $ = id => document.getElementById(id)
const canvas = $('world')
const ctx = canvas.getContext('2d')
const colors = { stone: '#596878', dirt: '#916846', oak_planks: '#b78e56', ice: '#a2d8ef', obsidian: '#76688f', bedrock: '#393b4e' }
let replay
let tick = 0
let timer
let background
let diffuseSpec
let busy = false
const seenLayouts = new Set()
const canDrawSeed = () => ['isolated', 'mixed', 'impossible'].includes($('mode').value)

function resize() {
  const ratio = Math.min(2, window.devicePixelRatio || 1)
  canvas.width = Math.round(canvas.clientWidth * ratio)
  canvas.height = Math.round(canvas.clientHeight * ratio)
  background = null
  draw()
}

function scaleFor(layout) {
  const { width, height } = layout
  const unit = Math.min(canvas.width / (width + 1), canvas.height / (height + 1))
  const left = (canvas.width - width * unit) / 2
  const base = (canvas.height + height * unit) / 2
  return { unit, x: x => left + x * unit, y: y => base - y * unit }
}

function staticLayer(scale) {
  const layer = document.createElement('canvas')
  layer.width = canvas.width
  layer.height = canvas.height
  const paint = layer.getContext('2d')
  const { x, y, unit } = scale
  const { width, height, start, end } = replay.layout
  for (const [left, right, color] of [[0, start, '#1b2a36'], [start, width - end, '#322a25'], [width - end, width, '#1d342f']]) {
    paint.fillStyle = color
    paint.fillRect(x(left), y(height), (right - left) * unit, height * unit)
  }
  for (const [row, cells] of replay.rows.entries()) {
    for (const [col, material] of cells.entries()) {
      if (material === 'air') continue
      paint.fillStyle = colors[material]
      paint.fillRect(x(col), y(row + 1), unit, unit)
    }
  }
  paint.beginPath()
  for (let col = 0; col <= width; col++) {
    paint.moveTo(x(col), y(0))
    paint.lineTo(x(col), y(height))
  }
  for (let row = 0; row <= height; row++) {
    paint.moveTo(x(0), y(row))
    paint.lineTo(x(width), y(row))
  }
  paint.lineWidth = Math.min(1, unit / 8)
  paint.strokeStyle = '#0c151870'
  paint.stroke()
  return layer
}

function line(scale, points, color, width = 1) {
  if (!points.length) return
  ctx.beginPath()
  ctx.moveTo(scale.x(points[0].x), scale.y(points[0].y))
  for (const point of points.slice(1)) ctx.lineTo(scale.x(point.x), scale.y(point.y))
  ctx.strokeStyle = color
  ctx.lineWidth = width
  ctx.stroke()
}

function drawBody(scale, body, color) {
  const { x, y, unit } = scale
  const { box, feet, eye, velocity } = body
  ctx.fillStyle = color + '38'
  ctx.fillRect(x(box.left), y(box.top), (box.right - box.left) * unit, (box.top - box.bottom) * unit)
  ctx.strokeStyle = color
  ctx.lineWidth = 2
  ctx.strokeRect(x(box.left), y(box.top), (box.right - box.left) * unit, (box.top - box.bottom) * unit)
  ctx.fillStyle = color
  for (const point of [feet, eye]) {
    ctx.beginPath()
    ctx.arc(x(point.x), y(point.y), 2.8, 0, 2 * Math.PI)
    ctx.fill()
  }
  const magnitude = Math.hypot(velocity.x, velocity.y)
  if (magnitude < 0.015) return
  const tip = { x: eye.x + velocity.x * 5, y: eye.y + velocity.y * 5 }
  line(scale, [eye, tip], color, 2)
  const angle = Math.atan2(velocity.y, velocity.x)
  for (const delta of [-0.55, 0.55]) {
    const tail = { x: tip.x - Math.cos(angle + delta) * 0.23, y: tip.y - Math.sin(angle + delta) * 0.23 }
    line(scale, [tip, tail], color, 2)
  }
}

function drawEdits(scale, frames) {
  const { x, y, unit } = scale
  const edits = new Map()
  for (const frame of frames) {
    for (const change of frame.changes ?? []) edits.set(`${change.x},${change.y}`, change)
  }
  for (const change of edits.values()) {
    ctx.fillStyle = change.after === 'air' ? '#322a25' : colors[change.after]
    ctx.fillRect(x(change.x), y(change.y + 1), unit, unit)
    ctx.strokeStyle = '#e7ad62'
    ctx.lineWidth = 1
    ctx.strokeRect(x(change.x), y(change.y + 1), unit, unit)
  }
}

function drawGeometry(scale, geometry) {
  const byId = new Map(geometry.nodes.map(node => [node.id, node]))
  for (const pair of geometry.pairs) {
    if (pair.connectivity !== 'unknown') {
      ctx.setLineDash(pair.connectivity === 'inferred' ? [4, 4] : [])
      line(scale, [byId.get(pair.from).center, byId.get(pair.to).center], '#f0aee0', 1.5)
    }
  }
  ctx.setLineDash([])
  for (const node of geometry.nodes) {
    line(scale, [node.first, node.last], '#f0aee0', 3)
    ctx.fillStyle = '#f0aee0'
    ctx.beginPath()
    ctx.arc(scale.x(node.center.x), scale.y(node.center.y), 3, 0, 2 * Math.PI)
    ctx.fill()
  }
}

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  syncMotorButtons()
  if (!replay) return
  const { frames, branch, layout } = replay
  const selected = frames[Math.min(tick, frames.length - 1)].observation
  const forkTick = branch[0]?.observation.sourceTick
  const forkFrames = forkTick === undefined || tick < forkTick ? [] : branch.slice(0, tick - forkTick + 1)
  const forkView = $('sensor-body').value === 'branch'
  const current = forkView ? forkFrames.at(-1)?.observation : selected
  const scale = scaleFor(layout)
  background ??= staticLayer(scale)
  ctx.drawImage(background, 0, 0)
  const prefix = forkView && forkFrames.length ? frames.slice(0, forkTick + 1) : frames.slice(0, tick + 1)
  drawEdits(scale, forkView ? [...prefix, ...forkFrames] : prefix)
  if (replay.branches && $('show-branches').checked) {
    for (const trail of replay.branches) {
      if (trail.start <= tick) line(scale, trail.trajectory?.slice(0, tick - trail.start) ?? [], '#749aaf48')
    }
  }
  line(scale, frames.slice(0, tick + 1).map(frame => frame.observation.proprioception.feet), '#8fe2d4', 2)
  if (branch.length && tick >= forkTick) {
    const poses = branch.slice(0, tick - forkTick + 1).map(frame => frame.observation.proprioception)
    line(scale, poses.map(pose => pose.feet), '#e7ad62', 2)
    drawBody(scale, poses.at(-1), '#e7ad62')
  }
  if (current && $('eye').checked) {
    for (const ray of current.eyeRays) line(scale, [ray.origin, ray.end], ray.hit ? '#6ddbc47d' : '#6ddbc425')
  }
  if (current && $('terrain').checked) {
    for (const ray of current.terrainRays) line(scale, [ray.origin, ray.end], ray.hit ? '#e5bc828c' : '#e5bc8232', 1.5)
  }
  const processed = geometryFor(current)
  if (processed) drawGeometry(scale, processed.geometry)
  inspectPerception(current, processed)
  const body = selected.proprioception
  const terrainActions = replay.terrainPolicy?.actions
  const terrainAction = terrainActions?.find(action => action.fromTick <= tick && action.toTick > tick) ?? terrainActions?.at(-1)
  if (terrainAction) $('terrain-decision').value = terrainAction.fromTick
  drawBody(scale, body, '#91e8d5')
  $('timeline').value = tick
  $('tick').textContent = `Tick ${tick} · ${(tick / 20).toFixed(2)} s`
  const active = Object.keys(body.inputs).filter(key => body.inputs[key] === true).join(', ') || 'released'
  const contacts = Object.keys(body.contacts).filter(key => body.contacts[key])
    .map(key => key === 'horizontal' && body.horizontalSide ? body.horizontalSide + ' contact' : key)
    .join(', ') || 'airborne'
  const fall = (body.landingDistance || body.fallDistance).toFixed(2)
  $('readout').textContent = `Feet ${body.feet.x.toFixed(2)}, ${body.feet.y.toFixed(2)} · Velocity ${body.velocity.x.toFixed(3)}, ${body.velocity.y.toFixed(3)} blocks/tick · ${contacts} · Fall ${fall} · HP ${body.health}${body.damage ? ' (−' + body.damage + ')' : ''} · Jump timer ${body.jumpTicks} · ${body.motor ? body.motor.skill + ' / ' + body.motor.phase + ' · ' : ''}Inputs ${active}`
}

function pause() {
  clearInterval(timer)
  timer = null
  $('play').textContent = 'Play'
}

function setTick(value) {
  tick = Math.max(0, Math.min(Number($('timeline').max), value))
  draw()
}

function numericFields(ids) {
  return Object.fromEntries(ids.filter(id => $(id).value !== '').map(id => [id, Number($(id).value)]))
}

for (const skill of SKILLS) {
  const label = document.createElement('label')
  const input = document.createElement('input')
  input.type = 'checkbox'
  input.value = skill
  input.checked = true
  label.append(input, skill)
  $('skill-choices').append(label)

  const button = document.createElement('button')
  button.type = 'button'
  button.disabled = true
  button.textContent = skill
  button.onclick = () => invokeMotor(skill)
  $('motor-buttons').append(button)
}

async function submit(spec, useDiffuser, path = useDiffuser ? '/api/diffuse' : '/api/replay') {
  const response = await fetch(path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(spec),
  })
  const data = await response.json()
  if (!response.ok) throw new Error(data.error)
  return data
}

function motorSource() {
  if (!replay) return null
  const body = $('sensor-body').value
  const frames = body === 'branch' ? replay.branch : replay.frames
  const index = tick - (frames[0]?.observation.sourceTick ?? 0)
  const frame = frames[index]
  return frame && { body, index, frame }
}

function syncMotorButtons() {
  const source = motorSource()
  const available = !busy && replay?.traceId && source && !source.frame.status && tick < 2400
  for (const button of $('motor-buttons').children) button.disabled = !available
}

async function invokeMotor(skill) {
  const source = motorSource()
  if (busy || !source || source.frame.status || !replay.traceId) return
  pause()
  busy = true
  syncMotorButtons()
  $('run').disabled = $('new').disabled = $('diffuser-branch').disabled = true
  const output = $('motor-status')
  output.className = ''
  output.textContent = `Running ${skill}…`
  const startedAt = source.frame.observation.sourceTick
  try {
    const result = await submit({ skill, body: source.body, tick: startedAt, traceId: replay.traceId }, false, '/api/motor')
    const prefix = source.body === 'branch' ?
      [...replay.frames.slice(0, replay.branch[0].observation.sourceTick), ...replay.branch.slice(0, source.index + 1)] :
      replay.frames.slice(0, source.index + 1)
    const { layout, challenge, rows, materials, engine } = replay
    const frames = [...prefix, ...result.frames]
    diffuseSpec = null
    loadTrace({
      schema: 'andy_physical_motor_replay_v1', layout, challenge, rows, materials, engine,
      status: result.status, frames, branch: [], traceId: result.traceId,
    })
    output.textContent = `${skill} · tick ${startedAt}–${frames.length - 1} · ${result.status.replaceAll('_', ' ')}`
    setTick(startedAt)
    play()
  } catch (error) {
    output.className = 'error'
    output.textContent = error.message
  } finally {
    busy = false
    $('run').disabled = $('diffuser-branch').disabled = false
    $('new').disabled = !canDrawSeed()
    syncMotorButtons()
  }
}

function loadTrace(data) {
  replay = data
  background = null
  const bodyOptions = $('sensor-body').options
  bodyOptions[1].disabled = data.branch.length === 0
  if (bodyOptions[1].disabled) $('sensor-body').value = 'main'
  $('diffuser-trace').hidden = !data.branches
  const picker = $('diffuser-branch')
  picker.replaceChildren()
  for (const branch of data.branches ?? []) {
    const option = document.createElement('option')
    option.value = branch.id
    option.textContent = `#${branch.id} · ${branch.proposal?.label ?? branch.skill ?? 'start'} · ` +
      `${branch.reason?.kind.replaceAll('_', ' ') ?? branch.state} · tick ${branch.tick}`
    picker.append(option)
  }
  if (data.branches) picker.value = data.inspected
  $('terrain-trace').hidden = !data.terrainPolicy
  const decisions = data.terrainPolicy?.actions ?? []
  $('terrain-decision').replaceChildren(...decisions.map(action => new Option(
    `Tick ${action.fromTick} · ${action.skill} · ${action.source}`, action.fromTick)))
  if (data.terrainPolicy) {
    const assisted = decisions.filter(action => action.source === 'diffuser').length
    const expanded = data.terrainPolicy.expansions
    $('terrain-recovery').textContent = `${decisions.length - assisted} learned · ${assisted} planned` +
      (expanded ? ` · ${expanded} recovery expansions` : '')
  }
  const format = value => value.replaceAll('_', ' ')
  $('status').textContent = format(data.status) + (data.branches ? ` · ${data.expanded} expansions` :
    data.branchStatus ? ' · Branch: ' + format(data.branchStatus) : '')
  loadLearning(data)
  $('timeline').max = Math.max(data.frames.length - 1, data.branch.at(-1)?.observation.sourceTick ?? 0)
  const inspected = data.branches?.[data.inspected]
  setTick(inspected && data.inspected !== data.selected ? inspected.start : 0)
}

async function run({ newSeed = false } = {}) {
  if (busy) return
  busy = true
  syncMotorButtons()
  pause()
  $('run').disabled = $('new').disabled = true
  $('status').className = ''
  $('status').textContent = 'Simulating…'
  $('motor-status').textContent = ''
  try {
    const mode = $('mode').value
    const spec = {
      layout: numericFields(['width', 'height', 'start', 'end', 'floor']),

    }
    if (mode === 'manual') spec.cells = JSON.parse($('cells').value)
    else {
      spec.generation = {
        ...numericFields(['seed', 'difficulty', 'density', 'maxHeight', 'maxWidth', 'maxDepth', 'spacing', 'clearance']),
        mode, shape: $('shape').value, materials: JSON.parse($('materials').value),
      }
      if (newSeed) delete spec.generation.seed
    }
    const runMode = $('run-mode').value
    const useDiffuser = runMode !== 'replay'
    const terrainPolicy = runMode === 'terrain-policy'
    if (useDiffuser) {
      const controls = {
        maxTicks: Number($('max-ticks').value),
        skills: [...$('skill-choices').querySelectorAll('input:checked')].map(input => input.value),
      }
      if (terrainPolicy) spec.terrainPolicy = { ...controls, mode: $('terrain-policy-mode').value }
      else {
        spec.diffuser = { ...controls, budget: Number($('expansions').value) }
        if (runMode === 'hebbian' || runMode === 'terrain-nodes') {
          spec.diffuser.learning = learningOptions()
          if (runMode === 'terrain-nodes') spec.diffuser.decisions = 'terrain-nodes'
        }
      }
    } else {
      spec.inputs = JSON.parse($('inputs').value)
      if ($('fork').value !== '') spec.branch = { tick: Number($('fork').value), inputs: JSON.parse($('branch').value) }
    }
    let data
    let signature
    for (let attempt = 0; attempt < 12; attempt++) {
      data = await submit(spec, useDiffuser, terrainPolicy ? '/api/terrain-policy' : undefined)
      signature = JSON.stringify([data.layout, data.challenge.cells])
      if (!newSeed || !seenLayouts.has(signature)) break
      if (attempt === 11) throw new Error('No new layout sampled. Try different terrain settings.')
    }
    seenLayouts.add(signature)
    saveLearning(data.learning)
    diffuseSpec = spec.diffuser ? { layout: data.layout, cells: data.challenge.cells, diffuser: spec.diffuser } : null
    const present = new Set(data.rows.flat())
    $('palette').replaceChildren(...Object.entries(colors).filter(([name]) => present.has(name)).map(([name, color]) => {
      const item = document.createElement('span')
      item.className = 'swatch'
      item.style.setProperty('--material-color', color)
      item.textContent = name.replaceAll('_', ' ')
      return item
    }))
    const settings = data.challenge.settings
    if (settings) $('seed').value = settings.seed
    $('fixture').textContent = (settings ? `Seed ${settings.seed} · ` : '') + data.challenge.intent.replaceAll('_', ' ')
    loadTrace(data)
  } catch (error) {
    $('status').className = 'error'
    $('status').textContent = error.message
  } finally {
    busy = false
    $('run').disabled = false
    $('new').disabled = !canDrawSeed()
    syncMotorButtons()
  }
}

function showRunMode() {
  const enabled = $('run-mode').value !== 'replay'
  const terrainNodes = $('run-mode').value === 'terrain-nodes'
  const hebbian = terrainNodes || $('run-mode').value === 'hebbian'
  const terrainPolicy = $('run-mode').value === 'terrain-policy'
  const mode = $('learning-mode').value
  $('raw-controls').hidden = enabled
  $('diffuser-controls').hidden = !enabled
  $('hebbian').hidden = !hebbian
  $('terrain-policy').hidden = !terrainPolicy
  $('expansion-control').hidden = terrainPolicy || (hebbian && mode === 'independent')
  $('learning-rule').hidden = mode !== 'train' || terrainNodes
  $('load-terrain-node-model').hidden = !terrainNodes
  $('run').textContent = hebbian && mode === 'train' ? 'Train episode' : enabled ? 'Run episode' : 'Run replay'
  showCheckpoint()
}
$('run-mode').onchange = $('learning-mode').onchange = showRunMode
$('learning-encoding').onchange = showCheckpoint
$('max-ticks').oninput = () => {
  $('tick-limit-seconds').textContent = $('max-ticks').validity.valid && $('max-ticks').value ?
    `${Number($('max-ticks').value) / 20} s simulated` : ''
}
$('diffuser-branch').onchange = async () => {
  if (!diffuseSpec || busy) return
  const picker = $('diffuser-branch')
  const original = replay.challenge
  busy = true
  syncMotorButtons()
  picker.disabled = $('run').disabled = $('new').disabled = true
  pause()
  try {
    const data = await submit({ ...diffuseSpec, diffuser: {
      ...diffuseSpec.diffuser, inspect: Number(picker.value),
    } }, true)
    loadTrace({ ...data, challenge: original })
  } catch (error) {
    $('status').className = 'error'
    $('status').textContent = error.message
    picker.value = replay.inspected
  } finally {
    busy = false
    picker.disabled = $('run').disabled = false
    $('new').disabled = !canDrawSeed()
    syncMotorButtons()
  }
}
$('perception-inspector').ontoggle = draw
for (const id of ['sensor-body', 'sensor-mode', 'graph-processor', 'show-branches']) $(id).onchange = draw
$('run').onclick = () => run()
$('terrain-decision').onchange = () => {
  pause()
  setTick(Number($('terrain-decision').value))
}
$('new').onclick = () => run({ newSeed: true })
$('mode').onchange = () => {
  $('manual').hidden = $('mode').value !== 'manual'
  $('new').disabled = $('run').disabled || !canDrawSeed()
}
$('fork-here').onclick = () => {
  if (replay) $('fork').value = Math.min(tick, replay.frames.length - 1)
}
function play() {
  if (!replay || timer) return pause()
  if (tick >= Number($('timeline').max)) setTick(0)
  $('play').textContent = 'Pause'
  timer = setInterval(() => {
    setTick(tick + 1)
    if (tick >= Number($('timeline').max)) pause()
  }, 50)
}
$('play').onclick = play
$('prev').onclick = () => { pause(); setTick(tick - 1) }
$('next').onclick = () => { pause(); setTick(tick + 1) }
$('timeline').oninput = () => { pause(); setTick(Number($('timeline').value)) }
$('eye').onchange = $('terrain').onchange = draw
$('export').onclick = () => {
  if (!replay) return
  const url = URL.createObjectURL(new Blob([JSON.stringify(replay, null, 2)], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = `physical-grid-${replay.challenge.settings?.seed ?? 'manual'}.json`
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
new ResizeObserver(resize).observe(canvas)
await run()
function openPolicy() {
  const policy = location.hash.slice(1)
  if (!['hebbian', 'terrain-policy', 'terrain-nodes'].includes(policy)) return
  $('run-mode').value = policy
  showRunMode()
  $(policy === 'terrain-nodes' ? 'hebbian' : policy).scrollIntoView({ block: 'center' })
}
window.addEventListener('hashchange', openPolicy)
openPolicy()
