import {EventEmitter} from 'node:events';
import test from 'node:test';
import assert from 'node:assert/strict';
import {NativeCommandRouter} from '../../src/native/command_router.js';
import {nativeChainInternals} from '../../src/native/chain_runner.js';

test('harvestTree reuses collection dispatch and the existing inventory completion contract',async()=>{
    const body=new EventEmitter(),calls=[];
    body.request=async(type,payload)=>{calls.push({type,payload});if(type==='task.collect_blocks')body.emit('task.status',{task:'collect_blocks',implementation:'concept_tree_harvest',state:'succeeded',collected:3,reason:'requested_blocks_collected',selected_log_type:'birch_log',selected_plank_type:'birch_planks'});return {};};
    const router=new NativeCommandRouter(body);
    const result=await router.execute('/andy harvestTree(3)',{waitForCompletion:true,recordMotionTrajectory:false});
    assert.equal(result.state,'succeeded');assert.equal(result.collected,3);
    const bindings={};nativeChainInternals.captureBindings(result,bindings);
    assert.equal(nativeChainInternals.resolvePlaceholders('!craftRecipe("{{selected_plank_type}}", 3)',bindings),'!craftRecipe("birch_planks", 3)');
    assert.equal(bindings.selected_log_type,'birch_log');assert.equal(bindings.selected_door_type,'birch_door');
    assert.equal(calls.length,1);assert.equal(calls[0].type,'task.collect_blocks');assert.equal(calls[0].payload.block,'any_log');assert.equal(calls[0].payload.count,3);
    for(const line of ['harvestTree(0)','harvestTree(65)','harvestTree(1.2)','harvestTree()','harvestTree(3);geto(tree)'])await assert.rejects(router.execute(line),/usage|Unsupported|syntax/i);
    assert.equal(calls.length,1);
});
