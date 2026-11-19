import { redirect } from "next/navigation";
import { AuthFrame } from "@/components/auth/auth-frame";
import { AuthForm } from "@/components/auth/auth-form";
import { getAuthenticatedUser } from "@/lib/server/auth/session";
import { isAuthConfigured } from "@/lib/server/auth/configuration";
export const dynamic = "force-dynamic";
export default async function SignUpPage() {
  if (await getAuthenticatedUser()) redirect("/app");
  return <AuthFrame title="Make room for better support." description="Create your account, then set up your company workspace."><AuthForm registration configured={isAuthConfigured()} /></AuthFrame>;
}
