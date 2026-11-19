import Link from "next/link";
import { Icon } from "@/components/icon";
import { InboxFrame, SupportTime } from "@/components/support/inbox-frame";
import { supportService } from "@/lib/server/support";
import { supportStatuses } from "@/lib/support-validation";
import { inboxContext, inboxHref, inboxRead, queryValue, type InboxSearch } from "./context";

export default async function InboxPage({ searchParams }: { searchParams: Promise<InboxSearch> }) {
  const search = await searchParams, context = await inboxContext(queryValue(search, "workspace"));
  const { workspaceId, workspace } = context.selected;
  const status = queryValue(search, "status"), query = queryValue(search, "q");
  const result = await inboxRead(() => supportService().list(workspaceId, { status, query, after: queryValue(search, "after") }));
  return <InboxFrame workspaceId={workspaceId} workspaceName={workspace.name} workspaces={context.workspaces}>
    <header className="support-heading"><div><p className="account-eyebrow">CUSTOMER SUPPORT</p><h1>Your team’s inbox<span>.</span></h1><p>One workspace. Every conversation, in context.</p></div><Link className="button button-primary" href={inboxHref(workspaceId, {}, "new")}><Icon name="mail" size={16} />New conversation</Link></header>
    <section className="support-surface" aria-label="Conversations"><form className="support-filter" method="get" action="/app/inbox"><input type="hidden" name="workspace" value={workspaceId} /><div><label htmlFor="support-query">Search conversations</label><input type="search" id="support-query" name="q" defaultValue={query} maxLength={100} placeholder="Customer, email or subject" /></div><div><label htmlFor="support-filter-status">Status</label><select id="support-filter-status" name="status" defaultValue={status ?? ""}><option value="">All statuses</option>{supportStatuses.map(value => <option key={value} value={value}>{value.charAt(0) + value.slice(1).toLowerCase()}</option>)}</select></div><button className="button button-outline">Apply</button><Link className="support-clear" href={inboxHref(workspaceId)}>Clear</Link></form>
      {!result.items.length ? <div className="support-empty"><Icon name="inbox" size={34} /><h2>{query || status ? "No matching conversations" : "A clear inbox. A fresh start."}</h2><p>{query || status ? "Try another search or status." : "Create a conversation with an existing customer, or add a new customer and conversation together."}</p><Link className="button button-outline" href={query || status ? inboxHref(workspaceId) : inboxHref(workspaceId, {}, "new")}>{query || status ? "Show all conversations" : "Create your first conversation"}</Link></div> : <ul className="support-list">{result.items.map(item => <li key={item.id}><Link href={inboxHref(workspaceId, {}, item.id)} className="support-row"><span className="avatar sage" aria-hidden="true">{item.customer.name.slice(0, 2).toUpperCase()}</span><div className="support-row-content"><div><strong>{item.customer.name}</strong><span className={`support-badge ${item.status.toLowerCase()}`}>{item.status.toLowerCase()}</span></div><h2>{item.subject}</h2><p>{item.messages[0]?.content ?? "No messages yet"}</p></div><div className="support-row-meta"><SupportTime date={item.updatedAt} /><small>{item.priority.toLowerCase()} priority</small></div><Icon name="chevron" size={17} /></Link></li>)}</ul>}
    </section>{result.next && <nav className="support-pagination" aria-label="Conversation pages"><Link className="button button-outline" href={inboxHref(workspaceId, { status, q: query, after: result.next })}>Next page →</Link></nav>}
  </InboxFrame>;
}
