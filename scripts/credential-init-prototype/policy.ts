import { FAULTS, RECEIPT_FAULTS, OPERATIONS, type Bindings, type FaultPlan, type Proof, type Receipt, type Operation } from "./types";

export const INITIAL_SHA = "aa09500223b5fe6b5936b7b48313dc311a13318fe6d8d2332124751ec2e54667";
export const GUEST_SHA = "81ac6d3f794adcb0e886e906fbd614d74758d7139899ee406f7dc2efeb1fca0c";
export const MOCK_ROLE_OID = "mock-role-1";
export const MINIMUM_PRIVILEGES = Object.freeze([
  "database:CONNECT", "schema:public:USAGE", "schema:public:CREATE",
  ...["workspaceId", "id", "customerId"].map(c => `Conversation:REFERENCES:${c}`),
  "_prisma_migrations:SELECT",
  ...["id", "checksum", "started_at", "migration_name"].map(c => `_prisma_migrations:INSERT:${c}`),
  ...["applied_steps_count", "logs", "finished_at"].map(c => `_prisma_migrations:UPDATE:${c}`),
  "builtin:UUID:EXECUTE", "builtin:advisory_lock:EXECUTE", "builtin:types:USAGE",
]);
export class PrototypeStop extends Error { constructor(public readonly code: string) { super(code); } }
export function requireCondition(condition: unknown, code: string): asserts condition { if (!condition) throw new PrototypeStop(code); }

