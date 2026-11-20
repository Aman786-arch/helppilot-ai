// Fixed SQL-only operation. Secrets use private pipes/memory only. No retry path.
import { randomBytes, createHash } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import pg from 'pg';
import { target, manifest, api, providerIdentity, identity, roleState, verifySchema } from './deploy-owner-once.mjs';

export const ROLE = 'helppilot_prod_app_runtime';
export const MATRIX = Object.freeze({
  User: { insert: ['id','name','email','emailVerified','image','createdAt','updatedAt'], update: ['emailVerified','updatedAt'] },
  Account: { insert: ['id','accountId','providerId','userId','password','createdAt','updatedAt'] },
  Session: { insert: ['id','expiresAt','token','createdAt','updatedAt','ipAddress','userAgent','userId'], update: ['expiresAt','updatedAt'], delete: true },
  Workspace: { insert: ['id','name','slug','createdAt','updatedAt'] },
  WorkspaceMember: { insert: ['id','workspaceId','userId','role','createdAt','updatedAt','deactivatedAt'] },
});
const ensure = value => { if (!value) throw new Error('CONTROLLED_RUNTIME_CHECK_FAILED'); };
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const quote = name => '"' + name + '"';
export function grantStatements() {
  return [`GRANT CONNECT ON DATABASE "${target.database}" TO "${ROLE}"`, `GRANT USAGE ON SCHEMA public TO "${ROLE}"`, ...Object.entries(MATRIX).flatMap(([table, p]) => [
    `GRANT SELECT ON public.${quote(table)} TO "${ROLE}"`,
    `GRANT INSERT (${p.insert.map(quote).join(',')}) ON public.${quote(table)} TO "${ROLE}"`,
    ...(p.update ? [`GRANT UPDATE (${p.update.map(quote).join(',')}) ON public.${quote(table)} TO "${ROLE}"`] : []),
    ...(p.delete ? [`GRANT DELETE ON public.${quote(table)} TO "${ROLE}"`] : []),
  ])];
}
export function verifyPrivileges(state, login) {
  const r = state.attributes;
  ensure(r && r.rolname === ROLE && r.rolcanlogin === login && !r.rolinherit && !r.rolsuper && !r.rolcreatedb && !r.rolcreaterole && !r.rolreplication && !r.rolbypassrls);
  ensure(state.memberships === 0 && state.ownership === 0 && state.defaults === 0 && state.grantOptions === 0 && state.candidateSessions === 0);
  ensure(state.database.connect && !state.database.create && !state.database.temp && state.schema.usage && !state.schema.create && state.uuid && state.enumUsage);
  ensure(state.tables.length === 11 && state.columns.length > 0);
  for (const t of state.tables) {
    const p = MATRIX[t.table];
    ensure(t.select === Boolean(p) && t.delete === Boolean(p?.delete));
    ensure(!t.insert && !t.update && !t.truncate && !t.references && !t.trigger && !t.maintain);
  }
  for (const c of state.columns) {
    const p = MATRIX[c.table];
    ensure(c.select === Boolean(p) && c.insert === Boolean(p?.insert.includes(c.column)) && c.update === Boolean(p?.update?.includes(c.column)) && !c.references);
  }
  for (const [table, p] of Object.entries(MATRIX)) {
    ensure(state.tables.some(t => t.table === table));
    for (const name of [...p.insert, ...(p.update ?? [])]) ensure(state.columns.some(c => c.table === table && c.column === name));
  }
}
async function privileges(db, ownPid = null) {
  const attributes = (await db.query(`SELECT oid,rolname,rolcanlogin,rolinherit,rolsuper,rolcreatedb,rolcreaterole,rolreplication,rolbypassrls FROM pg_roles WHERE rolname=$1`, [ROLE])).rows[0];
  ensure(attributes);
  const counts = (await db.query(`SELECT
    (SELECT count(*)::int FROM pg_auth_members WHERE member=$1::oid) AS memberships,
    (SELECT count(*)::int FROM pg_class WHERE relowner=$1::oid)+(SELECT count(*)::int FROM pg_namespace WHERE nspowner=$1::oid)+(SELECT count(*)::int FROM pg_type WHERE typowner=$1::oid)+(SELECT count(*)::int FROM pg_proc WHERE proowner=$1::oid)+(SELECT count(*)::int FROM pg_database WHERE datdba=$1::oid) AS ownership,
    (SELECT count(*)::int FROM pg_default_acl d WHERE d.defaclrole=$1::oid OR EXISTS(SELECT 1 FROM aclexplode(d.defaclacl) a WHERE a.grantee=$1::oid)) AS defaults,
    (SELECT count(*)::int FROM pg_class c CROSS JOIN LATERAL aclexplode(c.relacl) a WHERE a.grantee=$1::oid AND a.is_grantable)+(SELECT count(*)::int FROM pg_attribute x CROSS JOIN LATERAL aclexplode(x.attacl) a WHERE a.grantee=$1::oid AND a.is_grantable)+(SELECT count(*)::int FROM pg_namespace n CROSS JOIN LATERAL aclexplode(n.nspacl) a WHERE a.grantee=$1::oid AND a.is_grantable)+(SELECT count(*)::int FROM pg_database d CROSS JOIN LATERAL aclexplode(d.datacl) a WHERE a.grantee=$1::oid AND a.is_grantable) AS "grantOptions",
    (SELECT count(*)::int FROM pg_stat_activity WHERE usesysid=$1::oid AND ($2::int IS NULL OR pid<>$2::int)) AS "candidateSessions"`, [attributes.oid, ownPid])).rows[0];
  const database = (await db.query(`SELECT has_database_privilege($1,current_database(),'CONNECT') AS connect,has_database_privilege($1,current_database(),'CREATE') AS create,has_database_privilege($1,current_database(),'TEMP') AS temp`, [ROLE])).rows[0];
  const schema = (await db.query(`SELECT has_schema_privilege($1,'public','USAGE') AS usage,has_schema_privilege($1,'public','CREATE') AS create`, [ROLE])).rows[0];
  const tables = (await db.query(`SELECT c.relname AS table,has_table_privilege($1,c.oid,'SELECT') AS select,has_table_privilege($1,c.oid,'INSERT') AS insert,has_table_privilege($1,c.oid,'UPDATE') AS update,has_table_privilege($1,c.oid,'DELETE') AS delete,has_table_privilege($1,c.oid,'TRUNCATE') AS truncate,has_table_privilege($1,c.oid,'REFERENCES') AS references,has_table_privilege($1,c.oid,'TRIGGER') AS trigger,has_table_privilege($1,c.oid,'MAINTAIN') AS maintain FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind='r' ORDER BY c.relname`, [ROLE])).rows;
  const columns = (await db.query(`SELECT c.relname AS table,a.attname AS column,has_column_privilege($1,c.oid,a.attnum,'SELECT') AS select,has_column_privilege($1,c.oid,a.attnum,'INSERT') AS insert,has_column_privilege($1,c.oid,a.attnum,'UPDATE') AS update,has_column_privilege($1,c.oid,a.attnum,'REFERENCES') AS references FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace JOIN pg_attribute a ON a.attrelid=c.oid WHERE n.nspname='public' AND c.relkind='r' AND a.attnum>0 AND NOT a.attisdropped ORDER BY c.relname,a.attnum`, [ROLE])).rows;
  const builtins = (await db.query(`SELECT has_function_privilege($1,'pg_catalog.gen_random_uuid()','EXECUTE') AS uuid,NOT EXISTS(SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid=t.typnamespace WHERE n.nspname='public' AND t.typtype='e' AND NOT has_type_privilege($1,t.oid,'USAGE')) AS "enumUsage"`, [ROLE])).rows[0];
  return { attributes, ...counts, database, schema, tables, columns, ...builtins };
}
function options(user, password) {
  return { host: target.host, port: 5432, user, database: target.database, password, ssl: { rejectUnauthorized: true, servername: target.host, minVersion: 'TLSv1.2' }, connectionTimeoutMillis: 12000, query_timeout: 12000, statement_timeout: 10000, lock_timeout: 3000, application_name: 'helppilot-controlled-runtime-sql' };
}
async function owner() {
  providerIdentity();
  let result = api(`/projects/${target.project}/connection_uri`, [`branch_id=${target.branch}`,`endpoint_id=${target.endpoint}`,`database_name=${target.database}`,`role_name=${target.owner}`,'pooled=false']);
  let u = new URL(result.uri);
  ensure(['postgres:', 'postgresql:'].includes(u.protocol) && u.hostname === target.host && (!u.port || u.port === '5432') && decodeURIComponent(u.username) === target.owner && decodeURIComponent(u.pathname.slice(1)) === target.database && u.password && !u.hash);
  const db = new pg.Client(options(target.owner, decodeURIComponent(u.password)));
  result = null; u = null; db.on('error', () => {});
  await db.connect();
  return db;
}
async function snapshot(db, login) {
  verifyPrivileges(await privileges(db), login);
  return oldState(db);
}
async function oldState(db) {
  const state=await roleState(db);
  // The new CONNECT/USAGE entries are authorized; every pre-existing ACL entry
  // and both old-role states must remain identical across this operation.
  state.grants=(await db.query(`SELECT 'database' AS kind,a.grantee,a.grantor,a.privilege_type,a.is_grantable FROM pg_database d CROSS JOIN LATERAL aclexplode(COALESCE(d.datacl,acldefault('d',d.datdba))) a WHERE d.datname=current_database() AND NOT EXISTS(SELECT 1 FROM pg_roles r WHERE r.oid=a.grantee AND r.rolname=$1) UNION ALL SELECT 'schema',a.grantee,a.grantor,a.privilege_type,a.is_grantable FROM pg_namespace n CROSS JOIN LATERAL aclexplode(COALESCE(n.nspacl,acldefault('n',n.nspowner))) a WHERE n.nspname='public' AND NOT EXISTS(SELECT 1 FROM pg_roles r WHERE r.oid=a.grantee AND r.rolname=$1) ORDER BY 1,2,3,4`,[ROLE])).rows;
  return digest(state);
}
async function input() {
  const chunks=[];let size=0;
  for await(const chunk of process.stdin){size+=chunk.length;ensure(size<=8192);chunks.push(chunk);}
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
async function run() {
  const phase=process.argv[2];let db;let runtime;let stage='local-context';let password;let committed=false;let loginEnabled=false;
  let directory;
  try {
    ensure(['create','activate'].includes(phase) && process.argv.length===3);
    ensure(!process.env.NODE_OPTIONS && process.env.NODE_TLS_REJECT_UNAUTHORIZED!=='0' && !process.env.PGOPTIONS);
    const attempt=process.env.HELPPILOT_RUNTIME_OPERATION_ATTEMPT;
    ensure(/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(attempt ?? ''));
    directory=path.join(process.env.LOCALAPPDATA,'HelpPilot','production-db',target.project,ROLE);
    const binding=`${target.project}|${target.branch}|${target.endpoint}|${target.database}|${ROLE}|${attempt}`;
    ensure(readFileSync(path.join(directory,'operation-reserved'),'utf8')===binding);
    ensure(readFileSync(path.join(directory,'reserved'),'utf8')===binding);
    const sql=manifest();
    stage='fresh-owner-preflight';db=await owner();
    await db.query('BEGIN READ ONLY');await identity(db);await verifySchema(db,sql);
    const oldHash=await oldState(db);
    if(phase==='create') {
      ensure(!existsSync(path.join(directory,'created-verified.json')) && !existsSync(path.join(directory,'sql-create-started.json')));
      ensure(!(await db.query('SELECT EXISTS(SELECT 1 FROM pg_roles WHERE rolname=$1) AS exists',[ROLE])).rows[0].exists);
      ensure((await db.query('SELECT rolcreaterole FROM pg_roles WHERE rolname=current_user')).rows[0].rolcreaterole);
      await db.query('ROLLBACK');
      password=randomBytes(48).toString('base64url');
      writeFileSync(path.join(directory,'sql-create-started.json'),JSON.stringify({attempt,phase,at:new Date().toISOString()}),{flag:'wx'});
      stage='create-grant-initialize-transaction';
      await db.query('BEGIN READ WRITE');
      await db.query(`CREATE ROLE "${ROLE}" NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS`);
      for(const statement of grantStatements())await db.query(statement);
      // Only base64url CSPRNG output can enter this fixed password literal. Never emit SQL/errors.
      ensure(/^[A-Za-z0-9_-]{64}$/.test(password));
      await db.query(`ALTER ROLE "${ROLE}" NOLOGIN PASSWORD '${password}'`);
      stage='before-commit-privilege-verification';
      const before=await privileges(db);verifyPrivileges(before,false);
      ensure(await oldState(db)===oldHash);
      await verifySchema(db,sql);
      await db.query('COMMIT');committed=true;
      stage='post-commit-verification';
      await db.query('BEGIN READ ONLY');await identity(db);
      ensure(await snapshot(db,false)===oldHash);await verifySchema(db,sql);
      const after=await privileges(db);ensure(digest(before)===digest(after));
      await db.query('ROLLBACK');
      writeFileSync(path.join(directory,'created-verified.json'),JSON.stringify({attempt,target,role:ROLE,oid:after.attributes.oid,oldHash,privilegeHash:digest(after),matrixHash:digest(MATRIX),login:false}),{flag:'wx'});
      process.stdout.write(JSON.stringify({name:ROLE,branch_id:target.branch,password}));
    } else {
      const proof=JSON.parse(readFileSync(path.join(directory,'created-verified.json'),'utf8'));
      ensure(proof.attempt===attempt && proof.role===ROLE && digest(proof.target)===digest(target) && proof.matrixHash===digest(MATRIX) && proof.oldHash===oldHash);
      ensure(readFileSync(path.join(directory,'completed'),'utf8')==='CAPTURED_NOT_PRIVILEGE_VERIFIED' && existsSync(path.join(directory,'credential.dpapi')));
      const payload=await input();
      ensure(payload.binding===binding && payload.storageVerified===true && /^[A-Za-z0-9_-]{64}$/.test(payload.password));password=payload.password;payload.password=null;
      const before=await privileges(db);verifyPrivileges(before,false);
      ensure(before.attributes.oid===proof.oid && digest(before)===proof.privilegeHash);
      await db.query('ROLLBACK');
      ensure(!existsSync(path.join(directory,'activation-started.json')));
      writeFileSync(path.join(directory,'activation-started.json'),JSON.stringify({attempt,at:new Date().toISOString()}),{flag:'wx'});
      stage='enable-new-role-login';
      await db.query('BEGIN READ WRITE');
      ensure(await snapshot(db,false)===oldHash);
      await db.query(`ALTER ROLE "${ROLE}" LOGIN`);
      ensure(await snapshot(db,true)===oldHash);
      await db.query('COMMIT');loginEnabled=true;
      stage='post-login-owner-verification';
      await db.query('BEGIN READ ONLY');await identity(db);ensure(await snapshot(db,true)===oldHash);await verifySchema(db,sql);await db.query('ROLLBACK');
      stage='one-restricted-connection';
      runtime=new pg.Client(options(ROLE,password));runtime.on('error',()=>{});password=null;
      await runtime.connect();
      const socket=runtime.connection.stream;ensure(socket.encrypted===true && socket.authorized===true && !socket.authorizationError);
      await runtime.query('BEGIN READ ONLY');
      const actual=(await runtime.query(`SELECT current_database() AS database,current_user AS role,session_user AS session,current_setting('server_version_num')::int AS version,pg_is_in_recovery() AS recovery,current_setting('transaction_read_only') AS readonly,pg_backend_pid() AS pid`)).rows[0];
      ensure(actual.database===target.database && actual.role===ROLE && actual.session===ROLE && actual.version>=180000 && actual.version<190000 && !actual.recovery && actual.readonly==='on');
      verifyPrivileges(await privileges(runtime,actual.pid),true);
      await runtime.query('ROLLBACK');await runtime.end();runtime=null;
      await db.query('BEGIN READ ONLY');ensure(await snapshot(db,true)===oldHash);await db.query('ROLLBACK');
      const result={status:'PASS',attempt,target,role:ROLE,created:true,privilegesVerified:true,credentialEncryptedOutsideGit:true,loginEnabled:true,restrictedConnectionTests:1,restrictedConnectionPassed:true,tls:'certificate-chain-and-hostname-verified',oldRolesUnchanged:true,applicationWrites:0,completedAt:new Date().toISOString()};
      writeFileSync(path.join(directory,'activated-verified.json'),JSON.stringify(result,null,2),{flag:'wx'});
      process.stdout.write(JSON.stringify(result));
    }
  } catch {
    // No raw provider/SQL errors, arguments, input, or credentials may escape.
    process.stdout.write(JSON.stringify({status:'BLOCKED',phase,stage,creationCommitted:committed,loginCommitConfirmed:loginEnabled,action:'STOP_NO_RETRY_READONLY_RECONCILIATION_ONLY'}));
    process.exitCode=1;
  } finally {
    password=null;
    if(runtime){await runtime.query('ROLLBACK').catch(()=>{});await runtime.end().catch(()=>{});}
    if(db){await db.query('ROLLBACK').catch(()=>{});await db.end().catch(()=>{});}
  }
}
if(process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url))await run();
