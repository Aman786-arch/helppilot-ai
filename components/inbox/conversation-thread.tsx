"use client";

import { useEffect, useRef } from "react";
import type { Conversation } from "@/lib/demo-data";
import { Icon } from "../icon";

export function ConversationThread({ conversation }: { conversation: Conversation }) {
  const scrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const panel = scrollRef.current;
    if (panel) panel.scrollTop = panel.scrollHeight;
  }, [conversation.id, conversation.messages.length, conversation.status]);

  return (
    <div className="messages-scroll" ref={scrollRef} role="log" aria-label="Conversation messages" aria-live="polite" aria-relevant="additions text" tabIndex={0}>
      <p className="thread-date"><span />Demo conversation · November 18, 2026<span /></p>
      {conversation.messages.map(message => (
        <article className={`message message-${message.author}`} key={message.id}>
          <span className={`avatar avatar-small ${message.author === "customer" ? conversation.color : "agent-avatar"}`}>{message.author === "customer" ? conversation.initials : "YO"}</span>
          <div className="message-content"><div className="message-author"><strong>{message.author === "customer" ? conversation.name : "You"}</strong><time>{message.time}</time></div><div className="message-bubble">{message.body}</div>{message.id.startsWith("local-") && <span className="local-message-label"><Icon name="check" size={12} /> Added to this demo only</span>}</div>
        </article>
      ))}
    </div>
  );
}
