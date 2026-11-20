import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import { parseEnv } from "node:util";

// Local production HTTP checks only. Empty values override Next's env-file loading.
const env = { ...process.env, NODE_ENV: "production" };
for (const file of [".env", ".env.local", ".env.production", ".env.production.local"]) {
  if (existsSync(file)) for (const key of Object.keys(parseEnv(readFileSync(file, "utf8")))) env[key] = "";
}
for (const key of Object.keys(env)) {
  if (/^(HELPPILOT_|BETTER_AUTH_|UPSTASH_|RESEND_|GOOGLE_|GEMINI_|OPENAI_|VERCEL_)/.test(key) || key === "DATABASE_URL") env[key] = "";
}
const socket = createServer();
await new Promise(resolve => socket.listen(0, "127.0.0.1", resolve));
const port = socket.address().port;
await new Promise(resolve => socket.close(resolve));
const origin = `http://127.0.0.1:${port}`;
const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(port), "-H", "127.0.0.1"], { env, windowsHide: true, stdio: "ignore" });
let checks = 0;
async function check(path, status, method = "GET") {
  const response = await fetch(origin + path, { method, redirect: "manual", headers: { Origin: origin }, signal: AbortSignal.timeout(10000) });
  assert.equal(response.status, status, `${method} ${path}`);
  assert.equal(response.headers.get("set-cookie"), null);
  checks++;
  return { response, text: await response.text() };
}
try {
  let ready = false;
  for (let i = 0; i < 80; i++) {
    try { ready = (await fetch(origin, { signal: AbortSignal.timeout(1000) })).ok; } catch {}
    if (ready) break;
    await delay(250);
  }
  assert.ok(ready, "Local production server did not become ready");
  for (const path of ["/sign-in", "/sign-up"]) {
    const { text } = await check(path, 200);
    assert.match(text, /Account access is not available/);
    assert.doesNotMatch(text, /name="(?:email|password|confirmPassword)"/);
  }
  const verification = await check("/verify-email?token=synthetic-disabled-token", 200);
  assert.match(verification.text, /Google/);
  const app = await check("/app", 307);
  assert.equal(app.response.headers.get("location"), "/sign-in");
  await check("/demo/inbox", 200);
  for (const path of ["sign-in/email", "sign-up/email", "sign-out"]) await check("/api/auth/" + path, 503, "POST");
  await check("/api/auth/callback/google?state=" + "a".repeat(32) + "&code=synthetic", 503);
  for (const path of ["sign-in/social", "link-social", "get-access-token", "get-session", "verify-email", "send-verification-email", "reset-password"]) {
    for (const method of ["GET", "POST"]) await check("/api/auth/" + path, 404, method);
  }
  assert.equal((await check("/chat/offline-disabled", 404)).response.headers.get("set-cookie"), null);
  for (const operation of ["session", "start", "messages"]) {
    for (const method of ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "HEAD"]) {
      const { response } = await check(`/chat/offline-disabled/${operation}`, 503, method);
      assert.equal(response.headers.get("cache-control"), "no-store");
    }
  }
  console.log(`PASS ${checks} local production HTTP checks; integrations disabled; no live provider requests.`);
} finally {
  server.kill();
}
