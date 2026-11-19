/** Pure authorization policy; no database access or authentication is performed here. */
export const workspaceRoles = ["OWNER", "ADMIN", "AGENT"] as const;
export type WorkspaceRole = typeof workspaceRoles[number];
export type WorkspacePermission =
  | "conversation:read" | "conversation:reply" | "conversation:resolve"
  | "conversation:assign" | "customer:read" | "customer:manage"
  | "members:manage" | "workspace:manage" | "workspace:delete";

const permissions: Record<WorkspacePermission, readonly WorkspaceRole[]> = {
  "conversation:read": workspaceRoles,
  "conversation:reply": workspaceRoles,
  "conversation:resolve": workspaceRoles,
  "conversation:assign": ["OWNER", "ADMIN"],
  "customer:read": workspaceRoles,
  "customer:manage": ["OWNER", "ADMIN"],
  "members:manage": ["OWNER", "ADMIN"],
  "workspace:manage": ["OWNER", "ADMIN"],
  "workspace:delete": ["OWNER"],
};

export class AccessDeniedError extends Error {
  constructor() { super("Workspace access denied"); this.name = "AccessDeniedError"; }
}

export type MembershipRecord = {
  id: string;
  workspaceId: string;
  userId: string;
  role: WorkspaceRole;
  deactivatedAt: Date | null;
  user: { deletedAt: Date | null };
};

export function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export function assertWorkspaceMembership(
  membership: MembershipRecord | null,
  authenticatedUserId: string,
  requestedWorkspaceId: string,
  permission: WorkspacePermission,
): MembershipRecord {
  const allowedRoles = Object.hasOwn(permissions, permission) ? permissions[permission] : undefined;
  if (!membership || membership.userId !== authenticatedUserId || membership.workspaceId !== requestedWorkspaceId
    || membership.deactivatedAt !== null || membership.user.deletedAt !== null
    || !allowedRoles?.includes(membership.role)) throw new AccessDeniedError();
  return membership;
}
