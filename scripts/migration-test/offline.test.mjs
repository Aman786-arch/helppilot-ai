import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { parseLocalEnvironment, inspectConfiguration, formatConfigurationReport, validateConfiguration, readReviewedMigration, verifyNeonIdentity, clientOptions, verifyDatabaseIdentity, verifyFreshState, verifyTls, validateArguments, SafetyError, REVIEWED_SHA256, ROOT } from "./guard.mjs";
import { readOnlyPreflight, fetchNeonIdentity } from "./preflight.mjs";
import { resolve } from "node:path";
import { describeFailure, formatFailure, trackConnectionStages } from "./diagnostics.mjs";
import { EventEmitter } from "node:events";

test("failure diagnostics classify codes without exposing raw errors or private fields", () => {
  const secret = "private-host-password-and-query-result";
  for (const [code, stage] of [["ENOTFOUND", "DNS resolution"], ["ERR_TLS_CERT_ALTNAME_INVALID", "hostname verification"], ["28P01", "PostgreSQL authentication"], ["3D000", "database selection"], ["UNABLE_TO_VERIFY_LEAF_SIGNATURE", "certificate authorization"]]) {
    const error = { code, message: secret, stack: secret, detail: secret, cause: { message: secret } };
    assert.equal(describeFailure(error, "connection").stage, stage);
    assert.ok(!formatFailure(error, "connection").includes(secret));
    assert.ok(formatFailure(error, "connection").includes(code));
  }
  assert.equal(describeFailure({ code: secret, message: secret }, "catalog query").code, "UNAVAILABLE");
  assert.equal(describeFailure({ code: "53300", severity: "FATAL" }, "startup").code, "53300");
  assert.equal(describeFailure({ code: "42501" }, "catalog query").stage, "catalog query");
});

test("connection milestones report TLS before authentication without altering options", () => {
  const connection = new EventEmitter();
  connection.stream = new EventEmitter();
  const stages = [];
  trackConnectionStages({ connection }, value => stages.push(value));
  connection.stream.emit("lookup", null);
  connection.emit("connect");
  connection.emit("sslconnect");
  connection.stream.emit("secureConnect");
  assert.deepEqual(stages, ["DNS / network connection", "network connection", "TLS handshake / certificate verification", "PostgreSQL startup / authentication / database selection"]);
});

// All identities below are synthetic OFFLINE test inputs. No sockets, auth sessions, or SQL execution.
const host = "ep-offline-test.us-east-2.aws.neon.tech";
const variables = {
  HELPPILOT_TEST_DATABASE_URL: `postgresql://hp_test:placeholder-only@${host}/helppilot_dev?sslmode=verify-full`,
  HELPPILOT_TEST_CONFIRM_BRANCH: "migration-test",
  HELPPILOT_TEST_NEON_API_KEY: "offline-placeholder-key",
  HELPPILOT_TEST_PROJECT_ID: "offline-project",
  HELPPILOT_TEST_BRANCH_ID: "br-test",
  HELPPILOT_TEST_ORIGINAL_BRANCH_ID: "br-original",
  HELPPILOT_TEST_ENDPOINT_ID: "ep-offline-test",
  HELPPILOT_TEST_EXPECTED_HOST: host,
  HELPPILOT_TEST_EXPECTED_ROLE: "hp_test",
  HELPPILOT_TEST_REVIEWED_MIGRATION_SHA256: REVIEWED_SHA256,
};
const config = validateConfiguration(variables, {});
const metadata = {
  project: { id: config.projectId, name: "helppilot-dev" },
  branch: { id: config.branchId, project_id: config.projectId, parent_id: config.originalBranchId, name: "migration-test", default: false, protected: false, current_state: "ready" },
  original: { id: config.originalBranchId, project_id: config.projectId, name: "production", default: true },
  endpoint: { id: config.endpointId, project_id: config.projectId, branch_id: config.branchId, host, type: "read_write", disabled: false },
  originalEndpoints: [{ id: "ep-original", branch_id: config.originalBranchId, host: "ep-original.us-east-2.aws.neon.tech" }],
  database: { name: "helppilot_dev", branch_id: config.branchId },
  role: { name: config.role, branch_id: config.branchId },
};
const identity = { database: "helppilot_dev", login: config.role, session_login: config.role, schema: "public", version: "170000", read_only: "on", default_read_only: "on", in_recovery: false, database_create: true, schema_usage: true, schema_create: true, can_login: true };
const emptyState = { relations: [], enums: [], routines: [], historyRows: 0 };
const ledger = { relname: "_prisma_migrations", relkind: "r", owner: config.role, rls: false, force_rls: false };
const stream = { encrypted: true, authorized: true, authorizationError: null, getProtocol: () => "TLSv1.3", getPeerCertificate: () => ({ subjectaltname: `DNS:${host}`, subject: { CN: host } }) };

