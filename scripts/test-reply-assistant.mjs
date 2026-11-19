import assert from "node:assert/strict";
import {test} from "node:test";
import {readFileSync,writeFileSync,mkdirSync} from "node:fs";
import {dirname,resolve} from "node:path";
import {pathToFileURL} from "node:url";
import ts from "typescript";
const output=resolve("artifacts/reply-assistant-tests");
for(const file of ["lib/server/auth/policy.ts","lib/server/reply-assistant/provider.ts","lib/server/reply-assistant/service.ts"]){
 const destination=resolve(output,file.replace(/\.ts$/,".mjs"));mkdirSync(dirname(destination),{recursive:true});
 writeFileSync(destination,ts.transpileModule(readFileSync(file,"utf8"),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText.replace(/(from\s*["'])(\.[^"']+)(["'])/g,"$1$2.mjs$3"));
}
const load=file=>import(pathToFileURL(resolve(output,file+".mjs")).href);
const {createReplyAssistant,createSuggestionLimiter,boundedContext}=await load("lib/server/reply-assistant/service");
const {replyProvider,AI_UNAVAILABLE}=await load("lib/server/reply-assistant/provider");
const {AccessDeniedError}=await load("lib/server/auth/policy");
const W="11111111-1111-4111-8111-111111111111",C="22222222-2222-4222-8222-222222222222",U="33333333-3333-4333-8333-333333333333";
const context=()=>({subject:"Package question",status:"OPEN",messages:[{id:C,senderType:"CUSTOMER",content:"Where is my order?"}]});
const env={HELPPILOT_AI_PROVIDER:"openai",HELPPILOT_AI_API_KEY:"FAKE_OFFLINE_PROVIDER_KEY_ONLY",HELPPILOT_AI_MODEL:"offline-test-model"};
function response(text){return Response.json({status:"completed",output:[{type:"message",role:"assistant",content:[{type:"output_text",text}]}]});}
function fixture(overrides={}){
 let providerCalls=0,loads=0,auths=0;
 const deps={authenticate:async()=>{auths++;return{id:U}},loadContext:async()=>{loads++;return context()},provider:{suggest:async()=>{providerCalls++;return "Could you share your order number?"}},limiter:createSuggestionLimiter(),...overrides};
 return {service:createReplyAssistant(deps),counts:()=>({providerCalls,loads,auths})};
}
test("disabled provider never fabricates a reply or contacts storage/provider",async()=>{
 assert.equal(replyProvider({},()=>{throw Error("NETWORK_FORBIDDEN")}),null);
 for(const change of [{HELPPILOT_AI_API_KEY:""},{HELPPILOT_AI_API_KEY:"bad whitespace key too long"},{HELPPILOT_AI_PROVIDER:"unknown"},{HELPPILOT_AI_MODEL:"../invalid"}])assert.equal(replyProvider({...env,...change}),null);
 const f=fixture({provider:null});assert.deepEqual(await f.service.suggest(W,C),{error:AI_UNAVAILABLE});assert.deepEqual(f.counts(),{providerCalls:0,loads:0,auths:1});
});
test("successful suggestion rechecks identity/context, is trimmed and has no message mutation",async()=>{
 const f=fixture();const state=context();assert.deepEqual(await f.service.suggest(W,C),{draft:"Could you share your order number?"});assert.deepEqual(context(),state);assert.deepEqual(f.counts(),{providerCalls:1,loads:2,auths:2});
});
test("anonymous, invalid IDs and denied tenant access never call provider",async()=>{
 const anon=fixture({authenticate:async()=>{throw Error("NO_SESSION")}});assert.ok((await anon.service.suggest(W,C)).error);assert.equal(anon.counts().providerCalls,0);
 const invalid=fixture();for(const args of [[W,"wrong"],["wrong",C],[null,C]])assert.ok((await invalid.service.suggest(...args)).error);assert.deepEqual(invalid.counts(),{providerCalls:0,loads:0,auths:0});
 const denied=fixture({loadContext:async()=>{throw new AccessDeniedError()}});assert.ok((await denied.service.suggest(W,C)).error);assert.equal(denied.counts().providerCalls,0);
});
test("empty or resolved context is not sent to provider",async()=>{
 for(const ctx of [{...context(),status:"RESOLVED"},{...context(),messages:[]},{...context(),messages:[{id:C,senderType:"OWNER",content:"injected"}]}]){
  const f=fixture({loadContext:async()=>ctx});assert.ok((await f.service.suggest(W,C)).error);assert.equal(f.counts().providerCalls,0);
 }
});
test("provider sends bounded quoted data only, keeps key server-side and requests no storage/tools",async()=>{
 let captured;const provider=replyProvider(env,async(url,init)=>{captured={url,init};return response("A concise draft.");});
 const ctx=boundedContext({...context(),subject:"s".repeat(500),customerEmail:"PRIVATE_EMAIL",token:"PRIVATE_TOKEN",messages:Array.from({length:20},(_,i)=>({id:String(i),senderType:"CUSTOMER",content:"x".repeat(3000),email:"PRIVATE_EMAIL"}))});
 assert.deepEqual(await fixture({provider,loadContext:async()=>ctx}).service.suggest(W,C),{draft:"A concise draft."});
 const body=JSON.parse(captured.init.body),input=JSON.parse(body.input).untrusted_conversation;
 assert.equal(captured.url,"https://api.openai.com/v1/responses");assert.equal(captured.init.headers.Authorization,"Bearer "+env.HELPPILOT_AI_API_KEY);
 assert.equal(body.store,false);assert.equal(body.max_output_tokens,400);assert.equal(body.tools,undefined);assert.equal(captured.init.redirect,"error");assert.ok(captured.init.signal instanceof AbortSignal);
 assert.equal(input.subject.length,240);assert.equal(input.messages.length,12);assert.ok(input.messages.every(m=>m.text.length===1000));
 for(const secret of ["PRIVATE_EMAIL","PRIVATE_TOKEN",env.HELPPILOT_AI_API_KEY])assert.ok(!captured.init.body.includes(secret));
 assert.ok(!body.input.includes('"id"'));assert.match(body.instructions,/untrusted/);
});
test("session/membership revocation and changed context discard completed drafts",async()=>{
 let auths=0;
 assert.ok((await fixture({authenticate:async()=>({id:++auths===1?U:C})}).service.suggest(W,C)).error);
 let loads=0;assert.ok((await fixture({loadContext:async()=>{if(++loads===2)throw new AccessDeniedError();return context()}}).service.suggest(W,C)).error);
 loads=0;const result=await fixture({loadContext:async()=>({...context(),subject:++loads===1?"Before":"After"})}).service.suggest(W,C);
 assert.ok(result.error.includes("changed"));assert.equal(result.draft,undefined);
});
test("rate limits and concurrent requests fail closed, release after failure and expire",async()=>{
 let now=0;const limiter=createSuggestionLimiter(()=>now);let finish;
 const first=fixture({limiter,provider:{suggest:()=>new Promise(resolve=>{finish=resolve})}});
 const pending=first.service.suggest(W,C);await new Promise(resolve=>setTimeout(resolve,0));
 const second=await first.service.suggest(W,C);assert.match(second.error,/busy|limited/);finish("Draft");assert.ok((await pending).draft);
 const f=fixture({limiter});for(let i=0;i<4;i++)assert.ok((await f.service.suggest(W,C)).draft);
 assert.match((await f.service.suggest(W,C)).error,/limited/);now=60001;assert.ok((await f.service.suggest(W,C)).draft);
 const failed=fixture({provider:{suggest:async()=>{throw Error("PRIVATE_KEY URL DATABASE SECRET")}}});const value=await failed.service.suggest(W,C);assert.ok(value.error);assert.ok(!JSON.stringify(value).includes("PRIVATE"));
});
test("invalid, oversized, incomplete, refusal and non-text outputs are rejected",async()=>{
 for(const value of [""," ".repeat(20),"x".repeat(2001),"bad\0draft",null,{text:"not text"}]){
  const f=fixture({provider:{suggest:async()=>value}});assert.ok((await f.service.suggest(W,C)).error);
 }
 for(const payload of [{status:"incomplete",output:[]},{status:"completed",output:[{type:"message",role:"assistant",content:[{type:"refusal",refusal:"private reason"}]}]},{status:"completed",output:[]}]){
  const f=fixture({provider:replyProvider(env,async()=>Response.json(payload))});assert.ok((await f.service.suggest(W,C)).error);
 }
});
test("provider HTTP errors, malformed JSON and oversized bodies never escape or retry",async()=>{
 for(const make of [()=>new Response("PRIVATE_PROVIDER_ERROR",{status:429}),()=>new Response("private not json"),()=>new Response("x".repeat(65537))]){
  let calls=0;const f=fixture({provider:replyProvider(env,async()=>{calls++;return make()})});const result=await f.service.suggest(W,C);
  assert.ok(result.error);assert.equal(result.draft,undefined);assert.equal(calls,1);assert.ok(!JSON.stringify(result).includes("PRIVATE"));
 }
});
test("workspace budgets cannot be bypassed by switching actors",()=>{
 const limiter=createSuggestionLimiter();for(let i=0;i<20;i++)limiter.reserve("actor"+i,W)();assert.throws(()=>limiter.reserve("new-actor",W));
});
test("a provider response cannot echo the configured API key to the client",async()=>{
 const f=fixture({provider:replyProvider(env,async()=>response("Echo "+env.HELPPILOT_AI_API_KEY))});
 const result=await f.service.suggest(W,C);assert.ok(result.error);assert.equal(result.draft,undefined);assert.ok(!JSON.stringify(result).includes(env.HELPPILOT_AI_API_KEY));
});
test("transport failure is sanitized without retry and global budget is bounded",async()=>{
 let calls=0;const f=fixture({provider:replyProvider(env,async()=>{calls++;throw Error("PRIVATE_NETWORK_SECRET")})});
 const result=await f.service.suggest(W,C);assert.ok(result.error);assert.equal(calls,1);assert.ok(!JSON.stringify(result).includes("PRIVATE"));
 const limiter=createSuggestionLimiter();for(let i=0;i<50;i++)limiter.reserve("actor"+i,"workspace"+i)();
 assert.throws(()=>limiter.reserve("other","other-workspace"));
});
test("documented REST output handles reasoning items before assistant text and combines text parts",async()=>{
 const provider=replyProvider(env,async()=>Response.json({
  status:"completed",
  output:[
   {type:"reasoning",id:"rs_offline",summary:[]},
   {type:"message",role:"assistant",status:"completed",content:[{type:"output_text",text:"Thanks for reaching out.",annotations:[]},{type:"output_text",text:"Could you share your order number?",annotations:[]}]}
  ]
 }));
 const result=await fixture({provider}).service.suggest(W,C);
 assert.deepEqual(result,{draft:"Thanks for reaching out.\nCould you share your order number?"});
});
test("provider abort is sanitized and never triggers an automatic retry",async()=>{
 let calls=0;
 const provider=replyProvider(env,async(_url,init)=>{
  calls++;assert.ok(init.signal instanceof AbortSignal);
  throw new DOMException("OFFLINE_PRIVATE_TIMEOUT_DETAIL","TimeoutError");
 });
 const result=await fixture({provider}).service.suggest(W,C);
 assert.equal(calls,1);assert.equal(result.draft,undefined);assert.ok(result.error);
 assert.ok(!JSON.stringify(result).includes("OFFLINE_PRIVATE_TIMEOUT_DETAIL"));
});
test("sanitized diagnostics distinguish authentication access model quota and rate failures",async t=>{
 const seen=[];t.mock.method(console,"warn",(_label,value)=>seen.push(value));
 for(const [status,code,category]of [
  [401,"invalid_api_key","AUTHENTICATION_REJECTED"],[403,"permission_denied","ACCESS_DENIED"],
  [404,"model_not_found","MODEL_UNAVAILABLE"],[429,"insufficient_quota","QUOTA_EXHAUSTED"],
  [429,"credit_balance_exhausted","QUOTA_EXHAUSTED"],[429,"rate_limit_exceeded","RATE_LIMITED"],
  [429,"UNTRUSTED_PRIVATE_CODE","RATE_OR_QUOTA_LIMITED"],[503,null,"PROVIDER_UNAVAILABLE"]
 ]){
  const provider=replyProvider(env,async()=>Response.json({error:{code,message:"PRIVATE_BODY_SECRET "+env.HELPPILOT_AI_API_KEY,headers:{Authorization:"PRIVATE_HEADER"}}},{status}));
  const result=await fixture({provider}).service.suggest(W,C);
  assert.equal(result.draft,undefined);assert.ok(result.error);
  assert.deepEqual(seen.at(-1),{stage:"PROVIDER_REQUEST",category,httpStatus:status,providerCode:code==="UNTRUSTED_PRIVATE_CODE"?null:code});
 }
 const logs=JSON.stringify(seen);
 for(const secret of ["PRIVATE_BODY_SECRET","PRIVATE_HEADER",env.HELPPILOT_AI_API_KEY,"UNTRUSTED_PRIVATE_CODE"])assert.ok(!logs.includes(secret));
});
test("malformed error bodies preserve HTTP status without exposing body or guessing quota",async t=>{
 const seen=[];t.mock.method(console,"warn",(_label,value)=>seen.push(value));
 const result=await fixture({provider:replyProvider(env,async()=>new Response("PRIVATE_RESPONSE_BODY",{status:429}))}).service.suggest(W,C);
 assert.ok(result.error);assert.deepEqual(seen,[{stage:"PROVIDER_REQUEST",category:"RATE_OR_QUOTA_LIMITED",httpStatus:429,providerCode:null}]);
});
test("timeout network and output token budget failures retain only safe diagnostic categories",async t=>{
 const seen=[];t.mock.method(console,"warn",(_label,value)=>seen.push(value));
 for(const [transport,category,status]of [
  [async()=>{throw new DOMException("PRIVATE_TIMEOUT_DETAIL","TimeoutError")},"TIMEOUT",null],
  [async()=>{throw new TypeError("PRIVATE_NETWORK_DETAIL")},"NETWORK_FAILURE",null],
  [async()=>Response.json({status:"incomplete",incomplete_details:{reason:"max_output_tokens"},output:[]}),"OUTPUT_TOKEN_LIMIT",200]
 ]){
  assert.ok((await fixture({provider:replyProvider(env,transport)}).service.suggest(W,C)).error);
  assert.deepEqual(seen.at(-1),{stage:"PROVIDER_REQUEST",category,httpStatus:status,providerCode:null});
 }
 assert.ok(!JSON.stringify(seen).includes("PRIVATE"));
});