"use server";
import { suggestionExecution, SuggestionDeadlineError } from "@/lib/server/reply-assistant/execution";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { supportService } from "@/lib/server/support";
import { AuthenticationRequiredError } from "@/lib/server/auth/session";
import { AccessDeniedError } from "@/lib/server/auth/policy";
import { authConfiguration } from "@/lib/server/auth/configuration";
import { formInput, trustedOrigin } from "@/lib/server/auth/request-policy";
import { SupportInputError, SupportLimitedError, type SupportFormState } from "@/lib/support-validation";

async function checkedForm(form: FormData) {
  if (!trustedOrigin((await headers()).get("origin"), authConfiguration().baseURL)) throw new AccessDeniedError();
  return formInput(form);
}
function failure(error: unknown): SupportFormState {
  if (error instanceof AuthenticationRequiredError) redirect("/sign-in");
  if (error instanceof SupportLimitedError) return { error: error.message };
  if (error instanceof SupportInputError) return { error: error.message, fields: error.fields };
  if (error instanceof AccessDeniedError) return { error: "This action is not permitted. Refresh the inbox and check your workspace selection." };
  if (error && typeof error === "object" && "code" in error && error.code === "P2002") return { error: "These customer details already exist in this workspace. Choose the existing customer." };
  return { error: "We couldn’t save your changes. Please try again." };
}
function refresh(id?: string) {
  revalidatePath("/app/inbox");
  if (id) revalidatePath(`/app/inbox/${id}`);
}
export async function newConversation(workspaceId: string, _previous: SupportFormState, form: FormData): Promise<SupportFormState> {
  let id: string;
  try { const input = await checkedForm(form); id = await supportService().createConversation(workspaceId, input); }
  catch (error) { return failure(error); }
  refresh(id);
  redirect(`/app/inbox/${encodeURIComponent(id)}?workspace=${encodeURIComponent(workspaceId)}`);
}
export async function sendReply(workspaceId: string, id: string, _previous: SupportFormState, form: FormData): Promise<SupportFormState> {
  try { await supportService().reply(workspaceId, id, await checkedForm(form)); }
  catch (error) { return failure(error); }
  refresh(id); return { success: "Reply saved to your workspace." };
}
export async function changeStatus(workspaceId: string, id: string, _previous: SupportFormState, form: FormData): Promise<SupportFormState> {
  try { await supportService().setStatus(workspaceId, id, await checkedForm(form)); }
  catch (error) { return failure(error); }
  refresh(id); return { success: "Conversation status updated." };
}

/** A draft-only action: no message mutation or revalidation is performed. */
export async function suggestReply(workspaceId: string, id: string): Promise<import("@/lib/reply-assistant").ReplySuggestion> {
  const clock = suggestionExecution();
  let outcome: "SUCCEEDED" | "FAILED" | "TIMED_OUT" = "FAILED";
  clock.mark("ACTION_ENTRY", "STARTED");
  try {
    if (!trustedOrigin((await clock.run(() => headers())).get("origin"), authConfiguration().baseURL)) return { error: "This request could not be verified. Reload and try again." };
    const { replyAssistant } = await clock.run(() => import("@/lib/server/reply-assistant"));
    const result = await clock.run(() => replyAssistant().suggest(workspaceId, id, clock));
    clock.check(); outcome = result.draft !== undefined ? "SUCCEEDED" : "FAILED";
    return result;
  } catch (error) {
    if (error instanceof SuggestionDeadlineError) { outcome = "TIMED_OUT"; return { error: "The suggestion timed out. Please try again when ready." }; }
    console.warn("AI_REPLY_FAILURE", { stage: "ACTION_SETUP", category: "APPLICATION_FAILURE", httpStatus: null, providerCode: null });
    return { error: "Unable to suggest a reply. Please try again later." };
  } finally { clock.mark("ACTION_COMPLETION", outcome, outcome === "TIMED_OUT" ? "TIMEOUT" : outcome === "FAILED" ? "REJECTED" : "NONE"); clock.close(); }
}
