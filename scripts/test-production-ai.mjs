// Imports the existing adapter/service regressions and their offline transpilation.
import './test-reply-assistant.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import ts from 'typescript';
const base='../artifacts/reply-assistant-tests/lib/server/reply-assistant/';
const {replyProvider,replyWorkspaceAllowed,PRODUCTION_AI_WORKSPACE:W}=await import(base+'provider.mjs');
const {createReplyAssistant,createSuggestionLimiter}=await import(base+'service.mjs');
const {createSharedSuggestionBudget,SUGGESTION_BUDGET_SCRIPT}=await import(base+'shared-limit.mjs');
const U='33333333-3333-4333-8333-333333333333',C='22222222-2222-4222-8222-222222222222',OTHER='11111111-1111-4111-8111-111111111111';
const environment={NODE_ENV:'production',VERCEL_ENV:'production',HELPPILOT_PRODUCTION_AI:'enabled',HELPPILOT_AI_PROVIDER:'gemini',HELPPILOT_GEMINI_API_KEY:'OFFLINE_SYNTHETIC_KEY',HELPPILOT_GEMINI_MODEL:'gemini-offline-fixture'};
const config={secret:'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789',baseURL:'https://helppilot-ai-showcase.vercel.app',secureCookies:true,production:{redisURL:'https://offline-fixture.upstash.io',redisToken:'OFFLINE_REDIS_TOKEN'}};
function fixture(overrides={}) {
 const counts={provider:0,context:0,quota:0,auth:0};
 const service=createReplyAssistant({environment,authenticate:async()=>{counts.auth++;return{id:U}},loadContext:async()=>{counts.context++;return{subject:'Synthetic',status:'OPEN',messages:[{id:C,senderType:'CUSTOMER',content:'Synthetic question'}]}},provider:{suggest:async()=>{counts.provider++;return'Synthetic draft'}},limiter:createSuggestionLimiter(),beforeProvider:async()=>{counts.quota++;return true},...overrides});
 return{service,counts};
}
test('production opt-in is Gemini-only, preview-safe and requires valid configuration',()=>{
 const forbidden=()=>{throw Error('NETWORK_FORBIDDEN')};
 assert.ok(replyProvider(environment,forbidden));
 for(const change of [{HELPPILOT_PRODUCTION_AI:undefined},{HELPPILOT_PRODUCTION_AI:'true'},{HELPPILOT_AI_PROVIDER:'openai'},{VERCEL_ENV:'preview'},{VERCEL_ENV:'development'},{VERCEL_ENV:undefined},{NODE_ENV:'development'},{HELPPILOT_GEMINI_API_KEY:''},{HELPPILOT_GEMINI_MODEL:'../invalid'}])assert.equal(replyProvider({...environment,...change},forbidden),null);
 assert.equal(replyWorkspaceAllowed(W,environment),true);assert.equal(replyWorkspaceAllowed(OTHER,environment),false);
});
test('approved ID alone never substitutes for agent permission or conversation scope',async()=>{
 const other=fixture();assert.ok((await other.service.suggest(OTHER,C)).error);assert.deepEqual(other.counts,{provider:0,context:0,quota:0,auth:1});
 for(const overrides of [{authenticate:async()=>{throw Error('DENIED')}},{loadContext:async()=>{throw Error('DENIED_TENANT')}}]){
  const f=fixture(overrides);assert.ok((await f.service.suggest(W,C)).error);assert.equal(f.counts.provider,0);assert.equal(f.counts.quota,0);
 }
});
test('production requires shared admission after authorization; no local fallback or retries',async t=>{
 t.mock.method(console,'warn',()=>{});
 for(const beforeProvider of [undefined,async()=>false,async()=>{throw Error('PRIVATE_REDIS_FAILURE')}]){
  const f=fixture({beforeProvider});assert.ok((await f.service.suggest(W,C)).error);assert.equal(f.counts.context,1);assert.equal(f.counts.provider,0);
 }
 const f=fixture();assert.deepEqual(await f.service.suggest(W,C),{draft:'Synthetic draft'});assert.deepEqual(f.counts,{provider:1,context:2,quota:1,auth:2});
});
// Stateful offline Redis command fixture; no sockets, credentials or live commands.
function redisFixture(){
 let now=0;const buckets=new Map(),commands=[];
 const transport=async(url,init)=>{
  assert.equal(url,config.production.redisURL);assert.equal(init.redirect,'error');assert.equal(init.cache,'no-store');assert.ok(init.signal instanceof AbortSignal);
  const command=JSON.parse(init.body);commands.push(command);assert.equal(command[0],'EVAL');assert.equal(command[1],SUGGESTION_BUDGET_SCRIPT);assert.equal(command[2],3);
  const keys=command.slice(3,6),args=command.slice(6);assert.deepEqual(args,[5,60,20,60,100,86400]);
  assert.ok(keys.every(k=>/^helppilot:ai:\{[0-9a-f]{20}\}:/.test(k)));assert.ok(!JSON.stringify(keys).includes(U));
  for(let i=0;i<3;i++){
   let b=buckets.get(keys[i]);if(!b||b.until<=now){b={n:0,until:now+args[i*2+1]*1000};buckets.set(keys[i],b);}b.n++;if(b.n>args[i*2])return Response.json({result:0});
  }
  return Response.json({result:1});
 };
 return{transport,commands,advance:ms=>{now+=ms}};
}
test('distributed actor/minute/daily budgets survive new instances and charge failed calls',async()=>{
 const r=redisFixture(),one=createSharedSuggestionBudget(config,r.transport),two=createSharedSuggestionBudget(config,r.transport);
 for(let i=0;i<5;i++)assert.equal(await (i%2?one:two)(U,W),true);assert.equal(await two(U,W),false);
 r.advance(60001);assert.equal(await one(U,W),true);
 const global=redisFixture();for(let i=0;i<20;i++)assert.equal(await createSharedSuggestionBudget(config,global.transport)(`${String(i).padStart(8,'0')}-1111-4111-8111-111111111111`,W),true);
 assert.equal(await createSharedSuggestionBudget(config,global.transport)(U,W),false);
 const daily=redisFixture();for(let minute=0;minute<5;minute++){
  for(let i=0;i<20;i++)assert.equal(await createSharedSuggestionBudget(config,daily.transport)(`${String(i).padStart(8,'0')}-1111-4111-8111-111111111111`,W),true);
  daily.advance(60001);
 }
 assert.equal(await createSharedSuggestionBudget(config,daily.transport)(U,W),false);daily.advance(86400001);assert.equal(await createSharedSuggestionBudget(config,daily.transport)(U,W),true);
 let provider=0;const failed=createReplyAssistant({environment,authenticate:async()=>({id:U}),loadContext:async()=>({subject:'Synthetic',status:'OPEN',messages:[{id:C,senderType:'CUSTOMER',content:'Test'}]}),provider:{suggest:async()=>{provider++;throw Error('OFFLINE_FAILURE')}},limiter:createSuggestionLimiter(),beforeProvider:one});
 await failed.suggest(W,C);assert.equal(provider,1);assert.equal(r.commands.length,8); // each attempt charged once, never refunded
});
test('malformed Redis config/responses, unavailable transport and wrong scope fail closed once',async()=>{
 for(const change of [{production:undefined},{secureCookies:false},{baseURL:'https://alternate.vercel.app'},{secret:'short'},{production:{...config.production,redisURL:'https://external.example'}},{production:{...config.production,redisToken:'bad\nvalue'}}])assert.throws(()=>createSharedSuggestionBudget({...config,...change},async()=>{throw Error('FORBIDDEN')}));
 for(const make of [()=>Response.json({result:0}),()=>Response.json({result:'1'}),()=>Response.json({result:1,error:'PRIVATE'}),()=>Response.json([]),()=>new Response('PRIVATE'),()=>new Response('x'.repeat(1025)),()=>new Response('PRIVATE',{status:503}),()=>{throw Error('PRIVATE')},()=>{throw new DOMException('PRIVATE','TimeoutError')}]){
  let calls=0;const allow=createSharedSuggestionBudget(config,async()=>{calls++;return make()});assert.equal(await allow(U,W),false);assert.equal(calls,1);
 }
 let calls=0;const allow=createSharedSuggestionBudget(config,async()=>{calls++;return Response.json({result:1})});assert.equal(await allow(U,OTHER),false);assert.equal(await allow('not-an-actor',W),false);assert.equal(calls,0);
});

