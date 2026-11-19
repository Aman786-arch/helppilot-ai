import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import ts from "typescript";
import { getAuthTables } from "better-auth/db";
import { initGetIdField } from "@better-auth/core/db/adapter";

// Inspect the installed 1.7.25 implementation, without creating an auth instance or database.
const { encodeDeterministicId } = await import(new URL("./get-id-field.mjs", import.meta.resolve("@better-auth/core/db/adapter")).href);

// Execute the real leaf TypeScript modules using the existing TS compiler, not copied policy logic.
// No Prisma client is constructed, no authentication session is fabricated, and no database is used.
async function loadTypeScript(path) {
  const destination = resolve("artifacts/backend-tests", path.replaceAll("/", "_").replace(/\.ts$/, ".mjs"));
  mkdirSync(resolve("artifacts/backend-tests"), { recursive: true });
  const source = readFileSync(path, "utf8");
  const result = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } });
  writeFileSync(destination, result.outputText.replaceAll('"../database-url"', '"./lib_server_database-url.mjs"'));
  return import(pathToFileURL(destination).href);
}

const policy = await loadTypeScript("lib/server/auth/policy.ts");
const urls = await loadTypeScript("lib/server/database-url.ts");
const authConfiguration = await loadTypeScript("lib/server/auth/configuration.ts");
const { betterAuthSchemaOptions } = await loadTypeScript("lib/server/auth/schema-options.ts");
const schema = readFileSync("prisma/schema.prisma", "utf8");
const models = Object.fromEntries([...schema.matchAll(/^model (\w+) \{([\s\S]*?)^\}/gm)].map(([, name, body]) => [name, body]));
const modelNames = ["User", "Session", "Account", "Verification", "Workspace", "WorkspaceMember", "Customer", "Conversation", "Message", "ConversationGuestAccess"];
const migration = readFileSync("prisma/migrations/20261118000000_initial_foundation/migration.sql", "utf8");
const sql = migration.replace(/\s+/g, " ");
const fixture = { id: "member-a", workspaceId: "workspace-a", userId: "user-a", role: "AGENT", deactivatedAt: null, user: { deletedAt: null } };

test("ten models use native UUID defaults and their lifecycle timestamps", () => {
  assert.deepEqual(Object.keys(models).sort(), modelNames.toSorted());
  for (const [name, body] of Object.entries(models)) {
    assert.match(body, /\bid\s+String\s+@id\s+@default\(dbgenerated\("gen_random_uuid\(\)"\)\)\s+@db\.Uuid/);
    assert.match(body, /\bcreatedAt\s+DateTime\s+@default\(now\(\)\)\s+@db\.Timestamptz\(3\)/);
    if (!["Message", "ConversationGuestAccess"].includes(name)) assert.match(body, /\bupdatedAt\s+DateTime\s+@default\(now\(\)\)\s+@updatedAt\s+@db\.Timestamptz\(3\)/);
  }
  assert.doesNotMatch(models.Account.match(/^\s+accountId.*$/m)[0], /@db\.Uuid/);
});

test("Prisma auth fields match the actual installed Better Auth core schema", () => {
  const mapping = { string: "String", boolean: "Boolean", date: "DateTime", number: "Int" };
  const tables = getAuthTables(betterAuthSchemaOptions);
  assert.deepEqual(Object.keys(tables).sort(), ["account", "session", "user", "verification"]);
  for (const table of Object.values(tables)) {
    const name = table.modelName[0].toUpperCase() + table.modelName.slice(1);
    for (const [field, specification] of Object.entries(table.fields)) {
      const column = specification.fieldName || field;
      const line = models[name].match(new RegExp(`^\\s+${column}\\s+([^\\n]+)`, "m"))?.[1];
      assert.ok(line, `${name}.${column} exists`);
      const expectedType = mapping[specification.type];
      assert.ok(expectedType, `supported core type for ${name}.${column}`);
      assert.match(line, new RegExp(`^${expectedType}${specification.required ? "(?:\\s|$)" : "\\?(?:\\s|$)"}`));
      if (specification.unique) assert.match(line, /@unique/);
      if (specification.references) assert.match(line, /@db\.Uuid/);
    }
  }
});

test("Better Auth UUID strategy supports all four auth models and native PostgreSQL defaults", () => {
  assert.equal(JSON.parse(readFileSync("node_modules/better-auth/package.json", "utf8")).version, "1.7.25");
  assert.equal(betterAuthSchemaOptions.advanced.database.generateId, "uuid");
  const schema = getAuthTables(betterAuthSchemaOptions);
  const postgresId = initGetIdField({ schema, options: betterAuthSchemaOptions, supportsUUIDs: true });
  const fallbackId = initGetIdField({ schema, options: betterAuthSchemaOptions, supportsUUIDs: false });
  const ids = [];
  for (const model of ["user", "session", "account", "verification"]) {
    const field = postgresId({ customModelName: model });
    assert.equal(field.required, false);
    assert.equal(field.defaultValue, undefined); // The schema's gen_random_uuid() default supplies the ID.
    const generated = fallbackId({ customModelName: model }).defaultValue();
    assert.ok(policy.isUuid(generated));
    ids.push(generated);
    assert.equal(postgresId({ customModelName: model, forceAllowId: true }).transform.input(generated), generated);
  }
  assert.ok(ids.every(policy.isUuid));
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(betterAuthSchemaOptions.user.deleteUser.enabled, false);
});

