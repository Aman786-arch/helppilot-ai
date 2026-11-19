import "server-only";
import { createHmac } from "node:crypto";

/** Bounded, synchronous development limiter; no IP/forwarded headers are consulted. */
export function createAuthLimiter(now = Date.now) {
  const buckets = new Map<string, { count: number; expires: number }>();
  return (key: string) => {
    const time = now();
    for (const [id, entry] of buckets) if (entry.expires <= time) buckets.delete(id);
    const consume = (id: string, max: number) => {
      const entry = buckets.get(id);
      if (entry) { entry.count++; return entry.count <= max; }
      if (buckets.size >= 1000) return false;
      buckets.set(id, { count: 1, expires: time + 60_000 });
      return true;
    };
    const global = consume("global", 30);
    const account = consume(`account:${key}`, 5);
    return global && account;
  };
}
// Share the local bucket across route/action bundles and development reloads.
const rateGlobal = globalThis as typeof globalThis & { helpPilotAuthLimiter?: ReturnType<typeof createAuthLimiter> };
const limit = rateGlobal.helpPilotAuthLimiter ??= createAuthLimiter();
export function allowAuthAttempt(email: string, secret: string) {
  return limit(createHmac("sha256", secret).update(email.trim().toLowerCase()).digest("hex"));
}

export async function allowConfiguredAuthAttempt(identity: string, config: import("./configuration").AuthConfiguration) {
  if (config.production) { const { sharedAuthLimit } = await import("./production-services"); return sharedAuthLimit(config, identity); }
  return allowAuthAttempt(identity, config.secret);
}
