import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { inspect } from "node:util";
import { createHash } from "node:crypto";
import ts from "typescript";
import { loadPrototype, compiledUrl, runtimeFiles } from "./load.mjs";

const { createOfflineInitializer: createSharedInitializer, createOfflineSimulation } = await loadPrototype();
const createOfflineInitializer = (input = {}) => createOfflineSimulation().createInitializer(input);
const { syntheticBindings, MINIMUM_PRIVILEGES, INITIAL_SHA, GUEST_SHA } = await import(compiledUrl("policy"));
const { OPERATIONS } = await import(compiledUrl("types"));
const { verifyReceipt } = await import(compiledUrl("policy"));
const { createMockRegistry, makeMockProvider } = await import(compiledUrl("mock-provider"));
function finish(input = {}, create = createOfflineInitializer) {
  const machine = create(input), history = [machine.snapshot()];
  for (let i = 0; i < 8 && !["failed", "activated"].includes(machine.snapshot().state); i++) history.push(machine.advance());
  return { machine, history, final: machine.snapshot() };
}
function held(input) {
  const result = finish(input); assert.equal(result.final.state, "failed");
  const before = JSON.stringify(result.final);
  for (let i = 0; i < 10; i++) assert.equal(JSON.stringify(result.machine.advance()), before, "terminal failures cannot retry, rotate or clean up");
  assert.equal(new Set(result.final.trace.map(e => e.operation)).size, result.final.trace.length);
  assert.ok(result.final.trace.every(e => OPERATIONS.includes(e.operation)));
  assert.notEqual(result.final.credential, "verified_mock");
  assert.equal(result.final.roleLogin, "unknown", "untrusted provider evidence cannot retain cached LOGIN assurance");
  return result.final;
}
test("successful simulation follows every explicit state and never represents live approval", () => {
  const { final, history, machine } = finish();
  assert.deepEqual(history.map(s => s.state), ["pending_initialization", "role_creation", "password_reset", "authentication_readiness", "privilege_verification", "activation", "activated"]);
  assert.deepEqual(final.trace.map(t => t.operation), [...OPERATIONS]);
  for (const state of history) { assert.equal(state.mode, "offline_mock_only"); assert.equal(state.liveApproved, false); assert.equal(state.workflowApproval, "unconfirmed"); }
  assert.equal(final.credential, "verified_mock"); assert.equal(final.roleLogin, "enabled"); assert.deepEqual(machine.advance(), final);
  assert.ok(history.filter(s => ["password_reset", "authentication_readiness", "privilege_verification", "activation"].includes(s.state)).every(s => s.roleLogin === "disabled"));
});
for (const operation of OPERATIONS) for (const fault of ["failed", "uncertain", "incomplete"]) test(`${operation}: ${fault} stops once without retries or cleanup`, () => {
  const final = held({ faults: { [operation]: fault } });
  assert.equal(final.trace.at(-1).operation, operation); assert.equal(final.trace.at(-1).outcome, "stopped");
  assert.equal(final.reconciliationRequired, operation !== "inspect_target");
  if (operation === "enable_login") assert.equal(final.roleLogin, "unknown");
});
for (const operation of OPERATIONS) for (const fault of ["wrong_project", "wrong_branch", "wrong_parent", "wrong_endpoint", "wrong_host", "wrong_database", "wrong_role", "wrong_initial_hash", "wrong_guest_hash", "default_branch", "protected_branch", "unready_branch", "endpoint_overlap", "tls_invalid"]) test(`identity ${fault} rejected during ${operation}`, () => {
  const final = held({ faults: { [operation]: fault } }); assert.equal(final.failure, "TARGET_MISMATCH");
});
for (const fault of ["admin_membership", "superuser", "create_role", "create_database", "replication", "bypass_rls"]) for (const operation of ["create_nologin", "inspect_privileges", "final_preflight"]) test(`${fault} rejected during ${operation}`, () => {
  assert.equal(held({ faults: { [operation]: fault } }).failure, "UNSAFE_ROLE");
});
for (const operation of ["create_nologin", "reset_password", "check_readiness", "inspect_privileges", "enable_login", "final_preflight"]) for (const fault of ["wrong_role_oid", "excess_privileges", "missing_privilege"]) test(`${operation} rejects ${fault}`, () => held({ faults: { [operation]: fault } }));
for (const operation of OPERATIONS) for (const fault of ["leaked_secret", "secret_exception"]) test(`${operation} ${fault} never reaches snapshots, diagnostics or inspection`, () => {
  const result = held({ faults: { [operation]: fault } });
  const output = JSON.stringify(result) + inspect(result, { depth: 10 });
  assert.doesNotMatch(output, /SENSITIVE_MOCK_SENTINEL|mock-private-value|password=/);
  assert.ok(["SENSITIVE_PROVIDER_RESPONSE", "PROVIDER_EXCEPTION"].includes(result.failure));
});
test("unconfirmed reset/readiness never enables login", () => {
  for (const operation of ["reset_password", "check_readiness"]) {
    const final = held({ faults: { [operation]: "incomplete" } }); assert.ok(!final.trace.some(t => t.operation === "enable_login"));
  }
  assert.equal(held({ faults: { check_readiness: "bootstrap_not_invalidated" } }).failure, "AUTH_NOT_READY");
});
test("premature LOGIN, existing roles and final authentication mismatch fail closed", () => {
  held({ faults: { inspect_target: "existing_role" } });
  for (const operation of ["create_nologin", "reset_password", "check_readiness", "inspect_privileges"]) held({ faults: { [operation]: "login_enabled_early" } });
  const final = held({ faults: { final_preflight: "authentication_mismatch" } });
  assert.equal(final.roleLogin, "unknown"); assert.equal(final.reconciliationRequired, true); assert.equal(final.credential, "pending_mock");
});

