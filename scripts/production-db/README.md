# Reviewed production database operation helpers

These scripts preserve the reviewed one-time schema/role operations and their
offline policy tests. They are not application startup, build or deployment
hooks. Importing the JavaScript helpers does not execute their live entrypoints.
Each live operation requires separate explicit authorization and the pinned
HelpPilot project/branch/database; do not rerun completed operations.

`activate-runtime-sql.ps1` and `runtime-sql-operation.mjs` implement the final
restricted SQL runtime-role workflow. `credential-capture.ps1` provides the
CurrentUser DPAPI, private-pipe, restricted-ACL and create-new storage helpers.
The earlier scoped-role workflow and `runtime-login-narrowing.proposed.sql` are
historical designs, superseded by the restricted SQL operation. They are not
activation instructions for Google OAuth.

Local `owner-schema-*.json` files are private attempt reservations/receipts.
They are ignored by Git and must be retained locally to prevent accidental
replay. Production role credentials and evidence remain encrypted outside Git.
Never commit receipts, environment files, decrypted credentials or generated
artifacts. Do not remove operation markers to bypass a replay guard.

See [the production authentication record](../../docs/production-auth-phase-1.md)
for completed operations, accepted managed-log risk and offline test evidence.
