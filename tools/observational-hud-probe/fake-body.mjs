import net from 'node:net';
import { EventEmitter } from 'node:events';
import { mkdir,copyFile,writeFile,rm } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { makeEnvelope } from '../../src/native/protocol.js';
import { loadObservationalConcepts } from '../../src/native/observational_concepts.js';
import { ExperienceStream } from '../../src/native/experience_stream.js';
import { attachConceptObserver } from '../../src/native/concept_activation.js';
import {frame} from '../../tests/fixtures/scene_frames.js';
const root='/private/tmp/andy-observation-hud-validation';
await mkdir(root+'/concepts',{recursive:true});
await writeFile(root+'/concepts/package.json','{"type":"module"}');
await copyFile(new URL('../../src/native/observational_concepts/builtin.js',import.meta.url),root+'/concepts/builtin.js');
await copyFile(new URL('../../src/native/observational_concepts/internal.js',import.meta.url),root+'/concepts/internal.mjs');
await writeFile(root+'/concepts/future.mjs',`export default {id:'FUTURE_SAMPLE',label:'FUTURE SAMPLE',kind:'observational',order:100,color:'#37D8ED',inputs:['environment_perception.view'],evaluate(f,prior,sensory){return {raw:sensory.environment_perception.view.coverage,contributions:{view_coverage:1}}}};`);
await writeFile(root+'/concepts/scene.mjs',`export {default} from '${new URL('../../src/native/observational_concepts/scene.js',import.meta.url).href}';`);
await writeFile(root+'/concepts/repetition.mjs',`export {default} from '${new URL('../../src/native/observational_concepts/repetition.js',import.meta.url).href}';`);
const definitions=await loadObservationalConcepts(root+'/concepts');
const body=new EventEmitter(),peers=new Set();let sequence=0,sample=0;const sessionId=randomUUID();
const send=(type,payload)=>{for(const peer of peers)if(!peer.destroyed)peer.write(JSON.stringify(makeEnvelope({sequence:++sequence,type,payload,sessionId}))+'\n');};
let inspected=false;body.notify=(type,payload)=>{
 if(type!=='concept.activation.publish')return;
 if(peers.size&&!inspected){inspected=true;console.log('PUBLISH_CATALOG',payload.catalog.length);writeFile(root+'/published-concept-frame.json',JSON.stringify(payload));}
 const frame=structuredClone(payload);
 let phase='';try{phase=readFileSync(root+'/ranking-fixture','utf8').trim();}catch{}
 if(phase==='a'||phase==='b') {
  // Explicit synthetic publisher fixture tests ranking independently of scorer behavior.
  frame.values=Object.fromEntries(Object.keys(frame.values).map(id=>[id,0]));
  const values=phase==='a'?{FEAR:.98,FUTURE_SAMPLE:.90,SURFACE:.80,CAVE:.70}:{CAVE:.99,SURFACE:.91,FUTURE_SAMPLE:.81,FEAR:.71};
  Object.assign(frame.values,values);frame.concept_observations??={};
  for(const id of Object.keys(values))frame.concept_observations[id]={valid:true,coverage:1,observation_at_ms:Date.now()};
 }
 send('concept.activation.telemetry',{...frame,context_valid:true});
};
body.experience=new ExperienceStream();
let experienceSequence=0;
const detach=attachConceptObserver(body,{definitions});
await rm(root+'/probe.sock',{force:true});
const server=net.createServer(peer=>{
 peers.add(peer);console.log('ISOLATED_PEER_CONNECTED');peer.setEncoding('utf8');let input='';
 peer.on('data',chunk=>{input+=chunk;let newline;while((newline=input.indexOf('\n'))!==-1){
  const line=input.slice(0,newline);input=input.slice(newline+1);
  try{const request=JSON.parse(line);peer.write(JSON.stringify(makeEnvelope({sequence:++sequence,type:'ack',payload:{ack_sequence:request.sequence,status:'accepted'},sessionId}))+'\n');}catch{}
 }});
 peer.on('close',()=>peers.delete(peer));peer.on('error',()=>{});
});
server.listen(root+'/probe.sock',()=>console.log('ISOLATED_FAKE_BODY_READY catalog='+definitions.length));
const timer=setInterval(()=>{
 const now=Date.now();const state=frame(now,{player_uuid:'observation-probe-body',player_name:'andy',client_tick:++sample*10});
 state.yaw=0;state.pitch=0;state.client_keys.forward=true;state.client_keys.attack=sample%2===0;state.client_keys.use=false;
 state.raycast={type:'block',x:0,y:65,z:5,block:'minecraft:stone',hit_x:0,hit_y:65.62,hit_z:5};
 send('state.telemetry',state);body.emit('state.telemetry',state);
 const event={schema:'andy_experience_event_v1',stream_id:'isolated-hud-fixture',sequence:++experienceSequence,
  id:`isolated-hud-fixture:${experienceSequence}`,type:'body.sample',source:'body',observed_at_ms:now,
  context:{world_id:'isolated-hud-fixture',context_id:'fixture-life',player_uuid:state.player_uuid,dimension:state.dimension,connected_to_world:true},
  data:{x:0,y:64,z:0,air:30,health:20,submerged_in_water:true}};
 body.experience.ingest({schema:'andy_experience_batch_v1',stream_id:event.stream_id,events:[event]});
},500);
process.on('SIGTERM',()=>{clearInterval(timer);detach();for(const peer of peers)peer.destroy();server.close(()=>process.exit(0));});
