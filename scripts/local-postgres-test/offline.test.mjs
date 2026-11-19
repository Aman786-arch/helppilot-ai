import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { TARGET, MIGRATIONS, TABLES, KEYS, modeFromArgs, parseConfiguration, verifyMigrationBytes, verifyDiskIdentity, verifyStartupReceipt, verifyLocalIdentity, verifyPrivileges, verifyLedger, verifyRelations } from "./policy.mjs";
import { runPreflight, main } from "./runner.mjs";
import { LEDGER_INSERT, LEDGER_UPDATE, LEDGER_SELECT, REFERENCE_COLUMNS } from "../guest-access-test/privileges.mjs";

const pin = createHash("sha256").update("public-offline-fixture").digest("hex");
function configuration(overrides = {}) {
  const input = { CONFIRM_TARGET: "helppilot-local-test", PASSWORD: "x".repeat(64), SYSTEM_IDENTIFIER: "1234567890123456789", SERVER_CERT_SHA256: pin, FOUNDATION_SCHEMA_SHA256: pin, INITIAL_SHA256: MIGRATIONS[0].hash, GUEST_SHA256: MIGRATIONS[1].hash, ...overrides };
  return Object.entries(input).map(([k, v]) => `HELPPILOT_LOCAL_TEST_${k}=${JSON.stringify(v)}`).join("\n");
}
function disk() { return { systemIdentifier: "1234567890123456789", version: "18", pid: "123", startEpoch: "1795000000", sqlStartEpoch: "1795000001", data: TARGET.data, port: "55432", address: "127.0.0.1" }; }
function state() {
  return { identity: { database: TARGET.database, login: TARGET.role, session_login: TARGET.role, version: "180007", schema: "public", read_only: "on", default_read_only: "on", in_recovery: false,
    cluster: TARGET.cluster, address: TARGET.host, port: TARGET.port, listen: TARGET.host, configured_port: String(TARGET.port), ssl: "on", start_epoch: disk().sqlStartEpoch,
    can_login: true, superuser: false, create_role: false, create_database: false, replication: false, bypass_rls: false }, memberships: [],
    permissions: { database_connect: true, schema_usage: true, schema_create: true, uuid_execute: true, advisory_execute: true, types_usage: true,
      references: Object.fromEntries(REFERENCE_COLUMNS.map(c => [c, true])), ledger_select: Object.fromEntries(LEDGER_SELECT.map(c => [c, true])), ledger_insert: Object.fromEntries(LEDGER_INSERT.map(c => [c, true])), ledger_update: Object.fromEntries(LEDGER_UPDATE.map(c => [c, true])) } };
}
const config = () => parseConfiguration(configuration());
test("local configuration has fixed loopback identity and ignores ambient development credentials", () => {
  const actual = parseConfiguration(configuration(), { DATABASE_URL: "not-a-test-url", PGHOST: "not-local", PGPASSWORD: "not-used" });
  assert.equal(actual.host, "127.0.0.1"); assert.equal(actual.port, 55432); assert.equal(actual.database, TARGET.database);
  assert.doesNotThrow(() => modeFromArgs(["preflight", "--confirm=helppilot-local-test"]));
});
for (const key of KEYS) test(`reject missing ${key}`, () => assert.throws(() => parseConfiguration(configuration().split("\n").filter(line => !line.startsWith(key + "=")).join("\n"))));
for (const [key, value] of [["CONFIRM_TARGET", "guest-access-test"], ["PASSWORD", "placeholder"], ["SYSTEM_IDENTIFIER", ""], ["SERVER_CERT_SHA256", "a".repeat(64)], ["FOUNDATION_SCHEMA_SHA256", ""], ["INITIAL_SHA256", "0".repeat(64)], ["GUEST_SHA256", "0".repeat(64)]]) test(`reject invalid ${key}`, () => assert.throws(() => parseConfiguration(configuration({ [key]: value }))));
test("reject duplicate/unknown config, TLS override and URL-based routing", () => {
  for (const source of [configuration()+"\nHELPPILOT_LOCAL_TEST_PASSWORD=bad", configuration()+"\nDATABASE_URL=not-used", configuration()+"\nHELPPILOT_LOCAL_TEST_HOST=remote"]) assert.throws(() => parseConfiguration(source));
  assert.throws(() => parseConfiguration(configuration(), { NODE_TLS_REJECT_UNAUTHORIZED: "0" }));
});
test("actual migration files remain exactly reviewed; altered bytes/directories rejected", () => {
  const root = new URL("../../prisma/migrations/", import.meta.url);
  const names = readdirSync(root, { withFileTypes: true }).filter(e => e.isDirectory()).map(e => e.name);
  const bytes = MIGRATIONS.map(m => readFileSync(new URL(`${m.name}/migration.sql`, root)));
  verifyMigrationBytes(names, bytes);
  assert.throws(() => verifyMigrationBytes([...names, "unexpected"], bytes));
  assert.throws(() => verifyMigrationBytes(names, [Buffer.from("changed"), bytes[1]]));
});
for (const [key, value] of [["systemIdentifier", "9999999999999999999"], ["version", "17"], ["data", "C:\\Program Files\\PostgreSQL\\18\\data"], ["port", "5432"], ["address", "*"], ["pid", ""], ["startEpoch", ""]]) test(`disk identity rejects ${key}`, () => assert.throws(() => verifyDiskIdentity(config(), { ...disk(), [key]: value })));
test("valid disk and SQL identity accepted", () => { verifyDiskIdentity(config(), disk()); verifyLocalIdentity(config(), state().identity, disk()); verifyPrivileges(state()); });
test("PID-file and SQL startup timestamps are pinned separately, without tolerance", () => {
  verifyLocalIdentity(config(), state().identity, disk());
  assert.throws(() => verifyLocalIdentity(config(), { ...state().identity, start_epoch: disk().startEpoch }, disk()));
  assert.throws(() => verifyLocalIdentity(config(), state().identity, { ...disk(), sqlStartEpoch: "1795000002" }));
  assert.throws(() => verifyDiskIdentity(config(), { ...disk(), sqlStartEpoch: undefined }));
});
test("startup receipt rejects stale process, PID timestamp, cluster, certificate and missing SQL epoch", () => {
  const receipt = { SystemIdentifier: config().systemIdentifier, ServerCertSha256: config().certHash, PostmasterPid: disk().pid, PidFileEpoch: disk().startEpoch, SqlStartEpoch: disk().sqlStartEpoch };
  assert.equal(verifyStartupReceipt(config(), disk(), receipt), disk().sqlStartEpoch);
  for (const field of Object.keys(receipt)) assert.throws(() => verifyStartupReceipt(config(), disk(), { ...receipt, [field]: "wrong" }));
  assert.throws(() => verifyStartupReceipt(config(), disk(), null));
});
for (const address of ["127.0.0.1/32", "127.0.0.1/24", "::ffff:127.0.0.1", "localhost", "127.0.0.2"]) test(`exact SQL host rejects unnormalized/incorrect address ${address}`, () => {
  assert.throws(() => verifyLocalIdentity(config(), { ...state().identity, address }, disk()));
});
for (const [key, value] of [["database", "helppilot_dev"], ["login", "postgres"], ["session_login", "postgres"], ["version", "180006"], ["schema", "other"], ["read_only", "off"], ["default_read_only", "off"], ["in_recovery", true], ["cluster", ""], ["address", "192.0.2.1"], ["port", 5432], ["listen", "*"], ["configured_port", "5432"], ["ssl", "off"], ["start_epoch", "1"]]) test(`SQL identity rejects ${key}`, () => assert.throws(() => verifyLocalIdentity(config(), { ...state().identity, [key]: value }, disk())));
for (const flag of ["superuser", "create_role", "create_database", "replication", "bypass_rls"]) test(`reject elevated ${flag}`, () => { const s = state(); s.identity[flag] = true; assert.throws(() => verifyPrivileges(s)); });
test("reject memberships and missing exact schema/REFERENCES/ledger privileges", () => {
  const admin = state(); admin.memberships = [{ name: "neon_superuser", superuser: false, create_role: false, create_database: false, replication: false, bypass_rls: false }]; assert.throws(() => verifyPrivileges(admin));
  for (const change of [s => { s.permissions.schema_create = false; }, s => { s.permissions.references.customerId = false; }, s => { s.permissions.ledger_insert.checksum = false; }, s => { s.permissions.ledger_update.logs = false; }]) { const s = state(); change(s); assert.throws(() => verifyPrivileges(s)); }
});
const ledger = () => MIGRATIONS.map(m => ({ migration_name: m.name, checksum: m.hash, finished_at: "fixture-time", rolled_back_at: null, applied_steps_count: 1 }));
test("ledger requires only successful reviewed entries for its exact phase", () => {
  verifyLedger(ledger().slice(0, 1), false); verifyLedger(ledger(), true);
  assert.throws(() => verifyLedger(ledger(), false)); assert.throws(() => verifyLedger([], false));
  for (const change of [r => { r.checksum = "wrong"; }, r => { r.finished_at = null; }, r => { r.rolled_back_at = "fixture"; }, r => { r.applied_steps_count = 0; }]) { const rows = ledger(); change(rows[0]); assert.throws(() => verifyLedger(rows, true)); }
});
test("only nine/ten expected application tables plus ledger and safe ownership accepted", () => {
  const rows = [...TABLES, "_prisma_migrations"].map(relname => ({ relname, relkind: "r", owner: "helppilot_local_owner", relrowsecurity: false, relforcerowsecurity: false }));
  verifyRelations(rows, false);
  assert.throws(() => verifyRelations([...rows, { ...rows[0], relname: "unexpected" }], false));
  assert.throws(() => verifyRelations(rows.map(r => ({ ...r, owner: TARGET.role })), false));
  const grant = { ...rows[0], relname: "ConversationGuestAccess", owner: TARGET.role };
  verifyRelations([...rows, grant], true); assert.throws(() => verifyRelations([...rows, { ...grant, owner: "postgres" }], true));
});
test("TLS failures stop before the first SQL statement", async () => {
  for (const stream of [{ encrypted: false }, { encrypted: true, authorized: false }, { encrypted: true, authorized: true, getProtocol: () => "TLSv1.1" }]) {
    let calls = 0;
    const client = { connection: { stream }, query() { calls++; throw new Error("unexpected query"); } };
    await assert.rejects(runPreflight(client, config(), disk(), false)); assert.equal(calls, 0);
  }
});
function fakePreflight(failure) {
  const calls = [], s = state();
  const cert = { subjectaltname: "DNS:localhost", raw: Buffer.from("public-offline-fixture") };
  const options = { ...config(), schemaHash: createHash("sha256").update(JSON.stringify({ objects: [], owners: [], columns: [], constraints: [], indexes: [] })).digest("hex") };
  const relations = [...TABLES, "_prisma_migrations"].map(relname => ({ relname, relkind: "r", owner: "helppilot_local_owner", relrowsecurity: false, relforcerowsecurity: false }));
  const client = { connection: { stream: { encrypted: true, authorized: true, getProtocol: () => "TLSv1.3", getPeerCertificate: () => cert } },
    async query(sql) {
      calls.push(sql); assert.match(sql.trim(), /^(SELECT|WITH RECURSIVE|BEGIN READ ONLY|ROLLBACK)\b/);
      if (sql.includes("SELECT current_database()")) return { rows: [s.identity] };
      if (sql.includes("AS database_connect")) return { rows: [s.permissions] };
      if (sql.includes("c.relname IN ('Conversation','_prisma_migrations')")) return { rows: [
        ...REFERENCE_COLUMNS.map(attname => ({ relname: "Conversation", attname, can_reference: true, can_select: false, can_insert: false, can_update: false })),
        ...LEDGER_SELECT.map(attname => ({ relname: "_prisma_migrations", attname, can_reference: false, can_select: true, can_insert: LEDGER_INSERT.includes(attname), can_update: LEDGER_UPDATE.includes(attname) })),
      ] };
      if (sql.includes("current_setting('cluster_name')")) {
        assert.match(sql, /host\(inet_server_addr\(\)\) AS address/);
        assert.doesNotMatch(sql, /inet_server_addr\(\)::text/);
        return { rows: [{ ...s.identity, ...(failure === "identity" ? { cluster: "wrong" } : {}) }] };
      }
      if (sql.includes("AS database_create")) return { rows: [{ database_create: failure === "excess", table_excess: false }] };
      if (sql.includes("c.relname,c.relkind,c.relrowsecurity")) return { rows: relations };
      if (sql.startsWith("SELECT migration_name")) return { rows: failure === "ledger" ? [] : ledger().slice(0, 1) };
      if (failure === "catalog" && sql.includes("c.relowner::text")) throw new Error("private-diagnostic-not-to-be-printed");
      return { rows: [] };
    },
  };
  return { client, options, calls, cert };
}
test("valid mocked preflight runs only read-only metadata checks and always rolls back", async () => {
  const f = fakePreflight(); await runPreflight(f.client, f.options, disk(), false);
  assert.equal(f.calls[0], "BEGIN READ ONLY"); assert.equal(f.calls.at(-1), "ROLLBACK");
});
for (const failure of ["identity", "excess", "ledger", "catalog"]) test(`${failure} failure rolls back the read-only transaction`, async () => {
  const f = fakePreflight(failure); await assert.rejects(runPreflight(f.client, f.options, disk(), false));
  assert.equal(f.calls.at(-1), "ROLLBACK");
});
test("wrong TLS certificate pin or hostname cannot reach SQL", async () => {
  for (const change of [f => { f.cert.raw = Buffer.from("other-certificate"); }, f => { f.cert.subjectaltname = "DNS:other.invalid"; }]) {
    const f = fakePreflight(); change(f); await assert.rejects(runPreflight(f.client, f.options, disk(), false)); assert.equal(f.calls.length, 0);
  }
});
test("no write or unconfirmed mode can load configuration or connect", async () => {
  for (const args of [[], ["preflight"], ["deploy", "--confirm=helppilot-local-test"], ["integration", "--confirm=helppilot-local-test"], ["reset", "--confirm=helppilot-local-test"], ["preflight", "--confirm=guest-access-test"]]) {
    assert.throws(() => modeFromArgs(args));
  }
  // main rejects arguments before reading the deliberately uncreated private local config.
  const original = console.error; const output = [];
  try { console.error = value => output.push(value); assert.equal(await main(["deploy", "private-sentinel"]), 1); }
  finally { console.error = original; }
  assert.ok(!output.join("").includes("private-sentinel"));
});
test("runner imports no Neon control-plane/bootstrap or application database factory", () => {
  const source = readFileSync(new URL("./runner.mjs", import.meta.url), "utf8");
  assert.doesNotMatch(source, /control-plane|bootstrap-role|localConfig\(|loadCredentials\(|fetch\(|new URL\("\.env\.local"|migrate.*deploy/);
  assert.match(source, /BEGIN READ ONLY/); assert.match(source, /ROLLBACK/); assert.match(source, /rejectUnauthorized: true/);
});
