export function trustedOrigin(origin: string | null, baseURL: string) { return origin === baseURL; }
export function publicAuthRoute(method: string, path: string, search: string) {
  return !search && ((method === "GET" && path === "/api/auth/ok") || (method === "POST" && ["/api/auth/sign-in/email", "/api/auth/sign-up/email", "/api/auth/sign-out"].includes(path)));
}
export function publicAuthResponse(response: Response) {
  const headers = new Headers({ "Content-Type": "application/json", "Cache-Control": "no-store" });
  for (const cookie of response.headers.getSetCookie()) headers.append("Set-Cookie", cookie);
  const retry = response.headers.get("retry-after");
  if (retry && /^[0-9]+$/.test(retry)) headers.set("Retry-After", retry);
  return new Response(JSON.stringify({ ok: response.ok, message: response.ok ? "Request completed" : "Unable to complete authentication" }), { status: response.status, headers });
}
// Navigation destinations are fixed in server actions; no returnTo/callback URL is accepted.
export function formInput(form: FormData): Record<string, unknown> {
  const result: Record<string, unknown> = Object.create(null);
  for (const [key, value] of form) {
    if (key.startsWith("$ACTION_")) continue;
    if (Object.hasOwn(result, key)) return { invalidDuplicateField: true };
    result[key] = value;
  }
  return result;
}
