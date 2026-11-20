export function trustedOrigin(origin: string | null, baseURL: string) { return origin === baseURL; }
export function publicAuthRoute(method: string, path: string, search: string) {
  if (method === "GET" && path === "/api/auth/callback/google") return search.length <= 8192;
  return !search && ((method === "GET" && path === "/api/auth/ok") || (method === "POST" && ["/api/auth/sign-in/email", "/api/auth/sign-up/email", "/api/auth/sign-out"].includes(path)));
}
export function publicAuthResponse(response: Response) {
  const headers = new Headers({ "Content-Type": "application/json", "Cache-Control": "no-store" });
  for (const cookie of response.headers.getSetCookie()) headers.append("Set-Cookie", cookie);
  const retry = response.headers.get("retry-after");
  if (retry && /^[0-9]+$/.test(retry)) headers.set("Retry-After", retry);
  return new Response(JSON.stringify({ ok: response.ok, message: response.ok ? "Request completed" : "Unable to complete authentication" }), { status: response.status, headers });
}
export function googleCallbackInput(url: URL) {
  const allowed = new Set(["code", "state", "error", "error_description", "error_uri", "scope", "authuser", "prompt", "hd", "iss"]);
  for (const [key, value] of url.searchParams) if (!allowed.has(key) || url.searchParams.getAll(key).length !== 1 || /[\r\n\0]/.test(value)) return false;
  return /^[A-Za-z0-9_-]{16,256}$/.test(url.searchParams.get("state") ?? "")
    && (url.searchParams.get("code")?.length ?? 0) <= 4096 && !/[\r\n\0]/.test(url.search);
}
export function googleCallbackResponse(response: Response, baseURL: string) {
  let success = false;
  try { const url = new URL(response.headers.get("location") ?? "", baseURL); success = response.status >= 300 && response.status < 400 && url.origin === baseURL && url.pathname === "/app" && !url.search && !url.hash; } catch {}
  const headers = new Headers({ Location: baseURL + (success ? "/app" : "/sign-in?oauth=error"), "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" });
  for (const cookie of response.headers.getSetCookie()) headers.append("Set-Cookie", cookie);
  return new Response(null, { status: 303, headers });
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
