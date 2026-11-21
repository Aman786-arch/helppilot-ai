import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import ts from 'typescript';
import {NextRequest} from 'next/server.js';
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
writeFileSync(resolve(output,'auth.mjs'),'export function authConfiguration(){globalThis.__gate.authCalls++;if(globalThis.__gate.authFailure)throw Error("PRIVATE_CONFIG_FAILURE");return globalThis.__gate.config;}');
writeFileSync(resolve(output,'headers.mjs'),'export async function headers(){globalThis.__gate.headerCalls++;return globalThis.__gate.headers;}');
writeFileSync(resolve(output,'navigation.mjs'),'export function notFound(){throw Error("OFFLINE_NOT_FOUND");}');
writeFileSync(resolve(output,'component.mjs'),'export function CustomerChat(){return null;}');
function compile(file,name,replacements){let source=readFileSync(file,'utf8');for(const [from,to]of Object.entries(replacements))source=source.replaceAll('"'+from+'"','"'+to+'"');writeFileSync(resolve(output,name+'.mjs'),ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX}}).outputText);}
compile('lib/server/guest-chat/runtime.ts','runtime',{'../db':url('db'),'../auth/configuration':url('auth'),'../local-demo-policy':core('local-demo-policy'),...Object.fromEntries(['service','security','protocol','gate','production','diagnostics'].map(name=>['./'+name,core('guest-chat/'+name)]))});
compile('app/chat/[workspaceSlug]/[operation]/route.ts','route',{'@/lib/server/guest-chat/gate':core('guest-chat/gate'),'@/lib/server/local-demo-policy':core('local-demo-policy'),'@/lib/server/guest-chat/runtime':url('runtime'),'@/lib/server/guest-chat/proxy-diagnostics':core('guest-chat/proxy-diagnostics')});
compile('app/chat/[workspaceSlug]/page.tsx','page',{'next/headers':url('headers'),'next/navigation':url('navigation'),'@/components/customer-chat/customer-chat':url('component'),'@/lib/server/guest-chat/gate':core('guest-chat/gate'),'@/lib/server/guest-chat/diagnostics':core('guest-chat/diagnostics'),'@/lib/server/guest-chat/proxy-diagnostics':core('guest-chat/proxy-diagnostics'),'@/lib/server/guest-chat/runtime':url('runtime')});
compile('proxy.ts','proxy',{'next/server':'next/server.js','./lib/server/local-demo-policy':core('local-demo-policy'),'./lib/server/guest-chat/gate':core('guest-chat/gate'),'./lib/server/guest-chat/proxy-diagnostics':core('guest-chat/proxy-diagnostics')});
const {proxy}=await import(url('proxy'));
const proxyDiagnostics=await load('lib/server/guest-chat/proxy-diagnostics');
const route=await import(url('route')),page=(await import(url('page'))).default,runtime=await import(url('runtime'));
function setup(){const f=fixture();f.state().workspaces[0].id=approved.id;f.state().workspaces[0].slug=approved.slug;const state={fixture:f,config,dbCalls:0,authCalls:0,headerCalls:0,headers:new Headers({host:new URL(approved.origin).host}),commands:[]};globalThis.__gate=state;return state;}
const keys=[...Object.keys(enabled),'VERCEL','CI','HELPPILOT_LOCAL_DEMO','HELPPILOT_LOCAL_DEMO_DATABASE','BETTER_AUTH_DEV_ALLOW_UNVERIFIED'];
async function environment(env,work){const before=Object.fromEntries(keys.map(k=>[k,process.env[k]])),fetch=globalThis.fetch;for(const key of keys)delete process.env[key];Object.assign(process.env,env);globalThis.fetch=async(_url,init)=>{const c=JSON.parse(init.body);globalThis.__gate.commands.push(c);return Response.json({result:c[0]==='EVAL'?1:c[0]==='SET'?'OK':c[0]==='GET'?null:0});};try{return await work();}finally{globalThis.fetch=fetch;for(const key of keys){if(before[key]===undefined)delete process.env[key];else process.env[key]=before[key];}delete globalThis.helpPilotLocalGuest;}}
const request=(slug=approved.slug,operation='session',overrides={})=>new Request(`${approved.origin}/chat/${slug}/${operation}`,{method:overrides.method??'POST',headers:{Host:new URL(approved.origin).host,Origin:approved.origin,'Sec-Fetch-Site':'same-origin','Content-Type':'application/json',...overrides.headers},...(['GET','HEAD'].includes(overrides.method??'POST')?{}:{body:JSON.stringify(overrides.body??{})})});
const context=(slug=approved.slug,operation='session')=>({params:Promise.resolve({workspaceSlug:slug,operation})});

