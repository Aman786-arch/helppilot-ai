export const STATES = Object.freeze(["pending_initialization", "role_creation", "password_reset", "authentication_readiness", "privilege_verification", "activation", "activated", "failed"] as const);
export type State = typeof STATES[number];
export const OPERATIONS = Object.freeze(["inspect_target", "create_nologin", "reset_password", "check_readiness", "inspect_privileges", "enable_login", "final_preflight"] as const);
export type Operation = typeof OPERATIONS[number];
export const FAULTS = Object.freeze(["failed", "uncertain", "incomplete", "wrong_project", "wrong_branch", "wrong_parent", "wrong_endpoint", "wrong_host", "wrong_database", "wrong_role", "wrong_role_oid", "wrong_initial_hash", "wrong_guest_hash", "default_branch", "protected_branch", "unready_branch", "endpoint_overlap", "tls_invalid", "admin_membership", "elevated_capability", "superuser", "create_role", "create_database", "replication", "bypass_rls", "excess_privileges", "missing_privilege", "leaked_secret", "secret_exception", "bootstrap_not_invalidated", "login_enabled_early", "authentication_mismatch", "existing_role"] as const);
export const RECEIPT_FAULTS = Object.freeze(["replayed_receipt", "cross_attempt_receipt", "conflicting_credential", "malformed_receipt"] as const);
export type Fault = typeof FAULTS[number] | typeof RECEIPT_FAULTS[number];
export type FaultPlan = Partial<Record<Operation, Fault>>;
export type Bindings = {
  projectId: string; projectName: string; branchId: string; branchName: string;
  parentBranchId: string; developmentBranchId: string; migrationTestBranchId: string;
  endpointId: string; host: string; developmentHost: string; migrationTestHost: string;
  database: string; role: string; initialSha256: string; guestSha256: string; copiedSchemaSha256: string;
};
export type TraceEntry = Readonly<{ operation: Operation; outcome: "confirmed" | "stopped" }>;
export type Snapshot = Readonly<{
  mode: "offline_mock_only"; liveApproved: false; workflowApproval: "unconfirmed";
  state: State; failedAt: State | null; failure: string | null;
  roleLogin: "absent" | "disabled" | "enabled" | "unknown";
  credential: "none" | "pending_mock" | "verified_mock";
  reconciliationRequired: boolean; trace: readonly TraceEntry[];
}>;
export type Proof = {
  binding: Bindings; tls: boolean; ready: boolean; branchDefault: boolean; branchProtected: boolean;
  roleExists: boolean; roleOid: string | null; login: boolean;
  capabilities: { superuser: boolean; createRole: boolean; createDatabase: boolean; replication: boolean; bypassRls: boolean };
  memberships: string[]; privileges: string[]; copiedObjectsUnchanged: boolean;
  ledger: { initialApplied: boolean; guestApplied: boolean; failedEntry: boolean };
  currentUser: string | null; sessionUser: string | null;
};
export type Receipt = {
  operation: Operation; request: object; attempt: object;
  outcome: "confirmed" | "failed" | "uncertain" | "incomplete";
  proof: Proof; resetComplete: boolean; authenticationReady: boolean;
  bootstrapInvalidated: boolean; credential?: object;
};