test("test file parsing rejects main variables and duplicate definitions", () => {
  assert.throws(() => parseLocalEnvironment('DATABASE_URL="not-allowed"'), SafetyError);
  assert.throws(() => parseLocalEnvironment('HELPPILOT_TEST_CONFIRM_BRANCH=a\nHELPPILOT_TEST_CONFIRM_BRANCH=b'), SafetyError);
  assert.deepEqual({ ...parseLocalEnvironment('HELPPILOT_TEST_CONFIRM_BRANCH="migration-test"') }, { HELPPILOT_TEST_CONFIRM_BRANCH: "migration-test" });
});

test("missing test values never fall back to normal DATABASE_URL or ambient test values", () => {
  assert.throws(() => validateConfiguration({}, { ...variables, DATABASE_URL: "normal-sentinel" }), SafetyError);
  assert.equal(validateConfiguration(variables, { DATABASE_URL: "normal-sentinel" }).host, host);
});

test("all missing and invalid variables are reported together without values", () => {
  const values = { ...variables, HELPPILOT_TEST_CONFIRM_BRANCH: "", HELPPILOT_TEST_ORIGINAL_BRANCH_ID: "", HELPPILOT_TEST_EXPECTED_HOST: "<private-placeholder>", HELPPILOT_TEST_REVIEWED_MIGRATION_SHA256: "" };
  const report = inspectConfiguration(values, {});
  assert.equal(report.rows.length, 10);
  assert.equal(report.ready, false);
  for (const name of ["HELPPILOT_TEST_CONFIRM_BRANCH", "HELPPILOT_TEST_ORIGINAL_BRANCH_ID", "HELPPILOT_TEST_REVIEWED_MIGRATION_SHA256"]) {
    assert.equal(report.rows.find(row => row.name === name).status, "MISSING");
  }
  assert.equal(report.rows.find(row => row.name === "HELPPILOT_TEST_EXPECTED_HOST").status, "INVALID");
  const output = formatConfigurationReport(report);
  for (const value of [variables.HELPPILOT_TEST_DATABASE_URL, variables.HELPPILOT_TEST_NEON_API_KEY, host, "<private-placeholder>"]) assert.ok(!output.includes(value));
  assert.throws(() => validateConfiguration(values, {}), error => error instanceof SafetyError && error.message.includes(output));
});

test("indented/exported/quoted definitions load normally and shell values cannot override them", () => {
  const text = Object.entries(variables).map(([name, value]) => `  export ${name} = "${value}"`).join("\r\n");
  const issues = [];
  const values = parseLocalEnvironment(text, issues);
  assert.deepEqual({ ...values }, variables);
  assert.equal(inspectConfiguration(values, { HELPPILOT_TEST_CONFIRM_BRANCH: "wrong", HELPPILOT_TEST_ORIGINAL_BRANCH_ID: "wrong" }, issues).ready, true);
});

test("indented duplicate keys are invalid and do not hide other missing variables", () => {
  const issues = [];
  const values = parseLocalEnvironment('HELPPILOT_TEST_CONFIRM_BRANCH="migration-test"\n  HELPPILOT_TEST_CONFIRM_BRANCH="migration-test"', issues);
  const report = inspectConfiguration(values, {}, issues);
  assert.equal(report.rows.find(row => row.name === "HELPPILOT_TEST_CONFIRM_BRANCH").status, "INVALID");
  assert.equal(report.rows.filter(row => row.status === "MISSING").length, 9);
  assert.equal(report.ready, false);
  assert.throws(() => parseLocalEnvironment('HELPPILOT_TEST_CONFIRM_BRANCH=a\n  HELPPILOT_TEST_CONFIRM_BRANCH=b'), SafetyError);
});

test("quoted internal whitespace, multiline values, and placeholders are invalid, not missing", () => {
  for (const value of [" migration-test ", "migration-test\nother", "<confirmation>"]) {
    const report = inspectConfiguration({ ...variables, HELPPILOT_TEST_CONFIRM_BRANCH: value }, {});
    assert.equal(report.rows.find(row => row.name === "HELPPILOT_TEST_CONFIRM_BRANCH").status, "INVALID");
    assert.equal(report.ready, false);
  }
});

