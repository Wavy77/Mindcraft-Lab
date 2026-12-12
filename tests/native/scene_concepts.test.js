import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {evaluateSceneConcept,sceneEvidence,sceneConfig} from '../../src/native/scene_concepts.js';
import {attachConceptObserver} from '../../src/native/concept_activation.js';
import {sensorySnapshot} from '../../src/native/perception_stream.js';
import {liveConceptStates} from '../../tools/graphml-visualizer/public/concept-live.js';
import {parseConceptLog} from '../../tools/graphml-visualizer/public/concept-replay.js';

import {frame} from '../fixtures/scene_frames.js';
const assess=(id,s,h=[],now=s.observed_at_ms)=>evaluateSceneConcept(id,s,h,now);

test('all ten concepts read only allowlisted perception; unknown geometry and stale frames cannot become safety',()=>{
 const s=frame();assert.equal(sceneConfig.concepts.length,10);
 assert.equal(assess('SAFESTAND',s).raw,1);assert.equal(assess('HEADROOM',s).raw,1);assert.equal(assess('LANDING',s).raw,1);
 const unknown=frame();delete unknown.environment_perception.view.scene;
 for(const id of ['SAFESTAND','HEADROOM','EDGE','GAP','LANDING'])assert.equal(assess(id,unknown).unavailable,true,id);
 assert.equal(assess('PERCEPTION_UNCERTAINTY',unknown).raw,1);
 for(const {id} of sceneConfig.concepts)assert.equal(assess(id,s,[],3000).unavailable,true,id);
 const injected=structuredClone(s);injected.planner={goal:'move',stuck:true};injected.experience={STUCK:1};injected.values={SAFESTAND:0};
 injected.environment_perception.view.scene.activation=1;
 assert.deepEqual(sceneEvidence(sensorySnapshot(injected,1000)),sceneEvidence(sensorySnapshot(s,1000)));
 assert.equal(sensorySnapshot(injected).environment_perception.view.scene.activation,undefined);
});

test('fresh zero ray coverage is uncertainty evidence while disconnection is unavailable',()=>{
 const s=frame();s.environment_perception.coverage=0;s.environment_perception.view.coverage=0;
 delete s.environment_perception.view.scene;
 assert.equal(assess('PERCEPTION_UNCERTAINTY',s).raw,1);
 assert.equal(assess('PERCEPTION_UNCERTAINTY',{...s,connected_to_world:false}).unavailable,true);
});

test('geometry history merges stationary look observations, expires, and never crosses a stance or world change',()=>{
 const down=frame(1000);down.environment_perception.view.scene.head.fill('unknown');down.environment_perception.view.scene.body.fill('unknown');
 const up=frame(1500);up.environment_perception.view.scene.floor.fill('unknown');
 assert.equal(assess('SAFESTAND',up,[down]).raw,1);
 assert.equal(assess('SAFESTAND',up,[{...down,dimension:'minecraft:the_nether'}]).unavailable,true);
 up.environment_perception.view.scene.feet.x=.2;
 assert.equal(assess('SAFESTAND',up,[down]).unavailable,true);
 up.environment_perception.view.scene.feet.x=0;
 assert.equal(assess('SAFESTAND',up,[down],2600).unavailable,true);
 const hazard=frame(1500);hazard.environment_perception.view.scene.floor[0]='hazard';
 assert.equal(assess('SAFESTAND',hazard,[frame()]).raw,0);
 const blocked=frame();blocked.environment_perception.view.scene.head[0]='blocked';
 assert.equal(assess('SAFESTAND',blocked).raw,0);
});

test('EDGE and GAP require observed missing support; unknown space is never a gap',()=>{
 const s=frame(),path=s.environment_perception.view.scene.forward;
 path[1].state='drop';path[2].state='drop';
 assert.ok(assess('EDGE',s).raw>.5);assert.equal(assess('GAP',s).raw,1);assert.equal(assess('GAP',s).gap_width_m,1);
 path[2].state='unknown';assert.equal(assess('GAP',s).unavailable,true);
 path.forEach(v=>v.state='unknown');assert.equal(assess('EDGE',s).unavailable,true);
 path.forEach(v=>v.state='support');assert.equal(assess('EDGE',s).raw,0);assert.equal(assess('GAP',s).raw,0);
});

test('CLOSENESS includes height and APPROACHING measures motion to a stable target anchor',()=>{
 const first=frame(1000),next=frame(1500);next.z=1;next.environment_perception.view.eye.z=1;
 assert.ok(assess('CLOSENESS',next,[first]).raw>assess('CLOSENESS',first).raw);
 assert.equal(assess('APPROACHING',next,[first]).raw,1);
 // Moving the ray hit across a block while standing still cannot imply approach.
 const rotated=frame(1500);rotated.environment_perception.view.rays[24].hit.z=4;
 assert.equal(assess('APPROACHING',rotated,[first]).raw,0);
 const above=frame();above.environment_perception.view.eye.y=80;
 assert.equal(assess('CLOSENESS',above).raw,0);
 const changed=frame(1500);changed.environment_perception.view.blocks[0].block='minecraft:dirt';
 assert.equal(assess('APPROACHING',changed,[first]).unavailable,true);
});

