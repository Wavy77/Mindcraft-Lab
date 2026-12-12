import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { readFile } from 'node:fs/promises';
import { evaluateLavaScenarios, LAVA_SCENARIOS, FLOWDANGER_THRESHOLD } from '../../src/native/lava_pool_scenarios.js';
import { experienceFromTelemetry, attachConceptObserver } from '../../src/native/concept_activation.js';
import { portalPinCoordinate, PORTAL_AIR_CLEARANCE_COORDS } from '../../src/native/portal_action_log.js';
import { buildPortalSymbolicTopology } from '../../src/native/portal_symbolic_plan.js';
import { projectPortalSymbolicChain } from '../../src/native/portal_chain_projection.js';

const sample = time => ({connected_to_world:true,player_uuid:'andy',dimension:'minecraft:overworld',
    environment_perception:{valid:true,coverage:1,observed_at_ms:time,sample_id:time,
        view:{valid:true,coverage:1,sample_id:time,observed_at_ms:time,
            lava_patch:{valid:true,observed_at_ms:time,source_blocks:64,span_x:8,span_z:8,seed:{x:0,y:64,z:0}},
            blocks:Array.from({length:16},(_,i)=>({x:i%4,y:64,z:Math.floor(i/4),block:'minecraft:lava',
                fluid:'minecraft:lava',face:'up',distance:1})),
            rays:Array.from({length:49},()=>({direction:{y:.5},type:'miss'}))}}});

test('soft associations excite danger and suppress burial without eligibility branches',()=>{
    const f={lava_scene_known:1,lava_pool_area:1,lava_pool_breadth:1,
        lava_scene_open:.5,lava_scene_top:.3,lava_scene_wall:.4,lava_scene_surround:.5,lava_scene_near:.5};
    const base=evaluateLavaScenarios(f);
    assert.ok(evaluateLavaScenarios(f,{ISOLATED:1}).FLOWDANGER.raw>base.FLOWDANGER.raw);
    assert.ok(evaluateLavaScenarios(f,{SURFACEPOOL:1}).BURIEDPOOL.raw<base.BURIEDPOOL.raw);
    assert.ok(evaluateLavaScenarios(f,{WALL:1}).FLOWDANGER.raw<base.FLOWDANGER.raw);
    const nearby=evaluateLavaScenarios({...f,lava_scene_surround:.501});
    assert.ok(Math.abs(nearby.FLOWDANGER.raw-base.FLOWDANGER.raw)<.002);
    for(const assessment of Object.values(evaluateLavaScenarios({}, {ISOLATED:1,OPEN:1}))) assert.equal(assessment.raw,0);
});

test('existing perception stream alone lights the network, publishes provenance and expires',()=>{
    const body=new EventEmitter(), sent=[];let now=1000;
    body.notify=(_type,payload)=>sent.push(payload);
    const detach=attachConceptObserver(body,{now:()=>now});
    try {
        for(;now<=11000;now+=500) body.emit('state.telemetry',sample(now));
        const current=sent.at(-1);
        for(const name of LAVA_SCENARIOS) assert.ok(name in current.values,name);
        assert.ok(current.values.FLOWDANGER>=FLOWDANGER_THRESHOLD);
        assert.ok(current.values.SURFACEPOOL>current.values.BURIEDPOOL);
        assert.ok(current.edges['ISOLATED->FLOWDANGER']>0);
        assert.ok(current.concept_observations.LAVA_SCENARIOS.valid);
        const base=sample(now), poisoned={...base,world:{scan:'forbidden'},portal:{flowdanger:0},
            raycast:{type:'block',block:'stone'},environment_perception:{...base.environment_perception,
                features:{lava_scene_wall:1,lava_scene_surround:0,lava_scene_known:0}}};
        const onlyScenes=f=>Object.fromEntries(Object.entries(f).filter(([key])=>key.startsWith('lava_')));
        assert.deepEqual(onlyScenes(experienceFromTelemetry(poisoned,now)),onlyScenes(experienceFromTelemetry(base,now)));
        const oldView=sample(now);oldView.environment_perception.view.observed_at_ms=0;
        assert.equal(experienceFromTelemetry(oldView,now).lava_scene_known,0);
        const stale=sample(now);stale.environment_perception.view.lava_patch.observed_at_ms=0;
        body.emit('state.telemetry',stale);
        assert.equal(sent.at(-1).concept_observations.LAVA_SCENARIOS.valid,false);
        body.emit('disconnected');
        for(const name of LAVA_SCENARIOS) assert.equal(sent.at(-1).values[name],0);
    } finally {detach();}
});

test('pin frame is right/up/away, rotated with the template; containment never overlaps air clearances',async()=>{
    const pin={x:100,y:64,z:200}, offset=[1,1,2];
    const expected=[{x:98,y:65,z:201},{x:99,y:65,z:198},{x:102,y:65,z:199},{x:101,y:65,z:202}];
    for(const [i,rotation] of [0,90,180,270].entries()) {
        assert.deepEqual(portalPinCoordinate(pin,rotation,offset),expected[i]);
        const template=await readFile(`bots/andy/functional logs/portal_rot${rotation}.txt`,'utf8');
        const plan=buildPortalSymbolicTopology(template,{anchor:pin,rotation});
        const gated=plan.actions.filter(a=>a.fields.activation_gate);
        assert.equal(gated.length,4);
        const cells=gated.filter(a=>a.type==='place_block');
        assert.equal(cells.length,3);
        assert.deepEqual(cells.map(a=>a.fields.pin_offset_right_up_away),[[1,1,2],[0,1,3],[-1,1,2]]);
        for(const cell of cells) {
            assert.equal(cell.fields.activation_gate.threshold,FLOWDANGER_THRESHOLD);
            assert.equal(cell.fields.result_predicate,'scaffold_requirement');
            assert.equal(cell.fields.require_sneak,true);
            assert.ok(!plan.actions.slice(1,1+PORTAL_AIR_CLEARANCE_COORDS.length)
                .some(a=>JSON.stringify(a.fields.result_coord)===JSON.stringify(cell.fields.result_coord)));
        }
        const water=plan.actions.findIndex(a=>a.id==='place_top_casting_water');
        assert.equal(plan.actions[water-1].id,'ensure_flow_containment_3');
        assert.equal(plan.actions[water-5].id,'recover_initial_water');
        assert.equal(plan.actions[0].fields.required_scaffold_blocks,6);
        assert.equal(gated[0].fields.required_scaffold_blocks,0);
        const projection=projectPortalSymbolicChain(plan);
        assert.ok(projection.instruction_chain_nodes.filter(a=>a.activation_gate)
            .every(a=>a.action_lines[0].includes('otherwise skip')));
    }
});
