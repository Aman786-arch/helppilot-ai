// One authorized schema deployment. No role/password/grant mutation or retry path.
import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import pg from 'pg';

const root = fileURLToPath(new URL('../../', import.meta.url));
const target = Object.freeze({ project: 'divine-cherry-48818402', branch: 'br-holy-shape-bcf1dcdl', endpoint: 'ep-tiny-frog-bcpo274z', host: 'ep-tiny-frog-bcpo274z.c-16.us-east-1.aws.neon.tech', database: 'helppilot_prod', owner: 'helppilot_prod_owner' });
const migrations = [
  ['20261118000000_initial_foundation', 'aa09500223b5fe6b5936b7b48313dc311a13318fe6d8d2332124751ec2e54667'],
  ['20261119000000_conversation_guest_access', '81ac6d3f794adcb0e886e906fbd614d74758d7139899ee406f7dc2efeb1fca0c'],
];
const roles = ['helppilot_prod_migrator', 'helppilot_prod_runtime'];
const neon = 'C:/Users/amana/AppData/Roaming/npm/node_modules/neon/dist/cli.js';
const attemptFile = path.join(root, 'scripts/production-db/owner-schema-attempt.json');
const receiptFile = path.join(root, 'scripts/production-db/owner-schema-result.json');
const startedFile = path.join(root, 'scripts/production-db/owner-schema-started.json');
const hash = value => createHash('sha256').update(value).digest('hex');
const check = value => { if (!value) throw new Error('CONTROLLED_CHECK_FAILED'); };
const jsonEqual = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const cleanEnv = {};
for (const key of ['SystemRoot', 'WINDIR', 'TEMP', 'TMP', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'USERNAME', 'USERDOMAIN', 'PATH']) {
  if (process.env[key]) cleanEnv[key] = process.env[key];
}
function manifest() {
  const dir = path.join(root, 'prisma/migrations');
  check(jsonEqual(readdirSync(dir).sort(), ['migration_lock.toml', ...migrations.map(m => m[0])].sort()));
  check(readFileSync(path.join(dir, 'migration_lock.toml'), 'utf8').trim() === 'provider = "postgresql"');
  const sql = migrations.map(([name, digest]) => {
    const location = path.join(dir, name);
    check(jsonEqual(readdirSync(location), ['migration.sql']));
    const bytes = readFileSync(path.join(location, 'migration.sql'));
    check(hash(bytes) === digest);
    return bytes.toString('utf8');
  }).join('\n');
  check(JSON.parse(readFileSync(path.join(root, 'node_modules/prisma/package.json'))).version === '7.10.1');
  check(JSON.parse(readFileSync(path.join(root, 'node_modules/@prisma/engines/package.json'))).version === '7.10.1');
  check(JSON.parse(readFileSync(path.resolve(neon, '../../package.json'))).version === '9.7.2');
  return sql;
}
function api(route, query = []) {
  check(route.startsWith(`/projects/${target.project}`));
  const preload = 'data:text/javascript,' + encodeURIComponent("const f=globalThis.fetch;globalThis.fetch=(input,init={})=>f(input,{...init,redirect:'error'});");
  const args = ['--import', preload, neon, 'api', route, '--method', 'GET', '--output', 'json', '--no-analytics', '--no-color'];
  for (const q of query) args.push('--query', q);
  const result = spawnSync(process.execPath, args, { env: cleanEnv, cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 30000, maxBuffer: 65536, windowsHide: true });
  check(!result.error && result.status === 0);
  return JSON.parse(result.stdout);
}
function providerIdentity() {
  const { project } = api(`/projects/${target.project}`);
  check(project.id === target.project && project.name === 'helppilot-prod' && project.pg_version === 18 && project.region_id === 'aws-us-east-1');
  const { branch } = api(`/projects/${target.project}/branches/${target.branch}`);
  check(branch.id === target.branch && branch.project_id === target.project && branch.name === 'production' && branch.current_state === 'ready');
  const { endpoint } = api(`/projects/${target.project}/endpoints/${target.endpoint}`);
  check(endpoint.id === target.endpoint && endpoint.branch_id === target.branch && endpoint.project_id === target.project && endpoint.host === target.host && endpoint.type === 'read_write' && !endpoint.disabled);
  const { database } = api(`/projects/${target.project}/branches/${target.branch}/databases/${target.database}`);
  check(database.name === target.database && database.branch_id === target.branch && database.owner_name === target.owner);
}
async function identity(client) {
  const socket = client.connection.stream;
  check(socket.encrypted === true && socket.authorized === true && !socket.authorizationError);
  const row = (await client.query(`SELECT current_database() AS database,current_user AS login,session_user AS session,current_setting('server_version_num')::int AS version,pg_is_in_recovery() AS recovery,current_setting('transaction_read_only') AS readonly,current_setting('default_transaction_read_only') AS default_readonly,(SELECT pg_get_userbyid(datdba) FROM pg_database WHERE datname=current_database()) AS owner,(SELECT pg_get_userbyid(nspowner) FROM pg_namespace WHERE nspname='public') AS schema_owner,has_schema_privilege(current_user,'public','USAGE') AS usage,has_schema_privilege(current_user,'public','CREATE') AS create,has_database_privilege(current_user,current_database(),'CREATE') AS database_create,(SELECT count(*)::int FROM pg_event_trigger) AS event_triggers`)).rows[0];
  check(row.database === target.database && row.login === target.owner && row.session === target.owner && row.owner === target.owner && row.schema_owner === 'pg_database_owner' && row.version >= 180000 && row.version < 190000 && !row.recovery && row.readonly === 'on' && row.default_readonly === 'off' && row.usage && row.create && row.database_create && row.event_triggers === 0);
  return row;
}
async function roleState(client) {
  const rows = (await client.query(`SELECT oid,rolname,rolcanlogin,rolinherit,rolsuper,rolcreatedb,rolcreaterole,rolreplication,rolbypassrls,rolconnlimit,rolvaliduntil::text,rolconfig FROM pg_roles WHERE rolname=ANY($1::text[]) ORDER BY rolname`, [roles])).rows;
  check(rows.length === 2 && rows.every(r => !r.rolcanlogin && !r.rolinherit && !r.rolsuper && !r.rolcreatedb && !r.rolcreaterole && !r.rolreplication && !r.rolbypassrls));
  const memberships = (await client.query(`SELECT roleid,member,grantor,admin_option,inherit_option,set_option FROM pg_auth_members WHERE member=ANY($1::oid[]) OR roleid=ANY($1::oid[]) ORDER BY roleid,member,grantor`, [rows.map(r => r.oid)])).rows;
  // An owner's ADMIN link TO a restricted role does not elevate that role.
  // Reject memberships held BY either restricted role; preserve all edges exactly.
  check(memberships.every(m => !rows.some(r => String(r.oid) === String(m.member))));
  const ownership = (await client.query(`SELECT (SELECT count(*)::int FROM pg_class WHERE relowner=ANY($1::oid[]))+(SELECT count(*)::int FROM pg_type WHERE typowner=ANY($1::oid[]))+(SELECT count(*)::int FROM pg_namespace WHERE nspowner=ANY($1::oid[]))+(SELECT count(*)::int FROM pg_proc WHERE proowner=ANY($1::oid[])) AS count`, [rows.map(r => r.oid)])).rows[0];
  check(ownership.count === 0);
  const grants = (await client.query(`SELECT 'database' AS kind,datname AS object,datacl::text AS acl FROM pg_database WHERE datname=current_database() UNION ALL SELECT 'schema',nspname,nspacl::text FROM pg_namespace WHERE nspname='public' ORDER BY 1,2`)).rows;
  const defaults = (await client.query(`SELECT oid,defaclrole,defaclnamespace,defaclobjtype,defaclacl::text FROM pg_default_acl ORDER BY oid`)).rows;
  const ownerDefaults = (await client.query(`SELECT count(*)::int AS count FROM pg_default_acl WHERE defaclrole=(SELECT oid FROM pg_roles WHERE rolname=current_user)`)).rows[0];
  check(ownerDefaults.count === 0);
  const tableGrants = (await client.query(`SELECT count(*)::int AS count FROM pg_class c CROSS JOIN LATERAL aclexplode(c.relacl) a WHERE a.grantee=ANY($1::oid[])`, [rows.map(r => r.oid)])).rows[0];
  check(tableGrants.count === 0);
  return { rows, memberships, ownership, grants, defaults, tableGrants, ownerDefaults };
}
async function empty(client) {
  const row = (await client.query(`SELECT (SELECT count(*)::int FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public') AS relations,(SELECT count(*)::int FROM pg_type c JOIN pg_namespace n ON n.oid=c.typnamespace WHERE n.nspname='public') AS types,(SELECT count(*)::int FROM pg_proc c JOIN pg_namespace n ON n.oid=c.pronamespace WHERE n.nspname='public') AS routines,to_regclass('public._prisma_migrations') IS NOT NULL AS ledger`)).rows[0];
  check(row.relations === 0 && row.types === 0 && row.routines === 0 && row.ledger === false);
}
async function verifySchema(client, sql) {
  const tables = [...sql.matchAll(/CREATE TABLE "([^"]+)"/g)].map(m => m[1]);
  const expectedTables = [...tables, '_prisma_migrations'].sort();
  const actualTables = (await client.query(`SELECT c.relname,pg_get_userbyid(c.relowner) AS owner,c.relkind,c.relrowsecurity,c.relforcerowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind<>'i' ORDER BY c.relname`)).rows;
  check(jsonEqual(actualTables.map(r => r.relname).sort(), expectedTables) && actualTables.every(r => r.relkind === 'r' && r.owner === target.owner && !r.relrowsecurity && !r.relforcerowsecurity));
  const constraints = (await client.query(`SELECT conname,contype,convalidated,pg_get_constraintdef(c.oid) AS definition FROM pg_constraint c JOIN pg_namespace n ON n.oid=c.connamespace WHERE n.nspname='public' ORDER BY conname`)).rows;
  const expectedConstraints = [...sql.matchAll(/CONSTRAINT "([^"]+)"/g)].map(m => m[1]).concat('_prisma_migrations_pkey').sort();
  // PostgreSQL 18 also exposes generated NOT NULL constraints in this catalog.
  const structural = constraints.filter(r => r.contype !== 'n');
  check(jsonEqual(structural.map(r => r.conname).sort(), expectedConstraints) && constraints.every(r => r.convalidated));
  const foreignKeys = (await client.query(`SELECT c.conname,t.relname AS child,p.relname AS parent,c.confdeltype,c.confupdtype,ARRAY(SELECT a.attname::text FROM unnest(c.conkey) WITH ORDINALITY k(num,ord) JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=k.num ORDER BY k.ord) AS child_columns,ARRAY(SELECT a.attname::text FROM unnest(c.confkey) WITH ORDINALITY k(num,ord) JOIN pg_attribute a ON a.attrelid=c.confrelid AND a.attnum=k.num ORDER BY k.ord) AS parent_columns FROM pg_constraint c JOIN pg_class t ON t.oid=c.conrelid JOIN pg_class p ON p.oid=c.confrelid JOIN pg_namespace n ON n.oid=c.connamespace WHERE n.nspname='public' AND c.contype='f'`)).rows;
  const expectedForeignKeys = [...sql.matchAll(/ALTER TABLE "([^"]+)" ADD CONSTRAINT "([^"]+)" FOREIGN KEY \(([^)]+)\) REFERENCES "([^"]+)"\(([^)]+)\) ON DELETE (CASCADE|RESTRICT) ON UPDATE (CASCADE|RESTRICT)/g)];
  const columns = text => [...text.matchAll(/"([^"]+)"/g)].map(m => m[1]);
  check(foreignKeys.length === expectedForeignKeys.length && expectedForeignKeys.every(m => foreignKeys.some(r => r.conname === m[2] && r.child === m[1] && r.parent === m[4] && jsonEqual(r.child_columns, columns(m[3])) && jsonEqual(r.parent_columns, columns(m[5])) && r.confdeltype === (m[6] === 'CASCADE' ? 'c' : 'r') && r.confupdtype === (m[7] === 'CASCADE' ? 'c' : 'r'))));
  const indexes = (await client.query(`SELECT c.relname,i.indisvalid,i.indisready,pg_get_userbyid(c.relowner) AS owner FROM pg_index i JOIN pg_class c ON c.oid=i.indexrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' ORDER BY c.relname`)).rows;
  const expectedIndexes = [...sql.matchAll(/CREATE (?:UNIQUE )?INDEX "([^"]+)"/g)].map(m => m[1]).concat(tables.map(t => t + '_pkey'), '_prisma_migrations_pkey').sort();
  check(jsonEqual(indexes.map(r => r.relname).sort(), expectedIndexes) && indexes.every(r => r.indisvalid && r.indisready && r.owner === target.owner));
  const enums = (await client.query(`SELECT t.typname,pg_get_userbyid(t.typowner) AS owner,array_agg(e.enumlabel::text ORDER BY e.enumsortorder) AS labels FROM pg_type t JOIN pg_namespace n ON n.oid=t.typnamespace JOIN pg_enum e ON e.enumtypid=t.oid WHERE n.nspname='public' GROUP BY t.oid ORDER BY t.typname`)).rows;
  const expectedEnums = [...sql.matchAll(/CREATE TYPE "([^"]+)" AS ENUM \(([^;]+)\);/g)].map(m => ({ name: m[1], labels: [...m[2].matchAll(/'([^']+)'/g)].map(x => x[1]) })).sort((a,b) => a.name.localeCompare(b.name));
  check(enums.length === expectedEnums.length && expectedEnums.every(e => enums.some(r => r.typname === e.name && r.owner === target.owner && jsonEqual(r.labels, e.labels))));
  const ledger = (await client.query(`SELECT migration_name,checksum,finished_at IS NOT NULL AS finished,rolled_back_at IS NULL AS not_rolled_back,applied_steps_count FROM public._prisma_migrations ORDER BY migration_name`)).rows;
  check(ledger.length === 2 && ledger.every((r,i) => r.migration_name === migrations[i][0] && r.checksum === migrations[i][1] && r.finished && r.not_rolled_back && r.applied_steps_count >= 1));
  return { tables: actualTables.length, enums: enums.length, constraints: structural.length, indexes: indexes.length, ledger };
}

