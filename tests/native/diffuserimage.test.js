import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { NativeCommandRouter } from '../../src/native/command_router.js';

test('diffuserimage inspects historical coordinates without starting a task, trajectory or planner',async()=>{
    const body=new EventEmitter(),requests=[];
    body.request=async(type,payload)=>{
        requests.push({type,payload});
        body.emit('planner.diffuserimage',{request_id:'old',state:'written'});
        body.emit('planner.diffuserimage',{request_id:payload.request_id,state:'written',match_count:2,resampled:false,contact_sheets:['/tmp/views.png']});
        return {};
    };
    for(const command of ['/andy diffuserimage(10,63,-2)','/andy diffsuerimage(10,63,-2)']) {
        const report=await new NativeCommandRouter(body).execute(command,{waitForCompletion:true});
        assert.equal(report.match_count,2);assert.equal(report.resampled,false);
        assert.deepEqual(requests.at(-1).payload.goal,{x:10,y:63,z:-2});
    }
    assert.deepEqual(requests.map(r=>r.type),['planner.diffuserimage','planner.diffuserimage']);
    assert.equal(body.listenerCount('planner.diffuserimage'),0);
});
test('unsampled positions do not cause a fresh observation and failures remove response listeners',async()=>{
    const body=new EventEmitter();let state='not_sampled';
    body.request=async(type,payload)=>{body.emit('planner.diffuserimage',{request_id:payload.request_id,state,reason:'NO_FROZEN_DIFFUSER_RUN',resampled:false});return {};};
    const router=new NativeCommandRouter(body);
    assert.equal((await router.execute('diffuserimage(0,0,0)')).state,'not_sampled');
    state='failed';await assert.rejects(router.execute('diffuserimage(0,0,0)'),/NO_FROZEN_DIFFUSER_RUN/);
    assert.equal(body.listenerCount('planner.diffuserimage'),0);
    for(const line of ['diffuserimage()','diffuserimage(a,1,2)','diffuserimage(0,0,0,1)'])
        await assert.rejects(router.execute(line),/usage:/);
});

test('physics diffuser keeps literal feet coordinates on its independent preview event', async () => {
    const body = new EventEmitter(), requests = [];
    body.request = async (type, payload) => {
        requests.push({ type, payload });
        body.emit('planner.physicsdiffuser', { request_id: 'old', state: 'preview' });
        body.emit('planner.physicsdiffuser', {
            request_id: payload.request_id,
            state: type.endsWith('.clear') ? 'cleared' : 'growing',
            executed: false,
        });
        return {};
    };
    const router = new NativeCommandRouter(body);
    const preview = await router.execute('/andy physicsdiffuser(12.37,64.5,-7.2)', { waitForCompletion: true });
    assert.equal(preview.state, 'growing');
    assert.equal(preview.executed, false);
    assert.deepEqual(requests[0].payload.goal, { x: 12.37, y: 64.5, z: -7.2 });
    assert.equal((await router.execute('/andy slowphysicsdiffuser(12.37,64.5,-7.2)', { waitForCompletion: true })).state, 'growing');
    assert.equal(requests[1].payload.slow, true);
    assert.deepEqual(requests[1].payload.goal, requests[0].payload.goal);
    assert.equal((await router.execute('/andy physicsdiffuserclear()', { waitForCompletion: true })).state, 'cleared');
    assert.deepEqual(requests.map(request => request.type), ['planner.physicsdiffuser', 'planner.physicsdiffuser', 'planner.physicsdiffuser.clear']);
    assert.equal(body.listenerCount('planner.physicsdiffuser'), 0);
    await assert.rejects(router.execute('physicsdiffuser(1,2)'), /usage:/);
});
