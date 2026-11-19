import { test } from "node:test";
import assert from "node:assert/strict";
import { verifyAdditivePrivileges, LEDGER_INSERT, LEDGER_UPDATE, LEDGER_SELECT, REFERENCE_COLUMNS } from "./privileges.mjs";
function fixture() {
  const identity={database:"helppilot_dev",login:"fixture",session_login:"fixture",version:"180007",schema:"public",read_only:"on",default_read_only:"on",in_recovery:false,can_login:true,superuser:false,create_role:false,create_database:false,replication:false,bypass_rls:false,database_create:false};
  const values=names=>Object.fromEntries(names.map(n=>[n,true]));
  return {config:{role:"fixture"},identity,memberships:[],permissions:{database_connect:true,schema_usage:true,schema_create:true,uuid_execute:true,advisory_execute:true,types_usage:true,references:values(REFERENCE_COLUMNS),ledger_select:values(LEDGER_SELECT),ledger_insert:values(LEDGER_INSERT),ledger_update:values(LEDGER_UPDATE)}};
}
const check=f=>verifyAdditivePrivileges(f.config,f.identity,f.memberships,f.permissions);
test("minimum column grants pass without table ownership, row access or database CREATE",()=>assert.doesNotThrow(()=>check(fixture())));
test("ledger operations are restricted to the installed engine deploy columns",()=>{
  assert.deepEqual(LEDGER_INSERT,["id","checksum","started_at","migration_name"]);
  assert.deepEqual(LEDGER_UPDATE,["applied_steps_count","logs","finished_at"]);
  assert.ok(!LEDGER_UPDATE.includes("rolled_back_at"));
});
for(const flag of ["superuser","create_role","create_database","replication","bypass_rls"]) {
  test(`reject direct ${flag}`,()=>{const f=fixture();f.identity[flag]=true;assert.throws(()=>check(f));});
  test(`reject inherited or SET-able ${flag}`,()=>{const f=fixture();f.memberships=[{...f.identity,name:"group",[flag]:true}];assert.throws(()=>check(f));});
}
test("reject named neon_superuser even if metadata falsely reports no flags",()=>{const f=fixture();f.memberships=[{...f.identity,name:"neon_superuser"}];assert.throws(()=>check(f));});
test("dedicated login cannot acquire unreviewed predefined or benign group privileges",()=>{const f=fixture();f.memberships=[{...f.identity,name:"pg_monitor"}];assert.throws(()=>check(f));});
for(const field of ["database_connect","schema_usage","schema_create","uuid_execute","advisory_execute","types_usage"]) test(`reject missing ${field}`,()=>{const f=fixture();f.permissions[field]=false;assert.throws(()=>check(f));});
for(const column of REFERENCE_COLUMNS) test(`reject missing exact REFERENCES ${column}`,()=>{const f=fixture();f.permissions.references[column]=false;assert.throws(()=>check(f));});
for(const [kind,names] of [["ledger_select",LEDGER_SELECT],["ledger_insert",LEDGER_INSERT],["ledger_update",LEDGER_UPDATE]]) for(const column of names) test(`reject missing ${kind}.${column}`,()=>{const f=fixture();delete f.permissions[kind][column];assert.throws(()=>check(f));});
for(const [field,value] of [["database","foreign"],["login","foreign"],["session_login","foreign"],["read_only","off"],["default_read_only","off"],["can_login",false],["schema","foreign"],["in_recovery",true],["version","unknown"],["version","190001"]]) test(`fail closed on invalid ${field}`,()=>{const f=fixture();f.identity[field]=value;assert.throws(()=>check(f));});
test("fail closed on unknown membership/capability metadata",()=>{const f=fixture();f.memberships=[{}];assert.throws(()=>check(f));delete f.identity.bypass_rls;assert.throws(()=>check(f));});
