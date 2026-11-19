"use client";
import { useActionState, useState } from "react";
import { newConversation, sendReply, changeStatus } from "@/app/app/inbox/actions";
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
export function AgentReplyForm({ workspaceId, conversationId }: { workspaceId: string; conversationId: string }) {
  const [content, setContent] = useState("");
  const [state, action, pending] = useActionState(async (previous: SupportFormState, form: FormData) => {
    const result = await sendReply(workspaceId, conversationId, previous, form);
    if (result.success) setContent(""); return result;
  }, {});
  return <form action={action} className="account-form support-composer" aria-busy={pending}><Feedback state={state} /><label htmlFor="agent-reply">Your reply</label><textarea id="agent-reply" name="content" required maxLength={5000} rows={4} value={content} onChange={event => setContent(event.target.value)} aria-invalid={!!state.fields?.content} aria-describedby="reply-delivery" placeholder="Write a thoughtful reply…" /><div className="support-composer-bottom"><p id="reply-delivery" className="account-hint">Saved to this workspace. Email and customer delivery are not connected yet.</p><button className="button button-primary" disabled={pending || !content.trim()}>{pending ? "Saving…" : "Save reply"}</button></div></form>;
}
export function ConversationStatusForm({ workspaceId, conversationId, status }: { workspaceId: string; conversationId: string; status: SupportStatus }) {
  const [state, action, pending] = useActionState(changeStatus.bind(null, workspaceId, conversationId), {} as SupportFormState);
  return <form action={action} className="support-status-form" aria-busy={pending}><Feedback state={state} /><label htmlFor="conversation-status">Status</label><div><select id="conversation-status" name="status" defaultValue={status}>{supportStatuses.map(value => <option key={value} value={value}>{value.charAt(0) + value.slice(1).toLowerCase()}</option>)}</select><button className="button button-outline" disabled={pending}>{pending ? "Saving…" : "Update status"}</button></div></form>;
}
