import { notFound } from "next/navigation";
import { guestChatEnabled, guestWorkspaceAllowed, productionGuestPolicy, productionGuestHeaders } from "@/lib/server/guest-chat/gate";
import { headers } from "next/headers";
import { CustomerChat } from "@/components/customer-chat/customer-chat";
export default async function CustomerChatPage({ params }: { params: Promise<{ workspaceSlug: string }> }) {
  if (!guestChatEnabled()) notFound();
  const { workspaceSlug } = await params;
  const production = !!productionGuestPolicy();
  if (production) {
    if (!guestWorkspaceAllowed(workspaceSlug)) notFound();
    const incoming = await headers();
    if (!productionGuestHeaders(incoming)) notFound();
    const { productionGuestPageAllowed } = await import("@/lib/server/guest-chat/runtime");
    if (!await productionGuestPageAllowed(workspaceSlug, incoming)) notFound();
  }
  return <CustomerChat workspaceSlug={workspaceSlug} production={production} />;
}
