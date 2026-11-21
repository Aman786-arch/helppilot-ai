import { replySuggestionsAvailable } from "@/lib/server/reply-assistant";
import Link from "next/link";
import { InboxFrame, SupportTime } from "@/components/support/inbox-frame";
import { AgentReplyForm, ConversationStatusForm } from "@/components/support/support-forms";
import { ConversationHistory } from "@/components/support/conversation-history";
import { supportService } from "@/lib/server/support";
import { inboxContext, inboxHref, inboxRead, queryValue, type InboxSearch } from "../context";
export default async function ConversationPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<InboxSearch> }) {
  const search = await searchParams, { id } = await params;
  const context = await inboxContext(queryValue(search, "workspace")), { workspaceId, workspace } = context.selected;
  const result = await inboxRead(() => supportService().detail(workspaceId, id, queryValue(search, "before")));
  const { item } = result;
  return <InboxFrame workspaceId={workspaceId} workspaceName={workspace.name} workspaces={context.workspaces}><Link className="support-back" href={inboxHref(workspaceId)}>← Back to inbox</Link><header className="support-heading"><div><p className="account-eyebrow">{item.customer.name}</p><h1>{item.subject}</h1><p>Last activity <SupportTime date={item.updatedAt} /></p></div><span className={`support-badge ${item.status.toLowerCase()}`}>{item.status.toLowerCase()}</span></header>
    <div className="support-detail-grid"><section className="support-surface support-thread" aria-label="Conversation history">
      {result.older && <Link className="support-history-link" href={inboxHref(workspaceId, { before: result.older }, item.id)}>← Older messages</Link>}{queryValue(search, "before") && <Link className="support-history-link" href={inboxHref(workspaceId, {}, item.id)}>Latest messages →</Link>}
      {!result.messages.length && <div className="support-empty"><h2>No messages yet</h2><p>Start the conversation with an agent reply.</p></div>}
      <ConversationHistory messages={result.messages} customerName={item.customer.name} />
      {item.status === "RESOLVED" ? <div className="account-notice">This conversation is resolved. Change its status to Open or Pending to reply.</div> : queryValue(search, "before") ? <p className="support-history-link">Open the latest messages to reply.</p> : <AgentReplyForm key={workspaceId + ":" + item.id} workspaceId={workspaceId} conversationId={item.id} suggestionsEnabled={replySuggestionsAvailable(workspaceId)} />}
    </section><aside className="support-surface support-details"><details open><summary>Customer details</summary><dl><dt>Name</dt><dd>{item.customer.name}</dd><dt>Email</dt><dd>{item.customer.email}</dd><dt>Phone</dt><dd>{item.customer.phone ?? "Not provided"}</dd><dt>Priority</dt><dd>{item.priority.toLowerCase()}</dd></dl></details><ConversationStatusForm workspaceId={workspaceId} conversationId={item.id} status={item.status} /><p className="account-hint">Changes are saved to this workspace. No email or customer notifications are sent.</p></aside></div>
  </InboxFrame>;
}
