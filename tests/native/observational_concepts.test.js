import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp,writeFile,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { loadObservationalConcepts,observationalConcepts,watchObservationalConcepts } from '../../src/native/observational_concepts.js';
import { ConceptActivationObserver,attachConceptObserver } from '../../src/native/concept_activation.js';
import { EventEmitter } from 'node:events';

test('catalog refreshes modules in place and keeps the last good catalog after a malformed edit',async t=>{
 const directory=await mkdtemp(path.join(tmpdir(),'andy-hot-concepts-'));t.after(()=>rm(directory,{recursive:true,force:true}));
 let latest=[],errors=[];
 const keepAlive=setInterval(()=>{},100);t.after(()=>clearInterval(keepAlive));
 const stop=watchObservationalConcepts({directory,intervalMs:20,onReload:d=>{latest=d;},onError:e=>errors.push(e.message)});t.after(stop);
 const waitFor=async predicate=>{for(let i=0;i<100;i++){if(predicate())return;await new Promise(r=>setTimeout(r,20));}assert.fail('catalog reload timed out');};
 await writeFile(path.join(directory,'goal.mjs'),`export default {id:'GOAL_TEST',label:'Goal test',kind:'observational',color:'#77EEAA',inputs:['sensory'],evaluate:()=>({raw:.9})};`);
 await waitFor(()=>latest.some(d=>d.id==='GOAL_TEST'));const original=latest;
 await writeFile(path.join(directory,'goal.mjs'),'export default malformed!');
 await waitFor(()=>errors.length>0);assert.equal(latest,original);
 await writeFile(path.join(directory,'goal.mjs'),`export default {id:'GOAL_TEST',label:'Updated goal test',kind:'observational',color:'#77EEAA',inputs:['sensory'],evaluate:()=>({raw:.4})};`);
 await waitFor(()=>latest[0]?.label==='Updated goal test');assert.equal(latest[0].evaluate().raw,.4);
});

test('new startup module supplies evaluator and HUD metadata without editing Java or the observer',async t=> {
 const directory=await mkdtemp(path.join(tmpdir(),'andy-concept-registry-'));t.after(()=>rm(directory,{recursive:true,force:true}));
 await writeFile(path.join(directory,'new.mjs'),`export default {id:'FUTURE',label:'Future concept',kind:'observational',color:'#123456',inputs:['environment_perception.view'],evaluate(f,prior,sensory){return {raw:sensory.environment_perception.view.coverage,contributions:{view_coverage:1}}}};`);
 const extra=await loadObservationalConcepts(directory);assert.equal(extra[0].id,'FUTURE');
 const observer=new ConceptActivationObserver({definitions:[...observationalConcepts,...extra]});
 const sensory={environment_perception:{view:{coverage:1}}};observer.update({},0,sensory);observer.update({},500,sensory);
 const snapshot=observer.snapshot();assert.ok(snapshot.values.FUTURE>.6);
 assert.equal(snapshot.catalog.find(d=>d.id==='FUTURE').label,'Future concept');
 assert.equal(snapshot.catalog.find(d=>d.id==='FUTURE').evaluate,undefined);
 await writeFile(path.join(directory,'duplicate.mjs'),`export {default} from './new.mjs';`);
 await assert.rejects(loadObservationalConcepts(directory),/Duplicate/);
});

test('observer publishes per-concept validity and clean sensory data without echoing scores into input',()=> {
 const body=new EventEmitter();const sent=[];body.notify=(type,payload)=>sent.push(payload);
 const detach=attachConceptObserver(body,{now:()=>1000});
 const frame={connected_to_world:true,player_uuid:'andy',dimension:'minecraft:overworld',values:{CAVE:1},
 environment_perception:{valid:true,coverage:1,sample_id:1,context_id:1,observed_at_ms:1000,features:{sky:1,neighbor_sky:1,terrain:1,SURFACE:1}}};
 body.emit('state.telemetry',frame);
 assert.ok(sent[0].catalog.every(d=>d.kind==='observational'));
 assert.equal(sent[0].concept_observations.SURFACE.valid,true);assert.equal(sent[0].concept_observations.LAVA_POOL.valid,false);
 assert.ok(sent[0].catalog.length>=14);assert.equal(frame.environment_perception.features.SURFACE,1);detach();
});


test('view-derived concept validity follows view evidence rather than environmental coverage',()=> {
 const body=new EventEmitter();let now=1000;
 const descriptor={id:'VIEW_TEST',label:'view',kind:'observational',color:'#123456',inputs:['environment_perception.view'],evidence:'view',evaluate:()=>({raw:1})};
 const detach=attachConceptObserver(body,{definitions:[...observationalConcepts,descriptor],now:()=>now});
 for(const [id,coverage,valid] of [[1,0,true],[2,1,false],[3,1,true]]) {
  body.emit('state.telemetry',{connected_to_world:true,player_uuid:'andy',dimension:'minecraft:overworld',environment_perception:{sample_id:id,context_id:1,observed_at_ms:now,valid:true,coverage:1,features:{},view:{valid,coverage,observed_at_ms:now}}});
  assert.equal(body.conceptActivationSnapshot.concept_observations.VIEW_TEST.valid,id===3);now+=500;
 }
 detach();
});

test('concepts share recursively read-only input while mutation cannot alter another concept or the caller',()=>{
 const base={label:'test',kind:'observational',color:'#123456',inputs:['sensory'],immediate:true};
 const definitions=[{...base,id:'MUTATOR',evaluate(f,prior,s){s.environment_perception.view.coverage=0;return {raw:1};}},
 {...base,id:'READER',evaluate(f,prior,s,e,h){assert.ok(Object.isFrozen(h[0].view));return {raw:s.environment_perception.view.coverage};}}];
 const state={environment_perception:{view:{coverage:1}}},history=[{view:{coverage:1}}];
 const observer=new ConceptActivationObserver({definitions});observer.update({},1000,state,null,history);
 const snapshot=observer.snapshot();assert.equal(snapshot.values.READER,1);assert.equal(state.environment_perception.view.coverage,1);
 assert.ok(snapshot.assessments.MUTATOR.unavailable);assert.equal(history[0].view.coverage,1);
});
