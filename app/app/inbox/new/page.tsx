import Link from "next/link";
import { InboxFrame } from "@/components/support/inbox-frame";
import { NewConversationForm } from "@/components/support/support-forms";
import { supportService } from "@/lib/server/support";
import { inboxContext, inboxHref, inboxRead, queryValue, type InboxSearch } from "../context";
export default async function NewConversationPage({ searchParams }: { searchParams: Promise<InboxSearch> }) {
  const search = await searchParams, context = await inboxContext(queryValue(search, "workspace"));
  const { workspaceId, workspace } = context.selected;
  const query = queryValue(search, "customerSearch") ?? "";
  const customers = await inboxRead(() => supportService().customers(workspaceId, query));
  return <InboxFrame workspaceId={workspaceId} workspaceName={workspace.name} workspaces={context.workspaces}><Link className="support-back" href={inboxHref(workspaceId)}>← Back to inbox</Link><header className="support-heading"><div><p className="account-eyebrow">START A CONVERSATION</p><h1>A little context goes a long way.</h1><p>Manually record a support request for your team.</p></div></header><section className="support-surface support-new"><form className="support-filter" method="get" action="/app/inbox/new"><input type="hidden" name="workspace" value={workspaceId} /><div><label htmlFor="customer-search">Find an existing customer</label><input id="customer-search" type="search" name="customerSearch" defaultValue={query} maxLength={100} placeholder="Name or email" /></div><button className="button button-outline">Search</button></form><p className="support-picker-note">Showing up to 50 matching customers. Narrow the search to find a specific customer.</p><NewConversationForm workspaceId={workspaceId} customers={customers} canCreateCustomer={["OWNER", "ADMIN"].includes(context.member.role)} /></section></InboxFrame>;
}
