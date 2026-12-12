// Internal states interpret requested sensory + factual episodic inputs. They own no controls.
const match = (experience, predicate) => experience.events.filter(predicate);
const result = (raw, reason, records = []) => ({ raw, reason, evidence_ids: records.map(r => r.id),
    contributions: raw ? { experience_evidence: raw } : {} });
const descriptor = (id,label,color,order,evaluate) => ({ id,label,color,order,kind:'observational',group:'internal',
    evidence:'experience',inputs:['sensory','experience'],evaluate(features,prior,sensory,experience) {
        if (!experience?.available) return { ...result(0,'Experience input unavailable'),unavailable:true };
        return evaluate(sensory,experience);
    } });
export default [
    descriptor('FEAR','FEAR','#EF6B73',200,(sensory,e) => {
        const body = e.current;
        const recent = match(e,r => body.observed_at_ms-r.observed_at_ms <= 5000
            && ['body.damage_observed','body.low_air'].includes(r.type));
        const safety = [...e.events].reverse().find(r => r.type === 'safety.changed');
        if (body.submerged_in_water && Number.isFinite(body.air) && body.air <= 60)
            return result(1,'Submerged with low air',[...recent,{id:body.event_id}]);
        if (e.safety_active)
            return result(.8,'Emergency water safety has control',safety ? [safety] : e.ongoing.filter(r=>r.source==='incident:breathing'));
        if (recent.some(r => r.type === 'body.damage_observed')) return result(.7,'Recent observed health loss',recent);
        return result(0,'No current danger evidence');
    }),
    descriptor('FRUSTRATION','FRUSTRATION','#E5A24E',201,(sensory,e) => {
        const failures = e.episodes.filter(r => r.outcome === 'failed');
        const relevant = [...e.ongoing].filter(r=>r.source.startsWith('task:')).at(-1) ?? failures.at(-1);
        if (!relevant) return result(0,'No related failed attempts');
        const related = failures.filter(r => r.goal_key === relevant.goal_key);
        const successes = e.episodes.filter(r => ['succeeded','completed'].includes(r.outcome) && r.goal_key === relevant.goal_key);
        const after = Math.max(-Infinity,...successes.map(r=>r.ended_at_ms));
        const unresolved = related.filter(r => r.ended_at_ms > after && e.current.observed_at_ms-r.ended_at_ms <= 60000);
        return unresolved.length >= 2 ? result(unresolved.length >= 3 ? 1 : .7,'Repeated failed attempts toward the same goal',unresolved)
            : result(0,'Fewer than two unresolved failures toward the same goal');
    }),
    descriptor('RELIEF','RELIEF','#6FD7C0',202,(sensory,e) => {
        const recovered = [...e.events].reverse().find(r => r.type === 'body.breathing_recovered'
            && e.current.observed_at_ms-r.observed_at_ms <= 15000);
        const danger = recovered && [...e.events].reverse().find(r => r.observed_at_ms <= recovered.observed_at_ms
            && (r.type === 'body.low_air' || r.type === 'safety.changed' && r.data.active));
        const dangerReference=danger ?? (recovered?.data.danger_event_id ? {id:recovered.data.danger_event_id} : null);
        return recovered && dangerReference && e.current.submerged_in_water === false && e.current.air > 60 && e.current.health > 0
            ? result(1,'Breathing recovered after a recorded danger',[dangerReference,recovered]) : result(0,'No confirmed recovery from recorded danger');
    }),
    descriptor('SATISFACTION','SATISFACTION','#A6DC70',203,(sensory,e) => {
        // A task terminal success is its authoritative postcondition; planner/replay success alone is insufficient.
        const completed = e.episodes.filter(r => r.source.startsWith('task:') && ['succeeded','completed'].includes(r.outcome)
            && r.start_observed && e.current.observed_at_ms-r.ended_at_ms <= 15000);
        return completed.length ? result(1,'Task reported its confirmed completion',completed)
            : result(0,'No recently completed task with an observed attempt');
    }),
];
