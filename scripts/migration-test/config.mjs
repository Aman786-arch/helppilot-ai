// Local-only diagnostic entry point: no pg, Neon API, preflight, or SQL runner imports.
import { loadLocalEnvironment, inspectConfiguration, formatConfigurationReport, readReviewedMigration, SafetyError } from "./guard.mjs";

try {
  console.log("Source: project-root .env.migration-test.local; file values only, shell test variables ignored.");
  const diagnostics = [];
  const report = inspectConfiguration(loadLocalEnvironment(diagnostics), process.env, diagnostics);
  console.log(formatConfigurationReport(report));
  if (!report.ready) {
    console.log("NOT READY: correct every MISSING/INVALID entry locally. No network or database access was attempted.");
    process.exitCode = 1;
  } else {
    readReviewedMigration();
    console.log("READY FOR READ-ONLY PREFLIGHT: local checks only. Remote identity, credentials, TLS, and database state are not verified.");
  }
} catch (error) {
  console.error(error instanceof SafetyError ? `BLOCKED: ${error.message}` : "BLOCKED: local configuration could not be inspected. Values are not logged.");
  process.exitCode = 1;
}
