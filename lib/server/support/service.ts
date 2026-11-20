import "server-only";
import type { Prisma, PrismaClient } from "../generated/prisma/client";
import { AccessDeniedError, assertWorkspaceMembership, isUuid, type WorkspacePermission } from "../auth/policy";
import { conversationInput, customerInput, messageInput, statusInput, supportStatuses, supportRecord, SupportInputError, SupportLimitedError } from "../../support-validation";
import { decodeSupportCursor, encodeSupportCursor } from "./cursor";

function uuid(value: string) { if (typeof value !== "string" || !isUuid(value)) throw new AccessDeniedError(); return value.toLowerCase(); }
const customerSelect = { id: true, name: true, email: true, phone: true } as const;
const conversationSelect = { id: true, subject: true, status: true, priority: true, createdAt: true, updatedAt: true, resolvedAt: true, customer: { select: customerSelect } } as const;

/** Factory dependencies are server-owned. Browser input never supplies the actor or role. */
export function createSupportService(db: Pick<PrismaClient, "$transaction">, authenticate: () => Promise<{ id: string }>, controls: { beforeMutation?: (workspace: string, actor: string) => boolean | Promise<boolean> } = {}) {
  async function authorized<T>(workspace: string, permission: WorkspacePermission, work: (tx: Prisma.TransactionClient, context: { workspaceId: string; memberId: string; role: string }) => Promise<T>, mutation = false) {
    const identity = await authenticate();
    const workspaceId = uuid(workspace), userId = uuid(identity.id);
    return db.$transaction(async tx => {
      const users = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "User" WHERE "id"=${userId}::uuid AND "deletedAt" IS NULL FOR SHARE`;
      if (!users.length) throw new AccessDeniedError();
      const members = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "WorkspaceMember" WHERE "workspaceId"=${workspaceId}::uuid AND "userId"=${userId}::uuid AND "deactivatedAt" IS NULL FOR SHARE`;
      if (!members.length) throw new AccessDeniedError();
      const record = await tx.workspaceMember.findUnique({ where: { workspaceId_userId: { workspaceId, userId } }, select: { id: true, workspaceId: true, userId: true, role: true, deactivatedAt: true, user: { select: { deletedAt: true } } } });
      const member = assertWorkspaceMembership(record, userId, workspaceId, permission);
      if (mutation && controls.beforeMutation && !await controls.beforeMutation(workspaceId, userId)) throw new SupportLimitedError();
      return work(tx, { workspaceId, memberId: member.id, role: member.role });
    }, { isolationLevel: "ReadCommitted", maxWait: 5000, timeout: 15000 });
  }
  async function lockConversation(tx: Prisma.TransactionClient, workspaceId: string, conversation: string) {
    const id = uuid(conversation);
    const rows = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "Conversation" WHERE "workspaceId"=${workspaceId}::uuid AND "id"=${id}::uuid FOR UPDATE`;
    if (!rows.length) throw new AccessDeniedError();
    return id;
  }
  return {
    /** Read-only context with the same active-agent locks and reply permission as sending. */
    replyContext(workspaceId: string, conversation: string) {
      return authorized(workspaceId, "conversation:reply", async (tx, context) => {
        const id = uuid(conversation);
        const item = await tx.conversation.findUnique({ where: { workspaceId_id: { workspaceId: context.workspaceId, id } }, select: { subject: true, status: true } });
        if (!item || item.status === "RESOLVED") throw new AccessDeniedError();
        const rows = await tx.message.findMany({ where: { workspaceId: context.workspaceId, conversationId: id },
          orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 12,
          select: { id: true, senderType: true, content: true } });
        return { subject: item.subject, status: item.status, messages: rows.toReversed().map(row => ({ id: row.id, senderType: row.senderType, content: row.content.slice(0, 1000) })) };
      });
    },
    list(workspaceId: string, options: { status?: string; query?: string; after?: string } = {}) {
      return authorized(workspaceId, "conversation:read", async (tx, context) => {
        const query = options.query?.trim() ?? "";
        if (query.length > 100 || query.includes("\0") || (options.status && !supportStatuses.includes(options.status as typeof supportStatuses[number]))) throw new SupportInputError({ filter: "Invalid inbox filters." });
        const cursor = decodeSupportCursor(options.after);
        const where: Prisma.ConversationWhereInput = { workspaceId: context.workspaceId,
          ...(options.status ? { status: options.status as typeof supportStatuses[number] } : {}),
          AND: [
            ...(query ? [{ OR: [{ subject: { contains: query, mode: "insensitive" as const } }, { customer: { name: { contains: query, mode: "insensitive" as const } } }, { customer: { email: { contains: query, mode: "insensitive" as const } } }] }] : []),
            ...(cursor ? [{ OR: [{ updatedAt: { lt: cursor.date } }, { updatedAt: cursor.date, id: { lt: cursor.id } }] }] : []),
          ] };
        const rows = await tx.conversation.findMany({ where, orderBy: [{ updatedAt: "desc" }, { id: "desc" }], take: 26,
          select: { ...conversationSelect, messages: { where: { workspaceId: context.workspaceId }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 1, select: { content: true, senderType: true } } } });
        const items = rows.slice(0, 25), last = items.at(-1);
        return { items, next: rows.length > 25 && last ? encodeSupportCursor(last.updatedAt, last.id) : null };
      });
    },
    customers(workspaceId: string, query = "") {
      return authorized(workspaceId, "customer:read", (tx, context) => {
        if (query.length > 100 || query.includes("\0")) throw new SupportInputError({ query: "Use up to 100 characters." });
        return tx.customer.findMany({ where: { workspaceId: context.workspaceId, ...(query ? { OR: [{ name: { contains: query, mode: "insensitive" } }, { email: { contains: query, mode: "insensitive" } }] } : {}) }, orderBy: [{ name: "asc" }, { id: "asc" }], take: 50, select: customerSelect });
      });
    },
    detail(workspaceId: string, conversation: string, before?: string) {
      return authorized(workspaceId, "conversation:read", async (tx, context) => {
        const id = uuid(conversation), cursor = decodeSupportCursor(before);
        const item = await tx.conversation.findUnique({ where: { workspaceId_id: { workspaceId: context.workspaceId, id } }, select: conversationSelect });
        if (!item) throw new AccessDeniedError();
        const rows = await tx.message.findMany({ where: { workspaceId: context.workspaceId, conversationId: id,
          ...(cursor ? { OR: [{ createdAt: { lt: cursor.date } }, { createdAt: cursor.date, id: { lt: cursor.id } }] } : {}) }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 51,
          select: { id: true, content: true, senderType: true, createdAt: true, memberSender: { select: { user: { select: { name: true } } } } } });
        const page = rows.slice(0, 50), oldest = page.at(-1);
        return { item, messages: page.toReversed(), older: rows.length > 50 && oldest ? encodeSupportCursor(oldest.createdAt, oldest.id) : null };
      });
    },
    createCustomer(workspaceId: string, input: Record<string, unknown>) {
      return authorized(workspaceId, "customer:manage", (tx, context) => tx.customer.create({ data: { ...customerInput(input), workspaceId: context.workspaceId }, select: customerSelect }), true);
    },
    createConversation(workspaceId: string, input: Record<string, unknown>) {
      return authorized(workspaceId, "conversation:reply", async (tx, context) => {
        const data = conversationInput(input);
        let customerId: string;
        if (data.customerMode === "new") {
          if (!["OWNER", "ADMIN"].includes(context.role)) throw new AccessDeniedError();
          customerId = (await tx.customer.create({ data: { ...data.customer!, workspaceId: context.workspaceId }, select: { id: true } })).id;
        } else {
          customerId = uuid(data.customerId);
          if (!await tx.customer.findUnique({ where: { workspaceId_id: { workspaceId: context.workspaceId, id: customerId } }, select: { id: true } })) throw new AccessDeniedError();
        }
        const conversation = await tx.conversation.create({ data: { workspaceId: context.workspaceId, customerId, subject: data.subject }, select: { id: true } });
        if (data.content) await tx.message.create({ data: { workspaceId: context.workspaceId, conversationId: conversation.id, senderType: "AGENT", memberSenderId: context.memberId, content: data.content } });
        return conversation.id;
      }, true);
    },
    reply(workspaceId: string, conversation: string, input: Record<string, unknown>) {
      return authorized(workspaceId, "conversation:reply", async (tx, context) => {
        supportRecord(input, ["content", "requestId"]);
        const content = messageInput({ content: input.content });
        if (input.requestId !== undefined && (typeof input.requestId !== "string" || !isUuid(input.requestId))) throw new SupportInputError({ form: "Invalid reply request." });
        const requestId = typeof input.requestId === "string" ? input.requestId.toLowerCase() : undefined;
        const id = await lockConversation(tx, context.workspaceId, conversation);
        if (requestId) {
          const existing = await tx.message.findFirst({ where: { workspaceId: context.workspaceId, conversationId: id, id: requestId }, select: { senderType: true, memberSenderId: true, customerSenderId: true, content: true } });
          if (existing) {
            if (existing.senderType !== "AGENT" || existing.memberSenderId !== context.memberId || existing.customerSenderId !== null || existing.content !== content) throw new SupportInputError({ form: "This reply request was already used." });
            return;
          }
        }
        const current = await tx.conversation.findUnique({ where: { workspaceId_id: { workspaceId: context.workspaceId, id } }, select: { status: true } });
        if (!current) throw new AccessDeniedError();
        if (current.status === "RESOLVED") throw new SupportInputError({ content: "Reopen this conversation before replying." });
        await tx.message.create({ data: { ...(requestId ? { id: requestId } : {}), workspaceId: context.workspaceId, conversationId: id, senderType: "AGENT", memberSenderId: context.memberId, customerSenderId: null, content } });
        await tx.conversation.update({ where: { workspaceId_id: { workspaceId: context.workspaceId, id } }, data: { updatedAt: new Date() } });
      }, true);
    },
    setStatus(workspaceId: string, conversation: string, input: Record<string, unknown>) {
      return authorized(workspaceId, "conversation:resolve", async (tx, context) => {
        const status = statusInput(input), id = await lockConversation(tx, context.workspaceId, conversation);
        await tx.conversation.update({ where: { workspaceId_id: { workspaceId: context.workspaceId, id } }, data: { status, resolvedAt: status === "RESOLVED" ? new Date() : null } });
      }, true);
    },
  };
}
