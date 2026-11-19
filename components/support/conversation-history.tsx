import { SupportTime } from "./inbox-frame";
export type HistoryMessage = { id: string; content: string; senderType: "AGENT" | "CUSTOMER" | "SYSTEM"; createdAt: Date; memberSender: { user: { name: string } } | null };
export function ConversationHistory({ messages, customerName }: { messages: HistoryMessage[]; customerName: string }) {
  return <ol className="support-messages">{messages.map(message => <li key={message.id} className={`support-message ${message.senderType.toLowerCase()}`}><div><strong>{message.senderType === "AGENT" ? message.memberSender?.user.name ?? "Agent" : message.senderType === "CUSTOMER" ? customerName : "System"}</strong><SupportTime date={message.createdAt} /></div><p>{message.content}</p></li>)}</ol>;
}
