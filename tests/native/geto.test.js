import { EventEmitter } from 'node:events';
import test from 'node:test';
import assert from 'node:assert/strict';
import { NativeCommandRouter } from '../../src/native/command_router.js';
import { ConceptActivationObserver, attachConceptObserver } from '../../src/native/concept_activation.js';
import { observationalConcepts } from '../../src/native/observational_concepts.js';

test('geto accepts bare or quoted concepts and dispatches an independent body task',async()=>{
    const body=new EventEmitter(),calls=[];
    body.request=async(type,payload)=>{calls.push({type,payload});return {};};
    const router=new NativeCommandRouter(body);
    for(const input of ['/andy !geto(tree)','geto("TREE")',"!GeTo('tree')"])await router.execute(input);
    assert.equal(calls.length,3);
    assert.ok(calls.every(c=>c.type==='task.geto'&&c.payload.concept==='TREE'&&c.payload.request_id&&!c.payload.goal));
    for(const input of ['geto(1,2,3)','geto(tree,4)','geto("FEAR")','geto(tree);geto(tree)'])
        await assert.rejects(router.execute(input),/concept|usage/);
    assert.equal(calls.length,3);
});

test('geto completes only for its own request and uses the existing cancellation flow',async()=>{
    const body=new EventEmitter(),calls=[];let finish;
    body.request=async(type,payload)=>{
        calls.push(type);
        if(type==='task.geto') {
            body.emit('task.status',{task:'geto',request_id:'old',state:'succeeded'});
            finish=()=>body.emit('task.status',{task:'geto',request_id:payload.request_id,state:'succeeded',reason:'CLOSE_THRESHOLD_REACHED'});
        }
        return {};
    };
    const router=new NativeCommandRouter(body);
    const result=router.execute('geto(tree)',{waitForCompletion:true});
    await new Promise(resolve=>setImmediate(resolve));finish();
    assert.equal((await result).reason,'CLOSE_THRESHOLD_REACHED');
    assert.deepEqual(calls,['trajectory.start','task.geto','trajectory.stop']);
    const keepAlive=setTimeout(()=>{},100);
    try {await assert.rejects(router.execute('geto(tree)',{waitForCompletion:true,timeoutMs:10,recordMotionTrajectory:false}),/timed out/);}
    finally {clearTimeout(keepAlive);}
    assert.equal(calls.at(-1),'task.cancel');
    assert.equal(body.listenerCount('task.status'),0);
});

test('every route concept is a separate descriptor and actual body signals publish without smoothing',()=>{
    const ids=['DOWNHILL','UPHILL','GOINGUP','DIGDOWN','DIGSIDE','BRIDGE','TUNNELING','OFFDIRECTION','SWITCHMOTOR','UNCERTAINTY','CLOSE','OFF'];
    const definitions=observationalConcepts.filter(d=>ids.includes(d.id));
    assert.equal(definitions.length,ids.length);assert.equal(new Set(definitions.map(d=>d.source)).size,ids.length);
    const observer=new ConceptActivationObserver();
    const state={connected_to_world:true,embodied_concepts:{owner:'andy',valid:true,coverage:1,observation_at_ms:1000,values:{OFF:.8,CLOSE:.1,GOINGUP:.7,TREE:.45}}};
    observer.update({},1000,state);
    assert.equal(observer.snapshot().values.GOINGUP,.7);assert.equal(observer.snapshot().values.OFF,.8);
    state.embodied_concepts.values={OFF:.1,CLOSE:.8,GOINGUP:0,TREE:.7};
    observer.update({},1000,state);
    assert.equal(observer.snapshot().values.CLOSE,.8);assert.equal(observer.snapshot().values.OFF,.1);
    assert.equal(observer.snapshot().values.TREE,.7);assert.equal(observer.snapshot().values.GOINGUP,0);
    observer.update({},3000,state);
    assert.equal(observer.snapshot().values.CLOSE,0);assert.ok(observer.snapshot().assessments.CLOSE.unavailable);
});

test('body revisions update even with a cached environment sample and do not enter sensory history',()=>{
    const body=new EventEmitter(),publications=[];let now=1000;
    body.notify=(type,payload)=>publications.push(payload);
    const detach=attachConceptObserver(body,{now:()=>now});
    const state={connected_to_world:true,player_uuid:'andy',dimension:'overworld',environment_perception:{sample_id:1,valid:true,observed_at_ms:1000,coverage:1,features:{}},
        embodied_concepts:{owner:'andy',valid:true,coverage:1,observation_at_ms:1000,revision:1,values:{OFF:.9,CLOSE:0}}};
    body.emit('state.telemetry',state);
    now=1050;state.embodied_concepts={...state.embodied_concepts,revision:2,observation_at_ms:1050,values:{OFF:.3,CLOSE:.7}};
    body.emit('state.telemetry',state);
    assert.equal(publications.length,2);assert.equal(publications[1].values.CLOSE,.7);
    assert.ok(publications[1].concept_observations.CLOSE.valid);
    assert.equal(publications[1].concept_observations.CLOSE.observation_at_ms,1050);
    detach();
});
