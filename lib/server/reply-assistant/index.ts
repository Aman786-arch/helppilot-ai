import "server-only";
import { requireAuthenticatedUser } from "../auth/session";
import { supportService } from "../support";
import { replyProvider } from "./provider";
import { createReplyAssistant, createSuggestionLimiter } from "./service";
const shared = globalThis as unknown as { helpPilotSuggestionLimiter?: ReturnType<typeof createSuggestionLimiter> };
export function replySuggestionsAvailable() { return replyProvider() !== null; }
export function replyAssistant() {
  return createReplyAssistant({
    authenticate: requireAuthenticatedUser,
    loadContext: (workspace, conversation) => supportService().replyContext(workspace, conversation),
    provider: replyProvider(),
    limiter: shared.helpPilotSuggestionLimiter ??= createSuggestionLimiter(),
  });
}