import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { pathToFileURL } from "node:url";
import ts from "typescript";
import { betterAuth } from "better-auth";
import { memoryAdapter } from "better-auth/adapters/memory";

// Actual installed Better Auth + synthetic in-memory records, never PostgreSQL.
// Compile the real application leaf modules, preserving their relative imports.
for (const path of ["lib/server/database-url.ts", "lib/server/auth/production-services.ts", "lib/auth-validation.ts", "lib/server/auth/configuration.ts", "lib/server/auth/options.ts", "lib/server/auth/policy.ts", "lib/server/auth/session-policy.ts", "lib/server/auth/rate-limit.ts", "lib/server/auth/request-policy.ts", "lib/server/workspaces/service.ts"]) {
  const destination = resolve("artifacts/auth-tests", path.replace(/\.ts$/, ".mjs"));
  mkdirSync(dirname(destination), { recursive: true });
  const result = ts.transpileModule(readFileSync(path, "utf8"), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } });
  writeFileSync(destination, result.outputText.replace(/(from\s*["'])(\.[^"']+)(["'])/g, "$1$2.mjs$3"));
}
const load = path => import(pathToFileURL(resolve("artifacts/auth-tests", path + ".mjs")).href);
const validation = await load("lib/auth-validation");
const configuration = await load("lib/server/auth/configuration");
const { authOptions } = await load("lib/server/auth/options");
const { isUsableSession } = await load("lib/server/auth/session-policy");
const { createAuthLimiter } = await load("lib/server/auth/rate-limit");
const policy = await load("lib/server/auth/policy");
const request = await load("lib/server/auth/request-policy");
const { createInitialWorkspace } = await load("lib/server/workspaces/service");
const actor = "e7a90ba8-ab5d-4b02-8e02-3d5367dca721";
const tenant = "c541c5e7-3a96-4ef0-bdf5-6b01d403f0cb";

test("registration validates password confirmation, lengths, email, name, and rejects role/identity injection", () => {
  const input = { name: "Offline Tester", email: "tester@offline.invalid", password: "offline passphrase only", confirmPassword: "offline passphrase only" };
  assert.equal(validation.validateAuthInput(input, true).valid, true);
  for (const changed of [{ name: "" }, { email: "invalid" }, { password: "short" }, { confirmPassword: "different" }, { role: "OWNER" }, { userId: actor }, { callbackURL: "https://outside.invalid" }]) assert.equal(validation.validateAuthInput({ ...input, ...changed }, true).valid, false);
});

test("production, missing secret, non-loopback origin, and implicit unverified policy fail closed", () => {
  const env = { NODE_ENV: "development", BETTER_AUTH_DEV_ALLOW_UNVERIFIED: "true", BETTER_AUTH_SECRET: "offline-fixture-secret-do-not-use-outside-tests", BETTER_AUTH_URL: "http://localhost:3000", DATABASE_URL: "offline-unused" };
  assert.equal(configuration.authConfiguration(env).baseURL, "http://localhost:3000");
  for (const changed of [{ NODE_ENV: "production" }, { BETTER_AUTH_SECRET: "" }, { BETTER_AUTH_DEV_ALLOW_UNVERIFIED: undefined }, { BETTER_AUTH_URL: "http://outside.invalid" }, { BETTER_AUTH_URL: "http://localhost:3000/path" }]) assert.throws(() => configuration.authConfiguration({ ...env, ...changed }));
});

test("rate limiter covers account and global floods, expires, and is independent of forwarded IP headers", () => {
  let time = 1000; const limiter = createAuthLimiter(() => time);
  for (let i = 0; i < 5; i++) assert.equal(limiter("same-account"), true);
  assert.equal(limiter("same-account"), false);
  for (let i = 0; i < 24; i++) assert.equal(limiter(`different-${i}`), true);
  assert.equal(limiter("another-account"), false);
  time += 60_001; assert.equal(limiter("same-account"), true);
});

