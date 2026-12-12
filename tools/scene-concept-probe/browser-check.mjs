// Isolated browser fixture: exercises the production Concept Web and replay modules, never the live bot.
import { spawn } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import WebSocket from 'ws';

const root=fileURLToPath(new URL('../../',import.meta.url));
const sceneIds=['SAFESTAND','CLOSENESS','PERCEPTION_UNCERTAINTY','EDGE','GAP','HEADROOM','LANDING','OCCLUDED','APPROACHING','STUCK','REPETITION'];
const fixtureIds=['FEAR','FRUSTRATION','RELIEF','SATISFACTION',...sceneIds];
const output=path.join(root,'verification/repetition-hud/browser');
await mkdir(output,{recursive:true});
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const server=spawn(process.execPath,['tools/graphml-visualizer/server.js','--port','18766','--host','127.0.0.1',
  '--watch-dir',path.join(root,'src/mindcraft/public/memory-exports')],{cwd:root,stdio:'ignore'});
let chrome, socket;
try {
  for(let i=0;i<100;i++){try{if((await fetch('http://127.0.0.1:18766/api/concept-web')).ok)break;}catch{}await delay(100);}
  const catalog=await (await fetch('http://127.0.0.1:18766/api/concept-web')).json();
  assert.deepEqual(catalog.nodes.filter(n=>n.kind==='internal').map(n=>n.label).sort(),['FEAR','FRUSTRATION','RELIEF','SATISFACTION']);
  const actual=await (await fetch('http://127.0.0.1:18766/api/concept-live')).json();assert.equal(typeof actual.available,'boolean');
  const profile=`/private/tmp/andy-internal-chrome-${Date.now()}`;
  chrome=spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',[
    '--headless=new','--no-first-run','--no-default-browser-check','--disable-background-networking','--disable-extensions',
    `--user-data-dir=${profile}`,'--remote-debugging-port=0','--window-size=1500,1000','about:blank',
  ],{stdio:'ignore'});
  let port;
  for(let i=0;i<100;i++){try{port=Number((await readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0]);break;}catch{}await delay(100);}
  assert.ok(port,'isolated Chrome starts');
  const targets=await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  socket=new WebSocket(targets.find(t=>t.type==='page').webSocketDebuggerUrl);await new Promise((r,j)=>{socket.once('open',r);socket.once('error',j)});
  let id=0;const pending=new Map(),errors=[];
  socket.on('message',text=>{const message=JSON.parse(text);if(message.id){const entry=pending.get(message.id);pending.delete(message.id);if(entry){clearTimeout(entry.timer);message.error?entry.reject(message.error):entry.resolve(message.result);}}
    if(message.method==='Runtime.exceptionThrown')errors.push(message.params.exceptionDetails.text+' '+message.params.exceptionDetails.exception?.description);});
  const call=(method,params={})=>new Promise((resolve,reject)=>{const current=++id;const timer=setTimeout(()=>{pending.delete(current);reject(new Error(`CDP timeout ${method}`))},10000);pending.set(current,{resolve,reject,timer});socket.send(JSON.stringify({id:current,method,params}));});
  const evaluate=async expression=>{const result=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(result.exceptionDetails)throw new Error(result.exceptionDetails.exception?.description||result.exceptionDetails.text);return result.result?.value;};
  await call('Runtime.enable');await call('Page.enable');
  // Only the isolated browser's fetch is overridden. The production server and live snapshot stay untouched.
  await call('Page.addScriptToEvaluateOnNewDocument',{source:`
    window.__fixtureStale=false;
    const originalFetch=window.fetch.bind(window);
    window.fetch=async function(input,options){if(String(input)==='/api/concept-live'){
      const ids=${JSON.stringify(fixtureIds)},now=Date.now();
      return new Response(JSON.stringify({available:!window.__fixtureStale,values:Object.fromEntries(ids.map((id,i)=>[id,(.8+i/100)])),
        assessments:Object.fromEntries(ids.map(id=>[id,{reason:'Isolated browser fixture',evidence_ids:['fixture-event:1']}])),
        concept_observations:Object.fromEntries(ids.map(id=>[id,{valid:true,coverage:1,observation_at_ms:now}]))}),{headers:{'Content-Type':'application/json'}});
    }return originalFetch(input,options);};`});
  await call('Page.navigate',{url:'http://127.0.0.1:18766/#concept-web'});
  for(let i=0;i<100;i++){if(await evaluate(`document.querySelector('.cw-header span')?.textContent.includes('Live cognition')`))break;await delay(100);}
  const view=await evaluate(`({headings:[...document.querySelectorAll('.cw-toolbar option')].map(n=>n.textContent),status:document.querySelector('.cw-header span')?.textContent,canvases:document.querySelectorAll('.cw-graph canvas').length})`);
  assert.ok(view.headings.includes('Internal concepts & experience'));assert.match(view.status,/Live cognition/);assert.ok(view.canvases>0);
  await evaluate(`document.querySelector('.cw-toolbar select').value='internal';document.querySelector('.cw-toolbar select').dispatchEvent(new Event('change'));`);
  await delay(1100);
  const labels=await evaluate(`document.querySelector('.cw-graph')._cyreg.cy.nodes('[kind=\"internal\"]').map(n=>n.data('label'))`);
  assert.ok(labels.every(label=>label.split(' · ').length===2),'live updates must not append repeated labels');
  const active=await call('Page.captureScreenshot',{format:'png'});await writeFile(path.join(output,'concept-web-internal-active.png'),Buffer.from(active.data,'base64'));
  await evaluate(`document.querySelector('.cw-toolbar select').value='observe';document.querySelector('.cw-toolbar select').dispatchEvent(new Event('change'));`);
  await delay(600);
  const observed=await evaluate(`document.querySelector('.cw-graph')._cyreg.cy.nodes('[kind="observe"]').map(n=>({id:n.data('concept_id'),label:n.data('label')}))`);
  for(const id of sceneIds)assert.ok(observed.some(n=>n.id===id && n.label.includes('0.')),id+' visible and lit');
  await evaluate(`const viewport=document.querySelector('.cw-viewport');viewport.scrollTop=viewport.scrollHeight-viewport.clientHeight;`);
  await delay(150);
  const sceneShot=await call('Page.captureScreenshot',{format:'png'});await writeFile(path.join(output,'concept-web-scene-active.png'),Buffer.from(sceneShot.data,'base64'));
  await evaluate(`window.__fixtureStale=true`);await delay(750);
  assert.match(await evaluate(`document.querySelector('.cw-header span').textContent`),/unavailable/);
  const stale=await call('Page.captureScreenshot',{format:'png'});await writeFile(path.join(output,'concept-web-internal-stale.png'),Buffer.from(stale.data,'base64'));
  // Load a timestamped activation log into the real replay view, including all four internal concepts.
  await evaluate(`location.hash='#concept-replay'`);await delay(500);
  await evaluate(`(async()=>{
    const ids=${JSON.stringify(fixtureIds)};
    const rows=[0,500].map((ms,i)=>JSON.stringify({schema:'andy_concept_activation_v2',at:new Date(100000+ms).toISOString(),context_id:'browser-fixture',
      catalog:ids.map(id=>({id,kind:'observational',group:['FEAR','FRUSTRATION','RELIEF','SATISFACTION'].includes(id)?'internal':'observed'})),values:Object.fromEntries(ids.map(id=>[id,i?.9:0])),assessments:Object.fromEntries(ids.map(id=>[id,{reason:'Isolated browser fixture',evidence_ids:['fixture-event:1']}]))})).join('\\n');
    document.querySelector('#conceptReplayAuto').checked=false;
    const input=document.querySelector('#conceptReplayFile');const transfer=new DataTransfer();transfer.items.add(new File([rows],'isolated-internal-fixture.jsonl',{type:'application/json'}));input.files=transfer.files;input.dispatchEvent(new Event('change'));
  })()`);
  for(let i=0;i<50;i++){if(await evaluate(`document.querySelectorAll('#conceptReplayBank [data-concept]').length===15`))break;await delay(100);}
  await evaluate(`document.querySelector('#conceptReplayNext').click()`);await delay(100);
  const bank=await evaluate(`({names:[...document.querySelectorAll('#conceptReplayBank [data-concept]')].map(n=>n.dataset.concept),lit:document.querySelectorAll('#conceptReplayBank [data-concept].held').length,labels:document.querySelector('#conceptReplayBank').textContent})`);
  assert.equal(bank.names.length,15);assert.equal(bank.lit,15);assert.match(bank.labels,/INTERNAL/);
  const replay=await call('Page.captureScreenshot',{format:'png'});await writeFile(path.join(output,'concept-replay-internal-active.png'),Buffer.from(replay.data,'base64'));
  assert.deepEqual(errors,[]);
  await writeFile(path.join(output,'result.json'),JSON.stringify({pass:true,catalog:catalog.nodes.filter(n=>n.kind==='internal').map(n=>n.id),view,bank,errors,fixture:true},null,2));
  console.log(`BROWSER_PROBE PASS Eleven perception concepts, internal column, live/stale feed, activation replay, no JS errors. Evidence: ${output}`);
} finally {socket?.close();chrome?.kill('SIGTERM');server.kill('SIGTERM');}
