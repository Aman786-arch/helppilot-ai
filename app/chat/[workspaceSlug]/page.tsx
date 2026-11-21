import { notFound } from "next/navigation";
import { guestChatEnabled, guestWorkspaceAllowed, productionGuestPolicy, productionGuestAdmission } from "@/lib/server/guest-chat/gate";
import { headers } from "next/headers";
import { CustomerChat } from "@/components/customer-chat/customer-chat";
import { guestDiagnostic, guestAuthorityDiagnostic } from "@/lib/server/guest-chat/diagnostics";
import { guestEntryDiagnostic } from "@/lib/server/guest-chat/proxy-diagnostics";
export default async function CustomerChatPage({ params }: { params: Promise<{ workspaceSlug: string }> }) {
  if (!guestChatEnabled()) { guestDiagnostic("PRODUCTION_POLICY_DENIED"); notFound(); }
  const { workspaceSlug } = await params.catch(error => { guestDiagnostic("UNEXPECTED_INTERNAL_EXCEPTION"); throw error; });
  const production = !!productionGuestPolicy();
  if (production) {
    if (!guestWorkspaceAllowed(workspaceSlug)) { guestDiagnostic("WORKSPACE_POLICY_DENIED"); notFound(); }
    const incoming = await headers().catch(error => { guestDiagnostic("UNEXPECTED_INTERNAL_EXCEPTION"); throw error; });
    guestEntryDiagnostic(`/chat/${workspaceSlug}`, incoming);
    if (!productionGuestAdmission(workspaceSlug, incoming)) { guestAuthorityDiagnostic(incoming); notFound(); }
    const { productionGuestPageAllowed } = await import("@/lib/server/guest-chat/runtime").catch(error => { guestDiagnostic("UNEXPECTED_INTERNAL_EXCEPTION"); throw error; });
    if (!await productionGuestPageAllowed(workspaceSlug, incoming)) notFound();
    guestDiagnostic("PAGE_AUTHORIZED");
  }
  return <CustomerChat workspaceSlug={workspaceSlug} production={production} />;
}
