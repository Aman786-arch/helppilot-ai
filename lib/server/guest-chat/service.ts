import "server-only";
import type { Prisma, PrismaClient } from "../generated/prisma/client";
import type { GuestHistory } from "../../guest-chat";
import { decodeSupportCursor, encodeSupportCursor } from "../support/cursor";
import { GUEST_LIFETIME_MS, GuestDenied, GuestInvalid, guestStartInput, guestReplyInput, hashGuestToken, workspaceSlug } from "./security";
import { guestWorkspaceAllowed, hostedGuestEnvironment, type GuestEnvironment } from "./gate";

type Dependencies = { canStart: (slug: string, hash: string) => boolean | Promise<boolean>; now?: () => number; env?: GuestEnvironment };
/** No app DB factory is imported. Runtime must be supplied explicitly after a future gate review. */
export function createGuestService(db: Pick<PrismaClient, "$transaction">, dependencies: Dependencies) {
  const now = dependencies.now ?? Date.now;
  const env = dependencies.env ?? process.env;
  function checkWorkspace(slug: string, id?: string) {
    if (hostedGuestEnvironment(env) && !guestWorkspaceAllowed(slug, id, env)) throw new GuestDenied();
  }
  async function transaction<T>(work: (tx: Prisma.TransactionClient) => Promise<T>) {
    try { return await db.$transaction(work, { isolationLevel: "ReadCommitted", maxWait: 5000, timeout: 15000 }); }
    catch (error) { if (error && typeof error === "object" && "code" in error && error.code === "P2002") throw new GuestInvalid(); throw error; }
  }
  async function workspace(tx: Prisma.TransactionClient, slug: string) {
    checkWorkspace(slug);
    const result = await tx.workspace.findUnique({ where: { slug }, select: { id: true, name: true } });
    if (!result) throw new GuestDenied(); checkWorkspace(slug, result.id); return result;
  }
  async function lockCredential(tx: Prisma.TransactionClient, digest: string) {
    // Same transaction-scoped key for issuance, access and operator revocation.
    // Acquire in a separate statement BEFORE reading the grant: ReadCommitted
    // then observes the previous holder's commit. No guest-table UPDATE needed.
    await tx.$queryRaw`SELECT 1 AS "locked" FROM pg_advisory_xact_lock(hashtextextended(${digest}, 0))`;
  }
  async function access(tx: Prisma.TransactionClient, workspaceId: string, digest: string) {
    // Caller holds lockCredential until commit/rollback. Operator revocation MUST
    // take that same advisory lock before UPDATE; arbitrary SQL does not honor it.
    const grant = await tx.conversationGuestAccess.findUnique({ where: { tokenHash: digest } });
    const time = now();
    if (!grant || grant.workspaceId !== workspaceId || grant.revokedAt !== null || !Number.isFinite(grant.createdAt.valueOf()) || !Number.isFinite(grant.expiresAt.valueOf()) || grant.createdAt.valueOf() > time || grant.expiresAt.valueOf() <= time || grant.expiresAt.valueOf() > grant.createdAt.valueOf() + GUEST_LIFETIME_MS) throw new GuestDenied();
    const conversation = await tx.conversation.findUnique({ where: { workspaceId_id: { workspaceId, id: grant.conversationId } }, select: { id: true, customerId: true, subject: true, status: true, customer: { select: { id: true, workspaceId: true, name: true, email: true } } } });
    if (!conversation || !conversation.customer || conversation.customerId !== grant.customerId || conversation.customer.id !== grant.customerId || conversation.customer.workspaceId !== workspaceId) throw new GuestDenied();
    return { grant, conversation };
  }
  return {
    start(slugInput: string, token: string, input: unknown) {
      const slug = workspaceSlug(slugInput), digest = hashGuestToken(token), data = guestStartInput(input);
      checkWorkspace(slug);
      return transaction(async tx => {
        const owner = await workspace(tx, slug);
        // Serializes initial creation/retries per opaque credential, including concurrent requests.
        await lockCredential(tx, digest);
        const existing = await tx.conversationGuestAccess.findUnique({ where: { tokenHash: digest }, select: { id: true } });
        if (existing) {
          const { grant, conversation } = await access(tx, owner.id, digest);
          const first = await tx.message.findFirst({ where: { workspaceId: owner.id, conversationId: grant.conversationId, id: data.requestId }, select: { senderType: true, customerSenderId: true, memberSenderId: true, content: true } });
          if (!first || first.senderType !== "CUSTOMER" || first.customerSenderId !== grant.customerId || first.memberSenderId !== null || first.content !== data.content || conversation.subject !== data.subject || conversation.customer.email !== data.customer.email || conversation.customer.name !== data.customer.name) throw new GuestInvalid();
          return { expiresAt: grant.expiresAt };
        }
        if (!await dependencies.canStart(slug, digest)) throw new GuestDenied();
        // An email claim never grants access to, or mutates, an existing customer.
        if (await tx.customer.findUnique({ where: { workspaceId_email: { workspaceId: owner.id, email: data.customer.email } }, select: { id: true } })) throw new GuestInvalid();
        const createdAt = new Date(now()), expiresAt = new Date(createdAt.valueOf() + GUEST_LIFETIME_MS);
        const customer = await tx.customer.create({ data: { ...data.customer, workspaceId: owner.id }, select: { id: true } });
        const conversation = await tx.conversation.create({ data: { workspaceId: owner.id, customerId: customer.id, subject: data.subject }, select: { id: true } });
        await tx.conversationGuestAccess.create({ data: { workspaceId: owner.id, conversationId: conversation.id, customerId: customer.id, tokenHash: digest, createdAt, expiresAt } });
        await tx.message.create({ data: { id: data.requestId, workspaceId: owner.id, conversationId: conversation.id, senderType: "CUSTOMER", customerSenderId: customer.id, memberSenderId: null, content: data.content } });
        return { expiresAt };
      });
    },
    history(slugInput: string, token: string, before?: string): Promise<GuestHistory> {
      const slug = workspaceSlug(slugInput), digest = hashGuestToken(token);
      checkWorkspace(slug);
      let cursor: ReturnType<typeof decodeSupportCursor>;
      try { cursor = decodeSupportCursor(before); } catch { throw new GuestInvalid(); }
      return transaction(async tx => {
        const owner = await workspace(tx, slug);
        await lockCredential(tx, digest);
        const { grant, conversation } = await access(tx, owner.id, digest);
        const rows = await tx.message.findMany({ where: { workspaceId: owner.id, conversationId: grant.conversationId, ...(cursor ? { OR: [{ createdAt: { lt: cursor.date } }, { createdAt: cursor.date, id: { lt: cursor.id } }] } : {}) },
          orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 51,
          select: { id: true, content: true, senderType: true, createdAt: true, memberSender: { select: { user: { select: { name: true } } } } } });
        const page = rows.slice(0, 50), oldest = page.at(-1);
        return { workspaceName: owner.name, customerName: conversation.customer.name, subject: conversation.subject, status: conversation.status,
          messages: page.toReversed().map(row => ({ id: row.id, content: row.content, senderType: row.senderType, createdAt: row.createdAt.toISOString(), senderName: row.senderType === "CUSTOMER" ? conversation.customer.name : row.senderType === "AGENT" ? row.memberSender?.user.name ?? "Support agent" : "Support" })),
          older: rows.length > 50 && oldest ? encodeSupportCursor(oldest.createdAt, oldest.id) : null };
      });
    },
    reply(slugInput: string, token: string, input: unknown) {
      const slug = workspaceSlug(slugInput), digest = hashGuestToken(token), data = guestReplyInput(input);
      checkWorkspace(slug);
      return transaction(async tx => {
        const owner = await workspace(tx, slug);
        await lockCredential(tx, digest);
        const { grant } = await access(tx, owner.id, digest);
        const locked = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "Conversation" WHERE "workspaceId"=${owner.id}::uuid AND "id"=${grant.conversationId}::uuid FOR UPDATE`;
        if (!locked.length) throw new GuestDenied();
        const existing = await tx.message.findFirst({ where: { workspaceId: owner.id, conversationId: grant.conversationId, id: data.requestId }, select: { senderType: true, customerSenderId: true, memberSenderId: true, content: true } });
        if (existing) {
          if (existing.senderType !== "CUSTOMER" || existing.customerSenderId !== grant.customerId || existing.memberSenderId !== null || existing.content !== data.content) throw new GuestInvalid();
          return;
        }
        const conversation = await tx.conversation.findUnique({ where: { workspaceId_id: { workspaceId: owner.id, id: grant.conversationId } }, select: { status: true, customerId: true } });
        if (!conversation || conversation.customerId !== grant.customerId) throw new GuestDenied();
        await tx.message.create({ data: { id: data.requestId, workspaceId: owner.id, conversationId: grant.conversationId, senderType: "CUSTOMER", customerSenderId: grant.customerId, memberSenderId: null, content: data.content } });
        await tx.conversation.update({ where: { workspaceId_id: { workspaceId: owner.id, id: grant.conversationId } }, data: { updatedAt: new Date(now()), ...(conversation.status === "RESOLVED" ? { status: "OPEN", resolvedAt: null } : {}) } });
      });
    },
  };
}
export type GuestService = ReturnType<typeof createGuestService>;
