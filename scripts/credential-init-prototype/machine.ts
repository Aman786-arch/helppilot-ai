import { createMockRegistry, makeMockProvider } from "./mock-provider";
import { parseOptions, PrototypeStop, requireCondition, verifyPrivileges, verifyReceipt, verifyRole } from "./policy";
import type { Operation, Snapshot, State, TraceEntry } from "./types";

/** Simulation only. No provider injection, activation hook, credential sink or live-mode flag exists. */
const defaultRegistry = createMockRegistry();
export function createOfflineInitializer(input: unknown = {}) { return initialize(input, defaultRegistry); }

/** A fresh mock universe for isolated tests. Neither registry nor provider is injectable. */
export function createOfflineSimulation() {
  const registry = createMockRegistry();
  return Object.freeze({ createInitializer(input: unknown = {}) { return initialize(input, registry); } });
}

function initialize(input: unknown, registry: ReturnType<typeof createMockRegistry>) {
  let state: State = "pending_initialization", failedAt: State | null = null, failure: string | null = null;
  let roleLogin: Snapshot["roleLogin"] = "unknown", credential: Snapshot["credential"] = "none", reconciliationRequired = false;
  let credentialHandle: object | undefined;
  const trace: TraceEntry[] = [];
  let options: ReturnType<typeof parseOptions> | undefined, adapter: ReturnType<typeof makeMockProvider> | undefined;
  function stop(code: string) {
    adapter?.markUncertain();
    failedAt = state; state = "failed"; failure = code;
    reconciliationRequired = trace.some(e => e.operation === "create_nologin") || adapter?.requiresReconciliation() === true;
  }
  try { options = parseOptions(input); adapter = makeMockProvider(options.target, options.faults, registry); }
  catch (error) { stop(error instanceof PrototypeStop ? error.code : "INVALID_INPUT"); }
  function snapshot(): Snapshot {
    return Object.freeze({ mode: "offline_mock_only", liveApproved: false, workflowApproval: "unconfirmed", state, failedAt, failure, roleLogin, credential, reconciliationRequired,
      trace: Object.freeze(trace.map(entry => Object.freeze({ ...entry }))) });
  }
  function advance(): Snapshot {
    if (state === "failed" || state === "activated") return snapshot();
    let operation: Operation | undefined;
    try {
      requireCondition(options && adapter, "INVALID_INPUT");
      const invoke = (name: Operation) => {
        operation = name; trace.push({ operation: name, outcome: "stopped" });
        const request: object = Object.freeze(Object.create(null));
        const receipt = adapter!.call(name, request);
        verifyReceipt(receipt, options!.target, { operation: name, request, attempt: adapter!.attempt });
        return receipt;
      };
      const confirmed = () => { trace[trace.length - 1] = { operation: operation!, outcome: "confirmed" }; };
      switch (state) {
        case "pending_initialization": {
          const receipt = invoke("inspect_target");
          requireCondition(receipt.proof.roleExists === false && receipt.proof.roleOid === null && receipt.proof.login === false, "ROLE_ALREADY_EXISTS");
          roleLogin = "absent"; confirmed(); state = "role_creation"; break;
        }
        case "role_creation": {
          const receipt = invoke("create_nologin"); verifyRole(receipt.proof, false); verifyPrivileges(receipt.proof);
          roleLogin = "disabled"; confirmed(); state = "password_reset"; break;
        }
        case "password_reset": {
          const receipt = invoke("reset_password"); verifyRole(receipt.proof, false); verifyPrivileges(receipt.proof);
          requireCondition(receipt.resetComplete === true && adapter.acceptsCredential(receipt.credential), "RESET_NOT_CONFIRMED");
          credentialHandle = receipt.credential; credential = "pending_mock"; confirmed(); state = "authentication_readiness"; break;
        }
        case "authentication_readiness": {
          const receipt = invoke("check_readiness"); verifyRole(receipt.proof, false); verifyPrivileges(receipt.proof);
          requireCondition(receipt.resetComplete === true && receipt.authenticationReady === true && receipt.bootstrapInvalidated === true && receipt.credential === credentialHandle && adapter.acceptsCredential(credentialHandle), "AUTH_NOT_READY");
          confirmed(); state = "privilege_verification"; break;
        }
        case "privilege_verification": {
          const receipt = invoke("inspect_privileges"); verifyRole(receipt.proof, false); verifyPrivileges(receipt.proof);
          requireCondition(receipt.resetComplete === true && receipt.authenticationReady === true && receipt.bootstrapInvalidated === true && receipt.credential === credentialHandle && adapter.acceptsCredential(credentialHandle), "AUTH_NOT_READY");
          confirmed(); state = "activation"; break;
        }
        case "activation": {
          const enabled = invoke("enable_login"); verifyRole(enabled.proof, true); verifyPrivileges(enabled.proof);
          requireCondition(enabled.resetComplete === true && enabled.authenticationReady === true && enabled.bootstrapInvalidated === true && enabled.credential === credentialHandle && adapter.acceptsCredential(credentialHandle), "AUTH_NOT_READY");
          roleLogin = "enabled"; confirmed();
          const final = invoke("final_preflight"); verifyRole(final.proof, true); verifyPrivileges(final.proof);
          requireCondition(final.proof.currentUser === options.target.role && final.proof.sessionUser === options.target.role && final.resetComplete === true && final.authenticationReady === true && final.bootstrapInvalidated === true && final.credential === credentialHandle && adapter.acceptsCredential(credentialHandle), "AUTH_IDENTITY_MISMATCH");
          adapter.complete(); confirmed(); credential = "verified_mock"; state = "activated"; break;
        }
      }
    } catch (error) {
      roleLogin = "unknown"; // No cached LOGIN assurance survives an untrusted result, including reads.
      stop(error instanceof PrototypeStop ? error.code : "PROVIDER_EXCEPTION");
    }
    return snapshot();
  }
  return Object.freeze({ snapshot, advance });
}
