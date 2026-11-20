import "server-only";
import { requireDatabaseUrl } from "../database-url";
export class AuthConfigurationError extends Error { constructor() { super("Authentication is not configured for this environment."); } }
export type AuthConfiguration = { secret: string; baseURL: string; secureCookies: boolean; production?: { google: { clientId: string; clientSecret: string }; mailKey?: string; mailFrom?: string; redisURL: string; redisToken: string } };
const headerSecret = (value: string | undefined) => !!value && value.length <= 8192 && /^[\x21-\x7e]+$/.test(value);
export function authConfiguration(env: Record<string, string | undefined> = process.env): AuthConfiguration {
  const fail = () => { throw new AuthConfigurationError(); };
  if (env.VERCEL_ENV && env.VERCEL_ENV !== "production") return fail();
  const secret = env.BETTER_AUTH_SECRET;
  if (!secret || secret.length < 32 || secret.length > 512 || /replace|placeholder|your_secret|\s/i.test(secret) || !env.DATABASE_URL) return fail();
  let base: URL; try { base = new URL(env.BETTER_AUTH_URL ?? ""); } catch { return fail(); }
  if (base.username || base.password || base.search || base.hash || base.pathname !== "/") return fail();
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(base.hostname);
  if (env.NODE_ENV !== "production") {
    if (!loopback || !["http:", "https:"].includes(base.protocol) || env.BETTER_AUTH_DEV_ALLOW_UNVERIFIED !== "true") return fail();
    return { secret, baseURL: base.origin, secureCookies: base.protocol === "https:" };
  }
  if (env.HELPPILOT_PRODUCTION_AUTH !== "enabled" || (env.VERCEL_ENV && env.VERCEL_ENV !== "production") || env.BETTER_AUTH_DEV_ALLOW_UNVERIFIED === "true"
    || env.HELPPILOT_LOCAL_DEMO || loopback || base.protocol !== "https:" || base.port || !base.hostname.includes(".") || base.hostname.endsWith(".invalid")
    || secret.length < 43 || new Set(secret).size < 16) return fail();
  try { requireHostedAuthDatabase(env); } catch { return fail(); }
  let redis: URL; try { redis = new URL(env.UPSTASH_REDIS_REST_URL ?? ""); } catch { return fail(); }
  if (redis.protocol !== "https:" || !redis.hostname.endsWith(".upstash.io") || redis.port || redis.username || redis.password || redis.pathname !== "/" || redis.search || redis.hash
    || !headerSecret(env.UPSTASH_REDIS_REST_TOKEN) || !/^[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test(env.GOOGLE_CLIENT_ID ?? "")
    || !headerSecret(env.GOOGLE_CLIENT_SECRET) || /replace|placeholder|your_secret/i.test(env.GOOGLE_CLIENT_SECRET!)) return fail();
  return { secret, baseURL: base.origin, secureCookies: true, production: { google: { clientId: env.GOOGLE_CLIENT_ID!, clientSecret: env.GOOGLE_CLIENT_SECRET! }, mailKey: env.RESEND_API_KEY, mailFrom: env.HELPPILOT_AUTH_EMAIL_FROM, redisURL: redis.origin, redisToken: env.UPSTASH_REDIS_REST_TOKEN! } };
}
export function requireHostedAuthDatabase(env: Record<string, string | undefined>) {
  if (env.NODE_TLS_REJECT_UNAUTHORIZED === "0") throw new AuthConfigurationError();
  const value = requireDatabaseUrl(env.DATABASE_URL, true), url = new URL(value);
  if (/^(localhost|127\.|\[|0\.)/i.test(url.hostname) || !env.HELPPILOT_DATABASE_HOST || !env.HELPPILOT_DATABASE_NAME || !env.HELPPILOT_DATABASE_ROLE || url.hostname !== env.HELPPILOT_DATABASE_HOST
    || decodeURIComponent(url.pathname.slice(1)) !== env.HELPPILOT_DATABASE_NAME || decodeURIComponent(url.username) !== env.HELPPILOT_DATABASE_ROLE || !url.password
    || /^(postgres|neondb_owner|neon_superuser)$/i.test(decodeURIComponent(url.username)) || [...url.searchParams.keys()].some(k => k !== "sslmode") || url.searchParams.getAll("sslmode").length !== 1) throw new AuthConfigurationError();
  return value;
}
export function isAuthConfigured() { try { authConfiguration(); return true; } catch { return false; } }
