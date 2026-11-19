import "server-only";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { getDb } from "../db";
import { authConfiguration } from "./configuration";
import { authOptions } from "./options";
import { betterAuthSchemaOptions } from "./schema-options";

let instance: ReturnType<typeof createAuth> | undefined;
function createAuth() {
  const config = authConfiguration();
  return betterAuth({
    ...authOptions(config),
    advanced: { ...authOptions(config).advanced, database: betterAuthSchemaOptions.advanced.database },
    database: prismaAdapter(getDb(), { provider: "postgresql", transaction: true }),
    plugins: [nextCookies()],
  });
}
export function getAuth() { return instance ??= createAuth(); }