test("public transport does not return bearer tokens and rejects session/account endpoints and redirects", async () => {
  const response = request.publicAuthResponse(Response.json({ token: "synthetic-bearer", session: { token: "synthetic-bearer" } }, { headers: { "Set-Cookie": "offline=value; HttpOnly; SameSite=Lax", "set-auth-token": "synthetic-bearer" } }));
  assert.ok(!(await response.text()).includes("synthetic-bearer"));
  assert.match(response.headers.get("set-cookie"), /HttpOnly/);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(response.headers.has("set-auth-token"), false);
  assert.equal(request.publicAuthRoute("POST", "/api/auth/sign-in/email", ""), true);
  for (const path of ["/api/auth/get-session", "/api/auth/update-user", "/api/auth/delete-user"]) assert.equal(request.publicAuthRoute("POST", path, ""), false);
  assert.equal(request.publicAuthRoute("POST", "/api/auth/sign-in/email", "?callbackURL=https://outside.invalid"), false);
  assert.equal(request.trustedOrigin("https://outside.invalid", "http://localhost:3000"), false);
  assert.equal(request.trustedOrigin(null, "http://localhost:3000"), false);
});

test("missing, expired, and cross-account sessions cannot authenticate", () => {
  const session = { user: { id: actor }, session: { userId: actor, expiresAt: new Date(Date.now() + 10000) } };
  assert.equal(isUsableSession(session), true);
  assert.equal(isUsableSession(null), false);
  assert.equal(isUsableSession({ ...session, session: { ...session.session, expiresAt: new Date(0) } }), false);
  assert.equal(isUsableSession({ ...session, user: { id: tenant } }), false);
});

test("active membership policy denies deactivated, deleted, forged-tenant, cross-account, and invalid-role access", () => {
  const member = { id: "member", workspaceId: tenant, userId: actor, role: "AGENT", deactivatedAt: null, user: { deletedAt: null } };
  assert.equal(policy.assertWorkspaceMembership(member, actor, tenant, "conversation:read"), member);
  for (const changed of [null, { ...member, userId: tenant }, { ...member, workspaceId: actor }, { ...member, deactivatedAt: new Date() }, { ...member, user: { deletedAt: new Date() } }, { ...member, role: "FORGED" }]) assert.throws(() => policy.assertWorkspaceMembership(changed, actor, tenant, "conversation:read"));
  assert.throws(() => policy.assertWorkspaceMembership(member, actor, tenant, "members:manage"));
});

function workspaceStore({ failOwner = false, deleted = false } = {}) {
  let state = { workspaces: [], memberships: [] }; let serial = Promise.resolve();
  const db = { $transaction(work, options) {
    assert.equal(options.isolationLevel, "ReadCommitted");
    const result = serial.then(async () => {
      const draft = structuredClone(state);
      const tx = {
        async $queryRaw(strings, id) { assert.match(strings.join("?"), /FOR UPDATE/); assert.equal(id, actor); return deleted ? [] : [{ id: actor }]; },
        workspaceMember: { async findFirst() { return draft.memberships.find(row => row.userId === actor && row.deactivatedAt === null) ?? null; } },
        workspace: { async create({ data }) {
          if (draft.workspaces.some(row => row.slug === data.slug)) throw { code: "P2002", meta: { target: ["slug"] } };
          draft.workspaces.push({ id: tenant, name: data.name, slug: data.slug });
          if (failOwner) throw new Error("synthetic owner failure");
          assert.deepEqual(data.memberships.create, { userId: actor, role: "OWNER" });
          draft.memberships.push({ userId: actor, workspaceId: tenant, role: "OWNER", deactivatedAt: null });
          return { id: tenant };
        } },
      };
      const result = await work(tx); state = draft; return result;
    });
    serial = result.catch(() => {}); return result;
  } };
  return { db, state: () => state, seed: value => { state = value; } };
}

test("workspace and fixed OWNER membership commit together, serializing accidental concurrent retries", async () => {
  const store = workspaceStore(); const input = { name: "Offline company", slug: "offline-company" };
  const ids = await Promise.all([createInitialWorkspace(store.db, actor, input), createInitialWorkspace(store.db, actor, input)]);
  assert.deepEqual(ids, [tenant, tenant]); assert.equal(store.state().workspaces.length, 1); assert.equal(store.state().memberships.length, 1);
});

