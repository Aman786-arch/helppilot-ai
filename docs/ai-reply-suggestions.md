# AI-assisted reply drafts

The authenticated agent inbox now has a Suggest reply control. It is disabled with
a clear message until a server provider is configured. No fallback/fake response
is generated. A suggestion appears in a separate editable draft; Use draft
explicitly replaces the composer, and Send reply remains the only message write.
Discarding or navigating away does not persist a draft. Switching conversation
remounts the composer, so an in-flight result cannot populate another conversation.

## Local enablement

Gemini is the recommended local provider. Manually configure these server-only
values in the existing private .env.local (do not change database/auth settings):

- HELPPILOT_AI_PROVIDER=gemini
- HELPPILOT_GEMINI_API_KEY: enter your Google AI Studio API key privately
- HELPPILOT_GEMINI_MODEL=gemini-3.5-flash-lite

OpenAI remains an explicit optional alternative, using the unchanged settings:

- HELPPILOT_AI_PROVIDER=openai
- HELPPILOT_AI_API_KEY: your OpenAI project key
- HELPPILOT_AI_MODEL: a Responses-compatible text model available to that project

Do not prefix these names with NEXT_PUBLIC_. Empty, malformed or unsupported
configuration disables suggestions. No model/key is supplied by the browser.
No private environment file was changed by this implementation.

Restart your existing dedicated loopback launcher (npm.cmd run demo:local) after
configuration. Sign in and open an existing conversation at /app/inbox. Recent
saved messages will be sent to the selected provider when you click Suggest reply; unsent text
is not transmitted. Test only with approved synthetic data first. Live provider
availability/account limits have not been tested; automated tests use mocks.

The OpenAI adapter uses the fixed HTTPS OpenAI Responses endpoint, store:false,
max_output_tokens:400, no tools or automatic retries, a 12-second abort signal,
a 64-KiB response limit and a 2,000-character draft limit. API documentation:
https://developers.openai.com/api/reference/resources/responses/methods/create
store:false disables response storage for later API retrieval; it is not a claim
of zero provider-side retention. Provider account data policies still apply.

## Authorization and bounds

The server action enforces the existing trusted Origin rule. Server-side session,
active membership, conversation:reply permission and exact workspace/conversation
scope are checked using the existing support authorization. Resolved conversations
are rejected. Only the latest 12 saved messages are selected, chronologically,
with each message capped at 1,000 characters and subject capped at 240.
Names, emails, sender IDs and guest tokens are not added to the provider payload;
message bodies can still contain customer-supplied personal information.

Conversation text is explicitly untrusted quoted data. The instruction requests
a concise plain-text draft and forbids invented actions or policies. There are
no tools, HTML rendering or automatic actions. Prompt instructions cannot
guarantee correctness; the agent must review the draft.

Session/membership/status and bounded context are checked again after generation.
A changed or revoked context discards the result. No database transaction stays
open while waiting on the provider. Queries use existing table/column permissions;
there are no migrations, new grants or draft-storage records.

Single-process in-memory limits: 5 requests/actor/minute, 20/workspace/minute,
50/process/minute, one active generation/actor and 20 active/process. Failures
consume budget. Expired counters are pruned; capacity exhaustion fails closed.
These limits are intended for the existing single-process local setup. A shared
limiter and provider-spend controls need review before a multi-instance launch.
No production authentication or guest-chat activation is included.

Provider errors, malformed/incomplete/refused/oversized output, network failures
and access failures return fixed messages without raw provider responses,
conversation content, keys or SQL in logs/errors. Suggestions are React text
values; the normal send validation and AGENT attribution still apply.

## Validation

npm.cmd run test:reply-assistant tests the real provider adapter with a mock HTTP
transport plus assistant security/state behavior. npm.cmd run test:support tests
real service authorization and bounded context with an isolated database double.
npm.cmd run test:support-ui renders the actual composer with inert actions.
No automated test calls a real AI provider or database. Existing guest gates,
migrations, fixtures, roles and credentials remain unchanged.
## Official API compatibility review and one-request live check

Reviewed against the current official Responses reference, text generation guide,
reasoning guide and model documentation on 2026-11-19:

- The REST adapter correctly reads assistant output_text content from message
  items anywhere in output; SDK-only response.output_text is not assumed.
  Reasoning items can precede the message and are not shown as draft text.
