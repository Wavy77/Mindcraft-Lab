import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { attachConceptObserver } from '../../src/native/concept_activation.js';
import { cellFrame } from '../../tools/graphml-visualizer/public/cell-attribution.js';

test('cell viewer requires fresh actual-body evidence and clears its cells on staleness',()=>{
  const frame={available:true,embodied_concepts:{owner:'andy',valid:true,observation_at_ms:1000,
    cell_attribution:{view_cells:[{id:24,support:{TREE:.35}}]}}};
  assert.equal(cellFrame(frame,1000).cells.length,1);
  assert.equal(cellFrame(frame,3000).available,false);assert.equal(cellFrame(frame,3000).cells.length,0);
  frame.embodied_concepts.owner='diffuser';assert.equal(cellFrame(frame,1000).available,false);
});
test('attribution and base/alignment OFF publish atomically alongside actual concept activations',()=>{
  const body=new EventEmitter(),frames=[],publications=[];
  body.notify=(type,frame)=>frames.push(frame);
  const detach=attachConceptObserver(body,{now:()=>1000,onSnapshot:s=>publications.push(s)});
  const evidence={owner:'andy',valid:true,coverage:1,observation_at_ms:1000,revision:1,
    values:{TREE:.227,OFF:.6,CLOSE:.12},base_OFF:.5,alignment:{available:true,alignment_OFF:.4},
    cell_attribution:{view_cells:[{id:24,world_cell_id:'session:1,64,2',support:{TREE:.35}}]}};
  body.emit('state.telemetry',{connected_to_world:true,player_uuid:'andy',dimension:'overworld',embodied_concepts:evidence,
    environment_perception:{valid:true,coverage:1,sample_id:1,observed_at_ms:1000,features:{}}});
  assert.equal(frames.length,1);assert.equal(frames[0].values.TREE,.227);assert.equal(frames[0].values.OFF,.6);
  assert.equal(frames[0].embodied_concepts,undefined);
  assert.equal(publications[0].embodied_concepts.base_OFF,.5);
  evidence.cell_attribution.view_cells[0].support.TREE=0;
  assert.equal(publications[0].embodied_concepts.cell_attribution.view_cells[0].support.TREE,.35);
  assert.equal(cellFrame({available:true,...publications[0]},1000).cells.length,1);
  detach();
});
