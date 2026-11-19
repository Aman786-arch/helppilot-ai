import { AuthFrame } from "@/components/auth/auth-frame";
import { VerificationForm } from "@/components/auth/verification-form";
import { authConfiguration } from "@/lib/server/auth/configuration";
export const dynamic = "force-dynamic";
export const metadata = { referrer: "no-referrer" as const };
export default function VerifyEmailPage() {
  let enabled = false; try { enabled = !!authConfiguration().production; } catch {}
  return <AuthFrame title="Verify your email." description="Confirm your address, then sign in to create your company workspace.">{enabled ? <VerificationForm /> : <p className="account-notice">Email verification is not available in this environment.</p>}</AuthFrame>;
}
