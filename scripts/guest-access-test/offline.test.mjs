import { test } from "node:test";
import assert from "node:assert/strict";
import { verifyTargetMetadata, fingerprints } from "./control-plane.mjs";

// Pure synthetic metadata; no environment loading, API calls or PostgreSQL connections.
function fixture() {
  const config={projectId:"project-fixture",originalBranchId:"br-original",branchId:"br-previous-test",developmentRole:"fixture_login"};
  const receipt={projectId:config.projectId,parentId:config.originalBranchId,branchId:"br-new-test",endpointId:"ep-guest",createdAt:"fixture-time"};
  const source={originalEndpoints:[{id:"ep-original",host:"ep-original.fixture.aws.neon.tech"}],migrationEndpoints:[{id:"ep-previous",host:"ep-previous.fixture.aws.neon.tech"}]};
  const metadata={branch:{id:receipt.branchId,project_id:config.projectId,name:"guest-access-test",parent_id:config.originalBranchId,default:false,protected:false,current_state:"ready",created_at:receipt.createdAt},
    endpoint:{id:receipt.endpointId,project_id:config.projectId,branch_id:receipt.branchId,type:"read_write",disabled:false,host:"ep-guest.fixture.aws.neon.tech"},
    database:{branch_id:receipt.branchId,name:"helppilot_dev"},role:{branch_id:receipt.branchId,name:config.developmentRole}};
  return {config,receipt,source,metadata};
}
test("both reviewed migration fingerprints remain pinned",()=>assert.equal(fingerprints().length,2));
test("verified new child metadata returns only its independently verified target",()=>{
  const f=fixture(); const target=verifyTargetMetadata(f.config,f.receipt,f.source,f.metadata);
  assert.equal(target.branchId,f.receipt.branchId); assert.equal(target.host,f.metadata.endpoint.host);
});
for(const [label, change] of [
  ["original branch reuse",f=>{f.receipt.branchId=f.config.originalBranchId;}],
  ["migration-test reuse",f=>{f.receipt.branchId=f.config.branchId;}],
  ["foreign project",f=>{f.metadata.branch.project_id="other-project";}],
  ["wrong name",f=>{f.metadata.branch.name="production";}],
  ["wrong parent",f=>{f.metadata.branch.parent_id="br-other";}],
  ["default branch",f=>{f.metadata.branch.default=true;}],
  ["protected branch",f=>{f.metadata.branch.protected=true;}],
  ["unready branch",f=>{f.metadata.branch.current_state="init";}],
  ["endpoint linked elsewhere",f=>{f.metadata.endpoint.branch_id=f.config.originalBranchId;}],
  ["pooled hostname",f=>{f.metadata.endpoint.host="ep-guest-pooler.fixture.aws.neon.tech";}],
  ["development endpoint overlap",f=>{f.source.originalEndpoints[0].host=f.metadata.endpoint.host;}],
  ["migration-test endpoint overlap",f=>{f.source.migrationEndpoints[0].id=f.metadata.endpoint.id;}],
  ["wrong database",f=>{f.metadata.database.name="other";}],
  ["role from another branch",f=>{f.metadata.role.branch_id=f.config.originalBranchId;}],
]) test(`deny ${label}`,()=>{const f=fixture();change(f);assert.throws(()=>verifyTargetMetadata(f.config,f.receipt,f.source,f.metadata));});
