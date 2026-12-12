/** View slots are transient; world-cell IDs and evidence links explain shared concept support. */
export function cellFrame(frame,now=Date.now()) {
  const body=frame?.embodied_concepts, map=body?.cell_attribution;
  const age=now-body?.observation_at_ms;
  const available=Boolean(frame?.available&&body?.valid&&body.owner==='andy'&&map&&age>=-1000&&age<=1500);
  return {available,body,map:map??{},cells:available?(map.view_cells??[]).slice(0,49):[]};
}
const el=(tag,text)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;return node;};
export function mountCellAttribution(root) {
  root.classList.add('cell-panel');
  const title=el('h3','Where the concept comes from'),status=el('p','Waiting for body evidence');
  const controls=el('div'),label=el('label','Concept '),picker=el('select');picker.setAttribute('aria-label','Cell concept');
  for(const id of ['TREE','LOG','LEAVES','WATER','LAVA_POOL']){const option=el('option',id);option.value=id;picker.append(option);}
  const file=el('input');file.type='file';file.accept='.json';file.setAttribute('aria-label','Load recorded body or concept frame');
  label.append(picker);controls.append(label,file);
  const note=el('p','Brightness shows supporting connection weight, not a causal share of activation. Outlined cells belong to the attended region; the center cross marks the crosshair.');
  const layout=el('div');layout.className='cell-layout';
  const grid=el('div');grid.className='cell-grid';grid.setAttribute('aria-label','7 by 7 concept support');
  const detail=el('pre','Select a cell to inspect its observed block and concept connections.');detail.className='cell-detail';
  const metrics=el('p');metrics.className='cell-metrics';
  layout.append(grid,detail);root.append(title,status,controls,note,metrics,layout);
  let frame=null,selected=24,recorded=false;
  function render() {
    const stamp=recorded?frame?.embodied_concepts?.observation_at_ms:Date.now();
    const state=cellFrame(frame,stamp),body=state.body,alignment=body?.alignment;
    status.textContent=state.available?(recorded||body?.fixture_source?'Recorded observation · not live':'Live body evidence'):'Body cell evidence unavailable / stale';
    root.dataset.available=String(state.available);
    metrics.textContent=state.available?`Goal: ${body.goal_concept??body.goal_context??'none'} · base OFF ${(body.base_OFF??0).toFixed(3)} · OFF ${(body.values?.OFF??0).toFixed(3)} · CLOSE ${(body.values?.CLOSE??0).toFixed(3)}${body.values?.DIGSITE!=null?` · DIGSITE ${body.values.DIGSITE.toFixed(3)} · GOAL ${(body.values.GOAL??0).toFixed(3)}`:''}${alignment?.available?` · gaze error ${alignment.yaw_error.toFixed(1)}° yaw / ${alignment.pitch_error.toFixed(1)}° pitch · alignment OFF ${alignment.alignment_OFF.toFixed(3)} · region switches ${alignment.region_switches}${alignment.interruption_owner?' · owner: '+alignment.interruption_owner:''}`:''}`:'';
    const names=new Set([...picker.options].map(o=>o.value));
    for(const cell of state.cells)for(const name of Object.keys(cell.support??{})) {
      if(/^[A-Z][A-Z0-9_]{0,47}$/.test(name)&&!names.has(name)){const option=el('option',name);option.value=name;picker.append(option);names.add(name);}
    }
    grid.replaceChildren();
    for(let i=0;i<49;i++) {
      const cell=state.cells.find(c=>c.id===i),regional=['SURFACE','CAVE','EDGE','ELEVATION','DIGSITE','GOAL'].includes(picker.value);
      const unknown=regional&&!((cell?.concept_coverage?.[picker.value]??cell?.regional_coverage)>=.5),weight=unknown?0:cell?.support?.[picker.value]??0;
      const button=el('button');button.type='button';button.className='view-cell';button.dataset.id=String(i);
      button.dataset.support=String(weight);button.dataset.attended=String(Boolean(cell?.attended));
      button.setAttribute('aria-pressed',String(selected===i));button.disabled=!state.available;
      button.style.background=weight>0?`rgba(54,175,133,${.2+.8*Math.min(1,weight)})`:'var(--cell-empty,#243345)';
      button.append(el('span',i===24?'✛':`${Math.floor(i/7)},${i%7}`),el('small',cell?.block_type?.replace('minecraft:','')??cell?.type??'—'),el('small',unknown?'?':weight>0?weight.toFixed(2):'·'));
      button.title=`Cell ${i}: ${cell?.block_type??cell?.type??'unavailable'}; ${picker.value} support ${weight}`;
      button.onclick=()=>{selected=i;render();};grid.append(button);
    }
    const cell=state.cells.find(c=>c.id===selected);
    const block=state.map.world_cells?.find(b=>b.world_cell_id===cell?.world_cell_id);
    detail.textContent=state.available?JSON.stringify({view_cell:cell??null,world_cell:block??null,pooling:state.map.pooling,attribution_kind:state.map.attribution_kind,alignment:alignment??null},null,2):'No current cell contribution is available. A saved frame can be loaded above.';
  }
  picker.onchange=render;
  file.onchange=async()=>{try{
    const input=JSON.parse(await file.files[0].text());
    const body=input.embodied_concepts??input.terminal?.embodied_concepts??input.state?.embodied_concepts??input;
    frame={available:true,embodied_concepts:body};recorded=true;render();
  }catch(error){status.textContent=`Could not load observation: ${error.message}`;}};
  return {update(next){if(!recorded){frame=next;render();}},setConcept(id){if([...picker.options].some(o=>o.value===id)){picker.value=id;render();}},resume(){recorded=false;render();}};
}