- store:false, instructions, input and max_output_tokens are documented Responses
  request fields. max_output_tokens includes reasoning tokens; a 400-token cap
  is deliberately small and may produce incomplete output on reasoning-heavy
  models. Incomplete/refused output is rejected rather than sent as a partial
  or fabricated draft.
- gpt-5.4-mini is a documented Responses-compatible text model whose default
  reasoning effort is none. It is a suitable first candidate for this existing
  bounded request if your project permits it. The application does not
  automatically change model, raise token limits or retry. No account access
  or live latency was established by public documentation.
- The 12-second abort is a local client deadline, not a promise that OpenAI
  finishes generation within it or that an aborted request incurs no usage.
  HTTP, network, abort and response-format failures return fixed client errors.
- The existing store:false behavior is preserved; provider abuse-monitoring
  policies are separate from application response storage.

Official references:
https://developers.openai.com/api/reference/resources/responses/methods/create
https://developers.openai.com/api/docs/guides/text
https://developers.openai.com/api/docs/guides/reasoning
https://developers.openai.com/api/docs/models/gpt-5.4-mini
https://developers.openai.com/api/docs/guides/your-data

At review, HELPPILOT_AI_PROVIDER, HELPPILOT_AI_API_KEY and HELPPILOT_AI_MODEL were
all MISSING under Next's development environment loader. Only status labels were
printed; no values or credentials were logged or changed. Live testing is BLOCKED
until these private settings are supplied. No production code defect was
confirmed; only focused offline tests and this documentation were extended.

Smallest future live test, NOT executed:

1. Privately edit C:\Dev\helppilot-ai\.env.local in your local editor, adding
   HELPPILOT_AI_PROVIDER=openai, HELPPILOT_AI_API_KEY=<enter your project key
   privately>, and HELPPILOT_AI_MODEL=gpt-5.4-mini. Do not put the key in chat,
   shell arguments/history, screenshots, logs, clipboard helpers or Git. Ensure
   the API project has model access and billing/quota; none has been checked.
2. Restart the existing dedicated loopback launcher with npm.cmd run demo:local.
   Do not use a generic database command or change its pinned target. Production
   and preview guest endpoints must remain disabled.
3. Sign in at http://127.0.0.1:3100/sign-in and open an EXISTING synthetic
   conversation in local-synthetic-support via /app/inbox. Review the subject
   and the recent messages that will be sent: all must be synthetic test content
   (for example, the existing Synthetic HTTP first message/agent reply/follow-up).
   A synthetic label alone does not prove message bodies contain no real data.
   If content is uncertain, STOP; do not create or modify fixtures to proceed.
4. Click Suggest reply exactly once. Confirm a separate editable draft appears,
   the original composer stays unchanged, and there is no sent message/history
   entry. Use draft only copies text locally; Send reply is a separate explicit
   message write and is outside this no-fixture-change smoke check.
5. Discard the draft, refresh history, and confirm the existing messages remain
   unchanged. Do not click Send, create conversations, change status or run
   fixture/browser scripts that insert data. Stop on errors or timeout without
   automatic retry, fallback models or larger limits.

The live test transfers only the reviewed synthetic context to the configured
provider. Real customer data requires separate authorization. This plan makes
no external request by itself.
## Live failure diagnosis — 2026-11-20

All three AI settings are now PRESENT under the Next development loader. Values,
keys and request headers were not printed. The configured model matches the
previously reviewed Responses-compatible model; the fixed HTTPS endpoint,
store:false, request format and limits are unchanged.

The former error path discarded HTTP status and public provider error codes,
making authentication, billing, rate and transport failures indistinguishable.
The adapter now throws a server-only typed error with a closed category, numeric
HTTP status and an allowlisted public provider code. The existing action/service
logs AI_REPLY_FAILURE with those fields and a fixed execution stage only. It
never logs exceptions, raw bodies, messages, model/key values, headers, user IDs
or conversation text. Unknown provider codes are discarded. Client errors remain
generic. No new endpoint, diagnostic framework or automatic retry was added.

One additional live request was explicitly authorized and executed using only a
short hardcoded synthetic conversation, directly through the configured adapter.
It did not query database conversations, create fixtures, return draft text or
send a customer message. Exact sanitized result:

- Provider requests: 1.
- HTTP status: 429.
- Category: QUOTA_EXHAUSTED.
- Public provider code: credit_balance_exhausted.

This confirms the CURRENT request is blocked by provider API credits. The original
failed request's status was not retained, so its exact historical response cannot
be reconstructed. No model, key, timeout or output-token limit was changed to
work around the provider refusal.

