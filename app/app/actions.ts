"use server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "@/lib/server/db";
import { requireAuthenticatedUser } from "@/lib/server/auth/session";
import { authConfiguration } from "@/lib/server/auth/configuration";
import { formInput, trustedOrigin } from "@/lib/server/auth/request-policy";
import { validateWorkspaceInput, type FormState } from "@/lib/auth-validation";
import { createInitialWorkspace } from "@/lib/server/workspaces/service";

export async function createWorkspace(_previous: FormState, form: FormData): Promise<FormState> {
  const user = await requireAuthenticatedUser();
  if (!trustedOrigin((await headers()).get("origin"), authConfiguration().baseURL)) return { error: "Request not permitted." };
  const input = formInput(form); const checked = validateWorkspaceInput(input);
  if (!checked.valid) return { fields: checked.fields, error: "Check your workspace details." };
  let id: string;
  try { id = await createInitialWorkspace(getDb(), user.id, input); }
  catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "P2002" && "meta" in error && error.meta && typeof error.meta === "object" && "target" in error.meta && Array.isArray(error.meta.target) && error.meta.target.includes("slug")) return { fields: { slug: "This workspace address is already taken." } };
    return { error: "We couldn’t create your workspace. Please try again." };
  }
  redirect(`/app?workspace=${encodeURIComponent(id)}`);
}
