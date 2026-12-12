import { EventEmitter } from 'node:events';
import assert from 'node:assert/strict';
import test from 'node:test';
import { NativeCommandRouter } from '../../src/native/command_router.js';
import { ConceptActivationObserver } from '../../src/native/concept_activation.js';
import { treeContributions } from '../../src/native/tree_concept.js';

test('walktotree has no coordinate payload, correlates its terminal outcome and records movement', async () => {
    const body=new EventEmitter(), requests=[]; let finish;
    body.request=async(type,payload)=>{
        requests.push({type,payload});
        if(type==='task.walktotree') {
            body.emit('task.status',{task:'conceptgrow_navigation',request_id:'old',state:'succeeded'});
            body.emit('task.status',{task:'conceptgrow_navigation',request_id:payload.request_id,state:'running',phase:'discovering'});
            finish=()=>body.emit('task.status',{task:'conceptgrow_navigation',request_id:payload.request_id,state:'succeeded',goal:{x:7,y:63,z:4}});
        }
        return {status:'accepted'};
    };
    let resolved=false;
    const pending=new NativeCommandRouter(body).execute('/andy walktotree()',{waitForCompletion:true}).then(r=>{resolved=true;return r;});
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(resolved,false);
    assert.deepEqual(Object.keys(requests.find(r=>r.type==='task.walktotree').payload),['request_id']);
    finish();assert.equal((await pending).state,'succeeded');
    assert.deepEqual(requests.map(r=>r.type),['trajectory.start','task.walktotree','trajectory.stop']);
    assert.equal(body.listenerCount('task.status'),0);
    for(const line of ['/nd WALKTOTREE( )','!walktotree()']) await new NativeCommandRouter(body).execute(line);
    assert.ok(!requests.some(r=>['planner.goto','task.conceptgrow_to','planner.conceptgrow'].includes(r.type)));
});
test('walktotree propagates no-target failure, rejects arguments and cancels on timeout', async()=>{
    const body=new EventEmitter(),requests=[];
    body.request=async(type,payload)=>{requests.push(type);if(type==='task.walktotree')body.emit('task.status',{task:'conceptgrow_navigation',request_id:payload.request_id,state:'failed',reason:'TREE_DESTINATION_NOT_FOUND:search_limit'});return {};};
    const router=new NativeCommandRouter(body);
    await assert.rejects(router.execute('walktotree()',{waitForCompletion:true,recordMotionTrajectory:false}),/TREE_DESTINATION_NOT_FOUND/);
    for(const line of ['walktotree','walktotree(1)','walktotree(1,2,3)']) await assert.rejects(router.execute(line),/usage: walktotree\(\)/);
    assert.equal(body.listenerCount('task.status'),0);
    body.request=async(type)=>{requests.push(type);return {};};
    const keepAlive=setTimeout(()=>{},100);
    try{await assert.rejects(router.execute('walktotree()',{waitForCompletion:true,recordMotionTrajectory:false,timeoutMs:10}),/timed out/);assert.equal(requests.at(-1),'task.cancel');}finally{clearTimeout(keepAlive);}
    assert.equal(body.listenerCount('task.status'),0);
});
test('TREE spatial navigation evidence no longer activates the observed TREE concept',()=>{
    const observer=new ConceptActivationObserver();observer.update({log:.65,leaves:.65},0);
    assert.equal(observer.values.TREE,0);
    assert.deepEqual(treeContributions(1,1),{LOG:.35,LEAVES:.4});
    const logOnly=new ConceptActivationObserver();logOnly.update({log:1},0);
    assert.equal(logOnly.values.TREE,0);
});
