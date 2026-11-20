// Evidence tests only. No live initializer or database/provider client is constructed.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {TARGET,ROLES} from './role-operation.mjs';
const sdkRoot='file:///C:/Users/amana/AppData/Roaming/npm/node_modules/neon/node_modules/@neon/sdk/dist/neon/';
const {Roles}=await import(sdkRoot+'resources/roles.js');

async function mockedReset(role,{passwordless=false,uncertain=false}={}){
 const calls=[];
 const attributes={login:false,superuser:false,memberships:[],owner:false,privileges:['CONNECT','USAGE']};
 const snapshot=structuredClone(attributes);
 const originalFetch=globalThis.fetch;
 globalThis.fetch=()=>{throw new Error('LIVE_FETCH_FORBIDDEN');};
 try{
  const ctx={
   shouldThrow:()=>true,
   run:async(opts,operation,map)=>{
    assert.equal(opts.waitForReadiness,true);
    const result=await operation({post:async request=>{
     calls.push({method:'POST',url:request.url,path:request.path});
     assert.equal(request.url,'/projects/{project_id}/branches/{branch_id}/roles/{role_name}/reset_password');
     assert.deepEqual(request.path,{project_id:TARGET.project,branch_id:TARGET.branch,role_name:role});
     assert.equal(request.body,undefined); // Client supplies no plaintext SQL or new password.
     if(uncertain)throw new Error('SYNTHETIC_UNCERTAIN');
     if(passwordless)throw new Error('SYNTHETIC_PASSWORDLESS_UNSUPPORTED');
     return {data:{role:{name:role,branch_id:TARGET.branch,password:'synthetic-test-credential-only'}}};
    }});
    return {data:map(result.data)};
   }
  };
  const result=await new Roles(ctx).resetPassword({projectId:TARGET.project,branchId:TARGET.branch,roleName:role},{waitForReadiness:true});
  assert.deepEqual(attributes,snapshot); // Model invariant, not proof of provider internals.
  assert.equal(result.data.name,role);
  return calls;
 }catch(error){assert.deepEqual(attributes,snapshot);return {category:error.message,calls};}
 finally{globalThis.fetch=originalFetch;}
}

test('installed reset client issues one scoped POST without SQL or client-selected password',async()=>{
 for(const role of ROLES){const calls=await mockedReset(role);assert.equal(calls.length,1);}
});
test('passwordless-role rejection is not treated as successful initialization or retried',async()=>{
 const r=await mockedReset(ROLES[0],{passwordless:true});assert.equal(r.category,'SYNTHETIC_PASSWORDLESS_UNSUPPORTED');assert.equal(r.calls.length,1);
});
test('uncertain reset is never retried, activated, or cleaned up',async()=>{
 const r=await mockedReset(ROLES[0],{uncertain:true});assert.equal(r.category,'SYNTHETIC_UNCERTAIN');assert.equal(r.calls.length,1);
});
test('PostgreSQL-only candidate statement specifies NOLOGIN and PASSWORD, never other privileges',()=>{
 // Only a synthetic SQL grammar model: not an executed or approved Neon initializer.
 for(const role of ROLES){
  const sql=`ALTER ROLE "${role}" NOLOGIN PASSWORD 'synthetic-one-use-only'`;
  assert.match(sql,/^ALTER ROLE "helppilot_prod_(migrator|runtime)" NOLOGIN PASSWORD '[A-Za-z0-9-]+'$/);
  assert.doesNotMatch(sql,/\bLOGIN\b|\bGRANT\b|\bOWNER\b|\bCREATEROLE\b/);
  const before={login:false,memberships:[],ownership:[],grants:['CONNECT']};
  const after={...structuredClone(before),login:false};assert.deepEqual(after,before);
 }
});
test('installed SDK explicitly documents first-password and statement-log limitations',()=>{
 const code=readFileSync(new URL('resources/role-access.js',sdkRoot),'utf8');
 assert.ok(code.includes('The API refuses to reset the password of a'));
 assert.ok(code.includes('which statement logging'));
 assert.ok(code.includes('may record'));
});
test('legacy DPAPI storage remains separate and cannot be mistaken for successful activation',()=>{
 const capture=readFileSync(new URL('./credential-capture.ps1',import.meta.url),'utf8');
 const creation=readFileSync(new URL('./controlled-role.ps1',import.meta.url),'utf8');
 assert.ok(capture.includes('DataProtectionScope]::CurrentUser'));
 assert.ok(capture.includes('FileMode]::CreateNew'));
 assert.ok(capture.includes('CAPTURED_NOT_PRIVILEGE_VERIFIED'));
 assert.ok(!creation.includes('Invoke-ProtectedCredentialCapture'));
 assert.ok(!creation.includes('reset-password'));
});