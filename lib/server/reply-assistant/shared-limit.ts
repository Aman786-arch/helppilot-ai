import "server-only";
import { createHmac } from "node:crypto";
import type { AuthConfiguration } from "../auth/configuration";
import { isUuid } from "../auth/policy";
import { PRODUCTION_AI_WORKSPACE } from "./provider";

// Atomic admission, shared across instances. Failed provider attempts also consume budget.
// Fixed windows begin with the first increment; later hits never extend their TTLs.
export const SUGGESTION_BUDGET_SCRIPT = "for i=1,#KEYS do local n=redis.call('INCR',KEYS[i]); if n==1 then redis.call('EXPIRE',KEYS[i],tonumber(ARGV[i*2])) end; if n>tonumber(ARGV[i*2-1]) then return 0 end end; return 1";
export function createSharedSuggestionBudget(config: AuthConfiguration, transport: typeof fetch = fetch) {
  const production = config.production;
  if (!production || !config.secureCookies || config.baseURL !== "https://helppilot-ai-showcase.vercel.app"
    || config.secret.length < 43 || new Set(config.secret).size < 16) throw new Error("AI_BUDGET_UNAVAILABLE");
  const endpoint = new URL(production.redisURL);
  if (endpoint.protocol !== "https:" || !endpoint.hostname.endsWith(".upstash.io") || endpoint.port || endpoint.username || endpoint.password
    || endpoint.pathname !== "/" || endpoint.search || endpoint.hash || !production.redisToken
    || production.redisToken.length > 8192 || !/^[\x21-\x7e]+$/.test(production.redisToken)) throw new Error("AI_BUDGET_UNAVAILABLE");
  const digest = (value: string) => createHmac("sha256", config.secret).update(value).digest("hex");
  const prefix = `helppilot:ai:{${digest(config.baseURL).slice(0, 20)}}:`;
  return async (actor: string, workspace: string): Promise<boolean> => {
    if (!isUuid(actor) || workspace !== PRODUCTION_AI_WORKSPACE) return false;
    try {
      const response = await transport(endpoint.origin, {
        method: "POST", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(5000),
        headers: { Authorization: "Bearer " + production.redisToken, "Content-Type": "application/json" },
        body: JSON.stringify(["EVAL", SUGGESTION_BUDGET_SCRIPT, 3,
          prefix + "actor:" + digest(actor.toLowerCase()), prefix + "minute", prefix + "day", 5, 60, 20, 60, 100, 86400]),
      });
      if (!response.ok || Number(response.headers.get("content-length") ?? 0) > 1024) { await response.body?.cancel(); return false; }
      const reader = response.body?.getReader(); if (!reader) return false;
      const chunks: Uint8Array[] = []; let size = 0;
      try {
        while (true) {
          const part = await reader.read(); if (part.done) break; size += part.value.byteLength;
          if (size > 1024) { await reader.cancel(); return false; } chunks.push(part.value);
        }
      } finally { reader.releaseLock(); }
      const bytes = new Uint8Array(size); let offset = 0;
      for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
      const result = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
      return result !== null && typeof result === "object" && !Array.isArray(result) && result.result === 1 && !result.error;
    } catch { return false; } // No retry or in-memory fallback on uncertain admission.
  };
}
