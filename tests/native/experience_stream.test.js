import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { ExperienceStream } from '../../src/native/experience_stream.js';
import internal from '../../src/native/observational_concepts/internal.js';
import { attachConceptObserver } from '../../src/native/concept_activation.js';
import { NativeRunLogger } from '../../src/native/run_logger.js';
import { BodyClient } from '../../src/native/body_client.js';
import { parseConceptLog, createConceptRecording, conceptRouteTrack, conceptBankAt } from '../../tools/graphml-visualizer/public/concept-replay.js';
import { liveConceptStates } from '../../tools/graphml-visualizer/public/concept-live.js';
import { ConceptPublication, readConceptPublication } from '../../src/native/concept_publication.js';

const context={world_id:'fixture-world',player_uuid:'andy',dimension:'minecraft:overworld',context_id:'life-1',connected_to_world:true};
function fixture() {
    let seq=0;
    const event=(type,data={},at=1000,source='body',ctx=context)=>({schema:'andy_experience_event_v1',stream_id:'body-1',
        sequence:++seq,id:`body-1:${seq}`,type,source,context:ctx,data,observed_at_ms:at,client_tick:seq,
        monotonic_nanos:String(BigInt(at)*1000000n)});
    const batch=(...events)=>({schema:'andy_experience_batch_v1',stream_id:'body-1',events,last_sequence:seq,first_available_sequence:1,gap:false});
    const sample=(at=1000,fields={})=>event('body.sample',{x:0,y:64,z:0,air:300,health:20,on_ground:true,submerged_in_water:false,...fields},at);
    return {event,batch,sample};
}
const evaluate=(id,e)=>internal.find(d=>d.id===id).evaluate({}, {}, {}, e);

test('applied mining span records observed duration and result, without treating intent as success',()=>{
    const f=fixture(),stream=new ExperienceStream({now:()=>5000});
    stream.ingest(f.batch(f.sample(),f.event('action.requested',{command_type:'motor.set'},1000),
        f.event('motor.applied',{motor_source:'AUTONOMOUS',motor:{attack:true},raycast:{x:1,y:64,z:0}},1000),
        f.sample(2000),f.event('block.change_observed',{x:1,y:64,z:0,before_air:false,after_air:true},4000),
        f.event('motor.applied',{motor_source:'NEUTRAL',motor:{}},5000),f.sample(5000)));
    const snapshot=stream.request();assert.equal(snapshot.spans.length,1);assert.equal(snapshot.spans[0].duration_ms,4000);
    assert.equal(snapshot.spans[0].outcome,'block_removal_observed');assert.equal(snapshot.spans[0].observed_changes.length,1);
    assert.equal(evaluate('SATISFACTION',snapshot).raw,0);
    snapshot.spans[0].controls.push('forged');assert.deepEqual(stream.request().spans[0].controls,['attack']);
});

test('fear and relief require danger then observed recovery, not merely visible water or released safety',()=>{
    const f=fixture();let now=1000;const stream=new ExperienceStream({now:()=>now});
    stream.ingest(f.batch(f.sample()));assert.equal(evaluate('FEAR',stream.request()).raw,0);assert.equal(evaluate('RELIEF',stream.request()).raw,0);
    now=1500;stream.ingest(f.batch(f.event('body.low_air',{air:40},now),f.sample(now,{air:40,submerged_in_water:true}),
        f.event('safety.changed',{active:true,previous:{active:false}},now,'water_safety')));
    assert.equal(evaluate('FEAR',stream.request()).raw,1);assert.equal(evaluate('RELIEF',stream.request()).raw,0);
    now=2000;stream.ingest(f.batch(f.event('safety.changed',{active:false,previous:{active:true}},now,'water_safety'),f.sample(now,{air:40})));
    assert.equal(evaluate('RELIEF',stream.request()).raw,0);
    now=2500;stream.ingest(f.batch(f.event('body.breathing_recovered',{air:100},now),f.sample(now,{air:100})));
    assert.equal(evaluate('RELIEF',stream.request()).raw,1);
    assert.equal(stream.request().episodes.find(e=>e.source==='incident:breathing').outcome,'recovered');
    now=5000;assert.equal(stream.request().available,false);assert.equal(evaluate('RELIEF',stream.request()).unavailable,true);
});