for (const operation of ["check_readiness", "inspect_privileges"]) test(`${operation}: contradictory LOGIN evidence invalidates disabled state`, () => {
  const final = held({ faults: { [operation]: "login_enabled_early" } });
  assert.equal(final.failure, "ROLE_IDENTITY_MISMATCH"); assert.equal(final.reconciliationRequired, true);
  assert.ok(!final.trace.some(t => t.operation === "enable_login"));
});
for (const operation of OPERATIONS) for (const fault of ["malformed_receipt", "replayed_receipt"]) test(`${operation}: ${fault} cannot preserve LOGIN assurance or activate`, () => {
  const final = held({ faults: { [operation]: fault } });
  if (fault === "replayed_receipt") assert.equal(final.failure, "STALE_RECEIPT");
});
for (const operation of ["reset_password", "check_readiness", "inspect_privileges", "enable_login", "final_preflight"]) test(`${operation}: a conflicting credential cannot activate`, () => {
  const final = held({ faults: { [operation]: "conflicting_credential" } });
  assert.ok(["RESET_NOT_CONFIRMED", "AUTH_NOT_READY", "AUTH_IDENTITY_MISMATCH"].includes(final.failure));
});

test("default initializer instances share a process-local registry and refuse an existing activated role", () => {
  assert.equal(finish({}, createSharedInitializer).final.state, "activated");
  const again = finish({}, createSharedInitializer).final;
  assert.equal(again.state, "failed"); assert.equal(again.failure, "ROLE_ALREADY_EXISTS");
  assert.deepEqual(again.trace.map(t => t.operation), ["inspect_target"]);
});

test("interleaved absence checks cannot permit duplicate creation or poison the winning attempt", () => {
  const simulation = createOfflineSimulation(), a = simulation.createInitializer(), b = simulation.createInitializer();
  assert.equal(a.advance().state, "role_creation"); assert.equal(b.advance().state, "role_creation");
  assert.equal(a.advance().state, "password_reset");
  const loser = b.advance(); assert.equal(loser.state, "failed"); assert.equal(loser.failure, "DUPLICATE_ROLE_CREATION");
  assert.equal(loser.roleLogin, "unknown"); assert.equal(loser.reconciliationRequired, true);
  for (let i = 0; i < 8; i++) { a.advance(); assert.deepEqual(b.advance(), loser); }
  assert.equal(a.snapshot().state, "activated");
});

test("queued concurrent advances create and activate only once in a shared simulation", async () => {
  const simulation = createOfflineSimulation(), attempts = Array.from({ length: 4 }, () => simulation.createInitializer());
  attempts.forEach(m => m.advance());
  await Promise.all(Array.from({ length: 12 }, () => Promise.resolve().then(() => attempts.forEach(m => m.advance()))));
  assert.equal(attempts.filter(m => m.snapshot().state === "activated").length, 1);
  assert.deepEqual(attempts[0].snapshot().trace.map(t => t.operation), [...OPERATIONS]);
  for (const m of attempts.slice(1)) { assert.equal(m.snapshot().failure, "DUPLICATE_ROLE_CREATION"); assert.equal(m.snapshot().trace.length, 2); }
});

