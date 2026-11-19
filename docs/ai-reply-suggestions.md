# AI-assisted reply drafts

The authenticated agent inbox now has a Suggest reply control. It is disabled with
a clear message until a server provider is configured. No fallback/fake response
is generated. A suggestion appears in a separate editable draft; Use draft
explicitly replaces the composer, and Send reply remains the only message write.
Discarding or navigating away does not persist a draft. Switching conversation
remounts the composer, so an in-flight result cannot populate another conversation.

## Local enablement

Manually add these server-only values to the existing private .env.local:

- HELPPILOT_AI_PROVIDER=openai
- HELPPILOT_AI_API_KEY: your OpenAI project key
- HELPPILOT_AI_MODEL: a Responses-compatible text model available to that project

Do not prefix these names with NEXT_PUBLIC_. Empty, malformed or unsupported
configuration disables suggestions. No model/key is supplied by the browser.
No private environment file was changed by this implementation.

Restart your existing dedicated loopback launcher (npm.cmd run demo:local) after
configuration. Sign in and open an existing conversation at /app/inbox. Recent
saved messages will be sent to OpenAI when you click Suggest reply; unsent text
is not transmitted. Test only with approved synthetic data first. Live provider
availability/account limits have not been tested; automated tests use mocks.

The adapter uses the fixed HTTPS OpenAI Responses endpoint, store:false,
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