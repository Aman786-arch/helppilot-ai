"use server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { validateAuthInput, type FormState } from "@/lib/auth-validation";
import { getAuth } from "@/lib/server/auth/server";
import { authConfiguration } from "@/lib/server/auth/configuration";
import { allowConfiguredAuthAttempt } from "@/lib/server/auth/rate-limit";
import { formInput, trustedOrigin } from "@/lib/server/auth/request-policy";

async function authenticate(form: FormData, registration: boolean): Promise<FormState> {
  const checked = validateAuthInput(formInput(form), registration);
  if (!checked.valid) return { fields: checked.fields, error: "Please check the highlighted fields." };
  try {
    const config = authConfiguration();
    if (config.production) return { error: "Use Continue with Google to access your account." };
    const requestHeaders = await headers();
    if (!trustedOrigin(requestHeaders.get("origin"), config.baseURL)) return { error: "This request could not be verified. Reload the page and try again." };
    if (!await allowConfiguredAuthAttempt(checked.data.email, config)) return { error: "Too many attempts. Please wait a minute and try again." };
    if (registration) { await getAuth().api.signUpEmail({ headers: requestHeaders, body: { ...checked.data, name: checked.data.name! } }); if (config.production) return { success: "If registration is available for this address, check your inbox to verify your email before signing in." }; }
    else await getAuth().api.signInEmail({ headers: requestHeaders, body: checked.data });
  } catch {
    return { error: registration ? "We couldn’t create your account. Check your details or try signing in." : "Unable to sign in. Check your email and password, or try again later." };
  }
  redirect("/app");
}
export async function signIn(_previous: FormState, form: FormData) { return authenticate(form, false); }
export async function signUp(_previous: FormState, form: FormData) { return authenticate(form, true); }
export async function signOut() {
  const config = authConfiguration();
  const requestHeaders = await headers();
  if (!trustedOrigin(requestHeaders.get("origin"), config.baseURL)) return;
  await getAuth().api.signOut({ headers: requestHeaders });
  redirect("/sign-in");
}
