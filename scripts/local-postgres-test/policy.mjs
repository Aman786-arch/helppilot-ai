import { createHash } from "node:crypto";
import { parseEnv } from "node:util";
import { win32 } from "node:path";
import { ensure } from "../migration-test/guard.mjs";
import { verifyRoleCapabilities, verifyRequiredPermissions } from "../guest-access-test/privileges.mjs";

export const TARGET = Object.freeze({ host: "127.0.0.1", tlsName: "localhost", port: 55432,
  database: "helppilot_guest_local_test", role: "helppilot_local_migrator", cluster: "helppilot-guest-local-test",
  root: "C:\\Dev\\helppilot-pg-test", data: "C:\\Dev\\helppilot-pg-test\\data" });
export const MIGRATIONS = Object.freeze([
  Object.freeze({ name: "20261118000000_initial_foundation", hash: "aa09500223b5fe6b5936b7b48313dc311a13318fe6d8d2332124751ec2e54667" }),
  Object.freeze({ name: "20261119000000_conversation_guest_access", hash: "81ac6d3f794adcb0e886e906fbd614d74758d7139899ee406f7dc2efeb1fca0c" }),
]);
export const TABLES = Object.freeze(["User", "Session", "Account", "Verification", "Workspace", "WorkspaceMember", "Customer", "Conversation", "Message"]);
export const KEYS = Object.freeze(["CONFIRM_TARGET", "PASSWORD", "SYSTEM_IDENTIFIER", "SERVER_CERT_SHA256", "FOUNDATION_SCHEMA_SHA256", "INITIAL_SHA256", "GUEST_SHA256"].map(k => `HELPPILOT_LOCAL_TEST_${k}`));

