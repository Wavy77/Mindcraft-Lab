import { readFileSync } from 'node:fs';

export const sceneConfig = JSON.parse(readFileSync(new URL('./scene_concept.json', import.meta.url), 'utf8'));
const p = sceneConfig.parameters;
const clamp = n => Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0;
const distance = (a,b) => Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
const point = a => a && ['x','y','z'].every(k=>Number.isFinite(a[k]));
const viewOf = s => s?.environment_perception?.view;
const timeOf = s => s?.environment_perception?.view?.observed_at_ms ?? s?.observed_at_ms;
const contextOf = s => JSON.stringify([s?.player_uuid,s?.dimension,s?.context_id ?? s?.environment_perception?.context_id]);
const fresh = (s,now) => Boolean(s?.connected_to_world && s.environment_perception?.valid && viewOf(s)?.valid
    && Number.isFinite(timeOf(s)) && now-timeOf(s)>=-1000 && now-timeOf(s)<=p.fresh_ms);
const identity = t => t ? JSON.stringify([t.x,t.y,t.z,t.block,t.block_state ?? null]) : null;
const eyeOf = s => viewOf(s)?.eye ?? {x:s?.eye_x,y:s?.eye_y,z:s?.eye_z};
const bodyOf = s => ({x:s.x,y:s.y,z:s.z});
const fraction = (values, predicate) => values?.length ? values.filter(predicate).length/values.length : 0;

