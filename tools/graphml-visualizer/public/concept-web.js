import { mountCellAttribution } from './cell-attribution.js';
import { liveConceptStates } from './concept-live.js';
const element = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

export async function mountConceptWeb(root) {
  const response = await fetch('/api/concept-web');
  if (!response.ok) throw new Error((await response.json()).error || 'Could not load implemented concepts');
  const catalog = await response.json();
  const shell = element('section', 'cw-shell');
  const header = element('header', 'cw-header');
  const liveStatus=element('span','','Waiting for cognition');
  header.append(element('h2', '', 'Concept Web'), liveStatus);
  const cellsLink=element('a','','Visual concept cells ↗');cellsLink.href='/place-cells.html';header.append(cellsLink);
  const summary = element('p', 'cw-summary', `${catalog.nodes.filter(n=>n.kind==='route').length} route concepts · ${catalog.nodes.filter(n=>n.kind==='observe').length} observed concepts · ${catalog.nodes.filter(n=>n.kind==='internal').length} internal concepts · ${catalog.nodes.filter(n=>n.kind==='motor').length} motor functions / skills`);
  const toolbar = element('div', 'cw-toolbar');
  const scope = element('select');
  scope.setAttribute('aria-label', 'Concept Web scope');
  for (const [value,label] of [['all','All concepts & motors'],['exploration','OFF exploration policy'],['route','Concept routing'],['physics','Physics diffuser'],['observe','Observed concepts'],['internal','Internal concepts & experience'],['motor','Motor functions & inputs']]) {
    const option=element('option','',label); option.value=value; scope.append(option);
  }
  const picker=element('select'); picker.setAttribute('aria-label','Inspect a concept or motor');
  picker.append(element('option','','Inspect a concept or motor…'));
  picker.firstChild.value='';
  for (const n of catalog.nodes.filter(n=>n.kind!=='input')) {
    const option=element('option','',`${n.label} · ${n.kind==='internal'?'internal':n.kind==='observe'?'observed':n.kind==='route'?'route concept':n.status}`);
    option.value=n.id; picker.append(option);
  }
  const fit=element('button','','Fit'); fit.type='button';
  const focus=element('button','','Focus connections'); focus.type='button'; focus.disabled=true;
  const reset=element('button','','Reset'); reset.type='button';
  toolbar.append(scope,picker,focus,fit,reset);
  const legend=element('div','cw-legend');
  for(const [kind,label] of [['association','Declared concept → motor'],['control','Possible motor input'],['dispatch','Explicit execution / composition'],['simulation','Ghost motor candidate'],['context','Context / route assessment'],['evidence','Excitation'],['inhibition','Suppression'],['gate','Activation / decision gate']]) legend.append(element('span',`cw-key ${kind}`,label));
  const viewport=element('div','cw-viewport');
  const graph=element('div','cw-graph'); graph.setAttribute('aria-label','Implemented concept and motor wiring diagram'); viewport.append(graph);
  const hint=element('p','cw-hint','Drag nodes to arrange · scroll to zoom · drag background to pan · select a node or wire to inspect its reason and source.');
  const details=element('section','cw-details'); details.setAttribute('aria-live','polite');
  const cellsRoot=element("div");const cellsPanel=mountCellAttribution(cellsRoot);
  shell.append(header,summary,toolbar,legend,hint,viewport,details,cellsRoot); root.replaceChildren(shell);
  const baseLabels=new Map(catalog.nodes.map(n=>[n.id,n.label]));
  const colors={internal:'#e9a8ce',experience:'#c4a5e8',route:'#6bcdaa',observe:'#8fa7ec',policy:'#dab67e',motor:'#79bfea',input:'#b5c2cc',heading:'#9daab6'};
  let selected=null, focused=false, visible=true, liveFrame=null, liveStates=new Map(), liveTimer, polling=false;
  const cy=window.cytoscape({container:graph,elements:[],minZoom:.28,maxZoom:2.5,wheelSensitivity:.18,style:[
    {selector:'node',style:{label:'data(label)','background-color':'#192b32','border-color':n=>colors[n.data('kind')],'border-width':1.4,color:'#e6eff5',width:185,height:34,shape:'round-rectangle','font-family':'system-ui','font-size':12,'text-valign':'center','text-wrap':'wrap','text-max-width':174}},
    {selector:'node[kind="observe"]',style:{'background-color':'#22283c'}},
    {selector:'node[kind="internal"]',style:{'background-color':'#35263a'}},
    {selector:'node.cw-energized',style:{'background-color':'#725278','border-color':'#ffd3ee','border-width':3}},
    {selector:'node[kind="route"]',style:{'background-color':'#172e29'}},
    {selector:'node[kind="policy"]',style:{'background-color':'#322d21'}},
    {selector:'node[status="unwired"], node[status="stub"]',style:{'border-style':'dashed','background-color':'#25282c',color:'#a2aeb8'}},
    {selector:'node[kind="heading"]',style:{'background-opacity':0,'border-width':0,'font-size':13,'font-weight':650,color:'#95a6b6'}},
    {selector:'edge',style:{width:1.25,'curve-style':'bezier','target-arrow-shape':'triangle','arrow-scale':.65,'line-color':'#536879','target-arrow-color':'#536879','opacity':.55,'overlay-padding':9}},
    {selector:'edge[kind="association"]',style:{width:2.8,'line-color':'#6bcdaa','target-arrow-color':'#6bcdaa',opacity:1}},
    {selector:'edge[kind="control"]',style:{'line-color':'#69a9d2','target-arrow-color':'#69a9d2'}},
    {selector:'edge[kind="simulation"]',style:{width:2,'line-color':'#c396f2','target-arrow-color':'#c396f2','line-style':'dashed',opacity:.9}},
    {selector:'edge[kind="context"]',style:{'line-style':'dotted',opacity:.35}},
    {selector:'edge[kind="dispatch"], edge[kind="composition"]',style:{'line-style':'dashed','line-color':'#d6b075','target-arrow-color':'#d6b075'}},
    {selector:'edge[kind="evidence"], edge[kind="composition"]',style:{'curve-style':'unbundled-bezier','control-point-distances':95,'control-point-weights':.5}},
    {selector:'edge[kind="inhibition"]',style:{'line-color':'#d87b8c','target-arrow-color':'#d87b8c','target-arrow-shape':'tee','curve-style':'unbundled-bezier','control-point-distances':-95,'control-point-weights':.5}},
    {selector:'edge[kind="evidence"]',style:{'line-color':'#96b9f0','target-arrow-color':'#96b9f0'}},
    {selector:'edge[kind="gate"]',style:{'line-color':'#e9aa67','target-arrow-color':'#e9aa67','line-style':'dashed',width:2}},
    {selector:'.cw-dim',style:{opacity:.12}},
    {selector:'.cw-lit',style:{opacity:1,'z-index':10}},
    {selector:'node:selected',style:{'border-width':3,'border-color':'#fff'}},
    {selector:'edge:selected',style:{width:4,opacity:1}},
  ]});
  function inspect(data) {
    if(data.concept_id)cellsPanel.setConcept(data.concept_id);
    details.replaceChildren();
    details.append(element('strong','',data.label || `${catalog.nodes.find(n=>n.id===data.source)?.label} → ${catalog.nodes.find(n=>n.id===data.target)?.label}`));
    details.append(element('span','cw-status',data.status || data.kind));
    details.append(element('p','',data.detail || data.reason));
    const live=liveStates.get(data.id);
    if(live) {
      details.append(element('p','',live.available?`Activation ${live.value.toFixed(2)} · ${live.reason || 'Current observation'}`:`Activation unavailable or stale${live.reason?` · ${live.reason}`:''}`));
      if(live.evidence_ids.length)details.append(element('code','cw-source',`Evidence samples: ${live.evidence_ids.join(', ')}`));
      if(live.target)details.append(element('p','',`Attention: ${live.target.block} at ${live.target.x}, ${live.target.y}, ${live.target.z}${Number.isFinite(live.distance_m)?` · ${live.distance_m.toFixed(2)} m`:''}${Number.isFinite(live.closing_rate_mps)?` · closing ${live.closing_rate_mps.toFixed(2)} m/s`:''}`));
    }
    for(const source of data.sources || []) details.append(element('code','cw-source',source));
    if(data.kind==='route' && !catalog.edges.some(e=>e.source===data.id && e.kind==='association')) details.append(element('p','cw-context-note','No direct motor association is registered for this concept.'));
  }
  function initialDetails() {
    inspect({label:'How to read the wires',status:'Source map',detail:'Green wires are declared concept-to-motor associations. Dotted wires contribute context to route assessment. Amber wires require explicit execution or compose existing functions. Blue wires show possible motor outputs; phase and readiness determine actual inputs. Dashed motor nodes are unwired planner skills or stubs. Observed and route concepts have separate identities, even when their names match.',sources:[]});
  }
  function highlight(item) {
    cy.elements().removeClass('cw-dim cw-lit');
    if(!item || item.empty()) return;
    const lit=item.closedNeighborhood();
    // For a selected concept, carry its direct motor wire through to primitive inputs.
    item.outgoers('node[kind="motor"]').forEach(m=>lit.merge(m.outgoers()));
    cy.elements().not(lit).not('node[kind="heading"]').addClass('cw-dim'); lit.addClass('cw-lit');
  }
  const physicsPolicy='policy:physics-diffuser';
  const physicsNodes=new Set([physicsPolicy]);
  catalog.edges.filter(edge=>edge.source===physicsPolicy||edge.target===physicsPolicy)
    .forEach(edge=>{physicsNodes.add(edge.source);physicsNodes.add(edge.target);});
  function draw() {
    let nodes=catalog.nodes.filter(n=>scope.value==='all' || scope.value==='physics' && physicsNodes.has(n.id) || scope.value==='exploration' && (n.id==='policy:geto'||n.id.startsWith('policy:explore-')||['internal:OFF','internal:CLOSE','internal:GOINGUP','internal:DIGDOWN','internal:DIGSIDE','internal:BRIDGE','observe:TREE','experience:body-concepts','input:W','input:LOOK'].includes(n.id)) || scope.value==='route' && (n.kind==='route'||n.kind==='policy'||n.kind==='input'||n.kind==='motor'&&n.status==='wired') || scope.value==='observe' && n.kind==='observe' || scope.value==='internal' && (n.kind==='internal'||n.kind==='experience') || scope.value==='motor' && (n.kind==='motor'||n.kind==='input'));
    if(focused && selected) {
      const ids=new Set([selected]);
      catalog.edges.filter(e=>(e.source===selected||e.target===selected) && !(selected.startsWith('route:') && e.kind==='context' && catalog.edges.some(link=>link.source===selected&&link.kind==='association'))).forEach(e=>{ids.add(e.source);ids.add(e.target);});
      catalog.edges.filter(e=>ids.has(e.source)&&e.kind==='control').forEach(e=>ids.add(e.target));
      nodes=catalog.nodes.filter(n=>ids.has(n.id));
    }
    const groups=[['experience','Experience inputs'],['internal','Internal concepts'],['observe','Observed concepts'],['route','Route concepts'],['motor','Motor functions / skills'],['input','Primitive inputs']].filter(([kind])=>nodes.some(n=>n.kind===kind));
    if(nodes.some(n=>n.kind==='policy')) groups.splice(groups.findIndex(g=>g[0]==='motor'),0,['policy','Decision / dispatch']);
    const maxRows=Math.max(...groups.map(([kind])=>nodes.filter(n=>n.kind===kind).length));
    graph.style.width=`${Math.max(760,groups.length*235)}px`; graph.style.height=`${Math.max(410,maxRows*50+100)}px`;
    const entries=[];
    groups.forEach(([kind,title],col)=>{
      entries.push({data:{id:`heading:${kind}`,label:title,kind:'heading'},position:{x:110+col*235,y:24},grabbable:false,selectable:false});
      nodes.filter(n=>n.kind===kind).forEach((n,row)=>entries.push({data:{...n},position:{x:110+col*235,y:80+row*50}}));
    });
    const ids=new Set(nodes.map(n=>n.id));
    entries.push(...catalog.edges.filter(e=>ids.has(e.source)&&ids.has(e.target)).map(data=>({data})));
    cy.elements().remove(); cy.add(entries); cy.resize(); cy.fit(undefined,20);
    updateLive();
    if(selected && cy.getElementById(selected).length) {cy.getElementById(selected).select();highlight(cy.getElementById(selected));}
  }
  cy.on('tap','node[kind != "heading"], edge',event=>{
    const data=event.target.data(); selected=data.id; picker.value=data.id; focus.disabled=event.target.isEdge() && !focused; inspect(data); highlight(event.target);
  });
  cy.on('mouseover','node[kind != "heading"], edge',event=>{highlight(event.target);graph.style.cursor='pointer';});
  cy.on('mouseout','node, edge',()=>{highlight(selected ? cy.getElementById(selected) : null);graph.style.cursor='default';});
  cy.on('tap',event=>{if(event.target===cy){selected=null;picker.value='';focus.disabled=true;if(focused){focused=false;focus.textContent='Focus connections';draw();}highlight(null);initialDetails();}});
  picker.onchange=()=>{ selected=picker.value || null; focus.disabled=!selected; if(!selected) return; if(focused) draw(); else if(!cy.getElementById(selected).length){scope.value='all';draw();} const n=catalog.nodes.find(n=>n.id===selected); inspect(n); cy.elements().unselect(); const item=cy.getElementById(selected); if(item.length){item.select();highlight(item);viewport.scrollTop=Math.max(0,item.renderedPosition().y-viewport.clientHeight/2);} };
  scope.onchange=()=>{selected=null;focused=false;picker.value='';focus.disabled=true;focus.textContent='Focus connections';draw();initialDetails();};
  fit.onclick=()=>{cy.resize();cy.fit(undefined,20);viewport.scrollTo(0,0);};
  focus.onclick=()=>{focused=!focused;focus.textContent=focused?'Show full map':'Focus connections';draw();};
  reset.onclick=()=>{selected=null;focused=false;scope.value='all';picker.value='';focus.disabled=true;focus.textContent='Focus connections';draw();initialDetails();};
  initialDetails();draw();
  const resize=new ResizeObserver(()=>{cy.resize();});resize.observe(viewport);
  function updateLive() {
    cellsPanel.update(liveFrame);
    liveStates=liveConceptStates(catalog.nodes,liveFrame);
    cy.batch(()=>{for(const [id,state] of liveStates) {
      const node=cy.getElementById(id); if(!node.length)continue;
      const base=baseLabels.get(id);
      node.data('label',`${base} · ${state.available?state.value.toFixed(2):'--'}`);
      node.toggleClass('cw-energized',state.available&&state.value>=.05);
    }});
    const fresh=[...liveStates.values()].some(s=>s.available);
    liveStatus.textContent=fresh?'Live cognition · updates every 0.5 s':'Cognition unavailable / stale';
    if(selected) { const data=catalog.nodes.find(n=>n.id===selected); if(data&&liveStates.has(selected))inspect(data); }
  }
  async function pollLive() {
    if(!visible||polling)return;
    polling=true;
    try {const result=await fetch('/api/concept-live',{cache:'no-store'});liveFrame=result.ok?await result.json():null;}catch{liveFrame=null;}
    polling=false;
    updateLive();
    if(visible)liveTimer=setTimeout(pollLive,500);
  }
  void pollLive();
  return {setVisible(next){visible=next;clearTimeout(liveTimer);if(visible){requestAnimationFrame(()=>{cy.resize();cy.fit(undefined,20);});void pollLive();}}};
}
