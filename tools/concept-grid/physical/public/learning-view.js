const $ = id => document.getElementById(id)
const checkpoints = new Map()
const terrainVersion = 'physical-grid-terrain-nodes-v1'
const version = () => $('run-mode').value === 'terrain-nodes' ? terrainVersion : 'physical-grid-hebbian-v1'
const key = (encoding, modelVersion = version()) => `${modelVersion}:${encoding}`
const number = value => value == null ? '—' : Number(value.toFixed(5)).toString()
const percent = probability => `${probability > 0 && probability < 0.001 ?
  Number((probability * 100).toPrecision(2)) : (probability * 100).toFixed(1)}%`
const labels = { raw: 'Raw', graphed: 'Graphed' }
let trace

function checkpoint(encoding) {
  const id = key(encoding)
  if (checkpoints.has(id)) return checkpoints.get(id)
  try {
    return JSON.parse(localStorage.getItem(id))
  } catch {
    return null
  }
}

export function learningOptions() {
  const encoding = $('learning-encoding').value
  const mode = $('learning-mode').value
  const model = mode === 'unguided' ? null : checkpoint(encoding)
  if ((mode === 'guided' || mode === 'independent') && !model) {
    throw new Error(`Train the ${labels[encoding]} policy before evaluating it.`)
  }
  return { encoding, mode, model, regime: version() === terrainVersion ? 'branch-preference' : $('learning-regime').value }
}

function saveCheckpoint(model) {
  const id = key(model.encoding, model.version)
  try {
    localStorage.setItem(id, JSON.stringify(model))
    checkpoints.delete(id)
  } catch {
    checkpoints.set(id, model)
  }
  showCheckpoint()
}

export function saveLearning(learning) {
  if (learning?.mode === 'train') saveCheckpoint(learning.model)
}

$('load-terrain-node-model').onclick = async event => {
  const button = event.currentTarget
  button.disabled = true
  try {
    const response = await fetch('/api/terrain-node-model')
    const data = await response.json()
    if (!response.ok) throw new Error(data.error)
    if (data.version !== terrainVersion || data.encoding !== 'raw') throw new Error('Unexpected checkpoint format')
    if (version() === terrainVersion) $('learning-encoding').value = data.encoding
    saveCheckpoint(data)
  } catch (error) {
    $('learning-checkpoint').textContent = error.message
  } finally {
    button.disabled = false
  }
}

export function showCheckpoint() {
  const encoding = $('learning-encoding').value
  const model = checkpoint(encoding)
  $('learning-checkpoint').textContent = `${labels[encoding]} · ${model?.episodes ?? 0} training episodes` +
    (checkpoints.has(key(encoding)) ? ' · saved for this page session' : '')
}

function matrix() {
  return $('learning-matrix').value === 'changes' ? trace.changes.weights : trace.model.weights
}

function drawMatrix() {
  if (!trace || !$('learning-inspector').open) return
  const canvas = $('learning-weights')
  const ctx = canvas.getContext('2d')
  const weights = matrix()
  const columns = weights[0].length
  canvas.width = Math.max(columns, canvas.clientWidth)
  canvas.height = 110
  const max = Math.max(1e-12, ...weights.flat().map(Math.abs))
  const cellWidth = canvas.width / columns
  const cellHeight = canvas.height / weights.length
  for (const [i, row] of weights.entries()) {
    for (const [j, value] of row.entries()) {
      const intensity = 0.1 + 0.9 * Math.abs(value) / max
      ctx.fillStyle = value === 0 ? '#17262c' : value < 0 ? `rgba(243,161,112,${intensity})` :
        `rgba(126,224,189,${intensity})`
      ctx.fillRect(j * cellWidth, i * cellHeight, Math.ceil(cellWidth), cellHeight - 1)
    }
  }
  $('learning-cell').textContent = `${columns} features × ${weights.length} skills · Hover to inspect a weight`
}

function table(id, headings, rows) {
  const row = (values, heading) => {
    const tr = document.createElement('tr')
    for (const [index, value] of values.entries()) {
      const cell = document.createElement(heading || index === 0 ? 'th' : 'td')
      if (cell.tagName === 'TH') cell.scope = heading ? 'col' : 'row'
      cell.textContent = value
      tr.append(cell)
    }
    return tr
  }
  const head = document.createElement('thead')
  const body = document.createElement('tbody')
  head.append(row(headings, true))
  body.append(...rows.map(values => row(values, false)))
  $(id).replaceChildren(head, body)
}

function drawDecision() {
  const decision = trace?.decisions[Number($('learning-decision').value)]
  $('learning-proposals').hidden = !decision?.reason
  if (!decision) {
    $('learning-values').replaceChildren()
    return
  }
  table('learning-values', ['Skill', 'Activation', 'Best continuation cost', 'Target', 'Bias change'],
    trace.model.skills.map((skill, i) => [skill, percent(decision.probabilities[i]),
      number(decision.costs[i]), number(decision.target[i]), number(decision.adjustment[i])]))
  if (decision.reason) table('learning-proposal-values', ['Proposal', 'Next event', 'Ticks', 'Continuation cost', 'Choice'],
    decision.choices.map(choice => [choice.proposal, choice.nextNode.replaceAll('_', ' '), choice.ticks,
      number(choice.cost), [choice.branch === decision.selected && 'On replay',
        choice.branch === decision.bestEvaluated && 'Best evaluated'].filter(Boolean).join(' · ') || '—']))
}

export function loadLearning(data) {
  trace = data.learning
  $('learning-inspector').hidden = !trace
  if (!trace) return
  $('learning-summary').textContent = `${labels[trace.model.encoding]} · ${trace.updates} weight updates · ` +
    `${data.selectedTicks} selected physics ticks / ${data.maxTicks} limit · ` +
    `${data.physicsTicks} simulated ticks · ${data.computationMs.toFixed(0)} ms compute`
  const picker = $('learning-decision')
  picker.replaceChildren(...trace.decisions.map((decision, index) => new Option(
    `Branch ${decision.branch} · tick ${decision.tick}` + (decision.reason ? ` · ${decision.reason.kind.replaceAll('_', ' ')}` : ''), index)))
  const inspected = trace.decisions.findIndex(decision => decision.branch === data.branches[data.inspected]?.parent)
  picker.value = Math.max(0, inspected)
  drawDecision()
  drawMatrix()
}

$('learning-decision').onchange = drawDecision
$('learning-matrix').onchange = drawMatrix
$('learning-inspector').ontoggle = drawMatrix
new ResizeObserver(drawMatrix).observe($('learning-weights'))
$('learning-weights').onpointermove = event => {
  if (!trace) return
  const bounds = event.currentTarget.getBoundingClientRect()
  const weights = matrix()
  const row = Math.floor(weights.length * (event.clientY - bounds.top) / bounds.height)
  const column = Math.floor(weights[0].length * (event.clientX - bounds.left) / bounds.width)
  const value = weights[row]?.[column]
  if (value !== undefined) $('learning-cell').textContent =
    `${trace.model.skills[row]} · feature ${column + 1} · ${number(value)}`
}
