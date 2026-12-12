import { conceptNameKey } from './concept-name.js';
import { liveConceptStates } from './concept-live.js';

export const MONITOR_GROUPS = [['observe', 'Observed'], ['internal', 'Internal'], ['route', 'Route / derived']];
const isFresh = age => Number.isFinite(age) && age >= -1000 && age <= 1500;

export function conceptTrend(history) {
  const last = history.at(-1), previous = history.at(-2);
  if (last?.value == null || previous?.value == null) return 'unknown';
  const change = last.value - previous.value;
  return Math.abs(change) < 0.015 ? 'steady' : change > 0 ? 'rising' : 'falling';
}

export class ConceptMonitorModel {
  constructor(catalog, { windowMs = 30000, maxSamples = 64 } = {}) {
    this.catalog = catalog;
    const candidates = catalog.nodes.filter(node => MONITOR_GROUPS.some(([kind]) => kind === node.kind));
    const measured = new Set(candidates.filter(node => node.kind !== 'route').map(node => conceptNameKey(node.label)));
    const seen = new Set();
    this.nodes = candidates.filter(node => {
      const name = conceptNameKey(node.label);
      if (seen.has(name) || (node.kind === 'route' && measured.has(name))) return false;
      seen.add(name);
      return true;
    });
    this.histories = new Map(this.nodes.map(node => [node.id, []]));
    this.windowMs = windowMs;
    this.maxSamples = maxSamples;
    this.context = undefined;
    this.lastPublication = null;
    this.rows = [];
  }

  update(frame, now = Date.now()) {
    for(const definition of frame?.catalog??[]) {
      if(!(definition.primitive || definition.learned)||!/^([A-Z][A-Z0-9_]{0,47})$/.test(definition.id))continue;
      const id=`observe:${definition.id}`;
      if(!this.nodes.some(node=>node.concept_id===definition.id
        || conceptNameKey(node.label)===conceptNameKey(definition.label || definition.id))) {
        this.nodes.push({id,concept_id:definition.id,label:definition.label||definition.id,kind:'observe',primitive:Boolean(definition.primitive),
          detail:definition.description||`Primitive identity: ${definition.block_id||definition.fluid_id||definition.id}`,sources:[]});
        this.histories.set(id,[]);
      }
    }
    // The native primitive catalog is bounded; remove retired exact-ID rows and histories.
    if(frame?.primitive_attention){const current=new Set((frame.catalog??[]).map(d=>d.id));
      this.nodes=this.nodes.filter(node=>{const keep=!node.primitive||current.has(node.concept_id);if(!keep)this.histories.delete(node.id);return keep;});}
    const context = frame ? JSON.stringify([frame.player_uuid ?? null, frame.dimension ?? null, frame.context_id ?? null]) : this.context;
    const publication = frame?.published_at_ms;
    if (context !== this.context || (Number.isFinite(publication) && publication < this.lastPublication)) {
      for (const history of this.histories.values()) history.length = 0;
    }
    this.context = context;
    if (Number.isFinite(publication)) this.lastPublication = publication;
    const publicationFresh = Boolean(frame?.available && isFresh(now - publication));
    const live = liveConceptStates(this.nodes, { ...frame, available: publicationFresh }, now);
    this.rows = this.nodes.map((node, index) => {
      const name = node.concept_id ?? node.id.split(':')[1];
      const evidence = frame?.concept_observations?.[name];
      const state = live.get(node.id);
      const available = Boolean(state?.available);
      const timestamp = evidence?.observation_at_ms;
      const age = Number.isFinite(timestamp) ? Math.max(0, now - timestamp) : null;
      const history = this.histories.get(node.id);
      if (available) {
        const at = Math.min(now, timestamp);
        if (!history.length || at > history.at(-1).at) history.push({ at, value: state.value });
      } else if (history.length && history.at(-1).value !== null) history.push({ at: now, value: null });
      while (history.length && (history[0].at < now - this.windowMs || history.length > this.maxSamples)) history.shift();
      const status = node.kind === 'route' ? 'Not measured' : evidence?.state==='muted'&&publicationFresh ? 'Muted' : available ? 'Fresh'
        : (evidence && (age > 1500 || Number.isFinite(publication) && now - publication > 1500)) ? 'Stale' : 'Unavailable';
      return { ...node, index, available, value: available ? state.value : null, status,
        primitive_state:evidence?.state??null, weights:evidence?.weights??null, request_owner:evidence?.request_owner??null,
        reason: state?.reason ?? '', evidence_ids: state?.evidence_ids ?? [], target: state?.target ?? null,
        distance_m: state?.distance_m ?? null, closing_rate_mps: state?.closing_rate_mps ?? null,
        coverage: state?.coverage ?? null, age_ms: age, history: [...history],
        trend: available ? conceptTrend(history) : 'unknown' };
    });
    return this.rows;
  }

  visibleRows({ query = '', group = 'all', sort = 'stable', freshOnly = false } = {}) {
    const search = query.trim().toLowerCase();
    return this.rows.filter(row => (group === 'all' || row.kind === group) && (!freshOnly || row.available)
      && (!search || [row.id, row.label, row.reason, row.target?.block].some(value => String(value ?? '').toLowerCase().includes(search))))
      .sort((a, b) => {
        const groupDifference = MONITOR_GROUPS.findIndex(([kind]) => kind === a.kind) - MONITOR_GROUPS.findIndex(([kind]) => kind === b.kind);
        return groupDifference || (sort === 'activation' ? Number(b.available) - Number(a.available) || (b.value ?? -1) - (a.value ?? -1) : 0) || a.index - b.index;
      });
  }
}