export function modeFromArgs(args) {
  ensure(args.length === 2 && ["config", "preflight", "verify-guest"].includes(args[0]) && args[1] === "--confirm=helppilot-local-test", "Use config, preflight or verify-guest with the exact local-test confirmation. No write modes exist.");
  return args[0];
}
export function parseConfiguration(source, ambient = {}) {
  ensure(ambient.NODE_TLS_REJECT_UNAUTHORIZED !== "0", "Process-wide TLS verification is disabled.");
  const seen = new Set();
  for (const line of source.split(/\r?\n/)) {
    const key = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/)?.[1];
    if (key) { ensure(!seen.has(key), "Duplicate local configuration name."); seen.add(key); }
  }
  let values;
  try { values = parseEnv(source); } catch { ensure(false, "Local configuration could not be parsed."); }
  ensure(Object.keys(values).length === KEYS.length && KEYS.every(k => Object.hasOwn(values, k)), "Local configuration has missing or unexpected names.");
  ensure(Object.values(values).every(v => typeof v === "string" && v === v.trim() && !/[\r\n\0]/.test(v) && v.length > 0), "Invalid local configuration value.");
  const get = k => values[`HELPPILOT_LOCAL_TEST_${k}`];
  ensure(get("CONFIRM_TARGET") === "helppilot-local-test", "Incorrect local target confirmation.");
  ensure(/^[A-Za-z0-9_-]{43,128}$/.test(get("PASSWORD")) && !/placeholder|replace|password/i.test(get("PASSWORD")), "Local test credential is missing or invalid.");
  ensure(/^[1-9][0-9]{15,19}$/.test(get("SYSTEM_IDENTIFIER")), "Missing reviewed local cluster identifier.");
  for (const key of ["SERVER_CERT_SHA256", "FOUNDATION_SCHEMA_SHA256"]) ensure(/^[a-f0-9]{64}$/.test(get(key)) && !/^([a-f0-9])\1+$/.test(get(key)), "Missing reviewed local certificate/schema pin.");
  ensure(get("INITIAL_SHA256") === MIGRATIONS[0].hash && get("GUEST_SHA256") === MIGRATIONS[1].hash, "Migration acknowledgment mismatch.");
  return Object.freeze({ ...TARGET, password: get("PASSWORD"), systemIdentifier: get("SYSTEM_IDENTIFIER"), certHash: get("SERVER_CERT_SHA256"), schemaHash: get("FOUNDATION_SCHEMA_SHA256") });
}
export function verifyMigrationBytes(names, bytes) {
  ensure(JSON.stringify([...names].sort()) === JSON.stringify(MIGRATIONS.map(m => m.name)), "Unexpected migration directory set.");
  ensure(bytes.length === 2 && bytes.every((value, i) => createHash("sha256").update(value).digest("hex") === MIGRATIONS[i].hash), "Reviewed migration file changed.");
}
export function verifyDiskIdentity(config, disk) {
  ensure(disk.systemIdentifier === config.systemIdentifier && disk.version === "18", "Local cluster identifier/version mismatch.");
  ensure(typeof disk.data === "string" && win32.normalize(disk.data).toLowerCase() === TARGET.data.toLowerCase() && disk.port === String(TARGET.port) && disk.address === TARGET.host, "Postmaster identity must describe the dedicated loopback data directory and port.");
  ensure(typeof disk.pid === "string" && /^[1-9][0-9]*$/.test(disk.pid) && typeof disk.startEpoch === "string" && /^[1-9][0-9]*$/.test(disk.startEpoch) && typeof disk.sqlStartEpoch === "string" && /^[1-9][0-9]*$/.test(disk.sqlStartEpoch), "Postmaster receipt is incomplete.");
}
export function verifyStartupReceipt(config, disk, receipt) {
  ensure(receipt && receipt.SystemIdentifier === config.systemIdentifier && receipt.ServerCertSha256 === config.certHash && receipt.PostmasterPid === disk.pid && receipt.PidFileEpoch === disk.startEpoch && typeof receipt.SqlStartEpoch === "string" && /^[1-9][0-9]*$/.test(receipt.SqlStartEpoch), "Local startup receipt is stale or bound to another cluster/certificate/process.");
  return receipt.SqlStartEpoch;
}
export function verifyLocalIdentity(config, identity, disk) {
  ensure(identity.database === TARGET.database && identity.login === TARGET.role && identity.session_login === TARGET.role, "Local database/session role mismatch.");
  ensure(identity.version === "180007" && identity.schema === "public" && identity.read_only === "on" && identity.default_read_only === "on" && identity.in_recovery === false, "Expected PostgreSQL 18.7 read-only writer session.");
  ensure(identity.cluster === TARGET.cluster && identity.address === TARGET.host && identity.port === TARGET.port && identity.listen === TARGET.host && identity.configured_port === String(TARGET.port) && identity.ssl === "on" && identity.start_epoch === disk.sqlStartEpoch, "Local SQL identity does not match the independently pinned postmaster and loopback settings.");
  ensure(config.systemIdentifier === disk.systemIdentifier, "Local cluster pin mismatch.");
}
export function verifyPrivileges(state) { verifyRoleCapabilities(state.identity, state.memberships); verifyRequiredPermissions(state.permissions); }
export function verifyLedger(rows, guest) {
  ensure(rows.length === (guest ? 2 : 1), "Unexpected migration ledger count.");
  rows.forEach((row, i) => ensure(row.migration_name === MIGRATIONS[i].name && row.checksum === MIGRATIONS[i].hash && row.finished_at !== null && row.rolled_back_at === null && Number.isInteger(row.applied_steps_count) && row.applied_steps_count >= 1, "Migration ledger does not match reviewed successful history."));
}
export function verifyRelations(rows, guest) {
  const expected = [...TABLES, "_prisma_migrations", ...(guest ? ["ConversationGuestAccess"] : [])].sort();
  ensure(JSON.stringify(rows.map(r => r.relname).sort()) === JSON.stringify(expected), "Unexpected public relation set.");
  ensure(rows.every(r => r.relkind === "r" && r.relrowsecurity === false && r.relforcerowsecurity === false && (r.relname === "ConversationGuestAccess" ? r.owner === TARGET.role : r.owner !== TARGET.role)), "Unexpected relation ownership/type/security state.");
}
