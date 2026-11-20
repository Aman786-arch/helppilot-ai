import "server-only";
import { createHmac } from "node:crypto";
import type { AuthConfiguration } from "./configuration";
const script = "local g=redis.call('INCR',KEYS[1]); if g==1 then redis.call('EXPIRE',KEYS[1],60) end; if g>30 then return 0 end; local a=redis.call('INCR',KEYS[2]); if a==1 then redis.call('EXPIRE',KEYS[2],60) end; if a>5 then return 0 end; return 1";
export async function sharedAuthLimit(config: AuthConfiguration, identity: string, transport: typeof fetch = fetch) {
  if (!config.production) return false;
  const key = createHmac("sha256", config.secret).update(identity.trim().toLowerCase()).digest("hex");
  const namespace = createHmac("sha256", config.secret).update(config.baseURL).digest("hex").slice(0, 20);
  const prefix = "helppilot:auth:{" + namespace + "}:";
  try {
    const response = await transport(config.production.redisURL, { method: "POST", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(5000), headers: { Authorization: "Bearer " + config.production.redisToken, "Content-Type": "application/json" }, body: JSON.stringify(["EVAL", script, "2", prefix + "global", prefix + "account:" + key]) });
    if (!response.ok || Number(response.headers.get("content-length") ?? 0) > 1024) { await response.body?.cancel(); return false; }
    const reader = response.body?.getReader(); if (!reader) return false; let data = "";
    try { while (true) { const part = await reader.read(); if (part.done) break; if (data.length + part.value.byteLength > 1024) { await reader.cancel(); return false; } data += new TextDecoder().decode(part.value); } } finally { reader.releaseLock(); }
    const result = JSON.parse(data); return Boolean(result && result.result === 1 && !result.error);
  } catch { return false; }
}
export async function sendAuthVerification(config: AuthConfiguration, email: string, token: string, transport: typeof fetch = fetch) {
  if (!config.production?.mailKey || !config.production.mailFrom || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 320 || !/^[A-Za-z0-9_.-]{1,4096}$/.test(token)) throw new Error("EMAIL_DELIVERY_UNAVAILABLE");
  const link = config.baseURL + "/verify-email#token=" + encodeURIComponent(token);
  try {
    const response = await transport("https://api.resend.com/emails", { method: "POST", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(10000), headers: { Authorization: "Bearer " + config.production.mailKey, "Content-Type": "application/json", "Idempotency-Key": createHmac("sha256", config.secret).update(token).digest("hex") }, body: JSON.stringify({ from: config.production.mailFrom, to: [email], subject: "Verify your HelpPilot AI email", text: "Confirm your email to create your company workspace. This link expires in one hour.\n\n" + link + "\n\nIf you did not request this, ignore this email." }) });
    await response.body?.cancel(); if (!response.ok) throw new Error("EMAIL_DELIVERY_UNAVAILABLE");
  } catch { throw new Error("EMAIL_DELIVERY_UNAVAILABLE"); }
}