test('fixed Proxy and application events identify canonical override, skipped normalization and downstream presence',async()=>{
 const original=console.warn,events=[];console.warn=(...args)=>{assert.equal(args.length,2);assert.equal(args[0],'HP_GUEST_DIAGNOSTIC_V1');assert.deepEqual(Object.keys(args[1]),['stage']);assert.doesNotMatch(JSON.stringify(args),/PRIVATE_|https?:|cookie|token|requestId/i);events.push(args);};
 const stages=()=>events.map(v=>v[1].stage),host=new URL(approved.origin).host,base='/chat/'+approved.slug;
 try{const s=setup();await environment(enabled,async()=>{
  const clean=proxyRequest(new Request(approved.origin+base,{headers:{host,Forwarded:'PRIVATE_HEADER_VALUE',Cookie:'PRIVATE_COOKIE',Authorization:'PRIVATE_TOKEN'}})).request;
  s.headers=clean.headers;assert.equal((await page({params:Promise.resolve({workspaceSlug:approved.slug})})).props.production,true);
  assert.deepEqual(stages(),['PROXY_ENTRY_FWD_PRESENT','PROXY_OVERRIDE_READY_NO_FORWARDED','APP_ENTRY_FWD_ABSENT','PAGE_AUTHORIZED']);
  events.length=0;const restored=proxyRequest(new Request(approved.origin+base,{headers:{host,Forwarded:'PRIVATE_HEADER_VALUE'}})).request;restored.headers.set('forwarded','PRIVATE_RESTORED_VALUE');s.headers=restored.headers;
  assert.equal((await page({params:Promise.resolve({workspaceSlug:approved.slug})})).props.production,true);
  assert.deepEqual(stages(),['PROXY_ENTRY_FWD_PRESENT','PROXY_OVERRIDE_READY_NO_FORWARDED','APP_ENTRY_FWD_PRESENT','PAGE_AUTHORIZED']);
  events.length=0;s.headers=new Headers({host,Forwarded:'PRIVATE_BYPASS_VALUE'});assert.equal((await page({params:Promise.resolve({workspaceSlug:approved.slug})})).props.production,true);
  assert.deepEqual(stages(),['APP_ENTRY_FWD_PRESENT','PAGE_AUTHORIZED']);
  for(const [origin,headers,expected]of [
   ['http://internal.invalid',{host,Forwarded:'PRIVATE_HEADER_VALUE'},['PROXY_ENTRY_FWD_PRESENT','PROXY_ORIGIN_DENIED']],
   [approved.origin,{host,Forwarded:'PRIVATE_HEADER_VALUE','X-Forwarded-Proto':'http'},['PROXY_ENTRY_FWD_PRESENT','PROXY_AUTHORITY_DENIED']],
   [approved.origin,{host},['PROXY_ENTRY_FWD_ABSENT','PROXY_SCOPE_SKIPPED']],
  ]){events.length=0;proxy(new NextRequest(origin+base,{headers}));assert.deepEqual(stages(),expected);}
 });assert.equal(s.commands.length,0);assert.equal(s.fixture.state().customers.length+s.fixture.state().messages.length+s.fixture.state().grants.length,0);
 for(const event of events){assert.equal(event.length,2);assert.equal(event[0],'HP_GUEST_DIAGNOSTIC_V1');assert.deepEqual(Object.keys(event[1]),['stage']);assert.doesNotMatch(JSON.stringify(event),/PRIVATE_|https?:|cookie|token|requestId/i);}
 events.length=0;await environment({...enabled,HELPPILOT_LOCAL_DEMO:'invalid'},async()=>{assert.equal(proxy(new NextRequest(approved.origin+base,{headers:{host,Forwarded:'PRIVATE_HEADER_VALUE'}})).status,403);});assert.deepEqual(stages(),['PROXY_ENTRY_FWD_PRESENT','PROXY_SCOPE_SKIPPED']);
 }finally{console.warn=original;}
});

test('diagnostics are restricted to exact approved paths and reject arbitrary event names',async()=>{
 const original=console.warn,events=[];console.warn=(...args)=>events.push(args);
 try{await environment(enabled,async()=>{
  const base='/chat/'+approved.slug;
  for(const path of ['/', '/sign-in','/sign-up','/api/auth/callback/google','/app/inbox','/chat/other-team',base+'-other',base+'/unknown',base+'/messages/extra','/prefix'+base,base.toUpperCase()]){
   const req=new NextRequest(approved.origin+path,{headers:{host:new URL(approved.origin).host,Forwarded:'PRIVATE_HEADER_VALUE'}});proxy(req);proxyDiagnostics.guestEntryDiagnostic(path,req.headers);proxyDiagnostics.proxyDiagnostic('PROXY_SCOPE_SKIPPED',path);
  }assert.deepEqual(events,[]);
  proxyDiagnostics.proxyDiagnostic('PRIVATE_ARBITRARY_EVENT',base);assert.deepEqual(events,[]);
  for(const path of [base,base+'/',...['session','start','messages'].flatMap(op=>[base+'/'+op,base+'/'+op+'/'])]){proxyDiagnostics.guestEntryDiagnostic(path,new Headers({Forwarded:'PRIVATE_HEADER_VALUE'}));assert.deepEqual(events.pop(),['HP_GUEST_DIAGNOSTIC_V1',{stage:'APP_ENTRY_FWD_PRESENT'}]);}
 });}finally{console.warn=original;}
});

