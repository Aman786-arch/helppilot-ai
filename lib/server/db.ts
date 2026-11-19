import "server-only";
import { requireHostedAuthDatabase } from "./auth/configuration";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "./generated/prisma/client";
import { requireDatabaseUrl } from "./database-url";
import { localDemoAdapter } from "./local-demo-db";

const databaseGlobal = globalThis as unknown as { helpPilotPrisma?: PrismaClient };
let productionClient: PrismaClient | undefined;

/** Lazy Node.js-only factory. Importing this module never opens a connection or requires a URL. */
export function getDb(): PrismaClient {
  const production = process.env.NODE_ENV === "production";
  const existing = production ? productionClient : databaseGlobal.helpPilotPrisma;
  if (existing) return existing;
  const connectionString = process.env.HELPPILOT_LOCAL_DEMO ? undefined : production ? requireHostedAuthDatabase(process.env) : requireDatabaseUrl(process.env.DATABASE_URL, false);
  const adapter = process.env.HELPPILOT_LOCAL_DEMO ? localDemoAdapter() : new PrismaPg({ connectionString, max: 5, connectionTimeoutMillis: 5000, idleTimeoutMillis: 30000, application_name: "helppilot-ai" });
  const client = new PrismaClient({ adapter, log: [] });
  if (production) productionClient = client;
  else databaseGlobal.helpPilotPrisma = client;
  return client;
}
