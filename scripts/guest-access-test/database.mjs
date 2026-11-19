import pg from "pg";
import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { ensure, verifyTls, clientOptions } from "../migration-test/guard.mjs";
import { api, fingerprints, NAMES, HASHES } from "./control-plane.mjs";
import { readPrivilegeState, verifyAdditivePrivileges, verifyNoExtraAccess } from "./privileges.mjs";
import { copiedSchemaFingerprint } from "./credentials.mjs";

export const TABLES = ["User", "Session", "Account", "Verification", "Workspace", "WorkspaceMember", "Customer", "Conversation", "Message"];
export async function isolatedConnection(config) {
  const query = new URLSearchParams({ branch_id: config.branchId, endpoint_id: config.endpointId, database_name: "helppilot_dev", role_name: config.role, pooled: "false" });
  const result = await api(config, `/connection_uri?${query}`);
  const url = new URL(result.uri);
  ensure(["postgres:", "postgresql:"].includes(url.protocol) && url.hostname === config.host && (!url.port || url.port === "5432") && !url.hash && decodeURIComponent(url.pathname.slice(1)) === "helppilot_dev" && decodeURIComponent(url.username) === config.role && Boolean(url.password), "API-issued isolated connection URL does not match independent endpoint/database/login identity.");
  // No development or migration-test password/URL is used for this connection.
  const target = { ...config, password: decodeURIComponent(url.password) };
  const client = new pg.Client({ ...clientOptions(target), application_name: "helppilot-guest-access-test" });
  client.on("error", () => {});
  const uri = new URL(url.origin === "null" ? result.uri : url.href);
  uri.search = "";
  uri.searchParams.set("sslmode", "verify-full");
  return { client, uri: uri.href };
}
export async function ledger(client, appliedGuest) {
  const rows = (await client.query('SELECT migration_name, checksum, finished_at, rolled_back_at, applied_steps_count FROM "public"."_prisma_migrations" ORDER BY migration_name')).rows;
  ensure(rows.length === (appliedGuest ? 2 : 1), "Unexpected migration ledger row count; stop without resetting anything.");
  for (const [index, row] of rows.entries()) ensure(row.migration_name === NAMES[index] && row.checksum === HASHES[index] && row.finished_at !== null && row.rolled_back_at === null && row.applied_steps_count >= 1, "Migration history contains an unexpected, changed or incomplete migration.");
  return rows;
}
export async function preflight(client, config, appliedGuest) {
  fingerprints(); verifyTls(client.connection.stream, config);
  const directories = readdirSync("prisma/migrations", { withFileTypes: true }).filter(e => e.isDirectory()).map(e => e.name).sort();
  ensure(JSON.stringify(directories) === JSON.stringify(NAMES), "Local migration directory contains unexpected migrations.");
  await client.query("BEGIN READ ONLY");
  try {
    const { identity,memberships,permissions }=await readPrivilegeState(client,config.role);
    verifyAdditivePrivileges(config,identity,memberships,permissions);
    await verifyNoExtraAccess(client,config.role);
    const relations = (await client.query(`SELECT c.relname, c.relkind, pg_get_userbyid(c.relowner) AS owner, c.relrowsecurity AS rls, c.relforcerowsecurity AS force_rls
      FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p','v','m','S','f','c')`)).rows;
    const expected = [...TABLES, "_prisma_migrations", ...(appliedGuest ? ["ConversationGuestAccess"] : [])].sort();
    ensure(JSON.stringify(relations.map(r=>r.relname).sort()) === JSON.stringify(expected), "Unexpected copied tables or other public relations.");
    ensure(relations.every(r=>r.relkind === "r" && (r.relname!=="ConversationGuestAccess" || r.owner===config.role) && r.rls === false && r.force_rls === false), "Copied objects must remain ordinary/non-RLS; any new guest table must belong to the restricted migrator.");
    ensure(typeof config.copiedSchemaHash==="string" && await copiedSchemaFingerprint(client)===config.copiedSchemaHash,"Copied schema, existing owners, defaults, constraints or indexes changed from the pinned bootstrap baseline.");
    await ledger(client, appliedGuest);
    const enums = (await client.query(`SELECT t.typname FROM pg_type t JOIN pg_namespace n ON n.oid=t.typnamespace WHERE n.nspname='public' AND t.typtype IN ('e','d','r','m')`)).rows;
    ensure(JSON.stringify(enums.map(r=>r.typname).sort()) === JSON.stringify(["WorkspaceRole","ConversationStatus","ConversationPriority","MessageSenderType"].sort()), "Unexpected copied enum/domain state.");
    const routines = (await client.query(`SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public'`)).rows;
    ensure(routines.length === 0, "Unexpected public routines in copied schema.");
    const { rows: constraints } = await client.query(`SELECT conname, convalidated, pg_get_constraintdef(oid) AS definition FROM pg_constraint WHERE connamespace='public'::regnamespace`);
    for (const name of ["Workspace_slug_format","Workspace_name_not_blank","Customer_name_not_blank","Customer_email_canonical","Conversation_subject_not_blank","Conversation_resolution_consistent","Message_content_length","Message_sender_consistent"]) ensure(constraints.some(c=>c.conname===name && c.convalidated), "An initial foundation CHECK constraint is missing or unvalidated.");
    return { version: identity.full_version, versionNum: Number(identity.version) };
  } finally { await client.query("ROLLBACK"); }
}
export function prisma(config, uri, command, schema) {
  ensure(command === "diff", "This blocked-run helper permits read-only Prisma diff only; deployment is not implemented or authorized here.");
  const url = new URL(uri);
  ensure(url.hostname === config.host && decodeURIComponent(url.pathname.slice(1)) === "helppilot_dev" && url.searchParams.get("sslmode") === "verify-full", "Prisma child process target/TLS guard failed.");
  const args = ["migrate","diff","--from-config-datasource","--to-schema",schema,"--script","--exit-code"];
  const result = spawnSync(process.execPath, ["node_modules/prisma/build/index.js", ...args, "--config","prisma.config.ts"], {
    cwd: process.cwd(), windowsHide:true, encoding:"utf8", timeout:120000,
    env: { ...process.env, DATABASE_URL: uri, PGOPTIONS: "-c default_transaction_read_only=on" },
  });
  ensure(!result.error && result.status === 0, "Read-only Prisma schema comparison failed or found schema drift; output suppressed.");
}
