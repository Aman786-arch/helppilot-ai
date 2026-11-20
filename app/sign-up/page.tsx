import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthFrame } from "@/components/auth/auth-frame";
import { AuthForm } from "@/components/auth/auth-form";
import { GoogleAuthForm } from "@/components/auth/google-auth-form";
import { getAuthenticatedUser } from "@/lib/server/auth/session";
import { isAuthConfigured } from "@/lib/server/auth/configuration";
export const dynamic = "force-dynamic";
export default async function SignUpPage() {
  if (process.env.NODE_ENV === "production" && !isAuthConfigured()) return <AuthFrame title="Explore the public demo." description="Account access is not available in this showcase."><p className="account-notice">Try the simulated inbox with fictional data. No account is needed and no real messages are sent.</p><Link className="button button-primary" href="/demo/inbox">Explore interactive demo</Link></AuthFrame>;
  if (await getAuthenticatedUser()) redirect("/app");
  return <AuthFrame title="Make room for better support." description="Create your account, then set up your company workspace.">{process.env.NODE_ENV === "production" ? <GoogleAuthForm /> : <AuthForm registration configured={isAuthConfigured()} />}</AuthFrame>;
}
