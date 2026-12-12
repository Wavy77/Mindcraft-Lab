/** A missing or stale input is unavailable, never a fresh zero. Route previews have no live observer value. */
export function liveConceptStates(nodes, frame, now = Date.now()) {
  const states = new Map();
  for (const node of nodes.filter(n => ['observe','internal'].includes(n.kind))) {
    const name = node.concept_id ?? node.id.split(':')[1];
    const evidence = frame?.concept_observations?.[name];
    const age = now-evidence?.observation_at_ms;
    const value = frame?.values?.[name];
    const available = Boolean(frame?.available && evidence?.valid && age >= -1000 && age <= 1500
      && Number.isFinite(value) && value >= 0 && value <= 1);
    states.set(node.id,{ available,value:available?value:0,reason:frame?.assessments?.[name]?.reason ?? null,
      evidence_ids:frame?.assessments?.[name]?.evidence_ids ?? [],
      target:frame?.assessments?.[name]?.target ?? null,
      distance_m:frame?.assessments?.[name]?.distance_m ?? null,
      closing_rate_mps:frame?.assessments?.[name]?.closing_rate_mps ?? null,
      coverage:evidence?.coverage ?? 0 });
  }
  return states;
}
