import assert from 'node:assert/strict';
import {test} from 'node:test';
import {fixture,load} from './test-guest-chat.mjs';
const {createSharedGuestControls,allowSharedAgentMutation,CHAT_RATE_SCRIPT}=await load('lib/server/guest-chat/shared-controls');
const {createGuestProtocol}=await load('lib/server/guest-chat/protocol');
const {createProductionGuestProtocol}=await load('lib/server/guest-chat/production');
const security=await load('lib/server/guest-chat/security');
const {guestChatEnabled,APPROVED_GUEST_WORKSPACE:approved}=await load('lib/server/guest-chat/gate');
const enabledEnv={NODE_ENV:'production',VERCEL_ENV:'production',HELPPILOT_PRODUCTION_AUTH:'enabled',BETTER_AUTH_URL:approved.origin,HELPPILOT_PRODUCTION_GUEST_CHAT:'enabled',HELPPILOT_GUEST_CHAT_WORKSPACE_ID:approved.id,HELPPILOT_GUEST_CHAT_WORKSPACE_SLUG:approved.slug};
const config={baseURL:approved.origin,secret:'Offline-Chat-0123456789-ABCDEFGHIJKLMNOPQRSTUVWXYZ-abcdef',secureCookies:true,production:{google:{clientId:'offline.apps.googleusercontent.com',clientSecret:'offline-only'},redisURL:'https://offline.upstash.io',redisToken:'synthetic-redis-only'}};

// Serialized mock transport models Redis script semantics/TTLs, not provider execution.
// Never load environment files or permit network access.
function redis(){
 const entries=new Map(),commands=[];let time=0,failure;
 function get(key){const row=entries.get(key);if(row&&row.expires<=time){entries.delete(key);return undefined;}return row;}
 const transport=async(url,init)=>{
  assert.equal(url,'https://offline.upstash.io');assert.equal(init.redirect,'error');assert.equal(init.cache,'no-store');assert.ok(init.signal);assert.equal(init.headers.Authorization,'Bearer synthetic-redis-only');
  const c=JSON.parse(init.body);commands.push(c);
  if(failure==='throw')throw Error('PRIVATE_TRANSPORT_FAILURE');
  if(failure==='timeout')throw new DOMException('PRIVATE_TIMEOUT','TimeoutError');
  if(failure==='auth')return Response.json({error:'PRIVATE_AUTH'},{status:401});
  if(failure==='quota')return Response.json({error:'PRIVATE_QUOTA'});
  if(failure==='malformed')return new Response('not-json');
  if(failure==='string-result')return Response.json({result:'1'});
  if(failure==='large')return new Response('x'.repeat(1025));
  if(failure==='declared-large')return new Response('{}',{headers:{'content-length':'1025'}});
  let result;
  if(c[0]==='EVAL'){
   assert.equal(c[1],CHAT_RATE_SCRIPT);const n=Number(c[2]),keys=c.slice(3,3+n),limits=c.slice(3+n);assert.equal(keys.length,limits.length);
   result=1;
   for(let i=0;i<keys.length;i++){const key=keys[i];assert.match(key,/^helppilot:chat:\{[0-9a-f]{20}\}:/);const previous=get(key);const count=Number(previous?.value??0)+1;entries.set(key,{value:count,expires:previous?.expires??time+60000});if(count>Number(limits[i])){result=0;break;}}
  }else{
   const key=c[1];assert.match(key,/^helppilot:chat:\{[0-9a-f]{20}\}:pending:[0-9a-f]{64}$/);
   if(c[0]==='SET'){assert.deepEqual(c.slice(3),['EX',600,'NX']);result=get(key)?null:'OK';if(result)entries.set(key,{value:c[2],expires:time+600000});}
   else if(c[0]==='GET')result=get(key)?.value??null;
   else if(c[0]==='DEL'){if(failure==='cleanup')throw Error('PRIVATE_CLEANUP_FAILURE');result=entries.delete(key)?1:0;}
   else assert.fail('Unapproved Redis command');
  }
  return Response.json({result});
 };
 return{transport,entries,commands,tick:ms=>{time+=ms;},fail:value=>{failure=value;}};
}
// Every production protocol regression runs with externally supplied conflicting
// Forwarded metadata, without applying Proxy or the Vercel deletion transform.
const request=(operation,{token,body={},method='POST',origin=config.baseURL,site='same-origin',slug='helppilot-acceptance-test-20261120',query=''}={})=>new Request(`${config.baseURL}/chat/${slug}/${operation}${query}`,{method,headers:{Host:new URL(config.baseURL).host,'X-Forwarded-Host':new URL(config.baseURL).host,'X-Forwarded-Proto':'https',Forwarded:'host=attacker.invalid;proto=http',Origin:origin,'Sec-Fetch-Site':site,...(token?{Cookie:`__Secure-hp_guest_${slug}=${token}`}:{ }),'Content-Type':'application/json'},...(method==='GET'?{}:{body:JSON.stringify(body)})});
function setup(){const r=redis(),controls=createSharedGuestControls(config,r.transport),f=fixture(controls);f.state().workspaces[0].id=approved.id;f.state().workspaces[0].slug=approved.slug;return{r,controls,f,protocol:createProductionGuestProtocol(f.db,config,r.transport,f.now,enabledEnv)};}
async function begin(s){const response=await s.protocol(request('session'),'helppilot-acceptance-test-20261120','session');assert.equal(response.status,200);const cookie=response.headers.get('set-cookie');assert.match(cookie,/^__Secure-hp_guest_helppilot-acceptance-test-20261120=/);const token=cookie.split(';')[0].split('=')[1];return{token,cookie};}