for (const operation of OPERATIONS.slice(1)) for (const fault of ["failed", "uncertain", "incomplete", "secret_exception"]) test(`${operation}: ${fault} remains quarantined across new attempts`, () => {
  const simulation = createOfflineSimulation();
  const first = finish({ faults: { [operation]: fault } }, simulation.createInitializer).final;
  assert.equal(first.state, "failed"); assert.equal(first.reconciliationRequired, true);
  const second = finish({}, simulation.createInitializer).final;
  assert.equal(second.state, "failed"); assert.equal(second.failure, "ROLE_RECONCILIATION_REQUIRED");
  assert.equal(second.reconciliationRequired, true); assert.equal(second.roleLogin, "unknown");
  assert.deepEqual(second.trace.map(t => t.operation), ["inspect_target"]);
});

test("a receipt from an activated attempt cannot initialize another attempt for the same role", () => {
  const simulation = createOfflineSimulation(); assert.equal(finish({}, simulation.createInitializer).final.state, "activated");
  const replay = finish({ faults: { inspect_target: "cross_attempt_receipt" } }, simulation.createInitializer).final;
  assert.equal(replay.state, "failed"); assert.equal(replay.failure, "STALE_RECEIPT"); assert.equal(replay.roleLogin, "unknown");
  assert.deepEqual(replay.trace.map(t => t.operation), ["inspect_target"]);
});

for (const field of ["operation", "request", "attempt"]) test(`receipt binding independently rejects a mismatched ${field}`, () => {
  const target = syntheticBindings(), provider = makeMockProvider(target, {}, createMockRegistry());
  const request = Object.freeze(Object.create(null));
  const expected = { operation: "inspect_target", request, attempt: provider.attempt };
  const receipt = provider.call("inspect_target", request);
  assert.doesNotThrow(() => verifyReceipt(receipt, target, expected));
  const forged = { ...receipt, [field]: field === "operation" ? "create_nologin" : Object.freeze(Object.create(null)) };
  assert.throws(() => verifyReceipt(forged, target, expected), error => error.code === "STALE_RECEIPT");
});

test("credential handles from another role cannot authenticate the current role", () => {
  const simulation = createOfflineSimulation(), target = syntheticBindings(); target.projectId = "project-offline-other";
  assert.equal(finish({ target }, simulation.createInitializer).final.state, "activated");
  const conflict = finish({ faults: { reset_password: "conflicting_credential" } }, simulation.createInitializer).final;
  assert.equal(conflict.state, "failed"); assert.equal(conflict.failure, "RESET_NOT_CONFIRMED"); assert.equal(conflict.roleLogin, "unknown");
  assert.ok(!conflict.trace.some(t => t.operation === "enable_login"));
});

test("endpoint or database aliases cannot bypass the branch-scoped role reservation", () => {
  const simulation = createOfflineSimulation(); assert.equal(finish({}, simulation.createInitializer).final.state, "activated");
  const target = syntheticBindings(); target.endpointId = "ep-offline-alias"; target.host = "ep-offline-alias.prototype.invalid";
  const alias = finish({ target }, simulation.createInitializer).final;
  assert.equal(alias.state, "failed"); assert.equal(alias.failure, "ROLE_ALREADY_EXISTS");
});