/** Interprets only immutable, allowlisted sensory snapshots. No planner, world, or experience API. */
export function sceneEvidence(sensory, history = [], now = timeOf(sensory)) {
    const view=viewOf(sensory), scene=view?.scene;
    const f={frame_known:fresh(sensory,now)?1:0,unknown_rays:1-clamp(view?.coverage)};
    const frames=[...history,sensory].filter(s=>s && contextOf(s)===contextOf(sensory)
        && timeOf(s)<=timeOf(sensory) && timeOf(sensory)-timeOf(s)<=p.history_ms)
        .sort((a,b)=>timeOf(a)-timeOf(b)).filter((s,i,a)=>!i||timeOf(s)!==timeOf(a[i-1]));
    // Merge only observations at essentially the same body envelope; a step or crouch invalidates it.
    const geometry=frames.filter(s=>fresh(s,now) && point(viewOf(s)?.scene?.feet) && point(scene?.feet)
        && distance(viewOf(s).scene.feet,scene.feet)<.08
        && viewOf(s).scene.body_width===scene.body_width && viewOf(s).scene.body_height===scene.body_height);
    const merge=(name,count) => Array.from({length:count},(_,i)=>{
        // Newer known evidence replaces older evidence, including a newly observed obstruction.
        const known=geometry.map(s=>viewOf(s).scene[name]?.[i]).filter(v=>v && v!=='unknown');
        return known.at(-1) ?? 'unknown';
    });
    const floor=merge('floor',9), head=merge('head',9), body=merge('body',27);
    Object.assign(f,{floor_known:fraction(floor,v=>v!=='unknown'),floor_support:fraction(floor,v=>v==='support'),
        head_known:fraction(head,v=>v!=='unknown'),head_clear:fraction(head,v=>v==='clear'),
        body_known:fraction(body,v=>v!=='unknown'),body_clear:fraction(body,v=>v==='clear'),
        hazard_free:floor.some(v=>v==='hazard')||body.includes('blocked')||head.includes('blocked')
            || view?.eye_fluid?.includes('lava')?0:1});
    const path=scene?.forward ?? [];
    const firstDrop=path.findIndex(v=>v.state==='drop'||v.state==='hazard');
    const prefixKnown=firstDrop>=0 && path.slice(0,firstDrop).every(v=>v.state==='support');
    const edge=prefixKnown && f.floor_known>=p.minimum_geometry_coverage && f.floor_support>0;
    const allPath=path.length===8 && path.every(v=>v.state!=='unknown');
    const farSupport=edge?path.findIndex((v,i)=>i>firstDrop && v.state==='support'): -1;
    const gap=edge && farSupport>firstDrop && path.slice(firstDrop,farSupport).every(v=>v.state==='drop');
    Object.assign(f,{edge_known:edge||allPath?1:0,edge_distance:edge?path[firstDrop].distance:p.edge_far,
        gap_known:gap||allPath?1:0,gap_present:gap?1:0});
    const landings=scene?.landings ?? [];
    const knownLandings=landings.filter(l=>l.blocked || l.clearance_known>=p.minimum_geometry_coverage);
    Object.assign(f,{landing_known:knownLandings.length?1:0,landing_capacity:Math.max(0,...knownLandings.map(l=>l.blocked?0:Math.min(l.capacity,l.clearance_clear)))});

    let target=null,selectedAt=0;const track=[];
    for(const frame of frames) {
        if(!fresh(frame,timeOf(frame)))continue;
        const observation=attentionCandidate(frame), eye=eyeOf(frame);
        if(!point(eye))continue;
        const previousLine=target?targetLine(frame,target):null;
        const retain=target && timeOf(frame)-selectedAt<=p.attention_hold_ms && previousLine?.occluded;
        if(observation && identity(observation)!==identity(target) && !retain) {
            target={...observation,anchor:{...observation.anchor}};selectedAt=timeOf(frame);track.length=0;
        }
        if(target && identity(observation)===identity(target))selectedAt=timeOf(frame);
        if(target && timeOf(frame)-selectedAt>p.attention_hold_ms) {target=null;track.length=0;}
        if(target) {
            const line=targetLine(frame,target);
            track.push({time:timeOf(frame),distance:distance(eye,target.anchor),visible:line.visible,line});
        }
    }
    const current=track.at(-1), recent=track.filter(t=>t.visible && timeOf(sensory)-t.time<=p.fresh_ms);
    const oldest=recent.find(t=>current && current.time-t.time>=500);
    const targetFresh=target && current?.time===timeOf(sensory) && f.frame_known;
    Object.assign(f,{target_visible:targetFresh && current.visible?1:0,target_line_known:targetFresh && current.line.known?1:0,
        target_occluded:targetFresh && current.line.occluded?1:0,target_distance:current?.distance ?? p.far_distance,
        target_motion_known:targetFresh && current.visible && oldest?1:0,
        closing_rate:oldest && current?(oldest.distance-current.distance)/((current.time-oldest.time)/1000):0});

    // Include the one sample just before the window boundary. Real 500 ms sampling
    // has jitter; requiring an exact 1500 ms span otherwise rejects every window.
    const boundary=timeOf(sensory)-p.motion_window_ms;
    const firstInside=frames.findIndex(s=>timeOf(s)>=boundary);
    const motion=firstInside<0?[]:frames.slice(Math.max(0,firstInside-(timeOf(frames[firstInside])>boundary?1:0)));
    const controls=s=>s.client_keys && ['forward','backward','left','right','jump'].every(k=>typeof s.client_keys[k]==='boolean');
    const eligible=s=>controls(s) && point(bodyOf(s)) && s.on_ground===true && s.touching_water===false
        && s.swimming===false && !s.client_keys.jump && (s.current_screen==null||s.current_screen==='none') && !viewOf(s)?.hypothetical;
    const continuous=motion.length>=3 && timeOf(sensory)-timeOf(motion[0])>=p.motion_window_ms
        && timeOf(sensory)-timeOf(motion[0])<=p.motion_window_ms+p.maximum_sample_gap_ms
        && motion.every((s,i)=>eligible(s) && (!i || timeOf(s)-timeOf(motion[i-1])<=p.maximum_sample_gap_ms));
    // Opposing key pairs cancel. Idle is valid zero evidence, not an attempted movement.
    const attempting=s=>s.client_keys.forward!==s.client_keys.backward || s.client_keys.left!==s.client_keys.right;
    const duration=motion.length>1?(timeOf(motion.at(-1))-timeOf(motion[0]))/1000:0;
    let traveled=0,attempted=0;
    if(continuous)for(let i=1;i<motion.length;i++) {
        traveled+=distance(bodyOf(motion[i-1]),bodyOf(motion[i]));
        if(attempting(motion[i-1]) && attempting(motion[i]))attempted+=(timeOf(motion[i])-timeOf(motion[i-1]))/1000;
    }
    Object.assign(f,{motion_window_known:continuous?1:0,movement_attempt:duration?attempted/duration:0,movement_speed:duration?traveled/duration:0});
    return {features:f,target:targetFresh?target:null,geometry_samples:geometry.map(s=>s.sample_id),
        evidence_ids:frames.map(s=>s.sample_id).filter(v=>v!=null),gap_width:gap?path[farSupport].distance-path[firstDrop].distance:null,
        motion_samples:continuous?motion.length:0,observed_at_ms:timeOf(sensory)};
}

