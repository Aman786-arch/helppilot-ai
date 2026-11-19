"use client";
import { useActionState } from "react";
import { createWorkspace } from "@/app/app/actions";
import type { FormState } from "@/lib/auth-validation";

export function WorkspaceForm() {
  const [state, action, pending] = useActionState(createWorkspace, {} as FormState);
  return <form className="account-form" action={action} aria-busy={pending}>
    {state.error && <p className="account-error" role="alert">{state.error}</p>}{state.fields?.form && <p className="account-error" role="alert">{state.fields.form}</p>}
    <div><label htmlFor="workspace-name">Company or workspace name</label><input id="workspace-name" name="name" autoComplete="organization" placeholder="Acme Support" required maxLength={160} aria-invalid={!!state.fields?.name} aria-describedby={state.fields?.name ? "workspace-name-error" : undefined} />{state.fields?.name && <p className="account-field-error" id="workspace-name-error">{state.fields.name}</p>}</div>
    <div><label htmlFor="workspace-slug">Workspace address</label><input id="workspace-slug" name="slug" autoCapitalize="none" spellCheck={false} placeholder="acme-support" required minLength={3} maxLength={63} pattern="[a-z0-9]+(-[a-z0-9]+)*" aria-invalid={!!state.fields?.slug} aria-describedby="slug-hint slug-error" /><p className="account-hint" id="slug-hint">A unique address using lowercase letters, numbers and single hyphens.</p><p className="account-field-error" id="slug-error">{state.fields?.slug}</p></div>
    <div className="account-notice">You’ll be the workspace owner. Your workspace and owner membership are created together.</div>
    <button className="button button-primary" disabled={pending}>{pending ? "Creating your workspace…" : "Create workspace →"}</button>
    <span className="sr-only" aria-live="polite">{pending ? "Creating workspace, please wait" : ""}</span>
  </form>;
}
