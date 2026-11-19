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
for (const path of ["lib/auth-validation.ts", "lib/server/auth/configuration.ts", "lib/server/auth/options.ts", "lib/server/auth/policy.ts", "lib/server/auth/session-policy.ts", "lib/server/auth/rate-limit.ts", "lib/server/auth/request-policy.ts", "lib/server/workspaces/service.ts"]) {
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
