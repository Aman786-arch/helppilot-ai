import { MINIMUM_PRIVILEGES, MOCK_ROLE_OID, requireCondition } from "./policy";
import { OPERATIONS, type Bindings, type FaultPlan, type Operation, type Proof, type Receipt } from "./types";

type MockRole = { owner: object; login: boolean; handle?: object; uncertain: boolean; active: boolean; receipt?: Receipt };
/** Process-memory only. There is deliberately no persistence, cleanup or reset API. */
export function createMockRegistry() { return new Map<string, MockRole>(); }

/** Closed in-memory adapter. No SDK, URLs, environment, filesystem, network or SQL executor. */
export function makeMockProvider(target: Bindings, faults: FaultPlan, registry: ReturnType<typeof createMockRegistry>) {
  const attempt: object = Object.freeze(Object.create(null));
  // PostgreSQL roles are branch-scoped: changing endpoint/database cannot bypass this key.
  const key = JSON.stringify([target.projectId, target.branchId, target.role]);
  let cursor = 0, previous: Receipt | undefined;
  const owned = () => {
    const role = registry.get(key);
    requireCondition(role && role.owner === attempt && !role.uncertain, "ROLE_ATTEMPT_CONFLICT");
    return role;
  };
  function proof(): Proof {
    const role = registry.get(key), exists = !!role, login = role?.login ?? false;
    return {
      binding: { ...target }, tls: true, ready: true, branchDefault: false, branchProtected: false,
      roleExists: exists, roleOid: exists ? MOCK_ROLE_OID : null, login,
      capabilities: { superuser: false, createRole: false, createDatabase: false, replication: false, bypassRls: false },
      memberships: [], privileges: [...MINIMUM_PRIVILEGES], copiedObjectsUnchanged: true,
      ledger: { initialApplied: true, guestApplied: false, failedEntry: false }, currentUser: login ? target.role : null, sessionUser: login ? target.role : null,
    };
  }
  return Object.freeze({
    attempt,
    acceptsCredential(value: unknown) {
      const role = registry.get(key);
      return !!role && role.owner === attempt && !role.uncertain && role.handle !== undefined && value === role.handle;
    },
    markUncertain() { const role = registry.get(key); if (role && role.owner === attempt) role.uncertain = true; },
    requiresReconciliation() { const role = registry.get(key); return !!role && (role.uncertain || !role.active); },
    complete() { const role = owned(); requireCondition(role.login && cursor === OPERATIONS.length, "ACTIVATION_INCOMPLETE"); role.active = true; },
    call(operation: Operation, request: object): Receipt {
      requireCondition(operation === OPERATIONS[cursor], "INVALID_OPERATION_ORDER");
      if (operation === "inspect_target") requireCondition(!registry.get(key)?.uncertain, "ROLE_RECONCILIATION_REQUIRED");
      if (operation === "create_nologin") {
        requireCondition(!registry.has(key), "DUPLICATE_ROLE_CREATION");
        // Synchronous reservation is atomic within this mock universe; a losing attempt cannot mutate it.
        registry.set(key, { owner: attempt, login: false, uncertain: false, active: false });
      }
      if (operation !== "inspect_target") owned();
      if (operation === "reset_password") {
        const role = owned(); requireCondition(!role.handle && !role.login, "RESET_ALREADY_ATTEMPTED");
        role.handle = Object.freeze(Object.create(null)); // Opaque mock capability, not password material.
      }
      if (operation === "enable_login") { const role = owned(); requireCondition(!!role.handle && !role.login, "ACTIVATION_INCOMPLETE"); role.login = true; }
      const role = registry.get(key), handle = role && role.owner === attempt ? role.handle : undefined;
      const receipt: Receipt = { operation, request, attempt, outcome: "confirmed", proof: proof(), resetComplete: !!handle, authenticationReady: !!handle, bootstrapInvalidated: !!handle, ...(handle ? { credential: handle } : {}) };
      const fault = faults[operation], p = receipt.proof;
      switch (fault) {
        case "failed": case "uncertain": case "incomplete": receipt.outcome = fault; break;
        case "wrong_project": p.binding.projectId = "project-offline-foreign"; break;
        case "wrong_branch": p.binding.branchId = "br-offline-foreign"; break;
        case "wrong_parent": p.binding.parentBranchId = "br-offline-foreign"; break;
        case "wrong_endpoint": p.binding.endpointId = "ep-offline-foreign"; break;
        case "wrong_host": p.binding.host = "ep-offline-foreign.prototype.invalid"; break;
        case "wrong_database": p.binding.database = "foreign"; break;
        case "wrong_role": p.binding.role = "foreign"; break;
        case "wrong_role_oid": p.roleOid = "mock-role-foreign"; break;
        case "wrong_initial_hash": p.binding.initialSha256 = "0".repeat(64); break;
        case "wrong_guest_hash": p.binding.guestSha256 = "0".repeat(64); break;
        case "default_branch": p.branchDefault = true; break;
        case "protected_branch": p.branchProtected = true; break;
        case "unready_branch": p.ready = false; break;
        case "endpoint_overlap": p.binding.host = target.developmentHost; break;
        case "tls_invalid": p.tls = false; break;
        case "admin_membership": p.memberships = ["neon_superuser"]; break;
        case "elevated_capability": p.capabilities.bypassRls = true; break;
        case "superuser": p.capabilities.superuser = true; break;
        case "create_role": p.capabilities.createRole = true; break;
        case "create_database": p.capabilities.createDatabase = true; break;
        case "replication": p.capabilities.replication = true; break;
        case "bypass_rls": p.capabilities.bypassRls = true; break;
        case "excess_privileges": p.privileges.push("unrelated:ALL"); break;
        case "missing_privilege": p.privileges.pop(); break;
        case "leaked_secret": Object.assign(receipt, { password: "SENSITIVE_MOCK_SENTINEL_DO_NOT_EMIT" }); break;
        case "secret_exception": throw new Error("SENSITIVE_MOCK_SENTINEL_DO_NOT_EMIT password=mock-private-value");
        case "bootstrap_not_invalidated": receipt.bootstrapInvalidated = false; break;
        case "login_enabled_early": p.login = true; if (role && role.owner === attempt) role.login = true; break;
        case "authentication_mismatch": p.currentUser = "foreign"; break;
        case "existing_role": p.roleExists = true; p.roleOid = MOCK_ROLE_OID; break;
        case "malformed_receipt": Object.assign(p, { login: "untrusted" }); break;
        case "replayed_receipt": requireCondition(previous, "STALE_RECEIPT"); return previous;
        case "cross_attempt_receipt": {
          const replay = role?.receipt;
          requireCondition(replay && replay.attempt !== attempt, "STALE_RECEIPT"); return replay;
        }
        case "conflicting_credential": receipt.credential = [...registry.values()].find(other => other.owner !== attempt && other.handle)?.handle ?? Object.freeze(Object.create(null)); break;
      }
      cursor++;
      previous = receipt;
      if (role && role.owner === attempt) role.receipt = receipt;
      return receipt;
    },
  });
}
