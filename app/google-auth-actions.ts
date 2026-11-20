"use server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { authConfiguration } from "@/lib/server/auth/configuration";
import { getAuth } from "@/lib/server/auth/server";
import { allowConfiguredAuthAttempt } from "@/lib/server/auth/rate-limit";
import { formInput, trustedOrigin } from "@/lib/server/auth/request-policy";
import type { FormState } from "@/lib/auth-validation";

export async function signInGoogle(_previous: FormState, form: FormData): Promise<FormState> {
  let destination: string;
  try {
    const config = authConfiguration(), requestHeaders = await headers();
    if (!config.production || !trustedOrigin(requestHeaders.get("origin"), config.baseURL) || Object.keys(formInput(form)).length !== 0) return { error: "This request could not be verified. Reload the page and try again." };
    if (!await allowConfiguredAuthAttempt("oauth:google:start", config)) return { error: "Too many attempts. Please wait a minute and try again." };
    const result = await getAuth().api.signInSocial({ headers: requestHeaders, body: {
      provider: "google", callbackURL: config.baseURL + "/app", newUserCallbackURL: config.baseURL + "/app",
      errorCallbackURL: config.baseURL + "/sign-in?oauth=error",
    } });
    const url = new URL(result.url ?? "");
    if (url.origin !== "https://accounts.google.com" || url.pathname !== "/o/oauth2/v2/auth" || url.username || url.password
      || url.searchParams.get("redirect_uri") !== config.baseURL + "/api/auth/callback/google") throw new Error("INVALID_OAUTH_DESTINATION");
    destination = url.toString();
  } catch { return { error: "Google sign-in is temporarily unavailable. Please try again." }; }
  redirect(destination);
}