test("confirmation, fingerprint, branch collision, and disabled TLS fail closed", () => {
  for (const changed of [
    { HELPPILOT_TEST_CONFIRM_BRANCH: "production" },
    { HELPPILOT_TEST_REVIEWED_MIGRATION_SHA256: "0".repeat(64) },
    { HELPPILOT_TEST_BRANCH_ID: config.originalBranchId },
  ]) assert.throws(() => validateConfiguration({ ...variables, ...changed }, {}), SafetyError);
  assert.throws(() => validateConfiguration(variables, { NODE_TLS_REJECT_UNAUTHORIZED: "0" }), SafetyError);
});

test("pooled hosts, incorrect database/role, plaintext TLS, and routing overrides are rejected", () => {
  for (const url of [
    `postgresql://hp_test:placeholder-only@${host}/other?sslmode=verify-full`,
    `postgresql://other:placeholder-only@${host}/helppilot_dev?sslmode=verify-full`,
    `postgresql://hp_test:placeholder-only@${host}/helppilot_dev?sslmode=require`,
    variables.HELPPILOT_TEST_DATABASE_URL + "&sslmode=disable",
    variables.HELPPILOT_TEST_DATABASE_URL + "&host=ep-original.us-east-2.aws.neon.tech",
    variables.HELPPILOT_TEST_DATABASE_URL + "&options=-c%20role=other",
    variables.HELPPILOT_TEST_DATABASE_URL + "&sslrootcert=unreviewed-file",
    variables.HELPPILOT_TEST_DATABASE_URL.replace(host, "ep-offline-test-pooler.us-east-2.aws.neon.tech"),
  ]) assert.throws(() => validateConfiguration({ ...variables, HELPPILOT_TEST_DATABASE_URL: url }, {}), SafetyError);
});

test("URL parsing errors do not expose the supplied connection value", () => {
  const secret = "intentionally-invalid-sensitive-placeholder";
  assert.throws(() => validateConfiguration({ ...variables, HELPPILOT_TEST_DATABASE_URL: secret }, {}), error => error instanceof SafetyError && !error.message.includes(secret));
});

test("independent Neon identity requires a non-default child with a different direct host", () => {
  verifyNeonIdentity(config, metadata);
  for (const mutation of [
    value => { value.branch.default = true; },
    value => { delete value.branch.default; },
    value => { value.branch.protected = true; },
    value => { value.branch.id = config.originalBranchId; },
    value => { value.branch.parent_id = "br-unknown"; },
    value => { value.original.default = false; },
    value => { value.project.name = "other-project"; },
    value => { value.endpoint.branch_id = config.originalBranchId; },
    value => { value.endpoint.host = metadata.originalEndpoints[0].host; },
    value => { value.originalEndpoints = []; },
    value => { value.originalEndpoints[0].host = host; },
    value => { value.database.branch_id = config.originalBranchId; },
    value => { value.role.name = "unapproved_role"; },
  ]) {
    const changed = structuredClone(metadata);
    mutation(changed);
    assert.throws(() => verifyNeonIdentity(config, changed), SafetyError);
  }
});

test("pg options pin host, login, database, read-only startup, and certificate verification", () => {
  const options = clientOptions(config);
  assert.equal(options.connectionString, undefined);
  assert.equal(options.host, host);
  assert.equal(options.user, config.role);
  assert.equal(options.database, "helppilot_dev");
  assert.equal(options.ssl.rejectUnauthorized, true);
  assert.equal(options.ssl.servername, host);
  assert.equal(options.ssl.minVersion, "TLSv1.2");
  assert.match(options.options, /default_transaction_read_only=on/);
});

test("TLS metadata requires certificate authorization and the pinned hostname", () => {
  verifyTls(stream, config);
  for (const altered of [
    { ...stream, authorized: false }, { ...stream, encrypted: false },
    { ...stream, getProtocol: () => "TLSv1" },
    { ...stream, getPeerCertificate: () => ({ subjectaltname: "DNS:wrong.example" }) },
  ]) assert.throws(() => verifyTls(altered, config), SafetyError);
});

test("actual login/database/version/read-only identity and inherited role powers are checked", () => {
  verifyDatabaseIdentity(config, identity, []);
  for (const altered of [{ database: "other" }, { login: "other" }, { session_login: "other" }, { read_only: "off" }, { default_read_only: "off" }, { version: "140000" }, { schema_create: false }, { database_create: false }, { in_recovery: true }]) {
    assert.throws(() => verifyDatabaseIdentity(config, { ...identity, ...altered }, []), SafetyError);
  }
  assert.throws(() => verifyDatabaseIdentity(config, identity, [{ rolname: "dangerous_parent" }]), SafetyError);
});

