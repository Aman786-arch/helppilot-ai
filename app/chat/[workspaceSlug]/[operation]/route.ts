import { disabledGuestResponse, guestChatEnabled, productionGuestPolicy, productionGuestRequest } from "@/lib/server/guest-chat/gate";
import { localDemoRequest } from "@/lib/server/local-demo-policy";
import { guestEntryDiagnostic } from "@/lib/server/guest-chat/proxy-diagnostics";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
async function handle(request: Request, context: { params: Promise<{ workspaceSlug: string; operation: string }> }) {
  guestEntryDiagnostic(new URL(request.url).pathname, request.headers);
  if (!guestChatEnabled()) return disabledGuestResponse();
  const production = !!productionGuestPolicy();
  if (!production && !localDemoRequest(request.headers)) return disabledGuestResponse();
  const { workspaceSlug, operation } = await context.params;
  if (!["session", "start", "messages"].includes(operation)) return disabledGuestResponse();
  if (production) {
    if (!productionGuestRequest(request, workspaceSlug)) return disabledGuestResponse();
    try {
      const { productionGuestProtocol } = await import("@/lib/server/guest-chat/runtime");
      return await productionGuestProtocol()(request, workspaceSlug, operation as "session" | "start" | "messages");
    } catch { return disabledGuestResponse(); }
  }
  const { localGuestProtocol } = await import("@/lib/server/guest-chat/runtime");
  const incoming = new URL(request.url);
  // Next's internal URL may use localhost; the Host/forwarded authority was checked above.
  if (!["localhost", "127.0.0.1"].includes(incoming.hostname) || incoming.port !== "3100" || incoming.protocol !== "http:") return disabledGuestResponse();
  const canonical = new Request("http://127.0.0.1:3100" + incoming.pathname + incoming.search, request);
  return localGuestProtocol()(canonical, workspaceSlug, operation as "session" | "start" | "messages");
}
export const GET = handle;
export const POST = handle;
function disabled(request: Request) {
  guestEntryDiagnostic(new URL(request.url).pathname, request.headers);
  return disabledGuestResponse();
}
export const PUT = disabled;
export const PATCH = disabled;
export const DELETE = disabled;
export const OPTIONS = disabled;
export const HEAD = disabled;