test("single-use verification IDs remain deterministic UUIDs accepted by the installed adapter", () => {
  const digest = Uint8Array.from({ length: 32 }, (_, index) => index);
  const id = encodeDeterministicId(digest, betterAuthSchemaOptions, { adapter: {}, model: "verification" });
  assert.ok(policy.isUuid(id));
  assert.equal(id, encodeDeterministicId(digest, betterAuthSchemaOptions, { adapter: {}, model: "verification" }));
  const idField = initGetIdField({ schema: getAuthTables(betterAuthSchemaOptions), options: betterAuthSchemaOptions, supportsUUIDs: true });
  assert.equal(idField({ customModelName: "verification", forceAllowId: true }).transform.input(id), id);
});

test("SQL source has no Markdown escapes and retains genuine PostgreSQL regex operators", () => {
  for (const source of [migration, readFileSync("prisma/hardening.sql", "utf8")]) {
    assert.doesNotMatch(source, /```|^\s*#{1,6}\s|^\s*\*--/m);
    assert.doesNotMatch(source, /\\(?:--|[~*+?{}^$])/);
    assert.ok(source.includes('"slug" COLLATE "C" ~ \'^[a-z0-9]+(-[a-z0-9]+)*$\''));
    assert.ok(source.includes('char_length("slug") BETWEEN 3 AND 63'));
    assert.ok(source.includes('"content" ~ \'[^[:space:]]\''));
    assert.ok(source.includes('char_length("content") BETWEEN 1 AND 5000'));
  }
});

test("every migration foreign key has matching column types and a primary/unique target", () => {
  const tables = Object.fromEntries([...migration.matchAll(/CREATE TABLE "(\w+)" \(([\s\S]*?)\n\);/g)].map(([, name, body]) => [name, body]));
  const keys = new Set(modelNames.map(name => `${name}:id`));
  const indexes = [...migration.matchAll(/CREATE (UNIQUE )?INDEX "([^"]+)" ON "(\w+)"\s*\(([^;]+)\);/g)];
  const names = new Set();
  for (const [full, unique, name, table, columns] of indexes) {
    assert.ok(tables[table], full);
    assert.ok(Buffer.byteLength(name) <= 63 && !names.has(name));
    names.add(name);
    if (unique && /^"\w+"(?:,\s*"\w+")*$/.test(columns)) keys.add(`${table}:${columns.replaceAll('"', '').replaceAll(' ', '')}`);
  }
  assert.equal(indexes.length, 26);
  const references = [...migration.matchAll(/ALTER TABLE "(\w+)" ADD CONSTRAINT "([^"]+)" FOREIGN KEY \(([^)]+)\) REFERENCES "(\w+)"\(([^)]+)\) ON DELETE (?:CASCADE|RESTRICT) ON UPDATE RESTRICT;/g)];
  assert.equal(references.length, 13);
  for (const [, source, name, fields, target, targetFields] of references) {
    assert.ok(Buffer.byteLength(name) <= 63);
    const columns = fields.replaceAll('"', '').replaceAll(' ', '').split(',');
    const targetColumns = targetFields.replaceAll('"', '').replaceAll(' ', '').split(',');
    assert.equal(columns.length, targetColumns.length);
    assert.ok(keys.has(`${target}:${targetColumns.join(',')}`), `${name} has a unique target`);
    columns.forEach((column, index) => {
      const type = body => body.match(new RegExp(`^\\s*"${column}"\\s+(\\w+)`, 'm'))?.[1];
      assert.equal(type(tables[source]), 'UUID');
      assert.match(tables[target], new RegExp(`^\\s*"${targetColumns[index]}"\\s+UUID\\b`, 'm'));
    });
  }
  for (const field of ['customerSenderId', 'memberSenderId']) assert.match(tables.Message, new RegExp(`"${field}" UUID,`));
});

test("role policy grants only the documented permissions", () => {
  const agentPermissions = ["conversation:read", "conversation:reply", "conversation:resolve", "customer:read"];
  const adminPermissions = [...agentPermissions, "conversation:assign", "customer:manage", "members:manage", "workspace:manage"];
  const all = [...adminPermissions, "workspace:delete"];
  for (const [role, permitted] of [["OWNER", all], ["ADMIN", adminPermissions], ["AGENT", agentPermissions]]) {
    for (const permission of all) {
      const authorize = () => policy.assertWorkspaceMembership({ ...fixture, role }, "user-a", "workspace-a", permission);
      if (permitted.includes(permission)) assert.equal(authorize().role, role);
      else assert.throws(authorize, policy.AccessDeniedError);
    }
  }
  for (const unknown of ["unknown:permission", "constructor", "toString", "__proto__"]) {
    assert.throws(() => policy.assertWorkspaceMembership(fixture, "user-a", "workspace-a", unknown), policy.AccessDeniedError);
  }
  assert.throws(() => policy.assertWorkspaceMembership({ ...fixture, role: "GUEST" }, "user-a", "workspace-a", "conversation:read"), policy.AccessDeniedError);
});

test("cross-workspace, spoofed identity, absent, deactivated, and deleted memberships are denied", () => {
  for (const [membership, userId, workspaceId] of [
    [null, "user-a", "workspace-a"], [fixture, "user-b", "workspace-a"], [fixture, "user-a", "workspace-b"],
    [{ ...fixture, deactivatedAt: new Date() }, "user-a", "workspace-a"],
    [{ ...fixture, user: { deletedAt: new Date() } }, "user-a", "workspace-a"],
  ]) assert.throws(() => policy.assertWorkspaceMembership(membership, userId, workspaceId, "conversation:read"), policy.AccessDeniedError);
});

test("authentication remains closed without explicit configuration", () => {
  assert.throws(() => authConfiguration.authConfiguration({}), authConfiguration.AuthConfigurationError);
});

test("database URL validation rejects missing/unsafe URLs without disclosing them", () => {
  for (const value of [undefined, "", "bad-secret-string", "mysql://user:secret@localhost/db", "postgresql://p:p@database.invalid:1/offline",
    "postgresql://user:secret@db.example.test/db", "postgresql://user:secret@db.example.test/db?sslmode=no-verify"]) {
    assert.throws(() => urls.requireDatabaseUrl(value), error => !error.message.includes("secret"));
  }
  const local = "postgresql://placeholder:placeholder@127.0.0.1:1/offline";
  assert.equal(urls.requireDatabaseUrl(local), local); // validation only; no socket or pool is created.
  assert.throws(() => urls.requireDatabaseUrl(local, true));
  const secure = "postgresql://placeholder:placeholder@db.example.test/db?sslmode=verify-full";
  assert.equal(urls.requireDatabaseUrl(secure, true), secure);
});

test("offline DDL contains all tables and composite tenant/attribution foreign keys", () => {
  for (const name of modelNames.filter(name => name !== "ConversationGuestAccess")) assert.match(sql, new RegExp(`CREATE TABLE (?:"public"\\.)?"${name}"`));
  for (const [fields, target, references] of [
    ['"workspaceId", "customerId"', "Customer", '"workspaceId", "id"'],
    ['"workspaceId", "assignedMemberId"', "WorkspaceMember", '"workspaceId", "id"'],
    ['"workspaceId", "conversationId"', "Conversation", '"workspaceId", "id"'],
    ['"workspaceId", "memberSenderId"', "WorkspaceMember", '"workspaceId", "id"'],
    ['"workspaceId", "customerSenderId"', "Customer", '"workspaceId", "id"'],
    ['"workspaceId", "conversationId", "customerSenderId"', "Conversation", '"workspaceId", "id", "customerId"'],
  ]) {
    assert.ok(sql.includes(`FOREIGN KEY (${fields}) REFERENCES "${target}"(${references})`) || sql.includes(`FOREIGN KEY (${fields}) REFERENCES "public"."${target}"(${references})`), `composite FK to ${target}: ${fields}`);
  }
});

test("support-history foreign keys restrict deletion and updates; only auth records cascade", () => {
  const constraints = migration.split(";").filter(statement => statement.includes("FOREIGN KEY"));
  const cascades = constraints.filter(statement => statement.includes("ON DELETE CASCADE"));
  assert.equal(cascades.length, 2);
  assert.ok(cascades.every(statement => /ALTER TABLE (?:"public"\.)?"(?:Session|Account)"/.test(statement)));
  for (const constraint of constraints.filter(statement => !statement.includes("ON DELETE CASCADE"))) {
    assert.match(constraint, /ON DELETE RESTRICT ON UPDATE RESTRICT/);
  }
});

test("manual hardening and timeline index are retained in the migration", () => {
  assert.ok(migration.endsWith(readFileSync("prisma/hardening.sql", "utf8")));
  for (const name of ["Message_sender_consistent", "Message_content_length", "Conversation_resolution_consistent", "Customer_email_canonical", "User_email_case_insensitive_key", "Customer_workspaceId_name_prefix_idx"]) assert.ok(migration.includes(`"${name}"`));
  assert.ok(sql.includes('("workspaceId", "conversationId", "createdAt", "id")'));
});
