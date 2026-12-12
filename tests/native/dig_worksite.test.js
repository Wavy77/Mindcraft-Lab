import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { readFile } from 'node:fs/promises';
import { NativeCommandRouter } from '../../src/native/command_router.js';
import { expandNativeProcedures } from '../../src/native/procedural_chains.js';
import { ConceptActivationObserver } from '../../src/native/concept_activation.js';

test('find worksite is a correlated concept task without starting a digging motor',async()=>{
 const body=new EventEmitter(),calls=[];body.request=async(type,payload)=>{calls.push({type,payload});return {};};
 const router=new NativeCommandRouter(body);await router.execute('/andy !findDigWorksite()');
 assert.equal(calls.length,1);assert.equal(calls[0].type,'task.find_dig_worksite');assert.ok(calls[0].payload.request_id);
 await assert.rejects(router.execute('!findDigWorksite(3)'),/usage/);
});
test('starter kit and furnace composition select ground before the unchanged descent primitive',async()=>{
 const entries=JSON.parse(await readFile(new URL('../../bots/andy/native_chains.json',import.meta.url))).entries;
 for(const entry of expandNativeProcedures(entries).filter(e=>['starter_kit','starter_kit_with_furnace'].includes(e.procedure))) {
  const nodes=entry.instruction_chain_nodes,index=nodes.findIndex(n=>n.id==='dig_down_until_stoneish');
  assert.ok(index>0);assert.equal(nodes[index-1].command,'!findDigWorksite()');
  assert.equal(nodes[index].command,'!digDownUntilStoneish()');
  assert.equal(nodes[index-1].success_edge_target,nodes[index].id);
 }
});
test('new native concepts enter the existing observer catalog automatically, with per-row unknown evidence preserved',()=>{
 const observer=new ConceptActivationObserver();
 const state={connected_to_world:true,embodied_concepts:{owner:'andy',valid:true,coverage:1,observation_at_ms:1000,
  values:{FUTURE_NATIVE:.92,GOAL:.8,EDGE:0,ELEVATION:0},concept_observations:{EDGE:{valid:false,coverage:0,observation_at_ms:1000},GOAL:{valid:true,coverage:1,observation_at_ms:1000}}}};
 observer.update({},1000,state);const frame=observer.snapshot();
 assert.equal(frame.catalog.find(d=>d.id==='FUTURE_NATIVE').kind,'observational');assert.equal(frame.values.FUTURE_NATIVE,.92);
 assert.equal(frame.values.GOAL,.8);assert.ok(frame.assessments.EDGE.unavailable);
 state.embodied_concepts.values.FUTURE_NATIVE=.2;observer.update({},1050,state);assert.equal(observer.snapshot().values.FUTURE_NATIVE,.2);
});
