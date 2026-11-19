import { readFileSync, lstatSync } from "node:fs";
import { createHash } from "node:crypto";
import { parseEnv } from "node:util";
import { fileURLToPath } from "node:url";
import { checkServerIdentity } from "node:tls";

export const ROOT = fileURLToPath(new URL("../../", import.meta.url));
export const ENV_FILE = new URL("../../.env.migration-test.local", import.meta.url);
export const MIGRATION_FILE = new URL("../../prisma/migrations/20261118000000_initial_foundation/migration.sql", import.meta.url);
export const REVIEWED_SHA256 = "aa09500223b5fe6b5936b7b48313dc311a13318fe6d8d2332124751ec2e54667";
export const TARGET = Object.freeze({ projectName: "helppilot-dev", branchName: "migration-test", database: "helppilot_dev" });
const REQUIRED = ["DATABASE_URL", "CONFIRM_BRANCH", "NEON_API_KEY", "PROJECT_ID", "BRANCH_ID", "ORIGINAL_BRANCH_ID", "ENDPOINT_ID", "EXPECTED_HOST", "EXPECTED_ROLE", "REVIEWED_MIGRATION_SHA256"].map(name => `HELPPILOT_TEST_${name}`);

export class SafetyError extends Error {}
export function ensure(condition, message) { if (!condition) throw new SafetyError(message); }

export function parseLocalEnvironment(text, diagnostics) {
  const seen = new Set();
  const duplicates = new Set();
  for (const line of text.split(/\r?\n/)) {
    const match = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/);
    if (!match) continue;
    if (seen.has(match[1])) duplicates.add(match[1]);
    seen.add(match[1]);
  }
  let values;
  try { values = parseEnv(text); } catch {
    if (!diagnostics) throw new SafetyError("The test-only environment file could not be parsed; values are not logged.");
    diagnostics.push({ reason: "ENV_FILE_PARSE_ERROR" });
    return {};
  }
  const issues = [];
  for (const name of duplicates) issues.push({ name: REQUIRED.includes(name) ? name : undefined, reason: "DUPLICATE_DEFINITION" });
  if (Object.keys(values).some(key => !REQUIRED.includes(key))) issues.push({ reason: "UNRECOGNIZED_VARIABLE_NAMES" });
  if (!diagnostics) ensure(issues.length === 0, "Duplicate or unrecognized variables in the test-only environment file; values are not logged.");
  else diagnostics.push(...issues);
  return values;
}

export function loadLocalEnvironment(diagnostics) {
  let info;
  try { info = lstatSync(ENV_FILE); } catch {
    if (!diagnostics) throw new SafetyError("The test-only environment file is missing.");
    diagnostics.push({ reason: "ENV_FILE_MISSING_OR_UNREADABLE" });
    return {};
  }
  if (!info.isFile() || info.isSymbolicLink()) {
    if (!diagnostics) throw new SafetyError("The test-only environment must be a regular file, not a link.");
    diagnostics.push({ reason: "ENV_FILE_MUST_BE_REGULAR_NOT_LINKED" });
    return {};
  }
  // No process.loadEnvFile, dotenv, shell export, DATABASE_URL fallback, or .env.local read.
  let text;
  try { text = readFileSync(ENV_FILE, "utf8"); } catch {
    if (!diagnostics) throw new SafetyError("The test-only environment file could not be read.");
    diagnostics.push({ reason: "ENV_FILE_MISSING_OR_UNREADABLE" });
    return {};
  }
  return parseLocalEnvironment(text, diagnostics);
}

