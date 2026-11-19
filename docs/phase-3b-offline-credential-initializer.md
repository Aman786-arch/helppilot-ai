# Offline restricted-role credential initialization prototype

This prototype models a proposed workflow, not an approved Neon procedure. It is isolated from the existing bootstrap, preflight, private configuration and customer HTTP endpoints. It creates no actual roles, passwords or connections. A simulated `activated` state means only that mock proofs passed; it cannot enable any application feature.

## Run locally

```sh
npm run prototype:credential-init
npm run test:credential-init-prototype
```

An optional synthetic fault demonstrates a terminal failure:

```sh
npm run prototype:credential-init -- --fault=reset_password:uncertain
```

The command accepts no live mode, provider, credential, URL or environment-file argument. Unknown arguments are rejected without echoing them. The compilation harness uses the installed TypeScript compiler and writes generated modules only under ignored `artifacts/credential-init-prototype/`. Runtime modules have no filesystem, environment, network, SQL or external-provider imports. The adapter is constructed internally, with no injectable live executor. No existing private credentials are read, overwritten or reused.

## Explicit state transitions

| State | Required mock evidence before advancing |
| --- | --- |
| `pending_initialization` | Exact isolated target, reviewed migration pins, initial-only ledger, unchanged copied schema, absent dedicated role |
| `role_creation` | Confirmed NOLOGIN creation, stable role identity, no elevated capabilities or memberships, exact minimum privilege set |
| `password_reset` | Confirmed provider-generated password reset while NOLOGIN; receive only an opaque in-memory mock credential handle |
| `authentication_readiness` | Reset complete, provider authentication readiness and previous bootstrap credential invalidation confirmed |
| `privilege_verification` | Repeat exact identity, NOLOGIN, least-privilege and readiness checks |
| `activation` | Simulated LOGIN enablement followed by an independent mock final preflight, including exact current/session role identities |
| `activated` | Terminal simulated success; credential status is explicitly `verified_mock` |
| `failed` | Terminal stop; repeated advance calls perform no further operations |

All operation receipts bind project, branch, parent, distinct development/migration-test identities, endpoint, database, role, both migration SHA256 values and copied-schema fingerprint. Only synthetic offline IDs and reserved `.prototype.invalid` hosts are accepted. These bindings exercise policy; they do not independently verify any real infrastructure. Regression tests hash both actual migration files against the reviewed pins.

Every uncertain, incomplete, mismatched or failed receipt stops execution. There is no retry, cleanup, deletion or rotation path. Any provider failure invalidates cached LOGIN assurance: the terminal snapshot reports `unknown`, including contradictory read receipts and failed final preflight after attempted LOGIN enablement. It never assumes that the earlier expected NOLOGIN state still holds. After attempted creation, the snapshot requires manual reconciliation; no rollback or automatic revocation is implied.

The default initializer shares a process-local, mock-only role registry. Roles are keyed by exact project/branch/role identity, so an endpoint alias cannot bypass a reservation. Creation reserves the role synchronously; a competing attempt that previously observed absence cannot overwrite it, reset its credential or poison the winner's entry. Failed/uncertain attempts quarantine their own reservation. Later attempts remain blocked and require reconciliation; there is no registry cleanup API. This is in-memory simulation only: it provides no cross-process coordination or durable recovery guarantee.

Each receipt is bound to its exact operation, a fresh opaque request object and an opaque attempt identity, in addition to all target bindings. Replayed receipts fail validation even when the target matches. Credential handles must match the owning attempt's registry entry and the originally issued handle throughout readiness, privilege verification and activation. Handles and request/attempt objects are never included in snapshots.

Tests can explicitly create a fresh mock universe using `createOfflineSimulation()`. Initializers created within that scope share its registry; creating a new scope does not reconcile any previous scope or real infrastructure. Neither registry nor provider can be injected into an initializer. Configuration defaults apply only when properties are absent; explicit null, undefined and other invalid property values fail before adapter creation.

Snapshots and CLI output expose only controlled states, failure codes and operation names. They do not serialize provider receipts, supplied arguments, raw exceptions, bindings or opaque credential handles. No actual credential is generated or persisted. Private credential-file replacement and atomic activation are intentionally not implemented.

## Scope and tests

`types.ts` defines states and receipts; `policy.ts` defines strict bindings and privilege checks; `mock-provider.ts` contains only an in-memory adapter and shared role registry; `machine.ts` owns transitions. `load.mjs` and `run.mjs` compile and demonstrate the mock. `prototype.test.mjs` covers target and role mismatch, administrative capabilities/membership, extra/missing privileges, client SCRAM rejection, leaked fields/exceptions, incomplete resets, uncertain results, contradictory/malformed LOGIN evidence, final preflight failure, immutable snapshots and terminal behavior. It also tests interleaved/queued attempts, duplicate creation, quarantine across attempts, stale and cross-attempt receipts, conflicting credential handles, endpoint aliases and explicit invalid configuration. A child process denies built-in/provider imports and network globals while completing the simulation. A static runtime import/capability check guards against accidental live dependencies.

These are offline regression guards, not a sandbox against malicious future source changes. Existing foundation/additive preflight runners, migration SQL, private files and the hard-disabled guest-chat HTTP gate remain unchanged.

## Unresolved Neon requirements before any live implementation

The prior XX000 failure used a client-generated SCRAM verifier. Its connection to Neon's password-forwarding issue remains a hypothesis, not an established cause. The prior role-absence observations do not prove external authentication/control-plane convergence.

Obtain official confirmation that a SQL-created NOLOGIN role can be initialized using a supported provider password reset, without implicit administrative membership, premature LOGIN enablement or exposure of plaintext secrets. Confirm reset completion semantics, whether NOLOGIN is preserved, provider authentication readiness evidence, invalidation of any bootstrap credential and reconciliation after uncertain outcomes. Authentication cannot be proven by a real NOLOGIN login attempt; the mock readiness receipt is a placeholder for a documented provider guarantee. A real restricted-login preflight would still be required after controlled activation.

Console/CLI/API role creation cannot be substituted merely because password generation works: default administrative memberships and reset side effects must satisfy the unchanged privilege guard. No method is approved for live execution by this prototype.

The smallest next step is provider guidance plus offline adapter-contract tests for the documented response and failure semantics. Any future live adapter, secret storage/activation protocol and operational recovery procedure require separate review and authorization. Retain the existing failed-attempt private file untouched; a future approved attempt needs a separate protected pending credential artifact, independently verified target bindings and explicit final promotion. Do not retry the old bootstrap or deploy the guest migration from this prototype.
