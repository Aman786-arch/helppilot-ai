import { toNextJsHandler } from "better-auth/next-js";
import { getAuth } from "@/lib/server/auth/server";
import { authConfiguration } from "@/lib/server/auth/configuration";
import { trustedOrigin, publicAuthRoute, publicAuthResponse, googleCallbackInput, googleCallbackResponse } from "@/lib/server/auth/request-policy";
import { allowConfiguredAuthAttempt } from "@/lib/server/auth/rate-limit";
import { validateAuthInput } from "@/lib/auth-validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const json = (message: string, status: number) => Response.json({ message }, { status, headers: { "Cache-Control": "no-store" } });

async function handle(request: Request) {
  const { pathname: path, search } = new URL(request.url);
  // get-session exposes the bearer token in the default Better Auth JSON response.
  // Only the server session helper may read sessions. Account mutations are not mounted.
  if (!publicAuthRoute(request.method, path, search)) return json("Not found", 404);
  try {
    const config = authConfiguration();
    if (config.production && ["/api/auth/sign-in/email", "/api/auth/sign-up/email"].includes(path)) return json("Not found", 404);
    if (path === "/api/auth/callback/google") {
      if (!config.production) return json("Not found", 404);
      const url = new URL(request.url);
      if (url.origin !== config.baseURL || !googleCallbackInput(url)) return googleCallbackResponse(new Response(null, { status: 400 }), config.baseURL);
      if (!await allowConfiguredAuthAttempt("oauth:google:callback:" + url.searchParams.get("state"), config)) return googleCallbackResponse(new Response(null, { status: 429 }), config.baseURL);
      const response = await toNextJsHandler(getAuth()).GET(request);
      return googleCallbackResponse(response, config.baseURL);
    }
    if (request.method === "POST") {
      if (!trustedOrigin(request.headers.get("origin"), config.baseURL)) return json("Request not permitted", 403);
      if (path !== "/api/auth/sign-out") {
        // Stream with a hard bound; Content-Length alone is not trusted.
        const reader = request.body?.getReader();
        if (!reader) return json("Invalid request", 400);
        const chunks: Uint8Array[] = []; let length = 0;
        while (true) { const part = await reader.read(); if (part.done) break; length += part.value.byteLength; if (length > 4096) { await reader.cancel(); return json("Invalid request", 413); } chunks.push(part.value); }
        const bytes = new Uint8Array(length); let offset = 0; for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
        let input: unknown;
        try { input = JSON.parse(new TextDecoder().decode(bytes)); } catch { return json("Invalid request", 400); }
        if (!input || typeof input !== "object" || Array.isArray(input)) return json("Invalid request", 400);
        const checked = validateAuthInput(input as Record<string, unknown>, path.endsWith("sign-up/email"));
        if (!checked.valid) return json("Check the supplied account details", 400);
        if (!await allowConfiguredAuthAttempt(checked.data.email, config)) return json("Too many attempts. Try again in a minute.", 429);
        const inputHeaders = new Headers(request.headers);
        inputHeaders.delete("content-length"); inputHeaders.set("content-type", "application/json");
        request = new Request(request.url, { method: "POST", headers: inputHeaders, body: JSON.stringify(checked.data) });
      }
    }
    const handler = toNextJsHandler(getAuth());
    const response = await (request.method === "GET" ? handler.GET(request) : handler.POST(request));
    // Keep official Set-Cookie headers, but never serialize tokens, sessions or account data.
    return publicAuthResponse(response);
  } catch { return json("Authentication is currently unavailable", 503); }
}
export const GET = handle;
export const POST = handle;