/** Returns only documented names, status labels, and controlled reason codes; never values. */
export function inspectConfiguration(values, ambient = process.env, diagnostics = []) {
  const rows = REQUIRED.map(name => {
    const value = values[name];
    const missing = typeof value !== "string" || !value.trim();
    const reasons = [];
    if (!missing && /[\r\n\0]/.test(value)) reasons.push("MULTILINE_OR_CONTROL_CHARACTERS");
    if (!missing && value !== value.trim()) reasons.push("WHITESPACE_INSIDE_VALUE");
    if (!missing && /^(?:<.*>|YOUR_[A-Z_]+|REPLACE_ME|PASTE_.*|CHANGE_ME|TODO|placeholder|(?:br|ep)-\.{3})$/i.test(value)) reasons.push("PLACEHOLDER_VALUE");
    return { name, status: missing ? "MISSING" : reasons.length ? "INVALID" : "PRESENT", reasons };
  });
  const rowFor = suffix => rows.find(row => row.name === `HELPPILOT_TEST_${suffix}`);
  const get = suffix => values[`HELPPILOT_TEST_${suffix}`];
  const available = (...names) => names.every(name => rowFor(name).status === "PRESENT");
  const check = (names, condition, reason) => {
    if (!condition) for (const name of names) {
      const row = rowFor(name);
      if (row.status !== "MISSING") { row.status = "INVALID"; row.reasons.push(reason); }
    }
  };
  if (available("CONFIRM_BRANCH")) check(["CONFIRM_BRANCH"], get("CONFIRM_BRANCH") === TARGET.branchName, "CONFIRMATION_MUST_BE_MIGRATION_TEST");
  if (available("REVIEWED_MIGRATION_SHA256")) check(["REVIEWED_MIGRATION_SHA256"], get("REVIEWED_MIGRATION_SHA256") === REVIEWED_SHA256, "REVIEWED_FINGERPRINT_MISMATCH");
  for (const name of ["PROJECT_ID", "BRANCH_ID", "ORIGINAL_BRANCH_ID", "ENDPOINT_ID"]) {
    if (available(name)) check([name], /^[a-z0-9-]{1,60}$/.test(get(name)), "INVALID_NEON_IDENTIFIER_FORMAT");
  }
  for (const name of ["BRANCH_ID", "ORIGINAL_BRANCH_ID"]) {
    if (available(name)) check([name], get(name).startsWith("br-"), "EXPECTED_BRANCH_ID_NOT_NAME");
  }
  if (available("ENDPOINT_ID")) check(["ENDPOINT_ID"], get("ENDPOINT_ID").startsWith("ep-"), "EXPECTED_ENDPOINT_ID");
  if (available("BRANCH_ID", "ORIGINAL_BRANCH_ID")) check(["BRANCH_ID", "ORIGINAL_BRANCH_ID"], get("BRANCH_ID") !== get("ORIGINAL_BRANCH_ID"), "TEST_AND_ORIGINAL_BRANCH_MUST_DIFFER");
  if (available("EXPECTED_HOST")) check(["EXPECTED_HOST"], /^ep-[a-z0-9-]+\.[a-z0-9.-]+\.neon\.tech$/.test(get("EXPECTED_HOST")) && !get("EXPECTED_HOST").includes("-pooler"), "EXPECTED_DIRECT_NEON_HOST");
  if (available("EXPECTED_HOST", "ENDPOINT_ID")) check(["EXPECTED_HOST", "ENDPOINT_ID"], get("EXPECTED_HOST").split(".")[0] === get("ENDPOINT_ID"), "HOST_ENDPOINT_MISMATCH");
  if (available("EXPECTED_ROLE")) check(["EXPECTED_ROLE"], /^[a-z_][a-z0-9_-]{0,62}$/.test(get("EXPECTED_ROLE")), "INVALID_LOGIN_ROLE_FORMAT");
  if (available("DATABASE_URL")) {
    let url, user, password, database;
    try {
      url = new URL(get("DATABASE_URL")); user = decodeURIComponent(url.username);
      password = decodeURIComponent(url.password); database = decodeURIComponent(url.pathname.slice(1));
    } catch { check(["DATABASE_URL"], false, "INVALID_POSTGRESQL_URL"); }
    if (url && user !== undefined && password !== undefined && database !== undefined) {
      check(["DATABASE_URL"], ["postgres:", "postgresql:"].includes(url.protocol) && !url.hash, "EXPECTED_POSTGRESQL_URL_WITHOUT_FRAGMENT");
      check(["DATABASE_URL"], (!url.port || url.port === "5432") && /^ep-[a-z0-9-]+\.[a-z0-9.-]+\.neon\.tech$/.test(url.hostname) && !url.hostname.includes("-pooler"), "EXPECTED_DIRECT_NEON_HOST_AND_PORT");
      check(["DATABASE_URL"], Boolean(user && password) && !/[\r\n\0]/.test(user + password), "EXPECTED_LOGIN_AND_PASSWORD");
      check(["DATABASE_URL"], database === TARGET.database, "EXPECTED_HELPPILOT_TEST_DATABASE");
      const parameters = [...url.searchParams];
      check(["DATABASE_URL"], parameters.length === 1 && parameters[0][0] === "sslmode" && parameters[0][1] === "verify-full", "REQUIRES_ONLY_SSLMODE_VERIFY_FULL");
      if (available("EXPECTED_HOST")) check(["DATABASE_URL", "EXPECTED_HOST"], url.hostname === get("EXPECTED_HOST"), "URL_HOST_PIN_MISMATCH");
      if (available("EXPECTED_ROLE")) check(["DATABASE_URL", "EXPECTED_ROLE"], user === get("EXPECTED_ROLE"), "URL_LOGIN_PIN_MISMATCH");
    }
  }
  const issues = diagnostics.map(issue => ({ reason: issue.reason }));
  for (const issue of diagnostics) {
    const row = rows.find(row => row.name === issue.name);
    if (row) { row.status = "INVALID"; row.reasons.push(issue.reason); }
  }
  if (ambient.NODE_TLS_REJECT_UNAUTHORIZED === "0") issues.push({ reason: "PROCESS_TLS_VERIFICATION_DISABLED" });
  return { rows, issues, ready: rows.every(row => row.status === "PRESENT") && issues.length === 0 };
}

