import { isUuid } from "./policy";
export function isUsableSession(session: { user: { id: string }; session: { userId: string; expiresAt: Date } } | null, now = Date.now()) {
  return Boolean(session && isUuid(session.user.id) && session.user.id === session.session.userId && session.session.expiresAt.getTime() > now);
}
