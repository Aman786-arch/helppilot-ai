"use client";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import type { GuestHistory } from "@/lib/guest-chat";
import "./customer-chat.css";
import { NewCustomerFields } from "./start-fields";

class ChatRequestError extends Error { constructor(message: string, public status: number) { super(message); } }
function chatError(error: unknown) { return error instanceof ChatRequestError ? error.message : "Connection interrupted. Please try again; retries keep the same message request."; }

export function ChatHistory({ view }: { view: GuestHistory }) {
  return <ol className="guest-messages" aria-label="Conversation messages">{view.messages.map(message => <li key={message.id} className={`guest-message ${message.senderType.toLowerCase()}`}><div><strong>{message.senderName}</strong><span>{message.senderType === "AGENT" ? "Support team" : message.senderType === "CUSTOMER" ? "Customer" : "Update"}</span><time dateTime={message.createdAt}>{new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }).format(new Date(message.createdAt))} UTC</time></div><p>{message.content}</p></li>)}</ol>;
}

export function CustomerChat({ workspaceSlug, initialView = null }: { workspaceSlug: string; initialView?: GuestHistory | null }) {
  const [view, setView] = useState(initialView), [ready, setReady] = useState(!!initialView), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [content, setContent] = useState(""), [olderPage, setOlderPage] = useState(false), [notice, setNotice] = useState("");
  const retry = useRef<{ payload: string; id: string } | null>(null), starting = useRef(false);
  const root = `/chat/${encodeURIComponent(workspaceSlug)}`;
  const hasView = view !== null;
  const request = useCallback(async (path: string, body?: unknown, signal?: AbortSignal) => {
    const response = await fetch(root + path, { method: body === undefined ? "GET" : "POST", credentials: "same-origin", cache: "no-store", signal,
      ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }) });
    if (!response.ok) {
      // Only controlled client messages; never echo a backend payload or browser network URL.
      if (response.status === 429) throw new ChatRequestError("Please wait a minute before trying again.", response.status);
      if (response.status === 401 || response.status === 403) throw new ChatRequestError("Chat access is no longer available. Refresh to start a new session.", response.status);
      if (response.status === 400) throw new ChatRequestError("Check your details and message. If you already started this chat, refresh to recover it.", response.status);
      throw new ChatRequestError("Chat is temporarily unavailable. Please try again.", response.status);
    }
    return response.json();
  }, [root]);
  const load = useCallback(async (before?: string, signal?: AbortSignal) => {
    const data = await request(`/messages${before ? `?before=${encodeURIComponent(before)}` : ""}`, undefined, signal) as GuestHistory;
    if (!signal?.aborted) { setView(data); setOlderPage(!!before); }
  }, [request]);
  useEffect(() => {
    const controller = new AbortController();
    if (!initialView) {
      void request("/session", {}, controller.signal).then(async data => {
        if (data.resumed) await load(undefined, controller.signal);
        if (!controller.signal.aborted) setReady(true);
      }).catch(() => { if (!controller.signal.aborted) setError("Customer chat is not available yet. Please try again later."); });
    }
    return () => controller.abort();
  }, [request, load, initialView]);
  useEffect(() => {
    if (!hasView || busy || olderPage) return;
    const controller = new AbortController(); let running = false, failures = 0;
    const timer = setInterval(() => {
      if (document.visibilityState !== "visible" || running || controller.signal.aborted || failures >= 3) return;
      running = true;
      void load(undefined, controller.signal).then(() => { failures = 0; }).catch(failure => {
        if (!controller.signal.aborted) { failures = failure instanceof ChatRequestError && [401,403,429].includes(failure.status) ? 3 : failures + 1; if (failures >= 3) setNotice("Updates paused. Refresh messages to reconnect."); }
      }).finally(() => { running = false; });
    }, 5000);
    return () => { clearInterval(timer); controller.abort(); };
  }, [hasView, busy, olderPage, load]);
  function idFor(payload: string) {
    if (retry.current?.payload !== payload) retry.current = { payload, id: crypto.randomUUID() };
    return retry.current.id;
  }
  async function start(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (starting.current) return;
    const form = new FormData(event.currentTarget), payload = { name: String(form.get("name") ?? ""), email: String(form.get("email") ?? ""), subject: String(form.get("subject") ?? ""), content: String(form.get("content") ?? "") };
    starting.current = true; setBusy(true); setError("");
    try { await request("/start", { ...payload, requestId: idFor(JSON.stringify(payload)) }); await load(); retry.current = null; }
    catch (failure) { setError(chatError(failure)); }
    finally { starting.current = false; setBusy(false); }
  }
  async function reply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (starting.current || !content.trim()) return;
    starting.current = true; setBusy(true); setError(""); setNotice("");
    try {
      await request("/messages", { content, requestId: idFor(content) }); setContent(""); retry.current = null;
      try { await load(); setNotice("Message saved."); } catch { setNotice("Message saved. Refresh messages to see the latest updates."); }
    } catch (failure) { setError(chatError(failure)); }
    finally { starting.current = false; setBusy(false); }
  }
  return <main className="guest-chat"><header className="guest-header"><Link href="/" className="guest-brand">HelpPilot<span> AI</span></Link><span className="guest-development">Local development · synthetic demo</span></header><section className="guest-card" aria-busy={busy}>
    <div className="guest-heading"><p className="guest-eyebrow">{view?.workspaceName ?? "CUSTOMER SUPPORT"}</p><h1>{view?.subject ?? "A little help, right here."}</h1><p>{view ? `Chatting as ${view.customerName}` : "Tell us what you need. Keep the conversation together."}</p>{view && <span className="guest-status">{view.status.toLowerCase()}</span>}</div>
    {error && <div className="guest-error" role="alert">{error}</div>}{notice && <p className="guest-notice" role="status">{notice}</p>}
    {!ready ? <div className="guest-loading" role="status">{error ? "Chat is currently unavailable." : "Preparing a private chat session…"}</div> : !view ? <form className="guest-start" onSubmit={start}><NewCustomerFields busy={busy} /></form> : <><div className="guest-history-controls">{view.older && <button type="button" className="button button-outline" disabled={busy} onClick={() => { setBusy(true); void load(view.older!).catch(() => setError("Unable to load earlier messages.")).finally(() => setBusy(false)); }}>Earlier messages</button>}<button className="button button-outline" disabled={busy} onClick={() => { setBusy(true); setNotice(""); void load().catch(() => setError("Unable to refresh messages.")).finally(() => setBusy(false)); }}>{olderPage ? "Latest messages" : "Refresh messages"}</button></div>{!view.messages.length && <p className="guest-loading">No messages yet.</p>}<ChatHistory view={view} />{olderPage ? <p className="guest-hint guest-composer">Return to the latest messages to reply.</p> : <form className="guest-composer" onSubmit={reply}><label htmlFor="guest-reply">Your reply</label><textarea id="guest-reply" value={content} onChange={event => setContent(event.target.value)} disabled={busy} required rows={3} maxLength={5000} aria-describedby="guest-delivery" /><div><p id="guest-delivery" className="guest-hint">Saved messages stay in this conversation. Email notifications are not connected.</p><button className="button button-primary" disabled={busy || !content.trim()}>{busy ? "Saving…" : "Send message"}</button></div></form>}</>}
    <footer className="guest-footer">Private to this conversation · No agent account required</footer></section></main>;
}
