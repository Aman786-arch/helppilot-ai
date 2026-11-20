import "server-only";
import type { PrismaClient } from "../generated/prisma/client";
import type { AuthConfiguration } from "../auth/configuration";
import { GuestDenied } from "./security";
import { createSharedGuestControls } from "./shared-controls";
import { createGuestService } from "./service";
import { createGuestProtocol } from "./protocol";
import { guestWorkspaceAllowed, productionGuestPolicy, type GuestEnvironment } from "./gate";

export async function verifyProductionGuestWorkspace(db: Pick<PrismaClient, "$transaction">, slug: string, env: GuestEnvironment = process.env) {
  if (!guestWorkspaceAllowed(slug, undefined, env)) throw new GuestDenied();
  await db.$transaction(async tx => {
    const found = await tx.workspace.findUnique({ where: { slug }, select: { id: true } });
    if (!found || !guestWorkspaceAllowed(slug, found.id, env)) throw new GuestDenied();
  }, { isolationLevel: "ReadCommitted", maxWait: 5000, timeout: 15000 });
}
/** Every call rechecks current policy; no cached enabled factory can bypass opt-out. */
export function createProductionGuestProtocol(db: Pick<PrismaClient, "$transaction">, config: AuthConfiguration, transport: typeof fetch = fetch, now = Date.now, env: GuestEnvironment = process.env) {
  const policy = productionGuestPolicy(env);
  if (!config.production || !policy || config.baseURL !== policy.origin) throw new GuestDenied();
  const controls = createSharedGuestControls(config, transport);
  return createGuestProtocol(createGuestService(db, { canStart: controls.canStart, now, env }), controls, config.baseURL, now,
    { production: true, env, authorizeWorkspace: slug => verifyProductionGuestWorkspace(db, slug, env) });
}
