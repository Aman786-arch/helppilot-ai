import { readFileSync, lstatSync, writeFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { createHash } from "node:crypto";
import pg from "pg";
import { ensure, clientOptions } from "../migration-test/guard.mjs";
import { RESTRICTED_ROLE } from "./privileges.mjs";

export const CREDENTIAL_FILE=".env.guest-access-test.local";
const prefix="HELPPILOT_GUEST_TEST_";
const fields=["PROJECT_ID","BRANCH_ID","ENDPOINT_ID","DATABASE","ROLE","PASSWORD","COPIED_SCHEMA_SHA256"];
export function validateCredentials(values,target) {
  ensure(Object.keys(values).length===fields.length && fields.every(name=>typeof values[prefix+name]==="string"),"Restricted test config has missing or unexpected names.");
  const get=name=>values[prefix+name];
  ensure(get("PROJECT_ID")===target.projectId && get("BRANCH_ID")===target.branchId && get("ENDPOINT_ID")===target.endpointId && get("DATABASE")==="helppilot_dev" && get("ROLE")===RESTRICTED_ROLE,"Restricted credentials do not match the independently verified isolated target.");
  ensure(/^[A-Za-z0-9_-]{64}$/.test(get("PASSWORD")) && /^[a-f0-9]{64}$/.test(get("COPIED_SCHEMA_SHA256")),"Restricted credential/fingerprint format is invalid; values suppressed.");
  return {role:RESTRICTED_ROLE,password:get("PASSWORD"),copiedSchemaHash:get("COPIED_SCHEMA_SHA256")};
}
export function loadCredentials(target) {
  const info=lstatSync(CREDENTIAL_FILE);
  ensure(info.isFile() && !info.isSymbolicLink(),"Restricted test config must be a regular local file.");
  const source=readFileSync(CREDENTIAL_FILE,"utf8"),seen=new Set();
  for(const line of source.split(/\r?\n/)) {
    const key=line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/)?.[1];
    if(key){ensure(!seen.has(key),"Duplicate restricted test configuration key.");seen.add(key);}
  }
  return validateCredentials(parseEnv(source),target);
}
export function saveCredentials(target,password,copiedSchemaHash) {
  ensure(readFileSync(".gitignore","utf8").split(/\r?\n/).includes(".env*"),"Private config is not covered by the expected gitignore rule.");
  const raw={PROJECT_ID:target.projectId,BRANCH_ID:target.branchId,ENDPOINT_ID:target.endpointId,DATABASE:"helppilot_dev",ROLE:RESTRICTED_ROLE,PASSWORD:password,COPIED_SCHEMA_SHA256:copiedSchemaHash};
  const values=Object.fromEntries(Object.entries(raw).map(([key,value])=>[prefix+key,value]));
  validateCredentials(values,target);
  writeFileSync(CREDENTIAL_FILE,"# Private guest-access-test login only. Never commit or print.\n"+Object.entries(values).map(([key,value])=>`${key}=${JSON.stringify(value)}`).join("\n")+"\n",{flag:"wx",mode:0o600});
}
export function restrictedConnection(target,credentials) {
  const config={...target,role:credentials.role,password:credentials.password,copiedSchemaHash:credentials.copiedSchemaHash};
  const client=new pg.Client({...clientOptions(config),application_name:"helppilot-guest-restricted-preflight"});
  client.on("error",()=>{});
  return {client,config};
}
export async function copiedSchemaFingerprint(client) {
  // Catalog metadata only; no application row reads. ACLs are checked separately.
  const objects=(await client.query(`SELECT c.relname,c.relkind,c.relowner::text,c.relrowsecurity,c.relforcerowsecurity
    FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p','v','m','S','f','c') AND c.relname<>'ConversationGuestAccess' ORDER BY c.relname`)).rows;
  const owners=(await client.query(`SELECT (SELECT nspowner::text FROM pg_namespace WHERE nspname='public') AS schema_owner,
    (SELECT datdba::text FROM pg_database WHERE datname=current_database()) AS database_owner`)).rows;
  const columns=(await client.query(`SELECT c.relname,a.attname,a.attnum,format_type(a.atttypid,a.atttypmod) AS type,a.attnotnull,
    pg_get_expr(d.adbin,d.adrelid) AS default_value FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    JOIN pg_attribute a ON a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped LEFT JOIN pg_attrdef d ON d.adrelid=c.oid AND d.adnum=a.attnum
    WHERE n.nspname='public' AND c.relkind='r' AND c.relname<>'ConversationGuestAccess' ORDER BY c.relname,a.attnum`)).rows;
  const constraints=(await client.query(`SELECT c.relname,p.conname,p.convalidated,pg_get_constraintdef(p.oid) AS definition
    FROM pg_constraint p JOIN pg_class c ON c.oid=p.conrelid JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relname<>'ConversationGuestAccess' ORDER BY c.relname,p.conname`)).rows;
  const indexes=(await client.query(`SELECT tablename,indexname,indexdef FROM pg_indexes WHERE schemaname='public' AND tablename<>'ConversationGuestAccess' ORDER BY tablename,indexname`)).rows;
  return createHash("sha256").update(JSON.stringify({objects,owners,columns,constraints,indexes})).digest("hex");
}
