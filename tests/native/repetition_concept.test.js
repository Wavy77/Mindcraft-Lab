import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {evaluateRepetition} from '../../src/native/repetition_concept.js';
import {attachConceptObserver} from '../../src/native/concept_activation.js';
import {sensorySnapshot} from '../../src/native/perception_stream.js';
import {buildConceptCatalog} from '../../tools/graphml-visualizer/concept_catalog.js';
import {parseConceptLog} from '../../tools/graphml-visualizer/public/concept-replay.js';
import {frame} from '../fixtures/scene_frames.js';

function sample(t,index=0) {
 const s=frame(t);s.yaw=0;s.pitch=0;s.client_keys.attack=index%2===0;s.client_keys.use=false;
 s.raycast={type:'block',x:0,y:65,z:5,block:'minecraft:stone',hit_x:0,hit_y:65.62,hit_z:5};return s;
}
const result=frames=>evaluateRepetition(frames.at(-1),frames,frames.at(-1).observed_at_ms);

test('REPETITION recognizes repeated active cycles and records their sensory evidence',()=>{
 const frames=Array.from({length:6},(_,i)=>sample(1000+i*500,i));
 assert.equal(result(frames.slice(0,4)).raw,.5);
 const r=result(frames);assert.equal(r.raw,1);assert.equal(r.features.repeated_cycles,3);
 assert.equal(r.features.cycle_phases,2);assert.equal(r.repeated_phases.length,6);
 assert.deepEqual(r.evidence_ids,frames.map(s=>s.sample_id));assert.equal(r.observation.valid,true);
});

test('idle, an uninterrupted held action, and new forward positions are not recurring cycles',()=>{
 const frames=Array.from({length:10},(_,i)=>sample(1000+i*500,i));
 frames.forEach(s=>s.client_keys.attack=false);assert.equal(result(frames).raw,0);
 frames.forEach(s=>s.client_keys.attack=true);assert.equal(result(frames).raw,0);
 frames.forEach((s,i)=>{s.client_keys.attack=false;s.client_keys.forward=true;s.z=i;});assert.equal(result(frames).raw,0);
});

test('returning to the same positions and applied movement pattern establishes a loop',()=>{
 const frames=Array.from({length:6},(_,i)=>sample(1000+i*500,i));
 frames.forEach((s,i)=>{s.client_keys.attack=false;s.client_keys.forward=i%2===0;s.client_keys.backward=i%2===1;s.z=i%2;});
 assert.equal(result(frames).raw,1);
});

test('target identity, GUI, missing input, source gaps and contexts break repetition',()=>{
 const frames=Array.from({length:6},(_,i)=>sample(1000+i*500,i));
 const changed=structuredClone(frames);changed.forEach((s,i)=>s.raycast.z=i);assert.equal(result(changed).raw,0);
 for(const mutate of [s=>s.current_screen='InventoryScreen',s=>delete s.client_keys.attack,s=>s.dimension='minecraft:the_nether',s=>s.environment_perception.view.hypothetical=true]) {
  const interrupted=structuredClone(frames);mutate(interrupted[4]);assert.notEqual(result(interrupted).raw,1);
 }
 assert.equal(result(frames.filter((s,i)=>i!==3)).unavailable,true);
 const current=frames.at(-1);assert.equal(evaluateRepetition(current,frames,current.observed_at_ms+2000).unavailable,true);
});

test('repetition uses isolated perception copies and clears when there is no current cycle',()=>{
 const frames=Array.from({length:6},(_,i)=>sample(1000+i*500,i));const before=JSON.stringify(frames);
 const injected=frames.map(s=>sensorySnapshot({...s,planner:{retries:999},experience:{repetition:true}},s.observed_at_ms));
 assert.equal(result(injected).raw,1);assert.equal(JSON.stringify(frames),before);
 const next=sample(4000);next.x=3;next.client_keys.attack=false;next.client_keys.left=true;
 assert.equal(result([...frames,next]).raw,0);
});

test('REPETITION reaches HUD metadata, Concept Web and activation log replay',async()=>{
 const body=new EventEmitter();let now=1000;const logs=[];const detach=attachConceptObserver(body,{now:()=>now,onChange:s=>logs.push(s)});
 try {
  for(let i=0;i<10;i++){now=1000+i*500;body.emit('state.telemetry',sample(now,i));}
  const snap=body.conceptActivationSnapshot;assert.ok(snap.values.REPETITION>.9);
  assert.equal(snap.concept_observations.REPETITION.valid,true);
  assert.ok(snap.catalog.some(d=>d.id==='REPETITION'&&d.group==='observed'));
  const parsed=parseConceptLog(logs.map(e=>JSON.stringify(e)).join('\n'));
  assert.ok(parsed.events.some(e=>e.data.concepts?.REPETITION?.repeated_phases?.length));
  const catalog=await buildConceptCatalog(process.cwd());const node=catalog.nodes.find(n=>n.id==='observe:REPETITION');
  assert.ok(node);assert.ok(node.sources.includes('src/native/repetition_concept.js'));
 }finally{detach();}
});