test("owner insertion failure rolls back the workspace; deleted users and injected owner fields write nothing", async () => {
  for (const options of [{ failOwner: true }, { deleted: true }]) {
    const store = workspaceStore(options);
    await assert.rejects(createInitialWorkspace(store.db, actor, { name: "Offline", slug: "offline" }));
    assert.equal(store.state().workspaces.length, 0);
  }
  const store = workspaceStore();
  for (const extra of [{ userId: tenant }, { role: "OWNER" }, { ownerId: tenant }]) await assert.rejects(createInitialWorkspace(store.db, actor, { name: "Offline", slug: "offline", ...extra }));
  assert.equal(store.state().workspaces.length, 0);
});

test("duplicate workspace slug preserves the transaction and invalid slugs are rejected", async () => {
  const store = workspaceStore();store.seed({ workspaces: [{ id: tenant, slug: "taken" }], memberships: [] });
  await assert.rejects(createInitialWorkspace(store.db, actor, { name: "Offline", slug: "taken" }), error => error.code === "P2002");
  assert.equal(store.state().workspaces.length, 1);assert.equal(store.state().memberships.length, 0);
  for (const slug of ["UPPER", "a--b", "-bad", "bad-", "ab"]) assert.equal(validation.validateWorkspaceInput({ name: "Offline", slug }).valid, false);
});

test("installed Better Auth hashes passwords and handles registration, duplicate email, login/logout and expiry in memory only", async () => {
  const store = { user: [], account: [], session: [], verification: [] };
  const auth = betterAuth({ ...authOptions({ secret: "offline-fixture-secret-do-not-use-outside-tests", baseURL: "http://localhost:3000", secureCookies: false }), database: memoryAdapter(store), rateLimit: { enabled: false } });
  const body = { name: "Offline Tester", email: "tester@offline.invalid", password: "offline passphrase only" };
  const registration = await auth.api.signUpEmail({ body });
  assert.equal(registration.user.emailVerified, false);assert.ok(policy.isUuid(registration.user.id));
  assert.ok(store.account[0].password && store.account[0].password !== body.password);
  await assert.rejects(auth.api.signUpEmail({ body }));
  await assert.rejects(auth.api.signInEmail({ body: { email: body.email, password: "incorrect offline password" } }));
  const response = await auth.api.signInEmail({ body: { email: body.email, password: body.password }, asResponse: true });
  assert.equal(response.status, 200);assert.match(response.headers.get("set-cookie"), /httponly/i);
  const cookie = response.headers.get("set-cookie").split(";")[0]; const headers = new Headers({ cookie });
  assert.ok(await auth.api.getSession({ headers, query: { disableCookieCache: true } }));
  await auth.api.signOut({ headers });assert.equal(await auth.api.getSession({ headers, query: { disableCookieCache: true } }), null);
  const next = await auth.api.signInEmail({ body: { email: body.email, password: body.password }, asResponse: true });
  for (const session of store.session) session.expiresAt = new Date(0);
  assert.equal(await auth.api.getSession({ headers: new Headers({ cookie: next.headers.get("set-cookie").split(";")[0] }), query: { disableCookieCache: true } }), null);
  store.user[0].deletedAt = new Date();
  await assert.rejects(auth.api.signInEmail({ body: { email: body.email, password: body.password } }));
});

