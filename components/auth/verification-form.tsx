"use client";
import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import { verifyEmail, resendVerification } from "@/app/verify-email/actions";
import type { FormState } from "@/lib/auth-validation";
export function VerificationForm() {
  const [token, setToken] = useState("");
  const [verified, verify, verifying] = useActionState(verifyEmail, {} as FormState);
  const [resent, resend, sending] = useActionState(resendVerification, {} as FormState);
  useEffect(() => {
    let active = true;
    const receiveLink = () => {
      if (!active) return;
      const values = new URLSearchParams(window.location.hash.slice(1)), candidate = values.getAll("token");
      setToken(candidate.length === 1 && [...values.keys()].every(key => key === "token") && /^[A-Za-z0-9_.-]{1,4096}$/.test(candidate[0]) ? candidate[0] : "");
      window.history.replaceState(null, "", window.location.pathname);
    };
    window.addEventListener("hashchange", receiveLink);
    queueMicrotask(receiveLink);
    return () => { active = false; window.removeEventListener("hashchange", receiveLink); };
  }, []);
  return <>
    {token && !verified.success && <form action={verify} className="account-form"><input type="hidden" name="token" value={token} /><button className="button button-primary" disabled={verifying}>Verify email</button></form>}
    {verified.error && <p role="alert" className="account-error">{verified.error}</p>}
    {verified.success && <p role="status" className="account-notice">{verified.success}</p>}
    <p><Link href="/sign-in">Continue to sign in</Link></p>
    <form action={resend} className="account-form"><label htmlFor="verification-email">Email address</label><input id="verification-email" name="email" type="email" autoComplete="email" required maxLength={320} /><button className="button button-outline" disabled={sending}>Resend verification email</button></form>
    {resent.error && <p role="alert" className="account-error">{resent.error}</p>}{resent.success && <p role="status" className="account-notice">{resent.success}</p>}
  </>;
}
