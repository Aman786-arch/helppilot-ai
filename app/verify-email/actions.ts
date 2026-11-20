"use server";
import type { FormState } from "@/lib/auth-validation";
// Email delivery remains disabled for the Google-only release.
export async function verifyEmail(_previous: FormState, _form: FormData): Promise<FormState> {
  void _previous; void _form;
  return { error: "Email verification is unavailable. Use Google sign-in." };
}
export async function resendVerification(_previous: FormState, _form: FormData): Promise<FormState> {
  void _previous; void _form;
  return { error: "Email verification is unavailable. Use Google sign-in." };
}
