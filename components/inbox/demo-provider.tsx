"use client";

import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { demoConversations, type Conversation } from "@/lib/demo-data";

export type InboxFilter = "open" | "resolved" | "all";

type DemoContextValue = {
  conversations: Conversation[];
  drafts: Record<string, string>;
  query: string;
  filter: InboxFilter;
  lastOpenedId: string | null;
  announcement: string;
  setQuery: (query: string) => void;
  setFilter: (filter: InboxFilter) => void;
  markRead: (id: string) => void;
  updateDraft: (id: string, value: string) => void;
  sendReply: (id: string) => void;
  toggleStatus: (id: string) => void;
  resetDemo: () => void;
};

const DemoContext = createContext<DemoContextValue | null>(null);

export function matchesQuery(conversation: Conversation, query: string): boolean {
  const term = query.trim().toLowerCase();
  return [conversation.name, conversation.subject, conversation.email,
    conversation.company, conversation.id, ...conversation.messages.map(message => message.body)]
    .some(value => value.toLowerCase().includes(term));
}

/** Lives in /demo/layout so client-side route changes never discard the workspace. */
export function DemoProvider({ children }: { children: ReactNode }) {
  const [conversations, setConversations] = useState<Conversation[]>(() => structuredClone(demoConversations));
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<InboxFilter>("open");
  const [lastOpenedId, setLastOpenedId] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");

  const markRead = useCallback((id: string) => {
    setLastOpenedId(id);
    setConversations(current => current.map(conversation =>
      conversation.id === id && conversation.unread ? { ...conversation, unread: false } : conversation));
  }, []);

  function updateDraft(id: string, value: string) {
    setDrafts(current => ({ ...current, [id]: value.slice(0, 5000) }));
  }

  function sendReply(id: string) {
    const conversation = conversations.find(item => item.id === id);
    const body = drafts[id]?.trim();
    if (!conversation || conversation.status !== "open" || !body) return;
    const message = {
      id: `local-${crypto.randomUUID()}`,
      author: "agent" as const,
      body,
      time: new Date().toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }),
    };
    setConversations(current => current.map(item => item.id === id
      ? { ...item, messages: [...item.messages, message], preview: body, time: "Now", unread: false }
      : item));
    setDrafts(current => ({ ...current, [id]: "" }));
    setAnnouncement(`Demo reply added to ${conversation.name}’s conversation. Nothing was delivered externally.`);
  }

  function toggleStatus(id: string) {
    const conversation = conversations.find(item => item.id === id);
    if (!conversation) return;
    const status = conversation.status === "open" ? "resolved" : "open";
    setConversations(current => current.map(item => item.id === id ? { ...item, status } : item));
    setAnnouncement(`${conversation.name}’s demo conversation ${status === "open" ? "reopened" : "resolved"}.`);
  }

  function resetDemo() {
    setConversations(structuredClone(demoConversations));
    setDrafts({});
    setQuery("");
    setFilter("open");
    setLastOpenedId(null);
    setAnnouncement("Demo reset. All local replies and drafts were cleared.");
  }

  return (
    <DemoContext.Provider value={{ conversations, drafts, query, filter, lastOpenedId, announcement,
      setQuery, setFilter, markRead, updateDraft, sendReply, toggleStatus, resetDemo }}>
      {children}
      <div className="sr-only" role="status">{announcement}</div>
    </DemoContext.Provider>
  );
}

export function useDemo(): DemoContextValue {
  const context = useContext(DemoContext);
  if (!context) throw new Error("useDemo must be used inside DemoProvider");
  return context;
}
