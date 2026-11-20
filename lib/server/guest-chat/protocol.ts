import "server-only";
import type { GuestService } from "./service";
import { GuestDenied, GuestInvalid, GuestLimited, hashGuestToken, workspaceSlug, type GuestControls } from "./security";
import { hostedGuestEnvironment, productionGuestPolicy, productionGuestRequest, type GuestEnvironment } from "./gate";

const MAX_BODY_BYTES = 16 * 1024;
export function guestCookie(slug: string, token: string, maxAge: number, secure: boolean, production = false) {
  workspaceSlug(slug); hashGuestToken(token);
  if (!Number.isFinite(maxAge) || maxAge <= 0 || maxAge > 7 * 86400) throw new GuestDenied();
  if (production && !secure) throw new GuestDenied();
  return `${production ? "__Secure-" : ""}hp_guest_${slug}=${token}; Path=/chat/${slug}; Max-Age=${Math.floor(maxAge)}; HttpOnly; SameSite=Strict${secure ? "; Secure" : ""}`;
}
function cookieToken(request: Request, slug: string, production: boolean) {
  const header = request.headers.get("cookie") ?? "";
  if (header.length > 8192) throw new GuestInvalid();
  const name = `${production ? "__Secure-" : ""}hp_guest_${slug}`, matches = header.split(";").map(item => item.trim()).filter(item => item.split("=", 1)[0] === name);
  if (matches.length > 1) throw new GuestDenied();
  const token = matches[0]?.slice(name.length + 1); if (token) hashGuestToken(token); return token;
}
export async function boundedJson(request: Request): Promise<unknown> {
  const declared = request.headers.get("content-length");
  if (declared && (!/^[0-9]+$/.test(declared) || Number(declared) > MAX_BODY_BYTES)) throw new GuestInvalid();
  if (!request.body) throw new GuestInvalid();
  const reader = request.body.getReader(), chunks: Uint8Array[] = []; let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read(); if (done) break;
      size += value.byteLength; if (size > MAX_BODY_BYTES) { await reader.cancel(); throw new GuestInvalid(); } chunks.push(value);
    }
    const bytes = new Uint8Array(size); let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
    try { return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)); } catch { throw new GuestInvalid(); }
  } finally { reader.releaseLock(); }
}

/** Dependency-injected core. Production routes remain disabled by their existing gate. */
export function createGuestProtocol(service: GuestService, controls: GuestControls, origin: string, now = Date.now, options: { production?: boolean; env?: GuestEnvironment; authorizeWorkspace?: (slug: string) => Promise<void> } = {}) {
  const base = new URL(origin);
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(base.hostname);
  const env = options.env ?? process.env;
  if (!options.production && hostedGuestEnvironment(env)) throw new GuestDenied();
  if (options.production && (!productionGuestPolicy(env) || origin !== productionGuestPolicy(env)!.origin || !options.authorizeWorkspace)) throw new GuestDenied();
  if (!["http:", "https:"].includes(base.protocol) || base.origin !== origin || (options.production
    ? base.protocol !== "https:" || loopback || base.port || !base.hostname.includes(".") || base.hostname.endsWith(".invalid") || controls.distributed !== true
    : !loopback)) throw new GuestDenied();
  return async function handle(request: Request, slugInput: string, operation: "session" | "start" | "messages") {
    const headers = new Headers({ "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff" });
    const json = (body: unknown, status = 200) => Response.json(body, { status, headers });
    try {
      if (options.production && !productionGuestRequest(request, slugInput, env)) throw new GuestDenied();
      await controls.attempt(operation, undefined, request.method === "POST"); // Failed authorization/body attempts also consume shared limits.
      const slug = workspaceSlug(slugInput), url = new URL(request.url), write = request.method === "POST";
      if (url.origin !== origin || url.pathname !== `/chat/${slug}/${operation}` || (operation !== "messages" && !write) || !["GET", "POST"].includes(request.method)) throw new GuestDenied();
      if ((write && request.headers.get("origin") !== origin) || (!write && request.headers.get("sec-fetch-site") !== "same-origin") || (request.headers.has("origin") && request.headers.get("origin") !== origin) || (request.headers.has("sec-fetch-site") && request.headers.get("sec-fetch-site") !== "same-origin")) throw new GuestDenied();
      if (url.search.length > 512 || [...url.searchParams.keys()].some(key => key !== "before") || url.searchParams.getAll("before").length > 1 || (url.search && (write || operation !== "messages"))) throw new GuestInvalid();
      if (write && request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") throw new GuestInvalid();
      const token = cookieToken(request, slug, !!options.production);
      await controls.attempt(operation, token ? hashGuestToken(token) : "anonymous", write, slug);
      // Includes pending-token issuance/resume, not just record-reading operations.
      if (options.production) await options.authorizeWorkspace!(slug);
      if (operation === "session") {
        const input = await boundedJson(request);
        if (!input || typeof input !== "object" || Array.isArray(input) || Object.keys(input).length) throw new GuestInvalid();
        if (token) {
          try { await service.history(slug, token); return json({ ready: true, resumed: true }); }
          catch (error) { if (!(error instanceof GuestDenied)) throw error; }
          if (await controls.canStart(slug, hashGuestToken(token))) return json({ ready: true, resumed: false });
        }
        const issued = await controls.issue(slug);
        headers.set("Set-Cookie", guestCookie(slug, issued, 600, base.protocol === "https:", !!options.production));
        return json({ ready: true, resumed: false });
      }
      if (!token) throw new GuestDenied();
      if (operation === "start") {
        const result = await service.start(slug, token, await boundedJson(request));
        await controls.activated(slug, hashGuestToken(token));
        headers.set("Set-Cookie", guestCookie(slug, token, (result.expiresAt.valueOf() - now()) / 1000, base.protocol === "https:", !!options.production));
        return json({ saved: true });
      }
      if (write) { await service.reply(slug, token, await boundedJson(request)); return json({ saved: true }); }
      return json(await service.history(slug, token, url.searchParams.get("before") ?? undefined));
    } catch (error) {
      if (error instanceof GuestLimited) { headers.set("Retry-After", "60"); return json({ error: error.message }, 429); }
      if (error instanceof GuestDenied) return json({ error: error.message }, 403);
      if (error instanceof GuestInvalid) return json({ error: error.message }, 400);
      // No raw exceptions, SQL, token values or user records are logged/returned.
      return json({ error: "Chat is temporarily unavailable. Please try again." }, 503);
    }
  };
}
