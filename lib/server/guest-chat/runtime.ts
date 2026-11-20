import "server-only";
import { getDb } from "../db";
import { createGuestService } from "./service";
import { createGuestControls, GuestDenied } from "./security";
import { createGuestProtocol } from "./protocol";
import { LOCAL_DEMO, localDemoEnabled } from "../local-demo-policy";
import { authConfiguration } from "../auth/configuration";
import { productionGuestPolicy, guestWorkspaceAllowed, productionGuestHeaders } from "./gate";
import { createProductionGuestProtocol, verifyProductionGuestWorkspace } from "./production";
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
  if (!guestWorkspaceAllowed(slug) || !productionGuestHeaders(headers)) return false;
  try { authConfiguration(); await verifyProductionGuestWorkspace(getDb(), slug); return true; } catch { return false; }
}