// Import-safe read-only helpers; importing never launches a deployment.
export { target, cleanEnv, manifest, api, providerIdentity, identity, roleState, verifySchema };

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
let client;
let stage = 'offline-manifest';
let executionStarted = false;
let commandExit = null;
let attempt = randomUUID();
try {
  check(process.cwd().toLowerCase() === path.resolve(root).toLowerCase());
  check(!process.env.NODE_OPTIONS && process.env.NODE_TLS_REJECT_UNAUTHORIZED !== '0' && !process.env.PGOPTIONS);
  const sql = manifest();
  if (jsonEqual(process.argv.slice(2), ['--offline-check'])) {
    console.log(JSON.stringify({ status: 'OFFLINE_MANIFEST_PASS', prisma: '7.10.1', migrations }));
  } else {
    const continueUnstarted = '--continue-unstarted=0cd7f011-efe7-4bd6-a2ac-3bd900ac750a';
    check(jsonEqual(process.argv.slice(2), ['--execute-authorized']) || jsonEqual(process.argv.slice(2), [continueUnstarted]));
    stage = 'attempt-reservation';
    check(!existsSync(receiptFile) && !existsSync(startedFile));
    if (process.argv[2] === continueUnstarted) {
      // The first invocation returned executionStarted=false; no migration was launched.
      // Continue that reserved attempt only, retaining the original reservation.
      const reserved = JSON.parse(readFileSync(attemptFile, 'utf8'));
      check(reserved.attempt === continueUnstarted.split('=')[1] && jsonEqual(reserved.target, target) && jsonEqual(reserved.migrations, migrations));
      attempt = reserved.attempt;
    } else {
      writeFileSync(attemptFile, JSON.stringify({ attempt, target, migrations, reservedAt: new Date().toISOString() }), { flag: 'wx' });
    }
    stage = 'fresh-provider-identity';
    providerIdentity();
    stage = 'private-existing-owner-retrieval';
    let result = api(`/projects/${target.project}/connection_uri`, [`branch_id=${target.branch}`, `endpoint_id=${target.endpoint}`, `database_name=${target.database}`, `role_name=${target.owner}`, 'pooled=false']);
    let uri = new URL(result.uri);
    check(['postgres:', 'postgresql:'].includes(uri.protocol) && uri.hostname === target.host && (!uri.port || uri.port === '5432') && decodeURIComponent(uri.username) === target.owner && decodeURIComponent(uri.pathname.slice(1)) === target.database && uri.password && !uri.hash);
    client = new pg.Client({ host: target.host, port: 5432, user: target.owner, database: target.database, password: decodeURIComponent(uri.password), ssl: { rejectUnauthorized: true, servername: target.host, minVersion: 'TLSv1.2' }, connectionTimeoutMillis: 12000, query_timeout: 15000, statement_timeout: 12000, application_name: 'helppilot-authorized-schema-verification' });
    const migrationUri = new URL(`postgresql://${target.host}:5432/${target.database}`);
    migrationUri.username = target.owner;
    migrationUri.password = decodeURIComponent(uri.password);
    migrationUri.search = 'sslmode=require&sslaccept=strict&schema=public';
    result = null; uri = null;
    client.on('error', () => {});
    stage = 'fresh-tls-sql-preflight';
    await client.connect();
    await client.query('BEGIN READ ONLY');
    const beforeIdentity = await identity(client);
    await empty(client);
    const beforeRoles = await roleState(client);
    await client.query('ROLLBACK');
    check(sql === manifest());
    stage = 'single-prisma-migrate-deploy';
    writeFileSync(startedFile, JSON.stringify({ attempt, startedAt: new Date().toISOString(), executionsAllowed: 1 }), { flag: 'wx' });
    executionStarted = true;
    console.log(JSON.stringify({ status: 'PREFLIGHT_PASS_STARTING_SINGLE_DEPLOY', attempt, tls: 'certificate-and-hostname-verified', database: target.database, owner: target.owner, version: beforeIdentity.version }));
    const childEnv = { ...cleanEnv, DATABASE_URL: migrationUri.toString(), CHECKPOINT_DISABLE: '1', PRISMA_HIDE_UPDATE_MESSAGE: '1', PRISMA_SKIP_POSTINSTALL_GENERATE: '1', NO_COLOR: '1' };
    const deployed = spawnSync(process.execPath, [path.join(root, 'node_modules/prisma/build/index.js'), 'migrate', 'deploy', '--config', 'prisma.config.ts'], { cwd: root, env: childEnv, stdio: ['ignore', 'pipe', 'pipe'], timeout: 180000, maxBuffer: 1048576, windowsHide: true, encoding: 'utf8' });
    delete childEnv.DATABASE_URL;
    migrationUri.password = '';
    commandExit = deployed.status;
    // Raw child streams may contain credentials; never persist or display them.
    const controlledCode = ((deployed.stderr ?? '') + (deployed.stdout ?? '')).match(/\bP[0-9]{4}\b/)?.[0] ?? null;
    deployed.stdout = ''; deployed.stderr = '';
    console.log(JSON.stringify({ status: 'SINGLE_DEPLOY_RETURNED', attempt, exitCode: commandExit, uncertain: Boolean(deployed.error || deployed.signal), prismaCode: controlledCode }));
    stage = 'readonly-post-deploy-verification';
    await client.query('BEGIN READ ONLY');
    await identity(client);
    const afterRoles = await roleState(client);
    check(jsonEqual(beforeRoles, afterRoles));
    const evidence = await verifySchema(client, sql);
    await client.query('ROLLBACK');
    check(!deployed.error && !deployed.signal && commandExit === 0);
    const receipt = { status: 'PASS', attempt, completedAt: new Date().toISOString(), target, prisma: '7.10.1', executions: 1, tls: 'verified-chain-and-hostname; migrate sslmode=require sslaccept=strict', restrictedRolesUnchanged: true, evidence };
    writeFileSync(receiptFile, JSON.stringify(receipt, null, 2), { flag: 'wx' });
    console.log(JSON.stringify(receipt));
  }
} catch {
  console.log(JSON.stringify({ status: 'BLOCKED', attempt, stage, executionStarted, commandExit, action: executionStarted ? 'NO_RETRY_RECONCILE_READONLY' : 'NO_MIGRATION_EXECUTED' }));
  process.exitCode = 1;
} finally {
  if (client) { await client.query('ROLLBACK').catch(() => {}); await client.end().catch(() => {}); }
}
}
