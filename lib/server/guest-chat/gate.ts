import { localDemoEnabled } from "../local-demo-policy";
/** Production/preview always fail closed; only the verified loopback launcher opts in. */
export function guestChatEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return localDemoEnabled(env);
}
export function disabledGuestResponse() {
  return Response.json({ error: "Customer chat is not available yet." }, { status: 503, headers: { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff" } });
}