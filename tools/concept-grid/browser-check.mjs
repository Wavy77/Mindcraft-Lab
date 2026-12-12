// Optional UI verification: Node 20 --experimental-websocket and an installed Chrome. No npm packages.
import { spawn } from 'node:child_process';
import { readFile, writeFile, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const base=process.env.CONCEPT_GRID_URL||'http://127.0.0.1:8773';
const output=fileURLToPath(new URL('../../verification/concept-grid/browser/',import.meta.url));
await mkdir(output,{recursive:true});
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const profile=await mkdtemp(path.join(tmpdir(),'concept-grid-chrome-'));
const chrome=spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',[
  '--headless=new','--no-first-run','--no-default-browser-check','--disable-background-networking','--disable-extensions',
  `--user-data-dir=${profile}`,'--remote-debugging-port=0','--window-size=1440,1200','about:blank',
],{stdio:'ignore'});
let socket;
try{
  let port;
  for(let i=0;i<100;i++){try{port=Number((await readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0]);break;}catch{}await delay(100);}
  assert.ok(port,'isolated Chrome starts');
  const targets=await(await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  socket=new WebSocket(targets.find(t=>t.type==='page').webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{socket.addEventListener('open',resolve,{once:true});socket.addEventListener('error',reject,{once:true});});
  let id=0;const pending=new Map(),errors=[];
  socket.addEventListener('message',event=>{
    const message=JSON.parse(event.data);
    if(message.id){const task=pending.get(message.id);if(task){pending.delete(message.id);clearTimeout(task.timer);message.error?task.reject(message.error):task.resolve(message.result);}}
    if(message.method==='Runtime.exceptionThrown')errors.push(message.params.exceptionDetails.exception?.description||message.params.exceptionDetails.text);
  });
  const call=(method,params={})=>new Promise((resolve,reject)=>{const current=++id;const timer=setTimeout(()=>{pending.delete(current);reject(new Error(`CDP timeout ${method}`));},15000);pending.set(current,{resolve,reject,timer});socket.send(JSON.stringify({id:current,method,params}));});
  const evaluate=async expression=>{const result=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(result.exceptionDetails)throw new Error(result.exceptionDetails.exception?.description||result.exceptionDetails.text);return result.result?.value;};
  const ready=async()=>{for(let i=0;i<150;i++){if(await evaluate(`!document.getElementById('run')?.disabled && document.getElementById('result')?.dataset.state==='succeeded'`))return;await delay(100);}throw new Error('Simulation did not succeed in browser');};
  await call('Runtime.enable');await call('Page.enable');await call('Page.navigate',{url:base});await ready();
  assert.equal(await evaluate(`document.querySelectorAll('#vision .ray').length`),15);
  assert.equal(await evaluate(`document.querySelectorAll('#scenario option').length`),9);
  const data=await(await fetch(`${base}/api/run?scenario=open&seed=42&policy=frontier`)).json();
  assert.equal(typeof data.frames[0].branch,'number');assert.equal(data.frames[0].parent,0);
  assert.ok(data.frames.some(f=>f.phase==='executing'&&f.parent>0));
  await evaluate(`document.getElementById('timeline').value=document.getElementById('timeline').max;document.getElementById('timeline').dispatchEvent(new Event('input'))`);
  assert.ok(Number(await evaluate(`document.getElementById('tree').textContent`))>=.45);
  assert.match(await evaluate(`document.getElementById('phase').textContent`),/succeeded/);
  await evaluate(`document.getElementById('policy').value='frontier';document.getElementById('policy').dispatchEvent(new Event('change'));document.getElementById('scenario').value='detour';document.getElementById('scenario').dispatchEvent(new Event('change'));document.getElementById('run').click()`);await ready();
  const all=Number(await evaluate(`document.getElementById('timeline').max`));
  await evaluate(`document.getElementById('timeline').value=80;document.getElementById('timeline').dispatchEvent(new Event('input'))`);
  assert.match(await evaluate(`document.getElementById('phase').textContent`),/Hypothetical/);
  const hypothesis=await call('Page.captureScreenshot',{format:'png'});await writeFile(path.join(output,'hypothesis.png'),Buffer.from(hypothesis.data,'base64'));
  await evaluate(`document.getElementById('filter').value='actual';document.getElementById('filter').dispatchEvent(new Event('change'))`);
  const actual=Number(await evaluate(`document.getElementById('timeline').max`));assert.ok(actual<all&&actual>0);
  await evaluate(`document.getElementById('timeline').value=document.getElementById('timeline').max;document.getElementById('timeline').dispatchEvent(new Event('input'))`);
  const screenshot=await call('Page.captureScreenshot',{format:'png'});await writeFile(path.join(output,'detour-arrival.png'),Buffer.from(screenshot.data,'base64'));
  await evaluate(`document.getElementById('play').click()`);await delay(400);assert.ok(Number(await evaluate(`document.getElementById('timeline').value`))>0);await evaluate(`document.getElementById('play').click()`);
  await evaluate(`document.getElementById('tool').value='tree';const r=document.getElementById('board').getBoundingClientRect();document.getElementById('board').dispatchEvent(new MouseEvent('click',{clientX:r.left+r.width*.3,clientY:r.top+r.height*.3}))`);
  assert.match(await evaluate(`document.getElementById('result').textContent`),/Edited/);
  await evaluate(`document.getElementById('run').click()`);await ready();
  const exported=await evaluate(`(async()=>{const old=URL.createObjectURL;let captured;URL.createObjectURL=b=>{captured=b;return old(b)};document.getElementById('export').click();URL.createObjectURL=old;const data=JSON.parse(await captured.text());return {schema:data.schema,rays:data.frames[0].vision.length,activation:typeof data.frames[0].activation};})()`);
  assert.deepEqual(exported,{schema:'concept_grid_v1',rays:15,activation:'number'});
  const exploratory=await(await fetch(`${base}/api/run?scenario=detour&seed=42&policy=exploration`)).json();
  assert.equal(exploratory.state,'succeeded');assert.ok(exploratory.frames.some(f=>f.phase==='scanning'));
  assert.ok(exploratory.frames.some(f=>f.phase==='random_walk'));
  assert.ok(exploratory.frames.every(f=>JSON.stringify(f.agent)===JSON.stringify(f.probe)));
  await evaluate(`document.getElementById('policy').value='exploration';document.getElementById('policy').dispatchEvent(new Event('change'));document.getElementById('reset').click();document.getElementById('run').click()`);await ready();
  await evaluate(`document.getElementById('timeline').value=document.getElementById('timeline').max;document.getElementById('timeline').dispatchEvent(new Event('input'))`);
  const explorationImage=await call('Page.captureScreenshot',{format:'png'});await writeFile(path.join(output,'exploration-arrival.png'),Buffer.from(explorationImage.data,'base64'));
  await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await delay(150);
  assert.equal(await evaluate(`document.documentElement.scrollWidth<=innerWidth`),true,'mobile layout fits');
  const mobile=await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:true});await writeFile(path.join(output,'mobile.png'),Buffer.from(mobile.data,'base64'));
  const invalid=await fetch(`${base}/api/run?agent=99,7,0`);assert.equal(invalid.status,400);
  const graphBase=process.env.CONCEPT_WEB_URL;
  let conceptWeb=false;
  if(graphBase){
    await call('Emulation.clearDeviceMetricsOverride');await call('Page.navigate',{url:graphBase+'/#concept-web'});
    for(let i=0;i<100;i++){if(await evaluate(`!!document.querySelector('.cw-graph')?._cyreg?.cy`))break;await delay(100);}
    await evaluate(`const scope=document.querySelector('[aria-label="Concept Web scope"]');scope.value='exploration';scope.dispatchEvent(new Event('change'))`);
    const nodes=await evaluate(`document.querySelector('.cw-graph')._cyreg.cy.nodes().map(n=>n.id())`);
    for(const id of ['instruction','scan','follow','random'])assert.ok(nodes.includes('policy:explore-'+id));
    assert.ok(nodes.includes('internal:OFF'));assert.ok(nodes.includes('input:LOOK'));
    const image=await call('Page.captureScreenshot',{format:'png'});await writeFile(path.join(output,'concept-web-exploration.png'),Buffer.from(image.data,'base64'));
    conceptWeb=true;
  }
  assert.deepEqual(errors,[]);
  const report={pass:true,scenarios:9,vision:15,activation:'scalar',allFrames:all+1,actualFrames:actual+1,editedRun:true,exported,mobile:true,actualExploration:true,conceptWeb,errors};
  await writeFile(path.join(output,'result.json'),JSON.stringify(report,null,2));
  console.log(JSON.stringify(report));
}finally{socket?.close();chrome.kill('SIGTERM');await delay(250);await rm(profile,{recursive:true,force:true,maxRetries:4,retryDelay:100});}
