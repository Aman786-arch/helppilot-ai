import { localConfig, targetIdentity } from "./control-plane.mjs";
import { preflight } from "./database.mjs";
import { loadCredentials, restrictedConnection } from "./credentials.mjs";
import { SafetyError } from "../migration-test/guard.mjs";
let client;
let stage="independent target identity";
try {
  const base=localConfig(), target=await targetIdentity(base);
  console.log("PASS independently verified helppilot-dev / guest-access-test, original parent, distinct endpoints, database and login metadata.");
  stage="certificate-verified read-only database preflight";
  const credentials=loadCredentials(target), connection=restrictedConnection(target,credentials); client=connection.client;
  await client.connect();
  const result=await preflight(client,connection.config,false);
  console.log("PASS certificate/hostname verification, restricted role, copied nine tables and initial migration ledger. PostgreSQL "+result.version);
  console.log("PASS minimal column grants, no unrelated data access, pinned copied-object integrity and only guest-access migration pending. No database writes performed.");
} catch(error) {
  const code=typeof error?.code==="string" && /^[0-9A-Z_]{2,40}$/.test(error.code)?error.code:"UNAVAILABLE";
  console.error(`BLOCKED stage: ${stage}; sanitized code: ${code}.`);
  if(error instanceof SafetyError) console.error(error.message);
  process.exitCode=1;
}finally{ if(client)await client.end().catch(()=>{}); }
