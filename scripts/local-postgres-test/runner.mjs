import { readFileSync, lstatSync, readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { checkServerIdentity } from "node:tls";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import pg from "pg";
import { ensure, verifyTls } from "../migration-test/guard.mjs";
import { readPrivilegeState, verifyNoExtraAccess } from "../guest-access-test/privileges.mjs";
import { copiedSchemaFingerprint } from "../guest-access-test/credentials.mjs";
import { TARGET, MIGRATIONS, modeFromArgs, parseConfiguration, verifyDiskIdentity, verifyStartupReceipt, verifyLocalIdentity, verifyPrivileges, verifyLedger, verifyRelations, verifyMigrationBytes } from "./policy.mjs";

const ROOT = new URL("../../", import.meta.url);
function regular(path) {
  const info = lstatSync(path);
  ensure(info.isFile() && !info.isSymbolicLink() && info.size < 65536, "Expected a small regular local configuration or public identity file.");
  return readFileSync(path, "utf8");
}
function migrations() {
  const root = new URL("prisma/migrations/", ROOT);
  verifyMigrationBytes(readdirSync(root, { withFileTypes: true }).filter(e => e.isDirectory()).map(e => e.name), MIGRATIONS.map(m => readFileSync(new URL(`${m.name}/migration.sql`, root))));
}
function diskIdentity(config) {
  for (const path of [TARGET.root, TARGET.data, `${TARGET.root}\\tls`]) { const info = lstatSync(path); ensure(info.isDirectory() && !info.isSymbolicLink(), "Local cluster directories must not be links."); }
  const result = spawnSync("C:\\Program Files\\PostgreSQL\\18\\bin\\pg_controldata.exe", [TARGET.data], {
    windowsHide: true, encoding: "utf8", timeout: 5000, maxBuffer: 65536,
    env: { SystemRoot: process.env.SystemRoot, LANG: "C", LC_ALL: "C" },
  });
  ensure(!result.error && result.status === 0, "Unable to independently read local cluster control identity.");
  const lines = regular(`${TARGET.data}\\postmaster.pid`).trimEnd().split(/\r?\n/);
  const receipt = JSON.parse(regular(`${TARGET.root}\\postmaster-identity.json`));
  const disk = { systemIdentifier: result.stdout.match(/^Database system identifier:\s+([0-9]+)\s*$/m)?.[1], version: regular(`${TARGET.data}\\PG_VERSION`).trim(), pid: lines[0], data: lines[1], startEpoch: lines[2], sqlStartEpoch: receipt.SqlStartEpoch, port: lines[3], address: lines[5] };
  verifyStartupReceipt(config, disk, receipt);
  verifyDiskIdentity(config, disk); return disk;
}
function certificatePin(cert, config) { ensure(cert?.raw && createHash("sha256").update(cert.raw).digest("hex") === config.certHash, "Local server certificate fingerprint mismatch."); }

export async function runPreflight(client, config, disk, guest) {
  verifyTls(client.connection.stream, { host: TARGET.tlsName });
  certificatePin(client.connection.stream.getPeerCertificate(), config);
  await client.query("BEGIN READ ONLY");
  try {
    const state = await readPrivilegeState(client, TARGET.role);
    const local = (await client.query(`SELECT current_setting('cluster_name') AS cluster, host(inet_server_addr()) AS address, inet_server_port() AS port,
      current_setting('listen_addresses') AS listen,current_setting('port') AS configured_port,current_setting('ssl') AS ssl,
      floor(extract(epoch FROM pg_postmaster_start_time()))::bigint::text AS start_epoch`)).rows[0];
    verifyLocalIdentity(config, { ...state.identity, ...local }, disk);
    verifyPrivileges(state); await verifyNoExtraAccess(client, TARGET.role);
    const relations = (await client.query(`SELECT c.relname,c.relkind,c.relrowsecurity,c.relforcerowsecurity,pg_get_userbyid(c.relowner) AS owner
      FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p','v','m','S','f','c')`)).rows;
    verifyRelations(relations, guest);
    ensure(await copiedSchemaFingerprint(client) === config.schemaHash, "Foundation schema/owner/default/constraint/index fingerprint mismatch.");
    verifyLedger((await client.query('SELECT migration_name,checksum,finished_at,rolled_back_at,applied_steps_count FROM public."_prisma_migrations" ORDER BY migration_name')).rows, guest);
  } finally { await client.query("ROLLBACK"); }
}

// No deployment, bootstrap, fixture-write or application-activation mode exists in this preparation.
export async function main(args) {
  let client;
  let stage = "command validation";
  try {
    const mode = modeFromArgs(args); // Reject write/unknown modes before opening configuration or sockets.
    stage = "local-only configuration and migration fingerprints";
    const config = parseConfiguration(regular(new URL(".env.local-postgres-test.local", ROOT)), process.env);
    migrations();
    if (mode === "config") { console.log("PASS local-only configuration and reviewed migration files; no connection attempted."); return 0; }
    stage = "independent local disk/postmaster identity";
    const disk = diskIdentity(config);
    const ca = regular(`${TARGET.root}\\tls\\ca.crt`);
    client = new pg.Client({ host: TARGET.host, port: TARGET.port, database: TARGET.database, user: TARGET.role, password: config.password,
      ssl: { ca, rejectUnauthorized: true, minVersion: "TLSv1.2", servername: TARGET.tlsName,
        checkServerIdentity(_host, cert) { const error = checkServerIdentity(TARGET.tlsName, cert); if (error) return error; try { certificatePin(cert, config); } catch { return new Error("LOCAL_CERTIFICATE_REJECTED"); } } },
      options: "-c default_transaction_read_only=on -c search_path=public -c statement_timeout=15000 -c lock_timeout=3000 -c idle_in_transaction_session_timeout=30000",
      connectionTimeoutMillis: 5000, query_timeout: 20000, application_name: "helppilot-local-readonly-test",
    });
    client.on("error", () => {});
    stage = "certificate-verified local authentication";
    await client.connect();
    stage = "read-only identity, privileges, foundation and ledger checks";
    await runPreflight(client, config, disk, mode === "verify-guest");
    console.log("PASS pinned local TLS/postmaster/database/login, restricted permissions, schema fingerprint and migration ledger. No database writes performed."); return 0;
  } catch { console.error(`BLOCKED during ${stage}. Check the reviewed local setup prerequisites; raw errors and private values are suppressed.`); return 1; }
  finally { if (client) await client.end().catch(() => {}); }
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) process.exitCode = await main(process.argv.slice(2));
