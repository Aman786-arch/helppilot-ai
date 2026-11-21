import "server-only";
import { getDb } from "../db";
import { createGuestService } from "./service";
import { createGuestControls, GuestDenied } from "./security";
import { createGuestProtocol } from "./protocol";
import { LOCAL_DEMO, localDemoEnabled } from "../local-demo-policy";
import { authConfiguration } from "../auth/configuration";
import { productionGuestPolicy, guestWorkspaceAllowed, productionGuestAdmission } from "./gate";
import { createProductionGuestProtocol, verifyProductionGuestWorkspace } from "./production";
import { guestDiagnostic, guestAuthorityDiagnostic } from "./diagnostics";
const runtime = globalThis as unknown as { helpPilotLocalGuest?: ReturnType<typeof createGuestProtocol> };
export function localGuestProtocol() {
  if (!localDemoEnabled(process.env)) throw new GuestDenied();
  if (!runtime.helpPilotLocalGuest) {
    const controls = createGuestControls();
    runtime.helpPilotLocalGuest = createGuestProtocol(createGuestService(getDb(), { canStart: controls.canStart }), controls, LOCAL_DEMO.origin);
  }
  return runtime.helpPilotLocalGuest;
}
export function productionGuestProtocol() {
  if (!productionGuestPolicy()) throw new GuestDenied();
  const config = authConfiguration();
  return createProductionGuestProtocol(getDb(), config);
}
export async function productionGuestPageAllowed(slug: string, headers: Pick<Headers, "get" | "has">) {
  if (!guestWorkspaceAllowed(slug)) { guestDiagnostic("WORKSPACE_POLICY_DENIED"); return false; }
  if (!productionGuestAdmission(slug, headers)) { guestAuthorityDiagnostic(headers); return false; }
  let db: ReturnType<typeof getDb>;
  try { authConfiguration(); db = getDb(); } catch { guestDiagnostic("RUNTIME_CONFIGURATION_FAILED"); return false; }
  try { await verifyProductionGuestWorkspace(db, slug); return true; }
  catch (error) { guestDiagnostic(error instanceof GuestDenied ? "WORKSPACE_LOOKUP_FAILED" : "DATABASE_RUNTIME_FAILED"); return false; }
}
