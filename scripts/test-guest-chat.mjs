import assert from "node:assert/strict";
import { test } from "node:test";
import { randomUUID } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { pathToFileURL } from "node:url";
import ts from "typescript";

const output = resolve("artifacts/guest-chat-tests");
for (const file of ["lib/server/local-demo-policy.ts", "lib/support-validation.ts", "lib/server/auth/policy.ts", "lib/server/support/cursor.ts", ...["security", "service", "protocol", "gate"].map(name => `lib/server/guest-chat/${name}.ts`), "app/chat/[workspaceSlug]/[operation]/route.ts"]) {
  const destination = resolve(output, file.replace(/\.ts$/, ".mjs")); mkdirSync(dirname(destination), { recursive: true });
  const compiled = ts.transpileModule(readFileSync(file, "utf8"), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText;
  writeFileSync(destination, compiled.replace(/(from\s*["'])@\/([^"']+)(["'])/g, (_, a, name, b) => `${a}${pathToFileURL(resolve(output, name + ".mjs")).href}${b}`).replace(/(from\s*["'])(\.[^"']+)(["'])/g, "$1$2.mjs$3"));
}
const load = name => import(pathToFileURL(resolve(output, name + ".mjs")).href);
const { createGuestService } = await load("lib/server/guest-chat/service");
const security = await load("lib/server/guest-chat/security");
const { createGuestProtocol, boundedJson, guestCookie } = await load("lib/server/guest-chat/protocol");
const { guestChatEnabled } = await load("lib/server/guest-chat/gate");
const route = await load("app/chat/[workspaceSlug]/[operation]/route");
const { GuestDenied, GuestInvalid, GuestLimited, GUEST_LIFETIME_MS } = security;
const A = "11111111-1111-4111-8111-111111111111", B = "22222222-2222-4222-8222-222222222222";
const CLOCK = Date.parse("2026-11-19T12:00:00.000Z");
function fixture() {
  let time = CLOCK, state = { workspaces: [{ id: A, slug: "alpha-team", name: "Alpha" }, { id: B, slug: "beta-team", name: "Beta" }], customers: [], conversations: [], grants: [], messages: [] };
  let tail = Promise.resolve(), calls = 0, failure;
  const controls = security.createGuestControls(() => time);
  const scoped = (rows, pair) => rows.find(r => r.workspaceId === pair.workspaceId && r.id === pair.id);
  const tx = {
    $queryRaw: async (strings, ...values) => {
      const sql = strings.join("?");
      if (sql.includes("pg_advisory_xact_lock")) return [{}];
      if (sql.includes('FROM "ConversationGuestAccess"')) { assert.ok(sql.includes("FOR SHARE")); return state.grants.filter(g => g.workspaceId === values[0] && g.tokenHash === values[1]).map(g => ({ id: g.id })); }
      if (sql.includes('FROM "Conversation"')) { assert.ok(sql.includes("FOR UPDATE")); return state.conversations.filter(c => c.workspaceId === values[0] && c.id === values[1]).map(c => ({ id: c.id })); }
      assert.fail("Unexpected SQL in mock");
    },
    workspace: { findUnique: async ({ where }) => state.workspaces.find(w => w.slug === where.slug) ?? null },
    customer: {
      findUnique: async ({ where }) => state.customers.find(c => c.workspaceId === where.workspaceId_email.workspaceId && c.email === where.workspaceId_email.email) ?? null,
      create: async ({ data }) => { if (failure === "customer") throw new Error("private SQL details"); if (state.customers.some(c => c.workspaceId === data.workspaceId && c.email === data.email)) throw { code: "P2002" }; const c = { id: randomUUID(), ...data }; state.customers.push(c); return c; },
    },
    conversation: {
      create: async ({ data }) => { if (failure === "conversation") throw new Error("private SQL details"); const c = { id: randomUUID(), status: "OPEN", resolvedAt: null, updatedAt: new Date(time), ...data }; state.conversations.push(c); return c; },
      findUnique: async ({ where }) => { const c = scoped(state.conversations, where.workspaceId_id); return c ? { ...c, customer: scoped(state.customers, { workspaceId: c.workspaceId, id: c.customerId }) } : null; },
      update: async ({ where, data }) => { if (failure === "activity") throw new Error("private SQL details"); const c = scoped(state.conversations, where.workspaceId_id); assert.ok(c); Object.assign(c, data); return c; },
    },
    conversationGuestAccess: {
      findUnique: async ({ where }) => state.grants.find(g => g.tokenHash === where.tokenHash) ?? null,
      create: async ({ data }) => { if (failure === "grant") throw new Error("private SQL details"); assert.ok(scoped(state.conversations, { workspaceId: data.workspaceId, id: data.conversationId })); const grant = { id: randomUUID(), revokedAt: null, ...data }; state.grants.push(grant); return grant; },
    },
    message: {
      findFirst: async ({ where }) => { assert.ok(where.workspaceId && where.conversationId && where.id); return state.messages.find(m => m.workspaceId === where.workspaceId && m.conversationId === where.conversationId && m.id === where.id) ?? null; },
      create: async ({ data }) => { if (failure === "message") throw new Error("private SQL details"); if (state.messages.some(m => m.id === data.id)) throw { code: "P2002" }; assert.equal(data.senderType, "CUSTOMER"); assert.equal(data.memberSenderId, null); const c = scoped(state.conversations, { workspaceId: data.workspaceId, id: data.conversationId }); assert.equal(c.customerId, data.customerSenderId); const m = { createdAt: new Date(time), memberSender: null, ...data }; state.messages.push(m); return m; },
      findMany: async ({ where, take, orderBy }) => {
        assert.ok(where.workspaceId && where.conversationId); assert.equal(take, 51); assert.deepEqual(orderBy, [{ createdAt: "desc" }, { id: "desc" }]);
        return state.messages.filter(m => m.workspaceId === where.workspaceId && m.conversationId === where.conversationId).filter(m => !where.OR || m.createdAt < where.OR[0].createdAt.lt || (+m.createdAt === +where.OR[1].createdAt && m.id < where.OR[1].id.lt)).toSorted((a, b) => +b.createdAt - +a.createdAt || b.id.localeCompare(a.id)).slice(0, take);
      },
    },
  };
  const db = { $transaction: async (work, options) => {
    calls++; assert.equal(options.isolationLevel, "ReadCommitted"); const previous = tail; let unlock; tail = new Promise(r => { unlock = r; }); await previous;
    const backup = structuredClone(state); try { return await work(tx); } catch (error) { state = backup; throw error; } finally { unlock(); }
  } };
  const service = createGuestService(db, { now: () => time, canStart: (slug, hash) => controls.canStart(slug, hash) });
  const startData = () => ({ name: "  Customer One  ", email: "  ONE@offline.invalid ", subject: "A question", content: "Hello from the customer", requestId: randomUUID() });
  async function started(slug = "alpha-team", override = {}) { const token = controls.issue(slug), data = { ...startData(), ...override }; await service.start(slug, token, data); return { token, data }; }
  return { service, controls, started, startData, state: () => state, calls: () => calls, fail: value => { failure = value; }, tick: delta => { time += delta; }, now: () => time };
}

test("256-bit opaque credentials are canonical and SHA-256 digests reveal no token", () => {
  const values = new Set(Array.from({ length: 100 }, () => security.issueGuestToken())); assert.equal(values.size, 100);
  for (const token of values) { assert.equal(Buffer.from(token, "base64url").length, 32); assert.match(security.hashGuestToken(token), /^[a-f0-9]{64}$/); assert.ok(!security.hashGuestToken(token).includes(token)); }
});
test("invalid/missing/noncanonical tokens fail before database access", async () => {
  const f = fixture(); for (const token of ["", "forged", "x".repeat(44), undefined]) await assert.rejects(async () => f.service.history("alpha-team", token), GuestDenied);
  assert.equal(f.calls(), 0);
});
test("atomic creation stores only a token hash and exact CUSTOMER attribution", async () => {
  const f = fixture(), { token } = await f.started(), s = f.state();
  assert.equal(s.customers[0].name, "Customer One"); assert.equal(s.customers[0].email, "one@offline.invalid");
  assert.equal(+s.grants[0].expiresAt - +s.grants[0].createdAt, GUEST_LIFETIME_MS); assert.equal(s.grants[0].tokenHash, security.hashGuestToken(token));
  assert.equal(s.messages[0].customerSenderId, s.customers[0].id); assert.equal(s.messages[0].memberSenderId, null); assert.ok(!JSON.stringify(s).includes(token));
});
for (const stage of ["customer", "conversation", "grant", "message"]) test(`creation rolls back every record on ${stage} failure`, async () => {
  const f = fixture(); f.fail(stage); await assert.rejects(f.started()); for (const key of ["customers", "conversations", "grants", "messages"]) assert.equal(f.state()[key].length, 0);
});
test("a browser-chosen valid-shaped token has no pending issuance authorization", async () => {
  const f = fixture(); await assert.rejects(f.service.start("alpha-team", security.issueGuestToken(), f.startData()), GuestDenied); assert.equal(f.state().customers.length, 0);
});
test("parallel initial retries create one customer, conversation, grant and message", async () => {
  const f = fixture(), token = f.controls.issue("alpha-team"), data = f.startData(); await Promise.all([f.service.start("alpha-team", token, data), f.service.start("alpha-team", token, data)]);
  for (const key of ["customers", "conversations", "grants", "messages"]) assert.equal(f.state()[key].length, 1);
  await assert.rejects(f.service.start("alpha-team", token, { ...data, content: "changed" }), GuestInvalid);
});
test("refresh/resume retains only that conversation and derives accurate sender names", async () => {
  const f = fixture(), { token } = await f.started(); f.state().messages.push({ id: randomUUID(), workspaceId: A, conversationId: f.state().conversations[0].id, senderType: "AGENT", customerSenderId: null, memberSenderId: randomUUID(), memberSender: { user: { name: "Agent Mira" } }, content: "An agent reply", createdAt: new Date(CLOCK + 1) });
  const first = await f.service.history("alpha-team", token), refreshed = await f.service.history("alpha-team", token); assert.deepEqual(refreshed, first); assert.equal(first.messages[0].senderName, "Customer One"); assert.equal(first.messages[1].senderName, "Agent Mira"); assert.equal(first.messages[1].senderType, "AGENT"); assert.ok(!JSON.stringify(first).includes("tokenHash"));
});
for (const mode of ["expiry", "revocation", "future-created", "overlong-lifetime", "invalid-date"]) test(`deny ${mode} for reads, replies and initial retry`, async () => {
  const f = fixture(), { token, data } = await f.started(), grant = f.state().grants[0];
  if (mode === "expiry") f.tick(GUEST_LIFETIME_MS); if (mode === "revocation") grant.revokedAt = new Date(CLOCK); if (mode === "future-created") grant.createdAt = new Date(CLOCK + 1000); if (mode === "overlong-lifetime") grant.expiresAt = new Date(CLOCK + GUEST_LIFETIME_MS + 1); if (mode === "invalid-date") grant.expiresAt = new Date(NaN);
  await assert.rejects(f.service.history("alpha-team", token), GuestDenied); await assert.rejects(f.service.reply("alpha-team", token, { content: "Denied", requestId: randomUUID() }), GuestDenied); await assert.rejects(f.service.start("alpha-team", token, data), GuestDenied); assert.equal(f.state().messages.length, 1);
});
test("cross-workspace reads/writes and inconsistent customer binding fail closed", async () => {
  const f = fixture(), { token } = await f.started(); await assert.rejects(f.service.history("beta-team", token), GuestDenied); await assert.rejects(f.service.reply("beta-team", token, { content: "attack", requestId: randomUUID() }), GuestDenied);
  f.state().grants[0].customerId = randomUUID(); await assert.rejects(f.service.history("alpha-team", token), GuestDenied);
});
test("another customer cannot reach messages using their email, IDs or token", async () => {
  const f = fixture(), one = await f.started(), two = await f.started("alpha-team", { email: "two@offline.invalid", name: "Other Customer" });
  assert.equal((await f.service.history("alpha-team", two.token)).messages.length, 1);
  await assert.rejects(f.service.reply("alpha-team", two.token, { requestId: one.data.requestId, content: one.data.content }), GuestInvalid);
  assert.equal(f.state().messages.length, 2); assert.equal((await f.service.history("alpha-team", one.token)).messages[0].content, one.data.content);
});
test("existing email collisions never reuse or mutate another customer", async () => {
  const f = fixture(), one = await f.started(); await assert.rejects(f.started("alpha-team", { name: "Impersonator" }), GuestInvalid);
  assert.equal(f.state().customers.length, 1); assert.equal(f.state().grants.length, 1); assert.equal((await f.service.history("alpha-team", one.token)).customerName, "Customer One");
});
test("independent sibling grants survive another grant's revocation", async () => {
  const f=fixture(),{token}=await f.started(), sibling=security.issueGuestToken(); f.state().grants.push({...f.state().grants[0],id:randomUUID(),tokenHash:security.hashGuestToken(sibling)}); f.state().grants[0].revokedAt=new Date(CLOCK);
  await assert.rejects(f.service.history("alpha-team",token),GuestDenied); assert.equal((await f.service.history("alpha-team",sibling)).messages.length,1);
});
test("persisted creation retries remain safe after the pending nonce expires",async()=>{
  const f=fixture(),{token,data}=await f.started(); f.tick(600001); await f.service.start("alpha-team",token,data); assert.equal(f.state().messages.length,1);
});
test("parallel reply retries append once and never acknowledge different content", async () => {
  const f = fixture(), { token } = await f.started(), input = { content: "Follow up", requestId: randomUUID() };
  await Promise.all([f.service.reply("alpha-team", token, input), f.service.reply("alpha-team", token, input)]); assert.equal(f.state().messages.length, 2);
  await assert.rejects(f.service.reply("alpha-team", token, { ...input, content: "different" }), GuestInvalid);
});
test("activity failure rolls back the message; resolved follow-up reopens atomically", async () => {
  const f = fixture(), { token } = await f.started(); f.fail("activity"); await assert.rejects(f.service.reply("alpha-team", token, { content: "retry", requestId: randomUUID() })); assert.equal(f.state().messages.length, 1);
  f.fail(undefined); f.state().conversations[0].status = "RESOLVED"; f.state().conversations[0].resolvedAt = new Date(CLOCK); await f.service.reply("alpha-team", token, { content: "Another question", requestId: randomUUID() }); assert.equal(f.state().conversations[0].status, "OPEN"); assert.equal(f.state().conversations[0].resolvedAt, null);
});
test("unknown sender/tenant IDs, oversized, blank and non-text content are rejected", async () => {
  const f = fixture(), { token } = await f.started(); for (const extra of [{ senderType: "AGENT" }, { memberSenderId: randomUUID() }, { customerSenderId: randomUUID() }, { workspaceId: B }, { conversationId: randomUUID() }, { role: "OWNER" }]) await assert.rejects(async () => f.service.reply("alpha-team", token, { content: "attack", requestId: randomUUID(), ...extra }), GuestInvalid);
  for (const content of [" ", "x".repeat(5001), "bad\0text", { value: "forged" }]) await assert.rejects(async () => f.service.reply("alpha-team", token, { content, requestId: randomUUID() }), GuestInvalid);
});
test("newest 50 messages remain chronological with bounded older-page traversal", async () => {
  const f = fixture(), { token } = await f.started(), c = f.state().conversations[0];
  for (let i = 1; i <= 55; i++) f.state().messages.push({ id: randomUUID(), workspaceId: A, conversationId: c.id, senderType: "CUSTOMER", customerSenderId: c.customerId, memberSenderId: null, memberSender: null, content: `message ${i}`, createdAt: new Date(CLOCK + i) });
  const latest = await f.service.history("alpha-team", token); assert.equal(latest.messages.length, 50); assert.equal(latest.messages.at(-1).content, "message 55"); assert.ok(latest.older);
  assert.equal((await f.service.history("alpha-team", token, latest.older)).messages.length, 6); await assert.rejects(async () => f.service.history("alpha-team", token, "bad-cursor"), GuestInvalid);
});
test("nonce scope/expiry, bounded capacity and failed-attempt rate limits fail closed", () => {
  const f = fixture(), token = f.controls.issue("alpha-team"), hash = security.hashGuestToken(token); assert.ok(f.controls.canStart("alpha-team", hash)); assert.ok(!f.controls.canStart("beta-team", hash)); f.tick(600000); assert.ok(!f.controls.canStart("alpha-team", hash));
  const controls = security.createGuestControls(() => 0); for (let i = 0; i < 1000; i++) controls.issue("alpha-team"); assert.throws(() => controls.issue("alpha-team"), GuestLimited);
  for (let i = 0; i < 10; i++) controls.attempt("start"); assert.throws(() => controls.attempt("start"), GuestLimited);
});
function request(op, { method = "POST", token, body = {}, origin = "http://localhost:3000", query = "" } = {}) {
  return new Request(`http://localhost:3000/chat/alpha-team/${op}${query}`, { method, headers: { Origin: origin, "Sec-Fetch-Site": "same-origin", ...(method === "POST" ? { "Content-Type": "application/json" } : {}), ...(token ? { Cookie: `hp_guest_alpha-team=${token}` } : {}) }, ...(method === "POST" ? { body: JSON.stringify(body) } : {}) });
}
test("protocol issues only HttpOnly cookie credentials, starts and resumes after refresh", async () => {
  const f = fixture(), protocol = createGuestProtocol(f.service, f.controls, "http://localhost:3000", f.now);
  const issued = await protocol(request("session"), "alpha-team", "session"), cookie = issued.headers.get("set-cookie"), token = cookie.match(/^[^=]+=([^;]+)/)[1];
  assert.match(cookie, /HttpOnly; SameSite=Strict/); assert.match(cookie, /Path=\/chat\/alpha-team/); assert.ok(!(await issued.text()).includes(token));
  const started = await protocol(request("start", { token, body: f.startData() }), "alpha-team", "start"); assert.equal(started.status, 200); assert.match(started.headers.get("set-cookie"), /Max-Age=604800/);
  const resumed = await protocol(request("session", { token }), "alpha-team", "session"); assert.equal((await resumed.json()).resumed, true); assert.equal(resumed.headers.get("set-cookie"), null);
  const history = await protocol(request("messages", { token, method: "GET" }), "alpha-team", "messages"); assert.equal(history.status, 200); assert.equal((await history.json()).messages[0].senderType, "CUSTOMER");
});
test("origin, CSRF, unknown query fields and missing cookies reject before service access", async () => {
  const f = fixture(), protocol = createGuestProtocol(f.service, f.controls, "http://localhost:3000", f.now);
  for (const options of [{ origin: "https://evil.invalid" }, { query: "?token=forged" }, {}]) { const response = await protocol(request("start", options), "alpha-team", "start"); assert.ok([400, 403].includes(response.status)); }
  assert.equal(f.calls(), 0);
});
test("payload byte bounds reject declared and streamed oversize bodies", async () => {
  await assert.rejects(boundedJson(new Request("http://localhost", { method: "POST", headers: { "Content-Length": "20000" }, body: "{}" })), GuestInvalid);
  await assert.rejects(boundedJson(new Request("http://localhost", { method: "POST", body: JSON.stringify({ content: "x".repeat(17000) }) })), GuestInvalid);
});
test("duplicate cookies and cross-site history reads reject without touching storage",async()=>{
  const f=fixture(),protocol=createGuestProtocol(f.service,f.controls,"http://localhost:3000",f.now),token=security.issueGuestToken();
  const duplicate=request("messages",{token,method:"GET"});duplicate.headers.set("cookie",`hp_guest_alpha-team=${token}; hp_guest_alpha-team=${token}`);
  assert.equal((await protocol(duplicate,"alpha-team","messages")).status,403);
  const crossSite=request("messages",{token,method:"GET"});crossSite.headers.set("sec-fetch-site","cross-site");
  assert.equal((await protocol(crossSite,"alpha-team","messages")).status,403);assert.equal(f.calls(),0);
});
test("failed origins consume development abuse budgets and return Retry-After",async()=>{
  const f=fixture(),protocol=createGuestProtocol(f.service,f.controls,"http://localhost:3000",f.now);
  for(let i=0;i<10;i++)assert.equal((await protocol(request("start",{origin:"https://evil.invalid"}),"alpha-team","start")).status,403);
  const blocked=await protocol(request("start",{origin:"https://evil.invalid"}),"alpha-team","start");assert.equal(blocked.status,429);assert.equal(blocked.headers.get("retry-after"),"60");assert.equal(f.calls(),0);
});
test("a storage outage never replaces an existing session credential",async()=>{
  const token=security.issueGuestToken(),controls=security.createGuestControls(()=>CLOCK),protocol=createGuestProtocol({history:async()=>{throw new Error("private database outage");}},controls,"http://localhost:3000",()=>CLOCK);
  const response=await protocol(request("session",{token}),"alpha-team","session");assert.equal(response.status,503);assert.equal(response.headers.get("set-cookie"),null);assert.ok(!(await response.text()).includes("private database"));
});
test("unknown workspace and sibling-customer corruption never return history",async()=>{
  const f=fixture(),{token}=await f.started();await assert.rejects(f.service.history("missing-team",token),GuestDenied);
  f.state().customers[0].workspaceId=B;await assert.rejects(f.service.history("alpha-team",token),GuestDenied);
});
test("Secure is mandatory for HTTPS cookie issuance and public origins are refused", () => {
  const token = security.issueGuestToken(); assert.match(guestCookie("alpha-team", token, 10, true), /; Secure$/);
  assert.throws(() => createGuestProtocol({}, security.createGuestControls(), "https://public.invalid"), GuestDenied);
});
test("protocol never exposes raw storage failures, credentials or SQL data", async () => {
  const f = fixture(), protocol = createGuestProtocol(f.service, f.controls, "http://localhost:3000", f.now), token = f.controls.issue("alpha-team"); f.fail("customer");
  const result = await protocol(request("start", { token, body: f.startData() }), "alpha-team", "start"); assert.equal(result.status, 503); const text = await result.text(); assert.ok(!text.includes("private SQL")); assert.ok(!text.includes(token));
});
test("all actual HTTP route methods stay disabled without reading params, credentials or database", async () => {
  for (const environment of [{ NODE_ENV: "development" }, { NODE_ENV: "production" }, { NODE_ENV: "development", VERCEL_ENV: "preview", ENABLE_GUEST_CHAT: "true" }]) assert.equal(guestChatEnabled(environment), false);
  for (const method of ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "HEAD"]) {
    const response = await route[method](new Request("http://localhost/chat/alpha-team/start", { method }), { get params() { assert.fail("disabled route read params"); } }); assert.equal(response.status, 503); assert.equal(response.headers.get("cache-control"), "no-store"); assert.equal(response.headers.get("set-cookie"), null);
  }
});
