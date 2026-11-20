import "server-only";
import { createHmac } from "node:crypto";
import type { AuthConfiguration } from "../auth/configuration";
import { GuestDenied, GuestLimited, hashGuestToken, issueGuestToken, workspaceSlug, type GuestControls } from "./security";

// One atomic script per admission phase. Expiry is never extended by later hits.
export const CHAT_RATE_SCRIPT = "for i=1,#KEYS do local n=redis.call('INCR',KEYS[i]); if n==1 then redis.call('EXPIRE',KEYS[i],60) end; if n>tonumber(ARGV[i]) then return 0 end end; return 1";
class SharedChatUnavailable extends Error { constructor() { super("Shared chat controls unavailable"); } }

function store(config: AuthConfiguration, transport: typeof fetch) {
  if (!config.production || !config.secureCookies || !config.baseURL.startsWith("https://")) throw new GuestDenied();
  let endpoint: URL; try { endpoint = new URL(config.production.redisURL); } catch { throw new GuestDenied(); }
  if (endpoint.protocol !== "https:" || !endpoint.hostname.endsWith(".upstash.io") || endpoint.port || endpoint.username || endpoint.password || endpoint.pathname !== "/" || endpoint.search || endpoint.hash
    || config.secret.length < 43 || new Set(config.secret).size < 16 || !config.production.redisToken || config.production.redisToken.length > 8192 || !/^[\x21-\x7e]+$/.test(config.production.redisToken)) throw new GuestDenied();
  const digest = (input: string) => createHmac("sha256", config.secret).update(input).digest("hex");
  const prefix = `helppilot:chat:{${digest(config.baseURL).slice(0, 20)}}:`;
  async function command(input: (string | number)[]): Promise<unknown> {
    try {
      const response = await transport(config.production!.redisURL, { method: "POST", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(5000), headers: { Authorization: "Bearer " + config.production!.redisToken, "Content-Type": "application/json" }, body: JSON.stringify(input) });
      if (!response.ok || Number(response.headers.get("content-length") ?? 0) > 1024) { await response.body?.cancel(); throw new SharedChatUnavailable(); }
      const reader = response.body?.getReader(); if (!reader) throw new SharedChatUnavailable();
      const chunks: Uint8Array[] = []; let size = 0;
      try { while (true) { const part = await reader.read(); if (part.done) break; size += part.value.byteLength; if (size > 1024) { await reader.cancel(); throw new SharedChatUnavailable(); } chunks.push(part.value); } } finally { reader.releaseLock(); }
      const bytes = new Uint8Array(size); let offset = 0; for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
      const data = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
      if (!data || typeof data !== "object" || Array.isArray(data) || data.error || !Object.hasOwn(data, "result")) throw new SharedChatUnavailable();
      return data.result;
    } catch { throw new SharedChatUnavailable(); }
  }
  async function rate(keys: string[], limits: number[]) {
    const result = await command(["EVAL", CHAT_RATE_SCRIPT, keys.length, ...keys.map(key => prefix + key), ...limits]);
    if (result === 0) throw new GuestLimited();
    if (result !== 1) throw new SharedChatUnavailable();
  }
  return { prefix, digest, command, rate };
}

/** No process-local fallback. All instances use the same HMAC namespace and Redis TTLs. */
export function createSharedGuestControls(config: AuthConfiguration, transport: typeof fetch = fetch): GuestControls {
  const redis = store(config, transport);
  const pending = (slug: string, tokenDigest: string) => {
    workspaceSlug(slug); if (!/^[0-9a-f]{64}$/.test(tokenDigest)) throw new GuestDenied();
    return redis.prefix + "pending:" + redis.digest(slug + ":" + tokenDigest);
  };
  return {
    distributed: true,
    async attempt(operation, key, write = false, slug) {
      if (!["session", "start", "messages"].includes(operation)) throw new GuestDenied();
      if (key === undefined) {
        const keys = ["guest:global"], limits = [300];
        if (operation !== "messages" || write) { keys.push("guest:" + operation + (write ? ":write" : "")); limits.push(operation === "session" ? 30 : operation === "start" ? 10 : 60); }
        return redis.rate(keys, limits);
      }
      workspaceSlug(slug!); if (key !== "anonymous" && !/^[0-9a-f]{64}$/.test(key)) throw new GuestDenied();
      const scope = redis.digest(slug!), credential = redis.digest(slug + ":" + key), lane = operation + (write ? ":write" : ":read");
      await redis.rate(["guest:workspace:" + scope, "guest:workspace:" + scope + ":" + lane, "guest:credential:" + credential + ":" + lane], [120, operation === "session" ? 10 : operation === "start" ? 5 : write ? 30 : 120, operation === "start" ? 5 : write ? 30 : 60]);
    },
    async issue(slug) {
      const token = issueGuestToken(), key = pending(slug, hashGuestToken(token));
      if (await redis.command(["SET", key, redis.digest(slug), "EX", 600, "NX"]) !== "OK") throw new SharedChatUnavailable();
      return token;
    },
    async canStart(slug, tokenDigest) {
      const result = await redis.command(["GET", pending(slug, tokenDigest)]);
      if (result === null) return false;
      if (typeof result !== "string") throw new SharedChatUnavailable();
      return result === redis.digest(slug);
    },
    async activated(slug, tokenDigest) {
      const result = await redis.command(["DEL", pending(slug, tokenDigest)]);
      if (result !== 0 && result !== 1) throw new SharedChatUnavailable();
    },
  };
}

/** Called only after server authentication and active workspace authorization. */
export async function allowSharedAgentMutation(config: AuthConfiguration, workspace: string, actor: string, transport: typeof fetch = fetch) {
  try {
    const redis = store(config, transport);
    await redis.rate(["agent:global", "agent:workspace:" + redis.digest(workspace), "agent:actor:" + redis.digest(actor)], [60, 30, 15]);
    return true;
  } catch { return false; }
}
