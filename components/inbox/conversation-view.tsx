"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Icon } from "../icon";
import { useDemo } from "./demo-provider";
import { ConversationThread } from "./conversation-thread";
import { ReplyComposer } from "./reply-composer";
import { CustomerDetails } from "./customer-details";

export function ConversationView({ id }: { id: string }) {
  const { conversations, drafts, markRead, updateDraft, sendReply, toggleStatus } = useDemo();
  const [detailsOpen, setDetailsOpen] = useState(false);
  const detailsButton = useRef<HTMLButtonElement>(null);
  const conversation = conversations.find(item => item.id === id);

  useEffect(() => { markRead(id); }, [id, markRead]);

  if (!conversation) return null; // Unknown IDs are handled by the route's not-found boundary.

  function closeDetails() {
    setDetailsOpen(false);
    detailsButton.current?.focus();
  }

  return (
    <div className="conversation-page">
      <div className="conversation-topline"><Link href="/demo/inbox" className="back-to-inbox"><Icon name="back" size={17} /> Back to Inbox</Link><span className="conversation-reference">{id}</span></div>
      <header className="conversation-header">
        <div className="conversation-identity"><span className={`avatar avatar-large ${conversation.color}`}>{conversation.initials}</span><div><h1>{conversation.name}</h1><p>{conversation.subject}</p></div></div>
        <div className="conversation-actions"><span className={`status-badge ${conversation.status}`}><span className="presence-dot" />{conversation.status === "open" ? "Open" : "Resolved"}</span><button ref={detailsButton} className="button button-outline customer-details-trigger" aria-haspopup="dialog" aria-expanded={detailsOpen} aria-controls="customer-details" onClick={() => setDetailsOpen(true)}><Icon name="users" size={17} /><span>Customer details</span></button><button className={`button resolve-button ${conversation.status === "open" ? "button-primary" : "button-outline"}`} onClick={() => toggleStatus(id)}><Icon name={conversation.status === "open" ? "check" : "reset"} size={17} />{conversation.status === "open" ? "Resolve" : "Reopen"}</button></div>
      </header>
      <ConversationThread conversation={conversation} />
      <ReplyComposer conversation={conversation} draft={drafts[id] ?? ""} onDraft={value => updateDraft(id, value)} onSend={() => sendReply(id)} />
      <CustomerDetails conversation={conversation} open={detailsOpen} onClose={closeDetails} />
    </div>
  );
}
