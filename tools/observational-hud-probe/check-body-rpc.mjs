import { BodyClient } from '../../src/native/body_client.js';
import { writeFile,access } from 'node:fs/promises';
import assert from 'node:assert/strict';
const root=process.argv[2] ?? '/private/tmp/andy-observation-hud-validation';
const client=new BodyClient({socketPath:root+'/actual-body.sock',requestTimeoutMs:5000});
const delay=ms=>new Promise(r=>setTimeout(r,ms));
let connected=false;
try {
 for(let i=0;i<300;i++) {
  try {await access(root+'/actual-body.sock');await client.connect();connected=true;break;}catch{await delay(100);}
 }
 assert.ok(connected,'isolated BODY starts');
 await new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(new Error('No fresh sensory world sample')),45000);
  const listener=state=>{if(state.connected_to_world&&state.environment_perception?.valid){clearTimeout(timer);client.off('state.telemetry',listener);resolve();}};
  client.on('state.telemetry',listener);
 });
 let received=0;const unsubscribe=client.perception.subscribe(()=>received++);
 const latest=await client.perception.requestLatest();
 assert.equal(latest.available,true);assert.equal(latest.snapshot.schema,'andy_sensory_snapshot_v1');
 for(const name of ['values','assessments','catalog','planner','conceptgrow_navigation','task','replay'])assert.equal(latest.snapshot[name],undefined,name);
 assert.equal(latest.snapshot.environment_perception.view.ray_count,49);
 assert.equal(latest.category,undefined);
 assert.equal(latest.snapshot.pose,undefined);
 const [eyes, body] = await Promise.all([
  client.perception.exteroception.requestLatest(),
  client.perception.proprioception.requestLatest(),
 ]);
 assert.equal(eyes.available,true);
 assert.equal(eyes.snapshot.ray_count,49);
 assert.equal(eyes.snapshot.lava_patch,undefined);
 assert.equal(body.available,true);
 assert.equal(body.snapshot.pose,'stand');
 for (const vector of [body.snapshot.position,body.snapshot.velocity]) {
  assert.deepEqual(Object.keys(vector),['x','y','z']);
  assert.ok(Object.values(vector).every(Number.isFinite));
 }
 const scopedHistory=await client.perception.proprioception.requestHistory();
 assert.ok(scopedHistory.samples.length>0);
 assert.ok(scopedHistory.samples.some(sample=>sample.sample_id===body.snapshot.sample_id && sample.pose==='stand'));
 await delay(1100);const history=await client.requestPerception({history:true});
 assert.ok(history.samples.length>=2&&history.samples.length<=20);assert.ok(received>=2);
 unsubscribe();assert.ok(client.perception.history().length>=2);
 const experience=await client.requestExperience();
 assert.equal(experience.schema,'andy_experience_window_v1');assert.equal(experience.available,true);
 assert.ok(experience.events.some(e=>e.type==='body.sample'));
 assert.ok(experience.events.every(e=>!e.type.includes('activation')));
 const result={pass:true,experience_rpc:true,experience_events:experience.events.length,schema:latest.snapshot.schema,rays:49,received,history_samples:history.samples.length,activation_fields_present:false};
 await writeFile(root+'/body-rpc-result.json',JSON.stringify(result,null,2));
 console.log('SENSORY_RPC_PROBE PASS full and scoped latest/history, existing subscription, standing pose');
} finally {client.close();}
