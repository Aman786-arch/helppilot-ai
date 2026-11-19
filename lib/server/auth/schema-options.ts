import "server-only";
import type { BetterAuthOptions } from "better-auth";

/** Schema compatibility contract only. No auth instance, handler, secret, or session is created. */
export const betterAuthSchemaOptions = {
  // The UUID strategy also covers deterministic single-use verification identifiers.
  // PostgreSQL's adapter uses our native UUID defaults for normal inserts.
  advanced: { database: { generateId: "uuid" } },
  user: { deleteUser: { enabled: false } },
} satisfies BetterAuthOptions;
