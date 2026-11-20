import test from 'node:test';
import assert from 'node:assert/strict';
import {TARGET,ROLES,verifyInventory,verifyNarrowed,narrowingSQL,verifyInstallation} from './role-operation.mjs';
const valid=()=>({...TARGET,host:'ep.synthetic.neon.tech',clientTLS:true,certificateVerified:true,hostnameVerified:true,rejectUnauthorized:true,login:TARGET.owner,session:TARGET.owner,sqlDatabase:TARGET.database,version:180007,recovery:false,transactionReadOnly:'on',defaultReadOnly:'off',relations:0,routines:0,types:0,ledger:false,databaseOwner:TARGET.owner,schemaOwner:'pg_database_owner',roleAbsent:true,unexpectedDefaults:false});
test('fresh identity policy accepts a read-only transaction on a writer, independently of backend SSL',()=>{verifyInventory({...valid(),backendSSL:false},ROLES[0]);verifyInventory({...valid(),backendSSL:true},ROLES[0]);});
test('every target, TLS, SQL identity, version, ownership and schema pin fails closed',()=>{
 for(const patch of [{project:'wrong'},{branch:'wrong'},{endpoint:'wrong'},{database:'wrong'},{owner:'wrong'},{region:'wrong'},{login:'wrong'},{session:'wrong'},{sqlDatabase:'wrong'},{version:170000},{version:190000},{recovery:true},{transactionReadOnly:'off'},{defaultReadOnly:'on'},{clientTLS:false},{certificateVerified:false},{hostnameVerified:false},{rejectUnauthorized:false},{relations:1},{routines:1},{types:1},{ledger:true},{databaseOwner:'wrong'},{schemaOwner:'wrong'},{roleAbsent:false},{unexpectedDefaults:true},{host:'invalid.example'}])assert.throws(()=>verifyInventory({...valid(),...patch},ROLES[0]));
 assert.throws(()=>verifyInventory(valid(),'unapproved_role'));
});
const narrowed=role=>({login:false,inherit:false,superuser:false,createDB:false,createRole:false,replication:false,bypass:false,memberships:0,ownedObjects:0,connect:true,dbCreate:false,temp:false,usage:true,schemaCreate:role===ROLES[0],defaultGrants:0,publicAccess:0,platformDefaultsUnchanged:true,tableGrants:0,grantOptions:0});
test('no-login postcondition rejects every excess capability and missing privilege',()=>{
 for(const role of ROLES){const good=narrowed(role);verifyNarrowed(good,role);for(const key of Object.keys(good)){const bad=typeof good[key]==='boolean'?!good[key]:1;assert.throws(()=>verifyNarrowed({...good,[key]:bad},role));}}
});
test('narrowing is exact and role-specific, without activation or migration DDL',()=>{
 for(const role of ROLES){const sql=narrowingSQL(role).join(';');assert.ok(sql.includes(`ALTER ROLE "${role}" NOLOGIN`));assert.ok(sql.includes('REVOKE SELECT ON ALL TABLES'));assert.ok(!/GRANT .* ON ALL TABLES/.test(sql));assert.ok(!/CREATE TABLE|CREATE ROLE|PASSWORD|DROP |TRUNCATE TABLE|ALTER TABLE/.test(sql));assert.equal(sql.includes(`GRANT CREATE ON SCHEMA public TO "${role}"`),role===ROLES[0]);assert.ok(!sql.includes('cloud_admin'));}
 assert.throws(()=>narrowingSQL('role";--'));
});
test('installed Node, official CLI version and reviewed migrations match local pins without provider access',()=>{verifyInstallation();});

test('installed official SDK NOLOGIN creation performs no password initialization or LOGIN enablement',async()=>{
 const sdkRoot='file:///C:/Users/amana/AppData/Roaming/npm/node_modules/neon/node_modules/@neon/sdk/dist/neon/';
 const {Roles}=await import(sdkRoot+'resources/roles.js');
 const {roleAccessStatements}=await import(sdkRoot+'resources/role-access.js');
 const statements=roleAccessStatements({name:ROLES[0],ownerName:TARGET.owner,databaseName:TARGET.database,access:'read_only',schemas:['public']});
 assert.equal(statements[0],`CREATE ROLE "${ROLES[0]}" NOLOGIN`);
 assert.ok(statements.every(s=>! /\bPASSWORD\b|ALTER ROLE .*\bLOGIN\b/i.test(s)));
 const receipts=[{name:TARGET.database,owner_name:TARGET.owner},'postgresql://synthetic:synthetic@ep.synthetic.neon.tech/helppilot_prod',{name:ROLES[0],branch_id:TARGET.branch}];
 let calls=0;const sqlBatches=[];
 const ctx={
  execute:async()=>{assert.ok(calls<3,'no reset-password call is allowed');return {data:receipts[calls++]};},
  shouldThrow:()=>true,
  deadlineFor:()=>({signal:undefined,source:()=>undefined,dispose:()=>{}}),
  client:{getConfig:()=>({fetch:async(url,init)=>{
   assert.equal(new URL(url).hostname,'api.synthetic.neon.tech');
   const queries=JSON.parse(init.body).queries;
   sqlBatches.push(queries.map(q=>q.query));
   assert.ok(queries.every(q=>! /\bPASSWORD\b|ALTER ROLE .*\bLOGIN\b/i.test(q.query)));
   return new Response(JSON.stringify({results:queries.map(()=>({rows:[]}))}),{status:200,headers:{'content-type':'application/json'}});
  }})}
 };
 const original=globalThis.fetch;globalThis.fetch=()=>{throw new Error('LIVE_NETWORK_FORBIDDEN');};
 try{
  const result=await new Roles(ctx).create({projectId:TARGET.project,branchId:TARGET.branch,name:ROLES[0],access:'read_only',databaseName:TARGET.database,schemas:['public'],no_login:true});
  assert.equal(calls,3);assert.equal(sqlBatches.length,1);
  assert.ok(sqlBatches[0][0].endsWith(' NOLOGIN'));
  assert.ok(result.data??result);assert.equal(JSON.stringify(result).includes('password'),false);
 }finally{globalThis.fetch=original;}
});

test('prepared caller has no credential-capture or password/LOGIN activation path',async()=>{
 const {readFileSync}=await import('node:fs');
 const ps=readFileSync(new URL('./controlled-role.ps1',import.meta.url),'utf8');
 const adapter=readFileSync(new URL('./role-operation.mjs',import.meta.url),'utf8');
 assert.ok(ps.includes('Get-NoLoginCreateArguments $Role'));
 assert.ok(ps.includes('Invoke-ProtectedNoLoginCreation'));
 assert.ok(!ps.includes('Invoke-ProtectedCredentialCapture'));
 assert.ok(!/reset-password|roles.password|enableLoginStatement|ALTER ROLE .* LOGIN[ `";]/.test(adapter));
 assert.ok(adapter.includes('roleAttrs.rolcanlogin===false'));
 assert.ok(!adapter.includes('randomBytes'));
 for(const role of ROLES)assert.ok(narrowingSQL(role).every(sql=>! /\bPASSWORD\b|ALTER ROLE .*\bLOGIN\b/.test(sql)));
});