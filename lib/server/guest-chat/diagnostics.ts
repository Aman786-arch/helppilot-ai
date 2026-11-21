import "server-only";
import { APPROVED_GUEST_WORKSPACE } from "./gate";

const stages = ["PRODUCTION_POLICY_DENIED", "WORKSPACE_POLICY_DENIED", "REQUEST_HOST_DENIED", "FORWARDED_HEADER_DENIED", "FORWARDED_HOST_DENIED", "FORWARDED_PROTO_DENIED", "REQUEST_AUTHORITY_DENIED", "RUNTIME_CONFIGURATION_FAILED", "WORKSPACE_LOOKUP_FAILED", "DATABASE_RUNTIME_FAILED", "UNEXPECTED_INTERNAL_EXCEPTION", "PAGE_AUTHORIZED"] as const;
export type GuestDiagnosticStage = typeof stages[number];
/** Temporary diagnostic events: fixed identifiers only, never input/error values. */
export function guestDiagnostic(stage: GuestDiagnosticStage) {
  if (!stages.includes(stage)) return;
  try { console.warn("HP_GUEST_DIAGNOSTIC_V1", { stage }); } catch { /* Diagnostics cannot change admission. */ }
}
export function guestAuthorityDiagnostic(headers: Pick<Headers, "get" | "has">) {
  const host = new URL(APPROVED_GUEST_WORKSPACE.origin).host;
  guestDiagnostic(headers.get("host") !== host ? "REQUEST_HOST_DENIED"
    : headers.has("x-forwarded-host") && headers.get("x-forwarded-host") !== host ? "FORWARDED_HOST_DENIED"
    : headers.has("x-forwarded-proto") && headers.get("x-forwarded-proto") !== "https" ? "FORWARDED_PROTO_DENIED"
    : "REQUEST_AUTHORITY_DENIED");
}
