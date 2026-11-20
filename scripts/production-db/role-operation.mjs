// Pinned production operation adapter. Importing this file performs no I/O.
import {spawnSync} from 'node:child_process';
import {readFileSync,openSync,closeSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
export const TARGET=Object.freeze({project:'divine-cherry-48818402',branch:'br-holy-shape-bcf1dcdl',endpoint:'ep-tiny-frog-bcpo274z',database:'helppilot_prod',owner:'helppilot_prod_owner',region:'aws-us-east-1'});
export const ROLES=Object.freeze(['helppilot_prod_migrator','helppilot_prod_runtime']);
export const CLI='C:/Users/amana/AppData/Roaming/npm/node_modules/neon/dist/cli.js';
const require=createRequire(path.join(ROOT,'package.json'));
const ensure=(ok)=>{if(!ok)throw new Error('OPERATION_REJECTED_RECONCILIATION_REQUIRED');};
const hash=value=>createHash('sha256').update(value).digest('hex');
export function verifyInventory(s,role,absent=true,transactionMode='on'){
 ensure(ROLES.includes(role));
 ensure(Object.entries(TARGET).every(([k,v])=>s[k]===v));
 ensure(s.clientTLS===true&&s.certificateVerified===true&&s.hostnameVerified===true&&s.rejectUnauthorized===true);
 ensure(s.login===TARGET.owner&&s.session===TARGET.owner&&s.sqlDatabase===TARGET.database&&s.version>=180000&&s.version<190000);
 ensure(s.recovery===false&&s.transactionReadOnly===transactionMode&&s.defaultReadOnly==='off');
 ensure(s.relations===0&&s.routines===0&&s.types===0&&s.ledger===false&&s.databaseOwner===TARGET.owner&&s.schemaOwner==='pg_database_owner');
 ensure(s.roleAbsent===absent&&s.unexpectedDefaults===false);
 ensure(typeof s.host==='string'&&/^[a-z0-9.-]+\.neon\.tech$/.test(s.host));
}
export function narrowingSQL(role){
 ensure(ROLES.includes(role));
 return [
 `ALTER ROLE "${role}" NOLOGIN NOINHERIT`,
 `REVOKE SELECT ON ALL TABLES IN SCHEMA public FROM "${role}"`,
 `ALTER DEFAULT PRIVILEGES FOR ROLE "${TARGET.owner}" IN SCHEMA public REVOKE SELECT ON TABLES FROM "${role}"`,
 `REVOKE CONNECT, CREATE, TEMPORARY ON DATABASE "${TARGET.database}" FROM PUBLIC`,
 `REVOKE CREATE, TEMPORARY ON DATABASE "${TARGET.database}" FROM "${role}"`,
 `GRANT CONNECT ON DATABASE "${TARGET.database}" TO "${role}"`,
 'REVOKE USAGE, CREATE ON SCHEMA public FROM PUBLIC',
 `REVOKE CREATE ON SCHEMA public FROM "${role}"`,
 `GRANT USAGE ON SCHEMA public TO "${role}"`,
 ...(role===ROLES[0]?[`GRANT CREATE ON SCHEMA public TO "${role}"`]:[])
 ];
}
export function verifyNarrowed(s,role){
 ensure(ROLES.includes(role));
 ensure(s.login===false&&s.inherit===false&&s.superuser===false&&s.createDB===false&&s.createRole===false&&s.replication===false&&s.bypass===false);
 ensure(s.memberships===0&&s.ownedObjects===0&&s.connect===true&&s.dbCreate===false&&s.temp===false&&s.usage===true&&s.schemaCreate===(role===ROLES[0]));
 ensure(s.defaultGrants===0&&s.publicAccess===0&&s.platformDefaultsUnchanged===true&&s.tableGrants===0&&s.grantOptions===0);
}
export function verifyInstallation(){
 ensure(path.normalize(process.execPath).toLowerCase()===path.normalize('C:/Program Files/nodejs/node.exe').toLowerCase());
 ensure(JSON.parse(readFileSync(path.resolve(CLI,'../../package.json'),'utf8')).version==='9.7.2');
 for(const [n,h] of [['20261118000000_initial_foundation','aa09500223b5fe6b5936b7b48313dc311a13318fe6d8d2332124751ec2e54667'],['20261119000000_conversation_guest_access','81ac6d3f794adcb0e886e906fbd614d74758d7139899ee406f7dc2efeb1fca0c']])ensure(hash(readFileSync(path.join(ROOT,'prisma/migrations',n,'migration.sql')))===h);
 ensure(process.env.NODE_TLS_REJECT_UNAUTHORIZED!=='0');
}
function api(route,query=[]){
 ensure(route.startsWith(`/projects/${TARGET.project}`));
 const preload='data:text/javascript,'+encodeURIComponent("const f=globalThis.fetch;globalThis.fetch=(input,init={})=>f(input,{...init,redirect:'error'});");
 const args=['--import',preload,CLI,'api',route,'--method','GET','--output','json','--no-analytics','--no-color'];
 for(const q of query)args.push('--query',q);
 const r=spawnSync(process.execPath,args,{encoding:'utf8',stdio:['ignore','pipe','pipe'],timeout:30000,maxBuffer:65536,windowsHide:true});
 ensure(!r.error&&r.status===0);return JSON.parse(r.stdout);
}
async function openOwner(){
 verifyInstallation();
 const {project}=api(`/projects/${TARGET.project}`);
 ensure(project.id===TARGET.project&&project.name==='helppilot-prod'&&project.pg_version===18&&project.region_id===TARGET.region);
 const {branch}=api(`/projects/${TARGET.project}/branches/${TARGET.branch}`);
 ensure(branch.id===TARGET.branch&&branch.project_id===TARGET.project&&branch.current_state==='ready'&&branch.name==='production');
 const {endpoint}=api(`/projects/${TARGET.project}/endpoints/${TARGET.endpoint}`);
 ensure(endpoint.id===TARGET.endpoint&&endpoint.project_id===TARGET.project&&endpoint.branch_id===TARGET.branch&&endpoint.region_id===TARGET.region&&endpoint.type==='read_write'&&!endpoint.disabled&&/^[a-z0-9.-]+\.neon\.tech$/.test(endpoint.host));
 const {database}=api(`/projects/${TARGET.project}/branches/${TARGET.branch}/databases/${TARGET.database}`);
 ensure(database.name===TARGET.database&&database.branch_id===TARGET.branch&&database.owner_name===TARGET.owner);
 let receipt=api(`/projects/${TARGET.project}/connection_uri`,[`branch_id=${TARGET.branch}`,`endpoint_id=${TARGET.endpoint}`,`database_name=${TARGET.database}`,`role_name=${TARGET.owner}`,'pooled=false']);
 let u=new URL(receipt.uri);
 ensure(['postgres:','postgresql:'].includes(u.protocol)&&u.hostname===endpoint.host&&(!u.port||u.port==='5432')&&decodeURIComponent(u.username)===TARGET.owner&&decodeURIComponent(u.pathname.slice(1))===TARGET.database&&u.password&&!u.hash);
 const {Client}=require('pg');
 const db=new Client({host:endpoint.host,port:5432,user:TARGET.owner,database:TARGET.database,password:decodeURIComponent(u.password),ssl:{rejectUnauthorized:true,servername:endpoint.host,minVersion:'TLSv1.2'},connectionTimeoutMillis:12000,query_timeout:12000,statement_timeout:10000,lock_timeout:3000,application_name:'helppilot-controlled-production-role'});
 receipt=null;u=null;db.on('error',()=>{});
 try{await db.connect();const socket=db.connection.stream;ensure(socket.encrypted===true&&socket.authorized===true&&!socket.authorizationError);return {db,host:endpoint.host};}catch(e){await db.end().catch(()=>{});throw e;}
}
async function inventory(db,host,role){
 const r=(await db.query(`SELECT current_database() AS "sqlDatabase",current_user AS login,session_user AS session,current_setting('server_version_num')::int AS version,pg_is_in_recovery() AS recovery,current_setting('transaction_read_only') AS "transactionReadOnly",current_setting('default_transaction_read_only') AS "defaultReadOnly",(SELECT count(*)::int FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public') AS relations,(SELECT count(*)::int FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public') AS routines,(SELECT count(*)::int FROM pg_type t JOIN pg_namespace n ON n.oid=t.typnamespace WHERE n.nspname='public') AS types,to_regclass('public._prisma_migrations') IS NOT NULL AS ledger,(SELECT pg_get_userbyid(datdba) FROM pg_database WHERE datname=current_database()) AS "databaseOwner",(SELECT pg_get_userbyid(nspowner) FROM pg_namespace WHERE nspname='public') AS "schemaOwner",NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname=$1) AS "roleAbsent"`,[role])).rows[0];
 // Accept only the already observed platform defaults, never global or owner/custom grants.
 const defaults=(await db.query(`SELECT pg_get_userbyid(d.defaclrole) AS creator,n.nspname AS schema,d.defaclobjtype AS type,pg_get_userbyid(a.grantee) AS grantee,a.privilege_type AS privilege,a.is_grantable AS grantable FROM pg_default_acl d LEFT JOIN pg_namespace n ON n.oid=d.defaclnamespace CROSS JOIN LATERAL aclexplode(d.defaclacl) a ORDER BY 1,2,3,4,5`)).rows;
 const grants=(await db.query(`SELECT 'database' AS object,CASE WHEN a.grantee=0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END AS grantee,a.privilege_type AS privilege,a.is_grantable AS grantable FROM pg_database d CROSS JOIN LATERAL aclexplode(COALESCE(d.datacl,acldefault('d',d.datdba))) a WHERE d.datname=current_database() UNION ALL SELECT 'schema',CASE WHEN a.grantee=0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END,a.privilege_type,a.is_grantable FROM pg_namespace n CROSS JOIN LATERAL aclexplode(COALESCE(n.nspacl,acldefault('n',n.nspowner))) a WHERE n.nspname='public'`)).rows;
 for(const g of grants){
  ensure(g.grantable===false);
  if(g.object==='database')ensure(([TARGET.owner,'neon_superuser'].includes(g.grantee)&&['CONNECT','CREATE','TEMPORARY'].includes(g.privilege))||(g.grantee==='PUBLIC'&&['CONNECT','TEMPORARY'].includes(g.privilege))||(ROLES.includes(g.grantee)&&g.privilege==='CONNECT'));
  else ensure((g.grantee==='pg_database_owner'&&['CREATE','USAGE'].includes(g.privilege))||(g.grantee==='PUBLIC'&&g.privilege==='USAGE')||(ROLES.includes(g.grantee)&&(g.privilege==='USAGE'||(g.grantee===ROLES[0]&&g.privilege==='CREATE'))));
 }
 const expectedDefault=r=>r.creator==='cloud_admin'&&r.schema==='public'&&r.grantee==='neon_superuser'&&r.grantable===true&&((r.type==='r'&&['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','MAINTAIN'].includes(r.privilege))||(r.type==='S'&&['SELECT','UPDATE','USAGE'].includes(r.privilege)));
 // During narrowing the scoped CLI adds exactly one owner/public SELECT default.
 const preset=r=>r.creator===TARGET.owner&&r.schema==='public'&&r.type==='r'&&r.grantee===role&&r.privilege==='SELECT'&&r.grantable===false;
 return {...TARGET,...r,host,clientTLS:true,certificateVerified:true,hostnameVerified:true,rejectUnauthorized:true,unexpectedDefaults:defaults.filter(expectedDefault).length!==9||defaults.some(d=>!expectedDefault(d)&&!(!r.roleAbsent&&preset(d))),platformDefaults:hash(JSON.stringify(defaults.filter(expectedDefault)))};
}
async function narrowedState(db,role,baseline,transactionMode='on'){
 const attrs=(await db.query(`SELECT rolcanlogin AS login,rolinherit AS inherit,rolsuper AS superuser,rolcreatedb AS "createDB",rolcreaterole AS "createRole",rolreplication AS replication,rolbypassrls AS bypass FROM pg_roles WHERE rolname=$1`,[role])).rows[0];ensure(attrs);
 const perms=(await db.query(`WITH RECURSIVE held(oid) AS (SELECT m.roleid FROM pg_auth_members m JOIN pg_roles r ON r.oid=m.member WHERE r.rolname=$1 UNION SELECT m.roleid FROM pg_auth_members m JOIN held ON held.oid=m.member) SELECT (SELECT count(*)::int FROM held) AS memberships,has_database_privilege($1,current_database(),'CONNECT') AS connect,has_database_privilege($1,current_database(),'CREATE') AS "dbCreate",has_database_privilege($1,current_database(),'TEMP') AS temp,has_schema_privilege($1,'public','USAGE') AS usage,has_schema_privilege($1,'public','CREATE') AS "schemaCreate",(SELECT count(*)::int FROM pg_class c JOIN pg_roles r ON r.oid=c.relowner WHERE r.rolname=$1)+(SELECT count(*)::int FROM pg_type t JOIN pg_roles r ON r.oid=t.typowner WHERE r.rolname=$1)+(SELECT count(*)::int FROM pg_namespace n JOIN pg_roles r ON r.oid=n.nspowner WHERE r.rolname=$1)+(SELECT count(*)::int FROM pg_database d JOIN pg_roles r ON r.oid=d.datdba WHERE r.rolname=$1) AS "ownedObjects",(SELECT count(*)::int FROM pg_default_acl d CROSS JOIN LATERAL aclexplode(d.defaclacl) a JOIN pg_roles r ON r.oid=a.grantee WHERE r.rolname=$1) AS "defaultGrants",(SELECT count(*)::int FROM pg_database d CROSS JOIN LATERAL aclexplode(COALESCE(d.datacl,acldefault('d',d.datdba))) a WHERE d.datname=current_database() AND a.grantee=0)+(SELECT count(*)::int FROM pg_namespace n CROSS JOIN LATERAL aclexplode(COALESCE(n.nspacl,acldefault('n',n.nspowner))) a WHERE n.nspname='public' AND a.grantee=0) AS "publicAccess",(SELECT count(*)::int FROM pg_class c CROSS JOIN LATERAL aclexplode(c.relacl) a JOIN pg_roles r ON r.oid=a.grantee WHERE r.rolname=$1) AS "tableGrants",(SELECT count(*)::int FROM pg_database d CROSS JOIN LATERAL aclexplode(d.datacl) a JOIN pg_roles r ON r.oid=a.grantee WHERE d.datname=current_database() AND r.rolname=$1 AND a.is_grantable)+(SELECT count(*)::int FROM pg_namespace n CROSS JOIN LATERAL aclexplode(n.nspacl) a JOIN pg_roles r ON r.oid=a.grantee WHERE n.nspname='public' AND r.rolname=$1 AND a.is_grantable) AS "grantOptions"`,[role])).rows[0];
 const after=await inventory(db,baseline.host,role);verifyInventory(after,role,false,transactionMode);
 return {...attrs,...perms,platformDefaultsUnchanged:after.platformDefaults===baseline.platformDefaults};
}
export const SCENARIOS=['success','wrong-project','wrong-branch','wrong-endpoint','wrong-database','wrong-owner','bad-tls','replica','wrong-version','wrong-transaction','nonempty','ledger','role-exists','bad-defaults','narrow-fails','admin-membership','excess-privilege','bad-platform-defaults','cli-fails','malformed','overflow-out','overflow-err','timeout','stale-proof','wrong-attempt','unexpected-password','login-enabled'];
function syntheticInventory(){return {...TARGET,host:'ep.synthetic.neon.tech',login:TARGET.owner,session:TARGET.owner,sqlDatabase:TARGET.database,clientTLS:true,certificateVerified:true,hostnameVerified:true,rejectUnauthorized:true,version:180007,recovery:false,transactionReadOnly:'on',defaultReadOnly:'off',relations:0,routines:0,types:0,ledger:false,databaseOwner:TARGET.owner,schemaOwner:'pg_database_owner',roleAbsent:true,unexpectedDefaults:false};}
function fake(role,phase,scenario){
 ensure(SCENARIOS.includes(scenario));
 if(phase==='create'){
  if(scenario==='timeout'){setInterval(()=>{},1000);return;}
  if(scenario==='overflow-out'){process.stdout.write('x'.repeat(70000));return;}
  if(scenario==='overflow-err'){process.stderr.write('x'.repeat(70000));return;}
  if(scenario==='cli-fails'){process.stderr.write('synthetic password=not-real');process.exitCode=1;return;}
  if(scenario==='malformed'){process.stdout.write('synthetic private invalid receipt');return;}
  console.log(JSON.stringify({name:role,branch_id:TARGET.branch,...(scenario==='unexpected-password'?{password:'synthetic-rejected'}:{})}));return;
 }
 const s=syntheticInventory();
 const patches={'wrong-project':{project:'wrong'},'wrong-branch':{branch:'wrong'},'wrong-endpoint':{endpoint:'wrong'},'wrong-database':{sqlDatabase:'wrong'},'wrong-owner':{login:'wrong'},'bad-tls':{certificateVerified:false},replica:{recovery:true},'wrong-version':{version:170000},'wrong-transaction':{transactionReadOnly:'off'},nonempty:{relations:1},ledger:{ledger:true},'role-exists':{roleAbsent:false},'bad-defaults':{unexpectedDefaults:true}};
 Object.assign(s,patches[scenario]??{});verifyInventory(s,role);
 if(phase==='narrow'){
  ensure(scenario!=='narrow-fails');narrowingSQL(role);
  const n={login:scenario==='login-enabled',inherit:false,superuser:false,createDB:false,createRole:false,replication:false,bypass:false,memberships:scenario==='admin-membership'?1:0,ownedObjects:0,connect:true,dbCreate:false,temp:false,usage:true,schemaCreate:role===ROLES[0],defaultGrants:0,publicAccess:0,platformDefaultsUnchanged:scenario!=='bad-platform-defaults',tableGrants:scenario==='excess-privilege'?1:0,grantOptions:0};verifyNarrowed(n,role);
 }
 console.log(JSON.stringify({status:'PASS',phase,role,target:TARGET,attempt:scenario==='wrong-attempt'?'wrong':process.env.HELPPILOT_ROLE_OPERATION_ATTEMPT,at:Date.now()-(scenario==='stale-proof'?60000:0)}));
}
function verifyWrapperLease(role,phase){
 const attempt=process.env.HELPPILOT_ROLE_OPERATION_ATTEMPT;
 ensure(typeof attempt==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(attempt));
 ensure(typeof process.env.LOCALAPPDATA==='string');
 const root=path.join(process.env.LOCALAPPDATA,'HelpPilot','production-db',TARGET.project);
 const directory=path.join(root,role);
 const binding=`${TARGET.project}|${TARGET.branch}|${TARGET.endpoint}|${TARGET.database}|${role}|${attempt.toLowerCase()}`;
 ensure(readFileSync(path.join(directory,'operation-reserved'),'utf8')===binding);
 let locked=false;
 try{const fd=openSync(path.join(root,'execution.lock'),'r+');closeSync(fd);}catch(e){locked=['EBUSY','EACCES','EPERM'].includes(e.code);}
 ensure(locked);
 if(phase==='narrow'){
  ensure(readFileSync(path.join(directory,'reserved'),'utf8')===binding);
  ensure(!existsSync(path.join(directory,'credential.dpapi'))&&!existsSync(path.join(directory,'completed')));
  ensure(readFileSync(path.join(directory,'role-created-nologin'),'utf8')===binding);
 }
}
async function main(){
 const [mode,phase,role,approval,...extra]=process.argv.slice(2);
 ensure(ROLES.includes(role)&&['preflight','narrow','create'].includes(phase));
 if(mode==='synthetic'){ensure(phase==='create'?extra.length===1&&extra[0]==='--no-login':extra.length===0);fake(role,phase,approval);return;}
 ensure(extra.length===0);
 ensure(mode==='live'&&phase!=='create'&&approval===`CREATE_NOLOGIN_AND_NARROW_${role}`);
 verifyWrapperLease(role,phase);
 let db;
 try{
  const opened=await openOwner();db=opened.db;await db.query('BEGIN READ ONLY');
  const before=await inventory(db,opened.host,role);verifyInventory(before,role,phase==='preflight');
  if(phase==='narrow'){
   const membership=(await db.query(`SELECT count(*)::int AS count FROM pg_auth_members m JOIN pg_roles r ON r.oid=m.member WHERE r.rolname=$1`,[role])).rows[0];ensure(membership.count===0);
   const roleAttrs=(await db.query(`SELECT rolcanlogin,rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls AS elevated FROM pg_roles WHERE rolname=$1`,[role])).rows[0];ensure(roleAttrs&&roleAttrs.elevated===false&&roleAttrs.rolcanlogin===false);
   await db.query('ROLLBACK');await db.query('BEGIN');
   // Recheck state immediately before any write; no row fixtures or migrations.
   const fresh=await inventory(db,opened.host,role);verifyInventory(fresh,role,false,'off');
   for(const sql of narrowingSQL(role))await db.query(sql);
   const check=await narrowedState(db,role,before,'off');verifyNarrowed(check,role);
   await db.query('COMMIT');await db.query('BEGIN READ ONLY');verifyNarrowed(await narrowedState(db,role,before),role);
  }
  await db.query('ROLLBACK');await db.end();db=null;
  console.log(JSON.stringify({status:'PASS',phase,role,target:TARGET,attempt:process.env.HELPPILOT_ROLE_OPERATION_ATTEMPT,at:Date.now()}));
 }finally{if(db)await db.end().catch(()=>{});}
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))main().catch(()=>{console.log('{"status":"RECONCILIATION_REQUIRED"}');process.exitCode=1;});