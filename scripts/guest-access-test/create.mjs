import { createBranch } from "./control-plane.mjs";
import { SafetyError } from "../migration-test/guard.mjs";
try {
  if (process.argv.slice(2).join(" ") !== "--confirm=guest-access-test") throw new SafetyError("Explicit --confirm=guest-access-test is required.");
  await createBranch();
} catch (error) {
  console.error(error instanceof SafetyError ? `BLOCKED: ${error.message}` : "BLOCKED: local configuration or API inspection failed; private details suppressed.");
  process.exitCode = 1;
}