Minimum manual correction: open the OpenAI API billing dashboard for the
organization owning this key, add/restore API credit balance, and confirm the key
belongs to the intended API project. Do not rotate the key simply to address an
exhausted balance. The official error guide documents credit_balance_exhausted:
https://developers.openai.com/api/docs/guides/error-codes
Billing dashboard: https://platform.openai.com/settings/organization/billing

No further live request is authorized by this diagnosis. After funding is fixed,
a further agent-run synthetic-only retry requires separate explicit approval.
Until then, do not repeatedly click Suggest reply or add fallback models/retries.
Existing authentication, tenant isolation, human approval and guest/local safety
gates remain unchanged. Database resources, fixtures and credentials were not
modified.

## Gemini local adapter (2026-11-20)

The adapter uses Google's official generateContent REST endpoint on
https://generativelanguage.googleapis.com/v1beta/models/<model>:generateContent.
The server supplies x-goog-api-key in the request header, never in a URL. No new
SDK/package is installed. The existing OpenAI request path is preserved. Provider
selection is explicit: no automatic provider switching, fallback, retry or model
substitution. Missing/invalid selected-provider settings disable suggestions even
if the other provider is configured. The tracked .env.example contains placeholders
only and recommends Gemini; no private configuration is edited by this change.

The suggested model, gemini-3.5-flash-lite, is currently documented as supported
with text output and free-tier input/output pricing. Its default thinking is
minimal; this request does not ask for thought summaries. Check current model
access and eligibility in your AI Studio project before a separately authorized
live test. Free tier is not unlimited or a guarantee of availability: per-project
RPM, TPM and RPD quotas apply; limits vary by project/model and may change.
Some projects require verification. A billing-enabled project's paid usage can
incur charges; do not enable billing or assume this code enforces a free plan.

Google's free-tier pricing page states content may be used to improve products.
Use only synthetic messages for this local test; no real customer data is
approved. The adapter does not create provider chat sessions or explicit caches,
but this is not a zero-retention claim. There is no Gemini store:false parameter
in this request; OpenAI's existing store:false is unchanged.

Requests retain the existing bounded subject and latest 12 messages (1,000
characters each), 12-second timeout, 64-KiB response cap and 400-output-token
budget. Only one STOP-finished model candidate's plain text is returned; thought
parts/signatures are never included in the draft. Blocks, partial output, tool/
media parts, malformed responses, oversized/empty drafts and key echoes fail
closed. Thinking can consume output budget; token-limit failures do not trigger
a larger-budget retry. Errors use fixed categories and allowlisted public status
identifiers only; raw responses/messages/details never reach logs or clients.
HTTP 429/RESOURCE_EXHAUSTED is RATE_OR_QUOTA_LIMITED, because the code alone
cannot distinguish a short rate limit from daily quota exhaustion. Do not infer
billing status from that response or rotate keys; inspect your project's quota
privately. There are no changes to authorization, tenant scope, in-memory limits,
post-generation revalidation or explicit human approval before Send reply.
The composer names the configured AI provider generically rather than claiming
that all requests go to OpenAI.

### One future local synthetic-only test (not executed)

1. Obtain an eligible Gemini API key privately in Google AI Studio. In your local
   editor, set the three Gemini variables above in .env.local. Never paste the key
   into chat, shell arguments, URLs, logs, screenshots or Git. Do not prefix it
   with NEXT_PUBLIC_. Keep the existing OpenAI settings if desired; provider=gemini
   selects only the Gemini key. Do not configure these values in Vercel.
2. Restart the existing verified loopback launcher with npm.cmd run demo:local.
   Use http://127.0.0.1:3100/sign-in and your existing synthetic agent account.
   No new fixtures, credentials or database permissions are needed.
3. Open an existing synthetic conversation in /app/inbox. Verify every saved
   message contains synthetic data; if uncertain, stop. Obtain separate explicit
   authorization for one live Gemini request before an agent performs it.
4. Click Suggest reply once. It transfers recent saved context to Google. Check
   that a separate editable draft appears. Use draft only copies it to the
   composer; do not click Send reply for this smoke check. Discard and refresh:
   no message should have been created or changed. Stop on failure without retry.

Production/preview authentication and guest-chat gates stay disabled. Nothing
here enables the hosted showcase, deploys code, configures remote variables or
sends a live Gemini/OpenAI request. All new automated coverage uses fake keys,
synthetic context and an injected mocked fetch transport.

