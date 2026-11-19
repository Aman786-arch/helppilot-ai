import { ensure } from "../migration-test/guard.mjs";

// Installed Prisma 7.10.1 / engine d1b3f377ca835d73fd50954a5e22128b9ebdd6b8.
export const LEDGER_INSERT = ["id", "checksum", "started_at", "migration_name"];
export const LEDGER_UPDATE = ["applied_steps_count", "logs", "finished_at"];
export const LEDGER_SELECT = ["id", "checksum", "finished_at", "migration_name", "logs", "rolled_back_at", "started_at", "applied_steps_count"];
export const REFERENCE_COLUMNS = ["workspaceId", "id", "customerId"];
export const RESTRICTED_ROLE = "helppilot_guest_migration_runner";

export function verifyAdditivePrivileges(config, identity, memberships, permissions) {
  ensure(identity?.database === "helppilot_dev" && identity.login === config.role && identity.session_login === config.role, "Additive database/session login identity mismatch.");
  ensure(Number.isInteger(Number(identity.version)) && Number(identity.version) >= 150000 && Number(identity.version) < 190000 && identity.schema === "public" && identity.read_only === "on" && identity.default_read_only === "on" && identity.in_recovery === false, "Additive preflight requires PostgreSQL 15-18, public schema, verified writer and read-only session/transaction.");
  verifyRoleCapabilities(identity,memberships);
  verifyRequiredPermissions(permissions);
  // Ownership and database-level CREATE are deliberately not prerequisites.
}
export function verifyRoleCapabilities(identity,memberships) {
  ensure(identity.can_login === true, "Restricted SQL login is not enabled.");
  const forbidden = role => ["superuser", "create_role", "create_database", "replication", "bypass_rls"].some(flag => role?.[flag] !== false);
  ensure(!forbidden(identity), "Restricted login has prohibited or unknown administrative capabilities.");
  ensure(Array.isArray(memberships) && memberships.every(role => !forbidden(role) && typeof role.name === "string" && role.name !== "neon_superuser"), "Inherited or SET-able administrative role membership is prohibited.");
  ensure(memberships.length===0,"This dedicated SQL login must have no inherited or SET-able role memberships.");
}
export function verifyRequiredPermissions(permissions) {
  ensure(permissions?.database_connect === true && permissions.schema_usage === true && permissions.schema_create === true, "Restricted login needs database CONNECT and public schema USAGE/CREATE.");
  for (const column of REFERENCE_COLUMNS) ensure(permissions.references?.[column] === true, "Restricted login lacks an exact Conversation REFERENCES column privilege.");
  for (const column of LEDGER_SELECT) ensure(permissions.ledger_select?.[column] === true, "Restricted login lacks a Prisma ledger SELECT column privilege.");
  for (const column of LEDGER_INSERT) ensure(permissions.ledger_insert?.[column] === true, "Restricted login lacks a Prisma ledger INSERT column privilege.");
  for (const column of LEDGER_UPDATE) ensure(permissions.ledger_update?.[column] === true, "Restricted login lacks a Prisma ledger UPDATE column privilege.");
  ensure(permissions.uuid_execute === true && permissions.advisory_execute === true && permissions.types_usage === true, "Required PostgreSQL built-in function/type privileges are missing.");
}

