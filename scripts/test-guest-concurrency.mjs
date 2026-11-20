import assert from "node:assert/strict";
import { test } from "node:test";
import { randomUUID } from "node:crypto";
import { load } from "./test-guest-chat.mjs";

const { createGuestService } = await load("lib/server/guest-chat/service");
const { issueGuestToken, hashGuestToken, GuestDenied, GUEST_LIFETIME_MS } = await load("lib/server/guest-chat/security");
const A = "11111111-1111-4111-8111-111111111111", B = "22222222-2222-4222-8222-222222222222";
function latch() { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; }
const flush = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };

// Deterministic ReadCommitted/transaction-lock model, NOT a PostgreSQL emulator.
// Each transaction has staged writes; locks release only after commit/rollback.
// Unlike the old fixture, unrelated transactions genuinely progress in parallel.
function concurrentFixture() {
  let time = Date.parse("2026-11-20T00:00:00Z"), canStart = async () => true, beforeMessage = async () => {};
  const state = { customers: [], conversations: [], grants: [], messages: [] };
  const owners = new Map(), queues = new Map(), events = [];
  let failLock = false;
  async function transaction(work, options) {
    assert.equal(options.isolationLevel, "ReadCommitted");
    const held = new Set(), writes = [], owner = Symbol();
    const rows = table => [...state[table], ...writes.filter(w => w.table === table).map(w => w.row)];
    const insert = (table, data) => {
      const row = { id: randomUUID(), ...data }; writes.push({ table, row }); return structuredClone(row);
    };
    async function lock(key) {
      if (held.has(key)) return;
      if (owners.has(key)) {
        events.push({ type: "waiting", key });
        const wait = latch(); if (!queues.has(key)) queues.set(key, []);
        queues.get(key).push(wait.resolve); await wait.promise;
      } else owners.set(key, owner);
      held.add(key); events.push({ type: "locked", key });
    }
    const tx = {
      $queryRaw: async (strings, ...values) => {
        const sql = strings.join("?");
        if (sql.includes("pg_advisory_xact_lock")) {
          assert.equal(sql, 'SELECT 1 AS "locked" FROM pg_advisory_xact_lock(hashtextextended(?, 0))');
          assert.match(values[0], /^[a-f0-9]{64}$/);
          if (failLock) throw Error("OFFLINE_LOCK_FAILURE");
          await lock(values[0]); return [{ locked: 1 }];
        }
        assert.ok(sql.includes('FROM "Conversation"') && sql.includes("FOR UPDATE"), "No guest row lock or unreviewed SQL allowed");
        await lock(`conversation:${values[0]}:${values[1]}`);
        return rows("conversations").filter(c => c.workspaceId === values[0] && c.id === values[1]).map(c => ({ id: c.id }));
      },
      workspace: { findUnique: async ({ where }) => ({ "alpha-team": { id: A, name: "Alpha" }, "beta-team": { id: B, name: "Beta" } })[where.slug] ?? null },
      customer: {
        findUnique: async ({ where }) => rows("customers").find(c => c.workspaceId === where.workspaceId_email.workspaceId && c.email === where.workspaceId_email.email) ?? null,
        create: async ({ data }) => insert("customers", data),
      },
      conversationGuestAccess: {
        findUnique: async ({ where }) => {
          assert.ok(held.has(where.tokenHash), "Grant read must follow credential-lock acquisition");
          events.push({ type: "grant-read", key: where.tokenHash });
          return structuredClone(rows("grants").find(g => g.tokenHash === where.tokenHash) ?? null);
        },
        create: async ({ data }) => { assert.ok(held.has(data.tokenHash)); return insert("grants", { revokedAt: null, ...data }); },
        update: async () => assert.fail("Runtime must never UPDATE ConversationGuestAccess"),
      },
      conversation: {
        create: async ({ data }) => insert("conversations", { status: "OPEN", ...data }),
        findUnique: async ({ where }) => {
          const c = rows("conversations").find(c => c.id === where.workspaceId_id.id && c.workspaceId === where.workspaceId_id.workspaceId);
          return c ? { ...c, customer: rows("customers").find(customer => customer.id === c.customerId && customer.workspaceId === c.workspaceId) } : null;
        },
        update: async ({ where, data }) => { writes.push({ update: () => Object.assign(state.conversations.find(c => c.id === where.workspaceId_id.id), data) }); },
      },
      message: {
        create: async ({ data }) => { await beforeMessage(); return insert("messages", { createdAt: new Date(time), ...data }); },
        findFirst: async ({ where }) => rows("messages").find(m => m.workspaceId === where.workspaceId && m.conversationId === where.conversationId && m.id === where.id) ?? null,
        findMany: async ({ where }) => rows("messages").filter(m => m.workspaceId === where.workspaceId && m.conversationId === where.conversationId).toSorted((a,b) => +b.createdAt - +a.createdAt),
      },
      // Test-only owner capability; the runtime service never receives this API.
      revoke: digest => writes.push({ update: () => { state.grants.find(g => g.tokenHash === digest).revokedAt = new Date(time); } }),
    };
    try {
      const result = await work(tx);
      for (const write of writes) { if (write.update) write.update(); else state[write.table].push(write.row); }
      return result;
    } finally {
      for (const key of held) {
        const next = queues.get(key)?.shift();
        if (next) next(); else { owners.delete(key); queues.delete(key); }
      }
    }
  }
  const db = { $transaction: transaction }, options = { isolationLevel: "ReadCommitted" };
  const dependencies = { now: () => time, canStart: (...args) => canStart(...args) };
  const service = createGuestService(db, dependencies), second = createGuestService(db, dependencies);
  const data = email => ({ name: "Offline Customer", email, subject: "Offline test", content: "Synthetic message", requestId: randomUUID() });
  async function started() { const token = issueGuestToken(), input = data("one@offline.invalid"); await service.start("alpha-team", token, input); return { token, input }; }
  async function ownerLock(token, beforeCommit, revoking) {
    const digest = hashGuestToken(token);
    await transaction(async tx => {
      await tx.$queryRaw`SELECT 1 AS "locked" FROM pg_advisory_xact_lock(hashtextextended(${digest}, 0))`;
      if (revoking) tx.revoke(digest); await beforeCommit();
    }, options);
  }
  return { service, second, state, events, data, started, owners,
    revoke: (token, pause = async () => {}) => ownerLock(token, pause, true),
    hold: (token, pause) => ownerLock(token, pause, false),
    message: fn => { beforeMessage = fn; },
    pending: fn => { canStart = fn; }, failLock: () => { failLock = true; }, tick: ms => { time += ms; } };
}

