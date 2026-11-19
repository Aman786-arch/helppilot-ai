import { localConfig,targetIdentity,fingerprints } from "./control-plane.mjs";
import { isolatedConnection,ledger,preflight } from "./database.mjs";
import { loadCredentials,restrictedConnection,copiedSchemaFingerprint } from "./credentials.mjs";
import { RESTRICTED_ROLE } from "./privileges.mjs";
import { ensure,verifyTls,SafetyError } from "../migration-test/guard.mjs";
let admin,restricted;
try {
  fingerprints();
  const target=await targetIdentity(localConfig()),credentials=loadCredentials(target),connection=await isolatedConnection(target);
  admin=connection.client;await admin.connect();verifyTls(admin.connection.stream,target);
  await admin.query("BEGIN READ ONLY");
  const identity=(await admin.query("SELECT current_database() AS database,current_user AS login,session_user AS session_login,current_setting('transaction_read_only') AS read_only")).rows[0];
  ensure(identity.database==="helppilot_dev" && identity.login===target.role && identity.session_login===target.role && identity.read_only==="on","Read-only commit-outcome audit identity mismatch.");
  const roles=(await admin.query("SELECT oid FROM pg_roles WHERE rolname=$1",[RESTRICTED_ROLE])).rows;
  console.log(`Role commit outcome: ${roles.length===1?"ROLE EXISTS":"ROLE ABSENT"}.`);
  await ledger(admin,false);
  ensure((await admin.query("SELECT to_regclass('public.\"ConversationGuestAccess\"') IS NULL AS absent")).rows[0].absent,"Guest migration unexpectedly applied.");
  ensure(await copiedSchemaFingerprint(admin)===credentials.copiedSchemaHash,"Copied owners/schema/ledger definition changed.");
  console.log("PASS reviewed initial-only ledger, guest table absent, copied owners/schema/constraints/indexes unchanged.");
  await admin.query("ROLLBACK");await admin.end();admin=undefined;
  if(!roles.length){console.log("BLOCKED role transaction did not persist. No new-login preflight can run. Private config retained without overwriting or retrying role creation.");process.exitCode=2;}
  else {
    const next=restrictedConnection(target,credentials);restricted=next.client;await restricted.connect();
    const result=await preflight(restricted,next.config,false);
    console.log(`PASS actual restricted-role TLS/login/least-privilege preflight; PostgreSQL ${result.version}. No writes performed.`);
  }
}catch(error){
  const code=typeof error?.code==="string" && /^[0-9A-Z_]{2,40}$/.test(error.code)?error.code:"UNAVAILABLE";
  console.error(`BLOCKED read-only role verification; sanitized code: ${code}. Raw server details suppressed.`);
  if(error instanceof SafetyError)console.error(error.message);
  process.exitCode=1;
}finally{if(admin){await admin.query("ROLLBACK").catch(()=>{});await admin.end().catch(()=>{});}if(restricted)await restricted.end().catch(()=>{});}
