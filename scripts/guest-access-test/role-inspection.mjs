import { localConfig, targetIdentity, fingerprints } from "./control-plane.mjs";
import { isolatedConnection, ledger, TABLES } from "./database.mjs";
import { ensure, verifyTls, SafetyError } from "../migration-test/guard.mjs";

// Read-only permission inspection. Deliberately contains no role or grant mutations.
let client;
let stage = "independent isolated target verification";
try {
  fingerprints();
  const target = await targetIdentity(localConfig());
  console.log("PASS Neon API identity: helppilot-dev / guest-access-test, correct parent, distinct direct endpoint, database and administrative login.");
  const connection = await isolatedConnection(target); client = connection.client;
  stage = "certificate-verified read-only PostgreSQL identity";
  await client.connect(); verifyTls(client.connection.stream, target);
  await client.query("BEGIN READ ONLY");
  const identity = (await client.query(`SELECT current_database() AS database, current_user AS login, session_user AS session_login,
    current_setting('transaction_read_only') AS read_only, current_setting('default_transaction_read_only') AS default_read_only,
    current_setting('server_version_num')::integer AS version, current_setting('createrole_self_grant') AS self_grant,
    pg_is_in_recovery() AS in_recovery`)).rows[0];
  ensure(identity.database === "helppilot_dev" && identity.login === target.role && identity.session_login === target.role && identity.read_only === "on" && identity.default_read_only === "on" && !identity.in_recovery, "Actual read-only database/session identity mismatch.");
  console.log(`PASS database/login identity, TLS certificate and hostname; PostgreSQL ${Math.floor(identity.version/10000)}.${identity.version%10000}.`);
  stage = "role memberships, ownership and grant-option inspection";
  const proposedRole = "helppilot_guest_migration_runner";
  const existing = (await client.query("SELECT oid FROM pg_roles WHERE rolname=$1", [proposedRole])).rows;
  console.log(`Suggested login already exists: ${existing.length ? "YES; do not overwrite" : "NO"}.`);
  const capabilities = (await client.query(`WITH RECURSIVE held(oid) AS (
      SELECT oid FROM pg_roles WHERE rolname=current_user UNION SELECT m.roleid FROM pg_auth_members m JOIN held ON m.member=held.oid)
    SELECT bool_or(r.rolcreaterole) AS create_role, bool_or(r.rolsuper) AS superuser,
      count(*) FILTER(WHERE r.rolsuper OR r.rolcreaterole OR r.rolcreatedb OR r.rolreplication OR r.rolbypassrls)::integer AS administrative_roles
    FROM held JOIN pg_roles r ON r.oid=held.oid`)).rows[0];
  ensure(capabilities.create_role || capabilities.superuser, "Administrative login cannot create a restricted SQL role.");
  console.log("PASS administrative connection has role-creation capability; its elevated memberships remain unchanged.");
  const schema = (await client.query(`SELECT n.nspname, pg_get_userbyid(n.nspowner)=current_user AS owned_directly,
    pg_has_role(current_user,n.nspowner,'USAGE') AS owner_access,
    has_schema_privilege(current_user,n.oid,'USAGE WITH GRANT OPTION') AS grant_usage,
    has_schema_privilege(current_user,n.oid,'CREATE WITH GRANT OPTION') AS grant_create
    FROM pg_namespace n WHERE n.nspname='public'`)).rows[0];
  ensure(schema?.owner_access || (schema?.grant_usage && schema?.grant_create), "Public schema permissions cannot be delegated safely by this login.");
  console.log("PASS public schema ownership/grant options permit scoped USAGE and CREATE grants without ownership transfer.");
  const objects = (await client.query(`SELECT c.relname, pg_get_userbyid(c.relowner)=current_user AS owned_directly,
    pg_has_role(current_user,c.relowner,'USAGE') AS owner_access,
    has_table_privilege(current_user,c.oid,'SELECT WITH GRANT OPTION') AS grant_select,
    has_table_privilege(current_user,c.oid,'INSERT WITH GRANT OPTION') AS grant_insert,
    has_table_privilege(current_user,c.oid,'UPDATE WITH GRANT OPTION') AS grant_update,
    has_column_privilege(current_user,c.oid,'id','REFERENCES WITH GRANT OPTION') AS grant_reference_id,
    COALESCE((SELECT bool_or(a.grantee=0 AND a.privilege_type IN ('SELECT','INSERT','UPDATE','DELETE','REFERENCES')) FROM aclexplode(c.relacl) a),false) AS public_access
    FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind='r'`)).rows;
  ensure(JSON.stringify(objects.map(r=>r.relname).sort()) === JSON.stringify([...TABLES,"_prisma_migrations"].sort()), "Unexpected copied tables or guest migration already applied.");
  const conversation = objects.find(r=>r.relname==="Conversation"), migrationLedger = objects.find(r=>r.relname==="_prisma_migrations");
  ensure(conversation && migrationLedger, "Required existing objects are missing.");
  const references = (await client.query(`SELECT bool_and(has_column_privilege(current_user,'public."Conversation"',name,'REFERENCES WITH GRANT OPTION')) AS can_grant
    FROM unnest(ARRAY['workspaceId','id','customerId']) name`)).rows[0].can_grant;
  ensure(references, "Cannot safely delegate exact Conversation reference columns.");
  ensure(migrationLedger.owner_access || (migrationLedger.grant_select && migrationLedger.grant_insert && migrationLedger.grant_update), "Cannot safely delegate controlled migration-ledger privileges.");
  console.log("PASS Conversation REFERENCES(workspaceId,id,customerId) can be granted without changing table ownership.");
  console.log("PASS existing migration ledger supports scoped SELECT/INSERT/UPDATE grants without changing its owner.");
  console.log(`Public application/ledger DML or REFERENCES ACLs: ${objects.some(r=>r.public_access)?"PRESENT; requires separate review":"NONE"}.`);
  await ledger(client,false);
  console.log("PASS only the reviewed initial migration is recorded; guest migration remains unapplied.");
  console.log("PASS scoped permission delegation is feasible without table ownership or database CREATE. Actual restricted login verification uses the dedicated additive preflight.");
  console.log("STOP read-only inspection: no role, grant, ownership, migration or fixture writes executed.");
} catch(error) {
  const code=typeof error?.code==="string" && /^[0-9A-Z_]{2,40}$/.test(error.code)?error.code:"UNAVAILABLE";
  console.error(`BLOCKED role inspection stage: ${stage}; sanitized code: ${code}.`);
  if(error instanceof SafetyError) console.error(error.message);
  process.exitCode=1;
} finally {if(client){await client.query("ROLLBACK").catch(()=>{});await client.end().catch(()=>{});}}
