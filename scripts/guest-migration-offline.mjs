import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

// Schema-file comparisons only: no datasource/shadow database URL is ever used.
const mode = process.argv[2];
if (!["generate", "check"].includes(mode)) throw new Error("Use generate or check; database operations are not supported.");
const initial = "prisma/migrations/20261118000000_initial_foundation/migration.sql";
const reviewedInitial = "aa09500223b5fe6b5936b7b48313dc311a13318fe6d8d2332124751ec2e54667";
const destination = "prisma/migrations/20261119000000_conversation_guest_access/migration.sql";
const digest = text => createHash("sha256").update(text).digest("hex");
if (digest(readFileSync(initial)) !== reviewedInitial) throw new Error("Initial migration fingerprint changed; stopping offline generation.");
const schema = readFileSync("prisma/schema.prisma", "utf8");
const models = [...schema.matchAll(/^model ConversationGuestAccess \{[\s\S]*?^\}/gm)];
const inverse = [...schema.matchAll(/^\s*guestAccess\s+ConversationGuestAccess\[\][^\S\r\n]*$/gm)];
if (models.length !== 1 || inverse.length !== 1) throw new Error("Expected exactly one guest model and inverse relationship.");
const foundation = schema.replace(models[0][0], "").replace(inverse[0][0], "");
mkdirSync("artifacts/guest-migration", { recursive: true });
const baseline = resolve("artifacts/guest-migration/foundation.prisma");
writeFileSync(baseline, foundation);
function diff(from) {
  const result = spawnSync(process.execPath, ["node_modules/prisma/build/index.js", "migrate", "diff", ...from,
    "--to-schema", from[0] === "--from-empty" ? baseline : "prisma/schema.prisma", "--script", "--config", "prisma.config.ts"], {
    cwd: process.cwd(), encoding: "utf8", windowsHide: true,
    env: { ...process.env, DATABASE_URL: "postgresql://placeholder:placeholder@database.invalid:1/helppilot_offline" },
  });
  if (result.error || result.status !== 0) throw new Error("Offline Prisma schema diff failed. No database was contacted.");
  return result.stdout.trim();
}
const normalize = value => value.replaceAll("\r\n", "\n").trim();
const foundationSql = "-- Generated offline from an empty schema. NOT APPLIED TO ANY DATABASE.\n" + diff(["--from-empty"]) + "\n\n" + readFileSync("prisma/hardening.sql", "utf8");
if (normalize(foundationSql) !== normalize(readFileSync(initial, "utf8"))) throw new Error("Existing foundation models differ from the reviewed initial migration.");
const additive = diff(["--from-schema", baseline]);
// Fail closed if the generated diff affects anything except the new table/indexes.
const statements = additive.replace(/^--.*$/gm, "").split(";").map(value => value.trim()).filter(Boolean);
if (!statements.length || statements.some(statement => !/^(?:CREATE TABLE "ConversationGuestAccess"\s*\(|CREATE (?:UNIQUE )?INDEX "ConversationGuestAccess_[^"]+" ON "ConversationGuestAccess"\s*\(|ALTER TABLE "ConversationGuestAccess" ADD CONSTRAINT "GuestAccess_conversation_customer_fkey" FOREIGN KEY)/.test(statement))) {
  throw new Error("Generated diff is not limited to additive guest-access objects.");
}
const sql = "-- Generated and reviewed OFFLINE. NOT APPLIED. Requires the initial foundation migration.\n" + additive + "\n\n" + readFileSync("prisma/guest-access-hardening.sql", "utf8");
if (existsSync(destination)) {
  if (normalize(readFileSync(destination, "utf8")) !== normalize(sql)) throw new Error("Saved guest migration differs; no migration was overwritten.");
} else {
  if (mode === "check") throw new Error("Guest migration missing. Prepare it using generate first.");
  mkdirSync(resolve(destination, ".."), { recursive: true });
  writeFileSync(destination, sql);
}
if (digest(readFileSync(initial)) !== reviewedInitial) throw new Error("Initial migration changed during comparison.");
console.log("PASS initial fingerprint and generated foundation SQL; additive schema diff plus guest CHECK constraints match.");
console.log(`${destination}\nSHA256 ${digest(readFileSync(destination))}\nNo database connection or SQL execution occurred.`);
