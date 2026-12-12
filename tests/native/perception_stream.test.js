import test from 'node:test';
import assert from 'node:assert/strict';
import { PerceptionStream, sensorySnapshot } from '../../src/native/perception_stream.js';
import { BodyClient } from '../../src/native/body_client.js';
import { experienceFromTelemetry } from '../../src/native/perception_features.js';

const state = (id=1,time=1000) => ({ connected_to_world:true,player_uuid:'andy',dimension:'minecraft:overworld',
 x:1,client_keys:{attack:false},selected_item:{item:'minecraft:stone',count:1},
 environment_perception:{valid:true,coverage:.7,context_id:1,sample_id:id,observed_at_ms:time,
 features:{sky:1,enclosure:0},view:{valid:true,observed_at_ms:time,ray_count:49,eye:{x:1,y:2,z:3},
 rays:[{type:'block',direction:{x:0,y:0,z:1},block:{x:1,y:2,z:4}}],
 blocks:[{x:1,y:2,z:4,block:'minecraft:stone',fluid:'empty',face:'north',distance:1}],
 lava_patch:{valid:true,source_blocks:16,span_x:4,span_z:4,observed_at_ms:time}}}});

test('sensory projection strips concept/planner output even when injected inside features and hits',()=> {
 const input=state();input.values={SURFACE:1};input.planner={concepts:{CAVE:1}};input.environment_perception.concept_scores={CAVE:1};
 input.environment_perception.features.SURFACE=1;input.environment_perception.features.log=1;
 input.environment_perception.view.blocks[0].activation=.9;
 const before=JSON.stringify(input),clean=sensorySnapshot(input,1000);
 assert.equal(clean.values,undefined);assert.equal(clean.planner,undefined);
 assert.equal(clean.environment_perception.concept_scores,undefined);
 assert.equal(clean.environment_perception.features.SURFACE,undefined);
 assert.equal(clean.environment_perception.view.blocks[0].activation,undefined);
 assert.equal(clean.coverage,.7);assert.deepEqual(clean.environment_perception.view.eye,{x:1,y:2,z:3});
 assert.equal(experienceFromTelemetry(input,1000).log,0);
 assert.equal(JSON.stringify(input),before);
});

test('subscriptions share stable sample identities, replay, detach and isolate returned mutations',()=> {
 let now=1000;const stream=new PerceptionStream({now:()=>now});let received=0;
 const detach=stream.subscribe(s=>{received++;s.environment_perception.features.sky=0;});
 let independent;const detachSecond=stream.subscribe(s=>independent=s.environment_perception.features.sky);
 stream.capture(state());assert.equal(independent,1);detachSecond();const repeated=state();repeated.x=999;stream.capture(repeated);
 assert.equal(received,1);assert.equal(stream.latest().snapshot.x,1);
 assert.equal(stream.latest().snapshot.environment_perception.features.sky,1);
 const latest=stream.latest();latest.snapshot.x=-1;assert.equal(stream.latest().snapshot.x,1);
 detach();now=1500;stream.capture(state(2,now));assert.equal(received,1);
 let replay=0;stream.subscribe(()=>replay++)();assert.equal(replay,1);
 now=4000;assert.equal(stream.latest().stale,true);assert.equal(stream.latest().available,false);
});

test('history is bounded and clears on world/session change',()=> {
 const stream=new PerceptionStream();for(let i=0;i<30;i++)stream.capture(state(i,1000+i*500),1000+i*500);
 assert.equal(stream.history(15500).length,20);
 stream.capture({...state(31,16000),dimension:'minecraft:the_nether'},16000);
 assert.equal(stream.history(16000).length,1);assert.equal(stream.history(30000).length,0);
 stream.clear();assert.equal(stream.latest().snapshot,null);
});

test('concurrent explicit requests correlate replies and always remove listeners',async()=> {
 const body=new BodyClient({requestTimeoutMs:100});
 const calls=[];body.request=async(type,payload)=>{calls.push({type,payload});return {status:'accepted'};};
 const first=body.requestPerception(),second=body.requestPerception({history:true});
 assert.equal(calls[0].type,'perception.snapshot.request');assert.equal(calls[1].type,'perception.snapshot.history');
 body.emit('perception.snapshot.response',{request_id:calls[1].payload.request_id,samples:[]});
 body.emit('perception.snapshot.response',{request_id:calls[0].payload.request_id,snapshot:{valid:true}});
 assert.equal((await first).snapshot.valid,true);assert.deepEqual((await second).samples,[]);
 assert.equal(body.listenerCount('perception.snapshot.response'),0);
 body.request=async()=>{throw new Error('offline');};await assert.rejects(body.requestPerception(),/offline/);
 assert.equal(body.listenerCount('perception.snapshot.response'),0);body.close();
});

test('category views use the existing request channel and leave unscoped requests unchanged', async () => {
 const body = new BodyClient();
 const calls = [];
 body.request = async (type, payload, timeoutMs) => {
  calls.push({ type, ...payload, timeoutMs });
  const reply = { request_id: payload.request_id };
  if (payload.category) reply.category = payload.category;
  body.emit('perception.snapshot.response', reply);
 };
 const full = await body.perception.requestLatest();
 const proprioception = await body.perception.proprioception.requestLatest({ timeoutMs: 125 });
 const exteroception = await body.perception.exteroception.requestHistory();
 const terrain = await body.perception.terrainRays.requestLatest();
 const terrainHistory = await body.perception.terrainRays.requestHistory();
 assert.equal(full.category, undefined);
 assert.equal(Object.hasOwn(calls[0], 'category'), false);
 assert.equal(calls[0].type, 'perception.snapshot.request');
 assert.equal(proprioception.category, 'proprioception');
 assert.equal(calls[1].type, 'perception.snapshot.request');
 assert.equal(calls[1].timeoutMs, 125);
 assert.equal(exteroception.category, 'exteroception');
 assert.equal(calls[2].type, 'perception.snapshot.history');
 assert.equal(terrain.category, 'terrain_rays');
 assert.equal(terrainHistory.category, 'terrain_rays');
 assert.equal(calls[3].type, 'perception.snapshot.request');
 assert.equal(calls[4].type, 'perception.snapshot.history');

 body.request = async (_type, payload) => {
  body.emit('perception.snapshot.response', { request_id: payload.request_id });
 };
 await assert.rejects(body.perception.proprioception.requestLatest(), /did not return perception category/);
 assert.equal(body.listenerCount('perception.snapshot.response'), 0);
 body.close();
});
