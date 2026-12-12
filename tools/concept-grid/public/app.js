const $=id=>document.getElementById(id);
const board=$('board'),ctx=board.getContext('2d'),chart=$('history'),hc=chart.getContext('2d');
const CELL=48,SIZE=15;
let scenarios=[],world=null,start=null,trace=null,indices=[],cursor=0,timer=null,dirty=false;
const fmt=value=>Number(value).toFixed(3);
const rayCells=Array.from({length:15},(_,i)=>{
  const cell=document.createElement('div');cell.className='ray';cell.innerHTML='<span></span>';cell.title=`Ray ${i+1}`;
  $('vision').append(cell);return cell;
});
function pause(){clearTimeout(timer);timer=null;$('play').textContent='Play';}
function result(text,state='ready'){$('result').textContent=text;$('result').dataset.state=state;}
function current(){return trace?.frames[indices[cursor]];}
function selectScenario(){
  pause();const scenario=scenarios.find(s=>s.id===$('scenario').value);
  world=structuredClone(scenario.world);start=structuredClone(scenario.start);$('heading').value=start.heading;
  trace=null;dirty=false;indices=[];cursor=0;result('Ready');render();
}
async function run(){
  pause();$('run').disabled=true;result('Running…');
  const params=new URLSearchParams({scenario:$('scenario').value,policy:$('policy').value,seed:$('seed').value,
    agent:[start.x,start.y,start.heading].join(','),walls:world.walls.map(p=>p.join(',')).join(';'),
    blobs:world.blobs.map(b=>[b.x,b.y,b.sigma,b.amplitude].join(',')).join(';')});
  try{
    const response=await fetch(`/api/run?${params}`);const data=await response.json();
    if(!response.ok)throw new Error(data.error||'Simulation failed');
    trace=data;dirty=false;cursor=0;filterFrames();
    result(`${trace.state.replaceAll('_',' ')} · ${trace.expanded} ${trace.policy==='exploration'?'actions':'expansions'}`,trace.state);
    render();
  }catch(error){result(error.message,'error');}
  finally{$('run').disabled=false;}
}
function filterFrames(){
  const old=indices[cursor]??0;
  indices=trace?trace.frames.flatMap((f,i)=>$('filter').value==='actual'&&f.phase==='searching'?[]:[i]):[];
  cursor=Math.max(0,indices.findIndex(i=>i>=old));
  $('timeline').max=Math.max(0,indices.length-1);render();
}
function drawPose(p,ghost=false){
  const x=(p.x+.5)*CELL,y=(p.y+.5)*CELL;
  ctx.save();ctx.translate(x,y);
  if(ghost){ctx.strokeStyle='#7399bd';ctx.lineWidth=2;ctx.setLineDash([4,3]);ctx.strokeRect(-17,-17,34,34);ctx.setLineDash([]);}
  else{ctx.fillStyle='#2c77d8';ctx.beginPath();ctx.roundRect(-18,-18,36,36,7);ctx.fill();}
  ctx.rotate(p.heading*Math.PI/2);ctx.fillStyle=ghost?'#7399bd':'#fff';ctx.beginPath();ctx.moveTo(11,0);ctx.lineTo(-6,-7);ctx.lineTo(-3,0);ctx.lineTo(-6,7);ctx.closePath();ctx.fill();ctx.restore();
}
function drawBoard(f){
  ctx.clearRect(0,0,720,720);ctx.fillStyle='#fbfcfb';ctx.fillRect(0,0,720,720);if(!world)return;
  const raw=trace?.frames??[];const eventIndex=raw.findIndex(fr=>fr.phase==='world_changed');
  const vanished=eventIndex>=0&&(indices[cursor]??0)>=eventIndex;
  const walls=new Set(world.walls.map(p=>p.join(',')));
  // Discrete density bands make the Gaussian's rings visible while preserving the cell grid.
  for(let y=0;y<SIZE;y++)for(let x=0;x<SIZE;x++){
    let density=0;
    if(!vanished)for(const b of world.blobs){const d=(x+.5-b.x)**2+(y+.5-b.y)**2;if(d<=9*b.sigma*b.sigma)density=Math.max(density,b.amplitude*Math.exp(-d/(2*b.sigma*b.sigma)));}
    if(density>.002){const band=Math.ceil(density*7)/7;ctx.fillStyle=`rgba(52,133,78,${.07+.72*band})`;ctx.fillRect(x*CELL,y*CELL,CELL,CELL);}
    if(walls.has(`${x},${y}`)){ctx.fillStyle='#697b8c';ctx.fillRect(x*CELL,y*CELL,CELL,CELL);}
  }
  const route=trace?.route??[];
  if(f&&f.phase!=='searching'&&f.phase!=='observing'&&route.length>1){
    ctx.strokeStyle='#2c77d84d';ctx.lineWidth=3;ctx.beginPath();route.forEach((p,i)=>{const x=(p.x+.5)*CELL,y=(p.y+.5)*CELL;i?ctx.lineTo(x,y):ctx.moveTo(x,y);});ctx.stroke();
  }
  ctx.strokeStyle='#cbd4d2';ctx.lineWidth=.8;ctx.beginPath();for(let i=0;i<=SIZE;i++){ctx.moveTo(i*CELL,0);ctx.lineTo(i*CELL,720);ctx.moveTo(0,i*CELL);ctx.lineTo(720,i*CELL);}ctx.stroke();
  if(f){
    const p=f.probe;
    f.rays.forEach(([x,y],i)=>{ctx.strokeStyle=`rgba(199,152,54,${.10+.48*f.vision[i]})`;ctx.lineWidth=1.2;ctx.beginPath();ctx.moveTo((p.x+.5)*CELL,(p.y+.5)*CELL);ctx.lineTo(x*CELL,y*CELL);ctx.stroke();});
    if(f.phase==='searching')drawPose(p,true);
    drawPose(f.agent);
  }else drawPose(start);
}
function ancestry(f){
  if(!f||!trace)return[];
  const lookup=new Map();for(const frame of trace.frames)if(!lookup.has(frame.branch))lookup.set(frame.branch,frame);
  const path=[],seen=new Set();let node=f;
  while(node&&!seen.has(node.branch)){path.push(node);seen.add(node.branch);node=lookup.get(node.parent);}
  return path.reverse();
}
function drawHistory(f){
  hc.clearRect(0,0,620,210);const left=27,top=8,w=579,h=175;
  hc.font='13px system-ui';hc.fillStyle='#8b98a4';hc.strokeStyle='#edf0f2';hc.lineWidth=1;
  for(const value of [0,.5,1]){const y=top+(1-value)*h;hc.fillText(String(value),0,y+4);hc.beginPath();hc.moveTo(left,y);hc.lineTo(left+w,y);hc.stroke();}
  hc.setLineDash([5,5]);hc.strokeStyle='#a2acb6';hc.beginPath();hc.moveTo(left,top+(1-.45)*h);hc.lineTo(left+w,top+(1-.45)*h);hc.stroke();hc.setLineDash([]);
  const path=ancestry(f);
  for(const [key,color] of [['activation','#4b986b'],['off','#ca7068']]){
    hc.strokeStyle=color;hc.lineWidth=2.5;hc.beginPath();path.forEach((p,i)=>{const x=left+(path.length===1?0:i/(path.length-1))*w,y=top+(1-p[key])*h;i?hc.lineTo(x,y):hc.moveTo(x,y);});hc.stroke();
    if(path.length===1){hc.beginPath();hc.arc(left,top+(1-path[0][key])*h,3,0,Math.PI*2);hc.fillStyle=color;hc.fill();}
  }
  hc.fillStyle='#8b98a4';hc.font='12px system-ui';hc.fillText('Observations along this branch',left,205);
  $('historyLabel').textContent=f?.phase==='searching'?'Hypothesis ancestry':'Agent history';
}
function render(){
  const f=current();drawBoard(f);drawHistory(f);
  for(let i=0;i<15;i++){const value=f?.vision[i]??0;rayCells[i].firstElementChild.style.height=`${value*100}%`;rayCells[i].title=`Ray ${i+1}: ${fmt(value)}`;}
  for(const [id,key] of [['tree','activation'],['close','close'],['off','off']]){$(id).textContent=f?fmt(f[key]):'—';$(id+'Meter').value=f?.[key]??0;}
  $('memory').textContent=f?fmt(f.tree):'—';$('confidence').textContent=f?fmt(f.confidence):'—';
  $('workLabel').textContent=trace?.policy==='frontier'?'Search expansions':'Policy actions';
  $('evidence').textContent=f?(f.current?'Current visible evidence':'No current evidence'):'—';
  $('time').textContent=f?`${(f.ms/1000).toFixed(2)} s`:'—';$('expanded').textContent=f?.expanded??'—';
  $('phase').textContent=f?(f.phase==='searching'?'Hypothetical search view':f.phase==='observing'?'Agent observation':f.phase.replaceAll('_',' ')):'Edit world';
  $('reason').textContent=f?.reason??'Run a scenario to inspect its decisions.';
  $('timeline').value=cursor;$('position').textContent=indices.length?`${cursor+1} / ${indices.length}`:'0 / 0';
  $('editHint').textContent=dirty?'World edited. Run again to apply this layout.':'Choose an edit tool and click a cell, then run. Green rings show density, not a supplied goal location.';
}
function step(delta){pause();cursor=Math.max(0,Math.min(indices.length-1,cursor+delta));render();}
function play(){
  if(timer){pause();return;}if(!trace)return;
  if(cursor>=indices.length-1)cursor=0;
  $('play').textContent='Pause';
  const tick=()=>{render();if(cursor>=indices.length-1){pause();return;}timer=setTimeout(()=>{cursor++;tick();},Number($('speed').value));};tick();
}
$('run').addEventListener('click',run);$('reset').addEventListener('click',selectScenario);
$('scenario').addEventListener('change',selectScenario);$('filter').addEventListener('change',()=>{pause();filterFrames();});
$('policy').addEventListener('change',()=>{pause();trace=null;indices=[];cursor=0;result('Policy changed · run to simulate');render();});
$('play').addEventListener('click',play);$('previous').addEventListener('click',()=>step(-1));$('next').addEventListener('click',()=>step(1));
$('timeline').addEventListener('input',()=>{pause();cursor=Number($('timeline').value);render();});
$('heading').addEventListener('change',()=>{start.heading=Number($('heading').value);edited();});
function edited(){pause();trace=null;indices=[];cursor=0;dirty=true;result('Edited · run to simulate');render();}
board.addEventListener('click',event=>{
  const rect=board.getBoundingClientRect(),x=Math.floor((event.clientX-rect.left)/rect.width*SIZE),y=Math.floor((event.clientY-rect.top)/rect.height*SIZE);
  if(x<0||x>=SIZE||y<0||y>=SIZE)return;
  const tool=$('tool').value,key=`${x},${y}`;
  if(tool==='inspect')return;
  if(tool==='agent'){
    if(world.walls.some(p=>p.join(',')===key)){result('Choose an open cell for the agent','error');return;}
    start={x,y,heading:Number($('heading').value)};
  }
  if(tool==='tree'){
    const sigma=Number($('sigma').value);if(!Number.isFinite(sigma)||sigma<.3||sigma>3){result('Blob σ must be 0.3–3','error');return;}
    if(world.blobs.length>=12){result('At most 12 blobs','error');return;}
    world.blobs.push({x:x+.5,y:y+.5,sigma,amplitude:1});
  }
  if(tool==='wall'){
    if(start.x===x&&start.y===y){result('Move the agent before placing a wall here','error');return;}
    const index=world.walls.findIndex(p=>p.join(',')===key);index<0?world.walls.push([x,y]):world.walls.splice(index,1);
  }
  if(tool==='erase'){
    world.walls=world.walls.filter(p=>p.join(',')!==key);
    world.blobs=world.blobs.filter(b=>Math.floor(b.x)!==x||Math.floor(b.y)!==y);
  }
  edited();
});
$('export').addEventListener('click',()=>{
  if(!trace){result('Run a scenario before exporting','error');return;}
  const url=URL.createObjectURL(new Blob([JSON.stringify(trace,null,2)],{type:'application/json'}));
  const link=document.createElement('a');link.href=url;link.download=`concept-grid-${trace.scenario}-seed-${trace.seed}.json`;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
});
try{
  const response=await fetch('/api/scenarios');if(!response.ok)throw new Error('Unable to load scenarios');scenarios=await response.json();
  for(const scenario of scenarios){const option=document.createElement('option');option.value=scenario.id;option.textContent=scenario.title;$('scenario').append(option);}
  selectScenario();await run();
}catch(error){result(error.message,'error');}
