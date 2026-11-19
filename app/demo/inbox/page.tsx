import type { Metadata } from "next";
import { Inbox } from "@/components/inbox/inbox";
export const metadata: Metadata = { title: "Demo inbox" };
export default function InboxPage() { return <Inbox />; }