test('operation entry diagnostics precede disabled policy on every method without params or providers',async()=>{
 const original=console.warn,events=[];console.warn=(...args)=>events.push(args);
 try{const s=setup();await environment({},async()=>{
  for(const op of ['session','start','messages'])for(const method of ['GET','POST','HEAD','OPTIONS','PUT','PATCH','DELETE'])for(const present of [false,true]){
   events.length=0;const response=await route[method](request(approved.slug,op,{method,headers:present?{Forwarded:'PRIVATE_HEADER_VALUE'}:{}}),{get params(){assert.fail('Disabled route resolved params');}});
   assert.equal(response.status,503);assert.equal(response.headers.get('set-cookie'),null);assert.deepEqual(events,[['HP_GUEST_DIAGNOSTIC_V1',{stage:present?'APP_ENTRY_FWD_PRESENT':'APP_ENTRY_FWD_ABSENT'}]]);
  }
 });assert.equal(s.dbCalls+s.authCalls+s.headerCalls+s.commands.length+s.fixture.calls(),0);
 }finally{console.warn=original;}
});

test('logging failures do not alter Proxy overrides or downstream rejection decisions',async()=>{
 const original=console.warn;console.warn=()=>{};
 try{await environment(enabled,async()=>{
  console.warn=()=>{throw Error('PRIVATE_LOG_FAILURE');};
  const clean=proxyRequest(request(approved.slug,'session',{headers:{Forwarded:'PRIVATE_VALUE'}}));assert.equal(clean.request.headers.has('forwarded'),false);assert.equal(clean.response.status,200);
  const denied=proxyRequest(request(approved.slug,'session',{headers:{Forwarded:'PRIVATE_VALUE',Host:'invalid.example'}}));assert.equal(denied.request.headers.has('forwarded'),true);assert.equal((await route.POST(denied.request,context())).status,503);
  assert.equal((await route.HEAD(clean.request,context())).status,503);
 });}finally{console.warn=original;}
});

// Apply the actual NextResponse upstream override to an offline request. No edge
// transform is modeled here: this exercises Proxy independently of vercel.json.
function proxyRequest(req){
 const response=proxy(new NextRequest(req.clone())),keys=response.headers.get('x-middleware-override-headers');
 const headers=keys===null?new Headers(req.headers):new Headers(keys.split(',').map(key=>[key,response.headers.get('x-middleware-request-'+key)]));
 return {response,request:new Request(req,{headers})};
}

test('actual Proxy strips only Forwarded on exact approved paths and preserves request/response behavior',async()=>{
 await environment(enabled,async()=>{
  const base='/chat/'+approved.slug;
  for(const path of [base,base+'/',...['session','start','messages'].flatMap(op=>[base+'/'+op,base+'/'+op+'/'])])for(const method of ['GET','POST','HEAD','OPTIONS','PUT','PATCH','DELETE']){
   const raw=new Request(approved.origin+path+'?before=offline-cursor',{method,headers:{host:new URL(approved.origin).host,'x-forwarded-host':new URL(approved.origin).host,'x-forwarded-proto':'https',Forwarded:'host=evil.example.com;proto=http',Origin:approved.origin,'Content-Type':'application/json',Cookie:'offline=synthetic',Authorization:'offline-only'},...(['GET','HEAD'].includes(method)?{}:{body:'{}'})});
   const {response,request:clean}=proxyRequest(raw);
   assert.equal(response.status,200);assert.equal(response.headers.get('x-middleware-next'),'1');assert.equal(response.headers.get('set-cookie'),null);assert.equal(response.headers.get('location'),null);assert.equal(response.headers.get('x-middleware-rewrite'),null);
   for(const name of ['cookie','authorization','origin','forwarded'])assert.equal(response.headers.get(name),null,'request headers must not become client response headers');
   assert.equal(raw.headers.has('forwarded'),true);assert.equal(clean.headers.has('forwarded'),false);assert.equal(clean.url,raw.url);assert.equal(clean.method,raw.method);
   for(const [key,value]of raw.headers)if(key!=='forwarded')assert.equal(clean.headers.get(key),value);
   assert.equal(await clean.text(),['GET','HEAD'].includes(method)?'':'{}');
  }
 });
});

test('Proxy leaves unrelated workspaces, auth, inbox and requests without Forwarded untouched',async()=>{
 await environment(enabled,async()=>{
  const base='/chat/'+approved.slug;
  for(const path of ['/', '/sign-in','/sign-up','/api/auth/callback/google','/api/auth/get-session','/app/inbox','/_next/static/chunk.js','/chat/other-team',base+'-other',base+'/unknown',base+'/messages/extra','/prefix'+base]){
   const raw=new Request(approved.origin+path,{headers:{host:new URL(approved.origin).host,Forwarded:'for=192.0.2.1',Cookie:'offline=synthetic'}}),{response,request:clean}=proxyRequest(raw);
   assert.equal(response.headers.get('x-middleware-override-headers'),null,path);assert.equal(response.headers.get('x-middleware-next'),'1');assert.equal(response.headers.get('set-cookie'),null);assert.deepEqual([...clean.headers],[...raw.headers]);
  }
  const raw=new Request(approved.origin+base,{headers:{host:new URL(approved.origin).host}});assert.equal(proxyRequest(raw).response.headers.get('x-middleware-override-headers'),null);
 });
});

