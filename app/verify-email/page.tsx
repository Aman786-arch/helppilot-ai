import { AuthFrame } from "@/components/auth/auth-frame";
import Link from "next/link";
export const dynamic = "force-dynamic";
export const metadata = { referrer: "no-referrer" as const };
export default function VerifyEmailPage() {
  return <AuthFrame title="Sign in with Google." description="Use your verified Google email to access HelpPilot."><p className="account-notice">Email verification delivery is unavailable for this release.</p><Link className="button button-primary" href="/sign-in">Go to sign-in</Link></AuthFrame>;
}
