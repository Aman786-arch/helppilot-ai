# Neon support draft — restricted SQL role initialization fails at COMMIT

Status: sanitized local draft only, NOT SENT. Intended for an authenticated Neon support channel. No account/project/branch/endpoint/database/role identifiers, private hostnames, connection strings, passwords, verifiers, secret parameters, user rows, raw error context or password-bearing SQL are included.

Hello Neon Support,

We need official guidance after a single restricted SQL-login bootstrap attempt on an isolated child branch running PostgreSQL 18.7. Existing application roles and credentials must remain unchanged. We have stopped all role/password mutations and will not reproduce the failure to gather diagnostics.

The attempted login had LOGIN and explicitly disabled superuser, database creation, role creation, replication, RLS bypass and inheritance. No memberships were assigned. Proposed privileges were limited to database CONNECT, schema USAGE/CREATE, REFERENCES on three columns of one existing parent table, and controlled migration-ledger SELECT plus column-scoped INSERT/UPDATE. No ownership transfer or application-data grants were requested.

Our trusted Node client generated a password privately, derived a SCRAM-SHA-256 verifier locally, and used that verifier as the SQL password input in one explicit transaction over certificate-verified direct TLS. Role creation, grants and in-transaction attribute/permission checks completed; COMMIT then returned SQLSTATE XX000. The client stopped, attempted rollback, closed, and retained the private local credential without retry or rotation. Raw server messages were suppressed to avoid secret disclosure, so we do not have a captured underlying HTTP status, source routine or operation correlation ID.

We subsequently found the [Manage roles documentation](https://neon.com/docs/manage/roles) stating that hashed password input is unsupported. We recognize this input choice was incompatible and will not replay it. [Issue #12986](https://github.com/neondatabase/neon/issues/12986) reports similar COMMIT behavior, but we do not claim it establishes our exact failure cause.

Independent read-only reconciliation found the login absent from pg_roles, absent from the API branch-role list, and HTTP 404 for the exact-role GET. No attempted-login sessions, prepared transactions in the target database, or orphan ACL references were found. The copied schema/owners/constraints/indexes and initial-only migration ledger remain unchanged; the pending migration was never applied. No business-data statements or fixture writes were performed.

We do not infer full external authentication/control-plane consistency from PostgreSQL rollback or API role absence. Public upstream role-forwarding code describes pre-commit forwarding; we cannot establish that this was the deployed failing path.

Could you please advise:

1. Does unsupported client-generated SCRAM input explain this failure timing? Can you identify the original rejection from existing provider-side evidence without replaying our role/password operation?
2. Which supported first-password initialization flow creates a SQL-managed restricted login without administrative membership and without exposing usable credentials through SQL Editor/history, command history, managed statement/error/audit logs, query statistics, proxy or forwarding telemetry?
3. What explicit redaction guarantees cover successful statements, failures and internal forwarding? Please distinguish TLS transport and encrypted storage from log/history protection.
4. The official scoped-role SDK source mentions an initial password while NOLOGIN, a reset step and subsequent login enablement; it also warns about bootstrap-value logging. Is that flow supported for this migration-only grant set without schema-wide table/default grants? What guarantees apply to its bootstrap and final secrets, failure states and identifier reconciliation?
5. What non-secret read-only evidence or provider operation status confirms authentication-plane convergence after this failed COMMIT? We have no recorded correlation identifier; what existing diagnostics can safely locate the event without requesting password-bearing SQL or secret logs?
6. What state must be confirmed before any separately authorized retry? We are not authorizing a reset, role recreation, grant change, forwarding bypass, endpoint restart or database mutation through this report.

We can provide necessary target identifiers separately through a verified private support channel after confirming handling requirements. Please do not request passwords, SCRAM verifiers, tokens, connection strings, full SQL contexts or raw secret-bearing logs.

Thank you.
