import { redirect } from "next/navigation";
import { AuthFrame } from "@/components/auth/auth-frame";
import { AuthForm } from "@/components/auth/auth-form";
import { getAuthenticatedUser } from "@/lib/server/auth/session";
import { isAuthConfigured } from "@/lib/server/auth/configuration";
export const dynamic = "force-dynamic";
export default async function SignInPage() {
  if (await getAuthenticatedUser()) redirect("/app");
  return <AuthFrame title="Welcome back." description="A calmer day of customer support starts here."><AuthForm registration={false} configured={isAuthConfigured()} /></AuthFrame>;
}