// Execute the real suggestion action against inert headers/config/assistant exports.
const out='artifacts/reply-assistant-tests/lib/server/reply-assistant/';
writeFileSync(out+'action-state.mjs',`export const state={origin:null,suggest:async()=>{throw Error('UNEXPECTED_CALL')}};`);
writeFileSync(out+'action-assistant.mjs',`import{state}from'./action-state.mjs';export const replyAssistant=()=>({suggest:(...args)=>state.suggest(...args)});`);
const actionSource=readFileSync('app/app/inbox/actions.ts','utf8');
const ast=ts.createSourceFile('actions.ts',actionSource,ts.ScriptTarget.Latest,true);
const action=ast.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text==='suggestReply').getText(ast);
const prefix=`import{suggestionExecution,SuggestionDeadlineError}from'./execution.mjs';import{trustedOrigin}from'../auth/request-policy.mjs';import{state}from'./action-state.mjs';const headers=async()=>new Headers(state.origin===null?{}:{origin:state.origin});const authConfiguration=()=>({baseURL:'https://helppilot-ai-showcase.vercel.app'});`;
writeFileSync(out+'action.mjs',ts.transpileModule(prefix+action,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText.replace('"@/lib/server/reply-assistant"','"./action-assistant.mjs"'));
const {state}=await import(base+'action-state.mjs'),{suggestReply}=await import(base+'action.mjs');
test('actual action enforces exact Origin and returns only a draft, with no sending',async t=>{
 t.mock.method(console,'info',()=>{});let calls=0;state.suggest=async()=>{calls++;return{draft:'Synthetic draft'}};
 for(const origin of [null,'http://helppilot-ai-showcase.vercel.app','https://evil.example','https://helppilot-ai-showcase.vercel.app/','https://helppilot-ai-showcase.vercel.app, https://evil.example']){state.origin=origin;assert.ok((await suggestReply(W,C)).error);}
 assert.equal(calls,0);state.origin=config.baseURL;assert.deepEqual(await suggestReply(W,C),{draft:'Synthetic draft'});assert.equal(calls,1);
});

// Exercise the real production composition; only session/storage adapters are inert.
writeFileSync(out+'runtime-state.mjs',`export const runtime={config:null,denied:false,loads:0};export const authConfiguration=()=>{if(!runtime.config)throw Error('OFFLINE_CONFIG_UNAVAILABLE');return runtime.config};export const requireAuthenticatedUser=async()=>({id:'${U}'});export const supportService=()=>({replyContext:async()=>{runtime.loads++;if(runtime.denied)throw Error('OFFLINE_ACCESS_DENIED');return{subject:'Synthetic',status:'OPEN',messages:[{id:'${C}',senderType:'CUSTOMER',content:'Synthetic question'}]}}});`);
let runtimeSource=ts.transpileModule(readFileSync('lib/server/reply-assistant/index.ts','utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
runtimeSource=runtimeSource.replace(/(from\s*["'])(\.[^"']+)(["'])/g,'$1$2.mjs$3').replaceAll('"../auth/session.mjs"','"./runtime-state.mjs"').replaceAll('"../auth/configuration.mjs"','"./runtime-state.mjs"').replaceAll('"../support.mjs"','"./runtime-state.mjs"');
writeFileSync(out+'runtime.mjs',runtimeSource);
const {runtime}=await import(base+'runtime-state.mjs'),runtimeAssistant=await import(base+'runtime.mjs');
test('real production factory requires valid configuration, scoped authorization and Redis before Gemini',async t=>{
 t.mock.method(console,'warn',()=>{});t.mock.method(console,'info',()=>{});
 const before=Object.fromEntries(Object.keys(environment).map(k=>[k,process.env[k]]));
 try{
  Object.assign(process.env,environment);runtime.config=null;assert.equal(runtimeAssistant.replySuggestionsAvailable(W),false);
  runtime.config=config;assert.equal(runtimeAssistant.replySuggestionsAvailable(W),true);assert.equal(runtimeAssistant.replySuggestionsAvailable(OTHER),false);
  const order=[];let quota=true;
  t.mock.method(globalThis,'fetch',async(url)=>{
   if(url===config.production.redisURL){order.push('redis');return Response.json({result:quota?1:0});}
   assert.match(String(url),/^https:\/\/generativelanguage.googleapis.com\/v1beta\/models\/gemini-offline-fixture:generateContent$/);order.push('gemini');
   return Response.json({candidates:[{finishReason:'STOP',content:{role:'model',parts:[{text:'Synthetic editable draft'}]}}]});
  });
  assert.ok((await runtimeAssistant.replyAssistant().suggest(OTHER,C)).error);assert.deepEqual(order,[]);
  runtime.denied=true;assert.ok((await runtimeAssistant.replyAssistant().suggest(W,C)).error);assert.deepEqual(order,[]);runtime.denied=false;
  quota=false;assert.ok((await runtimeAssistant.replyAssistant().suggest(W,C)).error);assert.deepEqual(order,['redis']);
  quota=true;assert.deepEqual(await runtimeAssistant.replyAssistant().suggest(W,C),{draft:'Synthetic editable draft'});assert.deepEqual(order,['redis','redis','gemini']);
  process.env.HELPPILOT_PRODUCTION_AI='';assert.equal(runtimeAssistant.replySuggestionsAvailable(W),false);assert.ok((await runtimeAssistant.replyAssistant().suggest(W,C)).error);assert.equal(order.length,3);
 }finally{for(const [key,value]of Object.entries(before))if(value===undefined)delete process.env[key];else process.env[key]=value;runtime.config=null;runtime.denied=false;}
});
