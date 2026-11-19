import { test } from "node:test";
import assert from "node:assert/strict";
import { validateCredentials } from "./credentials.mjs";
import { RESTRICTED_ROLE, verifyNoExtraAccess } from "./privileges.mjs";
const target={projectId:"fixture-project",branchId:"br-fixture",endpointId:"ep-fixture"};
function values(){return Object.fromEntries(Object.entries({PROJECT_ID:target.projectId,BRANCH_ID:target.branchId,ENDPOINT_ID:target.endpointId,DATABASE:"helppilot_dev",ROLE:RESTRICTED_ROLE,PASSWORD:"p".repeat(64),COPIED_SCHEMA_SHA256:"a".repeat(64)}).map(([k,v])=>["HELPPILOT_GUEST_TEST_"+k,v]));}
test("private config is bound to verified identifiers without any ambient fallback",()=>assert.equal(validateCredentials(values(),target).role,RESTRICTED_ROLE));
for(const field of ["PROJECT_ID","BRANCH_ID","ENDPOINT_ID","DATABASE","ROLE","PASSWORD","COPIED_SCHEMA_SHA256"]) test(`reject wrong private config ${field}`,()=>{const v=values();v["HELPPILOT_GUEST_TEST_"+field]="wrong";assert.throws(()=>validateCredentials(v,target));});
test("reject missing and unknown private config fields",()=>{const v=values();v.UNRECOGNIZED="value";assert.throws(()=>validateCredentials(v,target));delete v.UNRECOGNIZED;delete v.HELPPILOT_GUEST_TEST_PASSWORD;assert.throws(()=>validateCredentials(v,target));});
function db(row,excess={database_create:false,table_excess:false}){let call=0;return {query:async()=>({rows:++call===1?[row]:[excess]})};}
const row=()=>({relname:"Conversation",attname:"id",can_select:false,can_insert:false,can_update:false,can_reference:true});
test("exact REFERENCES needs no application-row reads or ownership",async()=>await verifyNoExtraAccess(db(row()),"fixture"));
for(const key of ["can_select","can_insert","can_update"]) test(`reject unrelated application ${key}`,async()=>{const r=row();r[key]=true;await assert.rejects(verifyNoExtraAccess(db(r),"fixture"));});
test("reject references to an unrelated Conversation column",async()=>await assert.rejects(verifyNoExtraAccess(db({...row(),attname:"subject"}),"fixture")));
test("reject updating ledger rolled_back_at outside deploy operations",async()=>await assert.rejects(verifyNoExtraAccess(db({...row(),relname:"_prisma_migrations",attname:"rolled_back_at",can_update:true,can_reference:false}),"fixture")));
test("reject excess database CREATE while allowing its absence",async()=>await assert.rejects(verifyNoExtraAccess(db(row(),{database_create:true,table_excess:false}),"fixture")));
test("reject copied-object ownership/delete/truncate control",async()=>await assert.rejects(verifyNoExtraAccess(db(row(),{database_create:false,table_excess:true}),"fixture")));
test("fail closed on incomplete object ACL metadata",async()=>{const r=row();delete r.can_select;await assert.rejects(verifyNoExtraAccess(db(r),"fixture"));});