export async function readPrivilegeState(client, role) {
  const identity = (await client.query(`SELECT current_database() AS database,current_user AS login,session_user AS session_login,current_schema() AS schema,
    current_setting('server_version_num') AS version,current_setting('server_version') AS full_version,
    current_setting('transaction_read_only') AS read_only,current_setting('default_transaction_read_only') AS default_read_only,pg_is_in_recovery() AS in_recovery,
    r.rolcanlogin AS can_login,r.rolsuper AS superuser,r.rolcreaterole AS create_role,r.rolcreatedb AS create_database,r.rolreplication AS replication,r.rolbypassrls AS bypass_rls
    FROM pg_roles r WHERE r.rolname=current_user`)).rows[0];
  // Follow all reachable memberships, including non-inheriting but SET-able roles.
  const memberships = (await client.query(`WITH RECURSIVE held(oid) AS (
    SELECT m.roleid FROM pg_auth_members m JOIN pg_roles r ON r.oid=m.member WHERE r.rolname=$1
    UNION SELECT m.roleid FROM pg_auth_members m JOIN held ON held.oid=m.member)
    SELECT r.rolname AS name,r.rolsuper AS superuser,r.rolcreaterole AS create_role,r.rolcreatedb AS create_database,r.rolreplication AS replication,r.rolbypassrls AS bypass_rls
    FROM held JOIN pg_roles r ON r.oid=held.oid`,[role])).rows;
  const base = (await client.query(`SELECT has_database_privilege($1,current_database(),'CONNECT') AS database_connect,
    has_schema_privilege($1,'public','USAGE') AS schema_usage,has_schema_privilege($1,'public','CREATE') AS schema_create,
    has_function_privilege($1,'pg_catalog.gen_random_uuid()','EXECUTE') AS uuid_execute,
    has_function_privilege($1,'pg_catalog.pg_advisory_lock(bigint)','EXECUTE') AS advisory_execute,
    has_type_privilege($1,'uuid','USAGE') AND has_type_privilege($1,'timestamptz','USAGE') AND has_type_privilege($1,'bpchar','USAGE') AS types_usage`,[role])).rows[0];
  const columns = (await client.query(`SELECT c.relname,a.attname,
    has_column_privilege($1,c.oid,a.attnum,'SELECT') AS can_select,has_column_privilege($1,c.oid,a.attnum,'INSERT') AS can_insert,
    has_column_privilege($1,c.oid,a.attnum,'UPDATE') AS can_update,has_column_privilege($1,c.oid,a.attnum,'REFERENCES') AS can_reference
    FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace JOIN pg_attribute a ON a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped
    WHERE n.nspname='public' AND c.relname IN ('Conversation','_prisma_migrations')`,[role])).rows;
  const map = (table,flag) => Object.fromEntries(columns.filter(c=>c.relname===table).map(c=>[c.attname,c[flag]]));
  return { identity,memberships,permissions:{...base,references:map("Conversation","can_reference"),ledger_select:map("_prisma_migrations","can_select"),ledger_insert:map("_prisma_migrations","can_insert"),ledger_update:map("_prisma_migrations","can_update")} };
}

export async function verifyNoExtraAccess(client, role) {
  const rows = (await client.query(`SELECT c.relname,a.attname,
    has_column_privilege($1,c.oid,a.attnum,'SELECT') AS can_select,has_column_privilege($1,c.oid,a.attnum,'INSERT') AS can_insert,
    has_column_privilege($1,c.oid,a.attnum,'UPDATE') AS can_update,has_column_privilege($1,c.oid,a.attnum,'REFERENCES') AS can_reference
    FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace JOIN pg_attribute a ON a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped
    WHERE n.nspname='public' AND c.relkind='r' AND c.relname<>'ConversationGuestAccess'`,[role])).rows;
  for (const row of rows) {
    ensure(["can_select","can_insert","can_update","can_reference"].every(key=>typeof row[key]==="boolean"),"Unknown object privilege metadata.");
    if(row.relname==="_prisma_migrations") {
      ensure(!row.can_insert || LEDGER_INSERT.includes(row.attname), "Unexpected ledger INSERT column access.");
      ensure(!row.can_update || LEDGER_UPDATE.includes(row.attname), "Unexpected ledger UPDATE column access.");
      ensure(row.can_reference===false,"Unexpected ledger REFERENCES access.");
    } else {
      ensure(!row.can_select && !row.can_insert && !row.can_update,"Restricted migration login must not access unrelated application data.");
      ensure(!row.can_reference || (row.relname==="Conversation" && REFERENCE_COLUMNS.includes(row.attname)),"Unexpected application REFERENCES access.");
    }
  }
  const excess=(await client.query(`SELECT
    has_database_privilege($1,current_database(),'CREATE') AS database_create,
    EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind='r' AND c.relname<>'ConversationGuestAccess' AND
      (pg_get_userbyid(c.relowner)=$1 OR has_table_privilege($1,c.oid,'DELETE') OR has_table_privilege($1,c.oid,'TRUNCATE') OR has_table_privilege($1,c.oid,'TRIGGER'))) AS table_excess`,[role])).rows[0];
  ensure(excess.database_create===false && excess.table_excess===false,"Restricted migration login holds unnecessary database/table control.");
}
