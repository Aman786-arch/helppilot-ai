import "server-only";
import { getDb } from "../db";
import { requireWorkspaceAccess } from "../auth/authorize";
import { AccessDeniedError, isUuid } from "../auth/policy";
import type { ConversationStatus } from "../generated/prisma/enums";

// Read-only foundations, not exposed through any API. Write APIs belong to later phases.
export async function listWorkspaceConversations(workspaceId: string, status: ConversationStatus = "OPEN") {
  await requireWorkspaceAccess(workspaceId, "conversation:read");
  return getDb().conversation.findMany({
    where: { workspaceId, status },
    select: { id: true, subject: true, status: true, priority: true, createdAt: true, updatedAt: true,
      customer: { select: { id: true, name: true } }, assignedMemberId: true },
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    take: 50,
  });
}

export async function getWorkspaceConversation(workspaceId: string, conversationId: string) {
  await requireWorkspaceAccess(workspaceId, "conversation:read");
  if (!isUuid(conversationId)) throw new AccessDeniedError();
  return getDb().conversation.findUnique({
    where: { workspaceId_id: { workspaceId, id: conversationId } },
    select: { id: true, subject: true, status: true, priority: true, resolvedAt: true,
      customer: { select: { id: true, name: true, email: true } } },
  });
}

export async function listWorkspaceMessages(workspaceId: string, conversationId: string) {
  await requireWorkspaceAccess(workspaceId, "conversation:read");
  if (!isUuid(conversationId)) throw new AccessDeniedError();
  return getDb().message.findMany({
    where: { workspaceId, conversationId },
    select: { id: true, content: true, senderType: true, customerSenderId: true, memberSenderId: true, createdAt: true },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    take: 100,
  });
}
