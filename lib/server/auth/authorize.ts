import "server-only";
import { getDb } from "../db";
import { requireAuthenticatedUser } from "./session";
import { AccessDeniedError, assertWorkspaceMembership, isUuid, type WorkspacePermission } from "./policy";

export async function requireWorkspaceAccess(workspaceId: string, permission: WorkspacePermission) {
  // Verify the session before querying membership; every tenant access rechecks revocation.
  const identity = await requireAuthenticatedUser();
  if (!isUuid(workspaceId) || !isUuid(identity.id)) throw new AccessDeniedError();
  const tenantId = workspaceId.toLowerCase();
  const userId = identity.id.toLowerCase();
  const membership = await getDb().workspaceMember.findUnique({
    where: { workspaceId_userId: { workspaceId: tenantId, userId } },
    select: { id: true, workspaceId: true, userId: true, role: true, deactivatedAt: true, user: { select: { deletedAt: true } } },
  });
  return assertWorkspaceMembership(membership, userId, tenantId, permission);
}