for (const key of ["target", "representation", "faults"]) for (const value of [null, undefined, false, "", []]) test(`${key}: explicit invalid value rejected before provider operations`, () => {
  const final = held({ [key]: value }); assert.equal(final.trace.length, 0); assert.equal(final.reconciliationRequired, false);
});
test("omitted properties retain documented defaults without reserving a role for invalid input", () => {
  const simulation = createOfflineSimulation();
  assert.equal(finish({ target: null }, simulation.createInitializer).final.trace.length, 0);
  assert.equal(finish({}, simulation.createInitializer).final.state, "activated");
});
test("SCRAM, plaintext-SQL and externally supplied password representations are refused before adapter operations", () => {
  for (const representation of ["client_scram", "SCRAM-SHA-256$synthetic-sensitive-value", "plaintext_sql", "provider_generated"]) {
    const final = held({ representation }); assert.equal(final.failure, "UNSUPPORTED_PASSWORD_REPRESENTATION"); assert.equal(final.trace.length, 0); assert.ok(!JSON.stringify(final).includes(representation));
  }
});
test("live adapters, executors, paths and environment switches cannot be injected", () => {
  let calls = 0;
  for (const input of [{ provider: { createRole() { calls++; } } }, { live: true }, { credentialFile: ".env.guest-access-test.local" }, { fetch() { calls++; } }]) assert.equal(held(input).trace.length, 0);
  const getter = {}; Object.defineProperty(getter, "provider", { enumerable: true, get() { calls++; throw new Error("secret"); } }); held(getter);
  assert.equal(calls, 0);
});
test("real hostnames cannot enter a simulation and bindings are copied against caller mutation", () => {
  const target = syntheticBindings(); target.host = "ep-real.region.aws.neon.tech"; assert.equal(held({ target }).failure, "OFFLINE_IDENTITIES_REQUIRED");
  const original = syntheticBindings(), machine = createOfflineInitializer({ target: original }); original.database = "wrong";
  for (let i = 0; i < 7; i++) machine.advance(); assert.equal(machine.snapshot().state, "activated");
});
test("snapshots cannot change state, trace or secret readiness", () => {
  const { machine, final } = finish(); assert.throws(() => { final.state = "pending_initialization"; });
  assert.throws(() => final.trace.push({ operation: "reset_password" }));
  assert.deepEqual(Object.keys(machine).sort(), ["advance", "snapshot"]); assert.equal(machine.snapshot().state, "activated");
});
test("migration pins equal the reviewed files and ledger scope matches existing policy", () => {
  const policy = readFileSync("scripts/guest-access-test/privileges.mjs", "utf8");
  for (const name of ["workspaceId", "customerId", "applied_steps_count", "logs", "finished_at"]) assert.ok(policy.includes(`"${name}"`));
  assert.ok(!MINIMUM_PRIVILEGES.some(p => /database:CREATE|:ALL|:DELETE|:TRUNCATE|rolled_back_at/.test(p)));
  for (const [migration, fingerprint] of [["20261118000000_initial_foundation", INITIAL_SHA], ["20261119000000_conversation_guest_access", GUEST_SHA]]) {
    assert.equal(createHash("sha256").update(readFileSync(`prisma/migrations/${migration}/migration.sql`)).digest("hex"), fingerprint);
  }
});
test("runtime import graph has no I/O, environment, SQL executor or live provider capability", () => {
  for (const name of runtimeFiles) {
    const source = readFileSync(`scripts/credential-init-prototype/${name}.ts`, "utf8"), tree = ts.createSourceFile(name, source, ts.ScriptTarget.Latest, true);
    function visit(node) {
      if (ts.isImportDeclaration(node)) assert.ok(runtimeFiles.some(file => node.moduleSpecifier.text === `./${file}`), `unexpected import in ${name}`);
      if (ts.isIdentifier(node)) assert.ok(!["process", "globalThis", "fetch", "WebSocket", "XMLHttpRequest", "require", "eval", "Function", "Deno", "Bun"].includes(node.text), `forbidden capability in ${name}`);
      assert.notEqual(node.kind, ts.SyntaxKind.ImportKeyword, "dynamic import is prohibited"); ts.forEachChild(node, visit);
    } visit(tree);
  }
});
test("simulation completes in a child that denies all built-in/provider imports and global network calls", () => {
  const code = `import {registerHooks} from 'node:module';
    globalThis.fetch=()=>{throw Error('NETWORK_DENIED')};globalThis.WebSocket=class {constructor(){throw Error('NETWORK_DENIED')}};
    registerHooks({resolve(specifier,context,next){if(specifier.startsWith('node:')||!specifier.startsWith('.')&&!specifier.startsWith('file:'))throw Error('CAPABILITY_DENIED');return next(specifier,context)}});
    const {createOfflineInitializer}=await import(process.argv[1]);const machine=createOfflineInitializer();for(let i=0;i<8;i++)machine.advance();console.log(JSON.stringify(machine.snapshot()));`;
  const child = spawnSync(process.execPath, ["--input-type=module", "-e", code, compiledUrl("machine")], { encoding: "utf8", windowsHide: true, timeout: 15000 });
  assert.equal(child.status, 0, "capability-denied simulation failed"); assert.equal(JSON.parse(child.stdout).state, "activated");
});
test("CLI emits only mock diagnostics and rejects live flags without printing supplied arguments", () => {
  const cli = resolve("scripts/credential-init-prototype/run.mjs");
  const child = spawnSync(process.execPath, [cli, "--fault=reset_password:secret_exception"], { encoding: "utf8", windowsHide: true, timeout: 15000 });
  assert.equal(child.status, 1); assert.doesNotMatch(child.stdout + child.stderr, /SENSITIVE_MOCK_SENTINEL|mock-private-value|password=/); assert.equal(JSON.parse(child.stdout).states.at(-1).state, "failed");
  const bad = spawnSync(process.execPath, [cli, "--live=synthetic-private-argument"], { encoding: "utf8", windowsHide: true, timeout: 15000 });
  assert.equal(bad.status, 1); assert.ok(!bad.stdout.includes("synthetic-private-argument"));
});
