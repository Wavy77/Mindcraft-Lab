import { EventEmitter } from 'node:events';
import test from 'node:test';
import assert from 'node:assert/strict';
import { NativeCommandRouter } from '../../src/native/command_router.js';
import { spatialConcept, spatialActivation, spatialContributions } from '../../src/native/spatial_concepts.js';
import { evaluateLavaPool } from '../../src/native/lava_pool_concept.js';
import { treeContributions } from '../../src/native/tree_concept.js';

test('quoted getto selects the named concept without supplying coordinates or a separate planner',async()=>{
    for(const [line,name] of [['/andy getto("LAVA_POOL")','LAVA_POOL'],["/nd !GeTTo('lava pool')",'LAVA_POOL'],
        ['getto(tree)','TREE'],['/andy !getto(lava_pool)','LAVA_POOL'],['getto("lavapool")','LAVA_POOL'],['getto("TREE")','TREE'],['gettotree()','TREE'],['getnearlavapool()','LAVA_POOL']]) {
        const body=new EventEmitter(),calls=[];
        body.request=async(type,payload)=>{calls.push({type,payload});return {status:'accepted'};};
        await new NativeCommandRouter(body).execute(line);
        assert.equal(calls.length,1);assert.equal(calls[0].type,'task.goto_concept');
        assert.equal(calls[0].payload.concept,name);assert.equal(typeof calls[0].payload.request_id,'string');
        assert.equal(calls[0].payload.goal,undefined);
    }
});

test('concept getto correlates completion and uses the existing trajectory, failure and cancellation flow',async()=>{
    const body=new EventEmitter(),calls=[];let finish;
    body.request=async(type,payload)=>{
        calls.push(type);
        if(type==='task.goto_concept') {
            body.emit('task.status',{task:'conceptgrow_navigation',request_id:'previous',state:'succeeded'});
            finish=()=>body.emit('task.status',{task:'conceptgrow_navigation',request_id:payload.request_id,state:'succeeded',goal_concept:'LAVA_POOL'});
        }
        return {};
    };
    let done=false;const router=new NativeCommandRouter(body);
    const task=router.execute('getto("LAVA_POOL")',{waitForCompletion:true}).then(value=>{done=true;return value;});
    await new Promise(resolve=>setImmediate(resolve));assert.equal(done,false);finish();assert.equal((await task).goal_concept,'LAVA_POOL');
    assert.deepEqual(calls,['trajectory.start','task.goto_concept','trajectory.stop']);assert.equal(body.listenerCount('task.status'),0);
    const keepAlive=setTimeout(()=>{},100);
    try {await assert.rejects(router.execute('getto("TREE")',{waitForCompletion:true,recordMotionTrajectory:false,timeoutMs:10}),/timed out/);}
    finally {clearTimeout(keepAlive);}
    assert.equal(calls.at(-1),'task.cancel');assert.equal(body.listenerCount('task.status'),0);
});

test('coordinate getto stays on resource approach and malformed/unknown concept calls fail before dispatch',async()=>{
    const body=new EventEmitter(),calls=[];body.request=async(type,payload)=>{calls.push({type,payload});return {};};
    const router=new NativeCommandRouter(body);
    for(const line of ['getto(1,2,3)','getto([1,2,3])'])await router.execute(line);
    assert.ok(calls.every(c=>c.type==='planner.getto'));assert.deepEqual(calls[0].payload.goal,{x:1,y:2,z:3});
    const before=calls.length;
    for(const line of ['getto("FEAR")','getto("not_a_concept")','getto("LAVA_POOL",1)','getto("TREE"); getto(1,2,3)','getnearlavapool(1)'])
        await assert.rejects(router.execute(line),/concept|usage/);
    assert.equal(calls.length,before);
});

test('observation and navigation reference the same concept descriptors, coefficients and thresholds',()=>{
    assert.equal(spatialConcept('lava pool'),spatialConcept('LAVA_POOL'));
    assert.equal(spatialConcept('LAVA_POOL').rule.walk_threshold,.6);
    assert.deepEqual(treeContributions(.65,.65),spatialContributions('TREE',{log:.65,leaves:.65}));
    assert.equal(spatialActivation('TREE',{log:.65,leaves:.65}),.487);
    for(const features of [{},{lava_pool_known:1,lava_pool_area:1,lava_pool_breadth:0},
        {lava_pool_known:1,lava_pool_area:.75,lava_pool_breadth:2/3},{lava_pool_known:1,lava_pool_area:1,lava_pool_breadth:1}])
        assert.equal(evaluateLavaPool(features).raw,spatialActivation('LAVA_POOL',features));
});
