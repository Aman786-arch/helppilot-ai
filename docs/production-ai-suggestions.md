# Gemini suggestions: one-workspace portfolio activation

This is an offline candidate. No provider call, production request, Redis command,
deployment or environment change is part of implementation verification.

## Boundary

Production requires `NODE_ENV=production`, Vercel's `VERCEL_ENV=production`, the
exact opt-in `HELPPILOT_PRODUCTION_AI=enabled` and provider `gemini`. Preview and
standalone production remain disabled, even with the opt-in. Local development
keeps the existing explicit provider configuration and in-memory limiter.

Only workspace `4316267b-4bb0-43d5-9242-a9442171eb4e` is permitted in production.
That fixed server check is additional to authentication: `replyContext` verifies
the current user, active workspace membership, reply permission, workspace-scoped
conversation lookup and OPEN/PENDING status before any Gemini request. Sending an
approved workspace ID alone cannot authorize another workspace's conversation.
The action keeps its exact configured Origin check. After generation, identity,
membership, status and bounded conversation context are read again; changed or
revoked access discards the draft. No action, service or adapter automatically
sends a message. The agent must review/edit and explicitly use Send reply.

The existing REST adapter keeps the key in a server-only header, uses a fixed
Google HTTPS endpoint, rejects redirects, requests one candidate with 400 output
tokens, bounds context/output and sanitizes failures. It makes one provider
attempt, without retries. Configuration validation checks syntax/header safety;
offline checks cannot prove key validity, model access, quota or output quality.

## Shared usage safeguard

The existing Upstash REST service is reused, with an atomic EVAL admission and no
SDK/dependency or infrastructure addition. See the official
[Upstash Lua scripting documentation](https://upstash.com/blog/lua-scripting-on-upstash-redis-atomic-operations-over-http).
Only `helppilot:ai:{HMAC-of-canonical-origin}:*` keys are accessed: an HMAC actor
counter and two shared counters. No scans, GateFlow keys, conversation content or
customer identifiers are used. Prefixes differ from auth/chat keys. The server
requires the existing canonical origin `https://helppilot-ai-showcase.vercel.app`
and validated production auth/Upstash configuration before exposing availability.

Limits: 5 attempts/agent/60 seconds, 20 total/60 seconds and 100 total/86400
seconds. Windows start at their first increment; TTLs are never extended. These
are fixed windows, not rolling windows or a dollar-spend guarantee. Accepted
attempts consume budget even if Gemini or later revalidation fails. The existing
in-memory concurrency/rate limiter remains an additional per-instance guard;
distributed concurrency locking is not added. Redis errors, unexpected responses,
timeouts and uncertain admission block Gemini without retry or local fallback.
The action deadline also bounds the usage check. The full shared database must
retain adequate command/storage capacity and eviction must remain disabled;
eviction, deletion or changing the auth secret/namespace can reset counters.
Provider-side project quota remains an independent cost safeguard. Live Redis
capacity/settings and provider quota are activation preconditions, not checked
by offline tests. Shared Redis storage/billing is still shared with other apps.

## Production-only settings

Configure these four names for **Production only**, never `NEXT_PUBLIC_*`:

| Name | Required value |
| --- | --- |
| `HELPPILOT_PRODUCTION_AI` | `enabled` only for the controlled activation |
| `HELPPILOT_AI_PROVIDER` | `gemini` |
| `HELPPILOT_GEMINI_MODEL` | Existing intended Gemini text model, with access confirmed for the key's project |
| `HELPPILOT_GEMINI_API_KEY` | Server secret entered through the existing secure Vercel workflow; never print or send in chat |

Reuse existing `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`,
`BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` and production auth/database/Google settings.
Do not rotate, overwrite or duplicate them. No extra workspace flag or database
grant/migration is required. Guest-chat settings remain untouched.

## Smallest separately authorized activation

1. Review this candidate, passing offline receipts and exact source snapshot.
   Confirm existing shared Redis headroom/disabled eviction and provider project
   quota without exposing credentials. Confirm the configured model is available;
   syntactically valid configuration alone cannot establish this.
2. Separately authorize the four Production-only AI settings and exactly one
   controlled CLI deployment to existing `helppilot-ai-showcase` in
   `mohd-amans-projects-b8eceb3d`. Verify READY and the canonical alias; preserve
   guest/auth settings. This implementation does not authorize those actions.
3. In the authenticated acceptance inbox, use an existing synthetic OPEN/PENDING
   conversation. Separately authorize **one Suggest reply click**, which consumes
   Redis budget and sends bounded synthetic context to Gemini. Require an editable
   draft and unchanged message history; do not Send reply. Check another workspace
   has suggestions disabled without making a provider request. Stop on uncertainty;
   do not retry automatically. No new customer session/conversation is needed.
4. Rollback: separately authorize unsetting/disabling `HELPPILOT_PRODUCTION_AI`
   for Production and one deployment to apply that environment change. Verify
   Suggest reply is disabled. Environment changes alone do not change an already
   deployed build. No messages or database records need rollback; counters expire.

Offline regression coverage includes default-off/preview/invalid configuration,
server workspace and permission checks, exact Origin, shared rate limits across
new instances, expiry, Redis failure handling, provider failures, post-generation
revalidation and draft-only UI/action behavior. These mocked tests do not claim a
successful production generation or execute the Lua script on a live Redis host.

Offline result: **PASS** (2026-11-21). 37 AI/policy/adapter/action tests, 18 support
authorization tests, 7 support UI/request tests and 20 auth tests passed.
Standalone TypeScript, production build and ESLint passed. ESLint retains the
pre-existing unused-expression warning in the guest polling browser test (zero
errors). Receipts are in the ignored `artifacts/production-ai-readiness/` directory.
