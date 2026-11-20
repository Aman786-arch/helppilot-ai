import "server-only";
import { headers } from "next/headers";
import { getAuth } from "./server";
import { getDb } from "../db";
import { isAuthConfigured, authConfiguration } from "./configuration";
import { isUsableSession } from "./session-policy";

export type AuthenticatedUser = Readonly<{ id: string; name: string; email: string }>;

export class AuthenticationRequiredError extends Error {
  constructor() { super("Sign in to continue"); this.name = "AuthenticationRequiredError"; }
}

/** Resolve identity from the verified HttpOnly cookie and database, never browser user IDs. */
export async function getAuthenticatedUser(): Promise<AuthenticatedUser | null> {
  const requestHeaders = await headers();
  if (!requestHeaders.get("cookie") || !isAuthConfigured()) return null;
  try {
    const session = await getAuth().api.getSession({ headers: requestHeaders, query: { disableCookieCache: true, disableRefresh: true } });
    if (!isUsableSession(session) || !session) return null;
    return await getDb().user.findFirst({ where: { id: session.user.id, deletedAt: null, ...(authConfiguration().production ? { emailVerified: true, accounts: { some: { providerId: "google" } } } : {}) }, select: { id: true, name: true, email: true } });
  } catch { throw new Error("Account access is temporarily unavailable. Please try again."); }
}
export async function requireAuthenticatedUser(): Promise<AuthenticatedUser> {
  const user = await getAuthenticatedUser();
  if (!user) throw new AuthenticationRequiredError();
  return user;
}
