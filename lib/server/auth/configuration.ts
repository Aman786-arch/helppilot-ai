import "server-only";

export class AuthConfigurationError extends Error {
  constructor() { super("Authentication is not configured for this environment."); }
}

export function authConfiguration(env: Record<string, string | undefined> = process.env) {
  // Launch is intentionally blocked until email delivery/verification and shared rate limits are configured.
  if (env.NODE_ENV === "production" || env.BETTER_AUTH_DEV_ALLOW_UNVERIFIED !== "true") throw new AuthConfigurationError();
  const secret = env.BETTER_AUTH_SECRET;
  if (!secret || secret.length < 32 || /replace|placeholder|your_secret/i.test(secret) || !env.DATABASE_URL) throw new AuthConfigurationError();
  let base: URL;
  try { base = new URL(env.BETTER_AUTH_URL ?? ""); } catch { throw new AuthConfigurationError(); }
  if (!["localhost", "127.0.0.1", "[::1]"].includes(base.hostname) || !["http:", "https:"].includes(base.protocol)
    || base.username || base.password || base.search || base.hash || base.pathname !== "/") throw new AuthConfigurationError();
  return { secret, baseURL: base.origin, secureCookies: base.protocol === "https:" };
}

export function isAuthConfigured() {
  try { authConfiguration(); return true; } catch { return false; }
}
