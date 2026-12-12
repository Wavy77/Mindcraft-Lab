function freeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.values(value).forEach(freeze)
    Object.freeze(value)
  }
  return value
}

/** Branch streams share their prefix structurally. Only the current branch appends. */
export function createPerceptionStream() {
  let tip = null
  return {
    append(observation) {
      tip = Object.freeze({ observation: freeze(observation), previous: tip })
    },
    latest: () => tip?.observation ?? null,
    checkpoint: () => tip,
    restore(checkpoint) { tip = checkpoint },
    history() {
      const observations = []
      for (let cursor = tip; cursor; cursor = cursor.previous) observations.push(cursor.observation)
      return observations.reverse()
    },
  }
}