test('production factory requires HTTPS plus distributed controls; actual route gate stays closed even with opt-in',()=>{
 assert.throws(()=>createGuestProtocol({},security.createGuestControls(),config.baseURL,Date.now,{production:true}),security.GuestDenied);
 for(const baseURL of ['http://support.example.com','https://localhost','https://support.example.com:8443'])assert.throws(()=>createProductionGuestProtocol({}, {...config,baseURL},redis().transport),security.GuestDenied);
 for(const redisURL of ['http://offline.upstash.io','https://evil.example.com','https://offline.upstash.io/?token=forbidden'])assert.throws(()=>createSharedGuestControls({...config,production:{...config.production,redisURL}},redis().transport),security.GuestDenied);
 for(const env of [{NODE_ENV:'production',HELPPILOT_PRODUCTION_GUEST_CHAT:'enabled'},{NODE_ENV:'production',HELPPILOT_LOCAL_DEMO:'enabled'},{NODE_ENV:'development',VERCEL_ENV:'preview',HELPPILOT_PRODUCTION_GUEST_CHAT:'enabled'}])assert.equal(guestChatEnabled(env),false);
});

test('opaque pending issuance survives another server instance, is tenant-bound, digest-only and expires',async()=>{
 const r=redis(),a=createSharedGuestControls(config,r.transport),b=createSharedGuestControls(config,r.transport),token=await a.issue('helppilot-acceptance-test-20261120'),digest=security.hashGuestToken(token);
 assert.equal(await b.canStart('helppilot-acceptance-test-20261120',digest),true);assert.equal(await b.canStart('beta-team',digest),false);
 assert.ok(!JSON.stringify([...r.entries]).includes(token));assert.ok(!JSON.stringify([...r.entries]).includes('helppilot-acceptance-test-20261120'));assert.ok(!JSON.stringify([...r.entries]).includes(digest));
 r.tick(600000);assert.equal(await b.canStart('helppilot-acceptance-test-20261120',digest),false);
 const next=await a.issue('helppilot-acceptance-test-20261120');await b.activated('helppilot-acceptance-test-20261120',security.hashGuestToken(next));assert.equal(await a.canStart('helppilot-acceptance-test-20261120',security.hashGuestToken(next)),false);
});

test('shared global limits apply across instances/concurrency, with fixed expiries and bounded denied-key creation',async()=>{
 const r=redis(),instances=Array.from({length:3},()=>createSharedGuestControls(config,r.transport));
 const results=await Promise.allSettled(Array.from({length:305},(_,i)=>instances[i%3].attempt('messages')));
 assert.equal(results.filter(r=>r.status==='fulfilled').length,300);assert.equal(results.filter(r=>r.status==='rejected'&&r.reason instanceof security.GuestLimited).length,5);
 assert.equal(r.entries.size,1);assert.ok([...r.entries.values()].every(e=>e.expires===60000));r.tick(60000);await instances[0].attempt('messages');
});

