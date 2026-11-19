import assert from "node:assert/strict";
import { test } from "node:test";
import { expectConstraintRejection, IntegrationFailure, restrictDeleteExpectation } from "./constraint-assertions.mjs";

const options = { label: "fictional cross-tenant assignment", savepoint: "hp_reject_1", text: "MOCK STATEMENT", values: ["private-row"], code: "23503", constraint: "Expected_fkey" };

function mockClient(error, recoveryError, result = { rowCount: 1 }) {
  const calls = [];
  let aborted = false;
  return { calls, async query(text) {
    calls.push(text);
    if (text.startsWith("SAVEPOINT")) return {};
    if (text.startsWith("ROLLBACK TO")) { if (recoveryError) throw recoveryError; aborted = false; return {}; }
    if (text.startsWith("RELEASE")) { assert.equal(aborted, false); return {}; }
    if (error) { aborted = true; throw error; }
    return result;
  } };
}

test("expected FK violation rolls back and releases its savepoint before the next operation", async () => {
  const client = mockClient({ code: "23503", constraint: "Expected_fkey" });
  await expectConstraintRejection(client, options);
  await expectConstraintRejection(client, { ...options, savepoint: "hp_reject_2" });
  assert.deepEqual(client.calls.slice(0, 4), ["SAVEPOINT hp_reject_1", "MOCK STATEMENT", "ROLLBACK TO SAVEPOINT hp_reject_1", "RELEASE SAVEPOINT hp_reject_1"]);
});

for (const [label, error, result, category] of [
  ["forbidden success", undefined, { rowCount: 1 }, "FORBIDDEN_OPERATION_SUCCEEDED"],
  ["missing fixture", undefined, { rowCount: 0 }, "OPERATION_SUCCEEDED_WITH_NO_TARGET_ROWS"],
  ["wrong SQLSTATE", { code: "23514" }, undefined, "UNEXPECTED_SQLSTATE"],
  ["aborted transaction", { code: "25P02" }, undefined, "TRANSACTION_ALREADY_ABORTED"],
  ["wrong constraint", { code: "23503", constraint: "private-constraint" }, undefined, "UNEXPECTED_CONSTRAINT"],
]) test(`diagnostics fail closed for ${label}`, async () => {
  const client = mockClient(error && { ...error, message: "secret-password-host", detail: "private-row" }, undefined, result);
  await assert.rejects(expectConstraintRejection(client, options), failure => {
    assert.ok(failure instanceof IntegrationFailure);
    assert.ok(failure.message.includes(category));
    assert.ok(failure.message.includes(options.label));
    assert.ok(failure.message.includes("Expected: reject with SQLSTATE 23503"));
    for (const secret of ["secret-password-host", "private-row", "private-constraint"]) assert.ok(!failure.message.includes(secret));
    return true;
  });
  assert.equal(client.calls.at(-1), "RELEASE SAVEPOINT hp_reject_1");
});

test("recovery failure preserves the operation category and both sanitized SQLSTATEs", async () => {
  const client = mockClient({ code: "23503", constraint: "Expected_fkey" }, { code: "08006", message: "private-host" });
  await assert.rejects(expectConstraintRejection(client, options), failure => {
    assert.match(failure.message, /EXPECTED_REJECTION/);
    assert.match(failure.message, /SQLSTATE: 23503/);
    assert.match(failure.message, /recovery: FAILED; SQLSTATE: 08006/);
    assert.ok(!failure.message.includes("private-host"));
    return true;
  });
});

test("savepoint creation failure is distinguished before executing the operation", async () => {
  const client = { async query() { throw { code: "25P02" }; } };
  await assert.rejects(expectConstraintRejection(client, options), failure => failure instanceof IntegrationFailure && failure.message.includes("SAVEPOINT_CREATION_FAILED"));
});

test("23001 stays a failure and reports only allowlisted constraints, UPDATE stage, and successful recovery", async () => {
  const client = mockClient({ code: "23001", constraint: "Message_workspaceId_conversationId_customerSenderId_fkey", detail: "private-row", message: "private-host" });
  await assert.rejects(expectConstraintRejection(client, { ...options, text: 'UPDATE "private-table" SET "value"=$1', constraint: "Conversation_workspaceId_customerId_fkey" }), failure => {
    for (const item of ["Statement stage: intended forbidden operation", "Operation type: UPDATE", "Expected SQLSTATE: 23503", "Actual SQLSTATE: 23001", "UNEXPECTED_SQLSTATE", "Expected constraint: Conversation_workspaceId_customerId_fkey", "Actual constraint: Message_workspaceId_conversationId_customerSenderId_fkey", "Savepoint recovery: SUCCEEDED"]) assert.ok(failure.message.includes(item));
    for (const secret of ["private-row", "private-host", "private-table"]) assert.ok(!failure.message.includes(secret));
    return true;
  });
});

const deletionConstraints = ["WorkspaceMember_userId_fkey", "Message_workspaceId_memberSenderId_fkey", "Conversation_workspaceId_customerId_fkey", "Message_workspaceId_conversationId_fkey", "Customer_workspaceId_fkey"];

test("RESTRICT deletion expectations use server version and require the migration's RESTRICT action", () => {
  for (const constraint of deletionConstraints) {
    for (const version of [150000, "160012", 170012]) assert.deepEqual(restrictDeleteExpectation(version, constraint), { code: "23503", constraint });
    for (const version of [180000, "180007"]) assert.deepEqual(restrictDeleteExpectation(version, constraint), { code: "23001", constraint });
  }
  for (const version of [undefined, null, NaN, "private-value", "", 140000, 190000, 180000.5]) assert.throws(() => restrictDeleteExpectation(version, deletionConstraints[0]));
  for (const constraint of ["Session_userId_fkey", "Account_userId_fkey", "Customer_workspaceId_id_key", "unrecognized"]) assert.throws(() => restrictDeleteExpectation(180000, constraint));
});

test("PostgreSQL 18 deletion probes require both 23001 and each exact pinned FK", async () => {
  for (const constraint of deletionConstraints) {
    const expected = restrictDeleteExpectation("180007", constraint);
    const probe = { ...options, ...expected, text: 'DELETE FROM "User" WHERE "id"=$1' };
    const correct = mockClient({ code: "23001", constraint });
    await expectConstraintRejection(correct, probe);
    assert.equal(correct.calls.at(-1), "RELEASE SAVEPOINT hp_reject_1");
    for (const code of ["23503", "23505", "23514", "25P02", "42501"]) {
      await assert.rejects(expectConstraintRejection(mockClient({ code, constraint }), probe), IntegrationFailure);
    }
    await assert.rejects(expectConstraintRejection(mockClient({ code: "23001", constraint: "WorkspaceMember_workspaceId_fkey" }), probe), failure => failure.message.includes("UNEXPECTED_CONSTRAINT"));
    for (const rowCount of [0, 1]) await assert.rejects(expectConstraintRejection(mockClient(undefined, undefined, { rowCount }), probe), IntegrationFailure);
  }
});

test("PostgreSQL 17 RESTRICT deletion does not accept the PostgreSQL 18 code", async () => {
  const probe = { ...options, ...restrictDeleteExpectation(170012, "WorkspaceMember_userId_fkey"), text: 'DELETE FROM "User" WHERE "id"=$1' };
  await expectConstraintRejection(mockClient({ code: "23503", constraint: probe.constraint }), probe);
  await assert.rejects(expectConstraintRejection(mockClient({ code: "23001", constraint: probe.constraint }), probe), failure => failure.message.includes("UNEXPECTED_SQLSTATE"));
});