test('OCCLUDED requires a nearer hit on the target segment; looking away and lost targets are unavailable',()=>{
 const first=frame(1000),blocked=frame(1500),view=blocked.environment_perception.view;
 view.blocks=[{x:0,y:65,z:2,block:'minecraft:dirt',hit:{x:0,y:65.62,z:2},distance:2}];
 view.rays[24]={type:'block',direction:{x:0,y:0,z:1},block:{x:0,y:65,z:2},hit:view.blocks[0].hit,distance:2};
 assert.equal(assess('OCCLUDED',blocked,[first]).raw,1);
 assert.equal(assess('CLOSENESS',blocked,[first]).unavailable,true);
 view.rays[24].direction={x:1,y:0,z:0};
 assert.equal(assess('OCCLUDED',blocked,[first]).raw,0); // New attended block is visible, old target is not called occluded.
 view.blocks=[];view.rays[24]={type:'miss',direction:{x:1,y:0,z:0}};
 assert.equal(assess('OCCLUDED',blocked,[first]).unavailable,true);
});

test('STUCK requires actual continuous grounded controls and sums traveled distance instead of net displacement',()=>{
 const samples=[1000,1500,2000,2500].map(t=>frame(t));samples.forEach(s=>s.client_keys.forward=true);
 assert.equal(assess('STUCK',samples.at(-1),samples).raw,1);
 samples.forEach(s=>s.client_keys.forward=false);assert.equal(assess('STUCK',samples.at(-1),samples).raw,0);
 samples.forEach((s,i)=>{s.client_keys.forward=true;s.x=i%2;});
 assert.equal(assess('STUCK',samples.at(-1),samples).raw,0);
 samples[1].client_keys={};assert.equal(assess('STUCK',samples.at(-1),samples).unavailable,true);
 samples[1]=frame(1500);samples[1].on_ground=false;
 assert.equal(assess('STUCK',samples.at(-1),samples).unavailable,true);
 samples[1]=frame(1500);samples[1].current_screen='InventoryScreen';
 assert.equal(assess('STUCK',samples.at(-1),samples).unavailable,true);
});

test('STUCK accepts normal sensor timing jitter but rejects a missing-sample gap',()=>{
 const samples=[1000,1503,2005,2507,3009].map(t=>frame(t));samples.forEach(s=>s.client_keys.forward=true);
 assert.equal(assess('STUCK',samples.at(-1),samples).raw,1);
 assert.equal(assess('STUCK',samples.at(-1),samples.filter(s=>s.observed_at_ms!==2005)).unavailable,true);
});

test('observer publishes ten HUD rows, independent uncertainty, target resets, availability logs and replay evidence',()=>{
 const body=new EventEmitter();let now=1000;const logs=[];const detach=attachConceptObserver(body,{now:()=>now,onChange:e=>logs.push(e)});
 try {
  for(let i=0;i<5;i++){now=1000+i*500;body.emit('state.telemetry',frame(now));}
  const snap=body.conceptActivationSnapshot;
  for(const {id,label} of sceneConfig.concepts){assert.ok(snap.catalog.some(d=>d.id===id&&d.label===label));assert.ok(id in snap.concept_observations);}
  assert.ok(snap.values.SAFESTAND>.9);assert.ok(snap.values.CLOSENESS>.5);
  const change=frame(now+=500);change.environment_perception.view.blocks[0].block='minecraft:dirt';
  body.emit('state.telemetry',change);assert.equal(body.conceptActivationSnapshot.values.APPROACHING,0);
  const sparse=frame(now+=500);sparse.environment_perception.coverage=0;sparse.environment_perception.view.coverage=0;
  delete sparse.environment_perception.view.scene;body.emit('state.telemetry',sparse);
  const live=body.conceptActivationSnapshot;assert.equal(live.valid,false);
  assert.equal(live.concept_observations.PERCEPTION_UNCERTAINTY.valid,true);
  assert.equal(live.concept_observations.SAFESTAND.valid,false);
  const states=liveConceptStates([{id:'observe:PERCEPTION_UNCERTAINTY',kind:'observe'}],{...live,available:true},now);
  assert.equal(states.get('observe:PERCEPTION_UNCERTAINTY').available,true);
  assert.ok(logs.at(-1).availability_changes.includes('SAFESTAND'));
  const replay=parseConceptLog(logs.map(e=>JSON.stringify(e)).join('\n'));
  assert.ok(replay);
  assert.ok(logs.some(e=>e.assessments.CLOSENESS.target?.block==='minecraft:stone'));
 }finally{detach();}
});