test('issuance, start, write, workspace and credential budgets are independent and shared',async()=>{
 for(const [op,write,limit]of [['session',true,30],['start',true,10],['messages',true,60]]){const r=redis(),c=createSharedGuestControls(config,r.transport);for(let i=0;i<limit;i++)await c.attempt(op,undefined,write);await assert.rejects(c.attempt(op,undefined,write),security.GuestLimited);}
 const r=redis(),c=createSharedGuestControls(config,r.transport),key=security.hashGuestToken(security.issueGuestToken());for(let i=0;i<60;i++)await c.attempt('messages',key,false,'helppilot-acceptance-test-20261120');await assert.rejects(c.attempt('messages',key,false,'helppilot-acceptance-test-20261120'),security.GuestLimited);
 const other=security.hashGuestToken(security.issueGuestToken());for(let i=0;i<59;i++)await c.attempt('messages',other,false,'helppilot-acceptance-test-20261120');const before=r.entries.size;
 await assert.rejects(c.attempt('messages',security.hashGuestToken(security.issueGuestToken()),false,'helppilot-acceptance-test-20261120'),security.GuestLimited);assert.equal(r.entries.size,before);
 await c.attempt('messages',key,false,'beta-team');
});

test('canonical production cookies are Secure/HttpOnly/Strict/path scoped and tokens never enter JSON',async()=>{
 const s=setup(),{token,cookie}=await begin(s);assert.match(cookie,/Path=\/chat\/helppilot-acceptance-test-20261120; Max-Age=600; HttpOnly; SameSite=Strict; Secure$/);assert.ok(!cookie.includes('Domain='));
 assert.equal(s.f.calls(),1);const response=await s.protocol(request('session',{token}),'helppilot-acceptance-test-20261120','session');assert.equal(response.status,200);assert.ok(!(await response.text()).includes(token));
});

test('same-origin/CSRF/query/cookie failures reject before service mutations and still consume global quota',async()=>{
 for(const overrides of [{origin:'https://evil.example.com'},{site:'cross-site'},{query:'?token=forged'},{query:'?before='+'a'.repeat(600)}]){const s=setup();const response=await s.protocol(request('start',overrides),'helppilot-acceptance-test-20261120','start');assert.ok([400,403].includes(response.status));assert.equal(s.f.calls(),0);assert.equal(s.r.commands[0][0],'EVAL');assert.equal(response.headers.get('set-cookie'),null);}
 const s=setup(),token=security.issueGuestToken(),req=request('start',{token});req.headers.set('Cookie',`__Secure-hp_guest_helppilot-acceptance-test-20261120=${token}; __Secure-hp_guest_helppilot-acceptance-test-20261120=${token}`);assert.equal((await s.protocol(req,'helppilot-acceptance-test-20261120','start')).status,403);assert.equal(s.f.calls(),0);
});

test('async unknown nonce is denied, including well-shaped attacker-chosen credentials',async()=>{
 const s=setup();await assert.rejects(s.f.service.start('helppilot-acceptance-test-20261120',security.issueGuestToken(),s.f.startData()),security.GuestDenied);assert.equal(s.f.state().customers.length,0);assert.equal(s.f.state().messages.length,0);
});

test('public bootstrap reveals no conversation; pending and unknown credentials cannot read or reply',async()=>{
 const s=setup(),active=await begin(s),body=s.f.startData();
 assert.equal((await s.protocol(request('start',{token:active.token,body}),approved.slug,'start')).status,200);
 for(const token of [undefined,security.issueGuestToken()]){
  const bootstrap=await s.protocol(request('session',{token}),approved.slug,'session');assert.equal(bootstrap.status,200);
  assert.deepEqual(await bootstrap.json(),{ready:true,resumed:false});
  const pending=bootstrap.headers.get('set-cookie').split(';')[0].split('=')[1];assert.notEqual(pending,active.token);
  for(const credential of [token,pending])for(const method of ['GET','POST']){
   const denied=await s.protocol(request('messages',{token:credential,method,body:{content:'Denied',requestId:crypto.randomUUID()}}),approved.slug,'messages');
   assert.equal(denied.status,403);assert.equal(denied.headers.get('set-cookie'),null);
  }
 }
 assert.equal(s.f.state().customers.length,1);assert.equal(s.f.state().conversations.length,1);assert.equal(s.f.state().messages.length,1);assert.equal(s.f.state().grants.length,1);
 const resumed=await s.protocol(request('session',{token:active.token}),approved.slug,'session');assert.deepEqual(await resumed.json(),{ready:true,resumed:true});
});

