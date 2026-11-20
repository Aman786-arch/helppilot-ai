import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import ts from 'typescript';
import {fixture,load} from './test-guest-chat.mjs';
const gate=await load('lib/server/guest-chat/gate'),approved=gate.APPROVED_GUEST_WORKSPACE;
const {createGuestService}=await load('lib/server/guest-chat/service');
const {createGuestProtocol}=await load('lib/server/guest-chat/protocol');
const {createProductionGuestProtocol}=await load('lib/server/guest-chat/production');
const {GuestDenied,issueGuestToken}=await load('lib/server/guest-chat/security');
const {LOCAL_DEMO}=await load('lib/server/local-demo-policy');
const enabled={NODE_ENV:'production',VERCEL_ENV:'production',HELPPILOT_PRODUCTION_AUTH:'enabled',BETTER_AUTH_URL:approved.origin,HELPPILOT_PRODUCTION_GUEST_CHAT:'enabled',HELPPILOT_GUEST_CHAT_WORKSPACE_ID:approved.id,HELPPILOT_GUEST_CHAT_WORKSPACE_SLUG:approved.slug};
const config={baseURL:approved.origin,secret:'Offline-Chat-0123456789-ABCDEFGHIJKLMNOPQRSTUVWXYZ-abcdef',secureCookies:true,production:{google:{clientId:'offline.apps.googleusercontent.com',clientSecret:'offline-only'},redisURL:'https://offline.upstash.io',redisToken:'synthetic-redis-only'}};
const output=resolve('artifacts/guest-gate-tests');mkdirSync(output,{recursive:true});
const url=name=>pathToFileURL(resolve(output,name+'.mjs')).href;
const core=name=>pathToFileURL(resolve('artifacts/guest-chat-tests/lib/server',name+'.mjs')).href;
writeFileSync(resolve(output,'db.mjs'),'export function getDb(){globalThis.__gate.dbCalls++;return globalThis.__gate.fixture.db;}');
writeFileSync(resolve(output,'auth.mjs'),'export function authConfiguration(){globalThis.__gate.authCalls++;return globalThis.__gate.config;}');
writeFileSync(resolve(output,'headers.mjs'),'export async function headers(){globalThis.__gate.headerCalls++;return globalThis.__gate.headers;}');
writeFileSync(resolve(output,'navigation.mjs'),'export function notFound(){throw Error("OFFLINE_NOT_FOUND");}');
writeFileSync(resolve(output,'component.mjs'),'export function CustomerChat(){return null;}');
function compile(file,name,replacements){let source=readFileSync(file,'utf8');for(const [from,to]of Object.entries(replacements))source=source.replaceAll('"'+from+'"','"'+to+'"');writeFileSync(resolve(output,name+'.mjs'),ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX}}).outputText);}
compile('lib/server/guest-chat/runtime.ts','runtime',{'../db':url('db'),'../auth/configuration':url('auth'),'../local-demo-policy':core('local-demo-policy'),...Object.fromEntries(['service','security','protocol','gate','production'].map(name=>['./'+name,core('guest-chat/'+name)]))});
compile('app/chat/[workspaceSlug]/[operation]/route.ts','route',{'@/lib/server/guest-chat/gate':core('guest-chat/gate'),'@/lib/server/local-demo-policy':core('local-demo-policy'),'@/lib/server/guest-chat/runtime':url('runtime')});
compile('app/chat/[workspaceSlug]/page.tsx','page',{'next/headers':url('headers'),'next/navigation':url('navigation'),'@/components/customer-chat/customer-chat':url('component'),'@/lib/server/guest-chat/gate':core('guest-chat/gate'),'@/lib/server/guest-chat/runtime':url('runtime')});
const route=await import(url('route')),page=(await import(url('page'))).default,runtime=await import(url('runtime'));
function setup(){const f=fixture();f.state().workspaces[0].id=approved.id;f.state().workspaces[0].slug=approved.slug;const state={fixture:f,config,dbCalls:0,authCalls:0,headerCalls:0,headers:new Headers({host:new URL(approved.origin).host}),commands:[]};globalThis.__gate=state;return state;}
const keys=[...Object.keys(enabled),'VERCEL','CI','HELPPILOT_LOCAL_DEMO','HELPPILOT_LOCAL_DEMO_DATABASE','BETTER_AUTH_DEV_ALLOW_UNVERIFIED'];
async function environment(env,work){const before=Object.fromEntries(keys.map(k=>[k,process.env[k]])),fetch=globalThis.fetch;for(const key of keys)delete process.env[key];Object.assign(process.env,env);globalThis.fetch=async(_url,init)=>{const c=JSON.parse(init.body);globalThis.__gate.commands.push(c);return Response.json({result:c[0]==='EVAL'?1:c[0]==='SET'?'OK':c[0]==='GET'?null:0});};try{return await work();}finally{globalThis.fetch=fetch;for(const key of keys){if(before[key]===undefined)delete process.env[key];else process.env[key]=before[key];}delete globalThis.helpPilotLocalGuest;}}
const request=(slug=approved.slug,operation='session',overrides={})=>new Request(`${approved.origin}/chat/${slug}/${operation}`,{method:overrides.method??'POST',headers:{Host:new URL(approved.origin).host,Origin:approved.origin,'Sec-Fetch-Site':'same-origin','Content-Type':'application/json',...overrides.headers},...((overrides.method??'POST')==='GET'?{}:{body:JSON.stringify(overrides.body??{})})});
const context=(slug=approved.slug,operation='session')=>({params:Promise.resolve({workspaceSlug:slug,operation})});