export function formatConfigurationReport(report) {
  return [...report.rows.map(row => `${row.name}: ${row.status}${row.reasons.length ? ` (${row.reasons.join(", ")})` : ""}`),
    ...report.issues.map(issue => `FILE_OR_PROCESS: INVALID (${issue.reason})`)].join("\n");
}

export function validateConfiguration(values, ambient = process.env, diagnostics = []) {
  const report = inspectConfiguration(values, ambient, diagnostics);
  ensure(report.ready, `Local configuration is incomplete or invalid. All required variables:\n${formatConfigurationReport(report)}`);
  const get = name => values[`HELPPILOT_TEST_${name}`];
  const url = new URL(get("DATABASE_URL"));
  return Object.freeze({ projectId: get("PROJECT_ID"), branchId: get("BRANCH_ID"), originalBranchId: get("ORIGINAL_BRANCH_ID"), endpointId: get("ENDPOINT_ID"), host: get("EXPECTED_HOST"), role: get("EXPECTED_ROLE"), password: decodeURIComponent(url.password), apiKey: get("NEON_API_KEY") });
}

export function readReviewedMigration() {
  const bytes = readFileSync(MIGRATION_FILE);
  ensure(createHash("sha256").update(bytes).digest("hex") === REVIEWED_SHA256, "The migration bytes changed. Repeat SQL safety review; do not bypass the fingerprint pin.");
  return bytes.toString("utf8");
}

export function verifyNeonIdentity(config, metadata) {
  const { project, branch, original, endpoint, originalEndpoints, database, role } = metadata;
  ensure(project?.id === config.projectId && project.name === TARGET.projectName, "Neon project identity could not be independently verified.");
  ensure(original?.id === config.originalBranchId && original.project_id === config.projectId && original.default === true, "The pinned original branch must be the independently verified default branch.");
  ensure(branch?.id === config.branchId && branch.project_id === config.projectId && branch.name === TARGET.branchName && branch.default === false && branch.protected === false && branch.current_state === "ready", "The verified target must be a ready, non-default, unprotected migration-test branch.");
  ensure(branch.id !== original.id && branch.parent_id === original.id, "The target must be a distinct child of the pinned original branch.");
  ensure(endpoint?.id === config.endpointId && endpoint.project_id === config.projectId && endpoint.branch_id === branch.id && endpoint.host === config.host && endpoint.type === "read_write" && endpoint.disabled === false, "Neon endpoint-to-branch/host identity could not be independently verified.");
  ensure(Array.isArray(originalEndpoints) && originalEndpoints.length > 0 && originalEndpoints.every(item => item.branch_id === original.id && item.host && item.id !== endpoint.id && item.host !== endpoint.host), "The original branch endpoint identity is missing or overlaps the test endpoint.");
  ensure(database?.branch_id === branch.id && database.name === TARGET.database, "The database is not independently confirmed on the test branch.");
  ensure(role?.branch_id === branch.id && role.name === config.role, "The login role is not independently confirmed on the test branch.");
}

