import "server-only";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { checkServerIdentity } from "node:tls";
import { PrismaPg } from "@prisma/adapter-pg";
import { LOCAL_DEMO, localDemoEnabled } from "./local-demo-policy";

const root = process.env.HELPPILOT_LOCAL_DEMO_ROOT ?? "";
const system = "7709853024154839136";
const certificate = "aa23d40c052a88d1819c467c2e0197ac7f9509a7bf24808335d8d8d691d480b9";
const hashes = [
  ["20261118000000_initial_foundation", "aa09500223b5fe6b5936b7b48313dc311a13318fe6d8d2332124751ec2e54667"],
  ["20261119000000_conversation_guest_access", "81ac6d3f794adcb0e886e906fbd614d74758d7139899ee406f7dc2efeb1fca0c"],
];
function reject(): never { throw new Error("Local demo database verification failed."); }
export function localDemoAdapter() {
  if (!localDemoEnabled() || root !== "C:/Dev/helppilot-pg-test") reject();
  const password = process.env.HELPPILOT_LOCAL_DEMO_PASSWORD;
  if (!password || !/^[A-Za-z0-9_-]{64}$/.test(password)) reject();
  const manifest = JSON.parse(readFileSync(root + "/identity.json", "utf8"));
  const receipt = JSON.parse(readFileSync(root + "/postmaster-identity.json", "utf8"));
  const pid = readFileSync(root + "/data/postmaster.pid", "utf8").trimEnd().split(/\r?\n/);
  const controlBinary = process.env.HELPPILOT_LOCAL_DEMO_CONTROL;
  if (controlBinary !== "C:/Program Files/PostgreSQL/18/bin/pg_controldata.exe") reject();
  const control = execFileSync(controlBinary, [root + "/data"],
    { encoding: "utf8", windowsHide: true, timeout: 5000, env: { NODE_ENV: "development", SystemRoot: process.env.SystemRoot, LANG: "C", LC_ALL: "C" } });
  if (manifest.SystemIdentifier !== system || receipt.SystemIdentifier !== system || manifest.ServerCertSha256 !== certificate
    || receipt.ServerCertSha256 !== certificate || receipt.PostmasterPid !== pid[0] || receipt.PidFileEpoch !== pid[2]
    || pid[3] !== "55432" || pid[5] !== "127.0.0.1" || pid[1].replaceAll("\\", "/").toLowerCase() !== (root + "/data").toLowerCase()
    || control.match(/^Database system identifier:\s+([0-9]+)\s*$/m)?.[1] !== system) reject();
  for (const [name, hash] of hashes) {
    if (createHash("sha256").update(readFileSync(process.cwd() + "/prisma/migrations/" + name + "/migration.sql")).digest("hex") !== hash) reject();
  }
  class VerifiedAdapter extends PrismaPg {
    override async connect() {
      const adapter = await super.connect();
      try {
        const result = await adapter.queryRaw({ sql: "SELECT current_database(),current_user,session_user,current_setting('server_version_num'),host(inet_server_addr()),inet_server_port(),current_setting('cluster_name'),floor(extract(epoch FROM pg_postmaster_start_time()))::bigint::text", args: [], argTypes: [] });
        const expected = [LOCAL_DEMO.database, "helppilot_local_app", "helppilot_local_app", "180007", "127.0.0.1", 55432, "helppilot-guest-local-test", receipt.SqlStartEpoch];
        if (JSON.stringify(result.rows) !== JSON.stringify([expected])) reject();
        return adapter;
      } catch { await adapter.dispose(); return reject(); }
    }
  }
  return new VerifiedAdapter({
    host: "127.0.0.1", port: 55432, database: LOCAL_DEMO.database, user: "helppilot_local_app", password,
    max: 5, connectionTimeoutMillis: 5000, idleTimeoutMillis: 30000, application_name: "helppilot-loopback-demo",
    ssl: { ca: readFileSync(root + "/tls/ca.crt", "utf8"), rejectUnauthorized: true, minVersion: "TLSv1.2",
      servername: "localhost", checkServerIdentity(_host, cert) {
        const error = checkServerIdentity("localhost", cert);
        if (error) return error;
        return createHash("sha256").update(cert.raw).digest("hex") === certificate ? undefined : new Error("Local certificate rejected.");
      } },
  });
}