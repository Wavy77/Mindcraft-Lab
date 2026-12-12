import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {createConceptAttentionControl,isLocalConceptRequest} from '../concept-attention.js';

test('monitor only sends the correlated concept-attention operation and always closes its peer',async()=>{
 const body=new EventEmitter(),calls=[];let closed=0;
 body.connect=async()=>{};body.close=()=>closed++;
 body.request=async(type,payload)=>{calls.push({type,payload});body.emit('concept.attention.response',{request_id:'other',primitive_attention:{wrong:true}});body.emit('concept.attention.response',{request_id:payload.request_id,primitive_attention:{intensity:payload.intensity??0,capacity:8}});};
 const control=createConceptAttentionControl({makeBody:()=>body});
 assert.deepEqual(await control({intensity:1}),{available:true,primitive_attention:{intensity:1,capacity:8}});
 await control();assert.equal(calls[0].type,'concept.attention.request');assert.equal(calls[0].payload.operation,'set_exploration');assert.equal(calls[1].payload.operation,'status');assert.equal(closed,2);
 assert.equal(body.listenerCount('concept.attention.response'),0);
});
test('invalid slider payloads never connect or dispatch anything',async()=>{
 let connected=0;const control=createConceptAttentionControl({makeBody:()=>{connected++;throw Error('should not connect');}});
 for(const input of [{intensity:-1},{intensity:2},{intensity:NaN},{intensity:'1'},{intensity:1,command:'go'},{operation:'request'}])await assert.rejects(control(input));
 assert.equal(connected,0);
});
test('disconnection and timeout clear listeners without a motor or command fallback',async()=>{
 const body=new EventEmitter();let closed=0;body.connect=async()=>{};body.close=()=>closed++;body.request=async()=>{};
 await assert.rejects(createConceptAttentionControl({makeBody:()=>body,timeoutMs:10})({intensity:.5}),/timed out/);
 assert.equal(closed,1);assert.equal(body.listenerCount('concept.attention.response'),0);
});
test('only same-origin loopback JSON settings can mutate attention',()=>{
 const req={socket:{localPort:8766,remoteAddress:'127.0.0.1'},headers:{host:'127.0.0.1:8766',origin:'http://127.0.0.1:8766','content-type':'application/json'}};
 assert.ok(isLocalConceptRequest(req,'127.0.0.1'));assert.ok(isLocalConceptRequest({...req,headers:{host:req.headers.host}},'127.0.0.1',false));
 assert.equal(isLocalConceptRequest({...req,headers:{...req.headers,origin:'https://elsewhere.test'}},'127.0.0.1'),false);
 assert.equal(isLocalConceptRequest(req,'0.0.0.0'),false);
});
