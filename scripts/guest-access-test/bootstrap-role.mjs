import { randomBytes, pbkdf2Sync, createHmac, createHash } from "node:crypto";
import { existsSync, unlinkSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { localConfig, targetIdentity, fingerprints } from "./control-plane.mjs";
import { isolatedConnection, ledger, preflight, prisma, TABLES } from "./database.mjs";
import { CREDENTIAL_FILE, saveCredentials, loadCredentials, restrictedConnection, copiedSchemaFingerprint } from "./credentials.mjs";
import { RESTRICTED_ROLE, readPrivilegeState, verifyRequiredPermissions, verifyRoleCapabilities, verifyNoExtraAccess } from "./privileges.mjs";
import { ensure, verifyTls, SafetyError } from "../migration-test/guard.mjs";

let admin, restricted, stage="offline safety tests", transaction=false, fileCreated=false, commitAttempted=false;
try {
  ensure(process.argv.slice(2).join(" ")==="--confirm=guest-access-test --create-restricted-role","Explicit isolated-target and role-creation flags are required.");
  const tests=spawnSync(process.execPath,["--test","scripts/guest-access-test/offline.test.mjs","scripts/guest-access-test/privileges.test.mjs","scripts/guest-access-test/credentials.test.mjs"],{windowsHide:true,encoding:"utf8",timeout:60000});
  ensure(!tests.error && tests.status===0,"Offline additive guard tests must pass before role creation.");
  fingerprints();
  ensure(!existsSync(CREDENTIAL_FILE),"Restricted credential file already exists; refusing to overwrite or rotate credentials.");
  stage="independent Neon identity and TLS verification";
  const base=localConfig(), target=await targetIdentity(base);
  const connection=await isolatedConnection(target); admin=connection.client;
  await admin.connect(); verifyTls(admin.connection.stream,target);
  await admin.query("BEGIN READ ONLY");
  const identity=(await admin.query(`SELECT current_database() AS database,current_user AS login,session_user AS session_login,
    current_setting('transaction_read_only') AS read_only,current_setting('default_transaction_read_only') AS default_read_only,
    current_setting('server_version_num')::integer AS version,pg_is_in_recovery() AS in_recovery`)).rows[0];
  ensure(identity.database==="helppilot_dev" && identity.login===target.role && identity.session_login===target.role && identity.read_only==="on" && identity.default_read_only==="on" && !identity.in_recovery && identity.version>=150000 && identity.version<190000,"Administrative session does not match the verified isolated target.");
  ensure((await admin.query("SELECT 1 FROM pg_roles WHERE rolname=$1",[RESTRICTED_ROLE])).rows.length===0,"Restricted SQL role already exists; refusing to change an existing login.");
  const tables=(await admin.query(`SELECT c.relname,c.relkind,c.relrowsecurity,c.relforcerowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p','v','m','S','f','c')`)).rows;
  ensure(JSON.stringify(tables.map(r=>r.relname).sort())===JSON.stringify([...TABLES,"_prisma_migrations"].sort()) && tables.every(r=>r.relkind==='r' && !r.relrowsecurity && !r.relforcerowsecurity),"Unexpected copied relations, RLS or guest migration state.");
  await ledger(admin,false);
  const copiedHash=await copiedSchemaFingerprint(admin);
  const delegation=(await admin.query(`SELECT
    has_schema_privilege(current_user,'public','USAGE WITH GRANT OPTION') AND has_schema_privilege(current_user,'public','CREATE WITH GRANT OPTION') AS schema_grants,
    has_database_privilege(current_user,current_database(),'CONNECT WITH GRANT OPTION') AS connect_grant,
    bool_and(has_column_privilege(current_user,'public."Conversation"',column_name,'REFERENCES WITH GRANT OPTION')) AS reference_grants
    FROM unnest(ARRAY['workspaceId','id','customerId']) column_name`)).rows[0];
  ensure(delegation.schema_grants && delegation.connect_grant && delegation.reference_grants,"Administrator cannot delegate required scoped privileges.");
  await admin.query("ROLLBACK");
  // Engine diff is read-only and uses only the API-issued isolated URL, never development DATABASE_URL.
  prisma(target,connection.uri,"diff","artifacts/guest-migration/foundation.prisma");
  console.log("PASS offline guards, independently verified isolated identity/TLS, foundation schema/ledger and scoped grant feasibility.");
  stage="final independent recheck before role-only transaction";
  const recheck=await targetIdentity(base);
  ensure(recheck.branchId===target.branchId && recheck.endpointId===target.endpointId && recheck.host===target.host,"Target changed during administrative preflight.");
  fingerprints();
  // Store only this new login's password in the gitignored file. No shell/env export or console output.
  const password=randomBytes(48).toString("base64url");
  saveCredentials(target,password,copiedHash); fileCreated=true;
  const salt=randomBytes(16), salted=pbkdf2Sync(password,salt,4096,32,"sha256");
  const clientKey=createHmac("sha256",salted).update("Client Key").digest();
  const storedKey=createHash("sha256").update(clientKey).digest("base64"),serverKey=createHmac("sha256",salted).update("Server Key").digest("base64");
  const verifier=`SCRAM-SHA-256$4096:${salt.toString("base64")}$${storedKey}:${serverKey}`;
  ensure(/^SCRAM-SHA-256\$4096:[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+$/.test(verifier),"Invalid privately generated SCRAM verifier.");
  stage="isolated role-only bootstrap transaction";
  await admin.query("BEGIN READ WRITE"); transaction=true;
  await admin.query("SET LOCAL search_path=pg_catalog,public");
  const again=(await admin.query("SELECT current_database() AS database,current_user AS login,session_user AS session_login")).rows[0];
  ensure(again.database==="helppilot_dev" && again.login===target.role && again.session_login===target.role,"Administrative identity changed before bootstrap.");
  // Fixed identifier, generated verifier alphabet excludes quotes; never send the plaintext password as SQL.
  await admin.query(`CREATE ROLE helppilot_guest_migration_runner WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT CONNECTION LIMIT 4 PASSWORD '${verifier}'`);
  await admin.query("GRANT CONNECT ON DATABASE helppilot_dev TO helppilot_guest_migration_runner");
  await admin.query("GRANT USAGE,CREATE ON SCHEMA public TO helppilot_guest_migration_runner");
  await admin.query('GRANT REFERENCES ("workspaceId","id","customerId") ON TABLE public."Conversation" TO helppilot_guest_migration_runner');
  await admin.query('GRANT SELECT ON TABLE public."_prisma_migrations" TO helppilot_guest_migration_runner');
  await admin.query('GRANT INSERT ("id","checksum","started_at","migration_name") ON TABLE public."_prisma_migrations" TO helppilot_guest_migration_runner');
  await admin.query('GRANT UPDATE ("applied_steps_count","logs","finished_at") ON TABLE public."_prisma_migrations" TO helppilot_guest_migration_runner');
  const state=await readPrivilegeState(admin,RESTRICTED_ROLE);
  const attributes=(await admin.query(`SELECT rolcanlogin AS can_login,rolsuper AS superuser,rolcreaterole AS create_role,rolcreatedb AS create_database,rolreplication AS replication,rolbypassrls AS bypass_rls FROM pg_roles WHERE rolname=$1`,[RESTRICTED_ROLE])).rows[0];
  verifyRoleCapabilities(attributes,state.memberships); verifyRequiredPermissions(state.permissions);
  ensure(state.memberships.length===0,"New SQL login unexpectedly inherited a role membership.");
  await verifyNoExtraAccess(admin,RESTRICTED_ROLE);
  ensure(await copiedSchemaFingerprint(admin)===copiedHash,"Bootstrap unexpectedly changed copied objects or owners.");
  await ledger(admin,false);
  stage="commit restricted role and scoped grants only"; commitAttempted=true;
  await admin.query("COMMIT"); transaction=false;
  await admin.end(); admin=undefined;
  console.log("PASS restricted SQL login and exact scoped grants committed; private credential saved locally without disclosure.");
  stage="actual restricted-login connection and additive preflight";
  const verified=await targetIdentity(base), credentials=loadCredentials(verified), next=restrictedConnection(verified,credentials);
  restricted=next.client; await restricted.connect();
  const result=await preflight(restricted,next.config,false);
  console.log(`PASS actual restricted current_user/session_user, TLS/hostname, no direct/inherited admin powers, minimal grants, pinned copied owners/schema and initial-only ledger. PostgreSQL ${result.version}.`);
  console.log("STOP successful: no migrate deploy, guest SQL, test fixtures, ownership transfer or unrelated-data grants executed.");
} catch(error) {
  if(admin && transaction) {
    try {await admin.query("ROLLBACK");transaction=false;if(!commitAttempted && fileCreated){unlinkSync(CREDENTIAL_FILE);fileCreated=false;}}catch{}
  }
  const code=typeof error?.code==="string" && /^[0-9A-Z_]{2,40}$/.test(error.code)?error.code:"UNAVAILABLE";
  console.error(`BLOCKED bootstrap stage: ${stage}; sanitized code: ${code}. Raw errors and credentials suppressed.`);
  if(error instanceof SafetyError)console.error(error.message);
  if(commitAttempted)console.error("Role transaction commit was attempted; retain the private config and inspect read-only. Do not retry creation or rotate credentials automatically.");
  process.exitCode=1;
} finally {if(admin)await admin.end().catch(()=>{});if(restricted)await restricted.end().catch(()=>{});}
