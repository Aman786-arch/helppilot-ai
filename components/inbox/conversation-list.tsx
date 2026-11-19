import Link from "next/link";
import type { Conversation } from "@/lib/demo-data";
import { Icon } from "../icon";
import { useDemo } from "./demo-provider";

export function ConversationList({ conversations }: { conversations: Conversation[] }) {
  const { lastOpenedId, markRead } = useDemo();

  return (
    <ul className="conversation-list" aria-label="Conversations">
      {conversations.map(conversation => (
        <li key={conversation.id}>
          <Link href={`/demo/inbox/${conversation.id}`} onClick={() => markRead(conversation.id)} className={`conversation-row${lastOpenedId === conversation.id ? " last-opened" : ""}`}>
            <span className={`avatar ${conversation.color}`}>{conversation.initials}</span>
            <span className="conversation-summary">
              <span className="conversation-row-title"><strong>{conversation.name}</strong>{conversation.unread && <span className="unread-dot" aria-label="Unread" />}<span className="conversation-subject">{conversation.subject}</span></span>
              <span className="conversation-preview">{conversation.preview}</span>
            </span>
            <span className="conversation-row-end"><time>{conversation.time}</time><span className={`row-status ${conversation.status}`}><Icon name={conversation.status === "open" ? "clock" : "check"} size={12} />{conversation.status === "open" ? "Open" : "Resolved"}</span></span>
            <Icon name="chevron" size={17} className="row-chevron" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
