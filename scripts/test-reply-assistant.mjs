import assert from "node:assert/strict";
import {test} from "node:test";
import {readFileSync,writeFileSync,mkdirSync} from "node:fs";
import {dirname,resolve} from "node:path";
import {pathToFileURL} from "node:url";
import ts from "typescript";
const output=resolve("artifacts/reply-assistant-tests");
for(const file of ["lib/server/auth/policy.ts","lib/server/auth/request-policy.ts","lib/server/reply-assistant/execution.ts","lib/server/reply-assistant/provider.ts","lib/server/reply-assistant/service.ts","lib/server/reply-assistant/shared-limit.ts"]){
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
const geminiEnv={HELPPILOT_AI_PROVIDER:"gemini",HELPPILOT_GEMINI_API_KEY:"FAKE_GEMINI_OFFLINE_KEY_ONLY",HELPPILOT_GEMINI_MODEL:"gemini-3.5-flash-lite"};
function geminiResponse(parts=[{text:"Could you share your order number?"}], finishReason="STOP"){return Response.json({candidates:[{finishReason,content:{role:"model",parts}}]});}
test("Gemini requires its own explicit valid configuration and never falls back to OpenAI",()=>{
 let calls=0;const transport=async()=>{calls++;throw Error("NETWORK_FORBIDDEN")};
 for(const change of [{HELPPILOT_GEMINI_API_KEY:""},{HELPPILOT_GEMINI_API_KEY:"invalid key with whitespace"},{HELPPILOT_GEMINI_MODEL:""},{HELPPILOT_GEMINI_MODEL:"../model?key=private"},{HELPPILOT_GEMINI_MODEL:"gemini-model#private"}])assert.equal(replyProvider({...env,...geminiEnv,...change},transport),null);
 assert.equal(calls,0);assert.ok(replyProvider(geminiEnv,transport));
});
test("Gemini uses official fixed HTTPS endpoint, header-only key and bounded untrusted context",async()=>{
 let captured;const provider=replyProvider({...env,...geminiEnv},async(url,init)=>{captured={url,init};return geminiResponse()});
 const ctx={...context(),subject:"s".repeat(300),email:"PRIVATE_EMAIL",token:"PRIVATE_TOKEN",messages:Array.from({length:15},(_,i)=>({id:String(i),senderType:"CUSTOMER",content:"x".repeat(1500)}))};
 assert.ok((await fixture({provider,loadContext:async()=>ctx}).service.suggest(W,C)).draft);
 assert.equal(captured.url,"https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent");assert.ok(!captured.url.includes(geminiEnv.HELPPILOT_GEMINI_API_KEY));
 assert.equal(captured.init.headers["x-goog-api-key"],geminiEnv.HELPPILOT_GEMINI_API_KEY);assert.equal(captured.init.headers.Authorization,undefined);
 assert.equal(captured.init.redirect,"error");assert.equal(captured.init.cache,"no-store");assert.ok(captured.init.signal instanceof AbortSignal);
 const body=JSON.parse(captured.init.body),input=JSON.parse(body.contents[0].parts[0].text).untrusted_conversation;
 assert.match(body.systemInstruction.parts[0].text,/untrusted/);assert.deepEqual(body.generationConfig,{candidateCount:1,maxOutputTokens:400,responseMimeType:"text/plain"});assert.equal(body.tools,undefined);assert.equal(body.cachedContent,undefined);
 assert.equal(input.subject.length,240);assert.equal(input.messages.length,12);assert.ok(input.messages.every(m=>m.text.length===1000));
 for(const secret of ["PRIVATE_EMAIL","PRIVATE_TOKEN",env.HELPPILOT_AI_API_KEY,geminiEnv.HELPPILOT_GEMINI_API_KEY])assert.ok(!captured.init.body.includes(secret));assert.ok(!captured.init.body.includes('"id"'));
});
test("Gemini drafts omit thoughts/signatures, stay editable-only and revalidate access",async()=>{
 let calls=0;const provider=replyProvider(geminiEnv,async()=>{calls++;return geminiResponse([{text:"PRIVATE_REASONING",thought:true,thoughtSignature:"PRIVATE_SIGNATURE"},{text:" Thanks for reaching out."},{text:"Could you share your order number? "}])});
 const original=context();const f=fixture({provider});assert.deepEqual(await f.service.suggest(W,C),{draft:"Thanks for reaching out.\nCould you share your order number?"});assert.deepEqual(context(),original);assert.equal(f.counts().auths,2);assert.equal(f.counts().loads,2);
 for(const overrides of [{authenticate:async()=>{throw new AccessDeniedError()}},{loadContext:async()=>{throw new AccessDeniedError()}}]){const prior=calls;assert.ok((await fixture({provider,...overrides}).service.suggest(W,C)).error);assert.equal(calls,prior);}
 let loads=0;const changed=await fixture({provider,loadContext:async()=>({...context(),subject:++loads===1?"Before":"After"})}).service.suggest(W,C);assert.equal(changed.draft,undefined);assert.match(changed.error,/changed/);
});
test("Gemini rejects blocked incomplete malformed non-text and credential-echo output",async t=>{
 t.mock.method(console,"warn",()=>{});
 const payloads=[{promptFeedback:{blockReason:"SAFETY"}},{candidates:[]},{candidates:[{},{}]},null];
 for(const payload of payloads)assert.ok((await fixture({provider:replyProvider(geminiEnv,async()=>Response.json(payload))}).service.suggest(W,C)).error);
 for(const [parts,reason]of [[[{text:"partial"}],"MAX_TOKENS"],[[{text:"blocked"}],"SAFETY"],[[{text:"unknown"}],"UNKNOWN"],[[{functionCall:{name:"private"}}],"STOP"],[[{text:"fake",functionCall:{name:"private"}}],"STOP"],[[{text:"private",thought:"true"}],"STOP"],[[{text:"only thought",thought:true}],"STOP"],[[{text:""}],"STOP"],[[{text:"bad\0text"}],"STOP"],[[{text:"x".repeat(2001)}],"STOP"],[[{text:geminiEnv.HELPPILOT_GEMINI_API_KEY}],"STOP"]]){
  let calls=0;const result=await fixture({provider:replyProvider(geminiEnv,async()=>{calls++;return geminiResponse(parts,reason)})}).service.suggest(W,C);assert.ok(result.error);assert.equal(result.draft,undefined);assert.equal(calls,1);
 }
});
test("Gemini errors retain only safe allowlisted diagnostics and do not retry",async t=>{
 const seen=[];t.mock.method(console,"warn",(_label,data)=>seen.push(data));
 for(const [status,code,category]of [[400,"INVALID_ARGUMENT","REQUEST_REJECTED"],[401,"UNAUTHENTICATED","AUTHENTICATION_REJECTED"],[403,"PERMISSION_DENIED","ACCESS_DENIED"],[404,"NOT_FOUND","MODEL_UNAVAILABLE"],[429,"RESOURCE_EXHAUSTED","RATE_OR_QUOTA_LIMITED"],[503,"UNAVAILABLE","PROVIDER_UNAVAILABLE"],[504,"DEADLINE_EXCEEDED","TIMEOUT"],[429,"PRIVATE_UNKNOWN_CODE","RATE_OR_QUOTA_LIMITED"]]){
  let calls=0;const provider=replyProvider(geminiEnv,async()=>{calls++;return Response.json({error:{status:code,message:"PRIVATE_BODY "+geminiEnv.HELPPILOT_GEMINI_API_KEY,details:[{private:"PRIVATE_DETAILS"}]}},{status})});
  const result=await fixture({provider}).service.suggest(W,C);assert.ok(result.error);assert.equal(result.draft,undefined);assert.equal(calls,1);assert.deepEqual(seen.at(-1),{stage:"PROVIDER_REQUEST",category,httpStatus:status,providerCode:code==="PRIVATE_UNKNOWN_CODE"?null:code});
 }
 const logs=JSON.stringify(seen);for(const secret of [geminiEnv.HELPPILOT_GEMINI_API_KEY,"PRIVATE_BODY","PRIVATE_DETAILS","PRIVATE_UNKNOWN_CODE"])assert.ok(!logs.includes(secret));
});
test("Gemini transport timeouts malformed and oversized responses fail safely without retry",async t=>{
 const seen=[];t.mock.method(console,"warn",(_label,data)=>seen.push(data));
 for(const [make,category]of [[()=>{throw new DOMException("PRIVATE_TIMEOUT","TimeoutError")},"TIMEOUT"],[()=>{throw Error("PRIVATE_NETWORK")},"NETWORK_FAILURE"],[()=>new Response("PRIVATE_BAD_JSON"),"MALFORMED_RESPONSE"],[()=>new Response("x".repeat(65537)),"RESPONSE_TOO_LARGE"]]){
  let calls=0;const result=await fixture({provider:replyProvider(geminiEnv,async()=>{calls++;return make()})}).service.suggest(W,C);assert.ok(result.error);assert.equal(calls,1);assert.equal(seen.at(-1).category,category);
 }
 assert.ok(!JSON.stringify(seen).includes("PRIVATE"));
});

test("Gemini treats header-safe keys as opaque without trimming or applying guessed alphabets",async()=>{
 for(const key of ["FAKE.opaque:credential+with/punctuation==","synthetic-token", "FAKE."+"a".repeat(600)]){
  let header;const provider=replyProvider({...geminiEnv,HELPPILOT_GEMINI_API_KEY:key},async(_url,init)=>{header=new Headers(init.headers).get("x-goog-api-key");return geminiResponse()});
  assert.ok(provider);assert.ok((await fixture({provider}).service.suggest(W,C)).draft);assert.equal(header,key);
 }
});
test("Gemini malformed credential configuration is rejected before transport without normalization",()=>{
 let calls=0;const transport=async()=>{calls++;throw Error("NETWORK_FORBIDDEN")};
 for(const key of [undefined,""," "," leading","trailing ","inside space","tab\tkey","line\r\nX-Evil:injection","null\0key","del\x7fkey","unicode-\u2603",'"quoted"',"'quoted'","HELPPILOT_GEMINI_API_KEY=fake","GEMINI_API_KEY=fake","GOOGLE_API_KEY=fake","x-goog-api-key:fake","Bearer fake","<your-private-key>","placeholder","your_api_key","replace-me","a".repeat(8193)])assert.equal(replyProvider({...geminiEnv,HELPPILOT_GEMINI_API_KEY:key},transport),null);
 assert.equal(calls,0);
});

const {suggestionExecution}=await load("lib/server/reply-assistant/execution");
test("end-to-end deadline bounds never-settling authorization context provider and revalidation",async t=>{
 t.mock.method(console,"info",()=>{});
 for(const point of ["auth","context","provider","revalidation"]){let auths=0,providerCalls=0;const clock=suggestionExecution(10);let signal;
 const f=fixture({authenticate:async()=>{auths++;return point==="auth"||point==="revalidation"&&auths===2?new Promise(()=>{}):{id:U}},loadContext:async()=>point==="context"?new Promise(()=>{}):context(),provider:{suggest:async(_ctx,s)=>{signal=s;providerCalls++;return point==="provider"?new Promise(()=>{}):"Synthetic draft"}}});
 try{const result=await f.service.suggest(W,C,clock);assert.match(result.error,/timed out/);assert.equal(result.draft,undefined);assert.ok(providerCalls<=1);if(signal)assert.equal(signal.aborted,true);}finally{clock.close();}
 }
});
test("deadline aborts both provider transports and discards late completion",async t=>{
 t.mock.method(console,"info",()=>{});t.mock.method(console,"warn",()=>{});
 for(const config of [env,geminiEnv]){const clock=suggestionExecution(10);let calls=0;const provider=replyProvider(config,async(_url,init)=>{calls++;return new Promise((_resolve,reject)=>init.signal.addEventListener("abort",()=>reject(new DOMException("PRIVATE","AbortError")),{once:true}))});try{assert.ok((await fixture({provider}).service.suggest(W,C,clock)).error);assert.equal(calls,1);}finally{clock.close();}}
 let finish;const clock=suggestionExecution(10);let auths=0;const f=fixture({authenticate:async()=>{auths++;return{id:U}},provider:{suggest:()=>new Promise(r=>{finish=r})}});const result=await f.service.suggest(W,C,clock);assert.ok(result.error);finish("Late draft");await new Promise(r=>setTimeout(r,5));assert.equal(auths,1);assert.equal(result.draft,undefined);clock.close();
});
test("safe stage markers correlate normal success without private identifiers",async t=>{
 const entries=[];t.mock.method(console,"info",(label,data)=>entries.push({label,...data}));const clock=suggestionExecution(1000);clock.mark("ACTION_ENTRY","STARTED");try{assert.ok((await fixture().service.suggest(W,C,clock)).draft);clock.mark("ACTION_COMPLETION","SUCCEEDED");}finally{clock.close();}
 assert.deepEqual(entries.map(e=>e.stage),["ACTION_ENTRY","PROVIDER_START","PROVIDER_COMPLETION","ACTION_COMPLETION"]);assert.equal(new Set(entries.map(e=>e.correlation)).size,1);for(const privateValue of [W,C,U,"Package question","Where is my order?"])assert.ok(!JSON.stringify(entries).includes(privateValue));
});

test("action execution boundary rejects stalled setup and already-expired late values",async t=>{
 t.mock.method(console,"info",()=>{});const clock=suggestionExecution(10);try{await assert.rejects(()=>clock.run(()=>new Promise(()=>{})),/SUGGESTION_DEADLINE/);assert.equal(clock.signal.aborted,true);await assert.rejects(()=>clock.run(async()=>"late"),/SUGGESTION_DEADLINE/);}finally{clock.close();}
 const start=Date.now();const delayed=suggestionExecution(1000);try{t.mock.method(Date,"now",()=>start+5000);assert.throws(()=>delayed.check(),/SUGGESTION_DEADLINE/);}finally{delayed.close();}
});

test("production and preview AI stay disabled even with valid keys",()=>{for(const config of [env,geminiEnv])for(const restriction of [{NODE_ENV:"production"},{VERCEL_ENV:"preview"}])assert.equal(replyProvider({...config,...restriction},async()=>{throw Error("NETWORK_FORBIDDEN")}),null);});