test('frustration joins same-goal failures and clears after success; task completion supports satisfaction',()=>{
    const f=fixture();let now=1000;const stream=new ExperienceStream({now:()=>now});stream.ingest(f.batch(f.sample()));
    const attempt=(outcome,target)=>{
        now+=100;stream.ingest(f.batch(f.event('system.changed',{state:'running',target,requested:1},now,'task:collect_blocks')));
        now+=100;stream.ingest(f.batch(f.event('system.changed',{state:outcome,target,requested:1,previous:{state:'running'},reason:'fixture outcome'},now,'task:collect_blocks'),f.sample(now)));
    };
    const goal={x:10,y:64,z:0};attempt('failed',goal);attempt('failed',{x:20,y:64,z:0});
    assert.equal(evaluate('FRUSTRATION',stream.request()).raw,0);
    attempt('failed',goal);assert.equal(evaluate('FRUSTRATION',stream.request()).raw,.7);
    attempt('succeeded',goal);assert.equal(evaluate('FRUSTRATION',stream.request()).raw,0);
    assert.equal(evaluate('SATISFACTION',stream.request()).raw,1);
    assert.equal(stream.request().episodes.filter(e=>e.outcome==='failed').length,3);
});

test('dimension changes, death and gaps cannot become success or revive old relief',()=>{
    const f=fixture();let now=1000;const stream=new ExperienceStream({now:()=>now});
    stream.ingest(f.batch(f.sample(),f.event('system.changed',{state:'running',goal:{x:1,y:1,z:1}},now,'planner')));
    now=1500;const next={...context,dimension:'minecraft:the_nether',context_id:'life-2'};
    stream.ingest(f.batch(f.event('body.sample',{health:20,air:300,submerged_in_water:false},now,'body',next)));
    assert.equal(stream.request().episodes.length,0);assert.equal(stream.episodes[0].outcome,'context_changed');
    assert.equal(evaluate('RELIEF',stream.request()).raw,0);
    now=1600;stream.ingest(f.batch(f.event('body.died',{health:0},now,'body',next),f.event('body.sample',{health:0,air:300},now,'body',next)));
    assert.equal(stream.request().available,false);
    stream.disconnect();assert.equal(stream.request().available,false);assert.equal(stream.request().coverage.gaps.length,1);
});

test('overlapping replay is deduplicated and missing events explicitly interrupt active episodes',()=>{
    const f=fixture(),stream=new ExperienceStream({now:()=>1000});
    const first=f.batch(f.sample(),f.event('system.changed',{state:'running'},1000,'task:digdown'));
    stream.ingest(first);stream.ingest(first);assert.equal(stream.events.length,2);
    f.event('missing');stream.ingest(f.batch(f.sample()));
    assert.equal(stream.request().coverage.gaps.length,1);assert.equal(stream.episodes[0].outcome,'missing_body_events');
});

test('persistent journal survives restart with interrupted checkpoints and explicit older-memory retrieval',async t=>{
    const dir=await mkdtemp(path.join(os.tmpdir(),'andy-experience-'));t.after(()=>rm(dir,{recursive:true,force:true}));
    const f=fixture(),stream=await new ExperienceStream({now:()=>1000}).openJournal(dir);
    stream.ingest(f.batch(f.sample(),f.event('system.changed',{state:'running',goal:{x:1,y:1,z:1}},1000,'task:digdown')));
    await stream.flush(); // Simulate abrupt restart without calling close().
    const restored=await new ExperienceStream({now:()=>2000}).openJournal(dir);
    assert.equal(restored.request().available,false);assert.equal(restored.episodes.at(-1).outcome,'cognition_restarted');
    assert.equal(restored.recall({...context,source:'task:digdown'}).length,1);
    assert.equal(restored.recall({...context,world_id:'different'}).length,0);
    await stream.close();await restored.close();
    const text=(await Promise.all((await readdir(dir)).map(file=>readFile(path.join(dir,file),'utf8')))).join('');
    assert.match(text,/andy_experience_event_v1/);assert.match(text,/cognition_restarted/);
});

