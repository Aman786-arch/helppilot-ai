import pg from "pg";
import { validateArguments, loadLocalEnvironment, validateConfiguration, readReviewedMigration, clientOptions, ensure, SafetyError } from "./guard.mjs";
import { fetchNeonIdentity, readOnlyPreflight } from "./preflight.mjs";
import { runIntegrationScenarios } from "./scenarios.mjs";
import { formatFailure, trackConnectionStages } from "./diagnostics.mjs";

// Explicit entry point only. No application imports this runner.
let client;
let stage = "local safety checks";
try {
  const mode = validateArguments(process.argv.slice(2));
  const diagnostics = [];
  const config = validateConfiguration(loadLocalEnvironment(diagnostics), process.env, diagnostics);
  const reviewedSql = readReviewedMigration();
  stage = "independent Neon identity verification";
  await fetchNeonIdentity(config); // Fail before constructing a DB connection if branch identity is unknown.
  console.log("PASS independently verified non-default migration-test endpoint identity.");
  stage = "certificate-verified read-only database preflight";
  client = new pg.Client(clientOptions(config));
  client.on("error", () => {}); // Never emit raw server errors/queries/credentials to stdout/stderr.
  trackConnectionStages(client, value => { stage = value; });
  await client.connect();
  await readOnlyPreflight(client, config, value => { stage = value; });
  console.log("PASS TLS, actual database/login, role privileges, empty migration state, and reviewed fingerprint.");
  if (mode === "integration") {
    stage = "final independent target recheck";
    await fetchNeonIdentity(config);
    ensure(readReviewedMigration() === reviewedSql, "The reviewed migration changed during preflight.");
    // Repeat all SQL checks on the SAME verified connection immediately before writes.
    await readOnlyPreflight(client, config, value => { stage = value; });
    stage = "rollback-only integration transaction";
    await client.query("BEGIN READ WRITE");
    try {
      // Transaction-local settings only; never change the session/server's default read-only mode.
      await client.query("SET LOCAL search_path = public");
      await client.query("SET LOCAL statement_timeout = '30s'");
      await client.query("SET LOCAL lock_timeout = '5s'");
      await client.query(reviewedSql); // Exactly one reviewed file; hardening is ALREADY embedded.
      await runIntegrationScenarios(client, reviewedSql);
    } finally {
      await client.query("ROLLBACK"); // No COMMIT code path exists in this runner.
    }
    console.log("PASS integration transaction rolled back. No migration ledger was created or updated.");
  }
} catch (error) {
  // Server errors can embed SQL, parameter values, role names, or credentials. Do not print them.
  console.error(formatFailure(error, stage));
  if (error instanceof SafetyError) console.error(`BLOCKED: ${error.message}`); // Controlled guard literals/reports only.
  process.exitCode = 1;
} finally {
  if (client) await client.end().catch(() => {});
}