/** Copies data without invoking getters; adapters, functions, symbols and class instances are rejected. */
export function copyData(value: unknown, depth = 0): unknown {
  requireCondition(depth < 16, "INVALID_INPUT");
  if (value === null || typeof value === "string" || typeof value === "boolean") return value;
  requireCondition(typeof value === "object", "INVALID_INPUT");
  const array = Array.isArray(value), proto = Object.getPrototypeOf(value);
  requireCondition(array ? proto === Array.prototype : proto === Object.prototype, "INVALID_INPUT");
  const descriptors = Object.getOwnPropertyDescriptors(value);
  const result: Record<string, unknown> = Object.create(null);
  for (const key of Reflect.ownKeys(descriptors)) {
    requireCondition(typeof key === "string", "INVALID_INPUT");
    if (array && key === "length") continue;
    const property = descriptors[key];
    requireCondition(Object.hasOwn(property, "value") && property.enumerable, "INVALID_INPUT");
    requireCondition(key !== "__proto__" && key !== "constructor" && key !== "prototype", "INVALID_INPUT");
    result[key] = copyData(property.value, depth + 1);
  }
  if (array) {
    const keys = Object.keys(result); requireCondition(keys.every((key, i) => key === String(i)), "INVALID_INPUT");
    return keys.map(key => result[key]);
  }
  return Object.fromEntries(Object.entries(result));
}
function keys(value: object, expected: readonly string[], code: string) {
  requireCondition(Object.keys(value).sort().join("|") === [...expected].sort().join("|"), code);
}
export function syntheticBindings(): Bindings {
  return {
    projectId: "project-offline-fixture", projectName: "helppilot-dev", branchId: "br-offline-guest", branchName: "guest-access-test",
    parentBranchId: "br-offline-development", developmentBranchId: "br-offline-development", migrationTestBranchId: "br-offline-migration",
    endpointId: "ep-offline-guest", host: "ep-offline-guest.prototype.invalid", developmentHost: "ep-offline-development.prototype.invalid", migrationTestHost: "ep-offline-migration.prototype.invalid",
    database: "helppilot_dev", role: "helppilot_guest_migration_runner", initialSha256: INITIAL_SHA, guestSha256: GUEST_SHA, copiedSchemaSha256: "a".repeat(64),
  };
}
export function parseOptions(input: unknown): { target: Bindings; faults: FaultPlan; representation: string } {
  const data = copyData(input) as Record<string, unknown>;
  requireCondition(data && typeof data === "object" && !Array.isArray(data), "INVALID_INPUT");
  requireCondition(Object.keys(data).every(k => ["target", "faults", "representation"].includes(k)), "INVALID_INPUT");
  const target = (Object.hasOwn(data, "target") ? data.target : syntheticBindings()) as Bindings;
  requireCondition(target && typeof target === "object" && !Array.isArray(target), "INVALID_INPUT");
  keys(target, Object.keys(syntheticBindings()), "INVALID_INPUT");
  requireCondition(Object.values(target).every(v => typeof v === "string"), "INVALID_INPUT");
  requireCondition(target.projectName === "helppilot-dev" && target.branchName === "guest-access-test" && target.database === "helppilot_dev" && target.role === "helppilot_guest_migration_runner", "TARGET_MISMATCH");
  requireCondition(target.projectId.startsWith("project-offline-") && [target.branchId, target.parentBranchId, target.migrationTestBranchId].every(id => /^br-offline-[a-z-]+$/.test(id)) && target.endpointId.startsWith("ep-offline-"), "OFFLINE_IDENTITIES_REQUIRED");
  requireCondition(target.parentBranchId === target.developmentBranchId && new Set([target.branchId, target.developmentBranchId, target.migrationTestBranchId]).size === 3, "TARGET_MISMATCH");
  requireCondition([target.host, target.developmentHost, target.migrationTestHost].every(h => /^ep-offline-[a-z-]+\.prototype\.invalid$/.test(h)) && target.host === `${target.endpointId}.prototype.invalid` && new Set([target.host, target.developmentHost, target.migrationTestHost]).size === 3, "OFFLINE_IDENTITIES_REQUIRED");
  requireCondition(target.initialSha256 === INITIAL_SHA && target.guestSha256 === GUEST_SHA && /^[a-f0-9]{64}$/.test(target.copiedSchemaSha256), "TARGET_MISMATCH");
  const faults = (Object.hasOwn(data, "faults") ? data.faults : {}) as FaultPlan;
  requireCondition(faults && typeof faults === "object" && !Array.isArray(faults) && Object.entries(faults).every(([op, fault]) => (OPERATIONS as readonly string[]).includes(op) && ([...FAULTS, ...RECEIPT_FAULTS] as readonly unknown[]).includes(fault)), "INVALID_INPUT");
  const representation = Object.hasOwn(data, "representation") ? data.representation : "provider_generated_mock";
  requireCondition(representation === "provider_generated_mock", "UNSUPPORTED_PASSWORD_REPRESENTATION");
  return { target, faults, representation };
}
export function verifyReceipt(receipt: Receipt, target: Bindings, expected: { operation: Operation; request: object; attempt: object }) {
  requireCondition(receipt && typeof receipt === "object", "MALFORMED_RECEIPT");
  keys(receipt, [...["operation", "request", "attempt", "outcome", "proof", "resetComplete", "authenticationReady", "bootstrapInvalidated"], ...(receipt.credential === undefined ? [] : ["credential"])], "SENSITIVE_PROVIDER_RESPONSE");
  requireCondition(receipt.operation === expected.operation && receipt.request === expected.request && receipt.attempt === expected.attempt, "STALE_RECEIPT");
  requireCondition(receipt.outcome === "confirmed", receipt.outcome === "uncertain" ? "PROVIDER_UNCERTAIN" : receipt.outcome === "incomplete" ? "PROVIDER_INCOMPLETE" : "PROVIDER_FAILED");
  const proof = receipt.proof;
  keys(proof, ["binding", "tls", "ready", "branchDefault", "branchProtected", "roleExists", "roleOid", "login", "capabilities", "memberships", "privileges", "copiedObjectsUnchanged", "ledger", "currentUser", "sessionUser"], "SENSITIVE_PROVIDER_RESPONSE");
  keys(proof.binding, Object.keys(target), "TARGET_MISMATCH");
  requireCondition((Object.keys(target) as (keyof Bindings)[]).every(key => proof.binding[key] === target[key]), "TARGET_MISMATCH");
  requireCondition(proof.tls === true && proof.ready === true && proof.branchDefault === false && proof.branchProtected === false, "TARGET_MISMATCH");
  keys(proof.capabilities, ["superuser", "createRole", "createDatabase", "replication", "bypassRls"], "SENSITIVE_PROVIDER_RESPONSE");
  requireCondition(Object.values(proof.capabilities).every(flag => flag === false) && Array.isArray(proof.memberships) && proof.memberships.length === 0, "UNSAFE_ROLE");
  keys(proof.ledger, ["initialApplied", "guestApplied", "failedEntry"], "SENSITIVE_PROVIDER_RESPONSE");
  requireCondition(proof.copiedObjectsUnchanged === true && proof.ledger.initialApplied === true && proof.ledger.guestApplied === false && proof.ledger.failedEntry === false, "SCHEMA_OR_LEDGER_MISMATCH");
}
export function verifyRole(proof: Proof, login: boolean) {
  requireCondition(proof.roleExists === true && proof.roleOid === MOCK_ROLE_OID && proof.login === login, "ROLE_IDENTITY_MISMATCH");
}
export function verifyPrivileges(proof: Proof) {
  requireCondition(Array.isArray(proof.privileges) && proof.privileges.length === MINIMUM_PRIVILEGES.length && new Set(proof.privileges).size === proof.privileges.length && MINIMUM_PRIVILEGES.every(p => proof.privileges.includes(p)), "PRIVILEGE_MISMATCH");
}
