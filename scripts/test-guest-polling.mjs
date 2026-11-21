import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import ts from 'typescript';
const dir=resolve('artifacts/guest-polling-tests');mkdirSync(dir,{recursive:true});
writeFileSync(resolve(dir,'polling.mjs'),ts.transpileModule(readFileSync('lib/guest-polling.ts','utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText);
const {startGuestPolling}=await import(pathToFileURL(resolve(dir,'polling.mjs')).href);
const flush=async()=>{for(let i=0;i<5;i++)await Promise.resolve();};
function clock(initialVisible=true){
 let now=0,next=0,visible=initialVisible,listener;const timers=new Map();
 return{environment:{visible:()=>visible,subscribe:fn=>{listener=fn;return()=>{listener=undefined;};},setTimer:(fn,delay)=>{const id=++next;timers.set(id,{fn,at:now+delay});return id;},clearTimer:id=>timers.delete(id)},timers,
 async visibility(value){visible=value;listener?.();await flush();},
 async advance(ms){const end=now+ms;while(true){const due=[...timers].filter(([,t])=>t.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];if(!due)break;now=due[1].at;timers.delete(due[0]);due[1].fn();await flush();}now=end;await flush();},
 delay:()=>Math.min(...[...timers.values()].map(t=>t.at-now))};
}

test('hidden tabs make no requests or wake-up timers; visibility return refreshes immediately',async()=>{
 const c=clock();let calls=0;const stop=startGuestPolling(async()=>{calls++;},()=>assert.fail('Unexpected pause'),()=>false,c.environment);
 assert.equal(c.delay(),30000);await c.visibility(false);assert.equal(c.timers.size,0);await c.advance(600000);assert.equal(calls,0);
 await c.visibility(true);assert.equal(calls,1);assert.equal(c.delay(),30000);await c.advance(30000);assert.equal(calls,2);stop();assert.equal(c.timers.size,0);
});

test('visibility events and slow requests never overlap; cleanup aborts pending load',async()=>{
 const c=clock();let calls=0,finish,signal;const stop=startGuestPolling(async s=>{calls++;signal=s;await new Promise(resolve=>{finish=resolve;});},()=>{},()=>false,c.environment);
 await c.advance(30000);assert.equal(calls,1);await c.visibility(false);await c.visibility(true);await c.advance(120000);assert.equal(calls,1);assert.equal(c.timers.size,0);
 finish();await flush();assert.equal(c.delay(),30000);await c.advance(30000);assert.equal(calls,2);stop();assert.equal(signal.aborted,true);finish();await flush();assert.equal(c.timers.size,0);
});

test('transient errors back off to 60/120 seconds and stop after three failures',async()=>{
 const c=clock();let calls=0,paused=0;const stop=startGuestPolling(async()=>{calls++;throw Error('OFFLINE_NETWORK');},()=>{paused++;},()=>false,c.environment);
 await c.advance(30000);assert.equal(c.delay(),60000);await c.advance(60000);assert.equal(c.delay(),120000);await c.advance(120000);assert.equal(calls,3);assert.equal(paused,1);assert.equal(c.timers.size,0);
 await c.visibility(false);await c.visibility(true);await c.advance(1000000);assert.equal(calls,3);stop();
});

test('success resets backoff and hidden initial state waits for visibility',async()=>{
 const c=clock(false);let calls=0;const stop=startGuestPolling(async()=>{if(++calls===1)throw Error('OFFLINE_TRANSIENT');},()=>{},()=>false,c.environment);
 assert.equal(c.timers.size,0);await c.visibility(true);assert.equal(calls,1);assert.equal(c.delay(),60000);await c.advance(60000);assert.equal(calls,2);assert.equal(c.delay(),30000);stop();
});

test('authorization/rate-limit errors pause immediately, with no visibility-triggered retry',async()=>{
 for(const status of [401,403,429]){const c=clock();let calls=0,paused=0;const stop=startGuestPolling(async()=>{calls++;throw{status};},()=>{paused++;},e=>[401,403,429].includes(e.status),c.environment);await c.advance(30000);assert.equal(paused,1);assert.equal(c.timers.size,0);await c.visibility(false);await c.visibility(true);assert.equal(calls,1);stop();}
});

test('default browser timers and document listeners keep their native receivers',()=>{
 const c=clock(),previousWindow=Object.getOwnPropertyDescriptor(globalThis,'window'),previousDocument=Object.getOwnPropertyDescriptor(globalThis,'document');let listener;
 const browser={setTimeout(callback,delay){assert.equal(this,browser,'setTimeout requires Window');return c.environment.setTimer(callback,delay);},clearTimeout(timer){assert.equal(this,browser,'clearTimeout requires Window');c.environment.clearTimer(timer);}};
 const document={visibilityState:'visible',addEventListener(type,callback){assert.equal(this,document);assert.equal(type,'visibilitychange');listener=callback;},removeEventListener(type,callback){assert.equal(this,document);assert.equal(type,'visibilitychange');assert.equal(callback,listener);listener=undefined;}};
 Object.defineProperty(globalThis,'window',{value:browser,configurable:true});Object.defineProperty(globalThis,'document',{value:document,configurable:true});
 try{const stop=startGuestPolling(async()=>{},()=>{},()=>false);assert.equal(c.delay(),30000);assert.equal(typeof listener,'function');stop();assert.equal(c.timers.size,0);assert.equal(listener,undefined);}
 finally{if(previousWindow)Object.defineProperty(globalThis,'window',previousWindow);else delete globalThis.window;if(previousDocument)Object.defineProperty(globalThis,'document',previousDocument);else delete globalThis.document;}
});
