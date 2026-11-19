import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getAuthenticatedUser } from "@/lib/server/auth/session";
import { listMyWorkspaces } from "@/lib/server/repositories/workspaces";
import { requireWorkspaceAccess } from "@/lib/server/auth/authorize";
import { AccessDeniedError, isUuid } from "@/lib/server/auth/policy";
export default async function WorkspacePage({ searchParams }: { searchParams: Promise<{ workspace?: string | string[] }> }) {
  const user = await getAuthenticatedUser(); if (!user) redirect("/sign-in");
  const memberships = await listMyWorkspaces(); if (!memberships.length) redirect("/app/onboarding");
  const requested = (await searchParams).workspace;
  if (requested !== undefined && (typeof requested !== "string" || !isUuid(requested))) notFound();
  const selected = requested ? memberships.find(member => member.workspaceId === requested.toLowerCase()) : memberships[0];
  if (!selected) notFound();
  let role: string;
  try { role = (await requireWorkspaceAccess(selected.workspaceId, "conversation:read")).role; }
  catch (error) { if (error instanceof AccessDeniedError) notFound(); throw error; }
  return <main className="account-dashboard"><span className="account-eyebrow">YOUR WORKSPACE</span><h1>Welcome to {selected.workspace.name}.</h1><p className="account-description">A fresh start for thoughtful customer support.</p><nav aria-label="Workspace navigation"><Link className="button button-primary" href={`/app/inbox?workspace=${selected.workspaceId}`}>Open Inbox →</Link></nav>
    {memberships.length > 1 && <form className="account-selection" action="/app" method="get"><div><label htmlFor="workspace-select">Current workspace</label><select className="account-select" name="workspace" id="workspace-select" defaultValue={selected.workspaceId}>{memberships.map(member => <option key={member.workspaceId} value={member.workspaceId}>{member.workspace.name}</option>)}</select></div><button className="button button-outline">Switch workspace</button></form>}
    <section className="account-card" aria-label="Workspace overview"><dl className="account-grid"><div className="account-stat"><dt>Company</dt><dd>{selected.workspace.name}</dd></div><div className="account-stat"><dt>Signed in as</dt><dd>{user.name}</dd></div><div className="account-stat"><dt>Your role</dt><dd>{role.charAt(0) + role.slice(1).toLowerCase()}</dd></div></dl><div className="account-notice">Your real support inbox is ready. Create a customer and conversation to get started. Team invitations are coming later; the fictional demo stays separate.</div><Link className="button button-primary" href="/demo/inbox">Explore the demo inbox →</Link></section>
  </main>;
}