test('activation is default off and requires the exact approved UUID/slug, origin, production and auth opt-ins',()=>{
 assert.deepEqual(approved,{id:'4316267b-4bb0-43d5-9242-a9442171eb4e',slug:'helppilot-acceptance-test-20261120',origin:'https://helppilot-ai-showcase.vercel.app'});
 assert.equal(gate.guestChatEnabled({}),false);assert.deepEqual(gate.productionGuestPolicy(enabled),approved);
 for(const change of [{NODE_ENV:'development'},{VERCEL_ENV:'preview'},{VERCEL_ENV:undefined},{HELPPILOT_PRODUCTION_AUTH:undefined},{HELPPILOT_PRODUCTION_GUEST_CHAT:'true'},{BETTER_AUTH_URL:approved.origin+'/'},{BETTER_AUTH_URL:'https://evil.example.com'},{HELPPILOT_GUEST_CHAT_WORKSPACE_ID:undefined},{HELPPILOT_GUEST_CHAT_WORKSPACE_ID:'11111111-1111-4111-8111-111111111111'},{HELPPILOT_GUEST_CHAT_WORKSPACE_ID:approved.id+','+approved.id},{HELPPILOT_GUEST_CHAT_WORKSPACE_SLUG:undefined},{HELPPILOT_GUEST_CHAT_WORKSPACE_SLUG:'other-team'},{HELPPILOT_GUEST_CHAT_WORKSPACE_SLUG:approved.slug+' '},{HELPPILOT_GUEST_CHAT_WORKSPACE_SLUG:'*'},{HELPPILOT_LOCAL_DEMO:'enabled'},{BETTER_AUTH_DEV_ALLOW_UNVERIFIED:'true'}])assert.equal(gate.productionGuestPolicy({...enabled,...change}),null);
});
test('disabled page and direct HTTP methods do not resolve params, touch providers, or issue cookies',async()=>{
 const s=setup();await environment({NODE_ENV:'production',VERCEL_ENV:'production'},async()=>{
  const params={then(){assert.fail('Disabled page awaited params');}};await assert.rejects(page({params}),/OFFLINE_NOT_FOUND/);
  for(const method of ['GET','POST','PUT','PATCH','DELETE','HEAD','OPTIONS']){const response=await route[method](request(),{get params(){assert.fail('Disabled route resolved params');}});assert.equal(response.status,503);assert.equal(response.headers.get('set-cookie'),null);}
 });assert.equal(s.dbCalls+s.authCalls+s.headerCalls+s.commands.length,0);
});
test('missing or mismatched configured UUID/slug keeps actual page and route disabled before params/providers',async()=>{
 const s=setup();for(const change of [{HELPPILOT_GUEST_CHAT_WORKSPACE_ID:''},{HELPPILOT_GUEST_CHAT_WORKSPACE_ID:'11111111-1111-4111-8111-111111111111'},{HELPPILOT_GUEST_CHAT_WORKSPACE_SLUG:''},{HELPPILOT_GUEST_CHAT_WORKSPACE_SLUG:'beta-team'}])await environment({...enabled,...change},async()=>{
  await assert.rejects(page({params:{then(){assert.fail('Disabled page resolved params');}}}),/OFFLINE_NOT_FOUND/);
  const response=await route.POST(request(),{get params(){assert.fail('Disabled route resolved params');}});assert.equal(response.status,503);
 });assert.equal(s.dbCalls+s.authCalls+s.headerCalls+s.commands.length,0);
});
test('page and direct API bypass attempts for other slugs reject even previously valid guest tokens',async()=>{
 const s=setup(),{token}=await s.fixture.started('beta-team');const before=s.fixture.calls();await environment(enabled,async()=>{
  await assert.rejects(page({params:Promise.resolve({workspaceSlug:'beta-team'})}),/OFFLINE_NOT_FOUND/);
  for(const op of ['session','start','messages'])for(const method of ['GET','POST']){const response=await route[method](request('beta-team',op,{method,headers:{Cookie:`__Secure-hp_guest_beta-team=${token}`}}),context('beta-team',op));assert.equal(response.status,503);assert.equal(response.headers.get('set-cookie'),null);}
 });assert.equal(s.dbCalls+s.commands.length,0);assert.equal(s.fixture.calls(),before);assert.equal(s.fixture.state().messages.length,1);
});
test('the actual enabled route verifies stored UUID before issuing one secure pending token; page shares the policy',async()=>{
 const s=setup();await environment(enabled,async()=>{
  const response=await route.POST(request(),context());assert.equal(response.status,200);assert.match(response.headers.get('set-cookie'),/^__Secure-hp_guest_.*; HttpOnly; SameSite=Strict; Secure$/);
  assert.equal(s.fixture.calls(),1);assert.deepEqual(s.commands.map(c=>c[0]),['EVAL','EVAL','SET']);
  const rendered=await page({params:Promise.resolve({workspaceSlug:approved.slug})});assert.equal(rendered.props.production,true);assert.equal(rendered.props.workspaceSlug,approved.slug);
 });assert.equal(s.fixture.state().customers.length,0);
});
test('a mismatched stored workspace UUID denies page, issuance, resume, starts, reads and replies',async()=>{
 const s=setup();s.fixture.state().workspaces[0].id='11111111-1111-4111-8111-111111111111';await environment(enabled,async()=>{
  await assert.rejects(page({params:Promise.resolve({workspaceSlug:approved.slug})}),/OFFLINE_NOT_FOUND/);
  for(const op of ['session','start','messages'])for(const method of ['GET','POST']){const response=await route[method](request(approved.slug,op,{method,headers:{Cookie:`__Secure-hp_guest_${approved.slug}=${issueGuestToken()}`}}),context(approved.slug,op));assert.equal(response.status,403);assert.equal(response.headers.get('set-cookie'),null);}
 });
 const direct=createGuestService(s.fixture.db,{canStart:()=>true,env:enabled});
 await assert.rejects(async()=>direct.start(approved.slug,issueGuestToken(),s.fixture.startData()),GuestDenied);
 assert.ok(!s.commands.some(c=>['SET','DEL'].includes(c[0])));assert.equal(s.fixture.state().customers.length,0);assert.equal(s.fixture.state().messages.length,0);
});
test('raw service calls cannot bypass disabled/preview policy or use another workspace',async()=>{
 const s=setup(),token=issueGuestToken();for(const env of [{NODE_ENV:'production'},{...enabled,VERCEL_ENV:'preview'},enabled]){
  const service=createGuestService(s.fixture.db,{canStart:()=>true,env});const slug=env===enabled?'beta-team':approved.slug;
  await assert.rejects(async()=>service.start(slug,token,s.fixture.startData()),GuestDenied);await assert.rejects(async()=>service.history(slug,token),GuestDenied);await assert.rejects(async()=>service.reply(slug,token,{content:'Denied',requestId:crypto.randomUUID()}),GuestDenied);
 }assert.equal(s.fixture.calls(),0);
});
test('a valid other-workspace token replayed under the approved cookie/path cannot read, start or reply',async()=>{
 const s=setup(),saved=await s.fixture.started('beta-team');await environment(enabled,async()=>{
  for(const [operation,method,body]of [['messages','GET',{}],['start','POST',saved.data],['messages','POST',{content:'Denied replay',requestId:crypto.randomUUID()}]]){
   const response=await route[method](request(approved.slug,operation,{method,body,headers:{Cookie:`__Secure-hp_guest_${approved.slug}=${saved.token}`}}),context(approved.slug,operation));assert.equal(response.status,403);assert.equal(response.headers.get('set-cookie'),null);
  }
 });assert.equal(s.fixture.state().customers.length,1);assert.equal(s.fixture.state().messages.length,1);assert.equal(s.fixture.state().grants.length,1);
});
test('factory policy is rechecked for old handles/tokens; switching off denies without provider access',async()=>{
 const s=setup(),env={...enabled},saved=await s.fixture.started(approved.slug),before=s.fixture.calls();
 const protocol=createProductionGuestProtocol(s.fixture.db,config,async()=>{assert.fail('Disabled factory used Redis');},s.fixture.now,env);
 env.HELPPILOT_PRODUCTION_GUEST_CHAT='disabled';const response=await protocol(request(approved.slug,'messages',{method:'GET',headers:{Cookie:`__Secure-hp_guest_${approved.slug}=${saved.token}`}}),approved.slug,'messages');assert.equal(response.status,403);assert.equal(s.fixture.calls(),before);
 assert.throws(()=>createProductionGuestProtocol(s.fixture.db,config,undefined,Date.now,{}),GuestDenied);
 assert.throws(()=>createGuestProtocol({}, {},approved.origin,Date.now,{production:true,env:enabled}),GuestDenied);
});
test('wrong HTTPS authority and conflicting proxy headers reject before runtime imports or Redis',async()=>{
 const s=setup();await environment(enabled,async()=>{
  for(const headers of [{Host:'evil.example.com'},{'X-Forwarded-Host':'evil.example.com'},{'X-Forwarded-Host':new URL(approved.origin).host+', evil.example.com'},{'X-Forwarded-Proto':'http'},{Forwarded:'host=evil.example.com'}]){const response=await route.POST(request(approved.slug,'session',{headers}),context());assert.equal(response.status,503);}
  s.headers=new Headers({host:'evil.example.com'});await assert.rejects(page({params:Promise.resolve({workspaceSlug:approved.slug})}),/OFFLINE_NOT_FOUND/);
 });assert.equal(s.dbCalls+s.commands.length,0);
});
test('allowed-slug CSRF denial and stored lookup errors never issue credentials or expose failures',async()=>{
 const s=setup();await environment(enabled,async()=>{
  const response=await route.POST(request(approved.slug,'session',{headers:{Origin:'https://evil.example.com'}}),context());assert.equal(response.status,403);assert.equal(s.fixture.calls(),0);assert.ok(!s.commands.some(c=>c[0]==='SET'));
  s.fixture.db.$transaction=async()=>{throw Error('OFFLINE_PRIVATE_DB_FAILURE');};const failed=await route.POST(request(),context());assert.equal(failed.status,503);assert.ok(!(await failed.text()).includes('PRIVATE'));assert.equal(failed.headers.get('set-cookie'),null);
 });
});
test('local demo remains loopback-only; production factories cannot be called through the local runtime',async()=>{
 const s=setup();await environment({...enabled},async()=>{assert.throws(()=>runtime.localGuestProtocol(),GuestDenied);assert.throws(()=>createGuestProtocol({}, {},LOCAL_DEMO.origin),GuestDenied);});
 await environment({NODE_ENV:'development',HELPPILOT_LOCAL_DEMO:LOCAL_DEMO.attempt,HELPPILOT_LOCAL_DEMO_DATABASE:LOCAL_DEMO.database,BETTER_AUTH_URL:LOCAL_DEMO.origin},async()=>{
  assert.equal(gate.guestChatEnabled(),true);const response=await route.POST(new Request(LOCAL_DEMO.origin+'/chat/beta-team/session',{method:'POST',headers:{Host:'127.0.0.1:3100',Origin:LOCAL_DEMO.origin,'Content-Type':'application/json'},body:'{}'}),context('beta-team'));assert.equal(response.status,200);assert.match(response.headers.get('set-cookie'),/^hp_guest_beta-team=/);
 });assert.equal(s.commands.length,0);
});
