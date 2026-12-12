const failures = new Set(['dead', 'fell_out', 'tick_limit'])

export function terminalCost(state, ticks, maxTicks) {
  if (state === 'reached_endpoint') return ticks
  if (failures.has(state)) return ticks + maxTicks + 1
  return null
}

// Parents precede children. Propagate the best evaluated continuation of each branch.
export function continuationCosts(branches, maxTicks) {
  const costs = branches.map(({ state, tick }) => terminalCost(state, tick, maxTicks))
  for (let i = branches.length - 1; i > 0; i--) {
    const parent = branches[i].parent
    if (costs[i] !== null && (costs[parent] === null || costs[i] < costs[parent])) costs[parent] = costs[i]
  }
  return costs
}