test("nonempty, applied, unreadable, RLS-protected, or foreign-owned migration states fail closed", () => {
  verifyFreshState(emptyState, config);
  verifyFreshState({ ...emptyState, relations: [ledger] }, config);
  for (const state of [
    { ...emptyState, historyRows: 1 },
    { ...emptyState, relations: [{ ...ledger, relname: "User" }] },
    { ...emptyState, relations: [{ ...ledger, relkind: "v" }] },
    { ...emptyState, relations: [{ ...ledger, owner: "other" }] },
    { ...emptyState, relations: [{ ...ledger, rls: true }] },
    { ...emptyState, enums: [{ typname: "ConversationStatus" }] },
    { ...emptyState, routines: [{ proname: "unknown" }] },
  ]) assert.throws(() => verifyFreshState(state, config), SafetyError);
});

test("explicit integration write acknowledgments are mandatory", () => {
  assert.equal(validateArguments(["preflight"]), "preflight");
  assert.equal(validateArguments(["integration", "--confirm=migration-test", "--allow-test-writes"]), "integration");
  for (const args of [[], ["integration"], ["integration", "--confirm=migration-test"], ["preflight", "--allow-test-writes"], ["integration", "--confirm=production", "--allow-test-writes"]]) {
    assert.throws(() => validateArguments(args), SafetyError);
  }
});

test("the reviewed SQL fingerprint and explicit ignore rule are present", () => {
  assert.match(readReviewedMigration(), /^-- Generated offline/);
  assert.match(readFileSync(resolve(ROOT, ".gitignore"), "utf8"), /^\/\.env\.migration-test\.local$/m);
});

test("read-only preflight orchestration uses only read queries and always rolls back (mock only)", async () => {
  const calls = [];
  const client = {
    connection: { stream },
    async query(text) {
      calls.push(text.trim());
      assert.match(text.trim(), /^(BEGIN READ ONLY|ROLLBACK|SELECT|WITH RECURSIVE)/);
      if (text.includes("current_database()")) return { rows: [identity] };
      return { rows: [] };
    },
  };
  await readOnlyPreflight(client, config);
  assert.equal(calls[0], "BEGIN READ ONLY");
  assert.equal(calls.at(-1), "ROLLBACK");
  const failingClient = { connection: { stream }, async query(text) {
    calls.push(text.trim());
    if (text.includes("current_database()")) return { rows: [{ ...identity, database: "other" }] };
    return { rows: [] };
  } };
  await assert.rejects(readOnlyPreflight(failingClient, config), SafetyError);
  assert.equal(calls.at(-1), "ROLLBACK");
});

test("Neon verification uses only fixed-origin GET metadata endpoints (mock fetch; no network)", async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push(url);
    assert.ok(url.startsWith("https://console.neon.tech/api/v2/projects/offline-project"));
    assert.equal(options.method, "GET");
    assert.equal(options.redirect, "error");
    assert.ok(!url.includes("connection_uri") && !url.includes("password"));
    let body;
    if (url.endsWith("/endpoints/ep-offline-test")) body = { endpoint: metadata.endpoint };
    else if (url.endsWith("/branches/br-original/endpoints")) body = { endpoints: metadata.originalEndpoints };
    else if (url.endsWith("/databases/helppilot_dev")) body = { database: metadata.database };
    else if (url.endsWith("/roles/hp_test")) body = { role: metadata.role };
    else if (url.endsWith("/branches/br-original")) body = { branch: metadata.original };
    else if (url.endsWith("/branches/br-test")) body = { branch: metadata.branch };
    else body = { project: metadata.project };
    return { ok: true, json: async () => body };
  };
  try { await fetchNeonIdentity(config); assert.equal(calls.length, 7); }
  finally { globalThis.fetch = originalFetch; }
});

test("rollback failure preserves the original read-only query error and failed stage", async () => {
  const originalError = Object.assign(new Error("private query details"), { code: "42501" });
  let stage;
  let rolledBack = false;
  const client = {
    connection: { stream },
    async query(text) {
      if (text === "BEGIN READ ONLY") return { rows: [] };
      if (text === "ROLLBACK") { rolledBack = true; throw new Error("private cleanup details"); }
      throw originalError;
    },
  };
  await assert.rejects(readOnlyPreflight(client, config, value => { stage = value; }), error => error === originalError);
  assert.equal(rolledBack, true);
  assert.equal(stage, "read-only database identity / permission metadata query");
});
