import { NextResponse, type NextRequest } from "next/server";
import { localDemoEnabled, localDemoRequest } from "./lib/server/local-demo-policy";
import { APPROVED_GUEST_WORKSPACE, productionGuestHeaders } from "./lib/server/guest-chat/gate";
import { guestDiagnosticPath, proxyDiagnostic } from "./lib/server/guest-chat/proxy-diagnostics";
export function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const customerChat = guestDiagnosticPath(path);
  if (customerChat) proxyDiagnostic(request.headers.has("forwarded") ? "PROXY_ENTRY_FWD_PRESENT" : "PROXY_ENTRY_FWD_ABSENT", path);
  if (process.env.HELPPILOT_LOCAL_DEMO) {
    if (!localDemoEnabled() || !localDemoRequest(request.headers)) { proxyDiagnostic("PROXY_SCOPE_SKIPPED", path); return new NextResponse("Local demo unavailable.", { status: 403 }); }
    // Fixture-based demo: registration/onboarding are outside its minimal grants.
    if (request.nextUrl.pathname.startsWith("/sign-up") || request.nextUrl.pathname === "/api/auth/sign-up/email"
      || request.nextUrl.pathname === "/app/onboarding") { proxyDiagnostic("PROXY_SCOPE_SKIPPED", path); return new NextResponse("Registration is disabled in this synthetic demo.", { status: 403 }); }
  }
  if (customerChat && request.headers.has("forwarded") && request.nextUrl.origin === APPROVED_GUEST_WORKSPACE.origin) {
    const headers = new Headers(request.headers);
    // Discard untrusted metadata; never parse or use it as authority.
    headers.delete("forwarded");
    // Validate the independent authority headers before forwarding the clone.
    // Best-effort normalization only: page/API authorization never depends on
    // removal succeeding, or on any Forwarded contents. Keep fixed diagnostics.
    if (productionGuestHeaders(headers)) {
      const response = NextResponse.next({ request: { headers } });
      const overrides = response.headers.get("x-middleware-override-headers");
      if (!headers.has("forwarded") && overrides !== null && !overrides.split(",").includes("forwarded") && !response.headers.has("x-middleware-request-forwarded")) proxyDiagnostic("PROXY_OVERRIDE_READY_NO_FORWARDED", path);
      return response;
    }
    proxyDiagnostic("PROXY_AUTHORITY_DENIED", path);
  } else if (customerChat) {
    proxyDiagnostic(request.headers.has("forwarded") ? "PROXY_ORIGIN_DENIED" : "PROXY_SCOPE_SKIPPED", path);
  }
  return NextResponse.next();
}
