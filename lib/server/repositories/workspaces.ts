import "server-only";
import { getDb } from "../db";
import { requireAuthenticatedUser } from "../auth/session";

export async function listMyWorkspaces() {
  const user = await requireAuthenticatedUser();
  return getDb().workspaceMember.findMany({
    where: { userId: user.id, deactivatedAt: null, user: { deletedAt: null } },
    select: { workspaceId: true, role: true, workspace: { select: { name: true, slug: true } } },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
}