test('experience changes ignite concepts with unchanged environmental sample and reach HUD, chain logs, web and replay',async t=>{
    const dir=await mkdtemp(path.join(os.tmpdir(),'andy-internal-integration-'));t.after(()=>rm(dir,{recursive:true,force:true}));
    let now=1000;const f=fixture(),body=new EventEmitter();body.experience=new ExperienceStream({now:()=>now});body.notify=()=>{};
    const publication=new ConceptPublication(path.join(dir,'latest.json'));
    const detach=attachConceptObserver(body,{now:()=>now,onSnapshot:(s,at)=>publication.publish(s,at)});t.after(detach);
    const logger=new NativeRunLogger({rootDir:dir});logger.attachBodyTelemetry(body);
    body.emit('state.telemetry',{connected_to_world:true,player_uuid:'andy',dimension:'minecraft:overworld',
        environment_perception:{sample_id:1,context_id:1,observed_at_ms:now,valid:true,coverage:1,features:{}}});
    body.experience.ingest(f.batch(f.sample()));
    now=1500;body.experience.ingest(f.batch(f.event('body.low_air',{air:40},now),f.sample(now,{air:40,submerged_in_water:true})));
    const frame=body.conceptActivationSnapshot;
    assert.ok(frame.values.FEAR>.6);assert.equal(frame.concept_observations.FEAR.valid,true);
    assert.equal(frame.catalog.find(d=>d.id==='FEAR').group,'internal');assert.ok(frame.assessments.FEAR.evidence_ids.length);
    await publication.flush();const live=await readConceptPublication(publication.file,now);
    const web=liveConceptStates([{id:'internal:FEAR',kind:'internal'}],live,now);assert.equal(web.get('internal:FEAR').available,true);
    assert.equal(liveConceptStates([{id:'internal:FEAR',kind:'internal'}],live,5000).get('internal:FEAR').available,false);
    logger.finish('success');
    const text=await readFile(logger.debugLogPath,'utf8');const records=text.split('\n').filter(l=>l.startsWith('[CONCEPT_ACTIVATION]'));
    assert.ok(records.some(l=>JSON.parse(l.slice(21)).activation_changes.some(c=>c.id==='FEAR'&&c.value>.6)));
    const recording=createConceptRecording([parseConceptLog(records.join('\n'))]);
    assert.ok(recording.defaultRoute);assert.equal(recording.conceptGroups.FEAR,'internal');
    const track=conceptRouteTrack(recording,recording.defaultRoute);const bank=conceptBankAt(track,recording.duration);
    assert.ok(bank.concepts.FEAR.activation>.6);assert.ok(bank.concepts.FEAR.evidence_ids.length);
    assert.equal(bank.active.FEAR,true);assert.equal(body.experience.events.some(e=>/activation/.test(e.type)),false);
});

test('BODY replay requests paginate, correlate concurrent replies and always detach listeners',async()=>{
    const body=new BodyClient(),f=fixture();const first=f.sample(),second=f.sample(1500);
    let calls=0;body.request=async(type,payload)=>{
        assert.equal(type,'experience.events.request');calls++;
        queueMicrotask(()=>body.emit('experience.events.response',{...f.batch(calls===1?first:second),request_id:payload.request_id}));
        return {ok:true};
    };
    await body.requestExperience();assert.equal(calls,2);assert.equal(body.experience.events.length,2);
    assert.equal(body.listenerCount('experience.events.response'),0);
});