Official references checked on 2026-11-20:
- https://aistudio.google.com/docs/models/gemini-3.5-flash-lite
- https://aistudio.google.com/docs/pricing#gemini-3.5-flash-lite
- https://aistudio.google.com/docs/deprecations
- https://aistudio.google.com/api-reference/generate-content
- https://aistudio.google.com/docs/thinking
- https://aistudio.google.com/docs/rate-limits

Offline validation: PASS 23 reply-assistant tests (including all existing OpenAI
tests), 4 support UI tests, 16 support-service tests, 35 guest-chat tests, standalone
TypeScript, ESLint, production build and all 22 disabled production HTTP checks.
The build/gate checks used empty backend/AI/local-demo settings. No live Gemini
or OpenAI requests, database operations, credential changes, Vercel configuration
changes, deployment, commits or pushes were performed.

## Opaque Gemini key validation correction

The original adapter assumed an alphanumeric/underscore/hyphen key format.
Google documents the x-goog-api-key header but does not specify that alphabet
or the adapter's minimum length. The saved local value passed boolean-only
whitespace, control, quote, copied-assignment and placeholder checks, but the
guessed character guard rejected it. No key value, substring, length, hash or
position was reported.

The guard now accepts an opaque nonempty visible-ASCII header value with an
8-KiB application safety cap; it rejects whitespace/control/non-ASCII bytes,
surrounding quotes, copied variable/header prefixes and obvious placeholders.
These are local configuration/safety checks, not claims about Google key syntax.
No trimming, normalization, credential replacement or environment writes occur.
Provider validity remains unverified until a separately authorized live request.
Synthetic regressions preserve punctuation verbatim and reject malformed inputs
before transport. OpenAI and authorization/send behavior remain unchanged.
Reference: https://aistudio.google.com/docs/api-key and
https://aistudio.google.com/api-reference#authentication

## Bounded suggestion execution and safe stages

Each Server Action now starts one 20-second execution budget before origin,
authorization, context lookup, provider work and revalidation. Every awaited
stage races the same deadline and checks expiry before proceeding; an expired
operation cannot continue to a provider call or return a draft. Both adapters
combine the execution cancellation signal with their existing 12-second network
abort signal. Provider requests never retry or switch providers automatically.

The composer has an independent 25-second attempt timeout and its own busy
state. A timeout clears loading and displays a manual retry message; late results
cannot overwrite that state. Unmount cancels acceptance and clears the timer.
The result deadline is checked even if the timer callback is delayed. Manual
Send remains the only message write; no draft persistence was introduced.

The existing Server Action transport does not expose a reliable client-disconnect
AbortSignal here. Client cancellation therefore discards the result locally;
it cannot guarantee immediate server/provider cancellation on disconnect. Server
work still expires at its independent deadline. Prisma operations do not accept
this cancellation signal and may finish in the background; their late values are
ignored and cannot start the next stage. A deadline bounds asynchronous waiting,
not a blocked JavaScript event loop, network billing, or underlying SQL execution.
No new HTTP endpoint or cancellation framework was introduced.

AI_REPLY_STAGE logs use a server-generated random correlation identifier unrelated
to account/workspace/conversation identity. Fixed stages: ACTION_ENTRY,
PROVIDER_START, PROVIDER_COMPLETION and ACTION_COMPLETION. Metadata contains
only fixed outcome, coarse elapsed bucket and NONE/TIMEOUT/REJECTED category.
Existing allowlisted AI_REPLY_FAILURE status/code diagnostics remain intact.
No request headers, cookies, credentials, content or provider bodies are logged.
Missing PROVIDER_START means provider invocation has not been recorded; presence
of PROVIDER_START alone does not prove Google received a request.

The previous live browser attempt remains unproven: its marker preceded the
click, no network lifecycle records were captured, and the browser discarded
failure details. No further live request was performed for this fix. A separately
authorized synthetic-only UI test should confirm hydration and observe pending
state plus safe HTTP lifecycle metadata (no bodies/headers/cookies), then use the
new stage correlation. Never replay the consumed attempt automatically.

Browser offline/pagehide events cancel local draft acceptance and clear busy
state; they do not signal provider cancellation across the Server Action transport.
Timers and expiry checks remain necessary because browsers cannot reliably detect
every connection interruption.

Final bounded-execution validation includes 29 provider/service tests, 7 composer/
client-attempt tests, 16 support tests and 35 guest-security tests. Additional
production checks, TypeScript and lint are run before the milestone commit.
No live provider request or browser generation click is part of validation.