function attentionCandidate(s) {
    const view=viewOf(s), ray=view?.rays?.[24], blocks=view?.blocks ?? [];
    const hit=ray?.type==='block'?blocks.find(b=>['x','y','z'].every(k=>b[k]===ray.block?.[k])):null;
    const cross=s.raycast?.type==='block'?s.raycast:null;
    // Current crosshair is an explicit attention observation; otherwise use the shared center ray.
    const b=cross ?? hit;
    const anchor=cross?{x:cross.hit_x,y:cross.hit_y,z:cross.hit_z}:ray?.hit ?? hit?.hit;
    return b && point(b) && point(anchor) && typeof b.block==='string'
        ? {x:b.x,y:b.y,z:b.z,block:b.block, ...(b.block_state?{block_state:b.block_state}:{}),anchor:{...anchor}} : null;
}
function targetLine(s,target) {
    const view=viewOf(s), eye=eyeOf(s);if(!point(eye))return {known:false,visible:false,occluded:false};
    const candidate=attentionCandidate(s);
    const visible=identity(candidate)===identity(target) || (view?.blocks ?? []).some(b=>['x','y','z','block'].every(k=>b[k]===target[k]));
    if(visible)return {known:true,visible:true,occluded:false};
    const delta={x:target.anchor.x-eye.x,y:target.anchor.y-eye.y,z:target.anchor.z-eye.z};
    const d=Math.hypot(delta.x,delta.y,delta.z);if(!d)return {known:false,visible:false,occluded:false};
    const center=view?.rays?.[24]?.direction;
    if(!point(center)||(['x','y','z'].reduce((a,k)=>a+center[k]*delta[k]/d,0))<p.attention_angle_cosine)
        return {known:false,visible:false,occluded:false}; // Looking away is not occlusion.
    for(const ray of view?.rays ?? []) {
        if(ray.type!=='block'||!point(ray.direction)||!Number.isFinite(ray.distance))continue;
        const along=['x','y','z'].reduce((a,k)=>a+delta[k]*ray.direction[k],0);
        const lateral=Math.sqrt(Math.max(0,d*d-along*along));
        if(along>0 && lateral<=p.ray_tolerance && ray.distance<along-.1)return {known:true,visible:false,occluded:true};
    }
    return {known:false,visible:false,occluded:false};
}
export function evaluateSceneExpression(expression, features) {
    if(typeof expression==='string')return Number.isFinite(features[expression])?features[expression]:0;
    if(expression.min)return Math.min(...expression.min.map(e=>evaluateSceneExpression(e,features)));
    if(expression.max)return Math.max(...expression.max.map(e=>evaluateSceneExpression(e,features)));
    if(expression.not)return 1-evaluateSceneExpression(expression.not,features);
    const range=expression.near ?? expression.rise;
    const value=clamp((evaluateSceneExpression(range[0],features)-p[range[1]])/(p[range[2]]-p[range[1]]));
    return expression.near?1-value:value;
}
export function evaluateSceneConcept(id,sensory,history=[],now=timeOf(sensory)) {
    const definition=sceneConfig.concepts.find(d=>d.id===id);if(!definition)throw new Error(`Unknown scene concept ${id}`);
    const evidence=sceneEvidence(sensory,history,now), f=evidence.features;
    const missing=Object.entries(definition.requires).filter(([key,min])=>(f[key]??0)<min).map(([key])=>key);
    const unavailable=!f.frame_known||missing.length>0;
    const raw=unavailable?0:clamp(evaluateSceneExpression(definition.expression,f));
    const scope=definition.attention_scoped?identity(evidence.target):null;
    return {raw,unavailable,reason:!f.frame_known?'Perception frame unavailable or stale':missing.length
        ? `Insufficient observed evidence: ${missing.join(', ')}` : definition.description,
        target:evidence.target,target_scope:scope,distance_m:evidence.target?f.target_distance:null,
        closing_rate_mps:f.target_motion_known?f.closing_rate:null,gap_width_m:evidence.gap_width,
        features:f,evidence_ids:evidence.evidence_ids,geometry_samples:evidence.geometry_samples,
        observation:{valid:!unavailable,coverage:unavailable?0:Math.min(1,...Object.keys(definition.requires).map(k=>f[k])),
            observation_at_ms:evidence.observed_at_ms,scope:'bounded_perception_history'},
        contributions:raw?{scene_observation:raw}:{}};
}