test("credential locks serialize concurrent issuance/retry while unrelated credentials progress", async () => {
  const f = concurrentFixture(), token = issueGuestToken(), input = f.data("one@offline.invalid"), entered = latch(), release = latch();
  f.pending(async (_slug, hash) => { if (hash === hashGuestToken(token)) { entered.resolve(); await release.promise; } return true; });
  const first = f.service.start("alpha-team", token, input); await entered.promise;
  const retry = f.second.start("alpha-team", token, input); await flush();
  assert.ok(f.events.some(e => e.type === "waiting" && e.key === hashGuestToken(token)));
  assert.equal(f.events.filter(e => e.type === "grant-read" && e.key === hashGuestToken(token)).length, 1);
  await f.second.start("beta-team", issueGuestToken(), f.data("other@offline.invalid"));
  assert.equal(f.state.grants.length, 1); // unrelated tenant committed while first issuance is paused
  release.resolve(); await Promise.all([first, retry]);
  for (const table of Object.values(f.state)) assert.equal(table.length, 2);
  assert.equal(f.owners.size, 0);
});

test("rollback releases the credential lock and a waiting retry creates exactly once", async () => {
  const f = concurrentFixture(), token = issueGuestToken(), input = f.data("retry@offline.invalid"), entered = latch(), release = latch(); let attempts = 0;
  f.pending(async () => { if (++attempts === 1) { entered.resolve(); await release.promise; throw Error("OFFLINE_ROLLBACK"); } return true; });
  const first = f.service.start("alpha-team", token, input), rejected = assert.rejects(first, /OFFLINE_ROLLBACK/); await entered.promise;
  const retry = f.second.start("alpha-team", token, input); await flush(); release.resolve(); await rejected; await retry;
  for (const table of Object.values(f.state)) assert.equal(table.length, 1);
  assert.equal(f.owners.size, 0);
});