test('Proxy normalization cannot repair spoofed authority, insecure URL or conflicting proxy headers',async()=>{
 const s=setup(),host=new URL(approved.origin).host;
 await environment(enabled,async()=>{
  for(const change of [{Host:'evil.example.com'},{Host:host+':443'},{Host:host+', evil.example.com'},{Host:'user@'+host},{'X-Forwarded-Host':'evil.example.com'},{'X-Forwarded-Host':host+', '+host},{'X-Forwarded-Proto':'http'},{'X-Forwarded-Proto':'https, http'}]){
   const raw=request(approved.slug,'session',{headers:{Forwarded:`host=${host};proto=https`,...change}}),{response,request:clean}=proxyRequest(raw);
   assert.equal(response.headers.get('x-middleware-override-headers'),null);assert.equal(clean.headers.has('forwarded'),true);assert.equal(gate.productionGuestRequest(clean,approved.slug,enabled),false);assert.equal((await route.POST(clean,context())).status,503);
  }
  for(const origin of [approved.origin.replace('https:','http:'),'https://evil.example.com']){
   const raw=new Request(origin+'/chat/'+approved.slug,{headers:{host,Forwarded:`host=${host};proto=https`}}),clean=proxyRequest(raw).request;
   assert.equal(clean.headers.has('forwarded'),true);assert.equal(gate.productionGuestRequest(clean,approved.slug,enabled),false);
  }
 });assert.equal(s.dbCalls+s.authCalls+s.commands.length+s.fixture.calls(),0);
});

test('Proxy-normalized requests retain page, CSRF, method, tenant and reintroduced-header protections',async()=>{
 const s=setup(),original=console.warn;console.warn=()=>{};
 try{await environment(enabled,async()=>{
  for(const value of ['', 'malformed="unterminated','host=evil.example.com;proto=http','for=192.0.2.1, for=192.0.2.2']){
   const clean=proxyRequest(new Request(approved.origin+'/chat/'+approved.slug,{headers:{host:new URL(approved.origin).host,Forwarded:value}})).request;
   s.headers=clean.headers;assert.equal((await page({params:Promise.resolve({workspaceSlug:approved.slug})})).props.production,true);
   s.headers.set('forwarded',value);assert.equal((await page({params:Promise.resolve({workspaceSlug:approved.slug})})).props.production,true);
  }
  const direct=createProductionGuestProtocol(s.fixture.db,config,undefined,s.fixture.now,enabled);
  for(const op of ['session','start','messages'])for(const method of ['GET','POST']){
   const raw=request(approved.slug,op,{method,headers:{Forwarded:'for=192.0.2.1',Origin:'https://evil.example.com','Sec-Fetch-Site':'cross-site'}}),clean=proxyRequest(raw).request;
   assert.equal(clean.headers.has('forwarded'),false);const denied=await route[method](clean,context(approved.slug,op));assert.equal(denied.status,403);assert.equal(denied.headers.get('set-cookie'),null);assert.equal((await direct(new Request(clean),approved.slug,op)).status,403);
   const restored=proxyRequest(request(approved.slug,op,{method,headers:{Forwarded:'for=192.0.2.1'}})).request;restored.headers.set('forwarded','for=192.0.2.2');restored.headers.set('cookie',`__Secure-hp_guest_${approved.slug}=invalid`);assert.equal((await route[method](restored,context(approved.slug,op))).status,403);
  }
  for(const op of ['session','start','messages'])for(const method of ['HEAD','OPTIONS','PUT','PATCH','DELETE'])assert.equal((await route[method](proxyRequest(request(approved.slug,op,{method,headers:{Forwarded:'for=192.0.2.1'}})).request,context(approved.slug,op))).status,503);
  for(const slug of ['other-team',approved.slug+'-other'])for(const op of ['session','start','messages'])assert.equal((await route.POST(proxyRequest(request(slug,op,{headers:{Forwarded:'for=192.0.2.1'}})).request,context(slug,op))).status,503);
 });}finally{console.warn=original;}
 assert.ok(s.commands.every(c=>c[0]==='EVAL'));assert.equal(s.fixture.state().customers.length+s.fixture.state().messages.length+s.fixture.state().grants.length,0);
});

