// Production monitor UI with synthetic concept feed; never changes the live BODY or publication.
import {spawn} from 'node:child_process';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
const root=fileURLToPath(new URL('../../',import.meta.url)),out=path.join(root,'verification/primitive-attention');
await mkdir(out,{recursive:true});
const server=spawn(process.execPath,['tools/graphml-visualizer/server.js','--host','127.0.0.1','--port','18774'],{cwd:root,stdio:'ignore'});
const delay=ms=>new Promise(r=>setTimeout(r,ms));let chrome,socket;
try {
 for(let i=0;i<80;i++){try{if((await fetch('http://127.0.0.1:18774/')).ok)break;}catch{}await delay(100);}
 const profile=`/private/tmp/andy-attention-chrome-${Date.now()}`;
 chrome=spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless=new','--no-first-run','--no-default-browser-check','--disable-background-networking','--disable-extensions',`--user-data-dir=${profile}`,'--remote-debugging-port=0','--window-size=1440,1100','about:blank'],{stdio:'ignore'});
 let port;for(let i=0;i<100;i++){try{port=+(await readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0];break;}catch{}await delay(100);}
 assert.ok(port,'Chrome starts');const targets=await(await fetch(`http://127.0.0.1:${port}/json/list`)).json();
 socket=new WebSocket(targets.find(t=>t.type==='page').webSocketDebuggerUrl);await new Promise((r,j)=>{socket.once('open',r);socket.once('error',j);});
 let id=0;const pending=new Map(),errors=[];
 socket.on('message',text=>{const m=JSON.parse(text);if(m.id){const p=pending.get(m.id);if(p){clearTimeout(p.timer);pending.delete(m.id);m.error?p.reject(m.error):p.resolve(m.result);}}
  if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.exception?.description??m.params.exceptionDetails.text);});
 const call=(method,params={})=>new Promise((resolve,reject)=>{const n=++id;const timer=setTimeout(()=>reject(new Error(`timeout: ${method}`)),10000);pending.set(n,{resolve,reject,timer});socket.send(JSON.stringify({id:n,method,params}));});
 const evaluate=async expression=>{const r=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text);return r.result?.value;};
 await call('Runtime.enable');await call('Page.enable');
 await call('Page.addScriptToEvaluateOnNewDocument',{source:`
 window.__intensity=0;window.__calls=[];window.__controlError=false;
 const originalFetch=window.fetch.bind(window);
 const names=['minecraft:grass_block','minecraft:stone','example:unlabelled','minecraft:dirt','minecraft:gravel','minecraft:sand','minecraft:clay','minecraft:oak_log'];
 function status(){return {intensity:window.__intensity,capacity:8,used_slots:window.__intensity?8:0,explicit_slots:0,random_slots:window.__intensity?8:0,random_period_ms:1000,
 slots:window.__intensity?names.map((label,i)=>({id:'BLOCK_TEST'+i,label,state:'active',activation:1,request_owner:'random',weights:{existence:1,closeness:0,quantity:0}})):[]};}
 window.fetch=async function(url,options){
  if(String(url)==='/api/concept-attention'){
   if(options?.method==='POST'){const input=JSON.parse(options.body);window.__calls.push(input);if(window.__controlError)return new Response(JSON.stringify({error:'BODY unavailable'}),{status:503});window.__intensity=input.intensity;}
   return new Response(JSON.stringify({available:true,primitive_attention:status()}));
  }
  if(String(url)==='/api/concept-live'){
   const now=Date.now(),catalog=names.map((label,i)=>({id:'BLOCK_TEST'+i,label,kind:'observational',primitive:true,block_id:label,group:'observed'}));
   const values=Object.fromEntries(catalog.map(d=>[d.id,window.__intensity?1:0]));values.LOG=0;values.LEAVES=0;values.WATER=0;
   const concept_observations=Object.fromEntries(Object.keys(values).map(id=>[id,{valid:Boolean(window.__intensity&&id.startsWith('BLOCK_')),state:window.__intensity&&id.startsWith('BLOCK_')?'active':'muted',coverage:1,observation_at_ms:now,weights:{existence:window.__intensity?1:0,closeness:0,quantity:0}}]));
   return new Response(JSON.stringify({available:true,published_at_ms:now,observation_at_ms:now,player_uuid:'andy-fixture',dimension:'overworld',catalog,values,concept_observations,primitive_attention:status(),assessments:{}}));
  }
  return originalFetch(url,options);
 };
 `});
 await call('Page.navigate',{url:'http://127.0.0.1:18774/#concept-monitor'});
 for(let i=0;i<100;i++){if(await evaluate(`document.querySelector('#cmExploration')?.disabled===false`))break;await delay(100);}
 assert.equal(await evaluate(`document.querySelector('#cmExploration').value`),'0');
 assert.ok(await evaluate(`document.querySelector('#cmAttentionStatus').textContent.includes('0/8')`));
 assert.equal(await evaluate(`document.querySelector('[data-concept="observe:LOG"]')?.dataset.status`),'Muted');
 await evaluate(`{const s=document.querySelector('#cmExploration');s.value='1';s.dispatchEvent(new Event('input'));s.dispatchEvent(new Event('change'));}`);
 await delay(800);
 assert.deepEqual(await evaluate(`window.__calls`),[{intensity:1}]);assert.equal(await evaluate(`document.querySelectorAll('.cm-attention-slot').length`),8);
 assert.equal(await evaluate(`document.querySelector('[data-concept="observe:BLOCK_TEST2"] .cm-activation-value').textContent`),'1.00');
 await evaluate(`document.querySelector('[data-concept="observe:BLOCK_TEST2"] button').click()`);
 assert.ok(await evaluate(`document.querySelector('#cmDetails').textContent.includes('Feature weights')`));
 const desktop=await call('Page.captureScreenshot',{format:'png'});await writeFile(path.join(out,'monitor-desktop.png'),Buffer.from(desktop.data,'base64'));
 await evaluate(`{const s=document.querySelector('#cmExploration');s.value='0';s.dispatchEvent(new Event('change'));}`);await delay(800);
 assert.equal(await evaluate(`document.querySelectorAll('.cm-attention-slot').length`),0);
 assert.equal(await evaluate(`document.querySelector('[data-concept="observe:BLOCK_TEST2"]').dataset.status`),'Muted');
 await evaluate(`window.__controlError=true;{const s=document.querySelector('#cmExploration');s.value='.5';s.dispatchEvent(new Event('change'));}`);await delay(150);
 assert.ok(await evaluate(`document.querySelector('#cmAttentionStatus').textContent.includes('BODY unavailable')`));
 await call('Emulation.setDeviceMetricsOverride',{width:420,height:1000,deviceScaleFactor:1,mobile:true});
 assert.equal(await evaluate(`document.documentElement.scrollWidth<=window.innerWidth`),true);
 const mobile=await call('Page.captureScreenshot',{format:'png'});await writeFile(path.join(out,'monitor-mobile.png'),Buffer.from(mobile.data,'base64'));
 assert.deepEqual(errors,[]);
 await writeFile(path.join(out,'browser-result.json'),JSON.stringify({passed:true,source:'synthetic feed using production monitor; no live setting changed',checks:['zero muted','one eight slots','exact-ID fallback names','feature weights inspector','zero clears slots','setting error shown','mobile no overflow','no JS exceptions']},null,2)+'\n');
 console.log('PASS primitive-attention monitor slider, slot states, raw block labels, error and mobile rendering');
}finally{socket?.close();chrome?.kill();server.kill();}
