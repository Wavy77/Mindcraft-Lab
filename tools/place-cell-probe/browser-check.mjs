// Isolated Chrome fixture using production UI and replayed captured rays. Never writes the live publication.
import {spawn} from 'node:child_process';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
const root=fileURLToPath(new URL('../../',import.meta.url));
const worksite=process.argv.includes('--worksite');
const output=path.join(root,worksite?'verification/worksite-descent':'verification/place-cell-alignment');await mkdir(output,{recursive:true});
const fixture=JSON.parse(await readFile(path.join(root,worksite?'fabric/andy-native-body/build/worksite-body-frame.json':'fabric/andy-native-body/build/place-cell-recorded-full-frame.json'),'utf8'));if(worksite)fixture.fixture_source='Synthetic flat-ground ray observation; not an in-world run';
assert.equal(fixture.cell_attribution.view_cells.length,49);
await writeFile(path.join(output,'recorded-near-frame.json'),JSON.stringify(fixture,null,2));
const server=spawn(process.execPath,['tools/graphml-visualizer/server.js','--host','127.0.0.1','--port','18769'],{cwd:root,stdio:'ignore'});
const delay=ms=>new Promise(r=>setTimeout(r,ms));let chrome,socket;
try {
 for(let i=0;i<80;i++){try{if((await fetch('http://127.0.0.1:18769/place-cells.html')).ok)break;}catch{}await delay(100);}
 const profile=`/private/tmp/andy-cell-chrome-${Date.now()}`;
 chrome=spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless=new','--no-first-run','--no-default-browser-check','--disable-background-networking','--disable-extensions',`--user-data-dir=${profile}`,'--remote-debugging-port=0','--window-size=1440,1000','about:blank'],{stdio:'ignore'});
 let port;
 for(let i=0;i<100;i++){try{port=+(await readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0];break;}catch{}await delay(100);}
 assert.ok(port,'Chrome starts');
 const targets=await(await fetch(`http://127.0.0.1:${port}/json/list`)).json();
 socket=new WebSocket(targets.find(t=>t.type==='page').webSocketDebuggerUrl);await new Promise((r,j)=>{socket.once('open',r);socket.once('error',j);});
 let id=0;const pending=new Map(),errors=[];
 socket.on('message',text=>{const m=JSON.parse(text);if(m.id){const p=pending.get(m.id);if(p){clearTimeout(p.timer);pending.delete(m.id);m.error?p.reject(m.error):p.resolve(m.result);}}
  if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.exception?.description??m.params.exceptionDetails.text);});
 const call=(method,params={})=>new Promise((resolve,reject)=>{const current=++id;const timer=setTimeout(()=>reject(new Error(`timeout: ${method}`)),10000);pending.set(current,{resolve,reject,timer});socket.send(JSON.stringify({id:current,method,params}));});
 const evaluate=async expression=>{const r=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw new Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text);return r.result?.value;};
 await call('Runtime.enable');await call('Page.enable');
 await call('Page.addScriptToEvaluateOnNewDocument',{source:`window.__cellStale=false;window.__cellFixture=${JSON.stringify(fixture)};const originalFetch=window.fetch.bind(window);window.fetch=async function(url,options){if(String(url)==='/api/concept-live'){const body=structuredClone(window.__cellFixture);body.observation_at_ms=Date.now();return new Response(JSON.stringify({available:!window.__cellStale,embodied_concepts:body}),{headers:{'Content-Type':'application/json'}});}return originalFetch(url,options);};`});
 await call('Page.navigate',{url:'http://127.0.0.1:18769/place-cells.html'});
 for(let i=0;i<80;i++){if(await evaluate(`document.querySelector('.cell-panel')?.dataset.available==='true'`))break;await delay(100);}
 assert.equal(await evaluate(`document.querySelectorAll('.view-cell').length`),49);
 if(worksite) {
  assert.equal(await evaluate(`['SURFACE','CAVE','EDGE','ELEVATION','DIGSITE','GOAL'].every(id=>[...document.querySelector('[aria-label="Cell concept"]').options].some(o=>o.value===id))`),true);
  await evaluate(`{const select=document.querySelector('[aria-label="Cell concept"]');select.value='GOAL';select.dispatchEvent(new Event('change'));}`);
  assert.ok(await evaluate(`document.querySelector('.cell-metrics').textContent.includes('GOAL 1.000')`));
  await evaluate(`[...document.querySelectorAll('.view-cell')].find(c=>Number(c.dataset.support)>.55).click()`);
 } else {
  assert.ok(await evaluate(`document.querySelectorAll('.view-cell[data-attended=true]').length>0`));
  assert.ok(await evaluate(`document.querySelector('.cell-metrics').textContent.includes('alignment OFF')`));
  await evaluate(`document.querySelector('.view-cell[data-attended=true]').click()`);
 }
 assert.ok(await evaluate(`document.querySelector('.cell-detail').textContent.includes('world_cell_id')`));
 const image=await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});await writeFile(path.join(output,'cells-desktop.png'),Buffer.from(image.data,'base64'));
 if(worksite) {
  await evaluate(`{const select=document.querySelector('[aria-label="Cell concept"]');select.value='ELEVATION';select.dispatchEvent(new Event('change'));}`);
  assert.ok(await evaluate(`document.querySelector('.cell-detail').textContent.includes('regional_concepts')`));
 } else {
  await evaluate(`{const select=document.querySelector('[aria-label="Cell concept"]');select.value='LOG';select.dispatchEvent(new Event('change'));}`);
  assert.ok(await evaluate(`Number(document.querySelector('.view-cell[data-attended=true]').dataset.support)>0`));
 }
 await call('Emulation.setDeviceMetricsOverride',{width:420,height:900,deviceScaleFactor:1,mobile:true});
 assert.equal(await evaluate(`document.documentElement.scrollWidth<=window.innerWidth`),true);
 const mobile=await call('Page.captureScreenshot',{format:'png'});await writeFile(path.join(output,'cells-mobile.png'),Buffer.from(mobile.data,'base64'));
 await evaluate('window.__cellStale=true');await delay(650);
 assert.equal(await evaluate(`document.querySelector('.cell-panel').dataset.available`),'false');
 assert.equal(await evaluate(`document.querySelectorAll('.view-cell[data-attended=true]').length`),0);
 await call('Emulation.clearDeviceMetricsOverride');
 await evaluate('window.__cellStale=false');await call('Page.navigate',{url:'http://127.0.0.1:18769/#concept-web'});
 for(let i=0;i<100;i++){if(await evaluate(`document.querySelector('#conceptWebView .cell-panel')?.dataset.available==='true'`))break;await delay(100);}
 assert.equal(await evaluate(`document.querySelectorAll('#conceptWebView .view-cell').length`),49);
 assert.deepEqual(errors,[]);
 await writeFile(path.join(output,'browser-result.json'),JSON.stringify({passed:true,source:worksite?'isolated synthetic worksite fixture':'isolated captured-view fixture',checks:['49 cells','attended support','cell inspection','concept selector','mobile no overflow','stale clears evidence','Concept Web integration','no JS exceptions']},null,2));
 console.log('PASS cell attribution UI: desktop/mobile, click inspection, concept switching, staleness, Concept Web');
}finally{socket?.close();chrome?.kill();server.kill();}
