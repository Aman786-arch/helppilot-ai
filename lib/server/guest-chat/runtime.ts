import "server-only";
import { getDb } from "../db";
import { createGuestService } from "./service";
import { createGuestControls } from "./security";
import { createGuestProtocol } from "./protocol";
import { LOCAL_DEMO } from "../local-demo-policy";
const runtime = globalThis as unknown as { helpPilotLocalGuest?: ReturnType<typeof createGuestProtocol> };
export function localGuestProtocol() {
  if (!runtime.helpPilotLocalGuest) {
    const controls = createGuestControls();
    runtime.helpPilotLocalGuest = createGuestProtocol(createGuestService(getDb(), { canStart: controls.canStart }), controls, LOCAL_DEMO.origin);
  }
  return runtime.helpPilotLocalGuest;
}