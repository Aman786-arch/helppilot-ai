import { readFileSync } from "node:fs";
import { SafetyError, MIGRATION_FILE } from "./guard.mjs";

// Only identifiers already public in the checked-in migration may be printed.
const migration = readFileSync(MIGRATION_FILE, "utf8");
const knownConstraints = new Set([...migration.matchAll(/(?:CONSTRAINT|CREATE UNIQUE INDEX) "([^"]+)"/g)].map(match => match[1]));
const restrictDeleteConstraints = new Set([...migration.matchAll(/ADD CONSTRAINT "([^"]+)" FOREIGN KEY [^\r\n]+ ON DELETE RESTRICT ON UPDATE/g)].map(match => match[1]));
function constraintName(name) { return knownConstraints.has(name) ? name : "UNAVAILABLE_OR_UNRECOGNIZED"; }

/** Only referenced-parent RESTRICT deletions use this version-specific expectation. */
export function restrictDeleteExpectation(serverVersion, constraint) {
  const version = typeof serverVersion === "string" && /^[0-9]{6}$/.test(serverVersion) ? Number(serverVersion) : serverVersion;
  if (!Number.isInteger(version) || version < 150000 || version >= 190000) {
    throw new SafetyError("RESTRICT deletion expectations require a verified PostgreSQL 15-18 server version; review unsupported versions explicitly.");
  }
  if (!restrictDeleteConstraints.has(constraint)) throw new SafetyError("Expected deletion constraint must be an ON DELETE RESTRICT foreign key in the reviewed migration.");
  return { code: version >= 180000 ? "23001" : "23503", constraint };
}

// Inputs used in diagnostics are source-controlled test labels and expected codes only.
export function sqlstate(error) {
  return typeof error?.code === "string" && /^[0-9A-Z]{5}$/.test(error.code) ? error.code : "UNAVAILABLE";
}

export class IntegrationFailure extends SafetyError {
  constructor(label, expected, actual, error, recoveryError, context = {}) {
    super(`Subtest: ${label}\nStatement stage: ${context.stage ?? "scenario setup, assertions, or cleanup"}\nOperation type: ${context.operation ?? "UNAVAILABLE"}\nExpected: ${expected}\nExpected SQLSTATE: ${context.code ?? "UNAVAILABLE"}\nExpected constraint: ${constraintName(context.constraint)}\nActual category: ${actual}\nPostgreSQL SQLSTATE: ${sqlstate(error)}\nActual SQLSTATE: ${sqlstate(error)}\nActual constraint: ${constraintName(error?.constraint)}\nSavepoint recovery: ${recoveryError ? `FAILED; SQLSTATE: ${sqlstate(recoveryError)}` : context.recovered ? "SUCCEEDED (rollback and release)" : "NOT ATTEMPTED_OR_NOT_ESTABLISHED"}`);
  }
}

export async function expectConstraintRejection(client, { label, savepoint, text, values, code, constraint }) {
  if (!/^hp_reject_[0-9]+$/.test(savepoint)) throw new SafetyError("Invalid internal savepoint name.");
  const expected = `reject with SQLSTATE ${code}${constraint ? " and the specified constraint" : ""}`;
  const context = { stage: "intended forbidden operation", operation: text.match(/^\s*(INSERT|UPDATE|DELETE)\b/i)?.[1].toUpperCase() ?? "UNAVAILABLE", code, constraint };
  try { await client.query(`SAVEPOINT ${savepoint}`); }
  catch (error) { throw new IntegrationFailure(label, expected, "SAVEPOINT_CREATION_FAILED", error, undefined, { ...context, stage: "savepoint creation" }); }
  let error;
  let result;
  try { result = await client.query(text, values); } catch (failure) { error = failure; }
  const actual = !error ? result?.rowCount === 0 ? "OPERATION_SUCCEEDED_WITH_NO_TARGET_ROWS" : "FORBIDDEN_OPERATION_SUCCEEDED"
    : error.code === "25P02" ? "TRANSACTION_ALREADY_ABORTED"
      : error.code !== code ? "UNEXPECTED_SQLSTATE"
        : constraint && error.constraint !== constraint ? "UNEXPECTED_CONSTRAINT" : "EXPECTED_REJECTION";
  try {
    await client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);
    await client.query(`RELEASE SAVEPOINT ${savepoint}`);
  } catch (recoveryError) {
    throw new IntegrationFailure(label, expected, actual, error, recoveryError, { ...context, stage: "savepoint recovery after intended operation" });
  }
  if (actual !== "EXPECTED_REJECTION") throw new IntegrationFailure(label, expected, actual, error, undefined, { ...context, recovered: true });
}
