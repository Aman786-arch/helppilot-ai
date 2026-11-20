"use client";
import Link from "next/link";
import { useActionState } from "react";
import { signInGoogle } from "@/app/google-auth-actions";
import type { FormState } from "@/lib/auth-validation";

export function GoogleAuthForm({ failed = false }: { failed?: boolean }) {
  const [state, action, pending] = useActionState(signInGoogle, {} as FormState);
  return <>
    <p className="account-notice">Use your verified Google email to sign in or create an account. You can set up your company workspace after signing in.</p>
    {(failed || state.error) && <p role="alert" className="account-error">{state.error ?? "Google sign-in was cancelled or could not be completed. Please try again."}</p>}
    <form action={action} className="account-form" aria-busy={pending}>
      <button className="button button-primary" type="submit" disabled={pending}>{pending ? "Connecting to Google…" : "Continue with Google"}</button>
      <span className="sr-only" aria-live="polite">{pending ? "Connecting to Google" : ""}</span>
    </form>
    <p className="account-hint">Email and password sign-in is unavailable for this release.</p>
    <p className="account-switch"><Link href="/demo/inbox">Explore the demo</Link></p>
  </>;
}
