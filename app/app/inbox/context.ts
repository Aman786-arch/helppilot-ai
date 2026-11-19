import "server-only";
import { notFound, redirect } from "next/navigation";
import { getAuthenticatedUser, AuthenticationRequiredError } from "@/lib/server/auth/session";
import { listMyWorkspaces } from "@/lib/server/repositories/workspaces";
import { requireWorkspaceAccess } from "@/lib/server/auth/authorize";
import { AccessDeniedError, isUuid } from "@/lib/server/auth/policy";
import { SupportInputError } from "@/lib/support-validation";

export type InboxSearch = Record<string, string | string[] | undefined>;
export function queryValue(search: InboxSearch, key: string) {
  const value = search[key]; if (Array.isArray(value)) notFound(); return value;
}
export async function inboxContext(requested?: string) {
  const user = await getAuthenticatedUser(); if (!user) redirect("/sign-in");
  const workspaces = await inboxRead(listMyWorkspaces); if (!workspaces.length) redirect("/app/onboarding");
  if (requested !== undefined && !isUuid(requested)) notFound();
  const selected = requested ? workspaces.find(member => member.workspaceId === requested.toLowerCase()) : workspaces[0];
  if (!selected) notFound();
  const member = await inboxRead(() => requireWorkspaceAccess(selected.workspaceId, "conversation:read"));
  return { user, workspaces, selected, member };
}
export async function inboxRead<T>(read: () => Promise<T>): Promise<T> {
  try { return await read(); }
  catch (error) {
    if (error instanceof AuthenticationRequiredError) redirect("/sign-in");
    if (error instanceof AccessDeniedError || error instanceof SupportInputError) notFound();
    throw new Error("The support inbox is temporarily unavailable. Please try again.");
  }
}
export function inboxHref(workspace: string, options: Record<string, string | undefined> = {}, conversation?: string) {
  const query = new URLSearchParams({ workspace });
  for (const [key, value] of Object.entries(options)) if (value) query.set(key, value);
  return `/app/inbox${conversation ? `/${encodeURIComponent(conversation)}` : ""}?${query}`;
}
