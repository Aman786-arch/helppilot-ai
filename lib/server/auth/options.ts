import { sendAuthVerification } from "./production-services";
import type { BetterAuthOptions } from "better-auth";
import { getCurrentAdapter } from "@better-auth/core/context";
import type { authConfiguration } from "./configuration";

export function authOptions(config: ReturnType<typeof authConfiguration>) {
  return {
    appName: "HelpPilot AI", baseURL: config.baseURL, secret: config.secret,
    trustedOrigins: [config.baseURL],
    emailAndPassword: { enabled: true, minPasswordLength: 12, maxPasswordLength: 128, requireEmailVerification: !!config.production, autoSignIn: !config.production },
    emailVerification: { sendOnSignUp: !!config.production, sendOnSignIn: false, autoSignInAfterVerification: false, expiresIn: 3600, ...(config.production ? { sendVerificationEmail: async ({ user, token }: { user: { email: string }; token: string }) => { await sendAuthVerification(config, user.email, token); } } : {}) },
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
    },
    databaseHooks: { session: { create: { before: async (session, context) => {
      if (!context) return false;
      // Registration may still be inside the adapter transaction. A global Prisma
      // query would not necessarily see the newly inserted, uncommitted user.
      const adapter = await getCurrentAdapter(context.context.adapter);
      const user = await adapter.findOne<{ deletedAt?: Date | null; emailVerified?: boolean }>({ model: "user", where: [{ field: "id", value: session.userId }] });
      if (!user || user.deletedAt != null || (config.production && user.emailVerified !== true)) return false;
      return { data: session };
    } } } },
    logger: { disabled: true },
  } satisfies BetterAuthOptions;
}
