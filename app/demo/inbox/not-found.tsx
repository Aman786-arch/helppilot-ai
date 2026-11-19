import Link from "next/link";
import { Icon } from "@/components/icon";

export default function ConversationNotFound() {
  return <div className="empty-state route-empty"><span className="empty-icon"><Icon name="inbox" size={30} /></span><p className="overline">CONVERSATION NOT FOUND</p><h1>This conversation isn’t in the demo.</h1><p>Check the link, or return to your inbox to explore the fictional conversations.</p><Link href="/demo/inbox" className="button button-primary"><Icon name="back" size={17} /> Back to Inbox</Link></div>;
}