const productionEnv={NODE_ENV:"production",VERCEL_ENV:"production",HELPPILOT_PRODUCTION_AUTH:"enabled",BETTER_AUTH_SECRET:"OfflineOnly-0123456789-ABCDEFGHIJKLMNOPQRSTUVWXYZ-abcdef",BETTER_AUTH_URL:"https://support.example.com",DATABASE_URL:"postgresql://hp_runtime:synthetic-password@db.example.com/help?sslmode=verify-full",HELPPILOT_DATABASE_HOST:"db.example.com",HELPPILOT_DATABASE_NAME:"help",HELPPILOT_DATABASE_ROLE:"hp_runtime",RESEND_API_KEY:"offline-mail-only",HELPPILOT_AUTH_EMAIL_FROM:"support@example.com",UPSTASH_REDIS_REST_URL:"https://offline.upstash.io",UPSTASH_REDIS_REST_TOKEN:"offline-redis-only"};
const {sharedAuthLimit,sendAuthVerification}=await load("lib/server/auth/production-services");
test("production config requires explicit complete HTTPS verified-TLS target and strong secrets",()=>{
 const config=configuration.authConfiguration(productionEnv);assert.equal(config.secureCookies,true);assert.equal(config.baseURL,"https://support.example.com");assert.ok(config.production);
 for(const changed of [{NODE_TLS_REJECT_UNAUTHORIZED:"0"},{HELPPILOT_PRODUCTION_AUTH:undefined},{VERCEL_ENV:"preview"},{BETTER_AUTH_DEV_ALLOW_UNVERIFIED:"true"},{HELPPILOT_LOCAL_DEMO:"anything"},{BETTER_AUTH_URL:"http://support.example.com"},{BETTER_AUTH_URL:"https://localhost"},{BETTER_AUTH_URL:"https://support.example.com/path"},{BETTER_AUTH_URL:"https://support.example.com?x=1"},{BETTER_AUTH_SECRET:"x".repeat(64)},{RESEND_API_KEY:undefined},{HELPPILOT_AUTH_EMAIL_FROM:"bad\r\nheader"},{UPSTASH_REDIS_REST_URL:"http://offline.upstash.io"},{UPSTASH_REDIS_REST_URL:"https://evil.example.com"},{UPSTASH_REDIS_REST_TOKEN:undefined},{HELPPILOT_DATABASE_ROLE:"postgres"},{HELPPILOT_DATABASE_HOST:"wrong.example.com"},{HELPPILOT_DATABASE_NAME:"wrong"},{DATABASE_URL:productionEnv.DATABASE_URL.replace('verify-full','require')},{DATABASE_URL:productionEnv.DATABASE_URL+'&ssl=false'}])assert.throws(()=>configuration.authConfiguration({...productionEnv,...changed}));
});
test("shared auth limiter uses atomic TTL buckets, hides identities and fails closed on outages",async()=>{
 const config=configuration.authConfiguration(productionEnv);let captured;
 assert.equal(await sharedAuthLimit(config,"person@offline.invalid",async(url,init)=>{captured={url,init};return Response.json({result:1})}),true);
 const command=JSON.parse(captured.init.body);assert.equal(command[0],"EVAL");assert.equal(command[2],"2");assert.match(command[1],/INCR/);assert.match(command[1],/EXPIRE/);assert.ok(!captured.init.body.includes("person@offline.invalid"));assert.ok(captured.init.signal instanceof AbortSignal);assert.equal(captured.init.redirect,"error");
 for(const make of [()=>Response.json({result:0}),()=>Response.json({error:"PRIVATE_FAILURE"}),()=>Response.json({result:"1"}),()=>Response.json(null),()=>new Response("bad"),()=>new Response("x".repeat(1025)),()=>new Response("private",{status:503}),()=>{throw Error("PRIVATE_KEY") }])assert.equal(await sharedAuthLimit(config,"account",async()=>make()),false);
 let calls=0;const states=new Map();const atomic=async(_url,init)=>{calls++;const c=JSON.parse(init.body);const global=(states.get(c[3])??0)+1;states.set(c[3],global);if(global>30)return Response.json({result:0});const account=(states.get(c[4])??0)+1;states.set(c[4],account);return Response.json({result:account<=5?1:0});};
 const results=await Promise.all(Array.from({length:8},()=>sharedAuthLimit(config,"same@offline.invalid",atomic)));assert.equal(results.filter(Boolean).length,5);assert.equal(calls,8);
});
test("verification email uses fixed HTTPS provider and fragment token without logging or URL credentials",async()=>{
 const config=configuration.authConfiguration(productionEnv);let captured;
 await sendAuthVerification(config,"person@offline.invalid","offline.signed.token",async(url,init)=>{captured={url,init};return Response.json({id:"offline"})});
 assert.equal(captured.url,"https://api.resend.com/emails");const body=JSON.parse(captured.init.body);assert.ok(body.text.includes('/verify-email#token=offline.signed.token'));assert.ok(!body.text.includes('?token='));assert.ok(!body.text.includes(config.production.mailKey));assert.equal(captured.init.redirect,"error");assert.ok(captured.init.signal instanceof AbortSignal);
 await assert.rejects(()=>sendAuthVerification(config,"person@offline.invalid","offline.token",async()=>new Response("PRIVATE_PROVIDER_RESPONSE",{status:403})),e=>e.message==="EMAIL_DELIVERY_UNAVAILABLE");
 let calls=0;await assert.rejects(()=>sendAuthVerification(config,"bad\r\nrecipient","token",async()=>{calls++;throw Error()}));assert.equal(calls,0);
});
test("installed production Better Auth requires verification, rejects forged/expired links and supports secure login logout",async()=>{
 const store={user:[],account:[],session:[],verification:[]},config=configuration.authConfiguration(productionEnv);let verification;
 const options=authOptions(config);const auth=betterAuth({...options,emailVerification:{...options.emailVerification,sendVerificationEmail:async value=>{verification=value}},database:memoryAdapter(store),rateLimit:{enabled:false}});
 const body={name:"Production Offline Tester",email:"production@offline.invalid",password:"synthetic production passphrase"};
 const registration=await auth.api.signUpEmail({body});assert.equal(registration.user.emailVerified,false);assert.equal(registration.token,null);assert.equal(store.session.length,0);assert.ok(verification?.token);
 await assert.rejects(()=>auth.api.signInEmail({body:{email:body.email,password:body.password}}));
 await assert.rejects(()=>auth.api.verifyEmail({query:{token:"forged.fake.token"}}));assert.equal(store.user[0].emailVerified,false);
 const {createEmailVerificationToken}=await import('better-auth/api');
 const expired=await createEmailVerificationToken(config.secret,body.email,undefined,-1,{userId:registration.user.id});await assert.rejects(()=>auth.api.verifyEmail({query:{token:expired}}));
 await auth.api.verifyEmail({query:{token:verification.token}});assert.equal(store.user[0].emailVerified,true);assert.equal(store.session.length,0);
 const duplicate=await auth.api.signUpEmail({body});assert.equal(duplicate.token,null);
 const response=await auth.api.signInEmail({body:{email:body.email,password:body.password},asResponse:true});assert.equal(response.status,200);assert.match(response.headers.get('set-cookie'),/Secure/);assert.match(response.headers.get('set-cookie'),/HttpOnly/i);const cookie=response.headers.get('set-cookie').split(';')[0];
 const headers=new Headers({cookie});assert.ok(await auth.api.getSession({headers,query:{disableCookieCache:true}}));await auth.api.signOut({headers});assert.equal(await auth.api.getSession({headers,query:{disableCookieCache:true}}),null);
 store.user[0].emailVerified=false;await assert.rejects(()=>auth.api.signInEmail({body:{email:body.email,password:body.password}}));
});

