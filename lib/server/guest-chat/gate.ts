/** Deployment kill switch. No environment variable or development override can enable this phase. */
export function guestChatEnabled(env: Record<string, string | undefined> = process.env): boolean {
  if (env.NODE_ENV !== "development" || env.VERCEL || env.VERCEL_ENV) return false;
  return false; // Migration and safe credential bootstrap are not approved/deployed.
}
export function disabledGuestResponse() {
  return Response.json({ error: "Customer chat is not available yet." }, { status: 503, headers: { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff" } });
}