test('parallel start, lost-response retry and persisted replay are idempotent across shared nonce cleanup/expiry',async()=>{
 const s=setup(),{token}=await begin(s),body=s.f.startData();
 const results=await Promise.all([s.protocol(request('start',{token,body}),'helppilot-acceptance-test-20261120','start'),s.protocol(request('start',{token,body}),'helppilot-acceptance-test-20261120','start')]);assert.ok(results.every(r=>r.status===200));assert.equal(s.f.state().customers.length,1);assert.equal(s.f.state().messages.length,1);
 assert.equal(await s.controls.canStart('helppilot-acceptance-test-20261120',security.hashGuestToken(token)),false);s.r.tick(660000);s.f.tick(660000);
 assert.equal((await s.protocol(request('start',{token,body}),'helppilot-acceptance-test-20261120','start')).status,200);assert.equal(s.f.state().messages.length,1);
 assert.equal((await s.protocol(request('start',{token,body:{...body,content:'changed replay'}}),'helppilot-acceptance-test-20261120','start')).status,400);
});

test('cross-workspace token, expired/revoked grants and forged attribution stay rejected in production protocol',async()=>{
 for(const mode of ['other-workspace','revoked','expired']){const s=setup(),{token}=await begin(s),body=s.f.startData();assert.equal((await s.protocol(request('start',{token,body}),'helppilot-acceptance-test-20261120','start')).status,200);
  if(mode==='revoked')s.f.state().grants[0].revokedAt=new Date();if(mode==='expired')s.f.tick(security.GUEST_LIFETIME_MS);
  const slug=mode==='other-workspace'?'beta-team':'helppilot-acceptance-test-20261120';const response=await s.protocol(request('messages',{token,slug,method:'GET'}),slug,'messages');assert.equal(response.status,403);assert.equal(s.f.state().messages.length,1);
 }
 const s=setup(),{token}=await begin(s);assert.equal((await s.protocol(request('start',{token,body:{...s.f.startData(),senderType:'AGENT'}}),'helppilot-acceptance-test-20261120','start')).status,400);assert.equal(s.f.state().messages.length,0);
});

test('Redis errors/quota/auth/timeout/malformed/oversized replies fail closed without any database access or cookie',async()=>{
 for(const failure of ['throw','timeout','auth','quota','malformed','string-result','large','declared-large']){const s=setup();s.r.fail(failure);const result=await s.protocol(request('session'),'helppilot-acceptance-test-20261120','session');assert.equal(result.status,503,failure);assert.equal(result.headers.get('set-cookie'),null);assert.equal(s.f.calls(),0);assert.ok(!(await result.text()).includes('PRIVATE'));}
});

test('cleanup failure after database commit never duplicates records on a safe identical retry',async()=>{
 const s=setup(),{token}=await begin(s),body=s.f.startData();s.r.fail('cleanup');const failed=await s.protocol(request('start',{token,body}),'helppilot-acceptance-test-20261120','start');assert.equal(failed.status,503);assert.equal(failed.headers.get('set-cookie'),null);assert.equal(s.f.state().messages.length,1);
 s.r.fail(undefined);assert.equal((await s.protocol(request('start',{token,body}),'helppilot-acceptance-test-20261120','start')).status,200);assert.equal(s.f.state().messages.length,1);
});

test('agent mutations share separate global/workspace/actor keys and deny every Redis failure',async()=>{
 const r=redis();for(let i=0;i<15;i++)assert.equal(await allowSharedAgentMutation(config,'workspace','actor',r.transport),true);assert.equal(await allowSharedAgentMutation(config,'workspace','actor',r.transport),false);
 assert.ok([...r.entries.keys()].every(k=>k.includes(':agent:')&&!k.includes('workspace:workspace')&&!k.includes('actor:actor')));
 const bad=redis();bad.fail('auth');assert.equal(await allowSharedAgentMutation(config,'workspace','actor',bad.transport),false);
});