// Execute the real entry-point actions against inert request/services to test CSRF and limiter order.
const entryDir=resolve("artifacts/auth-entry-tests");mkdirSync(entryDir,{recursive:true});
writeFileSync(resolve(entryDir,"runtime.mjs"),`export const state={origin:"https://support.example.com",allowed:true,calls:[],production:true};
export async function headers(){return new Headers({origin:state.origin})}
export function authConfiguration(){return {baseURL:"https://support.example.com",secret:"OFFLINE",production:state.production?{}:undefined}}
export async function allowConfiguredAuthAttempt(){state.calls.push("limit");return state.allowed}
export function redirect(path){throw new Error("REDIRECT:"+path)}
export function getAuth(){return {api:{async signUpEmail(){state.calls.push("signup")},async signInEmail(){state.calls.push("signin")},async signOut(){state.calls.push("signout")},async verifyEmail(){state.calls.push("verify")},async sendVerificationEmail(){state.calls.push("resend")}}}}
`);
for(const [source,name]of [["app/auth-actions.ts","auth"],["app/verify-email/actions.ts","verify"]]){
 let code=ts.transpileModule(readFileSync(source,"utf8"),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
 code=code.replace(/from "(?:next\/(?:headers|navigation)|@\/lib\/server\/auth\/(?:server|configuration|rate-limit))"/g,'from "./runtime.mjs"').replace('from "@/lib/auth-validation"','from "../auth-tests/lib/auth-validation.mjs"').replace('from "@/lib/server/auth/request-policy"','from "../auth-tests/lib/server/auth/request-policy.mjs"');writeFileSync(resolve(entryDir,name+".mjs"),code);
}
const entry=await import(pathToFileURL(resolve(entryDir,"auth.mjs")).href),verificationEntry=await import(pathToFileURL(resolve(entryDir,"verify.mjs")).href),{state:entryState}=await import(pathToFileURL(resolve(entryDir,"runtime.mjs")).href);
const form=values=>{const f=new FormData();for(const[k,v]of Object.entries(values))f.set(k,v);return f};
test("real auth actions reject foreign origin and limiter denial before auth; registration awaits email",async()=>{
 const body={name:"Offline entry",email:"entry@offline.invalid",password:"offline passphrase entry",confirmPassword:"offline passphrase entry"};
 entryState.origin="https://hostile.invalid";entryState.calls=[];assert.ok((await entry.signUp({},form(body))).error);assert.deepEqual(entryState.calls,[]);
 entryState.origin="https://support.example.com";entryState.allowed=false;assert.ok((await entry.signUp({},form(body))).error);assert.deepEqual(entryState.calls,["limit"]);
 entryState.allowed=true;entryState.calls=[];assert.ok((await entry.signUp({},form(body))).success);assert.deepEqual(entryState.calls,["limit","signup"]);
 entryState.calls=[];await assert.rejects(()=>entry.signIn({},form({email:body.email,password:body.password})),/REDIRECT:\/app/);assert.deepEqual(entryState.calls,["limit","signin"]);
 entryState.calls=[];await assert.rejects(()=>entry.signOut(),/REDIRECT:\/sign-in/);assert.deepEqual(entryState.calls,["signout"]);
});
test("real verification and resend actions enforce origin payload and shared rate limits",async()=>{
 entryState.origin="https://hostile.invalid";entryState.calls=[];assert.ok((await verificationEntry.verifyEmail({},form({token:"synthetic.token"}))).error);assert.deepEqual(entryState.calls,[]);
 entryState.origin="https://support.example.com";entryState.allowed=false;assert.ok((await verificationEntry.verifyEmail({},form({token:"synthetic.token"}))).error);assert.deepEqual(entryState.calls,["limit"]);
 entryState.allowed=true;entryState.calls=[];assert.ok((await verificationEntry.verifyEmail({},form({token:"synthetic.token",callbackURL:"https://hostile.invalid"}))).error);assert.deepEqual(entryState.calls,[]);
 assert.ok((await verificationEntry.verifyEmail({},form({token:"synthetic.token"}))).success);assert.deepEqual(entryState.calls,["limit","verify"]);
 entryState.calls=[];assert.ok((await verificationEntry.resendVerification({},form({email:"person@offline.invalid"}))).success);assert.deepEqual(entryState.calls,["limit","resend"]);
 entryState.production=false;entryState.calls=[];assert.ok((await verificationEntry.verifyEmail({},form({token:"synthetic.token"}))).error);assert.deepEqual(entryState.calls,[]);entryState.production=true;
});

test("direct public verification and resend routes stay unmounted",()=>{for(const path of ["/api/auth/verify-email","/api/auth/send-verification-email"])for(const method of ["GET","POST"])assert.equal(request.publicAuthRoute(method,path,""),false);});
