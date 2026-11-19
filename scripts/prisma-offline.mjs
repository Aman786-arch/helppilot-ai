import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

// An allowlist prevents this helper from executing any command that connects to a database.
const mode = process.argv[2];
const commands = {
  validate: ["validate"],
  generate: ["generate"],
  diff: ["migrate", "diff", "--from-empty", "--to-schema", "prisma/schema.prisma", "--script"],
  check: ["migrate", "diff", "--from-empty", "--to-schema", "prisma/schema.prisma", "--script"],
};
if (!Object.hasOwn(commands, mode)) throw new Error("Use validate, generate, diff, or check. No database commands are allowed.");
if (["diff", "check"].includes(mode) && /model ConversationGuestAccess\s*\{/.test(readFileSync("prisma/schema.prisma", "utf8"))) {
  throw new Error("The initial migration is immutable. Use node scripts/guest-migration-offline.mjs check (or generate) for the additive guest migration and foundation comparison.");
}
const result = spawnSync(process.execPath, ["node_modules/prisma/build/index.js", ...commands[mode], "--config", "prisma.config.ts"], {
  cwd: process.cwd(),
  env: { ...process.env, DATABASE_URL: "postgresql://placeholder:placeholder@database.invalid:1/helppilot_offline" },
  encoding: "utf8",
  windowsHide: true,
});
if (result.error) throw result.error;
if (result.stderr) process.stderr.write(result.stderr);
if (result.status !== 0) { if (result.stdout) process.stdout.write(result.stdout); process.exit(result.status ?? 1); }
if (mode === "diff" || mode === "check") {
  const migrationDirectory = "prisma/migrations/20261118000000_initial_foundation";
  const sql = "-- Generated offline from an empty schema. NOT APPLIED TO ANY DATABASE.\n" + result.stdout.trim() + "\n\n" + readFileSync("prisma/hardening.sql", "utf8");
  if (mode === "check") {
    const saved = readFileSync(`${migrationDirectory}/migration.sql`, "utf8");
    if (saved.replaceAll("\r\n", "\n") !== sql.replaceAll("\r\n", "\n")) {
      throw new Error("Migration differs from the offline-generated schema plus hardening.sql. No files were overwritten.");
    }
    console.log("PASS: saved migration matches the offline-generated schema plus hardening.sql. No files were overwritten.");
    process.exit(0);
  }
  mkdirSync(migrationDirectory, { recursive: true });
  writeFileSync(`${migrationDirectory}/migration.sql`, sql);
  writeFileSync("prisma/migrations/migration_lock.toml", 'provider = "postgresql"\n');
  console.log(`Wrote ${migrationDirectory}/migration.sql offline. No database connection was made.`);
} else process.stdout.write(result.stdout);
