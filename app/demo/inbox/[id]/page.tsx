import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { demoConversations } from "@/lib/demo-data";
import { ConversationView } from "@/components/inbox/conversation-view";

export const metadata: Metadata = { title: "Conversation" };

export default async function ConversationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!demoConversations.some(conversation => conversation.id === id)) notFound();
  return <ConversationView key={id} id={id} />;
}
