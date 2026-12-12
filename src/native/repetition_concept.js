import {readFileSync} from 'node:fs';
export const repetitionConfig=JSON.parse(readFileSync(new URL('./repetition_concept.json',import.meta.url),'utf8'));
const c=repetitionConfig;
const keys=['forward','backward','left','right','jump','attack','use'];
const stamp=s=>s?.environment_perception?.view?.observed_at_ms ?? s?.observed_at_ms;
const context=s=>JSON.stringify([s?.player_uuid,s?.dimension,s?.context_id ?? s?.environment_perception?.context_id]);
const finitePose=s=>['x','y','z','yaw','pitch'].every(k=>Number.isFinite(s?.[k]));
const yawDistance=(a,b)=>Math.abs(((a-b+540)%360+360)%360-180);
const target=s=>s.raycast?.type==='block' && ['x','y','z'].every(k=>Number.isFinite(s.raycast[k]))
    ? JSON.stringify([s.raycast.x,s.raycast.y,s.raycast.z,s.raycast.block,s.raycast.block_state]) : null;
const observed=s=>s?.connected_to_world && s.environment_perception?.valid && s.environment_perception?.view?.valid
    && s.current_screen==='none' && !s.environment_perception.view.hypothetical && finitePose(s)
    && keys.every(k=>typeof s.client_keys?.[k]==='boolean');
const active=s=>s.client_keys.forward!==s.client_keys.backward || s.client_keys.left!==s.client_keys.right
    || s.client_keys.jump || s.client_keys.attack || s.client_keys.use;
function same(a,b) {
    return keys.every(k=>a.client_keys[k]===b.client_keys[k])
        && Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)<=c.position_tolerance
        && yawDistance(a.yaw,b.yaw)<=c.view_tolerance_degrees && Math.abs(a.pitch-b.pitch)<=c.view_tolerance_degrees
        && (!(a.client_keys.attack||a.client_keys.use) || target(a)!=null && target(a)===target(b));
}

/** Recurring physical patterns only. Does not inspect goals, task retries, or experience records. */
export function evaluateRepetition(sensory,history=[],now=stamp(sensory)) {
    const age=now-stamp(sensory);
    let frames=[...history,sensory].filter(s=>context(s)===context(sensory) && Number.isFinite(stamp(s))
        && stamp(s)<=stamp(sensory) && stamp(sensory)-stamp(s)<=c.history_ms)
        .sort((a,b)=>stamp(a)-stamp(b)).filter((s,i,a)=>!i || stamp(s)!==stamp(a[i-1])).slice(-c.maximum_samples);
    // An invalid observation or missing sample breaks the run; only a continuous suffix counts.
    let start=0;
    for(let i=0;i<frames.length;i++) {
        if(!observed(frames[i]))start=i+1;
        else if(i && stamp(frames[i])-stamp(frames[i-1])>c.maximum_sample_gap_ms)start=i;
    }
    frames=frames.slice(start);
    const span=frames.length?stamp(sensory)-stamp(frames[0]):0;
    const unavailable=!observed(sensory) || !Number.isFinite(age) || age< -1000 || age>1500
        || span<c.minimum_history_ms;
    const phases=[];
    for(const frame of frames) {
        const last=phases.at(-1);
        if(last && same(last.frame,frame)) {last.ended_at_ms=stamp(frame);last.samples.push(frame.sample_id);}
        else phases.push({frame,started_at_ms:stamp(frame),ended_at_ms:stamp(frame),samples:[frame.sample_id]});
    }
    let cycles=0,period=0,matched=[];
    if(!unavailable)for(let size=c.minimum_cycle_phases;size<=c.maximum_cycle_phases;size++) {
        if(phases.length<size*2)continue;
        const pattern=phases.slice(-size);
        if(!pattern.some(v=>active(v.frame)))continue;
        let repeats=1;
        for(let offset=size*2;offset<=phases.length;offset+=size) {
            const previous=phases.slice(phases.length-offset,phases.length-offset+size);
            if(!previous.every((v,i)=>same(v.frame,pattern[i].frame)))break;
            repeats++;
        }
        if(repeats>=2 && repeats>cycles) {cycles=repeats;period=size;matched=phases.slice(-repeats*size);}
    }
    const raw=unavailable?0:Math.min(1,Math.max(0,(cycles-1)/(c.full_cycles-1)));
    return {raw,unavailable,reason:unavailable?'Insufficient continuous fresh sensory history and applied-input observations'
        :cycles>=2?`${cycles} recurring active cycles of ${period} phases observed` : c.description,
        evidence_ids:frames.map(s=>s.sample_id).filter(v=>v!=null),
        features:{observed_span_ms:span,observed_samples:frames.length,phases:phases.length,repeated_cycles:cycles,cycle_phases:period},
        repeated_phases:matched.slice(-c.maximum_cycle_phases*c.full_cycles).map(v=>({
            started_at_ms:v.started_at_ms,ended_at_ms:v.ended_at_ms,sample_ids:v.samples,
            position:{x:v.frame.x,y:v.frame.y,z:v.frame.z},held:keys.filter(k=>v.frame.client_keys[k]),target:target(v.frame)})),
        observation:{valid:!unavailable,coverage:unavailable?0:1,observation_at_ms:stamp(sensory),scope:'bounded_perception_cycles'},
        contributions:raw?{recurring_sensory_cycles:raw}:{}};
}
