"use client";

import { Icon } from "../icon";
import { ConversationList } from "./conversation-list";
import { matchesQuery, useDemo, type InboxFilter } from "./demo-provider";

export function Inbox() {
  const { conversations, query, filter, setQuery, setFilter } = useDemo();
  const counts = {
    open: conversations.filter(conversation => conversation.status === "open").length,
    resolved: conversations.filter(conversation => conversation.status === "resolved").length,
    all: conversations.length,
  };
  const visible = conversations.filter(conversation =>
    (filter === "all" || conversation.status === filter) && matchesQuery(conversation, query));

  return (
    <div className="inbox-page">
      <header className="inbox-heading"><div><p className="overline">YOUR SUPPORT SPACE</p><h1>A clearer inbox<span className="heading-dot">.</span></h1><p>Good conversations start with a little focus.</p></div><div className="inbox-count"><strong>{counts.open}</strong><span>open conversations</span></div></header>
      <section className="inbox-discovery" aria-label="Find a conversation">
        <div className="inbox-toolbar">
          <div className="status-tabs" aria-label="Conversation status">
            {(["open", "resolved", "all"] as InboxFilter[]).map(status => <button key={status} aria-pressed={status === filter} className={status === filter ? "active" : ""} onClick={() => setFilter(status)}>{status === "open" ? "Open" : status === "resolved" ? "Resolved" : "All"}<span>{counts[status]}</span></button>)}
          </div>
          <div className="search-field"><Icon name="search" size={18} /><input type="search" aria-label="Search conversations" placeholder="Search conversations…" value={query} onChange={event => setQuery(event.target.value)} />{query && <button className="icon-button" aria-label="Clear search" onClick={() => setQuery("")}><Icon name="close" size={16} /></button>}</div>
        </div>
        <div className="results-heading"><span>{query ? `Results for “${query}”` : filter === "open" ? "Waiting for your next thoughtful reply" : filter === "resolved" ? "Conversations with a happy ending" : "Every conversation, in one place"}</span><span role="status">{visible.length} conversation{visible.length === 1 ? "" : "s"}</span></div>
        <ConversationList conversations={visible} />
        {!visible.length && <div className="empty-state"><span className="empty-icon"><Icon name={query ? "search" : "inbox"} size={28} /></span><h2>{query ? "No conversations found" : "Nothing here right now"}</h2><p>{query ? "Try a customer name, subject, or a few words from a message." : "Choose another status to explore more conversations."}</p><button className="button button-outline" onClick={() => { setQuery(""); setFilter("all"); }}>Show all conversations <Icon name="arrow" size={16} /></button></div>}
      </section>
      <p className="inbox-bottom-note"><Icon name="check" size={15} /> A little less clutter. A lot more room to help.</p>
    </div>
  );
}
