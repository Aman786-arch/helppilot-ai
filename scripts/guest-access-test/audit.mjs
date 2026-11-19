import { localConfig, targetIdentity } from "./control-plane.mjs";
import { isolatedConnection, ledger, TABLES, prisma } from "./database.mjs";
import { SafetyError, ensure, verifyTls } from "../migration-test/guard.mjs";
let client;
try {
  const target=await targetIdentity(localConfig());
  const connection=await isolatedConnection(target); client=connection.client;
  await client.connect(); verifyTls(client.connection.stream,target);
  await client.query("BEGIN READ ONLY");
  const identity=(await client.query(`SELECT current_database() AS database, current_user AS login, session_user AS session_login,
    current_setting('server_version_num') AS version, current_setting('transaction_read_only') AS read_only`)).rows[0];
  ensure(identity.database==="helppilot_dev" && identity.login===target.role && identity.session_login===target.role && identity.read_only==="on", "Read-only audit database/login identity mismatch.");
  console.log("PASS isolated database, login, TLS certificate and hostname identity; transaction is read-only.");
  const version=Number(identity.version);
  ensure(Number.isInteger(version) && version>=150000, "Unsupported PostgreSQL version.");
  console.log(`PostgreSQL ${Math.floor(version/10000)}.${version%10000}`);
  const powers=(await client.query(`WITH RECURSIVE held(oid) AS (SELECT oid FROM pg_roles WHERE rolname=current_user UNION SELECT m.roleid FROM pg_auth_members m JOIN held ON m.member=held.oid)
    SELECT bool_or(r.rolsuper) AS superuser, bool_or(r.rolcreaterole) AS create_role, bool_or(r.rolcreatedb) AS create_database,
      bool_or(r.rolreplication) AS replication, bool_or(r.rolbypassrls) AS bypass_rls FROM held JOIN pg_roles r ON r.oid=held.oid`)).rows[0];
  for(const [name,flag] of Object.entries(powers)) console.log(`Role guard ${name}: ${flag?"FAIL (direct or inherited power)":"PASS"}`);
  console.log("INFO administrative audit does not authorize writes; use the separate column-scoped additive preflight for the restricted login.");
  const relations=(await client.query(`SELECT c.relname,c.relkind FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p','v','m','S','f','c')`)).rows;
  ensure(relations.every(r=>r.relkind==='r') && JSON.stringify(relations.map(r=>r.relname).sort())===JSON.stringify([...TABLES,'_prisma_migrations'].sort()), "Unexpected copied public relations.");
  console.log("PASS copied nine application tables and ledger; guest-access table is absent.");
  await ledger(client,false);
  console.log("PASS exactly the reviewed initial migration is recorded successfully; guest-access migration is unapplied.");
  await client.query("ROLLBACK");
  prisma(target,connection.uri,"diff","artifacts/guest-migration/foundation.prisma");
  console.log("PASS read-only Prisma schema comparison matches the foundation. Audit performed no writes.");
}catch(error){
  const code=typeof error?.code==='string' && /^[0-9A-Z_]{2,40}$/.test(error.code)?error.code:'UNAVAILABLE';
  console.error(`BLOCKED read-only audit; sanitized code: ${code}.`);
  if(error instanceof SafetyError)console.error(error.message);
  process.exitCode=1;
}finally{if(client){await client.query("ROLLBACK").catch(()=>{});await client.end().catch(()=>{});}}
