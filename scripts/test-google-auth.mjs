import assert from 'node:assert/strict';
import { test, after } from 'node:test';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash, randomUUID } from 'node:crypto';
import ts from 'typescript';
import { betterAuth } from 'better-auth';
import { memoryAdapter } from 'better-auth/adapters/memory';
import { generateKeyPair, exportJWK, SignJWT } from 'jose';

const dir=resolve('artifacts/google-auth-tests');mkdirSync(dir,{recursive:true});
for(const file of ['lib/server/database-url.ts','lib/server/auth/configuration.ts','lib/server/auth/options.ts','lib/server/auth/production-services.ts','lib/server/auth/request-policy.ts','lib/server/auth/policy.ts','lib/server/workspaces/service.ts','lib/auth-validation.ts']){
 const dest=resolve(dir,file.replace(/\.ts$/,'.mjs'));mkdirSync(dirname(dest),{recursive:true});
 const code=ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText.replace(/(from\s*["'])(\.[^"']+)(["'])/g,'$1$2.mjs$3');writeFileSync(dest,code);
}
const load=file=>import(pathToFileURL(resolve(dir,file+'.mjs')).href);
const {authConfiguration}=await load('lib/server/auth/configuration');
const {authOptions}=await load('lib/server/auth/options');
const policy=await load('lib/server/auth/request-policy');
const {assertWorkspaceMembership}=await load('lib/server/auth/policy');
const {createInitialWorkspace}=await load('lib/server/workspaces/service');
const env={NODE_ENV:'production',VERCEL_ENV:'production',HELPPILOT_PRODUCTION_AUTH:'enabled',BETTER_AUTH_SECRET:'OfflineGoogle-0123456789-ABCDEFGHIJKLMNOPQRSTUVWXYZ-abcdef',BETTER_AUTH_URL:'https://support.example.com',DATABASE_URL:'postgresql://hp_runtime:offline-only@db.example.com/help?sslmode=verify-full',HELPPILOT_DATABASE_HOST:'db.example.com',HELPPILOT_DATABASE_NAME:'help',HELPPILOT_DATABASE_ROLE:'hp_runtime',UPSTASH_REDIS_REST_URL:'https://offline.upstash.io',UPSTASH_REDIS_REST_TOKEN:'offline-only-redis',GOOGLE_CLIENT_ID:'offline-client.apps.googleusercontent.com',GOOGLE_CLIENT_SECRET:'offline-only-google-secret'};
const config=authConfiguration(env);
writeFileSync(resolve(dir,'runtime.mjs'),`export const state={auth:null,config:null,origin:"https://support.example.com",allowed:true,limiterCalls:[],authCalls:0,failAuth:false,startBody:null};
export async function headers(){return new Headers({origin:state.origin})}
export function redirect(url){throw new Error("REDIRECT:"+url)}
export function authConfiguration(){if(!state.config)throw Error("UNCONFIGURED");return state.config}
export async function allowConfiguredAuthAttempt(id){state.limiterCalls.push(id);return state.allowed}
export function getAuth(){state.authCalls++;if(state.failAuth)throw Error("PRIVATE_PROVIDER_ERROR");return state.auth}
`);
for(const [file,destination]of [['app/api/auth/[...all]/route.ts','route.mjs'],['app/google-auth-actions.ts','action.mjs']]){
 let code=ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
 code=code.replace(/from "(?:next\/(?:headers|navigation)|@\/lib\/server\/auth\/(?:server|configuration|rate-limit))"/g,'from "./runtime.mjs"').replace('"@/lib/server/auth/request-policy"','"./lib/server/auth/request-policy.mjs"').replace('"@/lib/auth-validation"','"./lib/auth-validation.mjs"');
 writeFileSync(resolve(dir,destination),code);
}
const route=await import(pathToFileURL(resolve(dir,'route.mjs')).href);
const action=await import(pathToFileURL(resolve(dir,'action.mjs')).href);
const {state:entry}=await import(pathToFileURL(resolve(dir,'runtime.mjs')).href);
writeFileSync(resolve(dir,'session-runtime.mjs'),`export const state={cookie:true,configured:true,production:true,session:null,user:null,where:null,queries:0};
export async function headers(){return new Headers(state.cookie?{cookie:"synthetic-cookie"}:{})}
export function isAuthConfigured(){return state.configured}
export function authConfiguration(){return {production:state.production?{}:undefined}}
export function getAuth(){return {api:{getSession:async()=>state.session}}}
export function getDb(){return {user:{findFirst:async({where})=>{state.queries++;state.where=where;return state.user}}}}
`);
const sessionSource=ts.transpileModule(readFileSync('lib/server/auth/session.ts','utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText
 .replace(/from "(?:next\/headers|\.\/server|\.\.\/db|\.\/configuration)"/g,'from "./session-runtime.mjs"')
 .replace('"./session-policy"','"./session-policy.mjs"');
for(const file of ['session-policy','policy'])writeFileSync(resolve(dir,file+'.mjs'),ts.transpileModule(readFileSync('lib/server/auth/'+file+'.ts','utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText.replace('"./policy"','"./policy.mjs"'));
writeFileSync(resolve(dir,'session.mjs'),sessionSource);
const {getAuthenticatedUser}=await import(pathToFileURL(resolve(dir,'session.mjs')).href);
const {state:sessionState}=await import(pathToFileURL(resolve(dir,'session-runtime.mjs')).href);
const keys=await generateKeyPair('RS256');const wrongKeys=await generateKeyPair('RS256');const jwk={...await exportJWK(keys.publicKey),kid:'offline-key',alg:'RS256',use:'sig'};
const originalFetch=globalThis.fetch;let pending=new Map();let quota=true;let tokenCalls=0;let redisCalls=0;let tokenFailure=false;
globalThis.fetch=async(input,init)=>{
 const url=input instanceof Request?input.url:String(input);
 if(url==='https://offline.upstash.io'){redisCalls++;return Response.json({result:quota?1:0});}
 if(url==='https://www.googleapis.com/oauth2/v3/certs')return Response.json({keys:[jwk]});
 if(url==='https://oauth2.googleapis.com/token'){
  tokenCalls++;const body=init.body instanceof URLSearchParams?init.body:new URLSearchParams(init.body);
  const record=pending.get(body.get('code'));pending.delete(body.get('code'));
  if(!record||tokenFailure)return Response.json({error:'invalid_grant'},{status:400});
  assert.equal(body.get('redirect_uri'),config.baseURL+'/api/auth/callback/google');
  assert.equal(createHash('sha256').update(body.get('code_verifier')).digest('base64url'),record.challenge);
  const {iss='https://accounts.google.com',aud=env.GOOGLE_CLIENT_ID,exp=Math.floor(Date.now()/1000)+300,...claims}=record.claims;
  const token=await new SignJWT({sub:'google-subject',email:'google@offline.invalid',email_verified:true,name:'Offline Google User',...claims}).setProtectedHeader({alg:'RS256',kid:'offline-key'}).setIssuer(iss).setAudience(aud).setIssuedAt().setExpirationTime(exp).sign(record.badSignature?wrongKeys.privateKey:keys.privateKey);
  return Response.json({access_token:'synthetic-google-access',refresh_token:'synthetic-google-refresh',token_type:'Bearer',expires_in:3600,id_token:token,scope:'openid email profile'});
 }
 throw new Error('LIVE_NETWORK_FORBIDDEN');
};
after(()=>{globalThis.fetch=originalFetch;});
function fixture(seed={}){
 const store={user:[],account:[],session:[],verification:[],...seed};
 const auth=betterAuth({...authOptions(config),database:memoryAdapter(store),rateLimit:{enabled:false}});
 return {store,auth};
}
const cookies=response=>response.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ');
async function begin(f,claims={},extra={}){
 const response=await f.auth.api.signInSocial({headers:new Headers({origin:config.baseURL}),body:{provider:'google',callbackURL:config.baseURL+'/app',errorCallbackURL:config.baseURL+'/sign-in?oauth=error',...extra},asResponse:true});
 assert.equal(response.status,200);
 const data=await response.json();const url=new URL(data.url);
 assert.equal(url.origin,'https://accounts.google.com');assert.equal(url.searchParams.get('code_challenge_method'),'S256');assert.equal(url.searchParams.get('access_type'),'online');
 assert.deepEqual(new Set(url.searchParams.get('scope').split(' ')),new Set(['openid','email','profile']));
 assert.ok(response.headers.getSetCookie().some(c=>/oauth_state=/.test(c)&&/HttpOnly/i.test(c)&&/Secure/.test(c)&&/SameSite=Lax/i.test(c)));
 assert.equal(f.store.verification.length,0);
 const code='offline-code-'+randomUUID();pending.set(code,{claims,challenge:url.searchParams.get('code_challenge')});
 return {code,state:url.searchParams.get('state'),cookie:cookies(response)};
}
async function finish(f,flow,{query={},cookie=flow.cookie}={}){
 const params=new URLSearchParams({code:flow.code,state:flow.state,...query});
 const response=await f.auth.handler(new Request(config.baseURL+'/api/auth/callback/google?'+params,{headers:{cookie}}));
 return {raw:response,safe:policy.googleCallbackResponse(response,config.baseURL)};
}
test('Google-only production configuration needs no Resend sender and rejects missing credentials/preview',()=>{
 assert.ok(config.production.google);assert.equal(config.production.mailKey,undefined);
 for(const bad of [{GOOGLE_CLIENT_ID:undefined},{GOOGLE_CLIENT_SECRET:undefined},{GOOGLE_CLIENT_ID:'wrong-client'},{VERCEL_ENV:'preview'},{BETTER_AUTH_URL:'http://support.example.com'},{UPSTASH_REDIS_REST_TOKEN:undefined}])assert.throws(()=>authConfiguration({...env,...bad}));
});
test('verified signed Google callback creates a secure session without provider-token storage or state-table writes',async()=>{
 const f=fixture();const flow=await begin(f);const result=await finish(f,flow);
 assert.equal(result.safe.headers.get('location'),config.baseURL+'/app');
 assert.equal(f.store.user.length,1);assert.equal(f.store.user[0].emailVerified,true);assert.equal(f.store.account[0].providerId,'google');assert.equal(f.store.session.length,1);
 assert.equal(f.store.verification.length,0);
 assert.ok(result.raw.headers.getSetCookie().some(c=>/session_token=/.test(c)&&/HttpOnly/i.test(c)&&/Secure/.test(c)));
 for(const field of ['accessToken','refreshToken','idToken','accessTokenExpiresAt','refreshTokenExpiresAt','scope'])assert.equal(f.store.account[0][field],undefined);
 assert.ok(Object.keys(f.store.account[0]).every(k=>['id','accountId','providerId','userId','createdAt','updatedAt'].includes(k)));
 const sessionCookie=cookies(result.raw);const session=await f.auth.api.getSession({headers:new Headers({cookie:sessionCookie}),query:{disableCookieCache:true,disableRefresh:true}});assert.equal(session.user.id,f.store.user[0].id);
 const replay=await finish(f,flow);assert.equal(replay.safe.headers.get('location'),config.baseURL+'/sign-in?oauth=error');assert.equal(f.store.session.length,1);
 await f.auth.api.signOut({headers:new Headers({cookie:sessionCookie})});assert.equal(f.store.session.length,0);
});
test('unverified/missing email, wrong audience/issuer, expired or untrusted-signature tokens create no identity or session',async()=>{
 for(const claims of [{email_verified:false},{email_verified:'true'},{email:null},{email:'invalid'},{aud:'another-client'},{azp:'another-client'},{iss:'https://hostile.invalid'},{exp:Math.floor(Date.now()/1000)-300}]){
  const f=fixture();const result=await finish(f,await begin(f,claims));assert.equal(result.safe.headers.get('location'),config.baseURL+'/sign-in?oauth=error');assert.equal(f.store.user.length,0);assert.equal(f.store.account.length,0);assert.equal(f.store.session.length,0);
 }
 const f=fixture();const flow=await begin(f);pending.get(flow.code).badSignature=true;await finish(f,flow);assert.equal(f.store.session.length,0);assert.equal(f.store.user.length,0);
});
test('missing/tampered/cross-browser/expired state is rejected before the token exchange',async()=>{
 for(const variant of ['missing-cookie','wrong-state','tampered-cookie','expired']){
  const f=fixture();const flow=await begin(f);const before=tokenCalls;let options={};
  if(variant==='missing-cookie')options.cookie='';
  if(variant==='wrong-state')options.query={state:'forged-state'};
  if(variant==='tampered-cookie')options.cookie=flow.cookie.slice(0,-1)+(flow.cookie.endsWith('x')?'y':'x');
  if(variant==='expired'){
   const now=Date.now;Date.now=()=>now()+11*60*1000;
   try{await finish(f,flow);}finally{Date.now=now;}
  }else await finish(f,flow,options);
  assert.equal(tokenCalls,before);assert.equal(f.store.session.length,0);
 }
 const f=fixture();const first=await begin(f);const second=await begin(f);await finish(f,first,{cookie:second.cookie});assert.equal(f.store.session.length,0);
});
test('cancellation and provider errors are generic and never echo callback values',async()=>{
 const f=fixture();const flow=await begin(f);const before=tokenCalls;
 const result=await finish(f,flow,{query:{error:'access_denied',error_description:'private-provider-detail'}});
 assert.equal(result.safe.headers.get('location'),config.baseURL+'/sign-in?oauth=error');assert.equal(await result.safe.text(),'');assert.equal(result.safe.headers.get('referrer-policy'),'no-referrer');assert.equal(tokenCalls,before);assert.equal(f.store.session.length,0);
 const g=fixture();const next=await begin(g);tokenFailure=true;try{const failed=await finish(g,next);assert.equal(failed.safe.headers.get('location'),config.baseURL+'/sign-in?oauth=error');}finally{tokenFailure=false;}assert.equal(g.store.session.length,0);
});
test('Google never links a matching password account; returning deleted/changed/unverified identities are denied',async()=>{
 for(const verified of [false,true]){
  const id=randomUUID();const f=fixture({user:[{id,email:'google@offline.invalid',emailVerified:verified,name:'Password user',createdAt:new Date(),updatedAt:new Date()}],account:[{id:randomUUID(),accountId:id,userId:id,providerId:'credential',password:'synthetic-hash',createdAt:new Date(),updatedAt:new Date()}]});
  await finish(f,await begin(f));assert.equal(f.store.account.length,1);assert.equal(f.store.account[0].providerId,'credential');assert.equal(f.store.session.length,0);
 }
 const f=fixture();await finish(f,await begin(f));const accountSnapshot=structuredClone(f.store.account);f.store.session.length=0;
 await finish(f,await begin(f));assert.equal(f.store.session.length,1);assert.deepEqual(f.store.account,accountSnapshot);f.store.session.length=0;
 for(const claims of [{email:'changed@offline.invalid'},{email_verified:false}]){await finish(f,await begin(f,claims));assert.equal(f.store.session.length,0);}
 f.store.user[0].deletedAt=new Date();await finish(f,await begin(f));assert.equal(f.store.session.length,0);
});
test('production rejects password sign-in/signup and verified-identity limiter failures before session creation',async()=>{
 const f=fixture();await assert.rejects(()=>f.auth.api.signUpEmail({body:{name:'Offline',email:'password@offline.invalid',password:'offline-only-passphrase'}}));await assert.rejects(()=>f.auth.api.signInEmail({body:{email:'password@offline.invalid',password:'offline-only-passphrase'}}));assert.equal(f.store.user.length,0);
 await assert.rejects(()=>f.auth.api.signInSocial({body:{provider:'google',idToken:{token:'forged-browser-token'}}}));assert.equal(f.store.user.length,0);
 const flow=await begin(f);quota=false;try{await finish(f,flow);}finally{quota=true;}assert.equal(f.store.user.length,0);assert.equal(f.store.session.length,0);assert.ok(redisCalls>0);
});
test('callback policy exposes only Google GET callback; redirects and query payloads are bounded',()=>{
 assert.equal(policy.publicAuthRoute('GET','/api/auth/callback/google','?state=x'),true);
 for(const path of ['/api/auth/sign-in/social','/api/auth/link-social','/api/auth/callback/github','/api/auth/get-session'])assert.equal(policy.publicAuthRoute('POST',path,''),false);
 const good=config.baseURL+'/api/auth/callback/google?state='+'a'.repeat(32)+'&code=offline';assert.equal(policy.googleCallbackInput(new URL(good)),true);
 for(const suffix of ['&callbackURL=https://hostile.invalid','&state=duplicate','&code=duplicate','&error_description=%0A'])assert.equal(policy.googleCallbackInput(new URL(good+suffix)),false);
 const external=new Response(null,{status:302,headers:{Location:'https://hostile.invalid/token?secret=offline'}});assert.equal(policy.googleCallbackResponse(external,config.baseURL).headers.get('location'),config.baseURL+'/sign-in?oauth=error');
});
test('a Google identity creates only its own fixed OWNER membership and cannot cross tenants',async()=>{
 const f=fixture();await finish(f,await begin(f));const actor=f.store.user[0].id;const tenant=randomUUID();let member;let made=0;
 const db={$transaction:async work=>work({$queryRaw:async(_sql,id)=>id===actor?[{id}]:[],workspaceMember:{findFirst:async()=>member??null},workspace:{create:async({data})=>{assert.deepEqual(data.memberships.create,{userId:actor,role:'OWNER'});made++;member={id:randomUUID(),workspaceId:tenant,userId:actor,role:'OWNER',deactivatedAt:null,user:{deletedAt:null}};return{id:tenant};}}})};
 const input={name:'Google Offline Company',slug:'google-offline-company'};assert.equal(await createInitialWorkspace(db,actor,input),tenant);assert.equal(await createInitialWorkspace(db,actor,input),tenant);assert.equal(made,1);
 assert.equal(assertWorkspaceMembership(member,actor,tenant,'conversation:read'),member);
 assert.throws(()=>assertWorkspaceMembership(member,actor,randomUUID(),'conversation:read'));assert.throws(()=>assertWorkspaceMembership(member,randomUUID(),tenant,'conversation:read'));
 assert.throws(()=>assertWorkspaceMembership({...member,deactivatedAt:new Date()},actor,tenant,'conversation:read'));
 await assert.rejects(()=>createInitialWorkspace(db,actor,{...input,role:'ADMIN',ownerId:randomUUID()}));
});

test('production session resolution requires current verified Google account, matching user and unexpired session',async()=>{
 const id=randomUUID();sessionState.user={id,name:'Google User',email:'google@offline.invalid'};
 sessionState.session={user:{id},session:{userId:id,expiresAt:new Date(Date.now()+60000)}};
 assert.deepEqual(await getAuthenticatedUser(),sessionState.user);
 assert.deepEqual(sessionState.where,{id,deletedAt:null,emailVerified:true,accounts:{some:{providerId:'google'}}});
 sessionState.user=null;assert.equal(await getAuthenticatedUser(),null);
 const count=sessionState.queries;sessionState.session.session.userId=randomUUID();assert.equal(await getAuthenticatedUser(),null);assert.equal(sessionState.queries,count);
 sessionState.session.session.userId=id;sessionState.session.session.expiresAt=new Date(Date.now()-1000);assert.equal(await getAuthenticatedUser(),null);assert.equal(sessionState.queries,count);
 sessionState.cookie=false;assert.equal(await getAuthenticatedUser(),null);assert.equal(sessionState.queries,count);
});
test('real callback route preserves official cookies, limits callbacks and blocks password/link/token entrypoints',async()=>{
 const f=fixture();entry.auth=f.auth;entry.config=config;entry.allowed=true;entry.authCalls=0;entry.limiterCalls=[];
 const flow=await begin(f);const request=new Request(config.baseURL+'/api/auth/callback/google?'+new URLSearchParams({code:flow.code,state:flow.state}),{headers:{cookie:flow.cookie}});
 const result=await route.GET(request);assert.equal(result.status,303);assert.equal(result.headers.get('location'),config.baseURL+'/app');assert.ok(result.headers.get('set-cookie').includes('session_token='));assert.equal(f.store.session.length,1);assert.deepEqual(entry.limiterCalls,['oauth:google:callback:'+flow.state]);
 const calls=entry.authCalls;entry.limiterCalls=[];
 for(const path of ['sign-in/email','sign-up/email','sign-in/social','link-social','get-access-token','get-session','callback/github']){
  const rejected=await route.POST(new Request(config.baseURL+'/api/auth/'+path,{method:'POST',headers:{origin:config.baseURL,'content-type':'application/json'},body:JSON.stringify({idToken:{token:'forged'}})}));assert.equal(rejected.status,404);
 }
 assert.equal(entry.authCalls,calls);assert.deepEqual(entry.limiterCalls,[]);
 entry.allowed=false;const next=await begin(f);const before=tokenCalls;
 const denied=await route.GET(new Request(config.baseURL+'/api/auth/callback/google?'+new URLSearchParams({code:next.code,state:next.state}),{headers:{cookie:next.cookie}}));assert.equal(denied.headers.get('location'),config.baseURL+'/sign-in?oauth=error');assert.equal(tokenCalls,before);assert.equal(f.store.session.length,1);
 entry.allowed=true;entry.config=null;assert.equal((await route.GET(new Request(config.baseURL+'/api/auth/callback/google'))).status,503);entry.config=config;
});
test('real Google start action requires same-origin empty input, limits admission and fixes all provider/return URLs',async()=>{
 entry.config=config;entry.authCalls=0;entry.limiterCalls=[];entry.allowed=true;
 entry.auth={api:{signInSocial:async args=>{entry.startBody=args.body;return{url:'https://accounts.google.com/o/oauth2/v2/auth?'+new URLSearchParams({redirect_uri:config.baseURL+'/api/auth/callback/google'})};}}};
 entry.origin='https://hostile.invalid';assert.ok((await action.signInGoogle({},new FormData())).error);assert.equal(entry.authCalls,0);
 entry.origin=config.baseURL;const injected=new FormData();injected.set('callbackURL','https://hostile.invalid');assert.ok((await action.signInGoogle({},injected)).error);assert.equal(entry.authCalls,0);
 entry.allowed=false;assert.ok((await action.signInGoogle({},new FormData())).error);assert.equal(entry.authCalls,0);
 entry.allowed=true;await assert.rejects(()=>action.signInGoogle({},new FormData()),/REDIRECT:https:\/\/accounts\.google\.com/);
 assert.deepEqual(entry.startBody,{provider:'google',callbackURL:config.baseURL+'/app',newUserCallbackURL:config.baseURL+'/app',errorCallbackURL:config.baseURL+'/sign-in?oauth=error'});
 entry.failAuth=true;const failed=await action.signInGoogle({},new FormData());assert.match(failed.error,/temporarily unavailable/);assert.ok(!failed.error.includes('PRIVATE_PROVIDER'));entry.failAuth=false;
});
