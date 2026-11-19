"use client";

import { useRef, useState } from "react";
import type { Conversation } from "@/lib/demo-data";
import { Icon } from "../icon";

type ReplyComposerProps = {
  conversation: Conversation;
  draft: string;
  onDraft: (value: string) => void;
  onSend: () => void;
};

export function ReplyComposer({ conversation, draft, onDraft, onSend }: ReplyComposerProps) {
  const [suggestionOpen, setSuggestionOpen] = useState(false);
  const replyRef = useRef<HTMLTextAreaElement>(null);

  if (conversation.status === "resolved") {
    return <div className="resolved-notice"><span className="empty-icon"><Icon name="check" size={23} /></span><div><strong>All sorted. A little more breathing room.</strong><p>Use Reopen above if you’d like to add another reply.</p></div></div>;
  }

  return (
    <div className="reply-area">
      <div className="suggestion-control"><button aria-expanded={suggestionOpen} aria-controls="sample-suggestion" onClick={() => setSuggestionOpen(current => !current)}><Icon name="sparkles" size={16} />{suggestionOpen ? "Hide sample suggestion" : "Need a starting point?"}<span className="sample-tag">Prewritten sample</span><Icon name="chevron" size={13} /></button></div>
      {suggestionOpen && <div className="sample-suggestion" id="sample-suggestion"><p>{conversation.suggestion}</p><button className="text-link use-sample" disabled={Boolean(draft.trim())} title={draft.trim() ? "Clear your draft before using the sample" : undefined} onClick={() => { onDraft(conversation.suggestion); setSuggestionOpen(false); replyRef.current?.focus(); }}>Use sample reply <Icon name="arrow" size={15} /></button>{draft.trim() && <small>Your draft is safe. Clear it to use this sample.</small>}</div>}
      <form className="reply-composer" onSubmit={event => { event.preventDefault(); onSend(); replyRef.current?.focus(); }}>
        <label htmlFor="demo-reply">Reply to {conversation.name}<span>Only in this demo</span></label>
        <textarea id="demo-reply" ref={replyRef} value={draft} maxLength={5000} placeholder="Write a thoughtful reply…" onChange={event => onDraft(event.target.value)} onKeyDown={event => { if ((event.ctrlKey || event.metaKey) && event.key === "Enter") { event.preventDefault(); if (draft.trim()) onSend(); } }} />
        <div className="composer-footer"><span className="reply-shortcut">{draft.length ? `${draft.length.toLocaleString()}/5,000 · ` : ""}Ctrl / ⌘ + Enter</span><button className="button button-primary" disabled={!draft.trim()} type="submit">Send demo reply <Icon name="send" size={16} /></button></div>
      </form>
    </div>
  );
}
