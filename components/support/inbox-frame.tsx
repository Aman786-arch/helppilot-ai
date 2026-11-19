import Link from "next/link";
import type { ReactNode } from "react";
import { Icon } from "@/components/icon";
import "./support.css";

export function InboxFrame({ workspaceId, workspaceName, workspaces, children }: { workspaceId: string; workspaceName: string; workspaces: { workspaceId: string; workspace: { name: string } }[]; children: ReactNode }) {
  return <main className="support-app"><aside className="support-sidebar"><span className="account-eyebrow">YOUR WORKSPACE</span><h2>{workspaceName}</h2><nav aria-label="Workspace navigation"><Link href={`/app?workspace=${workspaceId}`}><Icon name="home" size={18} />Overview</Link><Link href={`/app/inbox?workspace=${workspaceId}`} aria-current="page"><Icon name="inbox" size={18} />Inbox</Link><Link href="/demo/inbox"><Icon name="sparkles" size={18} />Explore demo</Link></nav>{workspaces.length > 1 && <form className="support-workspace-switch" action="/app/inbox" method="get"><label htmlFor="support-workspace">Switch workspace</label><select id="support-workspace" name="workspace" defaultValue={workspaceId}>{workspaces.map(member => <option key={member.workspaceId} value={member.workspaceId}>{member.workspace.name}</option>)}</select><button className="button button-outline">Switch</button></form>}<p className="support-sidebar-note">Your team’s real conversations. Separate from the fictional demo.</p></aside><div className="support-main">{children}</div></main>;
}
export function SupportTime({ date }: { date: Date }) { return <time dateTime={date.toISOString()}>{new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }).format(date)} UTC</time>; }
