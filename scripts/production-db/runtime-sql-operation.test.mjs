import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
// Importing the operation and its helpers must never contact the provider.
globalThis.fetch=()=>{throw new Error('LIVE_FETCH_FORBIDDEN');};
const {ROLE,MATRIX,grantStatements,verifyPrivileges}=await import('./runtime-sql-operation.mjs');
function fixture(login=false) {
  const sql=['20261118000000_initial_foundation','20261119000000_conversation_guest_access'].map(n=>readFileSync(new URL(`../../prisma/migrations/${n}/migration.sql`,import.meta.url),'utf8')).join('\n');
  // Test column rows come from the reviewed schema, not from the grant generator.
  const definitions=[...sql.matchAll(/CREATE TABLE "([^"]+)" \(([\s\S]+?)\n\);/g)].map(m=>({name:m[1],columns:[...m[2].matchAll(/^\s+"([^"]+)"/gm)].map(c=>c[1])}));
  definitions.push({name:'_prisma_migrations',columns:['id','checksum','migration_name','finished_at']});
  return {attributes:{oid:12345,rolname:ROLE,rolcanlogin:login,rolinherit:false,rolsuper:false,rolcreatedb:false,rolcreaterole:false,rolreplication:false,rolbypassrls:false},memberships:0,ownership:0,defaults:0,grantOptions:0,candidateSessions:0,database:{connect:true,create:false,temp:false},schema:{usage:true,create:false},uuid:true,enumUsage:true,
    tables:definitions.map(t=>({table:t.name,select:Boolean(MATRIX[t.name]),delete:t.name==='Session',insert:false,update:false,truncate:false,references:false,trigger:false,maintain:false})),
    columns:definitions.flatMap(t=>t.columns.map(c=>({table:t.name,column:c,select:Boolean(MATRIX[t.name]),insert:Boolean(MATRIX[t.name]?.insert.includes(c)),update:Boolean(MATRIX[t.name]?.update?.includes(c)),references:false}))) };
}
test('exact NOLOGIN and LOGIN policies both pass without a live connection',()=>{verifyPrivileges(fixture(),false);verifyPrivileges(fixture(true),true);});
test('broad preset SELECT, ledger access, extra Account update, and missing onboarding grants fail',()=>{
  const changes=[s=>{s.tables.find(t=>t.table==='_prisma_migrations').select=true;},s=>{s.columns.find(c=>c.table==='Account'&&c.column==='password').update=true;},s=>{s.columns.find(c=>c.table==='User'&&c.column==='emailVerified').update=false;},s=>{s.tables.forEach(t=>{t.select=true;});}];
  for(const mutate of changes){const s=fixture();mutate(s);assert.throws(()=>verifyPrivileges(s,false));}
});
test('LOGIN before verification, privilege escalation and unrelated sessions fail closed',()=>{
  for(const key of ['memberships','ownership','defaults','grantOptions','candidateSessions']){const s=fixture();s[key]=1;assert.throws(()=>verifyPrivileges(s,false));}
  for(const key of ['rolcanlogin','rolinherit','rolsuper','rolcreatedb','rolcreaterole','rolreplication','rolbypassrls']){const s=fixture();s.attributes[key]=true;assert.throws(()=>verifyPrivileges(s,false));}
  const s=fixture();s.schema.create=true;assert.throws(()=>verifyPrivileges(s,false));
});
test('only fixed five-table grants are generated; no other role, ledger, defaults, or broad preset statements',()=>{
  const statements=grantStatements();assert.equal(statements.length,15);
  assert.ok(statements.every(s=>s.endsWith(`TO "${ROLE}"`)));
  assert.ok(!statements.some(s=>/ALL TABLES|DEFAULT PRIVILEGES|_prisma_migrations|CREATE ROLE|PASSWORD|LOGIN|neon_superuser/.test(s)));
  assert.equal(statements.filter(s=>s.startsWith('GRANT DELETE')).length,1);
});
