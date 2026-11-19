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