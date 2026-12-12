// Concept-only verification. Sends no task, navigation, teleop, or motor command.
import {BodyClient} from '../../src/native/body_client.js';
import {writeFile,mkdir} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
const root=new URL('../../',import.meta.url),out=new URL('verification/primitive-attention/',root);
const body=new BodyClient({peerRole:'CONCEPT_MONITOR',requestTimeoutMs:5000});let state;
body.on('state.telemetry',s=>state=s);
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const waitFor=async(fn,ms=10000)=>{const end=Date.now()+ms;while(Date.now()<end){if(fn())return;await delay(100);}throw Error('Native state condition timed out');};
async function native(input){const request_id=randomUUID();let listener,timer;
 const response=new Promise((resolve,reject)=>{listener=p=>{if(p.request_id===request_id)resolve(p.primitive_attention);};body.on('concept.attention.response',listener);timer=setTimeout(()=>reject(Error('concept response timed out')),5000);});response.catch(()=>{});
 try{const [r]=await Promise.all([response,body.request('concept.attention.request',{...input,request_id})]);return r;}finally{clearTimeout(timer);body.off('concept.attention.response',listener);}}
const http=async intensity=>{const r=await fetch('http://127.0.0.1:8766/api/concept-attention',{method:'POST',headers:{'Content-Type':'application/json',Origin:'http://127.0.0.1:8766'},body:JSON.stringify({intensity})});const d=await r.json();assert.equal(r.ok,true,JSON.stringify(d));return d.primitive_attention;};
let initialIntensity,record;
try {
 await body.connect();await body.request('state.request');await waitFor(()=>state?.connected_to_world&&state?.embodied_concepts?.primitive_attention);
 assert.equal(state.motor_source,'NEUTRAL');assert.ok(!state.teleoperation?.active);
 assert.ok(Object.values(state.task??{}).every(task=>task?.state!=='running'));
 const before={position:[state.x,state.y,state.z],motor_source:state.motor_source,session:state.embodied_concepts.primitive_attention.session_id};
 initialIntensity=state.embodied_concepts.primitive_attention.intensity;
 await http(0);await waitFor(()=>state.embodied_concepts.primitive_attention.random_slots===0);
 const zero=state.embodied_concepts.primitive_attention;
 assert.equal(zero.used_slots,0);assert.equal(zero.feature_evaluations,0);
 for(const id of ['LOG','LEAVES','WATER'])assert.equal(state.embodied_concepts.concept_observations[id].state,'muted');
 await http(1);await waitFor(()=>state.embodied_concepts.primitive_attention.random_slots>0);await delay(1100);
 const one=state.embodied_concepts.primitive_attention;assert.ok(one.used_slots<=8);assert.equal(one.explicit_slots,0);
 for(const slot of one.slots){assert.equal(slot.request_owner,'random');assert.deepEqual(slot.weights,{existence:1,closeness:0,quantity:0});assert.ok(slot.activation>=0&&slot.activation<=1);}
 assert.ok(one.slots.some(slot=>slot.id.startsWith('BLOCK_')||slot.id.startsWith('FLUID_')));
 await delay(350);const response=await fetch('http://127.0.0.1:8766/api/concept-live');const publication=await response.json();assert.equal(publication.available,true);
 assert.equal(publication.primitive_attention.intensity,1);
 assert.ok(publication.catalog.some(d=>d.primitive&&d.block_id));
 for(const slot of one.slots)if(publication.concept_observations[slot.id]?.valid)assert.equal(publication.values[slot.id],1);
 const exact=state.embodied_concepts.catalog.find(d=>one.slots.some(s=>s.id===d.id)&&d.block_id);
 assert.ok(exact);await http(0);
 await native({operation:'request',owner:'verification:primitive-attention',concept_id:exact.id,weights:{existence:1,closeness:1},range:32,ttl_ms:3000});
 await waitFor(()=>state.embodied_concepts.concept_observations[exact.id]?.request_owner==='verification:primitive-attention');
 const explicit=state.embodied_concepts.concept_observations[exact.id];
 assert.deepEqual(explicit.weights,{existence:.5,closeness:.5,quantity:0});
 assert.ok(Math.abs(explicit.activation-(.5+.5*Math.max(0,1-explicit.nearest_distance/32)))<1e-8);
 await native({operation:'release',owner:'verification:primitive-attention'});await waitFor(()=>state.embodied_concepts.primitive_attention.used_slots===0);
 assert.equal(state.motor_source,'NEUTRAL');assert.ok(Math.hypot(state.x-before.position[0],state.y-before.position[1],state.z-before.position[2])<.01,'concept verification moved Andy');
 record={passed:true,source:'live native BODY + real monitor HTTP endpoint + cognition publication',before,zero,one,explicit,after:{position:[state.x,state.y,state.z],motor_source:state.motor_source,intensity:state.embodied_concepts.primitive_attention.intensity},setting_restored_to_zero:true};
 await mkdir(out,{recursive:true});await writeFile(new URL('live-result.json',out),JSON.stringify(record,null,2)+'\n');
 console.log(JSON.stringify({passed:true,zero_slots:zero.used_slots,one_slots:one.used_slots,raw_labels:one.slots.map(s=>s.label),explicit_weights:explicit.weights,position_unchanged:true,final_intensity:0}));
}finally {
 if(body.authenticated){await native({operation:'release',owner:'verification:primitive-attention'}).catch(()=>{});await http(initialIntensity??0).catch(()=>{});}
 body.close();
}
