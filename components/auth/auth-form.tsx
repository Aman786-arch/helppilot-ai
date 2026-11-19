"use client";
import Link from "next/link";
import { useActionState, useState } from "react";
import { signIn, signUp } from "@/app/auth-actions";
import type { FormState } from "@/lib/auth-validation";

export function AuthForm({ registration, configured, verificationRequired = false }: { registration: boolean; configured: boolean; verificationRequired?: boolean }) {
  const [state, action, pending] = useActionState(registration ? signUp : signIn, {} as FormState);
  const [visible, setVisible] = useState(false);
  const error = (name: string) => state.fields?.[name] ? <p className="account-field-error" id={`${name}-error`}>{state.fields[name]}</p> : null;
  return <><div className="account-notice">{verificationRequired ? "Verify your email before signing in. Your company workspace is created after verification." : "Local development access: email addresses remain unverified. No verification email is sent."}</div>
    {!configured && <p className="account-error" role="status">Account access isn’t available here yet. You can explore the demo while it’s being set up.</p>}
    <form action={action} className="account-form" aria-busy={pending}>
      {state.success && <p role="status" className="account-notice">{state.success}</p>}{state.error && <p role="alert" className="account-error">{state.error}</p>}{state.fields?.form && <p role="alert" className="account-error">{state.fields.form}</p>}
      {registration && <div><label htmlFor="name">Your name</label><input id="name" name="name" autoComplete="name" required minLength={2} maxLength={160} aria-invalid={!!state.fields?.name} aria-describedby={state.fields?.name ? "name-error" : undefined} />{error("name")}</div>}
      <div><label htmlFor="email">Work email</label><input id="email" name="email" type="email" autoComplete="email" required maxLength={320} placeholder="you@company.com" aria-invalid={!!state.fields?.email} aria-describedby={state.fields?.email ? "email-error" : undefined} />{error("email")}</div>
      <div><label htmlFor="password">Password</label><div className="account-password"><input id="password" name="password" type={visible ? "text" : "password"} autoComplete={registration ? "new-password" : "current-password"} required minLength={registration ? 12 : 1} maxLength={128} aria-invalid={!!state.fields?.password} aria-describedby={state.fields?.password ? "password-error" : registration ? "password-hint" : undefined} /><button type="button" aria-label={visible ? "Hide password" : "Show password"} aria-pressed={visible} onClick={() => setVisible(!visible)}>{visible ? "Hide" : "Show"}</button></div>{registration && <p className="account-hint" id="password-hint">At least 12 characters. A memorable passphrase works well.</p>}{error("password")}</div>
      {registration && <div><label htmlFor="confirmPassword">Confirm password</label><input id="confirmPassword" name="confirmPassword" type={visible ? "text" : "password"} autoComplete="new-password" required minLength={12} maxLength={128} aria-invalid={!!state.fields?.confirmPassword} aria-describedby={state.fields?.confirmPassword ? "confirmPassword-error" : undefined} />{error("confirmPassword")}</div>}
      <button className="button button-primary" type="submit" disabled={pending || !configured}>{pending ? (registration ? "Creating your account…" : "Signing you in…") : registration ? "Create your account →" : "Sign in →"}</button>
      <span className="sr-only" aria-live="polite">{pending ? "Please wait" : ""}</span>
    </form>{verificationRequired && <p className="account-switch"><Link href="/verify-email">Resend a verification email</Link></p>}<p className="account-switch">{registration ? "Already have an account?" : "New to HelpPilot?"} <Link href={registration ? "/sign-in" : "/sign-up"}>{registration ? "Sign in" : "Create an account"}</Link></p></>;
}
