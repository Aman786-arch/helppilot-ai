import "server-only";
import { isUuid, AccessDeniedError } from "../auth/policy";
import type { ReplyContext, ReplySuggestion } from "../../reply-assistant";
import { AI_UNAVAILABLE, ReplyProviderError, replyWorkspaceAllowed, requiresSharedSuggestionBudget, type ReplyProvider } from "./provider";
import { suggestionExecution, SuggestionDeadlineError, type SuggestionExecution } from "./execution";
class SuggestionLimited extends Error {}
export function createSuggestionLimiter(now = Date.now) {
  const buckets = new Map<string, { count: number; until: number }>();
  const active = new Set<string>();
  return { reserve(actor: string, workspace: string) {
    const time = now();
    for (const [key, bucket] of buckets) if (bucket.until <= time) buckets.delete(key);
    if (active.has(actor) || active.size >= 20 || buckets.size >= 2000) throw new SuggestionLimited();
    const limits: [string, number][] = [["global", 50], ["actor:" + actor, 5], ["workspace:" + workspace, 20]];
    for (const [key, maximum] of limits) if ((buckets.get(key)?.count ?? 0) >= maximum) throw new SuggestionLimited();
    for (const [key] of limits) {
      const bucket = buckets.get(key) ?? { count: 0, until: time + 60000 }; bucket.count++; buckets.set(key, bucket);
    }
    active.add(actor); return () => { active.delete(actor); };
  } };
}
export function boundedContext(context: ReplyContext): ReplyContext {
  if (!context || typeof context.subject !== "string" || !["OPEN", "PENDING"].includes(context.status) || !Array.isArray(context.messages) || !context.messages.length) throw new AccessDeniedError();
  return { subject: context.subject.slice(0, 240), status: context.status,
    messages: context.messages.slice(-12).map(message => {
      if (!message || typeof message.id !== "string" || !["CUSTOMER", "AGENT", "SYSTEM"].includes(message.senderType) || typeof message.content !== "string") throw new AccessDeniedError();
      return { id: message.id, senderType: message.senderType, content: message.content.slice(0, 1000) };
    }) };
}
export function validDraft(value: unknown) {
  if (typeof value !== "string" || !value.trim() || value.length > 2000 || /[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(value)) throw new Error("AI_INVALID_DRAFT");
  return value.trim();
}
export function createReplyAssistant(dependencies: {
  authenticate: () => Promise<{ id: string }>;
  loadContext: (workspace: string, conversation: string) => Promise<ReplyContext>;
  provider: ReplyProvider | null;
  limiter: ReturnType<typeof createSuggestionLimiter>;
  beforeProvider?: (actor: string, workspace: string) => Promise<boolean>;
  environment?: Record<string, string | undefined>;
}) {
  return { async suggest(workspace: string, conversation: string, execution?: SuggestionExecution): Promise<ReplySuggestion> {
    const clock = execution ?? suggestionExecution();
    let release: (() => void) | undefined;
    let stage = "AUTHENTICATION";
    try {
      if (typeof workspace !== "string" || typeof conversation !== "string" || !isUuid(workspace) || !isUuid(conversation)) throw new AccessDeniedError();
      const actor = await clock.run(() => dependencies.authenticate()); if (!actor || !isUuid(actor.id)) throw new AccessDeniedError();
      if (!replyWorkspaceAllowed(workspace, dependencies.environment)) throw new AccessDeniedError();
      if (!dependencies.provider) return { error: AI_UNAVAILABLE };
      release = dependencies.limiter.reserve(actor.id, workspace);
      stage = "CONTEXT_READ";
      const context = boundedContext(await clock.run(() => dependencies.loadContext(workspace, conversation)));
      // Context loading independently verifies active membership and conversation scope.
      // A production request can never fall back to the process-local budget alone.
      stage = "USAGE_CHECK";
      if (dependencies.beforeProvider) {
        if (!await clock.run(() => dependencies.beforeProvider!(actor.id, workspace))) throw new SuggestionLimited();
      } else if (requiresSharedSuggestionBudget(dependencies.environment)) throw new SuggestionLimited();
      stage = "PROVIDER_REQUEST";
      clock.mark("PROVIDER_START", "STARTED");
      let draft: string;
      try { draft = validDraft(await clock.run(() => dependencies.provider!.suggest(context, clock.signal))); clock.mark("PROVIDER_COMPLETION", "SUCCEEDED"); }
      catch (error) { clock.mark("PROVIDER_COMPLETION", error instanceof SuggestionDeadlineError ? "TIMED_OUT" : "FAILED", error instanceof SuggestionDeadlineError ? "TIMEOUT" : "REJECTED"); throw error; }
      // Recheck session, membership, status and context after the network request.
      stage = "REVALIDATION";
      if ((await clock.run(() => dependencies.authenticate())).id !== actor.id) throw new AccessDeniedError();
      const current = boundedContext(await clock.run(() => dependencies.loadContext(workspace, conversation)));
      if (JSON.stringify(current) !== JSON.stringify(context)) return { error: "This conversation changed. Request a fresh suggestion." };
      clock.check();
      return { draft };
    } catch (error) {
      if (error instanceof SuggestionDeadlineError) return { error: "The suggestion timed out. Please try again when ready." };
      if (error instanceof SuggestionLimited) return { error: "AI suggestions are busy or rate limited. Please wait a minute." };
      if (error instanceof AccessDeniedError) return { error: "Suggestions are unavailable for this conversation. Refresh and check your workspace access." };
      const diagnostic = error instanceof ReplyProviderError
        ? { stage, category: error.category, httpStatus: error.httpStatus, providerCode: error.providerCode }
        : { stage, category: "APPLICATION_FAILURE", httpStatus: null, providerCode: null };
      console.warn("AI_REPLY_FAILURE", diagnostic); // Fixed categories/statuses only. Never log the exception.
      return { error: "Unable to suggest a reply. Please try again later." };
    } finally { release?.(); if (!execution) clock.close(); }
  } };
}