test('Proxy preserves default-off/preview policy and all local-demo restrictions before normalization',async()=>{
 for(const env of [{},{...enabled,VERCEL_ENV:'preview'},{...enabled,HELPPILOT_PRODUCTION_GUEST_CHAT:''}]){
  const s=setup();await environment(env,async()=>{const req=proxyRequest(request(approved.slug,'session',{headers:{Forwarded:'for=192.0.2.1'}})).request;assert.equal((await route.POST(req,context())).status,503);});assert.equal(s.dbCalls+s.commands.length,0);
 }
 const demo={NODE_ENV:'development',HELPPILOT_LOCAL_DEMO:LOCAL_DEMO.attempt,HELPPILOT_LOCAL_DEMO_DATABASE:LOCAL_DEMO.database,BETTER_AUTH_URL:LOCAL_DEMO.origin};
 await environment(demo,async()=>{
  for(const path of ['/sign-up','/api/auth/sign-up/email','/app/onboarding'])assert.equal(proxy(new NextRequest(LOCAL_DEMO.origin+path,{headers:{host:'127.0.0.1:3100'}})).status,403);
  assert.equal(proxy(new NextRequest(LOCAL_DEMO.origin+'/sign-in',{headers:{host:'127.0.0.1:3100'}})).headers.get('x-middleware-next'),'1');
  assert.equal(proxy(new NextRequest(approved.origin+'/chat/'+approved.slug,{headers:{host:new URL(approved.origin).host,Forwarded:'for=192.0.2.1'}})).status,403);
 });
});

const ingress=JSON.parse(readFileSync('vercel.json','utf8'));
// Offline model of the documented edge delete; next start does not apply vercel.json.
// Deployed merge order and header reinsertion must still be verified on Vercel.
function ingressRequest(req){
 const headers=new Headers(req.headers);
 for(const rule of ingress.routes)if(new RegExp(rule.src).test(new URL(req.url).pathname)){
  for(const transform of rule.transforms)headers.delete(transform.target.key);
 }
 return new Request(req,{headers});
}

test('ingress rule deletes only Forwarded for the exact approved page and operation paths and continues routing',async()=>{
 assert.deepEqual(Object.keys(ingress).sort(),['$schema','routes']);assert.equal(ingress.$schema,'https://openapi.vercel.sh/vercel.json');assert.equal(ingress.routes.length,1);
 const rule=ingress.routes[0];assert.deepEqual(Object.keys(rule).sort(),['continue','src','transforms']);assert.equal(rule.continue,true);
 assert.deepEqual(rule.transforms,[{type:'request.headers',op:'delete',target:{key:'forwarded'}}]);
 const base='/chat/'+approved.slug,matcher=new RegExp(rule.src);
 for(const path of [base,base+'/',...['session','start','messages'].flatMap(op=>[base+'/'+op,base+'/'+op+'/'])]){
  assert.equal(matcher.test(path),true,path);
  for(const method of ['GET','POST','HEAD','OPTIONS','PUT','PATCH','DELETE']){
   const original=request(approved.slug,'session',{method,headers:{Forwarded:'for=192.0.2.1;host=evil.example.com;proto=http'}});
   const req=new Request(approved.origin+path+'?before=offline-cursor',original),clean=ingressRequest(req);
   assert.equal(clean.url,req.url);assert.equal(clean.method,method);assert.equal(clean.headers.has('forwarded'),false);
   for(const [key,value]of req.headers)if(key!=='forwarded')assert.equal(clean.headers.get(key),value);
   assert.equal(await clean.text(),['GET','HEAD'].includes(method)?'':'{}');
  }
 }
 for(const path of ['/', '/sign-in','/api/auth/callback/google','/app/inbox','/_next/static/chunk.js','/chat/other-team',base+'-other',base+'/unknown',base+'/messages/extra','/prefix'+base]){
  assert.equal(matcher.test(path),false,path);const req=new Request(approved.origin+path,{headers:{Forwarded:'for=192.0.2.1'}});assert.equal(ingressRequest(req).headers.get('forwarded'),'for=192.0.2.1');
 }
});

test('page admission does not depend on edge deletion or Proxy executing',async()=>{
 const s=setup(),host=new URL(approved.origin).host,original=console.warn;console.warn=()=>{};
 try{await environment(enabled,async()=>{
  for(const forwarded of [`for=192.0.2.1;host=${host};proto=https`,'host=evil.example.com;proto=http','malformed="unterminated','for=192.0.2.1, for=192.0.2.2']){
   const headers={Host:host,'X-Forwarded-Host':host,'X-Forwarded-Proto':'https',Forwarded:forwarded};
   const raw=new Request(approved.origin+'/chat/'+approved.slug,{headers});assert.equal(gate.productionGuestHeaders(raw.headers),true);
   s.headers=ingressRequest(raw).headers;assert.equal(gate.productionGuestHeaders(s.headers),true);assert.equal((await page({params:Promise.resolve({workspaceSlug:approved.slug})})).props.production,true);
   const restored=new Headers(s.headers);restored.set('forwarded',forwarded);s.headers=restored;assert.equal((await page({params:Promise.resolve({workspaceSlug:approved.slug})})).props.production,true);
  }
 });}finally{console.warn=original;}
 assert.equal(s.commands.length,0);assert.equal(s.fixture.state().customers.length+s.fixture.state().messages.length+s.fixture.state().grants.length,0);
});

