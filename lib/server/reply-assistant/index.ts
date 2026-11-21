import "server-only";
import { requireAuthenticatedUser } from "../auth/session";
import { supportService } from "../support";
import { replyProvider, replyWorkspaceAllowed, requiresSharedSuggestionBudget } from "./provider";
import { authConfiguration } from "../auth/configuration";
import { createSharedSuggestionBudget } from "./shared-limit";
import { createReplyAssistant, createSuggestionLimiter } from "./service";
const shared = globalThis as unknown as { helpPilotSuggestionLimiter?: ReturnType<typeof createSuggestionLimiter> };
function configuredProvider() {
  const provider = replyProvider();
  if (!provider || !requiresSharedSuggestionBudget()) return { provider };
  try { return { provider, beforeProvider: createSharedSuggestionBudget(authConfiguration()) }; }
  catch { return { provider: null }; }
}
export function replySuggestionsAvailable(workspace: string) { return replyWorkspaceAllowed(workspace) && configuredProvider().provider !== null; }
export function replyAssistant() {
  return createReplyAssistant({
    authenticate: requireAuthenticatedUser,
    loadContext: (workspace, conversation) => supportService().replyContext(workspace, conversation),
    ...configuredProvider(),
    limiter: shared.helpPilotSuggestionLimiter ??= createSuggestionLimiter(),
  });
}
