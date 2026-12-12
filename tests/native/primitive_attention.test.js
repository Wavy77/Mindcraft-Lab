import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {attachConceptObserver} from '../../src/native/concept_activation.js';

test('native primitive catalog and muting override raw feature presence without changing unrelated concepts',()=>{
 const body=new EventEmitter(),sent=[];body.notify=(type,payload)=>sent.push(payload);
 const detach=attachConceptObserver(body,{now:()=>1000,watchCatalog:false});
 const native={owner:'andy',valid:true,coverage:1,revision:1,observation_at_ms:1000,
  primitive_attention:{intensity:0,capacity:8,slots:[]},catalog:[{id:'BLOCK_ABCD',label:'example:no_semantics',primitive:true,block_id:'example:no_semantics'}],
  values:{LOG:0,LEAVES:1,WATER:0,BLOCK_ABCD:1,EDGE:.8},concept_observations:{
   LOG:{valid:false,state:'muted',coverage:1,observation_at_ms:1000,weights:{existence:0,closeness:0,quantity:0}},
   LEAVES:{valid:true,state:'active',request_owner:'task:TREE',coverage:1,observation_at_ms:1000,weights:{existence:1,closeness:0,quantity:0}},
   BLOCK_ABCD:{valid:true,state:'active',request_owner:'random',coverage:1,observation_at_ms:1000,weights:{existence:1,closeness:0,quantity:0}},
   WATER:{valid:false,state:'muted',coverage:1,observation_at_ms:1000}}};
 body.emit('state.telemetry',{connected_to_world:true,player_uuid:'andy',dimension:'overworld',embodied_concepts:native,
  environment_perception:{valid:true,coverage:1,sample_id:1,observed_at_ms:1000,features:{},view:{valid:true,coverage:1,observed_at_ms:1000,features_source:'eye_ray_grid_v1',features:{log:.65,leaves:.65,water:1}}}});
 const frame=body.conceptActivationSnapshot;assert.equal(frame.values.LOG,0);assert.equal(frame.concept_observations.LOG.valid,false);assert.equal(frame.concept_observations.LOG.state,'muted');
 assert.equal(frame.values.LEAVES,1);assert.equal(frame.values.BLOCK_ABCD,1);assert.equal(frame.values.EDGE,.8);
 assert.equal(frame.catalog.find(d=>d.id==='BLOCK_ABCD').label,'example:no_semantics');assert.equal(frame.catalog.find(d=>d.id==='BLOCK_ABCD').group,'observed');
 assert.equal(sent[0].values.BLOCK_ABCD,1);assert.equal(sent[0].primitive_attention.capacity,8);assert.equal(sent[0].embodied_concepts,undefined);
 assert.ok(sent.every(s=>!s.command&&!s.motor));detach();
});