test('direct transformed operations retain authority, HTTPS, CSRF, workspace and denied-method protections',async()=>{
 const s=setup(),host=new URL(approved.origin).host;
 await environment(enabled,async()=>{
  const direct=createProductionGuestProtocol(s.fixture.db,config,undefined,s.fixture.now,enabled);
  const headers={Host:host,'X-Forwarded-Host':host,'X-Forwarded-Proto':'https',Forwarded:'for=192.0.2.1;host=evil.example.com;proto=http'};
  for(const op of ['session','start','messages'])for(const method of ['GET','POST']){
   for(const change of [{Host:'evil.example.com'},{Host:host+':443'},{Host:host+', evil.example.com'},{Host:'user@'+host},{'X-Forwarded-Host':'evil.example.com'},{'X-Forwarded-Host':host+', '+host},{'X-Forwarded-Proto':'http'},{'X-Forwarded-Proto':'https, http'}]){
    const req=ingressRequest(request(approved.slug,op,{method,headers:{...headers,...change}}));assert.equal(gate.productionGuestRequest(req,approved.slug,enabled),false);assert.equal((await route[method](req,context(approved.slug,op))).status,503);assert.equal((await direct(new Request(req),approved.slug,op)).status,403);
   }
   const req=ingressRequest(request(approved.slug,op,{method,headers}));assert.equal(gate.productionGuestRequest(req,approved.slug,enabled),true);
   const insecure=new Request(req.url.replace('https:','http:'),req);assert.equal(gate.productionGuestRequest(insecure,approved.slug,enabled),false);assert.equal((await route[method](insecure,context(approved.slug,op))).status,503);
   const crossSite=ingressRequest(request(approved.slug,op,{method,headers:{...headers,Origin:'https://evil.example.com','Sec-Fetch-Site':'cross-site'}}));const denied=await route[method](crossSite,context(approved.slug,op));assert.equal(denied.status,403);assert.equal(denied.headers.get('set-cookie'),null);
   assert.equal((await direct(new Request(crossSite),approved.slug,op)).status,403);
   const returned=new Headers(req.headers);returned.set('forwarded','for=192.0.2.1');returned.set('cookie',`__Secure-hp_guest_${approved.slug}=invalid`);assert.equal((await route[method](new Request(req,{headers:returned}),context(approved.slug,op))).status,403);
  }
  for(const method of ['HEAD','OPTIONS','PUT','PATCH','DELETE'])assert.equal((await route[method](ingressRequest(request(approved.slug,'session',{method,headers})),context())).status,503);
  for(const slug of ['other-team',approved.slug+'-other'])assert.equal((await route.POST(ingressRequest(request(slug,'session',{headers})),context(slug))).status,503);
 });assert.equal(s.fixture.calls(),0);assert.ok(s.commands.every(c=>c[0]==='EVAL'));assert.equal(s.fixture.state().customers.length+s.fixture.state().messages.length+s.fixture.state().grants.length,0);
});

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
  for(const headers of [{Host:'evil.example.com'},{'X-Forwarded-Host':'evil.example.com'},{'X-Forwarded-Host':new URL(approved.origin).host+', evil.example.com'},{'X-Forwarded-Proto':'http'}]){const response=await route.POST(request(approved.slug,'session',{headers}),context());assert.equal(response.status,503);}
  s.headers=new Headers({host:'evil.example.com'});await assert.rejects(page({params:Promise.resolve({workspaceSlug:approved.slug})}),/OFFLINE_NOT_FOUND/);
 });assert.equal(s.dbCalls+s.commands.length,0);
});

test('canonical Vercel-style authority without Forwarded passes the page gate without touching Redis',async()=>{
 const s=setup(),host=new URL(approved.origin).host;
 s.headers=new Headers({host,'x-forwarded-host':host,'x-forwarded-proto':'https','x-vercel-id':'offline-region::offline-request'});
 assert.equal(gate.productionGuestHeaders(s.headers),true);
 await environment(enabled,async()=>{const rendered=await page({params:Promise.resolve({workspaceSlug:approved.slug})});assert.equal(rendered.props.production,true);});
 assert.equal(s.fixture.calls(),1);assert.equal(s.commands.length,0);assert.equal(s.fixture.state().customers.length,0);
});

