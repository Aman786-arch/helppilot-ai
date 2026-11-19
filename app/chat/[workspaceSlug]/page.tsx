import { notFound } from "next/navigation";
import { guestChatEnabled } from "@/lib/server/guest-chat/gate";
import { CustomerChat } from "@/components/customer-chat/customer-chat";
export default async function CustomerChatPage({ params }: { params: Promise<{ workspaceSlug: string }> }) {
  if (!guestChatEnabled()) notFound();
  const { workspaceSlug } = await params;
  return <CustomerChat workspaceSlug={workspaceSlug} />;
}
