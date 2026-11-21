import { APPROVED_GUEST_WORKSPACE } from "./gate";

const stages = ["PROXY_ENTRY_FWD_PRESENT", "PROXY_ENTRY_FWD_ABSENT", "PROXY_SCOPE_SKIPPED", "PROXY_ORIGIN_DENIED", "PROXY_AUTHORITY_DENIED", "PROXY_OVERRIDE_READY_NO_FORWARDED", "APP_ENTRY_FWD_PRESENT", "APP_ENTRY_FWD_ABSENT"] as const;
type Stage = typeof stages[number];

export function guestDiagnosticPath(path: string) {
  const base = `/chat/${APPROVED_GUEST_WORKSPACE.slug}`;
  return [base, `${base}/`, ...["session", "start", "messages"].flatMap(operation => [`${base}/${operation}`, `${base}/${operation}/`])].includes(path);
}

/** Path is used only for exact scope matching, never included in the event. */
export function proxyDiagnostic(stage: Stage, path: string) {
  if (!stages.includes(stage) || !guestDiagnosticPath(path)) return;
  try { console.warn("HP_GUEST_DIAGNOSTIC_V1", { stage }); } catch { /* Logging cannot change a security decision. */ }
}

export function guestEntryDiagnostic(path: string, headers: Pick<Headers, "has">) {
  if (guestDiagnosticPath(path)) proxyDiagnostic(headers.has("forwarded") ? "APP_ENTRY_FWD_PRESENT" : "APP_ENTRY_FWD_ABSENT", path);
}
