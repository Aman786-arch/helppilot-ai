import { NextResponse, type NextRequest } from "next/server";
import { localDemoEnabled, localDemoRequest } from "./lib/server/local-demo-policy";
export function proxy(request: NextRequest) {
  if (process.env.HELPPILOT_LOCAL_DEMO) {
    if (!localDemoEnabled() || !localDemoRequest(request.headers)) return new NextResponse("Local demo unavailable.", { status: 403 });
    // Fixture-based demo: registration/onboarding are outside its minimal grants.
    if (request.nextUrl.pathname.startsWith("/sign-up") || request.nextUrl.pathname === "/api/auth/sign-up/email"
      || request.nextUrl.pathname === "/app/onboarding") return new NextResponse("Registration is disabled in this synthetic demo.", { status: 403 });
  }
  return NextResponse.next();
}