test('Forwarded is ignored by page, adapter and direct protocol without granting data access',async()=>{
 const host=new URL(approved.origin).host,canonical=`for=192.0.2.1;host=${host};proto=https`;
 const values=['',canonical,'host=evil.example.com;proto=http','malformed="unterminated',canonical+', '+canonical,'for='+ 'a'.repeat(4096)];
 const original=console.warn;console.warn=()=>{};
 try{for(const forwarded of values){
  const s=setup(),headers={Host:host,'X-Forwarded-Host':host,'X-Forwarded-Proto':'https',Forwarded:forwarded};
  s.headers=new Headers(headers);assert.equal(gate.productionGuestHeaders(s.headers),true);
  await environment(enabled,async()=>{
   assert.equal((await page({params:Promise.resolve({workspaceSlug:approved.slug})})).props.production,true);
   assert.equal(await runtime.productionGuestPageAllowed(approved.slug,s.headers),true);
   const direct=createProductionGuestProtocol(s.fixture.db,config,undefined,s.fixture.now,enabled);
   for(const op of ['session','start','messages'])for(const method of ['GET','POST']){
    // Invalid credentials cannot become valid through canonical/spoofed metadata.
    const input={method,headers:{...headers,Cookie:`__Secure-hp_guest_${approved.slug}=invalid`}};
    assert.equal(gate.productionGuestRequest(request(approved.slug,op,input),approved.slug,enabled),true);
    for(const response of [await route[method](request(approved.slug,op,input),context(approved.slug,op)),await direct(request(approved.slug,op,input),approved.slug,op)]){
     assert.equal(response.status,403);assert.equal(response.headers.get('set-cookie'),null);
    }
   }
  });
  assert.ok(s.commands.every(c=>c[0]==='EVAL'));assert.equal(s.fixture.state().customers.length+s.fixture.state().messages.length+s.fixture.state().grants.length,0);
 }}finally{console.warn=original;}
 const duplicated=new Headers({host});duplicated.append('Forwarded',canonical);duplicated.append('Forwarded','host=evil.example.com;proto=http');assert.equal(gate.productionGuestHeaders(duplicated),true);
 for(const value of ['host=evil\r\nX-Evil: injected','proto=https\u0000'])assert.throws(()=>new Headers({Forwarded:value}),TypeError);
});


test('allowed-slug CSRF denial and stored lookup errors never issue credentials or expose failures',async()=>{
 const s=setup();await environment(enabled,async()=>{
  const response=await route.POST(request(approved.slug,'session',{headers:{Origin:'https://evil.example.com'}}),context());assert.equal(response.status,403);assert.equal(s.fixture.calls(),0);assert.ok(!s.commands.some(c=>c[0]==='SET'));
  s.fixture.db.$transaction=async()=>{throw Error('OFFLINE_PRIVATE_DB_FAILURE');};const failed=await route.POST(request(),context());assert.equal(failed.status,503);assert.ok(!(await failed.text()).includes('PRIVATE'));assert.equal(failed.headers.get('set-cookie'),null);
 });
});

test('shared page/API admission rejects missing, malformed and duplicate consistency headers and alternate origins',async()=>{
 const s=setup(),host=new URL(approved.origin).host;
 await environment(enabled,async()=>{
  for(const [name,values]of Object.entries({host:['',host+':443',host+'.',host.toUpperCase(),host+', '+host,'user@'+host,'https://'+host,'other.vercel.app'],
   'x-forwarded-host':['','other.vercel.app',host+', '+host,host+':443'],
   'x-forwarded-proto':['','http','HTTPS','https, https','https, http']}))for(const value of values){
   const headers=new Headers({host,Forwarded:'host='+host+';proto=https'});headers.set(name,value);
   assert.equal(gate.productionGuestAdmission(approved.slug,headers,enabled),false);
   s.headers=headers;await assert.rejects(page({params:Promise.resolve({workspaceSlug:approved.slug})}),/OFFLINE_NOT_FOUND/);
   const req=new Request(request(),{headers});assert.equal((await route.POST(req,context())).status,503);
  }
  const headers=new Headers({Forwarded:'host='+host+';proto=https'});
  assert.equal(gate.productionGuestAdmission(approved.slug,headers,enabled),false);
  for(const name of ['host','x-forwarded-host','x-forwarded-proto']){
   const duplicate=new Headers({host,'x-forwarded-host':host,'x-forwarded-proto':'https'});duplicate.append(name,name==='x-forwarded-proto'?'https':host);
   assert.equal(gate.productionGuestAdmission(approved.slug,duplicate,enabled),false);
  }
  // Optional consistency metadata is not the TLS proof; a missing Host is denied.
  assert.equal(gate.productionGuestAdmission(approved.slug,new Headers({host}),enabled),true);
  for(const url of ['http://'+host,'https://other.vercel.app',approved.origin+':8443','https://user@'+host,approved.origin+'/#fragment','invalid']){
   assert.equal(gate.productionGuestAdmission(approved.slug,new Headers({host}),enabled,url),false);
  }
  for(const origin of ['https://alternate-deployment.vercel.app','http://'+host]){
   const req=new Request(origin+'/chat/'+approved.slug+'/session',request());assert.equal((await route.POST(req,context())).status,503);
  }
 });assert.equal(s.dbCalls+s.commands.length+s.fixture.calls(),0);
});

