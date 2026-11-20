"use client";
import { requestReplyDraft } from "@/lib/reply-suggestion-request";
import { useActionState, useRef, useState, useEffect, startTransition } from "react";
import { newConversation, sendReply, changeStatus, suggestReply } from "@/app/app/inbox/actions";
import type { ReplySuggestion } from "@/lib/reply-assistant";
import { supportStatuses, type SupportFormState, type SupportStatus } from "@/lib/support-validation";

function Feedback({ state }: { state: SupportFormState }) {
  return <>{state.error && <p role="alert" className="account-error">{state.error}</p>}{state.fields && <ul className="support-errors" role="alert">{Object.entries(state.fields).map(([key, error]) => <li key={key}>{error}</li>)}</ul>}{state.success && <p role="status" className="support-success">{state.success}</p>}</>;
}
export function NewConversationForm({ workspaceId, customers, canCreateCustomer }: { workspaceId: string; customers: { id: string; name: string; email: string }[]; canCreateCustomer: boolean }) {
  const [mode, setMode] = useState(canCreateCustomer && !customers.length ? "new" : "existing");
  const [state, action, pending] = useActionState(newConversation.bind(null, workspaceId), {} as SupportFormState);
  return <form action={action} className="account-form support-create-form" aria-busy={pending}>
    <Feedback state={state} />
    <div><label htmlFor="customer-mode">Customer</label><select id="customer-mode" name="customerMode" value={mode} onChange={event => setMode(event.target.value)}><option value="existing">Choose an existing customer</option>{canCreateCustomer && <option value="new">Create a new customer</option>}</select></div>
    {mode === "existing" ? <div><label htmlFor="customer-id">Existing customer</label><select id="customer-id" name="customerId" required defaultValue="" aria-invalid={!!state.fields?.customerId}><option value="" disabled>Select a customer</option>{customers.map(customer => <option key={customer.id} value={customer.id}>{customer.name} · {customer.email}</option>)}</select>{!customers.length && <p className="account-hint">No matching customers. {canCreateCustomer ? "Choose “Create a new customer” above, or change your search." : "Ask an owner or admin to add a customer, or change your search."}</p>}</div> : <fieldset className="support-customer-fields"><legend>New customer details</legend><div><label htmlFor="customer-name">Name</label><input id="customer-name" name="name" required maxLength={160} autoComplete="name" aria-invalid={!!state.fields?.name} /></div><div><label htmlFor="customer-email">Email</label><input id="customer-email" name="email" type="email" required maxLength={320} autoComplete="email" aria-invalid={!!state.fields?.email} /></div><div><label htmlFor="customer-phone">Phone <span className="account-hint">(optional)</span></label><input id="customer-phone" name="phone" type="tel" maxLength={40} autoComplete="tel" aria-invalid={!!state.fields?.phone} /></div></fieldset>}
    <div><label htmlFor="conversation-subject">Subject</label><input id="conversation-subject" name="subject" required maxLength={240} aria-invalid={!!state.fields?.subject} placeholder="What does this customer need help with?" /></div>
    <div><label htmlFor="initial-content">Initial agent message <span className="account-hint">(optional)</span></label><textarea id="initial-content" name="content" maxLength={5000} rows={4} aria-invalid={!!state.fields?.content} /><p className="account-hint">This is recorded as your agent message, not as a message received from the customer.</p></div>
    <button className="button button-primary" disabled={pending || (mode === "existing" && !customers.length)}>{pending ? "Creating conversation…" : "Create conversation"}</button>
  </form>;
}
export function AgentReplyForm({ workspaceId, conversationId, suggestionsEnabled = false }: { workspaceId: string; conversationId: string; suggestionsEnabled?: boolean }) {
  const [content, setContent] = useState("");
  const [suggestion, setSuggestion] = useState<ReplySuggestion>({});
  const [suggesting, setSuggesting] = useState(false);
  const attempt = useRef<(() => void) | null>(null);
  useEffect(() => {
    const disconnect = () => { attempt.current?.(); setSuggesting(false); setSuggestion({ error: "The connection was interrupted. Please try again when ready." }); };
    const leave = () => { attempt.current?.(); setSuggesting(false); };
    window.addEventListener("offline", disconnect); window.addEventListener("pagehide", leave);
    return () => { attempt.current?.(); window.removeEventListener("offline", disconnect); window.removeEventListener("pagehide", leave); };
  }, []);
  const reply = useRef<HTMLTextAreaElement>(null);
  const replyRequest = useRef<{ content: string; id: string } | null>(null);
  const [state, action, pending] = useActionState(async (previous: SupportFormState, form: FormData) => {
    const submitted = String(form.get("content") ?? "");
    if (replyRequest.current?.content !== submitted) replyRequest.current = { content: submitted, id: crypto.randomUUID() };
    form.set("requestId", replyRequest.current.id);
    const result = await sendReply(workspaceId, conversationId, previous, form);
    if (result.success) { replyRequest.current = null; setContent(""); setSuggestion({}); } return result;
  }, {});
  function suggest() {
    if (suggesting) return;
    attempt.current?.();
    setSuggestion({}); setSuggesting(true);
    startTransition(() => {
      attempt.current = requestReplyDraft(() => suggestReply(workspaceId, conversationId), result => { setSuggestion(result); setSuggesting(false); });
    });
  }
  return <form action={action} className="account-form support-composer" aria-busy={pending || suggesting}>
    <Feedback state={state} />
    <label htmlFor="agent-reply">Your reply</label>
    <textarea ref={reply} id="agent-reply" name="content" required maxLength={5000} rows={4} value={content} onChange={event => setContent(event.target.value)} aria-invalid={!!state.fields?.content} aria-describedby="reply-delivery" placeholder="Write a thoughtful reply…" />
    <div className="support-composer-bottom"><p id="reply-delivery" className="account-hint">Saved to this workspace only when you send. Email notifications are not connected.</p><button className="button button-primary" disabled={pending || suggesting || !content.trim()}>{pending ? "Sending…" : "Send reply"}</button></div>
    <section aria-label="AI reply assistant">
      <button type="button" className="button button-outline" onClick={suggest} disabled={!suggestionsEnabled || suggesting || pending} aria-describedby="reply-ai-info">{suggesting ? "Suggesting…" : "Suggest reply"}</button>
      <p id="reply-ai-info" className="account-hint">{suggestionsEnabled ? "Recent saved messages are sent to your configured AI provider to draft a reply. Review every suggestion before sending." : "AI suggestions are unavailable. Ask your administrator to configure the server provider."}</p>
      {suggesting && <p role="status" className="account-hint">Preparing a draft. Your current reply stays unchanged.</p>}
      {suggestion.error && <p role="alert" className="account-error">{suggestion.error}</p>}
      {suggestion.draft !== undefined && <div>
        <label htmlFor="ai-reply-draft">AI draft · review and edit</label>
        <textarea id="ai-reply-draft" value={suggestion.draft} onChange={event => setSuggestion({ draft: event.target.value })} rows={4} maxLength={2000} aria-describedby="reply-ai-review" />
        <p id="reply-ai-review" className="account-hint">This draft has not been sent or saved.</p>
        <button type="button" className="button button-outline" disabled={pending || !suggestion.draft.trim()} onClick={() => { setContent(suggestion.draft ?? ""); setSuggestion({}); reply.current?.focus(); }}>{content.trim() ? "Replace reply with draft" : "Use draft"}</button>
        <button type="button" className="button button-outline" onClick={() => setSuggestion({})}>Discard draft</button>
      </div>}
    </section>
  </form>;
}
export function ConversationStatusForm({ workspaceId, conversationId, status }: { workspaceId: string; conversationId: string; status: SupportStatus }) {
  const [state, action, pending] = useActionState(changeStatus.bind(null, workspaceId, conversationId), {} as SupportFormState);
  return <form action={action} className="support-status-form" aria-busy={pending}><Feedback state={state} /><label htmlFor="conversation-status">Status</label><div><select id="conversation-status" name="status" defaultValue={status}>{supportStatuses.map(value => <option key={value} value={value}>{value.charAt(0) + value.slice(1).toLowerCase()}</option>)}</select><button className="button button-outline" disabled={pending}>{pending ? "Saving…" : "Update status"}</button></div></form>;
}
