import { redirect } from "next/navigation";
import { WorkspaceForm } from "@/components/auth/workspace-form";
import { listMyWorkspaces } from "@/lib/server/repositories/workspaces";
import { getAuthenticatedUser } from "@/lib/server/auth/session";
export default async function OnboardingPage() {
  if (!await getAuthenticatedUser()) redirect("/sign-in");
  if ((await listMyWorkspaces()).length) redirect("/app");
  return <main className="account-dashboard" style={{ maxWidth: 580 }}><section className="account-card"><span className="account-eyebrow">ONE LAST STEP</span><h1>A home for your team.</h1><p className="account-description">Create your company workspace. You’ll start as its owner.</p><WorkspaceForm /></section></main>;
}
