import assert from "node:assert/strict";
import { randomBytes, randomUUID, createHash } from "node:crypto";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import ts from "typescript";
import { getAuthTables } from "better-auth/db";
import { initGetIdField } from "@better-auth/core/db/adapter";
import { ROOT } from "./guard.mjs";
import { expectConstraintRejection, IntegrationFailure, restrictDeleteExpectation } from "./constraint-assertions.mjs";

const TABLES = ["User", "Session", "Account", "Verification", "Workspace", "WorkspaceMember", "Customer", "Conversation", "Message"];
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function actualAuthOptions() {
  // Compile only the inert, real schema options. Never create betterAuth(), cookies, or sessions.
  const source = readFileSync(resolve(ROOT, "lib/server/auth/schema-options.ts"), "utf8");
  const output = resolve(ROOT, "artifacts/migration-test/auth-options.mjs");
  mkdirSync(resolve(ROOT, "artifacts/migration-test"), { recursive: true });
  writeFileSync(output, ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText);
  return (await import(pathToFileURL(output).href)).betterAuthSchemaOptions;
}

/** Called only AFTER the verified runner applied the pinned migration inside its rollback transaction. */
export async function runIntegrationScenarios(client, reviewedSql) {
  let sequence = 0;
  let passed = 0;
  let activeScenario = "fixture setup";
  let subtest = 0;
  const future = new Date(Date.now() + 3600000);
  const suffix = randomUUID().replaceAll("-", "").slice(0, 12);
  const token = () => randomBytes(32).toString("hex");
  function quote(name) { assert.match(name, /^[A-Za-z][A-Za-z0-9]*$/); return `"${name}"`; }
  async function insert(table, data) {
    assert.ok(TABLES.includes(table));
    const keys = Object.keys(data);
    try {
      return (await client.query(`INSERT INTO ${quote(table)} (${keys.map(quote).join(",")}) VALUES (${keys.map((_, index) => `$${index + 1}`).join(",")}) RETURNING *`, Object.values(data))).rows[0];
    } catch (error) {
      throw new IntegrationFailure(`${activeScenario} / fixture INSERT ${table}`, "valid fixture insertion succeeds", "FIXTURE_INSERT_FAILED", error, undefined, { stage: "fixture creation", operation: "INSERT" });
    }
  }
  async function rejects(text, values, code, constraint, label) {
    const savepoint = `hp_reject_${++sequence}`;
    await expectConstraintRejection(client, { label: `${activeScenario} / ${label ?? `constraint rejection ${++subtest}`}`, savepoint, text, values, code, constraint });
  }
  async function scenario(label, work) {
    activeScenario = label;
    subtest = 0;
    const savepoint = `hp_scenario_${++sequence}`;
    let statementStage = "scenario savepoint creation";
    try {
      await client.query(`SAVEPOINT ${savepoint}`);
      statementStage = "scenario assertions";
      await work();
      statementStage = "scenario rollback";
      await client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);
      statementStage = "scenario savepoint release";
      await client.query(`RELEASE SAVEPOINT ${savepoint}`);
      passed++;
      console.log(`PASS ${label}`);
    } catch (error) {
      if (error instanceof IntegrationFailure) throw error;
      throw new IntegrationFailure(`${label} / ${statementStage}`, "scenario assertions and savepoint cleanup succeed", error?.code === "ERR_ASSERTION" ? "ASSERTION_FAILED" : "UNEXPECTED_ERROR", error, undefined, { stage: statementStage });
    }
  }

  // Fictional test records only, inside the outer transaction. No application auth session is used.
  const userA = await insert("User", { name: "Test A", email: `a-${suffix}@helppilot-tests.invalid` });
  const userB = await insert("User", { name: "Test B", email: `b-${suffix}@helppilot-tests.invalid` });
  const workspaceA = await insert("Workspace", { name: "Test A", slug: `test-a-${suffix}` });
  const workspaceB = await insert("Workspace", { name: "Test B", slug: `test-b-${suffix}` });
  const memberA = await insert("WorkspaceMember", { workspaceId: workspaceA.id, userId: userA.id, role: "OWNER" });
  const memberB = await insert("WorkspaceMember", { workspaceId: workspaceB.id, userId: userB.id, role: "OWNER" });
  const customerA = await insert("Customer", { workspaceId: workspaceA.id, name: "Test Customer A", email: "shared@helppilot-tests.invalid" });
  const customerOther = await insert("Customer", { workspaceId: workspaceA.id, name: "Other A", email: "other@helppilot-tests.invalid" });
  const customerB = await insert("Customer", { workspaceId: workspaceB.id, name: "Test Customer B", email: customerA.email });
  const conversationA = await insert("Conversation", { workspaceId: workspaceA.id, customerId: customerA.id, assignedMemberId: memberA.id, subject: "Test A" });
  const conversationB = await insert("Conversation", { workspaceId: workspaceB.id, customerId: customerB.id, assignedMemberId: memberB.id, subject: "Test B" });
  const customerMessage = await insert("Message", { workspaceId: workspaceA.id, conversationId: conversationA.id, senderType: "CUSTOMER", customerSenderId: customerA.id, content: "A customer question" });
  const agentMessage = await insert("Message", { workspaceId: workspaceA.id, conversationId: conversationA.id, senderType: "AGENT", memberSenderId: memberA.id, content: "A test reply" });
  const systemMessage = await insert("Message", { workspaceId: workspaceA.id, conversationId: conversationA.id, senderType: "SYSTEM", content: "A test event" });
  const session = await insert("Session", { userId: userA.id, token: token(), expiresAt: future });
  const account = await insert("Account", { userId: userA.id, accountId: userA.id, providerId: "offline-test" });
  const verification = await insert("Verification", { identifier: "offline-test", value: token(), expiresAt: future });

  await scenario("all nine tables accept native UUID defaults and expected null/default fields", async () => {
    for (const row of [userA, session, account, verification, workspaceA, memberA, customerA, conversationA, customerMessage]) {
      assert.match(row.id, uuid);
      assert.ok(row.createdAt instanceof Date && Number.isFinite(row.createdAt.valueOf()));
    }
    assert.equal(userA.emailVerified, false);
    assert.equal(conversationA.status, "OPEN");
    assert.equal(conversationA.priority, "NORMAL");
    assert.equal(conversationA.resolvedAt, null);
    assert.equal(customerMessage.memberSenderId, null);
    assert.equal(agentMessage.customerSenderId, null);
    assert.equal(systemMessage.memberSenderId, null);
    assert.equal(systemMessage.customerSenderId, null);
    assert.equal(session.userId, userA.id);
    assert.equal(account.userId, userA.id);
    const member = await insert("WorkspaceMember", { workspaceId: workspaceA.id, userId: userB.id });
    assert.equal(member.role, "AGENT");
  });

  await scenario("Better Auth UUID strategy and deterministic verification IDs fit PostgreSQL", async () => {
    const options = await actualAuthOptions();
    assert.equal(options.advanced.database.generateId, "uuid");
    const idField = initGetIdField({ schema: getAuthTables(options), options, supportsUUIDs: true });
    for (const model of ["user", "session", "account", "verification"]) {
      assert.equal(idField({ customModelName: model }).defaultValue, undefined);
    }
    const { encodeDeterministicId } = await import(new URL("./get-id-field.mjs", import.meta.resolve("@better-auth/core/db/adapter")).href);
    const id = encodeDeterministicId(createHash("sha256").update("isolated-test-replay-marker").digest(), options, { adapter: {}, model: "verification" });
    assert.match(id, uuid);
    assert.equal(idField({ customModelName: "verification", forceAllowId: true }).transform.input(id), id);
    await insert("Verification", { id, identifier: "single-use-test", value: token(), expiresAt: future });
    await rejects('INSERT INTO "Verification" ("id","identifier","value","expiresAt") VALUES ($1,$2,$3,$4)', [id, "single-use-test", token(), future], "23505", "Verification_pkey");
  });

  await scenario("foreign keys reject missing workspace and auth-user references", async () => {
    await rejects('INSERT INTO "Customer" ("workspaceId","name","email") VALUES ($1,$2,$3)', [randomUUID(), "Missing", "missing@helppilot-tests.invalid"], "23503", "Customer_workspaceId_fkey");
    await rejects('INSERT INTO "Session" ("userId","token","expiresAt") VALUES ($1,$2,$3)', [randomUUID(), token(), future], "23503", "Session_userId_fkey");
    await rejects('INSERT INTO "Account" ("userId","accountId","providerId") VALUES ($1,$2,$3)', [randomUUID(), randomUUID(), "offline-test"], "23503", "Account_userId_fkey");
    await rejects('INSERT INTO "WorkspaceMember" ("workspaceId","userId") VALUES ($1,$2)', [workspaceA.id, randomUUID()], "23503", "WorkspaceMember_userId_fkey");
  });

  await scenario("cross-workspace customer links and agent assignments are rejected", async () => {
    // Do not use conversationA: its customer message references the triple key.
    // Updating that parent key can hit Message's ON UPDATE RESTRICT before
    // Conversation's outbound customer FK (23001 on PostgreSQL 18).
    // This fixture has no dependent messages and is rolled back with this scenario.
    const probe = await insert("Conversation", { workspaceId: workspaceA.id, customerId: customerA.id, assignedMemberId: memberA.id, subject: "Tenant consistency probe" });
    await rejects('UPDATE "Conversation" SET "customerId"=$1 WHERE "id"=$2', [customerB.id, probe.id], "23503", "Conversation_workspaceId_customerId_fkey", "customer from workspace B assigned to conversation A");
    await rejects('UPDATE "Conversation" SET "assignedMemberId"=$1 WHERE "id"=$2', [memberB.id, probe.id], "23503", "Conversation_workspaceId_assignedMemberId_fkey", "member from workspace B assigned to conversation A");
  });

  await scenario("cross-workspace conversations and message senders are rejected", async () => {
    await rejects('INSERT INTO "Message" ("workspaceId","conversationId","senderType","content") VALUES ($1,$2,\'SYSTEM\',$3)', [workspaceA.id, conversationB.id, "Wrong tenant"], "23503", "Message_workspaceId_conversationId_fkey");
    await rejects('INSERT INTO "Message" ("workspaceId","conversationId","senderType","memberSenderId","content") VALUES ($1,$2,\'AGENT\',$3,$4)', [workspaceA.id, conversationA.id, memberB.id, "Wrong agent"], "23503", "Message_workspaceId_memberSenderId_fkey");
    await rejects('INSERT INTO "Message" ("workspaceId","conversationId","senderType","customerSenderId","content") VALUES ($1,$2,\'CUSTOMER\',$3,$4)', [workspaceA.id, conversationA.id, customerB.id, "Wrong customer"], "23503");
  });

  await scenario("CUSTOMER attribution is bound to the exact customer, not just the workspace", async () => {
    await rejects('INSERT INTO "Message" ("workspaceId","conversationId","senderType","customerSenderId","content") VALUES ($1,$2,\'CUSTOMER\',$3,$4)', [workspaceA.id, conversationA.id, customerOther.id, "Wrong A customer"], "23503", "Message_workspaceId_conversationId_customerSenderId_fkey");
  });

  await scenario("sender CHECK rejects missing, extra, and ambiguous references", async () => {
    for (const [type, customer, member] of [["CUSTOMER", null, null], ["AGENT", null, null], ["SYSTEM", customerA.id, null], ["SYSTEM", null, memberA.id], ["CUSTOMER", customerA.id, memberA.id], ["AGENT", customerA.id, memberA.id]]) {
      await rejects('INSERT INTO "Message" ("workspaceId","conversationId","senderType","customerSenderId","memberSenderId","content") VALUES ($1,$2,$3,$4,$5,$6)', [workspaceA.id, conversationA.id, type, customer, member, "Sender test"], "23514", "Message_sender_consistent");
    }
  });

  await scenario("content, canonical slug/email, and resolvedAt constraints reject invalid values", async () => {
    for (const content of ["", " \t\r\n ", "x".repeat(5001)]) {
      await rejects('INSERT INTO "Message" ("workspaceId","conversationId","senderType","content") VALUES ($1,$2,\'SYSTEM\',$3)', [workspaceA.id, conversationA.id, content], "23514", "Message_content_length");
    }
    for (const slug of ["UPPER", "a--b", "-bad", "bad-", "ab", "caf\u00e9"]) {
      await rejects('INSERT INTO "Workspace" ("name","slug") VALUES ($1,$2)', ["Slug test", slug], "23514", "Workspace_slug_format");
    }
    await rejects('INSERT INTO "Customer" ("workspaceId","name","email") VALUES ($1,$2,$3)', [workspaceA.id, "Email test", "UPPER@helppilot-tests.invalid"], "23514", "Customer_email_canonical");
    await rejects('UPDATE "Conversation" SET "status"=\'RESOLVED\',"resolvedAt"=NULL WHERE "id"=$1', [conversationA.id], "23514", "Conversation_resolution_consistent");
    await rejects('UPDATE "Conversation" SET "resolvedAt"=now() WHERE "id"=$1', [conversationA.id], "23514", "Conversation_resolution_consistent");
    await client.query('UPDATE "Conversation" SET "status"=\'RESOLVED\',"resolvedAt"=now() WHERE "id"=$1', [conversationA.id]);
    await client.query('UPDATE "Conversation" SET "status"=\'OPEN\',"resolvedAt"=NULL WHERE "id"=$1', [conversationA.id]);
  });

  await scenario("tenant uniqueness, auth identity indexes, and session tokens are enforced", async () => {
    assert.equal(customerA.email, customerB.email); // Allowed across workspaces.
    await rejects('INSERT INTO "Customer" ("workspaceId","name","email") VALUES ($1,$2,$3)', [workspaceA.id, "Duplicate", customerA.email], "23505", "Customer_workspaceId_email_key");
    await rejects('INSERT INTO "WorkspaceMember" ("workspaceId","userId") VALUES ($1,$2)', [workspaceA.id, userA.id], "23505", "WorkspaceMember_workspaceId_userId_key");
    await rejects('INSERT INTO "User" ("name","email") VALUES ($1,$2)', ["Duplicate", userA.email.toUpperCase()], "23505", "User_email_case_insensitive_key");
    await rejects('INSERT INTO "Session" ("userId","token","expiresAt") VALUES ($1,$2,$3)', [userB.id, session.token, future], "23505", "Session_token_key");
    await rejects('INSERT INTO "Account" ("userId","accountId","providerId") VALUES ($1,$2,$3)', [userB.id, account.accountId, account.providerId], "23505", "Account_providerId_accountId_key");
  });

  await scenario("support history restricts user/member/customer/conversation/workspace deletion", async () => {
    const serverVersion = (await client.query("SELECT current_setting('server_version_num') AS version")).rows[0].version;
    // Each deletion target has exactly one kind of referencing relationship, so
    // an unrelated FK rejection cannot satisfy the pinned constraint assertion.
    const historyMember = await insert("WorkspaceMember", { workspaceId: workspaceA.id, userId: userB.id });
    await insert("Message", { workspaceId: workspaceA.id, conversationId: conversationA.id, senderType: "AGENT", memberSenderId: historyMember.id, content: "Deletion protection probe" });
    await insert("Conversation", { workspaceId: workspaceA.id, customerId: customerOther.id, subject: "Customer deletion probe" });
    await insert("Message", { workspaceId: workspaceB.id, conversationId: conversationB.id, senderType: "SYSTEM", content: "Conversation deletion probe" });
    const historyWorkspace = await insert("Workspace", { name: "Workspace deletion probe", slug: `delete-${suffix}` });
    await insert("Customer", { workspaceId: historyWorkspace.id, name: "Workspace history probe", email: "history@helppilot-tests.invalid" });
    for (const [table, id, constraint] of [
      ["User", userA.id, "WorkspaceMember_userId_fkey"],
      ["WorkspaceMember", historyMember.id, "Message_workspaceId_memberSenderId_fkey"],
      ["Customer", customerOther.id, "Conversation_workspaceId_customerId_fkey"],
      ["Conversation", conversationB.id, "Message_workspaceId_conversationId_fkey"],
      ["Workspace", historyWorkspace.id, "Customer_workspaceId_fkey"],
    ]) {
      const expected = restrictDeleteExpectation(serverVersion, constraint);
      await rejects(`DELETE FROM ${quote(table)} WHERE "id"=$1`, [id], expected.code, expected.constraint, `${table} deletion blocked by ${constraint}`);
    }
    assert.equal(Number((await client.query('SELECT count(*) AS count FROM "Session" WHERE "id"=$1', [session.id])).rows[0].count), 1);
    assert.equal(Number((await client.query('SELECT count(*) AS count FROM "Account" WHERE "id"=$1', [account.id])).rows[0].count), 1);
  });

  await scenario("auth-only user deletion cascades credentials/sessions, not verification records", async () => {
    const user = await insert("User", { name: "Disposable auth row", email: `auth-${suffix}@helppilot-tests.invalid` });
    await insert("Session", { userId: user.id, token: token(), expiresAt: future });
    await insert("Account", { userId: user.id, accountId: user.id, providerId: "offline-test" });
    await client.query('DELETE FROM "User" WHERE "id"=$1', [user.id]);
    for (const table of ["Session", "Account"]) assert.equal(Number((await client.query(`SELECT count(*) AS count FROM ${quote(table)} WHERE "userId"=$1`, [user.id])).rows[0].count), 0);
    assert.equal(Number((await client.query('SELECT count(*) AS count FROM "Verification" WHERE "id"=$1', [verification.id])).rows[0].count), 1);
  });

  await scenario("deactivation preserves historical agent attribution without claiming an active-member DB rule", async () => {
    await client.query('UPDATE "WorkspaceMember" SET "deactivatedAt"=now() WHERE "id"=$1', [memberA.id]);
    const row = (await client.query('SELECT "memberSenderId" FROM "Message" WHERE "id"=$1', [agentMessage.id])).rows[0];
    assert.equal(row.memberSenderId, memberA.id);
  });

  await scenario("all reviewed secondary indexes, primary keys, foreign keys, and CHECKs exist and are valid", async () => {
    const expected = [...reviewedSql.matchAll(/CREATE (UNIQUE )?INDEX "([^"]+)" ON/g)].map(([, unique, name]) => ({ name, unique: Boolean(unique) }));
    const indexes = (await client.query(`SELECT index_class.relname AS name, idx.indisvalid AS valid, idx.indisready AS ready, idx.indisunique AS is_unique
      FROM pg_catalog.pg_index idx JOIN pg_catalog.pg_class index_class ON index_class.oid=idx.indexrelid
      JOIN pg_catalog.pg_class table_class ON table_class.oid=idx.indrelid JOIN pg_catalog.pg_namespace namespace ON namespace.oid=table_class.relnamespace
      WHERE namespace.nspname='public' AND table_class.relname=ANY($1::text[])`, [TABLES])).rows;
    assert.equal(indexes.length, expected.length + TABLES.length);
    for (const item of expected) {
      const found = indexes.find(index => index.name === item.name);
      assert.ok(found?.valid && found.ready && found.is_unique === item.unique);
    }
    const constraints = (await client.query(`SELECT constraint_row.contype AS type, constraint_row.convalidated AS valid, constraint_row.confdeltype AS deletion
      FROM pg_catalog.pg_constraint constraint_row JOIN pg_catalog.pg_class table_class ON table_class.oid=constraint_row.conrelid
      JOIN pg_catalog.pg_namespace namespace ON namespace.oid=table_class.relnamespace
      WHERE namespace.nspname='public' AND table_class.relname=ANY($1::text[]) AND constraint_row.contype IN ('f','c')`, [TABLES])).rows;
    const foreignKeys = constraints.filter(row => row.type === "f");
    assert.equal(foreignKeys.length, 13);
    assert.equal(foreignKeys.filter(row => row.deletion === "c").length, 2);
    assert.equal(constraints.filter(row => row.type === "c").length, 8);
    assert.ok(constraints.every(row => row.valid));
  });

  await scenario("message timeline orders equal timestamps deterministically", async () => {
    const timestamp = new Date("2026-01-01T00:00:00.000Z");
    const row1 = await insert("Message", { workspaceId: workspaceA.id, conversationId: conversationA.id, senderType: "SYSTEM", content: "Tie A", createdAt: timestamp });
    const row2 = await insert("Message", { workspaceId: workspaceA.id, conversationId: conversationA.id, senderType: "SYSTEM", content: "Tie B", createdAt: timestamp });
    const rows = (await client.query('SELECT "id" FROM "Message" WHERE "workspaceId"=$1 AND "conversationId"=$2 AND "createdAt"=$3 ORDER BY "createdAt" ASC,"id" ASC', [workspaceA.id, conversationA.id, timestamp])).rows;
    assert.deepEqual(rows.map(row => row.id), [row1.id, row2.id].sort());
  });
  console.log(`PASS ${passed} isolated integration scenarios (transaction still uncommitted; runner must roll back).`);
}
