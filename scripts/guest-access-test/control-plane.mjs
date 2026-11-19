import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { parseEnv } from "node:util";
import { createHash } from "node:crypto";
import { loadLocalEnvironment, validateConfiguration, ensure } from "../migration-test/guard.mjs";

export const NAMES = ["20261118000000_initial_foundation", "20261119000000_conversation_guest_access"];
export const HASHES = ["aa09500223b5fe6b5936b7b48313dc311a13318fe6d8d2332124751ec2e54667", "81ac6d3f794adcb0e886e906fbd614d74758d7139899ee406f7dc2efeb1fca0c"];
export const RECEIPT = "artifacts/guest-access-test/branch.json";
export function fingerprints() {
  return NAMES.map((name, index) => {
    const bytes = readFileSync(`prisma/migrations/${name}/migration.sql`);
    ensure(createHash("sha256").update(bytes).digest("hex") === HASHES[index], "Reviewed migration fingerprint mismatch.");
    return bytes.toString("utf8");
  });
}
export function localConfig() {
  const config = validateConfiguration(loadLocalEnvironment(), {});
  // The development URL is inspected for identity only, never returned or used to connect.
  const source = readFileSync(".env.local", "utf8");
  ensure([...source.matchAll(/^\s*(?:export\s+)?DATABASE_URL\s*=/gm)].length === 1, "Development URL definition must be unambiguous.");
  const url = new URL(parseEnv(source).DATABASE_URL);
  ensure(["postgres:", "postgresql:"].includes(url.protocol) && decodeURIComponent(url.pathname.slice(1)) === "helppilot_dev", "Development database identity differs from the approved source.");
  ensure(url.hostname !== config.host && !url.hostname.includes("-pooler"), "Development direct endpoint must differ from migration-test.");
  return { ...config, developmentHost: url.hostname, developmentRole: decodeURIComponent(url.username) };
}
export async function api(config, path, body) {
  let response;
  try {
    response = await fetch(`https://console.neon.tech/api/v2/projects/${encodeURIComponent(config.projectId)}${path}`, {
      method: body ? "POST" : "GET", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(20000),
      headers: { Authorization: `Bearer ${config.apiKey}`, Accept: "application/json", ...(body ? { "Content-Type": "application/json" } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  } catch { ensure(false, body ? "Neon creation result is unknown; do not retry POST automatically. Inspect branch metadata first." : "Neon read-only API request failed; identity cannot be established."); }
  const resource = path.includes("/roles/") ? "role metadata" : path.includes("/databases/") ? "database metadata" : path.includes("/endpoints/") ? "endpoint metadata" : path.includes("/branches/") ? "branch metadata" : "project/collection metadata";
  ensure(response.ok, `Neon API ${body ? "creation" : resource} rejected (HTTP ${response.status}); body suppressed. No database access authorized.`);
  try { return await response.json(); } catch { ensure(false, "Neon metadata was unreadable; stop before database access."); }
}
export async function sourceIdentity(config) {
  const [p, o, m, oe, me, list] = await Promise.all([
    api(config, ""), api(config, `/branches/${config.originalBranchId}`), api(config, `/branches/${config.branchId}`),
    api(config, `/branches/${config.originalBranchId}/endpoints`), api(config, `/branches/${config.branchId}/endpoints`),
    api(config, "/branches?limit=100"),
  ]);
  ensure(p.project?.id === config.projectId && p.project.name === "helppilot-dev", "Neon project identity mismatch.");
  ensure(o.branch?.id === config.originalBranchId && o.branch.project_id === config.projectId && o.branch.default === true && o.branch.current_state === "ready", "Original/default parent identity is not verified.");
  ensure(m.branch?.id === config.branchId && m.branch.project_id === config.projectId && m.branch.name === "migration-test" && m.branch.id !== o.branch.id, "Existing migration-test identity mismatch.");
  ensure(Array.isArray(oe.endpoints) && oe.endpoints.some(e => e.branch_id === o.branch.id && e.host === config.developmentHost), "Development hostname is not independently linked to the original branch.");
  ensure(Array.isArray(me.endpoints) && me.endpoints.some(e => e.branch_id === m.branch.id && e.id === config.endpointId && e.host === config.host), "Migration-test endpoint identity mismatch.");
  ensure(Array.isArray(list.branches) && !list.pagination?.next_cursor, "Complete branch listing is required before creation.");
  return { original: o.branch, originalEndpoints: oe.endpoints, migrationEndpoints: me.endpoints, branches: list.branches };
}
export async function createBranch() {
  fingerprints();
  const config = localConfig(), source = await sourceIdentity(config);
  ensure(!source.branches.some(b => b.name === "guest-access-test"), "guest-access-test already exists; refusing creation or unreviewed reuse.");
  ensure(!existsSync(RECEIPT), "A local creation receipt already exists; inspect it rather than creating again.");
  console.log("PASS project, original/default parent and existing migration-test endpoint identities; creating only a new child branch.");
  const result = await api(config, "/branches", { branch: { name: "guest-access-test", parent_id: source.original.id, protected: false }, endpoints: [{ type: "read_write" }] });
  ensure(result.branch?.name === "guest-access-test" && result.branch.parent_id === source.original.id && result.branch.project_id === config.projectId && result.branch.id !== config.originalBranchId && result.branch.id !== config.branchId, "Creation response identity mismatch; stop and inspect without retrying.");
  ensure(result.endpoints?.length === 1 && result.endpoints[0].branch_id === result.branch.id, "Creation endpoint relationship is invalid.");
  mkdirSync("artifacts/guest-access-test", { recursive: true });
  // Identifiers only; never persist API responses, passwords, URLs or hosts.
  writeFileSync(RECEIPT, JSON.stringify({ projectId: config.projectId, parentId: source.original.id, branchId: result.branch.id, endpointId: result.endpoints[0].id, createdAt: result.branch.created_at }, null, 2), { mode: 0o600 });
  console.log("PASS created guest-access-test as a new isolated child. No PostgreSQL connection or migration attempted.");
}
export async function targetIdentity(config) {
  const receipt = JSON.parse(readFileSync(RECEIPT, "utf8"));
  ensure(receipt.projectId === config.projectId && receipt.parentId === config.originalBranchId && receipt.branchId !== config.originalBranchId && receipt.branchId !== config.branchId, "Creation receipt does not match the approved isolated target.");
  const source = await sourceIdentity(config);
  const [b, e, d, r] = await Promise.all([
    api(config, `/branches/${receipt.branchId}`), api(config, `/endpoints/${receipt.endpointId}`),
    api(config, `/branches/${receipt.branchId}/databases/helppilot_dev`), api(config, `/branches/${receipt.branchId}/roles/${encodeURIComponent(config.developmentRole)}`),
  ]);
  return verifyTargetMetadata(config, receipt, source, { branch: b.branch, endpoint: e.endpoint, database: d.database, role: r.role });
}
export function verifyTargetMetadata(config, receipt, source, { branch, endpoint, database, role }) {
  ensure(receipt.projectId === config.projectId && receipt.parentId === config.originalBranchId && receipt.branchId !== config.originalBranchId && receipt.branchId !== config.branchId, "Creation receipt does not match the approved isolated target.");
  ensure(branch?.id === receipt.branchId && branch.project_id === config.projectId && branch.name === "guest-access-test" && branch.parent_id === config.originalBranchId && branch.default === false && branch.protected === false && branch.current_state === "ready" && branch.created_at === receipt.createdAt, "New branch identity/readiness/default/protection check failed.");
  ensure(endpoint?.id === receipt.endpointId && endpoint.project_id === config.projectId && endpoint.branch_id === branch.id && endpoint.type === "read_write" && endpoint.disabled === false, "Isolated endpoint-to-branch relationship failed.");
  ensure(/^ep-[a-z0-9-]+\.[a-z0-9.-]+\.neon\.tech$/.test(endpoint.host) && !endpoint.host.includes("-pooler") && endpoint.host.split(".")[0] === endpoint.id, "Isolated endpoint is not a direct Neon hostname.");
  ensure([...source.originalEndpoints, ...source.migrationEndpoints].every(x => x.id !== endpoint.id && x.host !== endpoint.host), "Target overlaps a protected source endpoint.");
  ensure(database?.branch_id === branch.id && database.name === "helppilot_dev" && role?.branch_id === branch.id && role.name === config.developmentRole, "Copied database/login identity is not verified.");
  return { ...config, branchId: branch.id, endpointId: endpoint.id, host: endpoint.host, role: config.developmentRole };
}
