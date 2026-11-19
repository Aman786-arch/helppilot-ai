import "server-only";
import type { PrismaClient } from "../generated/prisma/client";
import { AccessDeniedError, isUuid } from "../auth/policy";
import { validateWorkspaceInput } from "../../auth-validation";

export async function createInitialWorkspace(db: Pick<PrismaClient, "$transaction">, userId: string, input: Record<string, unknown>) {
  const checked = validateWorkspaceInput(input);
  if (!checked.valid || !isUuid(userId)) throw new AccessDeniedError();
  return db.$transaction(async tx => {
    // Serialize onboarding retries for this verified user, including concurrent requests.
    const users = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "User" WHERE "id"=${userId}::uuid AND "deletedAt" IS NULL FOR UPDATE`;
    if (!users.length) throw new AccessDeniedError();
    const existing = await tx.workspaceMember.findFirst({ where: { userId, deactivatedAt: null }, select: { workspaceId: true }, orderBy: { createdAt: "asc" } });
    if (existing) return existing.workspaceId;
    const workspace = await tx.workspace.create({ data: { ...checked.data, memberships: { create: { userId, role: "OWNER" } } }, select: { id: true } });
    return workspace.id;
  }, { isolationLevel: "ReadCommitted" });
}