for (const operation of ["history", "reply", "start"]) test(`committed revocation defeats a waiting ${operation} using a fresh post-lock read`, async () => {
  const f = concurrentFixture(), { token, input } = await f.started(), entered = latch(), release = latch();
  const revocation = f.revoke(token, async () => { entered.resolve(); await release.promise; }); await entered.promise;
  const access = operation === "history" ? f.service.history("alpha-team", token) : operation === "start" ? f.service.start("alpha-team", token, input) : f.service.reply("alpha-team", token, { content: "Denied", requestId: randomUUID() });
  const denied = assert.rejects(access, GuestDenied); await flush();
  assert.ok(f.events.some(e => e.type === "waiting")); release.resolve(); await revocation; await denied;
  assert.equal(f.state.messages.length, 1); assert.equal(f.owners.size, 0);
});

test("revocation waits for in-flight issuance; later access fails without additional records", async () => {
  const f = concurrentFixture(), token = issueGuestToken(), input = f.data("one@offline.invalid"), entered = latch(), release = latch();
  f.pending(async () => { entered.resolve(); await release.promise; return true; });
  const creation = f.service.start("alpha-team", token, input); await entered.promise;
  let revoked = false; const revocation = f.revoke(token).then(() => { revoked = true; }); await flush(); assert.equal(revoked, false);
  release.resolve(); await creation; await revocation;
  await assert.rejects(f.service.history("alpha-team", token), GuestDenied);
  assert.equal(f.state.grants.length, 1); assert.equal(f.state.messages.length, 1);
});

test("waiting cross-tenant access cannot authorize a credential after issuance commits", async () => {
  const f = concurrentFixture(), token = issueGuestToken(), entered = latch(), release = latch();
  f.pending(async () => { entered.resolve(); await release.promise; return true; });
  const creation = f.service.start("alpha-team", token, f.data("one@offline.invalid")); await entered.promise;
  const denied = assert.rejects(f.second.history("beta-team", token), GuestDenied); await flush(); release.resolve(); await creation; await denied;
  assert.equal(f.state.messages.length, 1);
});

test("revocation waits until an authorized in-flight reply commits, then denies subsequent replies", async () => {
  const f = concurrentFixture(), { token } = await f.started(), entered = latch(), release = latch();
  f.message(async () => { entered.resolve(); await release.promise; });
  const reply = f.service.reply("alpha-team", token, { content: "Authorized before revocation", requestId: randomUUID() }); await entered.promise;
  let revoked = false; const revocation = f.revoke(token).then(() => { revoked = true; }); await flush();
  assert.equal(revoked, false); assert.equal(f.state.messages.length, 1);
  release.resolve(); await reply; await revocation;
  await assert.rejects(f.service.reply("alpha-team", token, { content: "Denied", requestId: randomUUID() }), GuestDenied);
  assert.equal(f.state.messages.length, 2); assert.equal(f.owners.size, 0);
});

test("expiry is checked after a lock wait; lock failure denies before grant access", async () => {
  const f = concurrentFixture(), { token } = await f.started(), entered = latch(), release = latch();
  // Owner holds the same lock without changing the grant, then time advances.
  const owner = f.hold(token, async () => { entered.resolve(); await release.promise; }); await entered.promise;
  const denied = assert.rejects(f.service.history("alpha-team", token), GuestDenied); await flush(); f.tick(GUEST_LIFETIME_MS); release.resolve(); await owner; await denied;
  const before = f.events.filter(e => e.type === "grant-read").length; f.failLock();
  await assert.rejects(f.service.history("alpha-team", token), /OFFLINE_LOCK_FAILURE/);
  assert.equal(f.events.filter(e => e.type === "grant-read").length, before); assert.equal(f.owners.size, 0);
});