test('direct operations retain missing/conflicting Origin and Fetch Metadata denials with Forwarded present',async()=>{
 const s=setup();await environment(enabled,async()=>{
  const direct=createProductionGuestProtocol(s.fixture.db,config,undefined,s.fixture.now,enabled);
  for(const operation of ['session','start','messages'])for(const method of ['GET','POST'])for(const [name,value]of [
   ['origin','https://evil.example.com'],['origin',approved.origin+', '+approved.origin],['sec-fetch-site','cross-site'],['sec-fetch-site','same-origin, same-origin'],
   ...(method==='POST'?[['origin',null]]:[['sec-fetch-site',null]]),
  ]){
   const req=request(approved.slug,operation,{method,headers:{Forwarded:'host=evil.example.com;proto=http'}});
   if(value===null)req.headers.delete(name);else req.headers.set(name,value);
   for(const response of [await route[method](req.clone(),context(approved.slug,operation)),await direct(req,approved.slug,operation)]){
    assert.equal(response.status,403);assert.equal(response.headers.get('set-cookie'),null);
   }
  }
 });assert.equal(s.fixture.calls(),0);assert.ok(s.commands.every(c=>c[0]==='EVAL'));
});
test('local demo remains loopback-only; production factories cannot be called through the local runtime',async()=>{
 const s=setup();await environment({...enabled},async()=>{assert.throws(()=>runtime.localGuestProtocol(),GuestDenied);assert.throws(()=>createGuestProtocol({}, {},LOCAL_DEMO.origin),GuestDenied);});
 await environment({NODE_ENV:'development',HELPPILOT_LOCAL_DEMO:LOCAL_DEMO.attempt,HELPPILOT_LOCAL_DEMO_DATABASE:LOCAL_DEMO.database,BETTER_AUTH_URL:LOCAL_DEMO.origin},async()=>{
  assert.equal(gate.guestChatEnabled(),true);const response=await route.POST(new Request(LOCAL_DEMO.origin+'/chat/beta-team/session',{method:'POST',headers:{Host:'127.0.0.1:3100',Origin:LOCAL_DEMO.origin,'Content-Type':'application/json'},body:'{}'}),context('beta-team'));assert.equal(response.status,200);assert.match(response.headers.get('set-cookie'),/^hp_guest_beta-team=/);
 });assert.equal(s.commands.length,0);
});

test('temporary diagnostics distinguish denied stages with fixed events and unchanged public denial',async()=>{
 const original=console.warn,events=[];console.warn=(...args)=>events.push(args);
 try{
  for(const [expected,change]of [
   ['REQUEST_HOST_DENIED',s=>{s.headers.set('host','PRIVATE_UNTRUSTED_HOST');}],
   ['FORWARDED_HOST_DENIED',s=>{s.headers.set('x-forwarded-host','PRIVATE_UNTRUSTED_HOST');}],
   ['FORWARDED_PROTO_DENIED',s=>{s.headers.set('x-forwarded-proto','http');}],
   ['RUNTIME_CONFIGURATION_FAILED',s=>{s.authFailure=true;}],
   ['WORKSPACE_LOOKUP_FAILED',s=>{s.fixture.state().workspaces[0].id='11111111-1111-4111-8111-111111111111';}],
   ['DATABASE_RUNTIME_FAILED',s=>{s.fixture.db.$transaction=async()=>{throw Error('PRIVATE_SQL_OR_CREDENTIAL');};}],
  ]){
   events.length=0;const s=setup();change(s);await environment(enabled,async()=>{await assert.rejects(page({params:Promise.resolve({workspaceSlug:approved.slug})}),/OFFLINE_NOT_FOUND/);});
   assert.deepEqual(events,[['HP_GUEST_DIAGNOSTIC_V1',{stage:expected==='FORWARDED_HEADER_DENIED'?'APP_ENTRY_FWD_PRESENT':'APP_ENTRY_FWD_ABSENT'}],['HP_GUEST_DIAGNOSTIC_V1',{stage:expected}]]);assert.equal(s.commands.length,0);assert.equal(s.fixture.state().customers.length,0);
  }
  events.length=0;setup();await environment({},async()=>{await assert.rejects(page({params:Promise.resolve({workspaceSlug:approved.slug})}),/OFFLINE_NOT_FOUND/);});assert.deepEqual(events,[['HP_GUEST_DIAGNOSTIC_V1',{stage:'PRODUCTION_POLICY_DENIED'}]]);
  events.length=0;setup();await environment(enabled,async()=>{await assert.rejects(page({params:Promise.resolve({workspaceSlug:'PRIVATE_OTHER_SLUG'})}),/OFFLINE_NOT_FOUND/);});assert.deepEqual(events,[['HP_GUEST_DIAGNOSTIC_V1',{stage:'WORKSPACE_POLICY_DENIED'}]]);
  events.length=0;setup();await environment(enabled,async()=>{await assert.rejects(page({params:Promise.reject(Error('PRIVATE_INTERNAL_DETAILS'))}),/PRIVATE_INTERNAL_DETAILS/);});assert.deepEqual(events,[['HP_GUEST_DIAGNOSTIC_V1',{stage:'UNEXPECTED_INTERNAL_EXCEPTION'}]]);
  const {guestDiagnostic}=await load('lib/server/guest-chat/diagnostics');events.length=0;guestDiagnostic('PRIVATE_NOT_AN_ALLOWED_STAGE');assert.equal(events.length,0);
 }finally{console.warn=original;}
});