export function clientOptions(config) {
  // No connectionString: node-postgres URL parameters cannot override host/user/SSL settings.
  return {
    host: config.host, port: 5432, user: config.role, password: config.password, database: TARGET.database,
    ssl: { rejectUnauthorized: true, minVersion: "TLSv1.2", servername: config.host, checkServerIdentity },
    options: "-c default_transaction_read_only=on -c search_path=public -c statement_timeout=30000 -c lock_timeout=5000 -c idle_in_transaction_session_timeout=60000",
    application_name: "helppilot-migration-test", connectionTimeoutMillis: 10000, query_timeout: 35000,
  };
}

export function verifyTls(stream, config) {
  ensure(stream?.encrypted === true && stream.authorized === true && !stream.authorizationError, "PostgreSQL TLS/certificate validation was not successful.");
  ensure(["TLSv1.2", "TLSv1.3"].includes(stream.getProtocol?.()), "PostgreSQL TLS must be version 1.2 or newer.");
  ensure(!checkServerIdentity(config.host, stream.getPeerCertificate()), "The PostgreSQL peer certificate does not match the pinned hostname.");
}

export function verifyDatabaseIdentity(config, identity, dangerousRoles, onStage = () => {}) {
  onStage("database selection / login role verification");
  ensure(identity?.database === TARGET.database && identity.login === config.role && identity.session_login === config.role, "The actual database/session login does not match the test target.");
  onStage("PostgreSQL version / public schema / read-only writer verification");
  ensure(Number(identity.version) >= 150000 && identity.schema === "public" && identity.read_only === "on" && identity.default_read_only === "on" && identity.in_recovery === false, "A PostgreSQL 15+ writer, public schema, and a read-only preflight are required.");
  onStage("database/schema permissions");
  ensure(identity.schema_usage === true && identity.schema_create === true && identity.database_create === true && identity.can_login === true, "The pinned test role lacks required database/schema/login privileges.");
  onStage("restricted-role verification");
  ensure(dangerousRoles.length === 0, "Use a dedicated test role without direct or inherited superuser, create-role, create-database, replication, or RLS-bypass powers.");
}

export function verifyFreshState(state, config) {
  ensure(state.relations.every(row => row.relname === "_prisma_migrations" && row.relkind === "r" && row.owner === config.role && row.rls === false && row.force_rls === false), "The target public schema is not empty, or its history table is not an ordinary, owned, non-RLS table. Nothing will be reset.");
  ensure(state.enums.length === 0 && state.routines.length === 0, "Existing public enum types or routines block an initial-migration test.");
  ensure(state.historyRows === 0, "Existing Prisma migration history blocks an initial-migration test.");
}

export function validateArguments(args) {
  const [mode, ...flags] = args;
  ensure(["preflight", "integration"].includes(mode), "Choose preflight or integration explicitly.");
  ensure(new Set(flags).size === flags.length && flags.every(flag => ["--confirm=migration-test", "--allow-test-writes"].includes(flag)), "Unknown or duplicate test-runner flags are not accepted.");
  if (mode === "preflight") ensure(flags.length === 0, "The read-only preflight accepts no write flags.");
  else ensure(flags.includes("--confirm=migration-test") && flags.includes("--allow-test-writes"), "Integration requires both --confirm=migration-test and --allow-test-writes.");
  return mode;
}
