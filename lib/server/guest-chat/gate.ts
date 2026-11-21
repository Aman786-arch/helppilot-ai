import { localDemoEnabled } from "../local-demo-policy";
export type GuestEnvironment = Record<string, string | undefined>;
/** Verified read-only on the pinned production database; never selected by display name. */
export const APPROVED_GUEST_WORKSPACE = Object.freeze({
  id: "4316267b-4bb0-43d5-9242-a9442171eb4e",
  slug: "helppilot-acceptance-test-20261120",
  origin: "https://helppilot-ai-showcase.vercel.app",
});
export function productionGuestPolicy(env: GuestEnvironment = process.env) {
  return env.NODE_ENV === "production" && env.VERCEL_ENV === "production"
    && env.HELPPILOT_PRODUCTION_AUTH === "enabled" && !env.HELPPILOT_LOCAL_DEMO
    && env.BETTER_AUTH_DEV_ALLOW_UNVERIFIED !== "true"
    && env.BETTER_AUTH_URL === APPROVED_GUEST_WORKSPACE.origin
    && env.HELPPILOT_PRODUCTION_GUEST_CHAT === "enabled"
    && env.HELPPILOT_GUEST_CHAT_WORKSPACE_ID === APPROVED_GUEST_WORKSPACE.id
    && env.HELPPILOT_GUEST_CHAT_WORKSPACE_SLUG === APPROVED_GUEST_WORKSPACE.slug
    ? APPROVED_GUEST_WORKSPACE : null;
}
export function hostedGuestEnvironment(env: GuestEnvironment = process.env) {
  return env.NODE_ENV === "production" || !!env.VERCEL_ENV || !!env.VERCEL;
}
export function guestWorkspaceAllowed(slug: string, id?: string, env: GuestEnvironment = process.env) {
  const policy = productionGuestPolicy(env);
  return !!policy && slug === policy.slug && (id === undefined || id === policy.id);
}
export function productionGuestHeaders(headers: Pick<Headers, "get" | "has">) {
  const host = new URL(APPROVED_GUEST_WORKSPACE.origin).host;
  // Consistency checks, not credentials or proof of proxy provenance. Exact equality
  // rejects lists, duplicates exposed as lists, ports, userinfo and malformed values.
  // Forwarded is deliberately ignored, including conflicting/malformed contents.
  // HTTPS ingress is Vercel's deployment contract; optional X-Forwarded-* fields
  // can only deny access, never select the origin, workspace or cookie settings.
  return headers.get("host") === host
    && (!headers.has("x-forwarded-host") || headers.get("x-forwarded-host") === host)
    && (!headers.has("x-forwarded-proto") || headers.get("x-forwarded-proto") === "https");
}
/** Shared page/API admission. Data authorization remains in the credential protocol.
 * Pages receive Headers only; API adapters additionally check their framework URL.
 * This policy never constructs a URL or expected origin from forwarding values.
 */
export function productionGuestAdmission(slug: string, headers: Pick<Headers, "get" | "has">, env: GuestEnvironment = process.env, requestURL?: string) {
  if (!guestWorkspaceAllowed(slug, undefined, env) || !productionGuestHeaders(headers)) return false;
  if (requestURL === undefined) return true;
  try {
    const url = new URL(requestURL);
    return url.origin === APPROVED_GUEST_WORKSPACE.origin && !url.username && !url.password && !url.hash;
  } catch { return false; }
}
export function productionGuestRequest(request: Request, slug: string, env: GuestEnvironment = process.env) {
  return productionGuestAdmission(slug, request.headers, env, request.url);
}
/** No opt-in by default. Preview never inherits either production or local access. */
export function guestChatEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return localDemoEnabled(env) || !!productionGuestPolicy(env);
}
export function disabledGuestResponse() {
  return Response.json({ error: "Customer chat is not available yet." }, { status: 503, headers: { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff" } });
}
