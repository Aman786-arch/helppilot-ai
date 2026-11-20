import { sharedAuthLimit } from "./production-services";
import type { BetterAuthOptions } from "better-auth";
import { verifyGoogleIdToken, type GoogleProfile } from "better-auth/social-providers";
import { getCurrentAdapter } from "@better-auth/core/context";
import type { authConfiguration } from "./configuration";

export function authOptions(config: ReturnType<typeof authConfiguration>) {
  return {
    appName: "HelpPilot AI", baseURL: config.baseURL, secret: config.secret,
    trustedOrigins: [config.baseURL],
    emailAndPassword: { enabled: !config.production, minPasswordLength: 12, maxPasswordLength: 128, requireEmailVerification: false, autoSignIn: !config.production },
    emailVerification: { sendOnSignUp: false, sendOnSignIn: false, autoSignInAfterVerification: false },
    ...(config.production ? {
      socialProviders: { google: {
        clientId: config.production.google.clientId, clientSecret: config.production.google.clientSecret,
        accessType: "online" as const, includeGrantedScopes: false, disableIdTokenSignIn: true, overrideUserInfoOnSignIn: false,
        async getUserInfo(tokens) {
          if (!tokens.idToken) return null;
          // The installed redirect-flow provider decodes by default. Use its public
          // cryptographic verifier before admitting any profile or verified claim.
          const claims = await verifyGoogleIdToken({ token: tokens.idToken, audience: config.production!.google.clientId });
          if (!claims || typeof claims.sub !== "string" || !claims.sub || claims.sub.length > 255 || typeof claims.email !== "string" || claims.email.length > 320
            || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(claims.email) || claims.email_verified !== true || typeof claims.iss !== "string"
            || typeof claims.aud !== "string" || claims.aud !== config.production!.google.clientId || typeof claims.exp !== "number" || typeof claims.iat !== "number"
            || (claims.azp !== undefined && claims.azp !== config.production!.google.clientId)) return null;
          const name = typeof claims.name === "string" && claims.name.trim() ? claims.name.trim().slice(0, 160) : "HelpPilot user";
          const profile: GoogleProfile = { sub: claims.sub, email: claims.email, email_verified: true, aud: claims.aud, iss: claims.iss, exp: claims.exp, iat: claims.iat,
            azp: typeof claims.azp === "string" ? claims.azp : claims.aud, name,
            family_name: typeof claims.family_name === "string" ? claims.family_name : "", given_name: typeof claims.given_name === "string" ? claims.given_name : "", picture: "" };
          return { user: { email: claims.email.toLowerCase(), emailVerified: true, name }, data: profile };
        },
      } },
      account: { storeStateStrategy: "cookie" as const, skipStateCookieCheck: false, storeAccountCookie: false, updateAccountOnSignIn: false,
        accountLinking: { enabled: false, disableImplicitLinking: true, trustedProviders: [], allowDifferentEmails: false } },
      onAPIError: { errorURL: config.baseURL + "/sign-in?oauth=error" },
    } : {}),
    session: { expiresIn: 60 * 60 * 24 * 7, updateAge: 60 * 60 * 24, cookieCache: { enabled: false } },
    advanced: {
      database: { generateId: "uuid" as const }, useSecureCookies: config.secureCookies,
      defaultCookieAttributes: { httpOnly: true, sameSite: "lax" as const, secure: config.secureCookies },
      ipAddress: { disableIpTracking: true, ipAddressHeaders: [] },
    },
    // This built-in limit is defense in depth. Our application gate also covers server API calls.
    rateLimit: { enabled: true, storage: "memory", window: 60, max: 30 },
    user: {
      deleteUser: { enabled: false }, changeEmail: { enabled: false },
      additionalFields: { deletedAt: { type: "date", required: false, input: false, returned: false } },
      ...(config.production ? { validateUserInfo: async ({ user, source }, context) => {
        const deny = { error: "google_sign_in_unavailable", errorDescription: "Unable to complete Google sign-in." };
        const profile = source.oauth?.profile;
        if (source.method !== "oauth" || source.oauth?.providerId !== "google" || source.action === "link-account" || profile?.email_verified !== true
          || typeof profile.email !== "string" || typeof user.email !== "string" || profile.email.toLowerCase() !== user.email.toLowerCase() || user.emailVerified !== true) return deny;
        if (source.action === "sign-in") {
          const adapter = await getCurrentAdapter(context.context.adapter);
          const existing = await adapter.findOne<{ email: string; deletedAt?: Date | null }>({ model: "user", where: [{ field: "id", value: user.id as string }] });
          if (!existing || existing.deletedAt != null || existing.email.toLowerCase() !== user.email.toLowerCase()) return deny;
        }
        if (!await sharedAuthLimit(config, user.email)) return deny;
      } } : {}),
    },
    databaseHooks: {
      ...(config.production ? { account: { create: { before: async (account) => {
        if (account.providerId !== "google") return false;
        // Sign-in only: do not persist Google API tokens or broaden Account grants.
        return { data: { ...account, accessToken: undefined, refreshToken: undefined, idToken: undefined,
          accessTokenExpiresAt: undefined, refreshTokenExpiresAt: undefined, scope: undefined } };
      } } } } : {}),
      session: { create: { before: async (session, context) => {
      if (!context) return false;
      // Registration may still be inside the adapter transaction. A global Prisma
      // query would not necessarily see the newly inserted, uncommitted user.
      const adapter = await getCurrentAdapter(context.context.adapter);
      const user = await adapter.findOne<{ deletedAt?: Date | null; emailVerified?: boolean }>({ model: "user", where: [{ field: "id", value: session.userId }] });
      if (!user || user.deletedAt != null || (config.production && user.emailVerified !== true)) return false;
      if (config.production && !await adapter.findOne({ model: "account", where: [{ field: "userId", value: session.userId }, { field: "providerId", value: "google" }] })) return false;
      return { data: session };
    } } } },
    logger: { disabled: true },
  } satisfies BetterAuthOptions;
}
