"use server";
import { headers } from "next/headers";
import { authConfiguration } from "@/lib/server/auth/configuration";
import { getAuth } from "@/lib/server/auth/server";
import { allowConfiguredAuthAttempt } from "@/lib/server/auth/rate-limit";
import { formInput, trustedOrigin } from "@/lib/server/auth/request-policy";
import type { FormState } from "@/lib/auth-validation";
export async function verifyEmail(_previous: FormState, form: FormData): Promise<FormState> {
  try {
    const config = authConfiguration(), requestHeaders = await headers();
    if (!config.production || !trustedOrigin(requestHeaders.get("origin"), config.baseURL)) return { error: "This request could not be verified." };
    const input = formInput(form);
    if (Object.keys(input).length !== 1 || typeof input.token !== "string" || !/^[A-Za-z0-9_.-]{1,4096}$/.test(input.token)) return { error: "This verification link is invalid or expired. Request a new email." };
    if (!await allowConfiguredAuthAttempt("verify:" + input.token, config)) return { error: "Verification is temporarily unavailable. Please try again later." };
    await getAuth().api.verifyEmail({ headers: requestHeaders, query: { token: input.token } });
    return { success: "Your email is verified. You can now sign in." };
  } catch { return { error: "This verification link is invalid, expired or temporarily unavailable. Request a new email if needed." }; }
}
export async function resendVerification(_previous: FormState, form: FormData): Promise<FormState> {
  try {
    const config = authConfiguration(), requestHeaders = await headers(), input = formInput(form);
    if (!config.production || !trustedOrigin(requestHeaders.get("origin"), config.baseURL)) return { error: "This request could not be verified." };
    if (Object.keys(input).length !== 1 || typeof input.email !== "string" || input.email.length > 320 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email)) return { error: "Enter a valid email address." };
    if (!await allowConfiguredAuthAttempt(input.email, config)) return { error: "Verification is temporarily unavailable. Please try again later." };
    await getAuth().api.sendVerificationEmail({ headers: requestHeaders, body: { email: input.email.trim().toLowerCase() } });
    return { success: "If an unverified account exists for this address, a verification email has been requested." };
  } catch { return { error: "Verification email is temporarily unavailable. Please try again later." }; }
}
